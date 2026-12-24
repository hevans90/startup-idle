import { describe, expect, test } from "bun:test";

import { EVENT_DEFS } from "./defs";
import { BLACKOUT_MS, BLACKOUT_WARN_MS } from "./defs/blackout";
import { BURST_MS, BURST_WARN_MS, CONTRACT_MS, MEND_MS } from "./defs/burst-main";
import { QUAKE_DAMAGED, QUAKE_WEIGHT, quakeHits, quakeView } from "./defs/earthquake";
import { BACKUP_MS, BACKUP_WARN_MS, PUMP_OUT_MS, ROD_MS } from "./defs/sewer-backup";
import { pickEvent } from "./director";
import { startEvent, stepEvents, type EventKind, type GameEvent, type TownView } from "./events";

const town = (now: number, over: Partial<TownView> = {}): TownView => ({
  now, income: 100, owned: {}, river: null, flooded: 0, overheated: 0, smoking: null, levee: null, evacuated: [], port: null,
  drinkers: null, offices: null, site: null, junction: null, joint: null, manhole: null, district: null, hq: null, poach: null, viral: null, unhappy: null, datacentre: null,
  convoy: { calls: 0, earned: 0 }, routes: 0, door: null, studio: null, sale: null,
  diligence: { mood: 0, spills: 0, watered: null, mop: () => {} }, ...over,
});
const step = (evs: GameEvent[], v: TownView) => stepEvents(evs, v, EVENT_DEFS);
const struck = (kind: EventKind, chosen: string | undefined, over: Partial<TownView>, warnMs: number) => {
  const e = startEvent(EVENT_DEFS[kind], town(0, over), 1)!;
  return step([chosen ? { ...e, chosen } : e], town(warnMs, over)).events[0];
};

/** An event struck, unanswered, with a crew and money, as it comes to. */
const unanswered = (kind: EventKind, over: Partial<TownView>, owned: TownView["owned"], money: number) => {
  const d = EVENT_DEFS[kind], v = (now: number) => town(now, { ...over, owned, money });
  return step([startEvent(d, v(0), 1)!], v(d.warnMs));
};

describe("unanswered, a disaster comes to the crew's answer, then the paid one, and nothing done only last", () => {
  const spot = { x: 4, y: 5, cell: 104 };
  const crew = { intern: 10, vibe_coder: 10 };
  const cases: [EventKind, Partial<TownView>, string, string, string][] = [
    ["burst-main", { joint: spot }, "mend", "contractor", "pour"],
    ["sewer-backup", { manhole: spot }, "rod", "pump", "leave"],
    ["blackout", { district: { x: 6, y: 6, ids: [1] }, datacentre: { x: 1, y: 1, policy: false } }, "shed", "generators", "wait"],
    ["earthquake", { hq: { x: 3, y: 3 }, datacentre: { x: 1, y: 1, policy: false } }, "strap", "brace", "carry-on"],
  ];
  test.each(cases)("%s", (kind, over, first, paid, last) => {
    const none = { ...over, datacentre: null };
    expect(unanswered(kind, over, crew, 1e9).events[0]).toMatchObject({ chosen: first, by: "default" });
    expect(unanswered(kind, over, crew, 1e9).charge).toBe(0);
    const bought = unanswered(kind, none, {}, 1e9);
    expect(bought.events[0]).toMatchObject({ chosen: paid, by: "default" });
    expect(bought.charge).toBe(bought.events[0].choices.find((c) => c.id === paid)!.price!);
    expect(unanswered(kind, none, {}, 0).events[0].chosen).toBe(last);
    expect(unanswered(kind, none, {}, 0).charge).toBe(0);
  });
});

describe("answered with it on already", () => {
  const joint = { x: 4, y: 5, cell: 104 };
  const v = (now: number) => town(now, { joint });
  const pouring = () => step([{ ...startEvent(EVENT_DEFS["burst-main"], v(0), 1)!, chosen: "pour" }], v(BURST_WARN_MS)).events;

  test("a contractor paid late has it mended so long from then, not at the end it had", () => {
    const at = BURST_WARN_MS + 60_000;
    const late = step(step(pouring(), v(at)).events.map((e) => ({ ...e, chosen: "contractor", by: "you" as const })), v(at)).events;
    expect(late[0].endsAt).toBe(at + CONTRACT_MS);
    const over = step(late, v(at + CONTRACT_MS)).events[0];
    expect(over.phase).toBe("over");
    expect(over.paid).toBe(late[0].choices.find((c) => c.id === "contractor")!.price);
    // The crew called back off it: it runs its whole course again, no quicker for having been begun.
    const dug = step(pouring().map((e) => ({ ...e, chosen: "mend" })), v(at)).events;
    expect(dug[0].endsAt).toBe(at + MEND_MS);
    expect(step(dug.map((e) => ({ ...e, chosen: "pour" })), v(at + 1000)).events[0].endsAt).toBe(BURST_WARN_MS + BURST_MS);
  });

  test("what would have it over no sooner is locked", () => {
    const near = step(pouring(), v(BURST_WARN_MS + BURST_MS - CONTRACT_MS)).events[0];
    expect(near.choices.find((c) => c.id === "contractor")?.unavailable).toBe("Too late to be quicker");
    expect(step(pouring(), v(BURST_WARN_MS + 1000)).events[0].choices.find((c) => c.id === "contractor")?.unavailable).toBeUndefined();
  });

  test("a quake under way takes no bracing, nor strapping down; nor a flood a levee", () => {
    const hq = { x: 3, y: 3 }, q = (now: number) => town(now, { hq, owned: { vibe_coder: 9 }, datacentre: { x: 1, y: 1, policy: false } });
    const warn = EVENT_DEFS.earthquake.warnMs;
    const on = step(step([{ ...startEvent(EVENT_DEFS.earthquake, q(0), 1)!, chosen: "carry-on" }], q(warn)).events, q(warn + 500)).events[0];
    expect(on.phase).toBe("active");
    expect(on.choices.filter((c) => c.unavailable === "Too late").map((c) => c.id)).toEqual(["brace", "strap"]);
    const f = (now: number) => town(now, { river: { x: 0, y: 1 }, levee: { walls: 3, price: 10, build: () => {}, walled: false } });
    const wet = step(step([startEvent(EVENT_DEFS["river-flood"], f(0), 1)!], f(60_000)).events, f(61_000)).events[0];
    expect(wet.choices.find((c) => c.id === "levee")?.unavailable).toBe("Too late");
  });

  test("the strikers paid during a strike end it", () => {
    const s = (now: number) => town(now, { site: { x: 1, y: 1, left: 100 } });
    const on = step([startEvent(EVENT_DEFS.strike, s(0), 1)!], s(30_000)).events;
    const paid = step(on.map((e) => ({ ...e, chosen: "pay" })), s(40_000)).events[0];
    expect(paid).toMatchObject({ phase: "over", outcome: "Paid: the yard is sending loads again.", paid: 25 });
  });
});

describe("the planned disasters", () => {
  test("come only where the map has what they break", () => {
    for (const kind of ["burst-main", "sewer-backup", "blackout", "earthquake"] as const) {
      expect(startEvent(EVENT_DEFS[kind], town(0), 1)).toBeNull();
      expect(EVENT_DEFS[kind].followUp).toBeUndefined();
    }
  });

  test("a burst main: mended by the interns, sooner by a contractor, or pouring till the water company comes", () => {
    const joint = { x: 4, y: 5, cell: 104 };
    expect(struck("burst-main", "mend", { joint }, BURST_WARN_MS).endsAt).toBe(BURST_WARN_MS + MEND_MS);
    expect(struck("burst-main", "contractor", { joint }, BURST_WARN_MS).endsAt).toBe(BURST_WARN_MS + CONTRACT_MS);
    expect(struck("burst-main", undefined, { joint }, BURST_WARN_MS)).toMatchObject({ chosen: "pour", endsAt: BURST_WARN_MS + BURST_MS });
  });

  test("a sewer backup: rodded, pumped sooner, or left to clear itself", () => {
    const manhole = { x: 4, y: 5, cell: 104 };
    expect(struck("sewer-backup", "rod", { manhole }, BACKUP_WARN_MS).endsAt).toBe(BACKUP_WARN_MS + ROD_MS);
    expect(struck("sewer-backup", "pump", { manhole }, BACKUP_WARN_MS).endsAt).toBe(BACKUP_WARN_MS + PUMP_OUT_MS);
    expect(struck("sewer-backup", undefined, { manhole }, BACKUP_WARN_MS)).toMatchObject({ chosen: "leave", endsAt: BACKUP_WARN_MS + BACKUP_MS });
  });

  test("a blackout: the agents' load shed only with agents to shed; sat out by default", () => {
    const district = { x: 6, y: 6, ids: [1, 2, 3] };
    const e = startEvent(EVENT_DEFS.blackout, town(0, { district }), 1)!;
    expect(e.choices.find((c) => c.id === "shed")?.unavailable).toBe("No agents to shed");
    expect(e.choices.find((c) => c.id === "generators")?.price).toBeGreaterThan(0);
    const withAgents = startEvent(EVENT_DEFS.blackout, town(0, { district, datacentre: { x: 1, y: 1 } as never }), 1)!;
    expect(withAgents.choices.find((c) => c.id === "shed")?.unavailable).toBeUndefined();
    expect(struck("blackout", undefined, { district }, BLACKOUT_WARN_MS)).toMatchObject({ chosen: "wait", endsAt: BLACKOUT_WARN_MS + BLACKOUT_MS });
  });

  test("an earthquake: only once the HQ stands, and rarer than the rest", () => {
    expect(startEvent(EVENT_DEFS.earthquake, town(0, { hq: { x: 3, y: 3 } }), 1)).not.toBeNull();
    expect(EVENT_DEFS.earthquake.weight?.(town(0))).toBe(QUAKE_WEIGHT);
    expect(QUAKE_WEIGHT).toBeLessThan(1);
    // Drawn now and then, among the others it can come with.
    const v = town(0, { hq: { x: 3, y: 3 }, joint: { x: 4, y: 5, cell: 104 } });
    let quakes = 0;
    const defs = Object.values(EVENT_DEFS);
    for (let k = 0; k < 400; k++) if (pickEvent({ gap: 0, last: null } as never, v, defs, false, (k + 0.5) / 400)?.kind === "earthquake") quakes++;
    const bursts = Array.from({ length: 400 }, (_, k) => pickEvent({ gap: 0, last: null } as never, v, defs, false, (k + 0.5) / 400)?.kind).filter((k) => k === "burst-main").length;
    expect(quakes).toBeGreaterThan(0);
    expect(quakes).toBeLessThan(bursts);
  });

  test("an earthquake names what it would hit, and straps down no racks that are in no danger", () => {
    const at = { x: 0, y: 0 };
    const s = (id: number, def: string, x: number) => [id, { id, def, x, y: 0, w: 1, h: 1 }] as const;
    const g = (...list: (readonly [number, unknown])[]) => ({ structures: new Map(list) }) as unknown as Parameters<typeof quakeHits>[0];
    const near = g(s(1, "hq", 0), s(2, "office", 1), s(3, "farm", 2), s(4, "farm", 3), s(5, "farm", 4), s(6, "rack", 5));
    expect(quakeHits(near, at, false).map((x) => x.id)).toEqual([2, 3, 4, 5]);
    const far = quakeView(near, at, (x) => x.def);
    expect(far).toMatchObject({ hits: "office, farm ×3", ai: false });
    expect(far.marks).toHaveLength(QUAKE_DAMAGED);
    const base = { hq: { x: 0, y: 0 }, owned: { vibe_coder: 9 }, datacentre: { x: 1, y: 1, policy: false } };
    // The racks not among them: not offered, and unanswered it is the bracing that is taken, not every coder off work.
    const safe = unanswered("earthquake", { ...base, quake: far }, base.owned, 1e9).events[0];
    expect(safe).toMatchObject({ chosen: "brace", by: "default" });
    expect(startEvent(EVENT_DEFS.earthquake, town(0, { ...base, quake: far }), 1)!.choices.find((c) => c.id === "strap")?.unavailable).toBe("None of the racks in danger");
    // One among them: strapped down, and what is hit instead is said.
    const racked = g(s(1, "hq", 0), s(2, "office", 1), s(6, "rack", 2), s(3, "farm", 3), s(4, "farm", 4), s(5, "farm", 5));
    const quake = quakeView(racked, at, (x) => x.def);
    expect(quake).toMatchObject({ ai: true, strapped: "office, farm ×3" });
    expect(unanswered("earthquake", { ...base, quake }, base.owned, 1e9).events[0].chosen).toBe("strap");
  });
});
