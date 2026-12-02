import { describe, expect, test } from "bun:test";

import { isPaused, onPause, onResume, usePauseStore } from "./pause.store";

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
});
