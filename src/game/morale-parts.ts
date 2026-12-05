/**
 * WHAT A KIND'S MORALE IS MADE OF, part by part: what the tick drifts it
 * toward and what the Morale panel shows, from the one place.
 *  - HOME: the morale of the houses they live in (the map's say);
 *  - WORK: the culture deck's cards they are run by;
 *  - LEADERS: their leader's personality and perks, in full for their team and
 *    half for the rest, and every leader's Culture Carrier;
 *  - EVENTS: hackathons, floods, the AI's memos, felt for a day; and the sponsor's house rule, all run;
 *  - FOUNDER: traits fused into the founder, a lean on everyone.
 * @see game/satisfaction, tickSatisfaction, MoralePanel
 */
import type { GeneratorId } from "../state/generators.store";
import { fusionNow } from "./fusion";
import { questMorale } from "./quests/effects";
import { moraleOffsets } from "./morale";
import { sponsorMorale } from "./sponsors";
import { clampScore, satisfactionTargetForRole } from "./satisfaction";
import type { leadersNow } from "./leader-economy";
import { townMoodOffsets } from "./town-mood";

export type MoralePart = "home" | "work" | "leaders" | "events" | "founder";
export type MoraleParts = Record<MoralePart, number>;

/** The parts in the order they are shown. */
export const MORALE_PARTS: readonly MoralePart[] = ["home", "work", "leaders", "events", "founder"];

/** Every kind's parts now, given what its cards do to its morale and what the leaders do now. @see workMorale */
export function moralePartsNow(
  work: Partial<Record<GeneratorId, number>>,
  led: ReturnType<typeof leadersNow> = { of: {}, everyone: 0 },
): Record<GeneratorId, MoraleParts> {
  const home = townMoodOffsets(), events = moraleOffsets();
  const founder = fusionNow().moraleLean;
  const out = {} as Record<GeneratorId, MoraleParts>;
  for (const id of ["intern", "vibe_coder", "10x_dev"] as GeneratorId[]) {
    out[id] = {
      home: home[id] ?? 0,
      work: satisfactionTargetForRole(work[id] ?? 0),
      leaders: (led.of[id]?.morale ?? 0) + led.everyone,
      // And the arc's: a union recognised, or broken; and the sponsor's house rule, Blitz's crunch or Wellbeing's care. @see questMorale, sponsorMorale
      events: (events[id] ?? 0) + questMorale() + sponsorMorale(id),
      founder,
    };
  }
  return out;
}

/** Where the parts take morale: their sum, within its range. */
export const moraleTarget = (p: MoraleParts): number => clampScore(MORALE_PARTS.reduce((n, k) => n + p[k], 0));
