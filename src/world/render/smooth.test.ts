import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { createGrid, fillTerrain, idx, packRamp, setHeight, type RampDir } from "../grid";
import { bandQuads } from "./ground-mesh";
import { drawnCorner, drawnHeight, smoothAt, smoothPlain } from "./drawn";
import { setGroundMode } from "./ground-mode";

const PALETTE = [null, "grass"] as const;
function rough(n = 12) {
  const grid = createGrid(n, n);
  fillTerrain(grid, 1);
  let seed = 99;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) setHeight(grid, x, y, Math.floor(rnd() * 12));
  return grid;
}

describe("the ground as one continuous surface", () => {
  beforeAll(() => setGroundMode("smooth"));
  afterAll(() => setGroundMode("smooth"));

  test("a cliff that runs askew to the grid — a stair of tiles — is one straight face, at one height all along any line beside it, and nothing opens in it", () => {
    const grid = createGrid(24, 24);
    fillTerrain(grid, 1);
    // (A stair of one along and one across, and one of two along and one across: each a straight line.)
    for (const run of [1, 2]) {
      for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) setHeight(grid, x, y, x + run * y <= 12 * (run + 1) ? 12 : 0);
      // (Along the stair, at four distances across it: the height the same all the way, to a small part of the cliff's.)
      const len = Math.hypot(run, 1), ax = run / len, ay = -1 / len;
      for (const d of [0, 0.2, 0.4, 0.6]) {
        let lo = Infinity, hi = -Infinity;
        for (let t = -3; t < 3; t += 0.07) { const z = smoothPlain(grid, 12 + t * ax - d * ay, 12 + t * ay + d * ax); lo = Math.min(lo, z); hi = Math.max(hi, z); }
        expect(hi - lo).toBeLessThan(0.6);
      }
      // (Every tile still all but its own height at its middle: a tip is cut a little, a pocket a little filled.)
      for (let y = 8; y < 16; y++) for (let x = 8; x < 16; x++) expect(Math.abs(smoothPlain(grid, x + 0.5, y + 0.5) - grid.height[idx(grid, x, y)])).toBeLessThan(1.5);
    }
    let jump = 0;
    for (let y = 8; y < 16; y += 0.01) for (let x = 8; x < 16; x += 0.31) jump = Math.max(jump, Math.abs(smoothPlain(grid, x, y + 0.01) - smoothPlain(grid, x, y)), Math.abs(smoothPlain(grid, y + 0.01, x) - smoothPlain(grid, y, x)));
    expect(jump).toBeLessThan(0.4);
  });

  test("goes through every cell's own height at its middle: to the bit where the ground is gentle, and nearly where it is cliffs", () => {
    // (Gentle: no tile more than a step or so from those round it.)
    const gentle = rough();
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) setHeight(gentle, x, y, gentle.height[idx(gentle, x, y)] % 2);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 10; x++) expect(smoothPlain(gentle, x + 0.5, y + 0.5)).toBeCloseTo(gentle.height[idx(gentle, x, y)], 9);
    // (Cliffs every way, a tile apiece: what a tile is drawn short of its own height at its middle is a small part of how far the ground about it stands apart. @see drawn cliffsOver)
    const grid = rough();
    for (let y = 2; y < 10; y++) for (let x = 2; x < 10; x++) expect(Math.abs(smoothPlain(grid, x + 0.5, y + 0.5) - grid.height[idx(grid, x, y)])).toBeLessThan(2);
  });

  test("never overshoots: between cells it stays within what the cells round it are", () => {
    const grid = rough();
    for (let y = 2; y < 9; y += 0.31) for (let x = 2; x < 9; x += 0.37) {
      let lo = Infinity, hi = -Infinity;
      // (The sixteen whose middles are round the point.)
      const i0 = Math.floor(x - 0.5), j0 = Math.floor(y - 0.5);
      for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) { const h = grid.height[idx(grid, i0 + dx, j0 + dy)]; lo = Math.min(lo, h); hi = Math.max(hi, h); }
      const z = smoothPlain(grid, x, y);
      expect(z).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(z).toBeLessThanOrEqual(hi + 1e-9);
    }
  });

  test("an even slope is a plane, and level ground level", () => {
    const grid = createGrid(8, 8);
    fillTerrain(grid, 1);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) setHeight(grid, x, y, x * 2);
    expect(smoothPlain(grid, 3.5, 4)).toBeCloseTo(6, 9);
    expect(smoothPlain(grid, 4, 4.2)).toBeCloseTo(7, 9);
    expect(smoothPlain(grid, 4.25, 3.9)).toBeCloseTo(7.5, 9);
  });

  test("one surface: every cell says the same at a corner they share, however rough the ground — no wall, no wedge", () => {
    const grid = rough();
    for (let Y = 1; Y < 12; Y++) for (let X = 1; X < 12; X++) {
      const at = [drawnCorner(grid, X - 1, Y - 1, 1, 1), drawnCorner(grid, X, Y - 1, 0, 1), drawnCorner(grid, X - 1, Y, 1, 0), drawnCorner(grid, X, Y, 0, 0)];
      expect(Math.max(...at) - Math.min(...at)).toBeLessThan(1e-9);
    }
    // And the mesh has no wall inside the map: only tops, and the map's own edge.
    for (let b = 4; b < 16; b++) {
      const q = bandQuads(grid, PALETTE, b);
      for (let k = 0; k < q.quads; k++) {
        const kind = q.verts[k * 4 * 7 + 4];
        if (kind < 0.5) continue;
        const gu = q.verts[k * 4 * 7 + 2], gv = q.verts[k * 4 * 7 + 3];
        expect(gu === 12 || gv === 12).toBe(true);
      }
    }
  });

  test("built ground is flat across its tile, and the bare ground beside it comes to meet it at its edge", () => {
    const grid = rough();
    grid.paved[idx(grid, 5, 5)] = 1;
    const h = grid.height[idx(grid, 5, 5)];
    for (const [fx, fy] of [[5, 5], [5.5, 5.5], [6, 5.3], [5.2, 6], [6, 6]]) expect(drawnHeight(grid, fx, fy)).toBeCloseTo(h, 9);
    // Just off its edge, on bare ground: all but at its height; half a tile off, the bare ground's own.
    expect(Math.abs(smoothAt(grid, 6.02, 5.5) - h)).toBeLessThan(0.2);
    expect(Math.abs(smoothPlain(grid, 6.5, 5.5) - grid.height[idx(grid, 6, 5)])).toBeLessThan(2);
  });

  test("no hole where bare ground and built ground part: whichever stands over the other in front of it has a face there", () => {
    const grid = rough(14);
    let seed = 7;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    // Built ground laid anyhow (mains: flat tiles that are not road), at heights of their own, some of them ramps.
    for (let n = 0; n < 14; n++) {
      const x = 2 + Math.floor(rnd() * 10), y = 2 + Math.floor(rnd() * 10), h = Math.floor(rnd() * 6);
      for (let k = 0; k < 3; k++) {
        const i = idx(grid, Math.min(12, x + k), y);
        grid.main[i] = 1; grid.height[i] = h;
        grid.ramp[i] = rnd() < 0.4 ? packRamp((1 + Math.floor(rnd() * 4)) as RampDir, 1) : 0;
      }
    }
    grid.rev++;
    const isBuilt = (x: number, y: number) => grid.main[idx(grid, x, y)] === 1;
    const plane = (x: number, y: number, u: number, v: number) => {
      const c = (a: number, b: number) => drawnCorner(grid, x, y, a, b);
      return (c(0, 0) * (1 - u) + c(1, 0) * u) * (1 - v) + (c(0, 1) * (1 - u) + c(1, 1) * u) * v;
    };
    // Every wall the mesh has, by the edge it stands on.
    const walls = new Set<string>();
    for (let b = 0; b < 27; b++) {
      const q = bandQuads(grid, PALETTE, b);
      for (let k = 0; k < q.quads; k++) {
        const o = k * 4 * 7, kind = q.verts[o + 4];
        if (kind < 0.5) continue;
        walls.add([kind, q.verts[o + 2], q.verts[o + 3], q.verts[o + 7 + 2], q.verts[o + 7 + 3]].join(","));
      }
    }
    let checked = 0;
    for (let y = 1; y < 12; y++) for (let x = 1; x < 12; x++) for (const [dx, dy, kind] of [[1, 0, 1], [0, 1, 2]] as const) {
      // The cell behind (x, y) and the one in front of it across this edge: one bare, one built.
      const back = isBuilt(x, y), front = isBuilt(x + dx, y + dy);
      if (back === front) continue;
      for (let k = 0; k < 4; k++) {
        const t0 = k / 4, t1 = (k + 1) / 4;
        const p = (t: number): [number, number] => dx ? [x + 1, y + t] : [x + t, y + 1];
        const zBack = (t: number) => back ? (dx ? plane(x, y, 1, t) : plane(x, y, t, 1)) : smoothAt(grid, ...p(t));
        const zFront = (t: number) => front ? (dx ? plane(x + 1, y, 0, t) : plane(x, y + 1, t, 0)) : smoothAt(grid, ...p(t));
        if (zBack(t0) - zFront(t0) <= 0.02 && zBack(t1) - zFront(t1) <= 0.02) continue;
        checked++;
        expect(walls.has([kind, ...p(t0), ...p(t1)].join(","))).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  test("a road is not a row of blocks: its tiles share their corners, so there is no wall between them or beside them, however they were laid", () => {
    const grid = rough(14);
    let seed = 11;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let n = 0; n < 14; n++) {
      const x = 2 + Math.floor(rnd() * 8), y = 2 + Math.floor(rnd() * 10), h = Math.floor(rnd() * 6);
      for (let k = 0; k < 4; k++) {
        const i = idx(grid, x + k, y);
        grid.paved[i] = 1; grid.height[i] = h + k;
        grid.ramp[i] = rnd() < 0.3 ? packRamp((1 + Math.floor(rnd() * 4)) as RampDir, 1) : 0;
      }
    }
    grid.rev++;
    // Every tile at a corner says the same of it, road or bare.
    for (let Y = 1; Y < 14; Y++) for (let X = 1; X < 14; X++) {
      const at = [drawnCorner(grid, X - 1, Y - 1, 1, 1), drawnCorner(grid, X, Y - 1, 0, 1), drawnCorner(grid, X - 1, Y, 1, 0), drawnCorner(grid, X, Y, 0, 0)];
      expect(Math.max(...at) - Math.min(...at)).toBeLessThan(1e-9);
    }
    // And the mesh has no wall inside the map.
    for (let b = 4; b < 22; b++) {
      const q = bandQuads(grid, PALETTE, b);
      for (let k = 0; k < q.quads; k++) {
        if (q.verts[k * 4 * 7 + 4] < 0.5) continue;
        const gu = q.verts[k * 4 * 7 + 2], gv = q.verts[k * 4 * 7 + 3];
        expect(gu === 14 || gv === 14).toBe(true);
      }
    }
  });

  test("it wanders: a straight crest is not drawn straight, level ground stays level, and it is never read more than a third of a tile aside", () => {
    const grid = createGrid(16, 16);
    fillTerrain(grid, 1);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) setHeight(grid, x, y, y >= 8 ? 6 : 0);
    // Along the middle of the face, the height differs from tile to tile.
    const along = Array.from({ length: 10 }, (_, k) => smoothAt(grid, 3 + k, 8));
    expect(Math.max(...along) - Math.min(...along)).toBeGreaterThan(0.5);
    // Well back on the level it is level; and nowhere is it outside what the plain surface is within a third of a tile.
    for (let x = 2; x < 14; x += 0.7) { expect(smoothAt(grid, x, 3.5)).toBeCloseTo(0, 9); expect(smoothAt(grid, x, 12.5)).toBeCloseTo(6, 9); }
    for (let x = 2; x < 14; x += 0.43) for (let y = 6.5; y < 9.5; y += 0.21) {
      const z = smoothAt(grid, x, y);
      expect(z).toBeGreaterThanOrEqual(smoothPlain(grid, x, y - 0.34) - 1e-9);
      expect(z).toBeLessThanOrEqual(smoothPlain(grid, x, y + 0.34) + 1e-9);
    }
  });
});
