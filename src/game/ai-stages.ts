/**
 * THE METER, EXPLAINED: what it is doing now, in one line; what moves it;
 * the next stage and when; and what each stage brings and takes — read off
 * the same constants the game runs on, so it cannot drift from them.
 * @see ai-singularity.store, planner, district, plans/ai-meter-takeover-ascension.md
 */
import { assignment, useAgentsStore } from "../state/agents.store";
import { IT_PUSH } from "./compute";
import {
  ALIGNMENT_METER, LATTICE_AT, RATE_PER_AGENT, afterSale, aiAwake, heldAtLattice, inheritedStart, latticeHolds, meterCap, meterRate, pushingAgents, singularityParts,
  stageFrom, stageOf, stagesNow, useAiSingularityStore, type Stage,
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
  if (rate < 0) return { kind: "sinking", text: "Sinking · no agents pushing" };
  // At nought with agents and none pushing, it would sink and has nowhere to. @see meterRate
  if (useAgentsStore.getState().agents > 0 && pushingAgents() <= 0) return { kind: "still", text: "Still · no agents pushing" };
  return { kind: "still", text: "Still · no agents" };
}

/** What moves it, a row each: the agents, each multiplier in force, the run training, and what a sale would leave. */
export function meterMovers(): string[] {
  const a = assignment(), mine = a.work + a.train;
  const rows = [`${mine} agent${mine === 1 ? "" : "s"} at work and training · ${perMinute(mine * RATE_PER_AGENT)}`];
  if (a.guard > 0) rows.push(`${a.guard} on oversight · push nothing`);
  if (a.it > 0) rows.push(`${a.it} held by It · ${perMinute(IT_PUSH * a.it * RATE_PER_AGENT)}`);
  for (const p of singularityParts()) rows.push(`${p.name} ×${+p.mult.toFixed(2)}`);
  const d = dataset(training());
  if (d) rows.push(`Training on ${d.name.toLowerCase()} · +${d.jump} a level`);
  const v = useAiSingularityStore.getState().value;
  // As the sale itself leaves it: the floor halved by Alignment, never under the inherited start. @see useAiSingularityStore reset
  if (v < 100) rows.push(`After a sale · ${Math.round(Math.max(inheritedStart(), afterSale(v, useGenerationStore.getState().sales + 1, keystone("alignment") ? ALIGNMENT_METER : 1)))}%`);
  return rows;
}

/** The next stage up from where the meter is, and minutes to it at this rate (null, not rising). */
export function nextStage(): { stage: Stage; name: string; from: number; minutes: number | null } | null {
  const v = useAiSingularityStore.getState().value;
  // (Not a stage another begins over: Hard Takeoff's Manager never comes. @see stagesNow)
  const next = stagesNow().find((s) => s.from > v && stageOf(s.from).stage === s.stage);
  if (!next) return null;
  const rate = meterRate();
  // (No time to a stage past where the meter is held: the Lattice's hold, short of the Ascension. @see meterCap)
  return { stage: next.stage, name: next.name, from: next.from, minutes: rate > 0 && meterCap(v) >= next.from ? (next.from - v) / rate / 60 : null };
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
  // Set against the stage it was before: not one that never came. @see nextStage
  const came = ORDER.filter((s) => s === stage || stageOf(stageFrom(s)).stage === s);
  const prev = came[Math.max(0, came.indexOf(stage) - 1)];
  // THE LAST: what "Not yet" leaves standing on the map, and what it is held for on the way. @see useAscensionUiStore, latticeHolds
  if (stage === "ascension") {
    const wide = districtRadius("ascension") !== null && districtRadius(prev) !== Infinity;
    return {
      brings: ["It asks to go", ...(wide ? ["Its district is the whole map"] : [])],
      takes: [
        ...(roadsHeld() ? ["Every street is its own"] : []),
        ...(latticeHolds() ? [`Held at ${LATTICE_AT}% till the Lattice is charged`] : []),
      ],
    };
  }
  if (stage === "assistant") return { brings: ["Memos, and favours"], takes: [] };
  if (keystone("airgap")) return { brings: ["Air-gapped: it stays off the map"], takes: [] };
  const brings: string[] = [], takes: string[] = [];
  const r = districtRadius(stage);
  if (r !== null && r !== districtRadius(prev)) brings.push(Number.isFinite(r) ? `Its district reaches ${Math.round(r)} tiles` : "Its district is the whole map");
  const every = INTERVAL[stage];
  if (every && every !== INTERVAL[prev]) brings.push(`A job every ${every} s with every agent powered up`);
  const had = new Set(kindsAt(prev) ?? []);
  for (const k of kindsAt(stage) ?? []) if (!had.has(k) && KIND_SAYS[k]) brings.push(KIND_SAYS[k]!);
  if (stage === REQUESTS_FROM) brings.push("Asks things of you between chapters");
  if (mayTake(stage) && !mayTake(prev)) takes.push("May take idle houses and offices");
  if (roadsHeld() && roadsFrom() === stage) takes.push("Its district's streets are its own");
  return { brings, takes };
}
