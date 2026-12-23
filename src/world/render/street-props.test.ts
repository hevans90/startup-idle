import { describe, expect, test } from "bun:test";

import { vary } from "./street-props";

describe("a street tree's tint", () => {
  test("is a touch lighter or darker than its kind's, never more than a tenth", () => {
    let lo = 255, hi = 0;
    for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) {
      const c = vary(0x646464, x, y) & 0xff;
      lo = Math.min(lo, c); hi = Math.max(hi, c);
    }
    expect(lo).toBeGreaterThanOrEqual(89);
    expect(hi).toBeLessThanOrEqual(111);
    expect(hi).toBeGreaterThan(lo);
  });
});
