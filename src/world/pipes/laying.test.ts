/** LAYING PIPES BY HAND: what is not paid for by mistake, what is not lost by one, and what is on order. */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { DIR } from "../../iso/dir";
import { useMoneyStore } from "../../state/money.store";
import { mainWet, useWorldStore } from "../../state/world.store";
import { MAIN_END, MAIN_SEWER, SEWER_FIT, createGrid, fillTerrain, idx } from "../grid";
import { calledOff, mayDropRun } from "../play/hand";
import { planLateral } from "../sewers/lay";
import { connectPoints } from "./connect-points";
import { orderAt, orderProgress, orderedCells, pipeOrders } from "./ordered";
import { deleteSewerStretch, sewerStretchAt } from "./stretch";
import { strokeVerdict } from "./verdict";

const S = () => useWorldStore.getState();
const dry = () => false;
const verdict = () => strokeVerdict(S().grid, S().getWaterField(), S().stroke!, mainWet(S().grid));
const at = (x: number, y: number) => idx(S().grid, x, y);
/** Lay pipe along a row, joined tile to tile, a cap at each end. */
function main(y: number, x0: number, x1: number, bits = 0) {
  const g = S().grid;
  for (let x = x0; x <= x1; x++) g.main[at(x, y)] = bits | (x > x0 ? DIR.N : 0) | (x < x1 ? DIR.S : 0);
  g.mainEnd[at(x0, y)] = g.mainEnd[at(x1, y)] = MAIN_END.cap;
  g.rev++;
}
/** A sewer along a row, a manhole at each end — or an outfall at the first. */
function sewer(y: number, x0: number, x1: number, exit = false) {
  const g = S().grid;
  for (let x = x0; x <= x1; x++) g.sewer[at(x, y)] |= (x > x0 ? DIR.N : 0) | (x < x1 ? DIR.S : 0);
  g.sewerFit[at(x0, y)] = exit ? SEWER_FIT.outfall : SEWER_FIT.node;
  g.sewerFit[at(x1, y)] = SEWER_FIT.node;
  g.rev++;
}
/** A run from one tile to another, held as a drag. */
function drag(tool: "pipe" | "sewer", a: [number, number], b: [number, number]) {
  S().setTool(tool);
  S().setBrush("line");
  S().beginStroke({ x: a[0], y: a[1] });
  S().updateStroke({ x: b[0], y: b[1] });
}

const was = { state: S(), money: useMoneyStore.getState().money };
afterAll(() => { useWorldStore.setState(was.state); useMoneyStore.setState({ money: was.money }); });
beforeEach(() => {
  const g = createGrid(40, 30);
  fillTerrain(g, 1);
  useWorldStore.setState({ grid: g, playing: true, roadWorks: true, stroke: null, notice: null, lookedAt: null, lastBuild: null });
  useMoneyStore.setState({ money: new Decimal(1e9) });
});

describe("a run that would be a mistake", () => {
  for (const tool of ["pipe", "sewer"] as const) test(`${tool}: joined to nothing at either end, it is not ordered, and says so`, () => {
    drag(tool, [5, 5], [12, 5]);
    expect(verdict().state).toBe("loose");
    S().endStroke();
    expect(S().grid.lineJobs).toHaveLength(0);
    expect(S().notice?.text).toBe("Joined to nothing at either end");
  });
  test("joined at one end only, it is asked about first, and laid if it is laid all the same", () => {
    main(5, 5, 8);
    drag("pipe", [8, 5], [12, 5]);
    expect(verdict()).toMatchObject({ state: "short", brief: "Goes nowhere", way: true, fresh: 4 });
    S().endStroke();
    expect(S().grid.lineJobs).toHaveLength(1);
  });
  test("refused, one laid by clicks keeps every corner; one dragged is let go", () => {
    S().setTool("pipe");
    S().beginStroke({ x: 5, y: 5 });
    S().startPins();
    for (const [x, y] of [[8, 5], [8, 9], [12, 9]]) { S().updateStroke({ x, y }); S().pinStroke(); }
    S().endStroke();
    expect(S().stroke?.pins).toHaveLength(4);
    drag("pipe", [5, 5], [12, 5]);
    S().endStroke();
    expect(S().stroke).toBeNull();
  });
  test("Escape takes back a corner at a time; another tool, only at the second press", () => {
    S().setTool("pipe");
    S().beginStroke({ x: 5, y: 5 });
    S().startPins();
    S().updateStroke({ x: 9, y: 5 });
    S().pinStroke();
    expect(mayDropRun()).toBe(false);
    expect(S().stroke?.pins).toHaveLength(2);
    expect(mayDropRun()).toBe(true);
    expect(calledOff()).toBe(true);
    expect(S().stroke?.pins).toHaveLength(1);
    expect(calledOff()).toBe(true);
    expect(S().stroke).toBeNull();
  });
});

describe("a pipe on order", () => {
  beforeEach(() => { main(5, 5, 8); drag("pipe", [8, 5], [14, 5]); S().endStroke(); });
  test("is gone round, not through; nothing begins or ends on it", () => {
    expect(pipeOrders(S().grid)).toHaveLength(1);
    main(8, 8, 10);
    drag("pipe", [10, 8], [10, 2]);
    const v = verdict();
    expect(v.way).toBe(true);
    S().endStroke();
    const [first, second] = S().grid.lineJobs, taken = new Set(first.cells.map((c) => at(c.x, c.y)));
    expect(second.cells.some((c) => taken.has(at(c.x, c.y)))).toBe(false);
    drag("pipe", [10, 8], [12, 5]);
    expect(verdict()).toMatchObject({ state: "refused", brief: "A pipe on order is in the way" });
  });
  test("is not in the way of a sewer, which goes under it", () => {
    expect(orderedCells(S().grid, "main").size).toBeGreaterThan(0);
    expect(orderedCells(S().grid, "trunk").size).toBe(0);
  });
  test("can be looked at and called off", () => {
    const j = orderAt(S().grid, { x: 12, y: 5 })!;
    expect(orderProgress(j)).toMatchObject({ laid: 0 });
    S().callOffLine(j.id);
    expect(orderAt(S().grid, { x: 12, y: 5 })).toBeNull();
  });
  test("part laid, is no fault to be told of, nor an end to join", () => {
    drag("pipe", [6, 20], [6, 20]);
    const path = Array.from({ length: 8 }, (_, k) => ({ x: 20 + k, y: 20 }));
    useWorldStore.setState((q) => ({ stroke: { ...q.stroke!, anchor: path[0], head: path[7], path } }));
    S().endStroke();
    const j = pipeOrders(S().grid)[1];
    for (let k = 0; k < 4000 && (j.laid ?? 0) < 4; k++) S().stepLineWorks(0.5);
    expect(j.finished).toBeFalsy();
    const laid = path.slice(0, j.laid).map((c) => at(c.x, c.y));
    expect(connectPoints(S().grid, "main", dry).filter((p) => laid.includes(p.cell))).toEqual([]);
  });
  test("goes on past a length that is there already, and does not give the rest up", () => {
    main(5, 5, 11);
    for (let k = 0; k < 4000 && S().grid.lineJobs.length; k++) S().stepLineWorks(0.5);
    expect(S().grid.main[at(14, 5)]).not.toBe(0);
  });
});

describe("a connection", () => {
  beforeEach(() => { sewer(10, 2, 10, true); main(12, 13, 14, MAIN_SEWER); });
  test("reaches as far as its two ends are apart, however far round it is taken", () => {
    const g = S().grid, round = [[14, 12], [14, 13], [13, 13], [12, 13], [11, 13], [10, 13], [10, 12], [10, 11], [10, 10]].map(([x, y]) => ({ x, y }));
    g.main[at(13, 12)] = 0; g.mainEnd[at(13, 12)] = 0; g.main[at(14, 12)] = MAIN_SEWER; g.rev++;
    expect(planLateral(g, round, dry)).not.toHaveProperty("refused");
  });
  test("lights only the manholes it can reach", () => {
    const g = S().grid, far = connectPoints(g, "connection", dry, { x: 30, y: 25 });
    expect(far.some((p) => p.kind === "slop-port")).toBe(false);
  });
});

describe("a stretch of sewer underground", () => {
  beforeEach(() => {
    sewer(10, 2, 20, true);
    const g = S().grid;
    // A branch down from the middle.
    g.sewer[at(10, 10)] |= DIR.W;
    for (let y = 11; y <= 15; y++) g.sewer[at(10, y)] = DIR.E | (y < 15 ? DIR.W : 0);
    g.sewerFit[at(10, 15)] = SEWER_FIT.node;
    g.rev++;
  });
  test("runs from end or junction to the next", () => {
    const s = sewerStretchAt(S().grid, at(10, 13))!;
    expect(s.cells).toHaveLength(6);
    expect(s.shared.filter(Boolean)).toHaveLength(1);
    expect(sewerStretchAt(S().grid, at(5, 10))!.cells).toHaveLength(9);
  });
  test("taken up, leaves the rest whole; and Undo puts it back", () => {
    const before = S().grid.sewer.slice();
    expect(deleteSewerStretch(S().grid, sewerStretchAt(S().grid, at(10, 13))!)).toHaveLength(6);
    S().deleteSewerAt({ x: 10, y: 13 }, true);
    expect(S().grid.sewer[at(10, 13)]).toBe(0);
    expect(S().grid.sewer[at(10, 10)] & 15).toBe(DIR.N | DIR.S);
    S().undoLastBuild();
    expect(S().grid.sewer).toEqual(before);
  });
  test("the whole of it goes when the whole of it is meant", () => {
    S().deleteSewerAt({ x: 10, y: 13 });
    expect(S().grid.sewer.some((v) => v !== 0)).toBe(false);
  });
});
