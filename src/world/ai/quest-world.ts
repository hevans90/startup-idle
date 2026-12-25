/**
 * World v2 — WHAT THE ARC SEES: the map and the company as its objectives
 * measure them, once a second. And the family odds its requests lean by, read
 * from the trait the AI is becoming. @see state/quest.store, game/quests
 */
import type { QuestWorld } from "../../game/quests/objectives";
import { isDrinker } from "../../game/cooling";
import { TRAITS, traitForecast, type Family } from "../../game/traits";
import { runningAgents, useAgentsStore } from "../../state/agents.store";
import { aiAwake, liveMeter, stagesNow, type Stage } from "../../state/ai-singularity.store";
import { useGenerationStore } from "../../state/generation.store";
import { useFounderStore } from "../../state/founder.store";
import { useWorldStore } from "../../state/world.store";
import { hasRiver } from "../boats/river";
import { needOpen, serviceOpen } from "../agents/unlocks";
import { setCanAsk, setFamilyLean, setVoice, useQuestStore } from "../../state/quest.store";
import { aiTraitNow } from "../../game/ai-trait";
import type { Grid } from "../grid";
import { tankFor } from "../projects/cooling";
import { SHORT } from "./cooling-ai";
import { latticeCharge } from "./lattice";
import { SERVICE_IDS, serviceDef, serviceIn, type NeedId, type ServiceId } from "../agents/needs";

export function questWorld(g: Grid): QuestWorld {
  const counts: Record<string, number> = {};
  let drinkers = 0, met = 0, dc = 0;
  for (const s of g.structures.values()) {
    if (s.build) continue;
    counts[s.def] = (counts[s.def] ?? 0) + 1;
    // THE TOWN'S SERVICES, by what they are and the need they meet: a shop downstairs too. @see stepTown
    const sv = serviceIn(s);
    if (sv) {
      if (s.shop) counts[sv] = (counts[sv] ?? 0) + 1;
      const need = `need:${serviceDef(sv)!.need}`;
      counts[need] = (counts[need] ?? 0) + 1;
    }
    if (!isDrinker(s.def)) continue;
    const share = tankFor(s.id)?.share ?? 0;
    drinkers++;
    if (share >= SHORT) met++;
    if (s.def === "datacentre") dc = Math.max(dc, share);
  }
  const q = useQuestStore.getState();
  return {
    // Nought while the AI sleeps: a chapter waits for the company's Data Centre. @see liveMeter
    meter: liveMeter(),
    stageFrom: Object.fromEntries(stagesNow().map((s) => [s.stage, s.from])) as Record<Stage, number>,
    agents: useAgentsStore.getState().agents,
    running: runningAgents(),
    dcCooled: dc,
    covered: drinkers ? met / drinkers : 1,
    counts,
    block: !!q.block,
    keep: q.keep !== null,
    lattice: latticeCharge(),
    site: !!q.site,
    dark: (useAgentsStore.getState().darkUntil ?? 0) > Date.now(),
    asleep: !aiAwake(),
  };
}

// THE REQUESTS' LEAN: each family's odds of being what the AI becomes.
// A REQUEST FOR WHAT CAN BE: about people the founder hires, for a place the town has opened, floods only by a river.
setCanAsk((r) => {
  const only = useFounderStore.getState().onlyGenerator, g = useWorldStore.getState().grid;
  if (r.who && only && r.who !== only) return false;
  if (r.river && !hasRiver(g)) return false;
  return r.options.every((o) => {
    const def = o.objective?.kind === "buildBy" ? o.objective.def : undefined;
    if (!def) return true;
    if (def.startsWith("need:")) return needOpen(g, def.slice(5) as NeedId);
    return !SERVICE_IDS.some((s) => s === def) || serviceOpen(g, def as ServiceId);
  });
});
setFamilyLean(() => {
  const out: Partial<Record<Family, number>> = {};
  for (const { trait, odds } of traitForecast(useGenerationStore.getState().log, TRAITS.length)) out[trait.family] = (out[trait.family] ?? 0) + odds;
  return out;
});

// THE VOICE a chapter is asked in: the family of the AI it is. @see aiTraitNow
setVoice(() => aiTraitNow().family);
