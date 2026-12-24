import { describe, expect, test } from "bun:test";

import { EDGE, placeCard, type Rect } from "./place-card";

const card = { w: 352, h: 170 }, view = { w: 1211, h: 908 };
const box = ([l, t]: [number, number], c = card): Rect => ({ left: l, top: t, right: l + c.w, bottom: t + c.h });
const over = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const onPage = (a: Rect, v = view) => a.left >= EDGE && a.top >= EDGE && a.right <= v.w - EDGE && a.bottom <= v.h - EDGE;

/** The dock at the foot of the map, shut and with its picker open over it; and Build on its bar. */
const shut: Rect = { left: 160, top: 850, right: 700, bottom: 896 };
const open: Rect = { ...shut, top: 640 };
const build: Rect = { left: 300, top: 854, right: 350, bottom: 892 };

describe("where a tip's card goes", () => {
  test("one to do that points at a tool stands off the dock, and off the picker once it opens", () => {
    for (const dock of [shut, open]) {
      const b = box(placeCard({ card, view, target: build, dock, doing: true }));
      expect(over(b, dock)).toBe(false);
      expect(onPage(b)).toBe(true);
    }
  });

  test("one to do with nothing to point at keeps off the picker too", () => {
    const b = box(placeCard({ card, view, target: null, dock: open, doing: true }));
    expect(over(b, open)).toBe(false);
    expect(onPage(b)).toBe(true);
  });

  test("on a phone, with the picker at half its height, it is over the picker", () => {
    const phone = { w: 375, h: 812 }, small = { w: 351, h: 180 }, dock = { left: 8, top: 340, right: 367, bottom: 800 };
    const b = box(placeCard({ card: small, view: phone, target: { left: 100, top: 760, right: 140, bottom: 796 }, dock, doing: true }), small);
    expect(over(b, dock)).toBe(false);
    expect(onPage(b, phone)).toBe(true);
  });

  test("a dock too tall to stand over is stood beside", () => {
    const tall: Rect = { left: 500, top: 100, right: 1100, bottom: 896 };
    const b = box(placeCard({ card, view, target: { ...build, left: 700, right: 750 }, dock: tall, doing: true }));
    expect(over(b, tall)).toBe(false);
    expect(onPage(b)).toBe(true);
  });

  test("beside a panel it opened, unless the dock is there", () => {
    const panel: Rect = { left: 12, top: 60, right: 332, bottom: 400 }, row: Rect = { ...panel, top: 100, bottom: 200 };
    expect(placeCard({ card, view, target: row, panel, dock: shut, doing: true })).toEqual([352, 60]);
  });

  test("one to read is under its target, or in the middle with none", () => {
    expect(placeCard({ card, view, target: { left: 500, top: 20, right: 600, bottom: 50 }, doing: false })).toEqual([374, 70]);
    expect(placeCard({ card, view, target: null, doing: false })).toEqual([(1211 - 352) / 2, (908 - 170) / 2]);
  });
});
