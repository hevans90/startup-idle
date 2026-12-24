import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { computeOfflineProgress, creditOpenGap } from "../../game/offline-progress";
import { mapPutAway, mapPutBack, seenAgain, settleMapAway, wakeMapClocks } from "../../game/pause-clocks";
import { noteHidden, takeHidden } from "../../state/presence";
import { setAwayBuilder } from "../../game/world-ready";
import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { useFounderStore } from "../../state/founder.store";
import { useGeneratorStore } from "../../state/generators.store";
import { useMoneyStore } from "../../state/money.store";
import { useSessionStore } from "../../state/session.store";
import { getTown, useWorldStore } from "../../state/world.store";
import type { Mover } from "../agents/town";
import { hadStruck, keepTown, restoreTown } from "../events/keep";
import { damage, damageOf, isDamaged, REPAIR_SECONDS } from "../events/damage";
import { houseWork, setHouseWork } from "../events/closures";
import type { GameEvent } from "../events/events";
import { createGrid, fillTerrain, idx } from "../grid";
import { INITIAL_TERRAIN_PALETTE } from "../../state/world.store";
import { commit, createHistory } from "../edit/commands";
import { foundPlayedProjects } from "../play-wiring";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { awayWorks } from "./away";
import { contractBuild } from "./contracts";

const HOUR = 3600_000, PRICE = 100_000;
const money = () => useMoneyStore.getState().money.toNumber();
const grid = () => useWorldStore.getState().grid;
let unwire = () => {};

/** A company of fifty interns, and a lab ordered at `at` for `PRICE`, none of it paid. */
function company(at: number) {
  resetAllGameStores();
  useFounderStore.getState().chooseFounder("bootstrapper");
  useGeneratorStore.setState((s) => ({ generators: s.generators.map((g) => (g.id === "intern" ? { ...g, amount: 50 } : g)) }));
  return ground(at);
}
function ground(at: number) {
  const g = createGrid(24, 24);
  fillTerrain(g, 1);
  for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
  commit(g, createHistory(), placeCommand(g, structureDef("lab")!, 4, 6)!);
  useWorldStore.getState().loadGrid(g, INITIAL_TERRAIN_PALETTE);
  useWorldStore.getState().setPlaying(true);
  const site = [...grid().structures.values()].find((s) => s.def === "lab")!;
  site.build = contractBuild("lab", PRICE, at)!;
  return site;
}

beforeEach(() => { localStorage.clear(); unwire = setAwayBuilder(awayWorks); });
afterEach(() => { unwire(); useWorldStore.getState().setPlaying(false); resetAllGameStores(); });

describe("a site ordered before leaving", () => {
  test("is built out of what the time away earns, each load paid for once", () => {
    const now = Date.now(), left = now - 8 * HOUR;
    company(left);
    useSessionStore.setState({ lastSeenAt: left });
    const without = computeOfflineProgress(now)!.money.toNumber();

    const site = company(left);
    // (Told by the map as it is mounted: nothing yet, for there is nothing to pay with.)
    useSessionStore.setState({ lastSeenAt: left });
    foundPlayedProjects();
    expect(site.build).toMatchObject({ done: 0, delivered: 0 });
    const had = money(), summary = computeOfflineProgress(now)!;
    expect(site.build).toBeUndefined();
    expect(summary.building.toNumber()).toBeCloseTo(PRICE, 2);
    expect(summary.built).toEqual({ opened: [], under: [], others: 1 });
    expect(money() - had).toBeCloseTo(summary.money.toNumber() - PRICE, 1);
    expect(summary.money.toNumber() / without).toBeCloseTo(1, 1);
  });

  test("stops where the money really ran out, and never works longer than it was away", () => {
    const now = Date.now(), left = now - 60_000;
    const site = company(left);
    site.build!.cost = 1e12;
    useSessionStore.setState({ lastSeenAt: left });
    computeOfflineProgress(now);
    expect(site.build).toMatchObject({ done: 0, delivered: 0 });
    // Rich, and away for less than it takes: as far as a minute's work goes.
    const rich = company(left);
    useMoneyStore.getState().increaseMoney(1e9);
    useSessionStore.setState({ lastSeenAt: left });
    computeOfflineProgress(now);
    expect(rich.build!.done).toBeGreaterThan(0);
    expect(rich.build!.done).toBeLessThanOrEqual(60 * 6 + 1e-6);
  });

  test("with the map still up, a load already on the road is not bought again, and nobody is left at work on it", () => {
    const now = Date.now(), left = now - 8 * HOUR;
    const site = company(now), loads = site.build!.deliveries;
    site.build!.delivered = 1;
    getTown().movers.push({ id: 901, kind: "truck", job: { site: site.id, role: "truck" } } as Mover, { id: 902, kind: "person", job: { site: site.id, role: "working" } } as Mover);
    useMoneyStore.getState().increaseMoney(1e9);
    const had = money();
    // (Stamped again as it woke, before the time is worked out.)
    seenAgain(left, now - left, now);
    expect(site.build).toBeUndefined();
    expect(had - money()).toBeCloseTo((PRICE / loads) * (loads - 2), 2);
    expect(getTown().movers.filter((m) => m.id > 900)).toEqual([]);
  });
});

describe("a tab hidden", () => {
  test("an event warned of before it has the time left it had", () => {
    const now = Date.now(), hid = now - 30 * 60_000;
    company(now);
    restoreTown(now);
    useWorldStore.getState().setEvents([{ id: 1, kind: "river-flood", phase: "warning", strikesAt: hid + 45_000, choices: [], title: "", text: "", where: { x: 1, y: 1 } }]);
    seenAgain(hid, now - hid, now);
    expect(useWorldStore.getState().events[0].strikesAt).toBe(now + 45_000);
  });
});

describe("the machine asleep", () => {
  const warned = (at: number): GameEvent => ({ id: 1, kind: "river-flood", phase: "warning", strikesAt: at + 45_000, choices: [], title: "", text: "", where: { x: 1, y: 1 } });

  test("in view, an event has the time left it had: moved on once, by the frame or the tick, whichever is first", () => {
    // (Later than any tab was seen in the tests before it.)
    const now = Date.now() + 100 * HOUR, slept = now - HOUR;
    company(now);
    restoreTown(now);
    useWorldStore.getState().setEvents([warned(slept)]);
    useGeneratorStore.setState({ globalLastTick: slept });
    wakeMapClocks(now);
    wakeMapClocks(now);
    creditOpenGap(now);
    wakeMapClocks(now);
    expect(useWorldStore.getState().events[0].strikesAt).toBe(now + 45_000);
  });

  test("in a hidden tab, what it was credited with is not built again when the tab is seen", () => {
    const now = Date.now(), hid = now - HOUR;
    const site = company(hid);
    useMoneyStore.getState().increaseMoney(1e9);
    site.build!.need = 1e9;
    noteHidden(hid);
    useGeneratorStore.setState({ globalLastTick: hid });
    creditOpenGap(now);
    const once = site.build!.done;
    expect(once).toBeGreaterThan(0);
    const h = takeHidden()!;
    seenAgain(h.at, now - h.at, now, { at: h.workAt, ms: now - h.workAt });
    expect(site.build!.done).toBe(once);
  });
});

describe("the town's troubles, kept", () => {
  const event = (now: number): GameEvent => ({
    id: 7, kind: "heatwave", title: "Heatwave", text: "", where: { x: 4, y: 6 }, phase: "active", strikesAt: null, endsAt: now + 90_000,
    choices: [{ id: "pumps", label: "Pumps", price: 600 } as GameEvent["choices"][number]], chosen: "pumps", by: "you",
  });
  /** The page loaded again: the store read back, and the map another object. */
  const reload = async () => {
    delete ground(Date.now()).build;
    useWorldStore.setState({ events: [] });
    await useSessionStore.persist.rehydrate();
  };

  test("an event, its paid answer, the damage and a strike are there after a reload", async () => {
    const now = Date.now(), site = company(now);
    restoreTown(now);
    delete site.build;
    damage(grid(), [site.id], "quake");
    setHouseWork([site.id], 0.4, now + HOUR);
    useWorldStore.getState().setEvents([event(now)]);
    await reload();
    expect(useWorldStore.getState().events).toEqual([]);
    expect(isDamaged(site.id)).toBe(true); // (the old map's, till the new one's is put back)
    restoreTown(now + 5_000);
    const [e] = useWorldStore.getState().events;
    expect(e).toMatchObject({ id: 7, chosen: "pumps", by: "you" });
    // Its end as far off as it was; the crew five seconds on.
    expect(Math.abs(e.endsAt! - (now + 95_000))).toBeLessThan(1000);
    expect(hadStruck(7)).toBe(true);
    expect(damageOf(site.id)).toBe("quake");
    expect(houseWork(site.id)).toBe(0.4);
  });

  test("shut from a hidden tab, or with the map put away as well, an event has the time it had when it was last seen", async () => {
    const MIN = 60_000;
    for (const away of [false, true]) {
      const t = Date.now();
      company(t);
      restoreTown(t);
      useWorldStore.getState().setEvents([event(t)]);
      if (away) mapPutAway(t);
      noteHidden(t);
      // (Saved every few seconds, hidden or not.)
      settleMapAway(t + 10 * MIN);
      keepTown(t + 10 * MIN);
      await reload();
      restoreTown(t + 20 * MIN);
      expect(useWorldStore.getState().events[0].endsAt).toBe(t + 20 * MIN + 90_000);
      takeHidden();
      if (away) { useWorldStore.setState({ events: [] }); mapPutBack(t); }
    }
  });

  test("seen again and the map put back, the time hidden under it is counted once", () => {
    const t = Date.now(), end = t + 10 * 60_000;
    company(t);
    restoreTown(t);
    useWorldStore.getState().setEvents([event(t)]);
    mapPutAway(t);
    noteHidden(t);
    const h = takeHidden()!;
    seenAgain(h.at, end - h.at, end);
    wakeMapClocks(end);
    mapPutBack(end);
    expect(useWorldStore.getState().events[0].endsAt).toBe(end + 90_000);
    keepTown(end);
    expect(useSessionStore.getState().town!.at).toBe(end);
  });

  test("the crew goes on while the page is shut; and another company's are not put back", async () => {
    const now = Date.now(), site = company(now);
    restoreTown(now);
    damage(grid(), [site.id], "quake");
    keepTown(now);
    await reload();
    restoreTown(now + (REPAIR_SECONDS + 1) * 1000);
    expect(isDamaged(site.id)).toBe(false);

    company(now);
    restoreTown(now);
    useWorldStore.getState().setEvents([event(now)]);
    expect(useSessionStore.getState().town?.events.length).toBe(1);
    await reload();
    useSessionStore.setState({ incorporatedAt: now + 12345 });
    restoreTown(now);
    expect(useWorldStore.getState().events).toEqual([]);
  });

  test("a save from before any of it was kept loads as it was", async () => {
    company(Date.now());
    const saved = JSON.parse(localStorage.getItem("session")!);
    delete saved.state.town;
    saved.state.routes = 2;
    localStorage.setItem("session", JSON.stringify(saved));
    await useSessionStore.persist.rehydrate();
    restoreTown();
    expect(useWorldStore.getState().events).toEqual([]);
    expect(useSessionStore.getState().routes).toBe(2);
  });
});
