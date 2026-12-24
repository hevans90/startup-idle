/**
 * WHERE A TIP'S CARD GOES: beside what it points at, on the page. One to DO stands clear of all the player does it
 * with: off the dock and what it has open, beside the panel its target is in (Landmarks, the sidebar) and never over
 * its rows, and off comms where there is room. And it stays put: a card up is not moved but by what it points at
 * going, or something opening under it. Pure. @see TutorialTip
 */
export type Rect = { left: number; top: number; right: number; bottom: number };
type Size = { w: number; h: number };
export type Spot = [left: number, top: number];

/** Round the target, between it and the card, and from the window's edges. */
export const PAD = 6, GAP = 14, EDGE = 12;
/** How far what it points at may shift — the dock grown by a label — with the card left where it is. */
export const SHIFT = 64;

const cover = (a: Rect, b: Rect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const over = (a: Rect, b: Rect) => cover(a, b) > 0;
const inside = (a: Rect, b: Rect) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
const boxAt = ([l, t]: Spot, c: Size): Rect => ({ left: l, top: t, right: l + c.w, bottom: t + c.h });

/** Where a card was put, and what for: kept while it holds. */
export type Placed = { at: Spot; card: Size; view: Size; target: Rect | null; dock: Rect | null; panel?: Rect | null };
/** Whether a panel has grown into where a card was put clear of it: Landmarks, opened for it as it came up. */
export const grownInto = (was: Placed, panel: Rect | null): boolean => !!panel && over(boxAt(was.at, was.card), panel) && !(was.panel && over(boxAt(was.at, was.card), was.panel));

/**
 * @param target what it points at, if it can be seen; `panel` the one it is in, or that the card opened, which it sits beside
 * @param dock for one to do: the dock and what it has open, kept clear; null for one to read, or with no dock up
 * @param avoid what it is kept off if there is room: comms' cards
 * @param was where it stands now
 */
export function placeCard({ card, view, target, panel = null, dock = null, avoid = [], doing, was = null }: {
  card: Size; view: Size; target: Rect | null; panel?: Rect | null; dock?: Rect | null; avoid?: readonly Rect[]; doing: boolean; was?: Placed | null;
}): Spot {
  const clampX = (l: number) => Math.max(EDGE, Math.min(view.w - card.w - EDGE, l));
  const clampY = (t: number) => Math.max(EDGE, Math.min(view.h - card.h - EDGE, t));
  const fits = ([l, t]: Spot) => l >= EDGE && l + card.w <= view.w - EDGE && t >= EDGE && t + card.h <= view.h - EDGE;
  const clear = (s: Spot) => !dock || !over(boxAt(s, card), dock);
  // (What it points at is itself in comms: an event. It is not kept off that.)
  const others = avoid.filter((a) => !target || !over(a, target));
  const free = (s: Spot) => others.every((a) => !over(boxAt(s, card), a));
  const good = (s: Spot) => fits(s) && clear(s) && free(s);
  if (doing && was && was.view.w === view.w && was.view.h === view.h && was.card.w === card.w && was.card.h === card.h && good(was.at) && !grownInto(was, panel) && !!was.target === !!target
    // (The dock as high as it was: its tray shut again, the card comes back down with it.)
    && Math.abs((was.dock?.top ?? 0) - (dock?.top ?? 0)) <= 2
    && (!target || (!over(boxAt(was.at, card), target) && Math.abs(was.target!.left - target.left) <= SHIFT && Math.abs(was.target!.top - target.top) <= SHIFT))) return was.at;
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
  // The card beside the panel its target is in; a tool, beside the whole dock; else beside the target. (Not a copy by
  // `...`: a DOMRect's sides are not its own, and a copy of one is empty.)
  const r = panel ?? (dock && inside(target, dock) ? dock : target);
  const w = r.right - r.left, h = r.bottom - r.top;
  // Over the tool it points at, though the dock is wider than it.
  const midX = target.left + (target.right - target.left) / 2 - card.w / 2, midY = r.top + h / 2 - card.h / 2;
  // Beside a panel, level with what it is about.
  const level = panel ? clampY(target.top - PAD) : clampY(midY);
  // Below, above, right, left — the first it fits; else over the middle.
  const spots: Spot[] = [
    [clampX(midX), r.bottom + PAD + GAP],
    [clampX(midX), r.top - PAD - GAP - card.h],
    [r.right + PAD + GAP, panel ? clampY(Math.max(r.top, EDGE)) : level],
    [r.left - PAD - GAP - card.w, level],
  ];
  // At a panel's side, and low enough to touch the dock: lifted over it.
  if (panel && dock) for (const s of [spots[2], spots[3]]) if (!clear(s)) s[1] = Math.max(EDGE, dock.top - GAP - card.h);
  const ranked = (panel ? [2, 3, 0, 1] : [0, 1, 2, 3]).map((k) => spots[k]);
  // Something of comms' at every one: at a side of it, slid down under that, or up over it.
  const slid = ranked.flatMap((s) => (spots.indexOf(s) < 2 ? [] : [...others.map((a): Spot => [s[0], a.bottom + GAP]), ...others.map((a): Spot => [s[0], a.top - GAP - card.h])]));
  const at = ranked.find(good) ?? slid.find(good);
  if (at) return at;
  // NO ROOM clear of everything: over a little of comms, before it is over the panel and the buttons in it.
  const least = ranked.filter((s) => fits(s) && clear(s)).sort((a, b) => sum(a) - sum(b))[0];
  const wide = !!panel && panel.right - panel.left > view.w * 0.7;
  if (least && !wide) return least;
  // A panel the width of the page, a phone's: beside the thing itself, within it.
  if (panel) {
    const near: Spot[] = [[clampX(midX), target.bottom + PAD + GAP], [clampX(midX), target.top - PAD - GAP - card.h]];
    const by = near.find(good) ?? near.find((s) => fits(s) && clear(s));
    if (by) return by;
  }
  if (least) return least;
  // Too big to sit beside — the map, a whole screen — it sits in its bottom left corner, out of the middle where the demo plays.
  return offDock(w * h > view.w * view.h * 0.3 ? [clampX(r.left + EDGE * 2), clampY(r.bottom - card.h - EDGE * 2)] : [clampX((view.w - card.w) / 2), clampY((view.h - card.h) / 2)]);

  /** How much of comms it would lie over. */
  function sum(s: Spot): number { return others.reduce((n, a) => n + cover(boxAt(s, card), a), 0); }
}
