/**
 * A building put down in standing water takes the water's place.
 *
 * To the water a building is a block `SOLID_LIFT` high. The water standing
 * where it went down used to stay in those columns — on top of the block —
 * and went over every side of it at once: a geyser over the new building.
 * It is pushed out to the sides now, and none of it is lost.
 */
import { describe, expect, test } from "bun:test";

import { groundMode, setGroundMode } from "../render/ground-mode";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx } from "../grid";
import { placeCommand } from "../structures/place";
import { structureDef } from "../structures/def";
import { totalWater } from "../../fluid/columns";
import { COLUMNS_PER_TILE, createWaterField, pourAt, setWaterEdge, stepWater, syncGround } from "./field";

describe("building in water", () => {
  test("the building's footprint gives up its water to the sides, and none is thrown over it", () => {
    const g = createGrid(24, 24);
    fillTerrain(g, 1);
    // A pond three half steps deep across the middle of the map.
    for (let y = 6; y < 18; y++) for (let x = 6; x < 18; x++) g.pool[idx(g, x, y)] = 3;
    const f = createWaterField(g);
    setWaterEdge(f, false);
    for (let n = 0; n < 30; n++) stepWater(f, 1 / 60);

    const had = totalWater(f.columns);
    const def = structureDef("studio")!;
    const cmd = placeCommand(g, def, 10, 10)!;
    commit(g, createHistory(), cmd);
    syncGround(f, g);

    const c = f.columns;
    const solid = (cx: number, cy: number) => {
      const tx = Math.floor(cx / COLUMNS_PER_TILE), ty = Math.floor(cy / COLUMNS_PER_TILE);
      return tx >= 10 && tx < 10 + def.footprint.w && ty >= 10 && ty < 10 + def.footprint.h;
    };
    let wetOnTop = 0;
    for (let cy = 0; cy < c.ny; cy++) for (let cx = 0; cx < c.nx; cx++) {
      if (solid(cx, cy) && c.depth[cy * c.nx + cx] > 0) wetOnTop++;
    }
    expect(wetOnTop).toBe(0);
    // PUSHED ASIDE, not lost: the pond holds what it held.
    expect(totalWater(c)).toBeCloseTo(had, 3);

    // And as the water runs, nothing stands higher than the pond did.
    for (let n = 0; n < 120; n++) {
      stepWater(f, 1 / 60);
      let highest = -Infinity;
      for (let k = 0; k < c.nx * c.ny; k++) if (c.depth[k] > 0.01) highest = Math.max(highest, c.ground[k] + c.depth[k]);
      // A slosh off the new wall, at most: not the top of a block `SOLID_LIFT` up.
      expect(highest).toBeLessThan(5);
    }
  });

  test("on a lake frozen over, the water parked under the sheet is pushed out with the ice, none of it lost", () => {
    const g = createGrid(24, 24);
    fillTerrain(g, 1);
    for (let y = 6; y < 18; y++) for (let x = 6; x < 18; x++) g.pool[idx(g, x, y)] = 3;
    const f = createWaterField(g);
    setWaterEdge(f, false);
    // A sheet, as the solver leaves one: the ice, the water under it parked, nothing on it. @see ColumnField.under
    const c = f.columns;
    for (let i = 0; i < c.depth.length; i++) if (c.depth[i] > 0.4) { c.under[i] = c.depth[i] - 0.4; c.ice[i] = 0.4; c.depth[i] = 0; }
    c.iced = true;
    const had = totalWater(c);
    expect(had).toBeCloseTo(3 * 12 * 12 * COLUMNS_PER_TILE * COLUMNS_PER_TILE, 3);
    commit(g, createHistory(), placeCommand(g, structureDef("studio")!, 10, 10)!);
    syncGround(f, g);
    expect(totalWater(c)).toBeCloseTo(had, 2);
    const under = 10 * COLUMNS_PER_TILE * c.nx + 10 * COLUMNS_PER_TILE;
    expect(c.depth[under] + c.ice[under] + c.under[under]).toBe(0);
  });

  test("water poured on a building runs off its roof to the ground beside it, none of it lost", () => {
    const g = createGrid(24, 24);
    fillTerrain(g, 1);
    const def = structureDef("studio")!;
    commit(g, createHistory(), placeCommand(g, def, 10, 10)!);
    const f = createWaterField(g);
    setWaterEdge(f, false);
    syncGround(f, g);
    pourAt(f, 10, 10, 6, 1, g);
    const c = f.columns;
    expect(totalWater(c)).toBeCloseTo(6 * COLUMNS_PER_TILE * COLUMNS_PER_TILE, 3);
    for (let n = 0; n < 60; n++) {
      stepWater(f, 1 / 60);
      let highest = -Infinity;
      for (let k = 0; k < c.nx * c.ny; k++) if (c.depth[k] > 0.01) highest = Math.max(highest, c.ground[k] + c.depth[k]);
      // On the ground round it, not on the block `SOLID_LIFT` up and over its sides.
      expect(highest).toBeLessThan(4);
    }
  });

  test("a puddle under the middle of a wide building is pushed out past its walls, and so is water poured on the middle of its roof", () => {
    const g = createGrid(24, 24);
    fillTerrain(g, 1);
    const def = { ...structureDef("datacentre")!, placement: undefined };
    expect(def.footprint.w).toBeGreaterThanOrEqual(3);
    expect(def.footprint.h).toBeGreaterThanOrEqual(3);
    // One tile of water, where the middle of the building will be: no open ground beside it once it is built.
    const mx = 8 + Math.floor(def.footprint.w / 2), my = 8 + Math.floor(def.footprint.h / 2);
    const f = createWaterField(g);
    setWaterEdge(f, false);
    pourAt(f, mx, my, 2, 1, g);
    const had = totalWater(f.columns);
    expect(had).toBeCloseTo(2 * COLUMNS_PER_TILE * COLUMNS_PER_TILE, 3);
    commit(g, createHistory(), placeCommand(g, def, 8, 8)!);
    syncGround(f, g);
    const c = f.columns;
    const solid = (k: number) => {
      const tx = Math.floor((k % c.nx) / COLUMNS_PER_TILE), ty = Math.floor(Math.floor(k / c.nx) / COLUMNS_PER_TILE);
      return tx >= 8 && tx < 8 + def.footprint.w && ty >= 8 && ty < 8 + def.footprint.h;
    };
    const onTop = () => c.depth.reduce((n, d, k) => n + (solid(k) ? d : 0), 0);
    expect(totalWater(c)).toBeCloseTo(had, 3);
    expect(onTop()).toBe(0);
    // And rain on the middle of the roof.
    pourAt(f, mx, my, 1, 1, g);
    expect(totalWater(c)).toBeCloseTo(had + COLUMNS_PER_TILE * COLUMNS_PER_TILE, 3);
    expect(onTop()).toBe(0);
  });
});

describe("building on a river's bank", () => {
  // A river deep in a cutting, the bank a tile's step up from it: a building levelled into the bank pulls the bed beside it up.
  const cutting = () => {
    setGroundMode("smooth");
    const g = createGrid(24, 24);
    fillTerrain(g, 1);
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const i = idx(g, x, y);
      if (x < 12) { g.height[i] = -18; g.pool[i] = 4; } else g.height[i] = x === 12 ? -12 : x === 13 ? -6 : 0;
    }
    const f = createWaterField(g);
    setWaterEdge(f, false);
    for (let n = 0; n < 60; n++) stepWater(f, 1 / 60);
    return { g, f };
  };
  const highest = (c: ReturnType<typeof cutting>["f"]["columns"]) => {
    let top = -Infinity;
    for (let k = 0; k < c.nx * c.ny; k++) if (c.depth[k] > 0.01) top = Math.max(top, c.ground[k] + c.depth[k]);
    return top;
  };

  test("the river stays at its level: none of it goes up with the ground, nor onto the bank, and none is lost", () => {
    const was = groundMode();
    try {
      for (const x of [10, 11, 12]) {
        const { g, f } = cutting(), c = f.columns;
        const river = highest(c), had = totalWater(c);
        commit(g, createHistory(), placeCommand(g, structureDef("studio")!, x, 10)!);
        syncGround(f, g);
        expect(totalWater(c)).toBeCloseTo(had, 2);
        expect(highest(c)).toBeLessThan(river + 0.6);
        for (let n = 0; n < 120; n++) {
          stepWater(f, 1 / 60);
          // (A wave off the new wall, running up the bank: not the river on top of it.)
          expect(highest(c)).toBeLessThan(river + 2.5);
        }
      }
    } finally { setGroundMode(was); }
  });
});
