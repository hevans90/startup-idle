/**
 * The water's quad list laid out for the blocks that may hold water. @see quadLayout
 *
 * What is held here: with every block it is the old layout, a tile's slots where they always were; with some, a
 * band's stretch is room for its tiles in those blocks and no more, in their order along the band; a block with no
 * page has no slots; and the stretches follow one another.
 */
import { describe, expect, test } from "bun:test";

import { COLUMNS_PER_TILE } from "../water/field";
import { PAGE } from "../../fluid/gpu/state";
import { PARTS, quadLayout, quadList } from "./water-gpu";

const T = Math.max(1, Math.floor(PAGE / COLUMNS_PER_TILE)), per = COLUMNS_PER_TILE * COLUMNS_PER_TILE * PARTS;
/** Where tile (tx, ty)'s slots begin in its band's stretch, as the gathering works it out; −1 for none. */
const slotOf = (l: ReturnType<typeof quadLayout>, h: number, tx: number, ty: number, layers = 1) => {
  const b = tx + ty, X = Math.floor(tx / T), Y = Math.floor(ty / T);
  const base = l.table[(Y * l.bx + X) * (2 * T - 1) + (b - (X + Y) * T)];
  if (base === 0xffffffff) return -1;
  const first = Math.max(X * T, b - Math.min(Y * T + T - 1, h - 1));
  return base + (tx - first) * per * layers;
};

describe("the quad list's layout", () => {
  for (const [w, h, layers] of [[40, 24, 1], [24, 40, 2], [33, 33, 1], [5, 3, 1]] as const) {
    test(`with every block it is the list as it was: ${w} by ${h}, ${layers} storey(s)`, () => {
      const was = quadList(w, h, layers), now = quadLayout(w, h, layers);
      expect(Array.from(now.caps)).toEqual(Array.from(was.caps));
      expect(Array.from(now.offsets)).toEqual(Array.from(was.offsets));
      expect([now.total, now.rows, now.second]).toEqual([was.total, was.rows, was.second]);
      for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
        const tx0 = Math.max(0, tx + ty - (h - 1));
        expect(slotOf(now, h, tx, ty, layers)).toBe((tx - tx0) * per * layers);
      }
    });
  }

  test("with some blocks, a band has room for its tiles in those and no more, in their order along it", () => {
    const w = 70, h = 50, bx = Math.ceil(w / T), by = Math.ceil(h / T);
    const on = new Set<number>();
    for (let k = 0; k < bx * by; k++) if ((k * 7 + 3) % 5 < 2) on.add(k);
    const l = quadLayout(w, h, 1, (b) => on.has(b));
    const used = new Uint32Array(w + h - 1);
    for (let b = 0; b < w + h - 1; b++) {
      let last = -1;
      for (let tx = Math.max(0, b - (h - 1)); tx <= Math.min(w - 1, b); tx++) {
        const ty = b - tx, block = Math.floor(ty / T) * bx + Math.floor(tx / T), s = slotOf(l, h, tx, ty);
        if (!on.has(block)) { expect(s).toBe(-1); continue; }
        // (Straight after the last one's.)
        expect(s).toBe(last < 0 ? 0 : last + per);
        last = s; used[b] += per;
      }
      expect(l.caps[b]).toBe(used[b]);
      expect(l.offsets[b]).toBe(b ? l.offsets[b - 1] + l.caps[b - 1] : 0);
    }
    expect(l.total).toBe(used.reduce((a, n) => a + n, 0));
    expect(l.total).toBeLessThan(quadList(w, h, 1).total);
  });

  test("with no block there is nothing", () => {
    const l = quadLayout(40, 40, 2, () => false);
    expect(l.total).toBe(0);
    expect(l.rows).toBe(1);
    expect(l.table.every((v) => v === 0xffffffff)).toBe(true);
  });
});
