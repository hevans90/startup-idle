/**
 * World v2 — THE GROUND, SHADED: grass, dirt and sand drawn by a shader on a
 * mesh per band, in place of the sheet's tiles.
 *
 * ONE MESH A BAND, in the band's own static tier, so the painter's order is
 * the sprites' was: a hill in front still hides what is behind it. Each cell
 * the mesh draws is a top at its height and a wall down each face toward the
 * camera that stands over its neighbour — the two faces that can show, +x
 * down-right and +y down-left. A cell's walls hang below it into the bands in
 * front, which draw after, so a band's quads never need sorting among
 * themselves.
 *
 * THE LOOK IS WORKED OUT PER PIXEL, from where the pixel is on the ground. A
 * cell data texture holds each cell's material and height; the shader reads
 * the cells round a pixel and lets their materials reach into one another by
 * noise, so a border is ragged and no two fields are alike. Every pixel is a
 * function of its place in the world, so nothing has an edge to meet: no
 * bleed, no seams, no inner twins for the mip levels. Detail fades in with the
 * zoom, by how much ground a pixel covers.
 *
 * It draws every cell with ground on it but the pit under a building that
 * clears it. @see groundDraws
 */
import { oncePerRender, syncOnce } from "./frame-uniforms";
import { BufferImageSource, Buffer, BufferUsage, Geometry, GlProgram, GpuProgram, Mesh, Shader, TextureSource, UniformGroup } from "pixi.js";

import { HEIGHT_UNIT, HH, HW, bandOf } from "../iso";
import { RAMP, VOID, idx, inBounds, rampDir, rampRise, structureOf, type Grid } from "../grid";
import { structureDef } from "../structures/def";
import { BAND_CHUNK, type BandLayer } from "./bands";
import type { Ranged } from "./mesh-range";
import { terrainName } from "../terrain-names";
import { updateRows, updateRun } from "./gpu-part";
import { built, cornerShift, cornerZ, cornersRev, cornersSince, drawnCentre, drawnCorner, drawnFlat, drawnHeight, pinned, shelfOf, smoothAt, withCorners } from "./drawn";
import { ROCK_H, ROCK_W, rockPicture } from "./rock-texture";
import { groundMode } from "./ground-mode";
import { SHADOW_DEPTH_SRC, SHADOW_RUN, SHADOW_RUN_SRC, SHADOW_TINT_SRC, SUN_SRC, SUN_X, SUN_Y, sunRev } from "../light";
import type { CastBox } from "./casters";
import { canopyOf, heathAt } from "./forest";
import { COVER, vegAt } from "../vegetation/fields";

export { cornerZ };

/** What the shader draws a material as. 0 is nothing it knows. */
export const GROUND = { none: 0, grass: 1, dirt: 2, sand: 3 } as const;

/** What the shader draws each material as. Woods are grass under trees. @see terrainName */
const CLASS_OF: Record<string, number> = {
  grass: GROUND.grass, dirt: GROUND.dirt, sand: GROUND.sand,
  wood1: GROUND.grass, wood2: GROUND.grass, wood3: GROUND.grass,
};
const classOf = (name: string | null | undefined) => (name ? CLASS_OF[terrainName(name) ?? ""] ?? GROUND.none : GROUND.none);

export type Palette = readonly (string | null)[];

/** What a cell's material is to the shader, drawn by it or not: its neighbours blend toward it either way. */
export const groundClassOf = (palette: Palette, mat: number): number =>
  mat === VOID ? GROUND.none : classOf(palette[mat]);

/** Whether a `clearsTerrain` structure stands on this cell. */
const hidden = (grid: Grid, x: number, y: number) => {
  const s = structureOf(grid, x, y);
  return s ? structureDef(s.def)?.clearsTerrain === true : false;
};

/** Whether the mesh draws this cell, top and walls. */
export function groundDraws(grid: Grid, palette: Palette, x: number, y: number): boolean {
  if (!inBounds(grid, x, y)) return false;
  const i = idx(grid, x, y);
  return grid.terrain[i] !== VOID && !!classOf(palette[grid.terrain[i]]) && !hidden(grid, x, y);
}

const bases = new WeakMap<Grid, { rev: number; base: number }>();
/** How thick the map may be drawn at its edge, half steps: a deep river's bed may hang below that. */
const EDGE_THICK = 24;
/**
 * THE MAP'S UNDERSIDE AT ITS EDGE, half steps: one level every wall on the edge goes down to, so the cut through
 * the map has one bottom line and not a step at every change of ground — a little under the lowest ground on the
 * edge, but no more than `EDGE_THICK` under the highest.
 */
export function edgeBase(grid: Grid): number {
  const got = bases.get(grid);
  if (got && got.rev === grid.rev) return got.base;
  let lo = Infinity, hi = -Infinity;
  const see = (x: number, y: number) => { const i = idx(grid, x, y); if (grid.terrain[i] !== VOID) { lo = Math.min(lo, grid.height[i]); hi = Math.max(hi, grid.height[i]); } };
  for (let x = 0; x < grid.w; x++) { see(x, 0); see(x, grid.h - 1); }
  for (let y = 0; y < grid.h; y++) { see(0, y); see(grid.w - 1, y); }
  const base = lo === Infinity ? 0 : Math.max(lo - 3, hi - EDGE_THICK);
  bases.set(grid, { rev: grid.rev, base });
  return base;
}

/**
 * How far down a cell's face shows at one of its corners: to the DRAWN surface
 * of the neighbour `(nx, ny)` in front, at that neighbour's own corner `(u, v)`.
 * Off the map, down to the map's one underside (@see edgeBase); over a void,
 * at least one step below the cell's foot. Never above the top `z`.
 */
export function wallFoot(grid: Grid, x: number, y: number, nx: number, ny: number, u = 0, v = 0, z = grid.height[idx(grid, x, y)]): number {
  const h = grid.height[idx(grid, x, y)];
  if (!inBounds(grid, nx, ny)) return Math.min(edgeBase(grid), h - 2, z);
  const j = idx(grid, nx, ny);
  if (grid.terrain[j] === VOID) return Math.min(grid.height[j], h - 2, z);
  return Math.min(drawnCorner(grid, nx, ny, u, v), z);
}

/**
 * The light on a ramp's top, as a fraction brighter. The light comes from the
 * screen's left, as on the walls: a slope facing up-left (rising toward +x,
 * S) or down-left (rising toward −y, E) catches it; the other two are in shade.
 */
export function slopeLight(packed: number): number {
  const rise = rampRise(packed);
  if (!rise) return 0;
  const d = rampDir(packed);
  return (d === RAMP.S || d === RAMP.E ? 0.05 : -0.06) * rise;
}

/** Which way the light comes from along the ground, as the shader has it (`SUN`), and how much a half step a tile of slope toward it brightens. */
const SLOPE_LIT = 0.23;
const litOf = (gx: number, gy: number) => Math.max(-0.42, Math.min(0.3, -(gx * SUN_X + gy * SUN_Y) * SLOPE_LIT));
/**
 * The light on a free cell's drawn top at its corner `(u, v)`: from the fall of its own two edges there, and of the
 * edges that carry on from them in the cells it joins — so the cells round a corner say the same, and no facet shows.
 * And how steep it is there, half steps a tile.
 */
function cornerLight(grid: Grid, palette: Palette, x: number, y: number, u: number, v: number): [number, number] {
  const at = drawnCorner(grid, x, y, u, v);
  let gx = drawnCorner(grid, x, y, 1, v) - drawnCorner(grid, x, y, 0, v), gy = drawnCorner(grid, x, y, u, 1) - drawnCorner(grid, x, y, u, 0);
  const nx = u ? x + 1 : x - 1, ny = v ? y + 1 : y - 1;
  if (groundDraws(grid, palette, nx, y) && drawnCorner(grid, nx, y, 1 - u, v) === at) gx = (gx + drawnCorner(grid, nx, y, 1, v) - drawnCorner(grid, nx, y, 0, v)) / 2;
  if (groundDraws(grid, palette, x, ny) && drawnCorner(grid, x, ny, u, 1 - v) === at) gy = (gy + drawnCorner(grid, x, ny, u, 1) - drawnCorner(grid, x, ny, u, 0)) / 2;
  return [litOf(gx, gy), Math.hypot(gx, gy)];
}

/** How far blade tips can stand over a back edge, in screen-shaped units (a cell's diamond is 2 across). */
const FRINGE = 0.05;

/** Whether this cell's grass can stand over what is behind it: level grass, bare. */
function fringes(grid: Grid, palette: Palette, x: number, y: number): boolean {
  const i = idx(grid, x, y);
  return groundClassOf(palette, grid.terrain[i]) === GROUND.grass && !rampRise(grid.ramp[i])
    && !grid.paved[i] && !structureOf(grid, x, y) && drawnFlat(grid, x, y);
}

/**
 * Whether the cell behind a back edge is something grass stands in front of:
 * a road or pavement, a structure, ground the mesh doesn't draw, or ground at
 * another height. Not more of the same level ground, whose own top already
 * draws the blades leaning into it.
 */
function fringeBehind(grid: Grid, palette: Palette, nx: number, ny: number, z: number): boolean {
  if (!inBounds(grid, nx, ny)) return false;
  const j = idx(grid, nx, ny);
  return !!grid.paved[j] || !!structureOf(grid, nx, ny) || !groundDraws(grid, palette, nx, ny)
    || !!rampRise(grid.ramp[j]) || grid.height[j] !== z;
}

// ─── THE MESH ────────────────────────────────────────────────────────────────

/**
 * Floats a vertex: world x, y; ground u, v (cells); kind (0 top, 1 face +x,
 * 2 face +y, 3 fringe); then for a top its slope's light, for a face its depth
 * below the top in half steps, for a fringe its height. A fringe's ground is
 * its cell's corner (x, y), the same at every vertex.
 */
const WORDS = 7;
const STRIDE = WORDS * 4;
/** The numbers of a quad's four corners. */
const QUAD = WORDS * 4;
/**
 * A band's room in its chunk's buffer, quads: what it has, rounded up — so a wall more or less after an edit leaves
 * the bands after it where they were, and only what changed is sent. The room past a band's own quads is quads at
 * a point, which draw nothing. @see layBand
 */
const ROOM = 16;
const roomFor = (quads: number) => Math.ceil(Math.max(1, quads) / ROOM) * ROOM;
const quadIndices = (quads: number) => {
  const ix = new Uint32Array(quads * 6);
  for (let q = 0, o = 0, k = 0; q < quads; q++, o += 4) { ix[k++] = o; ix[k++] = o + 1; ix[k++] = o + 2; ix[k++] = o; ix[k++] = o + 2; ix[k++] = o + 3; }
  return ix;
};

export type GroundMesh = {
  /** A texel a cell: class, height + 128, flags (1 drawn, ramp direction × 2, rise in half steps × 16), 255. */
  cells: Uint8Array;
  source: BufferImageSource;
  /** The drawn surface, two texels a cell. @see surfaceOf */
  edges: Float32Array;
  grid: Grid;
  /** The drawn ground's height at the middle of every quarter of a tile, half steps; and the shadow the ground throws there, 0–255. @see bakeShade */
  heights: Float32Array;
  shade: Uint8Array;
  /** What stands on the ground at each quarter of a tile, half steps over it: what is built, for the shadow it throws. @see castGround */
  casts: Float32Array;
  /** The highest thing — ground or built — on each tile or any tile beside it, half steps: what a ray toward the sun asks before it looks at a tile a quarter at a time. @see shadeOf */
  tops: Float32Array;
  /** What each structure last threw its shadow with, and the quarter-tiles it stood over; and the tallest of them, rounded up. */
  cast: Map<number, { key: string; box: [number, number, number, number] }>;
  castTop: number;
  /** Counts up whenever the shade is worked out again. @see road-shade */
  shadeRev: number;
  /** The height the shade was last baked under: when the map's highest ground moves, all of it is baked again. */
  shadeTop: number;
  shadeSource: BufferImageSource;
  /** The grass's own green, field by field. @see bakeTint */
  tintSource: TextureSource;
  /** The tiles whose heights are out of date, as a box (x0 > x1: none). */
  stale: [number, number, number, number];
  /** The cells told they changed since the bands were last made (x0, y0, x1, y1; none while x0 > x1). @see flushGround */
  touched: [number, number, number, number];
  /** The cells told they changed since the bands were last made: gone over then, each once. @see markGround */
  marks: Set<number>;
  /** The rows of `heights` and `casts` (first and last) that have moved since they were last taken; `null` till then: all. @see takeMovedRows */
  movedRows: [number, number] | null;
  /** Counts each time rows of the heights or casts moved, and the last of them: for any reader that keeps a copy. @see rowsMovedSince */
  rowCount: number;
  rowLog: { at: number; y0: number; y1: number }[];
  /** Whether a big stretch of shade may be owed and paid over the frames that follow (the scene's ground), and what is owed: each stretch (quarter tiles) and the row it has been paid to. @see reshade, shadeOwedStep */
  owes: boolean;
  owed: { box: [number, number, number, number]; row: number }[];
  /** The count of the surface's readings when the heights were last gone over. @see drawn cornersSince */
  readAt: number;
  /** A band's bare cells' quads as last made, by the cell's x: kept so that a band made again for an edit works out only the cells within reach of it. @see bandQuads */
  quadCache: Map<number, Map<number, Float32Array>>;
  edgeSource: BufferImageSource;
  uniforms: UniformGroup;
  /** How the ground's own shader takes its colour: worked out, or read from the still view's copy. @see ground-cache.ts */
  cacheU: UniformGroup;
  /** A texel of nothing, where the copy's textures go before there is a copy. Its own: nobody else can take it away. */
  blank: BufferImageSource;
  /** The one shader every band's mesh draws with. */
  shader: Shader;
  /** Counts up whenever what the ground would draw changes: a texel, a uniform, a band's quads. @see ground-cache.ts */
  rev: number;
  /**
   * Counts up when the year or the weather moves the ground's look by a step too small to see — a 128th of a
   * season, a 64th of the wet: the still view's copy is made again for these too, but not at every one. @see ground-cache.ts
   */
  drift: number;
  /** Called when this is destroyed, by whatever hung something on it. */
  gone: (() => void)[];
  meshes: Mesh<Geometry, Shader>[];
  /**
   * A CHUNK OF BANDS’ QUADS IN ONE BUFFER, band after band: each band's mesh draws its own stretch of them
   * (@see mesh-range), and `wide[c]` draws the lot — shown in the bands' place far out, where a band is under a
   * point of the screen and two thousand of them were two thousand calls. `caps` is the quads each band has room
   * for. @see layBand, setGroundFar
   */
  chunks: { vb: Buffer; caps: number[] }[];
  /** The index every chunk draws by, and how many quads it is long. @see indexFor */
  index: Buffer;
  indexQuads: number;
  wide: Mesh<Geometry, Shader>[];
  /** Every mesh that may draw: the bands', then the chunks'. */
  drawn: Mesh<Geometry, Shader>[];
  far: boolean;
  /** Bands whose quads are out of date. */
  dirty: Set<number>;
  scale: number;
  w: number;
  h: number;
};

/** How finely a tile of the continuous surface is meshed, a side: the grid the water's solver works on. */
const FINE = 4;
const lattice = new Float64Array((FINE + 3) * (FINE + 3));
/**
 * A TILE OF THE CONTINUOUS SURFACE (@see drawn.ts smoothAt): `FINE` by `FINE` quads over it, each vertex at the
 * surface's own height there, lit by its fall toward the sun and saying how steep it is — both from the surface
 * either side of it, so neither turns at a quad's edge or a tile's. One quad where it is all level. No wall but at
 * the map's edge or over a void: bare ground meets what is beside it of itself.
 */
/** A drop smaller than this, half steps, is no face. */
const GAP = 0.01;
/** A built tile's own height at `(u, v)` on it: level, or a ramp's plane. */
const edgeZ = (grid: Grid, x: number, y: number, u: number, v: number): number =>
  (drawnCorner(grid, x, y, 0, 0) * (1 - u) + drawnCorner(grid, x, y, 1, 0) * u) * (1 - v) + (drawnCorner(grid, x, y, 0, 1) * (1 - u) + drawnCorner(grid, x, y, 1, 1) * u) * v;
/**
 * RELIEF: how much a point of the land lies in a hollow (over 0) or stands on a ridge (under), half steps — the
 * land a tile and a half round it taken together, less its own height. A hollow and the foot of a slope are
 * darker, a crest a little lighter: with the light on a slope it is what makes a hill read as one.
 */
const RELIEF_REACH = 2;
function hollowAt(grid: Grid, cx: number, cy: number): number {
  // (From the cells' own heights — the four round the corner against those `RELIEF_REACH` cells off each way — and
  // not from the smoothed surface: an edit then moves it no further than the bands the edit makes again. @see markGround)
  const h = (x: number, y: number) => grid.height[idx(grid, Math.max(0, Math.min(grid.w - 1, x)), Math.max(0, Math.min(grid.h - 1, y)))];
  const R = RELIEF_REACH;
  const own = (h(cx - 1, cy - 1) + h(cx, cy - 1) + h(cx - 1, cy) + h(cx, cy)) / 4;
  const round = (h(cx + R - 1, cy - 1) + h(cx + R - 1, cy) + h(cx - R, cy - 1) + h(cx - R, cy) + h(cx - 1, cy + R - 1) + h(cx, cy + R - 1) + h(cx - 1, cy - R) + h(cx, cy - R)) / 8;
  return round - own;
}
/** The light a hollow takes away, or a ridge adds. */
const reliefLight = (hollow: number) => (hollow > 0 ? -Math.min(0.2, hollow * 0.06) : Math.min(0.07, -hollow * 0.035));
/** A top's light, kept where a top's can be told from a wall's kind. @see groundColour */
const topLight = (v: number) => Math.max(-0.46, Math.min(0.42, v));

function smoothCell(grid: Grid, x: number, y: number, at: (gu: number, gv: number, z: number, kind: number, depth: number, steep?: number) => void) {
  const N = FINE + 3, L = lattice, q = 1 / FINE;
  let flat = true;
  for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
    const z = L[b * N + a] = smoothAt(grid, x + (a - 1) * q, y + (b - 1) * q);
    if (z !== L[0]) flat = false;
  }
  const zAt = (a: number, b: number) => L[(b + 1) * N + a + 1];
  // (The hollows and ridges at its four corners, and between them across it.)
  const h00 = reliefLight(hollowAt(grid, x, y)), h10 = reliefLight(hollowAt(grid, x + 1, y)), h01 = reliefLight(hollowAt(grid, x, y + 1)), h11 = reliefLight(hollowAt(grid, x + 1, y + 1));
  const relief = (a: number, b: number) => { const fa = a * q, fb = b * q; return (h00 * (1 - fa) + h10 * fa) * (1 - fb) + (h01 * (1 - fa) + h11 * fa) * fb; };
  if (flat) { const z = zAt(0, 0); at(x, y, z, topLight(h00), z); at(x + 1, y, z, topLight(h10), z); at(x + 1, y + 1, z, topLight(h11), z); at(x, y + 1, z, topLight(h01), z); }
  else {
    const put = (a: number, b: number) => {
      // The fall across this vertex, half steps a tile, from the surface a quad's width either side.
      const gx = (zAt(a + 1, b) - zAt(a - 1, b)) / (2 * q), gy = (zAt(a, b + 1) - zAt(a, b - 1)) / (2 * q), z = zAt(a, b);
      at(x + a * q, y + b * q, z, topLight(litOf(gx, gy) + relief(a, b)), z, Math.hypot(gx, gy));
    };
    // (A quad turned away from the eye is not sent: on one continuous surface what faces away is behind what
    // faces toward, always — and it was being shaded a pixel at a time only to be drawn over.)
    const sy = (a: number, b: number) => (a + b) * q * HH - zAt(a, b) * HEIGHT_UNIT, sx = (a: number, b: number) => (a - b) * q * HW;
    for (let b = 0; b < FINE; b++) for (let a = 0; a < FINE; a++) {
      const ax = sx(a + 1, b + 1) - sx(a, b), ay = sy(a + 1, b + 1) - sy(a, b), bx = sx(a, b + 1) - sx(a + 1, b), by = sy(a, b + 1) - sy(a + 1, b);
      if (ax * by - ay * bx <= 0) continue;
      // CUT IN TWO ALONG THE DIAGONAL THAT IS NEARER LEVEL. A quad is two triangles, and cut always the one way a
      // crest or a foot that ran the other way was folded across every quad it passed through: a sawtooth, a tooth
      // a quarter of a tile, along every cliff that faced the eye. (A quad's first corner is an end of its cut.)
      if (Math.abs(zAt(a + 1, b) - zAt(a, b + 1)) < Math.abs(zAt(a, b) - zAt(a + 1, b + 1))) { put(a + 1, b); put(a + 1, b + 1); put(a, b + 1); put(a, b); }
      else { put(a, b); put(a + 1, b); put(a + 1, b + 1); put(a, b + 1); }
    }
  }
  // THE MAP'S EDGE, and a void: a wall down to the map's underside, a quad a stretch of the edge.
  const open = (nx: number, ny: number) => !inBounds(grid, nx, ny) || grid.terrain[idx(grid, nx, ny)] === VOID;
  const foot = (nx: number, ny: number, z: number) => Math.min(inBounds(grid, nx, ny) ? grid.height[idx(grid, nx, ny)] : edgeBase(grid), z - 2);
  // AND BUILT GROUND IN FRONT THAT IT STANDS OVER. Bare ground comes to a built tile's edge at its height — but where
  // two built tiles of different heights meet at a corner it can be at only one height, and stands over the lower
  // (a ramp's foot beside a road). A face down to that tile's edge, a quad a stretch, where there is any drop.
  const onto = (nx: number, ny: number) => inBounds(grid, nx, ny) && grid.terrain[idx(grid, nx, ny)] !== VOID && built(grid, nx, ny);
  const bx = onto(x + 1, y), by = onto(x, y + 1);
  for (let k = 0; k < FINE; k++) {
    if (bx) {
      const za = zAt(FINE, k), zb = zAt(FINE, k + 1);
      const fa = Math.min(za, edgeZ(grid, x + 1, y, 0, k * q)), fb = Math.min(zb, edgeZ(grid, x + 1, y, 0, (k + 1) * q));
      if (za - fa > GAP || zb - fb > GAP) { at(x + 1, y + k * q, za, 1, 0); at(x + 1, y + (k + 1) * q, zb, 1, 0); at(x + 1, y + (k + 1) * q, fb, 1, zb - fb); at(x + 1, y + k * q, fa, 1, za - fa); }
    }
    if (by) {
      const za = zAt(k, FINE), zb = zAt(k + 1, FINE);
      const fa = Math.min(za, edgeZ(grid, x, y + 1, k * q, 0)), fb = Math.min(zb, edgeZ(grid, x, y + 1, (k + 1) * q, 0));
      if (za - fa > GAP || zb - fb > GAP) { at(x + k * q, y + 1, za, 2, 0); at(x + (k + 1) * q, y + 1, zb, 2, 0); at(x + (k + 1) * q, y + 1, fb, 2, zb - fb); at(x + k * q, y + 1, fa, 2, za - fa); }
    }
  }
  for (let k = 0; k < FINE; k++) {
    if (open(x + 1, y)) {
      const za = zAt(FINE, k), zb = zAt(FINE, k + 1), fa = foot(x + 1, y, za), fb = foot(x + 1, y, zb);
      at(x + 1, y + k * q, za, 1, 0); at(x + 1, y + (k + 1) * q, zb, 1, 0); at(x + 1, y + (k + 1) * q, fb, 1, zb - fb); at(x + 1, y + k * q, fa, 1, za - fa);
    }
    if (open(x, y + 1)) {
      const za = zAt(k, FINE), zb = zAt(k + 1, FINE), fa = foot(x, y + 1, za), fb = foot(x, y + 1, zb);
      at(x + k * q, y + 1, za, 2, 0); at(x + (k + 1) * q, y + 1, zb, 2, 0); at(x + (k + 1) * q, y + 1, fb, 2, zb - fb); at(x + k * q, y + 1, fa, 2, za - fa);
    }
  }
}

/** The quads of one band, as vertex floats and indices. Pure: for the mesh and for tests. */
export function bandQuads(grid: Grid, palette: Palette, b: number, scale = 1, kept?: { cache: Map<number, Float32Array>; fresh: (x: number, y: number) => boolean }): { verts: Float32Array; idx: Uint32Array; quads: number } {
  const v: number[] = [], parts: Float32Array[] = [];
  // (The last word of a vertex is HOW STEEP the ground is there, half steps a tile — worked out a corner at a time
  // and carried across the face, so what the shader lays by steepness does not change at every triangle's edge.)
  const at = (gu: number, gv: number, z: number, kind: number, depth: number, steep = 0) => {
    // A ground point (cells) at height z, where cellToWorld puts cell centres at +0.5. A corner of the grid on a
    // stepped cliff is DRAWN a little off where it is, to straighten the cliff's line (@see cornerShift) — but says
    // where it IS to the shader, which finds its cell by that.
    let cx = gu - 0.5, cy = gv - 0.5;
    if (Number.isInteger(gu) && Number.isInteger(gv)) { const s = cornerShift(grid, gu, gv); cx += s[0]; cy += s[1]; }
    v.push((cx - cy) * HW * scale, ((cx + cy) * HH - z * HEIGHT_UNIT) * scale, gu, gv, kind, depth, steep);
  };
  const x0 = Math.max(0, b - (grid.h - 1)), x1 = Math.min(grid.w - 1, b);
  for (let x = x0; x <= x1; x++) {
    const y = b - x;
    if (!groundDraws(grid, palette, x, y)) continue;
    if (groundMode() === "smooth" && !built(grid, x, y)) {
      // A BAND IS MADE AGAIN FOR A FEW CELLS OF IT: the rest are as they were, and theirs are kept (`kept`) — a band
      // is the map's whole width, sixteen quads a cell, and an edit made two dozen of them again from end to end.
      const was = kept && !kept.fresh(x, y) ? kept.cache.get(x) : undefined;
      // (Kept ones laid in whole at the end, not a number at a time: a band is some forty thousand of them.)
      if (was) { if (v.length) { parts.push(new Float32Array(v)); v.length = 0; } parts.push(was); continue; }
      const from = v.length;
      smoothCell(grid, x, y, at);
      if (kept) kept.cache.set(x, Float32Array.from(v.slice(from)));
      continue;
    }
    kept?.cache.delete(x);
    // THE TOP, corners round its edge: (x, y), (x+1, y), (x+1, y+1), (x, y+1), each at its DRAWN height. A vertex of
    // a top says the light on it where a wall says its kind (under a half either way), and its height. @see drawn.ts
    const z00 = drawnCorner(grid, x, y, 0, 0), z10 = drawnCorner(grid, x, y, 1, 0);
    const z11 = drawnCorner(grid, x, y, 1, 1), z01 = drawnCorner(grid, x, y, 0, 1);
    const zm = drawnCentre(grid, x, y);
    if (pinned(grid, x, y) || (z00 === zm && z10 === zm && z11 === zm && z01 === zm)) {
      // Level, or a ramp: a plane tilted toward its high edge.
      // (A road on the continuous surface is lit by its own fall, corner to corner. @see roadCorner)
      const lit = groundMode() === "smooth" ? litOf((z10 + z11 - z00 - z01) / 2, (z01 + z11 - z00 - z10) / 2) : slopeLight(grid.ramp[idx(grid, x, y)]);
      at(x, y, z00, lit, z00); at(x + 1, y, z10, lit, z10); at(x + 1, y + 1, z11, lit, z11); at(x, y + 1, z01, lit, z01);
    } else {
      // A BANK: a fan from its middle, at the cell's own height, to its corners — four triangles, each a quad with an end doubled.
      const mx = (z10 + z11 - z00 - z01) / 2, my = (z01 + z11 - z00 - z10) / 2;
      const lm = litOf(mx, my);
      const l00 = cornerLight(grid, palette, x, y, 0, 0), l10 = cornerLight(grid, palette, x, y, 1, 0);
      const l11 = cornerLight(grid, palette, x, y, 1, 1), l01 = cornerLight(grid, palette, x, y, 0, 1);
      // (The middle is as steep as its corners are, taken together: a fan's own point is no measure of the bank.)
      const sm = Math.max(Math.hypot(mx, my), (l00[1] + l10[1] + l11[1] + l01[1]) / 4);
      const c: [number, number, number, number, number][] = [
        [x, y, z00, l00[0], l00[1]], [x + 1, y, z10, l10[0], l10[1]], [x + 1, y + 1, z11, l11[0], l11[1]], [x, y + 1, z01, l01[0], l01[1]],
      ];
      for (let k = 0; k < 4; k++) {
        const p = c[k], q = c[(k + 1) % 4];
        at(x + 0.5, y + 0.5, zm, lm, zm, sm); at(p[0], p[1], p[2], p[3], p[2], p[4]); at(q[0], q[1], q[2], q[3], q[2], q[4]); at(q[0], q[1], q[2], q[3], q[2], q[4]);
      }
    }
    // THE FACE ALONG x+1, each end down to what is in front of it there: a
    // trapezoid where either side slopes.
    // (Toward bare ground on the continuous surface the foot is that ground's own line along the edge, a stretch at
    // a time: it comes to this tile's edge all the way along but at a corner another built tile pulls it from —
    // a face ruled corner to corner would be a wedge the length of the tile.)
    const soft = groundMode() === "smooth";
    const bare = (nx: number, ny: number) => soft && inBounds(grid, nx, ny) && grid.terrain[idx(grid, nx, ny)] !== VOID && !built(grid, nx, ny);
    if (bare(x + 1, y)) {
      for (let k = 0; k < FINE; k++) {
        const ta = z10 + (z11 - z10) * k / FINE, tb = z10 + (z11 - z10) * (k + 1) / FINE;
        const pa = Math.min(ta, smoothAt(grid, x + 1, y + k / FINE)), pb = Math.min(tb, smoothAt(grid, x + 1, y + (k + 1) / FINE));
        if (ta - pa > GAP || tb - pb > GAP) { at(x + 1, y + k / FINE, ta, 1, 0); at(x + 1, y + (k + 1) / FINE, tb, 1, 0); at(x + 1, y + (k + 1) / FINE, pb, 1, tb - pb); at(x + 1, y + k / FINE, pa, 1, ta - pa); }
      }
    }
    const fa = wallFoot(grid, x, y, x + 1, y, 0, 0, z10), fb = wallFoot(grid, x, y, x + 1, y, 0, 1, z11);
    if (!bare(x + 1, y) && (fa < z10 || fb < z11)) { at(x + 1, y, z10, 1, 0); at(x + 1, y + 1, z11, 1, 0); at(x + 1, y + 1, fb, 1, z11 - fb); at(x + 1, y, fa, 1, z10 - fa); }
    // AND ALONG y+1.
    if (bare(x, y + 1)) {
      for (let k = 0; k < FINE; k++) {
        const ta = z01 + (z11 - z01) * k / FINE, tb = z01 + (z11 - z01) * (k + 1) / FINE;
        const pa = Math.min(ta, smoothAt(grid, x + k / FINE, y + 1)), pb = Math.min(tb, smoothAt(grid, x + (k + 1) / FINE, y + 1));
        if (ta - pa > GAP || tb - pb > GAP) { at(x + k / FINE, y + 1, ta, 2, 0); at(x + (k + 1) / FINE, y + 1, tb, 2, 0); at(x + (k + 1) / FINE, y + 1, pb, 2, tb - pb); at(x + k / FINE, y + 1, pa, 2, ta - pa); }
      }
    }
    const ga = wallFoot(grid, x, y, x, y + 1, 0, 0, z01), gb = wallFoot(grid, x, y, x, y + 1, 1, 0, z11);
    if (!bare(x, y + 1) && (ga < z01 || gb < z11)) { at(x, y + 1, z01, 2, 0); at(x + 1, y + 1, z11, 2, 0); at(x + 1, y + 1, gb, 2, z11 - gb); at(x, y + 1, ga, 2, z01 - ga); }
    // AT THE MAP'S EDGE A SHORE IS CUT THROUGH: over the wall, which is the bank's own profile, the water's cut
    // face — from its level down to the drawn ground along that edge, and no further along it than the ground is
    // under the water. (Elsewhere the water's own mesh draws its sides; a shelf has none. @see water-gpu.ts)
    if (shelfOf(grid, x, y) !== null) {
      const level = grid.height[idx(grid, x, y)] + grid.pool[idx(grid, x, y)];
      const cut = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
        if (az >= level && bz >= level) return;
        // The stretch of the edge under water: all of it, or from the low end to where the ground comes up through.
        let x0 = ax, y0 = ay, z0 = az, x1 = bx, y1 = by, z1 = bz;
        if (az >= level) { const t = (az - level) / (az - bz); x0 = ax + (bx - ax) * t; y0 = ay + (by - ay) * t; z0 = level; }
        if (bz >= level) { const t = (level - az) / (bz - az); x1 = ax + (bx - ax) * t; y1 = ay + (by - ay) * t; z1 = level; }
        at(x0, y0, level, 5, 0); at(x1, y1, level, 5, 0); at(x1, y1, z1, 5, level - z1); at(x0, y0, z0, 5, level - z0);
      };
      if (!inBounds(grid, x + 1, y)) cut(x + 1, y, z10, x + 1, y + 1, z11);
      if (!inBounds(grid, x, y + 1)) cut(x, y + 1, z01, x + 1, y + 1, z11);
    }
    // THE FRINGE over each back edge where something else is behind it, for
    // the tips of this cell's blades to stand over. Ground (x, y) is the cell,
    // the second word its height. @see fringeColour
    if (fringes(grid, palette, x, y)) {
      const fr = (gu: number, gv: number, lift: number) => {
        const s = cornerShift(grid, gu, gv), cx = gu + s[0] - 0.5, cy = gv + s[1] - 0.5;
        v.push((cx - cy) * HW * scale, ((cx + cy) * HH - z00 * HEIGHT_UNIT - lift * HW) * scale, x, y, 3, z00, 0);
      };
      if (fringeBehind(grid, palette, x, y - 1, z00)) { fr(x, y, 0); fr(x + 1, y, 0); fr(x + 1, y, FRINGE); fr(x, y, FRINGE); }
      if (fringeBehind(grid, palette, x - 1, y, z00)) { fr(x, y + 1, 0); fr(x, y, 0); fr(x, y, FRINGE); fr(x, y + 1, FRINGE); }
    }
  }
  // Never empty: a buffer of nothing is no buffer at all to some drivers. One quad at a point draws nothing.
  if (!v.length && !parts.length) for (let k = 0; k < 4; k++) v.push(0, 0, 0, 0, 0, 0, 0);
  let verts: Float32Array;
  if (parts.length) {
    if (v.length) parts.push(new Float32Array(v));
    let n = 0;
    for (const p of parts) n += p.length;
    verts = new Float32Array(n);
    let o = 0;
    for (const p of parts) { verts.set(p, o); o += p.length; }
  } else verts = new Float32Array(v);
  const quads = verts.length / WORDS / 4;
  const ix = new Uint32Array(quads * 6);
  for (let q = 0, o = 0, k = 0; q < quads; q++, o += 4) { ix[k++] = o; ix[k++] = o + 1; ix[k++] = o + 2; ix[k++] = o; ix[k++] = o + 2; ix[k++] = o + 3; }
  return { verts, idx: ix, quads };
}

/** Write one cell's texel. */
function writeCell(gm: GroundMesh, grid: Grid, palette: Palette, x: number, y: number) {
  const i = idx(grid, x, y), o = i * 4;
  gm.cells[o] = groundClassOf(palette, grid.terrain[i]);
  gm.cells[o + 1] = Math.max(0, Math.min(255, grid.height[i] + 128));
  // Flags: 1 drawn; the ramp's direction × 2; its rise × 16. Alpha stays
  // opaque: WebGL premultiplies on upload, and a texel of alpha 0 reads as nothing.
  // And 128 where it is PLAIN: every cell round it is the same stuff (or nothing the shader knows), so there is no
  // border within reach and the shader need not look for one — nine cells a pixel, on most of the map.
  let plain = 128;
  const own = gm.cells[o];
  for (let dy = -1; dy <= 1 && plain; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!inBounds(grid, x + dx, y + dy)) continue;
    const k = groundClassOf(palette, grid.terrain[idx(grid, x + dx, y + dy)]);
    if (k !== GROUND.none && k !== own) { plain = 0; break; }
  }
  gm.cells[o + 2] = (groundDraws(grid, palette, x, y) ? 1 : 0) | (rampDir(grid.ramp[i]) << 1) | (rampRise(grid.ramp[i]) << 4) | plain;
  gm.cells[o + 3] = 255;
  writeEdges(gm, grid, x, y, palette);
}
/**
 * THE DRAWN SURFACE AS A TEXTURE, two texels a cell, floats: its four corners (0,0), (1,0), (1,1), (0,1), half
 * steps; then its middle, what it is to water (1 a shelf, 2 sloped), the level of the standing water on it or beside it (−999 with
 * none), and 2 where it has standing water of its own. The ground's shader reads it for shadows and the beach; the water's for where the shore cuts it.
 * One a grid, made by whichever asks first. @see drawn.ts, water-gpu.ts
 */
const surfaces = new WeakMap<Grid, { data: Float32Array; source: BufferImageSource }>();
export function surfaceOf(grid: Grid): { data: Float32Array; source: BufferImageSource } {
  let s = surfaces.get(grid);
  if (!s) {
    const data = new Float32Array(grid.w * 2 * grid.h * 4).fill(-999);
    s = { data, source: new BufferImageSource({ resource: data, width: grid.w * 2, height: grid.h, format: "rgba32float", scaleMode: "nearest" }) };
    surfaces.set(grid, s);
  }
  return s;
}
/** How many cells from standing water the ground is still told its level, for the beach; and how much lower it is told it for each cell past the first, half steps. */
const BEACH_REACH = 4, BEACH_FADE = 0.35;
/**
 * How far over a cell's own lowest ground it may be told the water stands, by how many cells off the water is, half
 * steps: anything beside it; less and less from the second cell; and UNDER its ground at the last. Ground lower than
 * a pool some cells off is not under it (a hollow behind the pool's rim), and told the pool's bare level it was all
 * beach as far as the last cell told and none in the next: a ruled line along the cells' edge.
 */
const BEACH_OVER = [Infinity, Infinity, 2, 0, -3] as const;
/** The water's level a cell is told for the beach, half steps; −999 with none near. `low` is its own lowest ground. @see writeEdges */
export function beachLevel(grid: Grid, x: number, y: number, low: number): number {
  let level = -999;
  for (let dy = -BEACH_REACH; dy <= BEACH_REACH; dy++) for (let dx = -BEACH_REACH; dx <= BEACH_REACH; dx++) {
    if (!inBounds(grid, x + dx, y + dy)) continue;
    const j = idx(grid, x + dx, y + dy);
    if (grid.pool[j] <= 0) continue;
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    level = Math.max(level, Math.min(grid.height[j] + grid.pool[j] - BEACH_FADE * Math.max(0, d - 1), low + BEACH_OVER[d]));
  }
  return level;
}
function writeEdges(gm: GroundMesh, grid: Grid, x: number, y: number, palette: Palette) {
  const o = idx(grid, x, y) * 8, e = gm.edges;
  e[o] = drawnCorner(grid, x, y, 0, 0); e[o + 1] = drawnCorner(grid, x, y, 1, 0); e[o + 2] = drawnCorner(grid, x, y, 1, 1); e[o + 3] = drawnCorner(grid, x, y, 0, 1);
  e[o + 4] = drawnCentre(grid, x, y);
  // 1 a shelf; 2 bare ground that is not level, which thin water lies on as drawn. @see water-gpu.ts groundKind
  e[o + 5] = shelfOf(grid, x, y) !== null ? 1 : !pinned(grid, x, y) && !drawnFlat(grid, x, y) ? 2 : 0;
  // THE WATER'S LEVEL, FOR THE BEACH: of the standing water nearest, out to `BEACH_REACH` cells — and told a little
  // lower for each cell further off, so the sand gives out by height as it gets away from the water and does not
  // stop dead at the edge of the last cell that was told. (−999: no water near.) @see beachLevel
  const level = beachLevel(grid, x, y, Math.min(e[o], e[o + 1], e[o + 2], e[o + 3]));
  // The last: 1, or 2 with standing water of its own; and 4 and 8 more where its drawn edge toward +x and +y is the
  // next cell's own — they are ONE PIECE of ground there, no cliff or wall between; and 16 more where it is BUILT
  // on (paving, a building: flat, whatever is beside it). @see water-gpu.ts pieceOf
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-3;
  const jx = inBounds(grid, x + 1, y) && same(e[o + 1], drawnCorner(grid, x + 1, y, 0, 0)) && same(e[o + 2], drawnCorner(grid, x + 1, y, 0, 1));
  const jy = inBounds(grid, x, y + 1) && same(e[o + 3], drawnCorner(grid, x, y + 1, 0, 0)) && same(e[o + 2], drawnCorner(grid, x, y + 1, 1, 0));
  // And on the continuous surface, 32 × how thick the wood's canopy is over it, in eighths: its forest floor. @see forest.ts
  const canopy = groundMode() === "smooth" ? Math.round(canopyOf(grid, palette, x, y) * 7) : 0;
  // And 256 where it is a farm's field. @see vegetation/tend
  const field = groundMode() === "smooth" && grid.veg.cover[vegAt(grid, palette, x, y)] === COVER.field && !built(grid, x, y) ? 256 : 0;
  // And 512 × how thick the heath is, in eighths: the heather's carpet. @see heatherOver
  const heath = groundMode() === "smooth" && !built(grid, x, y) ? Math.round(heathAt(grid, palette, x, y) * 7) : 0;
  // And 4096 × how charred, in eighths, where a fire went through: greening as it ages. @see vegetation/wildfire
  const vi = vegAt(grid, palette, x, y);
  const char = groundMode() === "smooth" && grid.veg.cover[vi] === COVER.burnt && !built(grid, x, y) ? 7 - (grid.veg.age[vi] >> 5) : 0;
  // And 32768 × how worn, in eighths, where the town tramples it to earth. @see vegetation/wear
  const wear = groundMode() === "smooth" && !built(grid, x, y) ? grid.veg.wear[vi] >> 5 : 0;
  e[o + 6] = level; e[o + 7] = (grid.pool[idx(grid, x, y)] > 0 ? 2 : 1) + (jx ? 4 : 0) + (jy ? 8 : 0) + (built(grid, x, y) ? 16 : 0) + canopy * 32 + field + heath * 512 + Math.max(0, char) * 4096 + wear * 32768;
}

export function createGroundMesh(grid: Grid, bl: BandLayer, palette: Palette, scale = 1): GroundMesh {
  // (Every corner of the map once, however many cells and quads ask for it. @see withCorners)
  return withCorners(grid, FINE, () => makeGroundMesh(grid, bl, palette, scale));
}
function makeGroundMesh(grid: Grid, bl: BandLayer, palette: Palette, scale: number): GroundMesh {
  const cells = new Uint8Array(grid.w * grid.h * 4);
  const source = new BufferImageSource({ resource: cells, width: grid.w, height: grid.h, format: "rgba8unorm", scaleMode: "nearest" });
  const uniforms = oncePerRender(new UniformGroup({
    // The map's size; world px to screen-shaped units, where a cell's diamond is 2 across; and the highest ground
    // there is, half steps: nothing higher can throw a shadow. @see shadowAt
    uMap: { value: new Float32Array([grid.w, grid.h, 1 / (HW * scale), grid.maxHeight + 2]), type: "vec4<f32>" },
    // Whether the ground is one continuous surface (@see ground-mode.ts): it has no walls for shade to gather at the foot of.
    uMode: { value: new Float32Array([groundMode() === "smooth" ? 1 : 0, 0, 0, 0]), type: "vec4<f32>" },
    // THE YEAR on the ground: spring's flowers, summer's straw, the grass gone over, the snow. @see seasonGround
    uSeason: { value: new Float32Array([0, 0, 0, 0]), type: "vec4<f32>" },
    // WHAT LIES, ALONG THE WAY THE FRONTS CROSS: the way (cells, a unit), where the first reckoning is along it and
    // one over the reach of the four; and at each of the four, the snow, the wet and the frost. @see lieAt, world/weather groundOver
    uLieAxis: { value: new Float32Array([1, 0, 0, 1]), type: "vec4<f32>" },
    uLieA: { value: new Float32Array(4), type: "vec4<f32>" },
    uLieB: { value: new Float32Array(4), type: "vec4<f32>" },
    uLieC: { value: new Float32Array(4), type: "vec4<f32>" },
    uLieD: { value: new Float32Array(4), type: "vec4<f32>" },
  }));
  const { data: edges, source: edgeSource } = surfaceOf(grid);
  const shade = new Uint8Array(grid.w * SHADE * grid.h * SHADE);
  // (Filtered, not fetched: the shader takes the four texels round a point blended by the sampler. @see shadowAt)
  const shadeSource = new BufferImageSource({ resource: shade, width: grid.w * SHADE, height: grid.h * SHADE, format: "r8unorm", scaleMode: "linear", addressMode: "clamp-to-edge" });
  // (No bigger than {@link TINT_SPAN} tiles a side: past it the shader reads it folded back. @see bakeTint)
  const tw = Math.min(grid.w, TINT_SPAN), th = Math.min(grid.h, TINT_SPAN);
  const tintSource: TextureSource = new BufferImageSource({ resource: bakeTint(tw, th), width: tw * SHADE, height: th * SHADE, format: "rgba8unorm", scaleMode: "nearest" });
  const gm: GroundMesh = { touched: [1, 1, 0, 0], marks: new Set(), movedRows: null, rowCount: 0, rowLog: [], owes: false, chunks: [], index: new Buffer({ data: quadIndices(ROOM), usage: BufferUsage.INDEX | BufferUsage.COPY_DST }), indexQuads: ROOM, wide: [], drawn: [], far: false, owed: [], readAt: -1, quadCache: new Map(), cells, source, edges, edgeSource, grid, heights: new Float32Array(shade.length), shade, casts: new Float32Array(shade.length), tops: new Float32Array(grid.w * grid.h), cast: new Map(), castTop: 0, shadeRev: 0, shadeTop: NaN, shadeSource, tintSource, stale: [0, 0, grid.w - 1, grid.h - 1], uniforms, cacheU: cacheUniforms(), blank: new BufferImageSource({ resource: new Uint8Array(4), width: 1, height: 1, format: "rgba8unorm", scaleMode: "nearest" }), shader: null as unknown as Shader, rev: 0, drift: 0, gone: [], meshes: [], dirty: new Set(), scale, w: grid.w, h: grid.h };
  for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) writeCell(gm, grid, palette, x, y);
  source.update();
  edgeSource.update();
  bakeShade(gm, grid);
  const shader = groundShader(gm);
  gm.shader = shader;
  // Whatever is sent to a texture changes what the ground draws. @see GroundMesh.rev
  const touched = () => { gm.rev++; };
  for (const src of [source, edgeSource, shadeSource, tintSource]) src.on("update", touched);
  gm.gone.push(() => { for (const src of [source, edgeSource, shadeSource, tintSource]) src.off("update", touched); });
  const B = bl.staticOf.length;
  for (let c = 0; c * BAND_CHUNK < B; c++) {
    const first = c * BAND_CHUNK, last = Math.min(B, first + BAND_CHUNK);
    const parts: Float32Array[] = [], caps: number[] = [];
    for (let b = first; b < last; b++) { const { verts } = bandQuads(grid, palette, b, scale); parts.push(verts); caps.push(roomFor(verts.length / QUAD)); }
    const all = new Float32Array(caps.reduce((n, k) => n + k, 0) * QUAD);
    for (let k = 0, o = 0; k < parts.length; o += caps[k++] * QUAD) all.set(parts[k], o);
    const vb = new Buffer({ data: all, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    indexFor(gm, all.length / QUAD);
    const geometry = new Geometry({
      attributes: {
        aPosition: { buffer: vb, format: "float32x2", stride: STRIDE, offset: 0 },
        aGround: { buffer: vb, format: "float32x2", stride: STRIDE, offset: 8 },
        aWall: { buffer: vb, format: "float32x2", stride: STRIDE, offset: 16 },
        aSteep: { buffer: vb, format: "float32", stride: STRIDE, offset: 24 },
      },
      indexBuffer: gm.index,
    });
    gm.chunks.push({ vb, caps });
    const wide = new Mesh<Geometry, Shader>({ geometry, shader });
    // (All of the chunk's quads, and no more of the index all the chunks share.)
    (wide as Ranged).range = { start: 0, size: (all.length / QUAD) * 6 };
    wide.eventMode = "none";
    wide.visible = false;
    gm.wide.push(wide);
    for (let b = first, at = 0; b < last; at += caps[b++ - first]) {
      const mesh = new Mesh<Geometry, Shader>({ geometry, shader });
      mesh.eventMode = "none";
      (mesh as Ranged).range = { start: at * 6, size: (parts[b - first].length / QUAD) * 6 };
      // Under the band's sprites: what the mesh does not draw, they do.
      bl.staticOf[b].addChildAt(mesh, 0);
      gm.meshes.push(mesh);
    }
    bl.staticOf[first].addChildAt(wide, 0);
  }
  gm.drawn = [...gm.meshes, ...gm.wide];
  return gm;
}

// The shader's own noise, here: for what of the ground's look is too broad to need working out a pixel at a time.
const hashOf = (x: number, y: number) => {
  let h = (Math.imul(x, 1664525) + Math.imul(y, 1013904223)) | 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
};
const noiseOf = (x: number, y: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hashOf(ix, iy), b = hashOf(ix + 1, iy), c = hashOf(ix, iy + 1), d = hashOf(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
};
const fbmOf = (x: number, y: number) =>
  noiseOf(x, y) * 0.5 + noiseOf((x * 0.8 - y * 0.6) * 2.03 + 17, (x * 0.6 + y * 0.8) * 2.03 + 17) * 0.3 + noiseOf((x * 0.28 + y * 0.96) * 4.1 + 41, (y * 0.28 - x * 0.96) * 4.1 + 41) * 0.2;
const stepOf = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * THE GRASS'S OWN GREEN, FIELD BY FIELD, as a texture: worn and dry here, damp and dark there, lusher in patches —
 * all of it far broader than a pixel, and it was worked out afresh at every one. Once a map, `SHADE` texels a tile
 * a side; the shader blends the four round a point. @see TINT_SPAN
 */
let tinted: { w: number; h: number; out: Uint8Array } | null = null;
function bakeTint(w: number, h: number): Uint8Array {
  // (By the map's size and nothing else: a new map of the same size has the same one.)
  if (tinted !== null && tinted.w === w && tinted.h === h) return tinted.out;
  const W = w * SHADE, H = h * SHADE, out = new Uint8Array(W * H * 4);
  tinted = { w, h, out };
  tintRows(w, 0, H, out);
  return out;
}
/** Rows `j0` up to `j1` of the grass's green on a map `w` tiles across, into `out` from its start. Pure. @see bakeTint */
function tintRows(w: number, j0: number, j1: number, out: Uint8Array) {
  const W = w * SHADE;
  for (let j = j0; j < j1; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) / SHADE, y = (j + 0.5) / SHADE;
    let r = 112 / 255, g = 156 / 255, b = 68 / 255;
    const mixTo = (tr: number, tg: number, tb: number, k: number) => { r += (tr - r) * k; g += (tg - g) * k; b += (tb - b) * k; };
    mixTo(0.55, 0.62, 0.30, stepOf(0.45, 0.8, noiseOf((x * 0.8 - y * 0.6) * 0.17 + 3, (x * 0.6 + y * 0.8) * 0.17 + 3)) * 0.5);
    mixTo(0.31, 0.49, 0.24, stepOf(0.45, 0.8, noiseOf(x * 0.11 + 61, y * 0.11 + 61)) * 0.5);
    mixTo(0.60, 0.70, 0.30, stepOf(0.55, 0.85, fbmOf(x * 0.45, y * 0.45)) * 0.25);
    const k = 0.96 + 0.08 * noiseOf(x * 0.9 + 5, y * 0.9 + 5), o = ((j - j0) * W + i) * 4;
    out[o] = Math.round(Math.min(1, r * k) * 255); out[o + 1] = Math.round(Math.min(1, g * k) * 255); out[o + 2] = Math.round(Math.min(1, b * k) * 255); out[o + 3] = 255;
  }
}
/**
 * Tiles a side the grass's green is worked out for. A longer map reads it folded back on itself, there and back
 * again — the same green on both sides of a fold, so no seam — and not a texture as big as the map: sixty megabytes
 * at a thousand tiles. A map up to this size reads it as it always did.
 */
const TINT_SPAN = 256;

/** How finely the ground's shadow is kept, a side of a tile: the grid the continuous surface is meshed on. */
const SHADE = 4;
export const SHADE_PER_TILE = SHADE;
/**
 * THE SHADOW THE GROUND THROWS ON ITSELF, worked out here and not a pixel at a time: the drawn ground's height at
 * the middle of every quarter of a tile (only where it has changed), then from each a walk toward the sun, a
 * quarter of a tile a step, asking whether what stands there stands over the ray — soft, softer the further it
 * falls, and only from ground well over the point (a bank's own fall is lit by its slope). The shader reads the
 * answer, four texels a pixel, where it walked ten cells of the map for it. @see shadowAt
 */
/** How far behind a crest its shade reaches, tiles toward the back of the map; and how dark it is at its deepest, of a full shadow. */
const BEHIND = 1.5, BEHIND_DARK = 0.6;
/** The rays a point looks toward the sun along: the sun's own way, and so far round either side of it, radians. @see shadeOf */
const SUN_WIDTH = 0.1;
let RAYS: number[] = [], raysAt = -1;
/** WHILE THE SUN IS BEING MOVED: its one middle ray, a fifth of the work, the soft sides left for when it rests. @see sunShadeStep */
let quickRays = false;
/** The rays toward the sun where it stands now. @see sunRev */
const raysNow = () => {
  if (raysAt !== sunRev) { raysAt = sunRev; RAYS = [-1, -0.5, 0, 0.5, 1].flatMap((k) => { const c = Math.cos(k * SUN_WIDTH), n = Math.sin(k * SUN_WIDTH); return [SUN_X * c - SUN_Y * n, SUN_X * n + SUN_Y * c]; }); }
  return quickRays ? RAYS.slice(4, 6) : RAYS;
};
/** The furthest a point looks toward the sun for what shades it, quarters of a tile. */
const SHADE_STEPS = 48;
/** The shade worked out again wherever a change inside `x0…x1`, `y0…y1` (quarter tiles) can have moved it: all of it, if the highest thing there is has moved. */
function reshade(gm: GroundMesh, grid: Grid, x0: number, y0: number, x1: number, y1: number) {
  gm.shadeRev++;
  topsOf(gm, grid, x0, y0, x1, y1);
  const W = grid.w * SHADE, H = grid.h * SHADE, top = grid.maxHeight + 2 + gm.castTop;
  // ALL OF IT ONLY THE FIRST TIME. `top` is how far up anything can stand — only how far a point need look toward
  // the sun — so a new highest thing changes the shade nowhere but within its own reach, which is gone over below
  // like any change. (Worked out for the whole map whenever the highest ground moved, every tile raised on level
  // ground was the map's whole shade again: thirty-seven milliseconds of a map 128 tiles a side.)
  const first = !Number.isFinite(gm.shadeTop);
  gm.shadeTop = top;
  if (first) { shadeOf(gm.heights, W, H, top, gm.shade, [0, 0, W, H], gm.casts, gm.tops); return; }
  // (As far as any of the sun's rays reaches, either way. @see RAYS)
  const RAYS = raysNow();
  let sx0 = 0, sx1 = 0, sy0 = 0, sy1 = 0;
  for (let r = 0; r < RAYS.length; r += 2) { sx0 = Math.min(sx0, RAYS[r] * SHADE_STEPS); sx1 = Math.max(sx1, RAYS[r] * SHADE_STEPS); sy0 = Math.min(sy0, RAYS[r + 1] * SHADE_STEPS); sy1 = Math.max(sy1, RAYS[r + 1] * SHADE_STEPS); }
  const back = BEHIND * SHADE;
  const box: [number, number, number, number] = [
    Math.max(0, Math.floor(x0 - Math.max(sx1, back)) - 2), Math.max(0, Math.floor(y0 - Math.max(sy1, back)) - 2),
    Math.min(W, Math.ceil(x1 - Math.min(sx0, 0)) + 2), Math.min(H, Math.ceil(y1 - Math.min(sy0, 0)) + 2),
  ];
  // A BIG STRETCH OF IT IS OWED, where the ground is drawn frame by frame, and paid a few rows a frame (@see
  // shadeOwedStep): a stretch of ground two dozen tiles a side raised was eight milliseconds of shade in the one
  // frame, and a shadow a few frames late is not seen. A small one — a tile, a building — at once, as ever.
  // (AND WHILE THE SUN'S SHADE IS BEING WORKED OUT, at once and owed as well: that is shown whole when it is done, over
  // whatever was drawn since, and may have gone past here already. @see sunShadeStep)
  const later = gm.owes && (box[2] - box[0]) * (box[3] - box[1]) > OWE_OVER;
  if (later || sunJobs.has(gm)) {
    const o = gm.owed;
    // (One already owed that holds it: nothing more. Too many: one, holding them all.)
    if (!o.some((q) => q.box[0] <= box[0] && q.box[1] <= box[1] && q.box[2] >= box[2] && q.box[3] >= box[3] && q.row === q.box[1])) o.push({ box, row: box[1] });
    if (o.length > 6) { const all = o.reduce((a, q) => [Math.min(a[0], q.box[0]), Math.min(a[1], q.box[1]), Math.max(a[2], q.box[2]), Math.max(a[3], q.box[3])] as [number, number, number, number], [W, H, 0, 0] as [number, number, number, number]); o.length = 0; o.push({ box: all, row: all[1] }); }
    if (later) return;
  }
  shadeOf(gm.heights, W, H, top, gm.shade, box, gm.casts, gm.tops);
}
/** Quarter tiles of shade over which a stretch of it is owed and not worked out at once: more than a tile raised and its reach. */
const OWE_OVER = 160 * 160;
/** Whether any shade is owed. @see shadeOwedStep */
export const shadeOwed = (gm: GroundMesh) => gm.owed.length > 0;
/**
 * Pay some of the shade owed, for about `budget` ms: a few rows at a time of the oldest stretch, from the heights as
 * they are now, each row sent as it is done. True while more is owed. Once a frame. @see reshade
 */
export function shadeOwedStep(gm: GroundMesh, grid: Grid, budget: number): boolean {
  const o = gm.owed;
  if (!o.length) return false;
  const t0 = performance.now(), W = grid.w * SHADE, H = grid.h * SHADE;
  // (A map of another size since: nothing of it is owed.)
  if (gm.shade.length !== W * H) { o.length = 0; return false; }
  while (o.length && performance.now() - t0 < budget) {
    const q = o[0], to = Math.min(q.box[3], q.row + 8);
    shadeOf(gm.heights, W, H, gm.shadeTop, gm.shade, [q.box[0], q.row, q.box[2], to], gm.casts, gm.tops);
    q.row = to;
    if (q.row >= q.box[3]) o.shift();
  }
  gm.shadeRev++;
  rows(gm, gm.shadeSource);
  return o.length > 0;
}
/** The tiles' tops (@see GroundMesh.tops) read again wherever a change inside `x0…x1`, `y0…y1` (quarter tiles) can have moved one. */
function topsOf(gm: GroundMesh, grid: Grid, x0: number, y0: number, x1: number, y1: number) {
  const W = grid.w * SHADE, hs = gm.heights, cs = gm.casts;
  const tx0 = Math.max(0, Math.floor(x0 / SHADE) - 1), ty0 = Math.max(0, Math.floor(y0 / SHADE) - 1), tx1 = Math.min(grid.w - 1, Math.ceil(x1 / SHADE)), ty1 = Math.min(grid.h - 1, Math.ceil(y1 / SHADE));
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    let m = -Infinity;
    const i0 = Math.max(0, (tx - 1) * SHADE), i1 = Math.min(grid.w, tx + 2) * SHADE, j0 = Math.max(0, (ty - 1) * SHADE), j1 = Math.min(grid.h, ty + 2) * SHADE;
    for (let j = j0; j < j1; j++) for (let i = i0, o = j * W + i0; i < i1; i++, o++) { const v = hs[o] + cs[o]; if (v > m) m = v; }
    gm.tops[ty * grid.w + tx] = m;
  }
}
/**
 * WHAT IS BUILT THROWS ITS SHADOW TOO: each structure's boxes (@see casters casterOf) stood on the quarter-tiles
 * they cover, and the shade worked out again round whichever of them came, went or grew since the last call.
 * True if anything did.
 */
export function castGround(gm: GroundMesh, grid: Grid, casterOf: (id: number) => { key: string; boxes: readonly CastBox[] } | null): boolean {
  const W = grid.w * SHADE, H = grid.h * SHADE;
  const now = new Map<number, { key: string; boxes: readonly CastBox[] }>();
  for (const id of grid.structures.keys()) { const c = casterOf(id); if (c) now.set(id, c); }
  const boxOf = (boxes: readonly CastBox[]): [number, number, number, number] => {
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const b of boxes) { x0 = Math.min(x0, Math.floor(b.u0 * SHADE)); y0 = Math.min(y0, Math.floor(b.v0 * SHADE)); x1 = Math.max(x1, Math.ceil(b.u1 * SHADE)); y1 = Math.max(y1, Math.ceil(b.v1 * SHADE)); }
    return [Math.max(0, x0), Math.max(0, y0), Math.min(W, x1), Math.min(H, y1)];
  };
  const changed: [number, number, number, number][] = [];
  for (const [id, was] of gm.cast) if (now.get(id)?.key !== was.key) { changed.push(was.box); gm.cast.delete(id); }
  for (const [id, c] of now) if (!gm.cast.has(id)) { const box = boxOf(c.boxes); gm.cast.set(id, { key: c.key, box }); changed.push(box); }
  if (!changed.length) return false;
  let tallest = 0;
  for (const c of now.values()) for (const b of c.boxes) tallest = Math.max(tallest, b.z);
  // (By eights: the whole map's shade is worked out again only when what is built outgrows that.)
  gm.castTop = Math.ceil(tallest / 8) * 8;
  // Every changed box cleared, and whatever stands in it stood up again: the quarter-tiles whose middles a box covers, or the one nearest its own.
  for (const [x0, y0, x1, y1] of changed) { for (let j = y0; j < y1; j++) gm.casts.fill(0, j * W + x0, j * W + x1); if (y1 > y0) rowsMoved(gm, y0, y1 - 1); }
  const hits = (a: readonly number[], b: readonly number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (const [id, c] of now) {
    const box = gm.cast.get(id)!.box;
    if (!changed.some((q) => hits(q, box))) continue;
    for (const b of c.boxes) {
      let i0 = Math.ceil(b.u0 * SHADE - 0.5), i1 = Math.floor(b.u1 * SHADE - 0.5), j0 = Math.ceil(b.v0 * SHADE - 0.5), j1 = Math.floor(b.v1 * SHADE - 0.5);
      if (i1 < i0) i0 = i1 = Math.floor(((b.u0 + b.u1) / 2) * SHADE);
      if (j1 < j0) j0 = j1 = Math.floor(((b.v0 + b.v1) / 2) * SHADE);
      for (let j = Math.max(0, j0); j <= Math.min(H - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(W - 1, i1); i++) if (b.z > gm.casts[j * W + i]) gm.casts[j * W + i] = b.z;
    }
  }
  const full = gm.shadeTop !== grid.maxHeight + 2 + gm.castTop;
  if (full) reshade(gm, grid, 0, 0, W, H);
  else for (const [x0, y0, x1, y1] of changed) reshade(gm, grid, x0, y0, x1, y1);
  rows(gm, gm.shadeSource);
  return true;
}
/**
 * THE SUN MOVED (the editor's slider): every band's quads again (a slope is lit by which way it faces it: @see
 * litOf) and the whole map's shade, the ground's and what is built's, worked out toward it — A FEW ROWS A FRAME,
 * into a copy shown when it is done. All at once, on a big town, it was a frame of a tenth of a second each time the
 * slider moved. `quick`: its middle ray only, while it is still moving. @see sunShadeStep, setSunAround
 */
type SunJob = { quick: boolean; band: number; row: number; top: number; scratch: Uint8Array };
const sunJobs = new WeakMap<GroundMesh, SunJob>();
export function sunShadeStart(gm: GroundMesh, grid: Grid, quick: boolean) {
  const W = grid.w * SHADE, H = grid.h * SHADE, was = sunJobs.get(gm)?.scratch;
  topsOf(gm, grid, 0, 0, W, H);
  sunJobs.set(gm, { quick, band: 0, row: 0, top: grid.maxHeight + 2 + gm.castTop, scratch: was?.length === W * H ? was : new Uint8Array(W * H) });
}
/** Whether the sun's shade is still being worked out. */
export const sunShadeBusy = (gm: GroundMesh) => sunJobs.has(gm);
/** Work on it for `budget` ms; true on the frame it is done and shown. */
export function sunShadeStep(gm: GroundMesh, grid: Grid, palette: Palette, budget: number): boolean {
  const job = sunJobs.get(gm);
  if (!job) return false;
  const t0 = performance.now(), W = grid.w * SHADE, H = grid.h * SHADE;
  // (Roughly, while it is moving: the shadows only, a quarter of them; the slopes' light when it rests.)
  if (job.quick) job.band = gm.meshes.length;
  if (job.band < gm.meshes.length) withCorners(grid, FINE, () => {
    for (; job.band < gm.meshes.length && performance.now() - t0 < budget / 2; job.band++) {
      layBand(gm, job.band, bandQuads(grid, palette, job.band, gm.scale).verts);
    }
  });
  quickRays = job.quick;
  for (; job.row < H && performance.now() - t0 < budget; job.row = Math.min(H, job.row + 8)) shadeOf(gm.heights, W, H, job.top, job.scratch, [0, job.row, W, Math.min(H, job.row + 8)], gm.casts, gm.tops, job.quick ? 2 : 1);
  quickRays = false;
  if (job.band < gm.meshes.length || job.row < H) return false;
  gm.shade.set(job.scratch);
  gm.shadeTop = job.top; gm.shadeRev++;
  rows(gm, gm.shadeSource);
  gm.rev++;
  sunJobs.delete(gm);
  return true;
}
/** @returns the quarter tiles whose height came out other than it was (`x0, y0, x1, y1`, the last two past the end; empty if none). */
const movedBox: [number, number, number, number] = [0, 0, 0, 0];
function bakeShade(gm: GroundMesh, grid: Grid): readonly [number, number, number, number] {
  const W = grid.w * SHADE, hs = gm.heights, st = gm.stale;
  movedBox[0] = movedBox[1] = 1; movedBox[2] = movedBox[3] = 0;
  if (st[0] <= st[2]) {
    // (A cell's height shapes the ground eight cells out at the most, where a cliff is drawn along its own line. @see drawn REACH)
    let x0 = Math.max(0, st[0] - 8) * SHADE, y0 = Math.max(0, st[1] - 8) * SHADE, x1 = Math.min(grid.w, st[2] + 9) * SHADE, y1 = Math.min(grid.h, st[3] + 9) * SHADE;
    // (And no further than the surface says it changed since they were last gone over, where it can say. @see cornersSince)
    const since = cornersSince(grid, gm.readAt);
    if (since) { x0 = Math.max(x0, since[0] * SHADE); y0 = Math.max(y0, since[1] * SHADE); x1 = Math.min(x1, (since[2] + 1) * SHADE); y1 = Math.min(y1, (since[3] + 1) * SHADE); }
    gm.readAt = cornersRev();
    // (And only as far as a height did change: a road laid on level ground moves none, and has no shade to work out.)
    let cx0 = x1, cy0 = y1, cx1 = x0 - 1, cy1 = y0 - 1;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const z = Math.fround(drawnHeight(grid, (i + 0.5) / SHADE, (j + 0.5) / SHADE));
      if (hs[j * W + i] === z) continue;
      hs[j * W + i] = z;
      if (i < cx0) cx0 = i; if (i > cx1) cx1 = i; if (j < cy0) cy0 = j; if (j > cy1) cy1 = j;
    }
    st[0] = 1; st[2] = 0;
    if (cx1 >= cx0) { movedBox[0] = cx0; movedBox[1] = cy0; movedBox[2] = cx1 + 1; movedBox[3] = cy1 + 1; rowsMoved(gm, cy0, cy1); }
    if (cx1 < cx0 && Number.isFinite(gm.shadeTop)) { gm.shadeTop = grid.maxHeight + 2 + gm.castTop; return movedBox; }
    // ONLY WHERE THE SHADE CAN HAVE CHANGED: the heights read again, and every point whose walk toward the sun or
    // toward the eye can reach one of them. One tile raised was the whole map's shade worked out again.
    if (cx1 < cx0) reshade(gm, grid, x0, y0, x1, y1); else reshade(gm, grid, cx0, cy0, cx1 + 1, cy1 + 1);
    rows(gm, gm.shadeSource);
  }
  return movedBox;
}
/** The shade of every quarter of a tile (0 lit … 255 a full shadow) from the heights at their middles, `W` by `H` of them; `top` over the highest ground. @see bakeShade */
/** `stride`: every that many quarters each way, each standing for the block it starts (the rough shade while the sun is moved). */
export function shadeOf(hs: ArrayLike<number>, W: number, H: number, top: number, out: Uint8Array, box: readonly [number, number, number, number] = [0, 0, W, H], casts?: ArrayLike<number>, tops?: ArrayLike<number>, stride = 1) {
  const step = 1 / SHADE, TW = W / SHADE, RAYS = raysNow();
  for (let j = box[1]; j < box[3]; j += stride) for (let i = box[0]; i < box[2]; i += stride) {
    const h = hs[j * W + i], far = (top - h) * SHADOW_RUN;
    // THE SUN HAS A WIDTH: a few rays toward it, fanned a little either side, and what they find taken together —
    // so a shadow's side softens the further it is thrown, as its end does, and is not the quarter-tiles' own
    // staircase ruled along it.
    let s = 0;
    for (let r = 0; r < RAYS.length; r += 2) {
      const dx = RAYS[r], dy = RAYS[r + 1];
      let sr = 0;
      for (let k = 1, t = step; t <= far && k <= SHADE_STEPS; k++, t += step) {
        // (What stands there — the ground, and whatever is built on it — read between the four quarter-tiles round the point.)
        const fx = i + dx * k, fy = j + dy * k, qi = Math.floor(fx), qj = Math.floor(fy);
        if (qi < 0 || qj < 0 || qi + 1 >= W || qj + 1 >= H) break;
        // (A tile with nothing on it or beside it high enough to reach this far is not looked at a quarter at a time.)
        if (tops) { const up = tops[((qj / SHADE) | 0) * TW + ((qi / SHADE) | 0)] - h; if (up <= 0.7 || up * SHADOW_RUN - t <= 0) continue; }
        const ax = fx - qi, ay = fy - qj, o = qj * W + qi;
        const top0 = (hs[o] + (casts ? casts[o] : 0)) * (1 - ax) + (hs[o + 1] + (casts ? casts[o + 1] : 0)) * ax;
        const top1 = (hs[o + W] + (casts ? casts[o + W] : 0)) * (1 - ax) + (hs[o + W + 1] + (casts ? casts[o + W + 1] : 0)) * ax;
        const up = top0 * (1 - ay) + top1 * ay - h, over = up * SHADOW_RUN - t;
        if (over <= 0 || up <= 0.7) continue;
        const a = Math.min(1, over / (0.06 + t * 0.22)), b = Math.min(1, (up - 0.7) / 1.5);
        const v = a * a * (3 - 2 * a) * (b * b * (3 - 2 * b));
        if (v > sr) { sr = v; if (sr >= 1) break; }
      }
      s += sr * (2 / RAYS.length);
    }
    // AND THE FOOT OF A DROP THAT FACES AWAY: ground that stands over this point on the eye's side of it — the
    // crest that hides its own face — shades what lies behind it, deepest right under the crest and gone within
    // `BEHIND` tiles. Without it the crest is a line ruled between two lit fields.
    let o = 0;
    for (let k = 1; k <= BEHIND * SHADE; k++) {
      const qi = i + k, qj = j + k;
      if (qi >= W || qj >= H) break;
      const t = k * step, a = Math.min(1, Math.max(0, (hs[qj * W + qi] - h - 1.5 - 2 * t) / 2)), v = a * a * (3 - 2 * a) * (1 - (t - step) / BEHIND);
      if (v > o) o = v;
    }
    const v = Math.round(Math.max(s, o * BEHIND_DARK) * 255);
    if (stride === 1) out[j * W + i] = v;
    else for (let jj = j; jj < Math.min(H, j + stride); jj++) for (let ii = i; ii < Math.min(W, i + stride); ii++) out[jj * W + ii] = v;
  }
}

const wasCell = new Uint8Array(4), wasEdge = new Float32Array(8);
/** A cell changed: its texel now, and the bands whose quads it can touch at the next flush. */
export function markGround(gm: GroundMesh, grid: Grid, palette: Palette, x: number, y: number) {
  // KEPT TILL THE BANDS ARE NEXT MADE, each cell once: gone over one at a time as it was told, each was the whole
  // map looked through to see what had changed (@see withCorners) — a stretch of ground dragged over, hundreds of
  // times — and the scene tells a cell, and the two behind it, for every cell of a stroke.
  void palette;
  if (inBounds(grid, x, y)) gm.marks.add(idx(grid, x, y));
}
/** Rows of the heights or the casts moved: for whoever keeps a picture of them. @see takeMovedRows */
function rowsMoved(gm: GroundMesh, y0: number, y1: number) {
  gm.rowLog.push({ at: ++gm.rowCount, y0, y1 });
  if (gm.rowLog.length > 64) gm.rowLog.shift();
  const m = gm.movedRows;
  // (None kept yet: all of them are owed.)
  if (m == null) return;
  if (m[0] > m[1]) { m[0] = y0; m[1] = y1; } else { if (y0 < m[0]) m[0] = y0; if (y1 > m[1]) m[1] = y1; }
}
/**
 * The rows of the ground's heights and casts (quarter tiles; first and last, none if the first is past the last)
 * that have moved since this was last asked — null the first time: all of them. For the ONE reader that keeps a
 * picture of them, so it need not read the whole map's against a copy to find a tile raised. @see mirror
 */
/**
 * The rows of the heights and casts (first and last) that have moved since the count `at` (@see GroundMesh.rowCount):
 * undefined, none have; null, it cannot be said — too long ago — and so any of them.
 */
export function rowsMovedSince(gm: GroundMesh, at: number): readonly [number, number] | null | undefined {
  if (at === gm.rowCount) return undefined;
  if (at > gm.rowCount || !gm.rowLog.length || gm.rowLog[0].at > at + 1) return null;
  let y0 = Infinity, y1 = -Infinity;
  for (const r of gm.rowLog) if (r.at > at) { if (r.y0 < y0) y0 = r.y0; if (r.y1 > y1) y1 = r.y1; }
  return [y0, y1];
}
export function takeMovedRows(gm: GroundMesh): readonly [number, number] | null {
  const m = gm.movedRows;
  gm.movedRows = [1, 0];
  return m === null ? null : [m[0], m[1]];
}
function marked(gm: GroundMesh, grid: Grid, palette: Palette, x: number, y: number) {
  // A CELL TOLD IT CHANGED THAT DID NOT, as the ground sees it — water poured on it, a pipe under it, the cell
  // behind one that did: its own texels come out as they were, and then nothing round it can have changed by it
  // either. Every stroke was rebuilding five bands' quads either side and baking the whole map's shade again for
  // ground that had not moved, and throwing away the still view's copy with it.
  const o4 = idx(grid, x, y) * 4, o8 = idx(grid, x, y) * 8;
  for (let k = 0; k < 4; k++) wasCell[k] = gm.cells[o4 + k];
  for (let k = 0; k < 8; k++) wasEdge[k] = gm.edges[o8 + k];
  writeCell(gm, grid, palette, x, y);
  let same = true;
  for (let k = 0; k < 4 && same; k++) same = wasCell[k] === gm.cells[o4 + k];
  for (let k = 0; k < 8 && same; k++) same = wasEdge[k] === gm.edges[o8 + k];
  if (same) return;
  // (Itself and the cells round it: whether each is plain is by its neighbours.)
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(grid, x + dx, y + dy)) writeCell(gm, grid, palette, x + dx, y + dy);
  const st = gm.stale;
  if (st[0] > st[2]) { st[0] = st[2] = x; st[1] = st[3] = y; } else { st[0] = Math.min(st[0], x); st[1] = Math.min(st[1], y); st[2] = Math.max(st[2], x); st[3] = Math.max(st[3], y); }
  // Every cell that shares a corner with it is drawn by its height too (@see drawn.ts), and the walls and fringes of
  // the cells beside those: two bands either way.
  // (As one continuous surface a cell's height shapes the ground two cells out: further each way.)
  // (And a cell further again: a hollow or a ridge is told by the cells two off. @see hollowAt)
  const far = groundMode() === "smooth" ? 8 : 1;
  // (The edges out as far as a cell is told the water's level for the beach — the level is the ground's height and its water's.)
  // (And as far as the surface itself can differ: a cell's drawn corners are in the edges too. @see drawn REACH)
  // (Written when the bands are next made, once for all the cells told since: a stretch of thirty-six cells raised
  // was each cell's three hundred neighbours written thirty-six times over. @see flushed)
  const b = bandOf(x, y);
  for (let k = b - 3 - far; k <= b + 3 + far; k++) if (k >= 0 && k < gm.meshes.length) gm.dirty.add(k);
  const t = gm.touched;
  if (t[0] > t[2]) { t[0] = t[2] = x; t[1] = t[3] = y; } else { t[0] = Math.min(t[0], x); t[1] = Math.min(t[1], y); t[2] = Math.max(t[2], x); t[3] = Math.max(t[3], y); }
}

/** What grows changed on these cells: the canopy over them and round them, and the texels sent. @see vegetation/step */
export function canopyGround(gm: GroundMesh, grid: Grid, palette: Palette, cells: Iterable<number>) {
  // (Each cell once, however many of those round it changed: a new map's first growth is most of its cells, and
  // each was written nine times.)
  const due = new Uint8Array(grid.w * grid.h);
  let any = false;
  for (const i of cells) {
    const x = i % grid.w, y = (i / grid.w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(grid, x + dx, y + dy)) due[idx(grid, x + dx, y + dy)] = 1;
    any = true;
  }
  if (!any) return;
  // (Sent, and the still view's copy of the ground thrown away, only if a texel came out other than it was: most
  // growth is a wood a little denser, which the ground does not draw — and it was sent every two seconds.)
  let moved = false;
  const was = new Float32Array(8);
  withCorners(grid, FINE, () => {
    for (let i = 0; i < due.length; i++) {
      if (!due[i]) continue;
      const o = i * 8;
      for (let k = 0; k < 8; k++) was[k] = gm.edges[o + k];
      writeEdges(gm, grid, i % grid.w, (i / grid.w) | 0, palette);
      for (let k = 0; k < 8 && !moved; k++) moved = !Object.is(was[k], gm.edges[o + k]);
    }
  });
  if (moved) rows(gm, gm.edgeSource);
}

/**
 * HOW MUCH OF THE WATER IS ICE, 0–1, for the rime on the banks round it: in sixteenths, and taken up as the year's
 * small steps are (@see GroundMesh.drift) — it moves over minutes. @see mainFragment "SNOW ROUND FROZEN WATER"
 */
export function rimeGround(gm: GroundMesh, amount: number) {
  const a = gm.uniforms.uniforms.uLieA as Float32Array, v = Math.round(Math.max(0, Math.min(1, amount)) * 16) / 16;
  if (a[3] === v) return;
  a[3] = v;
  gm.uniforms.update();
  gm.drift++;
}

/** The whole ground again, every cell written once: for a map that changed all over. @see markGround, which is for one cell */
export function rebuildGround(gm: GroundMesh, grid: Grid, palette: Palette) {
  withCorners(grid, FINE, () => {
    for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) writeCell(gm, grid, palette, x, y);
    gm.stale = [0, 0, grid.w - 1, grid.h - 1];
    gm.quadCache.clear();
    for (let b = 0; b < gm.meshes.length; b++) gm.dirty.add(b);
    flushGround(gm, grid, palette);
  });
}

/**
 * A table of the ground's changed: the rows of it that differ from what was sent go to the device, and the ground
 * counts itself changed if any did. (Sent whole, an edit's tables were most of what stalled it. @see gpu-part)
 */
function rows(gm: GroundMesh, source: BufferImageSource) {
  if (updateRows(source as BufferImageSource & { resource: Float32Array | Uint8Array })) gm.rev++;
}

/**
 * A band's quads are now `verts`: put in its place in its chunk's buffer, and only what differs sent. Where it
 * needs more room, or less, than it had, the bands after it in the chunk move and the chunk goes whole.
 */
/**
 * THE ONE INDEX EVERY CHUNK DRAWS BY: a quad's six are the same in each, counted from the chunk's own first corner,
 * so one as long as the longest chunk serves them all (each had its own: a fifth as much again as the corners).
 * Made longer, with room over, when a chunk outgrows it.
 */
function indexFor(gm: GroundMesh, quads: number) {
  if (quads <= gm.indexQuads) return;
  gm.indexQuads = Math.ceil(quads * 1.25 / ROOM) * ROOM;
  gm.index.data = quadIndices(gm.indexQuads);
}
function layBand(gm: GroundMesh, b: number, verts: Float32Array) {
  const c = Math.floor(b / BAND_CHUNK), k = b - c * BAND_CHUNK, ch = gm.chunks[c];
  const was = ch.vb.data as Float32Array, n = verts.length / QUAD, cap = roomFor(n);
  let at = 0;
  for (let i = 0; i < k; i++) at += ch.caps[i];
  let next: Float32Array;
  if (cap === ch.caps[k]) {
    next = was.slice();
    next.fill(0, at * QUAD, (at + cap) * QUAD);
  } else {
    const after = (at + ch.caps[k]) * QUAD;
    next = new Float32Array(was.length + (cap - ch.caps[k]) * QUAD);
    next.set(was.subarray(0, at * QUAD), 0);
    next.set(was.subarray(after), (at + cap) * QUAD);
    ch.caps[k] = cap;
    indexFor(gm, next.length / QUAD);
    (gm.wide[c] as Ranged).range!.size = (next.length / QUAD) * 6;
    for (let i = k + 1, o = at + cap; i < ch.caps.length; o += ch.caps[i++]) (gm.meshes[c * BAND_CHUNK + i] as Ranged).range!.start = o * 6;
  }
  next.set(verts, at * QUAD);
  updateRun(ch.vb, next);
  (gm.meshes[b] as Ranged).range!.size = n * 6;
}

/**
 * FAR OUT, A CHUNK OF BANDS' GROUND IS ONE DRAWING, before anything of the chunk's: the bands are under a point of
 * the screen apart there, so what a band's ground should have hidden of the band behind is a point or two.
 */
export function setGroundFar(gm: GroundMesh, far: boolean) {
  if (gm.far === far) return;
  gm.far = far;
  for (const m of gm.meshes) m.visible = !far;
  for (const m of gm.wide) m.visible = far;
  gm.rev++;
}

/** Rebuild the bands marked, and send the texels. */
export function flushGround(gm: GroundMesh, grid: Grid, palette: Palette) {
  if (!gm.dirty.size && !gm.marks.size) return;
  // (The bands' corners are readings of the surface, most of them of ground that did not move. @see withCorners)
  // (And the cells told since, within the same readings: the cells round each are read again, hundreds of readings.)
  withCorners(grid, FINE, () => {
    for (const i of gm.marks) marked(gm, grid, palette, i % grid.w, (i / grid.w) | 0);
    gm.marks.clear();
    if (gm.dirty.size) flushed(gm, grid, palette);
  });
}
function flushed(gm: GroundMesh, grid: Grid, palette: Palette) {
  // (Within reach of what was told it changed: as far as a band is made again for it. @see marked)
  const t = gm.touched, R = (groundMode() === "smooth" ? 8 : 1) + 3;
  // THE EDGES round everything told it changed, once: out as far as a cell is told the water's level for the beach,
  // and as far as the surface itself can differ. @see marked, drawn REACH
  if (t[0] <= t[2]) {
    const out = Math.max(BEACH_REACH, R - 3);
    for (let y = Math.max(0, t[1] - out); y <= Math.min(grid.h - 1, t[3] + out); y++) for (let x = Math.max(0, t[0] - out); x <= Math.min(grid.w - 1, t[2] + out); x++) writeEdges(gm, grid, x, y, palette);
  }
  // THE HEIGHTS FIRST, and where they came out other than they were: a cell's quads are made again only there (and
  // two cells round it, for its corners and how steep they are) and close round a cell told it changed (its paving,
  // its neighbours' walls) — not everywhere the surface COULD have moved, which is eleven cells out each way and
  // was three quarters of the work. A band none of it falls in is left as it is.
  const all = t[0] > t[2], m = bakeShade(gm, grid), any = m[0] < m[2];
  const mx0 = Math.floor(m[0] / SHADE) - 2, my0 = Math.floor(m[1] / SHADE) - 2, mx1 = Math.ceil(m[2] / SHADE) + 1, my1 = Math.ceil(m[3] / SHADE) + 1;
  const fresh = (x: number, y: number) => all || (x >= t[0] - 3 && x <= t[2] + 3 && y >= t[1] - 3 && y <= t[3] + 3) || (any && x >= mx0 && x <= mx1 && y >= my0 && y <= my1);
  const due = (b: number) => all || (b >= t[0] + t[1] - 6 && b <= t[2] + t[3] + 6) || (any && b >= mx0 + my0 && b <= mx1 + my1);
  for (const b of gm.dirty) {
    if (!due(b)) continue;
    let cache = gm.quadCache.get(b);
    if (!cache) {
      // (No more bands kept than an edit or two's worth: the oldest let go.)
      if (gm.quadCache.size >= 96) gm.quadCache.delete(gm.quadCache.keys().next().value!);
      gm.quadCache.set(b, cache = new Map());
    }
    // (Only the run of them that differs is sent, or none: a band's corners are mostly as they were. @see gpu-part)
    layBand(gm, b, bandQuads(grid, palette, b, gm.scale, { cache, fresh }).verts);
  }
  gm.dirty.clear();
  t[0] = 1; t[2] = 0;
  gm.rev++;
  rows(gm, gm.source);
  rows(gm, gm.edgeSource);
  const map = gm.uniforms.uniforms.uMap as Float32Array;
  if (map[3] !== grid.maxHeight + 2) { map[3] = grid.maxHeight + 2; gm.uniforms.update(); gm.rev++; }
}

/** THE YEAR on the ground, each frame, and the weather's wet and frost on it: on the continuous surface only. @see world/calendar groundSeason, world/weather groundAt */
/** `at once`: drawn the next frame, not when the still view's copy is next made — the editor's slider. @see TimeSlider */
/** What lies along the way the fronts cross: the way (cells, a unit), where along it the first of four reckonings is, how far the four reach, and each. */
export type GroundFront = { axis: readonly [number, number]; from: number; reach: number; at: readonly { snow: number; wet: number; frost: number }[] };

export function seasonGround(gm: GroundMesh, s: { bloom: number; dry: number; brown: number; snow: number } | null, yearShare = 0.3, wet = 0, frost = 0, atOnce = false, front: GroundFront | null = null) {
  const moved = () => { gm.uniforms.update(); if (atOnce) gm.rev++; else gm.drift++; };
  // WHAT LIES ALONG THE FRONTS' WAY (in 64ths, as below): the four reckonings, or the one everywhere.
  {
    const U = gm.uniforms.uniforms as Record<string, Float32Array>, q = (v: number) => Math.round(v * 64) / 64;
    let changed = false;
    const put = (a: Float32Array, k: number, v: number) => { const f = Math.fround(v); if (a[k] !== f) { a[k] = f; changed = true; } };
    ["uLieA", "uLieB", "uLieC", "uLieD"].forEach((name, k) => {
      const at = front?.at[k];
      put(U[name], 0, q(s ? (at ? at.snow : s.snow) : 0)); put(U[name], 1, q(at ? at.wet : wet)); put(U[name], 2, q(at ? at.frost : frost));
    });
    put(U.uLieAxis, 0, front ? front.axis[0] : 1); put(U.uLieAxis, 1, front ? front.axis[1] : 0); put(U.uLieAxis, 2, front ? front.from : 0); put(U.uLieAxis, 3, front ? 1 / front.reach : 1);
    if (changed) moved();
  }
  const m = gm.uniforms.uniforms.uMode as Float32Array;
  // (The year's share, for the fields: a step a day; the ground's wet and frost in 64ths: so the uniforms are not sent each frame.)
  // (The year's share as the array will hold it: a 120th is no exact single-precision number, and held against
  // the longer one it was never the same — the uniforms were sent, and the ground's copy thrown away, every frame.)
  const ys = Math.fround(Math.floor(yearShare * 120) / 120), wq = Math.round(wet * 64) / 64, fq = Math.round(frost * 64) / 64;
  if (m[1] !== ys || m[2] !== wq || m[3] !== fq) { m[1] = ys; m[2] = wq; m[3] = fq; moved(); }
  const u = gm.uniforms.uniforms.uSeason as Float32Array;
  // (In 128ths, as the wet and the frost are: the year moves them every frame by less than can be seen, and each
  // move is the still view's copy of the ground thrown away. @see ground-cache.ts)
  const q = (v: number) => Math.round(v * 128) / 128;
  const b = s ? q(s.bloom) : 0, d = s ? q(s.dry) : 0, r = s ? q(s.brown) : 0, w = s ? q(s.snow) : 0;
  if (u[0] === b && u[1] === d && u[2] === r && u[3] === w) return;
  u[0] = b; u[1] = d; u[2] = r; u[3] = w;
  moved();
}

export function destroyGroundMesh(gm: GroundMesh) {
  for (const f of gm.gone) f();
  gm.gone.length = 0;
  if (surfaces.get(gm.grid)?.source === gm.edgeSource) surfaces.delete(gm.grid);
  const shapes = gm.wide.map((m) => m.geometry);
  for (const m of gm.drawn) { m.parent?.removeChild(m); m.destroy(); }
  for (const g of shapes) g.destroy(true);
  gm.meshes.length = 0; gm.wide.length = 0; gm.drawn.length = 0; gm.chunks.length = 0;
  gm.source.destroy();
  gm.shadeSource.destroy();
  gm.tintSource.destroy();
  gm.blank.destroy();
  // (The water's layer reads this too, and goes in the same teardown: destroyed once this frame is done with it.)
  const shared = gm.edgeSource;
  setTimeout(() => shared.destroy(), 500);
}

// ─── THE SHADER ──────────────────────────────────────────────────────────────

let program: { gpu: GpuProgram; gl: GlProgram } | null = null;
/** The rock's relief (@see rock-texture), one picture for every map: made when first asked for, repeating, with its smaller copies for far off. */
let rock: BufferImageSource | null = null;
/**
 * THE LOTS, as a picture: `hash` of every cell of a block 256 a side — the shader's own lots (@see WGSL `hash`), so
 * a noise read from it is the noise worked out, the first 256 cells each way, and the same kind of noise past them.
 */
let noise: BufferImageSource | null = null;
function noiseSource(): BufferImageSource {
  if (noise) return noise;
  const lot = (x: number, y: number) => {
    let h = (Math.imul(x, 1664525) + Math.imul(y, 1013904223)) >>> 0;
    h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0; h ^= h >>> 16;
    return Math.round(((h >>> 0) / 4294967295) * 255);
  };
  // (Red the shader's own lot of the cell, which a noise is read from; the other three, lots of their own, for
  // what wants several of a cell at one look: a blade of grass.)
  const px = new Uint8Array(256 * 256 * 4);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const o = (y * 256 + x) * 4;
    px[o] = lot(x, y); px[o + 1] = lot(x + 17, y + 3); px[o + 2] = lot(x + 5, y + 29); px[o + 3] = lot(x + 23, y + 11);
  }
  return noise = new BufferImageSource({ resource: px, width: 256, height: 256, format: "rgba8unorm", scaleMode: "linear", addressMode: "repeat" });
}
const rockSource = () => rock ??= new BufferImageSource({ resource: rockPicture(), width: ROCK_W, height: ROCK_H, format: "rgba8unorm", scaleMode: "linear", mipmapFilter: "linear", addressMode: "repeat", autoGenerateMipmaps: true });

/** The mode word of {@link GroundMesh.cacheU}: 0 worked out, 1 the copy being made, 2 read from the copy. */
export const cacheUniforms = () => oncePerRender(new UniformGroup({ uCacheMode: { value: new Float32Array([0, 0, 0, 0]), type: "vec4<f32>" }, uCacheShift: { value: new Float32Array([0, 0, 1, 0]), type: "vec4<f32>" } }));

/** The ground's shader over `gm`'s textures, its colour taken as `cacheU` says (the mesh's own, unless given). @see ground-cache.ts */
export function groundShader(gm: GroundMesh, cacheU: UniformGroup = gm.cacheU): Shader {
  program ??= {
    gpu: GpuProgram.from({
      vertex: { source: WGSL, entryPoint: "mainVertex" },
      fragment: { source: WGSL, entryPoint: "mainFragment" },
      name: "ground",
      // Written out, not left to Pixi, which would have every texture filterable: the drawn surface is floats,
      // fetched and never filtered, and a filterable binding will not take it. @see water-gpu.ts gpuLayout
      layout: [{ globalUniforms: 0 }, { localUniforms: 0 }, { ground: 0, uCells: 1, uEdges: 2, uShade: 3, uTint: 4, gcache: 5, uCache: 6, uShadeSampler: 7, uRock: 8, uRockSampler: 9, uNoise: 10 }],
      gpuLayout: [
        [{ binding: 0, visibility: 3, buffer: { type: "uniform" } }],
        [{ binding: 0, visibility: 3, buffer: { type: "uniform" } }],
        [
          { binding: 0, visibility: 2, buffer: { type: "uniform" } },
          { binding: 1, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 2, visibility: 2, texture: { sampleType: "unfilterable-float", viewDimension: "2d", multisampled: false } },
          { binding: 3, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 4, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 5, visibility: 2, buffer: { type: "uniform" } },
          { binding: 6, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 7, visibility: 2, sampler: { type: "filtering" } },
          { binding: 8, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
          { binding: 9, visibility: 2, sampler: { type: "filtering" } },
          { binding: 10, visibility: 2, texture: { sampleType: "float", viewDimension: "2d", multisampled: false } },
        ],
      ],
    }),
    gl: GlProgram.from({ vertex: GLSL_VERTEX, fragment: GLSL_FRAGMENT, name: "ground" }),
  };
  return syncOnce(new Shader({ gpuProgram: program.gpu, glProgram: program.gl, resources: { ground: gm.uniforms, uCells: gm.source, uEdges: gm.edgeSource, uShade: gm.shadeSource, uShadeSampler: gm.shadeSource.style, uTint: gm.tintSource, gcache: cacheU, uCache: gm.blank, uRock: rockSource(), uRockSampler: rockSource().style, uNoise: noiseSource() } }));
}

/*
 * THE LOOK, the same in both languages, function for function.
 *
 * Colours from the sheet's own tiles, measured, so nothing jumps: grass top
 * (138,181,73) and its lip (124,163,64); dirt (186,140,93); sand (216,209,158)
 * and its lip (194,188,142); earth on the lit face (167,125,83), the shaded
 * one (129,96,62).
 *
 * `fp`: how many cells one pixel covers. Detail at a frequency F (per cell)
 * shows only while F·fp is well under one, and fades out before it would
 * shimmer — so far off the ground is calm colour, close up it is grass.
 */

const WGSL = /* wgsl */ `
struct GlobalUniforms {
  uProjectionMatrix: mat3x3<f32>,
  uWorldTransformMatrix: mat3x3<f32>,
  uWorldColorAlpha: vec4<f32>,
  uResolution: vec2<f32>,
};
@group(0) @binding(0) var<uniform> globalUniforms : GlobalUniforms;
struct LocalUniforms {
  uTransformMatrix: mat3x3<f32>,
  uColor: vec4<f32>,
  uRound: f32,
};
@group(1) @binding(0) var<uniform> localUniforms : LocalUniforms;
struct Ground { uMap: vec4<f32>, uMode: vec4<f32>, uSeason: vec4<f32>, uLieAxis: vec4<f32>, uLieA: vec4<f32>, uLieB: vec4<f32>, uLieC: vec4<f32>, uLieD: vec4<f32> };
@group(2) @binding(0) var<uniform> ground : Ground;
@group(2) @binding(1) var uCells : texture_2d<f32>;
@group(2) @binding(2) var uEdges : texture_2d<f32>;
@group(2) @binding(3) var uShade : texture_2d<f32>;
@group(2) @binding(7) var uShadeSampler : sampler;
@group(2) @binding(4) var uTint : texture_2d<f32>;
@group(2) @binding(8) var uRock : texture_2d<f32>;
@group(2) @binding(9) var uRockSampler : sampler;
@group(2) @binding(10) var uNoise : texture_2d<f32>;
// WHAT LIES at a point of the map — snow, wet, frost: the weather crosses the map as fronts, so it is reckoned at
// four places along their way and taken between them. @see world/weather groundOver
fn lieAt(p: vec2<f32>) -> vec3<f32> {
  let x = clamp((dot(p, ground.uLieAxis.xy) - ground.uLieAxis.z) * ground.uLieAxis.w, 0.0, 1.0) * 3.0;
  let ab = mix(ground.uLieA.xyz, ground.uLieB.xyz, smoothstep(0.0, 1.0, x));
  let cd = mix(ground.uLieC.xyz, ground.uLieD.xyz, smoothstep(2.0, 3.0, x));
  return mix(ab, cd, smoothstep(1.0, 2.0, x));
}
// THE STILL VIEW'S COPY. While nothing the ground draws has changed since the last frame, its colour is read back
// from the copy made of it then, a pixel for a pixel, in place of being worked out again. @see ground-cache.ts
struct GCache { uCacheMode: vec4<f32>, uCacheShift: vec4<f32> };
@group(2) @binding(5) var<uniform> gcache : GCache;
@group(2) @binding(6) var uCache : texture_2d<f32>;

struct VSOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) vGround: vec2<f32>,
  @location(1) vWall: vec2<f32>,
  @location(2) vTint: vec4<f32>,
  @location(3) vWorld: vec2<f32>,
  @location(4) vSteep: f32,
};

@vertex
fn mainVertex(@location(0) aPosition: vec2<f32>, @location(1) aGround: vec2<f32>, @location(2) aWall: vec2<f32>, @location(3) aSteep: f32) -> VSOutput {
  let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
  var out: VSOutput;
  out.position = vec4<f32>((mvp * vec3<f32>(aPosition, 1.0)).xy, 0.0, 1.0);
  out.vGround = aGround;
  out.vWorld = aPosition;
  out.vWall = aWall;
  out.vSteep = aSteep;
  out.vTint = localUniforms.uColor * globalUniforms.uWorldColorAlpha;
  return out;
}

fn hash(p: vec2<i32>) -> f32 {
  var h = bitcast<u32>(p.x) * 1664525u + bitcast<u32>(p.y) * 1013904223u;
  h = h ^ (h >> 16u); h = h * 0x7feb352du; h = h ^ (h >> 15u); h = h * 0x846ca68bu; h = h ^ (h >> 16u);
  return f32(h) / 4294967295.0;
}
// A NOISE IS ONE LOOK AT A PICTURE of the lots (@see noiseSource): the four round the point, taken between by the
// picture's own filtering, the point moved within its cell so the taking is eased as it was. Worked out — four
// lots, a few sums each — it was most of what the ground cost: a pixel of grass asks for dozens of noises.
fn vnoise(p: vec2<f32>) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return textureSampleLevel(uNoise, uRockSampler, (i + u + 0.5) * (1.0 / 256.0), 0.0).r;
}
// Octaves turned against each other, so the lattice of no one of them lines up into a grid.
fn fbm(p: vec2<f32>) -> f32 {
  let q = vec2<f32>(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8);
  let r = vec2<f32>(p.x * 0.28 + p.y * 0.96, p.y * 0.28 - p.x * 0.96);
  return vnoise(p) * 0.5 + vnoise(q * 2.03 + 17.0) * 0.3 + vnoise(r * 4.1 + 41.0) * 0.2;
}
// How much of a detail at frequency f (per cell) shows at fp cells a pixel.
fn shows(f: f32, fp: f32) -> f32 { return 1.0 - smoothstep(0.12, 0.45, f * fp); }

fn cellAt(c: vec2<i32>) -> vec4<f32> {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) { return vec4<f32>(0.0); }
  return textureLoad(uCells, c, 0) * 255.0;
}
// A cell's ramp rise in half steps, from its flags.
fn riseOf(c: vec4<f32>) -> f32 { return floor((c.z - 128.0 * step(127.5, c.z) + 0.5) / 16.0); }

// THE SUN: which way the light comes from, along the ground — from the screen's left and a little above it, as
// every baked thing is lit — and how many tiles of shadow a half step of height throws.
const SUN = vec2<f32>(${SUN_SRC});
const SHADOW_RUN = ${SHADOW_RUN_SRC};
const SHADOW_DEPTH = ${SHADOW_DEPTH_SRC};
// A cell's height in half steps, a ramp's at its middle.
fn topOf(c: vec4<f32>) -> f32 { return c.y - 128.0 + riseOf(c) * 0.5; }
// A cell's drawn corners (0,0), (1,0), (1,1), (0,1), half steps. @see surfaceOf
fn edgesAt(c: vec2<i32>) -> vec4<f32> { return textureLoad(uEdges, vec2<i32>(c.x * 2, c.y), 0); }
// HOW MUCH OF THE SUN IS KEPT OFF a point at height h by the ground toward it: the ray walked a cell boundary at
// a time, each cell it enters asked whether it stands over the ray there. Soft, and softer the further it falls;
// and only from ground that stands well over the point — a bank's own fall is lit by its slope, not shadowed in wedges.
// The water's level a cell was told for the beach; one told none, a little under the asker's own. @see writeEdges
fn levelAt(c: vec2<i32>, own: f32) -> f32 {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  let v = textureLoad(uEdges, vec2<i32>(clamp(c.x, 0, n.x - 1) * 2 + 1, clamp(c.y, 0, n.y - 1)), 0).z;
  return select(own - 0.35, v, v > -900.0);
}
// The same, and beside it whether the cell has standing water of its own (1 or 0).
fn levelWetAt(c: vec2<i32>, own: f32) -> vec2<f32> {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  let v = textureLoad(uEdges, vec2<i32>(clamp(c.x, 0, n.x - 1) * 2 + 1, clamp(c.y, 0, n.y - 1)), 0);
  return vec2<f32>(select(own - 0.35, v.z, v.z > -900.0), select(0.0, 1.0, i32(v.w + 0.5) % 4 == 2));
}
fn shadowAt(p: vec2<f32>, h: f32) -> f32 {
  // Worked out when the ground was (@see bakeShade): the four answers round the point, blended — by the sampler.
  // NOT FOUR FETCHES BLENDED BY HAND, as it was: on Apple GPUs in Chrome that froze the GPU, which macOS then
  // restarted, taking the page's device and the whole browser's drawing with it. @see uShadeSampler
  return textureSampleLevel(uShade, uShadeSampler, p / ground.uMap.xy, 0.0).r;
}
// THE SHADE AT THE FOOT OF HIGHER GROUND: darker close under it, and the more the higher it stands.
fn contactAt(p: vec2<f32>, h: f32) -> f32 {
  let cell = vec2<i32>(floor(p));
  var a = 0.0;
  // (Only the cells on the sides it is near: none reaches further than 0.46 of a tile.)
  let f = p - floor(p);
  let side = vec2<i32>(select(select(0, 1, f.x > 0.54), -1, f.x < 0.46), select(select(0, 1, f.y > 0.54), -1, f.y < 0.46));
  for (var j = 0; j < 3; j++) {
    {
      let dx = select(side.x, 0, j == 1); let dy = select(side.y, 0, j == 0);
      if (dx == 0 && dy == 0) { continue; }
      if (j == 2 && (dx == 0 || dy == 0)) { continue; }
      let n = cell + vec2<i32>(dx, dy);
      let c = cellAt(n);
      if (c.w < 0.5) { continue; }
      // (Only under a cliff: a bank comes down to meet it.)
      let up = c.y - 128.0 - h;
      if (up < 3.5) { continue; }
      let lo = vec2<f32>(n);
      let d = length(p - clamp(p, lo, lo + 1.0));
      let reach = 0.16 + 0.05 * min(up, 6.0);
      let k = 1.0 - smoothstep(0.0, reach, d);
      a = max(a, k * k * min(1.0, 0.45 + up * 0.14));
    }
  }
  return a;
}
// A colour as the sun and the ground round it leave it.
// THE LIGHT ON A SLOPE, AND IN A HOLLOW (k: a top's light, over 0 toward the sun): not only brighter and darker —
// warm where the sun is on it, cool where it is turned away or lies low. @see cornerLight, hollowAt
fn sloped(col: vec3<f32>, k: f32) -> vec3<f32> {
  let lit = clamp(k * 2.4, 0.0, 1.0); let dim = clamp(-k * 2.0, 0.0, 1.0);
  return col * (1.0 + k * 0.95) * mix(vec3<f32>(1.0), vec3<f32>(1.03, 1.0, 0.93), lit) * mix(vec3<f32>(1.0), vec3<f32>(0.92, 0.95, 1.03), dim);
}
// THE LAND'S OWN TONE over its grass and earth: deeper and sunnier by turns over a long way; lusher down by standing
// water (near: 1 at its level, 0 a few half steps over it); drier on a slope that faces the sun (k).
fn toned(col: vec3<f32>, p: vec2<f32>, near: f32, k: f32) -> vec3<f32> {
  let far = vnoise(p * 0.07 + 60.0);
  var c = col * mix(vec3<f32>(0.88, 0.97, 0.82), vec3<f32>(1.06, 1.03, 0.88), smoothstep(0.32, 0.68, far));
  c = mix(c, c * vec3<f32>(0.74, 0.94, 0.66), near * 0.75);
  return mix(c, c * vec3<f32>(1.13, 1.05, 0.78), smoothstep(0.08, 0.3, k) * 0.28 * (1.0 - near));
}
// STONES IN THE GRASS, close up: a few a tile, each a pale lump lit from the sun's side with a dark foot — only as
// near as one can be told from the grass.
fn stonesOver(col: vec3<f32>, p: vec2<f32>, fp: f32) -> vec3<f32> {
  let near = shows(26.0, fp);
  if (near <= 0.0) { return col; }
  let g = p * 5.0; let gi = vec2<i32>(floor(g));
  let r = hash(gi + vec2<i32>(23, 61));
  // (Few, and in scatters: where a slow noise says the ground is stony.)
  if (r < 0.985 - 0.2 * smoothstep(0.55, 0.75, vnoise(p * 0.45 + 7.0))) { return col; }
  let ctr = vec2<f32>(gi) + vec2<f32>(hash(gi + vec2<i32>(7, 2)), hash(gi + vec2<i32>(2, 13))) * 0.6 + 0.2;
  let d = (g - ctr) * vec2<f32>(1.0, 1.5);
  let size = 0.07 + 0.11 * hash(gi + vec2<i32>(31, 5));
  let body = 1.0 - smoothstep(size * 0.75, size, length(d));
  let foot = (1.0 - smoothstep(size * 0.9, size * 1.6, length(d - vec2<f32>(0.03, 0.03)))) * 0.35;
  let tone = vec3<f32>(0.78, 0.77, 0.73) * (0.85 + 0.25 * hash(gi + vec2<i32>(3, 47))) * (1.0 - 0.35 * smoothstep(-size, size, d.x + d.y));
  return mix(col * (1.0 - foot * near), tone, body * near);
}
// THE SHORE'S OWN: along a beach a dark line of what the water left at its highest, and pebbles in the sand close up.
// (over: how far over the water's level, half steps; sandy: how much of a beach it is.)
fn strandOver(col: vec3<f32>, p: vec2<f32>, over: f32, sandy: f32, fp: f32) -> vec3<f32> {
  let line = exp(-pow((over - 0.2) / 0.045, 2.0)) * (0.35 + 0.65 * vnoise(p * 5.0 + 3.0)) * sandy * shows(8.0, fp);
  var c = mix(col, col * vec3<f32>(0.5, 0.47, 0.38), line * 0.7);
  let near = shows(34.0, fp);
  if (near > 0.0) {
    let g = p * 11.0; let gi = vec2<i32>(floor(g));
    if (hash(gi + vec2<i32>(11, 29)) > 0.82) {
      let ctr = vec2<f32>(gi) + vec2<f32>(hash(gi + vec2<i32>(4, 9)), hash(gi + vec2<i32>(9, 4))) * 0.6 + 0.2;
      let d = length((g - ctr) * vec2<f32>(1.0, 1.4));
      let tone = mix(vec3<f32>(0.5, 0.49, 0.47), vec3<f32>(0.82, 0.8, 0.74), hash(gi + vec2<i32>(6, 6)));
      c = mix(c, tone, (1.0 - smoothstep(0.1, 0.16, d)) * near * 0.85);
    }
  }
  return c;
}
fn relit(col: vec3<f32>, p: vec2<f32>, h: f32, foot: bool) -> vec3<f32> {
  var c = mix(col, col * vec3<f32>(${SHADOW_TINT_SRC}), shadowAt(p, h) * SHADOW_DEPTH);
  if (foot) { c = c * (1.0 - 0.34 * contactAt(p, h)); }
  return c;
}
// (Folded back past the texture's end: a texel off either end is the one at it, as a clamp had it. @see TINT_SPAN)
fn tintAt(c: vec2<i32>, n: vec2<i32>) -> vec3<f32> { let m = ((c % (n * 2)) + n * 2) % (n * 2); return textureLoad(uTint, min(m, n * 2 - vec2<i32>(1) - m), 0).rgb; }
// The grass's own green here, field by field: worked out once a map (@see bakeTint), the four answers round the point blended.
fn grassBase(p: vec2<f32>) -> vec3<f32> {
  let n = vec2<i32>(textureDimensions(uTint));
  let q = p * ${SHADE}.0 - 0.5;
  let c = vec2<i32>(floor(q)); let f = q - floor(q);
  return seasonGrass(mix(mix(tintAt(c, n), tintAt(c + vec2<i32>(1, 0), n), f.x), mix(tintAt(c + vec2<i32>(0, 1), n), tintAt(c + vec2<i32>(1, 1), n), f.x), f.y), p);
}
// THE GRASS THROUGH THE YEAR: fresher in spring, straw in patches in summer, gone over from autumn till it greens.
fn seasonGrass(c: vec3<f32>, p: vec2<f32>) -> vec3<f32> {
  let s = ground.uSeason;
  if (s.x + s.y + s.z <= 0.0) { return c; }
  let patchy = fbm(p * 0.3 + 91.0);
  var g = mix(c, c * vec3<f32>(1.02, 1.05, 0.95) + vec3<f32>(0.005, 0.012, 0.0), s.x * 0.5);
  // (Straw in patches, the rest still green: a dry summer, not a dead one.)
  g = mix(g, vec3<f32>(0.71, 0.67, 0.39) * (0.86 + 0.28 * patchy), min(s.y, 1.0) * smoothstep(0.38, 0.78, patchy) * 0.65);
  // (Past one, a drought: scorched brown over most of it, only the hollows still green.)
  g = mix(g, vec3<f32>(0.6, 0.5, 0.3) * (0.85 + 0.3 * patchy), max(s.y - 1.0, 0.0) * smoothstep(0.15, 0.5, patchy) * 0.85);
  g = mix(g, vec3<f32>(0.5, 0.48, 0.31) * (0.9 + 0.2 * patchy), s.z * (0.35 + 0.35 * patchy));
  return g;
}
// SNOW AS IT LIES, shaped and lit: a surface of its own, not a flat white. Its height soft rolls, each point lit
// by its own slope toward the sun — warm where it faces it, the sky's blue where it turns away. Close up, dry
// stalks through it in tufts, drawn as the grass's blades are; and on the lit slopes a glint, a point with a star's
// arms. (Every slope worked out, not differenced: noise differenced shows its lattice. What cannot show at this
// zoom is not worked out. Mounds over the buried tussocks, lit and shaded, read as snowballs.)
const SNOW_LIT = vec3<f32>(1.0, 0.99, 0.975);
const SNOW_SKY = vec3<f32>(0.73, 0.8, 0.925);
const SNOW_STRAW = vec3<f32>(0.6, 0.53, 0.36);
fn snowAt(p: vec2<f32>, fp: f32) -> vec3<f32> {
  let warp = fbm(p * 0.22 + 13.0);
  var grad = vec2<f32>(0.0);
  // SOFT ROLLS: the ground's own lie under it, rounded over — three gentle waves across one another, their lines
  // bent, so no way is the wind's. (Ridges all one way read as a desert's dunes.)
  let r1 = shows(3.0, fp);
  if (r1 > 0.0) {
    for (var i = 0; i < 3; i++) {
      let fi = f32(i);
      let dir = vec2<f32>(cos(fi * 2.1 + 0.4), sin(fi * 2.1 + 0.4));
      let fr = 0.9 + fi * 0.75;
      let ph = dot(p, dir) * fr + warp * 6.0 + fi * 1.7;
      grad = grad + dir * (0.02 / (1.0 + fi * 0.6) * fr * cos(ph) * r1);
    }
  }
  // THE TUFTS the stalks stand in: in a turned grid some 0.9 of a tile, clustered; each wholly within its own cell
  // (one spilling over was cut off square by the next cell's edge).
  var core = 0.0;
  let r3 = shows(16.0, fp);
  if (r3 > 0.0) {
    let w = vec2<f32>(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6) * 1.1;
    let c = vec2<i32>(floor(w)); let f = fract(w);
    if (hash(c + vec2<i32>(3, 71)) < smoothstep(0.15, 0.6, vnoise(p * 0.45 + 61.0)) * 0.85) {
      let ctr = vec2<f32>(hash(c + vec2<i32>(11, 5)), hash(c + vec2<i32>(2, 17))) * 0.4 + 0.3;
      // (As big as it likes, up to what keeps it inside: 0.8 its squash along x.)
      let room = min(0.8 * min(ctr.x, 1.0 - ctr.x), min(ctr.y, 1.0 - ctr.y)) / 1.2;
      let rad = mix(0.08, room, 0.35 + 0.65 * hash(c + vec2<i32>(19, 23)));
      let d = f - ctr;
      let k = (d.x * d.x * 0.64 + d.y * d.y) / (rad * rad);
      if (k < 1.0) {
        core = 1.0 - smoothstep(0.0, 0.55, k);
      }
    }
  }
  // LIT by its slope: the sun from SUN, some way up the sky.
  let L = normalize(vec3<f32>(normalize(SUN) * 0.78, 0.62));
  let n = normalize(vec3<f32>(-grad * 4.0, 1.0));
  let lit = clamp(0.62 + (max(dot(n, L), 0.0) - L.z) * 1.5, 0.0, 1.0);
  var col = mix(SNOW_SKY, SNOW_LIT, lit);
  col = col * (0.985 + 0.03 * warp);
  col = col * (1.0 + (vnoise(p * 44.0) - 0.5) * 0.03 * shows(44.0, fp));
  // THE GLINTS, on what faces the sun.
  let gs = shows(14.0, fp);
  if (gs > 0.0) {
    let g = p * 14.0; let gc = vec2<i32>(floor(g));
    if (hash(gc) > 0.978) {
      let o = vec2<f32>(hash(gc + vec2<i32>(7, 3)), hash(gc + vec2<i32>(1, 9))) * 0.5 + 0.25;
      let dd = abs(fract(g) - o);
      let dot0 = 1.0 - smoothstep(0.035, 0.1, length(dd));
      let arms = max((1.0 - smoothstep(0.01, 0.028, dd.x)) * (1.0 - smoothstep(0.04, 0.36, dd.y)), (1.0 - smoothstep(0.01, 0.028, dd.y)) * (1.0 - smoothstep(0.04, 0.36, dd.x))) * shows(30.0, fp);
      // (A crystal flashing in the sun: white, or a touch of ice blue, gold or rose.)
      let tint = hash(gc + vec2<i32>(13, 31));
      let flash = select(select(select(vec3<f32>(1.0), vec3<f32>(0.72, 0.92, 1.0), tint > 0.55), vec3<f32>(1.0, 0.9, 0.62), tint > 0.75), vec3<f32>(1.0, 0.78, 0.88), tint > 0.9);
      col = mix(col, flash, max(dot0, arms * 0.7) * smoothstep(0.4, 0.7, lit) * gs);
    }
  }
  // THE STALKS through it, close up.
  let bf = shows(BLADE_F, gScreenFp);
  if (bf > 0.0) {
    let dens = min(0.5, core * 0.2 * smoothstep(0.3, 0.7, vnoise(p * 1.7 + 3.0)));
    if (dens > 0.02) { col = mix(col, blades(SNOW_STRAW, 0.7, dens, col, false, vec2<f32>(0.0), 0.0).rgb, bf); }
  }
  return col;
}
// THE CANOPY over a point, 0–1: each cell's (@see writeEdges), blended between their middles.
fn canopyCell(c: vec2<i32>) -> f32 {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) { return 0.0; }
  return (floor((textureLoad(uEdges, vec2<i32>(c.x * 2 + 1, c.y), 0).w + 0.5) / 32.0) % 8.0) / 7.0;
}
// Whether a cell is a farm's field. @see writeEdges
fn fieldCell(c: vec2<i32>) -> bool {
  return (floor((textureLoad(uEdges, vec2<i32>(c.x * 2 + 1, c.y), 0).w + 0.5) / 256.0) % 2.0) > 0.5;
}
// A FIELD through the year (uMode.y its share), over the ground it was (base). The fields are PARCELS a few cells
// across, each its own crop and its own way of ploughing — wheat, barley, rape, maize, kale, a hay meadow — with a
// grass headland round it and a verge where the farm's land ends. Each season its own look: a fine pale tilth in
// spring, the shade between the rows of the plants over it (the crops' own sprites: @see props/crop-models),
// stubble and windrows and round bales after the cut, the plough's dark fresh furrows in
// autumn, frost lying in them in winter — each crop in its own season. (Mirrored in the GLSL below.)
fn fieldOver(base: vec3<f32>, p: vec2<f32>, fp: f32) -> vec3<f32> {
  let band = floor(p.y / 4.0);
  let q = vec2<f32>((p.x + hash(vec2<i32>(i32(band), 91)) * 3.0) / 3.0, p.y / 4.0);
  let pc = vec2<i32>(floor(q));
  let lq = q - floor(q);
  let h1 = hash(pc); let h2 = hash(pc + vec2<i32>(17, 5)); let h3 = hash(pc + vec2<i32>(3, 29));
  let edge = min(min(lq.x, 1.0 - lq.x) * 3.0, min(lq.y, 1.0 - lq.y) * 4.0);
  let y = fract(ground.uMode.y + (h2 - 0.5) * 0.03);
  let alongX = h3 > 0.5;
  let across = select(p.y, p.x, alongX);
  let along = select(p.x, p.y, alongX);
  // THE CROP: hay mown in spring; wheat, barley, rape cut in summer; maize in autumn; kale picked in winter.
  // (The same parcels and crops the harvest pays for. @see vegetation/crops)
  let kind = select(select(select(select(select(3.0, 5.0, h1 < 0.75), 4.0, h1 < 0.5), 2.0, h1 < 0.27), 1.0, h1 < 0.2), 0.0, h1 < 0.12);
  let hay = kind > 2.5 && kind < 3.5;
  let maize = kind > 3.5 && kind < 4.5;
  let kale = kind > 4.5;
  let rape = kind > 1.5 && kind < 2.5;
  let big = maize || kale;
  let fine = shows(7.0, fp);
  let finer = shows(16.0, fp);
  // ROWS: eight a tile; maize and kale, bigger plants, four. (Where the crops' patches stand them: @see vegetation/crops rowsOf)
  let rows = select(8.0, 4.0, big);
  let ra = across * rows;
  let ridge = sin(ra * 6.2831853);
  // THE SOIL by the season: a fine pale tilth in spring, dark fresh-turned furrows after the autumn plough, frost
  // lying in the furrows on a cold day.
  let tilth = 1.0 - smoothstep(0.1, 0.2, y);
  let fresh = smoothstep(0.62, 0.7, y) * (1.0 - smoothstep(0.82, 0.98, y));
  let clod = vnoise(p * 11.0 + vec2<f32>(h1 * 37.0, h3 * 19.0));
  var soil = mix(vec3<f32>(0.32, 0.22, 0.14), vec3<f32>(0.5, 0.37, 0.24), 0.5 + 0.5 * ridge * fine * (1.0 - 0.6 * tilth));
  soil = soil * (0.88 + 0.24 * clod * finer) * (0.94 + 0.12 * fbm(p * 2.3 + 7.0));
  soil = mix(soil, soil * vec3<f32>(0.78, 0.76, 0.74), fresh);
  soil = mix(soil, vec3<f32>(0.56, 0.46, 0.35) * (0.92 + 0.16 * clod), tilth * 0.4);
  soil = mix(soil, vec3<f32>(0.8, 0.82, 0.86), lieAt(p).z * (1.0 - smoothstep(-0.7, 0.3, ridge)) * 0.75 * fine);
  var grow = smoothstep(0.07, 0.22, y) * (1.0 - smoothstep(0.62, 0.68, y));
  var ripe = smoothstep(0.24, 0.34, y) * (1.0 - smoothstep(0.5, 0.55, y));
  var cut = smoothstep(0.412, 0.425, y) * (1.0 - smoothstep(0.62, 0.68, y));
  var green = select(vec3<f32>(0.3, 0.5, 0.17), vec3<f32>(0.42, 0.56, 0.22), kind > 0.5);
  var gold = select(vec3<f32>(0.86, 0.66, 0.26), vec3<f32>(0.9, 0.8, 0.48), kind > 0.5);
  if (maize) {
    grow = smoothstep(0.3, 0.45, y) * (1.0 - smoothstep(0.85, 0.9, y));
    ripe = smoothstep(0.55, 0.65, y) * (1.0 - smoothstep(0.8, 0.85, y));
    cut = smoothstep(0.672, 0.685, y) * (1.0 - smoothstep(0.85, 0.9, y));
    green = vec3<f32>(0.26, 0.5, 0.16); gold = vec3<f32>(0.78, 0.7, 0.42);
  }
  if (kale) {
    grow = smoothstep(0.6, 0.75, y) * (1.0 - smoothstep(0.915, 0.93, y));
    ripe = 0.0; cut = 0.0;
    green = vec3<f32>(0.24, 0.42, 0.38); gold = green;
  }
  // UNDER THE PLANTS (they are the crops' own sprites: @see props/crop-models): the leaves fallen and the shade
  // between the rows, closing over the soil as they grow.
  let fr = fract(ra) - 0.5;
  let cover = clamp(grow * (0.3 + 0.4 * grow), 0.0, 1.0) * mix(1.0, 0.55, abs(fr) * 2.0 * fine);
  var crop = mix(green, gold, ripe) * 0.7;
  // Rape: green, then yellow in flower in late spring, speckled where it is fullest, then the brown of its pods.
  if (rape) {
    let flower = smoothstep(0.15, 0.2, y) * (1.0 - smoothstep(0.26, 0.31, y));
    crop = mix(vec3<f32>(0.3, 0.48, 0.2), vec3<f32>(0.98, 0.88, 0.2), flower * (0.55 + 0.45 * smoothstep(0.3, 0.7, vnoise(p * 19.0))));
    crop = mix(crop, vec3<f32>(0.55, 0.5, 0.28), smoothstep(0.3, 0.38, y));
  }
  crop = crop * (0.88 + 0.24 * vnoise(p * 23.0) * shows(23.0, fp));
  var c = mix(soil, crop, cover);
  // Rows in the grown crop, and between maize's tall rows the shade they cast; the wind's sheen over ripe grain.
  c = c * (1.0 + 0.08 * ridge * fine * grow);
  if (maize) { c = c * (1.0 - 0.32 * grow * smoothstep(0.28, 0.5, abs(fr)) * fine); }
  c = c * (1.0 + 0.12 * ripe * (fbm(vec2<f32>(p.x + p.y, p.x - p.y) * vec2<f32>(0.35, 1.4)) - 0.5));
  // TRAMLINES: the tractor's wheels, two narrow lines every few rows.
  let tl = abs(fract(across / 2.4) - 0.5);
  let tram = (1.0 - smoothstep(0.02, 0.035, abs(tl - 0.06))) * grow * (1.0 - cut) * shows(14.0, fp);
  c = mix(c, soil * 0.9, tram * 0.4 * select(1.0, 0.0, hay));
  // STUBBLE once cut: short straw in fine lines the way the combine went, its wide passes, the straw left in rows.
  let swath = 0.93 + 0.1 * step(0.5, fract(across * 0.8));
  let stalks = 0.9 + 0.2 * step(0.5, fract(across * 30.0 + vnoise(p * 6.0))) * shows(30.0, fp);
  let windrow = 1.0 - smoothstep(0.03, 0.08, abs(fract(across * 0.8 + 0.25) - 0.5));
  var straw = mix(vec3<f32>(0.8, 0.71, 0.47), vec3<f32>(0.66, 0.6, 0.4), 0.5 + 0.5 * ridge * fine) * swath * stalks;
  straw = mix(straw, vec3<f32>(0.86, 0.77, 0.5), windrow * 0.5 * fine * (1.0 - smoothstep(0.44, 0.5, y)));
  c = mix(c, straw, cut * select(1.0, 0.0, hay));
  // A HAY MEADOW: tussocky grass, mown in stripes in spring and raked in rows to dry, dull and flat in winter.
  if (hay) {
    let mown = smoothstep(0.15, 0.18, y) * (1.0 - smoothstep(0.28, 0.36, y));
    let mow = 0.92 + 0.14 * step(0.5, fract(across * 0.5));
    c = mix(vec3<f32>(0.36, 0.56, 0.21), vec3<f32>(0.7, 0.68, 0.38), mown) * mow;
    c = c * (0.9 + 0.2 * vnoise(p * 17.0) * shows(17.0, fp));
    let rake = (1.0 - smoothstep(0.04, 0.1, abs(fract(across) - 0.5))) * smoothstep(0.17, 0.18, y) * (1.0 - smoothstep(0.2, 0.22, y));
    c = mix(c, vec3<f32>(0.62, 0.62, 0.32), rake * fine);
    let dull = max(smoothstep(0.7, 0.8, y), 1.0 - smoothstep(0.03, 0.1, y));
    c = mix(c, c * vec3<f32>(0.86, 0.82, 0.74), dull);
  }
  // BALES a while after the cut: round, lying where the baler dropped them, each with its shadow.
  let baleT = select(smoothstep(0.43, 0.432, y) * (1.0 - smoothstep(0.49, 0.5, y)), smoothstep(0.205, 0.207, y) * (1.0 - smoothstep(0.26, 0.27, y)), hay);
  if (baleT > 0.0 && !big) {
    let bq = vec2<f32>(along / 1.4, across / 0.8);
    let bc = vec2<i32>(floor(bq));
    let bj = vec2<f32>(hash(bc + vec2<i32>(5, 1)), hash(bc + vec2<i32>(1, 5))) - 0.5;
    let bo = (fract(bq) - 0.5 - bj * 0.4) * vec2<f32>(1.4, 0.8);
    let here = step(hash(bc + pc * vec2<i32>(7, 7) + vec2<i32>(9, 9)), 0.55) * baleT * shows(8.0, fp);
    let sh = 1.0 - smoothstep(0.085, 0.115, length(bo - vec2<f32>(0.05, 0.05)));
    c = mix(c, c * 0.6, sh * here * 0.6);
    let bd = length(bo);
    let disc = 1.0 - smoothstep(0.09, 0.105, bd);
    let lit = 0.8 + 0.35 * clamp(-(bo.x + bo.y) / 0.105, -1.0, 1.0);
    c = mix(c, vec3<f32>(0.82, 0.7, 0.4) * lit * (0.9 + 0.1 * sin(bd * 120.0)), disc * here);
  }
  c = c * (0.93 + 0.14 * fbm(p * 0.6 + 3.0));
  // THE HEADLAND round each parcel, and a verge where the farm's land ends.
  let fq = p - floor(p); let cc = vec2<i32>(floor(p));
  var rim = 1.0;
  if (!fieldCell(cc - vec2<i32>(1, 0))) { rim = min(rim, fq.x); }
  if (!fieldCell(cc + vec2<i32>(1, 0))) { rim = min(rim, 1.0 - fq.x); }
  if (!fieldCell(cc - vec2<i32>(0, 1))) { rim = min(rim, fq.y); }
  if (!fieldCell(cc + vec2<i32>(0, 1))) { rim = min(rim, 1.0 - fq.y); }
  c = mix(c, vec3<f32>(0.33, 0.47, 0.2) * (0.9 + 0.2 * vnoise(p * 13.0)), 1.0 - smoothstep(0.1, 0.16, edge));
  return mix(c, base, 1.0 - smoothstep(0.1, 0.17, rim));
}
fn canopyAt(p: vec2<f32>) -> f32 {
  let q = p - 0.5; let c = vec2<i32>(floor(q)); let f = q - floor(q);
  return mix(mix(canopyCell(c), canopyCell(c + vec2<i32>(1, 0)), f.x), mix(canopyCell(c + vec2<i32>(0, 1)), canopyCell(c + vec2<i32>(1, 1)), f.x), f.y);
}
// How thick the heath is over a cell, and at a point, blended between the cells round it. @see writeEdges
fn heathCell(c: vec2<i32>) -> f32 {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) { return 0.0; }
  return (floor((textureLoad(uEdges, vec2<i32>(c.x * 2 + 1, c.y), 0).w + 0.5) / 512.0) % 8.0) / 7.0;
}
fn heathFieldAt(p: vec2<f32>) -> f32 {
  let q = p - 0.5; let c = vec2<i32>(floor(q)); let f = q - floor(q);
  return mix(mix(heathCell(c), heathCell(c + vec2<i32>(1, 0)), f.x), mix(heathCell(c + vec2<i32>(0, 1)), heathCell(c + vec2<i32>(1, 1)), f.x), f.y);
}
// How charred a cell is, and at a point, blended between the cells round it. @see writeEdges
fn charCell(c: vec2<i32>) -> f32 {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) { return 0.0; }
  return (floor((textureLoad(uEdges, vec2<i32>(c.x * 2 + 1, c.y), 0).w + 0.5) / 4096.0) % 8.0) / 7.0;
}
fn charFieldAt(p: vec2<f32>) -> f32 {
  let q = p - 0.5; let c = vec2<i32>(floor(q)); let f = q - floor(q);
  return mix(mix(charCell(c), charCell(c + vec2<i32>(1, 0)), f.x), mix(charCell(c + vec2<i32>(0, 1)), charCell(c + vec2<i32>(1, 1)), f.x), f.y);
}
// How worn a cell is, and at a point, blended. @see writeEdges
fn wornCell(c: vec2<i32>) -> f32 {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) { return 0.0; }
  return (floor((textureLoad(uEdges, vec2<i32>(c.x * 2 + 1, c.y), 0).w + 0.5) / 32768.0) % 8.0) / 7.0;
}
fn wornFieldAt(p: vec2<f32>) -> f32 {
  let q = p - 0.5; let c = vec2<i32>(floor(q)); let f = q - floor(q);
  return mix(mix(wornCell(c), wornCell(c + vec2<i32>(1, 0)), f.x), mix(wornCell(c + vec2<i32>(0, 1)), wornCell(c + vec2<i32>(1, 1)), f.x), f.y);
}
// THE CANOPY, THE HEATH, THE CHAR AND THE WEAR at a point, together: the four are kept in the one number a cell, so
// the four cells round the point are read once for all of them — and where none of the four cells has any of them,
// which is most ground, nothing is worked out. (Each read for itself, it was sixteen readings a pixel for nothing.)
fn fieldWord(c: vec2<i32>) -> f32 {
  let n = vec2<i32>(i32(ground.uMap.x), i32(ground.uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) { return 0.0; }
  return floor(textureLoad(uEdges, vec2<i32>(c.x * 2 + 1, c.y), 0).w + 0.5);
}
fn fourOf(w: f32) -> vec4<f32> { return vec4<f32>(floor(w / 32.0) % 8.0, floor(w / 512.0) % 8.0, floor(w / 4096.0) % 8.0, floor(w / 32768.0) % 8.0) / 7.0; }
fn fieldsAt(p: vec2<f32>) -> vec4<f32> {
  let q = p - 0.5; let c = vec2<i32>(floor(q)); let f = q - floor(q);
  let a = fieldWord(c); let b = fieldWord(c + vec2<i32>(1, 0)); let d = fieldWord(c + vec2<i32>(0, 1)); let e = fieldWord(c + vec2<i32>(1, 1));
  // (Under 32 a cell's number is only its kind and its field's mark: none of the four.)
  if (max(max(a % 256.0, b % 256.0), max(d % 256.0, e % 256.0)) < 32.0 && max(max(a, b), max(d, e)) < 512.0) { return vec4<f32>(0.0); }
  return mix(mix(fourOf(a), fourOf(b), f.x), mix(fourOf(d), fourOf(e), f.x), f.y);
}
// FALLEN LEAVES in the autumn, under a wood and blown a little past its edge, browning and rotting into the winter.
fn litterOver(base: vec3<f32>, p: vec2<f32>, fp: f32) -> vec3<f32> {
  let y = ground.uMode.y;
  let fall = smoothstep(0.57, 0.66, y) * (1.0 - smoothstep(0.84, 0.95, y)) * (1.0 - lieAt(p).x);
  if (fall <= 0.0) { return base; }
  let reach = max(canopyAt(p), canopyAt(p - vec2<f32>(0.9, 0.5)) * 0.8);
  if (reach <= 0.004) { return base; }
  let k = fall * smoothstep(0.0, 0.2, reach + (fbm(p * 2.0 + 71.0) - 0.5) * 0.12);
  var leaf = mix(vec3<f32>(0.68, 0.4, 0.12), vec3<f32>(0.52, 0.25, 0.1), vnoise(p * 7.0 + 3.0));
  leaf = mix(leaf, vec3<f32>(0.4, 0.31, 0.2), smoothstep(0.68, 0.86, y));
  let sp = shows(26.0, fp);
  let spots = smoothstep(0.45, 0.75, vnoise(p * 26.0 + 9.0)) * sp + 0.45 * (1.0 - sp);
  return mix(base, leaf * (0.85 + 0.3 * vnoise(p * 41.0)), k * mix(0.35, 0.95, spots));
}
// WORN: grass trodden flat and pale, then through to bare packed earth, dark mud when it is wet. (k how worn.)
fn wornOver(base: vec3<f32>, p: vec2<f32>, fp: f32, k: f32) -> vec3<f32> {
  var earth = mix(vec3<f32>(0.42, 0.35, 0.25), vec3<f32>(0.5, 0.43, 0.32), vnoise(p * 3.0 + 7.0));
  earth = earth * (1.0 + (vnoise(p * 22.0) - 0.5) * 0.25 * shows(22.0, fp));
  earth = mix(earth, vec3<f32>(0.24, 0.19, 0.13), lieAt(p).y * 0.8);
  let rag = k + (fbm(p * 2.6 + 33.0) - 0.5) * 0.35 + (vnoise(p * 7.0 + 5.0) - 0.5) * 0.1;
  let flat = mix(base, base * vec3<f32>(1.1, 1.06, 0.84), smoothstep(0.15, 0.4, rag));
  return mix(flat, earth, smoothstep(0.42, 0.68, rag) * 0.92);
}
// BURNT GROUND: black char and grey ash, the grass coming back through it in tufts as it greens. (base: what it was.)
fn charOver(base: vec3<f32>, p: vec2<f32>, fp: f32, k: f32) -> vec3<f32> {
  var c = mix(vec3<f32>(0.09, 0.08, 0.07), vec3<f32>(0.3, 0.28, 0.26), smoothstep(0.45, 0.8, fbm(p * 2.1 + 83.0)));
  c = c * (1.0 + (vnoise(p * 24.0) - 0.5) * 0.4 * shows(24.0, fp));
  let edge = k + (fbm(p * 1.7 + 91.0) - 0.5) * 0.5 + (vnoise(p * 8.0 + 4.0) - 0.5) * 0.15;
  let green = smoothstep(0.55, 0.85, vnoise(p * 6.0 + 17.0) + (1.0 - k) * 0.6);
  return mix(base, mix(c, base, green * (1.0 - k) * 0.8), smoothstep(0.15, 0.45, edge));
}
// THE HEATH'S GROUND (m: how thick the heath is here): moor grass and peat, no more — the heath's plants stand on
// it, each a thing of its own (@see forest heathOn). Not on a steep face. THE HEATHER IS NOT DRAWN INTO THE GROUND:
// as one dark carpet it read as a stain, as cushions of colour as splotches, as a sweep of purple as paint.
fn heatherOver(col: vec3<f32>, p: vec2<f32>, fp: f32, m: f32) -> vec3<f32> {
  var y: f32 = ground.uMode.y;
  var rust: f32 = min(smoothstep(0.6, 0.7, y) + 1.0 - smoothstep(0.08, 0.16, y), 1.0);
  // Moor grass: the meadow's own grass, a little darker and duller, tawny with the cold; peat through it in patches.
  var c: vec3<f32> = col * mix(vec3<f32>(0.84, 0.88, 0.74), vec3<f32>(0.96, 0.84, 0.66), rust * 0.6);
  c = mix(c, vec3<f32>(0.3, 0.24, 0.17) * (0.9 + 0.25 * vnoise(p * 8.0 + 2.0)), smoothstep(0.62, 0.8, vnoise(p * 1.9 + 33.0)) * 0.4);
  return mix(col, c, smoothstep(0.2, 0.6, m));
}
// THE FOREST FLOOR: shaded, litter and moss over earth, more fallen leaves in autumn.
fn forestFloor(p: vec2<f32>, fp: f32) -> vec3<f32> {
  var c = mix(vec3<f32>(0.27, 0.33, 0.17), vec3<f32>(0.4, 0.33, 0.21), smoothstep(0.35, 0.7, fbm(p * 1.4 + 17.0)));
  c = mix(c, vec3<f32>(0.24, 0.38, 0.17), smoothstep(0.62, 0.8, vnoise(p * 3.1 + 5.0)) * 0.7);
  c = mix(c, vec3<f32>(0.56, 0.36, 0.16), ground.uSeason.z * smoothstep(0.35, 0.75, vnoise(p * 5.0 + 29.0)) * 0.6);
  return c * (1.0 + (vnoise(p * 16.0) - 0.5) * 0.16 * shows(16.0, fp));
}

// Blade lattice, in screen-shaped units (a cell's diamond is 2 across), and the frequency they fade in at.
const BLADE_W = 0.007;
const BLADE_H = 0.014;
const BLADE_F = 45.0;
/*
 * Blades of grass, standing up the screen. In screen-shaped space — x across,
 * y down, one unit the same length both ways — a lattice of cells each roots
 * one blade somewhere inside it: a tapered stroke rising from its root, its
 * own height, lean and shade, darker at the root than the tip and lit on its
 * left. Blades rooted lower on the screen stand in front, so the rows are
 * drawn back to front. Between them, the ground in their shadow.
 */
// Where the pixel is on the screen, in screen-shaped units, and how big a pixel
// is there, as fp would be on level ground. Blades stand on the screen, not
// the ground: a slope facing the camera is squashed on screen, and its blades
// must not be.
var<private> gScreen: vec2<f32>;
var<private> gScreenFp: f32;

// The ground point under a screen point, on level ground at height z (half steps).
fn groundAt(sp: vec2<f32>, z: f32) -> vec2<f32> {
  let sum = 2.0 * (sp.y + z * 0.25) + 1.0;
  return vec2<f32>((sum + sp.x) * 0.5, (sum - sp.x) * 0.5);
}

// Opaque over the ground between them; or, for a FRINGE, only the blades
// rooted in the cell at lo, at height z, over nothing (alpha is their cover).
fn blades(base: vec3<f32>, tuft: f32, dens: f32, under: vec3<f32>, fringe: bool, lo: vec2<f32>, z: f32) -> vec4<f32> {
  let fp = gScreenFp;
  let g = vec2<f32>(gScreen.x / BLADE_W, gScreen.y / BLADE_H);
  let gi = vec2<i32>(floor(g));
  let aa = max(fp * 0.9 / BLADE_W, 0.04);
  var col = vec4<f32>(mix(under, base * 0.8, smoothstep(0.55, 0.95, dens)), 1.0);
  if (fringe) { col = vec4<f32>(0.0); }
  for (var dy = 0; dy <= 3; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let c = gi + vec2<i32>(dx, dy);
      // (A blade's lots — where it is rooted, how long, which way it leans — are one look at the picture of lots,
      // four to a cell: worked out, they were five sums a cell, twelve cells a pixel, on every pixel of grass.)
      let lots = textureLoad(uNoise, vec2<i32>(c.x & 255, c.y & 255), 0);
      let h1 = lots.g; let h2 = lots.b; let h3 = lots.a;
      // Thinner toward the grass's edge: fewer blades, and shorter.
      if (lots.r > dens * 1.15) { continue; }
      let root = vec2<f32>(f32(c.x) + 0.2 + 0.6 * h1, f32(c.y) + h2);
      if (fringe) {
        let rg = groundAt(root * vec2<f32>(BLADE_W, BLADE_H), z) - lo;
        if (rg.x < 0.0 || rg.y < 0.0 || rg.x >= 1.0 || rg.y >= 1.0) { continue; }
      }
      let len = (1.3 + 1.5 * h3) * (0.8 + 0.4 * tuft) * mix(0.55, 1.0, dens);
      let t = (root.y - g.y) / len;
      if (t < 0.0 || t > 1.0) { continue; }
      let lean = (fract(lots.r * 7.31 + lots.a * 3.17) - 0.5) * 1.8;
      let off = g.x - (root.x + lean * t * t);
      let half = 0.34 * (1.0 - t * t);
      let cover = 1.0 - smoothstep(half - aa, half + aa, abs(off));
      if (cover <= 0.0) { continue; }
      let lit = clamp(-off / max(half, 0.05), -1.0, 1.0);
      var bc = base * mix(0.86, 1.2, t) * (0.92 + 0.16 * h1) * (1.0 + 0.1 * lit);
      bc = mix(bc, bc * vec3<f32>(1.08, 1.02, 0.8), step(0.8, h2) * 0.6);
      col = mix(col, vec4<f32>(bc, 1.0), cover);
    }
  }
  return col;
}
// Grass at density dens (1 a lawn, 0 none) over under, the ground it thins out onto.
fn grassAt(p: vec2<f32>, fp: f32, dens: f32, under: vec3<f32>) -> vec3<f32> {
  var c = grassBase(p);
  // (Where flowers stand in drifts, how thick, and of what colour: set with the meadow, read by the flowers below.)
  var drift = 0.0; var driftCol = vec3<f32>(0.0);
  // A MEADOW, NOT A LAWN: clover and tussock darker in patches, straw-pale where it has dried (more as the summer
  // dries it), and the whole combed a little one way — between a field's own tone and a tuft, where there was nothing.
  {
    // (One noise of many sizes for both, and a slow plain one to say where it has dried: a second of many sizes
    // was a fifth of a millisecond a frame, on ground that is most of what a frame costs.)
    let m1 = fbm(p * 0.9 + 17.0); let m2 = vnoise(p * 0.33 + 91.0) * 0.62 + (1.0 - m1) * 0.38;
    c = mix(c, c * vec3<f32>(0.8, 0.92, 0.76), smoothstep(0.5, 0.66, m1) * 0.5);
    c = mix(c, c * vec3<f32>(1.1, 1.05, 0.84), smoothstep(0.5, 0.64, m2) * (1.0 - smoothstep(0.5, 0.66, m1)) * 0.42 * min(1.0 + ground.uSeason.y, 1.6));
    c = c * (0.97 + 0.06 * vnoise(vec2<f32>(dot(p, vec2<f32>(0.8, 0.6)) * 1.1, dot(p, vec2<f32>(-0.6, 0.8)) * 5.0)));
    // OPEN LAND IS NOT ONE THING. LONG GRASS in stands: darker, seeded pale at its tips in summer, streaked up the
    // screen as blades are. BARE EARTH scuffed through it, a little, here and there. And FLOWERS IN DRIFTS, a few
    // tiles across, each drift one kind: white, yellow and pink in spring; poppies, cornflowers and buttercups in
    // summer; none once the grass has gone over. Far off a drift is its colour on the grass; near, its flowers.
    let yr = ground.uMode.y;
    let summer = smoothstep(0.2, 0.3, yr) * (1.0 - smoothstep(0.46, 0.56, yr));
    let stand = smoothstep(0.56, 0.7, vnoise(p * 0.27 + 71.0) * 0.6 + m1 * 0.4);
    if (stand > 0.0) {
      c = mix(c, c * vec3<f32>(0.84, 0.9, 0.7) + vec3<f32>(0.05, 0.045, 0.01) * summer, stand * 0.55);
      c = c * (1.0 + (vnoise(vec2<f32>(gScreen.x * 46.0, gScreen.y * 9.0)) - 0.5) * 0.3 * stand * shows(46.0, gScreenFp));
    }
    let bare = smoothstep(0.8, 0.95, vnoise(p * 1.3 + 19.0) * 0.55 + vnoise(p * 3.7 + 2.0) * 0.45) * (1.0 - stand);
    c = mix(c, vec3<f32>(0.5, 0.42, 0.27) * (0.9 + 0.2 * m1), bare * 0.42);
    let flowering = max(ground.uSeason.x, summer * 0.8) * (1.0 - ground.uSeason.z);
    if (flowering > 0.02) {
      drift = smoothstep(0.6, 0.74, vnoise(p * 0.19 + 7.0) * 0.6 + vnoise(p * 0.53 + 3.0) * 0.4) * flowering * (1.0 - bare);
      let kind = vnoise(p * 0.06 + 40.0);
      let spring = select(select(vec3<f32>(0.93, 0.62, 0.74), vec3<f32>(0.98, 0.86, 0.3), kind < 0.6), vec3<f32>(0.96, 0.95, 0.9), kind < 0.42);
      let high = select(select(vec3<f32>(0.98, 0.84, 0.22), vec3<f32>(0.38, 0.47, 0.88), kind < 0.6), vec3<f32>(0.86, 0.2, 0.16), kind < 0.42);
      driftCol = mix(spring, high, summer);
      // (Each flower a dot of its own as near as one can be told; further off, only a little of their colour.)
      let seen = shows(9.0, fp);
      c = mix(c, driftCol, drift * 0.14 * (1.0 - seen));
      if (seen > 0.0 && drift > 0.02) {
        let fg = p * 13.0; let fi = vec2<i32>(floor(fg));
        if (hash(fi + vec2<i32>(61, 17)) < drift * 0.8) {
          let fc = vec2<f32>(fi) + vec2<f32>(hash(fi + vec2<i32>(8, 3)), hash(fi + vec2<i32>(3, 8))) * 0.6 + 0.2;
          let fd = length((fg - fc) * vec2<f32>(1.0, 1.35));
          c = mix(c, driftCol * (0.86 + 0.28 * hash(fi + vec2<i32>(5, 5))), (1.0 - smoothstep(0.13, 0.24, fd)) * seen);
        }
      }
    }
  }
  // Clumps: tufts, a ridge of noise rather than a blur of it. (Only as near as they can be seen: what cannot show
  // at this zoom is not worked out — most of what the ground costs to draw was detail too small for its pixels.)
  var t = 0.6;
  let tufts = shows(9.0, fp);
  if (tufts > 0.0 || shows(BLADE_F, gScreenFp) > 0.0) { t = 1.0 - abs(fbm(p * 6.0) * 2.0 - 1.0); }
  c = c * (1.0 + (t - 0.6) * 0.12 * tufts);
  // Far off, thinning grass is a speckled fade onto the soil; close up, sparser blades.
  var out = c;
  if (dens < 0.999) {
    let speck = vnoise(p * 18.0 + 7.0);
    out = mix(under, c, smoothstep(0.35, 0.7, dens + (speck - 0.5) * 0.7 * shows(18.0, fp)));
  }
  // Grain: the grass too fine to see blade by blade, streaked up the screen.
  let grain = shows(30.0, gScreenFp);
  if (grain > 0.0) { out = out * (1.0 + (vnoise(vec2<f32>(gScreen.x * 90.0, gScreen.y * 25.0)) - 0.5) * 0.18 * grain * dens); }
  let bf = shows(BLADE_F, gScreenFp);
  if (bf > 0.0) { out = mix(out, blades(c, t, dens, under, false, vec2<f32>(0.0), 0.0).rgb, bf); }
  c = out;
  // (Stones in it, close up.)
  if (dens > 0.85) { c = stonesOver(c, p, fp); }
  // A daisy now and then.
  let g = p * 32.0; let gi = vec2<i32>(floor(g));
  let r = hash(gi + vec2<i32>(91, 7));
  // (In spring, many more, and of every colour; none under the snow.)
  let bloom = ground.uSeason.x;
  if (r > 0.993 - 0.035 * bloom * vnoise(p * 0.5 + 13.0) - 0.16 * drift && dens > 0.85 && lieAt(p).x < 0.5) {
    let ctr = vec2<f32>(gi) + vec2<f32>(hash(gi + vec2<i32>(3, 1)), hash(gi + vec2<i32>(5, 9))) * 0.6 + 0.2;
    let d = length(g - ctr);
    let petal = 1.0 - smoothstep(0.11, 0.16, d);
    let eye = 1.0 - smoothstep(0.04, 0.07, d);
    let hue = hash(gi + vec2<i32>(41, 3));
    var flower = select(vec3<f32>(0.97, 0.96, 0.92), vec3<f32>(0.98, 0.85, 0.35), r > 0.998);
    if (r <= 0.993) { flower = select(select(vec3<f32>(0.62, 0.5, 0.86), vec3<f32>(0.95, 0.6, 0.72), hue > 0.5), vec3<f32>(0.98, 0.86, 0.3), hue > 0.8); }
    // (In a drift, the drift's own kind, most of them.)
    if (drift > 0.05 && r <= 0.993 && hue < 0.85) { flower = driftCol * (0.9 + 0.2 * hue); }
    c = mix(c, mix(flower, vec3<f32>(0.95, 0.75, 0.2), eye), petal * shows(70.0, fp));
  }
  return c;
}
fn dirtAt(p: vec2<f32>, fp: f32) -> vec3<f32> {
  var c = vec3<f32>(186.0, 140.0, 93.0) / 255.0;
  c = c * (0.93 + 0.14 * vnoise(p * 0.8 + 11.0));
  c = c * (1.0 + (vnoise(p * 9.0 + 3.0) - 0.5) * 0.12 * shows(9.0, fp));
  // Pebbles, each lit from the up-left.
  let g = p * 11.0; let gi = vec2<i32>(floor(g));
  let r = hash(gi);
  if (r > 0.55) {
    let ctr = vec2<f32>(gi) + vec2<f32>(hash(gi + vec2<i32>(1, 3)), hash(gi + vec2<i32>(7, 2))) * 0.5 + 0.25;
    let rad = 0.12 + 0.16 * hash(gi + vec2<i32>(4, 4));
    let d = g - ctr;
    let inside = 1.0 - smoothstep(rad * 0.8, rad, length(d));
    let lit = clamp(0.5 - dot(d / rad, vec2<f32>(0.5, 0.5)), 0.0, 1.0);
    let stone = mix(vec3<f32>(0.55, 0.47, 0.40), vec3<f32>(0.80, 0.74, 0.66), hash(gi + vec2<i32>(9, 9))) * (0.8 + 0.35 * lit);
    c = mix(c, stone, inside * shows(22.0, fp));
  }
  c = c * (1.0 + (hash(vec2<i32>(floor(p * 90.0))) - 0.5) * 0.08 * shows(90.0, fp));
  return c;
}
fn sandAt(p: vec2<f32>, fp: f32) -> vec3<f32> {
  var c = vec3<f32>(216.0, 209.0, 158.0) / 255.0;
  c = c * (0.95 + 0.08 * vnoise(p * 0.6 + 23.0));
  // Ripples, wandering — as near as they show.
  let ripple = shows(9.0, fp);
  if (ripple > 0.0) { c = c * (1.0 + sin((p.x * 0.8 + p.y * 0.35 + fbm(p * 1.5) * 1.2) * 9.0) * 0.035 * ripple); }
  // Grains, and a shell here and there.
  c = c * (1.0 + (hash(vec2<i32>(floor(p * 120.0))) - 0.5) * 0.09 * shows(120.0, fp));
  let g = p * 8.0; let gi = vec2<i32>(floor(g));
  if (hash(gi + vec2<i32>(13, 2)) > 0.97) {
    let ctr = vec2<f32>(gi) + vec2<f32>(hash(gi), hash(gi + vec2<i32>(2, 2))) * 0.6 + 0.2;
    let d = length(g - ctr);
    c = mix(c, vec3<f32>(0.97, 0.93, 0.88), (1.0 - smoothstep(0.07, 0.1, d)) * shows(24.0, fp));
  }
  return c;
}

// A FRINGE: the tips of a grass cell's blades, standing up over whatever is
// behind its back edges — a pavement, a road, a building's foot, a ledge.
fn fringeColour(lo: vec2<f32>, z: f32) -> vec4<f32> {
  let bf = shows(BLADE_F, gScreenFp);
  if (bf <= 0.0) { return vec4<f32>(0.0); }
  let p = groundAt(gScreen, z);
  var c = grassBase(p);
  let t = 1.0 - abs(fbm(p * 6.0) * 2.0 - 1.0);
  c = c * (1.0 + (t - 0.6) * 0.12);
  let r = blades(c, t, 1.0, c, true, lo, z);
  return vec4<f32>(r.rgb, r.a * bf);
}

fn topColour(p: vec2<f32>, fp: f32) -> vec3<f32> {
  let cell = vec2<i32>(floor(p));
  let here = cellAt(cell);
  // PLAIN GROUND, the same stuff all round: no border within reach to look for. @see writeCell
  if (here.z > 127.5) {
    let kind = i32(here.x + 0.5);
    if (kind == 1) { return grassAt(p, fp, 1.0, vec3<f32>(0.0)); }
    if (kind == 2) { return dirtAt(p, fp); }
    if (kind == 3) { return sandAt(p, fp); }
  }
  // How strongly each material claims this point: its nearest cell at the
  // same height, near is strong, ragged by noise of its own.
  var claim = vec3<f32>(-9.0);
  // ON THE CONTINUOUS SURFACE a border is not a tile's edge: how much of each material lies round the point, the
  // nine cells weighed by a smooth bell about it, and the border where two are even — a stair of tiles a line
  // that wanders, a lone tile a round patch.
  let soft = ground.uMode.x > 0.5;
  let bf = p - floor(p);
  var bx = vec3<f32>(0.5 * (1.0 - bf.x) * (1.0 - bf.x), 0.75 - (bf.x - 0.5) * (bf.x - 0.5), 0.5 * bf.x * bf.x);
  var by = vec3<f32>(0.5 * (1.0 - bf.y) * (1.0 - bf.y), 0.75 - (bf.y - 0.5) * (bf.y - 0.5), 0.5 * bf.y * bf.y);
  var cover = vec3<f32>(0.0);
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let n = cell + vec2<i32>(dx, dy);
      let c = cellAt(n);
      let k = i32(c.x + 0.5);
      if (soft) {
        let w = bx[dx + 1] * by[dy + 1];
        if (k == 1) { cover.x = cover.x + w; }
        if (k == 2) { cover.y = cover.y + w; }
        if (k == 3) { cover.z = cover.z + w; }
        continue;
      }
      // Only ground it meets: a neighbour within a bank of it, not one over a cliff.
      if (k < 1 || k > 3 || c.y > here.y + riseOf(here) + 3.5 || c.y + riseOf(c) < here.y - 3.5) { continue; }
      let lo = vec2<f32>(n);
      let d = length(p - clamp(p, lo, lo + 1.0));
      let s = 1.0 - d / 0.42;
      if (k == 1) { claim.x = max(claim.x, s); }
      if (k == 2) { claim.y = max(claim.y, s); }
      if (k == 3) { claim.z = max(claim.z, s); }
    }
  }
  if (soft) {
    let all = max(cover.x + cover.y + cover.z, 0.0001);
    claim = select(vec3<f32>(-9.0), (cover / all * 2.0 - 1.0) * 1.2, cover > vec3<f32>(0.0));
  }
  // (Ragged only where two of them meet: a field of one thing has no border to be ragged, and most ground is that.)
  let met = step(-8.0, claim.x) + step(-8.0, claim.y) + step(-8.0, claim.z);
  if (met > 1.5) {
    claim = claim + vec3<f32>(
      (fbm(p * 3.1) - 0.5) * 0.7 + 0.05,
      (fbm(p * 2.7 + 31.0) - 0.5) * 0.7,
      (fbm(p * 1.9 + 77.0) - 0.5) * 0.6
    );
  }
  // Dirt and sand meet edge to edge. Grass does not: it thins out over
  // them, reaching a little past its border and letting the soil show
  // through a little inside it.
  let other = max(claim.y, claim.z);
  let dens = select(smoothstep(-0.35, 0.15, claim.x - other), 1.0, other < -1.0);
  var under = grassBase(p) * 0.8;
  if (dens < 0.999 || claim.x < -1.0) {
    let aa = max(fp * 2.4, 0.015);
    var wo = clamp((vec2<f32>(claim.y, claim.z) - other) / aa + 1.0, vec2<f32>(0.0), vec2<f32>(1.0));
    wo = wo / max(wo.x + wo.y, 0.0001);
    under = vec3<f32>(0.0);
    if (wo.x > 0.0) { under = under + dirtAt(p, fp) * wo.x; }
    if (wo.y > 0.0) { under = under + sandAt(p, fp) * wo.y; }
  }
  if (claim.x < -1.0 || dens <= 0.0) { return under; }
  return grassAt(p, fp, dens, under);
}

// ROCK, where the ground is too steep for earth and under the soil of a wall. Laid out ACROSS THE SCREEN AND UP IT
// (tiles) and not along the ground, so a cliff's face is as finely drawn as the level ground at its foot. ITS RELIEF
// IS A PICTURE OF HEIGHTS (@see rock-texture: beds, jointed blocks, each standing out its own distance, worn), and
// the rock is drawn with depth from it: the line of sight walked into the heights to where it meets them, so what
// stands out hides what is under it; lit by the way the rock leans there; in the shadow of what stands between it
// and the sun; dark where it is shut in. (Reckoned from noise a pixel at a time it cost more and was a smooth
// surface with lines on it.) Stains run down it; grain close up.
fn rockAt(p: vec2<f32>, z: f32, groundFp: f32) -> vec3<f32> {
  // ITS PIXEL IS THE SCREEN'S: the rock is laid across the screen, so how much of it a pixel covers is how much of
  // the screen it does — not of the ground, which on a steep face hardly moves from one pixel to the next while the
  // face runs on up the screen (read off the ground, the picture was drawn several sizes too sharp and shimmered).
  let fp = max(groundFp, gScreenFp);
  var q: vec2<f32> = vec2<f32>(p.x - p.y, (p.x + p.y) * 0.5 - z * 0.25);
  var c: vec3<f32> = mix(vec3<f32>(0.43, 0.41, 0.38), vec3<f32>(0.64, 0.6, 0.53), fbm(q * 0.55 + 13.0));
  // WHERE IN THE PATCH: across it and down it — and down it a little further or less from one stretch of a long
  // cliff to the next, so the patch does not come round again beside itself.
  var uv: vec2<f32> = vec2<f32>(q.x / 8.0, q.y / 4.0 + (vnoise(vec2<f32>(q.x * 0.13, 3.0)) - 0.5) * 0.9);
  var lod: f32 = clamp(log2(max(fp * 64.0, 1.0)), 0.0, 7.0);
  var near: f32 = shows(7.0, fp);
  // THE EYE LOOKS DOWN ON THE FACE, so what stands out from it is seen lower on the screen than where it is
  // rooted, and hides what is under it. The line of sight is walked in from the face's outermost reach to where
  // it first meets the rock — a few looks at the picture's height — and the rock is drawn as it is THERE.
  var reach: f32 = 0.7071 * 0.3 / 4.0 * near;
  var at: vec2<f32> = uv;
  if (near > 0.0) {
    var tt: f32 = 1.0;
    var was: f32 = 0.0;
    var h: f32 = 0.0;
    for (var i: i32 = 0; i < 9; i++) {
      h = textureSampleLevel(uRock, uRockSampler, uv - vec2<f32>(0.0, reach * tt), lod).b;
      if (h >= tt) { break; }
      was = h;
      tt -= 0.125;
    }
    // (Between the last look and this, where the two cross.)
    var over: f32 = h - tt;
    var under: f32 = tt + 0.125 - was;
    tt += 0.125 * clamp(over / max(over + under, 0.0001), 0.0, 1.0);
    at = uv - vec2<f32>(0.0, reach * tt);
  }
  var t: vec4<f32> = textureSampleLevel(uRock, uRockSampler, at, lod);
  // LIT from the upper left and a little from the front, by the way the rock leans there; dark where it is shut in.
  var nxy: vec2<f32> = (t.rg * 255.0 - 128.0) / 127.0;
  var n: vec3<f32> = vec3<f32>(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.0)));
  var lit: f32 = max(dot(n, vec3<f32>(-0.497, -0.616, 0.611)), 0.0);
  // AND WHAT STANDS BETWEEN IT AND THE SUN throws its shadow on it: a few looks toward the light, each higher.
  var shade: f32 = 0.0;
  if (near > 0.0) {
    for (var k: i32 = 1; k <= 4; k++) {
      var m: f32 = f32(k) * 0.07;
      var h2: f32 = textureSampleLevel(uRock, uRockSampler, at + vec2<f32>(-0.497 / 8.0, -0.616 / 4.0) * m, lod).b;
      shade = max(shade, h2 - (t.b + m * 0.611 / 0.3));
    }
    shade = smoothstep(0.0, 0.1, shade) * near;
  }
  c *= (0.4 + 0.9 * lit) * (1.0 - 0.5 * shade) * mix(1.0, t.a, 0.85) * (0.78 + 0.32 * t.b);
  // (A top that faces the sky is paler: dust and weather lie on it.)
  c = mix(c, c * 1.12 + vec3<f32>(0.025, 0.025, 0.02), smoothstep(0.25, 0.6, -nxy.y));
  // STAINS run down it.
  c *= 1.0 - 0.1 * smoothstep(0.6, 0.92, vnoise(vec2<f32>(q.x * 2.3 + vnoise(q * 0.6 + 71.0) * 1.7, q.y * 0.4) + 3.0)) * smoothstep(0.35, 0.7, fbm(q * 0.35 + 83.0));
  var fine: f32 = shows(31.0, fp);
  if (fine > 0.0) { c *= 1.0 + (vnoise(q * 31.0) - 0.5) * 0.09 * fine; }
  return c;
}

fn wallColour(p: vec2<f32>, kind: f32, depth: f32, fp: f32) -> vec3<f32> {
  // The cell this face belongs to: back across the face from where it stands.
  let back = select(vec2<f32>(0.0, 0.02), vec2<f32>(0.02, 0.0), kind < 1.5);
  let k = i32(cellAt(vec2<i32>(floor(p - back))).x + 0.5);
  let along = select(p.x, p.y, kind < 1.5);
  let lit = kind > 1.5;
  var earth = select(vec3<f32>(129.0, 96.0, 62.0), vec3<f32>(167.0, 125.0, 83.0), lit) / 255.0;
  // Strata, wavering; darker and stonier the deeper.
  let band = depth + (vnoise(vec2<f32>(along * 3.0, depth * 0.5)) - 0.5) * 0.5;
  earth = earth * (0.94 + 0.1 * vnoise(vec2<f32>(along * 1.5, band * 2.2)));
  earth = earth * (1.0 - min(depth, 8.0) * 0.025);
  let sg = vec2<f32>(along * 12.0, depth * 6.0); let si = vec2<i32>(floor(sg));
  if (hash(si + vec2<i32>(5, 1)) > 0.8) {
    let ctr = vec2<f32>(si) + vec2<f32>(hash(si), hash(si + vec2<i32>(1, 1))) * 0.5 + 0.25;
    earth = mix(earth, earth * 1.25, (1.0 - smoothstep(0.18, 0.26, length(sg - ctr))) * shows(24.0, fp));
  }
  // The root mat under grass, the slump under sand: a lip half a step deep, ragged.
  // Strands hang over the edge: a jagged hem, one strand to a column.
  let strand = hash(vec2<i32>(i32(floor(along * 60.0)), 41));
  let lipDepth = 0.6 + (vnoise(vec2<f32>(along * 9.0, 3.0)) - 0.5) * 0.4 + (strand - 0.5) * 0.3 * shows(60.0, fp);
  // (Under standing water there is no turf to hang over the edge: its bed's wall is bare.)
  let under = i32(textureLoad(uEdges, vec2<i32>(i32(floor((p - back).x)) * 2 + 1, i32(floor((p - back).y))), 0).w + 0.5) % 4 == 2;
  var col = earth;
  // ROCK below the soil: beds of it, each its own tone, a dark joint between, cracked down here and there.
  let soil = select(2.6, 3.4, k == 3) + (vnoise(vec2<f32>(along * 1.3, 9.0)) - 0.5) * 1.6;
  if (depth > soil - 0.3) {
    // (A wall's is the same rock, by how far down it: lighter on the face toward the light.)
    let rock = rockAt(p, -depth, fp) * select(0.74, 1.0, lit) * (1.0 - min(depth, 14.0) * 0.01);
    col = mix(earth, rock, smoothstep(soil - 0.3, soil + 0.15, depth + (vnoise(vec2<f32>(along * 14.0, depth * 3.0)) - 0.5) * 0.5));
  }
  if (k == 1 && depth < lipDepth && !under) {
    col = select(vec3<f32>(80.0, 112.0, 48.0), vec3<f32>(102.0, 140.0, 60.0), lit) / 255.0;
    col = col * mix(1.08, 0.8, depth / lipDepth);
    col = col * (1.0 + (vnoise(vec2<f32>(along * 70.0, depth * 1.2)) - 0.5) * 0.35 * shows(70.0, fp));
  } else if (k == 3 && depth < lipDepth) {
    col = select(vec3<f32>(160.0, 154.0, 115.0), vec3<f32>(194.0, 188.0, 142.0), lit) / 255.0;
  } else if (k == 1 && depth < lipDepth + 0.25 && !under) {
    col = earth * 0.72;
  }
  return col;
}

// THE COPY BEING MADE keeps its count in its own fourth channel, which is ADDED UP sample by sample while the colour
// is laid over (@see ground-cache.ts, the blend): a solid face that is whole adds 60 of 255 to each sample it covers
// and anything else adds all of it. So a sample under one solid face holds 60, under two 120, under three 180, a
// bare one 0, and one under a fringe or anything else 255 — and no four with a 255 among them average to 60, 120
// or 180. (A bare sample beside one under two faces does: at the map's own outline, where a hill stands before
// its rim. A pixel there, at the very edge of everything.)
@fragment
fn mainFragment(@builtin(position) vAt: vec4<f32>, @location(0) vGround: vec2<f32>, @location(1) vWall: vec2<f32>, @location(2) vTint: vec4<f32>, @location(3) vWorld: vec2<f32>, @location(4) vSteep: f32) -> @location(0) vec4<f32> {
  let c = groundColour(vAt, vGround, vWall, vTint, vWorld, vSteep);
  let cm = gcache.uCacheMode.x;
  if (cm > 0.5 && cm < 1.5) { return vec4<f32>(c.rgb, select(1.0, 60.0 / 255.0, vWall.x <= 2.5 && c.a > 0.999)); }
  return c;
}

fn groundColour(vAt: vec4<f32>, vGround: vec2<f32>, vWall: vec2<f32>, vTint: vec4<f32>, vWorld: vec2<f32>, vSteep: f32) -> vec4<f32> {
  gScreen = vWorld * ground.uMap.z;
  let fs = fwidth(gScreen);
  gScreenFp = max(fs.x, fs.y) * 1.5;
  // (A wall's second word is how far down it; a top's is its height, which is no measure of a pixel.)
  let fw = fwidth(vGround) + vec2<f32>(fwidth(vWall.y) * select(0.0, 0.5, vWall.x > 0.5));
  let fp = max(fw.x, fw.y);
  // How steep a top is here, half steps a tile: worked out a corner at a time and carried across the face, so
  // what is laid by it does not turn at every triangle's edge.
  let steep = vSteep;
  // THE STILL VIEW'S COPY (after the widths above: a derivative may not follow a branch). Only what is SOLID is
  // copied — tops and walls — and it is copied sample by sample and averaged, as the window is. It is read back
  // only where every sample of the pixel is under exactly one solid face and nothing else: the copy's fourth
  // channel says so (@see mainFragment). Two faces side by side then both lay the pixel's one averaged colour, which is what their own
  // two would have averaged to. Where one face lies over another — a crest against the ground behind — each is
  // worked out as ever. The fringe and the water's cut face are laid over whatever is behind them: always worked
  // out, and so is the ground under any pixel they touch (they are counted too, apart), since what they lay over
  // an averaged pixel is not what they would have laid over its parts.
  let cm = gcache.uCacheMode.x;
  if (cm > 0.5) {
    let solid = vWall.x <= 2.5;
    if (cm > 2.5) {
      // (THE COPY OF ANOTHER PLACE, when the view has slid or zoomed a little since it was made: read from where
      // this pixel was then, and worked out where that was off the copy's edge. @see ground-cache late)
      // SLID, by whole pixels: the copy's own pixel, by the rule of the copy in place below — what lay over what
      // at a pixel has not changed for the ground having moved.
      if (solid && gcache.uCacheShift.z == 1.0) {
        let at = vec2<i32>(vAt.xy) + vec2<i32>(gcache.uCacheShift.xy);
        let dim = vec2<i32>(textureDimensions(uCache));
        if (at.x >= 0 && at.y >= 0 && at.x < dim.x && at.y < dim.y) {
          let c = textureLoad(uCache, at, 0);
          let k = c.a * 255.0;
          let q = k / 15.0;
          if (k > 59.5 && k < 180.5 && abs(q - round(q)) < 0.034) { return vec4<f32>(c.rgb, 1.0); }
        }
      } else if (solid) {
        // ZOOMED: read between the copy's pixels, and only where the four round the point are each under whole faces
        // and nothing else — by the rule of the copy in place below, each asked on its own. (Asked of their mean,
        // only four counting the same would do: every outline of a hill against the land behind was worked out in
        // full, a millisecond of a zoom's frame on hilly ground.)
        let px = vAt.xy * gcache.uCacheShift.z + gcache.uCacheShift.xy;
        let uv = px * gcache.uCacheMode.zw;
        let rim = gcache.uCacheMode.zw * 2.0;
        if (uv.x > rim.x && uv.y > rim.y && uv.x < 1.0 - rim.x && uv.y < 1.0 - rim.y) {
          let g = textureGather(3, uCache, uShadeSampler, uv) * 255.0;
          let q = g / 15.0;
          if (all(g > vec4<f32>(59.5)) && all(g < vec4<f32>(180.5)) && all(abs(q - round(q)) < vec4<f32>(0.034))) {
            // (A mean of the four is soft, and the ground went soft at every notch of a zoom and sharp at its end.
            // Read by a curve through sixteen — nine looks — it keeps its grain.)
            let p1 = floor(px - 0.5) + 0.5;
            let f = px - p1;
            let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
            let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
            let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
            let w3 = f * f * (-0.5 + 0.5 * f);
            let w12 = w1 + w2;
            let t0 = (p1 - 1.0) * gcache.uCacheMode.zw;
            let t3 = (p1 + 2.0) * gcache.uCacheMode.zw;
            let t12 = (p1 + w2 / w12) * gcache.uCacheMode.zw;
            var s = textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t0.x, t0.y), 0.0) * (w0.x * w0.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t12.x, t0.y), 0.0) * (w12.x * w0.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t3.x, t0.y), 0.0) * (w3.x * w0.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t0.x, t12.y), 0.0) * (w0.x * w12.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t12.x, t12.y), 0.0) * (w12.x * w12.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t3.x, t12.y), 0.0) * (w3.x * w12.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t0.x, t3.y), 0.0) * (w0.x * w3.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t12.x, t3.y), 0.0) * (w12.x * w3.y);
            s += textureSampleLevel(uCache, uShadeSampler, vec2<f32>(t3.x, t3.y), 0.0) * (w3.x * w3.y);
            // (All sixteen counting the same, or the four's mean stands.)
            if (max(max(g.x, g.y), max(g.z, g.w)) - min(min(g.x, g.y), min(g.z, g.w)) < 0.5 && abs(s.a * 255.0 - g.x) < 0.25) {
              return vec4<f32>(clamp(s.rgb, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
            }
            // (Or all sixteen under whole faces, some more of them than others — a hill's outline near: each asked,
            // four at a look. Any other among them, and the four's mean stands.)
            var all16 = true;
            for (var j = 0; j < 4; j++) {
              let o = vec2<f32>(f32(j & 1), f32(j >> 1)) * 2.0 - 0.5;
              let h = textureGather(3, uCache, uShadeSampler, (p1 + o) * gcache.uCacheMode.zw) * 255.0;
              let hq = h / 15.0;
              all16 = all16 && all(h > vec4<f32>(59.5)) && all(h < vec4<f32>(180.5)) && all(abs(hq - round(hq)) < vec4<f32>(0.034));
            }
            if (all16) { return vec4<f32>(clamp(s.rgb, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0); }
            return vec4<f32>(textureSampleLevel(uCache, uShadeSampler, uv, 0.0).rgb, 1.0);
          }
        }
      }
    } else if (cm > 1.5) {
      if (solid) {
        // (60: one whole face over every sample. 120, 180: two of them one over another, or three, or some samples
        // under one and some under more — and in every case nothing else, for anything else counts 255 and no four
        // samples with a 255 among them average to these. The colour there is the nearest face's, and every face
        // under it at this pixel is hidden by that one: each lays that colour and is done. Where a hill stands
        // before the land behind it both were worked out in full, the hidden one for nothing: on hilly ground,
        // two fifths of a still frame.)
        let c = textureLoad(uCache, vec2<i32>(vAt.xy), 0);
        let k = c.a * 255.0;
        // (Any even fifteen from 60 to 180: four samples each under one, two or three whole faces, whatever the mix —
        // a pixel on the line where a hill's outline crosses the land behind is that.)
        let q = k / 15.0;
        if (k > 59.5 && k < 180.5 && abs(q - round(q)) < 0.034) { return vec4<f32>(c.rgb, 1.0); }
      }
    } else if (!solid) { return vec4<f32>(0.0); }
  }
  // THE WATER'S CUT FACE at the map's edge: its second word is how far under the surface.
  if (vWall.x > 4.5) {
    let a = 0.62 + 0.2 * smoothstep(0.0, 3.0, vWall.y);
    let c = mix(vec3<f32>(0.33, 0.53, 0.68), vec3<f32>(0.19, 0.37, 0.54), smoothstep(0.0, 5.0, vWall.y));
    return vec4<f32>(c * a, a) * vTint;
  }
  if (vWall.x > 2.5) {
    let f = fringeColour(vGround, vWall.y) * (1.0 - smoothstep(0.3, 0.7, lieAt(vGround).x));
    // Nothing, not a discard: it leaves the pixel as it was, and a discard stops tile-based GPUs shading ahead.
    if (f.a <= 0.003) { return vec4<f32>(0.0); }
    return vec4<f32>(f.rgb * f.a, f.a) * vTint;
  }
  var col: vec3<f32>;
  // A top's second word is the light on its slope, 0 on the level.
  if (vWall.x < 0.5) {
    // THE SNOW, FIRST: where it lies whole — a winter's day, most of the map — it replaces whatever the ground
    // would have been, and that is the dear part. All of it was worked out under the snow, a pixel at a time, and
    // then snow laid over every pixel of it. (None on a bed under standing water: it would show through.)
    let wetHere = i32(textureLoad(uEdges, vec2<i32>(i32(floor(vGround.x)) * 2 + 1, i32(floor(vGround.y))), 0).w + 0.5) % 4 == 2;
    var snowCover = 0.0;
    var level = textureLoad(uEdges, vec2<i32>(i32(floor(vGround.x)) * 2 + 1, i32(floor(vGround.y))), 0).z;
    // (And how much of the four cells round the point is cells with water of their own, blended likewise.)
    var wetNear = 0.0;
    // (The water's level here, blended between the cells round the point — one that was told none taken as a little
    // lower than this one — so neither the snow's line nor the sand's steps at a cell's edge.)
    if (level > -900.0) {
      let lq = vGround - 0.5; let lc = vec2<i32>(floor(lq)); let lf = lq - floor(lq);
      let l00 = levelWetAt(lc, level); let l10 = levelWetAt(lc + vec2<i32>(1, 0), level);
      let l01 = levelWetAt(lc + vec2<i32>(0, 1), level); let l11 = levelWetAt(lc + vec2<i32>(1, 1), level);
      let lw = mix(mix(l00, l10, lf.x), mix(l01, l11, lf.x), lf.y);
      level = lw.x; wetNear = lw.y;
    }
    // HOW FAR CLEAR OF STANDING WATER this point is, none to whole: by its height over the water's level, as the sand
    // goes. (By which tile has water of its own, the snow, the frost and the rain's dark stopped along the tiles'
    // edges: a saw's teeth, seen through every shallow.)
    var above = select(1.0, 0.0, wetHere);
    // (A little under the level still counts as clear: the water's edge is drawn by how much round a point is water, not
    // by height, and stops short of the level's line on a gentle bank — which was left a strip of bare earth.)
    // (And only by a cell that has water: ground under the level of a pool some cells off and a cliff up is not under it.)
    if (level > -900.0) { above = 1.0 - (1.0 - smoothstep(-0.75, -0.4, vWall.y - level)) * smoothstep(0.0, 0.3, wetNear); }
    if (lieAt(vGround).x > 0.0) {
      let lie = lieAt(vGround).x * 1.3 - 0.3 + (fbm(vGround * 1.3 + 5.0) - 0.5) * 0.7 + vWall.y * 0.008;
      snowCover = smoothstep(0.0, 0.12, lie) * (1.0 - smoothstep(2.2, 4.8, steep));
      // (None under standing water: it would show through.)
      snowCover *= above;
    }
    let buried = snowCover >= 1.0;
    // THE BEACH: by standing water, ground within a little of its level is sand, and wet where the water has it.
    // WORKED OUT FIRST, because where it is all beach — every bed under water — it replaces whatever the land
    // would have been, and the land is the dear part: the grass, the wood's floor, the heather. A flooded map
    // drew all of that under the water and then laid sand over every pixel of it.
    var beach = 0.0;
    var over = 0.0;
    var sandy = 0.0;
    if (level > -900.0 && !buried) {
      over = vWall.y - level + (fbm(vGround * 2.3 + 9.0) - 0.5) * 0.5;
      // NOT EVERY SHORE IS A BEACH: by a slow noise over the map a stretch of shore is sand, broad; or a narrow rim
      // of wet earth; or grass down to the water with earth only under it.
      let shore = fbm(vGround * 0.11 + 40.0);
      sandy = smoothstep(0.44, 0.56, shore);
      let rim = mix(mix(0.02, 0.22, smoothstep(0.26, 0.38, shore)), 0.6, sandy);
      beach = 1.0 - smoothstep(mix(-0.08, 0.15, sandy), rim, over);
    }
    col = vec3<f32>(0.0);
    if (beach < 1.0 && !buried) {
      col = toned(topColour(vGround, fp), vGround, select(0.0, 1.0 - smoothstep(0.5, 3.6, over), level > -900.0), vWall.x);
      // A STEEP BANK IS BARE: the grass gives out to earth as the ground steepens, in patches.
      if (steep > 1.2) {
        let bare = smoothstep(1.7, 3.4, steep + (fbm(vGround * 2.2 + 3.0) - 0.5) * 2.2);
        if (bare > 0.0) { col = mix(col, dirtAt(vGround, fp) * 0.88, bare * 0.85); }
      }
      // A FACE TOO STEEP FOR EARTH IS ROCK — bedded by its height, so the beds run level across a cliff — coming
      // through the bare earth as the ground steepens. (The continuous surface has no walls: this is its cliff.)
      if (steep > 3.2) {
        // (Moss and lichen on it where it is turned from the sun, in patches — by its height too: by the place on the
        // map alone a patch was drawn out down the whole face, a green stripe a tile wide.)
        let rock = rockAt(vGround, vWall.y, fp);
        let moss = smoothstep(0.0, -0.18, vWall.x) * smoothstep(0.45, 0.62, fbm(vec2<f32>((vGround.x - vGround.y) * 1.2, vWall.y * 0.5 + (vGround.x + vGround.y) * 0.6) + 53.0));
        col = mix(col, mix(rock, vec3<f32>(0.33, 0.44, 0.2) * (0.7 + 0.6 * vnoise(vGround * 7.0)), moss * 0.42), smoothstep(3.6, 6.0, steep + (fbm(vGround * 3.1 + 11.0) - 0.5) * 1.6));
      }
      // UNDER A WOOD, the forest floor, as thick as the canopy over it, ragged at its rim. @see forest.ts
      if (ground.uMode.x > 0.5) {
        let fl = fieldsAt(vGround);
        let can = fl.x;
        if (can > 0.02) { col = mix(col, forestFloor(vGround, fp), smoothstep(0.2, 0.68, can + (fbm(vGround * 1.9 + 21.0) - 0.5) * 0.4) * 0.88); }
        col = litterOver(col, vGround, fp);
        // HEATHER where the heath is, as thick as it is, ragged at its edge, grass coming through it. @see forest.ts heathAt
        let hth = fl.y;
        if (hth > 0.02) { col = heatherOver(col, vGround, fp, smoothstep(0.12, 0.5, hth + (fbm(vGround * 2.3 + 41.0) - 0.5) * 0.5) * (1.0 - smoothstep(1.6, 3.2, steep))); }
        // CHARRED where a fire went through. @see vegetation/wildfire
        let chr = fl.z;
        if (chr > 0.02) { col = charOver(col, vGround, fp, chr); }
        // WORN where the town tramples it. @see vegetation/wear
        let wrn = fl.w;
        if (wrn > 0.02) { col = wornOver(col, vGround, fp, wrn); }
        if (fieldCell(vec2<i32>(floor(vGround)))) { col = fieldOver(col, vGround, fp); }
      }
    }
    if (beach > 0.0) {
      var stuff = vec3<f32>(0.0);
      if (sandy > 0.001) { stuff = sandAt(vGround, fp) * sandy; }
      if (sandy < 0.999) { stuff = stuff + dirtAt(vGround, fp) * 0.8 * (1.0 - sandy); }
      col = mix(col, strandOver(stuff, vGround, over, sandy, fp) * mix(0.7, 1.0, smoothstep(-0.02, 0.16, over)), beach);
    }
    // AFTER RAIN (uMode.z how wet): the ground darker, the wetter. (No water of its own: standing water is the
    // water simulation's.) FROST (uMode.w) whitening it on a cold still morning. @see world/weather groundAt
    let soaked = lieAt(vGround).y;
    if (soaked > 0.01 && above > 0.0 && !buried) { col = col * (1.0 - 0.16 * soaked * above); }
    if (lieAt(vGround).z > 0.01 && above > 0.0 && !buried) {
      col = mix(col, vec3<f32>(0.84, 0.88, 0.93), above * lieAt(vGround).z * 0.5 * (0.6 + 0.4 * vnoise(vGround * 9.0)) * (1.0 - smoothstep(2.2, 4.8, steep)));
    }
    // SNOW ROUND FROZEN WATER (uLieA.w how much of the water is ice): it gathers along the ice's edge — blown
    // across the ice and caught where the bank begins — whole at the water's line and breaking up into the
    // ground a few steps on, in the same drifts and the same snow as lies anywhere (@see snowAt), so the ice
    // does not stop at a line where the land begins. RIME was tried: frost on the bank read as paint.
    let rime = ground.uLieA.w;
    if (rime > 0.01 && level > -900.0 && !buried) {
      let reach = 0.5 + 1.5 * rime;
      let near = (1.0 - smoothstep(0.0, reach, over)) * smoothstep(-0.6, -0.1, over);
      let lie = near * (0.5 + 0.9 * rime) * 1.3 - 0.3 + (fbm(vGround * 1.3 + 5.0) - 0.5) * 0.7;
      snowCover = max(snowCover, smoothstep(0.0, 0.12, lie) * (1.0 - smoothstep(2.2, 4.8, steep)));
    }
    // SNOW where it lies: patchy as it comes and as it goes, more the higher, none on a slope too steep to hold it.
    if (snowCover > 0.0) { col = mix(col, snowAt(vGround, fp), snowCover); }
    // (A beach lies in the hollow the water is in, and is not darkened for it: pale sand in shade is no colour of sand.)
    col = relit(sloped(col, mix(vWall.x, max(vWall.x, -0.03), beach)), vGround, vWall.y, ground.uMode.x < 0.5);
  } else {
    col = wallColour(vGround, vWall.x, vWall.y, fp);
    // A face toward the light can stand in the shadow of ground further toward it.
    if (vWall.x > 1.5) {
      // (Asked from just in front of the face: the cliff beside it along the same line is not in its way.)
      let own = cellAt(vec2<i32>(floor(vGround - vec2<f32>(0.0, 0.02))));
      col = relit(col, vGround + vec2<f32>(0.0, 0.002), own.y - 128.0 - vWall.y, false);
    }
  }
  return vec4<f32>(col, 1.0) * vTint;
}
`;

const GLSL_VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aGround;
in vec2 aWall;
in float aSteep;
out float vSteep;
out vec2 vGround;
out vec2 vWall;
out vec4 vTint;
out vec2 vWorld;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform vec2 uResolution;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vGround = aGround;
  vWorld = aPosition;
  vWall = aWall;
  vSteep = aSteep;
  vTint = uColor * uWorldColorAlpha;
}
`;

const GLSL_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vGround;
in vec2 vWall;
in vec4 vTint;
in vec2 vWorld;
in float vSteep;
out vec4 finalColor;
uniform vec4 uMap;
uniform vec4 uMode;
uniform vec4 uSeason;
uniform vec4 uLieAxis;
uniform vec4 uLieA;
uniform vec4 uLieB;
uniform vec4 uLieC;
uniform vec4 uLieD;
vec3 lieAt(vec2 p) {
  float x = clamp((dot(p, uLieAxis.xy) - uLieAxis.z) * uLieAxis.w, 0.0, 1.0) * 3.0;
  vec3 ab = mix(uLieA.xyz, uLieB.xyz, smoothstep(0.0, 1.0, x));
  vec3 cd = mix(uLieC.xyz, uLieD.xyz, smoothstep(2.0, 3.0, x));
  return mix(ab, cd, smoothstep(1.0, 2.0, x));
}
uniform sampler2D uCells;
uniform highp sampler2D uEdges;
uniform sampler2D uShade;
uniform sampler2D uTint;
uniform sampler2D uRock;
uniform sampler2D uNoise;

float hash(ivec2 p) {
  uint h = uint(p.x) * 1664525u + uint(p.y) * 1013904223u;
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
  return float(h) / 4294967295.0;
}
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = p - i; vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return textureLod(uNoise, (i + u + 0.5) * (1.0 / 256.0), 0.0).r;
}
float fbm(vec2 p) {
  vec2 q = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8);
  vec2 r = vec2(p.x * 0.28 + p.y * 0.96, p.y * 0.28 - p.x * 0.96);
  return vnoise(p) * 0.5 + vnoise(q * 2.03 + 17.0) * 0.3 + vnoise(r * 4.1 + 41.0) * 0.2;
}
float shows(float f, float fp) { return 1.0 - smoothstep(0.12, 0.45, f * fp); }

vec4 cellAt(ivec2 c) {
  ivec2 n = ivec2(int(uMap.x), int(uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) return vec4(0.0);
  return texelFetch(uCells, c, 0) * 255.0;
}
float riseOf(vec4 c) { return floor((c.z - 128.0 * step(127.5, c.z) + 0.5) / 16.0); }

const vec2 SUN = vec2(${SUN_SRC});
const float SHADOW_RUN = ${SHADOW_RUN_SRC};
const float SHADOW_DEPTH = ${SHADOW_DEPTH_SRC};
float topOf(vec4 c) { return c.y - 128.0 + riseOf(c) * 0.5; }
vec4 edgesAt(ivec2 c) { return texelFetch(uEdges, ivec2(c.x * 2, c.y), 0); }
float levelAt(ivec2 c, float own) {
  ivec2 n = ivec2(int(uMap.x), int(uMap.y));
  float v = texelFetch(uEdges, ivec2(clamp(c.x, 0, n.x - 1) * 2 + 1, clamp(c.y, 0, n.y - 1)), 0).z;
  return v > -900.0 ? v : own - 0.35;
}
float shadowAt(vec2 p, float h) {
  return textureLod(uShade, p / uMap.xy, 0.0).r;
}
float contactAt(vec2 p, float h) {
  ivec2 cell = ivec2(floor(p));
  float a = 0.0;
  vec2 f = p - floor(p);
  ivec2 side = ivec2(f.x < 0.46 ? -1 : (f.x > 0.54 ? 1 : 0), f.y < 0.46 ? -1 : (f.y > 0.54 ? 1 : 0));
  for (int j = 0; j < 3; j++) {
    {
      int dx = j == 1 ? 0 : side.x; int dy = j == 0 ? 0 : side.y;
      if (dx == 0 && dy == 0) continue;
      if (j == 2 && (dx == 0 || dy == 0)) continue;
      ivec2 n = cell + ivec2(dx, dy);
      vec4 c = cellAt(n);
      if (c.w < 0.5) continue;
      float up = c.y - 128.0 - h;
      if (up < 3.5) continue;
      vec2 lo = vec2(n);
      float d = length(p - clamp(p, lo, lo + 1.0));
      float reach = 0.16 + 0.05 * min(up, 6.0);
      float k = 1.0 - smoothstep(0.0, reach, d);
      a = max(a, k * k * min(1.0, 0.45 + up * 0.14));
    }
  }
  return a;
}
vec3 sloped(vec3 col, float k) {
  float lit = clamp(k * 2.4, 0.0, 1.0), dim = clamp(-k * 2.0, 0.0, 1.0);
  return col * (1.0 + k * 0.95) * mix(vec3(1.0), vec3(1.03, 1.0, 0.93), lit) * mix(vec3(1.0), vec3(0.92, 0.95, 1.03), dim);
}
vec3 toned(vec3 col, vec2 p, float near, float k) {
  float far = vnoise(p * 0.07 + 60.0);
  vec3 c = col * mix(vec3(0.88, 0.97, 0.82), vec3(1.06, 1.03, 0.88), smoothstep(0.32, 0.68, far));
  c = mix(c, c * vec3(0.74, 0.94, 0.66), near * 0.75);
  return mix(c, c * vec3(1.13, 1.05, 0.78), smoothstep(0.08, 0.3, k) * 0.28 * (1.0 - near));
}
vec3 stonesOver(vec3 col, vec2 p, float fp) {
  float near = shows(26.0, fp);
  if (near <= 0.0) return col;
  vec2 g = p * 5.0; ivec2 gi = ivec2(floor(g));
  float r = hash(gi + ivec2(23, 61));
  if (r < 0.985 - 0.2 * smoothstep(0.55, 0.75, vnoise(p * 0.45 + 7.0))) return col;
  vec2 ctr = vec2(gi) + vec2(hash(gi + ivec2(7, 2)), hash(gi + ivec2(2, 13))) * 0.6 + 0.2;
  vec2 d = (g - ctr) * vec2(1.0, 1.5);
  float size = 0.07 + 0.11 * hash(gi + ivec2(31, 5));
  float body = 1.0 - smoothstep(size * 0.75, size, length(d));
  float foot = (1.0 - smoothstep(size * 0.9, size * 1.6, length(d - vec2(0.03, 0.03)))) * 0.35;
  vec3 tone = vec3(0.78, 0.77, 0.73) * (0.85 + 0.25 * hash(gi + ivec2(3, 47))) * (1.0 - 0.35 * smoothstep(-size, size, d.x + d.y));
  return mix(col * (1.0 - foot * near), tone, body * near);
}
vec3 strandOver(vec3 col, vec2 p, float over, float sandy, float fp) {
  float line = exp(-pow((over - 0.2) / 0.045, 2.0)) * (0.35 + 0.65 * vnoise(p * 5.0 + 3.0)) * sandy * shows(8.0, fp);
  vec3 c = mix(col, col * vec3(0.5, 0.47, 0.38), line * 0.7);
  float near = shows(34.0, fp);
  if (near > 0.0) {
    vec2 g = p * 11.0; ivec2 gi = ivec2(floor(g));
    if (hash(gi + ivec2(11, 29)) > 0.82) {
      vec2 ctr = vec2(gi) + vec2(hash(gi + ivec2(4, 9)), hash(gi + ivec2(9, 4))) * 0.6 + 0.2;
      float d = length((g - ctr) * vec2(1.0, 1.4));
      vec3 tone = mix(vec3(0.5, 0.49, 0.47), vec3(0.82, 0.8, 0.74), hash(gi + ivec2(6, 6)));
      c = mix(c, tone, (1.0 - smoothstep(0.1, 0.16, d)) * near * 0.85);
    }
  }
  return c;
}
vec3 relit(vec3 col, vec2 p, float h, bool foot) {
  vec3 c = mix(col, col * vec3(${SHADOW_TINT_SRC}), shadowAt(p, h) * SHADOW_DEPTH);
  if (foot) c *= 1.0 - 0.34 * contactAt(p, h);
  return c;
}
vec3 tintAt(ivec2 c, ivec2 n) { ivec2 m = (c + n * 2) % (n * 2); return texelFetch(uTint, min(m, n * 2 - ivec2(1) - m), 0).rgb; }
vec3 seasonGrass(vec3 c, vec2 p) {
  vec4 s = uSeason;
  if (s.x + s.y + s.z <= 0.0) return c;
  float patchy = fbm(p * 0.3 + 91.0);
  vec3 g = mix(c, c * vec3(1.02, 1.05, 0.95) + vec3(0.005, 0.012, 0.0), s.x * 0.5);
  g = mix(g, vec3(0.71, 0.67, 0.39) * (0.86 + 0.28 * patchy), min(s.y, 1.0) * smoothstep(0.38, 0.78, patchy) * 0.65);
  g = mix(g, vec3(0.6, 0.5, 0.3) * (0.85 + 0.3 * patchy), max(s.y - 1.0, 0.0) * smoothstep(0.15, 0.5, patchy) * 0.85);
  g = mix(g, vec3(0.5, 0.48, 0.31) * (0.9 + 0.2 * patchy), s.z * (0.35 + 0.35 * patchy));
  return g;
}
float canopyCell(ivec2 c) {
  ivec2 n = ivec2(int(uMap.x), int(uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) return 0.0;
  return mod(floor((texelFetch(uEdges, ivec2(c.x * 2 + 1, c.y), 0).w + 0.5) / 32.0), 8.0) / 7.0;
}
bool fieldCell(ivec2 c) {
  return mod(floor((texelFetch(uEdges, ivec2(c.x * 2 + 1, c.y), 0).w + 0.5) / 256.0), 2.0) > 0.5;
}
vec3 fieldOver(vec3 base, vec2 p, float fp) {
  float band = floor(p.y / 4.0);
  vec2 q = vec2((p.x + hash(ivec2(int(band), 91)) * 3.0) / 3.0, p.y / 4.0);
  ivec2 pc = ivec2(floor(q));
  vec2 lq = q - floor(q);
  float h1 = hash(pc), h2 = hash(pc + ivec2(17, 5)), h3 = hash(pc + ivec2(3, 29));
  float edge = min(min(lq.x, 1.0 - lq.x) * 3.0, min(lq.y, 1.0 - lq.y) * 4.0);
  float y = fract(uMode.y + (h2 - 0.5) * 0.03);
  bool alongX = h3 > 0.5;
  float across = alongX ? p.x : p.y;
  float along = alongX ? p.y : p.x;
  float kind = h1 < 0.12 ? 0.0 : h1 < 0.2 ? 1.0 : h1 < 0.27 ? 2.0 : h1 < 0.5 ? 4.0 : h1 < 0.75 ? 5.0 : 3.0;
  bool hay = kind > 2.5 && kind < 3.5;
  bool maize = kind > 3.5 && kind < 4.5;
  bool kale = kind > 4.5;
  bool rape = kind > 1.5 && kind < 2.5;
  bool big = maize || kale;
  float fine = shows(7.0, fp);
  float finer = shows(16.0, fp);
  float rows = big ? 4.0 : 8.0;
  float ra = across * rows;
  float ridge = sin(ra * 6.2831853);
  float tilth = 1.0 - smoothstep(0.1, 0.2, y);
  float fresh = smoothstep(0.62, 0.7, y) * (1.0 - smoothstep(0.82, 0.98, y));
  float clod = vnoise(p * 11.0 + vec2(h1 * 37.0, h3 * 19.0));
  vec3 soil = mix(vec3(0.32, 0.22, 0.14), vec3(0.5, 0.37, 0.24), 0.5 + 0.5 * ridge * fine * (1.0 - 0.6 * tilth));
  soil *= (0.88 + 0.24 * clod * finer) * (0.94 + 0.12 * fbm(p * 2.3 + 7.0));
  soil = mix(soil, soil * vec3(0.78, 0.76, 0.74), fresh);
  soil = mix(soil, vec3(0.56, 0.46, 0.35) * (0.92 + 0.16 * clod), tilth * 0.4);
  soil = mix(soil, vec3(0.8, 0.82, 0.86), lieAt(p).z * (1.0 - smoothstep(-0.7, 0.3, ridge)) * 0.75 * fine);
  float grow = smoothstep(0.07, 0.22, y) * (1.0 - smoothstep(0.62, 0.68, y));
  float ripe = smoothstep(0.24, 0.34, y) * (1.0 - smoothstep(0.5, 0.55, y));
  float cut = smoothstep(0.412, 0.425, y) * (1.0 - smoothstep(0.62, 0.68, y));
  vec3 green = kind > 0.5 ? vec3(0.42, 0.56, 0.22) : vec3(0.3, 0.5, 0.17);
  vec3 gold = kind > 0.5 ? vec3(0.9, 0.8, 0.48) : vec3(0.86, 0.66, 0.26);
  if (maize) {
    grow = smoothstep(0.3, 0.45, y) * (1.0 - smoothstep(0.85, 0.9, y));
    ripe = smoothstep(0.55, 0.65, y) * (1.0 - smoothstep(0.8, 0.85, y));
    cut = smoothstep(0.672, 0.685, y) * (1.0 - smoothstep(0.85, 0.9, y));
    green = vec3(0.26, 0.5, 0.16); gold = vec3(0.78, 0.7, 0.42);
  }
  if (kale) {
    grow = smoothstep(0.6, 0.75, y) * (1.0 - smoothstep(0.915, 0.93, y));
    ripe = 0.0; cut = 0.0;
    green = vec3(0.24, 0.42, 0.38); gold = green;
  }
  float fr = fract(ra) - 0.5;
  float cover = clamp(grow * (0.3 + 0.4 * grow), 0.0, 1.0) * mix(1.0, 0.55, abs(fr) * 2.0 * fine);
  vec3 crop = mix(green, gold, ripe) * 0.7;
  if (rape) {
    float flower = smoothstep(0.15, 0.2, y) * (1.0 - smoothstep(0.26, 0.31, y));
    crop = mix(vec3(0.3, 0.48, 0.2), vec3(0.98, 0.88, 0.2), flower * (0.55 + 0.45 * smoothstep(0.3, 0.7, vnoise(p * 19.0))));
    crop = mix(crop, vec3(0.55, 0.5, 0.28), smoothstep(0.3, 0.38, y));
  }
  crop *= 0.88 + 0.24 * vnoise(p * 23.0) * shows(23.0, fp);
  vec3 c = mix(soil, crop, cover);
  c *= 1.0 + 0.08 * ridge * fine * grow;
  if (maize) c *= 1.0 - 0.32 * grow * smoothstep(0.28, 0.5, abs(fr)) * fine;
  c *= 1.0 + 0.12 * ripe * (fbm(vec2(p.x + p.y, p.x - p.y) * vec2(0.35, 1.4)) - 0.5);
  float tl = abs(fract(across / 2.4) - 0.5);
  float tram = (1.0 - smoothstep(0.02, 0.035, abs(tl - 0.06))) * grow * (1.0 - cut) * shows(14.0, fp);
  c = mix(c, soil * 0.9, tram * 0.4 * (hay ? 0.0 : 1.0));
  float swath = 0.93 + 0.1 * step(0.5, fract(across * 0.8));
  float stalks = 0.9 + 0.2 * step(0.5, fract(across * 30.0 + vnoise(p * 6.0))) * shows(30.0, fp);
  float windrow = 1.0 - smoothstep(0.03, 0.08, abs(fract(across * 0.8 + 0.25) - 0.5));
  vec3 straw = mix(vec3(0.8, 0.71, 0.47), vec3(0.66, 0.6, 0.4), 0.5 + 0.5 * ridge * fine) * swath * stalks;
  straw = mix(straw, vec3(0.86, 0.77, 0.5), windrow * 0.5 * fine * (1.0 - smoothstep(0.44, 0.5, y)));
  c = mix(c, straw, cut * (hay ? 0.0 : 1.0));
  if (hay) {
    float mown = smoothstep(0.15, 0.18, y) * (1.0 - smoothstep(0.28, 0.36, y));
    float mow = 0.92 + 0.14 * step(0.5, fract(across * 0.5));
    c = mix(vec3(0.36, 0.56, 0.21), vec3(0.7, 0.68, 0.38), mown) * mow;
    c *= 0.9 + 0.2 * vnoise(p * 17.0) * shows(17.0, fp);
    float rake = (1.0 - smoothstep(0.04, 0.1, abs(fract(across) - 0.5))) * smoothstep(0.17, 0.18, y) * (1.0 - smoothstep(0.2, 0.22, y));
    c = mix(c, vec3(0.62, 0.62, 0.32), rake * fine);
    float dull = max(smoothstep(0.7, 0.8, y), 1.0 - smoothstep(0.03, 0.1, y));
    c = mix(c, c * vec3(0.86, 0.82, 0.74), dull);
  }
  float baleT = hay ? smoothstep(0.205, 0.207, y) * (1.0 - smoothstep(0.26, 0.27, y)) : smoothstep(0.43, 0.432, y) * (1.0 - smoothstep(0.49, 0.5, y));
  if (baleT > 0.0 && !big) {
    vec2 bq = vec2(along / 1.4, across / 0.8);
    ivec2 bc = ivec2(floor(bq));
    vec2 bj = vec2(hash(bc + ivec2(5, 1)), hash(bc + ivec2(1, 5))) - 0.5;
    vec2 bo = (fract(bq) - 0.5 - bj * 0.4) * vec2(1.4, 0.8);
    float here = step(hash(bc + pc * 7 + ivec2(9, 9)), 0.55) * baleT * shows(8.0, fp);
    float sh = 1.0 - smoothstep(0.085, 0.115, length(bo - vec2(0.05, 0.05)));
    c = mix(c, c * 0.6, sh * here * 0.6);
    float bd = length(bo);
    float disc = 1.0 - smoothstep(0.09, 0.105, bd);
    float lit = 0.8 + 0.35 * clamp(-(bo.x + bo.y) / 0.105, -1.0, 1.0);
    c = mix(c, vec3(0.82, 0.7, 0.4) * lit * (0.9 + 0.1 * sin(bd * 120.0)), disc * here);
  }
  c *= 0.93 + 0.14 * fbm(p * 0.6 + 3.0);
  vec2 fq = p - floor(p); ivec2 cc = ivec2(floor(p));
  float rim = 1.0;
  if (!fieldCell(cc - ivec2(1, 0))) rim = min(rim, fq.x);
  if (!fieldCell(cc + ivec2(1, 0))) rim = min(rim, 1.0 - fq.x);
  if (!fieldCell(cc - ivec2(0, 1))) rim = min(rim, fq.y);
  if (!fieldCell(cc + ivec2(0, 1))) rim = min(rim, 1.0 - fq.y);
  c = mix(c, vec3(0.33, 0.47, 0.2) * (0.9 + 0.2 * vnoise(p * 13.0)), 1.0 - smoothstep(0.1, 0.16, edge));
  return mix(c, base, 1.0 - smoothstep(0.1, 0.17, rim));
}
float canopyAt(vec2 p) {
  vec2 q = p - 0.5; ivec2 c = ivec2(floor(q)); vec2 f = q - floor(q);
  return mix(mix(canopyCell(c), canopyCell(c + ivec2(1, 0)), f.x), mix(canopyCell(c + ivec2(0, 1)), canopyCell(c + ivec2(1, 1)), f.x), f.y);
}
float heathCell(ivec2 c) {
  ivec2 n = ivec2(int(uMap.x), int(uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) return 0.0;
  return mod(floor((texelFetch(uEdges, ivec2(c.x * 2 + 1, c.y), 0).w + 0.5) / 512.0), 8.0) / 7.0;
}
float heathFieldAt(vec2 p) {
  vec2 q = p - 0.5; ivec2 c = ivec2(floor(q)); vec2 f = q - floor(q);
  return mix(mix(heathCell(c), heathCell(c + ivec2(1, 0)), f.x), mix(heathCell(c + ivec2(0, 1)), heathCell(c + ivec2(1, 1)), f.x), f.y);
}
float charCell(ivec2 c) {
  ivec2 n = ivec2(int(uMap.x), int(uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) return 0.0;
  return mod(floor((texelFetch(uEdges, ivec2(c.x * 2 + 1, c.y), 0).w + 0.5) / 4096.0), 8.0) / 7.0;
}
float charFieldAt(vec2 p) {
  vec2 q = p - 0.5; ivec2 c = ivec2(floor(q)); vec2 f = q - floor(q);
  return mix(mix(charCell(c), charCell(c + ivec2(1, 0)), f.x), mix(charCell(c + ivec2(0, 1)), charCell(c + ivec2(1, 1)), f.x), f.y);
}
float wornCell(ivec2 c) {
  ivec2 n = ivec2(int(uMap.x), int(uMap.y));
  if (c.x < 0 || c.y < 0 || c.x >= n.x || c.y >= n.y) return 0.0;
  return mod(floor((texelFetch(uEdges, ivec2(c.x * 2 + 1, c.y), 0).w + 0.5) / 32768.0), 8.0) / 7.0;
}
float wornFieldAt(vec2 p) {
  vec2 q = p - 0.5; ivec2 c = ivec2(floor(q)); vec2 f = q - floor(q);
  return mix(mix(wornCell(c), wornCell(c + ivec2(1, 0)), f.x), mix(wornCell(c + ivec2(0, 1)), wornCell(c + ivec2(1, 1)), f.x), f.y);
}
vec3 litterOver(vec3 base, vec2 p, float fp) {
  float y = uMode.y;
  float fall = smoothstep(0.57, 0.66, y) * (1.0 - smoothstep(0.84, 0.95, y)) * (1.0 - lieAt(p).x);
  if (fall <= 0.0) return base;
  float reach = max(canopyAt(p), canopyAt(p - vec2(0.9, 0.5)) * 0.8);
  if (reach <= 0.004) return base;
  float k = fall * smoothstep(0.0, 0.2, reach + (fbm(p * 2.0 + 71.0) - 0.5) * 0.12);
  vec3 leaf = mix(vec3(0.68, 0.4, 0.12), vec3(0.52, 0.25, 0.1), vnoise(p * 7.0 + 3.0));
  leaf = mix(leaf, vec3(0.4, 0.31, 0.2), smoothstep(0.68, 0.86, y));
  float sp = shows(26.0, fp);
  float spots = smoothstep(0.45, 0.75, vnoise(p * 26.0 + 9.0)) * sp + 0.45 * (1.0 - sp);
  return mix(base, leaf * (0.85 + 0.3 * vnoise(p * 41.0)), k * mix(0.35, 0.95, spots));
}
vec3 wornOver(vec3 base, vec2 p, float fp, float k) {
  vec3 earth = mix(vec3(0.42, 0.35, 0.25), vec3(0.5, 0.43, 0.32), vnoise(p * 3.0 + 7.0));
  earth *= 1.0 + (vnoise(p * 22.0) - 0.5) * 0.25 * shows(22.0, fp);
  earth = mix(earth, vec3(0.24, 0.19, 0.13), lieAt(p).y * 0.8);
  float rag = k + (fbm(p * 2.6 + 33.0) - 0.5) * 0.35 + (vnoise(p * 7.0 + 5.0) - 0.5) * 0.1;
  vec3 flat_ = mix(base, base * vec3(1.1, 1.06, 0.84), smoothstep(0.15, 0.4, rag));
  return mix(flat_, earth, smoothstep(0.42, 0.68, rag) * 0.92);
}
vec3 charOver(vec3 base, vec2 p, float fp, float k) {
  vec3 c = mix(vec3(0.09, 0.08, 0.07), vec3(0.3, 0.28, 0.26), smoothstep(0.45, 0.8, fbm(p * 2.1 + 83.0)));
  c *= 1.0 + (vnoise(p * 24.0) - 0.5) * 0.4 * shows(24.0, fp);
  float edge = k + (fbm(p * 1.7 + 91.0) - 0.5) * 0.5 + (vnoise(p * 8.0 + 4.0) - 0.5) * 0.15;
  float green = smoothstep(0.55, 0.85, vnoise(p * 6.0 + 17.0) + (1.0 - k) * 0.6);
  return mix(base, mix(c, base, green * (1.0 - k) * 0.8), smoothstep(0.15, 0.45, edge));
}
vec3 forestFloor(vec2 p, float fp) {
  vec3 c = mix(vec3(0.27, 0.33, 0.17), vec3(0.4, 0.33, 0.21), smoothstep(0.35, 0.7, fbm(p * 1.4 + 17.0)));
  c = mix(c, vec3(0.24, 0.38, 0.17), smoothstep(0.62, 0.8, vnoise(p * 3.1 + 5.0)) * 0.7);
  c = mix(c, vec3(0.56, 0.36, 0.16), uSeason.z * smoothstep(0.35, 0.75, vnoise(p * 5.0 + 29.0)) * 0.6);
  return c * (1.0 + (vnoise(p * 16.0) - 0.5) * 0.16 * shows(16.0, fp));
}
vec3 grassBase(vec2 p) {
  ivec2 n = textureSize(uTint, 0);
  vec2 q = p * ${SHADE}.0 - 0.5;
  ivec2 c = ivec2(floor(q)); vec2 f = q - floor(q);
  return seasonGrass(mix(mix(tintAt(c, n), tintAt(c + ivec2(1, 0), n), f.x), mix(tintAt(c + ivec2(0, 1), n), tintAt(c + ivec2(1, 1), n), f.x), f.y), p);
}

const float BLADE_W = 0.007;
const float BLADE_H = 0.014;
const float BLADE_F = 45.0;
vec2 gScreen;
float gScreenFp;
vec2 groundAt(vec2 sp, float z) {
  float sum = 2.0 * (sp.y + z * 0.25) + 1.0;
  return vec2((sum + sp.x) * 0.5, (sum - sp.x) * 0.5);
}
vec4 blades(vec3 base, float tuft, float dens, vec3 under, bool fringe, vec2 lo, float z) {
  float fp = gScreenFp;
  vec2 g = vec2(gScreen.x / BLADE_W, gScreen.y / BLADE_H);
  ivec2 gi = ivec2(floor(g));
  float aa = max(fp * 0.9 / BLADE_W, 0.04);
  vec4 col = fringe ? vec4(0.0) : vec4(mix(under, base * 0.8, smoothstep(0.55, 0.95, dens)), 1.0);
  for (int dy = 0; dy <= 3; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 c = gi + ivec2(dx, dy);
      float h1 = hash(c), h2 = hash(c + ivec2(17, 3)), h3 = hash(c + ivec2(5, 29));
      if (hash(c + ivec2(23, 11)) > dens * 1.15) continue;
      vec2 root = vec2(float(c.x) + 0.2 + 0.6 * h1, float(c.y) + h2);
      if (fringe) {
        vec2 rg = groundAt(root * vec2(BLADE_W, BLADE_H), z) - lo;
        if (rg.x < 0.0 || rg.y < 0.0 || rg.x >= 1.0 || rg.y >= 1.0) continue;
      }
      float len = (1.3 + 1.5 * h3) * (0.8 + 0.4 * tuft) * mix(0.55, 1.0, dens);
      float t = (root.y - g.y) / len;
      if (t < 0.0 || t > 1.0) continue;
      float lean = (hash(c + ivec2(9, 1)) - 0.5) * 1.8;
      float off = g.x - (root.x + lean * t * t);
      float half_ = 0.34 * (1.0 - t * t);
      float cover = 1.0 - smoothstep(half_ - aa, half_ + aa, abs(off));
      if (cover <= 0.0) continue;
      float lit = clamp(-off / max(half_, 0.05), -1.0, 1.0);
      vec3 bc = base * mix(0.86, 1.2, t) * (0.92 + 0.16 * h1) * (1.0 + 0.1 * lit);
      bc = mix(bc, bc * vec3(1.08, 1.02, 0.8), step(0.8, h2) * 0.6);
      col = mix(col, vec4(bc, 1.0), cover);
    }
  }
  return col;
}
const vec3 SNOW_LIT = vec3(1.0, 0.99, 0.975);
const vec3 SNOW_SKY = vec3(0.73, 0.8, 0.925);
const vec3 SNOW_STRAW = vec3(0.6, 0.53, 0.36);
vec3 snowAt(vec2 p, float fp) {
  float warp = fbm(p * 0.22 + 13.0);
  vec2 grad = vec2(0.0);
  float r1 = shows(3.0, fp);
  if (r1 > 0.0) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 dir = vec2(cos(fi * 2.1 + 0.4), sin(fi * 2.1 + 0.4));
      float fr = 0.9 + fi * 0.75;
      float ph = dot(p, dir) * fr + warp * 6.0 + fi * 1.7;
      grad += dir * (0.02 / (1.0 + fi * 0.6) * fr * cos(ph) * r1);
    }
  }
  float core = 0.0;
  float r3 = shows(16.0, fp);
  if (r3 > 0.0) {
    vec2 w = vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6) * 1.1;
    ivec2 c = ivec2(floor(w)); vec2 f = fract(w);
    if (hash(c + ivec2(3, 71)) < smoothstep(0.15, 0.6, vnoise(p * 0.45 + 61.0)) * 0.85) {
      vec2 ctr = vec2(hash(c + ivec2(11, 5)), hash(c + ivec2(2, 17))) * 0.4 + 0.3;
      float room = min(0.8 * min(ctr.x, 1.0 - ctr.x), min(ctr.y, 1.0 - ctr.y)) / 1.2;
      float rad = mix(0.08, room, 0.35 + 0.65 * hash(c + ivec2(19, 23)));
      vec2 d = f - ctr;
      float k = (d.x * d.x * 0.64 + d.y * d.y) / (rad * rad);
      if (k < 1.0) {
        core = 1.0 - smoothstep(0.0, 0.55, k);
      }
    }
  }
  vec3 L = normalize(vec3(normalize(SUN) * 0.78, 0.62));
  vec3 n = normalize(vec3(-grad * 4.0, 1.0));
  float lit = clamp(0.62 + (max(dot(n, L), 0.0) - L.z) * 1.5, 0.0, 1.0);
  vec3 col = mix(SNOW_SKY, SNOW_LIT, lit);
  col *= 0.985 + 0.03 * warp;
  col *= 1.0 + (vnoise(p * 44.0) - 0.5) * 0.03 * shows(44.0, fp);
  float gs = shows(14.0, fp);
  if (gs > 0.0) {
    vec2 g = p * 14.0; ivec2 gc = ivec2(floor(g));
    if (hash(gc) > 0.978) {
      vec2 o = vec2(hash(gc + ivec2(7, 3)), hash(gc + ivec2(1, 9))) * 0.5 + 0.25;
      vec2 dd = abs(fract(g) - o);
      float dot0 = 1.0 - smoothstep(0.035, 0.1, length(dd));
      float arms = max((1.0 - smoothstep(0.01, 0.028, dd.x)) * (1.0 - smoothstep(0.04, 0.36, dd.y)), (1.0 - smoothstep(0.01, 0.028, dd.y)) * (1.0 - smoothstep(0.04, 0.36, dd.x))) * shows(30.0, fp);
      float tint = hash(gc + ivec2(13, 31));
      vec3 flash = tint > 0.9 ? vec3(1.0, 0.78, 0.88) : tint > 0.75 ? vec3(1.0, 0.9, 0.62) : tint > 0.55 ? vec3(0.72, 0.92, 1.0) : vec3(1.0);
      col = mix(col, flash, max(dot0, arms * 0.7) * smoothstep(0.4, 0.7, lit) * gs);
    }
  }
  float bf = shows(BLADE_F, gScreenFp);
  if (bf > 0.0) {
    float dens = min(0.5, core * 0.2 * smoothstep(0.3, 0.7, vnoise(p * 1.7 + 3.0)));
    if (dens > 0.02) col = mix(col, blades(SNOW_STRAW, 0.7, dens, col, false, vec2(0.0), 0.0).rgb, bf);
  }
  return col;
}
vec3 heatherOver(vec3 col, vec2 p, float fp, float m) {
  float y = uMode.y;
  float rust = min(smoothstep(0.6, 0.7, y) + 1.0 - smoothstep(0.08, 0.16, y), 1.0);
  // Moor grass: the meadow's own grass, a little darker and duller, tawny with the cold; peat through it in patches.
  vec3 c = col * mix(vec3(0.84, 0.88, 0.74), vec3(0.96, 0.84, 0.66), rust * 0.6);
  c = mix(c, vec3(0.3, 0.24, 0.17) * (0.9 + 0.25 * vnoise(p * 8.0 + 2.0)), smoothstep(0.62, 0.8, vnoise(p * 1.9 + 33.0)) * 0.4);
  return mix(col, c, smoothstep(0.2, 0.6, m));
}
vec3 grassAt(vec2 p, float fp, float dens, vec3 under) {
  vec3 c = grassBase(p);
  float drift = 0.0; vec3 driftCol = vec3(0.0);
  {
    float m1 = fbm(p * 0.9 + 17.0), m2 = vnoise(p * 0.33 + 91.0) * 0.62 + (1.0 - m1) * 0.38;
    c = mix(c, c * vec3(0.8, 0.92, 0.76), smoothstep(0.5, 0.66, m1) * 0.5);
    c = mix(c, c * vec3(1.1, 1.05, 0.84), smoothstep(0.5, 0.64, m2) * (1.0 - smoothstep(0.5, 0.66, m1)) * 0.42 * min(1.0 + uSeason.y, 1.6));
    c = c * (0.97 + 0.06 * vnoise(vec2(dot(p, vec2(0.8, 0.6)) * 1.1, dot(p, vec2(-0.6, 0.8)) * 5.0)));
    float yr = uMode.y;
    float summer = smoothstep(0.2, 0.3, yr) * (1.0 - smoothstep(0.46, 0.56, yr));
    float stand = smoothstep(0.56, 0.7, vnoise(p * 0.27 + 71.0) * 0.6 + m1 * 0.4);
    if (stand > 0.0) {
      c = mix(c, c * vec3(0.84, 0.9, 0.7) + vec3(0.05, 0.045, 0.01) * summer, stand * 0.55);
      c = c * (1.0 + (vnoise(vec2(gScreen.x * 46.0, gScreen.y * 9.0)) - 0.5) * 0.3 * stand * shows(46.0, gScreenFp));
    }
    float bare = smoothstep(0.8, 0.95, vnoise(p * 1.3 + 19.0) * 0.55 + vnoise(p * 3.7 + 2.0) * 0.45) * (1.0 - stand);
    c = mix(c, vec3(0.5, 0.42, 0.27) * (0.9 + 0.2 * m1), bare * 0.42);
    float flowering = max(uSeason.x, summer * 0.8) * (1.0 - uSeason.z);
    if (flowering > 0.02) {
      drift = smoothstep(0.6, 0.74, vnoise(p * 0.19 + 7.0) * 0.6 + vnoise(p * 0.53 + 3.0) * 0.4) * flowering * (1.0 - bare);
      float kind = vnoise(p * 0.06 + 40.0);
      vec3 spring = kind < 0.42 ? vec3(0.96, 0.95, 0.9) : kind < 0.6 ? vec3(0.98, 0.86, 0.3) : vec3(0.93, 0.62, 0.74);
      vec3 high = kind < 0.42 ? vec3(0.86, 0.2, 0.16) : kind < 0.6 ? vec3(0.38, 0.47, 0.88) : vec3(0.98, 0.84, 0.22);
      driftCol = mix(spring, high, summer);
      float seen = shows(9.0, fp);
      c = mix(c, driftCol, drift * 0.14 * (1.0 - seen));
      if (seen > 0.0 && drift > 0.02) {
        vec2 fg = p * 13.0; ivec2 fi = ivec2(floor(fg));
        if (hash(fi + ivec2(61, 17)) < drift * 0.8) {
          vec2 fc = vec2(fi) + vec2(hash(fi + ivec2(8, 3)), hash(fi + ivec2(3, 8))) * 0.6 + 0.2;
          float fd = length((fg - fc) * vec2(1.0, 1.35));
          c = mix(c, driftCol * (0.86 + 0.28 * hash(fi + ivec2(5, 5))), (1.0 - smoothstep(0.13, 0.24, fd)) * seen);
        }
      }
    }
  }
  float t = 0.6;
  float tufts = shows(9.0, fp);
  if (tufts > 0.0 || shows(BLADE_F, gScreenFp) > 0.0) t = 1.0 - abs(fbm(p * 6.0) * 2.0 - 1.0);
  c *= 1.0 + (t - 0.6) * 0.12 * tufts;
  vec3 out_ = c;
  if (dens < 0.999) {
    float speck = vnoise(p * 18.0 + 7.0);
    out_ = mix(under, c, smoothstep(0.35, 0.7, dens + (speck - 0.5) * 0.7 * shows(18.0, fp)));
  }
  float grain = shows(30.0, gScreenFp);
  if (grain > 0.0) out_ *= 1.0 + (vnoise(vec2(gScreen.x * 90.0, gScreen.y * 25.0)) - 0.5) * 0.18 * grain * dens;
  float bf = shows(BLADE_F, gScreenFp);
  if (bf > 0.0) out_ = mix(out_, blades(c, t, dens, under, false, vec2(0.0), 0.0).rgb, bf);
  c = out_;
  if (dens > 0.85) c = stonesOver(c, p, fp);
  vec2 g = p * 32.0; ivec2 gi = ivec2(floor(g));
  float r = hash(gi + ivec2(91, 7));
  float bloom = uSeason.x;
  if (r > 0.993 - 0.035 * bloom * vnoise(p * 0.5 + 13.0) - 0.16 * drift && dens > 0.85 && lieAt(p).x < 0.5) {
    vec2 ctr = vec2(gi) + vec2(hash(gi + ivec2(3, 1)), hash(gi + ivec2(5, 9))) * 0.6 + 0.2;
    float d = length(g - ctr);
    float petal = 1.0 - smoothstep(0.11, 0.16, d);
    float eye = 1.0 - smoothstep(0.04, 0.07, d);
    float hue = hash(gi + ivec2(41, 3));
    vec3 flower = r > 0.998 ? vec3(0.98, 0.85, 0.35) : vec3(0.97, 0.96, 0.92);
    if (r <= 0.993) flower = hue > 0.8 ? vec3(0.98, 0.86, 0.3) : hue > 0.5 ? vec3(0.95, 0.6, 0.72) : vec3(0.62, 0.5, 0.86);
    if (drift > 0.05 && r <= 0.993 && hue < 0.85) flower = driftCol * (0.9 + 0.2 * hue);
    c = mix(c, mix(flower, vec3(0.95, 0.75, 0.2), eye), petal * shows(70.0, fp));
  }
  return c;
}
vec3 dirtAt(vec2 p, float fp) {
  vec3 c = vec3(186.0, 140.0, 93.0) / 255.0;
  c *= 0.93 + 0.14 * vnoise(p * 0.8 + 11.0);
  c *= 1.0 + (vnoise(p * 9.0 + 3.0) - 0.5) * 0.12 * shows(9.0, fp);
  vec2 g = p * 11.0; ivec2 gi = ivec2(floor(g));
  float r = hash(gi);
  if (r > 0.55) {
    vec2 ctr = vec2(gi) + vec2(hash(gi + ivec2(1, 3)), hash(gi + ivec2(7, 2))) * 0.5 + 0.25;
    float rad = 0.12 + 0.16 * hash(gi + ivec2(4, 4));
    vec2 d = g - ctr;
    float inside = 1.0 - smoothstep(rad * 0.8, rad, length(d));
    float lit = clamp(0.5 - dot(d / rad, vec2(0.5, 0.5)), 0.0, 1.0);
    vec3 stone = mix(vec3(0.55, 0.47, 0.40), vec3(0.80, 0.74, 0.66), hash(gi + ivec2(9, 9))) * (0.8 + 0.35 * lit);
    c = mix(c, stone, inside * shows(22.0, fp));
  }
  c *= 1.0 + (hash(ivec2(floor(p * 90.0))) - 0.5) * 0.08 * shows(90.0, fp);
  return c;
}
vec3 sandAt(vec2 p, float fp) {
  vec3 c = vec3(216.0, 209.0, 158.0) / 255.0;
  c *= 0.95 + 0.08 * vnoise(p * 0.6 + 23.0);
  float ripple = shows(9.0, fp);
  if (ripple > 0.0) c *= 1.0 + sin((p.x * 0.8 + p.y * 0.35 + fbm(p * 1.5) * 1.2) * 9.0) * 0.035 * ripple;
  c *= 1.0 + (hash(ivec2(floor(p * 120.0))) - 0.5) * 0.09 * shows(120.0, fp);
  vec2 g = p * 8.0; ivec2 gi = ivec2(floor(g));
  if (hash(gi + ivec2(13, 2)) > 0.97) {
    vec2 ctr = vec2(gi) + vec2(hash(gi), hash(gi + ivec2(2, 2))) * 0.6 + 0.2;
    float d = length(g - ctr);
    c = mix(c, vec3(0.97, 0.93, 0.88), (1.0 - smoothstep(0.07, 0.1, d)) * shows(24.0, fp));
  }
  return c;
}

vec4 fringeColour(vec2 lo, float z) {
  float bf = shows(BLADE_F, gScreenFp);
  if (bf <= 0.0) return vec4(0.0);
  vec2 p = groundAt(gScreen, z);
  vec3 c = grassBase(p);
  float t = 1.0 - abs(fbm(p * 6.0) * 2.0 - 1.0);
  c *= 1.0 + (t - 0.6) * 0.12;
  vec4 r = blades(c, t, 1.0, c, true, lo, z);
  return vec4(r.rgb, r.a * bf);
}

vec3 topColour(vec2 p, float fp) {
  ivec2 cell = ivec2(floor(p));
  vec4 here = cellAt(cell);
  if (here.z > 127.5) {
    int kind = int(here.x + 0.5);
    if (kind == 1) return grassAt(p, fp, 1.0, vec3(0.0));
    if (kind == 2) return dirtAt(p, fp);
    if (kind == 3) return sandAt(p, fp);
  }
  vec3 claim = vec3(-9.0);
  bool soft = uMode.x > 0.5;
  vec2 bf = p - floor(p);
  vec3 bx = vec3(0.5 * (1.0 - bf.x) * (1.0 - bf.x), 0.75 - (bf.x - 0.5) * (bf.x - 0.5), 0.5 * bf.x * bf.x);
  vec3 by = vec3(0.5 * (1.0 - bf.y) * (1.0 - bf.y), 0.75 - (bf.y - 0.5) * (bf.y - 0.5), 0.5 * bf.y * bf.y);
  vec3 cover = vec3(0.0);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 n = cell + ivec2(dx, dy);
      vec4 c = cellAt(n);
      int k = int(c.x + 0.5);
      if (soft) {
        float w = bx[dx + 1] * by[dy + 1];
        if (k == 1) cover.x += w;
        if (k == 2) cover.y += w;
        if (k == 3) cover.z += w;
        continue;
      }
      if (k < 1 || k > 3 || c.y > here.y + riseOf(here) + 3.5 || c.y + riseOf(c) < here.y - 3.5) continue;
      vec2 lo = vec2(n);
      float d = length(p - clamp(p, lo, lo + 1.0));
      float s = 1.0 - d / 0.42;
      if (k == 1) claim.x = max(claim.x, s);
      if (k == 2) claim.y = max(claim.y, s);
      if (k == 3) claim.z = max(claim.z, s);
    }
  }
  if (soft) {
    vec3 share = (cover / max(cover.x + cover.y + cover.z, 0.0001) * 2.0 - 1.0) * 1.2;
    claim = vec3(cover.x > 0.0 ? share.x : -9.0, cover.y > 0.0 ? share.y : -9.0, cover.z > 0.0 ? share.z : -9.0);
  }
  float met = step(-8.0, claim.x) + step(-8.0, claim.y) + step(-8.0, claim.z);
  if (met > 1.5) {
    claim += vec3(
      (fbm(p * 3.1) - 0.5) * 0.7 + 0.05,
      (fbm(p * 2.7 + 31.0) - 0.5) * 0.7,
      (fbm(p * 1.9 + 77.0) - 0.5) * 0.6
    );
  }
  float other = max(claim.y, claim.z);
  float dens = other < -1.0 ? 1.0 : smoothstep(-0.35, 0.15, claim.x - other);
  vec3 under = grassBase(p) * 0.8;
  if (dens < 0.999 || claim.x < -1.0) {
    float aa = max(fp * 2.4, 0.015);
    vec2 wo = clamp((vec2(claim.y, claim.z) - other) / aa + 1.0, vec2(0.0), vec2(1.0));
    wo /= max(wo.x + wo.y, 0.0001);
    under = vec3(0.0);
    if (wo.x > 0.0) under += dirtAt(p, fp) * wo.x;
    if (wo.y > 0.0) under += sandAt(p, fp) * wo.y;
  }
  if (claim.x < -1.0 || dens <= 0.0) return under;
  return grassAt(p, fp, dens, under);
}

vec3 rockAt(vec2 p, float z, float groundFp) {
  // (Its pixel is the screen's: @see the WGSL rockAt.)
  float fp = max(groundFp, gScreenFp);
  vec2 q = vec2(p.x - p.y, (p.x + p.y) * 0.5 - z * 0.25);
  vec3 c = mix(vec3(0.43, 0.41, 0.38), vec3(0.64, 0.6, 0.53), fbm(q * 0.55 + 13.0));
  // WHERE IN THE PATCH: across it and down it — and down it a little further or less from one stretch of a long
  // cliff to the next, so the patch does not come round again beside itself.
  vec2 uv = vec2(q.x / 8.0, q.y / 4.0 + (vnoise(vec2(q.x * 0.13, 3.0)) - 0.5) * 0.9);
  float lod = clamp(log2(max(fp * 64.0, 1.0)), 0.0, 7.0);
  float near = shows(7.0, fp);
  // THE EYE LOOKS DOWN ON THE FACE, so what stands out from it is seen lower on the screen than where it is
  // rooted, and hides what is under it. The line of sight is walked in from the face's outermost reach to where
  // it first meets the rock — a few looks at the picture's height — and the rock is drawn as it is THERE.
  float reach = 0.7071 * 0.3 / 4.0 * near;
  vec2 at = uv;
  if (near > 0.0) {
    float tt = 1.0;
    float was = 0.0;
    float h = 0.0;
    for (int i = 0; i < 9; i++) {
      h = textureLod(uRock, uv - vec2(0.0, reach * tt), lod).b;
      if (h >= tt) { break; }
      was = h;
      tt -= 0.125;
    }
    // (Between the last look and this, where the two cross.)
    float over = h - tt;
    float under = tt + 0.125 - was;
    tt += 0.125 * clamp(over / max(over + under, 0.0001), 0.0, 1.0);
    at = uv - vec2(0.0, reach * tt);
  }
  vec4 t = textureLod(uRock, at, lod);
  // LIT from the upper left and a little from the front, by the way the rock leans there; dark where it is shut in.
  vec2 nxy = (t.rg * 255.0 - 128.0) / 127.0;
  vec3 n = vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.0)));
  float lit = max(dot(n, vec3(-0.497, -0.616, 0.611)), 0.0);
  // AND WHAT STANDS BETWEEN IT AND THE SUN throws its shadow on it: a few looks toward the light, each higher.
  float shade = 0.0;
  if (near > 0.0) {
    for (int k = 1; k <= 4; k++) {
      float m = float(k) * 0.07;
      float h2 = textureLod(uRock, at + vec2(-0.497 / 8.0, -0.616 / 4.0) * m, lod).b;
      shade = max(shade, h2 - (t.b + m * 0.611 / 0.3));
    }
    shade = smoothstep(0.0, 0.1, shade) * near;
  }
  c *= (0.4 + 0.9 * lit) * (1.0 - 0.5 * shade) * mix(1.0, t.a, 0.85) * (0.78 + 0.32 * t.b);
  // (A top that faces the sky is paler: dust and weather lie on it.)
  c = mix(c, c * 1.12 + vec3(0.025, 0.025, 0.02), smoothstep(0.25, 0.6, -nxy.y));
  // STAINS run down it.
  c *= 1.0 - 0.1 * smoothstep(0.6, 0.92, vnoise(vec2(q.x * 2.3 + vnoise(q * 0.6 + 71.0) * 1.7, q.y * 0.4) + 3.0)) * smoothstep(0.35, 0.7, fbm(q * 0.35 + 83.0));
  float fine = shows(31.0, fp);
  if (fine > 0.0) { c *= 1.0 + (vnoise(q * 31.0) - 0.5) * 0.09 * fine; }
  return c;
}
vec3 wallColour(vec2 p, float kind, float depth, float fp) {
  vec2 back = kind < 1.5 ? vec2(0.02, 0.0) : vec2(0.0, 0.02);
  int k = int(cellAt(ivec2(floor(p - back))).x + 0.5);
  float along = kind < 1.5 ? p.y : p.x;
  bool lit = kind > 1.5;
  vec3 earth = (lit ? vec3(167.0, 125.0, 83.0) : vec3(129.0, 96.0, 62.0)) / 255.0;
  float band = depth + (vnoise(vec2(along * 3.0, depth * 0.5)) - 0.5) * 0.5;
  earth *= 0.94 + 0.1 * vnoise(vec2(along * 1.5, band * 2.2));
  earth *= 1.0 - min(depth, 8.0) * 0.025;
  vec2 sg = vec2(along * 12.0, depth * 6.0); ivec2 si = ivec2(floor(sg));
  if (hash(si + ivec2(5, 1)) > 0.8) {
    vec2 ctr = vec2(si) + vec2(hash(si), hash(si + ivec2(1, 1))) * 0.5 + 0.25;
    earth = mix(earth, earth * 1.25, (1.0 - smoothstep(0.18, 0.26, length(sg - ctr))) * shows(24.0, fp));
  }
  float strand = hash(ivec2(int(floor(along * 60.0)), 41));
  float lipDepth = 0.6 + (vnoise(vec2(along * 9.0, 3.0)) - 0.5) * 0.4 + (strand - 0.5) * 0.3 * shows(60.0, fp);
  ivec2 uc = ivec2(floor(p - back));
  bool under = (int(texelFetch(uEdges, ivec2(uc.x * 2 + 1, uc.y), 0).w + 0.5) & 3) == 2;
  vec3 col = earth;
  float soil = (k == 3 ? 3.4 : 2.6) + (vnoise(vec2(along * 1.3, 9.0)) - 0.5) * 1.6;
  if (depth > soil - 0.3) {
    vec3 rock = rockAt(p, -depth, fp) * (lit ? 1.0 : 0.74) * (1.0 - min(depth, 14.0) * 0.01);
    col = mix(earth, rock, smoothstep(soil - 0.3, soil + 0.15, depth + (vnoise(vec2(along * 14.0, depth * 3.0)) - 0.5) * 0.5));
  }
  if (k == 1 && depth < lipDepth && !under) {
    col = (lit ? vec3(102.0, 140.0, 60.0) : vec3(80.0, 112.0, 48.0)) / 255.0;
    col *= mix(1.08, 0.8, depth / lipDepth);
    col *= 1.0 + (vnoise(vec2(along * 70.0, depth * 1.2)) - 0.5) * 0.35 * shows(70.0, fp);
  } else if (k == 3 && depth < lipDepth) {
    col = (lit ? vec3(194.0, 188.0, 142.0) : vec3(160.0, 154.0, 115.0)) / 255.0;
  } else if (k == 1 && depth < lipDepth + 0.25 && !under) {
    col = earth * 0.72;
  }
  return col;
}

void main() {
  gScreen = vWorld * uMap.z;
  vec2 fs = fwidth(gScreen);
  gScreenFp = max(fs.x, fs.y) * 1.5;
  vec2 fw = fwidth(vGround) + vec2(fwidth(vWall.y) * (vWall.x > 0.5 ? 0.5 : 0.0));
  float fp = max(fw.x, fw.y);
  float steep = vSteep;
  if (vWall.x > 4.5) {
    float a = 0.62 + 0.2 * smoothstep(0.0, 3.0, vWall.y);
    vec3 c = mix(vec3(0.33, 0.53, 0.68), vec3(0.19, 0.37, 0.54), smoothstep(0.0, 5.0, vWall.y));
    finalColor = vec4(c * a, a) * vTint;
    return;
  }
  if (vWall.x > 2.5) {
    vec4 f = fringeColour(vGround, vWall.y) * (1.0 - smoothstep(0.3, 0.7, lieAt(vGround).x));
    if (f.a <= 0.003) { finalColor = vec4(0.0); return; }
    finalColor = vec4(f.rgb * f.a, f.a) * vTint;
    return;
  }
  vec3 col;
  if (vWall.x < 0.5) {
    float level = texelFetch(uEdges, ivec2(int(floor(vGround.x)) * 2 + 1, int(floor(vGround.y))), 0).z;
    float beach = 0.0;
    float over = 0.0;
    float sandy = 0.0;
    if (level > -900.0) {
      vec2 lq = vGround - 0.5; ivec2 lc = ivec2(floor(lq)); vec2 lf = lq - floor(lq);
      level = mix(mix(levelAt(lc, level), levelAt(lc + ivec2(1, 0), level), lf.x), mix(levelAt(lc + ivec2(0, 1), level), levelAt(lc + ivec2(1, 1), level), lf.x), lf.y);
      over = vWall.y - level + (fbm(vGround * 2.3 + 9.0) - 0.5) * 0.5;
      float shore = fbm(vGround * 0.11 + 40.0);
      sandy = smoothstep(0.44, 0.56, shore);
      float rim = mix(mix(0.02, 0.22, smoothstep(0.26, 0.38, shore)), 0.6, sandy);
      beach = 1.0 - smoothstep(mix(-0.08, 0.15, sandy), rim, over);
    }
    col = vec3(0.0);
    if (beach < 1.0) {
      col = toned(topColour(vGround, fp), vGround, level > -900.0 ? 1.0 - smoothstep(0.5, 3.6, over) : 0.0, vWall.x);
      if (steep > 1.2) {
        float bare = smoothstep(1.7, 3.4, steep + (fbm(vGround * 2.2 + 3.0) - 0.5) * 2.2);
        if (bare > 0.0) col = mix(col, dirtAt(vGround, fp) * 0.88, bare * 0.85);
      }
      if (steep > 3.2) {
        vec3 rock = rockAt(vGround, vWall.y, fp);
        float moss = smoothstep(0.0, -0.18, vWall.x) * smoothstep(0.45, 0.62, fbm(vec2((vGround.x - vGround.y) * 1.2, vWall.y * 0.5 + (vGround.x + vGround.y) * 0.6) + 53.0));
        col = mix(col, mix(rock, vec3(0.33, 0.44, 0.2) * (0.7 + 0.6 * vnoise(vGround * 7.0)), moss * 0.42), smoothstep(3.6, 6.0, steep + (fbm(vGround * 3.1 + 11.0) - 0.5) * 1.6));
      }
      if (uMode.x > 0.5) {
        float can = canopyAt(vGround);
        if (can > 0.02) col = mix(col, forestFloor(vGround, fp), smoothstep(0.2, 0.68, can + (fbm(vGround * 1.9 + 21.0) - 0.5) * 0.4) * 0.88);
        col = litterOver(col, vGround, fp);
        float hth = heathFieldAt(vGround);
        if (hth > 0.02) col = heatherOver(col, vGround, fp, smoothstep(0.12, 0.5, hth + (fbm(vGround * 2.3 + 41.0) - 0.5) * 0.5) * (1.0 - smoothstep(1.6, 3.2, steep)));
        float chr = charFieldAt(vGround);
        if (chr > 0.02) col = charOver(col, vGround, fp, chr);
        float wrn = wornFieldAt(vGround);
        if (wrn > 0.02) col = wornOver(col, vGround, fp, wrn);
        if (fieldCell(ivec2(floor(vGround)))) col = fieldOver(col, vGround, fp);
      }
    }
    if (beach > 0.0) {
      vec3 stuff = vec3(0.0);
      if (sandy > 0.001) stuff = sandAt(vGround, fp) * sandy;
      if (sandy < 0.999) stuff += dirtAt(vGround, fp) * 0.8 * (1.0 - sandy);
      col = mix(col, strandOver(stuff, vGround, over, sandy, fp) * mix(0.7, 1.0, smoothstep(-0.02, 0.16, over)), beach);
    }
    bool wetHere = int(texelFetch(uEdges, ivec2(int(floor(vGround.x)) * 2 + 1, int(floor(vGround.y))), 0).w + 0.5) % 4 == 2;
    float soaked = lieAt(vGround).y;
    if (soaked > 0.01 && !wetHere) col *= 1.0 - 0.16 * soaked;
    if (lieAt(vGround).z > 0.01 && !wetHere) {
      col = mix(col, vec3(0.84, 0.88, 0.93), lieAt(vGround).z * 0.5 * (0.6 + 0.4 * vnoise(vGround * 9.0)) * (1.0 - smoothstep(2.2, 4.8, steep)));
    }
    // Snow round frozen water: see the WGSL twin.
    float rime = uLieA.w;
    if (rime > 0.01 && level > -900.0) {
      float reach = 0.5 + 1.5 * rime;
      float near = (1.0 - smoothstep(0.0, reach, over)) * smoothstep(-0.6, -0.1, over);
      float lieE = near * (0.5 + 0.9 * rime) * 1.3 - 0.3 + (fbm(vGround * 1.3 + 5.0) - 0.5) * 0.7;
      float coverE = smoothstep(0.0, 0.12, lieE) * (1.0 - smoothstep(2.2, 4.8, steep));
      if (coverE > 0.0) col = mix(col, snowAt(vGround, fp), coverE);
    }
    if (lieAt(vGround).x > 0.0 && !wetHere) {
      float lie = lieAt(vGround).x * 1.3 - 0.3 + (fbm(vGround * 1.3 + 5.0) - 0.5) * 0.7 + vWall.y * 0.008;
      float cover = smoothstep(0.0, 0.12, lie) * (1.0 - smoothstep(2.2, 4.8, steep));
      if (cover > 0.0) col = mix(col, snowAt(vGround, fp), cover);
    }
    col = relit(sloped(col, mix(vWall.x, max(vWall.x, -0.03), beach)), vGround, vWall.y, uMode.x < 0.5);
  } else {
    col = wallColour(vGround, vWall.x, vWall.y, fp);
    if (vWall.x > 1.5) {
      vec4 own = cellAt(ivec2(floor(vGround - vec2(0.0, 0.02))));
      col = relit(col, vGround + vec2(0.0, 0.002), own.y - 128.0 - vWall.y, false);
    }
  }
  finalColor = vec4(col, 1.0) * vTint;
}
`;
