/**
 * WATER READ WHOLE: under a sheet of ice, under a bridge, and after a save made in a flood or a drought.
 */
import { describe, expect, test } from "bun:test";

import { FLOW_DEFAULTS, createColumnField, type ColumnField } from "../../fluid/columns";
import { commit, createHistory } from "../edit/commands";
import { createFleet, sampleWater, stepFleet } from "../boats/fleet";
import { hasRiver, mapRiver, tileDepthOf, tileIceOf } from "../boats/river";
import { createTraffic, stepTraffic, trafficSteer } from "../boats/traffic";
import { createGrid, edited, fillTerrain, idx, setInflow, type Grid } from "../grid";
import { fromJSON, serializeWorld, toJSON } from "../io/serialize";
import { release, stepSlop, tanksOf } from "../slop/tanks";
import { SEAPORTS, structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { createWaterField, depthAt, drainAt, setWaterEdge, slotDepthAt, syncGround, UNSETTLED, waterOn } from "./field";

const river = (deep: number, w = 40): Grid => {
  const g = createGrid(w, 18, 1);
  for (let y = 6; y <= 10; y++) for (let x = 0; x < w; x++) { g.height[idx(g, x, y)] = -deep - 1; g.pool[idx(g, x, y)] = deep; }
  for (let y = 6; y <= 10; y++) setInflow(g, 0, y, deep);
  edited(g);
  return g;
};
const columnsOf = (g: Grid): ColumnField => {
  const c = createColumnField(g.w * 4, g.h * 4, { ...FLOW_DEFAULTS, wind: 0 }, 0.25);
  for (let y = 0; y < c.ny; y++) for (let x = 0; x < c.nx; x++) { c.depth[y * c.nx + x] = g.pool[idx(g, x >> 2, y >> 2)]; c.ground[y * c.nx + x] = g.height[idx(g, x >> 2, y >> 2)]; }
  return c;
};
/** Frozen over as the solver leaves it: the water parked under the sheet. */
const freeze = (c: ColumnField, ice: number) => {
  for (let i = 0; i < c.cells; i++) if (c.depth[i] > 0.5) { c.under[i] = c.depth[i] - ice; c.ice[i] = ice; c.depth[i] = 0; }
  c.iced = true;
};

describe("water under ice", () => {
  test("a frozen river is as deep as it was, and shut to ships", () => {
    const g = river(4), c = columnsOf(g);
    expect(mapRiver(g, tileDepthOf(c), undefined, tileIceOf(c)).iced).toBe(0);
    freeze(c, 0.3);
    const r = mapRiver(g, tileDepthOf(c), undefined, tileIceOf(c));
    expect(r.iced).toBe(200);
    expect(r.sources).toHaveLength(0);
    expect(tileDepthOf(c)(0, 20, 8)).toBeCloseTo(3.7, 4);
    // A boat rides the ice's top, not the bed.
    expect(sampleWater(c, 20, 8).surface).toBeCloseTo(-1, 4);
  });

  test("all of a tile's water is read, and slop goes into a frozen river, not on the bank", () => {
    const g = river(4), f = createWaterField(g);
    setWaterEdge(f, false);
    freeze(f.columns, 0.3);
    expect(depthAt(f, 20, 8)).toBe(0);
    expect(waterOn(f, 20, 8)).toBeCloseTo(4, 1);
    release(g, f, 20, 5, 4);
    expect(depthAt(f, 20, 5)).toBe(0);
    expect(depthAt(f, 20, 6)).toBeGreaterThan(0);
  });
});

describe("water under a bridge", () => {
  test("slop let out beside it goes into the river, and can be mopped up there", () => {
    const g = river(4);
    for (let x = 6; x < 12; x++) for (let y = 6; y <= 10; y++) { g.deck[idx(g, x, y)] = 1; g.deckZ[idx(g, x, y)] = 4; }
    edited(g);
    const f = createWaterField(g);
    setWaterEdge(f, false); syncGround(f, g);
    const was = depthAt(f, 8, 6);
    release(g, f, 8, 5, 4);
    expect(slotDepthAt(f, 8, 6, 1)).toBe(0);
    expect(depthAt(f, 8, 6)).toBeGreaterThan(was);
    drainAt(f, 8, 6, Infinity, 0);
    expect(depthAt(f, 8, 6)).toBe(0);
  });
});

describe("a map saved in a drought or a flood", () => {
  for (const [name, level] of [["drought", 0], ["flood", 9]] as const) test(`opens with its ${name}'s water, and its rules by the river as it normally stands`, () => {
    const g = river(4), f = createWaterField(g);
    for (let i = 0; i < f.columns.cells; i++) if (f.columns.depth[i] > 0) f.columns.depth[i] = level;
    f.unsettled = UNSETTLED;
    const saved = toJSON(serializeWorld(g, { terrain: ["grass"], paved: [null] }, f));
    const h = fromJSON(saved).grid, back = createWaterField(h);
    expect(depthAt(back, 20, 8)).toBeCloseTo(level, 0);
    expect([...h.pool]).toEqual([...g.pool]);
    expect(hasRiver(h)).toBe(true);
    // Saved again before it has settled, the same.
    expect(back.unsettled).toBe(UNSETTLED);
    expect(h.poolRest).toBeUndefined();
  });
});

test("boats leave a river with no way out by the way they came in", () => {
  const g = river(3, 24);
  commit(g, createHistory(), placeCommand(g, SEAPORTS[0], 10, 4)!);
  const c = columnsOf(g);
  for (let y = 0; y < c.ny; y++) for (let x = c.nx - 8; x < c.nx; x++) c.depth[y * c.nx + x] = Math.min(c.depth[y * c.nx + x], 0.6);
  const t = createTraffic(), f = createFleet();
  let calls = 0, most = 0;
  for (let k = 0; k < 300 * 15; k++) {
    stepTraffic(t, f, g, c, 1 / 15);
    stepFleet(f, c, 1 / 15, trafficSteer(t));
    calls += t.calls.splice(0).length;
    most = Math.max(most, f.boats.length);
  }
  expect(calls).toBeGreaterThan(5);
  expect(most).toBeLessThan(7);
}, 60_000);

test("a slop tank does not spill because less is made", () => {
  const g = createGrid(24, 24);
  fillTerrain(g, 1);
  commit(g, createHistory(), placeCommand(g, structureDef("studio")!, 10, 10)!);
  const id = [...g.structures.keys()][0], step = (rate: number, s: number) => { for (let n = 0; n < s * 10; n++) stepSlop(g, null, new Map([[id, { used: 100 }]]), rate, 0.1); };
  step(0.01, 100);
  const full = tanksOf(g).get(id)!.level;
  step(0.005, 0.1);
  expect(tanksOf(g).get(id)!.level).toBeCloseTo(full, 0);
  expect(tanksOf(g).get(id)!.capacity).toBeGreaterThanOrEqual(full - 1e-6);
});
