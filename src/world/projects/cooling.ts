/**
 * World v2 — THE DRINKERS' TANKS, on the map: who drinks, how many agents
 * each is cooling, what is in its tank and what share of its demand it meets.
 * Runtime only — tanks start full, so a reload never blinks the power.
 *
 * WHO COOLS WHOM: the agents running fill the powered slots in order — the
 * racks in the Data Centre's reach first, which the Data Centre cools, then
 * the AI nodes and GPU farms in reach, which cool their own. Out of reach an
 * agent is at half already and drinks nothing. @see game/cooling, racks
 */
import { agentsARack } from "../../game/agents";
import { questStandingWater } from "../../game/quests/effects";
import { inAiDistrictNow } from "../ai/district";
import { cooledOf, demandOf, drink, isDrinker, tankOf, type Drinker } from "../../game/cooling";
import { idx, inBounds, type Grid, type Structure } from "../grid";
import { groundMode } from "../render/ground-mode";
import { COVER } from "../vegetation/fields";
import { powered } from "./racks";
import { notable } from "../../game/machine";
import { isDamaged } from "../events/damage";

/**
 * THE WEATHER ON THE DRINKERS, the scene's to set from the events under way:
 * what their demand is multiplied by (a heatwave's), and whether every tank
 * is kept full whatever the pipes bring (pumps or water trucked in, or
 * rationed from the homes). @see HEATWAVE, DROUGHT
 */
let heat = { thirst: 1, topUp: false };
export const setHeat = (thirst: number, topUp: boolean) => { heat = { thirst, topUp }; };
/** What every demand is multiplied by now, shade aside. */
export const thirstNow = (): number => heat.thirst;

/** How much of a heatwave's extra thirst full shade takes off. @see shadeOf */
export const SHADE_COOLS = 0.5;

/**
 * SHADE: the share of the ring of cells round a footprint with trees on them — a wood, a row, a hedge — on the
 * continuous surface, where trees are drawn; none elsewhere.
 */
export function shadeOf(g: Grid, s: Structure): number {
  if (groundMode() !== "smooth") return 0;
  let trees = 0, ring = 0;
  for (let y = s.y - 1; y <= s.y + s.h; y++) for (let x = s.x - 1; x <= s.x + s.w; x++) {
    if (x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h) continue;
    if (!inBounds(g, x, y)) continue;
    ring++;
    const i = idx(g, x, y), c = g.veg.cover[i];
    if ((c === COVER.wood && g.veg.density[i] > 0) || c === COVER.row || c === COVER.hedge) trees++;
  }
  return ring ? trees / ring : 0;
}

export type Tank = { level: number; share: number; capacity: number; demand: number; agents: number; def: Drinker };

const tanks = new Map<number, Tank>();
/** When a pipe last offered each tank water, ms: the mains reach it. @see onMains */
const fedAt = new Map<number, number>();
let hot = 0, spireShare = 0;

/** Agents a building holds: a rack and an AI node a rack's worth, a GPU farm two. */
const slotsOf = (s: Structure) => (s.def === "rack" || s.def === "ai-node" ? agentsARack() : s.def === "gpu-farm" ? 2 * agentsARack() : 0);

/** How many of `running` each drinker is cooling. */
export function assignAgents(g: Grid, running: number): Map<number, number> {
  const out = new Map<number, number>();
  const all = [...g.structures.values()].filter((s) => !s.build);
  const dc = all.find((s) => s.def === "datacentre");
  let left = Math.max(0, running);
  // The racks in reach first: the Data Centre's to cool.
  if (dc) {
    let rackSlots = 0;
    for (const s of all) if (s.def === "rack" && powered(g, s)) rackSlots += slotsOf(s);
    const n = Math.min(left, rackSlots);
    out.set(dc.id, n);
    left -= n;
  }
  // Then the AI's own, each its own.
  for (const s of all) {
    if ((s.def !== "ai-node" && s.def !== "gpu-farm") || !powered(g, s)) continue;
    const n = Math.min(left, slotsOf(s));
    out.set(s.id, n);
    left -= n;
  }
  return out;
}

/**
 * One frame of drinking: each drinker's demand from the agents it cools,
 * drunk from its tank. `river` while the AI trains on the river.
 */
export function stepCooling(g: Grid, running: number, river: boolean, dt: number): void {
  const agents = assignAgents(g, running);
  // THE COOLANT LOOP: every tank shares its water, each filled to the same
  // share of what it holds — a surplus at one tops up a shortage at another.
  // @see game/machine "coolant"
  if (notable("coolant") && tanks.size > 1) {
    let level = 0, capacity = 0;
    for (const t of tanks.values()) { level += t.level; capacity += t.capacity; }
    if (capacity > 0) for (const t of tanks.values()) t.level = t.capacity * (level / capacity);
  }
  const live = new Set<number>();
  const standing = questStandingWater();
  hot = 0;
  let spires = 0;
  for (const s of g.structures.values()) {
    if (s.build || !isDrinker(s.def)) continue;
    live.add(s.id);
    const n = agents.get(s.id) ?? 0;
    // (In the shade of trees a heatwave's thirst is less. @see shadeOf)
    const demand = demandOf(s.def, n, river) * (heat.thirst > 1 ? 1 + (heat.thirst - 1) * (1 - SHADE_COOLS * shadeOf(g, s)) : heat.thirst);
    const capacity = tankOf(demand);
    const t = tanks.get(s.id) ?? { level: capacity, share: 1, capacity, demand, agents: n, def: s.def };
    // A STANDING SOURCE, the river given to it in the arc: its own kept in water. @see questStandingWater
    if ((standing && inAiDistrictNow(g, s.x, s.y)) || heat.topUp) t.level = capacity;
    // OVERHEATED, until the repair crew has been: it cools nothing. @see damage
    const next = isDamaged(s.id) ? { level: t.level, share: 0 } : drink(Math.min(t.level, capacity), t.share, demand, dt);
    Object.assign(t, next, { capacity, demand, agents: n, def: s.def });
    tanks.set(s.id, t);
    if (s.def === "compute-spire") spires += t.share;
    else hot += n - cooledOf(s.def, n, t.share);
  }
  for (const id of tanks.keys()) if (!live.has(id)) tanks.delete(id);
  spireShare = spires;
}

/**
 * Water into a drinker's tank from a pipe: as much of `amount` as there is
 * room for. What it took. @see runMains
 */
export function fillTank(id: number, amount: number): number {
  const now = Date.now();
  if (amount > 0) fedAt.set(id, now);
  // THE MAINS ON A FIRE: nothing for the tanks while the hoses run. @see hoseFor
  if (now < hosingUntil) return 0;
  const t = tanks.get(id);
  if (!t || amount <= 0) return 0;
  const take = Math.min(amount, t.capacity - t.level);
  t.level += take;
  return take;
}

/** Room left in a drinker's tank, for a pipe to fill; a drinker not seen yet has a whole tank's. */
export const tankRoom = (id: number) => {
  const t = tanks.get(id);
  return t ? Math.max(0, t.capacity - t.level) : 0;
};

/** The share of what drinks that is watered, averaged over every tank with a thirst: null with nothing drinking. @see DILIGENCE */
export function wateredShare(): number | null {
  let sum = 0, n = 0;
  for (const t of tanks.values()) if (t.demand > 0) { sum += t.share; n++; }
  return n ? sum / n : null;
}

/** Whether the mains reach a building: a pipe has offered its tank water in the last few seconds. Hydrants for a fire. @see FIRE */
export const onMains = (id: number, now = Date.now()) => now - (fedAt.get(id) ?? -Infinity) < 10_000;

/** Until when the mains' water is on a fire, ms since the epoch. */
let hosingUntil = 0;
/**
 * THE MAINS TURNED ONTO A FIRE for `ms`: every tank emptied into the hoses,
 * and none filled again until they are off. @see FIRE
 */
export function hoseFor(ms: number, now = Date.now()): void {
  for (const t of tanks.values()) t.level = 0;
  hosingUntil = now + ms;
}

/** Whether the mains' water is on a fire now: no tank takes any. @see hoseFor */
export const hosing = (now = Date.now()): boolean => now < hosingUntil;
/**
 * A pipe with water in it standing at a drinker's tank that takes none of it while the hoses run: the building is
 * on the mains still. What `fillTank` notes of water it is offered and turns away. @see onMains, hosing
 */
export const offerTank = (id: number, now = Date.now()): void => { fedAt.set(id, now); };

/** Agents at work who are not cooled: they run at half. */
export const hotAgents = () => hot;
/** The compute spires standing, each counted by how well it is cooled. */
export const cooledSpires = () => spireShare;
/** Every drinker's tank, for the panel and the map. */
export const tankFor = (id: number): Tank | undefined => tanks.get(id);
export const allTanks = (): ReadonlyMap<number, Tank> => tanks;

/** A new company, or a map loaded: every tank forgotten, to start full. */
export function resetCooling(): void {
  tanks.clear();
  fedAt.clear();
  hosingUntil = 0;
  heat = { thirst: 1, topUp: false };
  hot = 0; spireShare = 0;
}

