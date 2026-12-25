/**
 * RAIN INTO THE WATER, as runoff: what does not soak into the land runs downhill to where water stands, and is
 * poured there; in dry weather the same places give a little back to the air. A river rises in a storm and with
 * the thaw, and a lake falls in a dry summer — through the solver, as any water does.
 *
 * Not rain over every column: that is the whole map each frame, on the device too. Each tile drains downhill, by
 * the steepest way, to the first standing water it reaches (its SINK); a sink takes the rain of every tile that
 * drains to it, less what its cover soaks up. A tile that drains to a hollow with no water in it soaks it up there (the ground darkens
 * it). So the pouring is onto a few hundred tiles, every half second. @see world/weather runoffAt
 */
import { YEAR_SECONDS } from "../calendar";
import type { Grid } from "../grid";
import { runoffAt, type Lying } from "../weather";
import { drainAt, pourAt, type WaterField } from "./field";
import { fluidIndexOf } from "./materials";
import { COVER } from "../vegetation/fields";

/**
 * The sinks: tile indices, how many tiles drain to each, and how much of their rain runs off — each tile counted
 * by what covers it (@see soakOf): a wood soaks it up, paving sheds it all.
 */
export type Catchment = { sink: Int32Array; area: Float32Array; runoff: Float32Array; n: number };

/** How much of the rain on a tile runs off, against open grass: by its cover and trees, or built over. */
export function soakOf(g: Grid, i: number): number {
  if (g.paved[i] || g.structureAt[i] >= 0) return 1.4;
  switch (g.veg.cover[i]) {
    case COVER.wood: return 1 - 0.18 * g.veg.density[i];
    case COVER.scrub: case COVER.meadow: case COVER.hedge: case COVER.row: return 0.7;
    case COVER.reeds: return 0.6;
    case COVER.field: return 0.9;
    case COVER.burnt: return 1.25;
    default: return 1;
  }
}

/**
 * WHERE EACH TILE'S RAIN GOES: downhill by the steepest way — a diagonal counted its length — to the first tile
 * with water standing on it (`wet`); none, if it comes to a hollow or the edge first.
 */
export function catchment(g: Grid, wet: (i: number) => boolean): Catchment {
  const more = catchmentBy(g, wet);
  for (;;) { const c = more(Infinity); if (c) return c; }
}

/**
 * {@link catchment}, A PART AT A TIME: each call goes over `tiles` more of the map and gives the catchment once
 * the last is done, null till then. A map of a thousand tiles is a thirtieth of a second of this at once, every
 * time the plants or the water changed; asked of the map as it is at each call, which is near enough.
 */
export function catchmentBy(g: Grid, wet: (i: number) => boolean): (tiles: number) => Catchment | null {
  const W = g.w, H = g.h, N = W * H;
  /** Where each tile's rain ends: a sink's index, −1 none, −2 not yet known. */
  const to = new Int32Array(N).fill(-2);
  // (Each way written out, in the order of `STEPS` — the first of two as steep is the one taken — and the sums by
  // the tile and not in maps: a map of a thousand tiles is a million tiles of this at every edit.)
  const hs = g.height;
  const down = (i: number): number => {
    const x = i % W, y = (i / W) | 0, h = hs[i], e = x < W - 1, w = x > 0, s = y < H - 1, n = y > 0;
    let best = -1, drop = 0, d: number;
    if (e && (d = h - hs[i + 1]) > drop) { drop = d; best = i + 1; }
    if (w && (d = h - hs[i - 1]) > drop) { drop = d; best = i - 1; }
    if (s && (d = h - hs[i + W]) > drop) { drop = d; best = i + W; }
    if (n && (d = h - hs[i - W]) > drop) { drop = d; best = i - W; }
    if (e && s && (d = (h - hs[i + W + 1]) / Math.SQRT2) > drop) { drop = d; best = i + W + 1; }
    if (e && n && (d = (h - hs[i - W + 1]) / Math.SQRT2) > drop) { drop = d; best = i - W + 1; }
    if (w && s && (d = (h - hs[i + W - 1]) / Math.SQRT2) > drop) { drop = d; best = i + W - 1; }
    if (w && n && (d = (h - hs[i - W - 1]) / Math.SQRT2) > drop) { drop = d; best = i - W - 1; }
    return best;
  };
  const path: number[] = [];
  const area = new Uint32Array(N), off = new Float64Array(N), sinks: number[] = [];
  let at = 0, summed = 0;
  return (tiles) => {
  const end1 = Math.min(N, at + tiles);
  for (let i = at; i < end1; i++) {
    if (to[i] !== -2) continue;
    let j = i;
    path.length = 0;
    // Walk down till a wet tile, a hollow, or a tile already known.
    while (to[j] === -2 && !wet(j)) { path.push(j); to[j] = -3; const k = down(j); if (k < 0) { j = -1; break; } j = k; }
    const end = j < 0 ? -1 : wet(j) ? j : to[j] === -3 ? -1 : to[j];
    if (j >= 0 && wet(j)) to[j] = j;
    for (const p of path) to[p] = end;
  }
  at = end1;
  if (at < N) return null;
  // (The sums are four times as quick as the walks: as many more of them a call.)
  const end2 = Math.min(N, summed + tiles * 4);
  for (let i = summed; i < end2; i++) {
    const t = to[i];
    if (t < 0) continue;
    if (area[t]++ === 0) sinks.push(t);
    off[t] += soakOf(g, i);
  }
  summed = end2;
  if (summed < N) return null;
  const out: Catchment = { sink: Int32Array.from(sinks), area: new Float32Array(sinks.length), runoff: new Float32Array(sinks.length), n: sinks.length };
  for (let k = 0; k < sinks.length; k++) { out.area[k] = area[sinks[k]]; out.runoff[k] = off[sinks[k]]; }
  return out;
  };
}

/** The most a sink is given or loses, half steps a second: a sink of a whole map's land is not a fountain. */
const MOST = 1.5;

/**
 * POUR THE RUNOFF of `seconds` of play at `t` (years) into the sinks, and take what the air takes: the rain on a
 * sink's land over its one tile. Returns the net poured, half steps over tiles, for a readout.
 */
export function stepRain(g: Grid, field: WaterField, c: Catchment, t: number, seconds: number, lying?: Lying): number {
  if (seconds <= 0 || !c.n) return 0;
  const r = runoffAt(t, lying), off = r.off / YEAR_SECONDS, up = r.up / YEAR_SECONDS;
  if (!off && !up) return 0;
  const water = fluidIndexOf("water");
  let sum = 0;
  for (let k = 0; k < c.n; k++) {
    const i = c.sink[k], x = i % g.w, y = (i / g.w) | 0;
    // (What runs off its land in, by what covers it; what the air takes, over all of it as before.)
    const rate = Math.max(-MOST, Math.min(MOST, c.runoff[k] * off - c.area[k] * up)), d = rate * seconds;
    if (d > 0) pourAt(field, x, y, d, water, g, 0);
    else drainAt(field, x, y, -d, 0);
    sum += d;
  }
  return sum;
}
