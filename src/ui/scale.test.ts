import { describe, expect, test } from "bun:test";

import { SCALE, breakpointsAt, fitScale, rem, scaleIn } from "./scale";

describe("the interface's scale", () => {
  test("the most a window has room for: by its tighter side, on the slider's steps", () => {
    expect(fitScale(1920, 1080)).toBe(2);
    expect(fitScale(3840, 2160)).toBe(SCALE.most);
    expect(fitScale(1600, 900)).toBeCloseTo(1.65, 6);
    expect(fitScale(1366, 768)).toBeCloseTo(1.4, 6);
    expect(fitScale(1920, 700)).toBeCloseTo(1.25, 6); // (as low as it is, not as wide)
    expect(fitScale(390, 844)).toBeCloseTo(1.2, 6);   // (a phone: by its width)
  });

  test("the size it was made at always fits, in a window however small", () => {
    for (const [w, h] of [[800, 500], [320, 568], [200, 100]] as const) expect(fitScale(w, h)).toBe(1);
  });

  test("what was chosen is used as far as there is room, and is back where there is", () => {
    expect(scaleIn(2, 1920, 1080)).toBe(2);
    expect(scaleIn(2, 1366, 768)).toBeCloseTo(1.4, 6);
    expect(scaleIn(0.75, 800, 500)).toBe(0.75);
  });

  test("a save with anything else in it is at 100%, or at the nearest end", () => {
    for (const junk of [undefined, null, "2", NaN, Infinity, {}]) expect(scaleIn(junk, 1920, 1080)).toBe(1);
    expect(scaleIn(0, 1920, 1080)).toBe(SCALE.least);
    expect(scaleIn(9, 3840, 2160)).toBe(SCALE.most);
  });

  test("breakpoints are the ones Tailwind has at 100%, and a larger scale has fewer", () => {
    expect(breakpointsAt(1600 / 16, 900 / 16)).toBe("sm md lg xl 2xl");
    expect(breakpointsAt(768 / 16, 900 / 16)).toBe("sm md");
    expect(breakpointsAt(767 / 16, 900 / 16)).toBe("sm");
    expect(breakpointsAt(1600 / 24, 900 / 24)).toBe("sm md lg short");
    expect(breakpointsAt(390 / 16, 844 / 16)).toBe("");
  });

  test("pixels as drawn at 100%, in rem", () => expect(rem(24)).toBe("1.5rem"));
});
