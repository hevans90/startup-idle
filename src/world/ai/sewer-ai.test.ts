import { afterEach, describe, expect, test } from "bun:test";

import { setSlopMaking } from "../../game/slop";
import { commit, createHistory } from "../edit/commands";
import { MAIN_END, SEWER_FIT, createGrid, fillTerrain, idx, setHeight, type Grid } from "../grid";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { createWaterField } from "../water/field";
import { upstreamOfTown } from "../water/pollution";
import { planSewer, routeSewer } from "../sewers/lay";
import { lateralReach } from "../sewers/reach";
import { useWorldStore } from "../../state/world.store";
import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { tanksOf } from "../slop/tanks";
import { waterDesk } from "./pilot/desks/water";
import { livePurse } from "./pilot/live";
import Decimal from "break_infinity.js";
import { useMoneyStore } from "../../state/money.store";
import { SEWER_BORE } from "../grid";
import { laySewerPath, widenSewer } from "../play/build-actions";
import { solveSewers } from "../sewers/solve";
import { NO_WAY, drowned, neededSewer, reliefTrunk, spillMend, spillNeed, trunkInto, trunkRoute } from "./sewer-ai";

afterEach(() => setSlopMaking(0));

/** A lake down the west edge; a vibe office on x 10–11, y 3–4, its slop port at (12, 4). */
function street() {
  const g = createGrid(24, 16);
  fillTerrain(g, 1);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) setHeight(g, x, y, x <= 3 ? -2 : 2);
  for (let y = 0; y < 16; y++) for (let x = 0; x <= 3; x++) g.pool[idx(g, x, y)] = 4;
  commit(g, createHistory(), placeCommand(g, { ...structureDef("office-vibe")!, placement: undefined }, 10, 3)!);
  return g;
}
const wetOf = (g: Grid) => (x: number, y: number) => g.pool[idx(g, x, y)] > 0;
const PRICES = { unit: 10, liftPrice: 1000 };

/** Plan a trunk along cells and lay it. */
function lay(g: Grid, cells: { x: number; y: number }[]) {
  const p = planSewer(g, cells, wetOf(g), PRICES);
  if ("refused" in p) throw new Error(p.refused);
  for (const c of p.cells) {
    const i = idx(g, c.x, c.y);
    g.sewer[i] |= c.join;
    if (p.staged.sewerFit[i]) g.sewerFit[i] = p.staged.sewerFit[i];
  }
  g.rev++;
  return p;
}
const fitAtEnd = (g: Grid, cells: { x: number; y: number }[]) => {
  const p = planSewer(g, cells, wetOf(g), PRICES);
  if ("refused" in p) throw new Error(p.refused);
  return p.staged.sewerFit[idx(g, cells.at(-1)!.x, cells.at(-1)!.y)];
};

describe("the AI's sewers", () => {
  test("with nothing laid, a trunk from beside the port to the bank, for an outfall", () => {
    const g = street();
    const cells = trunkRoute(g, { x: 13, y: 4 }, wetOf(g))!;
    expect(cells[0]).toEqual({ x: 13, y: 4 });
    expect(cells.at(-1)!.x).toBe(4);
    expect(fitAtEnd(g, cells)).toBe(SEWER_FIT.outfall);
  });

  test("with a refinery in reach, to its inlet instead, though the water is nearer", () => {
    const g = street();
    commit(g, createHistory(), placeCommand(g, { ...structureDef("refinery")!, placement: undefined }, 18, 8)!);
    const cells = trunkRoute(g, { x: 13, y: 4 }, wetOf(g))!;
    expect(fitAtEnd(g, cells)).toBe(SEWER_FIT.inlet);
  });

  test("onto a live sewer already laid, joining it", () => {
    const g = street();
    lay(g, routeSewer(g, { x: 0, y: 10 }, { x: 14, y: 10 }, wetOf(g))!);
    const cells = trunkRoute(g, { x: 13, y: 4 }, wetOf(g))!;
    expect(cells.at(-1)!.y).toBe(10);
  });

  test("let out downstream of the town's intake, not into the water it drinks", () => {
    // A river down the west edge, falling southward (y up); an intake at (4, 8).
    const g = createGrid(24, 24);
    fillTerrain(g, 1);
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) setHeight(g, x, y, x <= 3 ? -2 - (y >> 1) : 2);
    for (let y = 0; y < 24; y++) for (let x = 0; x <= 3; x++) g.pool[idx(g, x, y)] = 4;
    g.mainEnd[idx(g, 4, 8)] = MAIN_END.intake;
    const upstream = upstreamOfTown(createWaterField(g), g);
    expect(upstream.has(idx(g, 3, 4))).toBe(true);
    expect(upstream.has(idx(g, 3, 14))).toBe(false);
    expect(trunkRoute(g, { x: 13, y: 4 }, wetOf(g), upstream)!.at(-1)!.y).toBeGreaterThan(9);
    // With nothing to keep clean, the nearest water.
    expect(trunkRoute(g, { x: 13, y: 4 }, wetOf(g))!.at(-1)!.y).toBeLessThan(8);
  });

  test("a pump's water is the town's too: upstream of it is no place for an outfall", () => {
    const g = createGrid(24, 24);
    fillTerrain(g, 1);
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) setHeight(g, x, y, x <= 3 ? -2 - (y >> 1) : 2);
    for (let y = 0; y < 24; y++) for (let x = 0; x <= 3; x++) g.pool[idx(g, x, y)] = 4;
    g.mainEnd[idx(g, 4, 8)] = MAIN_END.pump;
    const upstream = upstreamOfTown(createWaterField(g), g);
    expect(upstream.has(idx(g, 3, 4))).toBe(true);
    expect(upstream.has(idx(g, 3, 14))).toBe(false);
  });

  test("goes round a hill rather than over it, so nothing need be lifted", () => {
    const g = street();
    // A ridge across the way to the water, but for a gap at the south.
    for (let y = 0; y < 13; y++) setHeight(g, 8, y, 12);
    const cells = trunkRoute(g, { x: 13, y: 4 }, wetOf(g))!;
    expect(cells.some((c) => c.x === 8 && c.y < 13)).toBe(false);
  });

  test("only wanted while there is slop: a trunk first, then the lateral down into it", () => {
    const g = street();
    expect(neededSewer(g)).toBeNull();
    setSlopMaking(1);
    const trunk = neededSewer(g)!;
    expect(trunk.kind).toBe("trunk");
    lay(g, trunk.cells);
    const lateral = neededSewer(g)!;
    expect(lateral.kind).toBe("lateral");
    expect(lateral.cells[0]).toEqual({ x: 12, y: 4 });
    expect(lateral.cells.length).toBeLessThanOrEqual(7);
  });

  test("a street between a workplace and the nearest manhole: no connection over it — a trunk in beside the port instead", () => {
    const g = street();
    setSlopMaking(1);
    // A live trunk east of a street down x = 14: its manhole at (16, 4) is four tiles from the port, and across the road.
    for (let y = 0; y < 16; y++) g.paved[idx(g, 14, y)] = 1;
    lay(g, [...Array.from({ length: 13 }, (_, k) => ({ x: 4 + k, y: 12 })), ...Array.from({ length: 8 }, (_, k) => ({ x: 16, y: 11 - k }))]);
    expect(g.sewerFit[idx(g, 16, 4)]).toBe(SEWER_FIT.node);
    expect(lateralReach(g)[idx(g, 15, 4)]).toBe(1);
    expect(lateralReach(g)[idx(g, 12, 4)]).toBe(-1);
    const job = neededSewer(g)!;
    expect(job.kind).toBe("trunk");
    // From open ground beside the port, where its manhole can take the connection.
    expect(g.paved[idx(g, job.cells[0].x, job.cells[0].y)]).toBe(0);
    expect(Math.abs(job.cells[0].x - 12) + Math.abs(job.cells[0].y - 4)).toBe(1);
    lay(g, job.cells);
    const lateral = neededSewer(g)!;
    expect(lateral.kind).toBe("lateral");
    expect(lateral.cells.every((c) => g.paved[idx(g, c.x, c.y)] === 0)).toBe(true);
  });

  test("a manhole set in a road takes no connection: the AI does not try for one", () => {
    const g = street();
    setSlopMaking(1);
    // The trunk runs under a street along y = 6, its manhole at (12, 6) in the road, two tiles from the port.
    for (let x = 4; x < 24; x++) g.paved[idx(g, x, 6)] = 1;
    lay(g, Array.from({ length: 9 }, (_, k) => ({ x: 4 + k, y: 6 })));
    expect(g.sewerFit[idx(g, 12, 6)]).toBe(SEWER_FIT.node);
    expect(lateralReach(g)[idx(g, 12, 4)]).toBe(-1);
    expect(neededSewer(g)!.kind).toBe("trunk");
  });

  test("a block it means to build on gets a trunk into it, unless a manhole reaches it", () => {
    const g = street();
    const box = { x0: 14, y0: 8, x1: 22, y1: 14 };
    const job = trunkInto(g, box)!;
    expect(job.kind).toBe("trunk");
    expect(job.cells[0]).toEqual({ x: 18, y: 11 });
    lay(g, job.cells);
    expect(trunkInto(g, box)).toBeNull();
  });
});

describe("a tank spilling is never passed over in silence", () => {
  const office = (g: Grid) => [...g.structures.values()].find((s) => s.def === "office-vibe")!;

  test("what it waits on: a way to a sewer; and its port cleared, once that is built over", () => {
    const g = street();
    expect(spillNeed(g, office(g), 1)).toBe(NO_WAY);
    commit(g, createHistory(), placeCommand(g, { ...structureDef("rack")!, placement: undefined }, 12, 4)!);
    expect(spillNeed(g, office(g), 1)).toBe("its slop port cleared");
  });

  test("the Water desk lists it, with what it waits on, when it has no sewer to lay for it", () => {
    useWorldStore.getState().loadGrid(street(), [null]);
    const g = useWorldStore.getState().grid, s = office(g);
    const desk = waterDesk();
    expect(desk.propose(livePurse()).some((j) => j.id.startsWith("spill:"))).toBe(false);
    tanksOf(g).set(s.id, { level: 9, capacity: 2, rate: 1, spilling: true });
    // (No slop is being made, by the economy's count, so no sewer is planned: the case of one it cannot mend.)
    const jobs = waterDesk().propose(livePurse());
    const job = jobs.find((j) => j.id === `spill:${s.id}`)!;
    expect(job.needs![0].says).toBe(NO_WAY);
    expect(job.says).toBe("Stop a tank spilling");
    resetAllGameStores();
  });
});

describe("a spilling tank's sewer is widened", () => {
  test("a connection carrying less than its tank makes is widened by the desk; and a sewer, as its card widens it", () => {
    useWorldStore.getState().loadGrid(street(), [null]);
    useWorldStore.setState({ playing: true });
    useMoneyStore.setState({ money: new Decimal(1e12) });
    setSlopMaking(1);
    const g = useWorldStore.getState().grid, s = [...g.structures.values()].find((x) => x.def === "office-vibe")!;
    // Its trunk, then its connection, as the desk lays them.
    for (let k = 0; k < 2; k++) { const job = neededSewer(g)!; expect(laySewerPath(job.cells, job.kind === "lateral")).toBe(true); }
    expect(neededSewer(g)).toBeNull();
    expect(spillNeed(g, s, 0.1)).toBe("its sewer to catch up");
    expect(spillNeed(g, s, 99)).toBe("a wider connection");
    expect(spillMend(g, s, 99)).not.toBeNull();

    tanksOf(g).set(s.id, { level: 9, capacity: 2, rate: 99, spilling: true });
    const job = waterDesk().propose({ ...livePurse(), income: 100 }).find((j) => j.id.startsWith("widen:connection"))!;
    expect(job.says).toBe("Widen an office's connection");
    expect(job.run()).toEqual({ ok: true });
    expect(spillMend(g, s, 99)).toBeNull();

    const net = solveSewers(g).nets[0], at = { x: net.cells[0] % g.w, y: (net.cells[0] / g.w) | 0 };
    expect(widenSewer(at)).toBe(true);
    expect(solveSewers(g).nets[0].cells.every((i) => (g.sewer[i] & SEWER_BORE) !== 0)).toBe(true);
    expect(widenSewer(at)).toBe(false);
    useWorldStore.setState({ playing: false });
    resetAllGameStores();
  });
});

describe("a sewer whose outfalls the water has risen over", () => {
  test("is known for drowned, and given a new outfall at the shore as it stands, from one of its manholes", () => {
    useWorldStore.getState().loadGrid(street(), [null]);
    useWorldStore.setState({ playing: true });
    useMoneyStore.setState({ money: new Decimal(1e12) });
    setSlopMaking(1);
    const g = useWorldStore.getState().grid;
    const trunk = neededSewer(g)!;
    expect(laySewerPath(trunk.cells)).toBe(true);
    const net = solveSewers(g).nets[0], out = net.exits[0];
    expect(drowned(g, net, () => 0)).toBe(false);
    // Four half steps of water over its outfall, and none on the bank beside.
    const depth = (i: number) => (i === out ? 4 : 0);
    expect(drowned(g, net, depth)).toBe(true);
    const relief = reliefTrunk(g, net, depth)!;
    expect(net.nodes).toContain(idx(g, relief.cells[0].x, relief.cells[0].y));
    expect(laySewerPath(relief.cells)).toBe(true);
    const after = solveSewers(g).nets;
    expect(after.length).toBe(1);
    expect(after[0].exits.length).toBe(2);
    useWorldStore.setState({ playing: false });
    resetAllGameStores();
  });
});
