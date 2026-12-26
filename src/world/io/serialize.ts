/**
 * World v2 — map file format.
 *
 * Layers travel as base64 typed arrays rather than JSON number arrays: a 64²
 * map is 4,096 cells per layer, which as JSON is tens of kilobytes of decimal
 * text and slow to parse. Structures stay readable JSON, because they are few
 * and worth eyeballing in a diff.
 *
 * ONE FORMAT, TWO ENCODINGS OF A LAYER. A file for JSON has its layers as
 * base64; the autosave's, kept in IndexedDB, has them as the typed arrays
 * themselves, which a structured clone copies whole — base64 of a thousand
 * tiles square was a fifth of a second a save. Every layer reads either way.
 * @see serializeWorldBinary
 *
 * The material PALETTE ships with the file. Without it, re-ordering the
 * palette in code would silently repaint every saved map — the indices would
 * still be valid but would mean something else.
 */
import { saveFleet, type Fleet, type SavedBoat } from "../boats/fleet";
import { facePorts } from "../boats/quay";
import { structureDef } from "../structures/def";
import {
  VOID, createGrid, edited, recomputeHeightRange, stampFootprint,
  type Build, type Grid, type Structure,
} from "../grid";
import { DECK_SLOT, poolSnapshot, type WaterField } from "../water/field";
import { pollutionSaved, stashPollution } from "../water/pollution";
import { restoreTanks, tankLevels } from "../slop/tanks";
import { serviceDef } from "../agents/needs";
import { startLadder, unlockedOf } from "../agents/unlocks";
import { setSuggestOpen, suggestOpen } from "../pipes/suggest";
import { mainsIceSaved, pipesToMains, stashMainsIce } from "../water/mains";
import { awayTemps, iceSaved, iceYear, stashIce } from "../water/ice";
import { sewerIceSaved, stashSewerIce } from "../sewers/flow";
import { vegAll } from "../vegetation/fields";
import { dairySaved, stashDairy, type SavedDairy } from "../farms/oat-milk";

export const WORLD_FILE_VERSION = 1;

/** A layer as the autosave keeps it: the array itself. @see serializeWorldBinary */
export type LayerArray = Uint8Array | Int8Array | Uint16Array | Float32Array;

/** `L` is how a layer travels: base64 for JSON (the default), or the typed array itself. The comments say base64; the kinds hold for both. */
export type WorldFile<L = string> = {
  version: number;
  w: number;
  h: number;
  /** base64 Uint16Array */
  terrain: L;
  /** base64 Int8Array — signed, in half steps */
  height: L;
  /** base64 Uint16Array */
  paved: L;
  /**
   * base64 Uint16Array of fluid material indices.
   *
   * OPTIONAL on read, like `ramp`: a file written before pools existed is a
   * valid dry map. Indices, not ids — the material list is append-only for
   * exactly this reason, and re-ordering it would repaint every saved map.
   */
  fluid?: L;
  /**
   * Standing water, in half steps per cell. OPTIONAL on read.
   *
   * Absent means a file written before maps could hold water at all, which
   * is every file written before this: they open dry, which is what they
   * were. Same treatment as `ramp` and for the same reason — a version bump
   * refuses to open a map over a layer whose absence has an obvious answer.
   */
  pool?: L;
  /** The water as it normally stands, where `pool` was saved in a flood or a drought. @see Grid.poolRest */
  poolRest?: L;
  /**
   * Standing water ON THE DECKS, in half steps per cell. @see Grid.deckPool
   *
   * OPTIONAL on read, like `pool`: a file written before this has no deck
   * water in it, which is what it was written without, and opens with dry
   * spans — the same as it always did.
   */
  deckPool?: L;
  /**
   * base64 Uint8Array of {@link import("../grid").RAMP} directions.
   *
   * OPTIONAL on read rather than a version bump: a file written before ramps
   * existed is still a valid flat map, and rejecting it would buy nothing. It
   * is always written.
   */
  ramp?: L;
  /**
   * base64 Int8Array of spring and drain rates.
   *
   * OPTIONAL on read, like `ramp`: a file written before springs existed has
   * none, and none is what `createGrid` already gives.
   */
  source?: L;
  /**
   * base64 Int8Array of the levels the map's rim is fed at. @see Grid.inflow
   *
   * OPTIONAL on read, like `source`, and for a sharper version of the reason:
   * a map written before off-map inflows existed has none, and none is what a
   * fresh grid gives. It is WRITTEN unconditionally though, because a river
   * fed over the boundary that came back without its inflow would open as a
   * full channel and then quietly drain — the water is saved by `pool`, so the
   * map would look right for as long as it took to empty.
   */
  inflow?: L;
  /**
   * base64 Uint8Array of deck flags, and Int8Array of their levels.
   *
   * OPTIONAL on read like the rest: a map written before anything could be
   * built over anything else has no decks, and none is what `createGrid`
   * gives. @see Grid.deck
   */
  deck?: L;
  deckZ?: L;
  /**
   * THE OLD PIPES, read and never written: base64 Uint8Array of facings, 0
   * where there was none, in a file from before water mains. Made mains on
   * load. Their levels (`pipeZ`) are not read at all. @see pipesToMains
   */
  pipe?: L;
  /** base64 Uint8Arrays of the WATER MAINS: the sides each joins, and its end fittings. Optional: older maps have none. */
  main?: L;
  mainEnd?: L;
  /** base64 Uint8Arrays of the SEWERS underground: the sides each joins, and what it has at the surface. Optional: older maps have none. */
  sewer?: L;
  sewerFit?: L;
  /**
   * WHAT GROWS: base64 of the vegetation fields' cover and trees, a byte a cell (`cover | density << 4`, or
   * `<< 3` in a file without `vegPack`, from before there were more than eight covers); their
   * age, health and wear each only where any cell is not mature, healthy, untrodden; and the calendar's year they
   * were last brought to. Optional: a map from before them has its fields taken from its ground on first reading.
   * @see vegetation/fields
   */
  veg?: L;
  vegPack?: 2;
  vegAge?: L;
  vegHealth?: L;
  vegWear?: L;
  vegT?: number;
  /**
   * Placed structures, as readable JSON — they are few, and worth eyeballing
   * in a diff.
   *
   * The `structureAt` layer is NOT saved: it is rebuilt by stamping each
   * record's footprint on load. That keeps 16KB of Int32 per 64² map out of
   * the file, and means the layer cannot disagree with the records it indexes,
   * which is the failure a second copy would eventually produce.
   *
   * OPTIONAL on read, like `ramp`: a file written before structures existed is
   * a valid map with none.
   */
  structures?: Structure[];
  /** The next building's number: kept, so that one pulled down is not taken up by another. @see Grid.nextStructureId */
  nextStructureId?: number;
  /** @see Grid.founded */
  founded?: boolean;
  /** Roads ordered and not yet all open. OPTIONAL on read: a file from before roads took time has none. @see roads/jobs */
  roadJobs?: import("../roads/jobs").RoadJob[];
  /** Lines being laid. Absent in a map with none, and in one saved before there were any. @see lines/jobs */
  lineJobs?: import("../lines/jobs").LineJob[];
  razeJobs?: import("../lines/jobs").RazeJob[];
  /**
   * The boats on the water, where they are and which way they face. OPTIONAL,
   * like `structures`: a file from before boats has none, and an unreadable
   * record is skipped rather than refusing the map. @see SavedBoat
   */
  boats?: SavedBoat[];
  /**
   * SLOP IN THE WATER, a tile at a time, base64 Float32Array, and what each
   * vibe workplace's tank holds. OPTIONAL, like `boats`: a file without them
   * opens with clean water and empty tanks, as it was saved. Only written
   * when there is any. @see world/water/pollution, world/slop/tanks
   */
  pollution?: L;
  slopTanks?: { id: number; level: number }[];
  /**
   * ICE: on the water a tile at a time (base64 Float32Array, the mean of its columns), in the mains and in the
   * sewers by the tile of each pipe that has any, and the year by the calendar it was saved in — a map opened
   * later has its ice taken through the time between. OPTIONAL; only written when there is any. @see world/water/ice
   * The mains' is kept by the JOINT between two tiles (`mainIce`), so one run's is not taken for another's
   * where they meet; `pipeIce` is the same by tile, as files had it before, read and no longer written.
   * @see mainsIceSaved
   */
  ice?: L;
  mainIce?: [number, number][];
  pipeIce?: [number, number][];
  sewerIce?: [number, number][];
  iceYear?: number;
  /** OAT MILK in the farms' silos and the cafés. OPTIONAL; only written when there is any. @see world/farms/oat-milk */
  dairy?: SavedDairy;
  /**
   * THE SERVICES THE TOWN HAS UNLOCKED, by id. OPTIONAL: a file from before
   * the ladder catches up to its headcount on its first step. @see stepLadder
   */
  services?: string[];
  /** Which kinds of suggested route are open on this map. @see pipes/suggest */
  pipeHelp?: { water?: boolean; sewer?: boolean };
  /** Index → material id. Index 0 is VOID. Saved so indices keep their meaning. */
  palette: { terrain: (string | null)[]; paved: (string | null)[] };
};

// ── base64 <-> typed arrays ────────────────────────────────────────────────
// Chunked so a large map cannot blow the argument limit of String.fromCharCode.

function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** How a save's layers are written: as base64, or as copies of the arrays. */
type Encoder<L> = (a: LayerArray) => L;
const asBase64: Encoder<string> = (a) => bytesToB64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
// A COPY, not the grid's own array: the file is what the map WAS when saved, and is written a moment later.
const asArray: Encoder<LayerArray> = (a) => a.slice();

/** Whether any cell of a layer is not `rest`. A plain loop: `some` with a callback was ten milliseconds a layer on a thousand tiles square. */
function anyBut(a: Uint8Array, rest = 0): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== rest) return true;
  return false;
}

/** A layer as read: either encoding. */
type Layer = string | ArrayBufferView;
const isLayer = (v: unknown): v is Layer => typeof v === "string" || ArrayBuffer.isView(v);

/** A layer's bytes, whichever way it was written. Always at the start of a buffer of its own or a whole one, so wider views line up. */
function layerBytes(v: Layer): Uint8Array {
  if (typeof v === "string") return b64ToBytes(v);
  // (A view part-way into a buffer may not be aligned for 16 or 32 bits: copied out.)
  return v.byteOffset === 0 ? new Uint8Array(v.buffer, 0, v.byteLength) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
}

function decodeF32(v: Layer, expected: number): Float32Array {
  const bytes = layerBytes(v);
  const out = new Float32Array(expected);
  // copy rather than alias, as `decodeU16`; and nothing that is not a mass
  out.set(new Float32Array(bytes.slice(0, Math.min(expected * 4, bytes.byteLength & ~3)).buffer));
  for (let i = 0; i < expected; i++) if (!(out[i] > 0) || !Number.isFinite(out[i])) out[i] = 0;
  return out;
}

function decodeU8(v: Layer, expected: number): Uint8Array {
  const bytes = layerBytes(v);
  const out = new Uint8Array(expected);
  out.set(bytes.subarray(0, Math.min(expected, bytes.length)));
  return out;
}

function decodeU16(v: Layer, expected: number): Uint16Array {
  const bytes = layerBytes(v);
  const out = new Uint16Array(expected);
  // copy rather than alias: the decoded buffer may not be correctly aligned
  out.set(new Uint16Array(bytes.buffer, bytes.byteOffset, Math.min(expected, bytes.byteLength >> 1)));
  return out;
}

function decodeI8(v: Layer, expected: number): Int8Array {
  const bytes = layerBytes(v);
  const out = new Int8Array(expected);
  out.set(new Int8Array(bytes.buffer, bytes.byteOffset, Math.min(expected, bytes.byteLength)));
  return out;
}

// ── save / load ────────────────────────────────────────────────────────────

/**
 * `water` is the LIVE field, and giving it is what makes a save keep the water
 * that is on the map rather than the water the map was authored with.
 *
 * Pouring is not an edit: it puts water into the running WORLD rather than
 * into the grid, which is why it is not undoable and why the grid knows
 * nothing about it — so a file written from the grid alone comes back as the
 * empty basin the map started as, however long you spent filling it. Handed
 * the field, the file's `pool` layer is the water where it has actually got
 * to. See `poolSnapshot`, which also says what a snapshot cannot carry.
 *
 * Optional, because plenty of callers have a grid and no world running: a test
 * building a map, a fixture written out. Those get the authored layer, which
 * is the right answer for them.
 */
/** The vegetation fields as the file has them: every cell read first, so none is saved never taken from its ground. */
function vegSaved<L>(grid: Grid, palette: readonly (string | null)[], enc: Encoder<L>): Pick<WorldFile<L>, "veg" | "vegPack" | "vegAge" | "vegHealth" | "vegWear" | "vegT"> {
  // (Without the names of the ground there is nothing to take them from, and the live map's fields are not to be
  // taken from nothing: a copy made only to be read back, as the masterplan's town model is. @see town-model)
  if (!palette.length) return {};
  vegAll(grid, palette);
  const n = grid.w * grid.h, V = grid.veg, packed = new Uint8Array(n);
  for (let i = 0; i < n; i++) packed[i] = V.cover[i] | (V.density[i] << 4);
  return {
    veg: enc(packed),
    vegPack: 2,
    ...(anyBut(V.age, 255) ? { vegAge: enc(V.age) } : {}),
    ...(anyBut(V.health, 255) ? { vegHealth: enc(V.health) } : {}),
    ...(anyBut(V.wear) ? { vegWear: enc(V.wear) } : {}),
    ...(V.t >= 0 ? { vegT: V.t } : {}),
  };
}

/** A map's ice as its file keeps it: nothing where there is none. @see WorldFile.ice */
function iceOf<L>(grid: Grid, water: WaterField | null | undefined, enc: Encoder<L>) {
  const ice = water ? iceSaved(water) : null, pipes = mainsIceSaved(grid), sewers = sewerIceSaved(grid);
  if (!ice && !pipes.length && !sewers.length) return {};
  return { ...(ice ? { ice: enc(ice) } : {}), ...(pipes.length ? { mainIce: pipes } : {}), ...(sewers.length ? { sewerIce: sewers } : {}), iceYear: iceYear() };
}

export function serializeWorld(
  grid: Grid,
  palette: { terrain: readonly (string | null)[]; paved: readonly (string | null)[] },
  water?: WaterField,
  fleet?: Fleet,
): WorldFile {
  return fileOf(grid, palette, water, fleet, asBase64);
}

/**
 * The same file with its layers as typed arrays: for a store that keeps them as
 * they are (IndexedDB), never for JSON. Copies, so the file does not change
 * under whoever holds it. @see world-save
 */
export function serializeWorldBinary(
  grid: Grid,
  palette: { terrain: readonly (string | null)[]; paved: readonly (string | null)[] },
  water?: WaterField,
  fleet?: Fleet,
): WorldFile<LayerArray> {
  return fileOf(grid, palette, water, fleet, asArray);
}

function fileOf<L>(
  grid: Grid,
  palette: { terrain: readonly (string | null)[]; paved: readonly (string | null)[] },
  water: WaterField | undefined,
  fleet: Fleet | undefined,
  enc: Encoder<L>,
): WorldFile<L> {
  return {
    version: WORLD_FILE_VERSION,
    w: grid.w,
    h: grid.h,
    terrain: enc(grid.terrain),
    height: enc(grid.height),
    paved: enc(grid.paved),
    fluid: enc(grid.fluid),
    pool: enc(water ? poolSnapshot(water, grid) : grid.pool),
    ...(grid.poolRest ? { poolRest: enc(grid.poolRest) } : water?.unsettled ? { poolRest: enc(grid.pool) } : {}),
    deckPool: enc(water ? poolSnapshot(water, grid, DECK_SLOT) : grid.deckPool),
    source: enc(grid.source),
    deck: enc(grid.deck),
    deckZ: enc(grid.deckZ),
    inflow: enc(grid.inflow),
    // Only where there is a main: most maps have none, and two empty layers are 11KB of nothing.
    ...(anyBut(grid.main) || anyBut(grid.mainEnd) ? { main: enc(grid.main), mainEnd: enc(grid.mainEnd) } : {}),
    // Likewise the sewers under the ground.
    ...(anyBut(grid.sewer) || anyBut(grid.sewerFit) ? { sewer: enc(grid.sewer), sewerFit: enc(grid.sewerFit) } : {}),
    ramp: enc(grid.ramp),
    ...vegSaved(grid, palette.terrain, enc),
    structures: [...grid.structures.values()],
    nextStructureId: grid.nextStructureId,
    ...(grid.founded ? { founded: true } : {}),
    // Roads ordered and still being built. @see roads/jobs
    ...(grid.roadJobs.length ? { roadJobs: grid.roadJobs } : {}),
    ...(grid.lineJobs.length ? { lineJobs: grid.lineJobs } : {}),
    ...(grid.razeJobs.length ? { razeJobs: grid.razeJobs } : {}),
    // The boats as they stand, when there is a running world to ask.
    ...(fleet ? { boats: saveFleet(fleet) } : {}),
    ...(water && pollutionSaved(water) ? { pollution: enc(pollutionSaved(water)!) } : {}),
    ...(tankLevels(grid).length ? { slopTanks: tankLevels(grid) } : {}),
    ...iceOf(grid, water, enc),
    ...((milk) => (milk ? { dairy: milk } : {}))(dairySaved(grid)),
    ...(unlockedOf(grid) ? { services: unlockedOf(grid) } : {}),
    // Which kinds of pipe the player has laid by hand and seen work: what opens their suggestions.
    ...(suggestOpen(grid).water || suggestOpen(grid).sewer ? { pipeHelp: suggestOpen(grid) } : {}),
    palette: { terrain: [...palette.terrain], paved: [...palette.paved] },
  };
}

/** One saved boat, or null if it is not one — inside the map, finite. */
function readBoat(raw: unknown, w: number, h: number): SavedBoat | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Partial<SavedBoat>;
  if (![b.x, b.y, b.heading].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  if (b.x! < -0.5 || b.y! < -0.5 || b.x! > w - 0.5 || b.y! > h - 0.5) return null;
  const motor = typeof b.motor === "number" && Number.isFinite(b.motor) && b.motor > 0 ? b.motor : 0;
  const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
  const route = Array.isArray(b.route) ? b.route.filter(whole) : [], berth = route.length && whole(b.berth) ? b.berth : undefined;
  const left = berth !== undefined && typeof b.dockLeft === "number" && Number.isFinite(b.dockLeft) && b.dockLeft > 0 ? b.dockLeft : 0;
  return {
    x: b.x!, y: b.y!, heading: b.heading!, ...(motor ? { motor } : {}), ...(b.cls === 1 || b.cls === 2 ? { cls: b.cls } : {}),
    ...(route.length ? { route } : {}), ...(berth !== undefined ? { berth } : {}), ...(left ? { dockLeft: left } : {}),
    ...(typeof b.fit === "string" ? { fit: b.fit } : {}), ...(b.vip === true ? { vip: true } : {}), ...(b.convoy === true ? { convoy: true } : {}), ...(b.ai === true ? { ai: true } : {}),
  };
}

export class WorldFileError extends Error {}

/**
 * One structure record, or null if it is not one.
 *
 * Skipped rather than thrown on: a map that has grown one unreadable record is
 * still a map, and refusing to open it loses everything else in the file.
 */
function readStructure(raw: unknown): Structure | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<Structure>;
  const nums = [s.id, s.x, s.y, s.w, s.h];
  if (typeof s.def !== "string" || !nums.every((v) => Number.isInteger(v))) return null;
  // THE SLOP PIT is gone: slop goes into tanks and sewers now. @see world/slop/tanks
  if (s.def === "slop-pit") return null;
  // NOR THE TOWN HALL'S SITE: services open by themselves now; one finished stands. @see world/agents/town-services
  if (s.def === "townhall" && s.build) return null;
  if ((s.w as number) <= 0 || (s.h as number) <= 0 || (s.id as number) < 0) return null;
  // A HOUSE'S LOT is never a site now: one saved half set out stands finished. @see projects/contracts
  const build = s.def.startsWith("kit:") ? null : readBuild(s.build);
  const residents = Number.isInteger(s.residents) && s.residents! >= 0 ? s.residents : undefined;
  const grown = Number.isInteger(s.grown) && s.grown! > 0 ? s.grown : undefined;
  const shop = typeof s.shop === "string" && serviceDef(s.shop)?.shop ? s.shop : undefined;
  const fit = Array.isArray(s.fit) && s.fit.every((f) => typeof f === "string") ? s.fit.slice(0, 8) : undefined;
  const biggest = s.biggest === 1 || s.biggest === 2 ? s.biggest : undefined;
  const facing = s.facing === "N" || s.facing === "E" || s.facing === "S" || s.facing === "W" ? s.facing : undefined;
  return {
    id: s.id!, def: s.def, x: s.x!, y: s.y!, w: s.w!, h: s.h!,
    ...(build ? { build } : {}), ...(residents !== undefined ? { residents } : {}),
    ...(grown !== undefined ? { grown } : {}), ...(shop ? { shop } : {}), ...(facing ? { facing } : {}), ...(fit ? { fit } : {}), ...(biggest ? { biggest } : {}),
  };
}

/** A building still going up, or null — a site that will not read stands finished. */
function readBuild(raw: unknown): Build | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Partial<Build>;
  const nums = [b.done, b.need, b.delivered, b.deliveries, b.cost, b.updatedAt];
  if (!nums.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  if (b.need! <= 0 || b.deliveries! <= 0) return null;
  const priority = [0, 1, 2, 3].includes(b.priority as number) ? (b.priority as Build["priority"]) : 2;
  // ITS DRONE is kept, in the air or landed, and with it no machines to come by road; a crew's machines are not: they are sent afresh. @see build-drones
  const drone = readDrone(b.drone);
  // WHAT A LANDMARK'S TIER RISES FROM. @see Build.from
  const f = b.from, from = f && typeof f === "object" && typeof f.def === "string" && [f.x, f.y, f.w, f.h].every(Number.isInteger) && f.w > 0 && f.h > 0
    ? { def: f.def, x: f.x, y: f.y, w: f.w, h: f.h, ...(f.facing === "N" || f.facing === "E" || f.facing === "S" || f.facing === "W" ? { facing: f.facing } : {}) } : null;
  return {
    done: Math.max(0, b.done!), need: b.need!, delivered: Math.max(0, Math.min(b.deliveries!, b.delivered!)),
    deliveries: b.deliveries!, cost: Math.max(0, b.cost!), priority, updatedAt: b.updatedAt!,
    ...(drone ? { drone, plant: false as const } : {}), ...(from ? { from } : {}),
  };
}

/** A site's build drone, or undefined if it will not read — the site is then built by crews. */
function readDrone(raw: unknown): Build["drone"] {
  if (!raw || typeof raw !== "object") return undefined;
  const d = raw as Partial<NonNullable<Build["drone"]>>;
  const nums = [d.from?.x, d.from?.y, d.to?.x, d.to?.y, d.t, d.fly];
  if (!nums.every((v) => typeof v === "number" && Number.isFinite(v)) || d.t! < 0 || d.fly! < 0) return undefined;
  return { from: { x: d.from!.x, y: d.from!.y }, to: { x: d.to!.x, y: d.to!.y }, t: Math.min(d.t!, d.fly!), fly: d.fly! };
}

/**
 * Rebuild a grid from a file.
 *
 * Deliberately strict about shape but forgiving about content: an unknown
 * material index is left as-is (the renderer already skips a material with no
 * frame), so a file saved against a longer palette degrades to holes rather
 * than refusing to open.
 */
export function deserializeWorld(
  file: unknown,
): { grid: Grid; palette: WorldFile["palette"]; boats: SavedBoat[] } {
  if (!file || typeof file !== "object") throw new WorldFileError("not an object");
  const f = file as Partial<WorldFile<Layer>>;
  if (f.version !== WORLD_FILE_VERSION) {
    throw new WorldFileError(`unsupported version ${String(f.version)}`);
  }
  const { w, h } = f;
  if (!Number.isInteger(w) || !Number.isInteger(h) || (w as number) <= 0 || (h as number) <= 0) {
    throw new WorldFileError(`bad size ${String(w)}×${String(h)}`);
  }
  if (!isLayer(f.terrain) || !isLayer(f.height) || !isLayer(f.paved)) {
    throw new WorldFileError("missing layer data");
  }
  const n = (w as number) * (h as number);
  const grid = createGrid(w as number, h as number);
  grid.terrain.set(decodeU16(f.terrain, n));
  grid.height.set(decodeI8(f.height, n));
  grid.paved.set(decodeU16(f.paved, n));
  // absent means a pre-ramp file: every cell level, which createGrid already gives
  if (isLayer(f.ramp)) grid.ramp.set(decodeU8(f.ramp, n));
  if (isLayer(f.fluid)) grid.fluid.set(decodeU16(f.fluid, n));
  if (isLayer(f.pool)) grid.pool.set(decodeU8(f.pool, n));
  if (isLayer(f.poolRest)) grid.poolRest = decodeU8(f.poolRest, n);
  if (isLayer(f.deckPool)) grid.deckPool.set(decodeU8(f.deckPool, n));
  if (isLayer(f.source)) grid.source.set(decodeI8(f.source, n));
  if (isLayer(f.deck)) grid.deck.set(decodeU8(f.deck, n));
  if (isLayer(f.deckZ)) grid.deckZ.set(decodeI8(f.deckZ, n));
  if (isLayer(f.inflow)) grid.inflow.set(decodeI8(f.inflow, n));
  if (isLayer(f.main)) grid.main.set(decodeU8(f.main, n));
  if (isLayer(f.mainEnd)) grid.mainEnd.set(decodeU8(f.mainEnd, n));
  if (isLayer(f.sewer)) grid.sewer.set(decodeU8(f.sewer, n));
  if (isLayer(f.sewerFit)) grid.sewerFit.set(decodeU8(f.sewerFit, n));
  if (isLayer(f.veg)) {
    const packed = decodeU8(f.veg, n), V = grid.veg;
    const bits = f.vegPack === 2 ? 4 : 3;
    for (let i = 0; i < n; i++) { V.cover[i] = packed[i] & ((1 << bits) - 1); V.density[i] = packed[i] >> bits; }
    V.age.fill(255); V.health.fill(255); V.wear.fill(0);
    if (isLayer(f.vegAge)) V.age.set(decodeU8(f.vegAge, n));
    if (isLayer(f.vegHealth)) V.health.set(decodeU8(f.vegHealth, n));
    if (isLayer(f.vegWear)) V.wear.set(decodeU8(f.vegWear, n));
    // (Read from this ground: not to be taken from it again.)
    V.seen.set(grid.terrain);
    V.t = typeof f.vegT === "number" ? f.vegT : -1;
  }
  grid.structureAt.fill(-1);
  if (Array.isArray(f.razeJobs)) grid.razeJobs = f.razeJobs.map((j) => ({ ...j }));
  if (Array.isArray(f.lineJobs)) { grid.lineJobs = f.lineJobs.map(({ gangs: _g, ...j }) => ({ ...withoutLegacyPlant(j), cells: j.cells.map((c) => ({ ...c })), coming: [...(j.coming ?? [])], ...(j.tc ? { tc: [...j.tc] } : {}) })); grid.nextLineJob = Math.max(1, ...grid.lineJobs.map((j) => j.id + 1)); }
  // (A demolition's number is out of the same count as a line's: the next one ordered takes neither's. @see RazeJob)
  for (const j of grid.razeJobs) grid.nextLineJob = Math.max(grid.nextLineJob, j.id + 1);
  if (Array.isArray(f.roadJobs)) { grid.roadJobs = f.roadJobs.map(({ gangs: _g, ...j }) => ({ ...withoutLegacyPlant(j), cells: j.cells.map((c) => ({ ...c })), levelled: j.levelled.map((l) => ({ ...l })), lengths: [...j.lengths], ...(j.work ? { work: [...j.work] } : {}) })); for (const j of grid.roadJobs) grid.nextRoadJob = Math.max(grid.nextRoadJob, j.id + 1); }
  for (const raw of Array.isArray(f.structures) ? f.structures : []) {
    const s = readStructure(raw);
    if (!s) continue;
    grid.structures.set(s.id, s);
    stampFootprint(grid, s);
    if (s.id >= grid.nextStructureId) grid.nextStructureId = s.id + 1;
  }
  if (typeof f.nextStructureId === "number" && Number.isSafeInteger(f.nextStructureId)) grid.nextStructureId = Math.max(grid.nextStructureId, f.nextStructureId);
  if (f.founded) grid.founded = true;
  // A MAP FROM BEFORE MAINS has the old pipes in it: made mains here, once, and not kept. @see pipesToMains
  if (isLayer(f.pipe)) pipesToMains(grid, decodeU8(f.pipe, n));
  // A SEAPORT FROM BEFORE PORTS FACED THE WATER is given the side its water is on. @see facePorts
  facePorts(grid, (s) => !!structureDef(s.def)?.port);
  recomputeHeightRange(grid);
  // A LOADED MAP IS AN EDIT, and the bulkiest one there is. The layers go in
  // by `set` rather than through any setter, so nothing else says so. @see edited
  edited(grid);
  const palette = {
    terrain: f.palette?.terrain ?? [null],
    paved: f.palette?.paved ?? [null],
  };
  if (palette.terrain[0] !== null || palette.paved[0] !== null) {
    // index 0 must stay VOID or every material shifts by one
    palette.terrain[0] = null;
    palette.paved[0] = null;
  }
  void VOID;
  const boats: SavedBoat[] = [];
  for (const raw of Array.isArray(f.boats) ? f.boats : []) {
    const b = readBoat(raw, w as number, h as number);
    if (b) boats.push(b);
  }
  if (isLayer(f.pollution)) stashPollution(grid, decodeF32(f.pollution, n));
  {
    const year = typeof f.iceYear === "number" && Number.isFinite(f.iceYear) ? f.iceYear : iceYear();
    const pairs = (v: unknown, keys = n) => (Array.isArray(v) ? v.filter((p): p is [number, number] => Array.isArray(p) && Number.isInteger(p[0]) && p[0] >= 0 && p[0] < keys && typeof p[1] === "number" && p[1] > 0 && p[1] <= 1) : []);
    if (isLayer(f.ice)) stashIce(grid, decodeF32(f.ice, n), year);
    // The mains' by joint, two to a tile; by tile in a file from before that.
    const joints = pairs(f.mainIce, 2 * n), mains = joints.length ? joints : pairs(f.pipeIce), sewers = pairs(f.sewerIce);
    if (mains.length || sewers.length) {
      const { temps, dt } = awayTemps(year);
      if (mains.length) stashMainsIce(grid, mains, temps, dt, !joints.length);
      if (sewers.length) stashSewerIce(grid, sewers, temps, dt);
    }
  }
  if (Array.isArray(f.slopTanks)) {
    restoreTanks(grid, f.slopTanks.filter((t): t is { id: number; level: number } =>
      !!t && Number.isInteger(t.id) && typeof t.level === "number" && Number.isFinite(t.level) && t.level > 0 && grid.structures.has(t.id)));
  }
  if (f.dairy && typeof f.dairy === "object") stashDairy(grid, f.dairy);
  if (Array.isArray(f.services)) startLadder(grid, f.services.filter((s): s is string => typeof s === "string"));
  if (f.pipeHelp && typeof f.pipeHelp === "object") setSuggestOpen(grid, { water: f.pipeHelp.water === true, sewer: f.pipeHelp.sewer === true });
  return { grid, palette, boats };
}

export const toJSON = (f: WorldFile) => JSON.stringify(f);
export const fromJSON = (s: string) => deserializeWorld(JSON.parse(s));

/** A job as saved before its machines were its crews': the one set of machines, and the job it waited on, dropped — its crews are sent afresh. */
function withoutLegacyPlant<T extends object>(j: T): T {
  const { plant: _p, after: _a, handed: _h, ...rest } = j as T & { plant?: unknown; after?: unknown; handed?: unknown };
  return rest as T;
}
