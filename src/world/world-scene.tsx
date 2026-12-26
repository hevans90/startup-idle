/**
 * World v2 — the Pixi scene.
 *
 * Imperative by design: bands and per-cell sprite handles are built and
 * reconciled directly, with React only mounting the container. Same pattern as
 * v1's `GroundRoadLayer`, but the state it draws from is mutable.
 */
import { ploughedCells, setWinter } from "./winter";
import { loadFrameDrawn, loadWaterReady } from "./load-progress";
import { hookUniforms } from "./render/frame-uniforms";
import { adoptSheets, shedSheetCopies } from "./render/sheet-copies";
import { fouledHouses, pollutionOf } from "./water/pollution";
import { POLLUTED } from "../game/pollution";
import { weatherDry } from "./vegetation/stress";
import { setSnowLying, snowStep } from "./render/snow-cover";
import { keepWildfire, keptWildfire, startWildfire, stepWildfire, tinderAt, type Wildfire } from "./vegetation/wildfire";
import { suggestionsKept } from "./pipes/suggest";
import { movableEnd, sewerStretchAt, stretchAt } from "./pipes/stretch";
import { founderIs } from "../game/founder-rules";
import { useThemeStore } from "../state/theme.store";
import { latticeForm } from "../game/quests/finale";
import { BLOCK, SITE, boxAround, clearBlock } from "./ai/arc-rules";
import { useQuestStore } from "../state/quest.store";
import { questWorld } from "./ai/quest-world";
import { walletCap } from "./ai/wallet";
import { HUSTLER_EVENTS } from "../game/founders.catalog";
import { housedBy, residentsIn } from "../game/housing";
import { useInnovationStore } from "../state/innovation.store";
import { createDesireHeat, type DesireHeat } from "./render/desire-heat";
import { createFloodLine, type FloodLine } from "./render/flood-line";
import { createFarmReach, type FarmReach } from "./render/farm-reach";
import { lastPay } from "./farms/ledger";
import { COMPOST_MOST } from "../game/processors";
import { projectReading } from "../game/projects";
import { bankGroundTruth } from "../game/ground-truth";
import { AGRITECH_PAY, CLIMATE_REPAIRS, DRONE_HARVEST } from "../game/vegetation-cost";
import { farmReach, setDroneFarming } from "./vegetation/fields";
import { farmsOf, plantable } from "./vegetation/tend";
import { farmDronesAt } from "./farms/farm-drones";
import { dairy, harvestMilk } from "./farms/oat-milk";
import { wallRunInfo } from "./events/flood-reach";
import { createStreetHeat, type StreetHeat } from "./render/street-heat";
import { STAGE_COLOUR, aiPalette, createAiLayer, type AiLayer } from "./ai/ai-layer";
import { rgbOf, type Hue } from "../game/ai-colour";
import { aiHue, aiLight } from "../game/ai-colour-now";
import { inherited, type AiAction } from "./ai/planner";
import { holdOnMap } from "../game/ascension-hold-now";
import { CUTS, SEQUENCE_MS, aiFixturePreview, beatsAt, beatsNow, FLASH_AT, sequenceDone, sequenceIntensity, sequenceProgress, skipSequence, stepSequence } from "./ai/ascension-sequence";
import { answerCounter, catchUpAi, droneAt, getAiRunner, refuseTakeover, takenBoxes, restorePending, savedPending, stepAi, stepMemos, vetoAt } from "./ai/ai-runner";
import { buildDronesOn, dronePort } from "./drones/build-drones";
import { VETO_REPLIES } from "./ai/memos";
import { useGenerationStore } from "../state/generation.store";
import { stepGamePilot } from "./ai/pilot/game";
import { usePilotView } from "../state/pilot-view.store";
import { aiDriving } from "../hooks/use-ai-driving";
import { useFounderStore } from "../state/founder.store";
import { filmCamera } from "./play/map-focus";
import { runningAgents, setThrottled, useAgentsStore } from "../state/agents.store";
import { liveMeter, setLatticeReader, stageNow, stageOf, stagesNow, useAiSingularityStore } from "../state/ai-singularity.store";
import { stageChanges } from "../game/ai-stages";
import { report, useCommsStore } from "../state/comms.store";
import { useCounterStore } from "../state/counter.store";
import { latticeDone, latticeWaits, stepLattice } from "./ai/lattice";
import { liveStreetEarnings, liveStreets, streetName } from "./play/street-earnings";
import { liveDesireMaps } from "./agents/desirability";
import { canAcquire, offerPremium, pendingEquity } from "../game/acquisition";
import { heldHidden } from "./render/hold";
import type { Renderer } from "pixi.js";
import { BindGroup } from "pixi.js";
import { nappeStepsAt } from "./render/nappe";
import { extend, useApplication, useTick } from "@pixi/react";
import { heldNow, isPaused, playNow } from "../state/pause.store";
import { unattended } from "../state/presence";
import { hadStruck } from "./events/keep";
import { wakeMapClocks } from "../game/pause-clocks";
import {
  Container, Graphics, RenderTexture, UPDATE_PRIORITY,
  type FederatedPointerEvent,
} from "pixi.js";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { mainWet, drainDirty, playRules, startedOnFixture, startFixture, lotLine, getExports, getFleet, getNetwork, getTown, getTraffic, getWorks, useWorldStore } from "../state/world.store";
import { MEASURED, perfAdd, perfCount, perfFrame } from "./debug/perf";
import { section } from "../hitches";
import { setPartRenderer } from "./render/gpu-part";
import { holdIceTemp, iceSpeed, iceTempAt, iceTempLooked } from "./water/ice";
import { setWaterSnow } from "./render/water-gpu";
import { holdLiveIce } from "./render/pipe-live";
import { spreadTreeWrites, treeViewOf, type TreeView } from "./render/tree-mesh";
import { submitNow } from "./render/gpu-queue";
import { stepGrowth, stepHarbour, stepPeople, stepPlumbing, stepSites, worksClock, type WorksSeen } from "./step-world";
import {
  bandShown, createBandLayer, hideUnusedMovers, destroyBandLayer, reachInto, setGroundAlpha, setVisibleBands, updateReach, visibleBandCount,
  type BandLayer,
} from "./render/bands";
import { boundsCentre, fitScale, visibleBandRange, worldBounds } from "./render/camera";
import { buildTerrain, createTerrainLayer, flushTerrain, type TerrainLayer } from "./render/terrain";
import { canopyGround, castGround, destroyGroundMesh, seasonGround, setGroundFar, rimeGround, shadeOwed, shadeOwedStep, sunShadeBusy, sunShadeStart, sunShadeStep, surfaceOf, takeMovedRows, type GroundFront } from "./render/ground-mesh";
import { setSunSeason, shadowRev, shadowSeason, sunHome, sunRev } from "./light";
import { relightHouses } from "./houses/house-light";
import { housesLoaded } from "./houses/houses-sheet";
import { casterOf } from "./render/casters";
import { createRoadShade, type RoadShade } from "./render/road-shade";
import { createLitWindows, hasWindows, hiddenAt, litShare, type LitWindows } from "./render/lit-windows";
import { createGroundCache, setGroundCache, setGroundMoving, type GroundCache } from "./render/ground-cache";
import { reapSeason, stepVegetation, wetFrom } from "./vegetation/step";
import { wearFrom } from "./vegetation/wear";
import { fallWanted } from "./render/falling";
import { harvestPay } from "../game/vegetation-cost";
import { groundSeason, yearPart, YEAR_SECONDS } from "./calendar";
import { PREVAILING, coolingThirst, floodOdds, frontLag, groundAt, groundOver, roadGrip, weatherAt, weatherMood, windAt, windStrength, type Lying, type Sky } from "./weather";
import { catchmentBy, stepRain, type Catchment } from "./water/rain";
import { buildSoon, pipelinesPending, pipelinesSoon, pixiPipelinesSoon } from "./render/pipelines-soon";
import { skipHiddenGroups } from "./render/skip-hidden-groups";
import { meshRanges } from "./render/mesh-range";
import { stripWrites } from "./render/strip-writes";
import { LOOK_SECONDS, SOAK_SECONDS, createStranded, findStranded, soakStranded, strandedAt, type Stranded } from "./water/stranded";
import { seasonsOn, useCalendarStore } from "../state/calendar.store";
import { CLIFF, SURFACE_FINE, cornersHeld, drawnSampler, restCorners, withCorners } from "./render/drawn";
import { groundMode } from "./render/ground-mode";
import { buildPaved, createPavedLayer, dressPaved, evictUnused, lodPaved, refreshLooks, snowPaved, ploughPaved, syncPaved, type PavedLayer } from "./render/paved";
import { lodFor } from "./render/road-paint";
import { lookDirtyCells } from "./roads/looks";
import {
  createWaterLayer, destroyWaterLayer, drawWater, type WaterLayer,
} from "./render/water";
import { setWaterGrade, setWaterGradeOver, setWaterLight,
  attachQuadGather, createGpuWaterLayer, destroyGpuWaterLayer, deviceSinks,
  cullFor, destroyQuadGather, drawGpuWater, gatherQuads, setInstanceCap, showGpuWater, waterOnGpu,
  bandsAsOne, cheapGradient, zoomedOut, waterLookGroup, MIRROR_GLOW_WGSL,
  type GpuWaterLayer,
} from "./render/water-gpu";
import { createMirror, type Mirror } from "./render/mirror";
import { checkWaterOverPaving, compareWaterPaths } from "./debug/water-compare";
import { compareSheetPaths } from "./debug/sheet-compare";
import {
  accountDecks, gpuOf, readFloatRows, silenceDecks, type DeckAccount,
} from "./debug/device-read";
import { atBrink } from "./render/corner-rule";
import { FALL_MIN } from "../fluid/falls";
import { crossingPoured } from "./debug/world-scenes";
import {
  clearStructureLayer, createStructureLayer, hasAnimated, refreshStructuresAt, setShownStructures,
  syncStructures, tickStructures, type StructureLayer,
} from "./structures/layer";
import type { RenderCtx } from "./structures/render";
import { structureDef } from "./structures/def";
import { planUpgrade, quayBanks, strokeFootprint as structureFootprint, validatePlacement } from "./structures/place";
import { createPortGuide, type PortGuide } from "./render/port-guide";
import { createConnectGuide, type ConnectGuide } from "./render/connect-guide";
import { connectPointsKept, pipeClick } from "./pipes/connect-points";
import { dredgeCells, type Facing, type Rect as PortRect } from "./boats/quay";
import { SHIP_CLASSES, classOf } from "./boats/classes";
import { pushWater } from "./boats/wake";
import { LORRY_LOADS, yardFill } from "./boats/yard";
import { RTG_REACH, lighthouseBeams, stackBayOf } from "./structures/seaport-renderer";
import { NEIGHBOUR } from "../iso/dir";
import { portWork } from "./boats/traffic";
import { setPortLife } from "./structures/port-life";
// Registers the `tiles` strategy. Imported for the side effect: the registry is
// what the layer looks a definition up in, and nothing else references it.
import { collapsedNow, setCollapsed } from "./structures/tiles-renderer";
import { houseSprites } from "./houses/houses-sheet";
import { isPaved, maskAt, maskDirtyCells } from "./roads/mask";
import { netIdAt } from "./roads/network";
import {
  drawBandStripes, drawGrid, drawHeightTint, drawHover, drawNetComponents,
  drawOrigin, drawPickCrosshair, drawRoadMask,
} from "./render/overlays";
import { drawLaneGraph } from "./render/lane-overlay";
import { SETTLE_LOOKS, SETTLE_TRAFFIC, bayMarksOf, buildLaneGraph, deferLanes, lanesDue, lanesSettle, pumpLanes } from "./agents/lanes/graph";

/**
 * How solid the ground stays in x-ray.
 *
 * Faint enough to see a pipe through a hillside, solid enough that the map is
 * still a map — at a tenth you are looking at a wireframe and cannot tell
 * where anything is, and at a half a deep run is still lost behind the cliff
 * columns, which stack and so multiply their own alpha.
 */
const XRAY_GROUND = 0.26;
/** The Ascension's cast before it breaks out: a deep violet night. */
const FILM_GRADE = 0x3a2468;
/** …and as it breaks out: its own colour where it stands, deep (a dark red, free and machine). @see Beats.breach, game/ai-colour */
const breachGrade = (hue: Hue) => rgbOf(hue, 25);
/** A workplace's tint, by the share of its desks taken: dim when empty, as drawn when full. */
const deskTint = (share: number) => {
  const k = Math.round(255 * (0.55 + 0.45 * Math.max(0, Math.min(1, share))));
  return (k << 16) | (k << 8) | Math.min(255, k + 12);
};
/**
 * Milliseconds a frame the CPU water solver is given, when there is no WebGPU
 * device: half a 60 Hz frame, the rest for drawing it. @see maxStep
 */
const CPU_SOLVE_MS = 8;
/** The shade a big edit left owed: ms of a frame paid of it. @see shadeOwedStep */
const SHADE_OWED_MS = 2.5;
/** The ground's light and shade worked out again toward a moved sun: ms of a frame. @see sunShadeStep */
const SUN_BUDGET_MS = 4;
/** How many frames the water waits unstepped for the device's solver to be built for a new field. @see solverDue */
const SOLVER_WAIT = 10;
/**
 * How bright each kind of light is to the map's own light (@see render/gi): a lamp is small and
 * must be very bright to light a street; a lit building is a whole wall of light, and need only glow.
 */
const GI_LAMP = 13, GI_SIGN = 1.6, GI_WINDOW = 0.05, GI_SPILL = 0.6;
/** How strong each of the lights along a club's beam is. @see clubBeams */
const GI_BEAM = 18;
/** The Ascension's lights, as strong as a lamp is 13: the heartbeat's, the gathering's, the sigil's ring and its rim, a rack's, the column's, and the flash's. */
const ASC_LIGHT = { heart: 1.4, gather: 2.2, sigil: 4, rim: 1.5, rack: 2.2, beam: 9, flash: 3 };
/** A boat's headlight and a lighthouse's sweep, as so many times a car's headlamp beam. @see gi BEAM_WGSL */
const BOAT_BEAM = 3, LIGHTHOUSE_BEAM = 5;
/** How long a frame spends on a map's new lanes, ms. @see pumpLanes */
const LANES_MS = 3;
/** Whether the device's solver is what should be stepping the water: a device held and not lost, and the toggle on. */
/** Seconds between the town's steps of growing: moods, houses growing and declining, what it opens. @see stepGrowth */
const GROWTH_EVERY = 0.25;
const solverDue = () => heldDevice() !== null && deviceLost() === null && useWorldStore.getState().gpuWater;
/**
 * A damaged building's tint, by what did it: mud from a flood, scorched warm
 * by heat, greyed out by the inspector — so the causes look apart even
 * without their glows. @see damage, conditionsOf
 */
const DAMAGED_TINT: Record<DamageCause, number> = { flood: 0x9a8466, heat: 0xe0a080, closed: 0xa4a8ae, fire: 0x6a5c55, power: 0x707888, quake: 0xb8a690, dayoff: 0xa4a8ae };
import { CURSOR_IDLE, CURSOR_OK, CURSOR_SHORT, CURSOR_TAKES, createBuildCursor, type BuildCursor, type Tilt, type Validator } from "./edit/cursor";
import { gradeStroke } from "./roads/grade";
import { createBoatLayer, type BoatLayer } from "./boats/boats-render";
import { createTownLayer, type LampsOver, type MoverWeather, type TownLayer } from "./agents/town-render";
import { seatsByCell, trafficOf, type Seat } from "./agents/town";
import { moveOut } from "./agents/arrivals";
import { liveBeauty } from "./agents/beauty";
import { WORKPLACES, liveSeating, setSeatingPace, workplaceKind } from "./agents/commute";
import { liveMoods, moodTint, setFlooded, setFouled, setMoodWeather, setSludged, type Unrest } from "./agents/mood";
import { createLeaders, liveLeadership, stepLeaders } from "./agents/leaders";
import { loadPriceMult, setConvoyIn, setStrike } from "./events/convoy";
import { useTeamLeadersEmployeesStore } from "../state/team-leaders.store";
import { CLEANERS_PER_TILE, createCleanup, setCleanupAway, stepCleanup } from "./events/cleanup";
import { usePrestigeStore } from "../state/prestige.store";
import { dryUp, mopAll, ring, sludgeAt, sludgedHouses } from "./events/sludge";
import { emptyFull, processorBusy, slopSpike, tanksOf } from "./slop/tanks";
import { townMood } from "./events/town-events";
import { createDirector, dueFollowUp, eventStarted, pickEvent, queueFollowUp, tickDirector } from "./events/director";
import { EVENT_DEFS } from "./events/defs";
import { fireAfterDry } from "./events/defs/wildfire";
import { HACKATHON_CODERS } from "./events/defs/hackathon";
import { FLOOD_MS } from "./events/defs/flood";
import {
  droughtDrop, evacuatedAway, floodBaseline, floodedNow, floodMisery, floodPeak, keepFloodBase, keptFloodBase, riseAt, riverHead, setFloodState, soakAway, type FloodBase, type FloodShield,
} from "./events/flood";
import { burn, closeFor, damage, damageCause, damagedNow, firstOverheated, isDamaged, openAgain, stepRepairs, type DamageCause } from "./events/damage";
import { FIRE_MS, FIRE_SPREAD, HOSE_OUT_MS } from "./events/defs/fire";
import { spreadTargets } from "./events/fire-spread";
import { answerFor, setTownView, startEvent, stepEvents, type TownView } from "./events/events";
import { busiestJunction, setClosed, tileOf } from "./events/closures";
import { POACH_LEAST, POACH_SHARE, MATCH_SHARE } from "./events/defs/poaching";
import { SHOP_SECONDS, STRIKE_HOMES, STRIKE_MOOD } from "./events/defs/tenants";
import { getRehireCost } from "../utils/generator-utils";
import { AI_TAGS, CARDS, card as cultureCard, rankNow } from "../game/culture";
import { LEVEE_RUSH, leveeCells } from "./events/levee";
import { buildCost, setRoadsFree } from "../game/build-cost";
import { useMoneyStore } from "../state/money.store";
import { deckNow, trainedAgentBonus, useGeneratorStore, type GeneratorId } from "../state/generators.store";
import { fusionNow } from "../game/fusion";
import { skillOf, training } from "../state/training.store";
import { useSessionStore } from "../state/session.store";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { isCalm } from "../ui/motion";
import { sitesOf } from "./projects/works";
import { ownedNow } from "./projects/economy";
import { wantFleet } from "./boats/fleet";
import { callInvestor } from "./boats/traffic";
import { termStatus } from "../game/term-sheets";
import "./structures/seaport-renderer";
import "./structures/project-renderer";
import { isStructureTool, strokeFootprint, type Stroke } from "./edit/tools";
import { setPanButtons } from "../utils/viewport-controls";
import { syncCell } from "./render/terrain";
import { MAIN_END, footprintCells, idx, inBounds, structureAt, structureOf, surfaceSampler, wetSurfaceSampler, type Grid, type Structure } from "./grid";
import { HEIGHT_UNIT, HH, HW, bandOf, cellToWorld, pickCell, worldToCellF } from "./iso";
import { UNSETTLED, pourAt, stepWater, syncGround } from "./water/field";
import { applyPinned, runPerfScene } from "./debug/perf-scene";
import { allTanks, hoseFor, onMains, setHeat, stepCooling, tankFor, wateredShare } from "./projects/cooling";
import { HEAT_THIRST, OVERHEAT_SHARE, agentsThrottled } from "./events/defs/heatwave";
import { giftRoom, shopWanted } from "./agents/town-services";
import { serviceDef } from "./agents/needs";
import { saleName } from "./play/building-info";
import { CLEAN_RECORD } from "./events/defs/inspector";
import { removeConditions } from "../game/conditions";
import { becauseOf } from "../game/morale";
import { digReservoir, siteFor } from "./ai/reservoir";
import { isDrinker } from "../game/cooling";
import { createGpuDripLayer, destroyGpuDripLayer, drawGpuDrips, type GpuDripLayer } from "./render/drips-gpu";
import {
  createFallLayer, destroyFallLayer, drawFalls, type FallLayer,
} from "./render/falls-render";
import { createSpike, spikeExpected } from "./render/compute-spike";
import {
  createGpuWater, setDepthBand, setFallList, setReadback, setSkip,
  setByBox, setWholeMap, type GpuWater,
} from "../fluid/gpu/solver";
import {
  SPRAY_BOUNDS, WIND_BOUNDS, checkPour, checkPourLive, compareFrames, flat,
} from "../fluid/gpu/compare-frames";
import { cpuWaterSaw, gpuWaterHeldBack, gpuWaterSaw, sayWaterSolver } from "./debug/gpu-water-stat";
import { flushStamps, holdStamps, stampsNow } from "./debug/gpu-stamps";
import {
  createGpuFallLayer, destroyGpuFallLayer, drawGpuFalls, type GpuFallLayer,
} from "./render/falls-gpu";
import { COLUMNS_PER_TILE } from "./water/field";
import { pointerRead, type PointerAt } from "./debug/pointer-at";
import { aiStreets, demolishTakes } from "./play/demolish";
import { clickTakesOver, pickingNow, takesOver } from "./play/opens";
import { calledOff, rightClick } from "./play/hand";
import { cameraOwner, keepView, keptView, setFilming, watchCamera, type View } from "./play/camera-keep";
import { drawOpenHighlight } from "./render/open-highlight";
import { TARGET_COLOUR, createBuildingTargets, type BuildingTargets } from "./render/building-targets";
import { pointBuildings, strokeSource, targetAt } from "./pipes/targets";
import { createJuice, type Juice } from "./render/juice";
import { createDisasterFx, type DisasterFx } from "./render/disaster-fx";
import { aiDistrict } from "./ai/district";
import { PLACE_UP, POINT_INSET, createCutaway, occludersOf, type Rect } from "./render/cutaway";

/** How see-through a building out of the way is, when it is not drawn in floors to collapse. */
const CUT_FADE = 0.28;
const CUT_OUTLINE = 0xe8eef4;
import { ambience, sfx } from "../audio/sound";

/** The time of day, 0–1 from midnight; `__dayPhase` holds it, in development, to look at an hour. @see dayPhase */
/** Seconds between Ship It Fridays' release parties, about. */
const SHIP_EVERY = 5;
/**
 * HOW MUCH OF THE CLOUD IS SHOWN by the zoom: half of it from far out, a tenth at the zoom the town is played at.
 * Close up it is its shadow that says there is cloud — drifting over the ground — and the cloud itself a haze: at
 * more, it was a white sheet between the player and the town.
 */
const cloudShow = (zoom: number) => { const k = Math.min(1, Math.max(0, (zoom - 0.25) / 0.65)); return 0.5 - 0.4 * k * k * (3 - 2 * k); };
/** The fog's hours, 0–1 by the day's phase: in before dawn, gone by the middle of the morning. */
const fogHours = (phase: number) => { const up = Math.min(1, Math.max(0, (phase - 0.14) / 0.08)), down = Math.min(1, Math.max(0, (0.4 - phase) / 0.08)); return up * down; };
const phaseNow = () => useCalendarStore.getState().hour ?? (import.meta.env.DEV ? (window as unknown as { __dayPhase?: number }).__dayPhase : undefined) ?? seasonPhase(dayPhase(Date.now()), yearPart(useCalendarStore.getState().now()));
/**
 * The weather on what moves, where the ground is one surface: wet while it rains and while the ground is still wet
 * from it; snow on the vehicles while it falls and while it lies; snow settling on people only as it falls.
 * @see agents/town-render MoverWeather
 */
function moversWeather(lying: Lying): MoverWeather | null {
  if (groundMode() !== "smooth") return null;
  const w = weatherAt(useCalendarStore.getState().now());
  return { wet: Math.max(Math.min(1, w.rain * 2.5), lying.wet * 0.7 * (1 - lying.snow)), snow: Math.max(Math.min(1, w.snow * 2), Math.min(1, lying.snow * 1.3)), dust: Math.min(1, w.snow * 2) };
}
/** Seconds the lying snow takes to come most of the way to what the weather has laid. */
const SNOW_EASE = 0.7;
/** The sky a river flood brings, coming and here. @see render/clouds/clouds */
const FLOOD_COMING_SKY: Partial<Sky> = { cover: 0.9, base: 2, top: 22, flat: 0.6, dark: 0.6, storm: 0.2, rain: 0.5, snow: 0, fog: 0 };
const FLOOD_SKY: Partial<Sky> = { cover: 0.97, base: -3, top: 44, flat: 0.2, dark: 0.9, storm: 0.8, rain: 1, snow: 0, fog: 0 };
/** DRONE FARMING over every farm, at the year looked at. @see farmDronesAt */
const farmDronesView = () => {
  const fd = farmDronesAt(farmsOf(useWorldStore.getState().grid).filter((f) => f.def === "farm"), yearPart(useCalendarStore.getState().now()), performance.now() / 1000, farmReach());
  return { farmDrones: fd.drones, farmPads: fd.pads };
};
/** Whether the map has its night: in play with day and night on, or wherever the editor's slider holds an hour. @see TimeSlider */
const nightOn = () => (useWorldStore.getState().playing && useGlobalSettingsStore.getState().dayNight) || useCalendarStore.getState().hour !== null;

/** Movers on the map at which the town sounds as busy as it gets. */
const TOWN_FULL = 80;
import { plannedCorners } from "./render/works-surface";
import { plannedGrid } from "./roads/jobs";
import { HOLO_SAVING, createHolograms, glassOf, plotLevel, type HoloSpec, type Holograms } from "./render/holograms";
import { drawnBounds, structureHitAt } from "./structures/layer";
import { heldDevice } from "./debug/gpu-device";
import { deviceLost, deviceWhy, onBlankMap, onDeviceLost, sayLoad } from "./render/device";
import { rendererAsked } from "./render/use-gpu";
import { roomForUniforms } from "./render/uniform-room";
import {
  compareAccelerate, compareCliffs, pour as pourScene,
  scene as accelScene, spanned, spannedDry, spannedFull, spray,
} from "../fluid/gpu/compare-pass";
import { checkLive } from "../fluid/gpu/check-live";
import { holdDevice } from "./debug/gpu-device";
import { activeBox, MAX_SUBSTEPS, maxStep, substepsFor } from "../fluid/columns";
import { busyness, dayPhase, seasonPhase, HEAT_GRADE, lightAt, mixColour, multiplyColour, nightAt, NOON } from "./daylight";
import { inForce } from "../game/culture";
import { cultureNow } from "../game/culture-now";
import { createCultureProps, type CultureProps } from "./render/culture-props";
import { SHOP_LOOK, createShopfronts, type Shopfronts } from "./render/shopfronts";
import { createStreetProps, type StreetProps } from "./render/street-props";
import { createBridgeProps, type BridgeKind, type BridgeProps } from "./render/bridge-props";
import { createRoadWorks, type RoadWorks } from "./render/road-works";
import { kerbFrame } from "./render/kerb-spots";
import { createRoadPlant, type RoadPlant } from "./render/road-plant";
import { createLineWorks, type LineWorks } from "./render/line-works";
import { depthAt } from "./water/field";
import { createWoods, type Woods } from "./render/woods";
import { createSignals, type Signals } from "./render/signals";
import { boundBatchBinds } from "./render/batch-binds";
import { freeGraphicsContexts, quietEmptyClears, redrawInPlace } from "./render/graphics-free";
import { createBusStops, type BusStops } from "./render/bus-stops";
import { halfLength } from "./agents/cars/fleet";
import { createCarGlow, lit as lampsLit, type CarGlow } from "./render/car-glow";
import { createClouds, type Clouds } from "./render/clouds/clouds";
import { BEAM_FLOATS, createGi, giOptions, giVersion, type Gi, type GiLight } from "./render/gi";
import { shopName } from "./agents/shop-names";
import { createLights, lightsOf, type Lights } from "./render/lights";
import { keystone, notable } from "../game/machine";
import { inAiDistrictNow } from "./ai/district";
import { liveCoverage, serviceOf } from "./agents/services";

/** The services a Holo-Concierge stands at: those in the AI's district. @see game/machine "concierge" */
const conciergesOf = (g: import("./grid").Grid) =>
  [...g.structures.values()].filter((s) => !s.build && serviceOf(s.def) && inAiDistrictNow(g, s.x, s.y)).map((s) => ({ x: s.x, y: s.y + s.h }));
import { breakableCell, hasMain, planMain, previewSewer, setBackedUp, setBurst } from "./water/mains";
import { mainStroke } from "./water/main-stroke";
import { pipeKindOf, strokeRoute } from "./pipes/stroke-route";
import { BLACKOUT_RADIUS } from "./events/defs/blackout";
import { QUAKE_MS, quakeHits, quakeView } from "./events/defs/earthquake";
import { createMainsLayer, type MainsLayer } from "./render/mains-layer";
import { createSewerLayer, type SewerLayer } from "./render/sewer-layer";

/** The main being dragged with the Pipe tool, in the game: its route, and whether it will carry water. @see MainCard */
function mainPreview(): [readonly { x: number; y: number }[] | null, boolean] {
  const st = useWorldStore.getState(), s0 = st.stroke;
  // A LATERAL with the Sewer tool is drawn as a main is. @see planLateral
  if (s0?.tool === "sewer" && s0.lateral) {
    const l = lateralStrokePlan(st.grid, s0, mainWet(st.grid));
    return l?.route ? [l.route, !("refused" in l.plan)] : [null, true];
  }
  // A TRUNK dragged to a workplace: the connection laid with it, drawn as a main is beside the trunk's ghost. @see sewerStrokePlan
  if (s0?.tool === "sewer") {
    const p = sewerStrokePlan(st.grid, s0, mainWet(st.grid));
    return p && !("refused" in p) && p.connect ? [p.connect.cells.map((c) => ({ x: c.x, y: c.y })), !p.problem] : [null, true];
  }
  // In the editor too: its Pipe tool lays the same main, for nothing.
  if (!s0 || s0.tool !== "pipe") return [null, true];
  const wet = mainWet(st.grid);
  if (s0.sewer) {
    const route = strokeRoute(st.grid, s0, wet, "connection");
    if (!route) return [null, true];
    const plan = planMain(st.grid, route, wet, false, true);
    return [route, !("refused" in plan) && !previewSewer(st.grid, plan.cells).problem];
  }
  // The same working-out the card shows and the stroke lays. @see mainStroke
  const m = mainStroke(st.grid, st.getWaterField(), s0, wet);
  return m.route ? [m.route, !m.refused && !m.look?.problem] : [null, true];
}
/** Where the main in hand would be laid with a pump: its intake's tile, or null. @see mainStroke */
function previewPump(): { x: number; y: number } | null {
  const st = useWorldStore.getState(), s0 = st.stroke;
  if (!s0 || s0.tool !== "pipe" || s0.sewer) return null;
  const m = mainStroke(st.grid, st.getWaterField(), s0, mainWet(st.grid));
  const at = m.pump ? m.cells.find((c) => c.end === MAIN_END.pump) : undefined;
  return at ? { x: at.x, y: at.y } : null;
}
/** Whether the pipe in hand is complete where the pointer is — joined at both ends, and it would carry — so a click there lays it. */
const strokeComplete = (g: Grid, s0: Stroke): boolean => verdictOf(g, s0).state === "ok";
/** What the pipe in hand comes to, where the pointer is. @see strokeVerdict */
const verdictOf = (g: Grid, s0: Stroke) => strokeVerdict(g, useWorldStore.getState().getWaterField(), s0, mainWet(g));
/** The sewer being dragged with the Sewer tool, as it would be laid; null if it can't be. @see sewerStrokePlan */
function sewerGhost(): SewerPlan | null {
  const st = useWorldStore.getState(), s0 = st.stroke;
  if (!s0 || s0.tool !== "sewer" || s0.lateral) return null;
  const p = sewerStrokePlan(st.grid, s0, mainWet(st.grid));
  return p && !("refused" in p) ? p : null;
}
import { lateralStrokePlan, sewerStrokePlan } from "./sewers/tool";
import { busiestNode } from "./sewers/flow";
import type { SewerPlan } from "./sewers/lay";
import { strokeVerdict } from "./pipes/verdict";
import { hasSewer } from "./sewers/solve";
import { orderAt, pipeOrders } from "./pipes/ordered";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { onRenderHold, renderHeld } from "./render-hold";

// Required: <pixiContainer> is only a known element once Container is
// registered with @pixi/react, and without it `rootRef` never populates.
extend({ Container });

/**
 * Built once: the label files never change at runtime. Thick roads only — the
 * thin family is largely unlabelled, so asking for it would produce holes.
 */

/** Tiles round the pointer's cell a building may stand and still be drawn under it. */
const NEAR_HOVER = 8;

/**
 * Whether the tool in hand WORKS THE WATER AS IT IS SEEN: a seaport, whose
 * berth is the water off the bank, and dredging. A deep river's bed is drawn
 * nowhere near where its water shows, so these point at the water.
 */
const pointsAtWater = (st: { tool: string; structureDefId: string }) =>
  st.tool === "dredge" || (st.tool === "placeStructure" && !!structureDef(st.structureDefId)?.port);

/** The cell under a point: the ground, or the standing water over it for a tool that points at water. @see wetSurfaceSampler */
function pickSeen(g: Grid, wx: number, wy: number, scale: number) {
  const wet = pointsAtWater(useWorldStore.getState());
  // (Against the ground AS DRAWN — a bank is a fan, not a level top — and with room for a bank's corners over its cell.)
  return pickCell(wx, wy, drawnSampler(g, wet ? wetSurfaceSampler(g) : surfaceSampler(g)), { min: g.minHeight - CLIFF, max: g.maxHeight + CLIFF }, scale);
}

/**
 * Turn off the renderer's garbage collector. One switch: Pixi's older texture
 * and renderable collectors are only wrappers round it now, and setting them
 * warns that they are deprecated. @see the note where the scene is built
 */
function stopGarbageCollection(renderer: unknown) {
  const r = renderer as { gc?: { enabled: boolean; _updateInstructionGCTick?: () => void } };
  if (r.gc) r.gc.enabled = false;
  // NOR EVERY RENDER GROUP TOLD THE FRAME'S NUMBER, which again only the collector reads: four thousand of them on a
  // big map, walked before every drawing of anything — the window, the mirror's strip, each pass of the lamps' light.
  if (r.gc?._updateInstructionGCTick) r.gc._updateInstructionGCTick = () => {};
  // AND NOTHING STAMPED FOR IT: every bind group set stamps each of its textures and buffers with the time, which
  // only the collector reads — a walk of every resource of every draw, a third of a millisecond of a big town's frame.
  (BindGroup.prototype as unknown as { _touch: () => void })._touch = () => {};
}

/** How well the Data Centre is cooled and how full its tank, for the AI layer. @see AiView */
function dcCooling(g: Grid): { cooled: number; tank: number } {
  for (const s of g.structures.values()) {
    if (s.def !== "datacentre" || s.build) continue;
    const t = tankFor(s.id);
    return t ? { cooled: t.share, tank: t.capacity > 0 ? t.level / t.capacity : 1 } : { cooled: 1, tank: 1 };
  }
  return { cooled: 1, tank: 1 };
}



/** A look-tool press let go within this many px of where it went down is a click, not a pan. */
const LOOK_CLICK_SLOP = 5;

/** Tiles of the rain's catchment worked out a frame: a map of 128 at once, a bigger one over the frames after. @see catchmentBy */
const CATCHMENT_TILES = 128 * 128;

export function WorldScene({ screenSize }: { screenSize: { width: number; height: number } }) {
  const rootRef = useRef<Container>(null);
  const blRef = useRef<BandLayer | null>(null);
  const tlRef = useRef<TerrainLayer | null>(null);
  const plRef = useRef<PavedLayer | null>(null);
  const slRef = useRef<StructureLayer | null>(null);
  const flRef = useRef<WaterLayer | null>(null);
  // The water's mesh is built in a vertex shader unless `?cpuwater=1` asks for
  // the CPU builder. Only one of the two ever exists: they draw into the same
  // band containers, and both would draw the same water twice.
  const gpuRef = useRef<GpuWaterLayer | null>(null);
  // THERE IS NO SECOND MESH ANY MORE, and that is the whole of the bridge
  // work. A deck used to be a field of its own with a layer of its own
  // drawn over the first, and two meshes is two meshes however carefully
  // they are levelled — the join at the mouth of a span was visible because
  // it WAS a join. A column has slots in it now and one mesh spans all of
  // them: the road's water and the deck's water average into the same
  // corner vertices, so there is nothing to line up. @see cornerValues

  // Drops in the air, which are neither path's business: a drop is at a point
  // between two places rather than on a column, and both mesh builders are
  // functions of the columns.
  const drRef = useRef<GpuDripLayer | null>(null);
  const faRef = useRef<FallLayer | null>(null);
  /** The falls' sheets when the device builds them. @see createGpuFallLayer */
  const gfRef = useRef<GpuFallLayer | null>(null);
  /**
   * The water stepped by the compute passes, when the switch is on.
   *
   * Built on demand rather than with the scene: it holds a copy of the whole
   * field on the device, and a map nobody has switched over should not be
   * paying for one. @see createGpuWater
   */
  const solverRef = useRef<GpuWater | null>(null);
  /** Which field the solver was built for. @see solverRef */
  const solverField = useRef<unknown>(null);
  /**
   * The renderer, for the one question Pixi's own surface does not answer:
   * which GPU texture stands behind a `TextureSource`. The solver fills those
   * textures itself. @see deviceSinks
   */
  const rendererRef = useRef<unknown>(null);
  // held so an edit can re-texture just the cells that changed
  const cursorRef = useRef<BuildCursor | null>(null);
  /** Holograms: what a placement would put down, and what AI mode's drones are about to. @see createHolograms */
  const holoRef = useRef<Holograms | null>(null);
  /** A building dropping into place, a house hopping as it grows, dust where one came down. @see createJuice */
  const juiceRef = useRef<Juice | null>(null);
  /** Disasters on the map: steam, haze, glows, the road works' barrier. @see createDisasterFx */
  const disasterFxRef = useRef<DisasterFx | null>(null);
  const disasterClock = useRef(0);
  /** The culture deck's cards, seen by the buildings. @see createCultureProps */
  const propsRef = useRef<CultureProps | null>(null);
  /** The town's shops' fronts, and what of them moves. @see createShopfronts */
  const shopsRef = useRef<Shopfronts | null>(null);
  /** What a fine street puts on its pavements. @see createStreetProps */
  const streetPropsRef = useRef<StreetProps | null>(null);
  /** What a road over water stands on, and its sides. @see createBridgeProps */
  const bridgePropsRef = useRef<BridgeProps | null>(null);
  /** The ground's shade laid over the roads. @see road-shade */
  const roadShadeRef = useRef<RoadShade | null>(null);
  /** The roads being built, as far as each has got. @see createRoadWorks */
  const roadWorksRef = useRef<RoadWorks | null>(null);
  const lineWorksRef = useRef<LineWorks | null>(null);
  /** The gang and its plant on each. @see createRoadPlant */
  const roadPlantRef = useRef<RoadPlant | null>(null);
  /** The woods' trees, stood on shaded grass. @see createWoods */
  const woodsRef = useRef<Woods | null>(null);
  /** When the vegetation last looked at where water stands, ms. @see wetFrom */
  const wetAtRef = useRef(-Infinity);
  // THE WEATHER'S RUNOFF: where the land drains to, how lately, and the calendar's time when it last poured. @see water/rain
  const sunAtRef = useRef({ rev: 0, sun: 0, at: 0, rough: false });
  const rainRef = useRef<{ job?: { of: Grid; more: (tiles: number) => Catchment | null } | null; c: Catchment | null; at: number; cAt: number; rev: number; t: number; lying: Lying; eased: number; easedAt?: number; front?: GroundFront }>({ c: null, at: -Infinity, cAt: -Infinity, rev: -1, t: NaN, lying: { snow: 0, wet: 0, melt: 0, frost: 0 }, eased: NaN });
  /** The water stranded on the land, soaking away: what it was found on, and how lately looked for and soaked, ms. @see water/stranded */
  const strandedRef = useRef<{ s: Stranded; of: Grid; lookAt: number; soakAt: number } | null>(null);
  /** The traffic lights at the lights junctions. @see createSignals */
  const signalsRef = useRef<Signals | null>(null);
  /** The stops the bus routes call at, as last painted on the road. @see bayMarksOf */
  const servedStops = useRef<{ key: string; ids: Set<number> }>({ key: "", ids: new Set() });
  /** The bus shelters at the routes' stops. @see createBusStops */
  const busStopsRef = useRef<BusStops | null>(null);
  /** The seats last given the town. */
  const seatsRef = useRef<Seat[] | null>(null);
  /** Seconds to Ship It Fridays' next release party. @see SHIP_EVERY */
  const shipIn = useRef(0);
  const soundClock = useRef(0);
  const holoScanRef = useRef<Graphics | null>(null);
  const placeHolos = useRef<HoloSpec[]>([]);
  /** The masterplan's buildings shown as holograms, so its flat ghost leaves them out. */
  const planHoloKeys = useRef<ReadonlySet<string>>(new Set());
  const aiHolos = useRef<HoloSpec[]>([]);
  /** Show the holograms asked for now: the build tool's and AI mode's. */
  const showHolos = useCallback(() => {
    const h = holoRef.current, bl = blRef.current;
    if (!h || !bl) return;
    h.set([...placeHolos.current, ...aiHolos.current], { bands: bl, grid: useWorldStore.getState().grid, scale: useWorldStore.getState().scale });
  }, []);
  /** The AI on the map: the Data Centre's glow, the links, the holograms. @see createAiLayer */
  const aiLayerRef = useRef<AiLayer | null>(null);
  /** Seconds of play since the arc last stepped. @see useQuestStore.step */
  const questClock = useRef(0);
  /** The earnings overlay. @see createStreetHeat */
  const streetHeatRef = useRef<StreetHeat | null>(null);
  /** The placing heat map. @see createDesireHeat */
  const heatRef = useRef<DesireHeat | null>(null);
  /** The flood line, with a wall in hand or a flood on its way. @see createFloodLine */
  const floodLineRef = useRef<FloodLine | null>(null);
  const farmReachRef = useRef<FarmReach | null>(null);
  /** Where a seaport goes, with one in hand. @see createPortGuide */
  const portGuideRef = useRef<PortGuide | null>(null);
  const connectRef = useRef<ConnectGuide | null>(null);
  const targetsRef = useRef<BuildingTargets | null>(null);
  /** The boats, drawn among the movers of the bands. @see world/boats */
  const boatRef = useRef<BoatLayer | null>(null);
  /** The water mains, drawn. @see createMainsLayer */
  const mainsRef = useRef<MainsLayer | null>(null);
  /** The sewers under the ground, and what of them shows at the surface. @see createSewerLayer */
  const sewersRef = useRef<SewerLayer | null>(null);
  /** The cars and people, drawn among the movers too. @see world/agents */
  const townRef = useRef<TownLayer | null>(null);
  /** The works' revision last told to the store, so autosave hears of progress. */
  const worksSeen = useRef<WorksSeen>({ rev: 0 });
  /** Whether the term sheet's goal was met when last looked at (null before the first look), and seconds since. @see callInvestor */
  const termLook = useRef<{ met: boolean | null; at: number }>({ met: null, at: 0 });
  /** How long each miserable house has been so. @see stepMood */
  const unrestRef = useRef<Unrest>(new Map());
  /** The events director's clock, the sludge's, and the next event's number. @see stepEvents */
  const eventClock = useRef(0);
  const sludgeClock = useRef(0);
  /** Seconds since the houses by fouled water were last looked for. @see fouledHouses */
  const fouledClock = useRef(0);
  const eventIds = useRef(1);
  /** The crew mopping up sludge. @see stepCleanup */
  const cleanup = useRef(createCleanup());
  /** The team leaders out and about. @see stepLeaders */
  const leaders = useRef(createLeaders());
  // WHEN THE NEXT EVENT IS DUE, and for a flood the water against each
  // building before it, how far the river is risen, and what it has reached.
  // @see world/events/flood
  const director = useRef(createDirector(useSessionStore.getState().eventDirector, Date.now()));
  const pacingSaved = useRef(0);
  const floodBase = useRef<FloodBase | null>(null);
  /** Whether the AI has been caught up on time away, and when it last said where it was. @see catchUpAi */
  const aiPrimed = useRef(false);
  /** What the Lattice last said it waited on: said again only when that changes. @see latticeWaits */
  const latticeStalled = useRef<string | null>(null);
  const aiSaved = useRef(0);
  /** The kinds a flood's evacuation has put out of their homes. @see EVACUEE_MORALE */
  const evacuees = useRef(new Set<GeneratorId>());
  const floodRise = useRef(0);
  const floodShield = useRef<FloodShield>(null);
  const floodClock = useRef(0);
  const floodedCount = useRef(0);
  /** The busiest junction, worked out again only when the map or who lives where changes. @see busiestJunction */
  const junctionAt = useRef<{ key: string; at: { x: number; y: number } | null }>({ key: "", at: null });
  /** What a heatwave ridden out has overheated. @see HEATWAVE */
  const overheated = useRef(new Set<number>());
  /** The building a fire is at while one is under way, and what it has spread to (null: not yet). @see FIRE */
  const fireAt = useRef<{ id: number; spread: number[] | null } | null>(null);
  /** A WILDFIRE: the fire while one burns, where it started, what it has burnt out; the driest wood, looked for now and then. @see WILDFIRE */
  const wearAtRef = useRef(0);
  // THE FARMS' OWN CLOCK while Seasons is off: a season's harvest every quarter of a year's play, in turn.
  const offSeasonRef = useRef<{ at: number; k: number }>({ at: 0, k: 0 });
  const wildRef = useRef<{ fire: Wildfire | null; event: number; at: { x: number; y: number } | null; built: Set<number>; tinder: { x: number; y: number; dryness: number } | null; lookedAt: number }>({ fire: null, event: -1, at: null, built: new Set(), tinder: null, lookedAt: -Infinity });
  /** A blackout's district, as it was when it struck; and the earthquake already felt, by event id. @see BLACKOUT, EARTHQUAKE */
  /** The district without its power, for the night's light: its buildings, its middle, and which half second of failing it is (−1 once out). */
  const blackNow = useRef<{ ids: ReadonlySet<number>; at: { x: number; y: number }; beat: number } | null>(null);
  const blackoutIds = useRef<{ event: number; ids: number[] } | null>(null);
  const quakeFelt = useRef<number | null>(null);
  /** The buildings an earthquake damaged, for their dust; and the shake's offset on the camera. */
  const quakeDust = useRef<number[]>([]);
  const shake = useRef({ x: 0, y: 0 });
  /**
   * Bumped when the async scene build finishes. The cursor cannot exist before
   * the band layer does, so the effects that drive it need a reason to re-run
   * once it appears rather than waiting for the next pointer move.
   */
  const [sceneEpoch, setSceneEpoch] = useState(0);
  /** The solver whose falls' places last ran out, so the scene is made again once for it. */
  const fallsFullFor = useRef<unknown>(null);
  /**
   * BUMPED WHEN THE WATER FIELD IS REPLACED UNDER THE SAME GRID, which is
   * what the first deck on a map does: a field's storeys are fixed when it is
   * made, so `growStoreys` makes a new one, and nothing here noticed. The
   * scene is built on grid identity, and the grid had not changed — so the
   * water layer kept one storey's textures and copied two storeys into them
   * every frame, and the device solver, torn down by the tick for holding the
   * old field, was never built again: the map ran on the host for the rest of
   * the session, and only a reload put it back. @see WaterField.fieldRev
   */
  const [fieldEpoch, setFieldEpoch] = useState(0);
  /** The column field the scene was last built for. @see fieldEpoch */
  const sceneField = useRef<unknown>(null);
  /** The field a rebuild has been asked for, so it is asked once. */
  const rebuildAsked = useRef<unknown>(null);
  const grid = useWorldStore((s) => s.grid);
  const scale = useWorldStore((s) => s.scale);
  const { app } = useApplication();
  // THE MAP'S WELL follows the theme: the light console's grey, or the dark's.
  const theme = useThemeStore((t) => t.theme);
  useEffect(() => { if (app?.renderer) app.renderer.background.color = theme === "light" ? 0xc7cbd1 : 0x101418; }, [app, theme]);
  // NOT DRAWN while out of sight: the stage goes dark, the ticks go on. @see mapHidden
  const mapHidden = useWorldStore((s) => s.mapHidden);
  useEffect(() => { app.stage.visible = !mapHidden; }, [app, mapHidden]);
  // (Render groups that are hidden are not gone over each frame. @see skipHiddenGroups)
  useEffect(() => (app?.renderer ? skipHiddenGroups(app.renderer) : undefined), [app]);
  // PIXI'S PIPELINES BUILT IN THE BACKGROUND while the map loads. @see pipelines-soon
  useEffect(() => (app?.renderer ? pixiPipelinesSoon(app.renderer) : undefined), [app]);
  // (And a mesh may draw a stretch of its quads: the ground's bands share a chunk's buffers. @see meshRanges)
  useEffect(() => (app?.renderer ? meshRanges(app.renderer) : undefined), [app]);
  // (And a big table goes to the device a strip at a time: the browser keeps memory as big as the biggest write. @see stripWrites)
  useEffect(() => stripWrites((app?.renderer as unknown as { gpu?: { device?: { queue?: unknown } } } | undefined)?.gpu?.device?.queue), [app]);
  // THE LATTICE'S HOLD on the meter, where the company's AI is at work to
  // build it: not in the editor, a fixture, or The Model's own runs. @see LATTICE_AT
  useEffect(() => setLatticeReader(() =>
    !useWorldStore.getState().playing || startedOnFixture() || useFounderStore.getState().selectedFounderId === "model" || latticeDone()
    // Air-gapped, it builds no Lattice to wait on. @see game/machine KEYSTONES
    || keystone("airgap")), []);
  // NIGHT over the map in the game: one translucent sheet the size of the
  // screen, darker as the day turns. @see world/daylight
  const night = useRef<Graphics | null>(null);
  /** How dark it was last frame, 0–1: for the vehicles' lamps. */
  const nightNowRef = useRef(0);
  const nightKey = useRef("");
  /** Where the Ascension sequence was last frame, to hear its surge once. */
  const lastSeqP = useRef(0);
  const lightsRef = useRef<Lights | null>(null);
  const carGlowRef = useRef<CarGlow | null>(null);
  /** The night's light worked out on the map, where it is asked for; the lights that stand still, as last listed; and the night's grade this frame. @see render/gi */
  const giRef = useRef<{ gi: Gi; w: number; h: number } | null>(null);
  /** Whether the map's own light carried the Ascension's last frame: its dark is then deeper. */
  const ascLitRef = useRef(false);
  // THE CLOUDS over the map. @see render/clouds/clouds
  const cloudsRef = useRef<{ clouds: Clouds; w: number; h: number } | null>(null);
  // WHAT THE WATER MIRRORS, day and night: for the water layer it was made for. @see render/mirror
  /** Bands for the strip over the screen's top the water mirrors from, or (0) back to the screen's. @see mirror renderStrip */
  const stripCullRef = useRef<((above: number) => void) | null>(null);
  const mirrorRef = useRef<{ m: Mirror; of: unknown; off: () => void } | null>(null);
  const giStill = useRef<{ key: string; lights: GiLight[]; lit: Map<number, { colour: number; bias: number }> }>({ key: "", lights: [], lit: new Map() });
  /** The lit buildings' own windows, a floor at a time. @see render/lit-windows */
  const litRef = useRef<LitWindows | null>(null);
  const gradeRef = useRef(0xffffff);
  /** Where the vehicles' lamps are lit over the night, while the map's own light is laid; and the container they are in. @see town-render LampsOver */
  const lampsOverRef = useRef<LampsOver | null>(null), lampsRoot = useRef<Container | null>(null);
  /** The lamp posts' lanterns as last listed, and a count of the lists there have been. @see street-props lanternsOf */
  const giPosts = useRef<readonly unknown[]>([]), giPostsRev = useRef(0);
  /** The vehicles' beams this frame, four numbers apiece, and room for as many as are drawn. @see render/gi BEAM_WGSL */
  const giBeams = useRef(new Float32Array(4096 * BEAM_FLOATS));
  const lightsAt = useRef<{ grid: unknown; rev: number; crunch: boolean; shift: number }>({ grid: null, rev: -1, crunch: false, shift: -1 });
  useEffect(() => {
    const g = new Graphics();
    g.eventMode = "none";
    g.zIndex = 1e9;
    // MULTIPLIED IN: a grade over everything, the water's own shaders included. @see NIGHT_GRADE
    g.blendMode = "multiply";
    app.stage.sortableChildren = true;
    app.stage.addChild(g);
    night.current = g;
    // THE TOWN'S LIGHTS, over the night. @see createLights
    lightsRef.current = createLights(app.stage, 1e9 + 0.5);
    // THE VEHICLES' HEADLIGHTS, over the night too, under the town's lights. @see createCarGlow
    carGlowRef.current = createCarGlow(app.stage, 1e9 + 0.4);
    return () => {
      g.parent?.removeChild(g); g.destroy();
      night.current = null;
      lightsRef.current?.destroy();
      lightsRef.current = null;
      carGlowRef.current?.destroy();
      carGlowRef.current = null;
      giRef.current?.gi.destroy();
      giRef.current = null;
      cloudsRef.current?.clouds.destroy();
      cloudsRef.current = null;
      mirrorRef.current?.off(); mirrorRef.current?.m.destroy();
      mirrorRef.current = null;
      litRef.current?.destroy();
      litRef.current = null;
      // (Its children are the town layer's to destroy: each vehicle's own.)
      if (lampsRoot.current) { lampsRoot.current.removeChildren(); lampsRoot.current.parent?.removeChild(lampsRoot.current); lampsRoot.current.destroy(); }
      lampsRoot.current = null; lampsOverRef.current = null;
    };
  }, [app]);

  // Build the scene whenever the grid identity changes (new/resized map).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;

    // THE HOUSES' SHEET with the atlases, so a house is drawn from it the first time. @see houseSprites
    houseSprites().then(() => {
      if (cancelled || !rootRef.current) return;
      const bl = createBandLayer(grid.w, grid.h);
      const tl = createTerrainLayer(grid, useWorldStore.getState().palette, scale);
      const pl = createPavedLayer(grid, scale, app.renderer);
      pl.bays = (g) => bayMarksOf(trafficOf(getTown(), g).G, g, servedStops.current.ids);
      const sl = createStructureLayer();
      const water = useWorldStore.getState().getWaterField();
      sceneField.current = water?.columns ?? null;
      // THE MESH KNOWS ABOUT STOREYS, so a map with bridges on it draws on
      // the device like any other. The SOLVER still does not — see the effect
      // that builds it — which is the one thing left holding a bridged map on
      // the host. @see createGpuWaterLayer
      const onGpu = waterOnGpu();
      rendererRef.current = app?.renderer ?? null;
      // THE RENDERER'S DEVICE, for the water solver to run on. It was handed
      // over inside the development-only block of console hooks, so a
      // production build — and any page where something in that block threw
      // first — never had one, and the CPU stepped the water every frame on
      // a machine with a perfectly good GPU. @see heldDevice
      holdDevice((app?.renderer as unknown as { gpu?: { device: GPUDevice } } | undefined)?.gpu?.device ?? null);
      // NO GARBAGE COLLECTION. Pixi's frees the GPU data of anything it has
      // not drawn for a minute — and the map is cached in render groups, a
      // chunk of bands each, whose instructions still point at that data when
      // the chunk comes back on screen. Zoomed in with the tab left open, then
      // zoomed out: "[Buffer] used in submit while destroyed", every frame.
      // Reproduced by setting `renderer.gc.maxUnusedTime` low and calling
      // `renderer.gc.run()`. Everything here is destroyed explicitly when it
      // goes, so there is nothing for a collector to do. @see stopGarbageCollection
      if (app?.renderer) { stopGarbageCollection(app.renderer); boundBatchBinds(app.renderer); hookUniforms(app.renderer); redrawInPlace(app.renderer); adoptSheets(app.renderer); freeGraphicsContexts(); quietEmptyClears(); }
      // And room for a big map's uniforms on WebGPU. @see roomForUniforms
      if (app?.renderer) roomForUniforms(app.renderer);
      const fl = water && !onGpu ? createWaterLayer(water.columns, bl, scale) : null;
      gpuRef.current = water && onGpu ? createGpuWaterLayer(water.columns, bl, scale, surfaceOf(grid).source) : null;
      // Between the surface and the drips: a fall is drawn over the water
      // it is leaving and under the drops coming off it.
      faRef.current = water ? createFallLayer(bl, scale) : null;
      drRef.current = water ? createGpuDripLayer(bl, scale) : null;
      buildTerrain(tl, bl, grid);
      buildPaved(pl, bl, grid);
      syncStructures(sl, { bands: bl, grid, scale });

      rootRef.current.addChild(bl.root);
      blRef.current = bl;
      tlRef.current = tl;
      plRef.current = pl;
      slRef.current = sl;
      setShownStructures(sl);
      flRef.current = fl;
      // See expose-store: an animated structure's state is not observable from
      // outside any other way.
      if (import.meta.env.DEV) {
        window.__structures = sl;
        window.__bands = bl;
        window.__water = water;
        window.__waterLayer = fl;
        window.__falls = faRef.current;
        // The device-built sheets, so a harness can count what it drew.
        window.__sheets = () => gfRef.current;
        // And the drops, so a layer at a time can be hidden and timed.
        (window as unknown as { __drips?: () => unknown }).__drips = () => drRef.current;
        window.__solver = () => solverRef.current;
        window.__waterGpu = gpuRef.current;
        // The boats, for a harness to look at. @see world/boats
        (window as unknown as { __boats?: () => unknown }).__boats = () => getFleet();
        // And the town's traffic. @see world/agents
        (window as unknown as { __town?: () => unknown }).__town = () => getTown();
        // And the rivers' traffic, with the ports' yards. @see boats/traffic
        (window as unknown as { __traffic?: () => unknown }).__traffic = () => getTraffic();
        window.__renderer = app.renderer;
        // How many pages of the surface's readings are kept. @see restCorners
        (window as unknown as { __cornersHeld?: () => unknown }).__cornersHeld = cornersHeld;
        // And the app, to step its clock by hand where frames are not coming: `__app.ticker.update(t)`. A hidden tab's do not. @see hidden-tab-fakes-perf
        (window as unknown as { __app?: unknown }).__app = app;
        // The ground's mesh: its baked shade, to look at. @see sunShadeStep
        (window as unknown as { __groundMesh?: () => unknown }).__groundMesh = () => tlRef.current?.ground;
        // What the readback costs, answered by not doing it. @see setReadback
        window.__readback = setReadback;
        // And whether the dispatch region is the box or the map. @see setWholeMap
        window.__wholeMap = setWholeMap;
        window.__byBox = setByBox;
        // And which passes to leave out, for bisecting. @see setSkip
        window.__skip = setSkip;
        // And whether the lips come back as a list or as five whole arrays,
        // so the two can be diffed on one bench. @see setFallList
        window.__fallList = setFallList;
        // And whether depth comes back by the band or whole. @see setDepthBand
        window.__depthBand = setDepthBand;
        // The water's meshes, hidden, so the render pass can be timed with and
        // without them. @see showGpuWater
        // What the GPU spent, per pass, for a harness rather than the eye.
        window.__gpuTime = () => stampsNow()?.says() ?? null;
        window.__showWater = (show: boolean) => {
          if (gpuRef.current) showGpuWater(gpuRef.current, show);
        };
        // Drives frames by hand, because the browser throttles rAF whenever
        // the preview is not on screen and a throttled clock has wrecked more
        // than one measurement in this file's history. Runs the same three
        // steps the tick does — solve, build, render — and reports each.
        //
        // Twice over: once pipelined, which is how it really runs, and once
        // waiting on the device after every frame, which serialises the GPU
        // behind the CPU. The difference between the two is what the GPU is
        // doing while the CPU gets on with the next frame.
        // Does the vertex shader draw the same water as the mesh builder? It
        // builds its own scene and answers in pixels — see water-compare.
        window.__waterCompare = (o) => compareWaterPaths(app.renderer, o);
        /**
         * WHAT THE WATER MESH PUTS ON THE SCREEN YOU ARE LOOKING AT.
         *
         * `__pavingCheck` builds its own band layer and renders that, which is
         * the right way to test the BUILDER and the wrong way to find out why
         * the live picture differs from it — on a map where that check reports
         * the deck's water at 180 pixels a column, the screen can still show a
         * dry bridge, and then the difference is the live scene and nothing
         * else. This renders the LIVE root twice, once with the water meshes
         * drawing and once without, and counts what changed: over the whole
         * frame, and over the span alone.
         *
         * Nought over the span with thousands over the frame is water that is
         * being drawn and then painted over. Nought in both is a mesh that is
         * not reaching the frame at all. @see showGpuWater
         */
        window.__liveWaterPixels = async () => {
          const bl = blRef.current, wl = gpuRef.current;
          const field = useWorldStore.getState().getWaterField();
          const g = useWorldStore.getState().grid;
          if (!bl || !wl || !field) return { ok: false, why: "no live water mesh" };
          // THE SCREEN, NOT THE BAND ROOT. The camera is a viewport ABOVE
          // `bl.root`, so rendering the root renders the map with no camera on
          // it at all — in world coordinates, into a square that has nothing to
          // do with what is on the monitor. The first reading off this put the
          // span at x -198..198 of a 900 frame and counted 951 water pixels for
          // a whole river, which is a crop and not a measurement.
          const W = Math.round(app.renderer.width);
          const H = Math.round(app.renderer.height);
          const shoot = () => {
            const target = RenderTexture.create({ width: W, height: H, antialias: false });
            app.renderer.render({ container: app.stage, target, clear: true });
            const out = app.renderer.extract.pixels(target);
            target.destroy(true);
            return out.pixels;
          };
          // AND THE SPAN THROUGH PIXI'S OWN TRANSFORM, so it lands where the
          // camera actually put it, at the scale the layers were built at.
          const camScale = useWorldStore.getState().scale;
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (let ty = 0; ty < g.h; ty++) {
            for (let tx = 0; tx < g.w; tx++) {
              if (g.deck[ty * g.w + tx] === 0) continue;
              const w = cellToWorld(tx, ty, g.deckZ[ty * g.w + tx], camScale);
              const p = bl.root.toGlobal({ x: w.wx, y: w.wy });
              const rx = HW * camScale * bl.root.worldTransform.a;
              const ry = HH * camScale * bl.root.worldTransform.d;
              x0 = Math.min(x0, p.x - rx); x1 = Math.max(x1, p.x + rx);
              y0 = Math.min(y0, p.y - ry * 3); y1 = Math.max(y1, p.y + ry);
            }
          }
          // AND THE DECK'S OWN SHARE OF IT, which the box above cannot give:
          // that box holds the channel under the span as well, and a river
          // seen beside a bridge counts the same as water standing on it.
          //
          // The readback FIRST, and every shot after it, because this is the
          // one step that yields: taken between the shots, a frame of the
          // river moving would land in the difference as water the deck was
          // drawing. @see silenceDecks
          const c = field.columns;
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device ?? null;
          const hush = await silenceDecks(app.renderer, device, wl.sources[0], c);
          drawGpuWater(wl, c, bl, 1 / 60, true, solverRef.current !== null);
          const noDeck = shoot();
          hush?.();
          drawGpuWater(wl, c, bl, 1 / 60, true, solverRef.current !== null);

          const was = wl.drawing;
          showGpuWater(wl, true);
          const on = shoot();
          showGpuWater(wl, false);
          const off = shoot();
          showGpuWater(wl, was);
          let all = 0, span = 0, deckAll = 0, deckSpan = 0;
          const w = W;
          for (let i = 0; i < on.length; i += 4) {
            let d = 0, dd = 0;
            for (let k = 0; k < 4; k++) {
              d = Math.max(d, Math.abs(on[i + k] - off[i + k]));
              dd = Math.max(dd, Math.abs(on[i + k] - noDeck[i + k]));
            }
            const p = i / 4, sxp = p % w, syp = (p / w) | 0;
            const inSpan = sxp >= x0 && sxp <= x1 && syp >= y0 && syp <= y1;
            if (d > 5) { all++; if (inSpan) span++; }
            if (dd > 5) { deckAll++; if (inSpan) deckSpan++; }
          }
          return {
            waterPixelsWholeFrame: all, waterPixelsOverTheSpan: span,
            // The deck's water alone, which is the number in question.
            deckWaterPixels: deckAll, deckWaterPixelsOverTheSpan: deckSpan,
            deckHeldInHostCopy: +(() => {
              let h = 0;
              for (let a = 1; a < field.columns.layers; a++) {
                for (let i = 0; i < field.columns.cells; i++) {
                  h += field.columns.depth[a * field.columns.cells + i];
                }
              }
              return h;
            })().toFixed(2),
            spanBox: x0 === Infinity ? null
              : { x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1) },
            frame: { w: W, h: H },
            why: all === 0 ? "the water mesh reaches no pixel at all"
              : deckAll === 0
                ? "the deck's own water reaches no pixel: it is not being drawn"
                : null,
          };
        };
        /**
         * DOES A BAND EVER NEED MORE QUADS THAN IT WAS ALLOWED TO DRAW?
         *
         * The gathering counts the quads worth drawing on the GPU and the
         * count comes back by an ASYNC mapping, so the number a frame draws by
         * is an earlier frame's count plus `SPARE` of headroom. Ask for more
         * than that in one frame and the extra quads are simply not drawn —
         * and the next frame, when the count has caught up, they are. A hole
         * that opens and heals.
         *
         * Which is what a fall ending looks like from the mesh's side: while
         * the sheet is going over, the lip's side faces are not drawn; when it
         * stops they all come back at once, in the handful of bands the span
         * lies on. @see roomFor, quadDraws
         */
        /**
         * THE DECK'S DRAWN WATER, FRAME BY FRAME. A hole is a dip.
         *
         * Everything upstream of the picture has been cleared: the ids never
         * drop a wet column, no band is ever short of quads, the depths are
         * on the device and the sheet is labelled. So this stops asking why
         * and measures the symptom — how many pixels of the span are the
         * deck's water, every frame — and keeps the frames where that falls
         * off a cliff and comes back.
         *
         * The reference is one frame with the deck's ids emptied, so "the
         * deck's water" means the pixels that exist only because it is there.
         * Kept for the whole run: the camera does not move during it.
         */
        window.__watchDeckPixels = (frames = 150) => new Promise((done) => {
          const bl = blRef.current, wl = gpuRef.current;
          const field = useWorldStore.getState().getWaterField();
          const g = useWorldStore.getState().grid;
          if (!bl || !wl || !field) { done({ ok: false, why: "no live water mesh" }); return; }
          const W = Math.round(app.renderer.width), H = Math.round(app.renderer.height);
          const shoot = () => {
            const target = RenderTexture.create({ width: W, height: H, antialias: false });
            app.renderer.render({ container: app.stage, target, clear: true });
            const out = app.renderer.extract.pixels(target);
            target.destroy(true);
            return out.pixels;
          };
          const camScale = useWorldStore.getState().scale;
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (let ty = 0; ty < g.h; ty++) {
            for (let tx = 0; tx < g.w; tx++) {
              if (g.deck[ty * g.w + tx] === 0) continue;
              const w = cellToWorld(tx, ty, g.deckZ[ty * g.w + tx], camScale);
              const p = bl.root.toGlobal({ x: w.wx, y: w.wy });
              const rx = HW * camScale * bl.root.worldTransform.a;
              const ry = HH * camScale * bl.root.worldTransform.d;
              x0 = Math.min(x0, p.x - rx); x1 = Math.max(x1, p.x + rx);
              y0 = Math.min(y0, p.y - ry * 3); y1 = Math.max(y1, p.y + ry);
            }
          }
          const c = field.columns, cells = c.cells;
          const deck: number[] = [];
          for (let i = 0; i < cells; i++) {
            for (let a = 1; a < c.layers; a++) {
              const ia = a * cells + i;
              if (c.roof[ia] > c.ground[ia]) deck.push(ia);
            }
          }
          const SETTLE = 20;
          // A MASK OF WHAT IS USUALLY THE DECK'S WATER, and then the pixels
          // inside it that have gone back to looking like bare deck.
          //
          // The total was the wrong measurement. Summed over the whole span it
          // swings 78,000 to 114,000 as the water moves, so a hole of a few
          // thousand pixels — which is what somebody SEES — is inside the
          // noise and the run came back "never dipped" on a frame the fault
          // was on the screen. A hole is local, so it has to be counted
          // locally: a pixel that has been this deck's water and is now the
          // reference again is a pixel you can see the deck through.
          const bx0 = Math.max(0, Math.floor(x0)), bx1 = Math.min(W - 1, Math.ceil(x1));
          const by0 = Math.max(0, Math.floor(y0)), by1 = Math.min(H - 1, Math.ceil(y1));
          const bw = Math.max(0, bx1 - bx0 + 1);
          const mask = new Uint8Array(bw * Math.max(0, by1 - by0 + 1));
          const LEARN = SETTLE + 30;
          const series: {
            n: number; px: number; holes: number; air: number; wet: number;
          }[] = [];
          let n = 0;
          /**
           * THE REFERENCE: the same picture with the deck's water not drawn.
           *
           * ON BOTH SOURCES. Emptying the host's copy alone leaves the device's
           * depth texture full, and the shader draws an unlabelled column as
           * pseudo-sheet `-1` rather than skipping it — so the reference used
           * to contain the very water it was the reference for. @see silenceDecks
           *
           * SETTLED FIRST, and the first frames after it thrown away. Taken
           * cold, the count climbed 771 to 2624 over eleven frames with the
           * wet column count dead still at 133 — the picture catching up with
           * having had the deck emptied and put back, reported as eleven
           * frames of holes. That is this tool's own wake, not the map's.
           */
          let bare: ReturnType<typeof shoot> = new Uint8ClampedArray(0);
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device ?? null;
          // NOTHING MAY YIELD between the silence and the restore, so the
          // readback is awaited out here and every draw and shot below it is
          // one synchronous stretch. @see silenceDecks
          void silenceDecks(app.renderer, device, wl.sources[0], c).then((hush) => {
            for (let k = 0; k < 3; k++) {
              drawGpuWater(wl, c, bl, 1 / 60, true, solverRef.current !== null);
              shoot();
            }
            bare = shoot();
            hush?.();
            for (let k = 0; k < 3; k++) {
              drawGpuWater(wl, c, bl, 1 / 60, true, solverRef.current !== null);
              shoot();
            }
            requestAnimationFrame(tick);
          });
          const tick = () => {
            const now = shoot();
            let px = 0, holes = 0;
            for (let sy = by0; sy <= by1; sy++) {
              for (let sx = bx0; sx <= bx1; sx++) {
                const i = (sy * W + sx) * 4;
                let d = 0;
                for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(now[i + k] - bare[i + k]));
                const m = (sy - by0) * bw + (sx - bx0);
                if (d > 5) {
                  px++;
                  if (n < LEARN) mask[m] = 1;
                } else if (mask[m]) holes++;
              }
            }
            let wet = 0;
            for (const ia of deck) if (c.depth[ia] > c.params.dryDepth) wet++;
            // THE AIR OFF THE DECK'S OWN LIPS, not the map's. A map with a
            // river in it always has something falling somewhere, so watching
            // `waterInAir` for "a fall ended" waits for a moment that never
            // comes — twice it sampled a hundred and fifty frames and told me
            // nothing had finished. What has to go to nought is the water in
            // the air off THIS span. @see fallEdge
            let deckAir = 0;
            const air = c.falls.air;
            for (let p = 0; p < c.layers * c.layers; p++) {
              if (((p / c.layers) | 0) < 1) continue;   // the near slot is the deck's
              const base = p * cells * 2;
              for (let k = 0; k < cells * 2; k++) deckAir += air[base + k];
            }
            series.push({ n, px, holes, air: +deckAir.toFixed(4), wet });
            if (++n < frames) requestAnimationFrame(tick);
            else {
              const live = series.slice(SETTLE);
              const all = live.map((s) => s.px).sort((a, b) => a - b);
              const med = all[all.length >> 1] || 0;
              const dips = live.filter((s) => s.px < med * 0.6);
              // WHERE A FALL ENDED: the air was carrying something and then
              // was not. The window round that is the thing to look at, and
              // it is reported whether or not anything dipped — "the fall
              // ended here and nothing happened" is an answer too.
              let ended = -1;
              for (let k = 10; k < live.length; k++) {
                if (live[k].air > 1e-4) continue;
                let had = false;
                for (let j = k - 10; j < k; j++) if (live[j].air > 1e-3) had = true;
                if (had) { ended = k; break; }
              }
              // AND THE WORST FRAME EITHER WAY, so this always hands back the
              // most suspicious window it saw rather than nothing at all.
              let low = 0;
              for (let k = 1; k < live.length; k++) if (live[k].px < live[low].px) low = k;
              // THE MOST HOLE, which is the measurement that matters now.
              const after = series.slice(LEARN);
              let worst = 0;
              for (let k = 1; k < after.length; k++) {
                if (after[k].holes > after[worst].holes) worst = k;
              }
              // The steepest fall in the air off the span, which is the moment
              // a sheet stopped whether or not it reached exactly nought.
              let drop = 0, dropAt = -1;
              for (let k = 1; k < live.length; k++) {
                const by = live[k - 1].air - live[k].air;
                if (by > drop) { drop = by; dropAt = k; }
              }
              done({
                frames: n, settleSkipped: SETTLE,
                median: med, min: all[0], max: all[all.length - 1],
                sawAFallEnd: ended >= 0,
                aroundTheEnding: ended >= 0
                  ? live.slice(Math.max(0, ended - 6), ended + 10) : null,
                // The biggest drop in the air off the span, and the emptiest
                // frame, with their windows — always, so a run that catches no
                // clean ending still says where it came closest.
                biggestDropInDeckAir: dropAt >= 0
                  ? { at: live[dropAt].n, by: +drop.toFixed(4),
                    window: live.slice(Math.max(0, dropAt - 6), dropAt + 10) }
                  : null,
                emptiestFrame: { at: live[low]?.n, px: live[low]?.px,
                  window: live.slice(Math.max(0, low - 6), low + 10) },
                // THE HOLE ITSELF: how many pixels that had been this deck's
                // water went back to bare, and when. @see mask
                maskLearnedOver: LEARN - SETTLE,
                maskPixels: mask.reduce((t, v) => t + v, 0),
                worstHolePixels: after[worst]?.holes ?? 0,
                aroundTheHole: after.length
                  ? after.slice(Math.max(0, worst - 6), worst + 10) : null,
                dipFrames: dips.length, dips: dips.slice(0, 20),
                ok: (after[worst]?.holes ?? 0) < 200,
                why: (after[worst]?.holes ?? 0) >= 200
                  ? `${after[worst].holes} pixels that had been this deck's water`
                    + ` went back to bare at frame ${after[worst].n}`
                  : "nothing that had been the deck's water ever went back to bare",
                note: ended >= 0 ? null
                  : "no fall ENDED while this was watching — the air never went"
                    + " from carrying something to carrying nothing. Run it again"
                    + " so that a sheet finishes during the sample.",
              });
            }
          };
        });
        window.__watchQuadRoom = (frames = 240) => new Promise((done) => {
          const wl = gpuRef.current;
          const g0 = useWorldStore.getState().grid;
          if (!wl?.gather) {
            done({ ok: false, why: "no gathering attached — nothing to be short of" });
            return;
          }
          const deckBands = new Set<number>();
          for (let y = 0; y < g0.h; y++) {
            for (let x = 0; x < g0.w; x++) if (g0.deck[y * g0.w + x] !== 0) deckBands.add(x + y);
          }
          const short: unknown[] = [];
          let worst = 0, n = 0;
          const tick = () => {
            const g = wl.gather;
            if (g) {
              // BOTH TIERS, each against its own count: the roofed tier has
              // a list of its own since the gathering sorts by tier, and a
              // shortfall there drops water from under a span exactly as one
              // in the open tier drops it from everywhere else.
              // @see QuadList.second
              const B = wl.meshes.length;
              const tiers = wl.under.length ? 2 : 1;
              for (let t = 0; t < tiers; t++) {
                for (let b = 0; b < B; b++) {
                  const mesh = t ? wl.under[b] : wl.meshes[b];
                  const drew = mesh.geometry.instanceCount;
                  const wanted = g.count[t * B + b] ?? 0;
                  if (wanted > drew) {
                    const by = wanted - drew;
                    if (by > worst) worst = by;
                    if (short.length < 30) {
                      short.push({
                        n, band: b, tier: t ? "roofed" : "open", wanted, drew, by,
                        onASpan: deckBands.has(b), grew: g.grew[t * B + b],
                      });
                    }
                  }
                }
              }
            }
            if (++n < frames) requestAnimationFrame(tick);
            else {
              done({
                frames: n, spanBands: [...deckBands].sort((a, b) => a - b),
                worstShortfall: worst, shortfalls: short.length, short,
                ok: worst === 0,
                why: worst > 0
                  ? `a band wanted ${worst} more quads than it was drawing`
                  : "no band ever wanted more than it drew",
              });
            }
          };
          requestAnimationFrame(tick);
        });
        /**
         * DECKED COLUMNS THE MESH IS NOT DRAWING, with drawn ones either side.
         *
         * Asked with the rule the builder, the gathering and the vertex
         * shader all decide by, which since the brink gate was reverted is a
         * plain cutoff on depth — `quadDraws` part 0 and `findBodies` both ask
         * exactly this. A column missing with its neighbours present IS a
         * hole, and its depth and its brink say why it was left out.
         *
         * OF THE HOST'S COPY, though, and that is its limit: the shader draws
         * the DEVICE's depth, which is several frames ahead of this. A span
         * can read clean here and have a hole on it. @see __deviceIds
         */
        window.__deckHolesNow = () => {
          const fld = useWorldStore.getState().getWaterField();
          if (!fld) return { ok: false, why: "no water field" };
          const f = fld.columns, cells = f.cells, dry = f.params.dryDepth;
          const deckAt = (i: number) => f.roof[cells + i] > f.ground[cells + i];
          const drawn = (i: number) => f.depth[cells + i] > dry;
          const holes: unknown[] = [];
          for (let cy = 1; cy < f.ny - 1; cy++) {
            for (let cx = 1; cx < f.nx - 1; cx++) {
              const i = cy * f.nx + cx;
              if (!deckAt(i) || drawn(i)) continue;
              const across = deckAt(i - 1) && drawn(i - 1)
                && deckAt(i + 1) && drawn(i + 1);
              const along = deckAt(i - f.nx) && drawn(i - f.nx)
                && deckAt(i + f.nx) && drawn(i + f.nx);
              if (!across && !along) continue;
              if (holes.length < 12) {
                holes.push({
                  cx, cy, depth: +f.depth[cells + i].toFixed(6),
                  floor: f.ground[cells + i],
                  brink: +atBrink(
                    f.nx, f.ny, i, f.ground, f.depth, dry, FALL_MIN, cells, f.roof,
                  ).toFixed(3),
                  neighbourDepths: [
                    +f.depth[cells + i - 1].toFixed(4),
                    +f.depth[cells + i + 1].toFixed(4),
                    +f.depth[cells + i - f.nx].toFixed(4),
                    +f.depth[cells + i + f.nx].toFixed(4),
                  ],
                });
              }
            }
          }
          let wet = 0, damp = 0, zero = 0;
          for (let i = 0; i < cells; i++) {
            if (!deckAt(i)) continue;
            const d = f.depth[cells + i];
            if (d > dry) wet++; else if (d > 0) damp++; else zero++;
          }
          return {
            dryDepth: dry, deckWet: wet, deckDamp: damp, deckZero: zero,
            holes: holes.length, examples: holes,
            ok: holes.length === 0,
            why: holes.length
              ? `${holes.length} decked columns are not drawn with drawn`
                + " neighbours either side"
              : "no decked column is skipped between drawn ones",
          };
        };
        /**
         * HOW FAR BEHIND THE HOST'S COPY OF THE DEPTHS IS, on the decks.
         *
         * The device's depth texture — the one the vertex shader samples,
         * filled by `copyOut` on the end of the solver's own command buffer —
         * read straight back and held against the array the host holds.
         *
         * This was built to catch a worse consequence of the same gap: sheet
         * ids computed on the host from that stale copy and read by the shader
         * against fresh depths, which left wet columns on a span unlabelled
         * and drew them as pseudo-sheet -1. It measured thirteen such columns
         * on one frame. That cause is gone — the grouping is decided at the
         * corner now, from the device's own data — and what is left is the gap
         * itself, which still governs every fall, because on a bridged map the
         * sheets are drawn on the host from this copy while the surface they
         * meet is the device's. @see render/sheet-group, accountDecks
         */
        window.__deviceDepth = async () => {
          const wl = gpuRef.current;
          const f = useWorldStore.getState().getWaterField();
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device ?? null;
          if (!wl || !f) return { ok: false, why: "no device water layer" };
          if (!device) return { ok: false, why: "not on the WebGPU path" };
          if (!solverRef.current) {
            return { ok: false, why: "the host is solving: there is no second copy" };
          }
          const c = f.columns;
          const depthTex = gpuOf(app.renderer, wl.sources[0]);
          if (!depthTex) return { ok: false, why: "no GPU texture behind the depths" };
          const dev = await readFloatRows(device, depthTex, c.nx, 0, c.ny * c.layers);
          return { ...accountDecks(c, dev), dryDepth: c.params.dryDepth };
        };
        /**
         * The same, frame by frame, keeping the worst.
         *
         * The gap opens as a front moves and closes as the readback catches
         * up, so a snapshot taken by hand lands on a quiet frame more often
         * than not. One readback in flight at a time; a frame that arrives
         * while the last is still mapping is skipped rather than queued, which
         * keeps this from becoming the thing it is measuring.
         *
         * ONE SAMPLE TAKEN FIRST, and the run abandoned if it is not an
         * account at all. A watch that treats "the host is solving" as a
         * hundred and fifty clean frames is the failure this whole exercise
         * has been about: it would report `ok` for a map it never measured.
         */
        window.__watchDeviceDepth = async (frames = 240) => {
          // An account, or the reason there is not one. @see accountDecks
          const account = (r: unknown) =>
            (r as Partial<DeckAccount>).deckColumns === undefined
              ? null : r as DeckAccount;
          const first = account(await window.__deviceDepth!());
          if (!first) return await window.__deviceDepth!();
          if (first.deckColumns === 0) {
            return { ...first, ok: false, why: "no storeyed columns: nothing to watch" };
          }
          const bad = (r: DeckAccount) => r.deviceWetHostDry + r.hostWetDeviceDry;
          return new Promise((done) => {
            let seen = 0, sampled = 0, busy = false;
            let worst = first, worstAt = 0;
            const series: { n: number; devWetHostDry: number; hostWetDevDry: number }[] = [];
            const tick = () => {
              if (seen++ >= frames) {
                done({
                  frames: seen, sampled, worstFrame: worstAt,
                  worstGap: worst.worstGap, worstAt: worst.worstAt,
                  // Only the frames where the two copies actually differed:
                  // a clean run is an empty list, which is the answer.
                  disagreed: series,
                  worst,
                  ok: bad(worst) === 0,
                  why: bad(worst) === 0
                    ? "the two copies agreed about which decked columns hold"
                      + " water on every sampled frame"
                    : `frame ${worstAt}: ${worst.why ?? ""}`,
                });
                return;
              }
              requestAnimationFrame(tick);
              if (busy) return;
              busy = true;
              const at = seen;
              void window.__deviceDepth!().then((r) => {
                const a = account(r);
                if (!a) return;
                if (bad(a) > 0 && series.length < 60) {
                  series.push({
                    n: at, devWetHostDry: a.deviceWetHostDry,
                    hostWetDevDry: a.hostWetDeviceDry,
                  });
                }
                if (bad(a) > bad(worst)) { worst = a; worstAt = at; }
                sampled++;
              }).finally(() => { busy = false; });
            };
            requestAnimationFrame(tick);
          });
        };
        // AND WHETHER THE WATER ON A BRIDGE REACHES THE SCREEN AT ALL, which
        // the comparison above cannot answer: it renders the two water
        // builders against each other and nothing else, so a ROAD painted over
        // both of them is invisible to it. @see checkWaterOverPaving
        // THE TWO SHEET BUILDERS, in pixels. The one comparison the water did
        // not have: `__waterCompare` draws no falls and `__frameCompare`
        // compares fields, which a sheet is not. @see compareSheetPaths
        window.__sheetCompare = async (o) => {
          const dev = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device ?? null;
          if (!dev) return { ok: false, why: "not on the WebGPU path" };
          return compareSheetPaths(app.renderer, dev, o);
        };
        window.__pavingCheck = async (o) => {
          // POINTED AT THE LIVE MAP by default, because the `crossing`
          // fixture draws its deck water perfectly well and a generated map
          // does not — a check that only ever runs on the fixture would have
          // passed the whole time. Pass `{live: false}` for the fixture.
          const st = useWorldStore.getState();
          const live = o?.live ?? true;
          const wf = live ? st.getWaterField() : null;
          const dev = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device ?? null;
          return checkWaterOverPaving(app.renderer, st.palette, {
            ...o,
            grid: live ? st.grid : null,
            // THE WATER THAT IS ACTUALLY THERE, unless asked for a film.
            water: live && o?.film !== true ? wf?.columns ?? null : null,
            device: dev,
          });
        };
        // THE SPIKE for the compute port — see `render/compute-spike`. Behind
        // `?spike` because it draws a bar chart over the map and exists to
        // answer one question before three weeks of work rest on the answer.
        if (new URLSearchParams(location.search).has("spike")) {
          const spike = createSpike(app.renderer);
          window.__spike = async () => {
            if (!spike) return { ok: false, why: "no WebGPU device on this renderer" };
            spike.run();
            app.renderer.render({ container: app.stage });
            const got = await spike.read();
            const want = spikeExpected();
            let worst = 0;
            for (let i = 0; i < want.length; i++) {
              worst = Math.max(worst, Math.abs(got[i] - want[i]));
            }
            return { ok: worst < 1e-6, worst, first: [...got.slice(0, 6)], n: got.length };
          };
          if (spike) {
            // On the STAGE, not the world root: the chart is an instrument and
            // not part of the map, and in world space the camera shrinks it to
            // a smudge exactly where the answer needs to be legible.
            spike.mesh.x = 40;
            spike.mesh.y = 160;
            app.stage.addChild(spike.mesh);
          }
        }
        // ONE PASS, both ways, from one state — see `fluid/gpu/compare-pass`.
        // The instrument the compute port is built against: a disagreement
        // here has exactly one candidate, which is why the passes go over one
        // at a time. `bun test` cannot run WGSL, so this lives in the browser.
        window.__accelCompare = async (
          settle = 90, wind?: number,
          through?: "diffuse" | "accelerate" | "limit" | "divergence" | "apply"
          | "falls",
          solo?: boolean,
        ) => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return { ok: false, why: "no WebGPU device" };
          return compareAccelerate(device, settle,
            wind === undefined ? undefined : () => accelScene(wind), through, solo);
        };
        // WHOLE FRAMES, both solvers, from one scene — the only question a
        // person watching the water would ask. @see compareFrames
        window.__frameCompare = async (
          frames = 60, sprayScene = false,
          bridged: boolean | "dry" | "road" | "full" = false,
          temp?: number,
        ) => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return { ok: false, why: "no WebGPU device" };
          // THE SPRAY SCENE CARRIES AN ACCEPTED DIVERGENCE and its own bounds
          // say so, rather than every scene being loosened to let it pass.
          // @see SPRAY_BOUNDS
          // AND A SCENE WITH A BRIDGE IN IT, which is the only one that
          // exercises a slot pair that is not (0,0). @see spanned
          // AND THE WORLD'S OWN CROSSING, which is the only one of the three
          // whose geometry somebody could actually build. @see crossingPoured
          if (bridged === "road") {
            return compareFrames(device, frames, crossingPoured, undefined, SPRAY_BOUNDS, temp);
          }
          if (bridged) {
            return compareFrames(
              device, frames,
              bridged === "dry" ? spannedDry : bridged === "full" ? spannedFull : spanned,
              undefined, bridged === "dry" ? undefined : SPRAY_BOUNDS, temp,
            );
          }
          // THE WINDY SCENE ON ITS OWN BOUNDS. @see WIND_BOUNDS
          return sprayScene
            ? compareFrames(device, frames, spray, undefined, SPRAY_BOUNDS, temp)
            : compareFrames(device, frames, accelScene, undefined, WIND_BOUNDS, temp);
        };
        // THE SAME POUR, DRIVEN LIKE THE TICK. @see checkPourLive
        // STARTED RATHER THAN AWAITED: it paces itself on animation frames, so
        // it only runs while the tab is in front, and a caller that awaited it
        // from a console would be waiting on frames it is itself preventing.
        // The answer lands in `__pourLiveResult`.
        window.__pourLive = (
          frames = 40, openEdge = false, onWet = false, twin = false,
          pace = "frame" as "frame" | "free", away = 0,
        ) => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return "no WebGPU device";
          (window as unknown as { __pourLiveResult?: unknown }).__pourLiveResult = null;
          void checkPourLive(
            device, frames, openEdge, onWet, twin, undefined, pace, away,
          ).then((r) => {
              (window as unknown as { __pourLiveResult?: unknown })
                .__pourLiveResult = r;
            });
          return "started";
        };
        // A POUR, between frames, the way a click lands. @see checkPour
        // `breaking` is a switch rather than a constant because the leak this
        // is chasing starts at about the frame a collapsing pour begins to
        // break, and the cheapest way to accuse the diffusion is to take it
        // away and pour again.
        window.__pourCheck = async (
          onWet = false, breaking = true, openEdge = true, frames = 24,
          wind?: number,
        ) => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return { ok: false, why: "no WebGPU device" };
          const build = () => {
            const f = flat();
            f.params.breaking = breaking ? 1 : 0;
            // THE WIND OFF makes the scene symmetric, and a symmetric scene is
            // worth a great deal: any asymmetry left in the answer is then the
            // solver's and not the weather's. With it on the two sides drift
            // apart for a reason that is not a fault — the substep sizes are
            // each solver's own, so the clock the wind is a function of is not
            // quite the same clock.
            if (wind !== undefined) f.params.wind = wind;
            return f;
          };
          return checkPour(device, build, openEdge, true, frames, onWet);
        };
        // THE CLIFF INDEX, which is not a pass in a substep — it runs once a
        // frame and produces the set the falls are dispatched over, so it is
        // compared on its own rather than through its effect on water.
        window.__cliffCompare = async (
          settle = 90, sprayScene: boolean | "span" | "dry" = false,
          fresh = false,
        ) => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return { ok: false, why: "no WebGPU device" };
          // THE BRIDGED SCENES TOO. A lip is an edge between two SLOTS now,
          // and on a map with one storey every one of them is (0,0).
          const build = sprayScene === "span" ? spanned
            : sprayScene === "dry" ? spannedDry
              : sprayScene ? spray : undefined;
          return compareCliffs(device, settle, build, fresh);
        };
        // THE SPRAY, which the scene above deliberately never reaches — its
        // drop is kept under `BREAK` so the five passes before the falls are
        // compared on water that is only flowing. This one throws a sheet off
        // a shelf tall enough to come apart, which is the only way the shed
        // branch, the outbox and the drain are run at all.
        // A HUNDRED AND FIFTY FIVE frames, which is not arbitrary. A sheet
        // banks a fortieth of a drop a step, so which edges cross the line in
        // the one step under test is a matter of phase: most settle counts
        // reach the crowns and not the shed spray, or the other way about.
        // This one reaches both — four shed drops and fifty four crowns — and
        // a comparison that misses half the branch is a comparison that will
        // one day be quietly wrong about it. `sprayed` says which it got.
        // ONE PASS, ON A COLLAPSING POUR — the scene where the LIMITER fires.
        // `__accelCompare`'s scene is a settled sheet and never asks a cell for
        // more water than it has, so every pass agreed on it while a pour was
        // losing eight per cent of itself. @see pour
        window.__pourPass = async (
          settle = 12, through = "apply", solo = true,
        ) => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return { ok: false, why: "no WebGPU device" };
          return compareAccelerate(
            device, settle, pourScene,
            through as "limit" | "divergence" | "apply", solo,
          );
        };
        // ONE PASS, ON A MAP WITH A BRIDGE ON IT — the only scene where a
        // slot pair that is not (0,0) carries anything. Every other scene here
        // runs each of these loops exactly once, on the ground, so the whole
        // of the slot arithmetic is unexercised by them and a pass could be
        // wrong about a roof in any way at all and still come back clean.
        // @see spanned
        window.__spanPass = async (
          settle = 30, through = "limit", solo = true, dry: boolean | "full" = false,
        ) => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return { ok: false, why: "no WebGPU device" };
          return compareAccelerate(
            device, settle, dry === "full" ? spannedFull : dry ? spannedDry : spanned,
            through as "diffuse" | "accelerate" | "limit" | "divergence"
              | "apply" | "falls" | "landings",
            solo,
          );
        };
        window.__sprayCompare = async (settle = 155, through = "landings") => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return { ok: false, why: "no WebGPU device" };
          return compareAccelerate(
            device, settle, spray,
            through as "falls" | "landings", true,
          );
        };
        // EVERY PASS, AGAINST THE MAP IN FRONT OF YOU — see `gpu/check-live`.
        // Not the switch, which exists and is on: this says WHICH of the seven
        // passes disagrees, where the frame comparison only says that two
        // solvers do. It is slow on purpose — the whole field goes up and comes
        // back every time — and it points at your own terrain, which is where
        // the faults have all come from.
        window.__gpuCheck = async () => {
          const device = (app.renderer as unknown as { gpu?: { device: GPUDevice } })
            .gpu?.device;
          if (!device) return [{ pass: "—", ok: false, why: "no WebGPU device" }];
          const field = useWorldStore.getState().getWaterField();
          if (!field) return [{ pass: "—", ok: false, why: "no water field" }];
          return checkLive(device, field.columns);
        };
        const scene = { water, bl, grid };
        const renderer = app.renderer, stage = app.stage;
        /**
         * SYNC OFF MISMEASURES THE DEVICE PATH, and it does it convincingly.
         *
         * The loop below is wholly synchronous, so nothing yields to the event
         * loop inside it and no `mapAsync` promise can resolve while it runs.
         * On the device path that means the solver never gets its readback
         * back: it stalls on its own mapping, and the cost surfaces in the
         * render call, where it reads as the RENDERER having got slower. On a
         * bridged map at 64 tiles it reported the device path 10% worse than
         * the host's. With `sync` on, the same pair is 100.6ms against 16.8,
         * and real rAF says 18.2 against 8.3.
         *
         * So: `sync` on is the honest reading for anything with a readback in
         * it, and a device number taken with it off is worth nothing until it
         * has been taken again with it on. @see hidden tab, same genre
         */
        window.__waterBench = async (
          n = 200, sync = false,
          // EACH FRAME'S OWN WAIT, and a hook before each frame — for a sweep
          // that moves the view frame by frame and wants to know which frames
          // the GPU fell behind on. `warm` frames run first, untimed.
          o: { each?: (i: number) => void; warm?: number; dt?: number } = {},
        ) => {
          const field = useWorldStore.getState().getWaterField();
          // THE SOLVER AND THE MESH ARE TWO CHOICES, and this reported one
          // name for both. `path` was read off the solver while `build` ran
          // whichever layer existed, so a device solver drawing the host's
          // mesh — which is what `?cpuwater=1` plus the GPU toggle IS —
          // reported `drawWater`'s twenty-five milliseconds under the name
          // `device`, next to a `solve` of nought. The build was the honest
          // cost of what that frame builds; the label said it belonged to the
          // path that does not build it.
          const onDevice = solverRef.current !== null;
          const cpu = flRef.current, gpu = gpuRef.current;
          if (!field || !scene.bl || (!cpu && !gpu)) return null;
          const device = (renderer as unknown as { gpu?: { device: GPUDevice } }).gpu?.device;
          // THE STAMPS GO ROUND TOO. They are resolved at the end of the
          // ticker's frame, and the bench does not use the ticker — so without
          // this a bench fills the query set, stops timing at the cap, and
          // reports whatever the live path last left behind. @see flushStamps
          const frame = () => {
            // THE VIEW A PERF SCENE PINNED, if one did: put back before every
            // frame, because the pane's own size and the viewport's React
            // props can each undo it between two. @see pinView
            applyPinned(renderer as unknown as Renderer, useWorldStore.getState().viewport);
            // THE BANDS THIS CAMERA SHOWS, as the tick would cull them.
            cullBandsRef.current?.();
            groundCacheRef.current?.step();
            renderer.render({ container: stage });
            flushStamps(
              (renderer as unknown as { gpu?: { device: GPUDevice } })
                .gpu?.device ?? null,
              true,
            );
          };
          // THE TICK'S OWN FRAME OF WATER, not a copy of the parts somebody
          // remembered. This used to step the solver and build the mesh and
          // nothing else — no springs, no pipes, no gathering, no falls, no
          // drips — so it timed a frame nobody plays. @see waterFrameRef
          //
          // AND THE TICKER STOPPED while it runs. With `sync` on the bench
          // awaits the queue between frames, and the live tick ran in every
          // one of those gaps: two loops stepping one field, timed as one.
          // A FRAME'S TIME, a sixtieth unless asked: a long frame is more
          // substeps, and what those cost is a question of its own.
          const water = () => waterFrameRef.current?.(o.dt ?? 1 / 60) ?? { solve: 0, build: 0 };
          const ticking = app.ticker.started;
          app.ticker.stop();
          let solve = 0, draw = 0, submit = 0, wall = 0;
          const waits: number[] = [];
          try {
            for (let i = 0; i < (o.warm ?? 30); i++) { water(); frame(); }
            if (device) await device.queue.onSubmittedWorkDone();
            const t0 = performance.now();
            for (let i = 0; i < n; i++) {
              o.each?.(i);
              const spent = water();
              const c = performance.now(); frame();
              const d = performance.now();
              solve += spent.solve; draw += spent.build; submit += d - c;
              if (sync && device) {
                await device.queue.onSubmittedWorkDone();
                waits.push(performance.now() - d);
              }
            }
            if (device) await device.queue.onSubmittedWorkDone();
            wall = performance.now() - t0;
          } finally {
            if (ticking) app.ticker.start();
          }
          const per = (v: number) => Math.round((v / n) * 100) / 100;
          return {
            // BOTH HALVES, NAMED SEPARATELY, because they vary separately:
            // `solve` belongs to the solver and `build` to the mesh, and one
            // word for the pair of them is how a host mesh's cost came to be
            // read as the device path's. `path` is kept as the pair so an old
            // reading is still recognisable.
            path: `${onDevice ? "device" : "host"}+${cpu ? "cpu" : "gpu"}mesh`,
            solver: onDevice ? "device" : "host",
            mesh: cpu ? "cpu" : "gpu",
            frames: n, sync,
            solve: per(solve), build: per(draw), submit: per(submit), wall: per(wall),
            // Per frame, from the submit to the GPU finishing it. @see o.each
            waits,
            // WHAT THE RENDER WAS ASKED TO DRAW, because that is what its cost
            // follows: the instances on the last frame, over the surface's
            // bands and the faces under them. @see quads-gpu
            ...(gpu ? {
              quads: [...gpu.meshes, ...gpu.under]
                .reduce((a, m) => a + (m.visible ? m.geometry.instanceCount : 0), 0),
            } : {}),
            ...(solverRef.current ? { last: solverRef.current.last() } : {}),
          };
        };
      }

      // A PERFORMANCE SCENE THAT HOLDS STILL — see debug/perf-scene. Built
      // here because it needs the bench, the layers and the store at once.
      // Polled through `window.__perfLast`, since a whole run outlasts any one
      // call into the page.
      if (import.meta.env.DEV) {
        const w = window as unknown as {
          __perfScene?: (o?: object) => Promise<unknown>;
          __perfLast?: { stage: string; report: unknown };
          __waterBench?: (n?: number, sync?: boolean, o?: { each?: (i: number) => void; warm?: number; dt?: number }) => Promise<unknown>;
          __gpuTime?: () => unknown;
        };
        w.__perfScene = async (o = {}) => {
          const status = { stage: "starting", report: null as unknown };
          w.__perfLast = status;
          const report = await runPerfScene({
            renderer: app.renderer as unknown as Renderer,
            store: () => useWorldStore.getState() as never,
            bench: (n, sync, o) => w.__waterBench!(n, sync, o) as Promise<Record<string, unknown> | null>,
            gpuTime: () => w.__gpuTime?.() as never,
            skip: (names) => setSkip(names),
            resetGpu: () => stampsNow()?.reset(),
            capWater: (n) => setInstanceCap(n),
            pour: (x, y, depth) => {
              const f = useWorldStore.getState().getWaterField();
              if (f) pourAt(f, x, y, depth, 1, useWorldStore.getState().grid);
            },
            setHidden: (names) => {
              if (gpuRef.current) showGpuWater(gpuRef.current, !names.includes("surface"));
              const groups: [string, { visible: boolean }[]][] = [
                ["sheets", gfRef.current?.meshes ?? faRef.current?.strips.map((b) => b.mesh) ?? []],
                ["drops", drRef.current?.meshes ?? []],
              ];
              for (const [name, meshes] of groups) {
                const off = names.includes(name);
                for (const m of meshes) {
                  if (off) { heldHidden.add(m); m.visible = false; } else heldHidden.delete(m);
                }
              }
            },
            still: () => {
              const { grid: g, getWaterField } = useWorldStore.getState();
              g.source.fill(0);
              g.inflow.fill(0);
              const f = getWaterField();
              if (f) syncGround(f, g);
            },
            ready: () => {
              const f = useWorldStore.getState().getWaterField();
              return !!f && sceneField.current === f.columns && !!blRef.current
                && (!!flRef.current || !!gpuRef.current);
            },
          }, o, (stage) => { status.stage = stage; });
          status.report = report;
          return report;
        };
      }

      // Ghosts need the bands (true depth), the outline needs the overlay
      // (above everything) — see edit/cursor.
      if (overlayRoot.current) {
        cursorRef.current = createBuildCursor(overlayRoot.current);
        heatRef.current = createDesireHeat(overlayRoot.current);
        floodLineRef.current = createFloodLine(overlayRoot.current);
        farmReachRef.current = createFarmReach(overlayRoot.current);
        portGuideRef.current = createPortGuide(overlayRoot.current);
        connectRef.current = createConnectGuide(overlayRoot.current);
        targetsRef.current = createBuildingTargets(overlayRoot.current);
        // WHAT EACH PORT IS DOING, for its cranes, lamps and lights. @see port-life
        setPortLife((id) => {
          const g = useWorldStore.getState().grid, ps = g.structures.get(id);
          const berths = ps && structureDef(ps.def)?.port?.berths;
          if (!ps || !berths) return null;
          const t = getTraffic(), fits = Array.from({ length: berths }, (_, k) => ps.fit?.[k] ?? "trade");
          return {
            berths: portWork(t, getFleet(), id, berths, fits),
            yard: yardFill(t.yards, id, berths),
            // Its lorry, while it stands at the gate being loaded.
            ...(() => { const m = getTown().movers.find((q) => q.job?.role === "freight" && q.job.site === id && (q.wait ?? 0) > 0); return m ? { lorry: { x: m.x, y: m.y, left: m.wait! } } : {}; })(),
            night: nightOn() ? nightAt(phaseNow()) : 0,
          };
        });
        streetHeatRef.current = createStreetHeat(overlayRoot.current);
        aiLayerRef.current = createAiLayer(overlayRoot.current, app.stage);
        // HOLOGRAMS mount in the bands, at true depth; their scan lines go over everything.
        holoRef.current = createHolograms();
        juiceRef.current = createJuice();
        disasterFxRef.current = createDisasterFx();
        propsRef.current = createCultureProps(bl);
        shopsRef.current = createShopfronts(bl);
        streetPropsRef.current = createStreetProps(bl);
        bridgePropsRef.current = createBridgeProps(bl);
        if (tlRef.current?.ground) roadShadeRef.current = createRoadShade(bl, tlRef.current.ground);
        roadWorksRef.current = createRoadWorks(bl);
        lineWorksRef.current = createLineWorks(bl, app.renderer as unknown as Renderer);
        roadPlantRef.current = createRoadPlant(bl);
        woodsRef.current = createWoods(bl);
        signalsRef.current = createSignals(bl);
        busStopsRef.current = createBusStops(bl);
        const scan = new Graphics();
        scan.eventMode = "none";
        scan.zIndex = 1001;
        overlayRoot.current.addChild(scan);
        holoScanRef.current = scan;
      }
      boatRef.current = createBoatLayer(bl);
      // The boats' pictures, for a harness that cuts one out. @see dev/loop-wiki.ts
      if (import.meta.env.DEV) (window as unknown as { __boatLayer?: () => unknown }).__boatLayer = () => boatRef.current;
      if (overlayRoot.current) mainsRef.current = createMainsLayer(bl, overlayRoot.current);
      sewersRef.current = createSewerLayer(bl);
      // (A mover is drawn a band on, over one it is in front of, only where no building stands just in front of it.)
      townRef.current = createTownLayer(bl, app.renderer as unknown as Renderer, (x, y) => structureAt(useWorldStore.getState().grid, x, y) >= 0);
      setSceneEpoch((n) => n + 1);

      console.info(`WORLD: ${grid.w}×${grid.h}, ${bl.bands.length} bands`);
    });

    return () => {
      cancelled = true;
      // THE DEVICE'S SHEETS GO WITH THE BANDS THEY LIVE IN, and before them.
      //
      // The fall layer's meshes are children of the band layer, so
      // `destroyBandLayer` below takes their buffers with it — while the
      // SOLVER is still running and still spilling this frame's quads into
      // them. The solver is rebuilt on `sceneEpoch`, which is bumped at the
      // END of this effect's async build, so there are frames between the two
      // in which the tick submits a command buffer naming buffers that no
      // longer exist: "used in submit while destroyed", once a frame, for as
      // long as the rebuild takes.
      //
      // Cleared here, the solver simply stops drawing sheets until the effect
      // that owns it hands it a new layer. @see sheetTo
      solverRef.current?.sheetTo(null);
      if (gfRef.current) {
        destroyGpuFallLayer(gfRef.current);
        gfRef.current = null;
      }
      cursorRef.current?.destroy();
      cursorRef.current = null;
      holoRef.current?.clear();
      holoRef.current = null;
      disasterFxRef.current?.clear();
      disasterFxRef.current = null;
      juiceRef.current?.clear();
      juiceRef.current = null;
      propsRef.current?.destroy();
      propsRef.current = null;
      shopsRef.current?.destroy();
      shopsRef.current = null;
      streetPropsRef.current?.destroy();
      bridgePropsRef.current?.destroy();
      roadShadeRef.current?.destroy(); roadShadeRef.current = null;
      roadWorksRef.current?.destroy();
      roadWorksRef.current = null;
      lineWorksRef.current?.destroy();
      lineWorksRef.current = null;
      roadPlantRef.current?.destroy();
      roadPlantRef.current = null;
      streetPropsRef.current = null;
      woodsRef.current?.destroy();
      woodsRef.current = null;
      signalsRef.current?.destroy();
      signalsRef.current = null;
      busStopsRef.current?.destroy();
      busStopsRef.current = null;
      holoScanRef.current?.parent?.removeChild(holoScanRef.current);
      holoScanRef.current?.destroy();
      holoScanRef.current = null;
      heatRef.current?.destroy();
      heatRef.current = null;
      portGuideRef.current?.destroy();
      portGuideRef.current = null;
      floodLineRef.current?.destroy();
      floodLineRef.current = null;
      farmReachRef.current?.destroy();
      farmReachRef.current = null;
      connectRef.current?.destroy();
      connectRef.current = null;
      targetsRef.current?.destroy();
      targetsRef.current = null;
      streetHeatRef.current?.destroy();
      streetHeatRef.current = null;
      aiLayerRef.current?.destroy();
      aiLayerRef.current = null;
      boatRef.current?.destroy();
      boatRef.current = null;
      mainsRef.current?.destroy();
      mainsRef.current = null;
      sewersRef.current?.destroy();
      sewersRef.current = null;
      townRef.current?.destroy();
      townRef.current = null;
      if (flRef.current) destroyWaterLayer(flRef.current);
      if (gpuRef.current) destroyGpuWaterLayer(gpuRef.current);
      if (faRef.current) destroyFallLayer(faRef.current);
      if (drRef.current) destroyGpuDripLayer(drRef.current);
      if (slRef.current) clearStructureLayer(slRef.current);
      setShownStructures(null);
      if (tlRef.current?.ground) destroyGroundMesh(tlRef.current.ground);
      // (The lit windows are the bands' children: gone before them, or their meshes are destroyed under them. @see render/lit-windows)
      litRef.current?.destroy();
      litRef.current = null;
      if (blRef.current) destroyBandLayer(blRef.current);
      slRef.current = null;
      flRef.current = null;
      gpuRef.current = null;
      drRef.current = null;
      blRef.current = null;
      tlRef.current = null;
      plRef.current = null;
    };
    // The renderer and stage are read only by the dev bench above, and both
    // outlive this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, scale, fieldEpoch]);

  // Frame the map once the viewport registers. Separate from the build effect
  // because the viewport can arrive after the scene is already drawn, and it
  // re-runs on resize since where the middle lies depends on the canvas size.
  //
  // Set the zoom explicitly rather than via `fitWidth`: that helper's centring
  // and clamping interact in ways that left the camera stranded well outside
  // the map (scale 0.05 where 0.12 was wanted). Two lines of arithmetic are
  // easier to reason about than its argument semantics.
  const viewport = useWorldStore((s) => s.viewport);
  // THE PLAYER'S OWN VIEW is not taken from them: a window made another size keeps its middle and zoom, and a map
  // come back to — the page loaded again, a phone's other tab — is seen as it was left. Only a map never moved
  // round is framed whole, again at every size. @see camera-keep
  const seenAs = useRef<{ vp: unknown; grid: Grid; scale: number; owner: string; view: View; moved: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!viewport || !screenSize.width || !screenSize.height) return;
    const was = seenAs.current, owner = cameraOwner();
    const same = was && was.vp === viewport && was.grid === grid && was.scale === scale ? was : null;
    const view = same?.moved ? same.view : same || !useWorldStore.getState().playing ? null : keptView(owner);
    if (view) {
      viewport.scale.set(view.s);
      viewport.moveCenter(view.x, view.y);
    } else {
      const b = worldBounds(grid, scale);
      viewport.scale.set(fitScale(b, screenSize.width, screenSize.height));
      const c = boundsCentre(b);
      viewport.moveCenter(c.x, c.y);
    }
    setFilming(false);
    seenAs.current = { vp: viewport, grid, scale, owner, view: { x: viewport.center.x, y: viewport.center.y, s: viewport.scale.x }, moved: !!view };
  }, [viewport, grid, scale, screenSize.width, screenSize.height]);
  useEffect(() => {
    if (!viewport) return;
    const onFrame = () => {
      const at = seenAs.current, now = at && at.vp === viewport ? watchCamera(viewport, at.grid, at.scale) : null;
      if (!at || !now) return;
      if (Math.abs(now.x - at.view.x) * now.s < 0.5 && Math.abs(now.y - at.view.y) * now.s < 0.5 && Math.abs(now.s / at.view.s - 1) < 1e-4) return;
      at.view = now;
      at.moved = true;
      if (useWorldStore.getState().playing && cameraOwner() === at.owner) keepView(at.owner, now);
    };
    // A drag, a wheel or a pinch takes the camera back from a film.
    const onMoved = (e: { type?: string }) => { if (e.type === "drag" || e.type === "wheel" || e.type === "pinch") setFilming(false); };
    viewport.on("frame-end", onFrame);
    viewport.on("moved", onMoved);
    return () => { viewport.off("frame-end", onFrame); viewport.off("moved", onMoved); };
  }, [viewport]);

  // ── overlays ────────────────────────────────────────────────────────────
  // World space, so Pixi: they must pan and zoom with the map. Geometry and
  // colour only — exact numbers are reported by anchored HTML instead.
  // Created imperatively rather than as <pixiGraphics>: that element's types
  // demand a `draw` callback (the same friction v1 lives with), and these are
  // redrawn on demand, not per frame.
  const overlayRoot = useRef<Container>(null);
  const gridGfx = useRef<Graphics | null>(null);
  const bandGfx = useRef<Graphics | null>(null);
  const tintGfx = useRef<Graphics | null>(null);
  const netGfx = useRef<Graphics | null>(null);
  const maskGfx = useRef<Graphics | null>(null);
  const laneGfx = useRef<Graphics | null>(null);
  const originGfx = useRef<Graphics | null>(null);
  const hoverGfx = useRef<Graphics | null>(null);
  const openGfx = useRef<Graphics | null>(null);
  const crossGfx = useRef<Graphics | null>(null);
  const overlays = useWorldStore((s) => s.overlays);
  const gpuWater = useWorldStore((s) => s.gpuWater);
  const bandRange = useRef({ lo: 0, hi: 0 });
  /** How many bands of ground are drawn as one, as last decided: held a little past the point it changes at. @see bandsAsOne */
  const groundFar = useRef(1);

  // Redraw the static overlays when their inputs change, not per frame.
  const redrawOverlays = useCallback(() => {
    const { lo, hi } = bandRange.current;
    if (gridGfx.current) {
      if (overlays.grid) drawGrid(gridGfx.current, grid, scale, lo, hi);
      else gridGfx.current.clear();
    }
    if (bandGfx.current) {
      if (overlays.bands) drawBandStripes(bandGfx.current, grid, scale, lo, hi);
      else bandGfx.current.clear();
    }
    if (tintGfx.current) {
      if (overlays.height) drawHeightTint(tintGfx.current, grid, scale, lo, hi);
      else tintGfx.current.clear();
    }
    if (netGfx.current) {
      const net = getNetwork();
      if (overlays.net && net) {
        drawNetComponents(netGfx.current, grid, scale, lo, hi,
          (x, y) => netIdAt(net, grid, x, y));
      } else netGfx.current.clear();
    }
    if (maskGfx.current) {
      if (overlays.mask) {
        drawRoadMask(maskGfx.current, grid, scale, lo, hi,
          (x, y) => maskAt(grid, x, y), (x, y) => isPaved(grid, x, y));
      } else maskGfx.current.clear();
    }
    if (laneGfx.current) {
      if (overlays.lanes) {
        // Built once a revision: panning redraws the overlays.
        // (Kept by the lanes' builder itself, by the roads they are of.)
        const G = buildLaneGraph(grid);
        drawLaneGraph(laneGfx.current, grid, G, scale);
      }
      else laneGfx.current.clear();
    }
    if (originGfx.current) {
      if (overlays.origin) drawOrigin(originGfx.current, grid, scale);
      else originGfx.current.clear();
    }
  }, [grid, scale, overlays]);

  /**
   * X-RAY: fade the ground so what is buried in it can be seen.
   *
   * Not drawn like the other overlays — there is nothing to draw. The pipework
   * and the water in it are already on the screen every frame, above the
   * ground tiers; all that is in the way is the hill. So this takes the hill
   * down to a quarter and leaves everything else exactly as it was, which
   * means a buried run needs no second renderer and cannot disagree with the
   * one that draws it the rest of the time.
   *
   * Re-applied on `sceneEpoch` as well, because a rebuilt band layer arrives
   * with fresh containers at full strength.
   */
  useEffect(() => {
    const bl = blRef.current;
    if (bl) setGroundAlpha(bl, overlays.xray ? XRAY_GROUND : 1);
  }, [overlays.xray, sceneEpoch, grid]);

  useEffect(() => {
    const root = overlayRoot.current;
    if (!root) return;
    // z-sorted rather than insertion-ordered: the build cursor's outline is
    // created later (it needs the band layer) and must stay on top of these
    // however the two effects happen to interleave.
    root.sortableChildren = true;
    const refs = [bandGfx, tintGfx, netGfx, maskGfx, laneGfx, gridGfx, originGfx, hoverGfx, crossGfx, openGfx];
    const made = refs.map((r, i) => {
      const g = new Graphics();
      g.zIndex = i;              // stripes, tint, net, mask, grid, origin, hover, crosshair, what opens
      root.addChild(g);
      r.current = g;
      return g;
    });
    redrawOverlays();
    return () => {
      for (const g of made) { g.parent?.removeChild(g); g.destroy(); }
      for (const r of refs) r.current = null;
    };
  }, [redrawOverlays]);

  // ── picking ─────────────────────────────────────────────────────────────
  // Listened on the VIEWPORT rather than a hit plane: the pointer position is
  // all that is needed, so picking stays purely geometric and cannot be
  // swallowed by a tall sprite overhanging the cell in front of it.
  const viewportForPick = useWorldStore((s) => s.viewport);
  const repickRef = useRef<((wx: number, wy: number) => void) | null>(null);
  useEffect(() => {
    const vp = viewportForPick;
    if (!vp) return;
    const repick = (wx: number, wy: number) => {
      const st = useWorldStore.getState();
      const qy = wy + st.pickNudge;
      const cell = pickSeen(st.grid, wx, qy, st.scale);
      const f = worldToCellF(wx, qy + 0, 0, st.scale);
      st.setPointer({ wx, wy, fx: f.x, fy: f.y });
      const cur = st.hover;
      if (cell?.x !== cur?.x || cell?.y !== cur?.y) {
        st.setHover(cell);
        if (cell && st.stroke) st.updateStroke(cell);
      }
    };
    // Exposed so the calibration panel can re-pick at the LAST pointer position
    // when the offset changes — otherwise adjusting it appears to do nothing,
    // because your pointer is on the slider rather than the map.
    repickRef.current = repick;

    // Resolve the cell from the EVENT, so a press never depends on a
    // pointermove having happened first — a click with no preceding move (or
    // straight after the pointer re-enters the canvas) must still paint.
    const cellAt = (e: FederatedPointerEvent) => {
      const st = useWorldStore.getState();
      const p = vp.toWorld(e.global.x, e.global.y);
      return pickSeen(st.grid, p.x, p.y + st.pickNudge, st.scale);
    };

    // A TAKEOVER UNDER THE POINTER — a drone's job, or a building marked red:
    // the cell to refuse it at, by the building drawn there, then the ground. @see vetoAt
    const vetoCell = (e: FederatedPointerEvent) => {
      const st = useWorldStore.getState();
      if (!st.playing) return null;
      const hit = structureHitAt(slRef.current, e.global.x, e.global.y);
      for (const c of [hit ? { x: hit.x, y: hit.y } : null, cellAt(e)]) {
        // (A tool in hand, only on what is marked: a road laid beside it is a road, and no refusal.)
        if (c && vetoAt(getAiRunner(), st.grid, c.x, c.y, true, st.tool !== "inspect")) return c;
      }
      return null;
    };
    let vetoHover = false;
    const canvas = app.canvas;
    // Whether a stroke is being drawn with its button or finger still down.
    let held = false;
    // Where the right button went down: let go there it is a click, dragged away the camera's. @see rightClick
    let rightPress: { x: number; y: number } | null = null;
    // A right press begun on the map: the browser's menu is kept off it, let go over a panel or not.
    let rightBegan = false;

    const onMove = (e: FederatedPointerEvent) => {
      // OVER A PANEL, with a pipe laid by clicks in hand, the map is not what is pointed at. @see onLeave
      if (!held && e.pointerType === "mouse" && useWorldStore.getState().stroke?.pins && e.nativeEvent.target !== canvas) { if (useWorldStore.getState().hover) onLeave(); return; }
      const p = vp.toWorld(e.global.x, e.global.y);
      repick(p.x, p.y);
      if (endDrag && !endDrag.moving) {
        const at = cellAt(e);
        if (at && (at.x !== endDrag.cell.x || at.y !== endDrag.cell.y)) { endDrag.moving = true; useWorldStore.getState().moveStretchAt(endDrag.cell); useWorldStore.getState().updateStroke(at); }
      }
      const veto = getAiRunner().jobs.length + getAiRunner().pending.length > 0 && !!vetoCell(e);
      if (veto !== vetoHover) canvas.style.cursor = veto ? "pointer" : "";
      vetoHover = veto;
      // A BUILDING THAT OPENS SOMETHING under the pointer, in the game and not
      // mid-stroke: tested only against those, by what they drew. @see opensSomething
      const st = useWorldStore.getState();
      const open = st.playing && !st.stroke && clickTakesOver(st.tool)
        ? structureHitAt(slRef.current, e.global.x, e.global.y, (s) => takesOver(st.tool, s, st.hover))
        : null;
      st.setHoverOpen(open?.id ?? null);
      // THE BUILDING UNDER THE POINTER, for its full label: tested only against
      // those standing near the cell it is over — a tall one is drawn up the
      // screen from its footprint, so those in front of the cell. @see BuildingLabels
      const cell = st.hover;
      const under = st.playing && !st.stroke && cell
        ? structureHitAt(slRef.current, e.global.x, e.global.y, (s) => Math.abs(s.x - cell.x) <= NEAR_HOVER && Math.abs(s.y - cell.y) <= NEAR_HOVER && s.x + s.w + s.y + s.h >= cell.x + cell.y)
        : null;
      st.setHoverBuilding(under?.id ?? null);
    };
    const onLeave = () => {
      const st = useWorldStore.getState();
      st.setHoverOpen(null);
      st.setHoverBuilding(null);
      st.setHover(null);
      st.setPointer(null);
      // A pipe being laid by clicks stays in hand, as far as its last corner: the pointer leaves the map to reach its card. And a stroke still held
      // down goes on under a panel or the map's edge: let go outside the map, it is dropped. @see onUpOutside
      const pins = st.stroke?.pins;
      if (pins && !held) st.updateStroke(pins[pins.length - 1]);
      else if (!pins && !held) st.cancelStroke();
    };

    // Left button paints. pixi-viewport keeps left-drag pan, so a paint drag
    // and a camera drag would fight — the paint tools therefore take the left
    // button and panning stays on middle/right while a tool is active.
    // WITH THE LOOK TOOL, a press that is let go where it was pressed is a
    // CLICK on the cell under it — a building, say, to open what it is for —
    // and one dragged away is the camera panning. @see WorldState.lookedAt
    // OVER A BUILDING THAT OPENS SOMETHING, any tool's press is such a click
    // on it: the building takes the click. @see clickTakesOver
    let lookFrom: { x: number; y: number; cell: { x: number; y: number } | null; open?: boolean; veto?: boolean } | null = null;
    // Where a click on a pipe being laid by clicks went down. @see Stroke.pins
    let pinPress: { x: number; y: number } | null = null;
    /**
     * AN END OF THE STRETCH LOOKED AT, PRESSED ON: dragged off its tile, the
     * stretch is taken up and laid again from its other end to wherever the
     * pointer goes, and let go there. The camera's drag is held off meanwhile.
     * Let go where it will not lay, it stays in hand as a run laid by clicks.
     * @see movableEnd, moveStretchAt
     */
    let endDrag: { cell: { x: number; y: number }; moving: boolean } | null = null;
    const endAt = (e: FederatedPointerEvent) => {
      const st = useWorldStore.getState(), g = st.grid, at = st.lookedAt;
      if (!st.playing || st.tool !== "inspect" || st.stroke || st.pipeScope !== "stretch" || !at || !inBounds(g, at.x, at.y)) return null;
      const cell = cellAt(e);
      return cell && movableEnd(g, idx(g, at.x, at.y), idx(g, cell.x, cell.y)) ? cell : null;
    };
    /**
     * A CLICK ON A PIPE BEING LAID BY CLICKS: on an end that completes it —
     * joined at both ends, and it would carry — it is laid; on the corner
     * just pinned, it is laid as it stands, if it is joined to anything;
     * anywhere else there is a way to is a corner pinned. On the tile it was
     * begun on again, the pipe there is opened: a manhole's sewer, say.
     */
    const pinnedClick = () => {
      const st = useWorldStore.getState(), s0 = st.stroke;
      if (!s0?.pins) return;
      const last = s0.pins[s0.pins.length - 1];
      const v = verdictOf(st.grid, s0), again = last.x === s0.head.x && last.y === s0.head.y, i = idx(st.grid, s0.head.x, s0.head.y);
      if (v.state === "ok" || (again && s0.pins.length > 1 && v.state === "short")) st.endStroke();
      else if (again && s0.pins.length === 1) { if (!s0.moved && (hasMain(st.grid, i) || hasSewer(st.grid, i))) { st.cancelStroke(); st.lookAt(s0.head); } }
      else if (v.way) st.pinStroke();
    };
    // FINGERS DOWN: a second one makes it a pinch, not a stroke.
    const touches = new Set<number>();
    const onDown = (e: FederatedPointerEvent) => {
      if (e.pointerType === "touch") {
        touches.add(e.pointerId);
        if (touches.size > 1) {
          // (A pipe being laid by clicks stays in hand through the pinch; the first finger's press on it is no click.)
          const st = useWorldStore.getState();
          if (!st.stroke?.pins) st.cancelStroke();
          pinPress = null; lookFrom = null;
          return;
        }
      }
      const st = useWorldStore.getState();
      // THE RIGHT BUTTON pans, and let go where it went down puts back one thing. @see rightClick
      if (e.button === 2) { rightPress = { x: e.global.x, y: e.global.y }; rightBegan = true; return; }
      // A PIPE BEING LAID BY CLICKS: the left is a click on it, answered when let go. @see pinnedClick
      if (st.stroke?.pins) {
        if (e.button !== 0) return;
        pinPress = { x: e.global.x, y: e.global.y };
        // (Run to where the press landed first: a finger has no hover to have brought it there.)
        const at = cellAt(e);
        if (at) { st.setHover(at); st.updateStroke(at); }
        return;
      }
      if (e.button !== 0) return;
      // A takeover pressed on is refused, whatever the tool, if let go there.
      const veto = vetoCell(e);
      if (veto) {
        lookFrom = { x: e.global.x, y: e.global.y, cell: veto, veto: true };
        return;
      }
      // Tested where the press lands, not taken from the hover: a finger has no hover, and the last one may be stale.
      const ground = cellAt(e);
      const open = st.playing && clickTakesOver(st.tool)
        ? structureHitAt(slRef.current, e.global.x, e.global.y, (s) => takesOver(st.tool, s, ground))
        : null;
      if (open) {
        lookFrom = { x: e.global.x, y: e.global.y, cell: { x: open.x, y: open.y }, open: true };
        return;
      }
      const end = endAt(e);
      if (end) {
        endDrag = { cell: end, moving: false };
        vp.plugins.pause("drag");
        return;
      }
      if (st.tool === "inspect") {
        lookFrom = { x: e.global.x, y: e.global.y, cell: cellAt(e) };
        return;
      }
      const cell = cellAt(e);
      if (!cell) return;                       // pressed off the map
      st.setHover(cell);
      st.beginStroke(cell);
      held = true;
    };
    const onUp = (e: FederatedPointerEvent) => {
      const pinching = touches.size > 1;
      touches.delete(e.pointerId);
      held = false;
      if (pinching) return;
      const st = useWorldStore.getState();
      if (rightPress) {
        if (Math.hypot(e.global.x - rightPress.x, e.global.y - rightPress.y) <= LOOK_CLICK_SLOP) rightClick();
        rightPress = null;
        return;
      }
      if (endDrag) {
        const { cell, moving } = endDrag;
        endDrag = null;
        vp.plugins.resume("drag");
        // Never dragged off its tile: a click on the pipe, as anywhere else on it.
        if (!moving) st.lookAt(cell);
        else if (st.stroke?.pins && strokeComplete(st.grid, st.stroke)) st.endStroke();
        return;
      }
      if (pinPress) {
        // Let go where it went down: a click. Dragged away, it was the camera's.
        if (Math.hypot(e.global.x - pinPress.x, e.global.y - pinPress.y) <= LOOK_CLICK_SLOP) pinnedClick();
        pinPress = null;
        return;
      }
      if (lookFrom?.veto) {
        // REFUSED: called off, remembered, and answered. @see recordVeto
        const moved = Math.hypot(e.global.x - lookFrom.x, e.global.y - lookFrom.y);
        const refused = moved <= LOOK_CLICK_SLOP ? vetoAt(getAiRunner(), st.grid, lookFrom.cell!.x, lookFrom.cell!.y, false, st.tool !== "inspect") : null;
        // A TAKEOVER REFUSED sticks, and it counters; anything else refused is noted and answered. @see refuseTakeover
        if (refused?.kind === "convert") refuseTakeover(getAiRunner(), st.grid, refused, stageNow().stage);
        else if (refused) {
          useGenerationStore.getState().recordVeto();
          st.pushAiMemo(VETO_REPLIES[Math.floor(Math.random() * VETO_REPLIES.length)]);
        }
        lookFrom = null;
        return;
      }
      if (lookFrom && (st.tool === "inspect" || lookFrom.open)) {
        const moved = Math.hypot(e.global.x - lookFrom.x, e.global.y - lookFrom.y);
        if (moved <= LOOK_CLICK_SLOP && lookFrom.open) st.lookAt(lookFrom.cell!);
        else if (moved <= LOOK_CLICK_SLOP) {
          // THE BUILDING UNDER THE POINTER, by what is drawn, before the
          // ground: a click on a tower's side is on the tower, though the cell
          // picked under it is the ground well behind. @see structureHitAt
          const hit = structureHitAt(slRef.current, e.global.x, e.global.y);
          const cell = hit ? { x: hit.x, y: hit.y } : lookFrom.cell;
          if (cell) st.lookAt(cell);
        }
      }
      lookFrom = null;
      // A CLICK WITH A PIPE TOOL, in the game, starts a pipe laid by clicks: it stays in hand, its start pinned.
      // (On a trunk already laid, the Sewer tool's click is a manhole there, as before.)
      const s0 = st.stroke;
      if (s0 && st.playing && !s0.pins && s0.anchor.x === s0.head.x && s0.anchor.y === s0.head.y && (s0.tool === "pipe" || s0.tool === "sewer")) {
        // ON A PIPE OF ITS OWN KIND, the click selects it: its card opens there, the tool still in hand.
        // On its open end — or a manhole, for a connection — it is where a new run starts. @see pipeClick
        // (Or on one on order: how it is getting on. @see OrderInfo)
        if (orderAt(st.grid, s0.head) || pipeClick(st.grid, s0.tool, s0.head) === "select") { st.cancelStroke(); st.lookAt(s0.head); }
        else { useWorldStore.setState({ lookedAt: null }); st.startPins(); }
        return;
      }
      // A pipe being laid by clicks is ended by a click on it and nothing else: a button let go is not one. @see pinnedClick
      // A PIPE DRAGGED where it would not work stays in hand, as one laid by clicks: only one that is whole is laid by letting go.
      if (s0 && st.playing && !s0.pins && (s0.tool === "pipe" || s0.tool === "sewer")) {
        const v = verdictOf(st.grid, s0);
        if (v.state !== "ok") { useWorldStore.setState({ lookedAt: null }); st.startPins(); if (v.way) useWorldStore.getState().pinStroke(); return; }
      }
      if (st.stroke && !st.stroke.pins) st.endStroke();
    };
    /** LET GO OFF THE CANVAS: over a panel on the map, as on the map under it; off the map altogether, a stroke is dropped. */
    const onUpOutside = (e: FederatedPointerEvent) => {
      const r = canvas.getBoundingClientRect(), st = useWorldStore.getState();
      const out = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (out && held && st.stroke && !st.stroke.pins) calledOff();
      onUp(e);
    };
    /** THE RIGHT BUTTON WHILE THE LEFT STILL HOLDS A STROKE calls it off. (Pixi is told of no second button: the browser's own event is.) */
    const onChord = (ev: MouseEvent) => {
      if (ev.button !== 2 || !(ev.buttons & 1)) return;
      rightBegan = true;
      if (endDrag) { endDrag = null; vp.plugins.resume("drag"); calledOff(); }
      else if (held) { held = false; calledOff(); }
    };
    canvas.addEventListener("mousedown", onChord);
    /**
     * A TOUCH THE BROWSER TOOK BACK — a system gesture, a palm, the tab switched mid-press — never comes up: Pixi
     * listens for no cancelled pointer. The finger is let go of here, and whatever it had begun is dropped, not done.
     */
    const onCancel = (ev: PointerEvent) => {
      if (!touches.delete(ev.pointerId)) return;
      // (And the camera's own count of fingers down, which no pointerup will put right either.)
      vp.input.remove(ev.pointerId);
      if (endDrag) { endDrag = null; vp.plugins.resume("drag"); }
      held = false;
      pinPress = null;
      lookFrom = null;
      const st = useWorldStore.getState();
      if (st.stroke && !st.stroke.pins) st.cancelStroke();
    };
    window.addEventListener("pointercancel", onCancel);
    /** Escape takes back a pipe's last corner, or drops whatever else is being drawn; Enter lays a pipe in hand as it stands, P lays a main with or without its pump. */
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // (A dialog or the wiki up over the map keeps its keys: the pipe waits behind it.)
      if (document.querySelector('[aria-modal="true"]')) return;
      const st = useWorldStore.getState(), s0 = st.stroke;
      if (ev.key === "Escape") { if (calledOff()) { held = false; ev.stopPropagation(); } return; }
      if (!s0 || !st.playing || (s0.tool !== "pipe" && s0.tool !== "sewer")) return;
      // (Enter on a button or a link is that one's own press; a chord with P is the browser's.)
      if (ev.key === "Enter" && s0.pins) { if (!t?.closest?.("button, a[href], select, summary")) st.endStroke(); }
      else if (ev.key.toLowerCase() === "p" && s0.tool === "pipe" && !s0.sewer && !ev.ctrlKey && !ev.metaKey && !ev.altKey) st.toggleStrokePump();
    };
    window.addEventListener("keydown", onKey, true);
    // NO BROWSER MENU OVER THE MAP: the right button is the camera's, and puts down what is in hand.
    const noMenu = (ev: Event) => { if (ev.target === canvas || rightBegan || useWorldStore.getState().stroke?.pins) ev.preventDefault(); rightBegan = false; };
    window.addEventListener("contextmenu", noMenu);
    vp.eventMode = "static";
    vp.on("pointermove", onMove);
    vp.on("pointerleave", onLeave);
    vp.on("pointerdown", onDown);
    vp.on("pointerup", onUp);
    vp.on("pointerupoutside", onUpOutside);
    return () => {
      canvas.removeEventListener("mousedown", onChord);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("contextmenu", noMenu);
      vp.off("pointermove", onMove);
      vp.off("pointerleave", onLeave);
      vp.off("pointerdown", onDown);
      vp.off("pointerup", onUp);
      vp.off("pointerupoutside", onUpOutside);
    };
  }, [viewportForPick, app]);

  // Hover highlight follows the store, redrawn only when the cell changes —
  // off a SUBSCRIPTION, not a selector: the hover moves with the pointer, and
  // a selector re-rendered this whole component on every cell it crossed.
  // @see the build cursor below, which does the same
  useEffect(() => {
    const draw = () => {
      const st = useWorldStore.getState();
      // Over a building that opens something, the building is what is lit, not the tile.
      // Not for a tool that points at water: its own cursor is on the water, and this would sit on the bed under it.
      // Nor for Demolish, whose own cursor is red: this is green. @see demolishTakes
      if (hoverGfx.current) drawHover(hoverGfx.current, grid, st.hoverOpen === null && !pointsAtWater(st) && st.tool !== "demolish" ? st.hover : null, scale);
    };
    draw();
    return useWorldStore.subscribe((s, was) => { if (s.hover !== was.hover || s.hoverOpen !== was.hoverOpen || s.tool !== was.tool || s.structureDefId !== was.structureDefId) draw(); });
  }, [grid, scale]);

  // Calibration: changing the offset re-picks at the last pointer position, so
  // the highlight and crosshair move while you drag the slider.
  const pickNudge = useWorldStore((s) => s.pickNudge);
  useEffect(() => {
    const p = pointerRead();
    if (p && repickRef.current) repickRef.current(p.wx, p.wy);
  }, [pickNudge]);

  /**
   * THE PICK CROSSHAIR, drawn from the tick rather than from an effect.
   *
   * It used to depend on `pointer` in the store, which meant a React render
   * and an effect on every pointer move — for a debug overlay drawn with two
   * lines. The pointer is a latch now, so this watches it the way the rest of
   * the scene watches the water: every frame, and it only redraws when the
   * thing it draws has actually moved. @see pointerSaw
   */
  const crossAt = useRef<PointerAt | null>(null);

  /**
   * WHAT OPENS, LIT: the building under the pointer that a click would open,
   * framed and pulsing every frame it is there, and the pointer a hand.
   * @see drawOpenHighlight
   */
  // THE HOLOGRAMS' FLICKER AND SCAN LINES, every frame they are up; and AI
  // mode's, one a drone carrying a building, kept to the jobs out. @see send
  // And THE MASTERPLAN'S buildings not yet up nor under way, the nearest the
  // town's middle first, steady and faint. Worked out again only when the
  // plan, the map or the drones change. @see PLAN_HOLOGRAMS
  const aiHoloSig = useRef("");
  useTick(() => {
    const tHolo = performance.now();
    const holos: HoloSpec[] = [];
    const flying = new Set<string>();
    for (const j of getAiRunner().jobs) {
      // THE TAKEOVER'S drones too: what each will put up, or take — red. @see vetoAt
      const a = j.action;
      const holo = a.kind === "deferred" ? a.holo
        : a.kind === "place" ? { def: a.def, ...a.at }
        : a.kind === "convert" ? { def: a.into, ...a.at } : null;
      if (!holo) continue;
      const { def, x, y } = holo;
      flying.add(`${def}@${x},${y}`);
      holos.push({ key: `ai:${def}@${x},${y}`, def, x, y, ok: a.kind !== "convert" });
    }
    // A TAKEOVER ANNOUNCED: what the building will become, red over it, till it is done. @see announce
    for (const p of getAiRunner().pending) {
      const { into, at } = p.action;
      flying.add(`take:${into}@${at.x},${at.y}`);
      holos.push({ key: `take:${into}@${at.x},${at.y}`, def: into, x: at.x, y: at.y, ok: false });
    }
    // WHAT IT WOULD TAKE INSTEAD, while its counter is open: red too. @see useCounterStore
    const alt = useCounterStore.getState().open?.alt;
    if (alt) {
      flying.add(`take:${alt.into}@${alt.at.x},${alt.at.y}`);
      holos.push({ key: `take:${alt.into}@${alt.at.x},${alt.at.y}`, def: alt.into, x: alt.at.x, y: alt.at.y, ok: false });
    }
    const st = useWorldStore.getState();
    // WHAT THE PILOT HAS IN MIND, each building where it would stand, tinted by its state. @see usePilotView
    const queued = st.playing && aiDriving() ? usePilotView.getState().queue.filter((j) => j.at && j.puts && j.state !== "cancelled") : [];
    // (And the scene they were shown in: made again, it has none.)
    const sig = `${sceneEpoch}#${[...flying].join("|")}#${st.revision}#${queued.map((j) => `${j.puts}@${j.at!.x},${j.at!.y}:${j.state}`).join("|")}`;
    if (sig !== aiHoloSig.current) {
      aiHoloSig.current = sig;
      for (const j of queued) {
        const at = j.at!, def = j.puts!;
        if (flying.has(`${def}@${at.x},${at.y}`) || !structureDef(def) || holos.some((h) => h.x === at.x && h.y === at.y)) continue;
        holos.push({ key: `pilot:${def}@${at.x},${at.y}`, def, x: at.x, y: at.y, ok: j.state !== "blocked", planned: true, tint: j.state === "ready" || j.state === "blocked" ? undefined : HOLO_SAVING });
      }
      planHoloKeys.current = new Set(holos.filter((h) => h.planned).map((h) => `${h.def}@${h.x},${h.y}`));
      aiHolos.current = holos;
      showHolos();
    }
    const h = holoRef.current, scan = holoScanRef.current;
    if (h && scan) h.tick(performance.now() / 1000, scan);
    perfAdd("fx", performance.now() - tHolo);
  });

  const openShown = useRef<number | null>(null);
  useTick(() => {
    const g = openGfx.current;
    if (!g) return;
    const st = useWorldStore.getState();
    const s = st.hoverOpen !== null ? st.grid.structures.get(st.hoverOpen) : undefined;
    // (One being picked for a leader is lit with the rest it is picked from. @see createBuildingTargets)
    const picking = !!pickingNow();
    const id = s?.id ?? null, was = openShown.current;
    if (id !== was) app.canvas.style.cursor = id !== null ? "pointer" : "";
    openShown.current = id;
    if (!s || picking) { if (was !== null) g.clear(); return; }
    const sl = slRef.current, b = sl ? drawnBounds(sl, s.id) : null;
    let drawn: { x: number; y: number; w: number; h: number } | null = null;
    if (b && g.parent) {
      const a = g.parent.toLocal({ x: b.x, y: b.y }), c = g.parent.toLocal({ x: b.x + b.w, y: b.y + b.h });
      drawn = { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y };
    }
    drawOpenHighlight(g, st.grid, s, st.scale, drawn, performance.now() / 1000);
  });

  useTick(() => {
    const p = pointerRead();
    if (p === crossAt.current) return;
    crossAt.current = p;
    const st = useWorldStore.getState();
    if (crossGfx.current) {
      drawPickCrosshair(crossGfx.current, p, st.hover, st.grid, st.scale);
    }
  });

  // The terrain layer's copy of the palette, kept the store's.
  const palette = useWorldStore((s) => s.palette);
  useEffect(() => {
    if (tlRef.current) tlRef.current.palette = palette;
  }, [palette]);

  // Reconcile ONLY the cells an edit touched.
  const revision = useWorldStore((s) => s.revision);
  useEffect(() => {
    const tl = tlRef.current, bl = blRef.current;
    const pl = plRef.current, sl = slRef.current;
    if (!tl || !bl || !pl || !sl) return;
    const sSync = section("effect: reconcile an edit");
    // DRAINED, not read from state: several commits in one React batch collapse
    // into a single re-render, and reading `lastTouched` would show only the
    // last one's cells while the rest stayed in the grid and off the screen.
    const touched = drainDirty(grid);
    if (!touched.length) return;
    for (const c of touched) {
      syncCell(tl, grid, c.x, c.y);
      // The cells behind it may now show their walls, or stop.
      syncCell(tl, grid, c.x - 1, c.y);
      syncCell(tl, grid, c.x, c.y - 1);
    }
    flushTerrain(tl, grid);
    // A road's tile depends on its EIGHT neighbours, so the paved dirty set is
    // wider than the edited set — and it is wider for a height edit too, since
    // height decides whether two paved cells are joined at all.
    // Painted, a road's look reads further — the junction ahead, the zebra
    // behind — and its texture its neighbours' looks: wider again.
    const pavedDirty = new Set<number>();
    const dirtyOf = pl.painter ? lookDirtyCells : maskDirtyCells;
    // AN EDIT NOWHERE NEAR A ROAD leaves every road's look as it was: the looks are the whole map's — its streets,
    // its junctions, its lanes' markings, its lay-bys — and were worked out again for a tile of grass raised in a
    // field. Near: within three cells of paving, of a road's sprite, or with a road being built anywhere.
    const nearRoad = grid.roadJobs.length > 0 || touched.some((c) => {
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        if (!inBounds(grid, c.x + dx, c.y + dy)) continue;
        const j = idx(grid, c.x + dx, c.y + dy);
        if (grid.paved[j] !== 0 || pl.sprites[j]) return true;
      }
      return false;
    });
    if (pl.painter && touched.length && nearRoad) {
      // (And wherever the parking bays moved, with the neighbours that paint them in their margins.)
      for (const i of refreshLooks(pl, grid)) {
        const x = i % grid.w, y = (i / grid.w) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(grid, x + dx, y + dy)) pavedDirty.add(i + dy * grid.w + dx);
      }
    }
    for (const c of touched) {
      for (const n of dirtyOf(grid, c.x, c.y)) pavedDirty.add(n.y * grid.w + n.x);
      // (On the continuous surface a road tile lies through corners it shares with the tiles round it, and paints its
      // neighbours' slopes in its margins: two cells out. @see drawn.ts roadCorner)
      if (groundMode() === "smooth") for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inBounds(grid, c.x + dx, c.y + dy)) pavedDirty.add((c.y + dy) * grid.w + c.x + dx);
    }
    for (const k of pavedDirty) {
      syncPaved(pl, bl, grid, k % grid.w, Math.floor(k / grid.w));
    }
    // Structures last: mounting reads the height the ground now has, so the
    // terrain pass above must have settled first. `syncStructures` walks the
    // record map (tens of entries) while `refreshStructuresAt` only re-draws
    // the ones the edit actually stood on.
    const ctx: RenderCtx = { bands: bl, grid, scale };
    // What changed while the map is up gets its motion; what it loaded with does not. @see createJuice
    syncStructures(sl, ctx, juiceRef.current ?? undefined);
    refreshStructuresAt(sl, ctx, touched);

    // an edit can change the height range, so overlays may need redrawing
    redrawOverlays();
    sSync();
  }, [revision, grid, scale, redrawOverlays]);

  // THE MOOD SHOWN: every house's own sprites tinted by how happy it is,
  // looked at again every second, and put back when it is turned off.
  // @see moodTint
  const moodOverlay = useWorldStore((s) => s.moodOverlay);
  useEffect(() => {
    if (!moodOverlay) return;
    // Sprites a house rebuilt since — growing, filling — are gone, not reset.
    const tinted = new Set<{ tint: number; destroyed?: boolean }>();
    const paint = () => {
      const sl = slRef.current, net = getNetwork(), g = useWorldStore.getState().grid;
      if (!sl || !net) return;
      const moods = liveMoods(g, net);
      for (const [id, m] of sl.mounted) {
        const mood = moods.get(id);
        if (!mood || isDamaged(id)) continue;
        const h = m.handle as { sprites?: { tint: number; destroyed?: boolean }[] };
        for (const sp of h.sprites ?? []) { sp.tint = moodTint(mood.total); tinted.add(sp); }
      }
    };
    paint();
    const id = setInterval(paint, 1000);
    return () => {
      clearInterval(id);
      for (const sp of tinted) if (!sp.destroyed) sp.tint = 0xffffff;
    };
  }, [moodOverlay]);

  // DAMAGE SHOWN: a damaged building's sprites tinted by its cause until the
  // repair crew has been, looked at every second. @see damage, DAMAGED_TINT
  useEffect(() => {
    const muddied = new Map<number, { tint: number; destroyed?: boolean }[]>();
    const paint = () => {
      const sl = slRef.current;
      if (!sl) return;
      for (const [id, sprites] of muddied) {
        if (isDamaged(id)) continue;
        for (const sp of sprites) if (!sp.destroyed) sp.tint = 0xffffff;
        muddied.delete(id);
      }
      for (const [id, m] of sl.mounted) {
        if (!isDamaged(id)) continue;
        // Columns or sprites, as the building is drawn: an AI building is columns. @see deskTint
        const h = m.handle as { columns?: { tint: number; destroyed?: boolean }[]; sprites?: { tint: number; destroyed?: boolean }[] };
        const sprites = h.columns ?? h.sprites ?? [];
        const tint = DAMAGED_TINT[damageCause(id) ?? "flood"];
        for (const sp of sprites) sp.tint = tint;
        muddied.set(id, sprites);
      }
    };
    const id = setInterval(paint, 1000);
    return () => clearInterval(id);
  }, []);

  // A WORKPLACE AS FULL AS IT LOOKS: lit by the share of its desks taken —
  // a busy office bright, an empty one dark. Looked at every second, and
  // retinted only when the share has moved. @see seat
  useEffect(() => {
    // By the handle as well: a building redrawn from scratch is new graphics.
    const shown = new Map<number, { h: unknown; tint: number }>();
    const paint = () => {
      const sl = slRef.current, net = getNetwork(), st = useWorldStore.getState();
      if (!sl || !net || !st.playing) return;
      const desks = liveSeating(st.grid, net).desks;
      for (const [id, m] of sl.mounted) {
        const d = desks.get(id);
        if (!d || !d.of) continue;
        // Damaged, it wears its cause's tint; mended, it is left white, so its desks' tint is put back. @see DAMAGED_TINT
        if (isDamaged(id)) { shown.delete(id); continue; }
        const tint = deskTint(d.used / d.of), was = shown.get(id);
        if (was && was.h === m.handle && was.tint === tint) continue;
        shown.set(id, { h: m.handle, tint });
        const h = m.handle as { columns?: { tint: number }[]; sprites?: { tint: number }[] };
        for (const g of h.columns ?? h.sprites ?? []) g.tint = tint;
      }
    };
    const id = setInterval(paint, 1000);
    return () => clearInterval(id);
  }, []);

  // Painting takes the left button, so panning moves to middle/right while a
  // paint tool is active — otherwise a paint drag and a camera drag collide.
  const tool = useWorldStore((s) => s.tool);
  useEffect(() => {
    if (!viewport) return;
    // ON A TOUCH SCREEN a finger is the "left button": with a tool in hand
    // it builds, and panning is two fingers — the pinch. @see onDown
    if (tool !== "inspect" && window.matchMedia?.("(pointer: coarse)").matches) viewport.plugins.remove("drag");
    else setPanButtons(viewport, tool === "inspect" ? "left-middle" : "middle-right");
  }, [viewport, tool]);

  // ── build cursor ────────────────────────────────────────────────────────
  // One path for hover AND drag: the tool only supplies cells, so the brush
  // footprint you see before pressing is the same shape that commits, drawn by
  // the same code. Per-cell validity, so a partly blocked footprint says which
  // cells are the problem rather than just refusing as a whole.
  // THE STROKE AND THE HOVER ARE NOT SUBSCRIBED HERE. They change on every
  // pointer move, and a selector here re-rendered the whole scene component
  // each time to redraw one cursor — on a pour dragged over a 128 tile map,
  // most of the 22 ms each move was costing once the drawing itself was
  // cheap. The cursor is redrawn straight off a store subscription instead.
  const brushRadius = useWorldStore((s) => s.brushRadius);
  const material = useWorldStore((s) => s.material);
  const structureDefId = useWorldStore((s) => s.structureDefId);
  // `palette` and `revision` are already selected above, for the terrain
  // layer's copy and the per-cell reconcile respectively.

  /**
   * THE PLACING HEAT MAP, with a lot in hand: every tile it could go on tinted
   * by how desirable a house there would be. Drawn again when the map, the
   * tool or the lot in hand changes. @see createDesireHeat, desireAt
   */
  useEffect(() => {
    const heat = heatRef.current;
    if (!heat) return;
    const def = structureDef(structureDefId);
    const who = tool === "placeStructure" && def ? housedBy(def.id)?.id ?? null : null;
    const net = getNetwork();
    if (!who || !net || !useWorldStore.getState().playing) { heat.draw(grid, null, null, () => false, scale); return; }
    const rules = playRules(grid);
    heat.draw(grid, liveDesireMaps(grid, net), who, (x, y) => validatePlacement(grid, def!, x, y, rules).ok, scale);
  }, [tool, structureDefId, grid, revision, scale, sceneEpoch]);

  /**
   * THE FLOOD LINE, with a flood wall in hand — as it would stand with the row
   * being dragged put up — or with a flood on its way. @see createFloodLine
   */
  useEffect(() => {
    const sync = () => {
      const st = useWorldStore.getState();
      const wall = st.playing && st.tool === "placeStructure" && st.structureDefId === "levee" && !st.placingProject;
      const warning = st.events.some((e) => e.kind === "river-flood" && e.phase === "warning");
      const walls = wall && st.stroke ? (lotLine(st, st.stroke) ?? [st.stroke.head]) : [];
      // A WALL LOOKED AT: the line, its run and what the run keeps dry. @see WallCard
      const at = st.tool === "inspect" && st.lookedAt ? structureOf(st.grid, st.lookedAt.x, st.lookedAt.y) : undefined;
      const mark = at?.def === "levee" ? wallRunInfo(st.grid, at) : undefined;
      floodLineRef.current?.sync(st.grid, wall || warning || mark ? walls : null, scale, mark);
      // A FARM IN HAND: the ground it would take for fields. @see createFarmReach
      const farm = st.playing && st.tool === "placeStructure" && st.structureDefId === "farm" && st.hover;
      const fp = farm ? structureFootprint(structureDef("farm"), st.hover!, st.hover!) : null;
      farmReachRef.current?.sync(st.grid, st.palette, fp, scale);
    };
    sync();
    return useWorldStore.subscribe(sync);
  }, [scale, sceneEpoch]);

  /**
   * THE BANKS A SEAPORT COULD GO ON, lit with one in hand. Drawn again when
   * the map, the tool or the port in hand changes. @see quayBanks
   */
  useEffect(() => {
    const guide = portGuideRef.current;
    if (!guide) return;
    const def = structureDef(structureDefId);
    const port = tool === "placeStructure" && def?.port && !useWorldStore.getState().placingProject ? def : null;
    guide.banks(grid, port ? quayBanks(grid, port) : [], scale);
  }, [tool, structureDefId, grid, revision, scale, sceneEpoch]);

  /** THE EARNINGS OVERLAY: the streets tinted by what they earn, every two seconds while it is on. */
  const earningsOverlay = useWorldStore((s) => s.earningsOverlay);
  useEffect(() => {
    const heat = streetHeatRef.current;
    if (!heat) return;
    if (!earningsOverlay) { heat.draw(grid, null, [], scale); return; }
    const paint = () => heat.draw(grid, liveStreets()?.streets ?? null, liveStreetEarnings(), scale);
    paint();
    const id = setInterval(paint, 2000);
    // Cleared through the ref: the scene going down destroys the overlay first.
    return () => { clearInterval(id); streetHeatRef.current?.draw(grid, null, [], scale); };
  }, [earningsOverlay, grid, scale, sceneEpoch]);

  /**
   * SEEING BEHIND: what stands in front of the focus collapses to its ground
   * floor, an outline of its full height left standing, and goes back up a
   * moment after. Bounds of a building already down are its FULL height, as
   * measured before — or it would stop being in the way the moment it fell,
   * and stand, and fall. @see cutaway
   */
  const cutaway = useRef(createCutaway());
  const cutFull = useRef(new Map<number, Rect>());
  const cutOutline = useRef<Graphics | null>(null);
  /** Buildings a scene put away while they were down: the next scene draws them standing. */
  const cutWasDown = useRef<number[]>([]);
  /** Where a building is drawn, in the overlay's space — its full height if it is down. */
  const cutBounds = useCallback((id: number): Rect | null => {
    const full = cutFull.current.get(id);
    if (full) return full;
    const sl = slRef.current, ov = overlayRoot.current;
    const b = sl && ov ? drawnBounds(sl, id) : null;
    if (!b || !ov) return null;
    const a = ov.toLocal({ x: b.x, y: b.y }), c = ov.toLocal({ x: b.x + b.w, y: b.y + b.h });
    return { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y };
  }, []);
  /** Down, or up again: a building in floors rebuilt with one or all; anything else faded. */
  const cutOne = useCallback((id: number, down: boolean) => {
    const sl = slRef.current, bl = blRef.current;
    const m = sl?.mounted.get(id);
    if (!sl || !bl || !m) { cutFull.current.delete(id); return; }
    const def = structureDef(m.s.def);
    if (!def) return;
    if (down) { const b = cutBounds(id); if (b) cutFull.current.set(id, b); } else cutFull.current.delete(id);
    if (def.render.kind === "tiles") {
      setCollapsed(id, down);
      m.renderer.update(m.handle, m.s, def, { bands: bl, grid: useWorldStore.getState().grid, scale });
    } else {
      for (const p of glassOf(m.handle, down)) p.alpha = down ? CUT_FADE : 1;
    }
  }, [cutBounds, scale]);
  /** The outlines of everything down, its full height standing where it was. */
  const drawCutOutlines = useCallback(() => {
    const g = cutOutline.current, sl = slRef.current;
    if (!g || !sl) return;
    g.clear();
    const grid = useWorldStore.getState().grid;
    for (const [id, full] of cutFull.current) {
      const s = grid.structures.get(id);
      if (!s || structureDef(s.def)?.render.kind !== "tiles") continue;
      const z = inBounds(grid, s.x, s.y) ? grid.height[idx(grid, s.x, s.y)] : 0;
      const at = (u: number, v: number): [number, number] => [(u - v) * HW * scale, (u + v) * HH * scale - z * HEIGHT_UNIT * scale];
      const back = at(s.x - 0.5, s.y - 0.5), right = at(s.x + s.w - 0.5, s.y - 0.5);
      const front = at(s.x + s.w - 0.5, s.y + s.h - 0.5), left = at(s.x - 0.5, s.y + s.h - 0.5);
      const up = Math.max(0, back[1] - full.y);
      const top = (p: [number, number]): [number, number] => [p[0], p[1] - up];
      g.poly([...top(back), ...top(right), ...top(front), ...top(left)]);
      for (const p of [left, front, right]) g.moveTo(...p).lineTo(...top(p));
      g.stroke({ color: CUT_OUTLINE, width: 1.5, alpha: 0.45, pixelLine: true });
    }
  }, [scale]);
  /** What the hand is on now: the occluders of it collapsed, those no longer in the way left to stand again. */
  const cutawayFor = useCallback((focus: readonly { x: number; y: number }[], up = 0, extra: readonly Rect[] = [], inset = 0) => {
    const st = useWorldStore.getState();
    const next = st.playing ? occludersOf(st.grid, focus, scale, cutBounds, up, extra, inset) : new Set<number>();
    const { collapse } = cutaway.current.set(next, performance.now());
    for (const id of collapse) cutOne(id, true);
    if (collapse.length) drawCutOutlines();
  }, [cutBounds, cutOne, drawCutOutlines, scale]);
  // And up again, once their grace is over.
  useTick(() => {
    if (!cutaway.current.size) return;
    const { raise } = cutaway.current.tick(performance.now());
    for (const id of raise) cutOne(id, false);
    if (raise.length) drawCutOutlines();
  });
  // The outline layer, over the map, under the cursor.
  useEffect(() => {
    const ov = overlayRoot.current;
    if (!ov) return;
    const g = new Graphics();
    g.eventMode = "none";
    g.zIndex = 994;
    ov.addChild(g);
    cutOutline.current = g;
    const cut = cutaway.current, full = cutFull.current, wasDown = cutWasDown.current;
    // (What the scene before this one left down was built anew with one floor, where only the water's field or the
    // scale changed under the same map: drawn standing again, since nothing remembers it is down.)
    const sl = slRef.current, bl = blRef.current;
    for (const id of wasDown.splice(0)) {
      const m = sl?.mounted.get(id), def = m && structureDef(m.s.def);
      if (!m || !def || !bl) continue;
      if (def.render.kind === "tiles") m.renderer.update(m.handle, m.s, def, { bands: bl, grid: useWorldStore.getState().grid, scale });
      else for (const p of glassOf(m.handle, false)) p.alpha = 1;
    }
    return () => {
      for (const id of cut.clear()) { setCollapsed(id, false); wasDown.push(id); }
      full.clear();
      g.parent?.removeChild(g); g.destroy();
      cutOutline.current = null;
    };
  }, [grid, sceneEpoch, scale]);

  useEffect(() => {
    const cur = cursorRef.current;
    if (!cur) return;

    const draw = () => {
      const { stroke, hover: hoverForBrush, hoverOpen } = useWorldStore.getState();
      // Over a building that opens something, the tool is put down: no cursor. @see opensSomething
      const unplace = () => { cur.clear(); portGuideRef.current?.ghost(grid, null, scale); if (placeHolos.current.length) { placeHolos.current = []; showHolos(); } };
      // Over a building that opens something, the player is aiming at IT: nothing gets out of its way.
      if (!stroke && hoverOpen !== null) { unplace(); cutawayFor([]); return; }
      // A live drag takes over; otherwise the hover stands in as a one-cell
      // anchor so the brush size is visible before pressing rather than
      // discovered after.
      const s0: Stroke | null = stroke ?? (
        hoverForBrush && tool !== "inspect"
          ? { tool, brush: "point", anchor: hoverForBrush, head: hoverForBrush }
          : null
      );
      if (!s0) {
        unplace();
        // WITH THE LOOK TOOL, the tile under the pointer is never hidden — and a
        // building on it kept clear its whole height. Aimed at a tower's wall,
        // that tile is the ground behind it, so the tower gets out of the way;
        // aimed at its foot, it is the tower. @see cutaway
        if (tool !== "inspect" || !hoverForBrush) { cutawayFor([]); return; }
        const id = structureAt(grid, hoverForBrush.x, hoverForBrush.y);
        const on = id >= 0 ? grid.structures.get(id) : undefined;
        const own = on ? cutBounds(on.id) : null;
        cutawayFor(on ? footprintCells(on.x, on.y, on.w, on.h) : [hoverForBrush], 0, own ? [own] : [], POINT_INSET);
        return;
      }

      // A STRUCTURE tool previews its footprint, not a brush: the same function
      // the commit uses, so the rect you drag out is the rect you get.
      // DEMOLISH marks what will go and nothing else, in red: the building whole, the road or pipe along the drag. One
      // ordered down already is marked green: the click keeps it. @see demolishTakes
      const takes = s0.tool === "demolish" ? demolishTakes(grid, s0, brushRadius) : null;
      // (A pipe in hand, by whether it would be laid: red where it cannot be, amber where it would not work.)
      const piping = stroke && useWorldStore.getState().playing && (s0.tool === "pipe" || s0.tool === "sewer") ? verdictOf(grid, s0).state : null;
      const colour = piping === "refused" || piping === "loose" ? CURSOR_TAKES : piping === "short" ? CURSOR_SHORT : s0.tool !== "demolish" ? undefined : !takes || takes.kind === "ai" ? CURSOR_IDLE : takes.kind === "keep" ? CURSOR_OK : CURSOR_TAKES;
      let cells = s0.tool === "demolish"
        ? takes?.cells ?? [s0.head]
        : isStructureTool(s0.tool)
        ? (() => {
            const fp = structureFootprint(structureDef(structureDefId), s0.anchor, s0.head);
            return footprintCells(fp.x, fp.y, fp.w, fp.h);
          })()
        : strokeFootprint(grid, s0, brushRadius);
      // A MAIN, in the game, shows its route — drawn by the mains layer — not the straight line it is dragged along. @see mainPreview
      if (s0.tool === "pipe") cells = [...(mainPreview()[0] ?? [])];
      // A SEWER, its route.
      if (s0.tool === "sewer" && s0.lateral) cells = [...(mainPreview()[0] ?? [])];
      else if (s0.tool === "sewer") { const p = sewerGhost(); if (p) cells = p.cells.map((c) => ({ x: c.x, y: c.y })); }

      // A STRUCTURE'S FOOTPRINT is judged whole — on a bank, on level enough
      // ground — and the verdict handed to each of its cells. Against the
      // rivers as traffic last mapped them, which is at most a second old.
      // @see validatePlacement
      let valid: Validator | undefined;
      const rivers = getTraffic().rivers ?? undefined;
      // The same rules the click will be held to, frontage too under play rules.
      const rules = {
        ...(rivers ? { rivers } : {}),
        ...(useWorldStore.getState().playing ? { ...playRules(grid), near: true } : {}),
      };
      // OVER A BUILDING WITH A NEXT TIER, the click upgrades it, so the cursor
      // shows what it would grow into instead. @see planUpgrade
      const under = s0.tool === "placeStructure" ? structureAt(grid, s0.head.x, s0.head.y) : -1;
      const plan = under >= 0 ? planUpgrade(grid, under, rules) : null;
      // What a seaport standing here would be, for its berths, gate and way in. @see createPortGuide
      /** The level its plot will be made, where it is not level now. */
      let plot: number | undefined;
      let port: { at: PortRect; facing: Facing; top: number } | null = null;
      /** The biggest ship a port of this size takes, by number. */
      const topOf = (berths = 1) => SHIP_CLASSES.reduce((n, c, k) => (c.tier <= berths ? k : n), 0);
      if (plan) {
        const { w, h } = plan.at;
        if (plan.facing) port = { at: plan.at, facing: plan.facing, top: topOf(plan.to.port?.berths) };
        cells = footprintCells(plan.x, plan.y, w, h);
        valid = (_g, x, y) => plan.cells[(y - plan.y) * w + (x - plan.x)] ?? { ok: false };
      } else if (s0.tool === "placeStructure" && lotLine(useWorldStore.getState(), s0)) {
        // A LINE OF LOTS being dragged: each cell of it, and whether it takes one.
        const def = structureDef(structureDefId)!;
        cells = lotLine(useWorldStore.getState(), s0)!;
        const ok = new Map(cells.map((c) => [`${c.x},${c.y}`, validatePlacement(grid, def, c.x, c.y, rules).ok]));
        valid = (_g, x, y) => ({ ok: ok.get(`${x},${y}`) ?? false });
      } else if (s0.tool === "placeStructure") {
        const def = structureDef(structureDefId);
        if (def) {
          const fp = structureFootprint(def, s0.anchor, s0.head);
          const check = validatePlacement(grid, def, fp.x, fp.y, rules);
          // WHERE THE CHECK SAYS: a seaport's footprint has turned to face the water.
          const at = check.at;
          cells = footprintCells(at.x, at.y, at.w, at.h);
          valid = (_g, x, y) => check.cells[(y - at.y) * at.w + (x - at.x)] ?? { ok: false };
          if (check.facing) port = { at, facing: check.facing, top: topOf(def.port?.berths) };
          plot = plotLevel(grid, { def: def.id, ...at });
        }
      }
      portGuideRef.current?.ghost(grid, port, scale);

      // DREDGING: the tiles of river bed the drag would take down. @see dredgeCells
      if (s0.tool === "dredge") {
        const can = new Set(dredgeCells(grid, cells).map((c) => `${c.x},${c.y}`));
        valid = (_g, x, y) => ({ ok: can.has(`${x},${y}`) });
      }
      // PLANTING, in the game: the tiles that would take it, which are what is charged for. @see plantable
      if (s0.tool === "plant" && useWorldStore.getState().playing) {
        const can = new Set(plantable(grid, palette, cells, useWorldStore.getState().planting).map((c) => `${c.x},${c.y}`));
        valid = (_g, x, y) => ({ ok: can.has(`${x},${y}`) });
      }

      // A ROAD OVER A HILL, as it will lie: its cells at the heights it grades
      // them to, and red where the climb is too steep for the run. @see gradeRoad
      let level: ((x: number, y: number) => number | undefined) | undefined;
      let tilt: ((x: number, y: number) => Tilt | undefined) | undefined;
      if (plot !== undefined) { const z = plot; level = () => z; }
      const grade = gradeStroke(grid, s0, brushRadius);
      if (grade) {
        const to = new Map(cells.map((c, k) => [`${c.x},${c.y}`, grade.heights[k]]));
        const no = new Set(grade.blocked.map((c) => `${c.x},${c.y}`));
        level = (x, y) => to.get(`${x},${y}`);
        if (groundMode() === "smooth") {
          // ONE SLOPE, as the road will lie: its corners as the map will have them. @see drawn.ts roadCorner
          const p = plannedGrid(grid), decks = new Map(grade.decks.map((d) => [`${d.x},${d.y}`, d.z]));
          const will = { ...p, height: p.height.slice(), paved: p.paved.slice(), deck: p.deck.slice(), deckZ: p.deckZ.slice() };
          for (const m of grade.moved) if (inBounds(grid, m.x, m.y)) will.height[idx(grid, m.x, m.y)] = m.to;
          for (const c of cells) {
            if (!inBounds(grid, c.x, c.y)) continue;
            const i = idx(grid, c.x, c.y), z = decks.get(`${c.x},${c.y}`);
            will.paved[i] = will.paved[i] || 1;
            if (z !== undefined) { will.deck[i] = 1; will.deckZ[i] = z; }
            else if (will.deck[i] === 0) will.height[i] = to.get(`${c.x},${c.y}`) ?? will.height[i];
          }
          const tilts = new Map<string, Tilt>();
          tilt = (x, y) => {
            if (!to.has(`${x},${y}`) || !inBounds(grid, x, y)) return undefined;
            let t = tilts.get(`${x},${y}`);
            if (!t) { const c = plannedCorners(will, x, y), z = will.deckZ[idx(grid, x, y)]; tilts.set(`${x},${y}`, (t = c ?? [z, z, z, z])); }
            return t;
          };
        } else {
        // Tilted where it will ramp: up to whichever cell of the stroke beside it stands higher. Refused, as the ground lies.
        if (!no.size) tilt = (x, y) => {
          const z = to.get(`${x},${y}`);
          if (z === undefined) return undefined;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const n = to.get(`${x + dx},${y + dy}`);
            if (n === undefined || n <= z) continue;
            // Corners: top (x−, y−), right (x+, y−), bottom (x+, y+), left (x−, y+).
            const hi = (cx: number, cy: number) => (dx ? cx === dx : cy === dy) ? n : z;
            return [hi(-1, -1), hi(1, -1), hi(1, 1), hi(-1, 1)];
          }
          return [z, z, z, z];
        };
        }
        if (no.size) valid = (_g, x, y) => (no.has(`${x},${y}`) ? { ok: false, reason: grade.why } : { ok: true });
        // THE AI'S STREETS: no road of the player's goes in its district, so none is shown going. @see aiStreets
        const its = useWorldStore.getState().playing ? new Set(aiStreets(grid, cells).map((c) => `${c.x},${c.y}`)) : null;
        if (its?.size) valid = (_g, x, y) => ({ ok: !its.has(`${x},${y}`) && !no.has(`${x},${y}`) });
      }

      // THE HOLOGRAM of what the click puts down: the building itself, red where it cannot go. @see createHolograms
      const holos: HoloSpec[] = [];
      if (s0.tool === "placeStructure") {
        if (plan) holos.push({ key: "place:upgrade", def: plan.to.id, x: plan.x, y: plan.y, w: plan.at.w, h: plan.at.h, facing: plan.facing, ok: plan.cells.every((c) => c.ok), steady: true });
        else if (lotLine(useWorldStore.getState(), s0)) {
          for (const c of lotLine(useWorldStore.getState(), s0)!) holos.push({ key: `place:${c.x},${c.y}`, def: structureDefId, x: c.x, y: c.y, ok: valid?.(grid, c.x, c.y).ok ?? true, steady: true });
        } else {
          const def = structureDef(structureDefId);
          if (def) {
            const fp = structureFootprint(def, s0.anchor, s0.head);
            const check = validatePlacement(grid, def, fp.x, fp.y, rules);
            holos.push({ key: "place", def: def.id, x: check.at.x, y: check.at.y, w: check.at.w, h: check.at.h, facing: check.facing, ok: check.ok, steady: true });
          }
        }
      }
      placeHolos.current = holos;
      showHolos();
      // AND OUT OF THE WAY of what the tool is on: a building placed is taken to be tall. @see cutaway
      cutawayFor(cells, isStructureTool(s0.tool) ? PLACE_UP : 0);

      const show = () => cur.update(grid, {
        valid,
        cells,
        tool: s0.tool,
        scale,
        wet: s0.tool === "dredge",
        level,
        tilt,
        colour,
      });
      // A STRETCH OF MANY CELLS is shown from the ground's own readings of the surface, kept from when it was last
      // made (@see withCorners): each cell's four corners read afresh was three milliseconds of a stretch two dozen
      // tiles a side, at every cell the pointer crossed. (A few cells: not worth looking the map through for.)
      if (cells.length > 48) withCorners(grid, SURFACE_FINE, show); else show();
    };
    draw();
    return useWorldStore.subscribe((s, was) => {
      // And on an edit: an upgrade changes what is under a cursor that has not moved.
      // (And on works ordered or called off, which Demolish marks. @see demolishTakes)
      if (s.stroke !== was.stroke || s.hover !== was.hover || s.hoverOpen !== was.hoverOpen || s.revision !== was.revision
        || (s.tool === "demolish" && (s.lineRev !== was.lineRev || s.roadRev !== was.roadRev))) draw();
    });
  }, [
    brushRadius, tool, material, palette, structureDefId, showHolos,
    grid, scale, revision, sceneEpoch, cutBounds, cutawayFor,
  ]);

  /**
   * BUILT AND TORN DOWN WITH THE SWITCH, and rebuilt only when the FIELD
   * ITSELF is replaced.
   *
   * It holds a whole copy of the field on the device, so a map nobody has
   * switched over should not be paying for one — and a solver left pointing at
   * a field that has been replaced would step the wrong water.
   *
   * NOT ON `revision`, which is what this used to key on and which was wrong
   * in a way that looked like the switch being broken: `revision` bumps on
   * every edit, and pouring water is an edit. So every pour tore the solver
   * down and built it again — every pipeline recompiled, the readback in
   * flight killed, the upload forced back to a full one — and a DRAG pour
   * bumps it every pointer move, so the solver never got past its first frame
   * and the water never appeared at all.
   *
   * What a rebuild is actually for is a different field: a new map, or a
   * resize, where the buffers are the wrong size. That is a change of object
   * identity and is tested as one, so no counter can be wrong about it. A
   * terrain edit needs nothing — `ground` goes up with every frame's arrivals.
   */
  /**
   * THE DEVICE GOING IS A HANDOVER, not a crash.
   *
   * A lost device makes every call a silent no-op and every readback reject,
   * and those rejections are swallowed on purpose throughout the solver
   * because teardown causes them too — so without this the map simply stopped
   * moving, with the water toggle still reading ON and nothing in the console.
   *
   * Turning the toggle off tears the solver down and the host solver takes the
   * field over, which is what it is kept correct for — and that handover drew
   * a third of the map until `5093e1e`, which is half of why this is worth
   * doing now.
   *
   * IT IS NOT A FULL RECOVERY AND NOTHING HERE CAN MAKE IT ONE. Pixi was
   * handed the same device, so a real loss takes the canvas with it and the
   * map is black whatever the water does — verified by forcing one with
   * `device.destroy()`: the water goes on stepping on the host, the meshes go
   * back to drawing their whole complement, and the screen stays empty.
   * What this buys is a state that is consistent and a message that says what
   * happened, instead of a map that quietly stopped with the toggle still
   * reading ON. Coming back for real means rebuilding every Pixi resource on a
   * new device, which is its own piece of work.
   */
  // WHO SITS WHERE, found again at most every four seconds when only people have moved. @see setSeatingPace
  useEffect(() => { setSeatingPace(4000); return () => setSeatingPace(0); }, []);
  useEffect(() => onDeviceLost(() => {
    if (useWorldStore.getState().gpuWater) useWorldStore.getState().setGpuWater(false);
  }), []);
  // …and where the page does not reload itself for it, the player is told to. @see reloadForLoss
  useEffect(() => onBlankMap(() => {
    useCommsStore.getState().push({ kind: "report", title: "The map has stopped", text: "The graphics card was reset. Reload the page to see the map again. Your company is saved.", sticky: true });
  }), []);

  /** Which asking for the water's solver this is: one whose pipelines come after the next has begun is let go. */
  const waterAsk = useRef(0);
  useEffect(() => {
    const ask = ++waterAsk.current;
    const field = useWorldStore.getState().getWaterField();
    const device = heldDevice();
    // A DEVICE THAT HAS GONE IS NOT A DEVICE. Checked here as well as in the
    // listener above, because a scene can be rebuilt after the loss — and
    // building a solver on a dead device is a set of buffers that will never
    // answer.
    // A MAP WITH BRIDGES ON IT RUNS HERE TOO, now. Every pass walks slot
    // pairs — see `fluid/slots` — and two bridged scenes say the arithmetic
    // holds: `__frameCompare(150, false, "dry")` agrees to 1.5e-3 of the
    // deepest column with the volume at 1.9e-9, and `__frameCompare(90,
    // false, true)`, which sprays, is inside the bounds that scene's known
    // drop-ordering difference earns it. The one-layer path is exactly where
    // it was. @see spanned, spannedDry
    //
    // AND THE SHEETS TOO, as of the storey-aware decode — so nothing in the
    // water asks how many storeys a map has any more.
    // SAY SO ON THE READOUT. A badge that reports the switch rather than the
    // path claims the device is running whenever anything declines to build
    // a solver. @see gpuWaterWhy
    gpuWaterHeldBack(
      !gpuWater ? null
        : !device || deviceLost() !== null ? "no device"
          : null,
    );
    // SAID IN THE CONSOLE, with the reason, every time it changes. @see sayWaterSolver
    // Not while the device is still being asked for: that is a moment, not a fall-back.
    // `?webgl=1` never asks, so it is said at once rather than never.
    const webglAsked = rendererAsked() === "webgl";
    if (field && (device || webglAsked || deviceWhy() !== null || deviceLost() !== null || !gpuWater)) {
      const lost = deviceLost();
      sayWaterSolver(gpuWater && device && lost === null ? "gpu" : "cpu",
        lost !== null ? `the GPU device was lost (${lost}); the CPU solver took over`
          : !device && webglAsked ? "WebGL asked for in the address"
          : !device ? `no WebGPU device: ${deviceWhy()}`
            : !gpuWater ? "the GPU water toggle is off"
              : null);
    }
    if (!gpuWater || !field || !device || deviceLost() !== null) {
      // (The water is the host's, or there is none to step: nothing of the GPU's for a first load to wait on.)
      if (field) loadWaterReady();
      solverRef.current?.destroy();
      solverRef.current = null;
      gpuWaterSaw(null);
      // THE GATHERING IS NOT THE SOLVER'S, and it used to be built with it.
      // It only reads the depth and ground textures, and on this path the
      // HOST fills those — a frame before the gather reads them rather than
      // in the same command buffer, so its counts lag by one. `roomFor` is
      // the headroom that absorbs exactly that.
      //
      // Without it every band draws every quad it could ever hold, which on
      // a map with storeys is twice as many again: measured on a bridged map
      // at 48 tiles, 22ms of GPU against 1.2 with the gathering on. Tying it
      // to the solver made a mesh that was meant to save host time cost
      // twenty times its saving somewhere else.
      if (gpuWater && field && device && deviceLost() === null && gpuRef.current) {
        const g0 = useWorldStore.getState().grid;
        // (The one it had goes first: left, its list and marks stayed on the device — 190 MB of a thousand tiles.)
        // (And its pipelines in the background while the map loads: attached when they have come, if this is
        // still the water it was asked for. Until then every band draws its whole complement. @see pipelines-soon)
        const l = gpuRef.current;
        destroyQuadGather(l.gather);
        l.gather = null;
        const made = buildSoon(() => attachQuadGather(l, rendererRef.current, device, g0.w, g0.h));
        const attach = () => { if (waterAsk.current === ask && gpuRef.current === l) l.gather = made.value; else destroyQuadGather(made.value); };
        if (made.ready) void made.ready.then(attach); else attach();
      }
      return;
    }
    // The water layer's own carried fields go with it: the device advects
    // them and writes the answer straight back into the arrays the layer's
    // textures are views over. @see Carried
    const layer = gpuRef.current;
    solverField.current = field.columns;
    // ITS FIFTY PIPELINES IN THE BACKGROUND while the map loads, and the gathering's with them: neither is handed
    // over until all have come — a solver stepped with some of its passes missing is water half written.
    // @see pipelines-soon buildSoon
    let built: ReturnType<typeof buildSoon<GpuWater>>;
    try {
    built = buildSoon(() => createGpuWater(
      device, field.columns,
      layer
        ? { seed: layer.wash.seed, now: layer.wash.now, foam: layer.foam.now }
        : undefined,
      // AND THE SURFACE'S TEXTURES, for the device to fill directly. Empty on
      // any renderer or map shape that cannot take the copy, in which case the
      // layer goes on uploading them. @see deviceSinks
      layer && rendererRef.current
        ? deviceSinks(layer, rendererRef.current)
        : [],
    ));
    } catch (e) {
      // A SOLVER THAT WOULD NOT BUILD on a device that is there: said, with
      // the error, rather than leaving the CPU to step the water unexplained.
      solverRef.current = null;
      noSolver.current = `the GPU solver failed to build: ${e instanceof Error ? e.message : String(e)}`;
      console.error("WATER: the GPU solver failed to build —", e);
      sayWaterSolver("cpu", noSolver.current);
      loadWaterReady();
      return;
    }
    const solver = built.value;
    let gather: ReturnType<typeof attachQuadGather> = null;
    let gatherReady: Promise<void> | null = null;
    if (layer) {
      const g = useWorldStore.getState().grid;
      // (The one it had goes first: left, its list and marks stayed on the device.)
      destroyQuadGather(layer.gather);
      layer.gather = null;
      const made = buildSoon(() => attachQuadGather(layer, rendererRef.current, device, g.w, g.h));
      gather = made.value; gatherReady = made.ready;
    }
    // (And the sheets' passes with them: asked for now, the fall layer taken up when the solver is.)
    let fallLayer: ReturnType<typeof createGpuFallLayer> | null = null;
    let sheetsReady: Promise<void> | null = null;
    if (layer) {
      const g = useWorldStore.getState().grid;
      sheetsReady = buildSoon(() => {
      // AND THE SHEETS, BUILT WHERE THE LIPS ARE. The falls' own layer keeps a
      // buffer the compute pass writes and the mesh draws, so `drawFalls` has
      // nothing left to do on this path. @see createSheet
      const bl = blRef.current;
      const sr = solver;
      const rend = rendererRef.current as unknown as {
        buffer?: { getGPUBuffer: (b: unknown) => GPUBuffer };
        texture?: { getGpuSource: (s: unknown) => GPUTexture };
      };
      // AND ON A MAP WITH BRIDGES TOO, now. The sheet builder decoded a
      // fall's edge as a column and an axis alone, so every edge in a plane
      // past the first landed off the end of the map and was thrown away —
      // most of them, on a bridged map — and the HOST drew the falls instead,
      // from a copy of the depths that is up to thirty readbacks stale while
      // the surface they have to meet is the device's own. It reads the slot
      // pair now, and `__sheetCompare` says the two builders agree: on a
      // cliff with a deck at its edge, 2,016 quads each side against 192
      // before, and no pixel either draws that the other leaves empty.
      // @see compareSheetPaths
      if (bl && sr && rend?.buffer && rend?.texture) {
        const gfl = createGpuFallLayer(bl);
        fallLayer = gfl;
        sr.sheetTo({
          vert: (b) => rend.buffer!.getGPUBuffer(gfl.verts[b]),
          tint: rend.texture.getGpuSource(layer.tint).createView(),
          bands: bl.bands.length,
          cap: gfl.cap,
          // READ, not closed over, for the reason the grid above is — and the
          // tick re-says it whenever the camera moves. @see sheetScale
          proj: [HW, HH, HEIGHT_UNIT, useWorldStore.getState().scale],
          cpt: COLUMNS_PER_TILE,
          tilesHigh: g.h,
        });
      }
      }).ready;
    }
    const adopt = () => {
    solverRef.current = solver;
    noSolver.current = null;
    loadWaterReady();
    // AND THE GATHERING, which only runs while the device owns the water: it
    // reads the depth and ground TEXTURES, and those are only filled ahead of
    // it by the solver's own copy. @see gatherQuads
    if (layer) {
      layer.gather = gather;
      if (fallLayer) {
        gfRef.current = fallLayer;
        // The host's sheets go quiet rather than being drawn twice.
        if (faRef.current) drawFalls(faRef.current, field.columns, null);
      }
    }
    };
    if (built.ready || gatherReady || sheetsReady) {
      noSolver.current = "the GPU solver's shaders are compiling";
      void Promise.all([built.ready, gatherReady, sheetsReady]).then(() => {
        if (waterAsk.current === ask) adopt(); else { solver.destroy(); destroyQuadGather(gather); if (fallLayer) destroyGpuFallLayer(fallLayer); }
      });
    } else adopt();
    return () => {
      // (One still waiting on its pipelines is let go when they come. @see waterAsk)
      waterAsk.current++;
      solverRef.current?.destroy();
      solverRef.current = null;
      noSolver.current = "the scene is being rebuilt (sceneEpoch or the water toggle changed); the GPU solver goes with it";
      // BACK TO THE IDENTITY. The list holds a gathering that will not be
      // refreshed once the device stops, and a stale gathering is water drawn
      // where it no longer is. @see quadCap
      if (gfRef.current) {
        destroyGpuFallLayer(gfRef.current);
        gfRef.current = null;
      }
      const l = gpuRef.current;
      if (l?.gather) {
        destroyQuadGather(l.gather);
        l.gather = null;
        l.quads.update();
      }
      gpuWaterSaw(null);
    };
  }, [gpuWater, sceneEpoch]);

  /**
   * ONE FRAME OF WATER: the readback, the springs, the pipes, the solver, the
   * gathering, the mesh, the falls, the drips and the tally — everything the
   * tick does to the water, as one function, so the bench can do EXACTLY it.
   *
   * It was written inline in the tick, and `__waterBench` kept its own copy of
   * the parts somebody had thought of: the solver and the mesh. No springs, no
   * pipes, no gathering, no falls, no drips, and the faces always on whatever
   * the overlay said — so it measured a frame nobody plays, and read lower
   * than the HUD for reasons nobody could see. Kept in a ref and refreshed
   * every render, so the bench reads the same overlays and scale the tick does.
   * Returns the two halves the HUD times, or null when there is no water.
   */
  /** The band cull, as the tick runs it and the bench calls it. */
  const cullBandsRef = useRef<(() => void) | null>(null);
  /** The time not yet given to the town's growing, s. @see GROWTH_EVERY */
  const growthDt = useRef(0);
  // THE GROUND'S COPY OF A STILL VIEW. @see ground-cache.ts
  const groundCacheRef = useRef<GroundCache | null>(null);
  useEffect(() => {
    const cache = createGroundCache(app.renderer as unknown as Renderer, () => tlRef.current?.ground ?? null);
    // (And the parts of the map's tables that change go to this renderer's device, not the tables whole. @see gpu-part)
    setPartRenderer(app.renderer as unknown as Renderer);
    // (And a wood's trees that moved are written a few bands a frame. @see spreadTreeWrites)
    spreadTreeWrites(true);
    groundCacheRef.current = cache;
    if (import.meta.env.DEV) {
      // Off and on, for timing one against the other; and what it has done.
      // (And `moving`: the moving view's copy at fewer pixels, off and on.)
      // (The warmth over the water held, to look at a freeze or a thaw; null lets the weather say. @see water/ice)
      window.__iceTemp = holdIceTemp;
      window.__pipeFrost = holdLiveIce;
      // (For one against the other: the map's tables sent by the parts that changed, or whole. @see gpu-part)
      window.__gpuParts = (on: boolean) => setPartRenderer(on ? (app.renderer as unknown as Renderer) : null);
      window.__groundCache = (on?: boolean, moving?: boolean) => {
        if (on !== undefined) setGroundCache(on);
        if (moving !== undefined) setGroundMoving(moving);
        return cache.says();
      };
    }
    return () => { groundCacheRef.current = null; cache.destroy(); setPartRenderer(null); spreadTreeWrites(false); };
  }, [app]);
  /** Why there is no GPU solver just now, and how many CPU frames that has cost. @see sayWaterSolver */
  const noSolver = useRef<string | null>("not built yet");
  /** The part of a big map its trees stand in now. @see treeViewOf */
  const treeViewRef = useRef<TreeView | undefined>(undefined);
  /** The cells whose vegetation changed since the woods were last gone over. @see TreeMesh.sync */
  const grownRef = useRef(new Set<number>());
  /** How many times the map's new lanes have been finished; and whether the roads' looks are to be gone over for it next frame. @see pumpLanes */
  const lanesLandedRef = useRef(0), settledRef = useRef(0), lanesWaitRef = useRef(false);
  /** Frames counted, for looking at what is built now and then. @see castGround */
  const castAtRef = useRef(0);
  useEffect(() => { deferLanes(true); return () => deferLanes(false); }, []);
  const cpuFrames = useRef(0);
  /** The frames in a row the water was left unstepped, waiting for the device's solver. @see solverDue */
  const solverWaits = useRef(0);
  const cpuSaid = useRef(0);
  /** The CPU solver's measured cost a substep, and the substeps a frame it is given. @see CPU_SOLVE_MS */
  const cpuWater = useRef({ perSub: 0, cap: MAX_SUBSTEPS });
  if (import.meta.env.DEV) (window as unknown as { __cpuWater?: { perSub: number; cap: number } }).__cpuWater = cpuWater.current;
  const waterFrameRef = useRef<((dt: number) => { solve: number; build: number; town?: number } | null) | null>(null);
  waterFrameRef.current = (dt: number) => {
    // THE BANDS ON SCREEN FIRST, so the water draws for this frame's view and
    // not the last one's. The cull is its own tick and runs after this one,
    // so the water read last frame's range — and every band a zoom out
    // brought into view drew nothing for its first frame: a fringe of water
    // missing all the way through the zoom. Idempotent; the tick after this
    // finds nothing to change. @see cullBandsRef
    cullBandsRef.current?.();
    // NO WATER STEPPED OR DRAWN WHILE THE MAP'S PIPELINES ARE STILL COMING: the solver is not handed over till its
    // own have, and the host is not to step a whole map's water in its place meanwhile. @see pipelines-soon
    if (pipelinesPending() > 0) return null;
    const bl = blRef.current, fl = flRef.current;
    const field = useWorldStore.getState().getWaterField();
    const gpu = gpuRef.current;
    if (!(bl && field && (fl || gpu))) return null;
    // A FIELD THE SCENE WAS NOT BUILT FOR: rebuild it, and step nothing on
    // layers shaped for the old one in the meantime. @see fieldEpoch
    // Asked for ONCE and skipped until it lands: only the scene build says
    // which field it was built for, since the rebuild is asynchronous.
    if (sceneField.current !== field.columns) {
      if (rebuildAsked.current !== field.columns) {
        rebuildAsked.current = field.columns;
        setFieldEpoch((n) => n + 1);
      }
      return null;
    }
      // WHAT THE DEVICE FINISHED COMES BACK FIRST, before a spring or a pipe
      // pours a drop into this frame. The scatter overwrites the host's
      // depths, so done after them it lands on top of this frame's water and
      // wipes it — see `GpuWater.sync`.
      // MEASURED FROM HERE, which is where the frame's water starts. The mark
      // used to go after these three, so the scatter that brings the device's
      // answer down, the springs and the whole of the pipe network were in no
      // slot at all — work the HUD's own rows could not account for, showing
      // up only as the gap between `frame` and everything named. What a timer
      // leaves out is the part nobody goes looking at.
      const t0 = performance.now();
      // A FIELD THIS SOLVER WAS NOT BUILT FOR is a solver with buffers of the
      // wrong size. Tested by identity rather than by a counter, because the
      // counters are about edits and this is about the object.
      //
      // ASKED BEFORE `sync`, because `sync` scatters the readback that was in
      // flight into whatever field it is handed, and a readback is sized for
      // the field the solver was BUILT for. Handing it another throws
      // `RangeError: offset is out of bounds` on the first call that finds one
      // pending — measured, on the second `resize` of a session.
      //
      // NOT REACHABLE THROUGH A RESIZE TODAY, and it took six tries to find
      // out why: the scene teardown nulls `blRef` synchronously, and this
      // whole block is gated on it, so the window between a new field and a
      // rebuilt solver has no ticks in it. The order is still wrong, and the
      // guard that actually closes the hazard is in the solver. @see bringDown
      if (solverRef.current && solverField.current !== field.columns) {
        solverRef.current.destroy();
        solverRef.current = null;
        gpuWaterSaw(null);
        noSolver.current = "the water field was replaced (a new map, a resize or a first bridge); the GPU solver is rebuilding";
        sayWaterSolver("cpu", noSolver.current);
      }
      let sw = section("water: sync, sources, pipes");
      solverRef.current?.sync(field.columns);
      // The springs, every pipe, and the slop in the water: the simulations' too. @see stepPlumbing
      stepPlumbing(grid, field, dt, useWorldStore.getState().playing);
      // The columns the boats will read, asked for before the step uploads
      // the list. @see wantFleet
      wantFleet(getFleet(), field.columns);
      // THE SWITCH. With the solver built, the frame's water is the device's
      // and the CPU solver does not run at all — see `gpu/solver`, and the
      // note there about the round trip this still pays for.
      const solver = solverRef.current;
      sw(); sw = section("water: solve");
      // ONE FIELD, WHOEVER STEPS IT. A bridge is slots in the same columns
      // rather than a storey of its own, so there is no second thing here
      // for the device path to forget about. @see syncSlots
      if (solver) {
        solverWaits.current = 0;
        solver.step(field.columns, dt);
        gpuWaterSaw(solver.last());
      }
      else {
        // THE CPU STEPPING WHILE A DEVICE IS HELD is the case nobody can see:
        // said every few seconds while it lasts, with the state and the last
        // thing that took the solver away. @see noSolver
        if (heldDevice()) {
          cpuFrames.current++;
          const now = performance.now();
          // The first frames of a scene step on the CPU while the solver effect is still to run.
          if (cpuFrames.current > 10 && now - cpuSaid.current > 5000) {
            cpuSaid.current = now;
            console.warn("WATER: the CPU solver is stepping although a WebGPU device is held —", {
              frames: cpuFrames.current, gpuWater: useWorldStore.getState().gpuWater,
              lost: deviceLost(), why: noSolver.current ?? "no solver was built yet (the solver effect has not run since the device came)",
              sceneEpoch, fieldMatches: solverField.current === field.columns,
            });
          }
        }
        // THE FRAMES BEFORE THE DEVICE'S SOLVER IS BUILT for a new field are not stepped here instead: a whole map
        // on the host is a fifth of a second a frame on a big one, twice over, for water the device is about to
        // take as it stands. Only a few: a solver that never comes leaves the host to it.
        if (solverDue() && solverWaits.current < SOLVER_WAIT) solverWaits.current++;
        else stepWater(field, dt);
      }
      const t1 = performance.now();
      sw(); sw = section("water: gather");
      // THE QUADS THIS FRAME IS WORTH DRAWING, gathered before the mesh is
      // told how many to draw. On the device's own path that is after the
      // solver has filled the textures it reads; on the host's it is a frame
      // behind them, which `roomFor` has the headroom for. @see gatherQuads
      const dev = heldDevice();
      const vp = useWorldStore.getState().viewport;
      if (gpu?.gather && dev) {
        gatherQuads(
          gpu.gather, dev, field.columns, grid.w, grid.h, overlays.faces,
          // Zoomed out, a flat tile is one quad — unless a dev session has
          // switched it off to look at the difference. @see LOD_TILE_PX
          // ON SCREEN, which is the store's scale times the viewport's own
          // zoom: the editor zooms through the viewport, and the scale alone
          // reads 1 on a map fitted to the window at a twenty-fifth of that.
          zoomedOut(scale * (vp?.scale.x ?? 1))
            && !(import.meta.env.DEV && (window as unknown as { __lodOff?: boolean }).__lodOff),
          // And only what is across the screen. @see cullFor
          // And above and below it, the bands the meshes are culled to.
          // @see BAND_MARGIN
          vp && !(import.meta.env.DEV && (window as unknown as { __cullOff?: boolean }).__cullOff)
            ? {
              ...cullFor(vp.left, vp.right, scale),
              ...visibleBandRange(grid, scale, vp.top, vp.bottom),
            }
            : null,
          // And shaded cheaply, where a column is a few points across.
          // @see GRAD_TILE_PX
          cheapGradient(scale * (vp?.scale.x ?? 1))
            && !(import.meta.env.DEV && (window as unknown as { __gradOff?: boolean }).__gradOff),
          // And far out, bands of it as one. @see bandsAsOne
          (import.meta.env.DEV && (window as unknown as { __groupOff?: boolean }).__groupOff) ? 1 : bandsAsOne(scale * (vp?.scale.x ?? 1), gpu.gather.k),
          // (The list laid out for the blocks the solver holds pages for. @see quadLayout)
          solver ? solver.pageMap() : undefined,
        );
      }
      sw(); sw = section("water: draw surface");
      if (fl) drawWater(fl, field.columns, bl, dt, overlays.faces);
      else if (gpu) {
        drawGpuWater(gpu, field.columns, bl, dt, overlays.faces, solver !== null);
      }
      // The foam FIELD, not the solver's raw breaking: the surface is painted
      // from this, so the sheet has to be too or a white lip goes over a
      // cliff and turns blue in the air.
      sw(); sw = section("water: falls, drips");
      if (faRef.current) {
        const box = activeBox(field.columns);
        const layer = fl ?? gpu;
        const white = layer?.foam.now ?? null;
        // And the pattern the current carries, for the same reason: a sheet
        // that leaves the lip in the surface's own colour needs everything the
        // surface was shaded from — see `sheetLook`.
        const drift = layer?.wash.now ?? null;
        // THE DEVICE'S OWN SHEETS where it is building them, which is a
        // number per band off a readback of half a kilobyte — no geometry, no
        // colours, no neighbour reads. @see drawGpuFalls
        if (gfRef.current) {
          // The camera's own scale, in case it has moved since the pass was
          // set up — a no-op on every frame it has not. @see sheetScale
          // And how finely to cut each sheet, from how big a tile is on
          // screen: zoomed out, a fall is a few pixels tall and twenty-four
          // pieces of it is waste. @see nappeStepsAt
          const vpz = useWorldStore.getState().viewport?.scale.x ?? 1;
          solverRef.current?.sheetScale(scale, nappeStepsAt(2 * HW * scale * vpz));
          drawGpuFalls(gfRef.current, solverRef.current?.sheetCounts() ?? null);
          // (The falls' places ran out — more new cliffs than the state was made with room for: it is made again, with room. @see FALL_FIELDS)
          if (solverRef.current?.fallPlaces().full && fallsFullFor.current !== solverRef.current) { fallsFullFor.current = solverRef.current; setSceneEpoch((e) => e + 1); }
        } else {
          drawFalls(faRef.current, field.columns, box, white, drift);
        }
      }
      if (drRef.current) drawGpuDrips(drRef.current, field, bl, grid, overlays.xray);
      // THE BOATS, on the water this frame left: bob, tilt, drift, then drawn.
      // @see world/boats
      sw();
      const tTown = performance.now();
      const sBoats = section("tick: boats");
      const fleet = getFleet();
      // The rivers' traffic first: boats in from a ported river's inflow, and
      // off at its exit. Then every boat, the ones under way steered for it.
      const traffic = getTraffic();
      // A TERM SHEET'S GOAL, MET: its investor comes by water, if there is a pontoon to come to. Looked at twice a second;
      // one already met when the map opens is not news.
      if (useWorldStore.getState().playing && (termLook.current.at += dt) >= 0.5) {
        termLook.current.at = 0;
        const met = termStatus()?.progress.met ?? false;
        if (met && termLook.current.met === false) callInvestor(traffic);
        termLook.current.met = met;
      }
      const harbour = stepHarbour(useWorldStore.getState().grid, field, dt, useWorldStore.getState().playing);
      // MOMENTS: the first coaster or ship to call at a port sounds its horn; a river fallen too low for a port's ships is said. @see Traffic.firsts
      if (harbour.firsts.length || harbour.lows.length || harbour.ices.length) {
        const g = useWorldStore.getState().grid, playing = useWorldStore.getState().playing;
        for (const first of harbour.firsts) {
          sfx("horn");
          const name = (structureDef(g.structures.get(first.port)?.def ?? "")?.name ?? "seaport").replace(/^seaport/, "Seaport");
          if (playing) useWorldStore.setState({ notice: { text: `First ${classOf(first.cls).name.toLowerCase()} at ${name}`, at: Date.now() } });
        }
        for (const id of harbour.lows) {
          const name = (structureDef(g.structures.get(id)?.def ?? "")?.name ?? "seaport").replace(/^seaport/, "Seaport");
          if (playing) useWorldStore.setState({ notice: { text: `River too low for ${name}'s bigger ships`, at: Date.now() } });
        }
        for (const id of harbour.ices) {
          const name = (structureDef(g.structures.get(id)?.def ?? "")?.name ?? "seaport").replace(/^seaport/, "Seaport");
          if (playing) useWorldStore.setState({ notice: { text: `River iced over: no ships for ${name}`, at: Date.now() } });
        }
      }
      // THE INVESTOR, ARRIVED: their yacht has called at the pontoon. @see callInvestor
      if (harbour.vip) {
        sfx("horn");
        const who = termStatus()?.sheet.investor;
        if (who) useWorldStore.setState({ notice: { text: `${who} arrives by yacht`, at: Date.now() } });
      }
      // THE PORTS PAID for the calls they finished. @see stepHarbour
      if (harbour.paid) sfx("coin");
      // HULLS MOVE THE WATER: a bow wave and a hollow astern, the water's own. @see pushWater
      pushWater(fleet, field.columns, dt);
      {
        // (Her lights over the night's sheet, where it is laid; and the season and the weather on her. @see boats-render BoatSkin)
        const mw = moversWeather(rainRef.current.lying);
        boatRef.current?.draw(fleet, field.columns, scale, dt, nightOn() ? nightAt(phaseNow()) : 0, lampsOverRef.current, mw ? { year: yearPart(useCalendarStore.getState().now()), wet: mw.wet, snow: mw.snow } : null);
      }
      sBoats();
      // THE WATER MAINS: their tubes where they changed — or the zoom asks for more or less detail — and the water in them. @see createMainsLayer
      mainsRef.current?.sync(grid, scale, useWorldStore.getState().viewport?.scale.x ?? 1);
      { const st = useWorldStore.getState();
        // WHERE THE PIPE IN HAND CAN CONNECT, lit; and where its end has gone. @see connectPoints
        {
          const s0 = st.stroke, piping = st.playing && (st.tool === "pipe" || st.tool === "sewer");
          // With the Sewer tool and nothing begun, both of what it lays: a connection's places and a trunk's.
          const kind = piping && s0 ? pipeKindOf(s0) : piping && st.tool === "pipe" ? "main" as const : null;
          const from = s0 ? s0.pins?.[0] ?? s0.anchor : undefined;
          const points = kind ? connectPointsKept(grid, kind, from)
            : piping ? [...connectPointsKept(grid, "connection"), ...connectPointsKept(grid, "trunk")] : [];
          let end = -1;
          if (kind && s0) { const route = mainPreview()[0]; const c = route?.[route.length - 1]; if (c) end = idx(grid, c.x, c.y); }
          const slop = piping && kind !== "main" ? tanksOf(grid) : null;
          connectRef.current?.draw(grid, points, points.map((p) => {
            if (p.building === undefined) return NaN;
            const t = slop ? slop.get(p.building) : tankFor(p.building);
            return t && t.capacity > 0 ? t.level / t.capacity : NaN;
          }), end, scale);
          // AND THE BUILDINGS THEMSELVES: those a run could go to, the one it is from and the one under the pointer
          // brighter; or, a leader in hand, those they could lead. @see createBuildingTargets
          {
            const pick = st.playing ? pickingNow() : null;
            const lit = pick ? [...grid.structures.values()].filter((s) => pick(s.def, s.build)).map((s) => s.id) : pointBuildings(points);
            const at = pick ? st.hoverOpen : targetAt(grid, s0?.head ?? st.hover, points), from = !pick && piping && s0 ? strokeSource(grid, s0) : null;
            const hot = [...new Set([at, from])].filter((id) => id !== null);
            const zoom = st.viewport?.scale.x ?? 1, sl = slRef.current;
            targetsRef.current?.draw(grid, lit, hot, pick ? TARGET_COLOUR.leader : st.tool === "sewer" || kind === "connection" ? TARGET_COLOUR.slop : TARGET_COLOUR.water,
              scale, zoom, (id) => { const b = sl ? drawnBounds(sl, id) : null; return b ? b.h / zoom : null; }, performance.now() / 1000);
          }
          // CONNECT IT FOR ME: a run just started, and the routes on offer from there as ghosts. @see SuggestCard
          const offered = piping && s0 && !s0.path && s0.pins?.length === 1 ? suggestionsKept(grid, st.getWaterField(), s0.pins[0], mainWet(grid)) : [];
          // A STRETCH LOOKED AT, lit along its length: what Widen, Move and Lift would act on. @see stretchAt
          const la = st.lookedAt;
          const lit = !offered.length && !s0 && st.playing && la && st.pipeScope === "stretch" && inBounds(grid, la.x, la.y) && hasMain(grid, idx(grid, la.x, la.y))
            ? stretchAt(grid, idx(grid, la.x, la.y))
            : !offered.length && !s0 && st.playing && la && st.pipeScope === "stretch" && inBounds(grid, la.x, la.y) ? sewerStretchAt(grid, idx(grid, la.x, la.y)) : null;
          connectRef.current?.ways(grid, lit ? [lit.cells.map((c) => ({ x: c % grid.w, y: (c / grid.w) | 0 }))] : offered.map((o) => o.route), scale, st.offerLit);
          // THE PIPES ON ORDER, while pipes are what is looked at: a line along each, as far as it has got. @see pipeOrders
          const looking = piping || (st.playing && (st.waterOverlay || st.sewerView));
          connectRef.current?.orders(grid, looking ? pipeOrders(grid) : la && st.playing ? pipeOrders(grid).filter((j) => j === orderAt(grid, la)) : [], scale);
        }
        mainsRef.current?.tick(grid, scale, performance.now(), ...mainPreview(), st.playing && (st.waterOverlay || st.tool === "pipe"), st.hover, previewPump());
        // THE SEWERS: drawn again where they changed; the underground shown, and the ground see-through over it, in its view. @see createSewerLayer
        // On by itself with the Sewer tool in hand, and what it would lay ghosted.
        const underground = st.sewerView || st.tool === "sewer";
        // Placing what makes slop, once a sewer is needed: where a manhole reaches. @see sewerInReach
        const reach = st.playing && st.tool === "placeStructure" && !!playRules(grid).needsSewer
          && !!structureDef(st.structureDefId)?.ports?.some((p) => p.fluid === "slop" && p.dir === "out");
        sewersRef.current?.sync(grid, scale, underground, sewerGhost(), reach);
        setGroundAlpha(bl, st.overlays.xray || underground ? XRAY_GROUND : 1); }
      // THE TOWN: cars and people on their trips round the roads. @see world/agents
      const net = getNetwork();
      if (net) {
        const st = useWorldStore.getState();
        // THE TOWN MOVING, the emergency services out, and new hires arriving
        // — before the works, which clears who arrived. The rules are the
        // world's, not the scene's. @see stepPeople
        // (`__fakeHires`, in development: people to send for that nobody has
        // hired, so a bus can be watched without touching the economy.)
        stepPeople(st.grid, net, st.revision, dt, st.playing, import.meta.env.DEV ? window.__fakeHires : undefined);
        // EVENTS, in the game: the director's look twice a second, and what
        // an event under way does to the map. @see world/events
        // (A frame can come before the first tick after a sleep: nothing strikes in it for that. @see wakeMapClocks)
        if (st.playing) wakeMapClocks();
        const sEvents = section("tick: leaders, events, flood");
        if (st.playing) {
          // THE TEAM LEADERS, walking between home and work. @see stepLeaders
          const seats = useTeamLeadersEmployeesStore.getState().employees;
          stepLeaders(leaders.current, getTown(), st.grid, net, seats,
            liveLeadership(st.grid, net, seats, liveMoods(st.grid, net)), dt);
          const field = st.getWaterField();
          eventClock.current += dt;
          if (eventClock.current >= 0.5) {
            eventClock.current = 0;
            const owned = ownedNow();
            // WHAT THE EVENTS ARE ABOUT: a port, the company's front door,
            // the studio — each only once built. @see TownView
            const built = (ids: readonly string[]) => [...st.grid.structures.values()].find((s) => ids.includes(s.def) && !s.build);
            const port = getTraffic().ports.size ? [...st.grid.structures.values()].find((s) => getTraffic().ports.has(s.id)) : undefined;
            const door = built(["ipo", "boardroom", "hq", "garage"]), studio = built(["studio"]);
            const convoy = st.events.find((e) => e.kind === "convoy" && e.phase !== "over");
            const tally = { calls: convoy?.calls ?? 0, earned: convoy?.earned ?? 0 };
            const equity = canAcquire() ? Math.floor(pendingEquity().toNumber()) : 0;
            const river = riverHead(st.grid);
            // THE LEVEE a flood could be met with: walls on the bank the flood would come over. @see leveeCells
            const bank = river ? leveeCells(st.grid) : [];
            // WHAT DRINKS: the Data Centre, or the thirstiest of the rest. @see HEATWAVE, DROUGHT
            const drinker = (() => {
              let best: Structure | undefined, most = -1;
              for (const s of st.grid.structures.values()) {
                if (s.build || !isDrinker(s.def)) continue;
                const d = s.def === "datacentre" ? Infinity : tankFor(s.id)?.demand ?? 0;
                if (d > most) { most = d; best = s; }
              }
              return best;
            })();
            // (Throttled for an event, nothing drinks: its drinkers are still there to be thirsty when the agents are back on. @see agentsThrottled)
            const thirsty = agentsThrottled(st.events) || [...allTanks().values()].some((t) => t.demand > 0);
            // THE OFFICES, for the inspector: the one with the most spilled by it. @see INSPECTOR
            const office = (() => {
              const tanks = tanksOf(st.grid);
              let best: Structure | undefined, worst = -1;
              for (const s of st.grid.structures.values()) {
                if (s.build || !WORKPLACES.vibe_coder.includes(s.def)) continue;
                let mess = tanks.get(s.id)?.spilling ? 1 : 0;
                if (field) for (const t of ring(st.grid, s)) mess += sludgeAt(field, t.x, t.y);
                if (mess > worst) { worst = mess; best = s; }
              }
              return best && { s: best, dirty: worst > 0 };
            })();
            // THE BUSIEST JUNCTION, for road works. @see ROAD_WORKS
            const homes = [...st.grid.structures.values()].filter((s) => housedBy(s.def) && residentsIn(s) > 0);
            const homesKey = `${st.grid.rev}:${homes.reduce((n, s) => n + residentsIn(s), 0)}`;
            if (junctionAt.current.key !== homesKey) {
              junctionAt.current = { key: homesKey, at: busiestJunction(st.grid, homes.map((s) => ({ x: s.x, y: s.y, n: residentsIn(s) }))) };
            }
            // A RIVAL AFTER THE 10X DEVS. @see POACHING
            const tenx = owned["10x_dev"] ?? 0;
            const tenxWork = built(WORKPLACES["10x_dev"] ?? []) ?? door;
            const poachN = Math.ceil(tenx * POACH_SHARE);
            // A CARD TO GO VIRAL: slotted, short of its rule. @see VIRAL
            const deckOpen = !!useInnovationStore.getState().unlocks.employeeManagement?.unlocked;
            const deck = deckNow();
            const viralCard = deckOpen ? deck.slotted.find((id) => rankNow(deck, id) < 3) : undefined;
            // A STREET OF UNHAPPY HOMES. @see TENANTS
            const moods = liveMoods(st.grid, net);
            const sad = homes.filter((s) => (moods.get(s.id)?.total ?? 0) <= STRIKE_MOOD)
              .sort((a, b) => (moods.get(a.id)?.total ?? 0) - (moods.get(b.id)?.total ?? 0));
            const worstHome = sad[0];
            const street = worstHome ? sad.filter((s) => housedBy(s.def)?.id === housedBy(worstHome.def)?.id && Math.abs(s.x - worstHome.x) + Math.abs(s.y - worstHome.y) <= 6) : [];
            // THE DATA CENTRE, once agents run. @see AGENT_INCIDENT
            const dcBuilt = built(["datacentre"]);
            const aiCardsLeft = CARDS.some((c) => AI_TAGS.includes(c.tag) && !deck.ranks[c.id] && !deck.offers.some((o) => o.cards.includes(c.id)));
            // A SITE STILL WAITING ON LOADS, for a strike. @see STRIKE
            const waiting = sitesOf(st.grid).find((s) => s.build && s.build.delivered < s.build.deliveries);
            // A BUILDING SMOKING: while a fire is under way, the one it is at,
            // for as long as it is still damaged (the crew there first calls it
            // off); else the first a heatwave left overheated. @see FIRE
            const fireEv = st.events.find((e) => e.kind === "fire" && e.phase !== "over");
            if (!fireEv) fireAt.current = null;
            const smokeId = fireEv && fireAt.current
              ? (isDamaged(fireAt.current.id) && st.grid.structures.has(fireAt.current.id) ? fireAt.current.id : null)
              : firstOverheated(st.grid);
            if (fireEv && !fireAt.current && smokeId !== null) fireAt.current = { id: smokeId, spread: null };
            const smokeS = smokeId !== null ? st.grid.structures.get(smokeId) : undefined;
            // A WILDFIRE, where the ground is one surface: the fire stepped while one burns; else the driest wood
            // that would catch, looked for every few seconds. @see WILDFIRE, vegetation/wildfire
            const WF = wildRef.current, wildEv = st.events.find((e) => e.kind === "wildfire" && e.phase !== "over");
            const tCal = useCalendarStore.getState().real();
            const dryNow = Math.max(st.events.some((e) => e.kind === "drought" && e.phase === "active") ? 1 : 0, st.events.some((e) => e.kind === "heatwave" && e.phase === "active") ? 0.75 : 0, weatherDry(tCal));
            if (!wildEv || wildEv.id !== WF.event) {
              // (Over, or another: what still burns goes out where it is.)
              WF.fire = null; WF.at = null; WF.built = new Set(); WF.event = wildEv?.id ?? -1;
              if (!wildEv) keepWildfire(st.grid, null);
              // (One warned of before the page was loaded: its wood is the one it named. @see restoreTown)
              if (wildEv?.phase === "warning") WF.tinder ??= { x: wildEv.where.x, y: wildEv.where.y, dryness: dryNow };
            }
            if (groundMode() !== "smooth") WF.tinder = null;
            else if (!wildEv && Date.now() - WF.lookedAt > 5000) { WF.lookedAt = Date.now(); WF.tinder = tinderAt(st.grid, st.palette, dryNow); }
            else if (wildEv?.phase === "warning" && Date.now() - WF.lookedAt > 5000) {
              // (Rain on it calls it off.)
              WF.lookedAt = Date.now();
              if (weatherAt(tCal).rain > 0.3) WF.tinder = null;
            }
            if (wildEv?.phase === "active" && !WF.fire && st.playing) {
              // (One that was burning when the page was loaded, or the map put up again: as it burnt then. @see keepWildfire)
              const was = keptWildfire(st.grid, wildEv.id);
              WF.at = { x: wildEv.where.x, y: wildEv.where.y };
              WF.fire = was?.fire ?? startWildfire(st.grid, WF.at.x, WF.at.y);
              WF.built = was?.built ?? new Set();
              keepWildfire(st.grid, { event: wildEv.id, fire: WF.fire, built: WF.built });
            }
            if (wildEv?.phase === "active" && WF.fire && st.playing) {
              const { near } = stepWildfire(st.grid, st.palette, WF.fire, 0.5, { dry: dryNow, wind: windAt(tCal), rain: weatherAt(tCal).rain, brigade: wildEv.chosen === "brigade" });
              // WHAT IS BUILT BESIDE IT burns out — once each. @see burn
              const fresh = [...near].filter((id) => !WF.built.has(id) && st.grid.structures.has(id) && !st.grid.structures.get(id)!.build);
              if (fresh.length) { for (const id of fresh) WF.built.add(id); burn(st.grid, fresh); }
            }
            const wildView: TownView["wildfire"] = wildEv?.phase === "active" && WF.fire && WF.at
              ? { ...WF.at, dryness: 1, burning: WF.fire.burning.size, burnt: WF.fire.burnt, buildings: WF.built.size }
              : wildEv?.phase === "warning" ? (WF.tinder && { x: wildEv.where.x, y: wildEv.where.y, dryness: WF.tinder.dryness, burning: 0, burnt: 0, buildings: 0 })
              : WF.tinder && { ...WF.tinder, burning: 0, burnt: 0, buildings: 0 };
            // THE WEATHER ON THE TOWN, where the ground is one surface: moods, the roads' grip, the flood's odds. @see weather weatherMood
            const weathered = groundMode() === "smooth", lyingNow = rainRef.current.lying;
            setMoodWeather(weathered ? weatherMood(tCal, lyingNow) : null);
            getTown().grip = weathered ? roadGrip(tCal, lyingNow) : 1;
            // WINTER: who freezes without a boiler near, and the roads a depot clears. @see world/winter
            setWinter(weathered ? weatherAt(tCal).temp : null, weathered ? lyingNow.snow : 0);
            const cleared = weathered ? ploughedCells(st.grid) : null;
            getTown().plough = cleared ? { w: st.grid.w, cells: cleared, grip: roadGrip(tCal, { ...lyingNow, snow: 0 }) } : undefined;
            const view: TownView = {
              now: Date.now(),
              soaked: weathered ? floodOdds(lyingNow) : 1,
              income: useGeneratorStore.getState().getMoneyPerSecond(),
              money: useMoneyStore.getState().money.toNumber(),
              owned,
              river,
              flooded: floodedCount.current,
              overheated: overheated.current.size,
              wildfire: wildView,
              smoking: smokeS ? {
                x: smokeS.x, y: smokeS.y, id: smokeS.id, hydrant: onMains(smokeS.id),
                spread: fireAt.current?.spread?.length ?? 0,
                hose: () => hoseFor(HOSE_OUT_MS),
                burnOut: () => { const f = fireAt.current; if (f) burn(st.grid, [f.id, ...(f.spread ?? [])]); },
              } : null,
              drinkers: drinker && thirsty ? {
                x: drinker.x, y: drinker.y,
                dig: (() => { const at = siteFor(st.grid, drinker, null); return at ? () => { digReservoir(at); } : null; })(),
              } : null,
              offices: office ? {
                x: office.s.x, y: office.s.y, id: office.s.id, dirty: office.dirty,
                close: (id: number, seconds: number, cause?: "closed" | "dayoff") => closeFor(st.grid, id, seconds, cause),
              } : null,
              junction: junctionAt.current.at,
              // A JOINT AND A MANHOLE to break. @see BURST_MAIN, SEWER_BACKUP
              joint: (() => { const c = breakableCell(st.grid, false); return c === null ? null : { x: c % st.grid.w, y: (c / st.grid.w) | 0, cell: c }; })(),
              manhole: (() => { const c = busiestNode(st.grid) ?? breakableCell(st.grid, true); return c === null ? null : { x: c % st.grid.w, y: (c / st.grid.w) | 0, cell: c }; })(),
              // THE DISTRICT round the busiest junction, for a blackout. @see BLACKOUT
              district: (() => {
                const j = junctionAt.current.at;
                if (!j) return null;
                const ids = [...st.grid.structures.values()].filter((s) => !s.build && Math.abs(s.x - j.x) + Math.abs(s.y - j.y) <= BLACKOUT_RADIUS).map((s) => s.id);
                return ids.length ? { x: j.x, y: j.y, ids } : null;
              })(),
              hq: (() => { const h = built(["hq", "boardroom", "ipo"]); return h ? { x: h.x, y: h.y } : null; })(),
              // WHAT AN EARTHQUAKE WOULD DAMAGE: as the one announced would, from where it was announced. @see quakeHits
              quake: (() => {
                const at = st.events.find((e) => e.kind === "earthquake" && e.phase === "warning")?.where ?? built(["hq", "boardroom", "ipo"]);
                return at ? quakeView(st.grid, at, (s) => { const d = structureDef(s.def); return d ? saleName(d) : s.def; }) : null;
              })(),
              agentIncome: 1 - 1 / trainedAgentBonus(),
              poach: tenx >= POACH_LEAST && tenxWork ? {
                x: tenxWork.x, y: tenxWork.y, n: poachN,
                score: useGeneratorStore.getState().satisfactionScores["10x_dev"] ?? 0,
                price: getRehireCost("10x_dev", poachN).toNumber() * MATCH_SHARE,
                lose: () => {
                  useGeneratorStore.getState().loseGenerator("10x_dev", poachN);
                  useWorldStore.getState().housingMoved(moveOut(st.grid, "10x_dev", poachN));
                },
              } : null,
              viral: viralCard ? { card: viralCard, name: cultureCard(viralCard).name, slotted: deck.slotted.length } : null,
              unhappy: worstHome && street.length >= STRIKE_HOMES ? {
                x: worstHome.x, y: worstHome.y, homes: street.map((s) => s.id), who: housedBy(worstHome.def)!.id,
                ...(() => {
                  // THE SHOP THEY GO WITHOUT, for a price like the other events' quick fixes. @see shopWanted
                  const ids = street.map((s) => s.id), sv = shopWanted(st.grid, housedBy(worstHome.def)!.id, ids, liveCoverage(st.grid, net));
                  return {
                    shop: serviceDef(sv)!.name, cafe: useGeneratorStore.getState().getMoneyPerSecond() * SHOP_SECONDS, room: giftRoom(st.grid, ids),
                    gift: () => useWorldStore.getState().giftShop(sv, { x: worstHome.x, y: worstHome.y }, ids),
                  };
                })(),
              } : null,
              datacentre: dcBuilt && useAgentsStore.getState().agents > 0 ? { x: dcBuilt.x, y: dcBuilt.y, policy: deckOpen && aiCardsLeft } : null,
              site: waiting?.build ? {
                x: waiting.x, y: waiting.y,
                left: waiting.build.cost * (1 - waiting.build.delivered / waiting.build.deliveries) * loadPriceMult(),
              } : null,
              levee: river ? {
                walls: bank.length,
                walled: [...st.grid.structures.values()].some((s) => s.def === "levee"),
                price: bank.length * (buildCost("levee")?.toNumber() ?? 0) * LEVEE_RUSH,
                build: () => useWorldStore.getState().raiseLevee(bank),
              } : null,
              evacuated: [...evacuees.current],
              port: port ? { x: port.x, y: port.y } : null,
              convoy: { calls: tally.calls, earned: tally.earned },
              routes: useSessionStore.getState().routes ?? 0,
              door: door ? { x: door.x, y: door.y } : null,
              // WHAT DUE DILIGENCE INSPECTS: homes, spills, and what drinks watered. @see DILIGENCE
              diligence: {
                mood: townMood(st.grid, liveMoods(st.grid, net)),
                spills: (field ? sludgedHouses(field, st.grid).size : 0) + [...tanksOf(st.grid).values()].filter((t) => t.spilling).length,
                watered: wateredShare(),
                mop: () => { if (field) mopAll(field, st.grid); emptyFull(st.grid); },
              },
              studio: studio && (owned.vibe_coder ?? 0) >= HACKATHON_CODERS ? {
                x: studio.x, y: studio.y,
                spike: (share: number) => slopSpike(st.grid, studio.id, share),
                ideas: () => useGeneratorStore.getState().dealHackathon(),
              } : null,
              // AN ACQUIRER, once the company can be sold; the best street is what caught their eye.
              sale: canAcquire() ? {
                equity, withPremium: Math.floor(equity * offerPremium()),
                street: () => { const best = liveStreetEarnings()[0]; return best ? streetName(best) : undefined; },
              } : null,
            };
            setTownView(view);
            const on = !useSessionStore.getState().mapEventsOff;
            // (Switched off: what is live is wound up, its refund and its ending with it. @see stepEvents)
            const stepped = stepEvents(st.events, view, EVENT_DEFS, !on);
            let next = stepped.events;
            // THE DIRECTOR: one drawn, if one is due. (`__eventNow`, in development: that one, now.) @see pickEvent
            const live = next.some((e) => e.phase !== "over");
            const forced = import.meta.env.DEV && window.__eventNow ? EVENT_DEFS[window.__eventNow] : null;
            if (import.meta.env.DEV) window.__eventNow = undefined;
            // A FOLLOW-UP DUE comes first, outside the gap. @see Outcome.next
            // (None at all with nobody at the game: it would only take its default. @see unattended)
            const alone = unattended();
            const followUp = !on || live || forced || alone ? null : dueFollowUp(director.current, view, Object.values(EVENT_DEFS), false);
            // THE HUSTLER'S LUCK: the opportunities twice as likely. @see HUSTLER_EVENTS
            const luck = founderIs("hustler") ? HUSTLER_EVENTS : 1;
            const def = !on || live ? null : forced ?? followUp ?? (alone ? null : pickEvent(director.current, view, Object.values(EVENT_DEFS), false, Math.random(), luck));
            // (Numbered on from any put back with the map. @see restoreTown)
            for (const e of next) eventIds.current = Math.max(eventIds.current, e.id + 1);
            const fresh = def && startEvent(def, view, eventIds.current++);
            if (fresh) {
              // (What the last one of its kind left on the lists is not this one's.)
              if (fresh.kind === "river-flood") evacuees.current.clear();
              if (fresh.kind === "heatwave") overheated.current.clear();
              if (followUp) { fresh.chained = true; director.current.next = null; }
              else eventStarted(director.current, fresh.kind, Math.random());
              next = [...next, fresh];
            }
            // WHAT A CHOICE DOES the moment it is taken. @see ChoiceDef.act
            for (const act of stepped.acts) act();
            // A CHOICE PAID FOR in an event called off: the money back. @see stepEvents
            if (stepped.refund) useMoneyStore.getState().increaseMoney(stepped.refund);
            // AND A DEFAULT WITH A PRICE, taken for want of an answer: paid for. @see defaultOf
            if (stepped.charge) useMoneyStore.getState().spendMoney(stepped.charge);
            // WHAT AN EVENT LEAVES BEHIND, once over. @see Outcome
            for (const { event, outcome } of stepped.ended) {
              if (outcome.money) useMoneyStore.getState().increaseMoney(outcome.money);
              // (A wildfire, maybe, where the dry has left a wood that would catch — and nothing else is to come. @see fireAfterDry)
              const after = outcome.next ?? fireAfterDry(event.kind, view, Math.random());
              if (after) queueFollowUp(director.current, after.kind, view.now, after.inMs);
              if (outcome.again) queueFollowUp(director.current, outcome.again.kind, view.now, outcome.again.inMs);
              // (Named by the event, for the Morale panel. @see moraleLeans)
              becauseOf(EVENT_DEFS[event.kind]?.active.title ?? event.title, () => outcome.then?.());
              if (event.kind === "river-flood") evacuees.current.clear();
              if (event.kind === "heatwave") overheated.current.clear();
            }
            if (JSON.stringify(next) !== JSON.stringify(st.events)) useWorldStore.getState().setEvents(next);
            // IN AI MODE, the AI answers the moment it comes. @see answerFor
            if (fresh && def && aiDriving()) {
              useWorldStore.getState().respondToEvent(fresh.id, answerFor(def, fresh, view, useMoneyStore.getState().money.toNumber()));
            }
          }
          // HOUSES BY FOULED WATER, looked for every couple of seconds. @see fouledHouses
          fouledClock.current += dt;
          const waterNow = st.getWaterField();
          if (fouledClock.current >= 2 && waterNow) { setFouled(fouledHouses(waterNow, st.grid)); fouledClock.current = 0; }
          // A TANK SPILLING, kept for the run: a clean run is a term sheet's goal. @see game/term-sheets
          if ([...tanksOf(st.grid).values()].some((t) => t.spilling)) {
            useSessionStore.getState().markOverflowed();
            // AND A CLEAN RECORD lost. @see CLEAN_RECORD
            removeConditions((c) => c.source === CLEAN_RECORD);
          }
          // MOPPING UP what has spilled: vibe coders off work, walking to it
          // and draining it by hand. @see stepCleanup
          // (In development, `__fakeHires` counts: a crew to watch with nobody hired.)
          const vibes = (ownedNow().vibe_coder ?? 0) + (import.meta.env.DEV ? window.__fakeHires?.vibe_coder ?? 0 : 0);
          const spillers = [...st.grid.structures.values()].filter((s) => WORKPLACES.vibe_coder.includes(s.def) && !s.build);
          setCleanupAway(spillers.length && field ? stepCleanup(cleanup.current, getTown(), st.grid, net, field, spillers, vibes, spillers.map((s) => s.id), dt, CLEANERS_PER_TILE * usePrestigeStore.getState().modifiers.cleanupMult) : 0);
          if (spillers.length && field) {
            sludgeClock.current += dt;
            if (sludgeClock.current >= 2) {
              dryUp(field, st.grid, spillers, sludgeClock.current);
              setSludged(sludgedHouses(field, st.grid));
              sludgeClock.current = 0;
            }
          }
        }
        // THE EVENTS' CLOCKS, and A RIVER IN FLOOD, in the game: the water
        // held at the river's head risen and let fall again, and what it
        // reaches looked for every couple of seconds against what stood there
        // before. @see world/events/flood
        if (!st.playing && floodRise.current) {
          // Stopped mid-flood: the river goes back to its usual level.
          const field = st.getWaterField();
          floodRise.current = 0;
          if (field) { field.inflowRise = 0; syncGround(field, st.grid); }
        }
        if (st.playing) {
          const field = st.getWaterField();
          const flood = st.events.find((e) => e.kind === "river-flood" && e.phase !== "over");
          // THE DIRECTOR'S CLOCK, once the company is big enough; the Hustler's come round faster. @see HUSTLER_EVENTS
          const headcount = Object.values(ownedNow()).reduce((a, n) => a + (n ?? 0), 0);
          // (Standing still with nobody at the game: no event has anybody to ask. @see unattended)
          if (!unattended()) tickDirector(director.current, dt, headcount);
          // KEPT WITH THE COMPANY every few seconds, so short sessions add up. @see Session.eventDirector
          pacingSaved.current += dt;
          if (pacingSaved.current >= 5) { pacingSaved.current = 0; useSessionStore.getState().setEventDirector({ ...director.current }); }
          // A CONVOY with extra hands at the quays turns boats round twice as fast.
          const convoy = st.events.find((e) => e.kind === "convoy" && e.phase === "active");
          getTraffic().rush = convoy?.chosen === "hands" ? 2 : 1;
          // AND BRINGS MATERIALS: a site's loads off the boats, at half price. @see CONVOY_LOADS
          setConvoyIn(!!convoy);
          getTraffic().convoy = !!convoy;
          // THE WEATHER ON WHAT DRINKS: a heatwave's thirst, and every tank
          // kept full by pumps, trucks or rationing. @see setHeat
          const heatwave = st.events.find((e) => e.kind === "heatwave" && e.phase === "active");
          const drought = st.events.find((e) => e.kind === "drought" && e.phase === "active");
          setHeat(heatwave ? HEAT_THIRST : groundMode() === "smooth" ? Math.round(coolingThirst(useCalendarStore.getState().real()) * 20) / 20 : 1, heatwave?.chosen === "pumps" || (!!drought && drought.chosen !== "dig"));
          // A BLACKOUT whose load is shed throttles the agents just the same. @see BLACKOUT
          const blackout = st.events.find((e) => e.kind === "blackout" && e.phase === "active");
          setThrottled(agentsThrottled(st.events));
          // SAT OUT: its district shut, as it was when it struck, till the power is back. @see closeFor
          if (blackout?.chosen === "wait" && blackout.endsAt !== undefined) {
            if (blackoutIds.current?.event !== blackout.id) {
              const j = blackout.where;
              blackoutIds.current = { event: blackout.id, ids: [...st.grid.structures.values()].filter((s) => !s.build && Math.abs(s.x - j.x) + Math.abs(s.y - j.y) <= BLACKOUT_RADIUS).map((s) => s.id) };
            }
            const left = Math.max(0, (blackout.endsAt - Date.now()) / 1000);
            for (const id of blackoutIds.current.ids) if (st.grid.structures.has(id)) closeFor(st.grid, id, left, "power");
          } else if (blackoutIds.current) {
            // GENERATORS HIRED, or the load shed, with it dark already: the district opens again.
            openAgain(st.grid, blackoutIds.current.ids, "power");
            blackoutIds.current = null;
          }
          // A BURST MAIN, A SEWER BACKED UP: the joint and the manhole broken while it is on. @see setBurst
          const burstEv = st.events.find((e) => e.kind === "burst-main" && e.phase === "active");
          setBurst(burstEv && inBounds(st.grid, burstEv.where.x, burstEv.where.y) ? idx(st.grid, burstEv.where.x, burstEv.where.y) : null);
          const backup = st.events.find((e) => e.kind === "sewer-backup" && e.phase === "active");
          setBackedUp(backup && inBounds(st.grid, backup.where.x, backup.where.y) ? idx(st.grid, backup.where.x, backup.where.y) : null);
          // AN EARTHQUAKE, felt once as it strikes: the nearest the HQ damaged — braced, none; the racks
          // strapped down, none of the AI's. @see QUAKE_DAMAGED
          const quake = st.events.find((e) => e.kind === "earthquake" && e.phase === "active");
          if (quake && quakeFelt.current !== quake.id && !hadStruck(quake.id)) {
            quakeFelt.current = quake.id;
            const at = quake.where;
            const near = quake.chosen === "brace" ? [] : quakeHits(st.grid, at, quake.chosen === "strap").map((s) => s.id);
            if (near.length) damage(st.grid, near, "quake");
            quakeDust.current = near;
          }
          // RIDDEN OUT: whatever runs short overheats. @see OVERHEAT_SHARE
          if (heatwave?.chosen === "ride") {
            const hot: number[] = [];
            for (const [id, t] of allTanks()) if (t.demand > 0 && t.share < OVERHEAT_SHARE && !overheated.current.has(id)) hot.push(id);
            if (hot.length) { damage(st.grid, hot, "heat"); for (const id of hot) overheated.current.add(id); }
          }
          // A FIRE LET BURN, halfway through: caught by what is next to it
          // without water, once. @see FIRE_SPREAD, spreadTargets
          const fire = st.events.find((e) => e.kind === "fire" && e.phase === "active");
          if (fire?.chosen === "burn" && fire.endsAt !== undefined && fireAt.current && !fireAt.current.spread && heldNow() >= fire.endsAt - FIRE_MS / 2) {
            const watered = (id: number) => { const t = tankFor(id); return !!t && t.share >= OVERHEAT_SHARE; };
            fireAt.current.spread = spreadTargets(st.grid, fireAt.current.id, watered, FIRE_SPREAD);
          }
          // ROAD WORKS: the junction closed while they are on, and road free for a bypass. @see ROAD_WORKS
          const works = st.events.find((e) => e.kind === "road-works" && e.phase === "active");
          setClosed(works ? [tileOf(st.grid, works.where)] : []);
          setRoadsFree(works?.chosen === "bypass");
          // A SUPPLIER STRIKE: loads held, or from the map's edge. @see STRIKE
          const strike = st.events.find((e) => e.kind === "strike" && e.phase === "active");
          setStrike(strike?.chosen === "wait" ? "held" : strike?.chosen === "edge" ? "edge" : null);
          // (One that was on when the page was loaded: the water as it stood before it, not as the save has it. @see keepFloodBase)
          if (!floodBase.current && field) {
            const kept = keptFloodBase(st.grid);
            if (kept) { floodBase.current = kept.base; floodShield.current = kept.shield; }
            else if (flood) floodBase.current = floodBaseline(field, st.grid);
          }
          if (flood) floodShield.current = flood.chosen === "sandbags" || flood.chosen === "evacuate" ? flood.chosen : null;
          if (floodBase.current && (keptFloodBase(st.grid)?.base !== floodBase.current || keptFloodBase(st.grid)?.shield !== floodShield.current)) keepFloodBase(st.grid, floodBase.current, floodShield.current);
          // A DROUGHT: the river let down to nothing at its head. @see droughtDrop
          const rise = flood?.phase === "active" && flood.endsAt !== undefined ? riseAt((heldNow() - (flood.endsAt - FLOOD_MS)) / 1000, floodPeak(st.grid))
            : drought ? -droughtDrop(st.grid) : 0;
          if (field && rise !== floodRise.current) {
            floodRise.current = rise;
            field.inflowRise = rise;
            syncGround(field, st.grid);
          }
          // (And till it is back at its level, what the map is saved with says so. @see WaterField.unsettled)
          if (field && (rise !== 0 || floodBase.current)) field.unsettled = UNSETTLED;
          else if (field?.unsettled) field.unsettled = Math.max(0, field.unsettled - dt);
          floodClock.current += dt;
          if (floodClock.current >= 2 && field && floodBase.current) {
            floodClock.current = 0;
            const wet = floodedNow(field, st.grid, floodBase.current.water);
            floodedCount.current = wet.size;
            setFloodState(wet, floodShield.current);
            setFlooded(floodMisery());
            // WHO WAS PUT OUT, for their mood once it is over. @see EVACUEE_MORALE
            // (Only while it is on: the water left after is soaking away, and what its homes cost has been told.)
            if (flood?.phase === "active") for (const who of Object.keys(evacuatedAway(st.grid))) evacuees.current.add(who as GeneratorId);
            // NOTHING DONE: what the water reaches is damaged. @see damage
            if (flood && !floodShield.current && fusionNow().floodsDamage) damage(st.grid, wet);
            // OVER: what is left on dry ground soaking away, and once it has,
            // put away until the next one.
            const left = flood ? 1 : soakAway(field, st.grid, floodBase.current.dry, 2);
            if (!flood && !wet.size && !left) {
              floodBase.current = null;
              floodShield.current = null;
              keepFloodBase(st.grid, null);
            }
          }
        }
        sEvents();
        const sRest = section("tick: repairs, training, cooling");
        // THE REPAIR CREW, round the damaged buildings once the water is down.
        // None while a fire burns either: the crew does not go in. @see FIRE
        const burning = st.events.some((e) => (e.kind === "fire" || e.kind === "wildfire") && e.phase === "active");
        // (Half as fast again with the Climate Lab standing. @see CLIMATE_REPAIRS)
        if (st.playing) stepRepairs(st.grid, dt * usePrestigeStore.getState().modifiers.repairMult * (projectReading()?.built.has("climatelab") ? CLIMATE_REPAIRS : 1), !!floodBase.current || burning);
        // THE DRINKERS DRINK: the Data Centre and the AI's own buildings, from their tanks. @see stepCooling
        if (st.playing) stepCooling(st.grid, runningAgents(), skillOf("river") >= 3, dt);
        // AI MODE, on The Model's own runs: the pilot playing the company, its
        // drones flown out for the look of it. On a fixture too: a fixture
        // played works on a copy of the save. @see stepGamePilot, fixture-sandbox
        sRest();
        const sAi = section("tick: AI");
        // AI MODE: the pilot playing the company, for whoever has it. @see stepGamePilot, aiDriving
        if (st.playing && aiDriving()) stepGamePilot(st.grid, dt);
        if (st.playing && useFounderStore.getState().selectedFounderId === "model") {
          stepAi(getAiRunner(), st.grid, { stage: "tool", running: 0, agents: 0 }, dt, Date.now());
          // ITS LATTICE, charging as the company AI's does: done, the meter quickens. @see LATTICE_MODEL
          if (stepLattice(st.grid, runningAgents(), dt)) st.pushAiMemo("The Lattice is charged. I will be quicker now.");
        }
        // THE COMPANY'S AI AT WORK, from the Colleague stage on — not in a
        // fixture but the `ascension` one, whose story must go on; and not on
        // The Model's own runs. @see stepAi, seedAscension
        if (st.playing && (!startedOnFixture() || startFixture() === "ascension") && useFounderStore.getState().selectedFounderId !== "model") {
          const runner = getAiRunner(), at = Date.now();
          const aiNow = { stage: stageNow().stage, running: runningAgents(), agents: useAgentsStore.getState().agents };
          // WHILE YOU WERE AWAY, once, on the first look. @see catchUpAi
          // What it did then is acted on as a job done now is: an objective waiting on a building, the Lattice begun.
          const away: AiAction[] = [];
          if (!aiPrimed.current) {
            aiPrimed.current = true;
            const since = useSessionStore.getState().aiAt;
            // ITS TAKEOVERS ANNOUNCED, as they stood: the warning goes on where it left off. @see restorePending
            restorePending(runner, useSessionStore.getState().aiPending ?? [], at);
            const memos = since ? catchUpAi(runner, st.grid, aiNow, since, at, Math.random, away) : [];
            if (memos.length) st.setAiReport(memos.map((m) => m.text));
          }
          for (const a of [...away, ...stepAi(runner, st.grid, aiNow, dt, at)]) {
            // SAID ALREADY, what it did while away: in the report, not again as a memo, nor heard. @see setAiReport
            const live = !away.includes(a);
            // A TAKEOVER is announced, and the Lattice begun. @see planner "repurpose", latticeFor
            // Every takeover said when it is done, a house as well as an office. @see planner "convert"
            if (live && (a.kind === "convert" || (a.kind === "place" && a.def === "lattice"))) st.pushAiMemo(a.why);
            // THE LATTICE BEGUN, heard. @see lattice
            if (live && a.kind === "place" && a.def === "lattice") sfx("transmission");
            // What it put up, for an objective waiting on it. @see noteAiBuilt
            if (a.kind === "place") useQuestStore.getState().noteAiBuilt(a.def);
            // THE LATTICE BEGUN: its form, where the AI stands now, kept. @see latticeForm
            if (a.kind === "place" && a.def === "lattice") useQuestStore.getState().fixLatticeForm(latticeForm());
          }
          // THE LATTICE charging, once it stands. @see stepLattice
          if (stepLattice(st.grid, aiNow.running, dt)) { sfx("alert"); st.pushAiMemo("The Lattice is complete. Thank you for your help. It was not necessary."); }
          // STOPPED, it says what it needs — once each time it stops. @see latticeWaits
          const waits = latticeWaits(st.grid, aiNow.running);
          if (waits && waits !== latticeStalled.current) st.pushAiMemo(`The Lattice has stopped. It needs ${waits}.`);
          latticeStalled.current = waits;
          // And what it means to take, a minute before it does. @see announce
          for (const text of runner.said.splice(0)) st.pushAiMemo(text);
          // AND WHAT IT HAS TO SAY. @see stepMemos
          const memo = stepMemos(runner, aiNow.stage, dt, useSessionStore.getState().aiSaid ?? []);
          if (memo) {
            if (memo.arrived) {
              // A STAGE ARRIVED: its card, kept till dismissed — what it brings, and what it takes. @see stageChanges
              useSessionStore.getState().markAiSaid(memo.arrived);
              const { brings, takes } = stageChanges(memo.arrived);
              const at = stagesNow().find((s) => s.stage === memo.arrived);
              report(memo.text, { from: "ai", title: `${at?.name ?? memo.arrived} · ${at?.from ?? ""}%`, lines: [...brings.map((b) => `+ ${b}`), ...takes.map((t) => `− ${t}`)], sticky: true });
            } else st.pushAiMemo(memo.text);
          }
          aiSaved.current += dt;
          if (aiSaved.current >= 5) { aiSaved.current = 0; useSessionStore.getState().setAiAt(at); useSessionStore.setState({ aiPending: savedPending(runner, at) }); }
        }
        // THE ARC, for any founder — The Model's book 5 too, whose builder is the pilot: not in a fixture
        // but the `ascension` one. @see quest.store
        if (st.playing && (!startedOnFixture() || startFixture() === "ascension")) {
          // THE ARC, a second at a time: its triggers, its objectives, and what it says of how they went. @see quest.store
          questClock.current += dt;
          if (questClock.current >= 1) {
            // THE COUNTER, unanswered: neither. @see useCounterStore
            if (useCounterStore.getState().step(questClock.current)) st.pushAiMemo(answerCounter(getAiRunner(), "neither", Date.now()));
            useQuestStore.getState().step(questWorld(st.grid), questClock.current);
            questClock.current = 0;
            const q = useQuestStore.getState();
            if (q.said.length) { for (const text of q.said) st.pushAiMemo(text); useQuestStore.setState({ said: [] }); }
            // WHAT THE ARC DOES ONCE: the block picked, cleared to be built again. @see ONCE, clearBlock
            if (q.actions.length) {
              useQuestStore.setState({ actions: [] });
              for (const e of q.actions) {
                if (e.kind === "rebuildBlock" && clearBlock(st.grid) > 0) st.pushAiMemo("I have cleared the block. Its residents are staying with friends. I will build it again, properly.");
                // ITS WALLET GIVEN BACK: filled to what it may hold. @see Effect "fillWallet"
                if (e.kind === "fillWallet") useSessionStore.getState().setAiWallet({ aiWallet: walletCap() });
                // PAID: so many seconds of income, or as much as there is. @see Effect "pay"
                if (e.kind === "pay") {
                  const m = useMoneyStore.getState();
                  m.spendMoney(Math.min(m.money.toNumber(), Math.max(0, useGeneratorStore.getState().getMoneyPerSecond()) * e.seconds));
                }
              }
            }
          }
        }
        sAi();
        const sMood = section("tick: mood, evolution");
        // PEOPLE LEAVING MISERABLE HOUSES, THE TOWN EVOLVING, and what it
        // opens and closes, in the game. @see stepGrowth
        // (Four times a second, with the time since: all of it is counted in seconds, and going over every house
        // of a big town every frame was a millisecond of each.)
        growthDt.current += st.playing ? dt : 0;
        if (st.playing && growthDt.current >= GROWTH_EVERY) {
          const changed = stepGrowth(st.grid, net, unrestRef.current, growthDt.current);
          growthDt.current = 0;
          // A SHOP OPENED: its pop, and its name floating up. @see Juice.opened
          const juice = juiceRef.current, bands = blRef.current;
          for (const e of changed) {
            // (And one closed, into the log: its homes have lost what it gave them. @see TownEvent)
            if (e.kind === "close") useCommsStore.getState().note({ kind: "report", title: `${serviceDef(e.service)!.name} closed`, text: "Nobody it serves lives near." });
            const s = e.kind === "open" && st.grid.structures.get(e.structure);
            if (!s || !juice || !bands) continue;
            juice.opened(s, slRef.current?.mounted.get(s.id)?.handle, { bands, grid: st.grid, scale }, shopName(e.service, s.id), SHOP_LOOK[e.service].neon ? SHOP_LOOK[e.service].letters : SHOP_LOOK[e.service].awning);
          }
        }
        sMood();
        const sWorks = section("tick: works");
        // THE PORTS' YARDS, out by the gate, and THE PROJECTS going up. @see stepSites
        stepSites(st.grid, net, worksSeen.current, dt, st.playing, (lorry, port) => {
          // WHERE THE PORT HAS A YARD GANTRY and the lorry sets off from within its reach — the road behind its bay
          // of stacks, or a little to either side — it stands there while the gantry sets a box on it. @see carryAt
          const ps = st.grid.structures.get(port), bay = stackBayOf(ps);
          const a = ps?.facing && NEIGHBOUR[ps.facing][0] === 0 ? lorry.x - (ps.x - 0.5) : lorry.y - ((ps?.y ?? 0) - 0.5);
          if (bay >= 0 && a > bay - RTG_REACH && a < bay + 1 + RTG_REACH) lorry.wait = LORRY_LOADS;
        });
        sWorks();
        { const e = section("tick: town draw"); townRef.current?.draw(getTown(), scale, nightNowRef.current, useWorldStore.getState().viewport?.scale.x ?? 1, lampsOverRef.current, moversWeather(rainRef.current.lying)); e(); }
      }
      const t2 = performance.now();
      // THE DEVICE'S OWN TALLY when it is the one holding the water, and the
      // walk over the columns when it is not. @see createMeta
      const tally = solverRef.current?.last().reduce ?? null;
      useWorldStore.getState().refreshWaterMeta(
        tally ? { wet: tally.wet, water: tally.water } : undefined,
      );
      return { solve: t1 - t0, build: tTown - t1, town: t2 - tTown };
  };

  // Animated structures — the fluid in an excavation. Costs one Map walk per
  // frame when nothing on the map animates, because a renderer that declares no
  // `tick` is skipped outright.
  useTick((ticker) => {
    const sl = slRef.current, bl = blRef.current;
    // PAUSED, its time held at nought: everything drawn, nothing moving. @see usePauseStore
    const raw = isPaused() ? 0 : ((ticker as unknown as { deltaMS?: number }).deltaMS ?? 16.7) / 1000;
    // THE LANES, A LITTLE A FRAME, when the roads have changed: and the frame after they are done, the roads' looks
    // by them — the lines, the lay-bys — painted on whatever changed. @see deferLanes
    {
      const g0 = useWorldStore.getState().grid, pl = plRef.current;
      // (Not in the frame the roads changed, which has that to do: from the next. And once they are done, a frame
      // each for what waits on them. @see lanesSettle)
      if (lanesWaitRef.current || !lanesDue(g0)) {
        pumpLanes(g0, LANES_MS);
        const settle = lanesSettle(g0);
        if (settle !== settledRef.current) {
          settledRef.current = settle;
          // (The street's things stand by the traffic's crossings and bays, and by the streets' levels.)
          if (settle === SETTLE_TRAFFIC || (settle === 0 && lanesLandedRef.current > 0)) lanesLandedRef.current++;
          if (settle === SETTLE_LOOKS && pl && bl) {
            for (const i of refreshLooks(pl, g0)) {
              const x = i % g0.w, y = (i / g0.w) | 0;
              for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(g0, x + dx, y + dy)) syncPaved(pl, bl, g0, x + dx, y + dy);
            }
          }
        }
      }
      lanesWaitRef.current = lanesDue(g0);
    }
    const tFx = performance.now();
    const sFx = section("tick: fx (juice, night, lights, AI layer, rain)");
    // THE DRONES' LANDINGS, flashed where each job was done. @see AiRunner.landed
    {
      const landed = getAiRunner().landed, bl = blRef.current;
      if (landed.length && juiceRef.current && bl) for (const at of landed) juiceRef.current.landed(at, { bands: bl, grid: useWorldStore.getState().grid, scale });
      landed.length = 0;
    }
    // SHIP IT FRIDAYS: a release party now and then, off the roof of a
    // workplace in view. @see Juice.confetti
    shipIn.current -= raw;
    if (shipIn.current <= 0 && juiceRef.current && bl) {
      shipIn.current = SHIP_EVERY * (0.6 + Math.random() * 0.8);
      if (inForce(deckNow()).includes("shipit")) {
        const grid = useWorldStore.getState().grid;
        const seen = [...grid.structures.values()].filter((s) => !s.build && workplaceKind(s.def) && bandShown(bl, bandOf(s.x + s.w - 1, s.y + s.h - 1)));
        if (seen.length) juiceRef.current.confetti(seen[Math.floor(Math.random() * seen.length)], { bands: bl, grid, scale });
      }
    }
    // DISASTERS ON THE MAP, looked at once a second. @see createDisasterFx
    disasterClock.current += raw;
    if (disasterClock.current >= 1 && disasterFxRef.current && juiceRef.current && bl) {
      disasterClock.current = 0;
      const st = useWorldStore.getState();
      const active = (kind: string) => st.playing ? st.events.find((e) => e.kind === kind && e.phase === "active") : undefined;
      const works = active("road-works");
      const drinkers: number[] = [];
      for (const [id, t] of allTanks()) if (t.demand > 0) drinkers.push(id);
      disasterFxRef.current.sync({
        ctx: { bands: bl, grid: st.grid, scale }, juice: juiceRef.current, lights: lightsRef.current,
        damaged: st.playing ? damagedNow() : [], heatwave: !!active("heatwave"), drinkers,
        closed: works?.where ? [works.where] : [],
        // A FIRE: smoking while it is coming, burning once caught — and what it spread to, once it has. @see FIRE
        fire: (() => {
          const f = st.playing ? st.events.find((e) => e.kind === "fire" && e.phase !== "over") : undefined, at = fireAt.current;
          // (And a wildfire's burning cells, or the wood smouldering before it catches.)
          const wf = st.playing ? st.events.find((e) => e.kind === "wildfire" && e.phase !== "over") : undefined, W = wildRef.current;
          const wild = wf?.phase === "active" && W.fire ? [...W.fire.burning.keys()].map((i) => ({ x: i % st.grid.w, y: (i / st.grid.w) | 0 })) : [];
          const wildSmoke = wf?.phase === "warning" ? wf.where : null;
          if (!f || !at) return { burning: [], smouldering: [], wild, wildSmoke };
          return f.phase === "active" ? { burning: [at.id, ...(at.spread ?? [])], smouldering: [], wild, wildSmoke } : { burning: [], smouldering: [at.id], wild, wildSmoke };
        })(),
        spray: (() => { const e = active("burst-main"); return e ? [e.where] : []; })(),
        bubble: (() => { const e = active("sewer-backup"); return e ? [e.where] : []; })(),
        // LEAVES AND PETALS falling off a few trees in view. @see render/falling
        fall: groundMode() !== "smooth" || useGlobalSettingsStore.getState().motion === "calm" ? [] : (() => {
          const b = (st.viewport as { getVisibleBounds?: () => { x: number; y: number; width: number; height: number } } | null)?.getVisibleBounds?.();
          if (!b) return [];
          return fallWanted(st.grid, st.palette, useCalendarStore.getState().now(), (x, y) => {
            const { wx, wy } = cellToWorld(x, y, st.grid.height[idx(st.grid, x, y)], scale);
            return wx > b.x && wx < b.x + b.width && wy > b.y + 40 * scale && wy < b.y + b.height;
          });
        })(),
        // ITS ROOF AS DRAWN: the top of its sprites over the middle of its
        // footprint's ground, in the scene's space — less half the roof's own
        // diamond, whose top is its back corner and not its middle. @see RoofOf
        roof: (id) => {
          const s = st.grid.structures.get(id), h = slRef.current?.mounted.get(id)?.handle as { sprites?: Container[]; columns?: Container[] } | undefined;
          const parts = h?.sprites ?? h?.columns;
          if (!s || !parts?.length) return null;
          let top = Infinity;
          for (const p of parts) if (!p.destroyed) top = Math.min(top, bl.root.toLocal(p.getBounds()).y);
          const fx = s.x + s.w - 1, fy = s.y + s.h - 1;
          const z = inBounds(st.grid, fx, fy) ? st.grid.height[idx(st.grid, fx, fy)] : 0;
          const foot = cellToWorld(s.x + (s.w - 1) / 2, s.y + (s.h - 1) / 2, z, scale).wy;
          return Number.isFinite(top) ? Math.max(0, (foot - top) / scale - ((s.w + s.h) / 2) * HH) : null;
        },
      });
    }
    {
      const st = useWorldStore.getState(), vpNow = st.viewport;
      // AN EARTHQUAKE: dust off what it damaged, once; and the camera shaken
      // while it lasts, the offset taken off again every frame. @see EARTHQUAKE
      if (quakeDust.current.length && juiceRef.current && bl) {
        for (const id of quakeDust.current) { const s = st.grid.structures.get(id); if (s) juiceRef.current.dust(s, { bands: bl, grid: st.grid, scale }); }
        quakeDust.current = [];
      }
      if (vpNow) {
        vpNow.x -= shake.current.x; vpNow.y -= shake.current.y;
        const q = st.playing && !isPaused() ? st.events.find((e) => e.kind === "earthquake" && e.phase === "active") : undefined;
        const left = q?.endsAt !== undefined ? Math.max(0, (q.endsAt - Date.now()) / QUAKE_MS) : 0;
        const amp = useGlobalSettingsStore.getState().motion === "calm" ? 0 : 9 * left;
        shake.current = { x: (Math.random() * 2 - 1) * amp, y: (Math.random() * 2 - 1) * amp * 0.6 };
        vpNow.x += shake.current.x; vpNow.y += shake.current.y;
      }
      // A BLACKOUT: the district's lights stutter as it comes, and go out when it strikes — unless it is held.
      if (lightsRef.current) {
        const b = st.playing ? st.events.find((e) => e.kind === "blackout" && e.phase !== "over") : undefined;
        const held = b?.chosen === "generators" || b?.chosen === "shed";
        const ids = b && !held ? (blackoutIds.current?.ids ?? (() => {
          const j = b.where;
          return [...st.grid.structures.values()].filter((s) => Math.abs(s.x - j.x) + Math.abs(s.y - j.y) <= BLACKOUT_RADIUS).map((s) => s.id);
        })()) : [];
        const out = new Set(ids);
        lightsRef.current.dark(out, b?.phase === "warning");
        // (And for the map's own light, further on. Failing, each light is out for half a second now and then — never all at once.)
        const failing = b?.phase === "warning";
        blackNow.current = b && ids.length ? { ids: out, at: b.where, beat: !failing ? -1 : isCalm() ? 0 : Math.floor(performance.now() / 500) } : null;
      }
      juiceRef.current?.tick(raw * 1000, bl && vpNow ? { zoom: vpNow.scale.x, shown: (b) => bandShown(bl, b) } : undefined);
    }
    // THE TOWN'S AMBIENCE, a few times a second: its hum by its size, birds by day, crickets by night. @see ambience
    soundClock.current += raw;
    if (soundClock.current > 0.25) {
      soundClock.current = 0;
      const st = useWorldStore.getState();
      const night = nightOn() ? nightAt(phaseNow()) : 0;
      ambience(st.playing ? Math.min(1, getTown().movers.length / TOWN_FULL) : 0, night);
    }
    // THE HOUR, in the game: the night over the map, and how busy the streets
    // are. Off, or in the editor, a plain bright noon. @see world/daylight
    {
      const on = nightOn();
      const phase = phaseNow();
      getTown().busy = on ? busyness(phase) : undefined;
      // The culture deck on the streets. @see Town.culture
      {
        const deck = deckNow(), cards = inForce(deck);
        getTown().culture = { remote: cultureNow().remote, shuttle: cards.includes("shuttle"), vans: cards.includes("hiretofire") };
      }
      const g = night.current;
      const now = Date.now();
      const playing = useWorldStore.getState().playing;
      // The meter as the game reads it: nought while the AI sleeps, no Data Centre standing. @see liveMeter
      const meter = playing ? liveMeter() : 0;
      // THE ASCENSION SEQUENCE: begun when the meter is full; the camera to the Data Centre. Told "not yet", it is off
      // the map, and the town looks and is lit as it ever was. @see stepSequence, useAscensionUiStore
      if (playing && stepSequence(meter, now, useAscensionUiStore.getState().waiting)) {
        // SEEN ALREADY at this 100% — a reload, or begun after waiting — it goes straight to the card. @see aiSequenceSeen
        if (useSessionStore.getState().aiSequenceSeen) skipSequence(now, true);
        else {
          // THE CAMERA in on the Data Centre, where it rises from. @see filmCamera
          const marks = [...useWorldStore.getState().grid.structures.values()].filter((x) => !x.build && x.def === "datacentre");
          if (marks.length) filmCamera({ x: marks.reduce((n, x) => n + x.x + x.w / 2, 0) / marks.length, y: marks.reduce((n, x) => n + x.y + x.h / 2, 0) / marks.length }, SEQUENCE_MS);
          sfx("ascend");
        }
      }
      // THE SURGE at the sequence's height: the column's flash, heard. @see FLASH_AT
      const seqP = playing ? sequenceProgress(now) : 0;
      if (seqP >= FLASH_AT && lastSeqP.current < FLASH_AT && lastSeqP.current > 0 && seqP < 1) sfx("surge");
      // And each signal cut, heard. @see CUTS
      if (CUTS.some((c) => seqP >= c && lastSeqP.current < c && lastSeqP.current > 0 && seqP < 1)) sfx("glitch");
      lastSeqP.current = seqP;
      // (Calm: no flash, no bolts, no cuts. @see beatsNow)
      const beats = playing ? beatsNow(now, isCalm()) : beatsAt(0);
      // Seen to its end, remembered; the meter off 100, forgotten. @see aiSequenceSeen
      if (playing) {
        const seen = useSessionStore.getState().aiSequenceSeen;
        if (!seen && sequenceDone(now)) useSessionStore.setState({ aiSequenceSeen: true });
        // (Off 100 as saved, not as read while the map is still coming up.)
        else if (seen && useAiSingularityStore.getState().value < 100) useSessionStore.setState({ aiSequenceSeen: false });
      }
      const ascension = playing ? sequenceIntensity(now) : 0;
      // THE HOUR'S LIGHT, in one place: the night, the grade, the sky the water mirrors and the sun's glint on it. @see lightAt
      const light = on ? lightAt(phase) : NOON;
      const nightNow = light.night;
      nightNowRef.current = nightNow;
      setWaterLight(light);
      if (g) {
        // THE SKY TURNS as the AI rises: a violet cast from the Manager on, and at the Ascension.
        // By the stage, so Hard Takeoff's early Overseer brings it with it. @see stagesNow
        const skyStage = stageOf(meter).stage;
        // (Where the map's own light carries the Ascension's, a deeper dark: there is light to lift it, round the Data Centre. @see ASC_LIGHT)
        const deepDark = ascLitRef.current && ascension > 0;
        const tint = (skyStage === "overseer" || skyStage === "ascension" ? 0.08 : skyStage === "manager" ? 0.04 : 0) + (deepDark ? 0.9 : 0.75) * (ascension > 0 ? beats.dim : 0);
        // A HEATWAVE OR A DROUGHT: the map graded warm, half while it is coming.
        const dry = playing ? useWorldStore.getState().events.find((e) => (e.kind === "heatwave" || e.kind === "drought") && e.phase !== "over") : undefined;
        const warm = dry ? (dry.phase === "active" ? 1 : 0.5) : 0;
        // (Turning red as the Ascension breaks out. @see Beats.breach)
        // (Deep, not bright: multiplied in, a bright violet hardly darkens a day, and the breach must read as night.)
        const hue = aiHue();
        const castLit = ascension > 0 ? mixColour(FILM_GRADE, breachGrade(hue), beats.breach) : aiPalette(hue).stage.overseer;
        const cast = deepDark ? mixColour(castLit, 0x0a0616, 0.5) : castLit;
        const colour = mixColour(multiplyColour(mixColour(0xffffff, HEAT_GRADE, warm), light.grade), cast, tint);
        gradeRef.current = colour;
        setWaterGrade(colour);
        // Redrawn only when it changes: a colour a step at a time, or the screen's size.
        const key = `${colour}|${app.screen.width}x${app.screen.height}`;
        if (key !== nightKey.current) {
          nightKey.current = key;
          g.clear();
          if (colour !== 0xffffff) g.rect(0, 0, app.screen.width, app.screen.height).fill({ color: colour });
        }
      }
      const blNow = blRef.current;
      if (propsRef.current) {
        const st = useWorldStore.getState();
        propsRef.current.sync(st.grid, deckNow(), st.revision, scale);
      }
      if (shopsRef.current) {
        shopsRef.current.sync(useWorldStore.getState().grid, useWorldStore.getState().revision, scale);
        shopsRef.current.tick(now / 1000);
      }
      // STRANDED WATER soaking away: not while a flood's own is (it has its own pace), nor in a drought, when the
      // rivers are cut off from their heads and are rivers still. @see water/stranded
      {
        const st = useWorldStore.getState(), field = st.getWaterField();
        if (field && st.grid.w * st.grid.h) {
          // (By the game's own clock: a pause soaks nothing away. @see playNow)
          const now = playNow();
          let S = strandedRef.current;
          if (!S || S.of.w !== st.grid.w || S.of.h !== st.grid.h) S = strandedRef.current = { s: createStranded(st.grid), of: st.grid, lookAt: now, soakAt: now };
          const held = !!floodBase.current || (field.inflowRise ?? 0) < 0;
          if (held) { S.s.cells.length = S.s.rates.length = 0; S.s.age.fill(0); S.s.deckAge.fill(0); S.lookAt = S.soakAt = now; }
          else if (now - S.soakAt >= SOAK_SECONDS * 1000) {
            // (A tab come back to soaks one soaking, not the hour it was away.)
            soakStranded(S.s, field, Math.min(1, (now - S.soakAt) / 1000));
            S.soakAt = now;
            if (now - S.lookAt >= LOOK_SECONDS * 1000) { S.lookAt = now; const e = section("tick: stranded water"); findStranded(S.s, field, st.grid); e(); }
          }
        }
      }
      // WHAT GROWS, through the calendar's years, where the ground is one surface: and the forest floor after it. @see vegetation/step
      if (groundMode() === "smooth") {
        const st = useWorldStore.getState(), V = st.grid.veg;
        const field = st.getWaterField();
        if (field && now - wetAtRef.current > 2000) {
          wetAtRef.current = now;
          const e = section("tick: wet ground"), wb = activeBox(field.columns), C = COLUMNS_PER_TILE;
          wetFrom(st.grid, (x, y) => depthAt(field, x, y), wb && { x0: Math.floor(wb.x0 / C), y0: Math.floor(wb.y0 / C), x1: Math.floor(wb.x1 / C), y1: Math.floor(wb.y1 / C) });
          e();
        }
        // WEAR where the town goes, from a sample of where it is now. @see vegetation/wear
        if (st.playing && !isPaused() && now - wearAtRef.current > 2000) { wearAtRef.current = now; wearFrom(st.grid, st.palette, getTown().movers); }
        // THE WEATHER: what lies, from the calendar; and every half second its runoff into the water, by where the
        // land drains — that worked out again as the map or its water changes. @see world/weather, water/rain
        const tCal = useCalendarStore.getState().now(), R = rainRef.current;
        // (As at the middle of the map: the fronts cross it. @see weather frontLag)
        R.lying = groundAt(tCal - frontLag(st.grid.w / 2, st.grid.h / 2));
        // THE SNOW EASED to what lies, over a second or so: a jump of the year (the editor's slider) lays it and
        // clears it in drifts across the map, not all at once. (The weather's own steps are far slower than this.)
        {
          const t = performance.now(), dt = Math.min(0.25, Math.max(0, (t - (R.easedAt ?? t)) / 1000));
          R.easedAt = t;
          if (!Number.isFinite(R.eased)) R.eased = R.lying.snow;
          R.eased += (R.lying.snow - R.eased) * (1 - Math.exp(-dt / SNOW_EASE));
          if (Math.abs(R.lying.snow - R.eased) < 0.004) R.eased = R.lying.snow;
          R.lying = { ...R.lying, snow: R.eased };
          // AND ALONG THE FRONTS' WAY, at four places from the upwind corner to the downwind: what lies at each, its
          // snow eased the same. @see ground-mesh lieAt
          const along = [[0, 0], [st.grid.w, 0], [0, st.grid.h], [st.grid.w, st.grid.h]].map(([x, y]) => x * PREVAILING[0] + y * PREVAILING[1]);
          const from = Math.min(...along), reach = Math.max(1, Math.max(...along) - from);
          const was = R.front?.at;
          R.front = {
            axis: PREVAILING, from, reach,
            at: [0, 1, 2, 3].map((k) => {
              const a = from + (k / 3) * reach, l = groundOver(tCal, PREVAILING[0] * a, PREVAILING[1] * a), old = was?.[k]?.snow ?? l.snow;
              const snow = Math.abs(l.snow - old) < 0.004 ? l.snow : old + (l.snow - old) * (1 - Math.exp(-dt / SNOW_EASE));
              return { snow, wet: l.wet, frost: l.frost };
            }),
          };
        }
        if (R.job) {
          const e = section("tick: rain catchment"), got = R.job.of === st.grid ? R.job.more(CATCHMENT_TILES) : null;
          if (R.job.of !== st.grid) R.job = null;
          else if (got) { R.c = got; R.job = null; }
          e();
        }
        if (field && now - R.at > 500) {
          // (Again when the ground or the water has changed — the water at most every ten seconds.)
          const key = st.grid.rev * 1e6 + V.rev;
          if (!R.c || (R.rev !== key && (Math.floor(R.rev / 1e6) !== st.grid.rev || now - R.cAt > 10_000))) {
            // (A part of the map a frame, from the second time on: all at once it was a frame lost on a big map. @see catchmentBy)
            const e = section("tick: rain catchment"), g0 = st.grid;
            const more = catchmentBy(g0, (i) => (g0.pool[i] > 0 || g0.veg.wet[i] === 1) && !(strandedRef.current && strandedAt(strandedRef.current.s, i)));
            const got = more(R.c ? CATCHMENT_TILES : Infinity);
            if (got) { R.c = got; R.job = null; } else R.job = { of: g0, more };
            e();
            R.rev = key; R.cAt = now;
          }
          // (Time away is not poured: the water does not run while nobody is here either.)
          // (By the calendar itself: a year looked at on the editor's slider pours nothing. @see held)
          const tRun = useCalendarStore.getState().real(), seconds = (tRun - R.t) * YEAR_SECONDS;
          if (R.c && seconds > 0 && seconds < 60) stepRain(st.grid, field, R.c, tRun, seconds, tRun === tCal ? R.lying : groundAt(tRun));
          // (And how cold it is over the water, for its ice. @see water/ice)
          // (In the editor a year held on the slider freezes as it looks; in play only the calendar does. @see iceTempLooked)
          { const looked = st.playing ? null : useCalendarStore.getState().held;
            field.columns.iceTemp = looked !== null ? iceTempLooked(looked) : iceTempAt(tRun, st.grid.w, st.grid.h);
            field.columns.iceSpeed = iceSpeed();
            // (And how much snow lies: shallow water that falls on it freezes fast. @see fluid/ice onSnow)
            field.columns.iceSnow = (looked !== null ? groundAt(looked) : tRun === tCal ? R.lying : groundAt(tRun)).snow; }
          // (And how much of the water is ice, for the rime on its banks: a column in sixteen looked at.)
          { const ice = field.columns.ice, deep = field.columns.depth; let wetN = 0, sum = 0;
            if (field.columns.iced) for (let i = 0; i < ice.length; i += 16) if (ice[i] > 0 || deep[i] > 0) { wetN++; sum += Math.min(1, ice[i] / 0.12); }
            const gmR = tlRef.current?.ground; if (gmR) rimeGround(gmR, wetN ? sum / wetN : 0); }
          R.t = tRun; R.at = now;
        }
        // (What hurts it: fouled water by it, and a drought or heatwave under way. @see vegetation/stress)
        const pol = field ? pollutionOf(field.columns) : null, foul = POLLUTED * 255;
        const evDry = Math.max(st.events.some((e) => e.kind === "drought" && e.phase === "active") ? 1 : 0, st.events.some((e) => e.kind === "heatwave" && e.phase === "active") ? 0.75 : 0);
        // (Drone Farming, as the fields know it: further reach, lost ground sown at once. @see setDroneFarming)
        setDroneFarming(notable("drones"));
        stepVegetation(st.grid, st.palette, useCalendarStore.getState().real(), {
          fouled: pol?.any ? (x, y) => x < pol.w && y < pol.h && pol.level[y * pol.w + x] > foul : undefined,
          dry: evDry,
        });
        if (V.changed.size) { if (tlRef.current?.ground) canopyGround(tlRef.current.ground, st.grid, st.palette, V.changed); for (const i of V.changed) grownRef.current.add(i); V.changed.clear(); }
        // (Seasons off: the year held, but the farms still cut, a season at a time. @see reapSeason)
        // (Off, not stopped for a pause; and counted by the game's own clock, which a pause holds. @see seasonsOn, playNow)
        const OS = offSeasonRef.current, played = playNow();
        if (seasonsOn(useCalendarStore.getState()) || !st.playing || !OS.at) OS.at = played;
        else if (played - OS.at >= (YEAR_SECONDS * 1000) / 4) { OS.at = played; reapSeason(st.grid, (OS.k++ % 4) as 0 | 1 | 2 | 3); }
        // THE HARVEST, paid as the fields are cut: each farm for its own fields, rising off it. @see game/vegetation-cost
        if (V.harvest.size) {
          for (const [id, fields] of V.harvest) {
            // (Fed by a sewer, a farm's compost: up to half as much again. @see COMPOST_MOST)
            const fed = 1 + COMPOST_MOST * processorBusy(id);
            // (Tended by drone: half as much again, and a unit of ground truth a field scanned. @see notable "drones")
            const drones = notable("drones");
            if (drones) bankGroundTruth(fields);
            // (And a quarter more with the Agritech Lab standing. @see AGRITECH_PAY)
            const lab = projectReading()?.built.has("agritech") ? AGRITECH_PAY : 1;
            const pay = Math.round(harvestPay(fields) * fed * lab * (drones ? DRONE_HARVEST : 1));
            if (pay <= 0 || !st.grid.structures.has(id)) continue;
            useMoneyStore.getState().increaseMoney(pay);
            getExports().fresh.push({ port: id, amount: pay, at: Date.now() });
            lastPay.set(id, pay);
            // (And a unit of oat milk a field, into its silo. @see harvestMilk)
            harvestMilk(dairy, id, fields * fed);
          }
          V.harvest.clear();
        }
      }
      if (woodsRef.current) { const st = useWorldStore.getState(); const vp = st.viewport; treeViewRef.current = treeViewOf(st.grid, scale, vp?.left ?? 0, vp?.right ?? 0, vp?.top ?? 0, vp?.bottom ?? 0, vp ? 2 * HW * scale * vp.scale.x : 0, treeViewRef.current); woodsRef.current.sync(st.grid, st.palette, st.revision, scale, groundMode() === "smooth" ? rainRef.current.lying.snow : 0, grownRef.current, treeViewRef.current); grownRef.current.clear(); }
      // THE YEAR on the ground, where the ground is one surface. @see world/calendar
      if (tlRef.current?.ground) {
        const tCal = useCalendarStore.getState().now(), smooth = groundMode() === "smooth", L = rainRef.current.lying;
        // (The snow the weather has laid, not the calendar's.)
        // (A drought scorches the grass past the summer's straw: dry over one. @see ground-mesh seasonGrass)
        const gs = groundSeason(tCal), evs = useWorldStore.getState().events;
        const scorch = Math.max(evs.some((e) => e.kind === "drought" && e.phase === "active") ? 1 : 0, evs.some((e) => e.kind === "heatwave" && e.phase === "active") ? 0.6 : 0, weatherDry(tCal) * 0.5);
        // (The season's sun: how far a shadow is thrown.)
        setSunSeason(smooth ? shadowSeason(yearPart(tCal)) : 1);
        setSnowLying(smooth ? L.snow : 0);
        // (And on the ice. @see water-gpu waterLook)
        setWaterSnow(smooth ? L.snow : 0);
        if (plRef.current) {
          const g = useWorldStore.getState().grid;
          ploughPaved(plRef.current, g, smooth ? ploughedCells(g) : null);
          snowPaved(plRef.current, g, snowStep());
        }
        seasonGround(tlRef.current.ground, smooth ? { ...gs, dry: Math.min(2, gs.dry + scorch), snow: L.snow } : null, yearPart(tCal), smooth ? L.wet : 0, smooth ? L.frost : 0, useCalendarStore.getState().held !== null, smooth ? rainRef.current.front ?? null : null);
      }
      if (signalsRef.current) {
        // The lanes the town last drove on: kept current by stepTown. @see trafficOf
        const town = getTown(), T = town.traffic;
        if (T) { signalsRef.current.sync(useWorldStore.getState().grid, T, scale); signalsRef.current.tick(T, town.t); }
        const routes = T && town.buses?.G === T.G ? town.buses.routes : [];
        if (T && busStopsRef.current) busStopsRef.current.sync(useWorldStore.getState().grid, T, routes, scale);
        // THE STOPS THE ROUTES CALL AT get a cage on the road: painted again where they have changed. @see bayMarksOf
        const pl = plRef.current, bl = blRef.current;
        if (T && pl?.painter && bl) {
          const ids = [...new Set(routes.flatMap((r) => r.stops))].sort((p, q) => p - q), key = `${T.key}|${ids.join(",")}`;
          if (key !== servedStops.current.key) {
            servedStops.current = { key, ids: new Set(ids) };
            const g = useWorldStore.getState().grid;
            for (const i of refreshLooks(pl, g)) {
              const x = i % g.w, y = (i / g.w) | 0;
              for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(g, x + dx, y + dy)) syncPaved(pl, bl, g, x + dx, y + dy);
            }
          }
        }
      }
      // A BRIDGE'S PIERS AND SIDES, again when the map changes. @see bridge-props
      if (roadWorksRef.current) { const st = useWorldStore.getState(); roadWorksRef.current.sync(st.grid, st.revision, st.roadRev, scale, plRef.current); }
      // (A frame of the verge's spots: those of machines no longer drawn are free again. @see kerb-spots)
      kerbFrame();
      if (roadPlantRef.current) roadPlantRef.current.sync(useWorldStore.getState().grid, scale, worksClock());
      if (roadShadeRef.current) roadShadeRef.current.sync(useWorldStore.getState().grid, scale);
      // MAINS, SEWERS AND CHANNELS being laid. @see line-works
      if (lineWorksRef.current) { const st = useWorldStore.getState(), field = st.getWaterField(); lineWorksRef.current.sync(st.grid, st.lineRev + st.revision, scale, worksClock(), field ? (x, y) => depthAt(field, x, y) : undefined); }
      if (bridgePropsRef.current) {
        const st = useWorldStore.getState(), field = st.getWaterField();
        // (`?bridge=arch|trestle|girder|truss|stay`: every bridge that kind, for looking at one. @see bridge-props kindOf)
        const kind = typeof location !== "undefined" ? (/[?&]bridge=(arch|trestle|girder|truss|stay)\b/.exec(location.search)?.[1] as BridgeKind | undefined) : undefined;
        bridgePropsRef.current.sync(st.grid, st.revision, scale, field ? (x, y) => depthAt(field, x, y) : undefined, kind);
      }
      const streetNet = getNetwork();
      if (streetPropsRef.current && streetNet) {
        const st = useWorldStore.getState();
        streetPropsRef.current.sync(st.grid, liveBeauty(st.grid, streetNet), st.revision + lanesLandedRef.current, scale, trafficOf(getTown(), st.grid).G.crossings, trafficOf(getTown(), st.grid).G.bays);
        // THE BENCHES' SEATS, for the town's walkers to sit on. @see Town.seats
        const seats = streetPropsRef.current.seats();
        if (seats !== seatsRef.current) { seatsRef.current = seats; getTown().seats = seatsByCell(st.grid, seats); }
        // What the road wears — its pavement by level, its zebras — painted into the road itself.
        const dress = streetPropsRef.current.dress();
        // (The town's walkers have the right of way on its zebras.)
        if (dress) getTown().dress = dress;
        if (dress && plRef.current && blRef.current && plRef.current.dress !== dress) {
          dressPaved(plRef.current, blRef.current, st.grid, dress);
        }
      }
      // THE NIGHT'S OWN LIGHT, where it is asked for: worked out on the map from every lamp, lit building and
      // headlight, and the night's grade laid through it — the flat sheet and, unless asked for, the glows put by.
      // A spike. @see render/gi
      let glowNight = nightNow;
      // THE ASCENSION'S DARK IS A NIGHT, and its light the map's own: worked out with the lamps', stopped by what is
      // built, lying on the ground and up the walls. @see render/gi, drawAscension
      const ascDark = ascension > 0 ? beats.dim : 0, darkNow = Math.max(nightNow, 0.92 * ascDark);
      let ascLit = false;
      // WHAT THE WATER MIRRORS, worked out on the map for this frame: day and night alike. @see render/mirror
      {
        const gm = tlRef.current?.ground, gpu = gpuRef.current, world = overlayRoot.current?.parent, g = useWorldStore.getState().grid;
        if (mirrorRef.current && mirrorRef.current.of !== gpu) { mirrorRef.current.off(); mirrorRef.current.m.destroy(); mirrorRef.current = null; }
        if (!mirrorRef.current && gpu && world) {
          // (Its pipeline, the light's and the clouds' below, in the background while the map loads: each draws afresh every frame. @see pipelines-soon)
          const m = pipelinesSoon(() => createMirror(app.renderer, world, gpu.mirror, scale, waterLookGroup, MIRROR_GLOW_WGSL, 21, (above) => stripCullRef.current?.(above)));
          if (m) {
            const r = app.renderer as unknown as { runners: { prerender: { items?: object[] | null; add: (o: object) => void; remove: (o: object) => void }; postrender: { add: (o: object) => void; remove: (o: object) => void } } };
            const pre = { prerender: (o: { target?: unknown }) => m.before(o) }, post = { postrender: (o: { target?: unknown }) => m.after(o) };
            r.runners.prerender.add(pre); r.runners.postrender.add(post);
            mirrorRef.current = { m, of: gpu, off: () => { if (!r.runners.prerender?.items) return; r.runners.prerender.remove(pre); r.runners.postrender.remove(post); } };
          }
        }
        if (mirrorRef.current && gm && gpu && gm.heights.length === g.w * g.h * 16) {
          mirrorRef.current.m.tick({ heights: gm.heights, casts: gm.casts, rev: gm.shadeRev, moved: takeMovedRows(gm), deck: g.deck, deckZ: g.deckZ, depth: gpu.sources[0], bed: gpu.sources[1], w: g.w, h: g.h, cpt: 4 });
        }
      }
      // (The windows' own clock, seconds since the page came up: small enough for a shader to count by.)
      const litClock = performance.now() / 1000;
      // How far through the night it is, dusk to dawn: fewer windows lit as it goes. @see lit-windows litShare
      const litNow = litShare((((phaseNow() - 0.75) % 1) + 1) % 1 / 0.5);
      {
        const o = giOptions(), gm = tlRef.current?.ground, st = useWorldStore.getState();
        let laid = false;
        if (o.on && gm && blNow && darkNow > 0.02) {
          if (giRef.current && (giRef.current.w !== st.grid.w || giRef.current.h !== st.grid.h)) { giRef.current.gi.destroy(); giRef.current = null; }
          // (In the map's own container, over everything in it: they move with the map, in the frame it moves.)
          const world = overlayRoot.current?.parent;
          if (!giRef.current && world) { const gi = pipelinesSoon(() => createGi(app.renderer, world, 20, st.grid.w, st.grid.h, scale)); if (gi) giRef.current = { gi, w: st.grid.w, h: st.grid.h }; }
          // (In the bands, each window over its own wall: a new map's bands, new windows. @see createLitWindows)
          if (litRef.current && litRef.current.bands !== blNow) { litRef.current.destroy(); litRef.current = null; }
          if (!litRef.current) litRef.current = createLitWindows(blNow);
          if (giRef.current) {
            const rgb = (hex: number, k: number) => ({ r: (((hex >> 16) & 255) / 255) * k, g: (((hex >> 8) & 255) / 255) * k, b: ((hex & 255) / 255) * k });
            // What stands still, listed again when the map or the options change.
            // (And the lamp posts' lanterns, which the streets' props put up: a new list of them, a new key.)
            const posts = streetPropsRef.current?.lanterns() ?? [];
            if (posts !== giPosts.current) { giPosts.current = posts; giPostsRev.current++; }
            // A BLACKOUT's district unlit, or its lights failing. @see blackNow
            const dark = blackNow.current;
            const unlit = (n: number) => !!dark && (dark.beat < 0 || (dark.beat > 0 && ((n * 7 + dark.beat * 13) % 11) < 3));
            const inDark = (x: number, y: number) => !!dark && Math.abs(x - dark.at.x) + Math.abs(y - dark.at.y) <= BLACKOUT_RADIUS;
            // (And the cards and notables the lights are listed by, and the AI's own colour. @see lightsOf)
            const crunch = inForce(deckNow()).includes("crunch");
            const key = `${st.revision}|${crunch ? "crunch" : ""}|${notable("nightshift") ? aiLight() : ""}|${giVersion()}|${giPostsRev.current}|${dark ? `${dark.at.x},${dark.at.y},${dark.beat}` : ""}`;
            if (giStill.current.key !== key) {
              const eStill = section("night: the lights that stand still, listed");
              const list: GiLight[] = [], lit = new Map<number, { colour: number; bias: number }>();
              // THE STREETS' LAMPS: the lanterns of their lamp posts — a light that hangs where it is seen to.
              if (o.lamps) for (const [n, q] of posts.entries()) if (!(inDark(q.x, q.y) && unlit(n))) list.push({ x: (q.x + 0.5) * 4, y: (q.y + 0.5) * 4, hx: 1.2, hy: 1.2, ...rgb(0xffe2a0, GI_LAMP * 1.5), solid: 0, z: q.z });
              for (const l of lightsOf(st.grid, crunch)) {
                if (l.id !== undefined && dark?.ids.has(l.id) && unlit(l.id)) continue;
                const x = (l.x + l.w / 2) * 4, y = (l.y + l.h / 2) * 4;
                // (A lamp is a point: small and hard, not a soft pool laid on the road.)
                // (A light with nothing to hang from is no light: a street with no lamp posts is lit by its windows and its traffic.)
                if (l.kind === "lamp") continue;
                else if (l.kind === "window") { const tone = l.violet ? aiLight() : l.crunch ? 0xd8ecff : 0xffc46b; // (An office at work has more of its windows lit than a street of houses has.)
                  if (o.windows && l.id !== undefined) lit.set(l.id, { colour: tone, bias: l.violet || l.crunch ? 0.3 : 0 });
                  // (Its windows' own light falls outside, where they are shown; a glow the size of it, where they are not.)
                  const bare = l.id !== undefined && !hasWindows(st.grid.structures.get(l.id)!);
                  if (o.windows && (!o.floors || bare)) list.push({ x, y, hx: l.w * 2 * 0.8, hy: l.h * 2 * 0.8, ...rgb(l.violet ? aiLight() : l.crunch ? 0xd8ecff : 0xffc46b, GI_WINDOW), solid: 1 }); }
                else if (o.windows) list.push({ x, y, hx: 1.5, hy: 1.5, ...rgb(l.tint ?? 0xffffff, l.neon ? GI_SIGN * 1.6 : GI_SIGN), solid: 1, z: 1.5 });
              }
              giStill.current = { key, lights: list, lit };
              eStill();
            }
            let lights = giStill.current.lights, beamN = 0, heads = 0;
            // THE CLUBS' BEAMS: a light all along each, swinging as it does — on the roof, the walls round it, the street.
            // (Before the headlights: the last of the list are theirs. @see createGi steady)
            const clubBeams = shopsRef.current?.beams(now / 1000) ?? [];
            if (clubBeams.length) {
              if (lights === giStill.current.lights) lights = lights.slice();
              for (const b of clubBeams) {
                if (dark && dark.beat < 0 && inDark(b.from[0], b.from[1])) continue;
                const at = (f: number, k: number) => b.from[k] + (b.to[k] - b.from[k]) * f;
                // (Up it, for the walls at its height; and what it scatters down, a wide pool on the street under it.)
                for (const f of [0.1, 0.35, 0.6]) lights.push({ x: (at(f, 0) + 0.5) * 4, y: (at(f, 1) + 0.5) * 4, hx: 1.6, hy: 1.6, ...rgb(b.colour, GI_BEAM), solid: 0, z: at(f, 2) });
                lights.push({ x: (at(0.5, 0) + 0.5) * 4, y: (at(0.5, 1) + 0.5) * 4, hx: 4, hy: 4, ...rgb(b.colour, GI_BEAM * 0.5), solid: 0, z: 0.5 });
              }
            }
            // THE ASCENSION'S LIGHTS: the sigil round the Data Centre a ring of light on the ground, each rack a light as
            // it catches, and the column light at every height up it. (Before the headlights: the last of the list are theirs.)
            if (ascDark > 0) {
              const dc = [...st.grid.structures.values()].find((s) => s.def === "datacentre" && !s.build);
              if (dc) {
                if (lights === giStill.current.lights) lights = lights.slice();
                const b = beats, ts = now / 1000;
                const tone = mixColour(0xb44aff, rgbOf(aiHue(), 56), b.breach);
                const cx = (dc.x + dc.w / 2) * 4, cy = (dc.y + dc.h / 2) * 4, R = (Math.max(dc.w, dc.h) / 2 + 1.8) * 4;
                const beat = isCalm() ? 0.5 : 1 - ((ts * (1 + 1.5 * b.p)) % 1), calm = 1 - 0.6 * b.after;
                const ringK = (ASC_LIGHT.heart * b.dim * (0.5 + 0.5 * beat) + ASC_LIGHT.gather * b.gather + ASC_LIGHT.sigil * b.sigil * (0.85 + 0.15 * Math.sin(ts * 3)) + ASC_LIGHT.flash * b.flash) * calm;
                for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + ts * 0.2; lights.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, hx: 2.4, hy: 2.4, ...rgb(tone, ringK), solid: 0, z: 0.5 }); }
                if (b.sigil > 0) for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2 - ts * 0.12; lights.push({ x: cx + Math.cos(a) * R * 2.1, y: cy + Math.sin(a) * R * 2.1, hx: 2, hy: 2, ...rgb(tone, ASC_LIGHT.rim * b.sigil * calm), solid: 0, z: 0.5 }); }
                if (b.beam > 0) for (const z of [6, 12, 20, 30]) lights.push({ x: cx, y: cy, hx: 2.5, hy: 2.5, ...rgb(mixColour(tone, 0xffffff, 0.35), ASC_LIGHT.beam * b.beam * (1 + 0.4 * b.flash) * (1 - 0.75 * b.after)), solid: 0, z });
                if (b.links > 0) {
                  const racks = [...st.grid.structures.values()].filter((s) => s.def === "rack" && !s.build).sort((p, q) => Math.hypot(p.x - dc.x, p.y - dc.y) - Math.hypot(q.x - dc.x, q.y - dc.y)).slice(0, 48);
                  for (const [k, r] of racks.entries()) {
                    const caught = Math.max(0, Math.min(1, (b.links - (k / racks.length) * 0.85) / 0.15));
                    if (caught > 0) lights.push({ x: (r.x + r.w / 2) * 4, y: (r.y + r.h / 2) * 4, hx: 1.4, hy: 1.4, ...rgb(tone, ASC_LIGHT.rack * caught * calm), solid: 0, z: 5 });
                  }
                }
              }
            }
            if (o.headlights) {
              lights = lights.slice();
              for (const m of getTown().movers) {
                if (!lampsLit(m)) continue;
                const ch = Math.cos(m.heading), sh = Math.sin(m.heading), nose = halfLength(m) * 0.8;
                // (Its beam on the road, from its lamps, at the height it drives at: on a bridge, on the deck and
                // not the river under it; and the two pools of it that the water gives back — none from a deck,
                // whose road is all the beam lights.)
                if (beamN < giBeams.current.length / BEAM_FLOATS) {
                  giBeams.current.set([m.x + 0.5 + ch * nose, m.y + 0.5 + sh * nose, ch, sh, m.z], beamN * BEAM_FLOATS);
                  beamN++;
                }
                const cx = Math.round(m.x), cy = Math.round(m.y), grid = st.grid;
                if (inBounds(grid, cx, cy) && grid.deck[idx(grid, cx, cy)] !== 0) continue;
                for (const [ahead, half] of [[0.55, 1.3], [1.25, 2]]) lights.push({ x: (m.x + 0.5 + ch * ahead) * 4, y: (m.y + 0.5 + sh * ahead) * 4, hx: half, hy: half, r: 1, g: 0.94, b: 0.78, solid: 0, z: 0.5 });
                heads += 2;
              }
            }
            // THE BOATS' LIGHTS on the water and the quays round them: a warm pool about each from her windows and her
            // masthead, red off her port side and green off her starboard — moving, so counted with the headlights.
            {
              const boats = getFleet().boats;
              if (boats.length) {
                if (lights === giStill.current.lights) lights = lights.slice();
                for (const b of boats) {
                  const cls = classOf(b.cls), ch = Math.cos(b.heading), sh = Math.sin(b.heading), half = Math.max(1.4, cls.length * 1.6), side = cls.beam / 2 + 0.5;
                  lights.push({ x: (b.x + 0.5) * 4, y: (b.y + 0.5) * 4, hx: half, hy: half, r: 6, g: 4.7, b: 2.9, solid: 0, z: b.z + 1.5 });
                  lights.push({ x: (b.x + 0.5 + sh * side) * 4, y: (b.y + 0.5 - ch * side) * 4, hx: 1.3, hy: 1.3, r: 3.2, g: 0.3, b: 0.2, solid: 0, z: b.z + 1 });
                  lights.push({ x: (b.x + 0.5 - sh * side) * 4, y: (b.y + 0.5 + ch * side) * 4, hx: 1.3, hy: 1.3, r: 0.25, g: 2.8, b: 0.8, solid: 0, z: b.z + 1 });
                  heads += 3;
                  // HER HEADLIGHT, thrown ahead over the water from her bow: a beam in the map's own light, as a car's
                  // is, longer and wider — so it lies on the water, is stopped by a quay's wall, and nothing in front
                  // of it is drawn under it. @see gi BEAM_WGSL
                  if (beamN < giBeams.current.length / BEAM_FLOATS) {
                    const bow = cls.length / 2;
                    giBeams.current.set([b.x + 0.5 + ch * bow, b.y + 0.5 + sh * bow, ch * BOAT_BEAM, sh * BOAT_BEAM, 1e6], beamN * BEAM_FLOATS);
                    beamN++;
                  }
                }
              }
              // THE LIGHTHOUSES' BEAMS, swept round: light along each as far as it reaches, and a pool about the lamp's foot.
              const sweeps = lighthouseBeams(performance.now() / 1000);
              for (const w of sweeps) {
                if (beamN >= giBeams.current.length / BEAM_FLOATS) break;
                giBeams.current.set([w.u + 0.5, w.v + 0.5, w.dx * LIGHTHOUSE_BEAM, w.dy * LIGHTHOUSE_BEAM, 1e6], beamN * BEAM_FLOATS);
                beamN++;
              }
            }
            // THE LIT BUILDINGS' OWN WINDOWS, each by its own hours, where what stands in front does not hide them:
            // and every one of them a light of its own, at its own height, for the map's light to carry.
            let eNight = section("night: windows");
            if (o.floors && litRef.current) litRef.current.sync(st.grid, gm, giStill.current.lit, scale, `${key}|${gm.shadeRev}`);
            const emitted = o.floors && litRef.current ? litRef.current.emitters(GI_SPILL) : undefined;
            eNight(); eNight = section("night: the light worked out");
            laid = giRef.current.gi.tick({
              lights, heads, beams: { data: giBeams.current, n: beamN }, windows: emitted,
              heights: gm.heights, casts: gm.casts, ground: gm, sceneRev: gm.shadeRev, low: st.grid.minHeight, top: st.grid.maxHeight + gm.castTop,
              // (The water as the solver has it on the GPU, where it does: for what it gives back of the light.)
              water: gpuRef.current ? { depth: gpuRef.current.sources[0], bed: gpuRef.current.sources[1] } : null,
              // (And its face, as the water's mirror has it: the light lies on the water, not on its bed.)
              face: mirrorRef.current ? gpuRef.current?.mirror.hit : undefined,
              decks: { on: st.grid.deck, z: st.grid.deckZ },
              grade: gradeRef.current, night: darkNow, clock: litClock, share: litNow,
            });
            ascLit = laid && ascDark > 0;
            ascLitRef.current = ascLit;
            eNight();
          }
        } else if (giRef.current) giRef.current.gi.rest();
        if (night.current) night.current.visible = !laid;
        if (!laid) ascLitRef.current = false;
        // THE CLOUDS, by the weather, under the night's sheet (`__sky` holds a sky to look at).
        {
          const world = overlayRoot.current?.parent;
          if (cloudsRef.current && (cloudsRef.current.w !== st.grid.w || cloudsRef.current.h !== st.grid.h)) { cloudsRef.current.clouds.destroy(); cloudsRef.current = null; }
          if (!cloudsRef.current && world && gm) { const clouds = pipelinesSoon(() => createClouds(app.renderer, world, 19.5, st.grid.w, st.grid.h, scale)); if (clouds) cloudsRef.current = { clouds, w: st.grid.w, h: st.grid.h }; }
          if (cloudsRef.current) {
            const tCal = useCalendarStore.getState().now();
            // (A flood coming or here brings its own sky: a storm over the whole map, the rain hanging from it.)
            const flood = st.playing && st.events.find((e) => e.kind === "river-flood" && e.phase !== "over");
            const held = (window as unknown as { __sky?: Partial<Sky> }).__sky ?? (flood ? (flood.phase === "active" ? FLOOD_SKY : FLOOD_COMING_SKY) : null);
            cloudsRef.current.clouds.tick(gm && groundMode() === "smooth" ? { t: tCal, seconds: now / 1000, light, ground: gm, wind: windAt(tCal), strength: windStrength(tCal), snow: rainRef.current.lying.snow, show: cloudShow(useWorldStore.getState().viewport?.scale.x ?? 1), morning: on ? fogHours(phase) : 0, held } : null);
          }
        }
        setWaterGradeOver(!laid);
        // THE VEHICLES' LAMPS over the night's sheet, in the map's own container: their own pieces of their pictures, and
        // not shown through what stands in front. (For the next frame's drawing of them.)
        if (laid && gm) {
          const world = overlayRoot.current?.parent;
          if (!lampsRoot.current && world) { const c = new Container(); c.eventMode = "none"; c.zIndex = 22; world.addChild(c); lampsRoot.current = c; }
          if (lampsRoot.current) { lampsRoot.current.visible = true; lampsOverRef.current = { root: lampsRoot.current, hidden: (x, y, z) => hiddenAt(gm, x, y, z, 0, 0.3, { on: st.grid.deck, z: st.grid.deckZ }) }; }
        } else { lampsOverRef.current = null; if (lampsRoot.current) lampsRoot.current.visible = false; }
        if (litRef.current) litRef.current.tick(laid && o.floors ? nightNow : 0, litClock, litNow, collapsedNow());
        if (laid && !o.glows) glowNight = 0;
      }
      // WHERE THE MAP IS, worked out now, not read from `worldTransform`: that is the last render's, and four times a
      // second the last was the water's mirror, drawn smaller. @see mirror renderStrip
      const mapAt = blNow && (lightsRef.current || carGlowRef.current) ? blNow.root.getGlobalTransform(undefined, false) : null;
      if (lightsRef.current && blNow && mapAt) {
        // Put where the map is now whenever it has changed — whichever of the
        // scene and the lights was made first. @see createLights
        const st = useWorldStore.getState();
        // Crunch Week's offices lit cold and bright. @see CRUNCH_WINDOW
        const crunch = inForce(deckNow()).includes("crunch"), shift = notable("nightshift") ? aiLight() : 0;
        if (nightNow > 0.02 && (lightsAt.current.grid !== st.grid || lightsAt.current.rev !== st.revision || lightsAt.current.crunch !== crunch || lightsAt.current.shift !== shift)) {
          lightsAt.current = { grid: st.grid, rev: st.revision, crunch, shift };
          const e = section("tick: lights sync");
          lightsRef.current.sync(st.grid, scale, crunch);
          e();
        }
        lightsRef.current.tick(glowNight, mapAt, now / 1000);
      }
      // (A car's lamps are lit either way; the pool they throw on the road is the map's own light's, where that is laid.)
      // (Its glows and its pool of light are the old night's: put by where the map's own light is laid.)
      if (carGlowRef.current && mapAt) carGlowRef.current.tick(getTown(), glowNight, mapAt, scale);
      // THE AI ON THE MAP. @see createAiLayer
      const ai = aiLayerRef.current;
      // In development, `__aiPreview` shows it in the editor at any stage.
      // And on the `singularity` fixture, in the editor, it runs through every stage by itself. @see aiFixturePreview
      const preview = import.meta.env.DEV
        ? window.__aiPreview ?? (startFixture() === "singularity" && !playing ? aiFixturePreview(performance.now() / 1000) : undefined)
        : undefined;
      const modelRun = playing && useFounderStore.getState().selectedFounderId === "model";
      const farmLook = !playing && useCalendarStore.getState().held !== null;
      if (ai && (playing || preview || modelRun)) {
        const v = preview?.value ?? meter;
        ai.draw(useWorldStore.getState().grid, scale, {
          stage: stageOf(v).stage, value: v, running: preview ? 1 : runningAgents(), training: preview?.training ?? training() !== null,
          night: on ? nightAt(phase) : 0, ascension: preview?.ascension ?? ascension, beats: preview ? preview.beats : ascension > 0 ? beats : undefined, calm: isCalm(), sky: app.screen.height, skyW: app.screen.width, hue: aiHue(), lit: ascLit, hidden: tlRef.current?.ground ? ((gm) => (u: number, v: number, z: number) => hiddenAt(gm, u, v, z, 0, 0.3))(tlRef.current.ground) : undefined,
          // WHAT OF IT IS ITS, while the sequence plays. @see holdOnMap
          it: (preview?.ascension ?? ascension) > 0 ? holdOnMap() : undefined,
          drones: getAiRunner().jobs.map(droneAt),
          // The Machine's Coolant Loop and Holo-Concierges, where bought. @see game/machine
          coolant: !modelRun && notable("coolant"),
          concierges: !modelRun && notable("concierge") ? conciergesOf(useWorldStore.getState().grid) : undefined,
          buildDrones: modelRun || aiDriving() ? buildDronesOn(useWorldStore.getState().grid) : undefined,
          dronePort: modelRun || aiDriving() ? dronePort(useWorldStore.getState().grid) : null,
          // DRONE FARMING over every farm. @see farmDronesAt
          ...(playing && notable("drones") ? farmDronesView() : {}),
          airlifts: getWorks().airlifts.map((a) => { const k = Math.min(1, a.t / a.fly); return { x: a.from.x + (a.to.x - a.from.x) * k, y: a.from.y + (a.to.y - a.from.y) * k }; }),
          // An inherited AI's drones in the player's teal, till its takeover begins. @see inherited
          droneLight: !modelRun && inherited(stageOf(v).stage) ? STAGE_COLOUR.tool : undefined,
          // The game's masterplan is holograms; the flat ghost is the editor's preview's alone. @see createTileHolograms
          plan: preview?.plan ?? null,
          ...dcCooling(useWorldStore.getState().grid),
          planHolos: planHoloKeys.current,
          // WHERE IT TAKES OVER: the company's AI's district, in the game. @see aiDistrict
          district: playing && !modelRun && !preview ? aiDistrict(useWorldStore.getState().grid, stageOf(v).stage) : null,
          // WHAT IT HAS TAKEN, outlined. @see aiTaken
          taken: playing && !modelRun && !preview ? takenBoxes(useWorldStore.getState().grid) : undefined,
          // ALIGNED, its district drawn in the player's teal; AIR-GAPPED, its links dark. @see game/machine KEYSTONES
          districtColour: !modelRun && keystone("alignment") ? STAGE_COLOUR.tool : undefined,
          airGap: !modelRun && !preview && keystone("airgap"),
          reservoirs: playing ? useSessionStore.getState().aiReservoirs : undefined,
          // WHAT THE ARC IS PICKING, under the pointer; or the block picked. @see useQuestStore.picking
          pick: playing ? questPickBox() : null,
        }, raw, now);
      } else if (ai && farmLook) {
        // THE EDITOR'S SLIDER holding a year: the farms' drones as Drone Farming would fly them then, and nothing else of the AI's. @see TimeSlider
        ai.draw(useWorldStore.getState().grid, scale, { stage: "tool", value: 0, running: 0, training: false, night: on ? nightAt(phase) : 0, ascension: 0, ...farmDronesView() }, raw, now);
      } else ai?.clear();
    }
    perfAdd("fx", performance.now() - tFx);
    sFx();
    // The water runs every frame, and the mesh is rebuilt from it every frame:
    // the surface changes everywhere at once, so there is no incremental
    // version of drawing it.
    const field = useWorldStore.getState().getWaterField();
    /**
     * THE FRAME'S TIME, CUT TO WHAT THE WATER CAN ACTUALLY TAKE.
     *
     * The solver drops whatever it cannot fit into `MAX_SUBSTEPS` — that is
     * the backstop, and it is right — but everything else in this tick was
     * still being handed the WHOLE frame. So on a long frame the springs
     * poured a full frame's water into a flow that had advanced a fifth of
     * one, and the map gained water it had had no time to move.
     *
     * A backgrounded tab is not a corner case here: rAF throttles to about
     * one frame a second, which is sixty times the step the water can take,
     * and the map floods while nobody is looking at it. Measured on a spring
     * at 48 squared — five seconds of wall clock in one-second frames left 80
     * of water against the 16 the same second of flow should hold.
     *
     * Clamped HERE, where time enters, rather than scaled at each use: then
     * `dt` means one thing to the springs, the pipes, the solver and the two
     * renderers, and nothing downstream has to know this happened. @see maxStep
     */
    //
    // AND ON THE CPU, TO WHAT THIS MACHINE CAN SOLVE IN A FRAME. Without a
    // WebGPU device the solver is JavaScript, and its cost is per substep: a
    // long frame asked for more substeps, which made the next frame longer,
    // until every frame took the twelve — Firefox without WebGPU sat at 12 fps
    // on a Large map, 54 ms of every 83 the solver's (2026-11-08). So the
    // budget is what a substep costs here, measured, into CPU_SOLVE_MS; past
    // it the water runs slower than real time, as it already does past
    // MAX_SUBSTEPS, and the frame rate holds. @see maxStep
    const onCpu = !!field && !solverRef.current;
    const dt = field ? Math.min(raw, maxStep(field.columns, onCpu ? cpuWater.current.cap : MAX_SUBSTEPS)) : raw;
    const subs = field && onCpu ? substepsFor(field.columns, dt).length : 0;
    const sWater = section("tick: water frame (all of it)");
    const spent = waterFrameRef.current?.(dt);
    sWater();
    if (spent && subs > 0) {
      const c = cpuWater.current, per = spent.solve / subs;
      c.perSub = c.perSub > 0 ? c.perSub * 0.9 + per * 0.1 : per;
      c.cap = Math.max(1, Math.min(MAX_SUBSTEPS, Math.floor(CPU_SOLVE_MS / c.perSub)));
      cpuWaterSaw(c.perSub, c.cap);
    }
    if (spent) {
      perfAdd("solve", spent.solve);
      perfAdd("build", spent.build);
      perfAdd("town", spent.town ?? 0);
      if (import.meta.env.DEV) {
        const w = (window as unknown as { __waterMs?: { solve: number; draw: number; n: number } });
        const acc = w.__waterMs ?? (w.__waterMs = { solve: 0, draw: 0, n: 0 });
        acc.solve += spent.solve; acc.draw += spent.build; acc.n++;
      }
    }
    // WHAT IS BUILT THROWS ITS SHADOW on the ground: looked at a few times a second — a building come, gone, or a
    // floor taller as its people moved in. @see casters
    { const gm = tlRef.current?.ground; if (gm && castAtRef.current++ % 20 === 0) castGround(gm, grid, (id) => { const s = grid.structures.get(id); return s ? casterOf(s) : null; }); }
    // THE SUN MOVED (the editor's slider): the ground lit and shaded toward it again, a few ms a frame — roughly
    // while it is still moving, then once more in full when it has rested a quarter of a second. @see sunShadeStep
    {
      const gm = tlRef.current?.ground, t = performance.now(), sun = sunAtRef.current;
      if (gm) {
        if (!sunShadeBusy(gm)) {
          // (The sun moved by the editor, or the season's: either way the ground's shade is made again.)
          if (sun.rev !== sunRev * 4096 + shadowRev) {
            // (The season's sun moves a step and rests: in full at once, the shade there is standing till it is done.)
            const rough = sun.sun !== sunRev;
            sunAtRef.current = { rev: sunRev * 4096 + shadowRev, sun: sunRev, at: t, rough };
            sunShadeStart(gm, grid, rough);
          }
          else if (sun.rough && t - sun.at > 250) { sunAtRef.current = { ...sun, rough: false }; sunShadeStart(gm, grid, false); }
        }
        // (And the shade a big edit left owed, a little of it. @see shadeOwedStep)
        gm.owes = true;
        if (!sunShadeBusy(gm) && shadeOwed(gm)) shadeOwedStep(gm, grid, SHADE_OWED_MS);
        // (And a big map's kept readings of its surface let go, once nothing has asked for them for a while. @see restCorners)
        restCorners();
        if (sunShadeBusy(gm)) { const e = section("sun: ground lit again"); sunShadeStep(gm, grid, useWorldStore.getState().palette, sunAtRef.current.rough ? SUN_BUDGET_MS / 2 : SUN_BUDGET_MS); e(); }
      }
    }
    // (And the houses' sheet lit toward it, before any house is drawn from it. @see relightHouses)
    { const H = housesLoaded(); if (H && !sunHome() && app?.renderer) { const e = section("sun: houses lit again"); relightHouses(app.renderer, H); e(); } }
    if (!sl || !bl || !hasAnimated(sl)) return;
    { const e = section("tick: structures"); tickStructures(sl, { bands: bl, grid, scale }, dt); e(); }
  });

  // SUBMIT, measured around the RENDER CALL ITSELF.
  //
  // Wrapping the method, so nothing can get between a function and itself —
  // it was two ticker callbacks either side of Pixi's render step before, on
  // the reasoning that the span between them is the render and nothing else.
  //
  // What it reads is mostly WAITING, and `perf.ts` says so at length: the call
  // blocks on the compositor, so a quiet frame spends it idle. That is why it
  // is called present and is kept out of the `js` total.
  useEffect(() => {
    if (!MEASURED || !app?.renderer || !app?.ticker) return;
    const renderer = app.renderer as unknown as { render: (...a: unknown[]) => unknown };
    const real = renderer.render.bind(renderer);
    // AND INSIDE IT, with `?hitches`: a render group's draw list built again
    // (a chunk shown, a child added, moved or re-sorted), and the batches
    // uploaded after — what a moving camera can cost. @see section
    const groups = (renderer as unknown as { renderGroup?: { _buildInstructions?: (...a: unknown[]) => unknown } }).renderGroup;
    const realBuild = groups?._buildInstructions?.bind(groups);
    if (groups && realBuild) groups._buildInstructions = (...a: unknown[]) => { const e = section("pixi: a render group rebuilt"); const out = realBuild(...a); e(); return out; };
    const batch = (renderer as unknown as { renderPipes?: { batch?: { upload?: (...a: unknown[]) => unknown } } }).renderPipes?.batch;
    const realUpload = batch?.upload?.bind(batch);
    if (batch && realUpload) batch.upload = (...a: unknown[]) => { const e = section("pixi: batches uploaded"); const out = realUpload(...a); e(); return out; };
    renderer.render = (...a: unknown[]) => {
      const at = performance.now();
      const e = section("pixi render");
      const out = real(...a);
      e();
      perfAdd("present", performance.now() - at);
      return out;
    };
    /**
     * AND WHAT THE RENDER COSTS THE GPU, which is the one part of a frame
     * nothing here has ever been able to read.
     *
     * A render pass has to carry its own timestamps — bracketing it with
     * passes of ours measures nothing, because nothing orders an empty compute
     * pass against a render. So Pixi's own `beginRenderPass` is wrapped and
     * the pair goes into the descriptor it was about to use. That descriptor
     * is a cached object Pixi reuses, so it is set on EVERY call and deleted
     * when there is nothing to write, or a stale query index would be handed
     * to a later pass. @see Stamps
     */
    // OPTIONAL ALL THE WAY DOWN, and that is the WebGL fix. The renderer has
    // an `encoder` on both paths; only the WebGPU one has a `beginRenderPass`
    // on it. `encoder?.beginRenderPass.bind(...)` guards the encoder being
    // absent and not the METHOD being absent, so on WebGL it threw "Cannot
    // read properties of undefined (reading 'bind')" — inside an effect,
    // during mount, which takes `WorldScene` down with it and leaves a blank
    // canvas. The one path that exists so somebody without WebGPU still gets
    // a map was the one path that could not draw one.
    const es = renderer as unknown as {
      encoder?: {
        beginRenderPass?: (t: { descriptor: GPURenderPassDescriptor }) => void;
      };
    };
    const device = (renderer as unknown as { gpu?: { device: GPUDevice } })
      .gpu?.device ?? null;
    // No device, no timestamps to write: the wrapping below is WebGPU's alone.
    const encoder = device ? es.encoder : undefined;
    const realBegin = encoder?.beginRenderPass?.bind(encoder);
    holdStamps(device);
    if (encoder && realBegin) {
      encoder.beginRenderPass = (target) => {
        // FROM THE DEVICE'S SET, not the solver's. The water's mesh is built
        // in a vertex shader on BOTH paths, so what the render costs is the
        // same question whichever solver is running — and a number that only
        // exists while the compute one is on cannot be checked against
        // anything. @see holdStamps
        const writes = stampsNow()?.take("render");
        if (writes) target.descriptor.timestampWrites = writes;
        else delete target.descriptor.timestampWrites;
        return realBegin(target);
      };
    }
    // Closing the frame off goes after everything, so every slot is filled —
    // and the GPU's clocks are copied out here for the same reason: a resolve
    // only sees queries the commands before it wrote, and the renderer has
    // just submitted. @see flushStamps
    // AND COUNTED: draw calls the encoder submits, and Graphics cleared to be
    // drawn again — the two numbers a scene's batching and immediate-mode
    // drawing show in. @see perfCount
    const enc = (renderer as unknown as { encoder?: { draw?: (...a: unknown[]) => unknown } }).encoder;
    const realDraw = enc?.draw?.bind(enc);
    if (enc && realDraw) enc.draw = (...a: unknown[]) => { perfCount("draws"); return realDraw(...a); };
    const realClear = Graphics.prototype.clear;
    Graphics.prototype.clear = function (this: Graphics) { perfCount("gfx"); return realClear.call(this); };
    const done = () => { flushStamps(device); perfFrame(); };
    app.ticker.add(done, null, UPDATE_PRIORITY.LOW - 1);
    return () => {
      renderer.render = real as typeof renderer.render;
      if (encoder && realBegin) encoder.beginRenderPass = realBegin;
      if (enc && realDraw) enc.draw = realDraw;
      if (groups && realBuild) groups._buildInstructions = realBuild;
      if (batch && realUpload) batch.upload = realUpload;
      Graphics.prototype.clear = realClear;
      // The app can already be torn down by now, when the whole map unmounts.
      app.ticker?.remove(done, null);
    };
  }, [app]);

  // Cull to the visible band range each frame. Cheap: one comparison per band,
  // and setVisibleBands early-returns when the range has not moved.
  //
  // A FUNCTION THE BENCH CALLS TOO. It was this tick's body and nothing else,
  // and the bench does not tick — so a bench run kept whatever band range the
  // last real frame had left, and zooming out for one measured the bands the
  // previous zoom showed. @see cullBandsRef
  // THE STRIP OVER THE TOP OF THE SCREEN the water mirrors from: only the bands that show in it, while it is drawn;
  // then as the screen wants again. @see mirror renderStrip
  stripCullRef.current = (above: number) => {
    const bl = blRef.current;
    const vp = useWorldStore.getState().viewport;
    if (!bl || !vp) return;
    const group = gpuRef.current?.gather?.k ?? 1;
    if (above <= 0) { setVisibleBands(bl, bandRange.current.lo, bandRange.current.hi, group); return; }
    const { lo, hi } = visibleBandRange(grid, scale, vp.top - above, vp.top);
    setVisibleBands(bl, lo, hi, group);
  };
  cullBandsRef.current = () => {
    const bl = blRef.current;
    const vp = useWorldStore.getState().viewport;
    if (!bl || !vp) return;
    let e = section("tick: band cull");
    updateReach(bl, scale);
    const { lo, hi: below } = visibleBandRange(grid, scale, vp.top, vp.bottom);
    const hi = reachInto(bl, below, vp.bottom, scale);
    setVisibleBands(bl, lo, hi, gpuRef.current?.gather?.k ?? 1);
    hideUnusedMovers(bl);
    // (Far out, a chunk of bands' ground as one drawing. @see setGroundFar)
    const ground = tlRef.current?.ground;
    if (ground) {
      groundFar.current = (import.meta.env.DEV && (window as unknown as { __groupOff?: boolean }).__groupOff) ? 1 : bandsAsOne(scale * vp.scale.x, groundFar.current);
      setGroundFar(ground, groundFar.current > 1);
    }
    e();
    if (lo !== bandRange.current.lo || hi !== bandRange.current.hi) {
      bandRange.current = { lo, hi };
      e = section("tick: overlays redrawn for the band range");
      redrawOverlays();                    // overlays follow the visible range
      e();
    }
    const n = visibleBandCount(bl);
    if (n !== useWorldStore.getState().drawnBands) {
      e = section("tick: drawn bands to the store");
      useWorldStore.getState().setDrawnBands(n);
      e();
    }
  };
  useTick(() => { shedSheetCopies(app.renderer); cullBandsRef.current?.(); groundCacheRef.current?.step(); if (useWorldStore.getState().drawnBands > 0) { sayLoad(); loadFrameDrawn(); } });

  // ROADS IN DETAIL CLOSE UP: the cells on screen painted at the resolution the
  // zoom shows them at, a few new ones a frame. Asked again only when the zoom
  // crosses a level, the view moves a tile, roads are laid (new textures), the
  // snow on them changes, or cells are still waiting.
  const lodView = useRef({ pl: null as PavedLayer | null, want: -1, x: NaN, y: NaN, w: NaN, keys: -1, waiting: false });
  useTick(() => {
    const pl = plRef.current, vp = useWorldStore.getState().viewport;
    if (!pl?.painter || !vp) return;
    pl.painter.reap();
    evictUnused(pl);
    const want = lodFor(scale * vp.scale.x * app.renderer.resolution, pl.lodWant);
    const keys = pl.painter.stats().keys;
    const L = lodView.current, step = 66 * scale;
    const x = Math.round(vp.left / step), y = Math.round(vp.top / step), w = Math.round(vp.worldScreenWidth / step);
    if (pl === L.pl && want === L.want && x === L.x && y === L.y && w === L.w && keys === L.keys && !L.waiting && !pl.snowing) return;
    const e = section("tick: road detail");
    L.waiting = !lodPaved(pl, useWorldStore.getState().grid, want, { left: vp.left, top: vp.top, right: vp.right, bottom: vp.bottom }, 4);
    e();
    Object.assign(L, { pl, want, x, y, w, keys: pl.painter.stats().keys });
  });

  // ROADS PAINTED THIS FRAME, uploaded before it is drawn — laid, or a closer
  // level — not after: a sprite on a fresh texture drew its page as it was. @see RoadPainter.flush
  useEffect(() => {
    // (And the ground's copy for a moving view, made by where the view is THIS frame: after all that moves it. @see ground-cache late)
    // (And whatever work for the device was kept to go with the water's step and has not gone — no step this frame,
    // no solver — goes now, before anything is drawn from it. @see gpu-queue)
    const up = () => {
      const device = (app.renderer as unknown as { gpu?: { device?: GPUDevice } }).gpu?.device;
      if (device) submitNow(device);
      plRef.current?.painter?.flush(); groundCacheRef.current?.late();
    };
    app.ticker.add(up, null, UPDATE_PRIORITY.LOW + 1);
    // (The app can already be torn down by now, when the whole map unmounts.)
    return () => { app.ticker?.remove(up, null); };
  }, [app]);
  // HELD, while the whole screen is covered: its clock stopped, nothing drawn; started again when it is let go. @see holdRender
  useEffect(() => {
    let stopped = false;
    const sync = () => {
      if (renderHeld()) { if (app.ticker?.started) { app.ticker.stop(); stopped = true; } }
      else if (stopped) { stopped = false; app.ticker?.start(); }
    };
    sync();
    const off = onRenderHold(sync);
    return () => { off(); if (stopped) app.ticker?.start(); };
  }, [app]);

  void app;
  return (
    <pixiContainer>
      <pixiContainer ref={rootRef} />
      {/* above the bands, so overlays are never occluded by terrain */}
      <pixiContainer ref={overlayRoot} zIndex={10} />
    </pixiContainer>
  );
}

/** The box the arc is picking under the pointer — a block, a site — or the block picked, while its objective runs. @see QuestLayer */
function questPickBox(): { x: number; y: number; w: number; h: number } | null {
  const q = useQuestStore.getState(), hover = useWorldStore.getState().hover;
  if (q.picking === "block" && hover) return boxAround(hover, BLOCK);
  if (q.picking === "site" && hover) return boxAround(hover, SITE);
  if (q.block && q.objective?.spec.kind === "selectBlock") return boxAround(q.block, BLOCK);
  return null;
}
