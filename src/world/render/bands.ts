/**
 * World v2 — diagonal-band containers.
 *
 * Cells sharing `x + y` render as one horizontal screen band. Within a band
 * neighbours sit exactly TILE_W apart horizontally at identical Y, and no
 * frame in the atlases is wider than 133px, so **no two static sprites in a
 * band can overlap and their draw order is irrelevant**. Between bands, strict
 * `x + y` order is exactly the column-dominant rule v1 encodes in
 * `cityDepthKey` — and it stays correct under elevation, because height moves
 * a tile up the screen but never sideways.
 *
 * What that buys over v1's single sorted container:
 *   - no global re-sort on edit; adding a sprite is one `addChild`
 *   - dirty tracking is per band, so an edit touches three, not 2,240 sprites
 *   - culling is a contiguous band range, i.e. one comparison per band
 *
 * Each band holds tiers in fixed order:
 *   `static`   terrain and roads — never sorted
 *   `structure` buildings and excavations — never sorted, above the ground
 *   `dynamic`  movers at fractional positions — sorted, and always on top
 *
 * Keeping them apart is what lets a static add avoid triggering any sort,
 * while still letting an agent at (5.3, 7.8) interleave correctly.
 */
import { Container } from "pixi.js";

import { bandCount, HH } from "../iso";

export type BandLayer = {
  /** Add this to the viewport. */
  root: Container;
  /** Band wrapper, index = `x + y`. Culled by its chunk. @see chunks */
  bands: Container[];
  /**
   * CONSECUTIVE BANDS, A RENDER GROUP EACH, and what the cull toggles.
   *
   * A band's `visible` is structural: flipped, the renderer rebuilt the
   * instruction list of the group it is in — the whole stage, every terrain
   * sprite of every band on screen — and the cull flipped one on nearly every
   * frame of a zoom or a pan. On a 128 tile map that was 7 to 8 ms of the
   * render call's CPU on every such frame, against 2 with the view still.
   * A band per render group fixed it in principle and hit Pixi's uniform
   * batch ceiling at 1,221 groups. So a group per CHUNK of bands: a chunk
   * flipping touches only the root's short list of chunks, and nothing in
   * one is re-batched because another came or went. The price is drawing up
   * to a chunk's worth of off-screen bands at either edge. @see BAND_CHUNK
   */
  chunks: Container[];
  /** Unsorted static content per band. */
  staticOf: Container[];
  /**
   * WATER WITH SOMETHING OVER IT, drawn before the thing that is over it.
   *
   * A band's sort key is `x + y` with height deliberately left out, which is
   * sound while a cell holds one surface and stops being sound the moment it
   * holds two. A bridge is the case: the river under a span and the deck over
   * it are the same cell in the same band, and the water drew last — so a
   * channel running full painted itself across the front of the bridge, the
   * deck showing through in teeth where it stood proud of the flood.
   *
   * There is no sorting to do about it, only an order to state: what is under
   * a roof is under the roof. Roofed water goes here, between the terrain and
   * the paving; everything else stays in `structureOf` with the rest of the
   * water. @see fluid/slots
   */
  underOf: Container[];
  /**
   * Paved overlay per band, drawn over the terrain.
   *
   * A road tile is a full ground tile, so it covers the terrain beneath it
   * rather than blending — which is what lets the material underneath stay
   * whatever it was and reappear when the road is erased.
   */
  pavedOf: Container[];
  /**
   * Structures per band, drawn over the ground and the roads.
   *
   * Its own tier for the same reason `pavedOf` has one: a building's sprites
   * are TALL and must cover the ground of their own band, and re-syncing a
   * terrain cell re-appends its sprite, which would otherwise put the ground
   * back on top of whatever stands on it.
   *
   * Unsorted. A structure's own parts are added ground-first so insertion order
   * stacks them correctly, and two structures in one band are a full tile apart
   * horizontally — no frame is wider than 133px — so they cannot interfere
   * however tall they are.
   */
  structureOf: Container[];
  /** Sorted per-band sublist for movers; draws above the static content. */
  dynamicOf: Container[];
  /**
   * MOVERS DRAWN UNDER THE BAND'S BUILDINGS: over its ground and roads, before what stands on them. For one drawn a band
   * on, to be over another it is in front of, that a building of that band stands in front of in turn; and for those
   * it is in front of, so they are drawn first. Sorted like `dynamicOf`. @see town-render order
   */
  tuckedOf: Container[];
  /**
   * THE SEWERS UNDER THE GROUND, per band: first in it, so the band's own
   * ground draws over them and hides them — until the ground is made
   * see-through for the underground view, when they show at their depth.
   * Hidden outside that view. @see sewer-layer
   */
  sewerOf: Container[];
  /**
   * HOW FAR UP THE SCREEN EACH BAND'S TALLEST THING REACHES past its own row, in bands: a tower stood just below the
   * window shows its top in it, and the cull must keep its band. Looked over a few bands a frame. @see updateReach
   */
  reach: Float32Array;
  /** The band {@link updateReach} looks at next. */
  reachAt: number;
  /** How solid the ground is drawn, so {@link setGroundAlpha} can skip a no-op. */
  groundAlpha: number;
  readonly w: number;
  readonly h: number;
  visibleLo: number;
  visibleHi: number;
};

/**
 * Bands to a chunk. Small, so few bands off the screen are drawn at either edge: four took a third of the draws off
 * a town seen close; the root's list of chunks is still short. @see BandLayer.chunks
 */
export const BAND_CHUNK = 4;

/** Whether band b is drawn: its chunk is. @see BandLayer.chunks */
export const bandShown = (layer: BandLayer, b: number) =>
  layer.chunks[Math.floor(b / BAND_CHUNK)]?.visible ?? false;

export function createBandLayer(w: number, h: number): BandLayer {
  const n = bandCount(w, h);
  // THE ROOT IS A RENDER GROUP TOO, so moving or zooming the view is one
  // transform on the GPU rather than a new world transform, and a fresh
  // upload, for every sprite on the map. @see chunks
  const root = new Container({ isRenderGroup: true });
  root.sortableChildren = true;
  // (Nothing on the map is pointed at through Pixi — the viewport answers for all of it — so its thousands of
  // things are not walked to find what is under the pointer, as they were at every move of it.)
  root.eventMode = "none";
  const chunks: Container[] = [];
  for (let k = 0; k * BAND_CHUNK < n; k++) {
    const chunk = new Container({ isRenderGroup: true });
    chunk.zIndex = k;
    chunk.sortableChildren = true;
    chunks.push(chunk);
    root.addChild(chunk);
  }

  const bands: Container[] = [];
  const staticOf: Container[] = [];
  const underOf: Container[] = [];
  const pavedOf: Container[] = [];
  const structureOf: Container[] = [];
  const dynamicOf: Container[] = [];
  const tuckedOf: Container[] = [];
  const sewerOf: Container[] = [];

  for (let b = 0; b < n; b++) {
    const band = new Container();
    band.zIndex = b;

    const sewer = new Container();       // underground, under the ground itself
    sewer.visible = false;
    const st = new Container();          // no sorting: order within a band is moot
    const under = new Container();       // water beneath a deck. @see underOf
    const paved = new Container();   // one sprite per cell, so order is moot
    const structures = new Container();  // tall, so above the ground and roads
    // MOVERS IN A RENDER GROUP OF THEIR OWN: they re-sort and change band
    // every frame, and each of those is a change to the structure of the
    // group they are in. In the chunk's group, that rebuilt the draw list of
    // every tile and building in the chunk, every frame — a town's worth of
    // batching for a few cars. In their own, only theirs. @see town-render
    const dyn = new Container({ isRenderGroup: true });
    dyn.sortableChildren = true;         // movers sort by frac(x + y)
    const tucked = new Container({ isRenderGroup: true });
    tucked.sortableChildren = true;
    tucked.visible = false;              // till something is first put in it. @see hideUnusedMovers

    band.addChild(sewer);                // sewers, terrain, roads, builds, movers
    band.addChild(st);
    band.addChild(under);
    band.addChild(paved);
    band.addChild(tucked);
    band.addChild(structures);
    band.addChild(dyn);

    bands.push(band);
    staticOf.push(st);
    underOf.push(under);
    pavedOf.push(paved);
    structureOf.push(structures);
    dynamicOf.push(dyn);
    tuckedOf.push(tucked);
    sewerOf.push(sewer);
    chunks[Math.floor(b / BAND_CHUNK)].addChild(band);
  }
  // Sorted exactly once, at build. Nothing after this re-sorts the world.
  root.sortChildren();
  for (const c of chunks) c.sortChildren();

  return {
    root, bands, chunks, staticOf, underOf, pavedOf, structureOf, dynamicOf, tuckedOf, sewerOf,
    w, h, visibleLo: 0, visibleHi: n - 1, groundAlpha: 1, reach: new Float32Array(n), reachAt: 0,
  };
}

/**
 * Cull to a contiguous band range, inclusive. Clamped to the map.
 *
 * Callers must WIDEN the range by the map's max height before calling: a tall
 * column in a band beyond the plane-projected range can still be on screen,
 * because height lifts it toward the camera.
 *
 * This culls vertically only. Bands span the full map width, so at high zoom a
 * visible band still draws every cell in it; horizontal culling wants a binary
 * search on x within each band and is deferred until maps grow past ~64×64.
 */
export function setVisibleBands(layer: BandLayer, lo: number, hi: number, group = 1) {
  const n = layer.bands.length;
  const l = Math.max(0, Math.min(n - 1, lo));
  // (To the end of its group, where bands' water is drawn as one by the last of them. @see bandsAsOne)
  const r = Math.max(0, Math.min(n - 1, group > 1 ? hi - (hi % group) + group - 1 : hi));
  if (l === layer.visibleLo && r === layer.visibleHi) return;
  // BY CHUNK: a chunk is shown when any of its bands is wanted. @see chunks
  for (let k = 0; k < layer.chunks.length; k++) {
    const vis = (k + 1) * BAND_CHUNK - 1 >= l && k * BAND_CHUNK <= r;
    if (layer.chunks[k].visible !== vis) layer.chunks[k].visible = vis;
  }
  layer.visibleLo = l;
  layer.visibleHi = r;
}

/**
 * Fade the GROUND — the terrain, its walls and the paving on top — so that
 * what is buried in it can be seen.
 *
 * The two tiers below the structure tier, and no others, because "see
 * through the ground" is exactly what it says: water and pipework live above
 * them and keep their own strength, so a buried run shows through the hill it
 * is under while a surface one looks as it always did.
 *
 * Per band and only on a change. Alpha on a CONTAINER rather than on each
 * sprite, so a map of four thousand tiles costs two assignments a band and
 * not four thousand.
 */
export function setGroundAlpha(layer: BandLayer, alpha: number) {
  if (layer.groundAlpha === alpha) return;
  for (let b = 0; b < layer.bands.length; b++) {
    layer.staticOf[b].alpha = alpha;
    layer.pavedOf[b].alpha = alpha;
  }
  layer.groundAlpha = alpha;
}

/** How many bands are currently drawn. */
export const visibleBandCount = (layer: BandLayer) =>
  layer.visibleHi - layer.visibleLo + 1;

export function destroyBandLayer(layer: BandLayer) {
  layer.root.destroy({ children: true });
  layer.bands.length = 0;
  layer.chunks.length = 0;
  layer.staticOf.length = 0;
  layer.underOf.length = 0;
  layer.pavedOf.length = 0;
  layer.dynamicOf.length = 0;
  layer.tuckedOf.length = 0;
  layer.sewerOf.length = 0;
}

/** The bands whose movers' tier has ever held anything, by layer. @see hideUnusedMovers */
const moversUsed = new WeakMap<BandLayer, Uint8Array>(), tuckedUsed = new WeakMap<BandLayer, Uint8Array>();

/**
 * THE MOVERS' TIERS NOTHING HAS EVER BEEN IN, NOT DRAWN. Each is a render group, and an empty one is still set up
 * and torn down every frame — the view's numbers pushed and popped for nothing — which over the open country round
 * a town was more than half of them. One that has never held anything is hidden; shown when something is first put
 * in it, and after that for good: hidden again whenever it emptied, each car passing would rebuild the draw list of
 * the chunk it is in. Called once a frame, before the frame is drawn. @see BandLayer.dynamicOf
 */
export function hideUnusedMovers(layer: BandLayer): void {
  let used = moversUsed.get(layer);
  if (!used) moversUsed.set(layer, (used = new Uint8Array(layer.dynamicOf.length)));
  let tu = tuckedUsed.get(layer);
  if (!tu) tuckedUsed.set(layer, (tu = new Uint8Array(layer.tuckedOf.length)));
  const look = (b: number) => {
    const dyn = layer.dynamicOf[b];
    if (dyn.children.length > 0) { if (!used![b]) { used![b] = 1; dyn.visible = true; } }
    else if (!used![b] && dyn.visible) dyn.visible = false;
    if (!tu![b] && layer.tuckedOf[b].children.length > 0) { tu![b] = 1; layer.tuckedOf[b].visible = true; }
  };
  // THE BANDS THAT MAY BE DRAWN, every frame; and the rest a stretch at a time, all of them four times a second:
  // those are seen only by the strip the water mirrors from, and a big map is two thousand bands gone over a frame.
  const n = used.length, lo = Math.max(0, layer.visibleLo - BAND_CHUNK), hi = Math.min(n - 1, layer.visibleHi + BAND_CHUNK);
  for (let b = lo; b <= hi; b++) look(b);
  const at = sweepAt.get(layer) ?? 0, step = Math.min(n, Math.max(64, n >> 4));
  for (let k = 0; k < step; k++) look((at + k) % n);
  sweepAt.set(layer, (at + step) % n);
}
/** Where {@link hideUnusedMovers} looks next among the bands out of sight. */
const sweepAt = new WeakMap<BandLayer, number>();

/** A mesh of our own, which Pixi cannot measure, saying the highest it draws: its top, in the map's space. */
export type ReachUp = { topY?: number };
/** The furthest below the window a band is looked for that still reaches into it. */
const MAX_REACH = 40;

type Viewish = ReachUp & { children: Viewish[]; y: number; visible: boolean; scale: { y: number }; bounds?: { minY: number; maxY: number }; geometry?: { attributes?: Record<string, unknown> } };

/**
 * LOOK OVER `count` BANDS' tall things — the next ones in turn, so the whole map is gone over every second or so —
 * and keep how far up each reaches. `scale` is the map's. @see BandLayer.reach
 */
export function updateReach(layer: BandLayer, scale: number, count = 8): void {
  const n = layer.reach.length, row = HH * scale;
  for (let k = 0; k < Math.min(count, n); k++) {
    const b = layer.reachAt;
    layer.reachAt = (b + 1) % n;
    let top = Infinity;
    const walk = (c: Viewish, y: number) => {
      for (const v of c.children) {
        if (!v.visible) continue;
        const at = y + v.y;
        // (A mesh of our own drawing has no positions Pixi can measure: what it stands up to is said for it, if it
        // stands up at all — the water lies flat.)
        // (Nothing drawn in it yet, a Graphics cleared: no bounds, not bounds at its origin.)
        const b = v.bounds && v.bounds.maxY > v.bounds.minY ? v.bounds : null;
        if (v.geometry && !v.geometry.attributes?.aPosition) { if (v.topY !== undefined) top = Math.min(top, at + v.topY); }
        else if (b && !v.children.length) top = Math.min(top, at + b.minY * v.scale.y);
        if (v.children.length) walk(v, at);
      }
    };
    walk(layer.structureOf[b] as unknown as Viewish, 0);
    const up = Number.isFinite(top) ? (b * row - top) / row : 0;
    layer.reach[b] = Math.max(0, up);
  }
}

/** The last band to draw, `hi` widened to the bands below the window whose tall things reach up into it. */
export function reachInto(layer: BandLayer, hi: number, viewBottom: number, scale: number): number {
  const row = HH * scale;
  let last = hi;
  for (let b = Math.max(0, hi + 1); b < layer.reach.length && b <= hi + MAX_REACH; b++) if ((b - layer.reach[b]) * row < viewBottom) last = b;
  return last;
}
