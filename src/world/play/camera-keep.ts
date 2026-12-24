/**
 * World v2 — WHERE THE CAMERA IS, KEPT: the whole map framed once, for a map not seen before; after that the player's
 * own view, through a window made another size, the map put away and brought back, and the page loaded again. And
 * never so far off that the town is lost. @see WorldScene's fit
 */
import type { Viewport } from "pixi-viewport";

import { useSessionStore } from "../../state/session.store";
import { HH, HW } from "../iso";

/** The middle of the view in the world, and its zoom. */
export type View = { x: number; y: number; s: number };

const KEY = "map-camera";
/** How long the view holds still before it is written down, ms. */
const WRITE_AFTER = 600;

/** The company whose view is kept: another's map is framed afresh. */
export const cameraOwner = (): string => String(useSessionStore.getState().incorporatedAt);

type Kept = { of: string; view: View };
let kept: Kept | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** The view last had of this company's map, if any. */
export function keptView(of: string): View | null {
  if (!kept) {
    try {
      const was = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Kept | null;
      if (was && [was.view?.x, was.view?.y, was.view?.s].every(Number.isFinite) && was.view.s > 0) kept = was;
    } catch { /* nothing kept: framed whole */ }
  }
  return kept?.of === of ? kept.view : null;
}

export function keepView(of: string, view: View) {
  kept = { of, view };
  clearTimeout(timer);
  timer = setTimeout(() => { try { window.localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* no storage: this page only */ } }, WRITE_AFTER);
}

/** THE FILM'S OWN CAMERA — the Ascension's, and the choice after it — is not the player's view to come back to. Over at their next drag. */
let filming = false;
export const setFilming = (on: boolean) => { filming = on; };
export const isFilming = () => filming;

/**
 * THE MIDDLE OF THE VIEW, brought back if it has gone off the map: over the ground, or off it by no more than a quarter
 * of the screen (`screen`, in world units) — so some of the town is always in sight.
 */
export function keepOnMap(g: { w: number; h: number }, c: { x: number; y: number }, screen: { w: number; h: number }, scale = 1): { x: number; y: number } {
  // The nearest ground to it: into cells, clamped to the map, and back. @see cellToWorld
  const a = c.x / (HW * scale), b = c.y / (HH * scale);
  const cx = Math.max(0, Math.min(g.w - 1, (a + b) / 2)), cy = Math.max(0, Math.min(g.h - 1, (b - a) / 2));
  const on = { x: (cx - cy) * HW * scale, y: (cx + cy) * HH * scale };
  const within = (d: number, most: number) => Math.max(-most, Math.min(most, d));
  return { x: on.x + within(c.x - on.x, screen.w / 4), y: on.y + within(c.y - on.y, screen.h / 4) };
}

/** Every frame the camera is where the player can be said to have put it: held on the map. Its view, or null while a film has it. */
export function watchCamera(vp: Viewport, g: { w: number; h: number }, scale = 1): View | null {
  if (filming) return null;
  const s = vp.scale.x, c = vp.center;
  const to = keepOnMap(g, c, { w: vp.screenWidth / s, h: vp.screenHeight / s }, scale);
  if (Math.abs(to.x - c.x) * s > 0.5 || Math.abs(to.y - c.y) * s > 0.5) { vp.moveCenter(to.x, to.y); return { ...to, s }; }
  return { x: c.x, y: c.y, s };
}
