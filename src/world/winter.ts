/**
 * WINTER ON THE TOWN. Below freezing every home and workplace needs heat: a BOILER HOUSE warms what stands within
 * {@link HEAT_REACH} of it, for money a second while it burns. A home in the cold is the unhappier for it; a workplace
 * in the cold loses a share of who would sit at its desks. And snow lies on the roads, slowing every car on them and
 * every commute along them, but where a GRITTING DEPOT's lorries keep them clear, within {@link PLOUGH_REACH}.
 * Set each frame by the scene from the weather; nothing here is saved. @see weather, mood, commute
 */
import type { Grid, Structure } from "./grid";

export const BOILER = "boiler";
export const DEPOT = "depot";
/** How far a boiler house's heat reaches, edge to edge, in tiles. */
export const HEAT_REACH = 7;
/** How far a depot's ploughs and gritters go, edge to edge, in tiles. */
export const PLOUGH_REACH = 12;
/** The share of who sits at an unheated workplace's desks that the cold keeps from working. */
export const COLD_WORK = 0.3;
/** The share of a commute deep snow takes, on roads no depot clears. */
export const SNOW_SLOW = 0.35;
/** What a boiler house burns, a second, as a share of income — never under a floor. @see stepHeat */
export const BOILER_UPKEEP = 0.01, BOILER_UPKEEP_FLOOR = 0.5;
export const boilerUpkeep = (income: number) => Math.max(BOILER_UPKEEP_FLOOR, income * BOILER_UPKEEP);

type Winter = { cold: boolean; snow: number; lit: boolean };
let now: Winter = { cold: false, snow: 0, lit: true };
export const winterNow = (): Readonly<Winter> => now;
/**
 * The weather on the town: whether it is freezing (in by 0°C, out by 1°C, so a day hovering at nought is one or
 * the other), and how much snow lies, in twentieths.
 */
export function setWinter(temp: number | null, snow: number): void {
  const cold = temp !== null && (now.cold ? temp < 1 : temp < 0);
  const s = temp === null ? 0 : Math.round(Math.max(0, Math.min(1, snow)) * 20) / 20;
  if (cold !== now.cold || s !== now.snow) now = { ...now, cold, snow: s };
}
/** Whether the boilers are lit: false when the company cannot pay for their fuel. @see stepHeat */
export function setLit(lit: boolean): void {
  if (lit !== now.lit) now = { ...now, lit };
}
/** What moods and seating are worked out again for. */
export const winterKey = () => `${now.cold ? 1 : 0}${now.lit ? 1 : 0}`;

/** Tiles between two footprints, edge to edge. */
const gap = (a: Pick<Structure, "x" | "y" | "w" | "h">, b: Pick<Structure, "x" | "y" | "w" | "h">) =>
  Math.max(
    Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1)),
    Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1)),
  );

type Reach = { g: Grid | null; rev: number; sites: number; boilers: Structure[]; depots: Structure[]; ploughed: Uint8Array | null };
let reach: Reach = { g: null, rev: -1, sites: -1, boilers: [], depots: [], ploughed: null };
/** The finished boiler houses and depots on a map, as it is now. */
function reachOf(g: Grid): Reach {
  let sites = 0;
  for (const s of g.structures.values()) if (s.build) sites++;
  if (reach.g === g && reach.rev === g.rev && reach.sites === sites) return reach;
  const boilers: Structure[] = [], depots: Structure[] = [];
  for (const s of g.structures.values()) {
    if (s.build) continue;
    if (s.def === BOILER) boilers.push(s);
    else if (s.def === DEPOT) depots.push(s);
  }
  let ploughed: Uint8Array | null = null;
  if (depots.length) {
    ploughed = new Uint8Array(g.w * g.h);
    for (const d of depots) {
      for (let y = Math.max(0, d.y - PLOUGH_REACH); y < Math.min(g.h, d.y + d.h + PLOUGH_REACH); y++) {
        for (let x = Math.max(0, d.x - PLOUGH_REACH); x < Math.min(g.w, d.x + d.w + PLOUGH_REACH); x++) ploughed[y * g.w + x] = 1;
      }
    }
  }
  // (The same array while what it says is the same: the roads are painted again when it changes.)
  const was = reach.ploughed;
  if (ploughed && was && was.length === ploughed.length && ploughed.every((v, i) => v === was[i])) ploughed = was;
  return (reach = { g, rev: g.rev, sites, boilers, depots, ploughed });
}

export const boilersOn = (g: Grid) => reachOf(g).boilers.length;
/** Whether a boiler house stands near enough to warm it. */
export const inHeat = (g: Grid, s: Structure) => reachOf(g).boilers.some((b) => b !== s && gap(s, b) <= HEAT_REACH);
/** THE TILES A LIT BOILER HOUSE WARMS, asked a tile at a time: null with none lit. The same function while the boilers are the same. @see water/mains freeze */
export function heatedTiles(g: Grid): ((x: number, y: number) => boolean) | null {
  const { boilers } = reachOf(g);
  if (!now.lit || !boilers.length) return null;
  if (heated?.boilers !== boilers) heated = { boilers, at: (x, y) => boilers.some((b) => gap({ x, y, w: 1, h: 1 }, b) <= HEAT_REACH) };
  return heated.at;
}
let heated: { boilers: Structure[]; at: (x: number, y: number) => boolean } | null = null;
/** Whether a building is cold now: freezing, and no lit boiler near it. A boiler house warms itself. */
export const isCold = (g: Grid, s: Structure) => now.cold && s.def !== BOILER && !(now.lit && inHeat(g, s));
/** Whether a depot's lorries clear the roads round a building. */
export const inPlough = (g: Grid, s: Structure) => reachOf(g).depots.some((d) => gap(s, d) <= PLOUGH_REACH);
/** The road cells a depot clears, 1 a cell; null with no depot. The same array while nothing changes. */
export const ploughedCells = (g: Grid): Uint8Array | null => reachOf(g).ploughed;
/** What is left of a commute from a home through the snow: 1 on cleared roads, or with none lying. */
export const snowCommute = (g: Grid, s: Structure) => (now.snow > 0 && !inPlough(g, s) ? 1 - SNOW_SLOW * now.snow : 1);

/**
 * WHO THE COLD KEEPS FROM WORK, by kind: a share of those at the desks of each cold workplace.
 * @see damagedDesksAway
 */
export function coldDesksAway<K extends string>(
  g: Grid, desks: ReadonlyMap<number, { used: number }>, kindOf: (def: string) => K | null | undefined,
): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  if (!now.cold) return out;
  for (const [id, d] of desks) {
    const s = g.structures.get(id), who = s && kindOf(s.def);
    if (who && d.used > 0 && isCold(g, s)) out[who] = (out[who] ?? 0) + d.used * COLD_WORK;
  }
  return out;
}

/**
 * THE BOILERS BURN while it freezes: their fuel run up on the company's bill, and out when it cannot be paid.
 * @see PAID_PUMPS
 */
export function stepHeat(g: Grid, dt: number, pay: ((cost: number) => boolean) | null, income: number): void {
  const n = now.cold ? boilersOn(g) : 0;
  if (!n || !pay) { setLit(true); return; }
  setLit(pay(boilerUpkeep(income) * n * dt));
}
