/**
 * World v2 — the mounted-structure layer.
 *
 * Holds one handle per placed structure and reconciles that set against the
 * grid. Structures are few — tens, not thousands — so this walks the whole map
 * of records rather than maintaining a dirty set of its own; the expensive part
 * is mounting, and that only happens for a record that actually appeared.
 *
 * The layer deliberately knows nothing about how anything DRAWS. It mounts,
 * updates and unmounts through the registry, which is what lets the pit and a
 * tower share one lifecycle.
 */
import type { Container } from "pixi.js";

import { structureDef } from "./def";
import { rendererFor, type RenderCtx, type StructureHandle, type StructureRenderer } from "./render";
import type { Grid, Structure } from "../grid";

type Mounted = {
  handle: StructureHandle;
  renderer: StructureRenderer;
  /** The record as mounted, to detect a moved or replaced structure. */
  s: Structure;
};

export type StructureLayer = {
  mounted: Map<number, Mounted>;
  /** Structures whose definition or renderer is missing — reported, not hidden. */
  unrenderable: number;
};

/**
 * The layer the map on screen is drawn with, for whatever sits over the
 * canvas and needs to know where a building was DRAWN — its labels. Set by the
 * scene while it is mounted. @see BuildingLabels
 */
let shown: StructureLayer | null = null;
export const setShownStructures = (sl: StructureLayer | null) => { shown = sl; };
export const shownStructures = () => shown;

/**
 * EVERYTHING A STRUCTURE DREW, for whoever asks where it is on the screen: its sprites, its columns, its one
 * graphic — and its BAKED sprites, in place of the columns, which are left empty then. Asked of the columns alone,
 * the Garage, the HQ, the Boardroom and the IPO Tower were nowhere: not hovered, not clicked, not seen behind.
 * @see project-renderer placeBaked
 */
export function drawnParts(handle: StructureHandle): Container[] {
  const h = handle as { sprites?: Container[]; columns?: Container[]; g?: Container; baked?: Container[] };
  const drawn = h.sprites ?? h.columns ?? (h.g ? [h.g] : []);
  return h.baked?.length ? [...drawn, ...h.baked] : drawn;
}

/**
 * The structure drawn under a point on the screen, the frontmost if several
 * overlap there — by the bounds of what its renderer drew. Null for none.
 */
export function structureHitAt(sl: StructureLayer | null, gx: number, gy: number, only?: (s: Structure) => boolean): Structure | null {
  if (!sl) return null;
  let best: Structure | null = null, bestBand = -Infinity;
  for (const m of sl.mounted.values()) {
    if (only && !only(m.s)) continue;
    const band = m.s.x + m.s.w - 1 + m.s.y + m.s.h - 1;
    if (band <= bestBand) continue;
    if (drawnParts(m.handle).some((d) => d.getBounds().rectangle.contains(gx, gy))) { best = m.s; bestBand = band; }
  }
  return best;
}

/**
 * The top middle of what a structure drew, in the canvas's own pixels, or
 * null if it drew nothing.
 */
export function drawnTop(sl: StructureLayer, id: number): { x: number; y: number } | null {
  const m = sl.mounted.get(id);
  if (!m) return null;
  const drawn = drawnParts(m.handle);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
  for (const d of drawn) {
    const b = d.getBounds().rectangle;
    if (b.width <= 0 && b.height <= 0) continue;
    x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.width); y0 = Math.min(y0, b.y);
  }
  return Number.isFinite(y0) ? { x: (x0 + x1) / 2, y: y0 } : null;
}

/** The box round everything a structure drew, in the canvas's own pixels, or null if it drew nothing. */
export function drawnBounds(sl: StructureLayer, id: number): { x: number; y: number; w: number; h: number } | null {
  const m = sl.mounted.get(id);
  if (!m) return null;
  const drawn = drawnParts(m.handle);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const d of drawn) {
    const b = d.getBounds().rectangle;
    if (b.width <= 0 && b.height <= 0) continue;
    x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.width); y0 = Math.min(y0, b.y); y1 = Math.max(y1, b.y + b.height);
  }
  return Number.isFinite(y0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export const createStructureLayer = (): StructureLayer => ({
  mounted: new Map(),
  unrenderable: 0,
});

function mountOne(sl: StructureLayer, ctx: RenderCtx, s: Structure): StructureHandle | null {
  const def = structureDef(s.def);
  const renderer = def ? rendererFor(def) : null;
  if (!def || !renderer) {
    sl.unrenderable++;
    return null;
  }
  const handle = renderer.mount(s, def, ctx);
  sl.mounted.set(s.id, { handle, renderer, s });
  return handle;
}

/**
 * Told what a reconcile changed, for the motions that go with it: a structure
 * mounted (with the record it replaced, if any), and one gone. @see Juice
 */
export type SyncWatch = {
  mounted?: (s: Structure, handle: StructureHandle, ctx: RenderCtx, was?: Structure) => void;
  gone?: (s: Structure, ctx: RenderCtx) => void;
};

function unmountOne(sl: StructureLayer, id: number): void {
  const m = sl.mounted.get(id);
  if (!m) return;
  m.renderer.unmount(m.handle);
  sl.mounted.delete(id);
}

/**
 * Reconcile the mounted set against the grid: mount what appeared, unmount what
 * went, and re-mount anything whose record was replaced under the same id.
 *
 * Called after every edit rather than only after a structure edit. It is a walk
 * over a handful of records, and the alternative — trusting the caller to say
 * when structures changed — is exactly the kind of seam that let Phase 4's
 * component count go stale.
 */
export function syncStructures(sl: StructureLayer, ctx: RenderCtx, watch?: SyncWatch): void {
  sl.unrenderable = 0;
  for (const [id, m] of sl.mounted) {
    const live = ctx.grid.structures.get(id);
    if (!live) { unmountOne(sl, id); watch?.gone?.(m.s, ctx); }
    else if (live !== m.s) {
      unmountOne(sl, id);
      const h = mountOne(sl, ctx, live);
      if (h) watch?.mounted?.(live, h, ctx, m.s);
    }
  }
  for (const s of ctx.grid.structures.values()) {
    if (sl.mounted.has(s.id)) continue;
    const h = mountOne(sl, ctx, s);
    if (h) watch?.mounted?.(s, h, ctx);
  }
}

/**
 * Re-draw the structures standing on any of these cells.
 *
 * For a height edit UNDER a building: the sprites are positioned from the
 * ground they stand on, so the ground moving means they move. Driven by the
 * editor's dirty cells, so a stroke nowhere near a building costs nothing.
 */
export function refreshStructuresAt(
  sl: StructureLayer,
  ctx: RenderCtx,
  cells: readonly { x: number; y: number }[],
): void {
  if (!sl.mounted.size || !cells.length) return;
  const hit = new Set<number>();
  for (const c of cells) {
    const id = idAt(ctx.grid, c.x, c.y);
    if (id >= 0 && sl.mounted.has(id)) hit.add(id);
  }
  for (const id of hit) {
    const m = sl.mounted.get(id)!;
    const def = structureDef(m.s.def);
    if (def) m.renderer.update(m.handle, m.s, def, ctx);
  }
}

const idAt = (g: Grid, x: number, y: number) =>
  x >= 0 && y >= 0 && x < g.w && y < g.h ? g.structureAt[y * g.w + x] : -1;

/**
 * Advance every animated structure by `dt` seconds.
 *
 * Driven from the scene's ticker. Costs one map lookup when nothing on the map
 * animates, because a renderer without a `tick` is skipped outright.
 */
export function tickStructures(sl: StructureLayer, ctx: RenderCtx, dt: number): void {
  for (const m of sl.mounted.values()) {
    if (!m.renderer.tick) continue;
    const def = structureDef(m.s.def);
    if (def) m.renderer.tick(m.handle, m.s, def, ctx, dt);
  }
}

/** Whether anything on the map needs a per-frame tick at all. */
export const hasAnimated = (sl: StructureLayer) => {
  for (const m of sl.mounted.values()) if (m.renderer.tick) return true;
  return false;
};

/** Unmount everything. For a map reload or a teardown. */
export function clearStructureLayer(sl: StructureLayer): void {
  for (const id of [...sl.mounted.keys()]) unmountOne(sl, id);
  sl.unrenderable = 0;
}

export const mountedCount = (sl: StructureLayer) => sl.mounted.size;
