/**
 * World v2 — dense cell storage.
 *
 * Every per-cell layer is a typed array indexed `y * w + x`. v1 used
 * `Set<string>` with `"x,y"` keys, which allocates a string per lookup — fine
 * for a world built once, but autotiling and cliff-face resolution both walk
 * neighbours constantly, so v2 pays nothing per read.
 *
 * Nothing here is memoized at module scope (v1's `generateWorld()` caches a
 * single immutable world, which is precisely why it can never change).
 */

import { RAMP, rampDir, rampRise, type RampDir, type Surface, type SurfaceAt } from "./iso";

export { RAMP, RAMP_HALF, RAMP_NAME, packRamp, rampDir, rampRise, type RampDir } from "./iso";

/** Palette index 0 is reserved for VOID on both material layers. */
export const VOID = 0;

/**
 * One placed structure.
 *
 * `structureAt` stores the **id**, not an index into a list. An index is not
 * stable: demolishing compacts the list and every later structure's cells then
 * point at the wrong record — and undo, which restores records out of order,
 * makes that worse. Ids are monotonic and never reused, so a cell either names
 * a structure that exists or names nothing.
 *
 * The footprint is recorded on the INSTANCE as well as on its definition. That
 * is deliberate duplication: `structureAt` and this record have to agree about
 * which cells are occupied, and rebuilding the layer on load must not depend on
 * a definition that may since have changed shape or been removed altogether.
 */
export type Structure = {
  id: number;
  /** {@link import("./structures/def").StructureDef} id. */
  def: string;
  /** Footprint origin — its minimum x and y. */
  x: number;
  y: number;
  /** Footprint size, as placed. */
  w: number;
  h: number;
  /**
   * STILL BEING BUILT, if present: a project's site. Gone when it opens.
   * @see world/projects, game/projects
   */
  build?: Build;
  /**
   * HOUSING: how many live there. A building placed in the game is a LOT,
   * zoned and empty, and fills as new hires arrive to move in; drawn as a
   * marked plot while nobody does, and rising floor by floor as it fills.
   * Absent on housing from before lots, or placed in the editor: full.
   * @see world/agents/arrivals, residentsIn
   */
  residents?: number;
  /**
   * Tiers this house has GROWN since it was put down, its needs met; what it
   * can decline by when it loses them. Absent: none.
   * @see world/agents/services
   */
  grown?: number;
  /**
   * A SHOP in this house's ground floor, opened by the town: a service id.
   * Absent: none. @see world/agents/needs, stepTown
   */
  shop?: string;
  /**
   * A SEAPORT: the side its quay is on, as `NEIGHBOUR` reads the faces. Its
   * berths are the water along that side. Absent on one from before ports
   * faced the water: given on load. @see world/boats/quay
   */
  facing?: "N" | "E" | "S" | "W";
  /**
   * A SEAPORT: what each of its berths is fitted with, in order along its
   * quay, by fitting id. Absent, or short: trading quays. @see world/boats/fittings
   */
  fit?: string[];
  /** A SEAPORT: the biggest class of ship that has called at it, by number. For greeting the first of each. @see SHIP_CLASSES */
  biggest?: number;
};

/** A building going up. @see stepWorks */
export type Build = {
  /** Builder-seconds done, and needed. */
  done: number;
  need: number;
  /** Deliveries of materials arrived, and needed; and what they cost in all. */
  delivered: number;
  deliveries: number;
  cost: number;
  /** What its loads have really cost so far, those on their way with them: what Undo gives back. Not kept over a reload, no more than Undo is. */
  paid?: number;
  /** A LANDMARK'S NEXT TIER: the building it rises from, as it stood, to go back to if the site is called off. @see stepDownCommand */
  from?: Pick<Structure, "def" | "x" | "y" | "w" | "h" | "facing">;
  /** How much of the company works on it: paused, low, normal, high. @see PRIORITY_SHARE */
  priority: 0 | 1 | 2 | 3;
  /** When it was last worked on, ms since the epoch — for the time away. */
  updatedAt: number;
  /** Its ground's machines, from the yard and home again; false, with none to come by road. @see fleet/plant, projects/works */
  plant?: false | import("./fleet/plant").Plant;
  /** AI mode's drone, flying out to it or landed: no crew, no lorries, and quick. @see build-drones */
  drone?: import("./drones/build-drones").BuildDrone;
};
export type Grid = {
  readonly w: number;
  readonly h: number;
  /** Material index per cell; 0 = void (renders nothing). */
  terrain: Uint16Array;
  /** Elevation in HALF steps, signed: + hill, − excavated. */
  height: Int8Array;
  /** Paved material index per cell; 0 = unpaved. */
  paved: Uint16Array;
  /**
   * Fluid material poured into each cell; 0 = never poured.
   *
   * A record of what the player put WHERE, for saving and reloading a map. The
   * water itself is not here: depth changes every frame, so it lives outside
   * the grid as live state — see `water/field`. This layer says a lake was
   * poured here, not where the lake is now.
   */
  fluid: Uint16Array;
  /**
   * Water STANDING on a cell when the map starts, in half steps. 0 = dry.
   *
   * The other half of {@link fluid}, which records only what was poured and
   * not how much of it: a map could say a lake was here and never say how deep.
   * That gap is why every fixture had to be a SPRING — water arrived by being
   * run in from somewhere and the map had to be watched while it filled, so
   * anything about water at rest, or about what a waterfall does to a pool
   * that is already there, could not be set up at all, only waited for. And it
   * is why saving a map lost every lake on it.
   *
   * A DEPTH and not a level, because a depth has a natural zero and a level
   * does not — nought is dry wherever the ground is, while a level of nought
   * is a real surface and "no water" needs a sentinel. Authoring still happens
   * in levels, since a pond is a thing with a waterline; the fixtures turn one
   * into the other, which is a subtraction.
   *
   * An INITIAL CONDITION, not a mirror of the simulation. Once the map is
   * running the live depths are the truth and this does not follow them, the
   * same way {@link source} is a rate the world obeys rather than a record of
   * what came out of it.
   *
   * The water on the GROUND. What stands on a deck over the cell is
   * {@link deckPool}'s.
   */
  pool: Uint8Array;
  /** THE WATER AS IT NORMALLY STANDS, of a map saved in a flood or a drought: it takes `pool`'s place once the water has been filled from that. @see createWaterField */
  poolRest?: Uint8Array;
  /**
   * Water standing ON THE DECK over a cell when the map starts, in half steps
   * above the deck. 0 = dry, and always 0 where there is no {@link deck}.
   *
   * {@link pool} is one number a tile, and a bridged tile has two surfaces: the
   * river under the span and whatever is on the span. With only the one layer,
   * saving a running map kept the river and lost every puddle on every bridge.
   * Same terms as `pool` — an initial condition, a depth not a level, and the
   * same {@link fluid}.
   */
  deckPool: Uint8Array;
  /**
   * Water in or out per second at a cell; 0 = nothing, negative = a drain.
   *
   * A SPRING is not a pour. A pour is a volume, placed once, and the simulation
   * decides where it ends up; a spring is a rate, and it keeps deciding. This
   * is what makes a river a standing thing rather than a slug of water that
   * arrives once and stops — and what gives water anywhere to go, since a map
   * with no outlet is a bathtub with the plug in.
   *
   * One signed number because a drain is the same mechanism running backwards.
   * In HALF STEPS per second, over the tile, whatever the column resolution.
   */
  source: Int8Array;
  /**
   * An OFF-MAP INFLOW at the rim: half steps of water held over this tile.
   *
   * The other kind of water supply, and the difference from {@link source} is
   * the whole reason it exists. A spring is a RATE — it delivers the same
   * amount however full the channel already is, so it is the map's job to
   * choose a number that fills the river without drowning the country round
   * it, and that number is a function of the channel's own grade and section.
   * Measured over one fixture's geometries the right rate ranged from nine to
   * eighty half steps a second a cell; there is no one value, so a river fed
   * this way is either a trickle or a marsh.
   *
   * This is a LEVEL. The map's edge is held at a water surface and delivers
   * whatever discharge that surface drives — much at first, less as the
   * channel backs up, nothing once it is full to the line. So the flow tunes
   * itself to the channel, and OVERFILLING IS NOT REPRESENTABLE rather than
   * merely avoided: water cannot stand above a line it is being held at.
   *
   * In half steps ABOVE THIS TILE'S OWN GROUND, so nought is no inflow and a
   * map with none behaves exactly as it did. Only the outermost ring of tiles
   * can carry one: an inflow is the world beyond the map arriving, and
   * everywhere else the world beyond the map is not adjacent. @see spill
   */
  inflow: Int8Array;
  /**
   * A DECK over a cell: 1 where this cell's paved surface is up in the air.
   *
   * THE ONE PLACE THE WORLD STOPS BEING A HEIGHTFIELD. Every other layer here
   * gives a cell exactly one surface, which is what makes the projection cheap
   * — see {@link import("./iso").bandOf}. A deck is a second surface over the
   * same cell with a GAP under it, which is what a bridge is, and what a river
   * needs if it is ever to cross the street instead of being forbidden to go
   * near one.
   *
   * It is deliberately NOT terrain. The ground under it is untouched, so the
   * water solver knows nothing about the deck and runs under it without being
   * told to — @see syncGround. A deck you could not see under would be a lump
   * of hill, and the whole point is the gap.
   *
   * A FLAG, not a material, because the material is already {@link paved}'s:
   * a deck IS a paved cell, and saying what it is made of twice is two things
   * to keep in step. This says only that the paved surface here is in the air,
   * and {@link deckZ} says how far up: the thing, and the level it runs at.
   */
  deck: Uint8Array;
  /**
   * The height a {@link deck} sits at, absolute, in half steps.
   *
   * Absolute rather than a clearance above the ground: a bridge has a LEVEL, and it keeps it while the land
   * does whatever it likes underneath. That is what makes it a bridge — dig
   * the channel deeper and the span stays where it was.
   */
  deckZ: Int8Array;
  /** {@link RAMP} direction per cell; 0 = level. */
  ramp: Uint8Array;
  /**
   * A WATER MAIN on a cell, the game's pipe: the sides it joins its
   * neighbours on, `DIR` bits. Joined only where a stroke joins it — two runs
   * side by side are two runs. @see world/water/mains
   */
  main: Uint8Array;
  /** The fitting at a main's end: {@link MAIN_END}, or 0 along a run. */
  mainEnd: Uint8Array;
  /**
   * A SEWER under a cell: the sides it joins its neighbours on, `DIR` bits,
   * and its flags ({@link SEWER_BORE}, {@link SEWER_AI}). A layer of its own
   * beneath the ground, so it runs under a road or a water main; how deep it
   * lies, and where it has to come up, the ground decides. @see world/sewers
   */
  sewer: Uint8Array;
  /** What a sewer has on a cell at the surface: {@link SEWER_FIT}, or 0. */
  sewerFit: Uint8Array;
  /** Structure ID per cell, −1 = empty. An ID, not a list index — see {@link Structure}. */
  structureAt: Int32Array;
  /** Placed structures, by id. */
  structures: Map<number, Structure>;
  /** Next id to hand out. Monotonic, so an id is never reused. */
  nextStructureId: number;
  /** Whether what the company had earned already has been stood up on it: once a map. @see foundEarnedProjects */
  founded?: boolean;
  /** Roads ordered and not yet all open, oldest first: none of a job's cells is road until its length opens. @see roads/jobs */
  roadJobs: import("./roads/jobs").RoadJob[];
  nextRoadJob: number;
  /** MAINS, SEWERS AND DREDGING BEING DONE: ordered, and not on the map until each is finished. @see lines/jobs */
  lineJobs: import("./lines/jobs").LineJob[];
  nextLineJob: number;
  /** BUILDINGS BEING PULLED DOWN. @see lines/jobs RazeJob */
  razeJobs: import("./lines/jobs").RazeJob[];
  /** Cached bounds of `height`, kept current by {@link setHeight}. */
  minHeight: number;
  maxHeight: number;
  /**
   * Bumped by every edit to a layer. @see edited
   *
   * WHAT THE MAP IS MADE OF CHANGES WHEN SOMEBODY CHANGES IT, and at no other
   * time — which is obvious, and which the simulation spent every frame
   * rediscovering. Where the springs are, where the pipes are, which cells the
   * pipes join into a run: all of these were walked out of the whole grid
   * sixty times a second to find a handful of cells that had been sitting
   * there since the last click.
   *
   * One counter rather than one per layer. A height edit then rebuilds the
   * spring list too, which is work that was not needed — but edits happen at
   * the speed of a hand, and one number to remember to bump is a great deal
   * safer than nine. What a missed bump costs is a list that is quietly wrong,
   * so every mutator goes through {@link edited} and a test holds each of them
   * to it.
   */
  rev: number;
  /**
   * WHAT GROWS on each cell — its own state, which the sun and the years change and no edit does: so outside
   * {@link rev}, with a count of its own. @see world/vegetation/fields
   */
  veg: Veg;
};

/**
 * THE VEGETATION FIELDS, a byte a cell each, saved; what they mean is `world/vegetation/fields`. Read through its
 * `vegAt`, which first takes each cell's word from its ground material where the material has changed since —
 * so a map from before the fields, a new map and a cell painted in the editor all come right on their own.
 */
export type Veg = {
  /** What covers it: `COVER`. */
  cover: Uint8Array;
  /** Trees on it, 0–3. */
  density: Uint8Array;
  /** How grown they are, 0 a sapling to 255 mature. */
  age: Uint8Array;
  /** 255 healthy; less under stress. */
  health: Uint8Array;
  /** How trampled, 0 not at all. */
  wear: Uint8Array;
  /** 1 where water stands on the cell now, as the step last saw it. Not saved. @see vegetation/step */
  wet: Uint8Array;
  /** The ground material each cell's fields were taken from: 0xffff never. Not saved. */
  seen: Uint16Array;
  /** The calendar's year (@see calendar store) the fields were last brought to; < 0 never. */
  t: number;
  /** Counts each change to the fields, as {@link Grid.rev} does the map's. */
  rev: number;
  /** Cells whose fields changed since the ground last looked. */
  changed: Set<number>;
  /**
   * Fields cut at harvests the step has passed and nobody has been paid for yet, by the farm (its id) that tends
   * them. Not saved. @see vegetation/step
   */
  harvest: Map<number, number>;
  /** Farms that have claimed their fields since the map was loaded, by id. Not saved. @see claimFields */
  sown: Set<number>;
};

export function createVeg(n: number): Veg {
  return {
    cover: new Uint8Array(n), density: new Uint8Array(n), age: new Uint8Array(n), health: new Uint8Array(n).fill(255),
    wear: new Uint8Array(n), wet: new Uint8Array(n), seen: new Uint16Array(n).fill(0xffff), t: -1, rev: 0, changed: new Set(), harvest: new Map(), sown: new Set(),
  };
}

/**
 * Say that the map has changed.
 *
 * Every write to a layer array goes through here — the setters below,
 * {@link fillTerrain}, `layMain`, `applyPatches`, the fixtures and the
 * loader. Anything derived from the grid that is kept between frames
 * remembers the `rev` it was built at and rebuilds when it does not match.
 */
export const edited = (g: Grid) => { g.rev++; };

export function createGrid(w: number, h: number, terrainFill = VOID): Grid {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) {
    throw new Error(`createGrid: bad size ${w}×${h}`);
  }
  const n = w * h;
  const g: Grid = {
    w, h,
    terrain: new Uint16Array(n),
    height: new Int8Array(n),
    paved: new Uint16Array(n),
    fluid: new Uint16Array(n),
    pool: new Uint8Array(n),
    deckPool: new Uint8Array(n),
    source: new Int8Array(n),
    inflow: new Int8Array(n),
    deck: new Uint8Array(n),
    deckZ: new Int8Array(n),
    ramp: new Uint8Array(n),
    main: new Uint8Array(n),
    mainEnd: new Uint8Array(n),
    sewer: new Uint8Array(n),
    sewerFit: new Uint8Array(n),
    structureAt: new Int32Array(n),
    structures: new Map(),
    nextStructureId: 1,
    roadJobs: [],
    nextRoadJob: 1,
    lineJobs: [],
    nextLineJob: 1,
    razeJobs: [],
    minHeight: 0,
    maxHeight: 0,
    rev: 0,
    veg: createVeg(n),
  };
  if (terrainFill !== VOID) g.terrain.fill(terrainFill);
  g.structureAt.fill(-1);
  return g;
}

export const inBounds = (g: Grid, x: number, y: number) =>
  x >= 0 && y >= 0 && x < g.w && y < g.h;

/** Flat index. Callers must have checked bounds. */
export const idx = (g: Grid, x: number, y: number) => y * g.w + x;

export const terrainAt = (g: Grid, x: number, y: number) =>
  inBounds(g, x, y) ? g.terrain[idx(g, x, y)] : VOID;

export const pavedAt = (g: Grid, x: number, y: number) =>
  inBounds(g, x, y) ? g.paved[idx(g, x, y)] : VOID;

export const fluidAt = (g: Grid, x: number, y: number) =>
  inBounds(g, x, y) ? g.fluid[idx(g, x, y)] : VOID;

export function setFluid(g: Grid, x: number, y: number, v: number) {
  if (!inBounds(g, x, y)) return;
  g.fluid[idx(g, x, y)] = v;
  edited(g);
}

/** Rate in or out at a cell; 0 where there is no spring or drain. */
export const sourceAt = (g: Grid, x: number, y: number) =>
  inBounds(g, x, y) ? g.source[idx(g, x, y)] : 0;


/**
 * A main's end fittings: drawing from water, with a pump, feeding a building,
 * capped; and a sewer's — pouring into water (an OUTFALL), or taking a
 * workplace's slop at its port (a DRAIN).
 */
/** A main's end fittings; `drop`, a lateral turning down into a sewer manhole. */
export const MAIN_END = { intake: 1, pump: 2, outlet: 3, cap: 4, outfall: 5, drain: 6, drop: 7 } as const;
/**
 * Flags on a main's cell, above its `DIR` joins: its bore widened; laid by
 * the AI; a SEWER, not a water main — the two never join; a sewer's STUB,
 * laid by itself from a workplace's port to a sewer beside it. @see sewerStubs
 */
export const MAIN_BORE = 16, MAIN_AI = 32, MAIN_SEWER = 64, MAIN_STUB = 128;

/**
 * What an underground sewer has at the surface on a cell: a NODE (a manhole a
 * building's lateral can be piped to), an OUTFALL into water, an INLET to a
 * processor's slop port. Where it spans or lifts is the ground's, worked out.
 * @see world/sewers/solve
 */
export const SEWER_FIT = { node: 1, outfall: 2, inlet: 3 } as const;
/** Flags on a sewer's cell, above its `DIR` joins: its bore widened; laid by the AI. */
export const SEWER_BORE = 16, SEWER_AI = 32;
/**
 * And a GRATE on its manhole: a STORM DRAIN. Water standing in the street
 * goes down it, as much as the trunk can take. A manhole in every other way
 * — a connection still comes down into it — so it is a flag on the tile and
 * not a fitting of its own. @see world/sewers/flow, planStormDrain
 */
export const SEWER_GRATE = 64;



/** Structure id occupying a cell, or −1. */
export const structureAt = (g: Grid, x: number, y: number) =>
  inBounds(g, x, y) ? g.structureAt[idx(g, x, y)] : -1;

/** The structure occupying a cell, or null. */
export function structureOf(g: Grid, x: number, y: number): Structure | null {
  const id = structureAt(g, x, y);
  return id < 0 ? null : g.structures.get(id) ?? null;
}

/** Every cell of a footprint, row-major. Cells outside the map are included. */
export function footprintCells(x: number, y: number, w: number, h: number) {
  const out: { x: number; y: number }[] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: x + dx, y: y + dy });
  return out;
}

/**
 * Write a structure's id across its footprint, or −1 to lift it.
 *
 * For rebuilding the layer on LOAD. Editing goes through a command instead, so
 * that undo has the before/after values — see `edit/commands`.
 */
export function stampFootprint(g: Grid, s: Structure, id = s.id) {
  for (const c of footprintCells(s.x, s.y, s.w, s.h)) {
    if (inBounds(g, c.x, c.y)) g.structureAt[idx(g, c.x, c.y)] = id;
  edited(g);
  }
}

export const rampAt = (g: Grid, x: number, y: number): RampDir =>
  inBounds(g, x, y) ? rampDir(g.ramp[idx(g, x, y)]) : RAMP.NONE;

/** Packed ramp byte (direction + rise bit); 0 off-map. */
export const rampPackedAt = (g: Grid, x: number, y: number): number =>
  inBounds(g, x, y) ? g.ramp[idx(g, x, y)] : 0;

/**
 * Surface sampler for {@link import("./iso").pickCell}, bound to a grid.
 *
 * Returns null off-map rather than a zero surface: picking marches candidate
 * cells and accepts the first whose face contains the point, so a phantom
 * surface outside the world would be picked in preference to real ground
 * behind it.
 */
export const surfaceSampler = (g: Grid): SurfaceAt => (x, y): Surface | null => {
  if (!inBounds(g, x, y)) return null;
  const i = idx(g, x, y);
  // THE DECK WINS, where there is one. Two surfaces share this cell and the
  // upper one covers the lower completely — a top face is the whole diamond,
  // so nothing of the ground under a deck is visible THROUGH it. What you see
  // under a bridge is the cells either side of it, not this one.
  //
  // It is flat: a deck carries no ramp. @see Grid.deck
  if (g.deck[i] !== 0) return { height: g.deckZ[i], ramp: RAMP.NONE, rise: 0 };

  const packed = g.ramp[i];
  return { height: g.height[i], ramp: rampDir(packed), rise: rampRise(packed) };
};

/**
 * THE SURFACE AS IT IS SEEN OVER STANDING WATER: the water's top, where a cell
 * has any, and the ground elsewhere. For a point `surfaceSampler` finds no
 * cell under — the drowned face of a bank, which is drawn as the water in
 * front of it. @see pickCell
 */
export const wetSurfaceSampler = (g: Grid): SurfaceAt => {
  const dry = surfaceSampler(g);
  return (x, y) => {
    const at = dry(x, y);
    if (!at) return null;
    const pool = g.pool[idx(g, x, y)];
    return pool > 0 && g.deck[idx(g, x, y)] === 0 ? { height: at.height + pool, ramp: RAMP.NONE, rise: 0 } : at;
  };
};

/**
 * The level you would STAND on at a cell: the deck if there is one, else the
 * ground.
 *
 * What almost everything outside the terrain editor means by "how high is it
 * here" — a road connects to what you can walk on, and a ramp is derived from
 * the levels either side of it. @see Grid.deck
 */
export const surfaceHeightAt = (g: Grid, x: number, y: number): number => {
  const i = idx(g, x, y);
  return g.deck[i] !== 0 ? g.deckZ[i] : g.height[i];
};

/**
 * Put a deck over a cell, or take one away with material 0.
 *
 * NEVER BELOW THE GROUND IT SPANS, which is the one rule that makes a deck a
 * deck: at or under the ground there is no gap, and what it would describe is
 * terrain that the terrain layer already describes better.
 */
export function setDeck(g: Grid, x: number, y: number, material: number, z = 0) {
  if (!inBounds(g, x, y)) return;
  const i = idx(g, x, y);
  if (material !== 0 && z <= g.height[i]) return;
  g.deck[i] = material === 0 ? 0 : 1;
  g.deckZ[i] = material === 0 ? 0 : z;
  // A DECK IS PAVED GROUND AT A LEVEL OF ITS OWN, so it is paved. Everything
  // the road system does — the autotile mask, the connectivity graph, the
  // sprite — then works on it unchanged, once those read the SURFACE height
  // rather than the terrain under it. @see edgeHeight
  g.paved[i] = material;
  edited(g);
}

/**
 * Height, or `null` out of bounds.
 *
 * The null matters: {@link import("./iso").pickCell} walks candidate heights
 * and compares, so returning 0 for an off-map cell would let it match a
 * phantom cell outside the world.
 */
export const heightAt = (g: Grid, x: number, y: number): number | null =>
  inBounds(g, x, y) ? g.height[idx(g, x, y)] : null;

export function setTerrain(g: Grid, x: number, y: number, v: number) {
  if (!inBounds(g, x, y)) return;
  g.terrain[idx(g, x, y)] = v;
  edited(g);
}

export function setPaved(g: Grid, x: number, y: number, v: number) {
  if (!inBounds(g, x, y)) return;
  g.paved[idx(g, x, y)] = v;
  edited(g);
}

/**
 * Put a spring or a drain on a cell, or take one off. @see Grid.source
 *
 * A SETTER, where the layer had none and callers wrote the array. Every other
 * layer has had one all along; this one did not, and the day the spring list
 * started being kept between frames that stopped being a cosmetic difference —
 * a raw write is an edit the map never hears about, and the list goes on
 * running the springs that were there before it.
 */
export function setSource(g: Grid, x: number, y: number, rate: number) {
  if (!inBounds(g, x, y)) return;
  g.source[idx(g, x, y)] = rate;
  edited(g);
}

/**
 * Hold the map's edge at a water level here. @see Grid.inflow
 *
 * IGNORED AWAY FROM THE RIM, rather than refused. An inflow is the world
 * outside the map arriving over the boundary, so inland it has no meaning at
 * all — and the boundary condition that reads this only ever looks at the
 * outermost ring, so an inland value would be a number nothing would ever act
 * on. Dropping it here means the layer says what is true.
 */
export function setInflow(g: Grid, x: number, y: number, stage: number) {
  if (!inBounds(g, x, y)) return;
  if (x > 0 && y > 0 && x < g.w - 1 && y < g.h - 1) return;
  g.inflow[idx(g, x, y)] = stage;
  edited(g);
}

export function setRamp(g: Grid, x: number, y: number, v: RampDir) {
  if (!inBounds(g, x, y)) return;
  g.ramp[idx(g, x, y)] = v;
  edited(g);
}

/** Sets height and keeps the cached range correct (widen now, rescan on shrink). */
export function setHeight(g: Grid, x: number, y: number, v: number) {
  if (!inBounds(g, x, y)) return;
  const i = idx(g, x, y);
  const prev = g.height[i];
  if (prev === v) return;
  g.height[i] = v;
  edited(g);
  if (v > g.maxHeight || v < g.minHeight) {
    // widening is O(1)
    g.maxHeight = Math.max(g.maxHeight, v);
    g.minHeight = Math.min(g.minHeight, v);
  } else if (prev === g.maxHeight || prev === g.minHeight) {
    // we may have removed the last cell at an extreme — rescan
    recomputeHeightRange(g);
  }
}

export function recomputeHeightRange(g: Grid) {
  let lo = 0, hi = 0;
  for (let i = 0; i < g.height.length; i++) {
    const v = g.height[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  g.minHeight = lo;
  g.maxHeight = hi;
}

/** Fill the whole map with one terrain material at height 0. */
export function fillTerrain(g: Grid, material: number) {
  g.terrain.fill(material);
  edited(g);
}

/** Iterate every cell of one band (`x + y === band`), ascending in x. */
export function forEachInBand(
  g: Grid,
  band: number,
  fn: (x: number, y: number) => void,
) {
  const xLo = Math.max(0, band - (g.h - 1));
  const xHi = Math.min(g.w - 1, band);
  for (let x = xLo; x <= xHi; x++) fn(x, band - x);
}
