/**
 * ICE SAVED WITH THE MAP, and taken through the time it was away. @see ice, serializeWorld
 */
import { afterEach, describe, expect, test } from "bun:test";
import { FREEZE, iceAfter, INSULATE, LOCK } from "../../fluid/ice";
import { totalWater } from "../../fluid/columns";
import { YEAR_SECONDS } from "../calendar";
import { createGrid, fillTerrain, idx, setHeight } from "../grid";
import { fromJSON, serializeWorld, toJSON } from "../io/serialize";
import { createWaterField, setWaterEdge, stepWater } from "./field";
import { AWAY_LOOK, awayTemps, holdIceTemp, iceSaved, iceYear, restoreIce, stashIce } from "./ice";

afterEach(() => holdIceTemp(null));

/** A lake four deep over the west of a small map, and its water. */
function lake() {
  const g = createGrid(12, 8);
  fillTerrain(g, 1);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) { setHeight(g, x, y, x <= 5 ? -2 : 2); if (x <= 5) g.pool[idx(g, x, y)] = 4; }
  return { g, field: createWaterField(g) };
}
/**
 * Freeze `ice` out of every wet column of tiles x 1–3, as the solver leaves a sheet: the ice, what is left parked
 * under it, and nothing on it. @see ColumnField.under
 */
function freeze(field: ReturnType<typeof createWaterField>, ice: number) {
  const c = field.columns;
  for (let cy = 0; cy < c.ny; cy++) for (let cx = 4; cx < 16; cx++) {
    const i = cy * c.nx + cx;
    c.under[i] = c.depth[i] - ice; c.ice[i] = ice; c.depth[i] = 0;
  }
  c.iced = true;
}

describe("ice left through time away", () => {
  test("grows in the cold, slower the thicker, and goes in the warm", () => {
    const cold = new Array(60).fill(-5), warm = new Array(60).fill(8);
    const thin = iceAfter(0.05, cold, 10) - 0.05, thick = iceAfter(1, cold, 10) - 1;
    expect(thin).toBeGreaterThan(0);
    expect(thick).toBeLessThan(thin);
    // (About what a sheet one thick grows at five below in ten minutes, and less as it thickens.)
    expect(thick).toBeGreaterThan(0.6 * (FREEZE * 5 * 600) / (1 + 1 / INSULATE));
    expect(thick).toBeLessThanOrEqual((FREEZE * 5 * 600) / (1 + 1 / INSULATE));
    expect(iceAfter(0.3, warm, 10)).toBe(0);
    expect(iceAfter(0.3, [], 10)).toBe(0.3);
    expect(iceAfter(0.9, cold, 10, 1, 1, Infinity, 1)).toBe(1);
  });

  test("only the last of a long absence is gone through", () => {
    holdIceTemp(-4);
    expect(awayTemps(3, 3).temps.length).toBe(0);
    expect(awayTemps(3, 3 + 100 / YEAR_SECONDS).temps.length).toBe(10);
    const long = awayTemps(1, 9);
    expect(long.temps.length * long.dt).toBe(AWAY_LOOK);
    expect(long.temps.every((t) => t === -4)).toBe(true);
  });
});

describe("saved with the map", () => {
  test("a map without ice says nothing of it", () => {
    const { g, field } = lake();
    expect(iceSaved(field)).toBeNull();
    const file = serializeWorld(g, { terrain: [null], paved: [null] }, field);
    expect("ice" in file || "iceYear" in file || "pipeIce" in file || "mainIce" in file || "sewerIce" in file).toBe(false);
  });

  test("the ice on the water comes back with the file, and no water is made or lost", () => {
    const { g, field } = lake();
    const whole = totalWater(field.columns);
    freeze(field, 0.4);
    expect(totalWater(field.columns)).toBeCloseTo(whole, 3);
    const loaded = fromJSON(toJSON(serializeWorld(g, { terrain: [null], paved: [null] }, field)));
    const next = createWaterField(loaded.grid);
    expect(next.columns.iced).toBeFalsy();
    restoreIce(next, loaded.grid, iceYear());
    const c = next.columns;
    expect(c.iced).toBe(true);
    expect(c.ice[10 * c.nx + 8]).toBeCloseTo(0.4, 5);
    // (Under a sheet: parked, and nothing on it.)
    expect(c.under[10 * c.nx + 8]).toBeCloseTo(3.6, 5);
    expect(c.depth[10 * c.nx + 8]).toBe(0);
    expect(c.ice[10 * c.nx + 20]).toBe(0);
    expect(totalWater(c)).toBeCloseTo(whole, 3);
    // Once: it is the file's, not put on again.
    restoreIce(next, loaded.grid, iceYear());
    expect(c.ice[10 * c.nx + 8]).toBeCloseTo(0.4, 5);
  });

  test("a lake the solver froze over comes back with its water: under the sheet, where it was", () => {
    const { g, field } = lake();
    setWaterEdge(field, false);
    for (let n = 0; n < 30; n++) stepWater(field, 1 / 60);
    const whole = totalWater(field.columns);
    field.columns.iceTemp = -8;
    for (let n = 0; n < 60 * 90; n++) stepWater(field, 1 / 60);
    const was = field.columns, mid = 16 * was.nx + 8;
    // (A sheet: its water parked, none of it in `depth`, which is all the pool layer was once written from.)
    expect(was.ice[mid]).toBeGreaterThanOrEqual(LOCK);
    expect(was.depth[mid]).toBe(0);
    expect(was.under[mid]).toBeGreaterThan(3);
    expect(totalWater(was)).toBeCloseTo(whole, 1);
    const loaded = fromJSON(toJSON(serializeWorld(g, { terrain: [null], paved: [null] }, field)));
    expect(loaded.grid.pool[idx(loaded.grid, 2, 4)]).toBe(4);
    const next = createWaterField(loaded.grid);
    restoreIce(next, loaded.grid, iceYear());
    const c = next.columns;
    expect(c.ice[mid]).toBeCloseTo(was.ice[mid], 2);
    expect(c.depth[mid]).toBe(0);
    // (To the half step a tile's pool is kept to.)
    expect(Math.abs(c.under[mid] - was.under[mid])).toBeLessThan(0.5);
    expect(Math.abs(totalWater(c) - whole) / whole).toBeLessThan(0.02);
  });

  test("opened after a warm spell it has gone, and after a cold one it is thicker", () => {
    const { g, field } = lake();
    freeze(field, 0.4);
    const saved = iceSaved(field)!;
    const open = (temp: number) => {
      holdIceTemp(temp);
      const next = createWaterField(g);
      stashIce(g, saved, 5);
      restoreIce(next, g, 5 + 600 / YEAR_SECONDS);
      return next.columns;
    };
    const warm = open(8);
    expect(warm.iced).toBeFalsy();
    expect(warm.depth[10 * warm.nx + 8]).toBeCloseTo(4, 5);
    const cold = open(-8);
    expect(cold.ice[10 * cold.nx + 8]).toBeGreaterThan(0.45);
    expect(cold.ice[10 * cold.nx + 8] + cold.under[10 * cold.nx + 8]).toBeCloseTo(4, 5);
  });
});

describe("a year looked at in the editor", () => {
  test("is as cold as it looks: below nought wherever snow lies, mild in summer, and held where a warmth is held", async () => {
    const { iceTempLooked } = await import("./ice");
    const { groundAt, weatherAt } = await import("../weather");
    let snowy = 0, summers = 0;
    for (let k = 0; k < 400; k++) {
      const year = 2 + k / 400, snow = groundAt(year).snow, temp = iceTempLooked(year);
      if (snow > 0.2) { snowy++; expect(temp).toBeLessThan(0); expect(temp).toBeLessThanOrEqual(weatherAt(year).temp); }
      else expect(temp).toBe(weatherAt(year).temp);
      // (The year turns at the spring: its middle is high summer.)
      if (weatherAt(year).temp > 12) { summers++; expect(temp).toBeGreaterThan(0); }
    }
    expect(snowy).toBeGreaterThan(20);
    expect(summers).toBeGreaterThan(50);
    holdIceTemp(-7);
    expect(iceTempLooked(2.5)).toBe(-7);
  });
});
