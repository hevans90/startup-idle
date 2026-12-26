/**
 * World v2 editor state.
 *
 * The SESSION is transient — tool, brush, camera, overlays, undo history. The
 * MAP is not: it autosaves (to IndexedDB) and comes back on reload, because
 * the housing a player builds gates who they can hire, and a map that vanished
 * would leave a save file holding employees with nowhere to live.
 * @see startAutosave, loadSaved
 */
import { contractBuild } from "../world/projects/contracts";
import { aiActing, aiDistrict, aiHoldsRoads, inDistrict } from "../world/ai/district";
import { report } from "./comms.store";
import { onAiSite, playerShare } from "../world/ai/arc-rules";
import { repayWallet, spendWallet } from "../world/ai/wallet";
import { stageNow } from "./ai-singularity.store";
import { useSessionStore } from "./session.store";
import { keystone } from "../game/machine";
import Decimal from "break_infinity.js";
import {
  addBoat, createFleet, removeBoatNear, restoreFleet, type Fleet, type SavedBoat,
} from "../world/boats/fleet";
import { mapRiver, tileDepthOf } from "../world/boats/river";
import { createTraffic, type Traffic } from "../world/boats/traffic";
import { createExports, type Exports } from "../world/boats/exports";
import { resetTrade } from "../world/boats/trade";
import { createTown, type Town } from "../world/agents/town";
import { createArrivals, settleHousing, type Arrivals } from "../world/agents/arrivals";
import { createEvolution, serviceOf, type Evolution } from "../world/agents/services";
import { createTownServices, giftShop, type TownServices } from "../world/agents/town-services";
import { closuresOn } from "../world/events/closures";
import { farmsOn } from "../world/farms/ledger";
import type { ServiceId } from "../world/agents/needs";
import { ladderOf, startLadder } from "../world/agents/unlocks";
import { keptAs, type GameEvent } from "../world/events/events";
import { OFFER_MS } from "../world/events/defs/offer";
import { setOfferReader } from "../game/offer-reader";
import { aiDriving } from "../hooks/use-ai-driving";
import { housedBy } from "../game/housing";
import { useGeneratorStore } from "./generators.store";
import { SEWER_FROM, SLOP_FROM } from "../game/slop";
import { useMoneyStore } from "./money.store";
import { incomeNow } from "../world/projects/economy";
import { builtProjects, createWorks, nearestSpot, projectUnderWay, ruledOut, siteOf, startSiteCommand, startUpgradeCommand, stepDownCommand, upgradeFrom, type Works } from "../world/projects/works";
import { PROJECTS, alreadyEarned, featureGateOpen, projectDef, tierBelow, type FeatureId, type Priority, type ProjectId } from "../game/projects";
import { Viewport } from "pixi-viewport";
import { create } from "zustand";

import { waterMetaSaw } from "../world/debug/water-meta";
import { pointerSaw, type PointerAt } from "../world/debug/pointer-at";
import { terrainName } from "../world/terrain-names";
import { MAIN_AI, MAIN_BORE, MAIN_END, MAIN_SEWER, SEWER_BORE, SEWER_FIT, SEWER_GRATE, createGrid, edited, fillTerrain, idx, inBounds, type Build, type Grid, structureAt, structureOf } from "../world/grid";
import type { Cell } from "../world/iso";
import { derivedRamp, type SurfaceReader } from "../world/roads/ramp-derive";
import { gradeStroke } from "../world/roads/grade";
import { LEVEE, structureDef } from "../world/structures/def";
import { DRY } from "../world/water/materials";
import { findMains, hasMain, mainsToPorts, planMain, previewSewer } from "../world/water/mains";
import { mainStroke } from "../world/water/main-stroke";
import { mainPoint } from "../world/pipes/connect-points";
import { ORDER_IN_WAY, orderInTheWay, strokeRoute } from "../world/pipes/stroke-route";
import { strokeVerdict } from "../world/pipes/verdict";
import { DIR, NEIGHBOUR } from "../iso/dir";
import {
  OPEN_EDGE_DEFAULT, POUR_AMOUNT, SOURCE_RATE, createWaterField, depthAt, drainAt, pourAt,
  setWaterEdge, syncGround, totalVolume,
  wetTiles, type WaterField,
  detailMisfit,
} from "../world/water/field";
import { restorePollution } from "../world/water/pollution";
import { restoreIce } from "../world/water/ice";
import { derivedSlope } from "../world/edit/slope";
import { RAMP } from "../world/iso";
import { demolishCommand, placeCommand, planUpgrade, upgradeCommand, validatePlacement, type PlaceRules } from "../world/structures/place";
import { refusalText } from "../world/play/refusals";

import {
  PatchBuilder, applyCommand, canRedo, canTakeBack, canUndo, commit, createHistory, peekRedo, peekUndo,
  redo as redoCmd, redoLabel, takeBack, touchedCells, touchesNetwork, touchesSurface,
  undo as undoCmd, undoLabel, type Command, type History,
} from "../world/edit/commands";
import {
  applyEdit, componentCount, createNetwork, netIdAt, rebuild as rebuildNet,
  type Network,
} from "../world/roads/network";
import {
  isWaterTool, isHeightTool, isPipeTool, isRoadTool, isSlopeTool, isSourceTool, isStructureTool,
  strokeCells,
  strokeFootprint,
  strokeLabel,
  type BrushId, type Stroke, type ToolId,
} from "../world/edit/tools";
import { heightDirtyCells, heightWrites } from "../world/edit/height-tools";
import { liveRoadJobs, cancelRoadJobs, loadPrice, orderRoad, stepRoadJobs, takeOn, type RoadWrites } from "../world/roads/jobs";
import { lorriesOut, stepRoadLoads } from "../world/roads/job-loads";
import { stepLineCrews, stepRoadCrews } from "../world/fleet/crews";
import { placesOf, type Place } from "../world/agents/roads";
import { stepPlant } from "../world/fleet/plant";
import { bargeAway, lineLorriesOut, lineLorryFree, sendLineLoad, stepBarge, stepLineHaul } from "../world/lines/line-loads";
import { LINE_CREWS, LINE_LAYS, RAZE_PLANT, lineDone, lineFront, lineLoadPrice, newLine, razeSeconds, stepLine, type LineKind, type LineJob } from "../world/lines/jobs";
import { payForLoad } from "../world/projects/economy";
import {
  FIXTURE_IDS, FIXTURE_SIZE, applyFixture as applyFixtureTo, type FixtureId,
} from "../world/debug/fixtures";
import { clearSaved, hasSaved, saveNow, scheduleSave, suspendSaving } from "../world/io/world-save";
import { savesSettled } from "../world/io/save-store";
import { boreCost, buildCost, canAfford, dredgeCost, pipeCost, roadCost, spendForBuild, upgradeCost } from "../game/build-cost";
import { fellCost, plantCost, timberValue } from "../game/vegetation-cost";
import { groundMode } from "../world/render/ground-mode";
import { FARM, claimFields, fell, fellingOf, plant, plantable, unfell, type Felled, type Planting } from "../world/vegetation/tend";
import { dredgeCells } from "../world/boats/quay";
import { fitsTier, fitting } from "../world/boats/fittings";
import { dataCentreBuilt } from "../game/agents";
import { planNode, planStormDrain, type LateralPlan } from "../world/sewers/lay";
import { deleteSewerStretch, deleteStretch, sameStretch, sewerStretchAt, stretchAt } from "../world/pipes/stretch";
import { sewersUnderground } from "../world/sewers/convert";
import { solveSewers, hasSewer } from "../world/sewers/solve";
import { lateralStrokePlan, laysConnection, sewerPoint, sewerStrokePlan } from "../world/sewers/tool";
import { formatCurrency } from "../utils/money-utils";
import { generatePlayableMap } from "../world/gen/generate-map";
import { DEFAULT_GEN, withDefaults, type GenParams } from "../world/gen/params";
import { forgetGenParams, loadGenParams, saveGenParams } from "../world/io/gen-settings";

export type Overlays = {
  grid: boolean;
  bands: boolean;
  height: boolean;
  origin: boolean;
  /** One hue per road component — how a split network becomes visible. */
  net: boolean;
  /** Connection mask as colour, for reading the autotiler's decision. */
  mask: boolean;
  /** The lane graph: lanes, the curves through junctions, conflict zones, pavements and crossings. @see agents/lanes/graph */
  lanes: boolean;
  /**
   * See THROUGH the ground, to the pipework buried in it.
   *
   * Not a debug readout like the others — it is the only way to look at a
   * buried run at all. A pipe under a hill is drawn as a ghost of itself
   * ordinarily, which says it is there and not much else; with this on the
   * ground goes translucent and the run, and the water standing in it, are
   * drawn at full strength through the hill they are under.
   */
  xray: boolean;
  /**
   * The SIDES of the water — the vertical faces at an edge of a body.
   *
   * On by default and not really an overlay, but it lives here because it is
   * the same kind of thing: a switch for looking. A face is right at a kerb
   * or the rim of the map and contentious at a lip, where it is the water's
   * own cross-section and stands as tall as the water is deep — so being able
   * to take them away and see what is left is how that argument gets settled.
   */
  faces: boolean;
  /**
   * The cursor-tracking CELL READOUT — what is actually under the pointer.
   *
   * On by default, because it is the thing you want nine times out of ten in
   * an editor. It is here so it can be turned OFF: it follows the cursor, so
   * it covers whatever you are trying to look at, which is precisely the
   * tiles you are hovering to inspect. @see CellReadout
   */
  readout: boolean;
  /** The buildings' labels over the map, in the editor: off, for looking at the map itself. @see play/building-labels */
  labels: boolean;
};

/**
 * Terrain materials by name, index 0 reserved for VOID. Saved with the map,
 * so indices keep their meaning across saves — see io/serialize; a palette
 * from an older save is read by `terrainName`.
 */
export const INITIAL_TERRAIN_PALETTE: (string | null)[] = [
  null,
  "grass", // 1
  "dirt",  // 2
  "sand",  // 3
  // 4-6 grass under one, two and three trees: a wood is a material, not a structure. @see WOODS
  "wood1",
  "wood2",
  "wood3",
];

/**
 * The `paved` layer is a material index like `terrain`, but the ROAD TILE is
 * chosen by the autotiler from the connection mask, not by this value — so one
 * id is all a single road style needs. A second style (city pavement) would be
 * a second id pointing at a different table.
 */
export const PAVED_MATERIAL = 1;

export const GRASS = 1;
export const DIRT = 2;
export const SAND = 3;
/** Grass under one, two and three trees — thin wood to thick. */
export const WOODS = [4, 5, 6] as const;
export const VOID_MATERIAL = 0;

/**
 * WHAT DEMOLISH LIFTS, from where its drag starts: no building there, a main
 * comes up before a road — along the drag. @see endStroke
 */
export function demolishLifts(g: Grid, c: { x: number; y: number }): "pipe" | "road" | null {
  if (c.x < 0 || c.y < 0 || c.x >= g.w || c.y >= g.h || structureAt(g, c.x, c.y) >= 0) return null;
  const i = c.y * g.w + c.x;
  return hasMain(g, i) ? "pipe" : g.paved[i] !== VOID_MATERIAL ? "road" : null;
}
/** Kept in step with the generator's own default, which is where size lives. */
export const DEFAULT_SIZE = DEFAULT_GEN.size;

/**
 * History lives OUTSIDE the store: it is mutated in place (arrays pushed and
 * popped), so putting it in state would mean either cloning it on every edit
 * or storing something whose identity lies. The store mirrors its depths and
 * labels instead, which is all the UI needs.
 */
let history: History = createHistory();
const historyMeta = () => ({
  undoDepth: history.past.length,
  redoDepth: history.future.length,
  undoName: undoLabel(history),
  redoName: redoLabel(history),
  // (And the game's Undo put away the moment what was just done rules it out. @see undoLive)
  ...undoMeta(),
});
/**
 * The road graph, also OUTSIDE the store and for the same reason as `history`:
 * it is mutated in place, so holding it in state would mean cloning it on every
 * edit or storing something whose identity lies. The store mirrors the component
 * count, which is all the UI needs.
 */
let network: Network | null = null;

/**
 * The map's water, outside the store for a stronger version of the same reason.
 *
 * Depth is a float that changes every frame. Putting it in state would mean a
 * re-render per frame, and putting it in the GRID would mean the undo system
 * carrying a snapshot of a simulation. The store mirrors the wet-tile count
 * and the volume, which is all the readout needs.
 *
 * WATER EDITS ARE NOT UNDOABLE, in either direction, and this said they were.
 * A pour calls `pourAt` on the live field and patches the `fluid` LAYER; undo
 * reverses the layer — the record of what was poured where, which is what a
 * saved map needs — and does not touch the depth. Measured: a pour took the
 * volume from 26.9 to 122.9 and undo left it at 122.9; a drain took 218.9 to
 * 122.9 and undo left it at 122.9.
 *
 * Whether that should change is a question about the editor, not a bug in it,
 * and the answer is not obviously yes: undoing a pour a second later means
 * taking water out of a pool it has since spread into, so any version of it is
 * an approximation. @see stroke, where the pour is made.
 */
let water: WaterField | null = null;
/** Half steps of water a tile needs standing on it to count as water, for a main's intake. */
const WET_DEPTH = 1;
/** Whether water stands on a tile now, for a main: the map's water, or the live water where it runs. @see planMain */
export const mainWet = (g: Grid) => (x: number, y: number) =>
  g.pool[idx(g, x, y)] > 0 || (!!water && depthAt(water, x, y) > WET_DEPTH);

/** The live water field, for the renderer and the debug hook. */
export const getWater = () => water;

/**
 * THE BOATS on that water: live state like it, placed by a tool and not by an
 * edit, so not undoable — and a new map is a new harbour. @see world/boats
 */
let fleet: Fleet = createFleet();
export const getFleet = () => fleet;
/** And the boats coming down its rivers, from its seaports. @see world/boats/traffic */
let traffic: Traffic = createTraffic();
export const getTraffic = () => traffic;
/** And the cars and people on its roads. @see world/agents/town */
let town: Town = createTown();
export const getTown = () => town;
/** And the projects going up on it. @see world/projects/works */
let works: Works = createWorks();
export const getWorks = () => works;

/**
 * The cells a drag of LOTS covers, or null for a drag that is not one: the
 * build tool, a lot in hand, not a project's site, and a drag rather than a
 * click. A straight line from where it went down to where it is. @see endStroke
 */
/**
 * THE GAME'S PLACEMENT RULES: frontage. The editor has none of them.
 * @see PlaceRules
 */
export function playRules(_g: Grid): PlaceRules {
  return { needsRoad: true, needsSewer: coders() >= SLOP_FROM };
}

/**
 * THE RULES THE AI CHOOSES A SPOT BY: the player's, and never in the water. A building is a wall to the water, and
 * the player may build one there; the pilot did it without meaning to — twelve lots and offices in a river's bed, the
 * river eight deep behind them and nearly dry below, its banks, the outfalls on them and an office's slop port under
 * water to the end of the game.
 */
export function aiRules(g: Grid): PlaceRules {
  const rules = playRules(g);
  return { ...rules, owned: (x, y) => (rules.owned?.(x, y) ?? true) && !(g.pool[idx(g, x, y)] > 0) };
}

const coders = () => useGeneratorStore.getState().generators.find((g) => g.id === "vibe_coder")?.amount ?? 0;
/** Whether the Sewer tool is offered: ahead of the slop, so a sewer can be done before it. @see SEWER_FROM */
export const sewersOpen = () => coders() >= SEWER_FROM;

export function lotLine(st: { tool: string; structureDefId: string; placingProject: unknown; grid: Grid }, s0: Stroke): Cell[] | null {
  if (st.tool !== "placeStructure" || st.placingProject) return null;
  if (!housedBy(st.structureDefId) && st.structureDefId !== "levee") return null;
  if (s0.anchor.x === s0.head.x && s0.anchor.y === s0.head.y) return null;
  const line = strokeCells(st.grid, { ...s0, brush: "line" });
  // A WALL goes a side at a time, as the water does: a diagonal step is a gap it runs through. @see floodReach
  return st.structureDefId === "levee" ? fourWay(line) : line;
}

/** A line with every diagonal step filled in at its corner, so each cell meets the next by a side. */
export function fourWay(line: readonly Cell[]): Cell[] {
  const out: Cell[] = [];
  for (const c of line) {
    const p = out[out.length - 1];
    if (p && p.x !== c.x && p.y !== c.y) out.push({ x: c.x, y: p.y });
    out.push(c);
  }
  return out;
}

/**
 * UNDO IN THE GAME: the last thing the player did — one placement, a site, a
 * road or pipe ordered, a dragged row of lots, or a road or pipe deleted —
 * taken back with its money, for a short while after, and only while nothing
 * has been done since on the same tiles.
 */
export const UNDO_WINDOW_MS = 15_000;
/** What Undo would take back: when it was done, what was paid at the click, and whether it built or deleted. */
export type LastBuild = { at: number; refund: number; what?: "build" | "delete" };
let buildCmds: Command[] = [];
/** The sites among them: paid for by the load, so what is given back is what has been paid. @see Build.paid */
let buildSites: Build[] = [];
/** What went with them, to go back with them: the trees felled for the ground, and the AI's half out of its wallet. */
let buildFelled: Felled[] = [];
let buildHalves: NonNullable<ReturnType<typeof spendWallet>>[] = [];
/** Or a road or a line ORDERED: a job, which is on no history. */
let buildOrder: { kind: "road" | "line"; id: number; /** The stretch it was moved from, deleted for it: it goes back too. */ moved?: Command } | null = null;
/** A stretch of main taken up by "Move", while the run laid in its place is still in hand. @see moveStretchAt */
let movedCmd: Command | null = null;
/** WHAT WAS TAKEN UP for each pipe on order that is a stretch being moved, by its job: called off with none of it laid, it goes back. */
const movedFor = new WeakMap<LineJob, Command>();
let batching = false;
function recordBuild(cmd: Command, refund: number, what: LastBuild["what"] = "build") {
  const st = useWorldStore.getState();
  // (Never the AI's: it would be undone in place of the player's own.)
  if (!st.playing || aiActing()) return;
  const now = Date.now();
  if (batching && st.lastBuild) {
    buildCmds.push(cmd);
    useWorldStore.setState({ lastBuild: { at: now, refund: st.lastBuild.refund + refund, what } });
  } else {
    forgetBuild();
    buildCmds = [cmd];
    useWorldStore.setState({ lastBuild: { at: now, refund, what } });
  }
  if (what === "build") for (const s of cmd.structures?.added ?? []) if (s.build && !cmd.structures!.removed.some((was) => was.id === s.id)) buildSites.push(s.build);
}
/** Nothing to take back. */
function forgetBuild() { buildCmds = []; buildSites = []; buildOrder = null; buildFelled = []; buildHalves = []; }
/** And with the build just recorded: the trees felled for it, at what that came to, and the AI's half of it. */
function recordWith(felled: { gone: Felled[]; net: number } | null, half: ReturnType<typeof spendWallet>) {
  const { lastBuild, playing } = useWorldStore.getState();
  if (!playing || aiActing() || !lastBuild) return;
  if (half) buildHalves.push(half);
  if (!felled) return;
  buildFelled.push(...felled.gone);
  useWorldStore.setState({ lastBuild: { ...lastBuild, refund: lastBuild.refund + felled.net } });
}
function recordOrder(kind: "road" | "line", id: number) {
  if (!useWorldStore.getState().playing || aiActing()) return;
  forgetBuild();
  buildOrder = { kind, id };
  useWorldStore.setState({ lastBuild: { at: Date.now(), refund: 0, what: "build" } });
}
/** The road or line ordered last, while none of it is on the map yet. */
const orderedRoad = (g: Grid) => (buildOrder?.kind === "road" ? g.roadJobs.find((j) => j.id === buildOrder!.id && !j.opened) : undefined);
const orderedLine = (g: Grid) => (buildOrder?.kind === "line" ? g.lineJobs.find((j) => j.id === buildOrder!.id && !j.laid && !j.finished) : undefined);
/** WHETHER UNDO CAN STILL ACT: its button is not shown once it cannot. @see undoLastBuild */
const undoLive = (g: Grid) => (buildOrder ? !!(orderedRoad(g) ?? orderedLine(g)) : canTakeBack(history, buildCmds) && buildCmds.every((cmd) => roadFits(g, cmd)));
function undoMeta(): { lastBuild?: null } {
  if (!buildCmds.length && !buildOrder) return {};
  const st = useWorldStore.getState();
  return st.lastBuild && !undoLive(st.grid) ? { lastBuild: null } : {};
}
/** Commands taken back, and the money for them: the roads flooded again and the bed under the water put back, as an undo of any edit. @see doUndo */
function takeBackNow(cmds: readonly Command[], refund: number) {
  const g = useWorldStore.getState().grid, touched = takeBack(g, history, cmds);
  if (network && cmds.some(touchesNetwork)) rebuildNet(network, g);
  if (water && cmds.some(touchesSurface)) syncGround(water, g);
  if (refund > 0) useMoneyStore.getState().increaseMoney(refund);
  if (buildFelled.length) unfell(g, buildFelled);
  for (const half of buildHalves) repayWallet(half);
  forgetBuild();
  useWorldStore.setState({ lastBuild: null, revision: useWorldStore.getState().revision + 1, lastTouched: markDirty(g, touched, true), ...historyMeta(), ...netMeta() });
}
/** THE RUN IN HAND PUT DOWN with nothing laid: a stretch taken up to be moved goes back where it was. */
function dropStroke() {
  const cmd = useWorldStore.getState().stroke?.moved ? movedCmd : null;
  movedCmd = null;
  if (cmd && canTakeBack(history, [cmd])) { forgetBuild(); takeBackNow([cmd], 0); }
}
/**
 * WHILE THE MAP IS WRITTEN, a stretch taken up by "Move" lies where it lay: what is in hand is on no map, and a page
 * gone before it is laid would have lost it. Returns what takes it up again. @see SaveInput.whole
 */
export function stretchDown(): () => void {
  const st = useWorldStore.getState(), g = st.grid, cmd = st.stroke?.moved ? movedCmd : null;
  if (!cmd || !canTakeBack(history, [cmd])) return () => {};
  const put = (side: "before" | "after") => {
    for (const p of cmd.patches) p.idx.forEach((i, k) => { g[p.layer][i] = p[side][k]; });
    edited(g);
  };
  put("before");
  return () => put("after");
}
/** WHAT ITS LOADS HAVE COST SO FAR, those on their way with them: given back with it. @see payForLoad */
function loadsPaid(g: Grid): number {
  const road = orderedRoad(g), line = orderedLine(g);
  if (road) return loadPrice(road) * (road.delivered + road.overland.length + (lorriesOut(town).get(road.id) ?? 0));
  if (line) return lineLoadPrice(line) * (line.delivered + line.coming.length + (lineLorriesOut(town, g).get(line.id) ?? 0));
  // (Each at the price it was sent at: flown in, a load is dearer. @see AIRLIFT_PRICE)
  return buildSites.reduce((sum, b) => sum + (b.paid ?? 0), 0);
}

/** WHETHER A ROAD LIFTED CAN GO BACK: not once something stands, or is being built, where it ran — the town's own, which are off the history. @see undoLastBuild */
function roadFits(g: Grid, cmd: Command): boolean {
  const works = new Set(g.roadJobs.flatMap((j) => j.cells.slice(j.opened).map((c) => idx(g, c.x, c.y))));
  return cmd.patches.every((p) => p.layer !== "paved" || p.idx.every((i, k) => p.before[k] === VOID_MATERIAL || p.after[k] !== VOID_MATERIAL
    || (structureAt(g, i % g.w, (i / g.w) | 0) < 0 && !works.has(i))));
}

/** What clearing a derelict building costs: fifteen seconds of income. @see DERELICT */
export const clearingPrice = () => Math.max(200, Math.round(incomeNow() * 15));

/** How the town's houses are growing and declining. @see world/agents/services */
let evolution: Evolution = createEvolution();
export const getEvolution = () => evolution;
/** The town seeing to its own services. @see stepTown */
let townServices: TownServices = createTownServices();
export const getTownServices = () => townServices;

/** What the ports have earned. @see world/boats/exports */
let exports_: Exports = createExports();
export const getExports = () => exports_;

/** The cells a structure stands on. */
const footprintCells = (s: { x: number; y: number; w: number; h: number }) =>
  Array.from({ length: s.w * s.h }, (_, k) => ({ x: s.x + (k % s.w), y: s.y + Math.floor(k / s.w) }));

/** THE TREES ON THESE CELLS, to be felled — on the continuous surface, where trees are the fields'; null if none. */
export function fellingFor(g: Grid, palette: readonly (string | null)[], cells: { x: number; y: number }[]) {
  if (groundMode() !== "smooth" || !cells.length) return null;
  const f = fellingOf(g, palette, cells);
  return f.trees ? { cells, ...f } : null;
}

/**
 * FELL them: charged, the timber sold — rising off `at` (a structure), if anything is there to rise off — and the
 * fields changed: bare under what is built (`under`), stumps where the ground stays open. Returns what stood there and
 * what it came to, for Undo. @see vegetation/tend fell, recordWith
 */
function payFelling(g: Grid, palette: readonly (string | null)[], f: NonNullable<ReturnType<typeof fellingFor>>, at: number | undefined, under: boolean) {
  const price = fellCost(f.trees).toNumber();
  useMoneyStore.getState().spendMoney(price);
  const timber = timberValue(f.timber);
  if (timber > 0) {
    useMoneyStore.getState().increaseMoney(timber);
    if (at !== undefined) exports_.fresh.push({ port: at, amount: timber, at: Date.now() });
  }
  return { gone: fell(g, palette, f.cells, under), net: price - Math.max(0, timber) };
}

/** New hires on their way to the map, and moving in. @see world/agents/arrivals */
let arrivals: Arrivals = createArrivals();
export const getArrivals = () => arrivals;

/**
 * Cells the renderer has not reconciled yet, ACCUMULATED across edits.
 *
 * Outside the store for the same reason as `history` and `network`: it is
 * mutated in place. But the reason it accumulates rather than being replaced is
 * React batching — several commits inside one task collapse into a single
 * re-render, and a `lastTouched` that each commit OVERWROTE left the renderer
 * seeing only the final one's cells. Every earlier edit was then in the grid
 * and absent from the screen.
 *
 * Normal interaction never hits that (a pointer event per task), but a fixture,
 * a scripted edit or any future bulk operation does — and the failure is
 * silent, which is the worst kind.
 */
const dirty = new Set<number>();

/** Take the accumulated dirty cells and reset. Called by the renderer. */
export function drainDirty(grid: Grid): Cell[] {
  const out = touchedCells(grid, [...dirty]);
  dirty.clear();
  return out;
}
export const getNetwork = () => network;
export const netComponentAt = (x: number, y: number) => {
  const g = useWorldStore.getState().grid;
  return network ? netIdAt(network, g, x, y) : -1;
};
const netMeta = () => ({ netComponents: network ? componentCount(network) : 0 });

export const getHistory = () => history;
export const historyCanUndo = () => canUndo(history);
export const historyCanRedo = () => canRedo(history);

type WorldState = {
  grid: Grid;
  scale: number;
  viewport: Viewport | null;
  /** Cell under the pointer, or null when off-map. */
  hover: Cell | null;
  /** The building under the pointer that opens something when clicked, by id; null for none. @see opensSomething */
  hoverOpen: number | null;
  /** The building drawn under the pointer, by id, in play; null for none. Its full label shows. @see BuildingLabels */
  hoverBuilding: number | null;
  setHoverBuilding: (id: number | null) => void;
  /** Bands currently drawn, for the debug readout. */
  drawnBands: number;
  /** Tiles holding water, and the total volume — mirrored for the readout. */
  /**
   * Whether water runs off the edge of the map.
   *
   * A map is a piece of somewhere larger, so on by default — walled in, a
   * spring fills the world and the only way out is a hole you dug. Mirrored
   * into the store because the field it lives on is outside the store.
   */
  openEdge: boolean;
  /**
   * Step the water with the WebGPU compute passes instead of the host solver.
   *
   * ON BY DEFAULT NOW, and the reason it was not is worth keeping: the host
   * solver is the REFERENCE — the one the render tests hold to account and the
   * one every comparison is measured against — so putting a map on the device
   * path without anybody asking meant water nobody had chosen. What changed is
   * that the two are now held to each other rather than taken on trust.
   * `__waterCompare` diffs the paths pixel for pixel, `?gpucheck` diffs the
   * solvers pass by pass, and the reference is a toggle away.
   *
   * What it buys is the difference between a map that is pleasant at any size
   * and one that is not. On a settling 128² map the host solver spends about
   * 14ms a frame against the device's 0.2, and the gap is all in the first
   * seconds after a generate — which is exactly when somebody is looking.
   *
   * STILL NOT PERSISTED, and it degrades rather than fails: with no WebGPU, a
   * device that never arrived, or one that has been lost, the effect that
   * builds the solver falls straight through to the host path and the flag is
   * inert. So this is a preference for the better path where there is one, not
   * a claim that there is one.
   */
  gpuWater: boolean;
  overlays: Overlays;
  /** Material index → atlas frame name. Index 0 is VOID. */
  palette: (string | null)[];

  // ── editing ───────────────────────────────────────────────────────────
  tool: ToolId;
  /** Which {@link import("../world/structures/def").StructureDef} the place tool builds. */
  structureDefId: string;
  /** What the Plant tool plants. @see vegetation/tend */
  planting: Planting;
  /** Layer index the fluid brush paints. See `world/pools/materials`. */
  fluidMaterial: number;
  brush: BrushId;
  /** Brush radius in cells: 0 = one tile, 1 = 3×3, 2 = 5×5. */
  brushRadius: number;
  /**
   * The seed the current map was generated from, or null if it was authored,
   * loaded from a file, or built by a fixture.
   *
   * Kept so the editor can SHOW it: a map you like is worth being able to write
   * down, and a map that generated badly is worth being able to report. Not
   * persisted in the store — the map itself is saved, so the seed is a label on
   * it rather than the way it is restored.
   */
  seed: number | null;
  /**
   * What KIND of map the next generate makes.
   *
   * The other half of the seed, and held separately for the same reason it is
   * a separate input: the seed picks which map, these pick its weather. Kept
   * across generates so a player can hold one and move the other, which is the
   * only way to see what a knob does. @see GenParams
   */
  gen: GenParams;
  /**
   * Whether the game's rules apply, rather than the editor's.
   *
   * Off is the authoring surface: every tool, no costs, build anywhere. On is
   * the game — housing needs frontage and has to be paid for. One flag rather
   * than two routes, so the same scene, the same store and the same renderer
   * serve both and there is no second code path to keep in step.
   */
  playing: boolean;
  setPlaying: (on: boolean) => void;
  /**
   * Whether a road dragged in the game is ORDERED and built over time, not
   * laid at once: on where the game itself shows the map. Off, a stroke lays
   * its road there and then — the editor, a fixture, a headless run, the AI.
   * @see roads/jobs
   */
  roadWorks: boolean;
  setRoadWorks: (on: boolean) => void;
  /** Bumped when a road job is ordered, a trade passes a cell, a length opens, a job is cancelled. */
  roadRev: number;
  /** Bumped when a line being laid changes to look at: ordered, a trade further on, stood, done. @see lines/jobs */
  lineRev: number;
  /** A frame of every main, sewer and channel being laid; and the time away, caught up. */
  stepLineWorks: (dt: number, now?: number, haul?: { net: Network; town: Town }) => void;
  catchUpLineWorks: (now: number, maxSeconds?: number) => void;
  /**
   * A frame of the road works: loads sent for and paid, the trades moved on, lengths opened. `haul`, the roads and
   * the town its lorries drive through; without them every load arrives at once. @see stepRoadJobs, stepRoadLoads
   */
  stepRoadWorks: (dt: number, haul?: { net: Network; town: Town }, now?: number) => void;
  /** The road works caught up on the time the game was shut, as far as the money ran. @see catchUpWorks */
  catchUpRoadWorks: (now: number, maxSeconds?: number) => void;
  /** Terrain palette index the paint tool writes. */
  material: number;
  /**
   * Half steps a raise/lower applies. 2 is a full slab; 1 is the half step the
   * artset also has, and the smallest change the height field can express.
   */
  heightStep: number;
  /** Whether a lifting stroke takes up pipe rather than road. @see demolishLifts */
  liftPipe: boolean;
  setLiftPipe: (on: boolean) => void;
  /** Whether the Pipe tool lays a sewer rather than a water main: set by the build bar when only one is open. */
  pipeSewer: boolean;
  setPipeSewer: (on: boolean) => void;
  /**
   * A MAIN JUST LAID that cannot lift its water to the building: where its
   * intake is, and what a pump there costs — offered, once. @see acceptPump
   */
  pumpOffer: { x: number; y: number; why: string } | null;
  acceptPump: () => void;
  dismissPumpOffer: () => void;
  /** Offer a pump for a main's intake, from its card. @see MainInfo */
  offerPump: (o: { x: number; y: number; why: string }) => void;
  /** Fit one berth of a seaport out for a job. @see world/boats/fittings */
  setBerthFit: (id: number, berth: number, fit: string) => void;
  /** Take up the whole main a tile is on, as one undoable edit. */
  deleteMainAt: (c: Cell, stretch?: boolean) => void;
  /** Lift the stretch at a tile and start a run from the end of it furthest from that tile: to lay it again somewhere else. */
  moveStretchAt: (c: Cell) => void;
  /** Widen the bore of the whole main a tile is on, paid for its tiles not yet widened. @see boreCost */
  widenMainAt: (c: Cell, stretch?: boolean) => void;
  /** Widen the bore of the whole sewer under a tile, paid for its tiles not yet widened: twice the slop through it. @see boreCost */
  widenSewerAt: (c: Cell, stretch?: boolean) => void;
  /** Take up the whole sewer under a tile, or its stretch of it, as one undoable edit. @see sewerStretchAt */
  deleteSewerAt: (c: Cell, stretch?: boolean) => void;
  /** Take up the stretch of sewer under a tile and lay it again from its far end. @see moveStretchAt */
  moveSewerAt: (c: Cell) => void;
  /** Call off a pipe on order. The loads it has had are spent. @see pipeOrders */
  callOffLine: (id: number) => void;
  /** Which of the routes on offer the pointer is on in the card, to be lit on the map. @see SuggestCard */
  offerLit: number | null;
  setOfferLit: (k: number | null) => void;
  /** The drag in progress, or null. */
  stroke: Stroke | null;
  /**
   * Bumped whenever cells change. The renderer watches this and reconciles
   * `lastTouched` — so an edit costs one sprite update per cell rather than a
   * rebuild, and nothing polls per frame.
   */
  revision: number;
  /**
   * Bumped when a boat is put on or taken off. Boats are not edits and bump no
   * `revision`, but they are in the map file, so autosave watches this too.
   * @see startAutosave
   */
  boatRev: number;
  /**
   * A PROJECT whose site is being chosen: the build tool is in hand with its
   * building, and the next click lays out its site rather than buying
   * anything. Null otherwise. @see startProject, game/projects
   */
  placingProject: ProjectId | null;
  /** Bumped when a site is laid out, a load arrives, or a project opens: worth saving. */
  projectRev: number;
  /**
   * The cell last CLICKED with the look tool, and a count so clicking the
   * same cell twice is still news. @see CompanyMap, which opens what a
   * clicked building is for
   */
  lookedAt: { x: number; y: number; n: number } | null;
  /** How much of a pipe looked at is meant: the stretch between two joints, or — clicked again — the whole network. @see stretchAt */
  pipeScope: "stretch" | "network";
  lookAt: (cell: { x: number; y: number }) => void;
  /** Choose a site for a project: the next click lays it out. Null puts the choice down. */
  placeProject: (id: ProjectId | null) => void;
  /** How much of the company works on a site. @see PRIORITY_SHARE */
  setProjectPriority: (structureId: number, priority: Priority) => void;
  /**
   * Stand up, finished, every project a company has already earned what it
   * opens: one that employed vibe coders before projects existed gets its
   * studio, on the best spot near the middle of its map. @see game/projects
   */
  foundEarnedProjects: (owned: Partial<Record<string, number>>, features?: ReadonlySet<FeatureId>) => void;
  /**
   * THE TOWN'S OWN BUILDING: a service it opens, by the rules of play and for
   * nothing — and nothing for the player to undo. Its id, or null. @see stepTown
   */
  townPlace: (def: string, x: number, y: number) => number | null;
  /** And one it closes. */
  townClear: (id: number) => void;
  /**
   * EVERYONE HOME: whoever should live on the map moved in at once — after
   * time away, or into housing from before lots. @see settleHousing
   */
  settleHousing: (owned: Partial<Record<string, number>>, remote: Partial<Record<string, number>>) => void;
  /**
   * What the game last refused, and when: a build that could not go there, or
   * could not be paid for. Shown over the build bar for a moment. Null for
   * nothing to say. @see BuildBar
   */
  notice: { text: string; at: number } | null;
  /**
   * THE LAST BUILD, in the game, while it can still be taken back: what it
   * cost, and when. @see undoLastBuild
   */
  lastBuild: LastBuild | null;
  /** Take back the last build, if it is recent and nothing has been done since, and refund it. A road or a pipe just lifted goes back. */
  undoLastBuild: () => void;
  /**
   * CALL OFF A DEMOLITION: the building ordered down on a tile is kept, what it cost to order is given back, and its
   * digger, if it has set out, goes home. False if nothing there is ordered down. @see RazeJob
   */
  callOffRaze: (c: Cell) => boolean;
  /** What is happening to the town, and coming. @see world/events */
  events: GameEvent[];
  setEvents: (events: GameEvent[]) => void;
  /** Answer an event with one of its choices. @see slopChoices */
  respondToEvent: (id: number, choice: string) => void;
  /** Flood walls on these tiles, all at once and already paid for: a flood's levee. @see world/events/levee */
  /** Take a run of flood walls down, as the Demolish tool would each. @see WallCard */
  deleteWalls: (cells: readonly Cell[]) => void;
  raiseLevee: (cells: readonly Cell[]) => void;
  /** Whether houses are tinted by how happy they are. @see moodTint */
  moodOverlay: boolean;
  setMoodOverlay: (on: boolean) => void;
  /** Whether the streets are tinted by what they earn. @see liveStreetEarnings */
  earningsOverlay: boolean;
  setEarningsOverlay: (on: boolean) => void;
  /** Whether the Water overlay is on — it is, too, while the Pipe tool is in hand. @see createMainsLayer */
  waterOverlay: boolean;
  /** THE UNDERGROUND VIEW: the ground see-through and the sewers under it shown. @see createSewerLayer */
  sewerView: boolean;
  setSewerView: (on: boolean) => void;
  setWaterOverlay: (on: boolean) => void;
  /** What the AI did while nobody was watching, to say once; null when said. @see catchUpAi */
  aiReport: string[] | null;
  setAiReport: (report: string[] | null) => void;
  /** The AI's latest memos to the company, newest last. @see world/ai/memos */
  aiMemos: { text: string; at: number }[];
  pushAiMemo: (text: string) => void;
  dismissAiMemos: () => void;
  /** Whether each building wears a label of what it is and how it is doing. @see BuildingLabels */
  labels: boolean;
  setLabels: (on: boolean) => void;
  /**
   * Whether the map is out of sight — on a phone's other tab — and not worth
   * drawing. The town goes on; only the drawing stops.
   */
  mapHidden: boolean;
  setMapHidden: (hidden: boolean) => void;
  /** A shop given in a house's ground floor near a cell, among some homes if given. @see giftShop */
  giftShop: (sv: ServiceId, near: Cell, among?: readonly number[]) => boolean;
  /** A café to begin with: open on the map from the start, and in a ground floor at once if a house stands. @see foundingCafe */
  foundCafe: () => void;
  /** Forget the undo history: what was just built is the company's from the start, not the player's to take back. @see placeDistrictNow */
  forgetHistory: () => void;
  /** A building put down free, as near `near` as it fits; whether it was. A tenants' strike settled. @see TENANTS */
  giftAt: (defId: string, near: Cell) => boolean;
  /** Housing whose residents changed: redrawn, and saved. @see stepArrivals */
  housingMoved: (ids: readonly number[]) => void;
  lastTouched: Cell[];
  /** Connected components in the road graph. Mirrored, like the history depths. */
  netComponents: number;
  /** Mirrored depths so the UI can render without reaching into `history`. */
  undoDepth: number;
  redoDepth: number;
  undoName: string | null;
  redoName: string | null;
  /**
   * Live nudge to the pick offset, in px. Only for the calibration panel: the
   * shipped value is derived (see iso.worldToCell), and this exists to PROVE it
   * against the art rather than to be trusted long-term.
   */
  pickNudge: number;
  setViewport: (v: Viewport) => void;
  setHover: (c: Cell | null) => void;
  setHoverOpen: (id: number | null) => void;
  /** Where the pointer is, latched rather than stored. @see pointerSaw */
  setPointer: (p: PointerAt | null) => void;
  setDrawnBands: (n: number) => void;
  /** Re-read the water totals from the live field. Called by the scene's tick. */
  /**
   * The wet count and the volume. Given the device's own tally when the
   * compute solver is running, and walked out of the columns when it is not.
   * @see createMeta
   */
  refreshWaterMeta: (counted?: { wet: number; water: number }) => void;
  /** The live water field. Outside state deliberately — see `water`. */
  getWaterField: () => WaterField | null;
  toggleOverlay: (k: keyof Overlays) => void;
  setOpenEdge: (open: boolean) => void;
  setTool: (t: ToolId) => void;
  setStructureDef: (id: string) => void;
  setPlanting: (what: Planting) => void;
  setFluidMaterial: (index: number) => void;
  /** Place or demolish at one cell. Called by `endStroke` for the structure tools. */
  commitStructure: (c: Cell) => void;
  setBrush: (b: BrushId) => void;
  setBrushRadius: (r: number) => void;
  setMaterial: (m: number) => void;
  setHeightStep: (n: number) => void;
  beginStroke: (c: Cell) => void;
  updateStroke: (c: Cell) => void;
  /** Commits the drag as ONE undoable command. */
  endStroke: () => void;
  cancelStroke: () => void;
  /**
   * A PIPE LAID BY CLICKS: `startPins` turns the stroke in hand into one that
   * stays between clicks, its start pinned; `pinStroke` pins a corner where
   * the pointer is; `unpinStroke` takes the last back, and the stroke with
   * the first. `toggleStrokePump` lays a main with or without the pump it
   * needs. @see Stroke.pins, mainStroke
   */
  startPins: () => void;
  pinStroke: () => void;
  unpinStroke: () => void;
  toggleStrokePump: () => void;
  /** A manhole on a trunk at a tile, as a click of the Sewer tool on one used to put: for the trunk's card. @see planNode */
  addManholeAt: (c: Cell) => void;
  /** A storm drain on a trunk at a tile: a grate on its manhole, the manhole put in with it if there is none. @see planStormDrain */
  addStormDrainAt: (c: Cell) => void;
  /** Lay a suggested route: the stroke it is, ended as a hand-drawn one. @see pipes/suggest */
  laySuggestion: (stroke: Stroke) => void;
  doUndo: () => void;
  doRedo: () => void;
  loadGrid: (g: Grid, palette?: (string | null)[], boats?: readonly SavedBoat[]) => void;
  /**
   * Found a company on fresh ground: terrain and a road, from a seed.
   *
   * Goes through `loadGrid` like a loaded file does, so the history, the water
   * field and the road network are all rebuilt for the new map rather than
   * carrying over from the old one.
   */
  /**
   * A new map from the generator. With `params`, by those settings rather
   * than the editor's own — the land a player chose when founding. @see MapSetup
   */
  generateWorld: (seed: number, size?: number, params?: GenParams) => void;
  /** Change one generation parameter. Does NOT regenerate — press generate. */
  setGenParam: (key: keyof GenParams, value: number) => void;
  /** Put every generation parameter back to its default. */
  resetGenParams: () => void;
  setPickNudge: (n: number) => void;
  /** @see WorldState.gpuWater */
  setGpuWater: (on: boolean) => void;
  resize: (w: number, h: number) => void;
  /** Replace the terrain with a named test shape. Clears history, like a load. */
  applyFixture: (id: FixtureId) => void;
};

/**
 * Mark cells the renderer must re-sync, and return them for `lastTouched`.
 *
 * Undoing a HILL has to re-sync the cells that looked onto it as well, or their
 * columns are left standing over ground that moved.
 */
/**
 * Reads the state an edit WILL produce, for deriving the ramp layer.
 *
 * Straight through the builder, so the derivation sees the road it is part of.
 */
const readerFor = (b: PatchBuilder, grid: Grid): SurfaceReader => ({
  inBounds: (x, y) => x >= 0 && y >= 0 && x < grid.w && y < grid.h,
  paved: (x, y) => b.peek("paved", x, y) !== VOID_MATERIAL,
  /**
   * THE SURFACE, not the ground under it, for the same reason `edgeHeight`
   * wants the surface: a span over a river is paved ground at a level of its
   * own, and the terrain beneath it is the riverbed.
   *
   * Asked for the terrain, this derived a RAMP at every tile of every bridge
   * — the derivation compares a paved cell against its paved neighbours and
   * saw a road stepping up and down a channel bed — and it did it on POURING
   * WATER, because a water tool touches the surface and every surface edit
   * re-derives the ramps around it. What that looked like was a road with
   * slopes cut across it appearing the moment you poured anywhere near it.
   *
   * The deck as staged, like the rest: a road stroke over water lays one in
   * its own command. @see Grid.deck, surfaceHeightAt, gradeRoad
   */
  height: (x, y) => (b.peek("deck", x, y) !== 0 ? b.peek("deckZ", x, y) : b.peek("height", x, y)),
});

const markDirty = (grid: Grid, touched: number[], surface: boolean) => {
  const cells = surface
    ? heightDirtyCells(grid, touchedCells(grid, touched))
    : touchedCells(grid, touched);
  for (const c of cells) dirty.add(c.y * grid.w + c.x);
  return cells;
};

/**
 * WHAT THE ROAD WORKS WRITE, written: ground moved, decks up, road open — and
 * the ramps that follow from them, as a stroke derives them. Not a command in
 * the history: the works are the world's doing, not an edit to take back.
 * @see stepRoadJobs, cancelRoadJobs
 */
function applyRoadWrites(w: RoadWrites): void {
  const cells = [...w.heights, ...w.decks, ...w.paved].map(({ x, y }) => ({ x, y }));
  if (!cells.length) return;
  const st = useWorldStore.getState(), g = st.grid, b = new PatchBuilder(g);
  for (const h of w.heights) b.set("height", h.x, h.y, h.to);
  for (const d of w.decks) { b.set("deck", d.x, d.y, 1); b.set("deckZ", d.x, d.y, d.z); }
  for (const c of w.paved) b.set("paved", c.x, c.y, PAVED_MATERIAL);
  for (const c of heightDirtyCells(g, cells)) {
    const i = c.y * g.w + c.x;
    if (g.ramp[i] === RAMP.NONE || b.peek("paved", c.x, c.y) !== VOID_MATERIAL) continue;
    b.set("ramp", c.x, c.y, derivedSlope(g, c.x, c.y));
  }
  const read = readerFor(b, g);
  for (const c of heightDirtyCells(g, cells)) if (b.peek("paved", c.x, c.y) !== VOID_MATERIAL) b.set("ramp", c.x, c.y, derivedRamp(read, c.x, c.y));
  const cmd = b.build("road works");
  if (!cmd) return;
  const touched = applyCommand(g, cmd);
  if (water && touchesSurface(cmd)) syncGround(water, g);
  if (network && touchesNetwork(cmd)) rebuildNet(network, g);
  useWorldStore.setState({ revision: useWorldStore.getState().revision + 1, lastTouched: markDirty(g, touched, true), ...netMeta() });
}

function freshGrid(w: number, h: number): Grid {
  const g = createGrid(w, h);
  fillTerrain(g, GRASS); // flat grass at height 0 — the starting state, not an assumption
  return g;
}

/**
 * The fixture named in `?fixture=`, if it names one.
 *
 * So a rig survives a RELOAD. Applying one from the panel is a click, but a
 * fixture is most useful when you are going round a loop — change a constant,
 * refresh, look again — and re-clicking it every lap both wastes the lap and
 * quietly changes what you are looking at, because the water is a few hundred
 * frames further on each time you get there. Named in the URL, every refresh
 * starts from exactly the same scene.
 *
 * Unknown names are ignored rather than thrown on: this is a debug affordance
 * and a typo in a query string should give you the ordinary editor, not a
 * blank screen.
 */
function fixtureFromUrl(): FixtureId | null {
  if (typeof location === "undefined") return null;
  const want = new URLSearchParams(location.search).get("fixture");
  return want && FIXTURE_IDS.includes(want as FixtureId) ? (want as FixtureId) : null;
}

/**
 * Whether the cell readout starts on: `?readout=0` to hide it, `1` to show.
 *
 * WRITTEN AS A VALUE rather than as a bare presence flag like `?gpucheck`,
 * because unlike those this one is ON by default — a flag whose presence
 * turns something on says nothing about turning it off, and off is the
 * interesting request here. Absent leaves it on, and anything unparseable
 * leaves it on too: a typo in a query string should not quietly take a
 * readout away. @see Overlays.readout
 */
export function readoutFromUrl(search?: string): boolean {
  const from = search ?? (typeof location === "undefined" ? null : location.search);
  if (from === null) return true;
  const want = new URLSearchParams(from).get("readout");
  if (want === null) return true;
  return want !== "0" && want !== "false" && want !== "off";
}

const START_READOUT = readoutFromUrl();

const START_FIXTURE = fixtureFromUrl();
/**
 * Whether this session opened on a `?fixture=`. Then the fixture IS the map:
 * the saved one is not loaded over it, and nothing is saved, so looking at a
 * rig can never write over the map somebody built. @see startAutosave
 */
export const startedOnFixture = () => START_FIXTURE !== null;
/** The fixture this session opened on, if any. */
export const startFixture = () => START_FIXTURE;
/**
 * The generator's settings as they were left. @see loadGenParams
 *
 * Read once, here, rather than in the initialiser below, because the SIZE is
 * one of them and the first grid is built before the store exists.
 */
const START_GEN = loadGenParams();
/**
 * `?size=N`, in dev: a first map N tiles across whatever the fixture or the
 * slider says, for measuring maps bigger than either offers. Not clamped: a
 * size the device refuses is one of the things being measured. @see ceilingFor
 */
function sizeFromUrl(): number | null {
  if (!import.meta.env.DEV || typeof location === "undefined") return null;
  const n = Number(new URLSearchParams(location.search).get("size"));
  return Number.isInteger(n) && n >= 8 ? n : null;
}
const START_SIZE = sizeFromUrl() ?? (START_FIXTURE && FIXTURE_SIZE[START_FIXTURE]) ?? START_GEN.size;

const INITIAL_GRID = freshGrid(START_SIZE, START_SIZE);
if (START_FIXTURE) applyFixtureTo(INITIAL_GRID, START_FIXTURE, GRASS);
// built for the starting grid too, so `network` is never null and no call site
// has to special-case the first render
network = createNetwork(INITIAL_GRID);
water = createWaterField(INITIAL_GRID);

/** Whether a stroke is being laid a second time, for a job that is done: it is paid for, and is not ordered again. @see stepLineWorks */
/** The road place each building being pulled down is come to: kept, since the building's own goes with it. */
const razeDoors = new Map<number, Place>();
let relaying = false;
/** What a line job is called when it has something to say. */
const LINE_NAME: Record<LineKind, string> = { main: "Laying the main", drain: "Laying the sewer connection", sewer: "Laying the sewer", dredge: "Dredging" };

export const useWorldStore = create<WorldState>()((set, get) => ({
  grid: INITIAL_GRID,
  scale: 1,
  viewport: null,
  hover: null,
  hoverOpen: null,
  hoverBuilding: null,
  drawnBands: 0,
  openEdge: OPEN_EDGE_DEFAULT,
  gpuWater: true,
  overlays: {
    // The tile grid off: a faint line round every tile, over everything, zoomed in.
    grid: false, bands: false, height: false, origin: true, faces: true,
    net: false, mask: false, lanes: false, xray: false,
    readout: START_READOUT,
    labels: false,
  },
  seed: null,
  gen: START_GEN,
  roadWorks: false,
  setRoadWorks: (roadWorks) => set({ roadWorks }),
  roadRev: 0,
  stepRoadWorks: (dt, haul, now = Date.now()) => {
    const g = get().grid;
    if (!g.roadJobs.length) return;
    const loads = stepRoadLoads(g, get().playing ? payForLoad : () => true, dt, haul);
    // ITS CREWS: each trade's sent when its phase is about to begin, and on to the next job or home when done. @see fleet/crews
    const { writes, changed } = stepRoadJobs(g, dt, haul && stepRoadCrews(g, haul, dt));
    for (const j of g.roadJobs) {
      j.at = now;
      // A JOB THAT HAS STOPPED for want of a load it cannot pay for is said, once.
      // (Not in time away being caught up, which stops and goes on again as it earns: said by the first step after it. @see awayWorks)
      if (j.stalled > 0 && !j.told && get().playing && haul) { j.told = true; report(`Road works have stopped: ${formatCurrency(loadPrice(j))} for the next load.`, { title: "Road works" }); }
      else if (!j.stalled && j.told) j.told = false;
    }
    applyRoadWrites(writes);
    if (changed || loads) set({ roadRev: get().roadRev + 1 });
  },
  lineRev: 0,
  stepLineWorks: (dt, now = Date.now(), haul) => {
    const g = get().grid;
    if (!g.lineJobs.length && !g.razeJobs.length) return;
    let changed = false;
    // WHAT IS BEING PULLED DOWN: worked, and when its time is up taken down as Demolish takes it.
    for (const j of [...g.razeJobs]) {
      j.at = now;
      const there = g.structures.get(j.structure);
      // ITS DIGGER: from the yard on a low-loader before a bite is taken, and home on one when the building is down. @see fleet/plant
      if (haul && there && !razeDoors.has(j.id)) { const door = placesOf(g, haul.net).find((pl) => pl.structure === there.id); if (door) razeDoors.set(j.id, door); }
      const plant = haul ? stepPlant(g, haul, j, { id: j.id, role: "plant" }, razeDoors.get(j.id) ?? null, RAZE_PLANT, j.t > 0, dt, false, 4) : "none";
      // (Called off with its machines still on their way: they get there, and go home. @see callOffRaze)
      if (j.down && plant === "wait") continue;
      if (j.down && plant === "work" && j.plant && j.plant.leaving === undefined) { j.plant.leaving = 0; j.plant.t = 0; continue; }
      if (j.down) { if (plant !== "leaving") { g.razeJobs = g.razeJobs.filter((q) => q !== j); razeDoors.delete(j.id); changed = true; } continue; }
      if (plant === "wait") continue;
      j.t += dt;
      // (One only to be watched: over, it stands a moment as bare ground and begins again.)
      if (j.loop) { if (j.t >= j.need + 2.5) j.t = -2.5; changed = true; continue; }
      if (there && j.t < j.need) continue;
      // (Down: the job stays only while its digger is got away.)
      if (there && plant === "work" && j.plant) { j.plot = { x: there.x, y: there.y, w: there.w, h: there.h }; j.plant.leaving = 0; j.plant.t = 0; j.down = true; }
      else { g.razeJobs = g.razeJobs.filter((q) => q !== j); razeDoors.delete(j.id); }
      changed = true;
      if (!there) continue;
      const st = get(), was = { tool: st.tool, stroke: st.stroke, notice: st.notice };
      relaying = true;
      try { set({ tool: "demolish" }); get().commitStructure({ x: j.x, y: j.y }); } finally { relaying = false; }
      set({ tool: was.tool, stroke: was.stroke, notice: was.notice });
    }
    // (Their loads by road, where there is a town to drive them through: those that have got there, counted in.)
    if (haul && stepLineHaul(g, haul, dt)) changed = true;
    const out = haul && lineLorriesOut(haul.town, g);
    // ITS CREWS: each sent when its part is about to begin, and on to the next line or home when done. @see fleet/crews
    const crews = haul && stepLineCrews(g, haul, dt);
    for (const j of [...g.lineJobs]) {
      const crewed = !!crews && LINE_CREWS[j.kind].length > 0;
      // LAID, ALL OF IT: kept on the list only while its crews go, and its lorries back down its track.
      if (j.finished) {
        if (!crewed || (crews!.over(j) && !(j.back?.length || j.drive?.length))) { g.lineJobs = g.lineJobs.filter((q) => q !== j); changed = true; }
        j.at = now;
        continue;
      }
      // (Caught up on with nobody to drive them: a dredger sailing away is done with.)
      if (!haul && j.barge && j.barge.out) { g.lineJobs = g.lineJobs.filter((q) => q !== j); changed = true; continue; }
      // (A channel's dredger comes by water, and goes by it. @see stepBarge)
      const plant = haul && j.kind === "dredge" ? stepBarge(g, j, dt) : "none";
      if (plant === "gone") { g.lineJobs = g.lineJobs.filter((q) => q !== j); changed = true; continue; }
      if (plant === "wait" || plant === "leaving") { j.at = now; continue; }
      /** Done with: off the list — or, with crews to see go, kept on it till they have. */
      const over = () => { if (crewed) { j.finished = true; if (!g.lineJobs.includes(j)) g.lineJobs.push(j); } else g.lineJobs = g.lineJobs.filter((q) => q !== j); };
      if (stepLine(j, dt, get().playing ? payForLoad : () => true, haul && { out: out?.get(j.id) ?? 0, send: () => sendLineLoad(g, haul, j), free: () => lineLorryFree(g, haul, j) }, crewed ? (c) => crews!.on(j, c) : undefined)) changed = true;
      j.at = now;
      if (j.stalled > 0 && !j.told && get().playing && haul) { j.told = true; report(`${LINE_NAME[j.kind]} has stopped: ${formatCurrency(lineLoadPrice(j))} for the next load.`, { title: "Works" }); }
      else if (!j.stalled && j.told) j.told = false;
      const ordered = j.stroke as Stroke;
      /** Lay a stroke as the tool lays it, paid for already: laid; nothing to lay, it being there already; or refused, and the player told why. */
      const relay = (stroke: Stroke): "laid" | "there" | "refused" => {
        const st = get(), before = st.revision, was = { tool: st.tool, brush: st.brush, stroke: st.stroke, notice: st.notice };
        relaying = true;
        try { set({ tool: stroke.tool, brush: stroke.brush, stroke, notice: null }); get().endStroke(); } finally { relaying = false; }
        const laid = get().revision !== before, why = get().notice;
        set({ tool: was.tool, brush: was.brush, stroke: was.stroke, notice: laid || !why ? was.notice : why });
        return laid ? "laid" : why ? "refused" : "there";
      };
      if (isPipeTool(ordered.tool)) {
        // A PIPE GOES IN A LENGTH AT A TIME: every cell the pipe's trade has passed is laid, on from where the run
        // is capped — the same stroke, as far as it has got. Its pump, if it has one, with its first length.
        const n = j.cells.length, laid = j.laid ?? 0, upTo = lineDone(j) ? n : Math.floor(lineFront(j, LINE_LAYS[j.kind]));
        if (upTo > laid && (upTo >= 2 || lineDone(j))) {
          const seg = j.cells.slice(Math.max(0, laid - 1), upTo);
          // (Wide as far as the stretch it was moved from was: what is left of that goes on to the next length.)
          const fresh = ordered.wide ? seg.filter((c) => !hasMain(g, idx(g, c.x, c.y))).length : 0;
          const ok = relay({ ...ordered, path: seg, anchor: seg[0], head: seg[seg.length - 1], pins: undefined, pump: laid === 0 && !!ordered.pump, noPump: true });
          if (ok !== "refused") { j.laid = upTo; if (fresh) j.stroke = { ...ordered, wide: Math.max(0, ordered.wide! - fresh) }; }
          else {
            // (What it was to be laid on has changed under it, and it cannot go on: what is left of its loads is given back.)
            g.lineJobs = g.lineJobs.filter((q) => q !== j);
            if (get().playing) useMoneyStore.getState().increaseMoney(lineLoadPrice(j) * j.delivered * (1 - laid / n));
          }
          changed = true;
        }
        if (lineDone(j) && g.lineJobs.includes(j)) { over(); changed = true; }
        continue;
      }
      if (!lineDone(j)) continue;
      // DONE: laid, all of it, as the stroke that ordered it lays it — on the map as it is now. Paid for already.
      // (What it was to be laid on has changed under it, and it cannot be: its loads are given back.)
      // (Off the list while it is laid — it is laid as if ordered afresh — and, with machines to send home, back on it till they have gone.)
      g.lineJobs = g.lineJobs.filter((q) => q !== j);
      if (relay(ordered) === "refused") { if (get().playing) useMoneyStore.getState().increaseMoney(lineLoadPrice(j) * j.delivered); }
      else if (crewed) over();
      else if (plant === "work" && j.kind === "dredge" && bargeAway(g, j)) g.lineJobs.push(j);
      changed = true;
    }
    if (changed) set({ lineRev: get().lineRev + 1 });
  },
  catchUpLineWorks: (now, maxSeconds = 2 * 24 * 3600) => {
    const g = get().grid;
    let away = Math.min(maxSeconds, Math.max(0, ...g.lineJobs.map((j) => (now - j.at) / 1000), ...g.razeJobs.map((j) => (now - j.at) / 1000)));
    for (; away > 0 && (g.lineJobs.length || g.razeJobs.length); away--) {
      get().stepLineWorks(Math.min(1, away), now);
      if (!g.razeJobs.length && g.lineJobs.every((j) => j.stalled > 0)) break;
    }
  },
  catchUpRoadWorks: (now, maxSeconds = 2 * 24 * 3600) => {
    const g = get().grid;
    // As if worked throughout: a second at a time, every load arriving as it is paid for, until the time away
    // is used or nothing is left to build. A job that cannot pay stands, as it would have.
    let away = Math.min(maxSeconds, Math.max(0, ...g.roadJobs.map((j) => (now - j.at) / 1000)));
    for (; away > 0 && g.roadJobs.length; away--) {
      get().stepRoadWorks(Math.min(1, away), undefined, now);
      if (liveRoadJobs(g).every((j) => j.stalled > 0)) break;
    }
  },
  playing: false,
  setPlaying: (playing) => {
    // INTO PLAY, mains laid before buildings had inlets are run on to them. @see mainsToPorts
    // And sewers laid above ground go under it. @see sewersUnderground
    if (playing && (+mainsToPorts(get().grid, mainWet(get().grid)) | +sewersUnderground(get().grid))) {
      set({ playing, revision: get().revision + 1 });
      return;
    }
    set({ playing });
  },
  palette: [...INITIAL_TERRAIN_PALETTE],
  tool: "paintTerrain",
  structureDefId: "kit:intern.t0",
  planting: "woods",
  fluidMaterial: 1,
  brush: "point",
  brushRadius: 0,
  material: DIRT,
  heightStep: 2,
  liftPipe: false,
  pumpOffer: null,
  stroke: null,
  revision: 0,
  boatRev: 0,
  placingProject: null,
  projectRev: 0,
  lookedAt: null,
  lookAt: (cell) => {
    const st = get(), was = st.lookedAt, g = st.grid;
    // A PIPE: the first click is the stretch between two joints; a second on that stretch, the whole network. @see stretchAt
    const on = inBounds(g, cell.x, cell.y) && hasMain(g, idx(g, cell.x, cell.y));
    // (And a sewer underground, where no pipe lies over it.)
    const under = !on && inBounds(g, cell.x, cell.y) ? sewerStretchAt(g, idx(g, cell.x, cell.y)) : null;
    const again = !!was && inBounds(g, was.x, was.y) && st.pipeScope === "stretch"
      && (on ? sameStretch(g, idx(g, was.x, was.y), idx(g, cell.x, cell.y)) : !!under?.cells.includes(idx(g, was.x, was.y)));
    set({ lookedAt: { x: cell.x, y: cell.y, n: (was?.n ?? 0) + 1 }, pipeScope: again ? "network" : "stretch" });
  },
  pipeScope: "stretch",
  placeProject: (id) => {
    const p = id ? projectDef(id) : null;
    // ONE PROJECT AT A TIME, in the game. @see projectUnderWay
    const busy = p && get().playing ? projectUnderWay(get().grid) : null;
    if (busy && busy.id !== p!.id) {
      set({ notice: { text: `One project at a time: ${busy.name} first`, at: Date.now() } });
      return;
    }
    // A FORK taken the other way. @see ruledOut
    const rival = p && get().playing ? ruledOut(get().grid, p) : null;
    if (rival) {
      set({ notice: { text: `${p!.name} or ${rival.name}: you chose ${rival.name}`, at: Date.now() } });
      return;
    }
    // WHATEVER WAS IN HAND is put down: the next click is the landmark's. @see dropStroke
    dropStroke();
    set({ stroke: null });
    // A LANDMARK'S NEXT TIER rises where it stands: no site to choose. @see upgradeFrom
    if (p && upgradeFrom(get().grid, p)) {
      const st = get();
      const cmd = startUpgradeCommand(st.grid, p, st.playing ? playRules(st.grid) : {}, Date.now(), st.playing ? incomeNow() : 0);
      if (!cmd) {
        set({ notice: { text: `No room for the ${p.name} here`, at: Date.now() } });
        return;
      }
      // (Ordered down before: kept after all, or its gang would take the new tier with it. @see callOffRaze)
      const kept = upgradeFrom(st.grid, p)!;
      get().callOffRaze({ x: kept.x, y: kept.y });
      const touched = commit(st.grid, history, cmd);
      if (water && touchesSurface(cmd)) syncGround(water, st.grid);
      if (network && touchesNetwork(cmd)) rebuildNet(network, st.grid);
      set({
        placingProject: null, tool: "inspect", revision: st.revision + 1, projectRev: st.projectRev + 1,
        lastTouched: markDirty(st.grid, touched, true), ...historyMeta(), ...netMeta(),
      });
      return;
    }
    if (p) set({ placingProject: id, tool: "placeStructure", structureDefId: p.structure, brush: "point", brushRadius: 0 });
    else set({ placingProject: null, tool: "inspect" });
  },
  labels: true,
  setLabels: (on) => set({ labels: on }),
  events: [],
  setEvents: (events) => set({ events }),
  respondToEvent: (id, choice) => {
    const st = get();
    const ev = st.events.find((e) => e.id === id);
    if (!ev || ev.phase === "over") return;
    // A CHOICE PAID FOR IS KEPT: nobody gets their money back by changing their mind.
    // AND ONE THAT HAS BEEN DONE, free or not: what it did on the map stays done, so the other is not had as well. @see ChoiceDef.act
    if (keptAs(ev)) return;
    if (ev.choices.find((c) => c.id === choice)?.unavailable) return;
    const price = ev.choices.find((c) => c.id === choice)?.price;
    if (price) {
      if (useMoneyStore.getState().money.lt(price)) {
        set({ notice: { text: `Not enough money: ${formatCurrency(price)}`, at: Date.now() } });
        return;
      }
      useMoneyStore.getState().spendMoney(price);
    }
    set({ events: get().events.map((e) => (e.id === id ? { ...e, chosen: choice, by: aiDriving() ? "ai" : "you" } : e)) });
  },
  deleteWalls: (cells) => {
    // As the Demolish tool would take each down, under the same rules: a gang's job in the game. @see commitStructure
    const was = get().tool;
    set({ tool: "demolish" });
    batching = true;
    for (const c of cells) if (get().grid.structures.get(structureAt(get().grid, c.x, c.y))?.def === "levee") get().commitStructure(c);
    batching = false;
    set({ tool: was });
  },
  raiseLevee: (cells) => {
    const st = get();
    let touched: number[] = [];
    let surface = false, net = false;
    for (const c of cells) {
      const cmd = placeCommand(st.grid, LEVEE, c.x, c.y, {});
      if (!cmd) continue;
      touched = touched.concat(commit(st.grid, history, cmd));
      surface ||= touchesSurface(cmd);
      net ||= touchesNetwork(cmd);
    }
    if (!touched.length) return;
    if (water && surface) syncGround(water, st.grid);
    if (network && net) rebuildNet(network, st.grid);
    set({ revision: st.revision + 1, lastTouched: markDirty(st.grid, touched, true), ...historyMeta(), ...netMeta() });
  },
  moodOverlay: false,
  setMoodOverlay: (moodOverlay) => set({ moodOverlay }),
  earningsOverlay: false,
  setEarningsOverlay: (earningsOverlay) => set({ earningsOverlay }),
  waterOverlay: false,
  sewerView: false,
  setSewerView: (sewerView) => set({ sewerView }),
  setWaterOverlay: (waterOverlay) => set({ waterOverlay }),
  aiReport: null,
  // INTO COMMS: what it did while you were out, up till dismissed; each memo, a report from the AI. @see comms.store
  setAiReport: (aiReport) => {
    set({ aiReport });
    if (aiReport?.length) report("", { from: "ai", title: "While you were out, the AI", lines: aiReport, sticky: true });
  },
  aiMemos: [],
  pushAiMemo: (text) => {
    set((s) => ({ aiMemos: [...s.aiMemos, { text, at: Date.now() }].slice(-3) }));
    report(text, { from: "ai", title: "Memo from the AI" });
  },
  dismissAiMemos: () => set({ aiMemos: [] }),
  notice: null,
  lastBuild: null,
  undoLastBuild: () => {
    const st = get();
    // A PIPE TAKEN UP TO MOVE, still in hand: put down where it was, and no more. Put back with the run still in hand, the next click laid a second.
    if (st.stroke?.moved) { st.cancelStroke(); return; }
    if (!st.lastBuild || Date.now() - st.lastBuild.at > UNDO_WINDOW_MS) return;
    const g = st.grid, back = st.lastBuild.refund + loadsPaid(g);
    if (buildOrder) {
      // AN ORDER: its job called off, as Demolish calls it off — but for the money, which comes back.
      const road = orderedRoad(g), line = orderedLine(g), moved = buildOrder.moved;
      if (!road && !line) { set({ lastBuild: null, notice: { text: "Already under way", at: Date.now() } }); return; }
      if (road) applyRoadWrites(cancelRoadJobs(g, new Set(road.cells.filter((c) => c.fresh).map((c) => idx(g, c.x, c.y)))).writes);
      else g.lineJobs = g.lineJobs.filter((j) => j !== line);
      edited(g);
      set({ roadRev: get().roadRev + 1, lineRev: get().lineRev + 1 });
      takeBackNow(moved && canTakeBack(history, [moved]) ? [moved] : [], back);
      return;
    }
    // Only while each is still on the history, and nothing has been done since on its tiles.
    if (!canTakeBack(history, buildCmds)) { set({ lastBuild: null, notice: { text: "The map has changed since", at: Date.now() } }); return; }
    if (!buildCmds.every((cmd) => roadFits(g, cmd))) { set({ lastBuild: null, notice: { text: "Something stands where the road was", at: Date.now() } }); return; }
    takeBackNow(buildCmds, back);
  },
  callOffRaze: (c) => {
    const st = get(), g = st.grid;
    const s = inBounds(g, c.x, c.y) ? structureOf(g, c.x, c.y) : null;
    const j = s && g.razeJobs.find((q) => q.structure === s.id && !q.down && !q.loop);
    if (!s || !j) return false;
    if (j.paid) useMoneyStore.getState().increaseMoney(j.paid);
    // ITS MACHINES, those that have set out: they go home as from a job done. With none out, the job is simply gone.
    const out = j.plant ? RAZE_PLANT.slice(0, RAZE_PLANT.length - j.plant.queue.length) : [];
    if (j.plant && out.length) { j.plant.queue = []; j.plant.home = [...out]; j.plot = { x: s.x, y: s.y, w: s.w, h: s.h }; j.down = true; }
    else { g.razeJobs = g.razeJobs.filter((q) => q !== j); razeDoors.delete(j.id); }
    set({ lineRev: st.lineRev + 1 });
    return true;
  },
  mapHidden: false,
  setMapHidden: (mapHidden) => set({ mapHidden }),
  forgetHistory: () => { history = createHistory(); set({ ...historyMeta(), lastBuild: null }); },
  foundCafe: () => {
    const g = get().grid;
    (ladderOf(g) ?? startLadder(g)).open.add("cafe");
    get().giftShop("cafe", { x: g.w / 2, y: g.h / 2 });
  },
  giftShop: (sv, near, among) => {
    const st = get();
    if (giftShop(st.grid, sv, near, among) === null) return false;
    set({ revision: st.revision + 1 });
    return true;
  },
  giftAt: (defId, near) => {
    const st = get();
    const def = structureDef(defId);
    const spot = def && nearestSpot(st.grid, def, playRules(st.grid), near);
    const cmd = spot && placeCommand(st.grid, def!, spot.x, spot.y, playRules(st.grid));
    if (!cmd) return false;
    const touched = commit(st.grid, history, cmd);
    if (water && touchesSurface(cmd)) syncGround(water, st.grid);
    if (network && touchesNetwork(cmd)) rebuildNet(network, st.grid);
    history = createHistory();
    // (The ground told, as of any building: untold, the water beside it was drawn up its walls. @see markDirty)
    set({ revision: get().revision + 1, lastTouched: markDirty(st.grid, touched, true), ...historyMeta(), ...netMeta() });
    return true;
  },
  settleHousing: (owned, remote) => {
    // A FIXTURE'S HOUSES ARE AS IT BUILT THEM. It is a rig, not the company's
    // town, and spreading the company's six interns over it emptied every
    // house in the gallery back to a lot. @see startedOnFixture, buildProjects
    if (startedOnFixture()) return;
    get().housingMoved(settleHousing(get().grid, owned, remote));
  },
  housingMoved: (ids) => {
    if (!ids.length) return;
    const st = get();
    const cells: number[] = [];
    for (const id of ids) {
      const s = st.grid.structures.get(id);
      if (s) cells.push(idx(st.grid, s.x, s.y));
    }
    set({ revision: st.revision + 1, lastTouched: markDirty(st.grid, cells, false) });
  },
  foundEarnedProjects: (owned, features = new Set()) => {
    const st = get();
    // ONCE A MAP: after that, what is missing was pulled down by the player. @see Grid.founded
    if (st.grid.founded) return;
    st.grid.founded = true;
    const built = builtProjects(st.grid);
    const rules = st.playing ? playRules(st.grid) : {};
    let changed = false;
    for (const p of PROJECTS) {
      if (!alreadyEarned(p, owned, features) || built.has(p.id) || siteOf(st.grid, p)) continue;
      // ONLY A FIRST TIER OR A WING. A landmark's later tier rises over a
      // building that stands, and a guess here would build over it — it once
      // turned the Campus into the Agency, and the HQ into the Boardroom, for
      // leaders rehired and mandates kept from the last run. Dropped on its
      // own, it would count every tier under it built. @see tierBelow, tiersIn
      if (tierBelow(p.id)) continue;
      const def = structureDef(p.structure);
      // On its own land if it fits there; anywhere on the road if not.
      const spot = def && (nearestSpot(st.grid, def, rules) ?? (st.playing ? nearestSpot(st.grid, def, { needsRoad: true }) : null));
      const cmd = spot && placeCommand(st.grid, def!, spot.x, spot.y, rules);
      if (!cmd) continue;
      markDirty(st.grid, commit(st.grid, history, cmd), true);
      if (water && touchesSurface(cmd)) syncGround(water, st.grid);
      if (network && touchesNetwork(cmd)) rebuildNet(network, st.grid);
      changed = true;
    }
    // Not something to undo: the company already had it.
    if (changed) {
      history = createHistory();
      set({ revision: get().revision + 1, projectRev: get().projectRev + 1, ...historyMeta(), ...netMeta() });
    }
  },
  townPlace: (defId, x, y) => {
    const st = get();
    const def = structureDef(defId);
    const cmd = def && placeCommand(st.grid, def, x, y, playRules(st.grid));
    const added = cmd?.structures?.added ?? [];
    if (!cmd || onAiSite(added)) return null;
    // BUILT, as everything is in the game: the town's own, so nobody is billed for its loads. @see contracts TOWNS
    const built = st.playing && st.roadWorks ? contractBuild(defId, 0, Date.now()) : null;
    if (built) for (const s of added) s.build = { ...built };
    // Off the player's history: it is the town's, not theirs to take back.
    const touched = commit(st.grid, createHistory(), cmd);
    if (water && touchesSurface(cmd)) syncGround(water, st.grid);
    if (network && touchesNetwork(cmd)) rebuildNet(network, st.grid);
    set({ revision: st.revision + 1, lastTouched: markDirty(st.grid, touched, true), ...netMeta() });
    return added[0]?.id ?? null;
  },
  townClear: (id) => {
    const st = get();
    const cmd = demolishCommand(st.grid, id);
    if (!cmd) return;
    const touched = commit(st.grid, createHistory(), cmd);
    if (water && touchesSurface(cmd)) syncGround(water, st.grid);
    if (network && touchesNetwork(cmd)) rebuildNet(network, st.grid);
    set({ revision: st.revision + 1, lastTouched: markDirty(st.grid, touched, true), ...netMeta() });
  },
  setProjectPriority: (structureId, priority) => {
    const b = get().grid.structures.get(structureId)?.build;
    if (!b) return;
    b.priority = priority;
    set({ projectRev: get().projectRev + 1 });
  },
  lastTouched: [],
  // Counted, not assumed: a `?fixture=` builds its roads into the first grid
  // and never goes through `loadGrid`, so a nought here stayed nought.
  ...netMeta(),
  undoDepth: 0,
  redoDepth: 0,
  undoName: null,
  redoName: null,
  pickNudge: 0,
  setViewport: (viewport) => set({ viewport }),
  setHover: (hover) => set({ hover }),
  setHoverOpen: (hoverOpen) => { if (get().hoverOpen !== hoverOpen) set({ hoverOpen }); },
  setHoverBuilding: (hoverBuilding) => { if (get().hoverBuilding !== hoverBuilding) set({ hoverBuilding }); },
  // A LATCH, not a `set`: this fires on every pointer move with a fresh
  // object, and a store write is a React root pass. @see pointerSaw
  setPointer: (pointer) => pointerSaw(pointer),
  setDrawnBands: (drawnBands) => set({ drawnBands }),
  getWaterField: () => water,
  refreshWaterMeta: (counted) => {
    if (!water) return;
    // COUNTED ON THE DEVICE WHERE THERE IS ONE. Both of these used to be
    // walked out of the whole depth map every tick — four thousand tile means
    // and sixty five thousand column reads, for two integers in the corner of
    // the screen. The solver has the depths in registers while it is applying
    // them, so it counts there and the answer rides back in the reduction that
    // already comes down. @see createMeta
    const wet = counted ? counted.wet : wetTiles(water);
    const volume = Math.round(totalVolume(water, get().grid, counted?.water));
    // A LATCH AND NOT A `set`. Both of these change every frame while water is
    // moving, and a store write is a React root pass — which on a profile of
    // one pour was the biggest single thing in the trace. @see waterMetaSaw
    waterMetaSaw({ wet, volume });
  },
  toggleOverlay: (k) =>
    set((st) => ({ overlays: { ...st.overlays, [k]: !st.overlays[k] } })),
  setOpenEdge: (open) => {
    if (water) setWaterEdge(water, open);
    set({ openEdge: open });
  },
  setPickNudge: (pickNudge) => set({ pickNudge }),
  setGpuWater: (gpuWater) => set({ gpuWater }),
  applyFixture: (id) => {
    const { grid } = get();
    // A FRESH grid, not the current one mutated in place: the scene's build
    // effect keys on grid identity, so reusing the object would change the data
    // and render none of it. A fixture rewrites every cell, so a rebuild is
    // also the right cost — this is the load path, not the edit path.
    // Some fixtures are a SIZE as much as a shape — see `FIXTURE_SIZE`.
    const n = FIXTURE_SIZE[id];
    const next = createGrid(n ?? grid.w, n ?? grid.h);
    applyFixtureTo(next, id, GRASS);
    get().loadGrid(next);
  },

  resize: (w, h) => {
    history = createHistory();
    const grid = freshGrid(w, h);
    network = createNetwork(grid);
    water = createWaterField(grid);
    fleet = createFleet();
    traffic = createTraffic();
    town = createTown();
    works = createWorks();
    arrivals = createArrivals();
    exports_ = createExports();
    resetTrade();
    evolution = createEvolution();
    townServices = createTownServices();
    // And what is kept by a building's number — a strike, a farm's milk and its last pay — is this map's only. @see closuresOn, farmsOn
    closuresOn(grid); farmsOn(grid);
    // The services it has unlocked: as saved, or caught up on the first step. @see startLadder
    if (!ladderOf(grid)) startLadder(grid);
    setWaterEdge(water, get().openEdge);          // a new field, the same world
    dirty.clear();
    set({
      grid, hover: null, hoverOpen: null, hoverBuilding: null, stroke: null, pumpOffer: null,
      revision: 0, lastTouched: [], ...historyMeta(), ...netMeta(),
    });
  },

  // Any other tool, or any other building, puts down a site being chosen.
  setTool: (tool) => { dropStroke(); set({ tool, stroke: null, placingProject: null }); },
  setStructureDef: (structureDefId) => set({ structureDefId, placingProject: null }),
  // (A wood or a bed is laid out as an area; a row of trees or a hedge along a line.)
  setPlanting: (planting) => { dropStroke(); set({ planting, brush: planting === "row" || planting === "hedge" ? "line" : "rect", stroke: null }); },
  setFluidMaterial: (fluidMaterial) => set({ fluidMaterial }),
  setBrush: (brush) => { dropStroke(); set({ brush, stroke: null }); },
  setBrushRadius: (brushRadius) => set({ brushRadius }),
  setMaterial: (material) => set({ material }),
  setHeightStep: (heightStep) => set({ heightStep }),
  setLiftPipe: (liftPipe) => set({ liftPipe }),
  pipeSewer: false,
  setPipeSewer: (pipeSewer) => set({ pipeSewer }),
  dismissPumpOffer: () => set({ pumpOffer: null }),
  offerPump: (pumpOffer) => set({ pumpOffer }),
  setBerthFit: (id, berth, fit) => {
    const st = get(), s = st.grid.structures.get(id);
    const berths = s && !s.build ? structureDef(s.def)?.port?.berths : undefined;
    const f = fitting(fit);
    if (!s || !berths || berth < 0 || berth >= berths || f.id !== fit || !fitsTier(f, berths)) return;
    if (f.needs === "datacentre" && !dataCentreBuilt()) return;
    if (f.needs === "sewers" && !sewersOpen()) return;
    const next = Array.from({ length: berths }, (_, k) => fitting(s.fit?.[k]).id as string);
    next[berth] = f.id;
    s.fit = next;
    edited(st.grid);
    set({ revision: st.revision + 1, lastTouched: markDirty(st.grid, [idx(st.grid, s.x, s.y)], false) });
  },
  deleteMainAt: (c, stretch = false) => {
    const st = get();
    if (!inBounds(st.grid, c.x, c.y)) return;
    const { list, of } = findMains(st.grid);
    const net = list[of[idx(st.grid, c.x, c.y)]];
    if (!net) return;
    const b = new PatchBuilder(st.grid);
    // ONLY THE STRETCH: what it was joined to stays, capped where that leaves a loose end. @see deleteStretch
    const part = stretch ? stretchAt(st.grid, idx(st.grid, c.x, c.y)) : null;
    if (part) {
      for (const t of deleteStretch(st.grid, part)) {
        b.set("main", t.cell % st.grid.w, (t.cell / st.grid.w) | 0, t.main);
        b.set("mainEnd", t.cell % st.grid.w, (t.cell / st.grid.w) | 0, t.end);
      }
    } else for (const i of net.cells) {
      b.set("main", i % st.grid.w, (i / st.grid.w) | 0, 0);
      b.set("mainEnd", i % st.grid.w, (i / st.grid.w) | 0, 0);
    }
    const cmd = b.build("delete main");
    if (!cmd) return;
    commit(st.grid, history, cmd);
    // (As a pipe lifted with Demolish: Undo puts it back. @see undoLastBuild)
    recordBuild(cmd, 0, "delete");
    set({ revision: st.revision + 1, lookedAt: null, ...historyMeta() });
  },
  moveStretchAt: (c) => {
    const st = get(), g = st.grid;
    if (!inBounds(g, c.x, c.y)) return;
    const at = idx(g, c.x, c.y), part = stretchAt(g, at);
    if (!part || part.cells.length < 2) return;
    // THE END NEARER THE CLICK is the one that moves: the run starts again from the other.
    const k = part.cells.indexOf(at), far = k < part.cells.length / 2 ? part.cells[part.cells.length - 1] : part.cells[0];
    const sewer = (g.main[at] & MAIN_SEWER) !== 0;
    // (Its width goes with it: those of its tiles that were wide, but for an end that stays.)
    const wide = part.cells.filter((i) => g.main[i] & MAIN_BORE);
    get().deleteMainAt(c, true);
    movedCmd = peekUndo(history);
    const from = { x: far % g.w, y: (far / g.w) | 0 };
    set({ tool: sewer ? "sewer" : "pipe" });
    get().beginStroke(from);
    get().startPins();
    // (Put down before it is laid, or refused, the stretch goes back. @see dropStroke)
    set((s) => (s.stroke ? { stroke: { ...s.stroke, moved: true, wide: wide.filter((i) => !(g.main[i] & MAIN_BORE)).length } } : {}));
  },
  widenMainAt: (c, stretch = false) => {
    const st = get();
    if (!inBounds(st.grid, c.x, c.y)) return;
    const { list, of } = findMains(st.grid);
    const net = list[of[idx(st.grid, c.x, c.y)]];
    if (!net) return;
    const within = stretch ? stretchAt(st.grid, idx(st.grid, c.x, c.y))?.cells ?? net.cells : net.cells;
    const narrow = within.filter((i) => !(st.grid.main[i] & MAIN_BORE));
    if (!narrow.length) return;
    const price = boreCost(narrow.length);
    if (!spendForBuild(price)) { set({ notice: { text: `Not enough money to widen the main: ${formatCurrency(price.toNumber())}`, at: Date.now() } }); return; }
    const b = new PatchBuilder(st.grid);
    for (const i of narrow) b.set("main", i % st.grid.w, (i / st.grid.w) | 0, st.grid.main[i] | MAIN_BORE);
    const cmd = b.build("widen main");
    if (cmd) commit(st.grid, history, cmd);
    set({ revision: st.revision + 1, ...historyMeta() });
  },
  offerLit: null,
  setOfferLit: (offerLit) => { if (get().offerLit !== offerLit) set({ offerLit }); },
  callOffLine: (id) => {
    const g = get().grid, job = g.lineJobs.find((j) => j.id === id);
    if (!job) return;
    g.lineJobs = g.lineJobs.filter((j) => j !== job);
    edited(g);
    // A STRETCH BEING MOVED, none of it laid yet: back where it was. @see movedFor
    const moved = job.laid ? undefined : movedFor.get(job);
    if (moved && canTakeBack(history, [moved])) { forgetBuild(); takeBackNow([moved], 0); }
    set({ lineRev: get().lineRev + 1, lookedAt: null, ...undoMeta() });
  },
  deleteSewerAt: (c, stretch = false) => {
    const st = get(), g = st.grid;
    if (!inBounds(g, c.x, c.y)) return;
    const solve = solveSewers(g), net = solve.nets[solve.of[idx(g, c.x, c.y)]];
    if (!net) return;
    const part = stretch ? sewerStretchAt(g, idx(g, c.x, c.y)) : null, b = new PatchBuilder(g);
    for (const t of part ? deleteSewerStretch(g, part) : net.cells.map((cell) => ({ cell, sewer: 0, fit: 0 }))) {
      b.set("sewer", t.cell % g.w, (t.cell / g.w) | 0, t.sewer);
      b.set("sewerFit", t.cell % g.w, (t.cell / g.w) | 0, t.fit);
    }
    const cmd = b.build("delete sewer");
    if (!cmd) return;
    commit(g, history, cmd);
    recordBuild(cmd, 0, "delete");
    set({ revision: st.revision + 1, lookedAt: null, ...historyMeta() });
  },
  moveSewerAt: (c) => {
    const st = get(), g = st.grid;
    if (!inBounds(g, c.x, c.y)) return;
    const at = idx(g, c.x, c.y), part = sewerStretchAt(g, at);
    if (!part || part.cells.length < 2) return;
    const k = part.cells.indexOf(at), far = k < part.cells.length / 2 ? part.cells[part.cells.length - 1] : part.cells[0];
    const wide = part.cells.filter((i) => g.sewer[i] & SEWER_BORE);
    get().deleteSewerAt(c, true);
    movedCmd = peekUndo(history);
    set({ tool: "sewer" });
    get().beginStroke({ x: far % g.w, y: (far / g.w) | 0 });
    get().startPins();
    set((s) => (s.stroke ? { stroke: { ...s.stroke, moved: true, wide: wide.filter((i) => !(g.sewer[i] & SEWER_BORE)).length } } : {}));
  },
  widenSewerAt: (c, stretch = false) => {
    const st = get(), g = st.grid;
    if (!inBounds(g, c.x, c.y)) return;
    const solve = solveSewers(g), net = solve.nets[solve.of[idx(g, c.x, c.y)]];
    if (!net) return;
    const narrow = ((stretch && sewerStretchAt(g, idx(g, c.x, c.y))?.cells) || net.cells).filter((i) => !(g.sewer[i] & SEWER_BORE));
    if (!narrow.length) return;
    const price = boreCost(narrow.length);
    if (!spendForBuild(price)) { set({ notice: { text: `Not enough money to widen the sewer: ${formatCurrency(price.toNumber())}`, at: Date.now() } }); return; }
    const b = new PatchBuilder(g);
    for (const i of narrow) b.set("sewer", i % g.w, (i / g.w) | 0, g.sewer[i] | SEWER_BORE);
    const cmd = b.build("widen sewer");
    if (cmd) commit(g, history, cmd);
    set({ revision: st.revision + 1, ...historyMeta() });
  },
  acceptPump: () => {
    const st = get(), o = st.pumpOffer;
    if (!o) return;
    const i = idx(st.grid, o.x, o.y);
    if (st.grid.mainEnd[i] !== MAIN_END.intake) { set({ pumpOffer: null }); return; }
    // (At what a pump costs now: the offer may have stood a while. @see buildCost)
    const price = buildCost("pump") ?? new Decimal(0);
    if (!spendForBuild(price)) { set({ notice: { text: `Not enough money for a pump: ${formatCurrency(price)}`, at: Date.now() } }); return; }
    const b = new PatchBuilder(st.grid);
    b.set("mainEnd", o.x, o.y, MAIN_END.pump);
    const cmd = b.build("pump");
    if (cmd) commit(st.grid, history, cmd);
    set({ pumpOffer: null, revision: st.revision + 1, ...historyMeta() });
  },

  beginStroke: (at) =>
    set((st) => { const c = st.tool === "sewer" ? sewerPoint(st.grid, at) : st.tool === "pipe" ? mainPoint(st.grid, at) : at; return { stroke: { tool: st.tool, brush: st.brush, anchor: c, head: c, ...(st.tool === "sewer" && laysConnection(st.grid, c, c) ? { lateral: true } : {}) } }; }),

  // THE SEWER TOOL WORKS OUT WHAT IT IS LAYING as the stroke moves: a connection or a trunk. @see laysConnection
  updateStroke: (at) =>
    set((st) => {
      const s0 = st.stroke;
      if (!s0) return {};
      if (s0.tool === "pipe" && !s0.path && !s0.sewer) return { stroke: { ...s0, head: mainPoint(st.grid, at) } };
      if (s0.tool !== "sewer" || s0.path) return { stroke: { ...s0, head: at } };
      const c = sewerPoint(st.grid, at);
      const { lateral: _was, ...rest } = s0;
      return { stroke: { ...rest, head: c, ...(laysConnection(st.grid, s0.pins?.[0] ?? s0.anchor, c) ? { lateral: true } : {}) } };
    }),

  cancelStroke: () => { dropStroke(); set({ stroke: null }); },

  startPins: () => set((st) => (st.stroke && !st.stroke.pins ? { stroke: { ...st.stroke, pins: [st.stroke.anchor] } } : {})),
  pinStroke: () => set((st) => {
    const s0 = st.stroke;
    if (!s0?.pins) return {};
    const last = s0.pins[s0.pins.length - 1];
    return last.x === s0.head.x && last.y === s0.head.y ? {} : { stroke: { ...s0, pins: [...s0.pins, s0.head] } };
  }),
  unpinStroke: () => {
    const s0 = get().stroke;
    if (!s0?.pins) return;
    if (s0.pins.length > 1) set({ stroke: { ...s0, pins: s0.pins.slice(0, -1) } });
    else get().cancelStroke();
  },
  toggleStrokePump: () => set((st) => (st.stroke ? { stroke: { ...st.stroke, noPump: !st.stroke.noPump } } : {})),
  addManholeAt: (c) => {
    set({ stroke: { tool: "sewer", brush: "point", anchor: c, head: c } });
    get().endStroke();
  },
  laySuggestion: (stroke) => {
    // Its route given: ended as any stroke is, by the same planner at the same price. @see pipes/suggest
    // (Still the stretch taken up to be moved, if it is one: refused, it goes back, and its Undo puts both back.)
    const held = get().stroke;
    set({ stroke: { ...stroke, ...(held?.moved ? { moved: true, wide: held.wide } : {}) } });
    get().endStroke();
  },
  addStormDrainAt: (c) => {
    set({ stroke: { tool: "sewer", brush: "point", anchor: c, head: c, grate: true } });
    get().endStroke();
  },

  endStroke: () => {
    const st = get();
    const s0 = st.stroke;
    if (!s0) return;
    // A STRETCH BEING MOVED: laid as any run — and, refused, put back where it was; laid, its Undo puts both back.
    if (s0.moved) {
      const cmd = movedCmd, was = peekUndo(history), lines = st.grid.lineJobs.length;
      movedCmd = null;
      set({ stroke: { ...s0, moved: undefined } });
      get().endStroke();
      // (Refused, a run laid by clicks is still in hand, and still the stretch being moved.)
      const held = get().stroke;
      if (held) { movedCmd = cmd; set({ stroke: { ...held, moved: true } }); return; }
      if (cmd && buildOrder && st.grid.lineJobs.length > lines) {
        buildOrder.moved = cmd;
        const job = orderedLine(st.grid);
        if (job) movedFor.set(job, cmd);
      }
      else if (cmd && peekUndo(history) === was && canTakeBack(history, [cmd])) takeBackNow([cmd], 0);
      return;
    }
    /** A PIPE NOT LAID, and why. One laid by clicks stays in hand, every corner of it: only the last click was wrong. */
    const refusePipe = (text: string) => set({ stroke: st.playing && s0.pins && !s0.path && !relaying && !aiActing() ? s0 : null, notice: { text, at: Date.now() } });
    // JOINED TO NOTHING at either end, it is not the player's to pay for: a drag gone astray. (A route given whole was meant.) @see strokeVerdict
    if ((s0.tool === "pipe" || s0.tool === "sewer") && !s0.path && st.playing && !relaying && !aiActing()) {
      const v = strokeVerdict(st.grid, water, s0, mainWet(st.grid));
      if (v.state === "loose") { refusePipe(v.text!); return; }
    }
    // What a road stroke cost, for taking it back. @see undoLastBuild
    let roadPaid = 0, roadHalf: ReturnType<typeof spendWallet> = null, roadFelled: ReturnType<typeof payFelling> | null = null;
    /** Cells whose ground a road stroke moved. @see gradeRoad */
    const graded: { x: number; y: number }[] = [];
    let dredged: { x: number; y: number }[] = [];
    // DEMOLISH ON A PIPE OR A ROAD lifts it. @see demolishLifts
    // In the editor a pipe only: Demolish there has never taken up a road.
    // A ROAD STILL BEING BUILT, under Demolish or the road's eraser: its job is cancelled and what is not open of it
    // taken up. The loads it has had are spent. @see cancelRoadJobs
    /**
     * BUILT, NOT BOUGHT, in the game: a main, a sewer or a channel dragged by the player is ORDERED — a job along
     * these cells, nothing paid now — and laid by this same stroke, again, when the job is done. Not the AI's, which
     * lays at once; nor that second laying itself. @see lines/jobs, stepLineWorks
     */
    const orderLine = (kind: LineKind, along: readonly { x: number; y: number }[], price: number, as: Stroke = s0): boolean => {
      if (!st.playing || !st.roadWorks || aiActing() || relaying || !along.length || !(price > 0)) return false;
      st.grid.lineJobs.push(newLine(st.grid.nextLineJob++, kind, along, { ...as }, price, Date.now()));
      // (Its tiles and its port are spoken for from now: whoever keeps an answer about the map asks again.)
      edited(st.grid);
      recordOrder("line", st.grid.lineJobs[st.grid.lineJobs.length - 1].id);
      set({ stroke: null, lineRev: get().lineRev + 1 });
      return true;
    };
    // A LINE STILL BEING LAID, under Demolish or the eraser: its job is called off. The loads it has had are spent.
    if ((s0.tool === "demolish" || s0.tool === "eraseRoad") && st.grid.lineJobs.length) {
      const hit = new Set(strokeCells(st.grid, { ...s0, brush: "line" }).map((c) => c.y * st.grid.w + c.x));
      // (One laid already, its crews only packing up, is a pipe like any other. @see LineJob.finished)
      const left = st.grid.lineJobs.filter((j) => j.finished || !j.cells.some((c) => hit.has(c.y * st.grid.w + c.x)));
      if (left.length !== st.grid.lineJobs.length) { st.grid.lineJobs = left; edited(st.grid); set({ stroke: null, lineRev: get().lineRev + 1, ...undoMeta() }); return; }
    }
    if ((s0.tool === "demolish" || s0.tool === "eraseRoad") && st.grid.roadJobs.length) {
      const hit = new Set(strokeCells(st.grid, { ...s0, brush: "line" }).map((c) => c.y * st.grid.w + c.x));
      const { writes, cancelled } = cancelRoadJobs(st.grid, hit);
      if (cancelled.length) {
        applyRoadWrites(writes);
        set({ stroke: null, roadRev: get().roadRev + 1, ...undoMeta() });
        return;
      }
    }
    const under = s0.tool === "demolish" ? demolishLifts(st.grid, s0.anchor) : null;
    const lifts = st.playing || under === "pipe" ? under : null;
    if (lifts) {
      const kept = st.liftPipe;
      set({ tool: "eraseRoad", liftPipe: lifts === "pipe", stroke: { ...s0, tool: "eraseRoad", brush: "line" } });
      try { get().endStroke(); } finally { set({ tool: "demolish", liftPipe: kept }); }
      return;
    }
    // PLANTING: saplings, a hedge or a bed on every cell of the stroke that will take it, paid for in the game. @see vegetation/tend
    if (s0.tool === "plant") {
      const what = st.planting, ok = plantable(st.grid, st.palette, strokeCells(st.grid, s0), what);
      if (!ok.length) { set({ stroke: null }); return; }
      if (st.playing) {
        const price = plantCost(what, ok.length);
        if (!spendForBuild(price)) { set({ stroke: null, notice: { text: `Not enough money to plant: ${formatCurrency(price.toNumber())}`, at: Date.now() } }); return; }
      }
      plant(st.grid, st.palette, ok, what);
      set({ stroke: null });
      return;
    }
    // DELETE ON TREES, where nothing is built: felled to stumps, at a price, their timber sold. @see payFelling
    if (s0.tool === "demolish" && st.playing && structureAt(st.grid, s0.anchor.x, s0.anchor.y) < 0) {
      const open = strokeCells(st.grid, { ...s0, brush: "line" }).filter((c) => structureAt(st.grid, c.x, c.y) < 0 && st.grid.paved[c.y * st.grid.w + c.x] === VOID_MATERIAL);
      const f = fellingFor(st.grid, st.palette, open);
      if (f) {
        if (!canAfford(fellCost(f.trees))) { set({ stroke: null, notice: { text: `Not enough money to clear ${f.trees} tree${f.trees === 1 ? "" : "s"}: ${formatCurrency(fellCost(f.trees).toNumber())}`, at: Date.now() } }); return; }
        payFelling(st.grid, st.palette, f, undefined, false);
        set({ stroke: null });
        return;
      }
    }
    // A STRUCTURE is placed at one cell by one command, so it skips the stroke
    // machinery — brush size and drag shape mean nothing to it.
    // LOTS GO DOWN IN A LINE: dragged along a street, a lot on every cell of
    // the drag that will take one, each paid for, until the money runs out.
    // @see lotLine
    if (isStructureTool(s0.tool)) {
      // DEMOLISH AGAIN ON ONE ORDERED DOWN calls it off: the player's own click, not a card's or the AI's. @see callOffRaze
      if (s0.tool === "demolish" && st.playing && !aiActing() && !relaying && get().callOffRaze(s0.head)) { set({ stroke: null }); return; }
      const line = lotLine(st, s0);
      if (!line) { get().commitStructure(s0.head); return; }
      let placed = 0;
      // A fresh build to take back: the row, not the row and what came before.
      forgetBuild();
      set({ lastBuild: null });
      batching = true;
      for (const c of line) {
        const before = get().grid.structures.size;
        get().commitStructure(c);
        if (get().grid.structures.size > before) placed++;
        else if (/Not enough money/.test(get().notice?.text ?? "")) break;
      }
      batching = false;
      // Some cells along a street will not take a lot — a road, a building —
      // and that is not news if others did.
      if (placed > 0 && !/Not enough money/.test(get().notice?.text ?? "")) set({ notice: null });
      return;
    }
    // A BOAT goes on the water under the click, or the one there comes off.
    // Live state like the water: not an edit, and nothing to undo. @see fleet
    if (s0.tool === "boat") {
      const cols = water?.columns;
      if (cols && !removeBoatNear(fleet, s0.head.x, s0.head.y)) {
        addBoat(fleet, cols, s0.head.x, s0.head.y);
      }
      set({ stroke: null, boatRev: st.boatRev + 1 });
      return;
    }

    const cells = strokeFootprint(st.grid, s0, st.brushRadius);
    const b = new PatchBuilder(st.grid);
    /** A NEW TILE OF A PIPE BEING MOVED goes in wide while there is width of the old one left to give. @see Stroke.wide */
    let wide = s0.wide ?? 0;
    const keepsWide = (there: boolean) => !there && wide > 0 && wide-- > 0;
    // The tool decides which cells; this decides what to write.
    if (isHeightTool(s0.tool)) {
      for (const wr of heightWrites(st.grid, cells, s0.tool, { step: st.heightStep })) {
        b.set("height", wr.x, wr.y, wr.value);
      }
    } else if (isSlopeTool(s0.tool)) {
      // The brush says WHERE; the ground says which way and how far.
      for (const c of cells) {
        b.set("ramp", c.x, c.y,
          s0.tool === "unslope" ? RAMP.NONE : derivedSlope(st.grid, c.x, c.y));
      }
    } else if (isSourceTool(s0.tool)) {
      // A rate, and a layer write like any other brush — which is what makes a
      // spring undoable and saveable while the water it produces is neither.
      for (const c of cells) {
        b.set("source", c.x, c.y, s0.tool === "spring" ? SOURCE_RATE : -SOURCE_RATE);
        if (s0.tool === "spring") b.set("fluid", c.x, c.y, st.fluidMaterial);
      }
    } else if (s0.tool === "sewer") {
      // THE SEWER TOOL: a trunk laid underground along the drag, its fittings
      // and manholes put by the plan, paid for by its depth, spans and lift
      // stations — all or none; or, a click on one laid already, a manhole
      // there, free. In the editor, free. @see planSewer, planNode
      // A LATERAL: an above-ground sewer from a slop port into a manhole, priced as pipe. @see planLateral
      const g = st.grid;
      const refuse = refusePipe;
      /** A connection's tiles, as the plan has them. */
      const layConnection = (cells: LateralPlan["cells"]) => {
        const mark = (aiActing() ? MAIN_AI : 0) | MAIN_SEWER;
        for (const c of cells) {
          const i = idx(g, c.x, c.y);
          b.set("main", c.x, c.y, g.main[i] | c.join | (hasMain(g, i) ? 0 : mark) | (s0.lateral && keepsWide(hasMain(g, i)) ? MAIN_BORE : 0));
          if (c.end) b.set("mainEnd", c.x, c.y, c.end);
          else if (c.join && g.mainEnd[i] === MAIN_END.cap) b.set("mainEnd", c.x, c.y, 0);
        }
      };
      if (s0.lateral) {
        const lat = lateralStrokePlan(g, s0, mainWet(g))?.plan ?? { refused: "Run it from a workplace to a manhole" };
        if ("refused" in lat) { refuse(lat.refused); return; }
        const price = pipeCost(lat.fresh);
        if (orderLine("drain", lat.cells, price.toNumber())) return;
        if (st.playing && !relaying && price.gt(0) && !spendForBuild(price)) {
          refuse(`Not enough money for ${lat.fresh} tiles of connection: ${formatCurrency(price.toNumber())}`);
          return;
        }
        layConnection(lat.cells);
      }
      const plan = s0.lateral ? undefined : sewerStrokePlan(g, s0, mainWet(g), aiActing());
      if (s0.lateral) {
        // Laid above.
      } else if (!plan) {
        if (s0.grate) {
          // A STORM DRAIN: the grate, and the manhole under it if there was none.
          const d = planStormDrain(g, s0.head);
          if ("refused" in d) { refuse(d.refused); return; }
          if (!d.manhole) b.set("sewerFit", s0.head.x, s0.head.y, SEWER_FIT.node);
          b.set("sewer", s0.head.x, s0.head.y, g.sewer[d.cell] | SEWER_GRATE);
        } else {
          const n = planNode(g, s0.head);
          if ("refused" in n) { refuse(n.refused); return; }
          b.set("sewerFit", s0.head.x, s0.head.y, SEWER_FIT.node);
        }
      } else {
        const refused = "refused" in plan ? plan.refused : plan.problem?.reason;
        if (refused || "refused" in plan) { refuse(refused ?? ""); return; }
        if (orderLine("sewer", plan.cells, plan.price)) {
          // (Its manholes, where the plan puts them: they go in with its pipe.)
          const job = st.grid.lineJobs[st.grid.lineJobs.length - 1];
          job.marks = plan.cells.flatMap((c, k) => { const i = idx(g, c.x, c.y); return plan.staged.sewerFit[i] !== 0 && plan.staged.sewerFit[i] !== g.sewerFit[i] ? [k] : []; });
          return;
        }
        if (st.playing && !relaying && plan.price > 0 && !spendForBuild(new Decimal(plan.price))) {
          refuse(`Not enough money for ${plan.fresh} tiles of sewer: ${formatCurrency(plan.price)}`);
          return;
        }
        // What the plan staged, on its tiles: their joins, fittings and manholes.
        for (const c of plan.cells) {
          const i = idx(g, c.x, c.y);
          if (plan.staged.sewer[i] !== g.sewer[i]) b.set("sewer", c.x, c.y, plan.staged.sewer[i] | (keepsWide(hasSewer(g, i)) ? SEWER_BORE : 0));
          if (plan.staged.sewerFit[i] !== g.sewerFit[i]) b.set("sewerFit", c.x, c.y, plan.staged.sewerFit[i]);
        }
        // Dragged to a workplace: its connection into the trunk's end, with it. @see sewerStrokePlan
        if (plan.connect) layConnection(plan.connect.cells);
      }
    } else if (isPipeTool(s0.tool)) {
      // THE PIPE TOOL, in the game and in the editor alike — there it costs nothing: a WATER MAIN, routed from where the drag
      // went down to where it is — or along a route given — its ends fitted
      // to what they reach, paid a tile at a time for the new tiles and for a
      // pump if it has one. All or none. @see planMain, routeMain, pipeCost
      // A SEWER the same way, priced alike, its cells marked as one. @see previewSewer
      const wet = mainWet(st.grid), sewer = !!s0.sewer;
      const what = sewer ? "sewer" : "main";
      // The same working-out the ghost and the card showed: its route through its pins, its pump, its whole price. @see mainStroke
      const m = sewer ? null : mainStroke(st.grid, water, s0, wet, !aiActing());
      const route = m ? m.route : strokeRoute(st.grid, s0, wet, "connection");
      if (!route) { refusePipe(orderInTheWay(st.grid, s0, wet, sewer ? "connection" : "main") ? ORDER_IN_WAY : `No way through for a ${what}: round buildings, off the water`); return; }
      const plan = m ? (m.refused ? { refused: m.refused } : { cells: m.cells }) : planMain(st.grid, route, wet, false, true);
      if ("refused" in plan) { refusePipe(plan.refused); return; }
      const fresh = m ? m.fresh : previewSewer(st.grid, plan.cells).fresh;
      const price = pipeCost(fresh).plus(m ? m.price.pump : 0);
      // (Ordered as it was worked out: with its pump or without, its route as given.)
      if (orderLine(sewer ? "drain" : "main", route, price.toNumber(), { ...s0, pump: m ? m.pump : s0.pump, noPump: m ? !m.pump : s0.noPump })) return;
      if (st.playing && !relaying && price.gt(0) && !spendForBuild(price)) {
        refusePipe(`Not enough money for ${fresh} tiles of ${what}${m?.pump ? " and its pump" : ""}: ${formatCurrency(price.toNumber())}`);
        return;
      }
      // The AI's own mains are marked, to be drawn in its violet; a sewer's, as a sewer.
      const mark = (aiActing() ? MAIN_AI : 0) | (sewer ? MAIN_SEWER : 0);
      for (const c of plan.cells) {
        const i = idx(st.grid, c.x, c.y);
        b.set("main", c.x, c.y, st.grid.main[i] | c.join | (hasMain(st.grid, i) ? 0 : mark) | (keepsWide(hasMain(st.grid, i)) ? MAIN_BORE : 0));
        if (c.end) b.set("mainEnd", c.x, c.y, c.end);
        // CARRIED ON FROM AN OPEN END: its cap comes off, the run going through. @see planMain
        else if (c.join && st.grid.mainEnd[i] === MAIN_END.cap) b.set("mainEnd", c.x, c.y, 0);
      }
    } else if (s0.tool === "eraseRoad" && st.liftPipe) {
      // LIFTING PIPE, not road: the mains on these tiles come up, and a
      // neighbour left with an open end is capped. @see demolishLifts
      const on = new Set(cells.map((c) => idx(st.grid, c.x, c.y)));
      for (const c of cells) {
        const i = idx(st.grid, c.x, c.y);
        if (!st.grid.main[i] && !st.grid.mainEnd[i]) continue;
        b.set("main", c.x, c.y, 0);
        b.set("mainEnd", c.x, c.y, 0);
        for (const [side, [dx, dy]] of Object.entries(NEIGHBOUR) as [keyof typeof DIR, [number, number]][]) {
          const nx = c.x + dx, ny = c.y + dy;
          if (!inBounds(st.grid, nx, ny)) continue;
          const j = idx(st.grid, nx, ny);
          // Read as staged: two lifted tiles may share a neighbour.
          const had = b.peek("main", nx, ny);
          if (on.has(j) || !had) continue;
          const back = DIR[({ N: "S", S: "N", E: "W", W: "E" } as const)[side]];
          if (!(had & back)) continue;
          b.set("main", nx, ny, had & ~back);
          if (!b.peek("mainEnd", nx, ny)) b.set("mainEnd", nx, ny, MAIN_END.cap);
        }
      }
    } else if (isWaterTool(s0.tool)) {
      // Water is LIVE state, not a layer, so pouring is not a cell patch — see
      // `water/field`. The `fluid` layer still records what was poured where,
      // which is what a saved map needs; the depth is the simulation's.
      const w = water;
      for (const c of cells) {
        if (s0.tool === "drainWater") {
          if (w) drainAt(w, c.x, c.y, Infinity);
          b.set("fluid", c.x, c.y, DRY);
        } else {
          if (w) pourAt(w, c.x, c.y, POUR_AMOUNT, st.fluidMaterial, st.grid);
          b.set("fluid", c.x, c.y, st.fluidMaterial);
        }
      }
    } else if (s0.tool === "dredge") {
      // THE RIVER BED, a half step down along the drag — paid a tile, the
      // whole stroke or none of it. The water does the rest. @see dredgeCells
      dredged = dredgeCells(st.grid, cells);
      if (!dredged.length) { set({ stroke: null, ...(st.playing ? { notice: { text: "Dredge a river bed", at: Date.now() } } : {}) }); return; }
      if (st.playing) {
        const price = dredgeCost(dredged.length);
        if (orderLine("dredge", dredged, price.toNumber())) return;
        if (!relaying && !spendForBuild(price)) {
          set({ stroke: null, notice: { text: `Not enough money to dredge ${dredged.length} tiles: ${formatCurrency(price.toNumber())}`, at: Date.now() } });
          return;
        }
      }
      for (const c of dredged) b.set("height", c.x, c.y, st.grid.height[idx(st.grid, c.x, c.y)] - 1);
    } else if (isRoadTool(s0.tool)) {
      const value = s0.tool === "eraseRoad" ? VOID_MATERIAL : PAVED_MATERIAL;
      // ROAD COSTS MONEY in the game, a tile at a time — new tiles only, and
      // the whole stroke or none of it. Lifting road is free. @see roadCost
      // THE AI'S STREETS, from the Overseer on: its district's roads are its
      // to lay and lift, while it does, and the player's road tools stop at its edge.
      // Not on The Model's own runs, nor for the AI itself. @see aiDistrict
      if (st.playing && !aiActing() && aiHoldsRoads()) {
        const d = aiDistrict(st.grid, stageNow().stage);
        if (cells.some((c) => inDistrict(d, c.x, c.y))) {
          set({ stroke: null, notice: { text: "The AI's streets", at: Date.now() } });
          return;
        }
      }
      // NOT OVER A SEWER CONNECTION: it lies on open ground, as a building does not stand on a trunk. @see planLateral
      if (st.playing && s0.tool === "paintRoad" && cells.some((c) => (st.grid.main[c.y * st.grid.w + c.x] & MAIN_SEWER) !== 0 && st.grid.paved[c.y * st.grid.w + c.x] === VOID_MATERIAL)) {
        set({ stroke: null, ...(aiActing() ? {} : { notice: { text: "A road can't go over a sewer connection", at: Date.now() } }) });
        return;
      }
      // THE TREES IN ITS WAY, on new tiles: felled as it is ordered or laid, at a price. @see payFelling
      const roadFell = st.playing && s0.tool === "paintRoad" && !aiActing() ? fellingFor(st.grid, st.palette, cells.filter((c) => st.grid.paved[c.y * st.grid.w + c.x] === VOID_MATERIAL)) : null;
      if (roadFell && !canAfford(fellCost(roadFell.trees))) {
        set({ stroke: null, notice: { text: `Not enough money to clear ${roadFell.trees} tree${roadFell.trees === 1 ? "" : "s"}: ${formatCurrency(fellCost(roadFell.trees).toNumber())}`, at: Date.now() } });
        return;
      }
      // IN THE GAME A ROAD IS ORDERED, not laid: a job along the line, built over time and opened a length at a
      // time. Graded now, on the map as it will be, and refused now if it cannot be built. @see orderRoad
      // The AI's roads as the player's: it orders them, and waits for them as anyone does.
      if (st.playing && st.roadWorks && gradeStroke(st.grid, s0, st.brushRadius)) {
        const got = orderRoad(st.grid, strokeCells(st.grid, s0));
        if ("refused" in got) { set({ stroke: null, ...(aiActing() ? {} : { notice: { text: got.refused.why, at: Date.now() } }) }); return; }
        if ("nothing" in got) { set({ stroke: null }); return; }
        const fresh = got.job.cells.filter((c) => c.fresh);
        // NOTHING IS PAID AT THE ORDER: its materials are, a load at a time as each is sent — what a road of its
        // tiles has always cost, in all. The partnership's share of a road in its district comes from its wallet now.
        const share = playerShare(st.grid, fresh.map((c) => ({ x: c.x, y: c.y, w: 1, h: 1 })));
        got.job.cost = roadCost(fresh.length).times(share).toNumber();
        const half = fresh.length > 0 && share < 1 ? spendWallet(roadCost(fresh.length).toNumber() * (1 - share)) : null;
        got.job.at = Date.now();
        takeOn(st.grid, got);
        recordOrder("road", got.job.id);
        recordWith(roadFell && payFelling(st.grid, st.palette, roadFell, undefined, true), half);
        // The map has changed for whoever asks whether it did: an order is something done. @see build-actions withTool
        edited(st.grid);
        set({ stroke: null, roadRev: get().roadRev + 1, revision: get().revision + 1 });
        return;
      }
      // A ROAD GRADES ITS OWN GROUND: the hill cut and filled under it, in this command. @see gradeRoad
      const grade = gradeStroke(st.grid, s0, st.brushRadius);
      if (grade?.blocked.length) {
        set({ stroke: null, ...(aiActing() ? {} : { notice: { text: grade.why, at: Date.now() } }) });
        return;
      }
      if (st.playing && s0.tool === "paintRoad") {
        const fresh = cells.filter((c) => st.grid.paved[c.y * st.grid.w + c.x] === VOID_MATERIAL).length;
        // THE PARTNERSHIP pays half of a road in its district, from its wallet. @see playerShare
        const share = playerShare(st.grid, cells.map((c) => ({ x: c.x, y: c.y, w: 1, h: 1 })));
        const price = roadCost(fresh).times(share);
        if (fresh > 0 && !spendForBuild(price)) {
          set({ stroke: null, notice: { text: `Not enough money for ${fresh} tiles of road: ${formatCurrency(price.toNumber())}`, at: Date.now() } });
          return;
        }
        // (Only once the player's half is paid: a road refused takes nothing from either.)
        if (fresh > 0 && share < 1) roadHalf = spendWallet(roadCost(fresh).toNumber() * (1 - share));
        if (fresh > 0) roadPaid = price.toNumber();
      }
      if (roadFell) roadFelled = payFelling(st.grid, st.palette, roadFell, undefined, true);
      for (const m of grade?.moved ?? []) { b.set("height", m.x, m.y, m.to); graded.push({ x: m.x, y: m.y }); }
      // OVER WATER, A BRIDGE: the deck laid with the road on it; and a bridge's road lifted, its deck with it.
      for (const d of grade?.decks ?? []) { b.set("deck", d.x, d.y, 1); b.set("deckZ", d.x, d.y, d.z); }
      if (s0.tool === "eraseRoad") for (const c of cells) if (st.grid.deck[c.y * st.grid.w + c.x] !== 0) { b.set("deck", c.x, c.y, 0); b.set("deckZ", c.x, c.y, 0); }
      for (const c of cells) b.set("paved", c.x, c.y, value);
    } else {
      const value = s0.tool === "erase" ? VOID_MATERIAL : st.material;
      for (const c of cells) b.set("terrain", c.x, c.y, value);
    }
    // A TERRAIN SLOPE already placed follows the ground it is on. Placing one
    // stays deliberate — nothing here creates a slope that was not asked for —
    // but leaving an existing one at its old direction and rise after the
    // ground moved under it draws a tilt the heightmap does not have.
    //
    // ONLY WHERE THE GROUND OR THE ROAD COULD HAVE MOVED: a slope follows the
    // heights, and a paved cell is left to the road. Every other tool changes
    // neither, and asked anyway this walked the footprint and its neighbours
    // to find nothing — on a pour dragged over a 128 tile map, part of a 30 ms
    // hitch on letting go. @see derivedSlope
    if (!isSlopeTool(s0.tool) && (isHeightTool(s0.tool) || isRoadTool(s0.tool))) {
      for (const c of heightDirtyCells(st.grid, cells)) {
        const i = c.y * st.grid.w + c.x;
        if (st.grid.ramp[i] === RAMP.NONE || st.grid.paved[i] !== VOID_MATERIAL) continue;
        b.set("ramp", c.x, c.y, derivedSlope(st.grid, c.x, c.y));
      }
    }

    // RAMPS ARE DERIVED, and derived INSIDE this command so undo reverses the
    // road and the ramp together. `b.peek` reads the staged edit rather than
    // the grid, which has not been written yet.
    // A slope tool writes `ramp` itself, so it must not then be overwritten by
    // the road derivation — which would clear it, there being no road here.
    //
    // NOT FOR WATER, which it used to be: a road ramp is a function of the
    // paved layer and the heights, and pouring or draining writes neither — it
    // writes `fluid`. Asked anyway, a pour over a 128 tile map re-derived every
    // cell's ramp and its neighbours' to get the same answers, 12 to 32 ms of
    // the hitch on letting go. @see rampNeed
    if (!isSlopeTool(s0.tool) && (isRoadTool(s0.tool) || isHeightTool(s0.tool))) {
      const read = readerFor(b, st.grid);
      // And round a ramp a junction levelled, which can lie off the stroke. @see gradeRoad
      for (const c of heightDirtyCells(st.grid, graded.length ? [...cells, ...graded] : cells)) {
        b.set("ramp", c.x, c.y, derivedRamp(read, c.x, c.y));
      }
    }

    const cmd = b.build(strokeLabel(s0, cells.length));
    if (!cmd) { set({ stroke: null }); return; }   // no-op click adds no history
    const touched = commit(st.grid, history, cmd);
    // DREDGED: the standing water is that much deeper over the bed. @see steadyRivers
    for (const c of dredged) st.grid.pool[idx(st.grid, c.x, c.y)]++;
    if (dredged.length) edited(st.grid);
    if (roadPaid > 0) { recordBuild(cmd, roadPaid); recordWith(roadFelled, roadHalf); }
    // ROAD OR PIPE LIFTED BY THE PLAYER can be put back, as a build can be taken back: nothing to refund. @see undoLastBuild
    else if (s0.tool === "eraseRoad" && !relaying) recordBuild(cmd, 0, "delete");
    // The columns stand on the terrain, so the terrain moving moves them. Done
    // after the commit, on the grid the command actually produced.
    if (water && touchesSurface(cmd)) syncGround(water, st.grid);
    // The graph reconciles to the grid AFTER the write. Only painting road is
    // purely additive; everything else can remove a link, and union-find has no
    // split, so it refloods.
    if (network && touchesNetwork(cmd)) {
      applyEdit(network, st.grid, touchedCells(st.grid, touched), s0.tool !== "paintRoad");
    }
    // A height change alters how the NEIGHBOURS render — a column belongs to
    // the taller cell but exists because of the shorter one — so the dirty set
    // is widened before the renderer sees it. Terrain edits are local.
    set({
      stroke: null,
      revision: st.revision + 1,
      // a ramp changes the surface height across the cell, so the neighbours
      // that look onto it need re-syncing just as a height edit does
      // (Water poured or drained is the simulation's: nothing drawn from the grid changed, so no cell is handed to
      // the renderer to reconcile — it was going over every road's look and the ground round each cell for it.)
      lastTouched: isWaterTool(s0.tool) ? touchedCells(st.grid, touched) : markDirty(st.grid, touched, isHeightTool(s0.tool) || isRoadTool(s0.tool)),
      ...historyMeta(), ...netMeta(),
    });
  },

  /**
   * Place or demolish at one cell, as a single undoable command.
   *
   * Separate from `endStroke` rather than a branch inside it: nothing about a
   * structure edit goes through `strokeFootprint`, and the two share only the
   * commit-and-mark tail. The network is refloodable from here too — levelling
   * a footprint can sever a road that ran across it.
   */
  commitStructure: (c) => {
    const st = get();
    // A PROJECT'S SITE, being laid out: placed like its building, with the
    // build record on it, and nothing paid — materials are paid for as they
    // are sent. @see startSiteCommand
    const project = st.placingProject ? projectDef(st.placingProject) : null;
    if (project && st.tool === "placeStructure" && st.structureDefId === project.structure) {
      const busy = st.playing ? projectUnderWay(st.grid) : null;
      if (busy) {
        set({ stroke: null, placingProject: null, tool: "inspect", notice: { text: `One project at a time: ${busy.name} first`, at: Date.now() } });
        return;
      }
      const siteRules = {
        ...(st.playing ? { ...playRules(st.grid), near: true } : {}),
        ...(water && (structureDef(project.structure)?.placement?.riverside || structureDef(project.structure)?.placement?.nearRiver)
          ? { rivers: mapRiver(st.grid, tileDepthOf(water.columns)) } : {}),
      };
      // Priced off the income now, in play; the editor never charges.
      const cmd = startSiteCommand(st.grid, project, c.x, c.y, siteRules, Date.now(), st.playing ? incomeNow() : 0);
      if (!cmd) {
        const def = structureDef(project.structure);
        const why = refusalText(def ? validatePlacement(st.grid, def, c.x, c.y, siteRules) : {}, project.structure);
        set({ stroke: null, ...(st.playing ? { notice: { text: why, at: Date.now() } } : {}) });
        return;
      }
      const touched = commit(st.grid, history, cmd);
      // THE TREES UNDER IT, felled as the ground is cleared, and nothing asked for it: a landmark's site is free to lay out. @see PlaceReadout
      const cells = (cmd.structures?.added ?? []).flatMap(footprintCells);
      if (st.playing && fellingFor(st.grid, st.palette, cells)) fell(st.grid, st.palette, cells, true);
      if (water && touchesSurface(cmd)) syncGround(water, st.grid);
      if (network && touchesNetwork(cmd)) rebuildNet(network, st.grid);
      set({
        stroke: null, placingProject: null, tool: "inspect",
        revision: st.revision + 1, projectRev: st.projectRev + 1,
        lastTouched: markDirty(st.grid, touched, true),
        ...historyMeta(), ...netMeta(),
      });
      return;
    }
    const def = structureDef(st.structureDefId);
    const demolishing = st.tool === "demolish";
    // THE GAME'S RULES, NOT THE EDITOR'S. Frontage is a rule of play; the
    // editor has to stay able to author a building anywhere. @see PlaceRules
    // CLICKING A BUILDING THAT HAS A NEXT TIER upgrades it, whatever is
    // selected: a seaport grows into the next seaport where it stands. @see upgradeCommand
    // (A click, not a dragged row of lots or wall crossing it: there the cell is taken, as any other building's. @see lotLine)
    const under = structureAt(st.grid, c.x, c.y);
    const upgrade = !demolishing && !batching && under >= 0
      ? structureDef(structureDef(st.grid.structures.get(under)?.def ?? "")?.upgradesTo ?? "")
      : null;
    const target = upgrade ?? def;
    const rules = {
      ...(st.playing ? { ...playRules(st.grid), near: true } : {}),
      // THE RIVERS AS THEY STAND, for a building that must be on a bank. A
      // fact about the building, so the editor obeys it too. @see riverside
      ...(water && (target?.placement?.riverside || target?.placement?.nearRiver)
        ? { rivers: mapRiver(st.grid, tileDepthOf(water.columns)) } : {}),
    };
    // (A landmark's next tier called off, in the game: only that tier's site goes. @see stepDownCommand)
    const cmd = demolishing
      ? (st.playing ? stepDownCommand(st.grid, under) : null) ?? demolishCommand(st.grid, under)
      : upgrade
        ? upgradeCommand(st.grid, under, rules)
        : def && placeCommand(st.grid, def, c.x, c.y, rules);
    // A REFUSAL SAYS WHY, in the game: a click that does nothing and says
    // nothing reads as broken. @see WorldState.notice
    const refuse = (text: string) => { set({ stroke: null, ...(st.playing ? { notice: { text, at: Date.now() } } : {}) }); };
    // What this build cost, for taking it back. @see undoLastBuild
    let paid = 0, half: ReturnType<typeof spendWallet> = null;
    if (!cmd) {
      // (In the words of the line by the pointer, every reason of it. @see PlaceReadout)
      refuse(demolishing ? "Nothing to demolish here"
        : refusalText((upgrade ? planUpgrade(st.grid, under, rules) : def ? validatePlacement(st.grid, def, c.x, c.y, rules) : null) ?? {}, target?.id));
      return;
    }
    // (Ordered down, and now grown instead: kept. @see callOffRaze)
    if (upgrade && !demolishing) get().callOffRaze(c);
    // WHAT THE AI TOOK is its own: not the player's to pull down, unless it is aligned. @see takenAt
    if (st.playing && demolishing && !aiActing() && !keystone("alignment")) {
      const s = st.grid.structures.get(under);
      if (s && (useSessionStore.getState().aiTaken ?? []).some((c) => c.x === s.x && c.y === s.y)) { refuse("It is the AI's"); return; }
    }
    // A DERELICT costs to clear. @see DERELICT
    // (Once: ordered down already and the gang still at it, another click orders nothing, and pays nothing.)
    const ordered = st.roadWorks && !aiActing() && st.grid.razeJobs.some((j) => !j.down && j.structure === st.grid.structures.get(under)?.id);
    if (st.playing && !relaying && demolishing && !ordered && st.grid.structures.get(under)?.def === "derelict") {
      const price = new Decimal(clearingPrice());
      if (!spendForBuild(price)) { refuse(`Not enough money to clear it: ${formatCurrency(price.toNumber())}`); return; }
      paid = price.toNumber();
    }
    // PULLED DOWN, NOT GONE, in the game: what stands finished is ordered down — it stands, and works, until the gang
    // has had its time at it. A site not yet built is simply called off, at once. @see lines/jobs RazeJob
    if (st.playing && st.roadWorks && demolishing && !relaying && !aiActing()) {
      const victim = st.grid.structures.get(under);
      if (victim && !victim.build) {
        if (!st.grid.razeJobs.some((j) => !j.down && j.structure === victim.id)) st.grid.razeJobs.push({ id: st.grid.nextLineJob++, structure: victim.id, x: c.x, y: c.y, t: 0, need: razeSeconds(victim.w * victim.h), at: Date.now(), ...(paid > 0 ? { paid } : {}) });
        set({ stroke: null, lineRev: get().lineRev + 1 });
        return;
      }
    }
    // NOR PORTS before the project that opens them; nor services ever — the town opens its own. @see featureGateOpen, stepTown
    if (st.playing && !demolishing && target) {
      if (serviceOf(target.id)) { refuse("The town opens its own services"); return; }
      if (target.port && !featureGateOpen("ports")) { refuse("Seaports need the Harbour Office"); return; }
      if (target.id === FARM && !featureGateOpen("farms")) { refuse("Farms need the Agritech Lab"); return; }
      if (target.id === LEVEE.id && !featureGateOpen("floodwalls")) { refuse("Flood walls need the Climate Lab"); return; }
    }
    // THE AI'S SITE is its own, given in the arc: nothing of the player's goes there. @see onAiSite
    if (st.playing && !demolishing && onAiSite(cmd.structures?.added ?? [])) { refuse("That is the AI's site: you gave it away"); return; }
    // NO LOTS FOR PEOPLE THE COMPANY CANNOT HIRE: nobody would come to them.
    const lotFor = st.playing && !demolishing && !upgrade && def ? housedBy(def.id)?.id : undefined;
    if (lotFor && !useGeneratorStore.getState().generators.some((g) => g.id === lotFor)) { refuse("Nobody to live there yet"); return; }
    // THE TREES UNDER IT, on the continuous surface: felled, at a price, their timber sold. @see game/vegetation-cost
    const felling = st.playing && !demolishing && !upgrade ? fellingFor(st.grid, st.palette, (cmd.structures?.added ?? []).flatMap(footprintCells)) : null;
    if (felling) {
      // (With the building's price only where that is paid now: a contractor's site is paid by the load, as on bare
      // ground. And the sum named is the sum that is short. @see contractBuild)
      const fellPrice = fellCost(felling.trees), trees = `${felling.trees} tree${felling.trees === 1 ? "" : "s"}`;
      const withIt = st.roadWorks && target && contractBuild(target.id, 0, 0) ? fellPrice : fellPrice.plus(buildCost(target?.id ?? "") ?? 0);
      if (!canAfford(fellPrice)) { refuse(`Not enough money to clear ${trees}: ${formatCurrency(fellPrice.toNumber())}`); return; }
      if (!canAfford(withIt)) { refuse(`Not enough money to clear ${trees} and build: ${formatCurrency(withIt.toNumber())}`); return; }
    }
    // AND IT HAS TO BE PAID FOR, before anything is committed. Checked and
    // charged together so a refusal cannot leave the money spent — the same
    // order the hiring gate needs, and for the same reason.
    if (st.playing && !demolishing && target) {
      // An upgrade costs the step up, not the whole building again. @see upgradeCost
      const full = upgrade
        ? upgradeCost(st.grid.structures.get(under)!.def, upgrade.id)
        : buildCost(target.id);
      // THE PARTNERSHIP: in its district the AI pays half, from its wallet. @see playerShare
      const share = full ? playerShare(st.grid, cmd.structures?.added ?? []) : 1;
      const price = full && share < 1 ? full.times(share) : full;
      // BUILT, NOT BOUGHT, in the game: what a contractor puts up is a site from here — nothing paid now, its price
      // the cost of its loads, each paid as it is sent. @see contracts, plans/built-not-bought.md
      const built = st.roadWorks && !upgrade && price ? contractBuild(target.id, price.toNumber(), Date.now()) : null;
      if (built) for (const s of cmd.structures?.added ?? []) s.build = { ...built };
      else {
        if (!spendForBuild(price)) { refuse(price ? `Not enough money: ${formatCurrency(price.toNumber())}` : "Not for sale"); return; }
        paid = price!.toNumber();
      }
      if (full && share < 1) half = spendWallet(full.toNumber() * (1 - share));
    }
    // HOUSING IN THE GAME IS A LOT: zoned, and empty until somebody arrives
    // to live there. @see world/agents/arrivals
    if (st.playing && !demolishing && !upgrade && def && housedBy(def.id)) {
      for (const s of cmd.structures?.added ?? []) s.residents = 0;
    }
    const touched = commit(st.grid, history, cmd);
    // (A site paid by the load as well: what its loads have cost comes back with it. @see loadsPaid)
    const kept = !demolishing && (paid > 0 || cmd.structures?.added.some((s) => s.build));
    if (kept) recordBuild(cmd, paid);
    const felled = felling && payFelling(st.grid, st.palette, felling, cmd.structures?.added[0]?.id, true);
    if (kept) recordWith(felled, half);
    // A FARM takes the open ground round it for its fields. @see claimFields
    if (!demolishing && groundMode() === "smooth") for (const s of cmd.structures?.added ?? []) if (s.def === FARM && !s.build) claimFields(st.grid, st.palette, s);
    // The bed stands on what is built as well as on the terrain — a placed
    // structure lifts it, a demolish drops it back. @see syncGround
    if (water && touchesSurface(cmd)) syncGround(water, st.grid);
    if (network && touchesNetwork(cmd)) rebuildNet(network, st.grid);
    set({
      stroke: null,
      revision: st.revision + 1,
      // levelling moves the surface, so the neighbours re-render too
      lastTouched: markDirty(st.grid, touched, true),
      ...historyMeta(), ...netMeta(),
    });
  },

  doUndo: () => {
    const st = get();
    // asked BEFORE the undo, because afterwards the command has moved branches
    const pending = peekUndo(history);
    const surface = pending !== null && touchesSurface(pending);
    const touched = undoCmd(st.grid, history);
    if (!touched) return;
    // An undo REMOVES whatever was added, so it always refloods.
    if (network && pending && touchesNetwork(pending)) rebuildNet(network, st.grid);
    if (water && pending && touchesSurface(pending)) syncGround(water, st.grid);
    set({
      revision: st.revision + 1,
      lastTouched: markDirty(st.grid, touched, surface),
      ...historyMeta(), ...netMeta(),
    });
  },

  doRedo: () => {
    const st = get();
    const pending = peekRedo(history);
    const surface = pending !== null && touchesSurface(pending);
    const touched = redoCmd(st.grid, history);
    if (!touched) return;
    if (network && pending && touchesNetwork(pending)) rebuildNet(network, st.grid);
    if (water && pending && touchesSurface(pending)) syncGround(water, st.grid);
    set({
      revision: st.revision + 1,
      lastTouched: markDirty(st.grid, touched, surface),
      ...historyMeta(), ...netMeta(),
    });
  },

  setGenParam: (key, value) => {
    const gen = withDefaults({ ...get().gen, [key]: value });
    set({ gen });
    saveGenParams(gen);
  },

  resetGenParams: () => {
    // FORGOTTEN rather than overwritten with today's defaults, so a default
    // that changes later still reaches somebody who asked for the defaults.
    forgetGenParams();
    set({ gen: { ...DEFAULT_GEN } });
  },

  // The size comes from the generation settings unless a caller names one —
  // a fixture or a test, which wants the size it asked for and not the panel's.
  generateWorld: (seed, size = get().gen.size, params) => {
    const n = params?.size ?? size;
    const grid = freshGrid(n, n);
    // GRASS, not the current material: a new company should not found on
    // whatever the last thing painted in the editor happened to be.
    const report = generatePlayableMap(grid, {
      seed, material: GRASS, dirt: DIRT, sand: SAND, woods: WOODS,
      params: params ?? get().gen,
    });
    get().loadGrid(grid, [...INITIAL_TERRAIN_PALETTE]);
    // AFTER `loadGrid`, which resets the rest of the map's state — set before,
    // it would be cleared by the load it is describing. The REPORTED seed, not
    // the asked-for one: a reroll for playability returns a different number
    // and the panel must show the map you are actually looking at.
    set({ seed: report.seed });
    if (import.meta.env.DEV) {
      console.info(
        `WORLD: founded on seed ${report.seed} — ${report.road} cells of street`
        + ` along ${report.axis} at height ${report.roadHeight},`
        + ` ${report.frontage} buildable frontage,`
        + ` ${report.river} cells of river feeding ${report.wet} wet`
        + ` from ${report.springs} springs, ${report.wooded} wooded`,
      );
    }
  },

  loadGrid: (grid, palette, boats) => {
    // A MAP TOO BIG OR TOO SMALL FOR THE WATER THIS PAGE WAS LOADED WITH: kept, and the page loaded again
    // with the water it needs — before a field is made for it at the wrong one. @see detailMisfit
    if (detailMisfit(Math.max(grid.w, grid.h))) {
      reloadFor(grid, palette ?? get().palette);
      return;
    }
    // A map is in memory that belongs to somebody again. @see retireRunSave
    suspendSaving(false);
    history = createHistory();
    network = createNetwork(grid);
    water = createWaterField(grid);
    fleet = createFleet();
    traffic = createTraffic();
    town = createTown();
    works = createWorks();
    arrivals = createArrivals();
    exports_ = createExports();
    resetTrade();
    evolution = createEvolution();
    townServices = createTownServices();
    // And what is kept by a building's number — a strike, a farm's milk and its last pay — is this map's only. @see closuresOn, farmsOn
    closuresOn(grid); farmsOn(grid);
    // The services it has unlocked: as saved, or caught up on the first step. @see startLadder
    if (!ladderOf(grid)) startLadder(grid);
    // The file's boats, on the file's water. @see restoreFleet
    if (boats?.length) restoreFleet(fleet, water.columns, boats);
    // And the slop in it. @see restorePollution
    restorePollution(water, grid);
    // And its ice, taken through the time since it was saved. @see restoreIce
    restoreIce(water, grid);
    setWaterEdge(water, get().openEdge);          // a new field, the same world
    dirty.clear();   // the scene rebuilds wholesale on a new grid identity
    // A saved map's terrain indices only mean anything against the palette it
    // was saved with, so the file's palette replaces the live one wholesale.
    // Clamp `material` too: the loaded palette can be shorter than the old.
    // Named as the game names its ground now, whatever the save called it. @see terrainName
    const next = (palette ?? get().palette).map(terrainName);
    set({
      grid, palette: [...next], material: Math.min(get().material, next.length - 1),
      hover: null, hoverBuilding: null, stroke: null, pumpOffer: null, seed: null,
      revision: 0, lastTouched: [], ...historyMeta(), ...netMeta(),
    });
  },
}));

/**
 * Start saving the map as it changes, and stop when the returned function is
 * called.
 *
 * SUBSCRIBED RATHER THAN SPRINKLED. Every mutator here already bumps
 * `revision` — that is what tells the renderer something moved — so one
 * subscription catches every edit, every undo, every load and every resize,
 * and no future mutator can forget to save. The alternative is a `scheduleSave`
 * call at each of the seven places that mutate, and the eighth one added later
 * without it.
 *
 * EXPLICIT AND NOT AT MODULE SCOPE, so importing this store in a test does not
 * start a timer or reach for storage. The editor turns it on.
 */
export function startAutosave(): () => void {
  // `?nosave`: a session that must not write the map — a benchmark resizing
  // and flooding scratch maps, say, which would otherwise overwrite the one
  // somebody has spent an evening building. It still LOADS the saved map.
  if (typeof location !== "undefined" && new URLSearchParams(location.search).has("nosave")) {
    return () => {};
  }
  // A FIXTURE SESSION is a rig, not the map. @see startedOnFixture
  if (startedOnFixture()) return () => {};
  const input = () => ({
    grid: useWorldStore.getState().grid,
    // The paved palette is a placeholder the editor has never filled; passed as
    // the file wants it rather than inventing a second shape here.
    palette: { terrain: useWorldStore.getState().palette, paved: [null] },
    water: water ?? undefined,
    fleet,
    whole: stretchDown,
  });
  // THE GRID'S IDENTITY AS WELL AS ITS REVISION, and the second one alone was
  // a bug. `loadGrid` resets `revision` to zero, so generating a fresh map on
  // a session that had not edited anything went from nought to nought and read
  // as "nothing happened" — the new map was never written, and only the seed
  // being persisted stopped that being data loss. A new grid is always a save.
  let seenRev = useWorldStore.getState().revision;
  let seenGrid = useWorldStore.getState().grid;
  let seenBoats = useWorldStore.getState().boatRev;
  let seenProjects = useWorldStore.getState().projectRev;
  const stop = useWorldStore.subscribe((s) => {
    if (s.revision === seenRev && s.grid === seenGrid && s.boatRev === seenBoats && s.projectRev === seenProjects) return;
    seenProjects = s.projectRev;
    seenRev = s.revision;
    seenGrid = s.grid;
    seenBoats = s.boatRev;
    scheduleSave(input);
  });
  // AND WHATEVER IS ALREADY HERE, if nothing has been saved yet.
  //
  // The map is generated in the editor's first render and this subscription is
  // made in an effect, which runs after — so the baseline above is already the
  // NEW map and the change that produced it is invisible. Watching harder does
  // not help; the event happened before anyone was listening. Writing once at
  // start is what closes it, and it is skipped when a save already exists so a
  // loaded map is not immediately rewritten.
  if (!hasSaved()) scheduleSave(input);
  // THE LAST WRITE BEFORE THE TAB GOES, which is the one that actually matters:
  // a debounce that never fires is a lost map. Same triggers the session store
  // uses for presence. @see App.tsx
  //
  // AND IT WRITES THE WORLD AS IT STANDS, not only a save an edit left queued.
  // Pouring is not an edit, so it bumps no revision and queues nothing: fill a
  // lake after your last edit, close the tab, and this flushed nothing at all —
  // the map came back with the water as it was at that edit, however long ago.
  // Water moves on its own; leaving is always worth a snapshot.
  const flush = () => { scheduleSave(input); saveNow(); };
  const onHide = () => { if (document.visibilityState === "hidden") flush(); };
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", flush);
  return () => {
    stop();
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", flush);
    flush();
  };
}

/** Whether this session may write the map at all. @see startAutosave */
const maySave = () =>
  !startedOnFixture()
  && !(typeof location !== "undefined" && new URLSearchParams(location.search).has("nosave"));

/**
 * Keep this map and load the page again, for a map whose water needs another detail. The save is written
 * first and waited for, and nothing after it: the map still in memory is the old one, and leaving the page
 * would otherwise flush it over the new. @see detailMisfit
 */
function reloadFor(grid: Grid, palette: readonly (string | null)[]): void {
  if (maySave()) {
    scheduleSave(() => ({ grid, palette: { terrain: palette, paved: [null] } }));
    saveNow();
  }
  suspendSaving(true);
  void savesSettled().then(() => location.reload());
}

// THE OFFER BEING LOOKED AT, for the premium on a sale. @see offerPremiumNow
setOfferReader(() => {
  const e = useWorldStore.getState().events.find((x) => x.kind === "offer" && x.phase !== "over" && x.chosen === "accept");
  return e ? e.endsAt ?? (e.strikesAt ?? Date.now()) + OFFER_MS : null;
});

/** Throw the saved map away. A deliberate act — see the reset button. */
export const forgetSavedWorld = () => clearSaved();

