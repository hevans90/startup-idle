/**
 * THE METER, EXPLAINED: what it is doing now, in one line; what moves it;
 * the next stage and when; and what each stage brings and takes — read off
 * the same constants the game runs on, so it cannot drift from them.
 * @see ai-singularity.store, planner, district, plans/ai-meter-takeover-ascension.md phase 1
 */
import { runningAgents } from "../state/agents.store";
import {
  LATTICE_AT, RATE_PER_AGENT, afterSale, aiAwake, heldAtLattice, meterRate, singularityParts, stagesNow, useAiSingularityStore, type Stage,
} from "../state/ai-singularity.store";
import { useGenerationStore } from "../state/generation.store";
import { REQUESTS_FROM } from "../state/quest.store";
import { training } from "../state/training.store";
import { INTERVAL, kindsAt, mayTake, type Kind } from "../world/ai/planner";
import { districtRadius, roadsFrom, roadsHeld } from "../world/ai/district";
import { keystone } from "./machine";
import { dataset } from "./training";

export type MeterStatus = { kind: "asleep" | "waiting" | "held" | "rising" | "sinking" | "still"; text: string };

/** A rate a second as so much a minute, signed. */
export const perMinute = (r: number): string => `${r >= 0 ? "+" : "−"}${Math.abs(r * 60).toFixed(2)}/min`;

/** What the meter is doing now, in a line — always exactly one. */
export function meterStatus(): MeterStatus {
  if (!aiAwake()) return { kind: "asleep", text: "Asleep · needs a Data Centre" };
  if (useAiSingularityStore.getState().value >= 100) return { kind: "waiting", text: "Waiting · begin" };
  if (heldAtLattice()) return { kind: "held", text: `Held at ${LATTICE_AT} · the Lattice` };
  const rate = meterRate();
  if (rate > 0) return { kind: "rising", text: perMinute(rate) };
  if (rate < 0) return { kind: "sinking", text: "Sinking · throttled" };
  return { kind: "still", text: "Still · no agents running" };
}

/** What moves it, a row each: the agents, each multiplier in force, the run training, and what a sale would leave. */
export function meterMovers(): string[] {
  const running = runningAgents();
  const rows = [`${running} agent${running === 1 ? "" : "s"} running · ${perMinute(running * RATE_PER_AGENT)}`];
  for (const p of singularityParts()) rows.push(`${p.name} ×${+p.mult.toFixed(2)}`);
  const d = dataset(training());
  if (d) rows.push(`Training run · +${d.jump} when done`);
  const v = useAiSingularityStore.getState().value;
  if (v < 100) rows.push(`After a sale · ${Math.round(afterSale(v, useGenerationStore.getState().sales + 1))}%`);
  return rows;
}

/** The next stage up from where the meter is, and minutes to it at this rate (null, not rising). */
export function nextStage(): { stage: Stage; name: string; from: number; minutes: number | null } | null {
  const v = useAiSingularityStore.getState().value;
  const next = stagesNow().find((s) => s.from > v);
  if (!next) return null;
  const rate = meterRate();
  return { stage: next.stage, name: next.name, from: next.from, minutes: rate > 0 ? (next.from - v) / rate / 60 : null };
}

/** What a kind of job is, in a line of what a stage brings. */
const KIND_SAYS: Partial<Record<Kind, string>> = {
  lot: "Zones lots",
  node: "Puts up its own nodes",
  farm: "Puts up GPU farms",
  pipe: "Lays its own cooling mains",
  road: "Lays and lifts streets",
  hire: "Hires on your behalf",
  upgrade: "Buys upgrades",
  flatten: "Levels hills",
  spire: "Raises compute spires",
  hangar: "Builds drone hangars",
  monolith: "Raises the Monolith",
};

const ORDER: readonly Stage[] = ["tool", "assistant", "colleague", "manager", "overseer", "ascension"];

/** What reaching a stage brings, and what it takes from you, as the rules stand now. */
export function stageChanges(stage: Stage): { brings: string[]; takes: string[] } {
  const prev = ORDER[Math.max(0, ORDER.indexOf(stage) - 1)];
  if (stage === "ascension") return { brings: ["It asks to go"], takes: [] };
  if (stage === "assistant") return { brings: ["Memos, and favours"], takes: [] };
  if (keystone("airgap")) return { brings: ["Air-gapped: it stays off the map"], takes: [] };
  const brings: string[] = [], takes: string[] = [];
  const r = districtRadius(stage);
  if (r !== null && r !== districtRadius(prev)) brings.push(Number.isFinite(r) ? `Its district reaches ${Math.round(r)} tiles` : "Its district is the whole map");
  const every = INTERVAL[stage];
  if (every && every !== INTERVAL[prev]) brings.push(`A job every ${every} s at full throttle`);
  const had = new Set(kindsAt(prev) ?? []);
  for (const k of kindsAt(stage) ?? []) if (!had.has(k) && KIND_SAYS[k]) brings.push(KIND_SAYS[k]!);
  if (stage === REQUESTS_FROM) brings.push("Asks things of you between chapters");
  if (mayTake(stage) && !mayTake(prev)) takes.push("May take idle houses and offices");
  if (roadsHeld() && roadsFrom() === stage) takes.push("Its district's streets are its own");
  return { brings, takes };
}
