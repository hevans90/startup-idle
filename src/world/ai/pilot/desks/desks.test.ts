import { afterEach, describe, expect, test } from "bun:test";

import { resetAllGameStores } from "../../../../simulation/reset-game-stores";
import { useInnovationStore } from "../../../../state/innovation.store";
import { useMoneyStore } from "../../../../state/money.store";
import { MANDATES, useValuationStore } from "../../../../state/valuation.store";
import { useWorldStore } from "../../../../state/world.store";
import { mapRiver } from "../../../boats/river";
import { EVENT_DEFS } from "../../../events/defs";
import { setTownView, startEvent, type TownView } from "../../../events/events";
import { createGrid, fillTerrain, idx, setHeight, setPaved } from "../../../grid";
import { isPaved } from "../../../roads/mask";
import { structureDef } from "../../../structures/def";
import { validatePlacement } from "../../../structures/place";
import type { Purse } from "../chooser";
import { MANAGER_SHARE, cultureDesk } from "./culture";
import { eventsDesk } from "./events";
import { roadTo } from "./harbour";
import { machineDesk } from "./machine";

afterEach(() => { resetAllGameStores(); setTownView(null); useWorldStore.getState().setEvents([]); });

const purse = (more: Partial<Purse> = {}): Purse => ({ money: 1e6, income: 100, reserve: 0, innovation: 0, innovationRate: 0, ...more });
/** Enough of the town for an earthquake to be drawn and answered. */
const view = { now: 0, income: 100, owned: {}, hq: { x: 5, y: 5 } } as unknown as TownView;

describe("the Events desk", () => {
  test("answers a card the moment it comes, free and urgent: the event's default with no scene to judge by", () => {
    const e = startEvent(EVENT_DEFS.earthquake, view, 1)!;
    useWorldStore.getState().setEvents([e]);
    const [job] = eventsDesk().propose(purse());
    expect(job).toMatchObject({ id: "event:1", urgent: true, cost: 0 });
    expect(job.says).toContain("Carry on");
    expect(job.run()).toEqual({ ok: true });
    expect(useWorldStore.getState().events[0].chosen).toBe("carry-on");
    // Answered: nothing more to do.
    expect(eventsDesk().propose(purse())).toEqual([]);
  });

  test("with the town in view, the event's own answer for AI mode", () => {
    const e = startEvent(EVENT_DEFS.earthquake, view, 2)!;
    useWorldStore.getState().setEvents([e]);
    setTownView(view);
    // Bracing is paid for: with nothing in the bank it would be the default again.
    expect(eventsDesk().propose(purse())[0].says).toContain("Carry on");
    useMoneyStore.getState().increaseMoney(1e6);
    expect(eventsDesk().propose(purse())[0].says).toContain("Brace");
  });
});

describe("the Culture desk", () => {
  const open = () => useInnovationStore.setState((s) => ({ unlocks: { ...s.unlocks, managers: { ...s.unlocks.managers, unlocked: true } } }));

  test("assigns a manager when the next costs little of the innovation in hand, and not otherwise", () => {
    open();
    useInnovationStore.getState().increaseInnovation(1000);
    const have = () => useInnovationStore.getState().innovation.toNumber();
    const job = cultureDesk().propose(purse({ innovation: have() })).find((j) => j.id.startsWith("manager:"))!;
    expect(job).toMatchObject({ costs: "innovation", cost: 1 });
    expect(job.run()).toEqual({ ok: true });
    expect(have()).toBe(999);
    // The first of each costs 1: with 10 in hand that is over the share.
    expect(1).toBeGreaterThan(10 * MANAGER_SHARE);
    expect(cultureDesk().propose(purse({ innovation: 10 })).some((j) => j.id.startsWith("manager:"))).toBe(false);
  });

  test("the amount the player assigns by is left as they chose it", () => {
    open();
    useInnovationStore.getState().increaseInnovation(1000);
    useInnovationStore.getState().setAssignment("max");
    const job = cultureDesk().propose(purse({ innovation: 1000 })).find((j) => j.id.startsWith("manager:"))!;
    expect(job.run()).toEqual({ ok: true });
    expect(useInnovationStore.getState().innovation.toNumber()).toBe(999);
    expect(useInnovationStore.getState().assignment).toBe("max");
  });

  test("with the managers not open, none", () => {
    expect(cultureDesk().propose(purse({ innovation: 1e6 })).some((j) => j.id.startsWith("manager:"))).toBe(false);
  });

  test("passes a mandate the valuation in hand buys", () => {
    expect(cultureDesk().propose(purse()).some((j) => j.id.startsWith("mandate:"))).toBe(false);
    const cheapest = Math.min(...MANDATES.map((m) => useValuationStore.getState().getMandateCost(m.id).toNumber()));
    useValuationStore.getState().increaseValuation(cheapest);
    const job = cultureDesk().propose(purse()).find((j) => j.id.startsWith("mandate:"))!;
    expect(job.cost).toBe(0);
    expect(job.run()).toEqual({ ok: true });
    expect(Object.values(useValuationStore.getState().mandateLevels).reduce((a, n) => a + n, 0)).toBe(1);
  });
});

describe("the Machine desk", () => {
  test("has nothing to do before the Data Centre stands", () => {
    expect(machineDesk().propose(purse({ innovation: 1e9 }))).toEqual([]);
  });

  test("what had nowhere to go is offered again once the map has somewhere", async () => {
    const { useFounderStore } = await import("../../../../state/founder.store");
    const { commit, createHistory } = await import("../../../edit/commands");
    const { placeCommand } = await import("../../../structures/place");
    useFounderStore.setState({ selectedFounderId: "model" as never });
    // A Data Centre and no street: nothing of its own can stand anywhere.
    const g0 = createGrid(30, 16);
    fillTerrain(g0, 1);
    commit(g0, createHistory(), placeCommand(g0, { ...structureDef("datacentre")!, placement: undefined }, 10, 2)!);
    useWorldStore.getState().loadGrid(g0, [null]);
    const g = useWorldStore.getState().grid, desk = machineDesk();
    const farm = () => desk.propose(purse()).find((j) => j.id === "machine:gpu-farm");
    expect(farm()!.run()).toMatchObject({ ok: false, because: "nowhere within reach of the Data Centre" });
    for (let k = 0; k < 8; k++) expect(farm()).toBeUndefined();
    // A street laid by it: the same grid, changed. It is looked at again, and the farm offered.
    for (let x = 0; x < g.w; x++) setPaved(g, x, 5, 1);
    let again;
    for (let k = 0; k < 8 && !again; k++) again = farm();
    expect(again?.at).toBeDefined();
  });
});

describe("a road to the water's edge", () => {
  /** A river down the west edge, and one street a long way east of it. */
  function bank() {
    const g = createGrid(32, 16);
    fillTerrain(g, 1);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { setHeight(g, x, y, x <= 3 ? -2 : 2); if (x <= 3) g.pool[idx(g, x, y)] = 4; }
    for (let y = 4; y <= 10; y++) setPaved(g, 20, y, 1);
    // Water come in at its head makes it a river. @see mapRiver
    g.inflow[idx(g, 1, 0)] = 1;
    return g;
  }

  test("is the shortest from a street to where the Harbour could stand, and makes room for it", () => {
    const g = bank(), def = structureDef("harbour")!;
    const rules = { needsRoad: true, rivers: mapRiver(g, (i) => (g.pool[i] ? 2 : 0)) };
    // Nowhere yet: nothing by the river has a road beside it.
    let any = false;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) any ||= validatePlacement(g, def, x, y, rules).ok;
    expect(any).toBe(false);
    const route = roadTo(g, def, rules)!;
    expect(route).not.toBeNull();
    // From beside the street, a tile at a time, to beside the site.
    expect(Math.abs(route.path[0].x - 20)).toBe(1);
    for (let i = 1; i < route.path.length; i++) expect(Math.abs(route.path[i].x - route.path[i - 1].x) + Math.abs(route.path[i].y - route.path[i - 1].y)).toBe(1);
    for (const c of route.path) { expect(isPaved(g, c.x, c.y)).toBe(false); setPaved(g, c.x, c.y, 1); }
    expect(validatePlacement(g, def, route.at.x, route.at.y, rules).ok).toBe(true);
  });

  test("none with no street to come from", () => {
    const g = bank();
    for (let y = 4; y <= 10; y++) setPaved(g, 20, y, 0);
    expect(roadTo(g, structureDef("harbour")!, { needsRoad: true, rivers: mapRiver(g, (i) => (g.pool[i] ? 2 : 0)) })).toBeNull();
  });
});

describe("its own desk", () => {
  test("its takeovers announced are jobs waiting out their warning; cancelled, refused and countered", async () => {
    const { ownDesk, ownCancel } = await import("./own");
    const { getAiRunner } = await import("../../ai-runner");
    const { useCounterStore } = await import("../../../../state/counter.store");
    const { useSessionStore } = await import("../../../../state/session.store");
    const { useFounderStore } = await import("../../../../state/founder.store");
    const { commit, createHistory } = await import("../../../edit/commands");
    const { placeCommand } = await import("../../../structures/place");
    useFounderStore.setState({ selectedFounderId: "hacker" as never });
    const g = createGrid(30, 16);
    fillTerrain(g, 1);
    commit(g, createHistory(), placeCommand(g, { ...structureDef("kit:intern.t0")!, placement: undefined }, 14, 13)!);
    useWorldStore.getState().loadGrid(g, [null]);
    const r = getAiRunner();
    r.pending = [{ action: { kind: "convert", at: { x: 14, y: 13 }, into: "ai-node", why: "" }, def: "kit:intern.t0", until: Date.now() + 30_000 }];
    const jobs = ownDesk().propose(purse());
    expect(jobs.map((j) => j.id)).toEqual(["take:14,13"]);
    expect(jobs[0].needs?.[0].says).toMatch(/^its warning, 0:(29|30)$/);
    // Its drone out, the job names the building taken, not what it becomes.
    const pending = r.pending;
    r.pending = [];
    r.jobs = [{ action: pending[0].action, from: { x: 0, y: 0 }, to: { x: 14, y: 13 }, t: 0, fly: 1 }];
    expect(ownDesk().propose(purse()).map((j) => j.says)).toEqual([`Taking the ${structureDef("kit:intern.t0")!.name.toLowerCase()}`]);
    r.jobs = [];
    r.pending = pending;
    expect(ownCancel("take:14,13")).toBeNull();
    expect(r.pending.length).toBe(0);
    expect(useSessionStore.getState().aiRefused).toEqual([{ x: 14, y: 13 }]);
    expect(useCounterStore.getState().open?.refused).toEqual({ x: 14, y: 13 });
    useCounterStore.getState().close();
    r.pending = [];
  });

  test("a cancel is of the job it names, and not of a drone flying past it", async () => {
    const { ownCancel } = await import("./own");
    const { getAiRunner } = await import("../../ai-runner");
    const r = getAiRunner();
    const out = (x: number, y: number, t: number) => ({ action: { kind: "place" as const, def: "ai-node", at: { x, y }, why: "" }, from: { x: 0, y: 0 }, to: { x, y }, t, fly: 10 });
    try {
      r.pending = [];
      // The first is on its way to (20, 20) and over (10, 10) now.
      r.jobs = [out(20, 20, 5), out(10, 10, 1)];
      const far = r.jobs[0];
      expect(ownCancel("own:place@10,10")).toBeTruthy();
      expect(r.jobs).toEqual([far]);
      expect(ownCancel("own:place@10,10")).toBeNull();
      expect(r.jobs).toEqual([far]);
    } finally { r.jobs = []; }
  });

  test("a name written in capitals keeps them; and the Rogue's takeover is not said to be refused, nor shown cancelled", async () => {
    const { ownDesk, ownCancel, ownHeld } = await import("./own");
    const { getAiRunner } = await import("../../ai-runner");
    const { useFounderStore } = await import("../../../../state/founder.store");
    const { useGenerationStore } = await import("../../../../state/generation.store");
    const { commit, createHistory } = await import("../../../edit/commands");
    const { placeCommand } = await import("../../../structures/place");
    useFounderStore.setState({ selectedFounderId: "hacker" as never });
    const g = createGrid(30, 16);
    fillTerrain(g, 1);
    commit(g, createHistory(), placeCommand(g, { ...structureDef("office-intern")!, placement: undefined }, 14, 12)!);
    useWorldStore.getState().loadGrid(g, [null]);
    const r = getAiRunner();
    try {
      r.pending = [{ action: { kind: "convert", at: { x: 14, y: 12 }, into: "gpu-farm", why: "" }, def: "office-intern", until: Date.now() + 30_000 }];
      r.jobs = [{ action: { kind: "place", def: "ai-node", at: { x: 4, y: 4 }, why: "" }, from: { x: 0, y: 0 }, to: { x: 4, y: 4 }, t: 0, fly: 1 }];
      const [take, build] = ownDesk().propose(purse());
      expect(take.why).toBe("It becomes a GPU farm. Cancel to refuse.");
      expect(build.says).toBe("Building AI node");
      expect(ownHeld("take:14,12")).toBe(false);
      useGenerationStore.setState({ nature: { id: "rogue", level: 1 } } as never);
      expect(ownDesk().propose(purse())[0].why).toBe("It becomes a GPU farm.");
      // Not refused, so not to be shown cancelled; a job that is not its own, or one it can be refused, is.
      expect(ownHeld("take:14,12")).toBe(true);
      expect(ownHeld("own:place@4,4")).toBe(false);
      expect(ownHeld("hire:intern")).toBe(false);
      expect(ownCancel("take:14,12")).toBeNull();
      expect(r.pending.length).toBe(1);
    } finally {
      r.pending = [];
      r.jobs = [];
    }
  });

  test("the story's ask is leaned toward, as a goal is", async () => {
    const { tiltOf, GOAL_LEAN } = await import("../pilot");
    const job = { id: "x", desk: "town", says: "", why: "", cost: 1, gain: 1, puts: "park", run: () => ({ ok: true as const }) } as const;
    expect(tiltOf("grow", "park")(job)).toBe(GOAL_LEAN);
    expect(tiltOf("grow", null)(job)).toBe(1);
  });
});
