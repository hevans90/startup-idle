/**
 * THE MAINS ON THE DEVICE: the host packs its networks, grants each outlet
 * what its tank has room for, and takes what the device says it delivered.
 * Run here against the shader's own text (`shaderTwin`), on the same rig the
 * host's solver is measured on: the two carry the same, no tank is given
 * more than it holds however late the answers come, and no water is made or
 * lost between the lake, the pipe and the tank. @see fluid/gpu/pipes, plans/pipe-network.md
 */
import { afterEach, describe, expect, test } from "bun:test";

import { PUMP_HEAD } from "../../game/cooling";
import { PUMP_MOST } from "../../game/mains";
import { shaderTwin, type Twin } from "../../fluid/gpu/pipes.test-kit";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx, setHeight, type Grid } from "../grid";
import { hoseFor, onMains, resetCooling, stepCooling, tankFor } from "../projects/cooling";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { totalWater } from "../../fluid/columns";
import { createWaterField, setWaterEdge, stepWater, type WaterField } from "./field";
import { layMain, mainReportsFor, planMain, runMains, waterInMains } from "./mains";

afterEach(resetCooling);

/** A lake, a bank, a main down it and a Data Centre at its end. @see mains-capacity.test */
function rig(run: number, rise: number, pump: boolean): { g: Grid; f: WaterField; dc: number } {
  const w = run + 12, g = createGrid(w, 12);
  fillTerrain(g, 1);
  for (let y = 0; y < 12; y++) for (let x = 0; x < w; x++) setHeight(g, x, y, x <= 3 ? rise - 6 : x === 4 ? Math.max(rise, 0) + 2 : 0);
  for (let y = 0; y < 12; y++) for (let x = 0; x <= 3; x++) g.pool[idx(g, x, y)] = 6;
  commit(g, createHistory(), placeCommand(g, { ...structureDef("datacentre")!, placement: undefined }, 4 + run - 2, 2)!);
  const dc = [...g.structures.values()].find((s) => s.def === "datacentre")!.id;
  const plan = planMain(g, Array.from({ length: run }, (_, k) => ({ x: 4 + k, y: 5 })), (x, y) => g.pool[idx(g, x, y)] > 0, pump);
  if ("refused" in plan) throw new Error(plan.refused);
  layMain(g, plan.cells);
  const f = createWaterField(g);
  setWaterEdge(f, false);
  stepCooling(g, 0, false, 0);
  return { g, f, dc };
}

/** Freeze a sheet of `ice` out of every wet column, the rest of its water parked under it. As the solver leaves a lake frozen over. */
function freezeOver(f: WaterField, ice: number) {
  const c = f.columns;
  for (let i = 0; i < c.depth.length; i++) if (c.depth[i] > ice) { c.under[i] = c.depth[i] - ice; c.ice[i] = ice; c.depth[i] = 0; }
  c.iced = true;
  c.iceTemp = 0;
}

/** Water a second into a tank kept emptied, on the device's twin or the host. */
function flow(rise: number, pump: boolean, device: boolean, late = 0, frozen = false): number {
  const { g, f, dc } = rig(20, rise, pump);
  if (frozen) {
    freezeOver(f, 0.5);
    // A sheet over the lake: nothing liquid stands on it, and what there is of it is parked under.
    const lake = (5 * 4 + 2) * f.columns.nx + 6;
    expect(f.columns.depth[lake]).toBe(0);
    expect(f.columns.under[lake]).toBeGreaterThan(3);
  }
  if (device) f.columns.pipes = shaderTwin(f.columns, late).port;
  const t = tankFor(dc)!;
  let got = 0;
  for (let n = 0; n < 60 * 30; n++) {
    t.capacity = 1e9; t.level = 0;
    runMains(f, g, 1 / 60);
    stepWater(f, 1 / 60);
    if (n >= 60 * 10) got += t.level;
  }
  return got / 20;
}

const total = (f: WaterField) => f.columns.depth.reduce((n, d) => n + d, 0);
const delivered = (t: Twin) => { const o = t.offsets(); return t.buffer[o.delivered] + t.buffer[o.delivered + 1]; };
const heldOn = (t: Twin) => { const o = t.offsets(); let n = 0; for (let k = o.held; k < o.flow; k++) n += t.buffer[k]; return n; };

describe("the mains on the device", () => {
  test("while the hoses are on a fire the water stands in the pipe, as on the host: none is drawn to be thrown away", () => {
    const hosed = (device: boolean) => {
      const { g, f, dc } = rig(20, 5, false);
      if (device) f.columns.pipes = shaderTwin(f.columns, 2).port;
      const t = tankFor(dc)!;
      t.capacity = 1e9; t.level = 0;
      const frames = (n: number) => { for (let k = 0; k < n; k++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); } };
      frames(600);
      expect(t.level).toBeGreaterThan(1);
      hoseFor(10 * 60 * 1000);
      // (What was on its way when the hoses went on is let go by: counted from a moment after.)
      frames(10);
      // (Both in the columns' own measure: a draw is taken out of one column.)
      const lake = totalWater(f.columns), pipe = waterInMains(g);
      frames(600);
      return { tank: t.level, lake: lake - totalWater(f.columns), pipe: waterInMains(g) - pipe, on: onMains(dc) };
    };
    const host = hosed(false);
    resetCooling();
    const device = hosed(true);
    for (const r of [host, device]) {
      expect(r.tank).toBe(0);
      // What left the lake is in the pipe: the main fills to its pressure and stands.
      expect(r.lake).toBeLessThan(1.5);
      // (To what a pipe still filling moves in the frames the device's answers are behind by.)
      expect(Math.abs(r.pipe - r.lake)).toBeLessThan(0.1);
      // And the building is on the mains still, for the hydrants.
      expect(r.on).toBe(true);
    }
    expect(device.lake).toBeCloseTo(host.lake, 1);
  }, 30_000);

  test("a gravity run carries what the host's solver does", () => {
    const host = flow(5, false, false), device = flow(5, false, true);
    if (process.env.BALANCE) console.log(`host ${host.toFixed(4)} device ${device.toFixed(4)}`);
    expect(host).toBeGreaterThan(0.5);
    expect(device / host).toBeCloseTo(1, 2);
  }, 30_000);

  test("and a pump's run, answers three frames late", () => {
    const host = flow(-(PUMP_HEAD / 2), true, false), device = flow(-(PUMP_HEAD / 2), true, true, 3);
    expect(host).toBeGreaterThan(0.2);
    expect(device / host).toBeCloseTo(1, 2);
  }, 30_000);

  test("an intake under a sheet of ice draws on, as the host's does", () => {
    const host = flow(5, false, false, 0, true), device = flow(5, false, true, 2, true);
    expect(host).toBeGreaterThan(0.5);
    expect(device / host).toBeCloseTo(1, 1);
  }, 30_000);

  test("a pump with two runs leaving it draws what one pump moves, as the host's does", () => {
    const drawn = (device: boolean) => {
      const { g, f } = rig(20, -(PUMP_HEAD / 2), true);
      // A second run off the pump's own tile, to a second Data Centre.
      commit(g, createHistory(), placeCommand(g, { ...structureDef("datacentre")!, placement: undefined }, 10, 6)!);
      const plan = planMain(g, [...[5, 6, 7, 8].map((y) => ({ x: 4, y })), ...Array.from({ length: 8 }, (_, k) => ({ x: 4 + k, y: 9 }))], (x, y) => g.pool[idx(g, x, y)] > 0, true);
      if ("refused" in plan) throw new Error(plan.refused);
      layMain(g, plan.cells);
      stepCooling(g, 0, false, 0);
      const tanks = [...g.structures.values()].filter((s) => s.def === "datacentre").map((s) => tankFor(s.id)!);
      expect(tanks.length).toBe(2);
      if (device) f.columns.pipes = shaderTwin(f.columns, 2).port;
      let got = 0;
      for (let n = 0; n < 60 * 30; n++) {
        for (const t of tanks) { if (n >= 60 * 10) got += t.level; t.capacity = 1e9; t.level = 0; }
        runMains(f, g, 1 / 60);
        stepWater(f, 1 / 60);
      }
      expect([...mainReportsFor(g).values()].filter((r) => r.outlets.length === 2).length).toBe(1);
      return got / 20;
    };
    const host = drawn(false), device = drawn(true);
    expect(host).toBeGreaterThan(0.2);
    expect(host).toBeLessThanOrEqual(PUMP_MOST * 1.02);
    expect(device / host).toBeCloseTo(1, 1);
  }, 60_000);

  test("a tank is given what it has room for and no more, however late the answers", () => {
    const { g, f, dc } = rig(20, 5, false);
    const twin = shaderTwin(f.columns, 3);
    f.columns.pipes = twin.port;
    const t = tankFor(dc)!;
    t.capacity = 3; t.level = 0;
    let most = 0;
    for (let n = 0; n < 60 * 12; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); most = Math.max(most, t.level); }
    expect(most).toBeLessThanOrEqual(3 + 1e-6);
    expect(t.level).toBeCloseTo(3, 4);
    // Every drop the device let out reached the tank: none in the air, none twice.
    expect(delivered(twin)).toBeCloseTo(3, 4);
    expect([...mainReportsFor(g).values()][0].state).toBe("full");
  }, 30_000);

  test("two outlets on one building share its room: no more leaves the pipes than the tank takes", () => {
    const { g, f, dc } = rig(20, 5, false);
    // A second main, to the Data Centre's other inlet: along y = 1 and down past its far wall.
    const plan = planMain(g, [...Array.from({ length: 22 }, (_, k) => ({ x: 4 + k, y: 1 })), { x: 25, y: 2 }, { x: 25, y: 3 }], (x, y) => g.pool[idx(g, x, y)] > 0, false);
    if ("refused" in plan) throw new Error(plan.refused);
    layMain(g, plan.cells);
    const twin = shaderTwin(f.columns, 2);
    f.columns.pipes = twin.port;
    const t = tankFor(dc)!;
    t.capacity = 10; t.level = 0;
    for (let n = 0; n < 60 * 20; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); }
    const reports = [...mainReportsFor(g).values()];
    expect(reports.map((r) => r.outlets.map((o) => o.building))).toEqual([[dc], [dc]]);
    const o = twin.offsets(), each = [0, 1].map((j) => twin.buffer[o.delivered + 2 * j] + twin.buffer[o.delivered + 2 * j + 1]);
    // Both carried; and between them what the tank had room for — not that much each, the second lot thrown
    // away. (To a trace: a share passed from one outlet to the other while an answer is on its way back.)
    expect(Math.min(...each)).toBeGreaterThan(1);
    expect(each[0] + each[1]).toBeLessThan(10 + 0.01);
    expect(t.level).toBeCloseTo(10, 3);
  }, 30_000);

  test("a grant is taken back when the tank is filled from elsewhere", () => {
    const { g, f, dc } = rig(20, 5, false);
    const twin = shaderTwin(f.columns, 2);
    f.columns.pipes = twin.port;
    const t = tankFor(dc)!;
    t.capacity = 50; t.level = 0;
    for (let n = 0; n < 60; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); }
    // Filled by another hand, all but a little: the device stops at what there is still room for.
    t.level = 49.5;
    const had = delivered(twin);
    for (let n = 0; n < 60 * 8; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); }
    expect(delivered(twin) - had).toBeLessThan(0.6);
    expect(t.level).toBeCloseTo(50, 3);
  }, 30_000);

  test("an upload replaced loses nothing in the air: what the device let out in its last frames still reaches the tank", () => {
    const { g, f, dc } = rig(20, 5, false);
    const twin = shaderTwin(f.columns, 3);
    f.columns.pipes = twin.port;
    const t = tankFor(dc)!;
    t.capacity = 1e9; t.level = 0;
    let out = 0;
    for (let n = 0; n < 60 * 12; n++) {
      // The map edited three times a second, each an upload anew, its counts begun again.
      if (n > 120 && n % 20 === 0) g.rev++;
      const loads = twin.loads(), was = delivered(twin);
      runMains(f, g, 1 / 60);
      stepWater(f, 1 / 60);
      out += twin.loads() === loads ? delivered(twin) - was : delivered(twin);
    }
    expect(twin.loads()).toBeGreaterThan(25);
    expect(out).toBeGreaterThan(3);
    if (process.env.BALANCE) console.log(`let out ${out.toFixed(4)} tank ${t.level.toFixed(4)}`);
    // All but the last few frames' worth, still on its way back.
    expect(t.level).toBeLessThanOrEqual(out + 1e-4);
    expect(out - t.level).toBeLessThan(0.08);
  }, 30_000);

  test("no water is made or lost between the lake, the pipe and the tank", () => {
    const { g, f, dc } = rig(20, 5, false);
    const twin = shaderTwin(f.columns, 2);
    f.columns.pipes = twin.port;
    const t = tankFor(dc)!;
    t.capacity = 1e9; t.level = 0;
    runMains(f, g, 1 / 60);
    const before = total(f) + heldOn(twin) + delivered(twin);
    for (let n = 0; n < 60 * 8; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); }
    expect(delivered(twin)).toBeGreaterThan(3);
    const after = total(f) + heldOn(twin) + delivered(twin);
    expect(Math.abs(after - before)).toBeLessThan(0.02);
    // The host's own count of what stands in the pipe follows the device's, a few frames behind.
    expect(waterInMains(g)).toBeCloseTo(heldOn(twin), 1);
  }, 30_000);

  test("a map edited is packed again, and the old network's answers are not taken for the new one's", () => {
    const { g, f, dc } = rig(20, 5, false);
    const twin = shaderTwin(f.columns, 3);
    f.columns.pipes = twin.port;
    const t = tankFor(dc)!;
    t.capacity = 1e9; t.level = 0;
    for (let n = 0; n < 120; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); }
    expect(twin.loads()).toBe(1);
    const had = t.level;
    g.rev++;
    for (let n = 0; n < 4; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); }
    expect(twin.loads()).toBe(2);
    // Four frames on, with nothing back yet for the new upload, the tank has not jumped.
    expect(t.level - had).toBeLessThan(0.2);
    for (let n = 0; n < 120; n++) { runMains(f, g, 1 / 60); stepWater(f, 1 / 60); }
    expect(t.level - had).toBeGreaterThan(1);
  }, 30_000);
});
