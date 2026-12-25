/** AN EVENT'S ANSWER: a crew's is kept and not sent late, and what it says it brings, it brings. */
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import { offerPremiumNow, OFFER_PREMIUM } from "../../game/acquisition";
import { setHousingReader } from "../../game/housing";
import { resetAllGameStores, resetRunStores } from "../../simulation/reset-game-stores";
import { report, useCommsStore } from "../../state/comms.store";
import { useFounderStore } from "../../state/founder.store";
import { useGeneratorStore } from "../../state/generators.store";
import { useWorldStore } from "../../state/world.store";
import { MEMOS, pickMemo } from "../ai/memos";
import { createGrid, idx } from "../grid";
import { keepWildfire, keptWildfire, restoreWildfire, savedWildfire, startWildfire } from "../vegetation/wildfire";
import { EVENT_DEFS } from "./defs";
import { CONVOY, CONVOY_MS } from "./defs/convoy";
import { FLOOD } from "./defs/flood";
import { JOB_FAIR } from "./defs/sponsor-events";
import { keptAs, stepEvents, type GameEvent, type TownView } from "./events";

const view = (o: Partial<TownView>): TownView => ({ now: 0, port: { x: 1, y: 1 }, river: { x: 1, y: 1 }, routes: 0, convoy: { calls: 1, earned: 1 }, flooded: 0, evacuated: new Set(), owned: { intern: 40 }, money: 0, ...o }) as unknown as TownView;
const active = (kind: GameEvent["kind"], o: Partial<GameEvent> = {}): GameEvent => ({ id: 1, kind, phase: "active", title: "", text: "", where: { x: 1, y: 1 }, strikesAt: null, endsAt: CONVOY_MS, choices: [], ...o }) as GameEvent;
const choice = (e: GameEvent, v: TownView, id: string) => stepEvents([e], v, EVENT_DEFS).events[0].choices.find((c) => c.id === id)!;

beforeEach(() => resetAllGameStores());
afterEach(() => { setSystemTime(); useWorldStore.setState({ events: [] }); resetAllGameStores(); });

describe("a crew's answer", () => {
  test("can be given as it begins, and not at its end", () => {
    const e = active("convoy", { chosen: "usual" });
    expect(choice(e, view({ now: 5000 }), "hands").unavailable).toBeUndefined();
    expect(choice(e, view({ now: CONVOY_MS - 1500 }), "hands").unavailable).toBe("Too late");
  });
  test("is kept while they are out", () => {
    const e = active("convoy", { chosen: "hands", choices: CONVOY.choices.map((c) => ({ id: c.id, label: c.label, crew: c.crew })) });
    expect(keptAs(e)).toBeDefined();
    expect(keptAs({ ...e, phase: "warning" })).toBeUndefined();
    expect(keptAs({ ...e, chosen: "usual" })).toBeUndefined();
  });
  test("no sandbags once the water is in, and whoever was put out is out of temper", () => {
    expect(choice(active("river-flood", { chosen: "evacuate", endsAt: FLOOD.activeMs }), view({ now: 1000, flooded: 3 }), "sandbags").unavailable).toBeDefined();
    expect(FLOOD.outcome(active("river-flood", { chosen: "sandbags", hit: 3 }), view({ evacuated: new Set(["intern"]) as never })).then).toBeDefined();
  });
});

describe("interns with nowhere to sleep", () => {
  const beds = (n: number) => setHousingReader((() => ({ intern: n, vibe_coder: 0, "10x_dev": 0 })) as never);
  const own = (n: number) => useGeneratorStore.setState((s) => ({ generators: s.generators.map((g) => (g.id === "intern" ? { ...g, amount: n } : g)) }));
  afterEach(() => beds(1e6));
  test("do not sign up at the job fair", () => {
    own(40); beds(40);
    expect(JOB_FAIR.outcome(active("job-fair", { chosen: "stand" }), view({})).text).not.toContain("5 interns");
    beds(43);
    expect(JOB_FAIR.outcome(active("job-fair", { chosen: "stand" }), view({})).text).toContain("3 interns");
  });
  test("and are not what the AI says it hired", () => {
    const hired = MEMOS.find((m) => m.id === "hired")!;
    own(40); beds(40);
    expect(hired.can!()).toBe(false);
    beds(60);
    expect(hired.can!()).toBe(true);
    useFounderStore.setState({ onlyGenerator: "vibe_coder" });
    expect(hired.can!()).toBe(false);
    for (let k = 0; k < 20; k++) expect(pickMemo("colleague", () => k / 20)?.id).not.toBe("hired");
  });
});

test("an acquirer's premium is the live offer's: gone with it, and there after a reload", () => {
  setSystemTime(1000);
  const offer = active("offer", { chosen: "accept", endsAt: 61_000 });
  useWorldStore.setState({ events: [offer] });
  expect(offerPremiumNow()).toBe(OFFER_PREMIUM);
  setSystemTime(61_001);
  expect(offerPremiumNow()).toBe(1);
  useWorldStore.setState({ events: [{ ...offer, endsAt: 90_000 }] });
  expect(offerPremiumNow()).toBe(OFFER_PREMIUM);
  useWorldStore.setState({ events: [{ ...offer, endsAt: 90_000, chosen: "hold" }] });
  expect(offerPremiumNow()).toBe(1);
});

test("the last company's messages go with it; the log only with the game", () => {
  report("x", { sticky: true });
  resetRunStores();
  expect(useCommsStore.getState().live).toHaveLength(0);
  expect(useCommsStore.getState().log.length).toBeGreaterThan(0);
  report("y", { sticky: true });
  resetAllGameStores();
  expect(useCommsStore.getState().live).toHaveLength(0);
  expect(useCommsStore.getState().log.some((l) => l.text === "y")).toBe(false);
});

test("a wildfire is kept as it burns", () => {
  const g = createGrid(20, 20), fire = startWildfire(g, 5, 5);
  fire.burning.set(idx(g, 6, 5), 9); fire.burnt = 40;
  keepWildfire(g, { event: 7, fire, built: new Set([3]) });
  const saved = JSON.parse(JSON.stringify(savedWildfire(g)));
  const h = createGrid(20, 20);
  restoreWildfire(h, saved);
  expect(keptWildfire(h, 7)!.fire.burning.size).toBe(2);
  expect(keptWildfire(h, 7)!.fire.burnt).toBe(40);
  expect(keptWildfire(h, 8)).toBeNull();
});
