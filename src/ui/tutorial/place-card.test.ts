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

  test("a tool's card is over it by the page's own rects too, which have no sides of their own to copy", () => {
    class PageRect { constructor(private r: Rect) {} get left() { return this.r.left; } get top() { return this.r.top; } get right() { return this.r.right; } get bottom() { return this.r.bottom; } }
    const at = placeCard({ card, view, target: new PageRect(build), dock: new PageRect(shut), doing: true });
    expect(at).toEqual(placeCard({ card, view, target: build, dock: shut, doing: true }));
    expect(at[1] + card.h).toBe(shut.top - 20);
  });

  test("one to do in the sidebar stands beside it, over none of its rows, and under comms", () => {
    const sidebar: Rect = { left: 850, top: 0, right: 1211, bottom: 908 }, row: Rect = { left: 860, top: 146, right: 1200, bottom: 190 };
    const at = placeCard({ card, view, target: row, panel: sidebar, dock: shut, doing: true });
    expect(at).toEqual([478, 140]);
    const comms: Rect = { left: 560, top: 140, right: 845, bottom: 200 };
    const b = box(placeCard({ card, view, target: row, panel: sidebar, dock: shut, avoid: [comms], doing: true }));
    expect(over(b, sidebar) || over(b, comms) || over(b, shut)).toBe(false);
  });

  test("a card up stays where it is: comms gone, its target nudged; and goes when something opens under it", () => {
    const was = { at: [289, 400] as [number, number], card, view, target: build, dock: shut };
    const nudged = { ...build, left: 340, right: 390 };
    expect(placeCard({ card, view, target: nudged, dock: shut, doing: true, was })).toBe(was.at);
    const b = box(placeCard({ card, view, target: nudged, dock: { ...shut, top: 500 }, doing: true, was }));
    expect(b.bottom).toBeLessThan(500);
    // And back down, when what opened is shut.
    const high = { ...was, at: [289, 200] as [number, number], dock: { ...shut, top: 500 } };
    expect(placeCard({ card, view, target: build, dock: shut, doing: true, was: high })[1]).toBe(shut.top - 20 - card.h);
  });

  test("a panel the width of the page: beside the thing itself, never over it", () => {
    const phone = { w: 375, h: 812 }, small = { w: 351, h: 180 }, panel: Rect = { left: 0, top: 90, right: 375, bottom: 812 }, row: Rect = { left: 10, top: 200, right: 365, bottom: 250 };
    const b = box(placeCard({ card: small, view: phone, target: row, panel, doing: true }), small);
    expect(over(b, row)).toBe(false);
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

  test("no room beside the panel: over a message, not over the panel's buttons", () => {
    const small = { w: 1024, h: 640 }, tall = { w: 352, h: 220 }, panel: Rect = { left: 9, top: 184, right: 327, bottom: 532 }, comms: Rect = { left: 340, top: 110, right: 675, bottom: 348 };
    const b = box(placeCard({ card: tall, view: small, target: { ...panel, bottom: 216 }, panel, dock: { left: 9, top: 548, right: 675, bottom: 628 }, avoid: [comms], doing: true }), tall);
    expect(over(b, panel)).toBe(false);
    expect(b.bottom).toBeLessThanOrEqual(548);
  });

  test("beside a low row of the sidebar: lifted over the dock, never onto the sidebar", () => {
    const small = { w: 1024, h: 640 }, side: Rect = { left: 691, top: 48, right: 1024, bottom: 640 }, dock: Rect = { left: 9, top: 548, right: 675, bottom: 628 };
    const b = box(placeCard({ card, view: small, target: { left: 703, top: 404, right: 993, bottom: 437 }, panel: side, dock, doing: true }));
    expect(over(b, side) || over(b, dock)).toBe(false);
  });

  test("a panel that opens into it is stood clear of again", () => {
    const shut0: Rect = { left: 9, top: 184, right: 327, bottom: 216 }, open: Rect = { ...shut0, bottom: 580 }, comms: Rect = { left: 560, top: 84, right: 950, bottom: 370 };
    const at = { card, view: { w: 1440, h: 900 }, target: shut0, dock: null, avoid: [comms], doing: true };
    const was = { at: placeCard({ ...at, panel: shut0 }), card, view: at.view, target: shut0, dock: null, panel: shut0 };
    expect(was.at[1]).toBeGreaterThan(shut0.bottom);
    const b = box(placeCard({ ...at, panel: open, was }));
    expect(over(b, open) || over(b, comms)).toBe(false);
  });

  test("one to read is under its target, or in the middle with none", () => {
    expect(placeCard({ card, view, target: { left: 500, top: 20, right: 600, bottom: 50 }, doing: false })).toEqual([374, 70]);
    expect(placeCard({ card, view, target: null, doing: false })).toEqual([(1211 - 352) / 2, (908 - 170) / 2]);
  });
});
