/**
 * World v2 — A RIVER IN FLOOD: the water held where a river comes onto the
 * map rises for a while, runs down the channel, and over any bank too low to
 * hold it. Real water, from the same solver as the river itself.
 *
 * Which buildings it reached is asked of the water and not worked out from
 * the map: a house counts as flooded when the water against it stands
 * higher than it did before the flood, so a house that always stood by the
 * river is not flooded by the river being there. @see floodBaseline
 *
 * The event and its choices are the director's. @see stepEvents
 */
import { housedBy, residentsIn } from "../../game/housing";
import type { GeneratorId } from "../../state/generators.store";
import type { Grid, Structure } from "../grid";
import { idx } from "../grid";
import { structureDef } from "../structures/def";
import { fluidIndexOf } from "../water/materials";
import { drainAt, type WaterField } from "../water/field";
import { fluidAt, ring } from "./sludge";
import { isDamaged } from "./damage";

/**
 * How far over its banks a flood comes, half steps: a river rises to its
 * lowest bank near where it comes on, and this much more. Never less than
 * MIN_RISE, nor more than MAX_RISE. @see floodPeak
 */
export const FLOOD_OVER = 2;
const MIN_RISE = 2, MAX_RISE = 12;
/** How near the river's head its banks are looked for, in tiles. */
const BANK_REACH = 8;
/** Seconds the water takes to rise, stays up, and takes to fall, at the head. */
export const FLOOD_UP = 15;
export const FLOOD_HOLD = 90;
export const FLOOD_DOWN = 15;
export const FLOOD_SECONDS = FLOOD_UP + FLOOD_HOLD + FLOOD_DOWN;
/** Half steps above its usual level the water against a building must stand to flood it. */
export const FLOODED = 1;

/** How far the river is risen, in half steps, `t` seconds after the flood struck, rising to `peak`. */
export function riseAt(t: number, peak: number): number {
  if (t <= 0 || t >= FLOOD_SECONDS) return 0;
  const k = t < FLOOD_UP ? t / FLOOD_UP : t < FLOOD_UP + FLOOD_HOLD ? 1 : (FLOOD_SECONDS - t) / FLOOD_DOWN;
  return Math.round(peak * k);
}

/**
 * HOW HIGH THIS MAP'S RIVER RISES, half steps over its usual level: over its
 * lowest bank near the head, by a little. A river in a gorge has to rise a
 * long way to flood anything and one in a meadow hardly at all, and a fixed
 * rise would be nothing to one and a lake to the other.
 */
export function floodPeak(g: Grid): number {
  let surface = -Infinity;
  for (let i = 0; i < g.inflow.length; i++) {
    if (g.inflow[i] <= 0) continue;
    surface = Math.max(surface, g.height[i] + g.inflow[i]);
  }
  if (surface === -Infinity) return 0;
  // (Each cell asked once whether a head is near it, off a table of sums. Every head's neighbourhood looked over was
  // a tenth of a second on a map with a sea of them, twice a second.)
  const W = g.w + 1, sums = new Int32Array(W * (g.h + 1));
  for (let y = 0; y < g.h; y++) {
    let row = 0;
    for (let x = 0; x < g.w; x++) {
      if (g.inflow[idx(g, x, y)] > 0) row++;
      sums[(y + 1) * W + x + 1] = sums[y * W + x + 1] + row;
    }
  }
  let bank = Infinity;
  for (let y = 0; y < g.h; y++) {
    const y0 = Math.max(0, y - BANK_REACH), y1 = Math.min(g.h, y + BANK_REACH + 1);
    for (let x = 0; x < g.w; x++) {
      const z = g.height[idx(g, x, y)];
      if (z <= surface || z >= bank) continue;
      const x0 = Math.max(0, x - BANK_REACH), x1 = Math.min(g.w, x + BANK_REACH + 1);
      if (sums[y1 * W + x1] - sums[y0 * W + x1] - sums[y1 * W + x0] + sums[y0 * W + x0] > 0) bank = z;
    }
  }
  const rise = Number.isFinite(bank) ? bank - surface + FLOOD_OVER : MIN_RISE;
  return Math.max(MIN_RISE, Math.min(MAX_RISE, rise));
}

/** HOW FAR A DROUGHT LETS THE RIVER DOWN at its head, half steps: past its deepest stage, so none comes on. */
export function droughtDrop(g: Grid): number {
  let most = 0;
  for (let i = 0; i < g.inflow.length; i++) most = Math.max(most, g.inflow[i]);
  return most;
}

/** Where the map's rivers come on: the middle of their inflow, or null with none. */
export function riverHead(g: Grid): { x: number; y: number } | null {
  let n = 0, sx = 0, sy = 0;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (g.inflow[idx(g, x, y)] > 0) { n++; sx += x; sy += y; }
    }
  }
  return n ? { x: Math.round(sx / n), y: Math.round(sy / n) } : null;
}

/** Whether a building is one a flood can reach that matters: housing, or a port. */
const floodable = (s: Structure) => !!housedBy(s.def) || !!structureDef(s.def)?.port;

/** The deepest water against a building, half steps. */
function waterBy(field: WaterField, g: Grid, s: Structure, water: number): number {
  let most = 0;
  for (const t of ring(g, s)) most = Math.max(most, fluidAt(field, t.x, t.y, water));
  return most;
}

/** The map before a flood: how deep the water stood against each house and port, and which tiles were dry. */
export type FloodBase = { water: Map<number, number>; dry: Uint8Array };

export function floodBaseline(field: WaterField, g: Grid): FloodBase {
  const water = fluidIndexOf("water"), out = new Map<number, number>();
  for (const s of g.structures.values()) if (floodable(s)) out.set(s.id, waterBy(field, g, s, water));
  const dry = new Uint8Array(g.w * g.h);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) dry[idx(g, x, y)] = fluidAt(field, x, y, water) > 0 ? 0 : 1;
  return { water: out, dry };
}

/** A baseline as it is kept with the company: the level by house, which tiles were dry as runs of dry and wet by turns, and what was done about the flood. */
export type SavedFloodBase = { water: [number, number][]; dry: number[]; shield: FloodShield };
let kept: { g: Grid; base: FloodBase; shield: FloodShield } | null = null;
/** THE BASELINE OF THE FLOOD ON, given to be kept with the event, or null with none: after a reload the water stands high, and the map would be taken for wet. */
export const keepFloodBase = (g: Grid, base: FloodBase | null, shield: FloodShield = null) => { kept = base && { g, base, shield }; };
/** The one kept, or put back, for this map. */
export const keptFloodBase = (g: Grid) => (kept?.g === g ? kept : null);
export function savedFloodBase(g: Grid): SavedFloodBase | null {
  const k = keptFloodBase(g);
  if (!k) return null;
  const dry: number[] = [];
  let was = 1, n = 0;
  for (const d of k.base.dry) { if (d === was) n++; else { dry.push(n); was = d; n = 1; } }
  dry.push(n);
  return { water: [...k.base.water], dry, shield: k.shield };
}
export function restoreFloodBase(g: Grid, was: SavedFloodBase | null | undefined): void {
  kept = null;
  if (!was || !Array.isArray(was.water) || !Array.isArray(was.dry) || was.dry.reduce((a, n) => a + n, 0) !== g.w * g.h) return;
  const dry = new Uint8Array(g.w * g.h);
  let i = 0;
  was.dry.forEach((n, k) => { if (k % 2 === 0) dry.fill(1, i, i + n); i += n; });
  kept = { g, base: { water: new Map(was.water), dry }, shield: was.shield === "sandbags" || was.shield === "evacuate" ? was.shield : null };
}

/** Half steps a second that floodwater left on dry ground soaks away. */
const SOAK_RATE = 0.08;

/**
 * Floodwater left where the ground was dry, soaking away, for `dt` seconds.
 * Without it a flat field keeps a film of the flood for ever: nothing runs
 * off ground that is level. Returns the tiles still wet after it.
 */
export function soakAway(field: WaterField, g: Grid, dry: Uint8Array, dt: number): number {
  const water = fluidIndexOf("water");
  let wet = 0;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const deep = dry[idx(g, x, y)] ? fluidAt(field, x, y, water) : 0;
      if (deep <= 0) continue;
      drainAt(field, x, y, SOAK_RATE * dt, 0);
      // A FILM this look takes whole is not counted: a river laps at its edge for ever.
      if (deep > SOAK_RATE * dt) wet++;
    }
  }
  return wet;
}

/**
 * The houses and ports with the water up against them higher than it was.
 * One raised since the flood was called has no level to be higher than, and
 * is not counted: built by the river, it would be flooded for ever, the
 * repair crew held off and its people never back. @see stepRepairs
 */
export function floodedNow(field: WaterField, g: Grid, base: ReadonlyMap<number, number>): Set<number> {
  const water = fluidIndexOf("water"), out = new Set<number>();
  for (const s of g.structures.values()) {
    const was = base.get(s.id);
    if (was === undefined || !floodable(s)) continue;
    if (waterBy(field, g, s, water) > was + FLOODED) out.add(s.id);
  }
  return out;
}

/** What the player did about the flood: kept the water out, cleared the houses, or neither. */
export type FloodShield = "sandbags" | "evacuate" | null;

/**
 * THE FLOOD AS IT STANDS, as the scene last found it: what is under water and
 * what was done about it. Live state, never saved — and read by the economy
 * and the ports between the scene's looks. @see setFloodState
 */
let state: { flooded: ReadonlySet<number>; shield: FloodShield } = { flooded: new Set(), shield: null };
export const setFloodState = (flooded: ReadonlySet<number>, shield: FloodShield) => { state = { flooded, shield }; };

/** Whether a port is shut: flooded with no sandbags, or damaged by a flood. @see damage */
export const portShut = (id: number) => (state.shield !== "sandbags" && state.flooded.has(id)) || isDamaged(id);

/** Houses miserable for it: flooded, with nothing done. @see MOOD.flooded */
export const floodMisery = (): ReadonlySet<number> => (state.shield ? new Set() : state.flooded);

/** Residents out of their flooded houses, by kind, while they are evacuated. */
export function evacuatedAway(g: Grid): Partial<Record<GeneratorId, number>> {
  const out: Partial<Record<GeneratorId, number>> = {};
  if (state.shield !== "evacuate") return out;
  for (const id of state.flooded) {
    const s = g.structures.get(id), h = s && housedBy(s.def);
    if (h) out[h.id] = (out[h.id] ?? 0) + residentsIn(s);
  }
  return out;
}
