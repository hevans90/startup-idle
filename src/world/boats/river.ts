/**
 * World v2 — the map's rivers, as boats and seaports see them.
 *
 * A RIVER is water that comes in over the map's edge: the tiles deep enough to
 * float a boat that are joined, a side at a time, to a tile with an inflow.
 * A lake is not one, nor a puddle, however deep — nothing arrives on them and
 * nothing leaves. Each river is its own component, so a seaport on one does
 * not send boats down another. @see Grid.inflow
 *
 * Where a river comes in is where its boats appear (its SOURCES, the inflow
 * tiles), and where it reaches the rim anywhere else is where they go (its
 * EXITS). Every river tile knows how many steps it is from an exit, so a boat
 * under way can find the way out round any bend by going downhill on that
 * count — the current alone stalls in a pool or a slack reach. @see downstream
 *
 * PURE: a grid and a depth per tile in, a map out. The store reads the depth
 * from the water; a fixture, built before there is any water, from the pool
 * it was filled with. Recomputed now and then rather than kept up to date,
 * because the water it depends on never stops moving. @see stepTraffic
 */
import { COLUMNS_PER_TILE } from "../water/field";
import type { ColumnField } from "../../fluid/columns";
import { ICE_SHIP } from "../../fluid/ice";
import { footprintCells, inBounds, type Grid } from "../grid";
import { SHIP_CLASSES } from "./classes";

/** Deeper than this, in half steps, and a tile is navigable river. */
export const RIVER_DEPTH = 1;
/** Half steps under a river's highest-held inflow that an inflow still counts as a source. */
const SOURCE_SLACK = 0.5;
/** How far down a river, in steps along it, the rim has to be to be a way out. */
const EXIT_FROM_SOURCE = 8;

export type RiverMap = {
  w: number;
  h: number;
  /** Which river a tile is in, from 1; nought for none. */
  river: Int32Array;
  /** Steps to the nearest exit of its river; Infinity off the river or with no exit. */
  toExit: Float32Array;
  /** Inflow tiles, per river. */
  sources: { x: number; y: number; river: number }[];
  /** Exit tiles, per river. */
  exits: { x: number; y: number; river: number }[];
  /** How deep each tile stands, half steps. */
  depth: Float32Array;
  /** How many tiles deep enough for a river are shut by ice. @see ICE_SHIP */
  iced: number;
  /**
   * How many of the ship classes can get to a tile: from where its river
   * comes in, and on to a way out, through water deep enough for them all
   * the way. One for a boat, three for a ship; nought off the river.
   * @see SHIP_CLASSES
   */
  reach: Uint8Array;
  /** Steps to the nearest exit a class can reach, through its own channel; by class. */
  toExitOf: Float32Array[];
  /** How far a river tile is from the bank, in steps: one for a tile against it. Nought off the river. @see midstream */
  shore: Float32Array;
};

/**
 * Whether any river tile lies within `d` tiles — along either axis, the
 * square round it — of a footprint.
 */
export function riverWithin(r: RiverMap, x0: number, y0: number, w: number, h: number, d: number): boolean {
  for (let y = Math.max(0, y0 - d); y < Math.min(r.h, y0 + h + d); y++) {
    for (let x = Math.max(0, x0 - d); x < Math.min(r.w, x0 + w + d); x++) {
      if (r.river[y * r.w + x] > 0) return true;
    }
  }
  return false;
}

/**
 * Whether a map has a RIVER on it at all: water fed over the map's edge, not
 * a lake. Read off the standing water, so it needs no running water field.
 * @see Grid.inflow
 */
export function hasRiver(g: Grid): boolean {
  // (Kept while the map is as it was: asked by more than one thing at each edit, and each a look over the whole map.)
  if (riverKept && riverKept.g === g && riverKept.rev === g.rev) return riverKept.has;
  const has = mapRiver(g, poolDepthOf(g), undefined, undefined, poolBox(g)).sources.length > 0;
  riverKept = { g, rev: g.rev, has };
  return has;
}
let riverKept: { g: Grid; rev: number; has: boolean } | null = null;

/** The tiles a grid's own standing water lies in, both ends in; null with none. */
export function poolBox(g: Grid): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = g.w, y0 = g.h, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < g.h; y++) for (let x = 0; x < g.w; x++, i++) if (g.pool[i] > 0) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** The mean depth over a tile's columns, storey nought, with what lies under a sheet of ice: a river frozen over is as deep as it was. */
export function tileDepthOf(c: ColumnField): (i: number, x: number, y: number) => number {
  const n = COLUMNS_PER_TILE;
  return (_i, x, y) => {
    let s = 0;
    for (let j = 0; j < n; j++) {
      const row = (y * n + j) * c.nx + x * n;
      for (let k = 0; k < n; k++) s += c.depth[row + k] + (c.iced ? c.under[row + k] : 0);
    }
    return s / (n * n);
  };
}

/** The mean ice over a tile's columns, storey nought: what shuts a tile to boats. @see ICE_SHIP */
export function tileIceOf(c: ColumnField): (i: number, x: number, y: number) => number {
  const n = COLUMNS_PER_TILE;
  return (_i, x, y) => {
    if (!c.iced) return 0;
    let s = 0;
    for (let j = 0; j < n; j++) {
      const row = (y * n + j) * c.nx + x * n;
      for (let k = 0; k < n; k++) s += c.ice[row + k];
    }
    return s / (n * n);
  };
}

/** A grid's own standing water as a depth per tile, for a map with no field yet. */
export const poolDepthOf = (g: Grid) => (i: number) => g.pool[i];

const onRim = (g: Grid, x: number, y: number) => x === 0 || y === 0 || x === g.w - 1 || y === g.h - 1;

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export function mapRiver(
  g: Grid, depthAt: (i: number, x: number, y: number) => number, minDepth = RIVER_DEPTH,
  iceAt?: (i: number, x: number, y: number) => number,
  /** The tiles there is any water over, both ends in: the rest are not asked about. Null, none; left out, all. */
  wet?: { x0: number; y0: number; x1: number; y1: number } | null,
): RiverMap {
  const n = g.w * g.h;
  let iced = 0;
  const deep = new Uint8Array(n);
  const depth = new Float32Array(n);
  const bx0 = wet ? Math.max(0, wet.x0) : 0, by0 = wet ? Math.max(0, wet.y0) : 0;
  const bx1 = wet === null ? -1 : wet ? Math.min(g.w - 1, wet.x1) : g.w - 1, by1 = wet === null ? -1 : wet ? Math.min(g.h - 1, wet.y1) : g.h - 1;
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      const i = y * g.w + x;
      depth[i] = depthAt(i, x, y);
      // A STRUCTURE'S FOOTPRINT is never river, whatever is under it.
      if (g.structureAt[i] < 0 && depth[i] > minDepth) deep[i] = 1;
      // ICED OVER, it is no river to a boat, deep as it is under the ice.
      if (iceAt && g.structureAt[i] < 0) {
        const ice = iceAt(i, x, y);
        if (ice > ICE_SHIP && depth[i] + ice > minDepth) { deep[i] = 0; iced++; }
      }
    }
  }
  const river = new Int32Array(n);
  const toExit = new Float32Array(n).fill(Infinity);
  const sources: RiverMap["sources"] = [];
  const exits: RiverMap["exits"] = [];
  let label = 0;
  const queue = new Int32Array(n);

  for (let y0 = by0; y0 <= by1; y0++) for (let x0 = bx0; x0 <= bx1; x0++) {
    const i0 = y0 * g.w + x0;
    if (!deep[i0] || river[i0] || g.inflow[i0] === 0) continue;
    // A NEW RIVER, flooded out from this inflow over every deep tile it touches.
    label++;
    let head = 0, tail = 0;
    queue[tail++] = i0;
    river[i0] = label;
    const members: number[] = [];
    while (head < tail) {
      const i = queue[head++];
      members.push(i);
      const x = i % g.w, y = (i / g.w) | 0;
      for (const [dx, dy] of STEPS) {
        const nx = x + dx, ny = y + dy;
        if (!inBounds(g, nx, ny)) continue;
        const j = ny * g.w + nx;
        if (deep[j] && !river[j]) { river[j] = label; queue[tail++] = j; }
      }
    }
    // Its sources and its exits: an inflow is where it comes in, and the rim
    // well down the river from it is where it goes out.
    //
    // WELL DOWN IT, by the river's own path: a river is often wider at the rim
    // than the inflow that feeds it, and the tiles either side of the inflow
    // touch the rim too. Counted as exits, they were the nearest way out of
    // the river for every boat that came in, and each one turned round and
    // left by the edge it had just arrived over.
    //
    // THE HIGHEST-HELD INFLOWS ONLY. An edge can be held at a level where a
    // river LEAVES as well as where it comes in — held lower, so it is the way
    // the water goes, and a river drained by a bare open edge runs too shallow
    // at the rim to float a boat out. Water comes in where it is held highest;
    // an inflow held lower than that is an exit like any other rim tile.
    let top = -Infinity;
    for (const i of members) if (g.inflow[i] !== 0) top = Math.max(top, g.height[i] + g.inflow[i]);
    const isSource = (i: number) => g.inflow[i] !== 0 && g.height[i] + g.inflow[i] >= top - SOURCE_SLACK;
    const fromSource = new Map<number, number>();
    head = 0; tail = 0;
    for (const i of members) {
      if (!isSource(i)) continue;
      sources.push({ x: i % g.w, y: (i / g.w) | 0, river: label });
      fromSource.set(i, 0);
      queue[tail++] = i;
    }
    while (head < tail) {
      const i = queue[head++];
      const x = i % g.w, y = (i / g.w) | 0;
      for (const [dx, dy] of STEPS) {
        const nx = x + dx, ny = y + dy;
        if (!inBounds(g, nx, ny)) continue;
        const j = ny * g.w + nx;
        if (river[j] === label && !fromSource.has(j)) { fromSource.set(j, fromSource.get(i)! + 1); queue[tail++] = j; }
      }
    }
    head = 0; tail = 0;
    const outs = exits.length;
    for (const i of members) {
      const x = i % g.w, y = (i / g.w) | 0;
      if (isSource(i) || !onRim(g, x, y) || !((fromSource.get(i) ?? Infinity) >= EXIT_FROM_SOURCE)) continue;
      exits.push({ x, y, river: label });
      toExit[i] = 0;
      queue[tail++] = i;
    }
    // NO WAY OUT, its last reach too shallow or a lake at its end: out by the way it comes in, or its boats gather there for ever.
    if (exits.length === outs) for (const i of members) {
      const x = i % g.w, y = (i / g.w) | 0;
      if (!isSource(i) || !onRim(g, x, y)) continue;
      exits.push({ x, y, river: label });
      toExit[i] = 0;
      queue[tail++] = i;
    }
    // Steps to the way out, over this river's tiles.
    while (head < tail) {
      const i = queue[head++];
      const x = i % g.w, y = (i / g.w) | 0;
      for (const [dx, dy] of STEPS) {
        const nx = x + dx, ny = y + dy;
        if (!inBounds(g, nx, ny)) continue;
        const j = ny * g.w + nx;
        if (river[j] === label && toExit[j] === Infinity) { toExit[j] = toExit[i] + 1; queue[tail++] = j; }
      }
    }
  }
  // THE CHANNEL OF EACH BIGGER CLASS: the tiles deep enough for it — and
  // open to the sky, for one too tall for a bridge — that are joined, through
  // tiles like them, both to a source and to an exit.
  const reach = new Uint8Array(n);
  for (let y = by0; y <= by1; y++) for (let i = y * g.w + bx0, e = y * g.w + bx1; i <= e; i++) if (river[i]) reach[i] = 1;
  const toExitOf = [toExit];
  for (let k = 1; k < SHIP_CLASSES.length; k++) {
    const cls = SHIP_CLASSES[k];
    const ok = (i: number) => river[i] > 0 && depth[i] > cls.depth && !(cls.tall && g.deck[i] !== 0);
    const flood = (seeds: readonly { x: number; y: number }[]) => {
      const out = new Float32Array(n).fill(Infinity);
      let head = 0, tail = 0;
      for (const s of seeds) {
        const i = s.y * g.w + s.x;
        if (ok(i) && out[i] === Infinity) { out[i] = 0; queue[tail++] = i; }
      }
      while (head < tail) {
        const i = queue[head++];
        const x = i % g.w, y = (i / g.w) | 0;
        for (const [dx, dy] of STEPS) {
          const nx = x + dx, ny = y + dy;
          if (!inBounds(g, nx, ny)) continue;
          const j = ny * g.w + nx;
          if (river[j] === river[i] && ok(j) && out[j] === Infinity) { out[j] = out[i] + 1; queue[tail++] = j; }
        }
      }
      return out;
    };
    const fromIn = flood(sources), out = flood(exits);
    for (let y = by0; y <= by1; y++) for (let i = y * g.w + bx0, e = y * g.w + bx1; i <= e; i++) {
      if (fromIn[i] !== Infinity && out[i] !== Infinity) reach[i] = k + 1;
      else out[i] = Infinity;
    }
    toExitOf.push(out);
  }
  // HOW FAR FROM THE BANK each tile is: out from the tiles that touch dry
  // land, a step at a time. The rim of the map is not a bank.
  const shore = new Float32Array(n);
  let head = 0, tail = 0;
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
    const i = y * g.w + x;
    if (!river[i]) continue;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx, ny = y + dy;
      if (inBounds(g, nx, ny) && !river[ny * g.w + nx]) { shore[i] = 1; queue[tail++] = i; break; }
    }
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % g.w, y = (i / g.w) | 0;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(g, nx, ny)) continue;
      const j = ny * g.w + nx;
      if (river[j] && !shore[j]) { shore[j] = shore[i] + 1; queue[tail++] = j; }
    }
  }
  return { w: g.w, h: g.h, river, toExit, sources, exits, depth, reach, toExitOf, shore, iced };
}

/**
 * Which way is MIDSTREAM from a point: away from the nearer bank, as a
 * vector no longer than one — strong hard against a bank, and nothing once
 * there are `clear` tiles of water on that side. For keeping a ship under
 * way off the banks. @see RiverMap.shore
 */
export function midstream(r: RiverMap, x: number, y: number, clear = 2.5): { x: number; y: number } {
  const tx = Math.round(x), ty = Math.round(y);
  if (tx < 0 || ty < 0 || tx >= r.w || ty >= r.h) return { x: 0, y: 0 };
  const here = r.shore[ty * r.w + tx];
  if (!here || here >= clear) return { x: 0, y: 0 };
  let vx = 0, vy = 0;
  for (const [dx, dy] of STEPS) {
    const nx = tx + dx, ny = ty + dy;
    // Dry land pushes away from itself; deeper water draws toward itself.
    const there = nx < 0 || ny < 0 || nx >= r.w || ny >= r.h ? here : r.shore[ny * r.w + nx];
    vx += (there - here) * dx;
    vy += (there - here) * dy;
  }
  // And within the tile: a boat in the half of it against the bank is pushed the harder.
  const m = Math.hypot(vx, vy);
  if (m < 1e-6) return { x: 0, y: 0 };
  const k = Math.min(1, (clear - here) / clear + 0.35);
  return { x: (vx / m) * k, y: (vy / m) * k };
}

/** Which river a tile is in, from 1, or nought. */
export const riverAt = (r: RiverMap, x: number, y: number) =>
  x < 0 || y < 0 || x >= r.w || y >= r.h ? 0 : r.river[y * r.w + x];

/**
 * The rivers a footprint stands on the BANK of: those a tile orthogonally
 * beside it is in. Empty when it touches none — or when it stands IN one,
 * which is not the bank. @see validatePlacement
 */
export function riversBeside(r: RiverMap, x0: number, y0: number, w: number, h: number): number[] {
  const out = new Set<number>();
  for (const c of footprintCells(x0, y0, w, h)) {
    if (riverAt(r, c.x, c.y)) return [];
    for (const [dx, dy] of STEPS) {
      const nx = c.x + dx, ny = c.y + dy;
      if (nx >= x0 && nx < x0 + w && ny >= y0 && ny < y0 + h) continue;
      const k = riverAt(r, nx, ny);
      if (k) out.add(k);
    }
  }
  return [...out];
}

/**
 * Which way is downstream at a point, in tile coordinates, as a unit vector:
 * down the steps-to-exit count across the tiles round it. Null off a river,
 * or on one with nowhere to go.
 */
export const downstream = (r: RiverMap, x: number, y: number, cls = 0) =>
  downhill(r.toExitOf[cls] ?? r.toExit, r.w, r.h, x, y, true);

/**
 * Which way is down a steps-to-somewhere count at a point, as a unit vector.
 *
 * Weighted over the tile's four neighbours rather than toward the least, so a
 * boat crossing from one tile to the next turns smoothly and does not snap
 * between the axes. With `outAtZero`, off the map from a tile at nought is
 * the way to go: the way out of the map, for an exit.
 */
export function downhill(
  field: Float32Array, w: number, h: number, x: number, y: number, outAtZero = false,
): { x: number; y: number } | null {
  const tx = Math.round(x), ty = Math.round(y);
  if (tx < 0 || ty < 0 || tx >= w || ty >= h) return null;
  const here = field[ty * w + tx];
  if (!Number.isFinite(here)) return null;
  let vx = 0, vy = 0;
  for (const [dx, dy] of STEPS) {
    const nx = tx + dx, ny = ty + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
      if (outAtZero && here === 0) { vx += dx; vy += dy; }
      continue;
    }
    const d = field[ny * w + nx];
    if (!Number.isFinite(d)) continue;
    vx += (here - d) * dx;
    vy += (here - d) * dy;
  }
  const m = Math.hypot(vx, vy);
  return m > 1e-6 ? { x: vx / m, y: vy / m } : null;
}

/**
 * Steps from the nearest of some river tiles to every other tile of their
 * river; Infinity elsewhere. The tiles are taken to be on one river. For a
 * bigger class, through its own channel only. @see RiverMap.reach
 */
export function stepsFrom(r: RiverMap, seeds: readonly { x: number; y: number }[], cls = 0): Float32Array {
  const out = new Float32Array(r.w * r.h).fill(Infinity);
  const label = seeds.length ? riverAt(r, seeds[0].x, seeds[0].y) : 0;
  if (!label) return out;
  const queue = new Int32Array(r.w * r.h);
  let head = 0, tail = 0;
  for (const s of seeds) {
    const i = s.y * r.w + s.x;
    if (r.river[i] !== label || r.reach[i] <= cls || out[i] === 0) continue;
    out[i] = 0;
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++];
    const cx = i % r.w, cy = (i / r.w) | 0;
    for (const [dx, dy] of STEPS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= r.w || ny >= r.h) continue;
      const j = ny * r.w + nx;
      if (r.river[j] === label && r.reach[j] > cls && out[j] === Infinity) { out[j] = out[i] + 1; queue[tail++] = j; }
    }
  }
  return out;
}

/** How many tiles of a class's channel are among the nine round a tile: its room to turn. */
export function basinAt(r: RiverMap, x: number, y: number, cls: number): number {
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < r.w && ny < r.h && r.reach[ny * r.w + nx] > cls) n++;
  }
  return n;
}

/** A place a boat ties up: its river tile, and the point in it it moors at. */
export type BerthSpot = { tx: number; ty: number; x: number; y: number; river: number };

/**
 * Where boats tie up at a structure on a river's bank: up to `n` river tiles
 * beside it, all along ONE side — the side with the most river beside it,
 * which is its quay — spread out along that side. Empty if no river is beside
 * it. Each point is in its tile, drawn in toward the quay. @see traffic
 */
export function berthsBeside(
  r: RiverMap, x0: number, y0: number, w: number, h: number, n: number,
): BerthSpot[] {
  const sides = new Map<string, BerthSpot[]>();
  for (const c of footprintCells(x0, y0, w, h)) {
    for (const [dx, dy] of STEPS) {
      const nx = c.x + dx, ny = c.y + dy;
      if (nx >= x0 && nx < x0 + w && ny >= y0 && ny < y0 + h) continue;
      const river = riverAt(r, nx, ny);
      if (!river) continue;
      const key = `${dx},${dy}`;
      const list = sides.get(key) ?? [];
      list.push({ tx: nx, ty: ny, x: nx - dx * BERTH_IN, y: ny - dy * BERTH_IN, river });
      sides.set(key, list);
    }
  }
  let quay: BerthSpot[] = [];
  for (const list of sides.values()) if (list.length > quay.length) quay = list;
  quay.sort((a, b) => a.tx - b.tx || a.ty - b.ty);
  if (quay.length <= n) return quay;
  // Spread along it: the middle for one, the ends and between for more.
  if (n === 1) return [quay[(quay.length - 1) >> 1]];
  return Array.from({ length: n }, (_, k) => quay[Math.round((k * (quay.length - 1)) / (n - 1))]);
}

/** How far in from its tile's middle toward the quay a boat ties up, tiles. */
const BERTH_IN = 0.2;

/** Whether a tile index is an exit — for a boat to leave the map by. */
export const isExit = (r: RiverMap, x: number, y: number) => {
  const tx = Math.round(x), ty = Math.round(y);
  return tx >= 0 && ty >= 0 && tx < r.w && ty < r.h && r.toExit[ty * r.w + tx] === 0;
};
