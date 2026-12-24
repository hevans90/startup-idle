/**
 * WHERE A TIP'S CARD GOES: beside what it points at, on the page, and — for one to DO — never over the dock the
 * player does it with, nor what the dock has open. The dock's picker opens over the very button the card pointed
 * at, and a card placed by the button alone lay on top of the things it said to pick. Pure. @see TutorialTip
 */
export type Rect = { left: number; top: number; right: number; bottom: number };
type Size = { w: number; h: number };
type Spot = [left: number, top: number];

/** Round the target, between it and the card, and from the window's edges. */
export const PAD = 6, GAP = 14, EDGE = 12;

const over = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const inside = (a: Rect, b: Rect) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
const boxAt = ([l, t]: Spot, c: Size): Rect => ({ left: l, top: t, right: l + c.w, bottom: t + c.h });

/**
 * @param target what it points at, if it can be seen; `panel` what it opened, which it sits beside in place of the target
 * @param dock for one to do: the dock and what it has open, kept clear; null for one to read, or with no dock up
 */
export function placeCard({ card, view, target, panel = null, dock = null, doing }: {
  card: Size; view: Size; target: Rect | null; panel?: Rect | null; dock?: Rect | null; doing: boolean;
}): Spot {
  const clampX = (l: number) => Math.max(EDGE, Math.min(view.w - card.w - EDGE, l));
  const clampY = (t: number) => Math.max(EDGE, Math.min(view.h - card.h - EDGE, t));
  const clear = (s: Spot) => !dock || !over(boxAt(s, card), dock);
  /** Moved off the dock: over it, else to a side of it, else as high as the page goes. */
  const offDock = (s: Spot): Spot => {
    if (!dock || clear(s)) return s;
    const ways: Spot[] = [[s[0], dock.top - GAP - card.h], [dock.left - GAP - card.w, s[1]], [dock.right + GAP, s[1]]];
    return ways.find(([l, t]) => t >= EDGE && l >= EDGE && l + card.w <= view.w - EDGE) ?? [s[0], EDGE];
  };
  if (!target) {
    // One to do with nothing to point at sits out of the way, bottom left; one to read, in the middle.
    return doing ? offDock([EDGE * 2, view.h - card.h - EDGE * 8]) : [(view.w - card.w) / 2, (view.h - card.h) / 2];
  }
  // The card beside what it opened, the same place whichever row is lit; a tool, beside the whole dock; else beside the target.
  const r = panel ?? (dock && inside(target, dock) ? { ...dock } : target);
  const w = r.right - r.left, h = r.bottom - r.top;
  // Over the tool it points at, though the dock is wider than it.
  const midX = (panel ?? target).left + ((panel ?? target).right - (panel ?? target).left) / 2 - card.w / 2, midY = r.top + h / 2 - card.h / 2;
  // Below, above, right, left — the first it fits; else over the middle.
  const spots: Spot[] = [
    [clampX(midX), r.bottom + PAD + GAP],
    [clampX(midX), r.top - PAD - GAP - card.h],
    [r.right + PAD + GAP, clampY(panel ? r.top : midY)],
    [r.left - PAD - GAP - card.w, clampY(midY)],
  ];
  const fits = ([l, t]: Spot) => l >= EDGE && l + card.w <= view.w - EDGE && t >= EDGE && t + card.h <= view.h - EDGE;
  const at = (panel ? [2, 3, 0, 1] : [0, 1, 2, 3]).map((k) => spots[k]).find((s) => fits(s) && clear(s));
  if (at) return at;
  // Too big to sit beside — the map, a whole screen — it sits in its bottom left corner, out of the middle where the demo plays.
  return offDock(w * h > view.w * view.h * 0.3 ? [clampX(r.left + EDGE * 2), clampY(r.bottom - card.h - EDGE * 2)] : [clampX((view.w - card.w) / 2), clampY((view.h - card.h) / 2)]);
}
