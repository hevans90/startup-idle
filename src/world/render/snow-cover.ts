/**
 * SNOW ON WHAT IS BUILT: how much lies on the roofs and the roads, 0–1, the calendar's snow lying (@see weather
 * groundAt) as the scene sets it each frame — and what shows it: each house's baked snow over its roof, faded in
 * by it (@see houses-sheet), the roofs a building is drawn with whitened (@see structures/projects/pen), the roads'
 * snow, each road's over it (@see paved snowPaved). On the continuous surface only, as the ground's snow is.
 */
import type { Container } from "pixi.js";

/** Steps the snow is drawn in, where a change of it means drawing again. */
export const SNOW_STEPS = 6;

let lying = 0, shown = -1;
const faded = new Set<Container>();

/**
 * THE SNOW ON A ROOF, drawn with its band's movers (`movers`, a render group of its own: @see bands `dyn`) and under
 * them all — not among the buildings. A sprite's alpha is in its corners, and one changed sends the whole batch it
 * is drawn in to the GPU again; among the buildings that was every tile and building of a chunk of the map, for
 * every chunk on screen, megabytes at each step of a thaw. The movers' batch is theirs alone, small, and made
 * again as they move anyway. (Over everything built in its band and under what moves there, as it was.)
 */
export function roofSnow(movers: Container, sprite: Container): void {
  sprite.zIndex = -1;
  movers.addChild(sprite);
  fadeWithSnow(sprite);
}

/** How much snow lies now, 0–1. */
export const snowLying = () => lying;
/** How much, in {@link SNOW_STEPS}: for what is drawn again when it changes. */
export const snowStep = () => Math.round(lying * SNOW_STEPS);

/** A sprite of snow, faded in by how much lies: kept till it is destroyed. */
export function fadeWithSnow(c: Container): void {
  // (Those gone let go now and then, as well as when the snow changes: a summer's rebuilding keeps none.)
  if (faded.size % 1024 === 1023) for (const d of faded) if (d.destroyed) faded.delete(d);
  faded.add(c);
  c.alpha = shown < 0 ? lying : shown;
  // (Not drawn at all while none lies: most of a year.)
  c.renderable = c.alpha > 0;
}

/** Whether it is a sprite of snow, whose alpha is the weather's and nobody else's to set. @see fadeWithSnow */
export const isSnow = (c: Container) => faded.has(c);

/** Steps the snow sprites are faded in. */
const FADE_STEPS = 32;
/** Lots set a call. */
const LOTS = 6;
/** The sprites still to be set to what is shown now, in lots: those drawn in one group together. */
let waiting: Container[][] = [];

/**
 * Set how much lies; the snow sprites faded to it, in steps, so a slow melt is not every sprite every frame.
 *
 * A LOT A CALL, NOT ALL AT ONCE. A sprite's alpha is in its corners, and one changed sends the whole batch it is
 * drawn in to the GPU again — every tile and building of its chunk of the map. Every roof's snow set in one frame
 * was every chunk on screen sent in that frame, megabytes of them, at each step of a thaw. So a step is set a
 * few groups' sprites at a time, a frame apart, and the next step waits for the last to be through.
 */
export function setSnowLying(v: number): void {
  lying = Math.max(0, Math.min(1, v));
  const a = Math.round(lying * FADE_STEPS) / FADE_STEPS;
  if (a !== shown && !waiting.length) {
    shown = a;
    const lots = new Map<unknown, Container[]>();
    for (const c of faded) {
      if (c.destroyed) { faded.delete(c); continue; }
      const of = c.parentRenderGroup ?? null, lot = lots.get(of);
      if (lot) lot.push(c); else lots.set(of, [c]);
    }
    waiting = [...lots.values()];
  }
  // (A few lots a call: a band's snow is a small batch.)
  for (let k = 0; k < LOTS && waiting.length; k++) for (const c of waiting.pop()!) if (!c.destroyed && c.alpha !== shown) { c.alpha = shown; if (c.renderable !== shown > 0) c.renderable = shown > 0; }
}
