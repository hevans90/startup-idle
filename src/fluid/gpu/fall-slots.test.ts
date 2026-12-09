/**
 * A fall's arrays are kept only for edges with a place among them. @see FALL_FIELDS
 *
 * What is held here: a flat map gives no places, a cliff gives one to each of its edges and to no other, a place
 * once given is kept, an edit gives places only to the cliffs it made, and the arrays come back by edge as they
 * went up.
 */
import { describe, expect, test } from "bun:test";

import { createColumnField } from "../columns";
import { CLING, FALL_MIN } from "../falls";
import { fieldSizes, slotEdges, unpackFall, type GpuState } from "./state";

const stateFor = (edges: number, cap: number) =>
  ({ edgeSlot: new Int32Array(edges), slotEdge: new Int32Array(cap), slotN: 1, fallFull: false }) as unknown as GpuState;

describe("fall places", () => {
  test("a flat map has none, and its resting falls are not held ones", () => {
    const f = createColumnField(8, 8);
    const s = stateFor(8 * 8 * 2, 64);
    expect(f.falls.since[0]).toBe(Math.fround(CLING));
    expect(slotEdges(s, f, null, true)).toEqual([]);
    expect(s.slotN).toBe(1);
  });

  test("a cliff's edges get one each, once", () => {
    const f = createColumnField(8, 8);
    // (A wall down the map: columns x >= 4 stand a cliff higher.)
    for (let y = 0; y < 8; y++) for (let x = 4; x < 8; x++) f.ground[y * 8 + x] = FALL_MIN + 1;
    const s = stateFor(8 * 8 * 2, 64);
    const got = slotEdges(s, f, null, true);
    // (The x edge between columns 3 and 4 of every row.)
    expect(got.sort((a, b) => a - b)).toEqual(Array.from({ length: 8 }, (_, y) => (y * 8 + 3) * 2));
    expect(s.slotN).toBe(9);
    expect(slotEdges(s, f, null, true)).toEqual([]);
    for (const k of got) expect(s.slotEdge[s.edgeSlot[k]]).toBe(k);
  });

  test("an edit places the cliffs of its rows, the row before's edges down among them", () => {
    const f = createColumnField(8, 8);
    const s = stateFor(8 * 8 * 2, 64);
    slotEdges(s, f, null, true);
    f.ground[3 * 8 + 2] = FALL_MIN + 2;
    const got = slotEdges(s, f, [3, 3]).sort((a, b) => a - b);
    // (The raised column's four edges: left's x, its own x, the row before's y, its own y.)
    expect(got).toEqual([(2 * 8 + 2) * 2 + 1, (3 * 8 + 1) * 2, (3 * 8 + 2) * 2, (3 * 8 + 2) * 2 + 1]);
  });

  test("a fall the host holds gets a place where the ground makes no cliff", () => {
    const f = createColumnField(8, 8);
    f.falls.air[10] = 0.5;
    const s = stateFor(8 * 8 * 2, 64);
    expect(slotEdges(s, f, null, true)).toEqual([10]);
  });

  test("no room is said, and nothing is written past the end", () => {
    const f = createColumnField(8, 8);
    for (let y = 0; y < 8; y++) for (let x = 4; x < 8; x++) f.ground[y * 8 + x] = FALL_MIN + 1;
    const s = stateFor(8 * 8 * 2, 4);
    expect(slotEdges(s, f, null, true).length).toBe(3);
    expect(s.fallFull).toBe(true);
    expect(s.slotN).toBe(4);
  });

  test("an array comes back by edge, at rest where there is no place", () => {
    const s = stateFor(16, 8);
    s.edgeSlot[5] = 1; s.slotEdge[1] = 5; s.edgeSlot[9] = 2; s.slotEdge[2] = 9; s.slotN = 3;
    const into = new Float32Array(16).fill(7);
    unpackFall(s, new Float32Array([CLING, 0.25, 0.5]), into, CLING);
    expect(into[5]).toBe(0.25);
    expect(into[9]).toBe(0.5);
    expect(into[0]).toBe(Math.fround(CLING));
  });

  test("the state is as long as the places and not as the edges", () => {
    const all = fieldSizes(100, 100, 2, 1), few = fieldSizes(100, 100, 2, 1, 1000);
    expect(all.air).toBe(100 * 100 * 4 * 2 + 1);
    expect(few.air).toBe(1000);
    expect(few.cliff).toBe(1000);
    expect(few.edgeSlot).toBe(100 * 100 * 4 * 2);
  });
});
