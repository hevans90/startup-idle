/**
 * World v2 — HOW COLD IT IS OVER THE WATER, for the ice: the weather's own warmth where the map is, by the calendar
 * itself (in play a year looked at freezes nothing, as it pours nothing; in the editor it does, @see iceTempLooked), one number for the whole
 * map — a front crosses it in half a minute, and ice is minutes in the making. @see fluid/ice, weather
 *
 * `?temp=-5` in the address and `__iceTemp(-5)` hold it, to look at a freeze or a thaw; `__iceTemp(null)` lets it go.
 */
import { LOCK, iceAfter } from "../../fluid/ice";
import { useCalendarStore } from "../../state/calendar.store";
import { YEAR_SECONDS } from "../calendar";
import type { Grid } from "../grid";
import { frontLag, groundAt, weatherAt } from "../weather";
import { COLUMNS_PER_TILE, type WaterField } from "./field";

const asked = typeof location !== "undefined" ? /[?&]temp=(-?\d+(?:\.\d+)?)/.exec(location.search) : null;
let held: number | null = asked ? Number(asked[1]) : null;
/** Hold the warmth over the water at `temp` °C, or let the weather say again. */
export const holdIceTemp = (temp: number | null) => { held = temp; };
let hurry = 1;
/** How many times as fast as it would the ice comes and goes — on water, in mains, in sewers: to look at a freeze or a thaw without waiting a winter for it. One is as it is. */
export const holdIceSpeed = (times: number) => { hurry = Math.max(0, times); };
export const iceSpeed = (): number => hurry;
/** The warmth it is held at, or null where the weather says. For the editor's slider. */
export const heldIceTemp = (): number | null => held;
/** The warmth over the water of a map `w` by `h` cells at the calendar's `t` (years), °C. */
export const iceTempAt = (t: number, w: number, h: number): number => held ?? weatherAt(t - frontLag(w / 2, h / 2)).temp;

/**
 * IN THE EDITOR, A YEAR LOOKED AT FREEZES: the warmth of the year the slider holds (`year`), so a winter looked at
 * has its ice — and where snow is lying in that look it is cold enough for some, whatever the hour's weather says:
 * snow on the banks of open water reads as a fault. Not in play, where a look must not freeze a town's pipes.
 */
export function iceTempLooked(year: number): number {
  if (held !== null) return held;
  const temp = weatherAt(year).temp, snow = groundAt(year).snow;
  return snow > 0.2 ? Math.min(temp, -4 * snow) : temp;
}

/** The year by the calendar itself, for what is saved with a map and what is made of it when it is opened. */
export const iceYear = (): number => useCalendarStore.getState().real();
/** Seconds of the time since a map was saved that its ice is taken through when it is opened: the last of it. */
export const AWAY_LOOK = 1800;
const AWAY_STEP = 10;
/**
 * HOW COLD IT HAS BEEN SINCE a map was saved at `from` (years): the warmth every `dt` seconds of the last
 * `AWAY_LOOK` of it, up to now — what its ice is taken through. Nothing where no time has gone by.
 */
export function awayTemps(from: number, now = iceYear()): { temps: number[]; dt: number } {
  const secs = Math.min(AWAY_LOOK, Math.max(0, (now - from) * YEAR_SECONDS)), n = Math.floor(secs / AWAY_STEP + 1e-6);
  const temps: number[] = [];
  for (let k = 0; k < n; k++) temps.push(held ?? weatherAt(now - ((n - k - 0.5) * AWAY_STEP) / YEAR_SECONDS).temp);
  return { temps, dt: AWAY_STEP };
}

/**
 * SAVED WITH THE MAP: the ice on each tile, the mean of its columns — or null where there is none; and as a file
 * read it, kept with its grid and the year it was saved in until a water field is made for that grid, as the
 * fouling is. @see serializeWorld, restorePollution
 */
export function iceSaved(field: WaterField): Float32Array | null {
  const c = field.columns, n = COLUMNS_PER_TILE;
  if (!c.iced) return null;
  const w = Math.floor(c.nx / n), h = Math.floor(c.ny / n), out = new Float32Array(w * h);
  let any = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) s += c.ice[(y * n + j) * c.nx + x * n + k];
    if (s > 0) { out[y * w + x] = s / (n * n); any = true; }
  }
  return any ? out : null;
}
const saved = new WeakMap<Grid, { ice: Float32Array; year: number }>();
export const stashIce = (g: Grid, ice: Float32Array, year: number) => { saved.set(g, { ice, year }); };
/**
 * Put a loaded map's ice on the water made for it: what it was saved with, taken through the time since
 * (@see awayTemps), frozen out of the water standing in each column — never more than is there. Nothing if it was
 * saved without any.
 */
export function restoreIce(field: WaterField, g: Grid, now = iceYear()) {
  const was = saved.get(g);
  if (!was) return;
  saved.delete(g);
  const c = field.columns, n = COLUMNS_PER_TILE, w = Math.floor(c.nx / n);
  if (was.ice.length !== w * Math.floor(c.ny / n)) return;
  const { temps, dt } = awayTemps(was.year, now);
  // (A thaw takes the same off every tile, and a tile's own thickness says how it grew: worked out per thickness once.)
  const after = new Map<number, number>();
  let any = false;
  for (let i = 0; i < was.ice.length; i++) {
    const v0 = was.ice[i];
    if (!(v0 > 0)) continue;
    let v = after.get(v0);
    if (v === undefined) { v = iceAfter(v0, temps, dt); after.set(v0, v); }
    if (!(v > 0)) continue;
    const x = i % w, y = (i / w) | 0;
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const q = (y * n + j) * c.nx + x * n + k, take = Math.min(c.depth[q], v);
      if (take > 0) {
        c.depth[q] -= take; c.ice[q] += take; any = true;
        // (A sheet is the floor: what is left under it is parked. @see ColumnField.under)
        if (c.ice[q] >= LOCK) { c.under[q] += c.depth[q]; c.depth[q] = 0; }
      }
    }
  }
  if (any) c.iced = true;
}
