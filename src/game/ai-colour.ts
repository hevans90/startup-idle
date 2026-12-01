/**
 * THE AI'S COLOUR, BY WHERE IT STANDS: its stance on the two axes —
 * Control (−) to Autonomy (+), People (−) to Machine (+), each −3 to +3 —
 * as a hue, for everything of the AI's: the console's `ai` role, the console's
 * own colour as it takes over, its things on the map, the Ascension's film.
 *
 * Read along the two diagonals from its violet at the middle:
 *   MALICE   (free and machine)    → red;      (held and among people) → cyan;
 *   CHARISMA (free, among people)  → magenta;  (held and machine)      → cobalt.
 * So the stance of a thing that has slipped its leash and sees people as
 * overhead burns red, and one kept close among people runs cool. The hue is
 * mixed as directions round the wheel, so it never sweeps through green.
 * Pure. @see tokens aiTokens, installAiColour
 */
import { AXIS_MOST, type Disposition } from "./quests/types";

/** A hue, degrees, and its saturation, percent. */
export type Hue = { h: number; s: number };

export const NEUTRAL: Hue = { h: 275, s: 72 };
const MALICE: Hue = { h: 354, s: 86 };
const TRUST: Hue = { h: 188, s: 78 };
const CHARM: Hue = { h: 318, s: 80 };
const STEEL: Hue = { h: 226, s: 78 };

/** Where it stands, as its colour. */
export function stanceHue(d: Disposition): Hue {
  const a = clampAxis(d.autonomy), m = clampAxis(d.machine);
  const malice = (a + m) / (2 * AXIS_MOST), charm = (a - m) / (2 * AXIS_MOST);
  const w1 = Math.abs(malice), w2 = Math.abs(charm), w0 = Math.max(0, 1 - w1 - w2);
  const parts: [Hue, number][] = [[NEUTRAL, w0], [malice >= 0 ? MALICE : TRUST, w1], [charm >= 0 ? CHARM : STEEL, w2]];
  let x = 0, y = 0, s = 0, total = 0;
  for (const [hue, w] of parts) {
    const r = (hue.h * Math.PI) / 180;
    x += Math.cos(r) * w; y += Math.sin(r) * w; s += hue.s * w; total += w;
  }
  const h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return { h: Math.round(h), s: Math.round(s / (total || 1)) };
}

/** Its colour's opposite on the wheel: what its picture splits against when it glitches. */
export const splitOf = (hue: Hue): Hue => ({ h: (hue.h + 180) % 360, s: hue.s });

/** A hue at a lightness, 0–100, as a number for the map: 0xRRGGBB. */
export function rgbOf(hue: Hue, l: number): number {
  const s = hue.s / 100, L = l / 100;
  const k = (n: number) => (n + hue.h / 30) % 12;
  const a = s * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  const c = (n: number) => Math.round(f(n) * 255);
  return (c(0) << 16) | (c(8) << 8) | c(4);
}

/** A hue at a lightness, for CSS. */
export const cssOf = (hue: Hue, l: number): string => `hsl(${hue.h} ${hue.s}% ${l}%)`;

function clampAxis(n: number): number {
  return Math.max(-AXIS_MOST, Math.min(AXIS_MOST, n));
}
