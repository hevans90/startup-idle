/**
 * WHAT THE TUTORIAL CAN SEE, read from the game and the page now: the town's
 * numbers (what the first-run tips asked), and what is on screen — every
 * `data-hint` handle shown, so a tip can come the moment the thing it is
 * about first appears, and point at it. @see game/tutorial, TutorialTip
 */
import { canAcquire } from "../../game/acquisition";
import { awaitingArrival, housedBy, housingCapacity, housingResidents } from "../../game/housing";
import { PROJECTS, featureGateOpen, projectForStructure } from "../../game/projects";
import { mapReading, type TipState } from "../../game/tutorial/tips";
import { useAgentsStore } from "../../state/agents.store";
import { useAiSingularityStore, stageOf, aiAwake } from "../../state/ai-singularity.store";
import { seasonsOn, useCalendarStore } from "../../state/calendar.store";
import { useFounderStore } from "../../state/founder.store";
import { useGenerationStore } from "../../state/generation.store";
import { useGeneratorStore } from "../../state/generators.store";
import { ManagerKeyValues, nextManagerCost, useInnovationStore } from "../../state/innovation.store";
import { usePrestigeStore } from "../../state/prestige.store";
import { useQuestStore } from "../../state/quest.store";
import { useSessionStore } from "../../state/session.store";
import { useUpgradeStore } from "../../state/upgrades.store";
import { MANDATES, useValuationStore } from "../../state/valuation.store";
import { getNetwork, useWorldStore } from "../../state/world.store";
import { liveCommutes, workplaceKind } from "../agents/commute";
import { liveMoods } from "../agents/mood";
import { serviceIn } from "../agents/services";
import { YEAR_SECONDS, seasonOf, yearOf, yearPart } from "../calendar";
import { isDaytime } from "../daylight";
import { floodReachOf } from "../events/flood-reach";
import { MAIN_SEWER, type Grid } from "../grid";
import { allTanks, hotAgents, onMains } from "../projects/cooling";
import { builtProjects, ruledOut, sitesOf } from "../projects/works";
import { structureDef } from "../structures/def";
import { groundMode } from "../render/ground-mode";
import { weatherAt } from "../weather";
import { boilersOn, inHeat } from "../winter";
import { loadLifted } from "../load-progress";
import { gateUnlocksNow } from "./gates";
import { lateralsOf } from "../sewers/flow";

/** Whether an element can be seen: laid out, some of it inside the window. */
export function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
    && getComputedStyle(el).visibility !== "hidden";
}

/** Every `data-hint` handle on screen now, and each dock tool's as `tool-<id>`. */
function onScreen(): Set<string> {
  const on = new Set<string>();
  for (const el of document.querySelectorAll("[data-hint]")) if (visible(el)) on.add(el.getAttribute("data-hint")!);
  for (const el of document.querySelectorAll("[data-tool]")) if (visible(el)) on.add(`tool-${el.getAttribute("data-tool")}`);
  return on;
}

/** Tiles of water main laid. (A sewer's connections lie in the same layer, and cool nothing. @see MAIN_SEWER) */
export const waterMainTiles = (g: Pick<Grid, "main">): number => g.main.reduce((n, p) => n + (p && !(p & MAIN_SEWER) ? 1 : 0), 0);

/** How long before a frost it is told of, seconds of play: time to save for a boiler house and lay it. */
const FROST_WARNING = 300;
/** Whether it is freezing at `t` (years), or will be within the warning — never, but for now, with the year held where it is. */
export function frostNear(t: number, running: boolean): boolean {
  for (let s = 0; s <= (running ? FROST_WARNING : 0); s += 30) if (weatherAt(t + s / YEAR_SECONDS).temp < 0) return true;
  return false;
}

/**
 * Whether what winter needs is worth buying at `t` (years): from the first autumn on, or a cold snap on its way. In a
 * company's first spring it is money spent on nothing for most of a year.
 */
export const winterForSale = (t: number, running: boolean): boolean => yearOf(t) > 1 || yearPart(t) >= 0.5 || frostNear(t, running);

export function tutorialSnapshot(): TipState {
  const run = useFounderStore.getState().selectedFounderId != null;
  const w = useWorldStore.getState(), grid = w.grid;
  const gens = useGeneratorStore.getState().generators;
  const owned = { intern: 0, vibe_coder: 0, "10x_dev": 0 };
  for (const g of gens) if (g.id in owned) owned[g.id as keyof typeof owned] = g.amount;
  const unlocked = gateUnlocksNow();
  const built = builtProjects(grid);
  const sites = new Set(sitesOf(grid).map((s) => projectForStructure(s.def)?.id).filter((id): id is NonNullable<typeof id> => !!id));
  const oneKind = useFounderStore.getState().onlyGenerator != null;
  // (As Landmarks offers them: ONE AT A TIME, and to a founder held to one kind, none that opens another. @see LandmarksPanel)
  const ready = new Set(PROJECTS.filter((p) => !sites.size && !(oneKind && p.unlocks) && !built.has(p.id) && !ruledOut(grid, p) && p.ready(owned, unlocked)).map((p) => p.id));
  let lots = 0, services = 0, offices = 0, labs = 0, levees = 0, racks = 0, ports = 0, heated = 0;
  const works = new Set<string>(grid.lineJobs.filter((j) => !j.finished).map((j) => j.kind));
  const boilers = boilersOn(grid) > 0;
  for (const s of grid.structures.values()) {
    if (boilers && (housedBy(s.def) || workplaceKind(s.def)) && inHeat(grid, s)) heated++;
    if (s.build) works.add(s.def);
    if (s.def === "lab" && !s.build) labs++;
    if (s.def === "rack" && !s.build) racks++;
    if (s.def === "levee") levees++;
    if (structureDef(s.def)?.port && !s.build) ports++;
    if (housedBy(s.def)) lots++;
    if (serviceIn(s)) services++;
    if (workplaceKind(s.def) && s.def.startsWith("office")) offices++;
  }
  const residents = housingResidents(grid);
  const session = useSessionStore.getState();
  const away = awaitingArrival(owned, session.remoteBeds ?? {}, residents);
  const net = run ? getNetwork() : null;
  let worstCommute = 1, worstMood = 0, deskless = 0;
  if (net) {
    for (const [house, m] of liveMoods(grid, net)) {
      const s = grid.structures.get(house);
      if (s && (s.residents ?? 1) > 0) worstMood = Math.min(worstMood, m.total);
    }
    for (const [house, c] of liveCommutes(grid, net)) {
      const s = grid.structures.get(house);
      deskless += c.deskless;
      // The walk alone: a house short of desks is the desks tip's to tell.
      if (s && (s.residents ?? 1) > 0 && !c.deskless) worstCommute = Math.min(worstCommute, c.eff);
    }
  }
  const year = useCalendarStore.getState().now();
  const weather = weatherAt(year);
  const quest = useQuestStore.getState();
  const inn = useInnovationStore.getState(), managersOpen = inn.unlocks.managers?.unlocked ?? false;
  const val = useValuationStore.getState();
  const meter = useAiSingularityStore.getState().value;
  return {
    on: onScreen(),
    run,
    // THE MAP UP: its loading screen lifted and its camera there, not its component mounted. @see mapReading
    ...mapReading({
      run, playing: w.playing, hidden: w.mapHidden, lifted: loadLifted(),
      camera: !!w.viewport && !w.viewport.destroyed, still: !!document.querySelector("[data-map-still]"),
    }),
    tool: w.tool,
    owned, works, built, sites, ready, lots, services, offices, worstCommute,
    // (What innovation buys, asked for once it is there to spend: the first point comes long after the HQ. @see nextManagerCost)
    canManage: managersOpen && !usePrestigeStore.getState().modifiers.disableManagers && ManagerKeyValues.some((k) => inn.innovation.gte(nextManagerCost(k))),
    managed: ManagerKeyValues.reduce((n, k) => n + inn.managers[k].assignment.toNumber(), 0),
    canPilot: managersOpen && useAgentsStore.getState().pilotBlocked() === null,
    piloted: useAgentsStore.getState().pilot,
    canMandate: run && MANDATES.some((m) => val.canAffordMandate(m.id)),
    mandates: MANDATES.reduce((n, m) => n + (val.mandateLevels[m.id] ?? 0), 0),
    bought: unlocked, oneKind,
    upgrades: useUpgradeStore.getState().availableUpgrades.length,
    residents: residents.intern + residents.vibe_coder + residents["10x_dev"],
    awaiting: Object.values(away).reduce((n, v) => n + (v ?? 0), 0),
    worstMood, moodShown: w.moodOverlay,
    labs, levees, racks, ports,
    atRisk: run ? floodReachOf(grid).risk.size : 0,
    wallsOpen: featureGateOpen("floodwalls"),
    deskless,
    hot: Math.round(hotAgents()),
    pipes: waterMainTiles(grid),
    piped: [...allTanks().keys()].some((id) => onMains(id)),
    vibeBeds: run ? housingCapacity(grid).vibe_coder + (session.remoteBeds?.vibe_coder ?? 0) : 0,
    // (Only on the continuous surface is there weather on the town, and a boiler house to build. @see setWinter)
    frostNear: groundMode() === "smooth" && frostNear(year, seasonsOn(useCalendarStore.getState())),
    heated,
    wintered: yearOf(year) > 1 && weather.temp >= 0,
    events: new Set(w.events.filter((e) => e.phase !== "over").map((e) => e.kind)),
    stage: aiAwake() ? stageOf(meter).stage : null,
    pending: session.aiPending.length,
    offer: quest.offer?.kind ?? null,
    objective: quest.objective != null,
    season: seasonOf(year),
    weather: weather.kind,
    freezing: weather.temp < 0,
    night: !isDaytime(Date.now()),
    overflowed: session.overflowed,
    nature: useGenerationStore.getState().nature?.id ?? null,
    canSell: run && canAcquire(),
    trunks: run ? grid.sewer.reduce((n, v) => n + (v ? 1 : 0), 0) : 0,
    sewered: run ? new Set(lateralsOf(grid).filter((l) => l.node !== null).flatMap((l) => l.sources)).size : 0,
  };
}
