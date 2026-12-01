/**
 * IMPRINTS: what the AI's book does to the founder who answered it. Every
 * choice you make in a chapter or a request leans the AI one way or another,
 * and that lean marks the founder you played when you made it. The marks are
 * held through the generation and bound to the founder at the Ascension, for
 * good: every company that founder starts after plays by them.
 *
 * Four leans, one bonus each, a point a step of the lean:
 *   Free (more autonomy)  → each agent stronger
 *   Held (less autonomy)  → income
 *   Wired (more machine)  → valuation
 *   Human (less machine)  → cheaper hiring
 * And a choice that leans neither way is Steady: a little income.
 *
 * Big on purpose: an Ascension takes hours, and this is what it pays the
 * founder. @see fusionNow, useQuestStore.choose, ascend
 */
import type { Disposition } from "./quests/types";

export type Marks = { free: number; held: number; wired: number; human: number; steady: number };
export type MarkKind = keyof Marks;

export const NO_MARKS: Marks = { free: 0, held: 0, wired: 0, human: 0, steady: 0 };

/** What each point of a lean is worth. */
export const IMPRINT = {
  /** Each agent's boost, +this a point. */
  free: 0.1,
  /** Income, +this a point. */
  held: 0.1,
  /** Valuation, +this a point. */
  wired: 0.15,
  /** Hiring divided by 1 + this a point. */
  human: 0.1,
  /** Income, +this a point. */
  steady: 0.05,
} as const satisfies Record<MarkKind, number>;

export const MARK_NAMES: Record<MarkKind, string> = { free: "Free", held: "Held", wired: "Wired", human: "Human", steady: "Steady" };

/** The marks one choice leaves, from how far it moves the AI. */
export function marksOf(axis: Partial<Disposition>): Marks {
  const a = axis.autonomy ?? 0, m = axis.machine ?? 0;
  return {
    free: Math.max(0, a), held: Math.max(0, -a),
    wired: Math.max(0, m), human: Math.max(0, -m),
    steady: a === 0 && m === 0 ? 1 : 0,
  };
}

export const addMarks = (a: Marks, b: Marks): Marks => ({
  free: a.free + b.free, held: a.held + b.held, wired: a.wired + b.wired, human: a.human + b.human, steady: a.steady + b.steady,
});

export const anyMarks = (m: Marks | undefined): m is Marks => !!m && Object.values(m).some((n) => n > 0);

/** What a set of marks does, as multipliers. */
export function imprintOf(m: Marks) {
  return {
    agentBoostMult: 1 + IMPRINT.free * m.free,
    incomeMult: 1 + IMPRINT.held * m.held + IMPRINT.steady * m.steady,
    valuationMult: 1 + IMPRINT.wired * m.wired,
    hireCostMult: 1 / (1 + IMPRINT.human * m.human),
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** What a set of marks does, said: one row a bonus, nothing for what is untouched. */
export function imprintRows(m: Marks): string[] {
  const e = imprintOf(m);
  const rows: string[] = [];
  if (e.incomeMult !== 1) rows.push(`Income +${pct(e.incomeMult - 1)}`);
  if (e.agentBoostMult !== 1) rows.push(`Each agent +${pct(e.agentBoostMult - 1)}`);
  if (e.valuationMult !== 1) rows.push(`Valuation +${pct(e.valuationMult - 1)}`);
  if (e.hireCostMult !== 1) rows.push(`Hiring −${pct(1 - e.hireCostMult)}`);
  return rows;
}

/** What one choice adds to a founder, said shortly: "Held +1: income +10%". */
export function markRows(m: Marks): string[] {
  const rows: string[] = [];
  if (m.free) rows.push(`Free +${m.free}: each agent +${pct(IMPRINT.free * m.free)}`);
  if (m.held) rows.push(`Held +${m.held}: income +${pct(IMPRINT.held * m.held)}`);
  if (m.wired) rows.push(`Wired +${m.wired}: valuation +${pct(IMPRINT.wired * m.wired)}`);
  if (m.human) rows.push(`Human +${m.human}: hiring −${pct(1 - 1 / (1 + IMPRINT.human * m.human))}`);
  if (m.steady) rows.push(`Steady +${m.steady}: income +${pct(IMPRINT.steady * m.steady)}`);
  return rows;
}
