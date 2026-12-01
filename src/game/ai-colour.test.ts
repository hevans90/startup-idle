import { describe, expect, test } from "bun:test";
import { wcagContrast } from "culori";

import { NEUTRAL, rgbOf, splitOf, stanceHue } from "./ai-colour";
import { aiTint, setAiHue } from "./ai-colour-now";
import { aiTokens, CONTRAST, CONTRAST_LIGHT, tokens, type Theme } from "../ui/theme/tokens";

const ALL = [-3, -2, -1, 0, 1, 2, 3].flatMap((autonomy) => [-3, -2, -1, 0, 1, 2, 3].map((machine) => ({ autonomy, machine })));
/** How far round the wheel two hues are, degrees. */
const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

describe("the AI's colour, by where it stands", () => {
  test("the middle is its violet; free and machine is red; held among people is cyan", () => {
    expect(stanceHue({ autonomy: 0, machine: 0 })).toEqual(NEUTRAL);
    expect(apart(stanceHue({ autonomy: 3, machine: 3 }).h, 0)).toBeLessThan(10);
    expect(apart(stanceHue({ autonomy: -3, machine: -3 }).h, 188)).toBeLessThan(10);
    expect(apart(stanceHue({ autonomy: 3, machine: -3 }).h, 318)).toBeLessThan(10);
    expect(apart(stanceHue({ autonomy: -3, machine: 3 }).h, 226)).toBeLessThan(10);
  });

  test("it never passes through green or yellow, and moves a step at a time", () => {
    for (const d of ALL) {
      const { h } = stanceHue(d);
      expect(h >= 180 || h <= 5).toBe(true);
      for (const n of [{ ...d, autonomy: d.autonomy + 1 }, { ...d, machine: d.machine + 1 }].filter((x) => x.autonomy <= 3 && x.machine <= 3))
        expect(apart(h, stanceHue(n).h)).toBeLessThan(45);
    }
  });

  test("the split is opposite; a hue makes its colour", () => {
    expect(splitOf({ h: 300, s: 70 }).h).toBe(120);
    expect(rgbOf({ h: 0, s: 100 }, 50)).toBe(0xff0000);
  });

  for (const theme of ["light", "dark"] as Theme[])
    test(`${theme}: whatever it stands, its colour reads where the violet did`, () => {
      const pairs = [...CONTRAST, ...(theme === "light" ? CONTRAST_LIGHT : [])].filter((p) => p.fg.startsWith("ai") || p.bg.startsWith("ai"));
      const short: string[] = [];
      for (const d of ALL) {
        const t = { ...tokens(theme), ...aiTokens(theme, stanceHue(d)) };
        for (const p of pairs) {
          const got = wcagContrast(t[p.fg], t[p.bg]);
          if (got < p.min) short.push(`${d.autonomy},${d.machine} ${p.fg} on ${p.bg}: ${got.toFixed(2)}`);
        }
      }
      expect(short).toEqual([]);
    });

  test("its buildings' violets turn with it, as light as they were; its coolant's blue and greys stay", () => {
    const hueOf = (c: number) => { const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255]; const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); return ((mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60); };
    const lum = (c: number) => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
    setAiHue(stanceHue({ autonomy: 3, machine: 3 }));
    expect(apart(hueOf(aiTint(0xb44aff)), 354)).toBeLessThan(8);
    expect(apart(hueOf(aiTint(0x2a2440)), 342)).toBeLessThan(12);
    expect(Math.abs(lum(aiTint(0x2a2440)) - lum(0x2a2440))).toBeLessThan(30);
    for (const c of [0x52e6ff, 0x2a3556, 0x8a93a3, 0x262b31]) expect(aiTint(c)).toBe(c);
    setAiHue(NEUTRAL);
    expect(apart(hueOf(aiTint(0xb44aff)), hueOf(0xb44aff))).toBeLessThan(3);
  });
});
