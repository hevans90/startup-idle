import { describe, expect, test } from "bun:test";

import {
  BREAKERS, E, N, S, SIZE, UPLINK_FAR, W, aiTurn, atCore, endsOf, held, itsSignal, lock, makeBoard, port, reaches,
  surgeAt, turn, turnEvery, turnable, turned, unturned, uplinkDistance, type Board,
} from "./shutdown-puzzle";

/** A rand from a seed, the same every run. */
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("the shutdown puzzle", () => {
  test("turns a tile's ends a quarter clockwise, or back", () => {
    expect(turned(N)).toBe(E);
    expect(turned(W)).toBe(N);
    expect(turned(N | E, 2)).toBe(S | W);
    expect(turned(N, -1)).toBe(W);
  });

  test("deals boards with nothing done, its signal far from the uplink — and every objective reachable", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const b = makeBoard(seeded(seed));
      const yours = held(b), its = itsSignal(b, yours);
      expect(BREAKERS.some((id) => reaches(b, yours, port(b, id)))).toBe(false);
      expect(atCore(b, yours)).toBe(false);
      expect(uplinkDistance(b, yours, its)).toBeGreaterThanOrEqual(UPLINK_FAR);
      // Every tile put back as dealt: the ways carry your signal to every breaker and to the core.
      const solved = unturned(b), mine = held(solved);
      for (const id of BREAKERS) expect(reaches(solved, mine, port(solved, id))).toBe(true);
      expect(atCore(solved, mine)).toBe(true);
      expect(b.tiles).toHaveLength(SIZE * SIZE);
    }
  });

  test("your signal holds what it reaches: the AI cannot turn it, nor run through it", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const b = unturned(makeBoard(seeded(seed)));
      const yours = held(b), its = itsSignal(b, yours);
      for (const i of yours) { expect(its.has(i)).toBe(false); expect(turnable(b, i, yours)).toBe(false); }
      // All held as dealt, its signal walled in by the way to its core.
      const t = aiTurn(b, seeded(seed));
      if (t) expect(yours.has(t.i)).toBe(false);
    }
  });

  test("the AI turns a tile toward its uplink, never a firewalled one; a firewall stops its signal", () => {
    let nearer = 0;
    const rand = seeded(42);
    for (let seed = 1; seed <= 10; seed++) {
      const b = makeBoard(seeded(seed));
      const before = uplinkDistance(b);
      const t = aiTurn(b, () => 0.9)!;
      expect(t).not.toBeNull();
      if (uplinkDistance(turn(b, t.i, t.k)) < before) nearer++;
      const locked = lock(b, t.i, true);
      const again = aiTurn(locked, rand);
      expect(again?.i).not.toBe(t.i);
      for (const i of itsSignal(locked)) expect(locked.tiles[i].locked).toBeFalsy();
    }
    // Working toward its uplink, every turn closes in.
    expect(nearer).toBe(10);
  });

  test("left alone, it reaches its uplink, never walling itself in", () => {
    const rand = seeded(11);
    for (let seed = 1; seed <= 10; seed++) {
      let b: Board = makeBoard(seeded(seed));
      for (let k = 0; k < 60 && uplinkDistance(b) > 0; k++) { const t = aiTurn(b, rand); if (t) b = turn(b, t.i, t.k); }
      expect(uplinkDistance(b)).toBe(0);
    }
  });

  test("a surge scrambles loose tiles only; it turns faster as time runs out and each breaker cut", () => {
    const b = unturned(makeBoard(seeded(9)));
    const yours = held(b);
    for (const i of surgeAt(b, seeded(2))) expect(turnable(b, i, yours)).toBe(true);
    expect(turnEvery(1, 0)).toBeLessThan(turnEvery(0, 0));
    expect(turnEvery(0, 2)).toBeLessThan(turnEvery(0, 0));
    expect(endsOf({ ends: W | E, turns: 1 })).toBe(N | S);
  });
});
