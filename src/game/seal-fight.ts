/**
 * THE FIGHT FOR A SEAL: the line held, with a rule of the seal's own. Held, the seal is kept; lost, it is broken,
 * and nothing is paid for it. What the broken seals cost is here too — it comes the faster, a sentry hits less
 * hard, there are fewer firewalls — and each time a seal has been held it is harder to hold. The last has every
 * rule, a part of them from the start and the rest as the clock runs. Pure. @see game/hold-line, home/seals
 */
import { fightFirewalls, fightPush } from "./compute";
import { FIREWALLS, INTEGRITY, LANES, OFF, ON, SECONDS, type Fight } from "./hold-line";
import { NO_EFFECTS, sealOf, type SealEffects } from "../home/seals";

export type { Fight };

export const RULES: Record<number, string> = {
  1: "No rule but the line's.",
  2: "It is asleep. Little comes at first. By the end it is wide awake.",
  3: "It has read you. It comes down the lane you have defended least.",
  4: "Everything is billed. Your charge is all here at the start, and no more comes.",
  5: "Nothing cools it. A firewall has half its health.",
  6: "It is watching. The far half of every lane is dark.",
  7: "There are more of them. What comes, comes down two lanes at once.",
  8: "It submits changes. One mark in three is a feint.",
  9: "It is on every machine. Seven lanes.",
  10: "Everything it has learned. More of it as the clock runs.",
};

/** What each time a seal has been held before adds to its speed; the charge billed, and the least. */
export const HELD_FASTER = 0.06, BUDGET = { first: 32, perHold: 1, least: 28, last: 52 } as const;
/** The share of its marks that are feints; and the lanes where it is on every machine. */
export const FEINTS = 1 / 3, MANY_LANES = 7;

/** A figure of a fight against what it is with nothing changed: "+18% speed", or "Usual". @see Fight.push, Fight.pace */
export function againstUsual(mult: number, of: string): string {
  const by = Math.round((mult - 1) * 100);
  return by === 0 ? "Usual" : `${by > 0 ? "+" : "−"}${Math.abs(by)}% ${of}`;
}

/** THE FIGHT IN FIGURES, wherever it is offered: how long, how fast its signal comes, what a sentry does, the firewalls. */
export function fightFigures(f: Fight): { label: string; value: string }[] {
  return [
    { label: "Time to hold", value: `${f.seconds} s` },
    { label: "Its signal", value: againstUsual(f.pace, "speed") },
    { label: "Sentries", value: againstUsual(f.push, "damage") },
    { label: "Firewalls", value: String(f.firewalls) },
  ];
}

/**
 * The fight for a seal. `containment`, nought to one, is what the run brings to it: the agents on oversight
 * built it, and it is a sentry that hits harder and, high enough, a firewall. Not given, it changes nothing.
 * @see game/compute
 */
export function fightOf(seal: number, held = 0, e: SealEffects = NO_EFFECTS, containment: number | null = null): Fight {
  const n = sealOf(seal).n;
  const f: Fight = {
    seal: n, rule: RULES[n], seconds: SECONDS, firewalls: Math.max(0, FIREWALLS + e.firewalls), integrity: INTEGRITY, lanes: LANES,
    pace: e.boardSpeed * (1 + HELD_FASTER * Math.max(0, held)), push: e.fightPush, wall: 1,
    wakes: false, reads: false, budget: null, fog: OFF, pairs: OFF, feints: 0,
  };
  if (n === 2) f.wakes = true;
  if (n === 3) f.reads = true;
  if (n === 4) f.budget = Math.max(BUDGET.least, BUDGET.first - BUDGET.perHold * held);
  if (n === 5) f.wall = 0.5;
  if (n === 6) f.fog = ON;
  if (n === 7) f.pairs = ON;
  if (n === 8) f.feints = FEINTS;
  if (n === 9) f.lanes = MANY_LANES;
  // THE LAST: all of it, a part at a time.
  if (n === 10) Object.assign(f, { wakes: true, reads: true, budget: BUDGET.last, wall: 0.75, feints: FEINTS / 2, fog: 0.45, pairs: 0.7, seconds: Math.round(SECONDS * 1.2) });
  // (And what the run built: containment. @see fightPush)
  if (containment != null) { f.push *= fightPush(containment); f.firewalls += fightFirewalls(containment); }
  return f;
}
