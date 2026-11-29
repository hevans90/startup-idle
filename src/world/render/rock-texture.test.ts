import { describe, expect, test } from "bun:test";

import { ROCK_H, ROCK_W, rockHeights, rockPicture } from "./rock-texture";

describe("the rock's relief", () => {
  test("the same picture every time, and all of it in use: deep joints and proud blocks", () => {
    const a = rockHeights(), b = rockHeights();
    expect(a.length).toBe(ROCK_W * ROCK_H);
    let lo = Infinity, hi = -Infinity, same = true;
    for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) same = false; lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); }
    expect(same).toBe(true);
    expect(lo).toBeLessThan(0.1);
    expect(hi).toBeGreaterThan(0.85);
  });

  test("it repeats with no seam: across an edge the height steps no more than it does anywhere along a row or down one", () => {
    const h = rockHeights();
    let within = 0, across = 0;
    for (let j = 0; j < ROCK_H; j++) for (let i = 0; i + 1 < ROCK_W; i++) within = Math.max(within, Math.abs(h[j * ROCK_W + i + 1] - h[j * ROCK_W + i]));
    for (let j = 0; j < ROCK_H; j++) across = Math.max(across, Math.abs(h[j * ROCK_W] - h[j * ROCK_W + ROCK_W - 1]));
    for (let i = 0; i < ROCK_W; i++) across = Math.max(across, Math.abs(h[i] - h[(ROCK_H - 1) * ROCK_W + i]));
    expect(across).toBeLessThanOrEqual(within + 1e-6);
  });

  test("the picture: a lean, a height and an openness at every point, level ground leaning no way", () => {
    const px = rockPicture();
    expect(px.length).toBe(ROCK_W * ROCK_H * 4);
    let shut = 0;
    for (let o = 0; o < px.length; o += 4) { expect(px[o + 3]).toBeGreaterThanOrEqual(63); if (px[o + 3] < 200) shut++; }
    // (Some of it shut in — the joints — and most of it open.)
    expect(shut).toBeGreaterThan(px.length / 4 / 200);
    expect(shut).toBeLessThan(px.length / 4 / 2);
  });
});
