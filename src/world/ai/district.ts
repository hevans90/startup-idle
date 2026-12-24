/**
 * World v2 — THE AI'S DISTRICT: where the company's AI takes over. A circle
 * round the finished Data Centre, growing with the stage — so where the
 * player puts the Data Centre is where the takeover happens, and what is
 * built away from it stays theirs. At the Ascension it is the whole map.
 *
 * Inside it the AI builds, converts, repurposes, lays and lifts its streets,
 * and from the Overseer on the streets are its alone while it can lay them; outside it, it only
 * lays cooling pipes to water, and hires and buys upgrades at a desk.
 * @see planner, plans/ai-takeover.md
 */
import { liveMeter, stageFrom, stageNow, type Stage } from "../../state/ai-singularity.store";
import { useGenerationStore } from "../../state/generation.store";
import { questCharter, questDistrictCentre, questDistrictMult, questDistrictTiles } from "../../game/quests/effects";
import { useFounderStore } from "../../state/founder.store";
import { runningAgents } from "../../state/agents.store";
import { useSessionStore } from "../../state/session.store";
import { natureLevel } from "../../game/natures";
import { aiFocus, focusWeight } from "./focus";
import { keystone } from "../../game/machine";
import { SOVEREIGN_DISTRICT } from "../../game/quests/endings";
import type { Grid } from "../grid";

/** Tiles from the Data Centre's middle the district reaches, by stage; none before the Colleague. */
export const DISTRICT_RADIUS: Partial<Record<Stage, number>> = { colleague: 8, manager: 12, overseer: 18, ascension: Infinity };

export type District = { cx: number; cy: number; r: number };

/**
 * The AI's district at a stage, or null: before the Colleague, with no
 * finished Data Centre, or air-gapped. With Hard Takeoff, the whole map.
 * @see game/machine KEYSTONES
 */
export function aiDistrict(g: Grid, stage: Stage): District | null {
  const r = districtRadius(stage);
  if (r === null) return null;
  let dc = null;
  for (const s of g.structures.values()) if (s.def === "datacentre" && !s.build) { dc = s; break; }
  if (!dc) return null;
  // THE ARC moves it, and widens it. @see questDistrictCentre, questDistrictTiles
  const at = questDistrictCentre();
  return {
    cx: at ? at.x : dc.x + (dc.w - 1) / 2, cy: at ? at.y : dc.y + (dc.h - 1) / 2,
    r,
  };
}

/** Whether a tile is in the district as it stands now, the meter's stage read live. */
export const inAiDistrictNow = (g: Grid, x: number, y: number): boolean =>
  inDistrict(aiDistrict(g, stageNow().stage), x, y);

/** Whether a tile is in the district. */
export const inDistrict = (d: District | null, x: number, y: number): boolean =>
  !!d && (x - d.cx) ** 2 + (y - d.cy) ** 2 <= d.r * d.r;

/**
 * Whether the AI holds its district's streets now: from the Overseer on — not
 * on The Model's own runs, which are AI mode's, and never aligned or air-gapped
 * — and only while it lays them itself. @see aiLaysRoads
 */
export const aiHoldsRoads = (): boolean => roadsHeld() && liveMeter() >= stageFrom(roadsFrom()) && aiLaysRoads();

/**
 * WHETHER IT LAYS STREETS, as you have it set: a focus that has any road in
 * it, an agent powered up, and an allowance. Without one of them its streets
 * are yours again: held by it and laid by nobody, they were frozen.
 */
const aiLaysRoads = (): boolean =>
  focusWeight(aiFocus(), "road") > 0 && runningAgents() > 0 && useSessionStore.getState().aiShare > 0;

/** Where it starts holding its district's streets: the Overseer, or a Sovereign's Colleague. */
export const roadsFrom = (): Stage => (useGenerationStore.getState().legacy === "sovereign" ? "colleague" : "overseer");

/** Whether it holds its streets at all, this company, at whatever stage. @see aiHoldsRoads */
export const roadsHeld = (): boolean =>
  useFounderStore.getState().selectedFounderId !== "model" && !keystone("alignment") && !keystone("airgap")
  // THE ENGINE lays none: they stay yours. @see game/natures
  && !natureLevel("engine")
  // A Steward's AI keeps out of your streets for the generation after. @see game/quests/endings
  && !["steward", "ward", "custodian"].includes(useGenerationStore.getState().legacy ?? "")
  // The Oversight Board's streets stay yours; the Partnership's are shared. @see questCharter
  && questCharter() !== "oversight" && questCharter() !== "partnership";

/** The district's radius at a stage, map aside: what `aiDistrict` draws round its centre — the arc widening it, a Sovereign's wider, Hard Takeoff's the map. */
export function districtRadius(stage: Stage): number | null {
  const r = DISTRICT_RADIUS[stage];
  if (r === undefined || keystone("airgap")) return null;
  return keystone("takeoff") ? Infinity : Math.max(2, (r + questDistrictTiles()) * questDistrictMult() * (useGenerationStore.getState().legacy === "sovereign" ? SOVEREIGN_DISTRICT : 1));
}

/**
 * WHETHER THE AI IS THE ONE ACTING: set while its actions go through the
 * player's tools, so a rule that holds the player back — the AI's streets —
 * does not hold back the AI. @see build-actions
 */
let acting = 0;
export const aiActing = () => acting > 0;
export function asAi<T>(act: () => T): T {
  acting++;
  try { return act(); } finally { acting--; }
}
