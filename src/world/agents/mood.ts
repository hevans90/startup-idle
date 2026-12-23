/**
 * World v2 — HOW HAPPY EACH HOUSE IS, and what that does: the town drives
 * employee satisfaction, rather than a number nobody can see the cause of.
 *
 * A house's MOOD is the sum of what it lives with:
 *  - its COMMUTE: nothing within the free distance, then worse the more of
 *    the day it costs, and worst with no road to work at all;
 *  - its NEEDS: each of its kind's met by a service in reach lifts it, and
 *    none at all drags it down;
 *  - SLUDGE spilled from a vibe workplace's full slop tank, on its doorstep;
 *  - CROWDING: a dense house of a kind that needs quiet — grown to III or a
 *    tower — with no park;
 *  - the WATER in view, a pleasure — unless slop has fouled it;
 *  - a WONDER near it, which people like living by.
 * Each kind of employee's satisfaction leans toward the mood of the houses
 * they live in, weighted by how many live in each. @see setTownMoodReader
 *
 * And an UNHAPPY house — at or below `MOVE_OUT_AT` — loses someone now and
 * then: still hired, but gone from there, and new arrivals will not move into
 * it. A neglected street empties; a good one fills. @see stepMood
 */
import type { WeatherMood } from "../weather";
import { cultureNow, cultureVersion } from "../../game/culture-now";
import { fusionNow } from "../../game/fusion";
import { housedBy, residentsIn } from "../../game/housing";
import { projectForStructure } from "../../game/projects";
import type { GeneratorId } from "../../state/generators.store";
import type { Grid, Structure } from "../grid";
import type { Network } from "../roads/network";
import { liveCommutes, workplaceKind, type Commute } from "./commute";
import { liveCoverage, mindsCrowding, tierOf, townRevNow, type Coverage } from "./services";
import { NEEDS, type NeedId } from "./needs";
import { wantsAny } from "./unlocks";

export * from "./mood-rules";
import {
  DERELICT_REACH, MOOD, MOOD_LIMIT, MOVE_OUT_AT, MOVE_OUT_EVERY, NEED_MOOD, NEED_WHY, WHY, WONDER_REACH, type MoodParts,
} from "./mood-rules";
import { isFresh, isGreen, liveDesireMaps, seesWater } from "./desirability";
import { floodReachOf } from "../events/flood-reach";
import { isCold, winterKey } from "../winter";
import { BEAUTY_MOOD, liveBeauty } from "./beauty";

/** Tiles between two footprints, the nearer edges, along either axis. */
function gap(a: Structure, b: Structure): number {
  const dx = Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1));
  const dy = Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1));
  return Math.max(dx, dy);
}

/** Every house's mood, by id, and what it is made of. */
export function moodsOf(
  g: Grid, commutes: ReadonlyMap<number, Commute>, coverage: Coverage,
  sludged: ReadonlySet<number> = new Set(), flooded: ReadonlySet<number> = new Set(),
  water: (s: Structure) => boolean = () => false,
  /** What a Zoner fused into the founder adds to every house. @see game/fusion */
  planning = 0,
  /** Houses whose water in view slop has fouled. @see fouledHouses */
  polluted: ReadonlySet<number> = new Set(),
  /** The level of the street each house is on. @see liveBeauty */
  street: ReadonlyMap<number, number> = new Map(),
  /** Houses with trees round them: greener, and quiet as a park. @see isGreen */
  green: (s: Structure) => boolean = () => false,
  /** Houses inside the flood line, no wall between them and the river. @see floodReach */
  risk: ReadonlySet<number> = new Set(),
  /** Houses with a farm's fields round them. @see isFresh */
  fresh: (s: Structure) => boolean = () => false,
  weather: WeatherMood = null,
  /** Homes freezing with no heat. @see world/winter isCold */
  cold: (s: Structure) => boolean = () => false,
): Map<number, MoodParts> {
  const wonders: Structure[] = [], derelicts: Structure[] = [];
  // Kinds with somewhere to work: with none at all, there is no commute to
  // count against anybody's home. @see WORKPLACES
  const working = new Set<GeneratorId>();
  for (const s of g.structures.values()) {
    if (s.build) continue;
    if (s.def === "derelict") derelicts.push(s);
    if (projectForStructure(s.def)?.bonus) wonders.push(s);
    const w = workplaceKind(s.def);
    if (w) working.add(w);
  }
  // THE CULTURE DECK: what spills and floods take, and how far a workplace's
  // lunch reaches. @see CARDS
  const deck = cultureNow(), hazard = (n: number) => Math.round(n * deck.hazards);
  const canteens = deck.lunch > 0 ? [...g.structures.values()].filter((s) => !s.build && workplaceKind(s.def)) : [];
  const out = new Map<number, MoodParts>();
  for (const s of g.structures.values()) {
    if (!housedBy(s.def) || s.build) continue;
    const parts: MoodParts["parts"] = [];
    const c = working.has(housedBy(s.def)!.id) ? commutes.get(s.id) : undefined;
    if (c) {
      if (c.tiles === null) parts.push({ why: WHY.stranded, points: MOOD.stranded });
      // Without a desk, it is that more than the walk that weighs. @see DESKLESS
      else if (c.eff < 1) parts.push({ why: c.deskless > 0 ? WHY.deskless : WHY.commute, points: Math.round(((1 - c.eff) * 10) * MOOD.perTenthLost) });
    }
    const who = housedBy(s.def)!.id;
    const fed = canteens.some((w) => gap(s, w) <= deck.lunch);
    // A workplace's lunch: food and coffee — and under Free Lunch's rule, everything. @see Rules.lunchAll
    const lunch: readonly NeedId[] = !fed ? [] : deck.lunchAll ? NEEDS[who] : ["food", "coffee"];
    const have = new Set<NeedId>([...(coverage.get(s.id) ?? []), ...lunch]);
    const met = NEEDS[who].filter((n) => have.has(n));
    if (!met.length && wantsAny(g, who)) parts.push({ why: WHY.unmet, points: MOOD.unmet });
    for (const n of met) parts.push({ why: NEED_WHY[n], points: NEED_MOOD[who] });
    const tier = tierOf(s.def);
    const leafy = green(s);
    if ((tier === "t2" || tier === "landmark") && mindsCrowding(s.def) && !have.has("quiet") && !leafy) parts.push({ why: WHY.crowded, points: MOOD.crowded });
    if (leafy) parts.push({ why: WHY.green, points: MOOD.green });
    if (water(s)) parts.push(polluted.has(s.id) ? { why: WHY.polluted, points: hazard(MOOD.polluted) } : { why: WHY.waterView, points: fusionNow().waterView });
    if (wonders.some((w) => gap(s, w) <= WONDER_REACH)) parts.push({ why: WHY.wonder, points: MOOD.wonder });
    if (derelicts.some((d) => gap(s, d) <= DERELICT_REACH)) parts.push({ why: WHY.derelict, points: MOOD.derelict });
    const fine = street.get(s.id) ?? 0;
    if (fine > 0) parts.push({ why: WHY.street, points: BEAUTY_MOOD[fine] });
    if (sludged.has(s.id)) parts.push({ why: WHY.sludge, points: hazard(MOOD.sludge) });
    if (flooded.has(s.id)) parts.push({ why: WHY.flooded, points: hazard(MOOD.flooded) });
    // At risk, as a flood would find it — not while one is on it: that counts already.
    else if (risk.has(s.id)) parts.push({ why: WHY.floodRisk, points: hazard(MOOD.floodRisk) });
    if (fresh(s)) parts.push({ why: WHY.fresh, points: MOOD.fresh });
    if (weather === "grim") parts.push({ why: WHY.grimWeather, points: MOOD.grimWeather });
    else if (weather === "fair") parts.push({ why: WHY.fairWeather, points: MOOD.fairWeather });
    else if (weather === "firstSnow") parts.push({ why: WHY.firstSnow, points: MOOD.firstSnow });
    if (cold(s)) parts.push({ why: WHY.cold, points: MOOD.cold });
    // And what the cards do to the homes of the kind. @see CARDS
    const culture = cultureNow(housedBy(s.def)!.id).houseMood;
    if (culture) parts.push({ why: WHY.culture, points: culture });
    if (planning) parts.push({ why: WHY.planned, points: planning });
    const total = Math.max(-MOOD_LIMIT, Math.min(MOOD_LIMIT, parts.reduce((n, p) => n + p.points, 0)));
    out.set(s.id, { total, parts });
  }
  return out;
}

/**
 * Each kind's HOME part of morale: the morale of the houses its people live
 * in, weighted by how many live in each — and those still waiting for a bed
 * (`away`) counted as nought. Nothing for a kind with nobody on the map.
 */
export function moodOffsets(
  g: Grid, moods: ReadonlyMap<number, MoodParts>, away: Partial<Record<GeneratorId, number>> = {},
): Partial<Record<GeneratorId, number>> {
  const sum: Partial<Record<GeneratorId, number>> = {}, people: Partial<Record<GeneratorId, number>> = {};
  for (const s of g.structures.values()) {
    const h = housedBy(s.def), m = moods.get(s.id);
    if (!h || !m) continue;
    const n = residentsIn(s);
    if (!n) continue;
    sum[h.id] = (sum[h.id] ?? 0) + m.total * n;
    people[h.id] = (people[h.id] ?? 0) + n;
  }
  const out: Partial<Record<GeneratorId, number>> = {};
  for (const id of Object.keys(sum) as GeneratorId[]) out[id] = sum[id]! / (people[id]! + (away[id] ?? 0));
  return out;
}

let memo: { g: Grid | null; rev: number; sites: number; sludge: string; commutes: unknown; value: Map<number, MoodParts> } = {
  g: null, rev: -1, sites: -1, sludge: "", commutes: null, value: new Map(),
};

/**
 * Houses with spilled sludge on them, as the scene last found them.
 * Kept here rather than worked out on every ask: it means reading the water.
 * @see sludgedHouses
 */
let sludged: ReadonlySet<number> = new Set();
export const setSludged = (s: ReadonlySet<number>) => { sludged = s; };
/** Houses a flood has reached and nothing kept dry, likewise. @see floodedNow */
let flooded: ReadonlySet<number> = new Set();
export const setFlooded = (s: ReadonlySet<number>) => { flooded = s; };
/** Houses with fouled water in view, likewise. @see fouledHouses */
let fouled: ReadonlySet<number> = new Set();
export const setFouled = (s: ReadonlySet<number>) => { fouled = s; };
/** What the weather is to a house now, likewise. @see world/weather weatherMood */
let weatherNow: WeatherMood = null;
export const setMoodWeather = (w: WeatherMood) => { weatherNow = w; };

/**
 * Every house's mood on this map now, worked out again when the map, its
 * sites, what is spilled, flooded or fouled round them, or the culture deck has changed.
 * @see liveCommutes
 */
export function liveMoods(g: Grid, net: Network): Map<number, MoodParts> {
  let sites = 0;
  for (const s of g.structures.values()) if (s.build) sites++;
  // A Zoner fused into the founder. @see game/fusion
  const planning = fusionNow().houseDesire;
  const sludge = townRevNow() + "|" + [...sludged].sort((a, b) => a - b).join(",") + "|" + [...flooded].sort((a, b) => a - b).join(",") + "|" + [...fouled].sort((a, b) => a - b).join(",") + "|" + planning + "|" + cultureVersion() + "|" + g.veg.rev + "|" + weatherNow + "|" + winterKey();
  // (And who lives where, which is not an edit of the map: the commutes are found again when people move. @see liveSeating)
  const commutes = liveCommutes(g, net);
  if (memo.g !== g || memo.rev !== g.rev || memo.sites !== sites || memo.sludge !== sludge || memo.commutes !== commutes) {
    const maps = liveDesireMaps(g, net);
    memo = {
      g, rev: g.rev, sites, sludge, commutes,
      value: moodsOf(g, commutes, liveCoverage(g, net), sludged, flooded, (s) => seesWater(maps, g, s), planning, fouled, liveBeauty(g, net).home, (s) => isGreen(maps, g, s),
        floodReachOf(g).risk, (s) => isFresh(maps, g, s), weatherNow, (s) => isCold(g, s)),
    };
  }
  return memo.value;
}

/** Seconds each unhappy house has been so, by id. Live state; not saved. */
export type Unrest = Map<number, number>;

/**
 * One step of people leaving unhappy houses: one at a time, every
 * `MOVE_OUT_EVERY` seconds a house stays at or below `MOVE_OUT_AT`. Returns
 * the houses changed. Only houses with a count of their people — lots placed
 * in the game — lose anyone. @see Structure.residents
 */
export function stepMood(u: Unrest, g: Grid, moods: ReadonlyMap<number, MoodParts>, dt: number): number[] {
  const changed: number[] = [];
  for (const [id, m] of moods) {
    const s = g.structures.get(id);
    if (!s || s.residents === undefined || s.residents <= 0 || m.total > MOVE_OUT_AT) { u.delete(id); continue; }
    // Therapy Budget's rule: miserable, but staying. @see Rules.noMoveOut
    const who = housedBy(s.def)?.id;
    if (who && cultureNow(who).noMoveOut) { u.delete(id); continue; }
    const t = (u.get(id) ?? 0) + dt;
    if (t >= MOVE_OUT_EVERY) {
      s.residents--;
      changed.push(id);
      u.set(id, 0);
    } else u.set(id, t);
  }
  return changed;
}

/** Whether a house is too unhappy for anyone new to move into. @see stepArrivals */
export const tooUnhappy = (m: MoodParts | undefined) => (m?.total ?? 0) <= MOVE_OUT_AT;

/** The tint a house is drawn with when the mood is shown: green to red. */
export const moodTint = (total: number) =>
  total >= 15 ? 0x8fe39a : total >= 0 ? 0xd6f2c4 : total > MOVE_OUT_AT ? 0xf5c46b : 0xf0706a;

/** A mood in a word. */
export const moodWord = (total: number) =>
  total >= 15 ? "Happy" : total >= 0 ? "Content" : total > MOVE_OUT_AT ? "Unhappy" : "Miserable";
