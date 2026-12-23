/**
 * THE WOODS THROUGH THE YEAR, on the continuous surface: every tree of a band one mesh, not a container and two
 * sprites apiece, so the shader can do what changes all the time and the CPU only what changes now and then.
 *
 * - **The year**: each tree knows the look it has and the next it turns to (`treeTurn`), and when; the shader
 *   dissolves one into the other over that time, clump by clump, and each tree has a lag of its own — a wood turns
 *   over weeks and not at once. A band is written again only when a tree in it finishes a turn.
 * - **The leaves' colour**: a ramp a kind through the year (`LEAF_YEAR`), read where the tree is in its year.
 * - **No wind**: the trees stand still, each one record on the GPU and a quad of four corners.
 *
 * Painter's order is kept: a band's mesh in its band, its trees back to front. @see world/calendar, dev/bake-trees.ts
 */
import { updateRun } from "./gpu-part";
import { sceneryLoad } from "../load-progress";
import "./ktx";
import { deviceLost } from "./device";
import { oncePerRender, syncOnce } from "./frame-uniforms";
import { Assets, Buffer, BufferImageSource, BufferUsage, Geometry, GlProgram, GpuProgram, Mesh, Shader, UniformGroup, type Texture, type TextureSource } from "pixi.js";

import { leafColour, treeTurn, type TreeState } from "../calendar";
import { idx, type Grid } from "../grid";
import { bandOf, HEIGHT_UNIT, HH, HW } from "../iso";
import type { TreeFrame, TreesSheet } from "../props/trees-format";
import { useCalendarStore } from "../../state/calendar.store";
import type { BandLayer, ReachUp } from "./bands";
import { SURFACE_FINE, cornersRev, cornersSince, drawnCorner, drawnHeight, withCorners } from "./drawn";
import { canopyOf, forestTrees, scattered } from "./forest";
import { ageStep } from "../vegetation/step";
import { sickness } from "../vegetation/stress";
import { COVER } from "../vegetation/fields";
import { planted, type PlantedTree } from "./planted";

const BASE = "/isometric_assets/derived";
/** The kinds, a row of the leaves' ramp each. */
const KINDS = ["oak", "lime", "hornbeam", "cherry", "birch", "pine", "willow", "poplar", "apple", "shrub", "reeds", "stump", "flowers", "rock", "log", "tuft", "heather", "gorse", "bracken", "juniper", "foxglove", "tussock", "hawthorn", "snag", "deadfall", "rootplate", "brushwood", "mossystump", "mushrooms", "anthill", "boulder", "scree", "cairn", "molehills", "burrow", "nettles", "thistle", "buttercups", "poppies", "cowparsley", "bluebells", "bramble", "driftwood", "wheat", "barley", "rape", "maize", "kale", "rushes", "bulrush", "reedfall"] as const;
/** Columns of the ramp: the year in this many steps. */
const RAMP = 96;
/** Pages the shader reads. */
const PAGES = 4;

type Sheet = { sheet: TreesSheet; pages: TextureSource[]; ramp: BufferImageSource };
let loading: Promise<Sheet> | null = null;
let loaded: Sheet | null = null;
async function load(): Promise<Sheet> {
  const sheet: TreesSheet = await Assets.load({ src: `${BASE}/trees.json`, loadParser: "loadJson" });
  if (sheet.pages.length > PAGES) throw new Error(`trees: ${sheet.pages.length} pages, the shader reads ${PAGES}`);
  const pages: TextureSource[] = await Promise.all(sheet.pages.map(async (p) =>
    ((await sceneryLoad(Assets.load({ src: `${BASE}/${p.file}`, data: { autoGenerateMipmaps: true, scaleMode: "linear" } }))) as Texture).source));
  const px = new Uint8Array(RAMP * KINDS.length * 4);
  KINDS.forEach((k, row) => {
    for (let i = 0; i < RAMP; i++) {
      const c = leafColour(k, i / RAMP), o = (row * RAMP + i) * 4;
      px[o] = c >> 16; px[o + 1] = (c >> 8) & 255; px[o + 2] = c & 255; px[o + 3] = 255;
    }
  });
  const ramp = new BufferImageSource({ resource: px, width: RAMP, height: KINDS.length, format: "rgba8unorm", scaleMode: "nearest" });
  return { sheet, pages, ramp };
}
const sheetNow = () => { if (!loading) loading = load().then((s) => (loaded = s)); return loaded; };

/**
 * A tree as the mesh keeps it: the forest's (@see forest.ts), stood where the ground is drawn; its lag in the year,
 * its tint; the band it stands in, and the band its shadow lies in. @see shadeBand
 */
type Tree = {
  kind: string; u: number; v: number; z: number; turn: number; size: number; lag: number; tint: [number, number, number];
  band: number; shade: number;
  /** How burnt, 0–1: a snag, drawn bare and blackened. @see vegetation/wildfire */
  char: number;
};

const hash = (x: number, y: number, k: number, salt: number) =>
  ((Math.imul(Math.imul(x, 0x2c1b3c6d) ^ Math.imul(y, 0x297a2d39) ^ Math.imul(k + 1, 0x9e3779b1) ^ salt, 0x85ebca6b) >>> 8) & 0xffff) / 0x10000;

/**
 * Floats a tree: ONE RECORD OF IT, read by each of its quad's four corners — not the four corners written out, each
 * with all of it again, which was a hundred and thirty megabytes of a wooded map read through every frame.
 */
const F = 40;
/** The quad every tree is drawn as: its corners across and down its box, and the two triangles of them. Shared. */
let quad: { corners: Buffer; index: Buffer } | null = null;
const quadNow = () => (quad ??= {
  corners: new Buffer({ data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }),
  index: new Buffer({ data: new Uint32Array([0, 1, 3, 0, 3, 2]), usage: BufferUsage.INDEX | BufferUsage.COPY_DST }),
});

/** A frame of a kind's look at a turn; a look it was not baked in, its leaves. */
function frameOf(S: TreesSheet, kind: string, state: TreeState, turn: number): TreeFrame | undefined {
  const k = S.looks[kind];
  return (k?.[state] ?? k?.full)?.[turn % S.turns];
}

/**
 * THE BAND A TREE'S SHADOW LIES IN: the part of a tree under its foot is its shadow on the ground in front, and the
 * ground of every later band draws over anything stood in an earlier one — so that part is drawn with the LAST band
 * it reaches, over all the ground it lies on (and, thin as it is, over a little of what stands in front). No more
 * than three on.
 */
function shadeBand(S: TreesSheet, kind: string, turn: number, size: number, u: number, v: number, band: number): number {
  let bot = 0, left = 0, right = 0;
  for (const look of Object.values(S.looks[kind] ?? {})) {
    const f = look[turn % S.turns];
    if (f) { bot = Math.max(bot, f[4] - f[6]); left = Math.max(left, f[5]); right = Math.max(right, f[3] - f[5]); }
  }
  // Texels to tiles: at scale 1 a texel is 1/res px, a tile's diamond HW px across and HH px down.
  const a = (bot * size) / S.res / HH;
  let last = band;
  // (Round a rounded shape, not to the corners of its box, where nothing of it is: a band further on than it need
  // be is its shadow drawn over whatever stands in that band's way — a dark slab across the bush in front.)
  for (const [kx, ky] of [[0, 1], [-0.7, 0.7], [0.7, 0.7], [-1, 0.3], [1, 0.3]]) {
    const b = ((kx < 0 ? left : right) * kx * size) / S.res / HW, d = a * ky;
    last = Math.max(last, Math.round(u + (d + b) / 2) + Math.round(v + (d - b) / 2));
  }
  return Math.min(band + 3, last);
}

/**
 * THE BAND A PLANT STANDS IN: the tile its foot is on — or the tile in front that the ends of its base reach, one
 * band on at most. A bush is a tile wide where it meets the ground, and the corner of the next tile's ground was
 * drawn over the end of it: a notch out of every other bush of a wood.
 */
function standBand(S: TreesSheet, kind: string, turn: number, size: number, u: number, v: number, w: number, h: number): number {
  const on = (a: number, b: number) => Math.max(0, Math.min(w - 1, Math.round(a))) + Math.max(0, Math.min(h - 1, Math.round(b)));
  const f = (S.looks[kind]?.full ?? Object.values(S.looks[kind] ?? {})[0])?.[turn % S.turns];
  const own = on(u, v);
  if (!f) return own;
  // (Most of its width, not all: a crown is wider than what stands on the ground.)
  let last = own;
  for (const lx of [-f[5] * 0.6, (f[3] - f[5]) * 0.6]) { const b = (lx * size) / S.res / HW; last = Math.max(last, on(u + b / 2, v - b / 2)); }
  return Math.min(own + 1, last);
}

/** The numbers a cell's trees are made from: the canopy on it and the eight round it, a hedge's joins, what is built and what it is made of, what grows, its four corners. */
const KEY = 24;
/** The cells a page of keys is of, as bits and as a mask. */
const KEY_BITS = 10, KEY_MASK = (1 << KEY_BITS) - 1;
const HEDGE_SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const NO_CELLS: ReadonlySet<number> = new Set();

/**
 * Write one band's part of its trees for the year `t` — their BODIES, top to foot; or the SHADOWS that fall in it,
 * foot down — a record a tree; the year at which the first of them finishes its turn; and the top of the tallest.
 */
function writePart(S: Sheet, trees: readonly Tree[], t: number, scale: number, shadows: boolean): { verts: Float32Array; next: number; top: number } {
  const verts = new Float32Array(trees.length * F);
  let next = Infinity, n = 0, highest = Infinity;
  const gap = S.sheet.gap, res = S.sheet.res;
  for (const tr of trees) {
    const r = treeTurn(tr.kind, t, tr.lag);
    next = Math.min(next, r.t1);
    // (A snag is bare all year: an evergreen's, a broadleaf's bare crown.)
    // (A burnt evergreen has no bare look of its own: a tall narrow one's skeleton stands for it.)
    const bare = tr.char > 0 ? (S.sheet.looks[tr.kind]?.bare ? frameOf(S.sheet, tr.kind, "bare", tr.turn) : frameOf(S.sheet, "hornbeam", "bare", tr.turn)) : null;
    const A = bare ?? frameOf(S.sheet, tr.kind, r.from, tr.turn), B = bare ?? frameOf(S.sheet, tr.kind, r.to, tr.turn);
    // (And its look under snow, for whenever the weather brings it. @see world/weather)
    const C = bare ?? frameOf(S.sheet, tr.kind, "snow", tr.turn) ?? B;
    if (!A || !B || !C) continue;
    // Texels to world px; the foot on the screen.
    const k = (scale * tr.size) / res;
    const fx = (tr.u - tr.v) * HW * scale, fy = (tr.u + tr.v) * HH * scale - tr.z * HEIGHT_UNIT * scale;
    // The box, texels about the foot, both looks fit in.
    const x0 = Math.min(-A[5], -B[5], -C[5]), x1 = Math.max(A[3] - A[5], B[3] - B[5], C[3] - C[5]);
    const top = Math.min(-A[6], -B[6], -C[6]), bot = Math.max(A[4] - A[6], B[4] - B[6], C[4] - C[6]);
    const y0 = shadows ? 0 : top, y1 = shadows ? Math.max(bot, 0.5 / k) : 0;
    if (fy + y0 * k < highest) highest = fy + y0 * k;
    const o = n * F;
    verts[o] = fx; verts[o + 1] = fy; verts[o + 2] = k; verts[o + 3] = tr.char;
    verts[o + 4] = x0; verts[o + 5] = y0; verts[o + 6] = x1; verts[o + 7] = y1;
    // Each look's texel at the foot, in its first layer; its box; its page and the step from its leaves to the rest.
    verts[o + 8] = A[1] + A[5]; verts[o + 9] = A[2] + A[6]; verts[o + 10] = B[1] + B[5]; verts[o + 11] = B[2] + B[6];
    verts[o + 12] = A[1]; verts[o + 13] = A[2]; verts[o + 14] = A[1] + A[3]; verts[o + 15] = A[2] + A[4];
    verts[o + 16] = B[1]; verts[o + 17] = B[2]; verts[o + 18] = B[1] + B[3]; verts[o + 19] = B[2] + B[4];
    verts[o + 20] = A[0]; verts[o + 21] = B[0]; verts[o + 22] = A[3] + gap; verts[o + 23] = B[3] + gap;
    verts[o + 24] = r.t0; verts[o + 25] = r.t1; verts[o + 26] = KINDS.indexOf(tr.kind as (typeof KINDS)[number]); verts[o + 27] = tr.lag;
    verts[o + 28] = C[1] + C[5]; verts[o + 29] = C[2] + C[6]; verts[o + 30] = C[0]; verts[o + 31] = C[3] + gap;
    verts[o + 32] = C[1]; verts[o + 33] = C[2]; verts[o + 34] = C[1] + C[3]; verts[o + 35] = C[2] + C[4];
    verts[o + 36] = tr.tint[0]; verts[o + 37] = tr.tint[1]; verts[o + 38] = tr.tint[2];
    n++;
  }
  return { verts: n * F < verts.length ? verts.slice(0, n * F) : verts, next, top: highest };
}

export type TreeMesh = {
  /** `snow`: how much lies, 0–1, from the weather. @see world/weather groundAt */
  /** `grown`: every cell whose vegetation has changed since the last call — given, only those and the cells round them are gone over when nothing else has changed. */
  /** `view`: on a big map, the part of it trees stand in — what is near the screen. Absent: all of it. @see TreeView */
  sync: (g: Grid, palette: readonly (string | null)[], rev: number, scale: number, snow?: number, grown?: ReadonlySet<number>, view?: TreeView) => void;
  destroy: () => void;
};

/**
 * THE PART OF A BIG MAP ITS TREES STAND IN: the tiles whose `x - y` and `x + y` lie in these ranges, ends and all —
 * the screen's own rectangle, in the map's terms. A map a thousand tiles across grows five million plants, a
 * kilobyte each in the mesh: every one stood up at once was four gigabytes and the page gone. Empty (d1 < d0)
 * where the view is too far out for a plant to be a pixel. @see treeViewOf
 */
export type TreeView = { d0: number; d1: number; s0: number; s1: number };
const inView = (v: TreeView | undefined, x: number, y: number) => !v || (x - y >= v.d0 && x - y <= v.d1 && x + y >= v.s0 && x + y <= v.s1);
const sameView = (a: TreeView | undefined, b: TreeView | undefined) => a === b || (!!a && !!b && a.d0 === b.d0 && a.d1 === b.d1 && a.s0 === b.s0 && a.s1 === b.s1);
/** The tiles of `g` a view takes in, as a box: [x0, y0, x1, y1], or null for none. */
function boxOf(g: Grid, v: TreeView): [number, number, number, number] | null {
  if (v.d1 < v.d0 || v.s1 < v.s0) return null;
  const x0 = Math.max(0, Math.floor((v.s0 + v.d0) / 2)), x1 = Math.min(g.w - 1, Math.ceil((v.s1 + v.d1) / 2));
  const y0 = Math.max(0, Math.floor((v.s0 - v.d1) / 2)), y1 = Math.min(g.h - 1, Math.ceil((v.s1 - v.d0) / 2));
  return x1 < x0 || y1 < y0 ? null : [x0, y0, x1, y1];
}

/** A map of more cells than this stands its trees up only near the screen. @see TreeView */
export const TREE_VIEW_OVER = 256 * 256;
/** A view is taken to the next `VIEW_STEP` tiles and `VIEW_PAD` beyond, so that it moves seldom; and no trees stand where a tile is under `VIEW_MIN_PX` across on the screen: a tree there is a few pixels, and the ground under a wood is already drawn darker. */
const VIEW_STEP = 16, VIEW_PAD = 24, VIEW_MIN_PX = 20;
const NO_VIEW: TreeView = { d0: 0, d1: -1, s0: 0, s1: -1 };

/**
 * The part of a big map to stand trees in, for a screen whose edges are these in the map's own pixels; undefined
 * for a map small enough to stand them all. `tilePx`: a tile's width on the screen. `was`: the last answer, so
 * that the trees do not come and go at the edge of a zoom. @see TreeView
 */
export function treeViewOf(g: Grid, scale: number, left: number, right: number, top: number, bottom: number, tilePx: number, was?: TreeView): TreeView | undefined {
  if (g.w * g.h <= TREE_VIEW_OVER) return undefined;
  const shown = !was || was.d1 >= was.d0;
  if (!(tilePx >= VIEW_MIN_PX * (shown ? 0.95 : 1.05))) return NO_VIEW;
  const lo = (v: number) => Math.floor(v / VIEW_STEP) * VIEW_STEP - VIEW_PAD, hi = (v: number) => Math.ceil(v / VIEW_STEP) * VIEW_STEP + VIEW_PAD;
  // (High ground is drawn higher up the screen: tiles further down the map than the screen's foot can be on it.)
  const lift = (Math.max(0, g.maxHeight) * HEIGHT_UNIT) / HH;
  const v = { d0: lo(left / (HW * scale)), d1: hi(right / (HW * scale)), s0: lo(top / (HH * scale)), s1: hi(bottom / (HH * scale) + lift) };
  return was && sameView(v, was) ? was : v;
}

/** A part's key: a band's bodies `2b`, the shadows that fall in it `2b + 1`. */
const BODY = 0, SHADE = 1;

/** How long a frame writes trees' parts for, where the writing is spread over frames, ms. */
const WRITE_MS = 2.5;
let spreading = false;
/**
 * Whether the trees' parts that changed are written a few a frame (the scene, which draws frames) or all at once
 * (anything else: a test, a picture taken). @see TreeMesh.sync
 */
export const spreadTreeWrites = (on: boolean) => { spreading = on; };

export function createTreeMesh(bands: BandLayer): TreeMesh {
  /** Each cell near a wood: its trees, and what they were stood up for. */
  const cells = new Map<number, { trees: Tree[] }>();
  /** What each cell's trees were last made from, `KEY` numbers a cell: compared as numbers — spelt as text, a map's worth of them was most of going over it. */
  // (A page of cells at a time, and only where something grows: most of a big map grows nothing, and a number for
  // every cell of it was the most this kept.)
  let keys: (Float32Array | undefined)[] = [], keysFor = 0;
  const kk = new Float32Array(KEY);
  /** Every cell's canopy, as last worked out; and the vegetation's count it was worked out at. */
  let can = new Float32Array(0), vegSeen = -1;
  /** The map the ground's readings were last taken of for these, and their count then. @see cornersSince */
  let groundOf: Grid | null = null, groundSeen = -1;
  /** What each cell was made of, and whether water stood on it, when these were last gone over. */
  let soilSeen = new Int16Array(0);
  /** The map last looked at, and its own count of its edits then. @see Grid.rev */
  let seenOf: Grid | null = null, seenRev = -1;
  /** Each part with trees: its mesh, and the year at which it must be written again. */
  const meshes = new Map<number, { mesh: Mesh<Geometry, Shader>; next: number }>();
  /** The trees of each part, back to front: made again when the map changes. */
  const parts = new Map<number, Tree[]>();
  const dirty = new Set<number>();
  /** Parts whose trees are to be written again, not yet: a few a frame. @see spreadTreeWrites */
  const owed = new Set<number>();
  const uniforms = oncePerRender(new UniformGroup({
    // The year (as years since the calendar began); the wind's clock, s, and its strength (by the weather's wind); and the snow lying, 0–1.
    uYear: { value: new Float32Array([0, 0, 1, 0]), type: "vec4<f32>" },
    uPages: { value: new Float32Array([2048, 2048, 2048, 2048]), type: "vec4<f32>" },
    uPages2: { value: new Float32Array([2048, 2048, 2048, 2048]), type: "vec4<f32>" },
  }));
  let shader: Shader | null = null;
  let key = "", lastT = NaN, scaleNow = 1;
  /** The view the trees were last stood up for. @see TreeView */
  let viewSeen: TreeView | undefined;
  /** The trees something else planted, as last stood up, and the count they were stood up for. @see planted */
  let plantedTrees: Tree[] = [], plantedSeen = -1;

  const drop = (p: number) => {
    const have = meshes.get(p);
    if (!have) return;
    have.mesh.parent?.removeChild(have.mesh);
    // (Its buffers a moment later: the frame that drew it may still be reading them. @see batches-keep-destroyed-sources)
    // (Its own buffer only: the quad is every tree's.)
    const geo = have.mesh.geometry, own = geo.attributes.iFoot.buffer; have.mesh.destroy(); setTimeout(() => {
      // (THE QUAD IS EVERY MESH'S: a geometry destroyed takes its index buffer with it whatever it is told, and the
      // first wood dropped took the corners' order from all the rest — the map then drawn black.)
      (geo as { indexBuffer: unknown }).indexBuffer = null;
      geo.destroy(false); own.destroy();
    }, 500);
    meshes.delete(p);
  };
  const write = (S: Sheet, p: number, t: number) => {
    const trees = parts.get(p) ?? [], have = meshes.get(p);
    if (!trees.length) { drop(p); return; }
    const { verts, next, top } = writePart(S, trees, t, scaleNow, p % 2 === SHADE);
    // (The top of its tallest tree, for the cull: Pixi cannot measure a mesh of ours. @see bands updateReach)
    if (have) {
      // (Assigning `data` resizes the buffer in place: the geometry, and so the render group's instructions, stay.)
      // (Only the trees of it that moved are sent: an edit near a wood sent the whole wood's. @see gpu-part)
      updateRun(have.mesh.geometry.attributes.iFoot.buffer, verts);
      have.mesh.geometry.instanceCount = verts.length / F;
      (have.mesh as ReachUp).topY = top;
      have.next = next;
      return;
    }
    const b = p >> 1, layer = p % 2 === SHADE ? bands.pavedOf[b] : bands.structureOf[b];
    if (!layer) return;
    const vb = new Buffer({ data: verts, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    const at = (o: number) => ({ buffer: vb, format: "float32x4" as const, stride: F * 4, offset: o * 4, instance: true });
    const Q = quadNow();
    const geometry = new Geometry({
      attributes: {
        aCorner: { buffer: Q.corners, format: "float32x2", stride: 8, offset: 0 },
        iFoot: at(0), iBox: at(4), iOrg: at(8), iRectA: at(12), iRectB: at(16), iPage: at(20), iTurn: at(24), iOrgC: at(28), iRectC: at(32), iTint: at(36),
      },
      indexBuffer: Q.index,
      instanceCount: verts.length / F,
    });
    shader ??= treeShader(S, uniforms);
    const mesh = new Mesh<Geometry, Shader>({ geometry, shader });
    mesh.eventMode = "none";
    (mesh as ReachUp).topY = top;
    layer.addChild(mesh);
    meshes.set(p, { mesh, next });
  };

  return {
    sync(g, palette, rev, scale, snow = 0, grown, view) {
      const S = sheetNow();
      if (!S) return;
      // (The device gone, the canvas with it: a buffer asked of it throws — "too large", of all things — every frame.)
      if (deviceLost() !== null) return;
      const t = useCalendarStore.getState().now();
      // THE YEAR AND THE SNOW, every frame: uniforms only. (The trees stand still: none sways.)
      const u = uniforms.uniforms.uYear as Float32Array, pg = uniforms.uniforms.uPages as Float32Array;
      u[0] = t; u[3] = snow;
      const pg2 = uniforms.uniforms.uPages2 as Float32Array;
      S.sheet.pages.forEach((pp, k) => { const a = k < 2 ? pg : pg2, o = (k % 2) * 2; a[o] = pp.w; a[o + 1] = pp.h; });
      uniforms.update();

      // THE MAP: cells whose woods, height or ground changed — a cell's trees are by the canopy round it.
      const sown = planted();
      // (Not the store's count of edits, which water poured moves too: what a cell's trees are read from — the
      // ground and what is built on it, what the cell is made of and whether water stands on it, what grows.)
      void rev;
      // (Nothing counted as changed since the last look, on the map or in what grows or was planted: the map is
      // not read over again to find that out — sixty times a second, on a big map, was a share of every frame.)
      const quiet = seenOf === g && seenRev === g.rev && g.veg.rev === vegSeen && sown.rev === plantedSeen && key === `${scale}|${palette.length}` && sameView(view, viewSeen);
      if (!quiet) {
      // (The view moved: the tiles it took in and the tiles it takes in now are gone over, and no others.)
      const viewMoved = !sameView(view, viewSeen), viewWas = viewSeen;
      viewSeen = view;
      seenOf = g; seenRev = g.rev;
      const now = withCorners(g, SURFACE_FINE, () => {
        // (What each cell is made of and whether water stands on it: the cells where that changed, or null for all.)
        const n = g.terrain.length;
        const soil: number[] | null = soilSeen.length === n && groundOf === g ? [] : null;
        if (soil === null) soilSeen = new Int16Array(n);
        for (let i = 0; i < n; i++) {
          const v = g.terrain[i] * 2 + (g.pool[i] > 0 ? 1 : 0);
          if (soilSeen[i] !== v) { soilSeen[i] = v; soil?.push(i); }
        }
        // (Where the ground has changed since these were last gone over, if it can be said. @see cornersSince)
        return { mk: `${scale}|${palette.length}`, soil, ground: cornersRev(), moved: groundOf === g ? cornersSince(g, groundSeen) : null };
      });
      const mk = now.mk;
      if (mk !== key || now.moved !== undefined || now.soil === null || now.soil.length > 0 || g.veg.rev !== vegSeen || sown.rev !== plantedSeen || viewMoved) {
        // (What something else planted changes without the map: the map's cells are not gone over again for it.)
        const scan = mk !== key || now.moved !== undefined || now.soil === null || now.soil.length > 0 || g.veg.rev !== vegSeen || viewMoved;
        // ONLY WHAT CHANGED, where that can be said: the cells within reach of ground that moved or was built on,
        // and the cells whose growth changed with those within two of them — a cell's canopy is its own wood and
        // its neighbours', and its trees are by the canopy round it. Water spreading over a big map was the whole
        // map gone over every two seconds, and one tile raised the whole map too.
        const part = mk === key && now.moved !== null && now.soil !== null && (g.veg.rev === vegSeen || grown !== undefined) && keysFor === g.w * g.h && can.length === g.w * g.h;
        // (What a cell is made of changing is its growth changing: a cell takes its fields from its ground afresh.)
        const some = part ? [...(grown ?? NO_CELLS), ...now.soil!] : null, moved = part ? now.moved : undefined;
        key = mk; vegSeen = g.veg.rev; groundSeen = now.ground; groundOf = g;
        const touch = (trees: readonly Tree[]) => { for (const tr of trees) { dirty.add(tr.band * 2 + BODY); dirty.add(tr.shade * 2 + SHADE); } };
        let changed = false;
        // (Every cell's corners and every tree's foot are readings of the ground: a build's worth. @see withCorners)
        if (scan) withCorners(g, SURFACE_FINE, () => {
        const W = g.w;
        let region: Uint8Array | null = null;
        // (The box the cells to go over lie in: all of the map, or what a view takes in, or what was marked.)
        let bx0 = 0, by0 = 0, bx1 = W - 1, by1 = g.h - 1;
        const reach = (x0: number, y0: number, x1: number, y1: number) => { if (x0 < bx0) bx0 = x0; if (y0 < by0) by0 = y0; if (x1 > bx1) bx1 = x1; if (y1 > by1) by1 = y1; };
        if (some) {
          region = new Uint8Array(W * g.h);
          bx0 = W; by0 = g.h; bx1 = -1; by1 = -1;
          if (moved) {
            const x0 = Math.max(0, moved[0]), y0 = Math.max(0, moved[1]), x1 = Math.min(W - 1, moved[2]), y1 = Math.min(g.h - 1, moved[3]);
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { region[y * W + x] = 1; can[y * W + x] = canopyOf(g, palette, x, y); }
            if (x1 >= x0 && y1 >= y0) reach(x0, y0, x1, y1);
          }
          if (viewMoved) for (const v of [viewWas, view]) {
            // (All of the map was the view, or is: every tile of it.)
            const box = v ? boxOf(g, v) : [0, 0, W - 1, g.h - 1];
            if (!box) continue;
            for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) if (inView(v, x, y)) region[y * W + x] = 1;
            reach(box[0], box[1], box[2], box[3]);
          }
          for (const c of some) {
            const cx = c % W, cy = (c / W) | 0;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
              const x = cx + dx, y = cy + dy;
              if (x < 0 || y < 0 || x >= W || y >= g.h) continue;
              region[y * W + x] = 1;
              reach(x, y, x, y);
              if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) can[y * W + x] = canopyOf(g, palette, x, y);
            }
          }
        } else {
          if (can.length !== W * g.h) can = new Float32Array(W * g.h);
          for (let y = 0; y < g.h; y++) for (let x = 0; x < W; x++) can[y * W + x] = canopyOf(g, palette, x, y);
          const box = view ? boxOf(g, view) : null;
          if (view) { if (box) [bx0, by0, bx1, by1] = box; else { bx1 = -1; by1 = -1; } }
        }
        const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= g.h ? 0 : can[y * W + x]);
        if (scale !== scaleNow) { scaleNow = scale; for (const c of cells.values()) touch(c.trees); touch(plantedTrees); cells.clear(); }
        if (keysFor !== W * g.h) { keys = []; keysFor = W * g.h; if (cells.size) changed = true; for (const c of cells.values()) touch(c.trees); cells.clear(); }
        const seen = new Uint8Array(W * g.h);
        for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
          if (region !== null && !region[y * W + x]) continue;
          // (Outside the view nothing stands: what stood there is taken down below, not being seen.)
          if (!inView(view, x, y)) continue;
          let any = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) any += at(x + dx, y + dy);
          const i = idx(g, x, y), cv = g.veg.cover[i];
          // (Reeds, heath, snags where a wood burnt and what the player made stand where there is no canopy.)
          if (!any && cv !== COVER.reeds && cv !== COVER.meadow && cv !== COVER.burnt && cv !== COVER.field && cv < COVER.stumps && !scattered(g, palette, x, y)) continue;
          // (Its key is made only now: most of a map grows nothing.)
          let q = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) kk[q++] = Math.round(at(x + dx, y + dy) * 72);
          // (A hedge joins those beside it.)
          let joins = 0;
          if (cv === COVER.hedge) for (const [dx, dy] of HEDGE_SIDES) joins = joins * 2 + (x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < g.h && g.veg.cover[idx(g, x + dx, y + dy)] === COVER.hedge ? 1 : 0);
          kk[q++] = joins;
          // (What is built on a cell takes what grew there: a building, a deck, a main. And water over it, lying or come since: nothing stands in it but reeds.)
          kk[q++] = g.paved[i]; kk[q++] = (g.pool[i] > 0 ? 1 : 0) + (g.veg.wet[i] ? 2 : 0); kk[q++] = g.structureAt[i] >= 0 ? 1 : 0; kk[q++] = g.deck[i]; kk[q++] = g.main[i]; kk[q++] = g.terrain[i];
          kk[q++] = g.veg.cover[i]; kk[q++] = g.veg.density[i]; kk[q++] = ageStep(g.veg.age[i]); kk[q++] = g.veg.health[i] >> 5;
          kk[q++] = drawnCorner(g, x, y, 0, 0); kk[q++] = drawnCorner(g, x, y, 1, 0); kk[q++] = drawnCorner(g, x, y, 1, 1); kk[q++] = drawnCorner(g, x, y, 0, 1);
          seen[i] = 1;
          const was = cells.get(i), o = (i & KEY_MASK) * KEY, page = keys[i >> KEY_BITS];
          let same = was !== undefined && page !== undefined;
          for (let k = 0; k < KEY && same; k++) same = page![o + k] === kk[k];
          if (same) continue;
          (page ?? (keys[i >> KEY_BITS] = new Float32Array((KEY_MASK + 1) * KEY))).set(kk, o);
          changed = true;
          if (was) touch(was.trees);
          const sick = sickness(g.veg.health[i]);
          const trees = forestTrees(g, palette, x, y, at).map((w): Tree => {
            // FILED WHERE IT STANDS, not with the cell it grew from: a plant may stand most of a tile from its cell's
            // middle, and one stood on the tile in front was drawn before that tile's ground, which then covered all
            // of it but what hangs below its foot — a wood full of dark half discs. @see standBand
            const b = standBand(S.sheet, w.kind, w.turn, w.size, w.u, w.v, W, g.h);
            const h = (salt: number) => hash(Math.round(w.seed * 65536), salt, 0, 0x5eed);
            const greener = h(1) < 0.5, how = (w.stand ? 0.06 : 0.25) * h(2);
            // (Sick: yellowing to brown, each tree a little its own. @see vegetation/stress)
            const ill = sick * (0.7 + 0.6 * h(5)), t0: [number, number, number] = greener ? [1 + how * 0.3, 1 + how * 0.15, 1 - how * 0.5] : [1 - how * 0.5, 1 - how * 0.35, 1 - how * 0.45];
            return {
              kind: w.kind, u: w.u, v: w.v, z: drawnHeight(g, (w.stand?.[0] ?? w.u) + 0.5, (w.stand?.[1] ?? w.v) + 0.5), turn: w.turn, size: w.size,
              // Up to a fortnight either way: no two trees of a wood turn together. (A field's crop, all of it together.)
              lag: w.lag ?? (h(3) - 0.5) * 0.05,
              tint: [t0[0] * (1 + 0.25 * ill), t0[1] * (1 - 0.22 * ill), t0[2] * (1 - 0.6 * ill)],
              char: w.char ?? 0,
              band: b, shade: shadeBand(S.sheet, w.kind, w.turn, w.size, w.u, w.v, b),
            };
          });
          cells.set(i, { trees });
          touch(trees);
        }
        for (const [i, c] of cells) if (!seen[i] && (region === null || region[i])) { changed = true; touch(c.trees); cells.delete(i); }
        // (In development, asked for from the console: that a part gone over left nothing outside it out of date —
        // every cell's canopy as it would be worked out now, and each standing cell's key by it and by what grows.)
        const check = import.meta.env?.DEV ? (globalThis as { __treeCheck?: { parts: number; bad: number } }).__treeCheck : undefined;
        if (check && region !== null) {
          check.parts++;
          for (let y = 0; y < g.h; y++) for (let x = 0; x < W; x++) {
            const i = y * W + x, o = (i & KEY_MASK) * KEY;
            if (can[i] !== Math.fround(canopyOf(g, palette, x, y))) check.bad++;
            if (!cells.has(i)) continue;
            const kp = keys[i >> KEY_BITS];
            if (!kp) { check.bad++; continue; }
            let q = 0, ok = true;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) ok &&= kp[o + q++] === Math.round(at(x + dx, y + dy) * 72);
            ok &&= kp[o + 16] === g.veg.cover[i] && kp[o + 17] === g.veg.density[i] && kp[o + 18] === ageStep(g.veg.age[i]) && kp[o + 19] === g.veg.health[i] >> 5;
            ok &&= kp[o + 10] === g.paved[i] && kp[o + 12] === (g.structureAt[i] >= 0 ? 1 : 0) && kp[o + 13] === g.deck[i] && kp[o + 14] === g.main[i];
            ok &&= kp[o + 20] === Math.fround(drawnCorner(g, x, y, 0, 0)) && kp[o + 21] === Math.fround(drawnCorner(g, x, y, 1, 0)) && kp[o + 22] === Math.fround(drawnCorner(g, x, y, 1, 1)) && kp[o + 23] === Math.fround(drawnCorner(g, x, y, 0, 1));
            if (!ok) check.bad++;
          }
        }
        });
        // WHAT SOMETHING ELSE PLANTED: a street's trees, a park's. Each its own tint, by where it stands.
        if (sown.rev !== plantedSeen) {
          touch(plantedTrees);
          plantedTrees = sown.trees.map((w: PlantedTree): Tree => {
            const h = (salt: number) => hash(Math.round(w.u * 97), Math.round(w.v * 89), 0, salt);
            const greener = h(1) < 0.5, how = 0.2 * h(2), b = bandOf(Math.round(w.u), Math.round(w.v));
            return {
              kind: w.kind, u: w.u, v: w.v, z: w.z, turn: w.turn, size: w.size, lag: (h(3) - 0.5) * 0.04,
              tint: greener ? [1 + how * 0.3, 1 + how * 0.15, 1 - how * 0.5] : [1 - how * 0.5, 1 - how * 0.35, 1 - how * 0.45],
              char: 0, band: b, shade: shadeBand(S.sheet, w.kind, w.turn, w.size, w.u, w.v, b),
            };
          });
          touch(plantedTrees);
          plantedSeen = sown.rev; changed = true;
        }
        if (changed) {
          // (Only the parts a changed tree is or was in: every one of them was listed and sorted again for one.)
          for (const p of dirty) parts.delete(p);
          const put = (p: number, tr: Tree) => { if (!dirty.has(p)) return; let l = parts.get(p); if (!l) parts.set(p, (l = [])); l.push(tr); };
          for (const c of cells.values()) for (const tr of c.trees) { put(tr.band * 2 + BODY, tr); put(tr.shade * 2 + SHADE, tr); }
          for (const tr of plantedTrees) { put(tr.band * 2 + BODY, tr); put(tr.shade * 2 + SHADE, tr); }
          for (const p of dirty) parts.get(p)?.sort((q, r) => q.u + q.v - (r.u + r.v));
        }
      }

      }
      // THE YEAR: every part whose first turn is done — all of them if the year went back.
      if (t < lastT - 1e-6) for (const p of meshes.keys()) dirty.add(p);
      lastT = t;
      for (const [p, m] of meshes) if (t >= m.next) dirty.add(p);
      // NOT ALL IN ONE FRAME, where frames are drawn: a part is a whole band's trees, and a stretch of ground raised
      // moves a tree in fifty bands — every tree of each written again, eight milliseconds in the frame of the edit.
      // Those owed are written a few a frame; a tree stands where it stood a frame or two longer.
      for (const p of dirty) owed.add(p);
      dirty.clear();
      // (All of them owed, or none written yet — a map's first trees, the year turned back: at once, as ever.)
      const until = performance.now() + (spreading && meshes.size > 0 && owed.size < meshes.size * 0.8 ? WRITE_MS : Infinity);
      for (const p of owed) { write(S, p, t); owed.delete(p); if (performance.now() >= until) break; }
    },
    destroy() {
      for (const p of [...meshes.keys()]) drop(p);
      cells.clear(); parts.clear(); key = ""; vegSeen = -1; groundOf = null; seenOf = null;
    },
  };
}

// ─── THE SHADER ──────────────────────────────────────────────────────────────

let program: { gpu: GpuProgram; gl: GlProgram } | null = null;
function treeShader(S: Sheet, uniforms: UniformGroup): Shader {
  program ??= {
    gpu: GpuProgram.from({
      vertex: { source: WGSL, entryPoint: "mainVertex" }, fragment: { source: WGSL, entryPoint: "mainFragment" }, name: "trees",
      // Written out, not left to Pixi, which would show textures to the fragment stage only: the leaves' ramp is
      // read a vertex at a time. @see ground-mesh.ts groundShader
      layout: [{ globalUniforms: 0 }, { localUniforms: 0 }, { trees: 0, uPage0: 1, uPage1: 2, uSampler: 3, uRamp: 4, uPage2: 5, uPage3: 6 }],
      gpuLayout: [
        [{ binding: 0, visibility: 3, buffer: { type: "uniform" } }],
        [{ binding: 0, visibility: 3, buffer: { type: "uniform" } }],
        [
          { binding: 0, visibility: 3, buffer: { type: "uniform" } },
          { binding: 1, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 2, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 3, visibility: 2, sampler: { type: "filtering" } },
          { binding: 4, visibility: 3, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 5, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 6, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
        ],
      ],
    }),
    gl: GlProgram.from({ vertex: GLSL_VERTEX, fragment: GLSL_FRAGMENT, name: "trees" }),
  };
  // (A page the sheet has not: the first again, never read.)
  const p = (k: number) => S.pages[k] ?? S.pages[0];
  return syncOnce(new Shader({ gpuProgram: program.gpu, glProgram: program.gl, resources: { trees: uniforms, uPage0: p(0), uPage1: p(1), uSampler: p(0).style, uRamp: S.ramp, uPage2: p(2), uPage3: p(3) } }));
}

/*
 * The same in both languages. A corner of the quad (aCorner), and the tree, once for all four: its foot, texels to
 * px and how burnt (iFoot); its box in texels about the foot (iBox); each look's texel at the foot (iOrg: A then B;
 * iOrgC, with C's page and step); each look's box (iRectA, iRectB, iRectC); each look's page and the step from its
 * leaves to the rest (iPage); the turn's start and end, the kind's row in the ramp and the tree's lag (iTurn); and
 * the tree's own tint (iTint).
 */
const WGSL = /* wgsl */ `
struct GlobalUniforms { uProjectionMatrix: mat3x3<f32>, uWorldTransformMatrix: mat3x3<f32>, uWorldColorAlpha: vec4<f32>, uResolution: vec2<f32> };
@group(0) @binding(0) var<uniform> globalUniforms : GlobalUniforms;
struct LocalUniforms { uTransformMatrix: mat3x3<f32>, uColor: vec4<f32>, uRound: f32 };
@group(1) @binding(0) var<uniform> localUniforms : LocalUniforms;
struct Trees { uYear: vec4<f32>, uPages: vec4<f32>, uPages2: vec4<f32> };
@group(2) @binding(0) var<uniform> trees : Trees;
@group(2) @binding(1) var uPage0 : texture_2d<f32>;
@group(2) @binding(2) var uPage1 : texture_2d<f32>;
@group(2) @binding(5) var uPage2 : texture_2d<f32>;
@group(2) @binding(6) var uPage3 : texture_2d<f32>;
@group(2) @binding(3) var uSampler : sampler;
@group(2) @binding(4) var uRamp : texture_2d<f32>;

struct VSOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) vUv: vec4<f32>,
  @location(1) vRectA: vec4<f32>,
  @location(2) vRectB: vec4<f32>,
  @location(3) vPage: vec4<f32>,
  @location(4) vLocal: vec2<f32>,
  @location(5) vBlend: f32,
  @location(6) vLeaf: vec3<f32>,
  @location(7) vTint: vec4<f32>,
  @location(8) vUvC: vec2<f32>,
  @location(9) vRectC: vec4<f32>,
  @location(10) vPageC: vec2<f32>,
};

fn hash(p: vec2<i32>) -> f32 {
  var h = bitcast<u32>(p.x) * 1664525u + bitcast<u32>(p.y) * 1013904223u;
  h = h ^ (h >> 16u); h = h * 0x7feb352du; h = h ^ (h >> 15u); h = h * 0x846ca68bu; h = h ^ (h >> 16u);
  return f32(h) / 4294967295.0;
}
fn vnoise(p: vec2<f32>) -> f32 {
  let i = vec2<i32>(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2<i32>(1, 0)), u.x), mix(hash(i + vec2<i32>(0, 1)), hash(i + vec2<i32>(1, 1)), u.x), u.y);
}
fn rampAt(row: i32, y: f32) -> vec3<f32> {
  let q = fract(y) * ${RAMP}.0; let i = i32(floor(q)) % ${RAMP}; let j = (i + 1) % ${RAMP};
  return mix(textureLoad(uRamp, vec2<i32>(i, row), 0).rgb, textureLoad(uRamp, vec2<i32>(j, row), 0).rgb, fract(q));
}

@vertex
fn mainVertex(@location(0) aCorner: vec2<f32>, @location(1) iFoot: vec4<f32>, @location(2) iBox: vec4<f32>, @location(3) iOrg: vec4<f32>,
  @location(4) iRectA: vec4<f32>, @location(5) iRectB: vec4<f32>, @location(6) iPage: vec4<f32>, @location(7) iTurn: vec4<f32>,
  @location(8) iOrgC: vec4<f32>, @location(9) iRectC: vec4<f32>, @location(10) iTint: vec4<f32>) -> VSOutput {
  let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
  // Where on the tree this corner is, texels about its foot.
  let local = mix(iBox.xy, iBox.zw, aCorner);
  let p = iFoot.xy + local * iFoot.z;
  var out: VSOutput;
  out.position = vec4<f32>((mvp * vec3<f32>(p, 1.0)).xy, 0.0, 1.0);
  out.vUv = iOrg + local.xyxy; out.vRectA = iRectA; out.vRectB = iRectB; out.vPage = iPage; out.vLocal = local;
  out.vBlend = clamp((trees.uYear.x - iTurn.x) / max(iTurn.y - iTurn.x, 1e-5), 0.0, 1.0);
  out.vLeaf = rampAt(i32(iTurn.z + 0.5), trees.uYear.x + iTurn.w) * iTint.rgb;
  out.vTint = localUniforms.uColor * globalUniforms.uWorldColorAlpha;
  out.vUvC = iOrgC.xy + local; out.vRectC = iRectC; out.vPageC = iOrgC.zw;
  // (Burnt: blackened. @see vegetation/wildfire)
  out.vTint = vec4<f32>(out.vTint.rgb * (1.0 - 0.78 * iFoot.w), out.vTint.a);
  return out;
}

fn pageAt(page: f32, uv: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>) -> vec4<f32> {
  if (page > 2.5) { return textureSampleGrad(uPage3, uSampler, uv / trees.uPages2.zw, dx / trees.uPages2.zw, dy / trees.uPages2.zw); }
  if (page > 1.5) { return textureSampleGrad(uPage2, uSampler, uv / trees.uPages2.xy, dx / trees.uPages2.xy, dy / trees.uPages2.xy); }
  if (page > 0.5) { return textureSampleGrad(uPage1, uSampler, uv / trees.uPages.zw, dx / trees.uPages.zw, dy / trees.uPages.zw); }
  return textureSampleGrad(uPage0, uSampler, uv / trees.uPages.xy, dx / trees.uPages.xy, dy / trees.uPages.xy);
}
fn inside(uv: vec2<f32>, r: vec4<f32>) -> bool { return uv.x >= r.x && uv.y >= r.y && uv.x <= r.z && uv.y <= r.w; }

@fragment
fn mainFragment(@location(0) vUv: vec4<f32>, @location(1) vRectA: vec4<f32>, @location(2) vRectB: vec4<f32>, @location(3) vPage: vec4<f32>,
  @location(4) vLocal: vec2<f32>, @location(5) vBlend: f32, @location(6) vLeaf: vec3<f32>, @location(7) vTint: vec4<f32>,
  @location(8) vUvC: vec2<f32>, @location(9) vRectC: vec4<f32>, @location(10) vPageC: vec2<f32>) -> @location(0) vec4<f32> {
  let dx = dpdx(vUv.xy); let dy = dpdy(vUv.xy);
  // THE TURN, clump by clump: a broad noise and a little of a fine one, each point of the tree its own moment in it.
  let n = vnoise(vLocal / 7.0) * 0.82 + hash(vec2<i32>(floor(vLocal / 4.0))) * 0.18;
  let b = n < vBlend * 1.02 - 0.01;
  // SNOW as the weather lays it, clump by clump, the other way through the same noise. @see world/weather
  let snowy = (1.0 - n) < trees.uYear.w * 1.02 - 0.01;
  let uv = select(select(vUv.xy, vUv.zw, b), vUvC, snowy);
  let rect = select(select(vRectA, vRectB, b), vRectC, snowy);
  if (!inside(uv, rect)) { discard; }
  let page = select(select(vPage.x, vPage.y, b), vPageC.x, snowy); let off = select(select(vPage.z, vPage.w, b), vPageC.y, snowy);
  let leaf = pageAt(page, uv, dx, dy);
  let rest = pageAt(page, uv + vec2<f32>(off, 0.0), dx, dy);
  let col = rest + vec4<f32>(leaf.rgb * vLeaf, leaf.a) * (1.0 - rest.a);
  if (col.a < 0.004) { discard; }
  return col * vTint;
}
`;

const GLSL_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec2 aCorner; in vec4 iFoot; in vec4 iBox; in vec4 iOrg; in vec4 iRectA; in vec4 iRectB; in vec4 iPage; in vec4 iTurn;
in vec4 iOrgC; in vec4 iRectC; in vec4 iTint;
out vec4 vUv; out vec4 vRectA; out vec4 vRectB; out vec4 vPage; out vec2 vLocal; out float vBlend; out vec3 vLeaf; out vec4 vTint;
out vec2 vUvC; out vec4 vRectC; out vec2 vPageC;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform vec4 uWorldColorAlpha; uniform vec2 uResolution;
uniform mat3 uTransformMatrix; uniform vec4 uColor;
uniform vec4 uYear; uniform vec4 uPages; uniform vec4 uPages2;
uniform sampler2D uRamp;
vec3 rampAt(int row, float y) {
  float q = fract(y) * ${RAMP}.0; int i = int(floor(q)) % ${RAMP}; int j = (i + 1) % ${RAMP};
  return mix(texelFetch(uRamp, ivec2(i, row), 0).rgb, texelFetch(uRamp, ivec2(j, row), 0).rgb, fract(q));
}
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec2 local = mix(iBox.xy, iBox.zw, aCorner);
  vec2 p = iFoot.xy + local * iFoot.z;
  gl_Position = vec4((mvp * vec3(p, 1.0)).xy, 0.0, 1.0);
  vUv = iOrg + local.xyxy; vRectA = iRectA; vRectB = iRectB; vPage = iPage; vLocal = local;
  vBlend = clamp((uYear.x - iTurn.x) / max(iTurn.y - iTurn.x, 1e-5), 0.0, 1.0);
  vLeaf = rampAt(int(iTurn.z + 0.5), uYear.x + iTurn.w) * iTint.rgb;
  vTint = uColor * uWorldColorAlpha;
  vUvC = iOrgC.xy + local; vRectC = iRectC; vPageC = iOrgC.zw;
  vTint = vec4(vTint.rgb * (1.0 - 0.78 * iFoot.w), vTint.a);
}
`;

const GLSL_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec4 vUv; in vec4 vRectA; in vec4 vRectB; in vec4 vPage; in vec2 vLocal; in float vBlend; in vec3 vLeaf; in vec4 vTint;
in vec2 vUvC; in vec4 vRectC; in vec2 vPageC;
out vec4 finalColor;
uniform vec4 uYear; uniform vec4 uPages; uniform vec4 uPages2;
uniform sampler2D uPage0; uniform sampler2D uPage1; uniform sampler2D uPage2; uniform sampler2D uPage3;
float hash(ivec2 p) {
  uint h = uint(p.x) * 1664525u + uint(p.y) * 1013904223u;
  h = h ^ (h >> 16u); h = h * 0x7feb352du; h = h ^ (h >> 15u); h = h * 0x846ca68bu; h = h ^ (h >> 16u);
  return float(h) / 4294967295.0;
}
float vnoise(vec2 p) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + ivec2(1, 0)), u.x), mix(hash(i + ivec2(0, 1)), hash(i + ivec2(1, 1)), u.x), u.y);
}
vec4 pageAt(float page, vec2 uv, vec2 dx, vec2 dy) {
  if (page > 2.5) return textureGrad(uPage3, uv / uPages2.zw, dx / uPages2.zw, dy / uPages2.zw);
  if (page > 1.5) return textureGrad(uPage2, uv / uPages2.xy, dx / uPages2.xy, dy / uPages2.xy);
  if (page > 0.5) return textureGrad(uPage1, uv / uPages.zw, dx / uPages.zw, dy / uPages.zw);
  return textureGrad(uPage0, uv / uPages.xy, dx / uPages.xy, dy / uPages.xy);
}
bool inside(vec2 uv, vec4 r) { return uv.x >= r.x && uv.y >= r.y && uv.x <= r.z && uv.y <= r.w; }
void main() {
  vec2 dx = dFdx(vUv.xy), dy = dFdy(vUv.xy);
  float n = vnoise(vLocal / 7.0) * 0.82 + hash(ivec2(floor(vLocal / 4.0))) * 0.18;
  bool b = n < vBlend * 1.02 - 0.01;
  bool snowy = (1.0 - n) < uYear.w * 1.02 - 0.01;
  vec2 uv = snowy ? vUvC : b ? vUv.zw : vUv.xy;
  vec4 rect = snowy ? vRectC : b ? vRectB : vRectA;
  if (!inside(uv, rect)) discard;
  float page = snowy ? vPageC.x : b ? vPage.y : vPage.x; float off = snowy ? vPageC.y : b ? vPage.w : vPage.z;
  vec4 leaf = pageAt(page, uv, dx, dy);
  vec4 rest = pageAt(page, uv + vec2(off, 0.0), dx, dy);
  vec4 col = rest + vec4(leaf.rgb * vLeaf, leaf.a) * (1.0 - rest.a);
  if (col.a < 0.004) discard;
  finalColor = col * vTint;
}
`;
