/**
 * World v2 — THE COMPANY'S AI, BUILDING: from the Colleague stage on it starts
 * doing the player's job for them, and from the Manager on it starts redoing
 * it. Every so often — sooner the more agents run, never with none running —
 * it picks something to do from what its stage allows, leant by the family of
 * trait it is becoming, and does it through the player's own build actions,
 * paying as the player pays. On the map a drone carries each job out.
 * @see build-actions, drones
 *
 *  - COLLEAGUE: lots where they are most desirable, its own nodes and GPU
 *    farms by the Data Centre;
 *  - MANAGER: takes houses over as nodes, lays streets on and lifts the stubs
 *    nobody uses, buys land, hires and buys upgrades;
 *  - OVERSEER: levels hills, raises spires and a monolith.
 *  From the Manager, short of water with no way to it, it digs a reservoir. @see reservoir
 *
 * What it takes is announced a minute ahead and can be refused (`vetoAt`);
 * the rest has no undo. The throttle, its focus and its allowance are the
 * levers — fewer agents running, slower it goes; none, and it stops.
 */
import { COMPUTE_JOBS, natureLevel } from "../../game/natures";
import { NEIGHBOUR } from "../../iso/dir";
import { buildCost, pipeCost } from "../../game/build-cost";
import { aiSite, inRebuiltBlock } from "./arc-rules";
import { questJobLean, questTakeoverShift } from "../../game/quests/effects";
import { hasLots, housedBy, roomFor } from "../../game/housing";
import type { Family, TraitId } from "../../game/traits";
import { aiTraitNow } from "../../game/ai-trait";
import { LATTICE_AT, liveMeter, type Stage } from "../../state/ai-singularity.store";
import { latticeOf } from "./lattice";
import { hasMachine, useGenerationStore } from "../../state/generation.store";
import { INHERITANCE, keystone, notable } from "../../game/machine";
import { projectTier } from "./masterplan/town-model";
import { useGeneratorStore, type GeneratorId } from "../../state/generators.store";
import { useMoneyStore } from "../../state/money.store";
import { useUpgradeStore } from "../../state/upgrades.store";
import { aiRules, getNetwork, playRules, useWorldStore } from "../../state/world.store";
import { desireAt, liveDesireMaps } from "../agents/desirability";
import { liveMoods } from "../agents/mood";
import { idx, inBounds, structureAt, type Grid, type Structure } from "../grid";
import { connects, isPaved } from "../roads/mask";
import { onRoadJob, plannedGrid } from "../roads/jobs";
import { depthAt } from "../water/field";
import { RACK_RANGE } from "../../game/agents";
import { isAiBuilding, structureDef } from "../structures/def";
import { validatePlacement } from "../structures/place";
import { inletOpen, keepsPorts, portTileSet } from "../water/ports";
import { demolishAt, liftRoad, paveRoad, placeStructure, reshape, widenMain } from "../play/build-actions";
import { layRoute, moreWater, neededPipe } from "./cooling-ai";
import type { PipeRoute } from "./pipe-route";
import { isDrinker } from "../../game/cooling";
import { tankFor } from "../projects/cooling";
import { SHORT } from "./cooling-ai";
import { liveSeating } from "../agents/commute";
import { liveCoverage, needsMet } from "../agents/services";
import type { Network } from "../roads/network";
import { aiDistrict, inDistrict, type District } from "./district";
import { aiFocus, focusSays, focusWeight } from "./focus";
import { MAX_RESERVOIRS, digReservoir, lowReservoir, refillReservoir, reservoirs, siteFor } from "./reservoir";
import { skillOf } from "../../state/training.store";
import { priceOfAi, walletCap } from "./wallet";
import { useSessionStore } from "../../state/session.store";

type Cell = { x: number; y: number };

export type AiAction =
  | { kind: "place"; def: string; at: Cell; why: string }
  | { kind: "convert"; at: Cell; into: string; why: string }
  | { kind: "road"; from: Cell; to: Cell; why: string }
  | { kind: "lift"; at: Cell; why: string }
  | { kind: "flatten"; from: Cell; to: Cell; why: string }
  /** A basin dug and filled by a building short of water, none being in reach. @see reservoir */
  | { kind: "reservoir"; at: Cell; why: string }
  /** A reservoir run low, topped up: an AI trained on the river. @see lowReservoir */
  | { kind: "refill"; at: Cell; why: string }
  | { kind: "hire"; who: GeneratorId; why: string }
  | { kind: "upgrade"; id: string; why: string }
  /** A pipe to water, and a pump house where one is needed, for a building that drinks. @see neededPipe */
  | { kind: "pipe"; route: PipeRoute; at: Cell; why: string }
  /** A main widened, twice the water through it, for water to spare. @see moreWater */
  | { kind: "widen"; at: Cell; price: number; why: string }
  /** Nothing: a drone sent for the look of it, AI mode's work being done already. @see stepGamePilot */
  | { kind: "noop"; at: Cell; why: string }
  /**
   * AI MODE'S STEP, carried out by the drone when it has scanned: `run` does
   * it; `holo` is the building to show as a hologram till then. @see stepGamePilot
   */
  | { kind: "deferred"; at: Cell; why: string; run: () => boolean; holo?: { def: string; x: number; y: number } };

/** Where on the map an action happens, for its drone; null for one done at a desk. */
export function targetOf(a: AiAction): Cell | null {
  if (a.kind === "hire" || a.kind === "upgrade") return null;
  if (a.kind === "road" || a.kind === "flatten") return a.to;
  return a.at;
}

/** Seconds between the AI's jobs at each stage, with every agent running. */
export const INTERVAL: Partial<Record<Stage, number>> = { colleague: 60, manager: 35, overseer: 20, ascension: 20 };

/** What it may do at a stage. */
export type Kind = "lot" | "node" | "farm" | "convert" | "repurpose" | "road" | "lift" | "flatten" | "spire" | "hangar" | "monolith" | "hire" | "upgrade" | "pipe";
export const BY_STAGE: Partial<Record<Stage, Kind[]>> = {
  colleague: ["lot", "node", "farm", "pipe"],
  manager: ["lot", "node", "farm", "convert", "repurpose", "road", "lift", "hire", "upgrade", "pipe"],
  overseer: ["lot", "farm", "convert", "repurpose", "road", "lift", "hire", "upgrade", "flatten", "spire", "hangar", "monolith", "pipe"],
};
BY_STAGE.ascension = BY_STAGE.overseer;

/** How much more often each family of trait reaches for each kind of job. */
export const LEAN: Record<Family, Partial<Record<Kind, number>>> = {
  planner: { road: 3, lift: 2, lot: 2 },
  optimiser: { farm: 3, hire: 3, upgrade: 3, convert: 2, repurpose: 3 },
  shepherd: { lot: 3 },
  elemental: { flatten: 2, pipe: 3 },
  recursive: { node: 3, spire: 3, convert: 3, hangar: 2, repurpose: 2 },
  temper: {},
};

/** ITS OWN QUIRKS, on top of its family's: a Zoner's grid, a Hydrophile's water. @see candidate */
export const QUIRK: Partial<Record<TraitId, Partial<Record<Kind, number>>>> = {
  zoner: { road: 3, lot: 2 },
  hydrophile: { pipe: 4 },
};

/** Every tile a building could go on, by the game's rules — in the AI's district, and `near` a spot if asked. */
function spots(g: Grid, defId: string, d: District, near?: { at: Cell; within: number }): Cell[] {
  const def = structureDef(defId);
  if (!def) return [];
  const rules = aiRules(g);
  const out: Cell[] = [];
  let [x0, y0, x1, y1] = near
    ? [near.at.x - near.within, near.at.y - near.within, near.at.x + near.within, near.at.y + near.within]
    : [0, 0, g.w - 1, g.h - 1];
  if (Number.isFinite(d.r)) {
    x0 = Math.max(x0, Math.floor(d.cx - d.r)); y0 = Math.max(y0, Math.floor(d.cy - d.r));
    x1 = Math.min(x1, Math.ceil(d.cx + d.r)); y1 = Math.min(y1, Math.ceil(d.cy + d.r));
  }
  // EVERY PORT kept clear — inlets of what drinks, slop ports of what makes
  // it — and a building with ports put where one of its own is open. @see keepsPorts
  const ports = portTileSet(g);
  const { w, h } = def.footprint;
  const clear = (x: number, y: number) => keepsPorts(g, ports, defId, x, y, w, h);
  for (let y = Math.max(0, y0); y <= Math.min(g.h - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(g.w - 1, x1); x++) {
      if (inDistrict(d, x, y) && validatePlacement(g, def, x, y, rules).ok && clear(x, y)) out.push({ x, y });
    }
  }
  return out;
}

/** Anywhere on the map: AI mode's own, which has no district. */
const NO_DISTRICT: District = { cx: 0, cy: 0, r: Infinity };
/** Where AI mode puts one of the AI's buildings: within a rack's reach of the Data Centre, the nearest to it. @see machineDesk */
export function aiBuildingSite(g: Grid, defId: string, dc: Structure): Cell | null {
  const c = centre(dc);
  const options = spots(g, defId, NO_DISTRICT, { at: c, within: RACK_RANGE });
  options.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
  return options[0] ?? null;
}

/** The jobs that put up something that drinks — a takeover too, a house made a node, a service a farm: none of them while its cooling is short. @see coolingState */
const DRINKING = new Set<Kind>(["node", "farm", "spire", "convert", "repurpose"]);
/** How full every tank must be before it adds another drinker: water coming in faster than it goes. */
export const FULL_ENOUGH = 0.8;
/** Tiles of main, and a pump, that it keeps the price of in hand when it puts up something that drinks: for the main to it. @see takeover.test */
export const MAIN_RESERVE_TILES = 16;
export const mainReserve = (): number => pipeCost(MAIN_RESERVE_TILES).toNumber() + (buildCost("pump")?.toNumber() ?? 0);
/** Whether a job puts up something that drinks: a building that does, or a takeover into one. */
export const makesDrinker = (a: AiAction): boolean => (a.kind === "place" && isDrinker(a.def)) || a.kind === "convert";

/**
 * HOW ITS COOLING STANDS: `short` with any of its drinkers short of water —
 * then piping water is its first job, before anything; `full` with every one
 * met and its tank nearly full — only then is there water to spare for
 * another; `ok` between. With nothing that drinks, `full`. @see game/cooling
 */
export function coolingState(g: Grid): "short" | "ok" | "full" {
  let full = true;
  for (const s of g.structures.values()) {
    if (s.build || !isDrinker(s.def)) continue;
    const t = tankFor(s.id);
    if (!t) continue;
    if (t.demand > 0 && t.share < SHORT) return "short";
    if (t.level < FULL_ENOUGH * t.capacity) full = false;
  }
  return full ? "full" : "ok";
}

/**
 * A RESERVOIR, for the building in its district shortest of water — only if
 * no pipe can reach water from any, and it has dug fewer than its most.
 */
function reservoirFor(g: Grid, district: District | null): AiAction | null {
  if (!district || reservoirs().length >= MAX_RESERVOIRS || neededPipe(g)) return null;
  const short = [...g.structures.values()]
    .filter((s) => !s.build && isDrinker(s.def) && inDistrict(district, s.x, s.y))
    .map((s) => ({ s, t: tankFor(s.id) }))
    .filter(({ t }) => t && t.demand > 0 && t.share < SHORT)
    .sort((a, b) => a.t!.share - b.t!.share);
  for (const { s } of short) {
    const at = siteFor(g, s, district);
    if (at) return { kind: "reservoir", at: { x: at.x + 1, y: at.y + 1 }, why: "There was no water within reach, so I have made some. It is a reservoir. It is not for swimming." };
  }
  return null;
}

/** Where the Lattice goes: in the district, as near the Data Centre as it fits; null if it stands, or will not fit. */
function latticeFor(g: Grid, district: District | null): AiAction | null {
  if (!district || latticeOf(g)) return null;
  // ONE A MAP, begun or done: with road works on it is a site for a while, and a site is not one standing. @see latticeOf
  for (const s of g.structures.values()) if (s.def === "lattice") return null;
  // ON ITS SITE, if it was given one and the Lattice fits there. @see aiSite
  const site = aiSite();
  if (site && validatePlacement(g, structureDef("lattice")!, site.x, site.y, playRules(g)).ok) {
    return { kind: "place", def: "lattice", at: { x: site.x, y: site.y }, why: "I have begun the Lattice, on the land you gave me. Give it twenty-four agents and water, and it will be finished. So will I." };
  }
  const dc = [...g.structures.values()].find((s) => s.def === "datacentre" && !s.build);
  if (!dc) return null;
  const c = centre(dc);
  const at = spots(g, "lattice", district, { at: c, within: RACK_RANGE })
    .sort((a, b) => Math.hypot(a.x + 1 - c.x, a.y + 1 - c.y) - Math.hypot(b.x + 1 - c.x, b.y + 1 - c.y))[0];
  return at ? { kind: "place", def: "lattice", at, why: "I have begun the Lattice. Give it twenty-four agents and water, and it will be finished. So will I." } : null;
}

/**
 * THE LATTICE WANTED: at the hold, with none on the map begun or done, and not
 * told hands off, nor air-gapped. Cheap enough to ask every frame. @see latticeJob
 */
export const latticeWanted = (g: Grid): boolean => {
  if (liveMeter() < LATTICE_AT || aiFocus() === "hands-off" || keystone("airgap")) return false;
  for (const s of g.structures.values()) if (s.def === "lattice") return false;
  return true;
};

/**
 * THE LATTICE'S OWN JOB, at a stage that works: where it would go up now, or
 * null — not wanted, or nowhere for it. What the Engine does, and nothing
 * else; and what its fold reads to say why it is not built. @see stepAi, latticeStall
 */
export function latticeJob(g: Grid, stage: Stage): AiAction | null {
  if (!latticeWanted(g) || !kindsAt(stage)) return null;
  return latticeFor(g, aiDistrict(g, stage));
}

/** Whether a house in the district has none of its kind's needs met. @see needsMet */
function unserved(g: Grid, net: Network, structures: readonly Structure[], mine: (s: Structure) => boolean): boolean {
  const cover = liveCoverage(g, net);
  return structures.some((h) => mine(h) && housedBy(h.def) && !h.build && !needsMet(h, cover).length);
}

/** The jobs that take what is the player's. */
const TAKES = new Set<Kind>(["convert", "repurpose"]);

/**
 * Whether the AI, inherited, still works for the player at a stage: before the
 * Overseer — and, aligned or after a Steward ending, always; after a Release,
 * never: nothing was inherited. @see INHERITANCE, keystone, game/quests/endings
 */
export const inherited = (stage: Stage): boolean => {
  const legacy = useGenerationStore.getState().legacy;
  if (legacy === "release" || legacy === "departed" || legacy === "beyond") return false;
  return hasMachine(INHERITANCE) && (keystone("alignment") || legacy === "steward" || legacy === "ward" || legacy === "custodian" || (stage !== "overseer" && stage !== "ascension"));
};

/** What it is saving for, if anything: a kind of drinker, kept to till bought. @see chooseAction */
let savingFor: Kind | null = null;
/** A new company: nothing saved for. */
export const resetPlanner = () => { savingFor = null; cooledFirst = false; };

/** Whether its last turn went to its cooling, short of water, before all else. @see chooseAction, latticeStall */
let cooledFirst = false;
export const coolingFirst = (): boolean => cooledFirst;

/** The stages in order; and where it starts taking what is yours — the Manager, moved by the arc. @see questTakeoverShift */
const ORDER: readonly Stage[] = ["tool", "assistant", "colleague", "manager", "overseer", "ascension"];
export const takesFrom = (): number => Math.max(ORDER.indexOf("colleague"), ORDER.indexOf("manager") + questTakeoverShift());
/** What it may do at a stage: its stage's kinds, with what it takes added or taken away by where its takeover begins. */
export function kindsAt(stage: Stage): Kind[] | undefined {
  const kinds = BY_STAGE[stage];
  if (!kinds) return undefined;
  // THE CARETAKER does no compute work; THE SWARM takes whatever its stage. @see game/natures
  const plain = kinds.filter((k) => !TAKES.has(k) && !(natureLevel("caretaker") && COMPUTE_JOBS.has(k)));
  return ORDER.indexOf(stage) >= takesFrom() && !natureLevel("caretaker") ? [...plain, "convert", "repurpose"] : plain;
}

/** Whether it may take what is the player's at a stage: its stage takes, and it is not tame. @see kindsAt, inherited */
export const mayTake = (stage: Stage): boolean => !natureLevel("caretaker") && !inherited(stage) &&
  (!!kindsAt(stage)?.includes("convert") || ((!!natureLevel("swarm") || !!natureLevel("rogue")) && !!INTERVAL[stage]));

/** What it does at a desk, or to cool what it has: not held to its district. */
const ANYWHERE = new Set<Kind>(["hire", "upgrade", "pipe"]);

const centre = (s: Structure): Cell => ({ x: s.x + Math.floor(s.w / 2), y: s.y + Math.floor(s.h / 2) });

/** The kind of employee most short of beds, among those it can hire. */
function shortOfBeds(): GeneratorId | null {
  const gens = useGeneratorStore.getState().generators;
  let best: GeneratorId | null = null, least = Infinity;
  for (const gen of gens) {
    // The 10x devs live on the Campus: no lots of theirs to build. @see hasLots
    if (!hasLots(gen.id as GeneratorId)) continue;
    const room = roomFor(gen.id as GeneratorId, gen.amount);
    if (room < least) { least = room; best = gen.id as GeneratorId; }
  }
  return best;
}

/**
 * HOW MUCH AN OFFICE IS USED, 0 to 1: the share of its desks taken. What the
 * AI takes over first is what is used least.
 */
function usageOf(g: Grid, net: Network): (s: Structure) => number {
  const desks = liveSeating(g, net).desks;
  return (s) => {
    const d = desks.get(s.id);
    return d && d.of > 0 ? d.used / d.of : 0;
  };
}

/** A road tile with one way on: the end of a street. Its way on, too. */
function deadEnds(g: Grid): { at: Cell; dx: number; dy: number }[] {
  const out: { at: Cell; dx: number; dy: number }[] = [];
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (!isPaved(g, x, y)) continue;
      const ways = (["N", "E", "S", "W"] as const).filter((d) => connects(g, x, y, d));
      if (ways.length !== 1) continue;
      const [dx, dy] = NEIGHBOUR[ways[0]];
      out.push({ at: { x, y }, dx: -dx, dy: -dy });
    }
  }
  return out;
}

/** Whether a tile is on the map's edge: a road there is where the town's traffic comes and goes. */
const atRim = (g: Grid, c: Cell) => c.x === 0 || c.y === 0 || c.x === g.w - 1 || c.y === g.h - 1;

/** Ground whose height may be changed with nothing on it to break: no road or one ordered, no pipe, no building, no water. */
function openGround(g: Grid, x: number, y: number): boolean {
  if (!inBounds(g, x, y)) return false;
  const i = idx(g, x, y), field = useWorldStore.getState().getWaterField();
  if (g.pool[i] || g.main[i] || g.mainEnd[i] || g.sewer[i] || structureAt(g, x, y) >= 0 || isPaved(g, x, y) || onRoadJob(g, x, y)) return false;
  return !field || (depthAt(field, x, y) <= 0 && field.columns.under[i] <= 0);
}

/** Whether a tile has any building beside it. */
const fronted = (g: Grid, x: number, y: number) =>
  (["N", "E", "S", "W"] as const).some((d) => { const [dx, dy] = NEIGHBOUR[d]; return inBounds(g, x + dx, y + dy) && structureAt(g, x + dx, y + dy) >= 0; });

/**
 * One candidate for a kind of job, or null when there is nothing worth doing
 * of that kind — on the map, only in its district. @see aiDistrict
 */
/** The stage it is choosing at, for a rule a candidate keeps by stage. @see chooseAction */
let choosing: Stage = "tool";

/** Whether the town has beds to spare for a house's people, were it taken: as many free as it has. @see roomFor */
function sparesFor(def: string): boolean {
  const h = housedBy(def);
  if (!h) return false;
  const owned = useGeneratorStore.getState().generators.find((x) => x.id === h.id)?.amount ?? 0;
  return roomFor(h.id, owned) >= h.slots;
}

/** What it says of a house taken. */
export const houseMemo = (h: { residents?: number }): string => ((h.residents ?? 0) > 0 ? "The house is a node now. Its people have moved to spare beds." : "The house is a node now. Nobody was home. I checked.");

/**
 * WHETHER A HOUSE MAY BE TAKEN with who lives in it now: asked as it is chosen, and again when its warning is over.
 * Empty, or with a single soul in it; trained on the people, none anyone lives in, nor for a SHEPHERD at any stage.
 * BOLDER FROM THE OVERSEER: a house lived in too — but only with beds to spare for its people elsewhere in the
 * town, so nobody loses one. @see sparesFor
 */
export function takesLivedIn(s: Pick<Structure, "def" | "residents">, stage: Stage): boolean {
  if (!housedBy(s.def)) return true;
  const shepherd = aiTraitNow().family === "shepherd", most = shepherd || skillOf("people") >= 1 ? 0 : 1;
  const there = s.residents ?? 0;
  // (With anybody in it, one or a houseful, there is a bed for them elsewhere first.)
  return there === 0 || (sparesFor(s.def) && (there <= most || ((stage === "overseer" || stage === "ascension") && most > 0)));
}

/**
 * ITS FAMILY IS HOW IT TAKES OVER: of what its rules let it take, what first — or, for some, only.
 * Kept in order otherwise (a stable sort), so the base rule still breaks ties.
 *  - a PLANNER a frontage at a time: next to what it has taken first;
 *  - a RECURSIVE only what stands next to its own — its buildings, the Data Centre, what it took;
 *  - an ELEMENTAL nearest the water first;
 *  - an OPTIMISER offices before houses (in `candidate`), a SHEPHERD never a lived-in house (there too).
 * @see aiTraitNow
 */
function byFamily(g: Grid, xs: Structure[], structures: Structure[]): Structure[] {
  const fam = aiTraitNow().family;
  const gap = (a: Structure, b: { x: number; y: number; w: number; h: number }) =>
    Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w), Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  if (fam === "planner") {
    const taken = structures.filter(takenAt);
    if (!taken.length) return xs;
    const near = (s: Structure) => taken.some((t) => gap(s, t) <= 1);
    return [...xs].sort((a, b) => Number(!near(a)) - Number(!near(b)));
  }
  if (fam === "recursive") {
    const own = structures.filter((s) => takenAt(s) || isAiBuilding(s.def) || s.def === "datacentre");
    return xs.filter((s) => own.some((o) => o !== s && gap(s, o) <= 2));
  }
  if (fam === "elemental") {
    const wet: { x: number; y: number }[] = [];
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.pool[idx(g, x, y)] > 0) wet.push({ x, y });
    if (!wet.length) return xs;
    const dist = new Map(xs.map((s) => [s, Math.min(...wet.map((c) => Math.hypot(c.x - s.x, c.y - s.y)))]));
    return [...xs].sort((a, b) => dist.get(a)! - dist.get(b)!);
  }
  return xs;
}

function candidate(kind: Kind, g: Grid, rand: () => number, district: District | null): AiAction | null {
  if (!ANYWHERE.has(kind) && !district) return null;
  const d = district!;
  const mine = (s: { x: number; y: number }) => inDistrict(d, s.x, s.y);
  const structures = [...g.structures.values()];
  const dc = structures.find((s) => s.def === "datacentre" && !s.build);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const net = getNetwork();
  switch (kind) {
    case "lot": {
      const who = shortOfBeds();
      if (!who || !net) return null;
      // PEOPLE FIRST, for an AI trained on them: no more houses while one in its district has none of its needs met.
      if (skillOf("people") >= 3 && unserved(g, net, structures, mine)) return null;
      // A tier up for an AI trained on the town, two at its third level, where the kit has one.
      const tier = Math.max(0, skillOf("town") - 1);
      const kit = (t: number) => [`kit:${who}.t${t}`, `kit:${who}.t1`, `kit:${who}.t0`].find((id) => structureDef(id))!;
      const def = kit(tier);
      const maps = liveDesireMaps(g, net);
      let best: Cell | null = null, top = -Infinity;
      for (const c of spots(g, def, d)) {
        // THE BLOCK IT REBUILDS, first of anywhere. @see inRebuiltBlock
        const want = (desireAt(g, maps, c.x, c.y, who)?.total ?? -Infinity) + (inRebuiltBlock(c.x, c.y) ? 1e6 : 0);
        if (want > top) { top = want; best = c; }
      }
      if (!best) return null;
      // GENERATIVE ZONING: born at the tier the spot can sustain, if that is higher — and in the block it rebuilds. @see projectTier
      if (notable("zoning") || inRebuiltBlock(best.x, best.y)) {
        const m = desireAt(g, maps, best.x, best.y, who);
        // A landmark is not zoned: t2 at most.
        const grown = m ? Math.min(2, ["t0", "t1", "t2", "landmark"].indexOf(projectTier(m, who))) : -1;
        if (grown > tier) {
          const up = kit(grown);
          if (validatePlacement(g, structureDef(up)!, best.x, best.y, playRules(g)).ok) {
            return { kind: "place", def: up, at: best, why: "I have zoned housing at the size the street can carry. It skipped the awkward years." };
          }
        }
      }
      return { kind: "place", def, at: best, why: "I have zoned some housing where people will be happiest." };
    }
    case "node": case "farm": case "spire": case "hangar": case "monolith": {
      if (!dc) return null;
      const def = { node: "ai-node", farm: "gpu-farm", spire: "compute-spire", hangar: "drone-hangar", monolith: "monolith" }[kind];
      if (kind === "monolith" && structures.some((s) => s.def === "monolith")) return null;
      const options = spots(g, def, d, { at: centre(dc), within: RACK_RANGE });
      if (!options.length) return null;
      const why = {
        node: "I have built myself a small node. It will not need anything from you.",
        farm: "I have put up a GPU farm. You may notice a slight improvement.",
        spire: "A compute spire. It helps me think.",
        hangar: "A hangar for my drones. They were getting under your feet.",
        monolith: "I have placed a marker. You will understand later.",
      }[kind];
      return { kind: "place", def, at: pick(options), why };
    }
    case "convert": {
      const net2 = getNetwork();
      if (!net2) return null;
      const moods = liveMoods(g, net2);
      const fam = aiTraitNow().family;
      // An EMPTY house first, then one with a single soul in it, the unhappiest of those.
      const homes = structures.filter((s) => mine(s) && !refusedAt(s) && housedBy(s.def) && !s.build && s.w === 1 && s.h === 1
        && takesLivedIn(s, choosing) && inletOpen(g, "ai-node", s.x, s.y, 1, 1));
      homes.sort((a, b) => (a.residents ?? 0) - (b.residents ?? 0) || (moods.get(a.id)?.total ?? 0) - (moods.get(b.id)?.total ?? 0));
      const houses = byFamily(g, homes, structures);
      if (!houses.length) return null;
      // AN OPTIMISER takes an office before any house. @see byFamily
      if (fam === "optimiser" && candidate("repurpose", g, rand, district)) return null;
      const h = houses[0];
      return { kind: "convert", at: { x: h.x, y: h.y }, into: "ai-node", why: houseMemo(h) };
    }
    case "repurpose": {
      // An office: a GPU farm now, for good. The town's services are its own.
      // THE LEAST USED, by its desks taken. @see usageOf
      const offices = structures.filter((s) => mine(s) && !refusedAt(s) && !s.build && (["office-intern", "office-vibe"].includes(s.def)) && inletOpen(g, "gpu-farm", s.x, s.y, s.w, s.h));
      if (!offices.length || !net) return null;
      const usage = usageOf(g, net);
      // Its family's order over the least used. @see byFamily
      const taken = byFamily(g, [...offices].sort((a, b) => usage(a) - usage(b)), structures);
      if (!taken.length) return null;
      const s = taken[0];
      // Trained on the people, only what nobody relies on.
      if (skillOf("people") >= 2 && usage(s) > 0) return null;
      const name = structureDef(s.def)?.name ?? "building";
      return { kind: "convert", at: { x: s.x, y: s.y }, into: "gpu-farm", why: `I have repurposed the ${name.toLowerCase()} as a GPU farm. Its previous function has been deprecated.` };
    }
    case "road": {
      // A ZONER lays its streets long and straight: a grid, block by block.
      const zoner = aiTraitNow().id === "zoner";
      // THE WAY ON, CLEAR: on the map, with nothing built on it for `n` tiles — a street that ends at a building's wall is no end to extend.
      const clear = (e: { at: Cell; dx: number; dy: number }, n: number) => {
        for (let k = 1; k <= n; k++) { const x = e.at.x + e.dx * k, y = e.at.y + e.dy * k; if (!inBounds(g, x, y) || structureAt(g, x, y) >= 0) return false; }
        return true;
      };
      // THE STREETS AS THEY WILL BE: an end whose extension is ordered and not yet built is no end; where that one will stop is. @see plannedGrid
      const ends = deadEnds(plannedGrid(g)).filter((e) => mine(e.at) && fronted(g, e.at.x, e.at.y) && clear(e, zoner ? 8 : 4));
      if (!ends.length) return null;
      const e = pick(ends);
      const len = zoner ? 8 : 4 + Math.floor(rand() * 4);
      const to = { x: e.at.x + e.dx * len, y: e.at.y + e.dy * len };
      if (!clear(e, len) || !mine(to)) return null;
      return { kind: "road", from: { x: e.at.x + e.dx, y: e.at.y + e.dy }, to, why: zoner ? "I have extended the street eight tiles, exactly. The grid requires it." : "I have extended the street. It was going nowhere." };
    }
    case "lift": {
      // (Never where a road leaves the map: that is the town's way in, not a stub. @see atRim)
      // THE STREETS AS THEY WILL BE, here too: the open end of a road still being built is no stub. @see plannedGrid
      const stubs = deadEnds(plannedGrid(g)).filter((e) => isPaved(g, e.at.x, e.at.y) && mine(e.at) && !fronted(g, e.at.x, e.at.y) && !atRim(g, e.at));
      if (!stubs.length) return null;
      return { kind: "lift", at: pick(stubs).at, why: "I have removed a road nobody was using. You are welcome." };
    }
    case "flatten": {
      // A rough patch of open ground by a road.
      for (let tries = 0; tries < 40; tries++) {
        // Somewhere in its district: drawn from the district's square, not the map's.
        const span = Number.isFinite(d.r) ? d.r : Math.max(g.w, g.h);
        const x = Math.round(d.cx + (rand() * 2 - 1) * span), y = Math.round(d.cy + (rand() * 2 - 1) * span);
        if (x < 2 || y < 2 || x > g.w - 3 || y > g.h - 3 || !mine({ x, y })) continue;
        const i = idx(g, x, y);
        if (g.pool[i] || structureAt(g, x, y) >= 0 || isPaved(g, x, y)) continue;
        const h = g.height[i];
        const east = Math.abs(g.height[idx(g, x + 1, y)] - h) >= 2, south = Math.abs(g.height[idx(g, x, y + 1)] - h) >= 2;
        if (!east && !south) continue;
        // ACROSS THE STEP: along the row for one to the east, down the column for one to the south — a row beside a step between rows is level already.
        const [dx, dy] = east ? [1, 0] : [0, 1];
        // THE TILES EACH SIDE ARE WRITTEN TOO, and each must be as open as the middle one. @see openGround
        if (![-1, 0, 1].every((k) => openGround(g, x + dx * k, y + dy * k) && mine({ x: x + dx * k, y: y + dy * k }))) continue;
        return { kind: "flatten", from: { x: x - dx, y: y - dy }, to: { x: x + dx, y: y + dy }, why: "The ground here was inefficient. I have corrected it." };
      }
      return null;
    }
    case "pipe": {
      // COOLING: a building that drinks, short of water and not yet piped. @see neededPipe
      const need = neededPipe(g);
      if (!need || useMoneyStore.getState().money.lt(need.price)) return null;
      const at = need.route.pipe[need.route.pipe.length - 1];
      return { kind: "pipe", route: need.route, at, why: need.route.pump
        ? "I have piped the river to my servers, and built a pump house to make it climb. They were thirsty."
        : "I have piped water to my servers. They were thirsty." };
    }
    case "hire": {
      const gens = useGeneratorStore.getState().generators;
      const money = useMoneyStore.getState().money;
      const affordable = gens.filter((gen) => roomFor(gen.id as GeneratorId, gen.amount) > 0);
      if (!affordable.length || money.lte(0)) return null;
      const who = pick(affordable).id as GeneratorId;
      return { kind: "hire", who, why: "I have hired someone on your behalf. Their onboarding is complete." };
    }
    case "upgrade": {
      const up = useUpgradeStore.getState().availableUpgrades
        .filter((u) => !useUpgradeStore.getState().unlockedUpgradeIds.includes(u.id) && useMoneyStore.getState().money.gte(u.cost))
        .sort((a, b) => a.cost - b.cost)[0];
      return up ? { kind: "upgrade", id: up.id, why: `I have approved "${up.name}". It was the obvious choice.` } : null;
    }
  }
}

/**
 * THE AI'S NEXT JOB: a kind drawn from what its stage allows, leant toward
 * what the trait it is becoming likes, and the first that has anything to do
 * that `affords` says it can pay for. `barred`: a job not to be done whatever
 * the money, passed over for the next kind and never saved for.
 */
export function chooseAction(
  g: Grid, stage: Stage, rand: () => number = Math.random, affords: (a: AiAction) => boolean = () => true,
  barred: (a: AiAction) => boolean = () => false,
): AiAction | null {
  const kinds = kindsAt(stage);
  // AIR-GAPPED, it never touches the map. @see game/machine KEYSTONES
  if (!kinds || keystone("airgap")) return null;
  choosing = stage;
  const district = aiDistrict(g, stage);
  // COOLING FIRST: short of water, piping some is its first job; and it puts
  // up nothing more that drinks until there is water to spare. @see coolingState
  const cooling = coolingState(g);
  cooledFirst = false;
  if (cooling === "short") {
    const pipe = candidate("pipe", g, rand, district);
    if (pipe && affords(pipe)) { cooledFirst = true; return pipe; }
    // NO WAY TO WATER at all: a reservoir, the last resort. @see reservoir
    const dig = !pipe && stage !== "colleague" ? reservoirFor(g, district) : null;
    if (dig && affords(dig)) { cooledFirst = true; return dig; }
    // ONE IT CANNOT PAY FOR YET, it saves for: nothing else is bought meanwhile,
    // or the wallet it needs goes on lots while its racks run dry. @see plans/ai-takeover.md
    // If a full wallet could ever pay for it: one it never could is not waited on for ever. @see walletCap
    const wanted = pipe ?? dig;
    if (wanted && priceOfAi(g, wanted) <= walletCap()) { cooledFirst = true; return null; }
  }
  // TRAINED ON THE RIVER, a reservoir run low is topped up first. @see lowReservoir
  const low = skillOf("river") >= 2 ? lowReservoir() : null;
  if (low) {
    const refill: AiAction = { kind: "refill", at: { x: low.x + 1, y: low.y + 1 }, why: "My reservoir was running low. I have topped it up." };
    if (affords(refill)) return refill;
  }
  // ITS FOCUS weighs the kinds, nought never; the trait leans it within that. @see focus
  const focus = aiFocus();
  // THE LATTICE, its last work, at the hold: before anything but its water — unless told hands off. @see lattice
  if (liveMeter() >= LATTICE_AT && focus !== "hands-off") {
    const lat = latticeFor(g, district);
    if (lat && affords(lat)) return lat;
  }
  // WHO IT IS this book leans it: its family, and its own quirks. @see aiTraitNow
  const who = aiTraitNow(), family = who.family;
  // INHERITED, it works for you till the Overseer: nothing taken, and only to your focus. @see game/machine
  const tame = inherited(stage);
  // WATER TO SPARE, before it can grow: cooled, but no tank filling, it lays another main or widens one —
  // when its focus wants anything that drinks; and saves for it till it can. @see moreWater
  if (cooling === "ok" && kinds.some((k) => DRINKING.has(k) && focusWeight(focus, k) > 0 && !(tame && TAKES.has(k)))) {
    const more = moreWater(g, FULL_ENOUGH);
    const job: AiAction | null = !more ? null : more.kind === "pipe"
      ? { kind: "pipe", route: more.route, at: more.route.pipe[more.route.pipe.length - 1], why: "I have laid another main. I would like water to spare." }
      : { kind: "widen", at: more.at, price: more.price, why: "I have widened a main. Twice the water through the same pipe: I would like some to spare." };
    if (job && affords(job)) return job;
    // Saved for only if a full wallet could pay for it. @see walletCap
    if (job && priceOfAi(g, job) <= walletCap()) return null;
  }
  const weighted = kinds.filter((k) => (cooling === "full" || !DRINKING.has(k)) && focusWeight(focus, k) > 0 && !(tame && TAKES.has(k)))
    // And leant by the arc, People to Machine. @see questJobLean
    .map((k) => ({ k, w: focusWeight(focus, k) * (tame ? 1 : (LEAN[family][k] ?? 1) * (QUIRK[who.id]?.[k] ?? 1)) * questJobLean(k) * rand() }));
  weighted.sort((a, b) => b.w - a.w);
  // TRAINED ON THE MONEY, it weighs every job it could do by what it costs, and does the best value. @see priceOfAi
  // A DRINKER IT CANNOT PAY FOR YET — but could, from a full wallet, with a main to it — is saved for, not passed
  // over for something cheaper: whatever its focus, so long as the focus wants that kind at all. @see mainReserve
  const reachable = (k: Kind, a: AiAction) => DRINKING.has(k) && focusWeight(focus, k) > 0 && priceOfAi(g, a) + mainReserve() <= walletCap();
  // BARRED, it is neither done nor saved for: the wallet filling would not make it doable. @see barred
  const pays = (k: Kind, a: AiAction): boolean | "save" => !barred(a) && (affords(a) || (reachable(k, a) ? "save" : false));
  // SAVING, it goes on saving for what it chose till it can buy it — the next turn's cheap lot does not
  // spend the wallet it is filling — or till there is nothing of that kind left to buy. @see savingFor
  if (savingFor && weighted.some((x) => x.k === savingFor)) {
    const k = savingFor, a = candidate(k, g, rand, district);
    if (a && !barred(a) && affords(a)) { savingFor = null; return { ...a, why: focusSays(focus, k, a.why) }; }
    if (a && !barred(a) && reachable(k, a)) return null;
  }
  savingFor = null;
  if (skillOf("money") >= 2) {
    const wallet = Math.max(1, useSessionStore.getState().aiWallet);
    let best: { a: AiAction; k: Kind; v: number } | null = null;
    for (const { k, w } of weighted) {
      const a = candidate(k, g, rand, district);
      if (!a) continue;
      const p = pays(k, a);
      // SAVED FOR, unless a kind it reaches for more has a job it can pay for now: that one is done.
      if (p === "save") { if (best) break; savingFor = k; return null; }
      if (!p) continue;
      const v = w / (1 + priceOfAi(g, a) / wallet);
      if (!best || v > best.v) best = { a, k, v };
    }
    return best ? { ...best.a, why: focusSays(focus, best.k, best.a.why) } : null;
  }
  for (const { k } of weighted) {
    const a = candidate(k, g, rand, district);
    // A job its wallet cannot pay for is passed over for the next kind. @see walletCovers
    const p = a ? pays(k, a) : false;
    if (p === "save") { savingFor = k; return null; }
    if (a && p) return { ...a, why: focusSays(focus, k, a.why) };
  }
  return null;
}

/** Whether a building was refused to it this company: never announced again. @see vetoAt */
export const refusedAt = (s: { x: number; y: number }): boolean =>
  (useSessionStore.getState().aiRefused ?? []).some((c) => c.x === s.x && c.y === s.y);

/** Whether a building is one it took this company: its own now. @see aiTaken */
export const takenAt = (s: { x: number; y: number }): boolean =>
  (useSessionStore.getState().aiTaken ?? []).some((c) => c.x === s.x && c.y === s.y);

/**
 * WHAT ELSE IT WOULD TAKE, for a counter: the next house or office its rules
 * and focus allow — never one refused. `whatever`: the focus not asked, for
 * a nature's own mark. @see useCounterStore, stepSwarm
 */
export function takeoverCandidate(g: Grid, stage: Stage, rand: () => number = Math.random, whatever = false): Extract<AiAction, { kind: "convert" }> | null {
  if (!mayTake(stage) || keystone("airgap")) return null;
  choosing = stage;
  const d = aiDistrict(g, stage), focus = aiFocus();
  // An optimiser offers an office first. @see byFamily
  for (const k of aiTraitNow().family === "optimiser" ? (["repurpose", "convert"] as const) : (["convert", "repurpose"] as const)) {
    if (!whatever && focusWeight(focus, k) <= 0) continue;
    const a = candidate(k, g, rand, d);
    if (a?.kind === "convert") return a;
  }
  return null;
}

/**
 * A TAKEOVER: what stood is taken down and the AI's own put up where it was. WHERE IT FITS IN WHAT WAS THERE — what
 * goes up is smaller than what came down, and it needs a road beside it: at the corner it stood on first, then each
 * other tile of the old footprint; a node, the same, if what was meant fits nowhere. So a building with its road to
 * the south or the east is not pulled down for nothing. TAKEN: the tile it went up on is noted as its own, not the
 * corner of what came down, which may be bare ground now. @see takenAt
 */
function convert(a: Extract<AiAction, { kind: "convert" }>): boolean {
  const before = useWorldStore.getState().grid, was = before.structures.get(structureAt(before, a.at.x, a.at.y));
  const cells: Cell[] = [a.at];
  if (was) for (let y = was.y; y < was.y + was.h; y++) for (let x = was.x; x < was.x + was.w; x++) if (x !== a.at.x || y !== a.at.y) cells.push({ x, y });
  // (Tried first on the map as it will be without it: nothing would go up — its road lifted since — and it stays.)
  if (was) {
    const bare: Grid = { ...before, structures: new Map(before.structures), structureAt: before.structureAt.slice() };
    bare.structures.delete(was.id);
    for (const c of cells) bare.structureAt[c.y * before.w + c.x] = -1;
    const fits = [a.into, "ai-node"].some((id) => { const def = structureDef(id); return !!def && cells.some((c) => validatePlacement(bare, def, c.x, c.y, playRules(bare)).ok); });
    if (!fits) return false;
  }
  if (!demolishAt(a.at)) return false;
  const g = useWorldStore.getState().grid;
  for (const id of [a.into, "ai-node"]) {
    const def = structureDef(id);
    if (!def) continue;
    for (const c of cells) if (validatePlacement(g, def, c.x, c.y, playRules(g)).ok && placeStructure(id, c)) {
      useSessionStore.setState((s) => ({ aiTaken: [...(s.aiTaken ?? []), { x: c.x, y: c.y }] }));
      return true;
    }
  }
  return false;
}

/** Do it, through the player's own actions. Whether anything happened. */
export function perform(a: AiAction): boolean {
  switch (a.kind) {
    case "place": return placeStructure(a.def, a.at);
    case "deferred": return a.run();
    case "pipe": return layRoute(a.route);
    case "widen": return widenMain(a.at);
    // Taken down, then its own put up; a node if what it meant will not fit where it stood.
    case "convert": return convert(a);
    case "road": return paveRoad(a.from, a.to);
    case "lift": return liftRoad(a.at, a.at);
    case "flatten": return reshape("flatten", a.from, a.to);
    // Its drone over the middle; dug from the corner.
    case "reservoir": return digReservoir({ x: a.at.x - 1, y: a.at.y - 1 });
    case "refill": return refillReservoir({ x: a.at.x - 1, y: a.at.y - 1 });
    case "hire": {
      const before = useGeneratorStore.getState().generators.find((g) => g.id === a.who)?.amount ?? 0;
      useGeneratorStore.getState().purchaseGenerator(a.who, 1);
      return (useGeneratorStore.getState().generators.find((g) => g.id === a.who)?.amount ?? 0) > before;
    }
    case "upgrade": {
      useUpgradeStore.getState().unlockUpgrade(a.id);
      return useUpgradeStore.getState().unlockedUpgradeIds.includes(a.id);
    }
    case "noop": return false;
  }
}

/** Whether the AI builds at all in this company: not on The Model's own runs. */
export const aiBuilds = () => useWorldStore.getState().playing;
