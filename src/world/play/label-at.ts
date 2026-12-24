/**
 * World v2 — WHERE THE POINTER'S LABEL GOES: over the middle of its building's top, and moved in from the map's edge as
 * far as it takes to be read whole. @see BuildingLabels
 */
const GAP = 4;

/** Its top left corner on the map, given the building's top `p`, its own size and the map's. */
export function labelAt(p: { x: number; y: number }, size: { w: number; h: number }, map: { w: number; h: number }): { x: number; y: number } {
  const within = (v: number, room: number) => Math.round(Math.max(GAP, Math.min(room - GAP, v)));
  return { x: within(p.x - size.w / 2, map.w - size.w), y: within(p.y - GAP - size.h, map.h - size.h) };
}

/** A tall building's top is this far, px, over the top of the map with its foot still on it; its middle, off a side with its corner on. */
const TALL = 400, WIDE = 80;
/** Whether a building is off the map altogether — panned away from while its label was pinned — so its label is not shown. */
export const offMap = (p: { x: number; y: number }, map: { w: number; h: number }): boolean =>
  p.x < -WIDE || p.x > map.w + WIDE || p.y < -TALL || p.y > map.h;
