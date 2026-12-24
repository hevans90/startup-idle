/**
 * Ice in a main: standing water in the cold freezes and shuts it, water kept moving does not, a thaw clears it,
 * and what a card is told to say follows. @see mains freeze
 */
import { afterEach, describe, expect, test } from "bun:test";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx, setHeight, type Grid } from "../grid";
import { resetCooling, stepCooling, tankFor } from "../projects/cooling";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { createWaterField } from "./field";
import { layMain, mainReportAt, planMain, runMains } from "./mains";
import { SAYS } from "./main-says";
import { BOILER, setLit } from "../winter";

afterEach(() => resetCooling());

function lakeside(rise: number) {
  const g = createGrid(30, 12);
  fillTerrain(g, 1);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 30; x++) setHeight(g, x, y, x <= 3 ? rise - 6 : 0);
  for (let y = 0; y < 12; y++) for (let x = 0; x <= 3; x++) g.pool[idx(g, x, y)] = 6;
  commit(g, createHistory(), placeCommand(g, { ...structureDef("datacentre")!, placement: undefined }, 18, 2)!);
  const dc = [...g.structures.values()].find((s) => s.def === "datacentre")!;
  return { g, dc };
}
const lay = (g: Grid) => {
  const cells = Array.from({ length: 16 }, (_, k) => ({ x: 4 + k, y: 5 }));
  const p = planMain(g, cells, (x, y) => g.pool[idx(g, x, y)] > 0, false);
  if ("refused" in p) throw new Error(p.refused);
  layMain(g, p.cells);
};
const lakes = new WeakMap<object, Float32Array>();
/** Seconds of the mains at a warmth, the tank kept full (nothing drawn) or kept empty (always drawing). */
function run(g: Grid, field: ReturnType<typeof createWaterField>, dc: number, seconds: number, temp: number, drinking: boolean) {
  field.columns.iceTemp = temp;
  // (The lake kept as it was: nothing here runs the water, and a main drawing for minutes would drain it.)
  const lake = (lakes.get(field) ?? lakes.set(field, field.columns.depth.slice()).get(field))!;
  for (let t = 0; t < seconds * 10; t++) {
    const tank = tankFor(dc)!;
    if (drinking) tank.level = 0;
    runMains(field, g, 0.1);
    field.columns.depth.set(lake);
  }
  return mainReportAt(g, 10, 5)!;
}

describe("ice in a main", () => {
  test("a main whose tanks are full stands still, ices up and freezes shut; a thaw clears it", () => {
    const { g, dc } = lakeside(5);
    lay(g);
    const field = createWaterField(g);
    stepCooling(g, 10, false, 0.01);
    // Filled, and then nothing drinks.
    run(g, field, dc.id, 20, 10, false);
    expect(mainReportAt(g, 10, 5)!.state).toBe("full");
    const icing = run(g, field, dc.id, 60, -4, false);
    expect(icing.state).toBe("icing");
    expect(icing.ice!).toBeGreaterThan(0.25);
    const frozen = run(g, field, dc.id, 240, -4, false);
    expect(frozen.ice!).toBeGreaterThanOrEqual(0.98);
    // Shut, it fills nothing however empty its tank.
    const level = (tankFor(dc.id)!.level = 0);
    const shut = run(g, field, dc.id, 5, -4, false);
    expect(shut.state).toBe("frozen");
    expect(tankFor(dc.id)!.level).toBeCloseTo(level, 3);
    expect(SAYS[shut.state].title).toBe("Frozen");
    const clear = run(g, field, dc.id, 120, 6, true);
    expect(clear.ice).toBeUndefined();
    expect(clear.state).toBe("flowing");
  });

  test("its ice is saved with the map and is there when it is opened", async () => {
    const { fromJSON, serializeWorld, toJSON } = await import("../io/serialize");
    const { mainsIceSaved } = await import("./mains");
    const { g, dc } = lakeside(5);
    lay(g);
    const field = createWaterField(g);
    stepCooling(g, 10, false, 0.01);
    run(g, field, dc.id, 20, 10, false);
    const was = run(g, field, dc.id, 100, -4, false).ice!;
    expect(was).toBeGreaterThan(0.4);
    expect(mainsIceSaved(g).length).toBeGreaterThan(0);
    const loaded = fromJSON(toJSON(serializeWorld(g, { terrain: [null], paved: [null] }, field))).grid;
    const next = createWaterField(loaded);
    // At nought nothing freezes and nothing thaws: what the file had.
    next.columns.iceTemp = 0;
    runMains(next, loaded, 0.1);
    expect(mainReportAt(loaded, 10, 5)!.ice!).toBeCloseTo(was, 2);
  });

  test("a map edit leaves a clear run clear, though the stubs at both its ends are frozen shut", async () => {
    const { mainLiveAt } = await import("./mains");
    const { fromJSON, serializeWorld, toJSON } = await import("../io/serialize");
    const { g, dc } = lakeside(5);
    lay(g);
    // Two dead ends off the run, two tiles apart: water stands in them, and moves in the run between.
    for (const x of [8, 10]) {
      const p = planMain(g, [5, 6, 7, 8].map((y) => ({ x, y })), (cx, cy) => g.pool[idx(g, cx, cy)] > 0, false);
      if ("refused" in p) throw new Error(p.refused);
      layMain(g, p.cells);
    }
    const field = createWaterField(g);
    stepCooling(g, 10, false, 0.01);
    run(g, field, dc.id, 20, 10, true);
    run(g, field, dc.id, 400, -4, true);
    for (const x of [8, 10]) expect(mainLiveAt(g, idx(g, x, 7))!.ice).toBeGreaterThanOrEqual(0.98);
    expect(mainLiveAt(g, idx(g, 9, 5))!.ice).toBeLessThan(0.05);
    // Anything on the map changed: the networks are made again, each run with its own ice and no other's.
    g.rev++;
    field.columns.iceTemp = 0;
    runMains(field, g, 0.1);
    for (const x of [8, 10]) expect(mainLiveAt(g, idx(g, x, 7))!.ice).toBeGreaterThanOrEqual(0.98);
    expect(mainLiveAt(g, idx(g, 9, 5))!.ice).toBeLessThan(0.05);
    // The building at the run's end is still fed.
    tankFor(dc.id)!.level = 0;
    for (let t = 0; t < 20; t++) runMains(field, g, 0.1);
    expect(mainReportAt(g, 10, 5)!.state).not.toBe("frozen");
    expect(tankFor(dc.id)!.level).toBeGreaterThan(0.2);
    // And the same through a file.
    const loaded = fromJSON(toJSON(serializeWorld(g, { terrain: [null], paved: [null] }, field))).grid;
    const next = createWaterField(loaded);
    next.columns.iceTemp = 0;
    runMains(next, loaded, 0.1);
    for (const x of [8, 10]) expect(mainLiveAt(loaded, idx(loaded, x, 7))!.ice).toBeGreaterThanOrEqual(0.98);
    expect(mainLiveAt(loaded, idx(loaded, 9, 5))!.ice).toBeLessThan(0.05);
  });

  test("a run wholly in a lit boiler house's heat stands still through the cold and does not freeze; out of it, or with the boiler out, it does", () => {
    // Boilers along the run, so that all of it is within reach of one.
    const through = (xs: number[], lit: boolean) => {
      const { g, dc } = lakeside(5);
      lay(g);
      for (const x of xs) commit(g, createHistory(), placeCommand(g, { ...structureDef(BOILER)!, placement: undefined }, x, 8)!);
      setLit(lit);
      const field = createWaterField(g);
      stepCooling(g, 10, false, 0.01);
      run(g, field, dc.id, 20, 10, false);
      return run(g, field, dc.id, 300, -4, false).ice ?? 0;
    };
    try {
      expect(through([5, 11, 17], true)).toBeLessThan(0.05);
      expect(through([5], true)).toBeGreaterThanOrEqual(0.98);
      expect(through([5, 11, 17], false)).toBeGreaterThanOrEqual(0.98);
    } finally { setLit(true); }
  });

  test("a file from before ice was kept by joint has it by tile, and is read so", async () => {
    const { mainLiveAt, stashMainsIce } = await import("./mains");
    const { g } = lakeside(5);
    lay(g);
    stashMainsIce(g, Array.from({ length: 30 }, (_, x): [number, number] => [idx(g, x, 5), 0.6]).filter(([c]) => g.main[c] !== 0), [], 1, true);
    const field = createWaterField(g);
    field.columns.iceTemp = 0;
    runMains(field, g, 0.1);
    expect(mainLiveAt(g, idx(g, 10, 5))!.ice).toBeCloseTo(0.6, 2);
  });

  test("a main kept flowing through the same cold stays clear", () => {
    const { g, dc } = lakeside(5);
    lay(g);
    const field = createWaterField(g);
    stepCooling(g, 10, false, 0.01);
    const r = run(g, field, dc.id, 300, -4, true);
    expect(r.state).toBe("flowing");
    expect(r.ice ?? 0).toBeLessThan(0.05);
  });
});
