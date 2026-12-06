/**
 * World v2 — what a structure IS, separately from how it draws.
 *
 * A definition is data: a footprint, a render strategy, and the rules for where
 * it may stand. Nothing here imports Pixi or touches a container, so placement
 * and validation are testable without a renderer — which matters because the
 * placement rules are where the bugs live, not the sprite stacking.
 *
 * v1 has no such split. The slop pit IS a structure, but its footprint lives as
 * ~7 hardcoded span constants inside `GroundRoadLayer`, so there is no way to
 * ask "what occupies this cell" or to place a second one. The registry below is
 * the thing that was missing.
 */
import { HOUSE_FLOORS, HOUSE_KITS } from "../houses/kits";

/** A housing kit: a ground floor, the floors that stack on it and a roof. @see houses/models */
export type KitRef = {
  /** Which kit. @see HOUSE_FLOORS */
  kit: string;
  /** Floors to stack, never more than the kit grows to. */
  floors?: number;
};

/**
 * How a structure draws. Stacked tiles, or "a renderer written by hand" for
 * anything procedural.
 *
 * There was an `excavation` strategy here for the slop pit. It is gone: a pool
 * merges with its neighbours on contact and splits when you fill it in, which
 * makes it a REGION and not a placed object, so fluid became a layer with
 * derived components — see `world/pools`.
 */
export type RenderSpec =
  | { kind: "tiles"; kit: KitRef }
  | { kind: "custom"; rendererId: string };

export type Placement = {
  /** May stand on a paved cell. Default false — a road is not a foundation. */
  allowOnPaved?: boolean;
  /**
   * Level the footprint to its median height as part of placing, in the SAME
   * command. Default true: structures need level ground, and making the player
   * flatten by hand first is the annoying half of the rule.
   */
  autoFlatten?: boolean;
  /**
   * Must stand on a RIVER'S BANK: on dry ground, with the river beside it.
   * A fact about the building — a seaport away from the water is not one — so
   * the editor obeys it too, unlike frontage. @see riversBeside
   */
  riverside?: boolean;
  /**
   * Must stand WITHIN this many tiles of a river: near the water, not on it.
   * A fact about the building, like `riverside`. @see riverWithin
   */
  nearRiver?: number;
  /** Needs no road beside it, even under the game's rules: a wall, not a destination. */
  noFrontage?: boolean;
  /** Must stand BESIDE STANDING WATER — a river, a lake, a pond — on dry ground. @see PUMP */
  waterside?: boolean;
  /** Never in standing water: a flood wall dropped in the river is a dam. @see LEVEE */
  dry?: boolean;
};

/**
 * A PORT: where a pipe joins a building — a nozzle on one face of its
 * footprint (N/E/S/W, as `NEIGHBOUR` reads them), so many tiles along it,
 * for one fluid, in or out. A main ends on the tile in front of it.
 * @see world/water/ports
 */
export type Port = { face: "N" | "E" | "S" | "W"; at: number; fluid: "water" | "slop"; dir: "in" | "out" };
/** A slop outlet on a face the camera sees, toward its near end. @see sewerStubs */
const SLOP_OUT = (along: number): readonly Port[] => [{ face: "S", at: along, fluid: "slop", dir: "out" }];
/** A slop inlet on each face the camera sees, toward its near end. @see PROCESSORS */
const SLOP_IN: readonly Port[] = [
  { face: "S", at: 1, fluid: "slop", dir: "in" },
  { face: "W", at: 1, fluid: "slop", dir: "in" },
];
/** A water inlet on each face the camera sees, in its middle. */
const INLETS = (along: number): readonly Port[] => [
  { face: "S", at: along, fluid: "water", dir: "in" },
  { face: "W", at: along, fluid: "water", dir: "in" },
];

export type StructureDef = {
  id: string;
  name: string;
  footprint: { w: number; h: number };
  render: RenderSpec;
  /**
   * The footprint draws no ground tile.
   *
   * A RENDER rule, not a data one: the terrain layer keeps its material and the
   * renderer skips those cells while the structure stands. Zeroing the layer
   * would throw away what was underneath, so demolishing could not put it back
   * and every excavation would leave a permanent hole in the map.
   */
  clearsTerrain?: boolean;
  /**
   * A HOLE, so many half steps deep: to the water its footprint is ground that
   * far below the land round it, and fluid stands in it. Anything else built
   * is a solid block. @see syncSlots
   */
  basin?: number;
  placement?: Placement;
  /**
   * A SEAPORT: boats on the river beside it call here. How many can lie
   * alongside at once, and for how long each one does. @see world/boats/traffic
   */
  port?: { berths: number; dockSeconds: number };
  /**
   * What clicking it with the build tool turns it into, in place, if anything:
   * the next tier, grown out of its own footprint. @see upgradeCommand
   */
  upgradesTo?: string;
  /** Where pipes join it, if anywhere. @see Port */
  ports?: readonly Port[];
};

const KIT_IDS = HOUSE_KITS;

/** As many floors as a kit grows to, or null for none of that name. */
export const kitFloors = (id: string): number | null => HOUSE_FLOORS[id] ?? null;

/**
 * One 1×1 definition per building kit.
 *
 * Generated rather than hand-listed so the registry cannot drift from the kit
 * file — which is hand-authored, and the place new buildings actually arrive.
 *
 * EVERY KIT IS HOUSING, because the kits ARE the three employee districts:
 * `intern`, `vibe_coder`, `10x_dev`, each in tiers. That is what binds the map
 * to the economy — a placed building is beds, and beds are the ceiling on
 * hiring. @see housedBy
 *
 * The road requirement is NOT set here. It is a rule of the GAME, not a fact
 * about the building, and the editor has to stay able to author a map with a
 * building wherever it likes. @see PlaceRules
 */
const kitDefs = (): StructureDef[] =>
  KIT_IDS.map((kit) => ({
    id: `kit:${kit}`,
    name: kit,
    footprint: { w: 1, h: 1 },
    render: { kind: "tiles", kit: { kit } },
  }));

/**
 * THE SEAPORTS, by tier: quays, warehouses and cranes on a river's bank. While
 * one stands beside a river, boats come down that river to call at it.
 *
 * A bigger port is a longer quay with more BERTHS — boats alongside at once —
 * and quicker turnarounds, so a river's ports can take more boats a minute and
 * the river sends them in faster. The tier-one id stays `seaport`, which maps
 * saved before tiers already name. @see stepTraffic
 */
export const SEAPORTS: readonly StructureDef[] = [
  { id: "seaport", name: "seaport", footprint: { w: 2, h: 2 }, port: { berths: 1, dockSeconds: 20 }, upgradesTo: "seaport-2" },
  { id: "seaport-2", name: "seaport II", footprint: { w: 3, h: 2 }, port: { berths: 2, dockSeconds: 15 }, upgradesTo: "seaport-3" },
  { id: "seaport-3", name: "seaport III", footprint: { w: 4, h: 2 }, port: { berths: 3, dockSeconds: 10 } },
].map((d) => ({
  ...d,
  render: { kind: "custom", rendererId: "seaport" } as const,
  placement: { riverside: true },
}));

/** The first tier. */
export const SEAPORT = SEAPORTS[0];

/**
 * BUILDINGS RAISED AS PROJECTS, not bought off a list: a site is chosen and
 * employees build them over time, and what they open is unlocked when they
 * do. Never for sale in the build bar. @see game/projects
 */
export const PROJECT_BUILDINGS: readonly StructureDef[] = [
  {
    id: "garage",
    name: "Founder's Garage",
    // ITS LANDMARK'S SIZE FROM THE START, so the HQ, the Boardroom and the IPO
    // Tower rise where it stands: the building's three tiles by three, and two
    // more across for THE YARD its lorries work out of. @see LANDMARKS, landmarks/models
    footprint: { w: 5, h: 3 },
    render: { kind: "custom", rendererId: "project" },
  },
  {
    id: "studio",
    name: "Vibe Coder Studio",
    // The Campus's size; its own building, not a tier of the Campus. @see LANDMARKS
    footprint: { w: 4, h: 4 },
    render: { kind: "custom", rendererId: "project" },
    ports: SLOP_OUT(1),
  },
  {
    id: "hq",
    name: "Company HQ",
    footprint: { w: 5, h: 3 },
    render: { kind: "custom", rendererId: "project" },
  },
  {
    id: "boardroom",
    name: "Boardroom Tower",
    footprint: { w: 5, h: 3 },
    render: { kind: "custom", rendererId: "project" },
  },
  {
    id: "campus",
    name: "Campus",
    footprint: { w: 4, h: 4 },
    render: { kind: "custom", rendererId: "project" },
  },
  {
    id: "agency",
    name: "Talent Agency",
    footprint: { w: 4, h: 4 },
    render: { kind: "custom", rendererId: "project" },
  },
  {
    id: "townhall",
    name: "Town Hall",
    footprint: { w: 3, h: 2 },
    render: { kind: "custom", rendererId: "project" },
  },
  {
    id: "harbour",
    name: "Harbour Office",
    footprint: { w: 2, h: 2 },
    render: { kind: "custom", rendererId: "project" },
    placement: { nearRiver: 3 },
  },
  // THE WONDERS. @see game/projects
  { id: "datacentre", name: "Data Centre", footprint: { w: 3, h: 3 }, render: { kind: "custom", rendererId: "project" }, ports: INLETS(1) },
  { id: "conference", name: "Conference Centre", footprint: { w: 4, h: 3 }, render: { kind: "custom", rendererId: "project" } },
  { id: "hackerspace", name: "Hackerspace", footprint: { w: 4, h: 3 }, render: { kind: "custom", rendererId: "project" } },
  { id: "ipo", name: "IPO Tower", footprint: { w: 5, h: 3 }, render: { kind: "custom", rendererId: "project" } },
  // THE LATE LAND: the Agritech Lab farms its own ground; the Climate Lab stands by the river it watches.
  { id: "agritech", name: "Agritech Lab", footprint: { w: 3, h: 3 }, render: { kind: "custom", rendererId: "project" } },
  { id: "climatelab", name: "Climate Lab", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" }, placement: { nearRiver: 4 } },
];

/**
 * OFFICES: more places for a kind of employee to work, bought and put down
 * anywhere on the road like housing, so a town can bring work closer to where
 * its people live. Drawn like the building that first opened that kind of
 * work, smaller or larger. @see world/agents/commute
 */
export const OFFICES: readonly StructureDef[] = [
  { id: "office-intern", name: "Intern office", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
  { id: "office-vibe", name: "Vibe studio", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" }, ports: SLOP_OUT(1) },
  { id: "office-10x", name: "10x office", footprint: { w: 3, h: 3 }, render: { kind: "custom", rendererId: "project" } },
];

/**
 * AN R&D LAB: innovation on the map, more near the campus. Sold, not built as
 * a project. @see world/projects/labs
 */
export const LAB: StructureDef = { id: "lab", name: "R&D lab", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } };

/**
 * SLOP PROCESSORS: fed by sewers at their slop inlets, each opened by a
 * project of its own and then bought like an office. @see game/processors
 */
export const PROCESSOR_DEFS: readonly StructureDef[] = [
  { id: "refinery", name: "Slop Refinery", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" }, ports: SLOP_IN },
  { id: "dataplant", name: "Training Data Plant", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" }, ports: SLOP_IN },
  { id: "contentfarm", name: "Content Farm", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" }, ports: SLOP_IN },
];

/**
 * SERVICES with buildings of their own, which the town opens where they are
 * needed and which meet a need of the homes near them along the roads; the
 * small ones open in houses' ground floors instead. A café standing on its own
 * is from before. @see world/agents/needs, world/agents/town-services
 */
export const SERVICES: readonly StructureDef[] = [
  { id: "cafe", name: "Café", footprint: { w: 2, h: 1 }, render: { kind: "custom", rendererId: "project" } },
  { id: "club", name: "Night club", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
  { id: "coworking", name: "Co-working", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
  { id: "cinema", name: "Cinema", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
  { id: "doctor", name: "Doctor", footprint: { w: 2, h: 1 }, render: { kind: "custom", rendererId: "project" } },
  { id: "climbing", name: "Climbing wall", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
  // A PARK goes anywhere: off the roads it serves the homes round it across the grass. @see coverageOf
  { id: "park", name: "Park", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" }, placement: { noFrontage: true } },
  { id: "gym", name: "Gym", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
];

/**
 * A FLOOD WALL: a tile of concrete, dragged along a bank in a row. To the
 * water every building is a wall already — this is one that is nothing else,
 * cheap, and needs no road. @see world/events/flood
 */
export const LEVEE: StructureDef = {
  id: "levee", name: "Flood wall", footprint: { w: 1, h: 1 }, render: { kind: "custom", rendererId: "project" },
  placement: { noFrontage: true, dry: true },
};

/**
 * A FARM: a farmhouse, a barn and a silo, off the road; the open ground round it its fields, cut each summer.
 * On the continuous surface only. @see vegetation/tend claimFields, FARM_REACH
 */
export const FARM_DEF: StructureDef = {
  id: "farm", name: "Farm", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" },
  // SLOP COMPOST: a sewer to its yard, and it takes slop as a processor does. @see COMPOST_MOST
  ports: SLOP_IN,
};

/**
 * A DERELICT BUILDING: there already, on land a company has yet to buy, and
 * costing it to clear once it has. Homes near one are the gloomier for it.
 * @see placeDerelicts, MOOD.derelict
 */
export const DERELICT: StructureDef = {
  id: "derelict", name: "Derelict building", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" },
};

/**
 * AN AI RACK: where AI agents run, a few to a rack — at full power within
 * reach of the Data Centre, at half further off. Sold once the Data Centre
 * stands. @see game/agents, world/projects/racks
 */
export const RACK: StructureDef = {
  id: "rack", name: "AI rack", footprint: { w: 1, h: 1 }, render: { kind: "custom", rendererId: "project" },
};

/**
 * A PUMP HOUSE: on the water's edge, it pushes water up the pipe that meets
 * it — `PUMP_HEAD` higher than the water stands — for money a second while it
 * runs. Sold once the Data Centre stands. @see runMains, game/cooling
 */
export const PUMP: StructureDef = {
  id: "pump", name: "Pump house", footprint: { w: 1, h: 1 }, render: { kind: "custom", rendererId: "project" },
  placement: { waterside: true, noFrontage: true },
};

/**
 * WINTER: a BOILER HOUSE, warming what stands near it while it freezes, for money a second; a GRITTING DEPOT,
 * whose lorries keep the roads round it clear of snow. @see world/winter
 */
export const WINTER_DEFS: readonly StructureDef[] = [
  { id: "boiler", name: "Boiler house", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
  { id: "depot", name: "Gritting depot", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
];

/**
 * THE AI'S OWN BUILDINGS: never for sale, put up by the company's AI for
 * itself as it takes the town over. @see world/ai/planner
 *  - a NODE, a house it took: agents and no people;
 *  - a GPU FARM: twice a rack's agents;
 *  - a COMPUTE SPIRE: every agent's boost the more;
 *  - a DRONE HANGAR: its drones work faster;
 *  - THE MONOLITH: one a map, where the Ascension looks;
 *  - THE LATTICE: the last thing it builds; the meter holds at 95% till it is charged. @see world/ai/lattice
 */
export const AI_BUILDINGS: readonly StructureDef[] = [
  { id: "ai-node", name: "AI node", footprint: { w: 1, h: 1 }, render: { kind: "custom", rendererId: "project" }, ports: INLETS(0) },
  { id: "gpu-farm", name: "GPU farm", footprint: { w: 2, h: 1 }, render: { kind: "custom", rendererId: "project" }, ports: INLETS(0) },
  { id: "compute-spire", name: "Compute spire", footprint: { w: 1, h: 1 }, render: { kind: "custom", rendererId: "project" }, ports: INLETS(0) },
  { id: "drone-hangar", name: "Drone hangar", footprint: { w: 2, h: 2 }, render: { kind: "custom", rendererId: "project" } },
  { id: "monolith", name: "The Monolith", footprint: { w: 1, h: 1 }, render: { kind: "custom", rendererId: "project" } },
  { id: "lattice", name: "The Lattice", footprint: { w: 3, h: 3 }, render: { kind: "custom", rendererId: "project" }, ports: INLETS(1) },
];
/** THE LAST LATTICE, RUINED: what stands of the last generation's at the next founding. Nothing runs in it. */
export const LATTICE_RUIN: StructureDef = {
  id: "lattice-ruin", name: "Ruined Lattice", footprint: { w: 3, h: 3 }, render: { kind: "custom", rendererId: "project" },
  // It stands in a field: no road to it. On dry ground.
  placement: { noFrontage: true, dry: true },
};
export const isAiBuilding = (defId: string) => AI_BUILDINGS.some((d) => d.id === defId);

const DEFS = new Map<string, StructureDef>(
  [...kitDefs(), ...SEAPORTS, ...PROJECT_BUILDINGS, ...OFFICES, ...SERVICES, ...PROCESSOR_DEFS, LEVEE, FARM_DEF, LAB, DERELICT, RACK, PUMP, ...WINTER_DEFS, ...AI_BUILDINGS, LATTICE_RUIN].map((d) => [d.id, d]),
);

export const structureDef = (id: string): StructureDef | null => DEFS.get(id) ?? null;

/**
 * Add or replace a definition.
 *
 * A placed structure records its def by ID, and the renderer resolves that ID
 * through here — so a definition that exists only as an object nothing can look
 * up is placeable but not drawable. Content that does not come from the kit
 * file registers itself through this.
 */
export function registerStructureDef(def: StructureDef): void {
  DEFS.set(def.id, def);
}

export const allStructureDefs = (): StructureDef[] => [...DEFS.values()];

/** Placement rules with the defaults filled in, so callers never re-state them. */
export function placementOf(def: StructureDef): Required<Omit<Placement, "nearRiver">> & Pick<Placement, "nearRiver"> {
  return {
    allowOnPaved: def.placement?.allowOnPaved ?? false,
    autoFlatten: def.placement?.autoFlatten ?? true,
    riverside: def.placement?.riverside ?? false,
    nearRiver: def.placement?.nearRiver,
    noFrontage: def.placement?.noFrontage ?? false,
    waterside: def.placement?.waterside ?? false,
    dry: def.placement?.dry ?? false,
  };
}

