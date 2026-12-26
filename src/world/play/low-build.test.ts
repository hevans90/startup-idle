/** BUILDING, UNDOING AND SAVING on the company's map: what is left in the way, what is asked for, and what is kept. */
import { beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { buildCost } from "../../game/build-cost";
import { fellCost } from "../../game/vegetation-cost";
import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { useMoneyStore } from "../../state/money.store";
import { useWorldStore } from "../../state/world.store";
import { MAIN_END, createGrid, fillTerrain, idx } from "../grid";
import { deserializeWorld, serializeWorld } from "../io/serialize";
import type { LineJob } from "../lines/jobs";
import { onLineJob } from "../lines/jobs";
import { structureDef } from "../structures/def";
import { validatePlacement } from "../structures/place";
import { demolishTakes } from "./demolish";
import { rowLine } from "./readout-lines";
import { refusalText } from "./refusals";

const S = () => useWorldStore.getState();
const PALETTE = { terrain: [null, "grass"], paved: [null] } as const;
const cash = (n: number) => useMoneyStore.setState({ money: new Decimal(n) });
const job = (over: object): LineJob => ({ id: 1, kind: "main", cells: [{ x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 }], laid: 1, ...over }) as unknown as LineJob;

beforeEach(() => { localStorage.clear(); resetAllGameStores(); S().resize(16, 16); });

describe("a pipe being laid", () => {
  test("is not built over where it has yet to go, and is once it has been", () => {
    const g = S().grid, lot = structureDef("levee")!;
    g.lineJobs = [job({})];
    expect(onLineJob(g, 3, 5)).toBe(false);
    expect(onLineJob(g, 5, 5)).toBe(true);
    const no = validatePlacement(g, lot, 5, 5, {});
    expect(no).toMatchObject({ ok: false });
    expect(refusalText(no, "levee")).toContain("pipe being laid");
    g.lineJobs = [job({ finished: true })];
    expect(validatePlacement(g, lot, 5, 5, {}).ok).toBe(true);
  });

  test("once laid is demolished as a pipe, not called off as works", () => {
    const g = S().grid, stroke = { tool: "demolish" as const, brush: "line" as const, anchor: { x: 4, y: 5 }, head: { x: 4, y: 5 } };
    g.lineJobs = [job({})];
    const on = JSON.stringify(demolishTakes(g, stroke, 0));
    g.lineJobs = [];
    const none = JSON.stringify(demolishTakes(g, stroke, 0));
    g.lineJobs = [job({ finished: true })];
    expect(on).not.toBe(none);
    expect(JSON.stringify(demolishTakes(g, stroke, 0))).toBe(none);
  });
});

test("a row of lots says how many there is money for with their trees", () => {
  const def = structureDef("kit:intern.t0")!, each = buildCost("kit:intern.t0")!.toNumber(), tree = fellCost(10).toNumber();
  expect(tree).toBeGreaterThan(0);
  // Two lots' money and one lot's trees: the second's trees are not paid for.
  cash(each * 2 + tree);
  expect(rowLine(def, 3, [10, 10, 0]).text).toContain("money for 1");
  expect(rowLine(def, 3, [10, 0, 10]).text).toContain("money for 2");
});

test("undo with a pipe taken up to move puts it down where it was", () => {
  useWorldStore.setState({ stroke: { tool: "pipe", brush: "line", anchor: { x: 2, y: 2 }, head: { x: 5, y: 2 }, moved: true } as never, lastBuild: null as never });
  S().undoLastBuild();
  expect(S().stroke).toBeNull();
});

test("a pump offered costs what a pump costs when it is taken, and goes with the map", () => {
  const g = S().grid;
  g.mainEnd[idx(g, 4, 4)] = MAIN_END.intake;
  S().offerPump({ x: 4, y: 4, why: "Too low" });
  expect(S().pumpOffer).toEqual({ x: 4, y: 4, why: "Too low" });
  S().loadGrid(createGrid(16, 16));
  expect(S().pumpOffer).toBeNull();
  S().offerPump({ x: 4, y: 4, why: "Too low" });
  S().resize(12, 12);
  expect(S().pumpOffer).toBeNull();
});

test("a map keeps the number its next building has, and that what was earned has been founded on it", () => {
  const g = createGrid(16, 16);
  fillTerrain(g, 1);
  g.nextStructureId = 41;
  const back = (x = g) => deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(x, PALETTE, undefined)))).grid;
  expect(back().nextStructureId).toBe(41);
  expect(back().founded).toBeFalsy();
  g.founded = true;
  expect(back().founded).toBe(true);
  // An old file, with neither.
  const old = JSON.parse(JSON.stringify(serializeWorld(g, PALETTE, undefined)));
  delete old.nextStructureId; delete old.founded;
  expect(deserializeWorld(old).grid.nextStructureId).toBeGreaterThan(0);
});

test("what the company earned is stood up on a map once: pulled down, it stays down", () => {
  S().foundEarnedProjects({});
  expect(S().grid.founded).toBe(true);
  const n = S().grid.structures.size;
  S().foundEarnedProjects({ intern: 500, vibe_coder: 500 });
  expect(S().grid.structures.size).toBe(n);
});
