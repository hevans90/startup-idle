import { describe, expect, test } from "bun:test";

import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx, type Grid } from "../grid";
import { createNetwork } from "../roads/network";
import { streetsOf } from "../roads/streets";
import { structureDef } from "../structures/def";
import { placeCommand, validatePlacement } from "../structures/place";
import { placesOf } from "./roads";
import { RANGE, coverageOf } from "./services";
import {
  CHECK_EVERY, CLOSE_AFTER, MIN_DEMAND, OPEN_EVERY, OPEN_GAP, createTownServices, giftShop, neighbourhoodsOf, shopWanted, stepTown, wantedMost, type TownHands,
} from "./town-services";
import { serviceDef } from "./needs";

/** A road along row 5, 40 long; things on its north side; each house two people. */
function street(things: [string, number][], rows = [5]) {
  const g = createGrid(40, 14);
  fillTerrain(g, 1);
  for (const r of rows) for (let x = 0; x < g.w; x++) g.paved[idx(g, x, r)] = 1;
  const h = createHistory();
  for (const [def, x] of things) {
    const d = structureDef(def)!;
    const cmd = placeCommand(g, d, x, 5 - d.footprint.h)!;
    for (const s of cmd.structures!.added) if (def.startsWith("kit:")) s.residents = 2;
    commit(g, h, cmd);
  }
  return { g, ids: [...g.structures.values()].map((s) => s.id) };
}
const lots = (who: string, xs: number[]) => xs.map((x) => [`kit:${who}.t0`, x] as [string, number]);

/** The game's hands, on this grid: placed with the road rule, cleared by deleting. */
function hands(g: Grid, rand = () => 0): TownHands & { cleared: number[] } {
  const cleared: number[] = [];
  return {
    cleared,
    canPlace: (def, x, y) => validatePlacement(g, structureDef(def)!, x, y, { needsRoad: true }).ok,
    place: (def, x, y) => { const cmd = placeCommand(g, structureDef(def)!, x, y, { needsRoad: true })!; commit(g, createHistory(), cmd); return cmd.structures!.added[0].id; },
    clear: (id) => { cleared.push(id); g.structures.delete(id); },
    rand,
  };
}
const step = (t: ReturnType<typeof createTownServices>, g: Grid, dt: number, h: TownHands) => {
  const net = createNetwork(g);
  return stepTown(t, g, net, coverageOf(g, placesOf(g, net)), dt, h);
};

describe("the town's own services", () => {
  test("a café given goes in the ground floor of the lot nearest, among those asked, not on a plot of its own", () => {
    const { g, ids } = street(lots("intern", [4, 10, 16]));
    g.structures.get(ids[1])!.shop = "takeaway";
    const before = g.structures.size;
    // Nearest x 10, but that one has a shop: the next nearest of the street's homes.
    const at = giftShop(g, "cafe", { x: 10, y: 4 }, ids.slice(1));
    expect(at).toBe(ids[2]);
    expect(g.structures.get(ids[2])!.shop).toBe("cafe");
    expect(g.structures.size).toBe(before);
    // None left without a shop among them: no café.
    expect(giftShop(g, "cafe", { x: 10, y: 4 }, ids.slice(1))).toBeNull();
  });

  test("a street with enough people lacking a need opens a shop for it in one of their houses", () => {
    const { g } = street(lots("intern", [8, 10, 12]));
    const t = createTownServices(), h = hands(g);
    expect(step(t, g, CHECK_EVERY - 1, h)).toEqual([]);
    const [open] = step(t, g, 1, h);
    // Food before nightlife, the tie broken by name; the first of its shops.
    expect(open).toMatchObject({ kind: "open", service: "takeaway" });
    expect(g.structures.get(open.structure)!.shop).toBe("takeaway");
  });

  test("fewer than MIN_DEMAND people wanting it: nothing opens", () => {
    const { g } = street(lots("intern", [8]));
    expect(2).toBeLessThan(MIN_DEMAND);
    expect(step(createTownServices(), g, CHECK_EVERY, hands(g))).toEqual([]);
  });

  test("a neighbourhood waits OPEN_GAP before opening the next thing, then sees to its next need", () => {
    const { g } = street(lots("intern", [8, 10, 12]));
    const t = createTownServices(), h = hands(g);
    step(t, g, CHECK_EVERY, h);
    for (let s = CHECK_EVERY; s < OPEN_GAP; s += CHECK_EVERY) expect(step(t, g, CHECK_EVERY, h)).toEqual([]);
    expect(step(t, g, CHECK_EVERY, h)).toEqual([expect.objectContaining({ kind: "open", service: "bar" })]);
  });

  test("a home knows what its street wants of the town: how many want it, and what there was no room for", () => {
    const few = street(lots("intern", [8, 10])), t = createTownServices();
    step(t, few.g, CHECK_EVERY, hands(few.g));
    expect(t.asked!.get(few.ids[0])!.want.get("food")).toBe(4);
    expect(t.asked!.get(few.ids[0])!.full).toBeUndefined();
    // Enough of them, and nowhere to put the club.
    const { g, ids } = street(lots("intern", [8, 10, 12])), t2 = createTownServices();
    for (const id of ids) g.structures.get(id)!.shop = "bakery";
    const none = { ...hands(g, () => 0.4), canPlace: () => false };
    for (let s = 0; s < OPEN_GAP * 2; s += CHECK_EVERY) expect(step(t2, g, CHECK_EVERY, none)).toEqual([]);
    expect(t2.asked!.get(ids[0])!.full).toBe("nightlife");
  });

  test("the shop a street goes without is the first of what most of its homes lack", () => {
    const { g, ids } = street(lots("intern", [8, 10, 12]));
    const none = coverageOf(g, placesOf(g, createNetwork(g)));
    expect(serviceDef(shopWanted(g, "intern", ids, none))!.need).toBe("food");
    g.structures.get(ids[1])!.shop = "bakery";
    expect(serviceDef(shopWanted(g, "intern", ids, coverageOf(g, placesOf(g, createNetwork(g)))))!.need).toBe("nightlife");
  });

  test("a big service gets a building of its own, within reach of those lacking it", () => {
    const { g, ids } = street(lots("intern", [8, 10, 12]));
    g.structures.get(ids[0])!.shop = "bakery";
    // The second of nightlife's: the night club.
    const t = createTownServices(), h = hands(g, () => 0.4);
    const [open] = step(t, g, CHECK_EVERY, h);
    expect(open).toMatchObject({ kind: "open", service: "club" });
    const club = g.structures.get(open.structure)!;
    expect(club.def).toBe("club");
    const net = createNetwork(g), cover = coverageOf(g, placesOf(g, net));
    for (const id of ids) expect(cover.get(id)?.has("nightlife")).toBe(true);
  });

  test("a service with nobody of its kind near closes after CLOSE_AFTER — a building cleared, a shop shut", () => {
    const { g, ids } = street([["cafe", 20], ...lots("intern", [8])]);
    const house = g.structures.get(ids[1])!;
    house.shop = "vape";
    const t = createTownServices(), h = hands(g);
    for (let s = 0; s < CLOSE_AFTER - CHECK_EVERY; s += CHECK_EVERY) expect(step(t, g, CHECK_EVERY, h)).toEqual([]);
    const closed = step(t, g, CHECK_EVERY, h);
    expect(closed.map((e) => e.service).sort()).toEqual(["cafe", "vape"]);
    expect(h.cleared).toEqual([ids[0]]);
    expect(house.shop).toBeUndefined();
  });

  test("near is as far as a service serves: one reaching further is not closed over the homes it serves", () => {
    const { g, ids } = street([["cafe", 20], ["kit:vibe_coder.t0", 20 + RANGE + 1]]);
    const net = createNetwork(g), further = { range: RANGE + 2, more: () => 0 };
    // Served at the longer reach, and not at the plain one.
    const cover = coverageOf(g, placesOf(g, net), further.more, further.range);
    expect(cover.get(ids[1])?.has("coffee")).toBe(true);
    expect(coverageOf(g, placesOf(g, net)).get(ids[1])?.has("coffee") ?? false).toBe(false);
    const t = createTownServices(), h = hands(g);
    for (let s = 0; s < CLOSE_AFTER * 2; s += CHECK_EVERY) expect(stepTown(t, g, net, cover, CHECK_EVERY, h, further).filter((e) => e.kind === "close")).toEqual([]);
    expect(h.cleared).toEqual([]);
    // At the plain reach it serves nobody, and closes.
    const t2 = createTownServices();
    let closed: string[] = [];
    for (let s = 0; s < CLOSE_AFTER; s += CHECK_EVERY) closed = [...closed, ...stepTown(t2, g, net, coverageOf(g, placesOf(g, net)), CHECK_EVERY, h, { range: RANGE, more: () => 0 }).filter((e) => e.kind === "close").map((e) => e.service)];
    expect(closed).toEqual(["cafe"]);
  });

  test("a park off the roads is near the homes it serves, edge to edge: one a full reach to its east keeps it open", () => {
    const { g, ids } = street([["kit:10x_dev.t0", 10 + 2 + RANGE]]);
    const park = structureDef("park")!;
    expect([park.footprint.w, park.footprint.h]).toEqual([2, 2]);
    commit(g, createHistory(), placeCommand(g, park, 10, 0)!);
    const net = createNetwork(g), cover = coverageOf(g, placesOf(g, net));
    expect(cover.get(ids[0])?.has("quiet")).toBe(true);
    const t = createTownServices(), h = hands(g);
    for (let s = 0; s < CLOSE_AFTER * 2; s += CHECK_EVERY) expect(stepTown(t, g, net, cover, CHECK_EVERY, h, { range: RANGE, more: () => 0 }).filter((e) => e.kind === "close")).toEqual([]);
    expect(h.cleared).toEqual([]);
  });

  test("the town opens one thing at a time: neighbourhoods ready together take turns, OPEN_EVERY apart, the most wanting first", () => {
    const { g } = street([...lots("intern", [8, 10, 12, 14]), ...lots("intern", [26, 28, 30])], [5, 10]);
    // Two streets, not joined: two neighbourhoods, both ready at once.
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 10)] = 0;
    for (let x = 22; x < g.w; x++) g.paved[idx(g, x, 5)] = 0;
    for (let x = 22; x < g.w; x++) g.paved[idx(g, x, 10)] = 1;
    for (const s of g.structures.values()) if (s.x >= 22) s.y = 9;
    g.rev++;
    const t = createTownServices(), h = hands(g);
    const first = step(t, g, CHECK_EVERY, h);
    expect(first).toHaveLength(1);
    expect(g.structures.get(first[0].structure)!.x).toBeLessThan(20);
    for (let s = CHECK_EVERY; s < OPEN_EVERY; s += CHECK_EVERY) expect(step(t, g, CHECK_EVERY, h)).toEqual([]);
    const next = step(t, g, CHECK_EVERY, h);
    expect(next).toHaveLength(1);
    expect(g.structures.get(next[0].structure)!.x).toBeGreaterThan(20);
  });

  test("a service still being built counts: nobody near it opens the same need again while it goes up", () => {
    const { g, ids } = street(lots("intern", [8, 10, 12]));
    g.structures.get(ids[0])!.shop = "bakery";
    const t = createTownServices(), h = hands(g, () => 0.4);
    const [open] = step(t, g, CHECK_EVERY, h);
    expect(open.service).toBe("club");
    const club = g.structures.get(open.structure)!;
    club.build = { done: 0, need: 1, delivered: 0, deliveries: 1, cost: 0, priority: 2, updatedAt: 0 };
    // Long past the neighbourhood's wait, the club still a site: nothing more for nightlife.
    const later: string[] = [];
    for (let s = 0; s < OPEN_GAP * 3; s += CHECK_EVERY) for (const e of step(t, g, CHECK_EVERY, h)) later.push(e.service);
    expect(later.filter((sv) => ["bar", "club", "arcade"].includes(sv))).toEqual([]);
  });

  test("how near a need is to being met: those of one neighbourhood who want it and have none near", () => {
    const { g, ids } = street(lots("intern", [8, 10]));
    const net = createNetwork(g), most = () => wantedMost(g, net, coverageOf(g, placesOf(g, net)), "food");
    expect(most()).toBe(4); expect(wantedMost(g, net, new Map(), "quiet")).toBe(0);
    g.structures.get(ids[0])!.shop = "bakery";
    expect(most()).toBe(0);
  });

  test("streets apart are neighbourhoods apart", () => {
    const { g } = street(lots("intern", [8, 10]), [5, 10]);
    const h = createHistory();
    for (const x of [8, 10]) commit(g, h, placeCommand(g, structureDef("kit:intern.t0")!, x, 9)!);
    const doors = new Map<number, number>();
    for (const p of placesOf(g, createNetwork(g))) if (p.kind === "door" && p.structure !== undefined) doors.set(p.structure, p.y * g.w + p.x);
    const hoods = neighbourhoodsOf(g, streetsOf(g), doors);
    expect(hoods.map((n) => n.homes.length)).toEqual([2, 2]);
  });
});
