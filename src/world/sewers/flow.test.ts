import { describe, expect, test } from "bun:test";

import { commit, createHistory } from "../edit/commands";
import { DIR, NEIGHBOUR } from "../../iso/dir";
import { MAIN_BORE, MAIN_SEWER, SEWER_FIT, SEWER_GRATE, createGrid, edited, fillTerrain, idx, setHeight, type Grid } from "../grid";
import { resetCooling } from "../projects/cooling";
import { stepSlop, tanksOf } from "../slop/tanks";
import { structureDef } from "../structures/def";
import { placeCommand, sewerInReach } from "../structures/place";
import { createWaterField, stepWater } from "../water/field";
import { layMain, mainReportAt, routeMain, runMains } from "../water/mains";
import { foulingIn } from "../water/pollution";
import { planLateral, planSewer, routeSewer } from "./lay";
import { DROWNED, OUTFALL_CLEAR, lateralsOf, sewerFillAt, sewerLiveAt, sewerReportsFor, slopInSewers, stepSewers, type SewerHooks } from "./flow";
import { lateralReach } from "./reach";
import { lateralStrokePlan, laysConnection, sewerStrokePlan } from "./tool";
import { pipeClick } from "../pipes/connect-points";
import { useWorldStore } from "../../state/world.store";
import { solveSewers } from "./solve";

/** A lake down the west edge, ground at 2 (or `ground(x)`), and a vibe office whose slop port is at (12, 4). */
function street(ground: (x: number) => number = () => 2) {
  const g = createGrid(24, 14);
  fillTerrain(g, 1);
  for (let y = 0; y < 14; y++) for (let x = 0; x < 24; x++) setHeight(g, x, y, x <= 3 ? -2 : ground(x));
  for (let y = 0; y < 14; y++) for (let x = 0; x <= 3; x++) g.pool[idx(g, x, y)] = 4;
  commit(g, createHistory(), placeCommand(g, { ...structureDef("office-vibe")!, placement: undefined }, 10, 3)!);
  const a = [...g.structures.values()].find((s) => s.def === "office-vibe")!;
  return { g, a, field: createWaterField(g) };
}
const wetOf = (g: Grid) => (x: number, y: number) => g.pool[idx(g, x, y)] > 0;

/** A trunk from the lake to (12, 6), laid. */
function trunk(g: Grid) {
  const route = routeSewer(g, { x: 3, y: 6 }, { x: 12, y: 6 }, wetOf(g))!;
  const p = planSewer(g, route, wetOf(g), { unit: 1, liftPrice: 1 });
  if ("refused" in p) throw new Error(p.refused);
  for (const c of p.cells) { const i = idx(g, c.x, c.y); g.sewer[i] = p.staged.sewer[i]; g.sewerFit[i] = p.staged.sewerFit[i]; }
  g.rev++;
  return p;
}
/** A lateral from the office's port to the manhole at (12, 6), laid. */
function lateral(g: Grid) {
  const p = planLateral(g, [{ x: 12, y: 4 }, { x: 12, y: 5 }, { x: 12, y: 6 }], wetOf(g));
  if ("refused" in p) throw new Error(p.refused);
  layMain(g, p.cells, true);
  return p;
}
const hooks = (o: Partial<SewerHooks> = {}): SewerHooks & { out: Map<number, number> } => {
  const out = new Map<number, number>();
  return {
    pay: () => true, room: () => 0, take: () => {}, backedUp: null,
    release: (x, y, n) => out.set(y * 100 + x, (out.get(y * 100 + x) ?? 0) + n),
    ...o, out,
  };
};

describe("a lateral", () => {
  test("runs from a workplace's slop port into a manhole, and drains that workplace", () => {
    const { g, a } = street();
    trunk(g);
    const p = lateral(g);
    expect(p.sources).toEqual([a.id]);
    expect(p.exit).toBe(true);
    expect(lateralsOf(g)[0]).toMatchObject({ sources: [a.id], node: idx(g, 12, 6) });
  });

  test("is refused without a manhole at an end, or past its reach", () => {
    const { g } = street();
    trunk(g);
    expect(planLateral(g, [{ x: 12, y: 4 }, { x: 13, y: 4 }], wetOf(g))).toEqual({ refused: "End it at a manhole" });
    const far = Array.from({ length: 9 }, (_, k) => ({ x: 12 + k, y: 12 })).concat([{ x: 20, y: 6 }]);
    expect(planLateral(g, far, wetOf(g))).toHaveProperty("refused");
  });
});

describe("a lateral keeps off the roads", () => {
  /** The street, with a trunk whose manhole at (12, 9) is five tiles below the office's port at (12, 4). */
  function below() {
    const { g, a, field } = street();
    const route = routeSewer(g, { x: 3, y: 9 }, { x: 12, y: 9 }, wetOf(g))!;
    const p = planSewer(g, route, wetOf(g), { unit: 1, liftPrice: 1 });
    if ("refused" in p) throw new Error(p.refused);
    for (const c of p.cells) { const i = idx(g, c.x, c.y); g.sewer[i] = p.staged.sewer[i]; g.sewerFit[i] = p.staged.sewerFit[i]; }
    g.rev++;
    return { g, a, field };
  }
  const pave = (g: Grid, cells: [number, number][]) => { for (const [x, y] of cells) g.paved[idx(g, x, y)] = 1; g.rev++; };

  test("it goes round a street's end, and is refused whole where the street leaves no way", () => {
    const { g } = below();
    // A street along y = 7 from x = 9 to 15: the straight way down is across it.
    pave(g, Array.from({ length: 7 }, (_, k) => [9 + k, 7] as [number, number]));
    const straight = [4, 5, 6, 7, 8, 9].map((y) => ({ x: 12, y }));
    expect(planLateral(g, straight, wetOf(g))).toEqual({ refused: "A connection can't cross a road: lay a sewer under it" });
    // The router finds no way within reach it could then be laid by; what it finds is off the road.
    const round = routeMain(g, { x: 12, y: 4 }, { x: 12, y: 9 }, wetOf(g), true)!;
    expect(round.every((c) => g.paved[idx(g, c.x, c.y)] === 0)).toBe(true);
    expect(round.length).toBeGreaterThan(straight.length);
    expect(planLateral(g, round, wetOf(g))).toHaveProperty("refused");
    // Edge to edge, the street leaves no way round at all.
    pave(g, Array.from({ length: 24 }, (_, k) => [k, 7] as [number, number]));
    expect(routeMain(g, { x: 12, y: 4 }, { x: 12, y: 9 }, wetOf(g), true)).toBeNull();
  });

  test("the tool says why there is no way: a street across it, or an end in a road", () => {
    const { g } = below();
    pave(g, Array.from({ length: 24 }, (_, k) => [k, 7] as [number, number]));
    const stroke = (head: { x: number; y: number }) => ({ tool: "sewer" as const, brush: "line" as const, anchor: { x: 12, y: 4 }, head });
    expect(lateralStrokePlan(g, stroke({ x: 12, y: 9 }), wetOf(g))!.plan).toEqual({ refused: "A connection can't cross a road: lay a sewer under it" });
    expect(lateralStrokePlan(g, stroke({ x: 12, y: 7 }), wetOf(g))!.plan).toEqual({ refused: "A connection can't end in a road: lay a sewer into the block" });
  });

  test("laid by clicks, a connection and a trunk run through the corners pinned", () => {
    const { g } = below();
    const pins = [{ x: 12, y: 4 }, { x: 14, y: 6 }];
    const lat = lateralStrokePlan(g, { tool: "sewer", brush: "line", lateral: true, anchor: pins[0], head: { x: 12, y: 9 }, pins }, wetOf(g))!;
    expect(lat.route!.some((c) => c.x === 14 && c.y === 6)).toBe(true);
    expect(lat.route!.at(-1)).toEqual({ x: 12, y: 9 });
    // Round by (14, 6) is seven tiles, but the two are five apart: it is the reach that counts, not the way taken.
    expect(lat.plan).not.toHaveProperty("refused");
    const trunkPins = [{ x: 3, y: 12 }, { x: 8, y: 11 }];
    const t = sewerStrokePlan(g, { tool: "sewer", brush: "line", anchor: trunkPins[0], head: { x: 16, y: 12 }, pins: trunkPins }, wetOf(g))!;
    expect("refused" in t).toBe(false);
    if (!("refused" in t)) expect(t.cells.some((c) => c.x === 8 && c.y === 11)).toBe(true);
  });

  test("a water main still crosses a road", () => {
    const { g } = below();
    pave(g, Array.from({ length: 24 }, (_, k) => [k, 7] as [number, number]));
    expect(routeMain(g, { x: 12, y: 5 }, { x: 12, y: 9 }, wetOf(g))).toHaveLength(5);
  });

  test("a manhole in a road can end no lateral, and counts for no building's reach", () => {
    const { g, a } = street();
    trunk(g);
    expect(lateralReach(g)[idx(g, 12, 4)]).toBe(2);
    // The trunk's own street, laid over it afterwards: its manhole at (12, 6) is now in the road.
    pave(g, Array.from({ length: 20 }, (_, k) => [4 + k, 6] as [number, number]));
    expect(planLateral(g, [{ x: 12, y: 4 }, { x: 12, y: 5 }, { x: 12, y: 6 }], wetOf(g))).toEqual({ refused: "A connection can't cross a road: lay a sewer under it" });
    expect(routeMain(g, { x: 12, y: 4 }, { x: 12, y: 6 }, wetOf(g), true)).toBeNull();
    expect(lateralReach(g)[idx(g, 12, 4)]).toBe(-1);
    expect(sewerInReach(g, structureDef(a.def)!, a.x, a.y)).toBe(false);
  });

  test("reach is by the route, not the distance: a manhole two tiles off across a street is out of reach", () => {
    const { g, a } = street();
    trunk(g);
    expect(sewerInReach(g, structureDef(a.def)!, a.x, a.y)).toBe(true);
    // A street along y = 5, edge to edge, between the port and the manhole.
    pave(g, Array.from({ length: 24 }, (_, k) => [k, 5] as [number, number]));
    expect(sewerInReach(g, structureDef(a.def)!, a.x, a.y)).toBe(false);
    // The far side of the street is still lit.
    expect(lateralReach(g)[idx(g, 12, 7)]).toBe(1);
  });

  test("an old save's lateral across a road still drains", () => {
    resetCooling();
    const { g, a, field } = street();
    trunk(g);
    lateral(g);
    pave(g, [[11, 5], [12, 5], [13, 5]]);
    const desks = new Map([[a.id, { used: 1 }]]);
    for (let k = 0; k < 120; k++) { runMains(field, g, 1); stepSlop(g, field, desks, 0.5, 1); }
    expect(tanksOf(g).get(a.id)!.level).toBeLessThan(1);
    expect(mainReportAt(g, 12, 5)?.state).toBe("flowing");
  });
});

describe("the Sewer tool works out what it is laying", () => {
  test("between a slop port and a manhole, a connection; anywhere else, a trunk — and no switch to set", () => {
    const { g } = street();
    trunk(g);
    const port = { x: 12, y: 4 }, manhole = { x: 12, y: 6 }, open = { x: 16, y: 10 };
    expect(laysConnection(g, port, manhole)).toBe(true);
    expect(laysConnection(g, manhole, port)).toBe(true);
    expect(laysConnection(g, manhole, open)).toBe(false);
    expect(laysConnection(g, open, { x: 20, y: 10 })).toBe(false);
    // From a slop port, or to one, somewhere that is no manhole: a trunk, to be laid to it.
    expect(laysConnection(g, port, open)).toBe(false);
    expect(laysConnection(g, { x: 3, y: 9 }, port)).toBe(false);
    // Begun on one, not gone anywhere yet: a connection.
    expect(laysConnection(g, port, port)).toBe(true);
    // On from a connection already laid into a manhole is a connection too.
    lateral(g);
    expect(laysConnection(g, { x: 12, y: 5 }, manhole)).toBe(true);
  });

  test("a trunk dragged from the water to a workplace with no sewer yet: laid to a manhole beside it, and its connection in the same drag", () => {
    const { g, a } = street();
    const wet = wetOf(g);
    for (const [anchor, head] of [[{ x: 3, y: 4 }, { x: 12, y: 4 }], [{ x: 12, y: 4 }, { x: 3, y: 4 }]]) {
      const plan = sewerStrokePlan(g, { tool: "sewer", brush: "line", anchor, head }, wet);
      expect(plan && !("refused" in plan) && !plan.problem, JSON.stringify(plan && "refused" in plan ? plan.refused : plan?.problem)).toBe(true);
      if (!plan || "refused" in plan) return;
      // The trunk not on the port: a tile short of it, a manhole there.
      expect(plan.cells.some((c) => c.x === 12 && c.y === 4)).toBe(false);
      const end = plan.cells.find((c) => Math.abs(c.x - 12) + Math.abs(c.y - 4) === 1)!;
      expect(plan.staged.sewerFit[idx(g, end.x, end.y)]).toBe(SEWER_FIT.node);
      // The connection from the port into it, paid for with it.
      expect(plan.connect?.cells.map((c) => [c.x, c.y])).toEqual([[12, 4], [end.x, end.y]]);
      expect(plan.connect?.sources).toEqual([a.id]);
    }
    // Laid by the one stroke: the trunk, and the workplace draining into it.
    const s = () => useWorldStore.getState();
    s().loadGrid(g);
    s().setTool("sewer");
    s().beginStroke({ x: 3, y: 4 });
    s().updateStroke({ x: 12, y: 4 });
    expect(s().stroke!.lateral).toBeUndefined();
    s().endStroke();
    const laid = s().grid;
    expect(lateralsOf(laid).some((l) => l.sources.includes(a.id) && l.node !== null)).toBe(true);
    expect(solveSewers(laid).nets.some((n) => n.exits.length > 0)).toBe(true);
  });

  test("a workplace whose port has no open ground beside it — roads and buildings all round — drops its slop into a manhole on the port", () => {
    const { g, a } = street();
    const wet = wetOf(g);
    // Roads on three sides of the port at (12, 4); the office on the fourth.
    for (const [x, y] of [[12, 3], [13, 4], [12, 5]]) g.paved[idx(g, x, y)] = 1;
    g.rev++;
    // A connection has nowhere to lie: the trunk ends on the port, its manhole there, and the drop is laid with it.
    const plan = sewerStrokePlan(g, { tool: "sewer", brush: "line", anchor: { x: 3, y: 4 }, head: { x: 12, y: 4 } }, wet);
    if (!plan || "refused" in plan) throw new Error(plan ? plan.refused : "no plan");
    expect(plan.problem).toBeNull();
    expect(plan.staged.sewerFit[idx(g, 12, 4)]).toBe(SEWER_FIT.node);
    expect(plan.connect?.cells.map((c) => [c.x, c.y])).toEqual([[12, 4]]);
    const s = () => useWorldStore.getState();
    s().loadGrid(g);
    s().setTool("sewer");
    s().beginStroke({ x: 3, y: 4 });
    s().updateStroke({ x: 12, y: 4 });
    s().endStroke();
    expect(lateralsOf(s().grid).some((l) => l.sources.includes(a.id) && l.node === idx(g, 12, 4))).toBe(true);
  });

  test("from a boxed-in port to a manhole in the road beside it: a trunk under the road onto the port, and its drop", () => {
    const { g, a } = street();
    for (const [x, y] of [[12, 3], [13, 4], [12, 5], [14, 4]]) g.paved[idx(g, x, y)] = 1;
    // A trunk from the lake along the road, its manhole at (13, 4), in the road beside the port.
    const route = routeSewer(g, { x: 3, y: 8 }, { x: 13, y: 4 }, wetOf(g))!;
    const p = planSewer(g, route, wetOf(g), { unit: 1, liftPrice: 1 });
    if ("refused" in p) throw new Error(p.refused);
    for (const c of p.cells) { const i = idx(g, c.x, c.y); g.sewer[i] = p.staged.sewer[i]; g.sewerFit[i] = p.staged.sewerFit[i]; }
    g.rev++;
    expect(g.sewerFit[idx(g, 13, 4)]).toBe(SEWER_FIT.node);
    // A manhole in a road takes no connection: not one, but a trunk.
    expect(laysConnection(g, { x: 12, y: 4 }, { x: 13, y: 4 })).toBe(false);
    const s = () => useWorldStore.getState();
    s().loadGrid(g);
    s().setPlaying(false);
    useWorldStore.setState({ notice: null });
    s().setTool("sewer");
    s().beginStroke({ x: 12, y: 4 });
    s().updateStroke({ x: 13, y: 4 });
    s().endStroke();
    expect(s().notice).toBeFalsy();
    expect(lateralsOf(s().grid).some((l) => l.sources.includes(a.id) && l.node === idx(g, 12, 4))).toBe(true);
    expect(solveSewers(s().grid).drains[idx(g, 12, 4)]).toBe(1);
  });

  test("a trunk laid onto a port before: a click there drops the workplace's slop into it", () => {
    const { g, a } = street();
    const route = routeSewer(g, { x: 3, y: 4 }, { x: 12, y: 4 }, wetOf(g))!;
    const p = planSewer(g, route, wetOf(g), { unit: 1, liftPrice: 1 });
    if ("refused" in p) throw new Error(p.refused);
    for (const c of p.cells) { const i = idx(g, c.x, c.y); g.sewer[i] = p.staged.sewer[i]; g.sewerFit[i] = p.staged.sewerFit[i]; }
    g.rev++;
    expect(g.sewerFit[idx(g, 12, 4)]).toBe(SEWER_FIT.node);
    const s = () => useWorldStore.getState();
    s().loadGrid(g);
    s().setTool("sewer");
    s().beginStroke({ x: 12, y: 4 });
    s().endStroke();
    expect(lateralsOf(s().grid).some((l) => l.sources.includes(a.id))).toBe(true);
  });

  test("a connection into a manhole beside the workplace's wall, not in front of its port", () => {
    const g = createGrid(24, 14);
    fillTerrain(g, 1);
    for (let y = 0; y < 14; y++) for (let x = 0; x < 24; x++) setHeight(g, x, y, x <= 3 ? -2 : 2);
    for (let y = 0; y < 14; y++) for (let x = 0; x <= 3; x++) g.pool[idx(g, x, y)] = 4;
    // A studio, four by four: its port at (14, 4), the tiles above and below it against its wall.
    commit(g, createHistory(), placeCommand(g, { ...structureDef("studio")!, placement: undefined }, 10, 3)!);
    const route = routeSewer(g, { x: 14, y: 13 }, { x: 14, y: 5 }, wetOf(g))!;
    const p = planSewer(g, route, wetOf(g), { unit: 1, liftPrice: 1 });
    if ("refused" in p) throw new Error(p.refused);
    for (const c of p.cells) { const i = idx(g, c.x, c.y); g.sewer[i] = p.staged.sewer[i]; g.sewerFit[i] = p.staged.sewerFit[i]; }
    g.rev++;
    expect(planLateral(g, [{ x: 14, y: 4 }, { x: 14, y: 5 }], wetOf(g))).not.toHaveProperty("refused");
  });

  test("a trunk dragged to a workplace that has a sewer by it already: just the trunk, no second connection", () => {
    const { g } = street();
    trunk(g);
    lateral(g);
    const plan = sewerStrokePlan(g, { tool: "sewer", brush: "line", anchor: { x: 16, y: 10 }, head: { x: 12, y: 4 } }, wetOf(g));
    expect(plan && !("refused" in plan) ? plan.connect : undefined).toBeUndefined();
  });

  test("the stroke says so as it moves: begun at a manhole it is a trunk, until it reaches a slop port", () => {
    const { g } = street();
    trunk(g);
    const s = () => useWorldStore.getState();
    s().loadGrid(g);
    s().setPlaying(true);
    s().setTool("sewer");
    s().beginStroke({ x: 12, y: 6 });
    expect(s().stroke!.lateral).toBeUndefined();
    s().updateStroke({ x: 12, y: 4 });
    expect(s().stroke!.lateral).toBe(true);
    s().updateStroke({ x: 16, y: 6 });
    expect(s().stroke!.lateral).toBeUndefined();
    s().cancelStroke();
    s().beginStroke({ x: 12, y: 4 });
    expect(s().stroke!.lateral).toBe(true);
    s().setPlaying(false);
  });

  test("a click on a trunk's middle selects it; on a manhole or its far end, a run starts; its card can add a manhole", () => {
    const { g } = street();
    trunk(g);
    expect(pipeClick(g, "sewer", { x: 8, y: 6 })).toBe("select");
    expect(pipeClick(g, "sewer", { x: 12, y: 6 })).toBe("start");
    expect(pipeClick(g, "sewer", { x: 16, y: 10 })).toBe("start");
    lateral(g);
    expect(pipeClick(g, "sewer", { x: 12, y: 5 })).toBe("select");
    const s = () => useWorldStore.getState();
    s().loadGrid(g);
    s().setPlaying(true);
    s().addManholeAt({ x: 8, y: 6 });
    expect(s().grid.sewerFit[idx(s().grid, 8, 6)]).toBe(SEWER_FIT.node);
    s().setPlaying(false);
  });
});

describe("slop through the sewers", () => {
  test("drains a workplace's tank down its lateral and the trunk, out of the outfall into the lake", () => {
    resetCooling();
    const { g, a, field } = street();
    trunk(g);
    lateral(g);
    const desks = new Map([[a.id, { used: 1 }]]);
    // The water runs too, as it does in the game: slop let out and never carried off would stand over the outfall and drown it.
    for (let k = 0; k < 120; k++) { runMains(field, g, 1); stepSlop(g, field, desks, 0.5, 1); stepWater(field, 1); }
    expect(tanksOf(g).get(a.id)!.level).toBeLessThan(1);
    expect(foulingIn(field)).toBeGreaterThan(0);
    expect([...sewerReportsFor(g).values()][0].state).toBe("flowing");
    expect(mainReportAt(g, 12, 5)?.state).toBe("flowing");
    // ONE REPORT TYPE: the trunk says what a main does — what it carries, could carry, its length and bore — and its own beside. @see PipeReport
    const r = [...sewerReportsFor(g).values()][0];
    expect(r.flow).toBe(r.trunk.delivered);
    expect(r.flow).toBeGreaterThan(0);
    expect(r.capacity).toBeGreaterThanOrEqual(r.flow);
    expect([r.length, r.bore]).toEqual([solveSewers(g).nets[0].cells.length, 1]);
  });

  test("a sewer beside a port no longer joins it by itself: without a lateral the tank fills and spills", () => {
    resetCooling();
    const { g, a, field } = street();
    trunk(g);
    const desks = new Map([[a.id, { used: 1 }]]);
    for (let k = 0; k < 400; k++) { runMains(field, g, 1); stepSlop(g, field, desks, 1, 1); }
    expect(tanksOf(g).get(a.id)!.spilling).toBe(true);
    expect(g.main.some((m) => m & MAIN_SEWER)).toBe(false);
  });

  test("more than the trunk carries comes up at a manhole — once its pipe and its shaft are full", () => {
    const { g, a } = street();
    trunk(g);
    lateral(g);
    // A wide lateral pours in twice what the flat trunk carries.
    for (let y = 4; y <= 6; y++) g.main[idx(g, 12, y)] |= MAIN_BORE;
    g.rev++;
    const h = hooks(), tank = { level: 100 };
    const step = () => { stepSewers(g, new Map([[a.id, tank]]), 0.25, h); return [...sewerReportsFor(g).values()][0]; };
    // Not at once: the first of it goes into the pipe.
    const first = step();
    expect(first.state).toBe("flowing");
    expect(first.trunk.spilled).toBe(0);
    let r = step();
    for (let k = 0; k < 40; k++) r = step();
    expect(r.state).toBe("surcharged");
    // Two a second in, one a second on down the trunk, the other up in the street.
    expect(r.trunk.inflow).toBeCloseTo(2, 5);
    expect(r.trunk.spilled).toBeCloseTo(1, 1);
    expect(r.trunk.delivered).toBeCloseTo(1, 1);
    // At a manhole, not mid-pipe.
    const s = solveSewers(g);
    const spilt = [...h.out.keys()].filter((k) => !s.nets[0].exits.some((e) => ((e / g.w) | 0) * 100 + (e % g.w) === k));
    expect(spilt.length).toBeGreaterThan(0);
    expect(spilt.every((k) => s.nets[0].nodes.some((n) => ((n / g.w) | 0) * 100 + (n % g.w) === k))).toBe(true);
    // None made or lost: what left the tank is in the pipe, out of the outfall, or up in the street.
    expect(100 - tank.level).toBeCloseTo(slopInSewers(g) + [...h.out.values()].reduce((n, v) => n + v, 0), 9);
  });

  test("a sewer stands as full as it is loaded, and slop takes a moment to come down it", () => {
    const { g, a } = street();
    trunk(g);
    lateral(g);
    const h = hooks(), tank = { level: 100 };
    const step = () => { stepSewers(g, new Map([[a.id, tank]]), 1 / 30, h); return [...sewerReportsFor(g).values()][0]; };
    // The first frames: slop in at the manhole, none yet at the outfall.
    expect(step().trunk.delivered).toBe(0);
    expect(sewerFillAt(g, idx(g, 12, 6))).toBeGreaterThan(0);
    let r = step();
    for (let k = 0; k < 30 * 20; k++) r = step();
    // Settled: all of it through, nothing up in the street, the pipe part full.
    expect(r.state).toBe("flowing");
    expect(r.trunk.delivered).toBeCloseTo(r.trunk.inflow, 2);
    expect(r.trunk.spilled).toBe(0);
    const fill = sewerFillAt(g, idx(g, 12, 6))!;
    expect(fill).toBeGreaterThan(0.2);
    expect(fill).toBeLessThanOrEqual(1);
  });

  test("a backed-up manhole passes nothing on: it fills, and then everything comes up there", () => {
    const { g, a } = street();
    trunk(g);
    lateral(g);
    const node = idx(g, 12, 6);
    const h = hooks({ backedUp: node }), tank = { level: 100 };
    let r = [...sewerReportsFor(g).values()][0];
    for (let k = 0; k < 20; k++) { stepSewers(g, new Map([[a.id, tank]]), 0.25, h); r = [...sewerReportsFor(g).values()][0]; }
    expect(r.state).toBe("backed-up");
    expect(r.trunk.spilled).toBeCloseTo(1, 5);
    expect(r.trunk.delivered).toBe(0);
    // All of it at that manhole, less what its pipe and shaft hold.
    expect([...h.out.keys()]).toEqual([6 * 100 + 12]);
    expect(h.out.get(6 * 100 + 12)! + slopInSewers(g)).toBeCloseTo(100 - tank.level, 9);
  });

  test("an unpaid lift station stops, and the slop comes up behind it", () => {
    // A hill in the way, too high to dig through.
    const { g, a } = street((x) => (x >= 6 && x <= 8 ? 9 : 2));
    trunk(g);
    lateral(g);
    const paid = hooks({ room: () => 0 });
    stepSewers(g, new Map([[a.id, { level: 100 }]]), 1, paid);
    expect([...sewerReportsFor(g).values()][0].trunk.lifts.length).toBe(1);
    expect([...sewerReportsFor(g).values()][0].state).toBe("flowing");
    const unpaid = hooks({ pay: () => false });
    stepSewers(g, new Map([[a.id, { level: 100 }]]), 1, unpaid);
    expect([...sewerReportsFor(g).values()][0].state).toBe("unpaid");
  });
});

describe("ice in a sewer", () => {
  /** A trickle of slop for `secs` at `cold` °C; the report after, and what came out by tile. */
  const run = (g: Grid, id: number, cold: number, secs: number, feed = 0.02) => {
    const h = hooks({ cold }), tank = { level: 0 };
    for (let k = 0; k < secs * 4; k++) { tank.level += feed * 0.25; stepSewers(g, new Map([[id, tank]]), 0.25, h); }
    return { r: [...sewerReportsFor(g).values()][0], h, tank };
  };
  const iceOf = (g: Grid) => Math.max(...solveSewers(g).nets[0].cells.map((i) => sewerLiveAt(g, i)?.ice ?? 0));

  test("a buried trunk never freezes, however cold and however little runs in it", () => {
    const { g, a } = street();
    trunk(g);
    lateral(g);
    const { r } = run(g, a.id, -15, 900);
    expect(iceOf(g)).toBe(0);
    expect(r.state).toBe("flowing");
    expect(r.trunk.delivered).toBeCloseTo(0.02, 4);
  });

  test("a lift station barely running freezes shut, the slop backs up behind it, and a thaw clears it", () => {
    const { g, a } = street((x) => (x >= 6 && x <= 8 ? 9 : 2));
    trunk(g);
    lateral(g);
    const cold = run(g, a.id, -6, 600);
    expect(iceOf(g)).toBeGreaterThanOrEqual(0.98);
    expect(cold.r.state).toBe("frozen");
    expect(cold.r.trunk.delivered).toBeLessThan(1e-9);
    // What cannot get by comes up at the manhole above it; none is lost.
    expect(cold.r.trunk.spilled).toBeGreaterThan(0);
    expect([...cold.h.out.values()].reduce((n, v) => n + v, 0) + slopInSewers(g) + cold.tank.level).toBeCloseTo(0.02 * 600, 6);
    const warm = run(g, a.id, 5, 120);
    expect(iceOf(g)).toBe(0);
    expect(warm.r.state).toBe("flowing");
    expect(warm.r.trunk.delivered).toBeGreaterThan(0);
  });

  test("one carrying its fill stays all but clear through the same cold", () => {
    const { g, a } = street((x) => (x >= 6 && x <= 8 ? 9 : 2));
    trunk(g);
    lateral(g);
    const { r } = run(g, a.id, -6, 600, 1);
    expect(iceOf(g)).toBeLessThan(0.1);
    expect(r.state).not.toBe("frozen");
    expect(r.trunk.delivered).toBeGreaterThan(0.9);
  });

  test("its ice is saved with the map and is there when it is opened", async () => {
    const { fromJSON, serializeWorld, toJSON } = await import("../io/serialize");
    const { sewerIceSaved } = await import("./flow");
    const { g, a } = street((x) => (x >= 6 && x <= 8 ? 9 : 2));
    trunk(g);
    lateral(g);
    run(g, a.id, -6, 200);
    const was = iceOf(g);
    expect(was).toBeGreaterThan(0.3);
    expect(sewerIceSaved(g).length).toBeGreaterThan(0);
    const loaded = fromJSON(toJSON(serializeWorld(g, { terrain: [null], paved: [null] }))).grid;
    // At nought nothing freezes and nothing thaws: what the file had.
    stepSewers(loaded, new Map(), 0.25, hooks({ cold: 0 }));
    expect(iceOf(loaded)).toBeCloseTo(was, 2);
  });

  test("a frozen lift station is not paid for", () => {
    const { g, a } = street((x) => (x >= 6 && x <= 8 ? 9 : 2));
    trunk(g);
    lateral(g);
    run(g, a.id, -6, 600);
    let paid = 0;
    stepSewers(g, new Map([[a.id, { level: 1 }]]), 0.25, hooks({ cold: -6, pay: (s) => { paid += s; return true; } }));
    expect(paid).toBe(0);
  });
});

describe("a drowned outfall on a sewer with an inlet too", () => {
  test("lets out its limit once in a frame: what comes round by the inlet is counted in it", () => {
    const g = createGrid(24, 14);
    fillTerrain(g, 1);
    for (let y = 0; y < 14; y++) for (let x = 0; x < 24; x++) setHeight(g, x, y, 2);
    // A trunk under y = 6: its outfall at x = 2, an inlet with nothing behind it at x = 18, and a storm drain
    // near each, so both ends are sent all they can take.
    const east = (["N", "E", "S", "W"] as const).find((s) => NEIGHBOUR[s][0] === 1 && NEIGHBOUR[s][1] === 0)!;
    const west = ({ N: "S", S: "N", E: "W", W: "E" } as const)[east];
    for (let x = 2; x <= 18; x++) g.sewer[idx(g, x, 6)] |= (x > 2 ? DIR[west] : 0) | (x < 18 ? DIR[east] : 0);
    const exit = idx(g, 2, 6);
    g.sewerFit[exit] = SEWER_FIT.outfall;
    g.sewerFit[idx(g, 18, 6)] = SEWER_FIT.inlet;
    for (const x of [6, 14]) { g.sewerFit[idx(g, x, 6)] = SEWER_FIT.node; g.sewer[idx(g, x, 6)] |= SEWER_GRATE; }
    edited(g);
    const share = 0.5;
    const h = hooks({
      standing: () => 100, drain: (_x, _y, depth) => ({ depth, strength: 1 }),
      surface: (x, y) => (idx(g, x, y) === exit ? g.height[exit] + OUTFALL_CLEAR + DROWNED * (1 - share) : -Infinity),
    });
    let out = 0;
    for (let k = 0; k < 30 * 30; k++) {
      const was = h.out.get(6 * 100 + 2) ?? 0;
      stepSewers(g, new Map(), 1 / 30, h);
      if (k >= 30 * 20) out += (h.out.get(6 * 100 + 2) ?? 0) - was;
    }
    const most = sewerReportsFor(g).get(0)!.capacity * share;
    expect(most).toBeGreaterThan(0);
    // All it may, and no more: not its own share and then the inlet's on top of it.
    expect(out / 10).toBeGreaterThan(most * 0.9);
    expect(out / 10).toBeLessThanOrEqual(most * 1.001);
  });
});

describe("a manhole put into the middle of a trunk", () => {
  test("leaves the slop standing in the pipe where it is: none of it comes up in the street", () => {
    const g = createGrid(40, 6);
    fillTerrain(g, 1);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 40; x++) setHeight(g, x, y, 4);
    const east = (["N", "E", "S", "W"] as const).find((s) => NEIGHBOUR[s][0] === 1 && NEIGHBOUR[s][1] === 0)!;
    const west = ({ N: "S", S: "N", E: "W", W: "E" } as const)[east];
    for (let x = 2; x <= 34; x++) g.sewer[idx(g, x, 2)] |= (x > 2 ? DIR[west] : 0) | (x < 34 ? DIR[east] : 0);
    g.sewerFit[idx(g, 2, 2)] = SEWER_FIT.outfall;
    g.sewerFit[idx(g, 34, 2)] = SEWER_FIT.node;
    g.sewer[idx(g, 34, 2)] |= SEWER_GRATE;
    edited(g);
    // Storm water going through it, let out at the outfall, till it stands as full as it runs.
    const h = hooks({ standing: () => 5, drain: (_x, _y, depth) => ({ depth, strength: 1 }) });
    for (let k = 0; k < 600; k++) stepSewers(g, new Map(), 1 / 30, h);
    const held = slopInSewers(g);
    expect(held).toBeGreaterThan(4);
    // A manhole at x = 13: every spacing node beyond it moves a tile (14, 18, … become 17, 21, …).
    g.sewerFit[idx(g, 13, 2)] = SEWER_FIT.node;
    edited(g);
    h.out.clear();
    stepSewers(g, new Map(), 1e-9, { ...h, standing: () => 0 });
    expect(sewerFillAt(g, idx(g, 14, 2))).toBeNull();
    expect(sewerFillAt(g, idx(g, 17, 2))).toBeGreaterThan(0.5);
    // Nothing anywhere but at the outfall, and all of it still in the pipe (but what that one moment let out).
    expect([...h.out.keys()].filter((k) => k !== 2 * 100 + 2)).toEqual([]);
    expect(slopInSewers(g)).toBeCloseTo(held, 4);
  });

  test("and a trunk dug up still puts what stood in it out on the ground", () => {
    const g = createGrid(40, 6);
    fillTerrain(g, 1);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 40; x++) setHeight(g, x, y, 4);
    const east = (["N", "E", "S", "W"] as const).find((s) => NEIGHBOUR[s][0] === 1 && NEIGHBOUR[s][1] === 0)!;
    const west = ({ N: "S", S: "N", E: "W", W: "E" } as const)[east];
    for (let x = 2; x <= 34; x++) g.sewer[idx(g, x, 2)] |= (x > 2 ? DIR[west] : 0) | (x < 34 ? DIR[east] : 0);
    g.sewerFit[idx(g, 2, 2)] = SEWER_FIT.outfall;
    g.sewerFit[idx(g, 34, 2)] = SEWER_FIT.node;
    g.sewer[idx(g, 34, 2)] |= SEWER_GRATE;
    edited(g);
    const h = hooks({ standing: () => 5, drain: (_x, _y, depth) => ({ depth, strength: 1 }) });
    for (let k = 0; k < 600; k++) stepSewers(g, new Map(), 1 / 30, h);
    const held = slopInSewers(g);
    for (let x = 2; x <= 34; x++) { g.sewer[idx(g, x, 2)] = 0; g.sewerFit[idx(g, x, 2)] = 0; }
    edited(g);
    h.out.clear();
    stepSewers(g, new Map(), 1 / 30, { ...h, standing: () => 0 });
    expect([...h.out.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(held, 6);
    expect(slopInSewers(g)).toBe(0);
  });
});
