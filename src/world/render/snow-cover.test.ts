import { describe, expect, test } from "bun:test";
import { Container } from "pixi.js";

import { SNOW_STEPS, fadeWithSnow, roofSnow, setSnowLying, snowLying, snowStep } from "./snow-cover";

describe("snow on what is built", () => {
  test("its sprites faded in by how much lies, those gone let go", () => {
    setSnowLying(0);
    const a = new Container(), b = new Container();
    fadeWithSnow(a); fadeWithSnow(b);
    expect(a.alpha).toBe(0);
    setSnowLying(0.5);
    expect([a.alpha, b.alpha]).toEqual([0.5, 0.5]);
    b.destroy();
    setSnowLying(2);
    expect(snowLying()).toBe(1);
    expect(a.alpha).toBe(1);
    // A new one comes in as it lies now.
    const c = new Container();
    fadeWithSnow(c);
    expect(c.alpha).toBe(1);
    setSnowLying(0);
  });

  test("a step set a group's sprites at a time, a call apart, the next step waiting for it", () => {
    setSnowLying(0);
    // (More groups than are set in a call: the first and the last are a call apart at least.)
    const groups = Array.from({ length: 14 }, () => new Container({ isRenderGroup: true }));
    const all = groups.map((g) => { const c = new Container(); roofSnow(g, c); return c; });
    const a = all[0], b = all[13];
    expect(a.zIndex).toBe(-1);
    // (Not both in the one call.)
    setSnowLying(0.5);
    expect(a.alpha === 0.5 && b.alpha === 0.5).toBe(false);
    // (A new step asked for meanwhile: the old one is finished first, then the new.)
    let through = false;
    for (let k = 0; k < 8; k++) { setSnowLying(1); if (a.alpha === 0.5 && b.alpha === 0.5) through = true; }
    expect(through).toBe(true);
    expect([a.alpha, b.alpha]).toEqual([1, 1]);
    for (const g of groups) g.destroy({ children: true });
    setSnowLying(0);
  });

  test("in steps, for what is drawn again when it changes", () => {
    setSnowLying(0.49);
    expect(snowStep()).toBe(Math.round(0.49 * SNOW_STEPS));
    setSnowLying(0);
    expect(snowStep()).toBe(0);
  });
});
