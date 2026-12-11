/**
 * How many employees the map has room for.
 *
 * THE ONE PLACE THE CITY TOUCHES THE ECONOMY. Housing supplements hiring rather
 * than replacing it: the cost curve, the upgrades, the perks and the team
 * leaders all work exactly as they did — but an employee needs somewhere to
 * live, so the map sets a CEILING and the existing economy fills it.
 *
 * That choice is what keeps this small. Replacing hiring would have meant
 * rebalancing the whole curve and teaching offline auto-buy to place buildings;
 * a ceiling means auto-buy simply stops when it is full, which is the behaviour
 * it already has when money runs out.
 *
 * THE WORLD PUSHES, THE ECONOMY READS. This module deliberately imports nothing
 * from `src/world` at runtime: the generator store calls into here on every
 * hire, and reaching the other way would drag the whole map engine — Pixi
 * included, through `world.store` — into every test that buys an employee. The
 * same inversion `employee-satisfaction-read` uses, for the same reason.
 * @see setHousingReader
 */
import type { GeneratorId } from "../state/generators.store";
import { cultureNow, cultureVersion } from "./culture-now";
import type { Grid, Structure } from "../world/grid";

/**
 * Employees a building of each tier houses.
 *
 * Tiers come from the kit ids — `kit:intern.t0`, `.t1`, `.t2`, `.landmark` —
 * so the map gets a second axis for free: build wider, or build better on the
 * ground you have. @see kitDefs
 */
export const SLOTS_BY_TIER: Record<string, number> = {
  t0: 2,
  t1: 5,
  t2: 12,
  landmark: 30,
};

/** Nobody lives anywhere, which is where a new company starts. */
export const NO_HOUSING: Record<GeneratorId, number> = {
  intern: 0,
  vibe_coder: 0,
  "10x_dev": 0,
};

/**
 * NO MAP MEANS NO CEILING, and that default is load-bearing.
 *
 * The world is still its own route; the rest of the game runs without it. If
 * the absence of a map read as "no beds" then not opening World v2 would brick
 * hiring outright. So the gate exists only once something has registered a way
 * to answer it — and when the world becomes part of the game, it always will.
 */
const UNLIMITED: Record<GeneratorId, number> = {
  intern: Infinity,
  vibe_coder: Infinity,
  "10x_dev": Infinity,
};

let capacityFn: () => Record<GeneratorId, number> = () => UNLIMITED;

/**
 * Tell the economy how to ask the map for beds, and get back a function that
 * stops it — so a torn-down world does not leave the game gated by a map that
 * is no longer there.
 */
export function setHousingReader(
  read: () => Record<GeneratorId, number>,
): () => void {
  capacityFn = read;
  return () => { capacityFn = () => UNLIMITED; };
}

/**
 * 10X DEVS LIVE ON THE CAMPUS, not on lots: there are only ever a handful of
 * them, each dear, and a street of their lots for so few made no sense. A
 * finished Campus houses every one hired — room is made as they are — so the
 * Campus that opens hiring them is also where they live. Lots of theirs on a
 * map from before still house them; none are sold. @see hasLots
 */
export const CAMPUS_BEDS = Infinity;
const CAMPUS_HOME = { id: "10x_dev", slots: CAMPUS_BEDS } as const;
/** The Campus, and the Agency it grows into: the 10x devs' home. @see LANDMARKS */
const CAMPUS_LINE = new Set(["campus", "agency"]);

/** Whether a kind lives on LOTS of its own, bought and grown — every kind but the 10x devs. */
export const hasLots = (id: GeneratorId) => id !== "10x_dev";

/** Whether a structure is a LOT — a kit house, in tiers — rather than the Campus. */
export const isLot = (defId: string) => defId.startsWith("kit:") && housedBy(defId) !== null;

/**
 * Which generator a structure houses, and how many — or null if it is not
 * housing at all.
 *
 * Off the kit id, because that is where the district already lives:
 * `kit:vibe_coder.t1` is five vibe coders. A def this cannot read houses
 * nobody rather than throwing; a map may name a building from a later build.
 * And the Campus, which houses the 10x devs. @see CAMPUS_BEDS
 */
export function housedBy(defId: string): { readonly id: GeneratorId; readonly slots: number } | null {
  if (CAMPUS_LINE.has(defId)) return CAMPUS_HOME;
  // (A kit's name is read once: every house of a town is asked this many times a frame.)
  let k = kitsRead.get(defId);
  if (k === undefined) {
    const m = /^kit:(intern|vibe_coder|10x_dev)\.(t0|t1|t2|landmark)$/.exec(defId);
    kitsRead.set(defId, (k = m ? { id: m[1] as GeneratorId, beds: SLOTS_BY_TIER[m[2]] ?? 0 } : null));
  }
  if (!k) return null;
  // Company Housing: two to a bed, or three. @see CARDS
  // (Worked out once a deck: asked of every house several times a second, it was a millisecond of that frame.)
  const ver = cultureVersion();
  if (k.ver !== ver) { k.ver = ver; k.out = { id: k.id, slots: Math.round(k.beds * cultureNow(k.id).beds) }; }
  return k.out!;
}
/** What each def's name says of whom it houses and its beds before the culture's say; null, nobody. @see housedBy */
const kitsRead = new Map<string, { id: GeneratorId; beds: number; ver?: number; out?: { readonly id: GeneratorId; readonly slots: number } } | null>();

/** Beds on this map, per generator. */
export function housingCapacity(grid: Grid): Record<GeneratorId, number> {
  const out = { ...NO_HOUSING };
  for (const s of grid.structures.values()) {
    const h = housedBy(s.def);
    // A site is no beds yet: a Campus going up.
    if (h && !s.build) out[h.id] += h.slots;
  }
  return out;
}

/**
 * How many live in a building: its residents, or — housing from before lots,
 * or placed in the editor — as many as it has beds.
 */
export function residentsIn(s: Structure): number {
  const slots = bedsOf(s.def);
  // A SITE houses nobody yet; nor does a Campus nobody has moved into.
  if (slots < 0 || s.build) return 0;
  return Math.min(slots, s.residents ?? (Number.isFinite(slots) ? slots : 0));
}

/** Each def's beds as the culture stands, kept till it changes. @see bedsOf */
const bedsKept = new Map<string, number>();
let bedsAt = -1;
/**
 * How many a def houses now, or -1 if it houses nobody — {@link housedBy}'s count with nothing made to carry it:
 * every house of a town is asked this several times a frame.
 */
export function bedsOf(defId: string): number {
  const v = cultureVersion();
  if (v !== bedsAt) { bedsAt = v; bedsKept.clear(); }
  let n = bedsKept.get(defId);
  if (n === undefined) { const h = housedBy(defId); bedsKept.set(defId, (n = h ? h.slots : -1)); }
  return n;
}

/** People living on this map, per generator: arrived and moved in. */
export function housingResidents(grid: Grid): Record<GeneratorId, number> {
  const out = { ...NO_HOUSING };
  for (const s of grid.structures.values()) {
    const h = housedBy(s.def);
    if (h) out[h.id] += residentsIn(s);
  }
  return out;
}

/**
 * Hired, and not here yet: on their way, or waiting for somewhere to go.
 * They are not at a desk, so they do not produce. @see attendance
 */
export function awaitingArrival(
  owned: Partial<Record<GeneratorId, number>>, remote: Partial<Record<string, number>>, residents: Record<GeneratorId, number>,
): Partial<Record<GeneratorId, number>> {
  const out: Partial<Record<GeneratorId, number>> = {};
  for (const id of Object.keys(NO_HOUSING) as GeneratorId[]) {
    const n = Math.max(0, (owned[id] ?? 0) - (remote[id] ?? 0) - residents[id]);
    if (n > 0) out[id] = n;
  }
  return out;
}

/** Beds as the registered reader sees them. @see setHousingReader */
export const liveCapacity = (): Record<GeneratorId, number> => capacityFn();

/**
 * How many more of this generator there is room for, never below zero.
 *
 * Zero is the honest answer when a player has demolished their way under their
 * own headcount — the employees already hired stay, and nobody new arrives
 * until there is somewhere to put them.
 */
export function roomFor(id: GeneratorId, owned: number): number {
  const beds = capacityFn()[id] ?? 0;
  return Math.max(0, beds - owned);
}

/**
 * Beds a new company starts with OFF the map, before it has built anything:
 * enough interns to earn the price of the first house. Without them a company
 * with no beds could hire nobody, so earned nothing, so could build nothing.
 */
export const STARTER_REMOTE_BEDS: Partial<Record<GeneratorId, number>> = { intern: 2 };

/**
 * The beds a company has off its map when the map is founded: its starter
 * crew, or everyone it already employs if that is more.
 *
 * EVERYONE ALREADY HIRED, so a company that grew before it had a map is not
 * suddenly unable to hire one more until it has housed hundreds: the people it
 * has live elsewhere, and only growth from here needs a roof on the map.
 */
export function foundingRemoteBeds(owned: Partial<Record<GeneratorId, number>>): Record<GeneratorId, number> {
  const out = { ...NO_HOUSING };
  for (const id of Object.keys(out) as GeneratorId[]) {
    out[id] = Math.max(owned[id] ?? 0, STARTER_REMOTE_BEDS[id] ?? 0);
  }
  return out;
}

/** Two sets of beds, added. */
export function addBeds(a: Record<GeneratorId, number>, b: Partial<Record<string, number>>): Record<GeneratorId, number> {
  const out = { ...a };
  for (const id of Object.keys(out) as GeneratorId[]) out[id] += b[id] ?? 0;
  return out;
}
