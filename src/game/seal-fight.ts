/**
 * THE FIGHT FOR A SEAL: the shutdown's board, with a rule of the seal's own. Held, the seal is kept; lost, it is
 * broken, and nothing is paid for it. What the broken seals cost is here too — it turns the faster, there is
 * less time, there are fewer firewalls — and each time a seal has been held it is harder to hold. The last has every rule, a part of
 * them from the start and the rest as its breakers are cut. Pure. @see ShutdownPuzzle, home/seals
 */
import { fightFirewalls, fightTime } from "./compute";
import { NO_EFFECTS, sealOf, type SealEffects } from "../home/seals";
import { FIREWALLS, SECONDS, turnEvery } from "./shutdown-puzzle";

/** A rule that holds from the start; and one that never does. The rest: from so many breakers cut. */
export const ON = 0, OFF = Infinity;

export type Fight = {
  seal: number;
  /** The rule, said to whoever is about to play it. */
  rule: string;
  seconds: number;
  firewalls: number;
  /** Its turns come this much apart, of what they would: under one, faster. */
  pace: number;
  /** IT WAKES: slow at first, and the faster for every breaker cut. */
  wakes: number;
  /** IT HAS READ YOU: now and then it turns back the tile you turned two moves ago. */
  reads: number;
  /** THERE ARE MORE OF THEM: its turns come nearly twice as often. */
  pairs: number;
  /** IT SUBMITS CHANGES: to a tile you hold, shown a while first. Press the tile to reject it. */
  review: number;
  /** IT IS WATCHING, NOT YOU: only what is beside your signal is shown. */
  fog: number;
  /** EVERY TURN IS BILLED: the turns you have. None: as many as you like. */
  budget: number | null;
  /** NOTHING COOLS IT: the seconds a firewall lasts. None: for good. */
  coolant: number | null;
  /** Tiles a surge scrambles. */
  surge: number;
};

export const RULES: Record<number, string> = {
  1: "No rule but the board's.",
  2: "It is asleep, and slow. Every breaker you cut wakes it further.",
  3: "It has read you. Now and then it undoes the turn before your last.",
  4: "Every turn is billed. You have so many, and no more.",
  5: "Nothing cools it. A firewall burns out.",
  6: "It is watching. You see only what is beside your signal.",
  7: "There are more of them. Its turns come nearly twice as often.",
  8: "It submits changes to tiles you hold. Press the tile to reject it.",
  9: "It is on every machine. Less time, and its surges are wider.",
  10: "Everything it has learned. More of it with every breaker.",
};

/** What each time a seal has been held before adds to its speed; the least turns billed; how much slower it is asleep, and faster a cut. */
export const HELD_FASTER = 0.08, BUDGET = { first: 70, perHold: 5, least: 40, last: 120 } as const, WAKE = { asleep: 1.6, perCut: 0.7 } as const;
/** How much sooner its turns come when there are more of them; how often it reads you, and submits a change, in its turns; how long a change is shown. */
export const PAIRS_PACE = 0.58, READS_EVERY = 3, REVIEW_EVERY = 4, REVIEW_S = 3.2;

/**
 * The fight for a seal. `containment`, nought to one, is what the run brings to it: the agents on oversight
 * built it, and it is more time on the clock and, high enough, a firewall. Not given, it changes nothing.
 * @see game/compute
 */
export function fightOf(seal: number, held = 0, e: SealEffects = NO_EFFECTS, containment: number | null = null): Fight {
  const n = sealOf(seal).n;
  const f: Fight = {
    seal: n, rule: RULES[n], seconds: SECONDS, firewalls: Math.max(0, FIREWALLS + e.firewalls), pace: 1 / (e.boardSpeed * (1 + HELD_FASTER * Math.max(0, held))),
    wakes: OFF, reads: OFF, pairs: OFF, review: OFF, fog: OFF, budget: null, coolant: null, surge: 2,
  };
  if (n === 2) f.wakes = ON;
  if (n === 3) f.reads = ON;
  if (n === 4) f.budget = Math.max(BUDGET.least, BUDGET.first - BUDGET.perHold * held);
  if (n === 5) f.coolant = 25;
  if (n === 6) f.fog = ON;
  if (n === 7) f.pairs = ON;
  if (n === 8) f.review = ON;
  if (n === 9) { f.seconds = Math.round(SECONDS * 0.7); f.surge = 4; }
  // THE LAST: all of it, a part at a time.
  if (n === 10) Object.assign(f, { wakes: ON, reads: ON, budget: BUDGET.last, coolant: 35, fog: 1, review: 1, pairs: 2, surge: 3, seconds: Math.round(SECONDS * 1.2) });
  // (And what the broken seals cost: less time.)
  f.seconds = Math.round(f.seconds * e.fightTime);
  // (And what the run built: containment. @see fightTime)
  if (containment != null) { f.seconds = Math.round(f.seconds * fightTime(containment)); f.firewalls += fightFirewalls(containment); }
  return f;
}

/** Whether a rule holds, with so many breakers cut. */
export const holds = (from: number, cuts: number): boolean => cuts >= from;

/** Seconds till its next turn in a fight, `share` of the clock gone, `cuts` breakers cut. */
export function fightEvery(f: Fight, share: number, cuts: number): number {
  const wake = holds(f.wakes, cuts) ? WAKE.asleep * Math.pow(WAKE.perCut, cuts) : 1;
  return Math.max(0.9, turnEvery(share, cuts) * f.pace * wake * (holds(f.pairs, cuts) ? PAIRS_PACE : 1));
}

/** Whether a tile is shown, in the fog: beside your signal, or beside the switch. */
export function shown(size: number, i: number, yours: ReadonlySet<number>, from: number): boolean {
  const x = i % size, y = Math.floor(i / size);
  if (x <= 1 && Math.abs(y - from) <= 1) return true;
  for (const j of yours) if (Math.abs((j % size) - x) <= 1 && Math.abs(Math.floor(j / size) - y) <= 1) return true;
  return false;
}
