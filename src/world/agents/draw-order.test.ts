/** WHO IS DRAWN OVER WHOM: by where the camera sees each outline, not by their middles. @see town-render inFront, stack */
import { describe, expect, test } from "bun:test";

import { inFront, place, stack, type Foot } from "./town-render";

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

describe("a lane nearer, a band short", () => {
  // (Two cars passing on a street along x: the nearer lane's front a band short of the farther's.)
  const pair = () => ({ near: box(20.23, 18.12, 0.2), far: box(20.39, 17.88, 0.2) });

  test("is drawn in the farther one's band", () => {
    const { near, far } = pair();
    expect(near.band).toBeLessThan(far.band);
    expect(inFront(near, far)).toBe(true);
    place([near, far], () => false);
    expect(near.at).toBe(far.band);
    expect(near.tuck || far.tuck).toBe(false);
  });

  test("with a building of that band in front of it: both drawn under that band's buildings", () => {
    const { near, far } = pair();
    place([near, far], (x, y) => x === 20 && y === 19);
    expect(near.at).toBe(far.band);
    expect(near.tuck).toBe(true);
    expect(far.tuck).toBe(true);
  });

  test("with one of a band between in front of it: left in its own", () => {
    const { near, far } = pair();
    far.band += 1; // (as if its front reached a band further on)
    expect(inFront(near, far)).toBe(true);
    place([near, far], (x, y) => x === 20 && y === 19);
    expect(near.at).toBe(near.band);
  });

  test("not when the farther one stands on a building of its band", () => {
    const { near, far } = pair();
    place([near, far], (x, y) => (x === 20 && y === 19) || (x === 21 && y === 18));
    expect(near.at).toBe(near.band);
    expect(near.tuck || far.tuck).toBe(false);
  });
});

test("a bus going behind the corner of a building across the road is drawn under that band's buildings", () => {
  // (Its nose a band on from its tail, the building on the near side of the road in the band of its nose.)
  const bus = box(63.14, 37.88, 0.45);
  expect(bus.band).toBe(63 + 39);
  place([bus], (x, y) => x === 63 && y === 39);
  expect(bus.tuck).toBe(true);
  // (Not when the building is one it stands on: a lorry in its own yard.)
  const lorry = box(63.14, 37.88, 0.45);
  place([lorry], (x, y) => (x === 63 && y === 39) || (x === 64 && y === 38));
  expect(lorry.tuck).toBe(false);
});
