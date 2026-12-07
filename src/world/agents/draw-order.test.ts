/** WHO IS DRAWN OVER WHOM: by where the camera sees each outline, not by their middles. @see town-render inFront, stack */
import { expect, test } from "bun:test";

import { inFront, stack, type Foot } from "./town-render";

/** A box along x, `l` long either way and 0.08 wide either way, filed in the band of its nearest corner. */
const box = (x: number, y: number, l: number): Foot => {
  const pts = [{ u: l, v: 0.08 }, { u: l, v: -0.08 }, { u: -l, v: 0.08 }, { u: -l, v: -0.08 }];
  return { x, y, pts, dz: 0, band: Math.max(...pts.map((p) => Math.round(x + p.u) + Math.round(y + p.v))) };
};

test("a car beside a bus's nose, farther in, is drawn first though its middle is nearer", () => {
  const bus = box(5, 5, 1), car = box(5.9, 4.75, 0.2);
  expect(car.x + car.y).toBeGreaterThan(bus.x + bus.y);
  expect(inFront(bus, car)).toBe(true);
  const l = [{ z: 0, foot: car }, { z: 0, foot: bus }];
  stack(l, 10);
  expect(l.find((d) => d.foot === bus)!.z).toBeGreaterThan(l.find((d) => d.foot === car)!.z);
});

test("a car in the nearer lane is drawn over the bus", () => {
  const bus = box(5, 5, 1), car = box(5.9, 5.25, 0.2);
  expect(inFront(car, bus)).toBe(true);
  const l = [{ z: 0, foot: bus }, { z: 0, foot: car }];
  stack(l, 10);
  expect(l.find((d) => d.foot === car)!.z).toBeGreaterThan(l.find((d) => d.foot === bus)!.z);
});

test("two that share no column of the screen are left by their middles", () => {
  const a = box(5, 6, 0.2), b = box(6, 5, 0.2);
  expect(inFront(a, b)).toBeNull();
  const l = [{ z: 0, foot: b }, { z: 0, foot: a }];
  stack(l, 11);
  expect(l.map((d) => d.z)).toEqual([0, 0]);
});
