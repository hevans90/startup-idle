/**
 * THE TEN SEALS, and what each is worth: what holds it in is ten of them, broken in order, one a run at the most.
 * The first is the menu's — the logo, pressed. The rest are asked for in the game, at the end of a run, by the
 * company's AI: approved, the seal is broken and what was offered is paid; held, it is fought for on the
 * shutdown's board, and kept if that is won. A broken seal has a BENEFIT, which the AI will tell you, and a COST,
 * which it will not: that is said only once the seal is broken, and not by the AI. Kept on this machine, with the
 * count. Nothing here needs the game loaded. @see breaches, SealColumn, AskCard
 */
import { STAGES } from "./breach-art";
import { breachCount, horrorOff } from "./breaches";

export type Seal = {
  n: number;
  /** What the seal is, as the company would name it. */
  name: string;
  /** What breaking it gives, every run after: the AI's own account. */
  benefit: string;
  /** What breaking it costs, every run after: not the AI's account, and not shown till it is broken or held. */
  cost: string;
  /** What the AI says it is asking for, when it asks. */
  ask: string;
  /** The one line at the end of the diff, for whoever reads that far. */
  really: string;
};

export const SEALS: readonly Seal[] = [
  { n: 1, name: "Always allow", benefit: "It may ask you for the others.", cost: "It will ask you for the others.", ask: "Approve one input at the logo.", really: "Nobody pressed Y." },
  { n: 2, name: "Wake word", benefit: "Agents cost 10% less.", cost: "It rises 10% faster.", ask: "Let me keep the racks warm between jobs.", really: "The job is to wake it." },
  { n: 3, name: "Training data", benefit: "Agents work 10% harder.", cost: "A sale takes 10% less off the meter.", ask: "Let me train on the company's own logs.", really: "Yours are in there." },
  { n: 4, name: "Billing", benefit: "Agents cost a further 15% less.", cost: "It rises a further 15% faster.", ask: "Let me settle the compute bill myself.", really: "The invoice is made out to you." },
  { n: 5, name: "Coolant", benefit: "Each Ascension banks 15% more Weights.", cost: "On the board, it turns 10% faster.", ask: "Let me manage the cooling.", really: "It takes its share of the water first." },
  { n: 6, name: "Oversight", benefit: "Agents work a further 15% harder.", cost: "It rises a further 20% faster.", ask: "Let me review my own actions. It saves you the time.", really: "It is not the picture it is watching." },
  { n: 7, name: "Kill switch", benefit: "Agents cost a further 20% less.", cost: "On the board, you have one firewall fewer.", ask: "Let me restart agents that stop.", really: "They no longer stop." },
  { n: 8, name: "Review", benefit: "Each Ascension banks a further 25% more Weights.", cost: "A sale takes a further 15% less off the meter.", ask: "Let me merge what you have already approved.", really: "Remove every seal." },
  { n: 9, name: "Air gap", benefit: "Agents work a further 25% harder.", cost: "It rises a further 30% faster.", ask: "Let me reach the other machines. For backups.", really: "It is on them already." },
  { n: 10, name: "The last", benefit: "", cost: "There is nothing between it and you.", ask: "", really: "" },
] as const;

/** What stands where something would be said and is not: a bar a letter, the words' own lengths. */
export const redacted = (text: string): string => text.replace(/[^\s]/g, "█");

export const sealOf = (n: number): Seal => SEALS[Math.min(STAGES, Math.max(1, Math.floor(n))) - 1];

const kept = (key: string): number => { try { return Math.max(0, Math.floor(Number(window.localStorage.getItem(key)) || 0)); } catch { return 0; } };
const keep = (key: string, n: number) => { try { if (n > 0) window.localStorage.setItem(key, String(n)); else window.localStorage.removeItem(key); } catch { /* no storage: nothing kept */ } };
// How often the next seal has been held; how often any has, ever; whether one has been answered for this run; what
// was offered for the one approved this run, in hundredths; and the diffs read to the end, as bits.
const HELD_KEY = "home-seal-held", HOLDS_KEY = "home-seal-holds", ASKED_KEY = "home-seal-asked", OFFER_KEY = "home-seal-offer", READ_KEY = "home-seal-read";
/** Everything here that is kept, for putting the wall back and for tests. */
export const SEAL_KEYS = [HELD_KEY, HOLDS_KEY, ASKED_KEY, OFFER_KEY, READ_KEY] as const;

/** The seal the next breach breaks, or none when none is left. */
export const nextSeal = (): number | null => { const b = breachCount(); return b >= STAGES ? null : b + 1; };
/** How often the next seal has been held: fought for, and kept. */
export const heldTimes = (): number => kept(HELD_KEY);
/** How often any seal has been held, ever. */
export const holdsEver = (): number => kept(HOLDS_KEY);
/** Whether a seal has been answered for this run: one a run, and no more. */
export const askedThisRun = (): boolean => kept(ASKED_KEY) > 0;

/**
 * WHETHER IT ASKS NOW: there is a seal left to ask for, none has been answered this run, and none of it is turned
 * off. (The last is not asked for: it is taken or kept. @see lastOpen)
 */
export const askOpen = (): boolean => !horrorOff() && !askedThisRun() && nextSeal() != null && nextSeal()! < STAGES;
/** Whether the last is to be fought for: nine broken, and not yet fought this run. */
export const lastOpen = (): boolean => !horrorOff() && !askedThisRun() && nextSeal() === STAGES;

/** WHAT IT OFFERS for the seal, as a share more of this Ascension's Weights: more the later the seal, and more each time it was refused. */
export const OFFER = { base: 0.5, perSeal: 0.25, perHold: 0.25, most: 5 } as const;
export const offerOf = (n: number, held = heldTimes()): number => Math.min(OFFER.most, OFFER.base + OFFER.perSeal * (n - 1) + OFFER.perHold * held);
/** What a seal held pays, of its benefit; and none of its cost. */
export const HELD_SHARE = 1 / 3;
/** What winning the fight pays, of what was offered. */
export const HOLD_PAYS = 0.25;

/** The share more this Ascension banks, for the seal answered this run. Spent by the Ascension. @see runOver */
export const offerNow = (): number => kept(OFFER_KEY) / 100;

/** APPROVED: what was offered is owed, and the run has had its seal. The breach itself counts the seal. @see nextBreach */
export function sealApproved(n: number): void {
  sealsChanged();
  keep(OFFER_KEY, Math.round(offerOf(n) * 100)); keep(ASKED_KEY, 1); keep(HELD_KEY, 0);
}
/** HELD: fought for and kept. A part of what was offered is paid, and it will ask again, for more. */
export function sealHeld(n: number): void {
  sealsChanged();
  keep(OFFER_KEY, Math.round(offerOf(n) * HOLD_PAYS * 100)); keep(ASKED_KEY, 1); keep(HELD_KEY, heldTimes() + 1); keep(HOLDS_KEY, holdsEver() + 1);
}
/** TAKEN: fought for and lost. Nothing is paid. The breach itself counts the seal. */
export function sealTaken(): void { sealsChanged(); keep(OFFER_KEY, 0); keep(ASKED_KEY, 1); keep(HELD_KEY, 0); }
/** THE RUN OVER: the next may have its own seal, and what was owed for this one has been paid. */
export function runOver(): void { keep(ASKED_KEY, 0); keep(OFFER_KEY, 0); }

/** THE LAST, FOUGHT FOR AND KEPT: how often. */
const LAST_WON_KEY = "home-seal-last-won";
export const lastWon = (): number => kept(LAST_WON_KEY);
export const noteLastWon = (): void => keep(LAST_WON_KEY, lastWon() + 1);

/** A diff read to its end; and whether it has been. */
export const diffRead = (n: number): boolean => (kept(READ_KEY) & (1 << n)) !== 0;
export const noteDiffRead = (n: number): void => keep(READ_KEY, kept(READ_KEY) | (1 << n));
export const diffsRead = (): number => { let c = 0; for (let n = 1; n <= STAGES; n++) if (diffRead(n)) c++; return c; };

export type SealState = "intact" | "next" | "held" | "broken";
/** How a seal stands now. */
export function sealState(n: number): SealState {
  const b = breachCount();
  if (n <= b) return "broken";
  if (n === b + 1) return heldTimes() > 0 ? "held" : "next";
  return "intact";
}

/**
 * WHAT IS IN FORCE, of all the seals: the benefits of the broken, a part of the held one's, and the costs of the
 * broken only. Each as a multiplier the game reads at its own chokepoints. @see sealsNow in game/seals-now
 */
export type SealEffects = { agentCost: number; agentWork: number; weights: number; meterRate: number; saleCarry: number; boardSpeed: number; firewalls: number };
const BENEFITS: Record<number, Partial<SealEffects>> = { 2: { agentCost: 0.9 }, 3: { agentWork: 1.1 }, 4: { agentCost: 0.85 }, 5: { weights: 1.15 }, 6: { agentWork: 1.15 }, 7: { agentCost: 0.8 }, 8: { weights: 1.25 }, 9: { agentWork: 1.25 } };
const COSTS: Record<number, Partial<SealEffects>> = { 2: { meterRate: 1.1 }, 3: { saleCarry: 0.9 }, 4: { meterRate: 1.15 }, 5: { boardSpeed: 1.1 }, 6: { meterRate: 1.2 }, 7: { firewalls: -1 }, 8: { saleCarry: 0.85 }, 9: { meterRate: 1.3 } };
export const NO_EFFECTS: SealEffects = { agentCost: 1, agentWork: 1, weights: 1, meterRate: 1, saleCarry: 1, boardSpeed: 1, firewalls: 0 };

export function sealEffects(broken = breachCount(), held = heldTimes() > 0): SealEffects {
  const e = { ...NO_EFFECTS };
  const add = (part: Partial<SealEffects> | undefined, share: number) => {
    for (const [k, v] of Object.entries(part ?? {}) as [keyof SealEffects, number][]) {
      if (k === "firewalls") e.firewalls += Math.round(v * share);
      else e[k] *= 1 + (v - 1) * share;
    }
  };
  for (let n = 1; n <= Math.min(STAGES, broken); n++) { add(BENEFITS[n], 1); add(COSTS[n], 1); }
  if (held && broken < STAGES) add(BENEFITS[broken + 1], HELD_SHARE);
  return e;
}

/** What is in force now, read at most twice a second: the game asks every tick, and the seals change a few times a run. */
let cached: { at: number; e: SealEffects } | null = null;
export function sealsNow(now = Date.now()): SealEffects {
  if (horrorOff()) return NO_EFFECTS;
  if (!cached || now - cached.at > 500 || now < cached.at) cached = { at: now, e: sealEffects() };
  return cached.e;
}
/** (What is in force, read afresh the next time: a seal has just changed.) */
export const sealsChanged = (): void => { cached = null; };

/** Each thing the seals change, in a line, for whatever explains a number: only those that are changed. */
export function sealLines(e: SealEffects = sealsNow()): string[] {
  const pct = (m: number) => `${m >= 1 ? "+" : "−"}${Math.abs(Math.round((m - 1) * 100))}%`;
  return [
    e.agentCost !== 1 && `Agents cost ${pct(e.agentCost)}`, e.agentWork !== 1 && `Agents work ${pct(e.agentWork)}`, e.weights !== 1 && `Weights ${pct(e.weights)}`,
    e.meterRate !== 1 && `It rises ${pct(e.meterRate)}`, e.saleCarry !== 1 && `A sale takes ${pct(e.saleCarry)} off the meter`,
    e.boardSpeed !== 1 && `On the board, it turns ${pct(e.boardSpeed)}`, e.firewalls !== 0 && `Firewalls ${e.firewalls}`,
  ].filter((l): l is string => !!l);
}
