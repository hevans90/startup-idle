import { afterEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { useMoneyStore } from "../../state/money.store";
import { useWorldStore } from "../../state/world.store";
import { buildCost } from "../../game/build-cost";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx, type Grid } from "../grid";
import { rackReading } from "../projects/racks";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { demolishAt, paveRoad, placeStructure } from "../play/build-actions";
import { useSessionStore } from "../../state/session.store";
import { useGeneratorStore } from "../../state/generators.store";
import { useGenerationStore } from "../../state/generation.store";
import { CATCH_UP, DRONE_SPEED, aiPace, catchUpAi, createAiRunner, droneAt, stepAi } from "./ai-runner";
import { chooseAction, perform, resetPlanner, targetOf, type AiAction } from "./planner";
import { priceOfAi } from "./wallet";
import { roadCost } from "../../game/build-cost";

/** A road along row 5 and a finished Data Centre north of it, loaded into the game. */
function town() {
  const g = createGrid(30, 14);
  fillTerrain(g, 1);
  for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
  commit(g, createHistory(), placeCommand(g, structureDef("datacentre")!, 10, 2)!);
  useWorldStore.getState().loadGrid(g, [null]);
  useWorldStore.setState({ playing: true });
  return useWorldStore.getState().grid;
}

/** The income as the store works it out: a test that says what it is must not say it for the next file. */
const incomeAsItIs = useGeneratorStore.getState().getMoneyPerSecond;

afterEach(() => {
  useWorldStore.setState({ playing: false, roadWorks: false });
  useGeneratorStore.setState({ getMoneyPerSecond: incomeAsItIs });
  resetAllGameStores();
});

describe("the AI's pace", () => {
  test("is the share of agents running, faster with hangars, nothing with none", () => {
    const g = createGrid(8, 8);
    expect(aiPace(g, { stage: "manager", running: 0, agents: 10 }, 10)).toBe(0);
    expect(aiPace(g, { stage: "manager", running: 5, agents: 10 }, 10)).toBe(5);
    g.structures.set(1, { id: 1, def: "drone-hangar", x: 0, y: 0, w: 2, h: 2 });
    expect(aiPace(g, { stage: "manager", running: 10, agents: 10 }, 10)).toBe(12.5);
  });

  test("stands still before the Colleague stage, and sends drones out after", () => {
    const g = town();
    const r = createAiRunner();
    stepAi(r, g, { stage: "assistant", running: 10, agents: 10 }, 1000, 0);
    expect(r.jobs.length).toBe(0);
    useMoneyStore.setState({ money: new Decimal(1e9) });
    // A wallet to spend, and an income it is a share of: something that drinks keeps a main's price in hand. @see mainReserve
    useGeneratorStore.setState({ getMoneyPerSecond: () => 1000 } as never);
    useSessionStore.setState({ aiWallet: 1e6 });
    stepAi(r, g, { stage: "colleague", running: 10, agents: 10 }, 61, 0, () => 0.5);
    expect(r.jobs.length + r.log.length).toBeGreaterThan(0);
    expect(CATCH_UP).toBeGreaterThan(0);
  });
});

describe("a drone", () => {
  test("flies out at its speed, then scans", () => {
    const job = { action: { kind: "lift" as const, at: { x: 10, y: 0 }, why: "" }, from: { x: 0, y: 0 }, to: { x: 10, y: 0 }, t: 0, fly: 10 / DRONE_SPEED };
    job.t = job.fly / 2;
    expect(droneAt(job)).toEqual({ x: 5, y: 0, scanning: false });
    job.t = job.fly + 0.1;
    expect(droneAt(job).scanning).toBe(true);
    expect(targetOf(job.action)).toEqual({ x: 10, y: 0 });
  });
});

describe("the AI builds as a player builds", () => {
  test("its own buildings are free and run agents; a lot is paid for; a refusal changes nothing", () => {
    const g = town();
    expect(buildCost("ai-node")!.toNumber()).toBe(0);
    useMoneyStore.setState({ money: new Decimal(0) });
    expect(placeStructure("ai-node", { x: 20, y: 4 })).toBe(true);
    expect(rackReading(g).powered + rackReading(g).unpowered).toBeGreaterThan(0);
    // No money: a lot is refused, and nothing changes.
    const rev = useWorldStore.getState().revision;
    expect(placeStructure("kit:intern.t0", { x: 22, y: 4 })).toBe(false);
    expect(useWorldStore.getState().revision).toBe(rev);
    // What the player had in hand is put back.
    useWorldStore.setState({ tool: "inspect" });
    demolishAt({ x: 20, y: 4 });
    expect(useWorldStore.getState().tool).toBe("inspect");
  });

  test("a house taken over becomes a node", () => {
    const g = town();
    useMoneyStore.setState({ money: new Decimal(1e9) });
    useWorldStore.getState().settleHousing?.({}, {});
    expect(placeStructure("kit:intern.t0", { x: 25, y: 4 })).toBe(true);
    expect(perform({ kind: "convert", at: { x: 25, y: 4 }, into: "ai-node", why: "" })).toBe(true);
    expect([...g.structures.values()].some((s) => s.def === "ai-node" && s.x === 25)).toBe(true);
  });

  test("it lays road, paying for each tile", () => {
    town();
    useMoneyStore.setState({ money: new Decimal(1e9) });
    const before = useMoneyStore.getState().money.toNumber();
    expect(paveRoad({ x: 3, y: 6 }, { x: 3, y: 9 })).toBe(true);
    expect(useMoneyStore.getState().money.toNumber()).toBeLessThan(before);
  });
});

/** A town with more to it: a street south from the main road down column 11 to row `end`, and houses as given. */
function suburb(end: number, houses: readonly [number, number][], shape?: (g: Grid) => void) {
  const g = createGrid(30, 24);
  fillTerrain(g, 1);
  for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
  for (let y = 6; y <= end; y++) g.paved[idx(g, 11, y)] = 1;
  const history = createHistory();
  commit(g, history, placeCommand(g, structureDef("datacentre")!, 10, 2)!);
  for (const [x, y] of houses) commit(g, history, placeCommand(g, { ...structureDef("kit:intern.t0")!, placement: undefined }, x, y)!);
  shape?.(g);
  useWorldStore.getState().loadGrid(g, [null]);
  useWorldStore.setState({ playing: true });
  useMoneyStore.setState({ money: new Decimal(1e9) });
  // No income, so no wallet to fill: nothing is saved for in place of the job asked after. @see savingFor
  useGeneratorStore.setState({ getMoneyPerSecond: () => 0 } as never);
  resetPlanner();
  return useWorldStore.getState().grid;
}
const only = (kind: string) => (a: { kind: string }) => a.kind === kind;

describe("the AI's streets", () => {
  test("a street on order is not priced again, and it is extended from where it will end, not ordered twice", () => {
    const g = suburb(6, [[12, 6], [12, 10]]);
    useWorldStore.setState({ roadWorks: true });
    const first = chooseAction(g, "manager", () => 0, only("road"));
    expect(first).toMatchObject({ kind: "road", from: { x: 11, y: 7 }, to: { x: 11, y: 10 } });
    expect(priceOfAi(g, first!)).toBe(roadCost(4).toNumber());
    expect(perform(first!)).toBe(true);
    // Ordered, not laid: the four tiles are paid for; a longer run over them is the price of the three that are new.
    expect(g.paved[idx(g, 11, 7)]).toBe(0);
    expect(priceOfAi(g, { kind: "road", from: { x: 11, y: 7 }, to: { x: 11, y: 13 }, why: "" })).toBe(roadCost(3).toNumber());
    // And its end is where the order ends.
    const next = chooseAction(g, "manager", () => 0, only("road"));
    expect(next).toMatchObject({ kind: "road", from: { x: 11, y: 11 } });
    expect(perform(next!)).toBe(true);
  });

  test("the open end of a street still being built is not a road nobody was using", () => {
    suburb(6, []);
    useWorldStore.setState({ roadWorks: true });
    expect(perform({ kind: "road", from: { x: 11, y: 7 }, to: { x: 11, y: 14 }, why: "" })).toBe(true);
    const s = useWorldStore.getState;
    // Its first length open, the rest to come: tile four ends the street as it stands, with nothing beside it.
    for (let k = 0; k < 4000 && (s().grid.roadJobs[0]?.opened ?? 8) < 4; k++) s().stepRoadWorks(0.25);
    const g = s().grid;
    expect(g.roadJobs[0].opened).toBe(4);
    expect(g.paved[idx(g, 11, 10)]).not.toBe(0);
    expect(g.paved[idx(g, 11, 11)]).toBe(0);
    for (let k = 0; k < 50; k++) {
      const a = chooseAction(g, "manager", () => k / 50, only("lift"));
      if (a?.kind === "lift") expect(a.at).not.toEqual({ x: 11, y: 10 });
    }
  });

  test("a road that leaves the map is not lifted: it is the way in", () => {
    const g = town();
    for (let k = 0; k < 50; k++) expect(chooseAction(g, "manager", () => k / 50, only("lift"))).toBeNull();
  });

  test("levelling leaves alone a step with a road, a pipe or water on either side", () => {
    const g = suburb(6, [], (m) => { for (let y = 8; y < m.h; y++) for (let x = 0; x < m.w; x++) m.height[idx(m, x, y)] += (y % 2) * 2; });
    for (let y = 9; y < g.h; y += 3) for (let x = 0; x < g.w; x++) { const i = idx(g, x, y); if (x % 3 === 0) g.pool[i] = 2; else if (x % 3 === 1) g.main[i] = 4; else g.paved[i] = 1; }
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let k = 0; k < 60; k++) {
      const a = chooseAction(g, "overseer", rand, only("flatten"));
      if (a?.kind !== "flatten") continue;
      for (let y = a.from.y; y <= a.to.y; y++) for (let x = a.from.x; x <= a.to.x; x++) { const i = idx(g, x, y); expect([g.pool[i], g.main[i], g.paved[i]]).toEqual([0, 0, 0]); }
    }
  });

  test("a street that ends at a building's wall is not an end to extend", () => {
    const g = suburb(7, [[11, 8]]);
    expect(chooseAction(g, "manager", () => 0, only("road"))).toBeNull();
  });

  test("a step between rows is levelled down the column, and the ground changes", () => {
    // Terraces running east to west, south of the town: every tile a step from the one south of it, level with the one east.
    const g = suburb(6, [], (m) => { for (let y = 8; y < m.h; y++) for (let x = 0; x < m.w; x++) m.height[idx(m, x, y)] += (y % 2) * 2; });
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let a = null;
    for (let k = 0; k < 20 && !a; k++) a = chooseAction(g, "overseer", rand, only("flatten"));
    if (a?.kind !== "flatten") throw new Error("no flatten chosen");
    expect(a.from.x).toBe(a.to.x);
    expect(a.to.y - a.from.y).toBe(2);
    const column = () => [a.from.y, a.from.y + 1, a.to.y].map((y) => g.height[idx(g, a.from.x, y)]);
    const before = column();
    expect(perform(a)).toBe(true);
    expect(column()).not.toEqual(before);
  });
});

describe("time away", () => {
  test("is not caught up under the Engine, which builds nothing of its own", () => {
    const g = suburb(8, [[12, 8]]);
    useGeneratorStore.setState({ getMoneyPerSecond: () => 1000 } as never);
    useSessionStore.setState({ aiWallet: 1e6 });
    const ai = { stage: "manager" as const, running: 10, agents: 10 };
    useGenerationStore.setState({ nature: { id: "engine", level: 1 } } as never);
    const structures = g.structures.size, rev = useWorldStore.getState().revision;
    expect(catchUpAi(createAiRunner(), g, ai, 0, 600_000, () => 0.5)).toEqual([]);
    expect(g.structures.size).toBe(structures);
    expect(useWorldStore.getState().revision).toBe(rev);
    // Without it, the same ten minutes are worked.
    useGenerationStore.setState({ nature: null } as never);
    // And the jobs themselves are handed back, for an objective waiting on what it built. @see noteAiBuilt
    const did: AiAction[] = [];
    const memos = catchUpAi(createAiRunner(), g, ai, 0, 600_000, () => 0.5, did);
    expect(memos.length).toBeGreaterThan(0);
    expect(did.map((a) => a.why)).toEqual(memos.map((m) => m.text));
  });

  test("keeps a main's price in hand for what drinks, as a live turn does", () => {
    const g = suburb(8, [[12, 8]]);
    // Feeding the machine, with nothing in the wallet and nothing coming in: a node costs nothing, its main does.
    useSessionStore.getState().setAiFocus("machine");
    useSessionStore.setState({ aiWallet: 0 });
    const drinkers = () => [...g.structures.values()].filter((s) => s.def === "ai-node" || s.def === "gpu-farm").length;
    catchUpAi(createAiRunner(), g, { stage: "colleague", running: 10, agents: 10 }, 0, 600_000, () => 0.5);
    expect(drinkers()).toBe(0);
  });
});
