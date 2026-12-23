import { describe, expect, test } from "bun:test";

import { heldNow, isPaused, onPause, onResume, playNow, usePauseStore } from "./pause.store";

describe("the pause", () => {
  test("holds while anyone asks, and runs again when the last lets go, told how long it stood still", () => {
    const paused: number[] = [], resumed: number[] = [];
    const off = [onPause((now) => paused.push(now)), onResume((ms) => resumed.push(ms))];
    const p = usePauseStore.getState();
    p.hold("a"); p.hold("b"); p.hold("a");
    expect(isPaused()).toBe(true);
    expect(paused).toHaveLength(1);
    p.release("a");
    expect(isPaused()).toBe(true);
    expect(resumed).toHaveLength(0);
    p.release("b");
    expect(isPaused()).toBe(false);
    expect(resumed).toHaveLength(1);
    expect(resumed[0]).toBeGreaterThanOrEqual(0);
    p.release("b");
    expect(resumed).toHaveLength(1);
    off.forEach((f) => f());
  });

  test("its two clocks stand still while it holds: one goes on from the wall clock after, the other from where it was", () => {
    const real = Date.now;
    let wall = 1_000_000;
    Date.now = () => wall;
    try {
      const p = usePauseStore.getState();
      const play0 = playNow();
      expect(heldNow()).toBe(wall);
      wall += 5_000;
      expect(playNow() - play0).toBe(5_000);
      p.hold("clock");
      const held = heldNow();
      wall += 900_000;                                       // a quarter of an hour paused
      expect(heldNow()).toBe(held);
      expect(playNow() - play0).toBe(5_000);
      p.release("clock");
      expect(heldNow()).toBe(wall);                          // deadlines are moved on by the resume itself
      expect(playNow() - play0).toBe(5_000);                 // and nothing counted from its own time saw the pause
      wall += 2_000;
      expect(playNow() - play0).toBe(7_000);
    } finally { Date.now = real; }
  });
});
