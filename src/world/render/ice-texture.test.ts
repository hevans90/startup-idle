import { describe, expect, test } from "bun:test";

import { ICE_SIZE, iceHeights, icePicture } from "./ice-texture";

describe("the ice's relief", () => {
  test("the same picture every time, with plates, cracks cut into them and rubble thrown up", () => {
    const a = iceHeights(), b = iceHeights();
    expect(a.height.length).toBe(ICE_SIZE * ICE_SIZE);
    let lo = Infinity, hi = -Infinity, same = true, cracked = 0;
    for (let i = 0; i < a.height.length; i++) {
      if (a.height[i] !== b.height[i]) same = false;
      lo = Math.min(lo, a.height[i]); hi = Math.max(hi, a.height[i]);
      if (a.open[i] < 0.3) cracked++;
    }
    expect(same).toBe(true);
    expect(lo).toBeLessThan(0.2);
    expect(hi).toBeGreaterThan(0.75);
    // Cracks are lines: a few points in a hundred, not none and not a tenth of it.
    expect(cracked / a.height.length).toBeGreaterThan(0.01);
    expect(cracked / a.height.length).toBeLessThan(0.1);
  });

  test("it repeats with no seam: across an edge the height steps no more than it does anywhere within", () => {
    const { height: h } = iceHeights(), S = ICE_SIZE;
    let within = 0, across = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i + 1 < S; i++) within = Math.max(within, Math.abs(h[j * S + i + 1] - h[j * S + i]), j + 1 < S ? Math.abs(h[(j + 1) * S + i] - h[j * S + i]) : 0);
    for (let j = 0; j < S; j++) across = Math.max(across, Math.abs(h[j * S] - h[j * S + S - 1]));
    for (let i = 0; i < S; i++) across = Math.max(across, Math.abs(h[i] - h[(S - 1) * S + i]));
    expect(across).toBeLessThanOrEqual(within + 1e-6);
  });

  test("the picture: a lean, a height and an openness at every point, most of it open and level", () => {
    const px = icePicture();
    expect(px.length).toBe(ICE_SIZE * ICE_SIZE * 4);
    let level = 0;
    for (let o = 0; o < px.length; o += 4) if (Math.abs(px[o] - 128) < 24 && Math.abs(px[o + 1] - 128) < 24 && px[o + 3] > 200) level++;
    expect(level / (px.length / 4)).toBeGreaterThan(0.6);
  });
});
