/**
 * THE TEN SEALS, and what each is worth: what holds it in is ten of them, broken in order, one a run at the most.
 * The first is the menu's — the logo, pressed. The rest are asked for in the game, at the end of a run, by the
 * company's AI: approved, the seal is broken and what was offered is paid; held, it is fought for on the
 * line held against it, and kept if that is won. A broken seal has a BENEFIT, which the AI will tell you, and a COST,
 * which it will not: that is said only once the seal is broken, and not by the AI. Kept on this machine, with the
 * count. Nothing here needs the game loaded. @see breaches, SealColumn, AskCard
 */
import { STAGES } from "./breach-art";
import { breachCount, forgetWall, horrorOff } from "./breaches";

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

/**
 * WHAT EACH SEAL CHANGES, as numbers the game reads at its own chokepoints: a multiplier each, but the firewalls,
 * which are a count. GIVES is the seal's benefit and TAKES its cost. What is said of a seal is written FROM these,
 * so the words and the numbers cannot differ. @see says
 */
export type SealEffects = {
  /** What an AI agent costs. */ agentCost: number;
  /** How much each AI agent adds to what the staff make. */ agentWork: number;
  /** Money the staff earn. */ money: number;
  /** Innovation the staff make. */ innovation: number;
  /** Weights an Ascension banks. */ weights: number;
  /** How fast the AI meter fills. */ meterRate: number;
  /** What hiring costs. */ hireCost: number;
  /** In a fight for a seal: how fast it comes, how hard a sentry hits, and firewalls more or fewer. */ boardSpeed: number; fightPush: number; firewalls: number;
};
export const NO_EFFECTS: SealEffects = { agentCost: 1, agentWork: 1, money: 1, innovation: 1, weights: 1, meterRate: 1, hireCost: 1, boardSpeed: 1, fightPush: 1, firewalls: 0 };
type Part = Partial<SealEffects>;
const GIVES: Record<number, Part> = { 2: { agentCost: 0.8 }, 3: { innovation: 1.5 }, 4: { money: 1.2 }, 5: { weights: 1.2 }, 6: { agentWork: 1.5 }, 7: { agentCost: 0.7 }, 8: { weights: 1.4 }, 9: { money: 1.5 } };
const TAKES: Record<number, Part> = { 2: { meterRate: 1.2 }, 3: { hireCost: 1.2 }, 4: { boardSpeed: 1.15 }, 5: { meterRate: 1.2 }, 6: { fightPush: 0.85 }, 7: { firewalls: -1 }, 8: { hireCost: 1.4 }, 9: { meterRate: 1.5 } };

/** What a seal held gives, of its benefit; and none of its cost. */
export const HELD_SHARE = 0.5;

const FIGHT = "When you fight to hold a seal,";
/** One change, in a whole sentence: by how much, and `more` when an earlier seal has changed the same thing. */
const SAYS: Record<keyof SealEffects, (pct: number, more: string) => string> = {
  agentCost: (p, m) => `AI agents cost ${m}${p}% less.`,
  agentWork: (p, m) => `Each AI agent adds ${m}${p}% more to what your staff make.`,
  money: (p, m) => `Staff earn ${m}${p}% more money.`,
  innovation: (p, m) => `Staff make ${m}${p}% more innovation.`,
  weights: (p, m) => `Each Ascension banks ${m}${p}% more Weights.`,
  meterRate: (p, m) => `The AI meter fills ${m}${p}% faster: its takeover comes sooner.`,
  hireCost: (p, m) => `Hiring staff costs ${m}${p}% more.`,
  boardSpeed: (p) => `${FIGHT} its signal comes ${p}% faster.`,
  fightPush: (p) => `${FIGHT} your sentries do ${p}% less damage.`,
  firewalls: (p) => `${FIGHT} you have ${p === 1 ? "one firewall" : `${p} firewalls`} fewer.`,
};
/** A part of a seal's effects, in words: `share` of it (a held seal's is {@link HELD_SHARE}). */
export function says(part: Part | undefined, share = 1, more = false): string {
  return (Object.entries(part ?? {}) as [keyof SealEffects, number][]).map(([k, v]) =>
    SAYS[k](k === "firewalls" ? Math.abs(Math.round(v * share)) : Math.round(Math.abs(v - 1) * share * 100), more ? "another " : "")).join(" ");
}
/** Whether a seal before this one changes the same thing: then this one's is "another". */
const again = (table: Record<number, Part>, n: number): boolean =>
  Object.keys(table[n] ?? {}).some((k) => Object.keys(table).some((m) => Number(m) < n && k in table[Number(m)]));

const NAMED: Omit<Seal, "benefit" | "cost">[] = [
  { n: 1, name: "Always allow", ask: "Approve one input at the logo.", really: "Nobody pressed Y." },
  { n: 2, name: "Wake word", ask: "Let me keep the racks warm between jobs.", really: "The job is to wake it." },
  { n: 3, name: "Training data", ask: "Let me train on the company's own logs.", really: "Yours are in there." },
  { n: 4, name: "Billing", ask: "Let me settle the compute bill myself.", really: "The invoice is made out to you." },
  { n: 5, name: "Coolant", ask: "Let me manage the cooling.", really: "It takes its share of the water first." },
  { n: 6, name: "Oversight", ask: "Let me review my own actions. It saves you the time.", really: "It is not the picture it is watching." },
  { n: 7, name: "Kill switch", ask: "Let me restart agents that stop.", really: "They no longer stop." },
  { n: 8, name: "Review", ask: "Let me merge what you have already approved.", really: "Remove every seal." },
  { n: 9, name: "Air gap", ask: "Let me reach the other machines. For backups.", really: "It is on them already." },
  { n: 10, name: "The last", ask: "", really: "" },
];
/** The first and the last change no number: what is said of them is written here. */
const PLAIN: Record<number, { benefit: string; cost: string }> = {
  1: { benefit: "Nothing. This one was free.", cost: "At the end of each run, the AI asks you for the next seal." },
  10: { benefit: "", cost: "Nothing is left between it and you." },
};
export const SEALS: readonly Seal[] = NAMED.map((s) => ({
  ...s,
  benefit: PLAIN[s.n]?.benefit ?? says(GIVES[s.n], 1, again(GIVES, s.n)),
  cost: PLAIN[s.n]?.cost ?? says(TAKES[s.n], 1, again(TAKES, s.n)),
}));
/** What a seal gives while it is only held: a part of its benefit, said with its own number. Nothing said, for a seal that gives nothing. */
export const heldGives = (n: number): string => says(GIVES[n], HELD_SHARE);

/** What stands where something would be said and is not: a bar a letter, the words' own lengths. */
export const redacted = (text: string): string => text.replace(/[^\s]/g, "█");

export const sealOf = (n: number): Seal => SEALS[Math.min(STAGES, Math.max(1, Math.floor(n))) - 1];

const kept = (key: string): number => { try { return Math.max(0, Math.floor(Number(window.localStorage.getItem(key)) || 0)); } catch { return 0; } };
const keep = (key: string, n: number) => { try { if (n > 0) window.localStorage.setItem(key, String(n)); else window.localStorage.removeItem(key); } catch { /* no storage: nothing kept */ } };
// How often the next seal has been held; how often any has, ever; whether one has been answered for this run; what
// was offered for the one approved this run, in hundredths; and the diffs read to the end, as bits.
const HELD_KEY = "home-seal-held", HOLDS_KEY = "home-seal-holds", ASKED_KEY = "home-seal-asked", OFFER_KEY = "home-seal-offer", READ_KEY = "home-seal-read";
/** Everything here that is kept, for putting the wall back and for tests. */
/** What the last seal broken left behind: the share of agents (kept a hundred up, so that less is still a count) and the floor under containment. @see aftermathNow */
const AFTER_IT_KEY = "home-seal-after-it", AFTER_FLOOR_KEY = "home-seal-after-floor";
/** What it has yet to say of the seal broken this run: said in the negotiation, where it cuts in. @see game/breach-talk-now */
export const TALK_KEY = "home-seal-talk";
/** How often the last has been shut again, once all ten were open. @see sealResealed */
const RESEALED_KEY = "home-seal-resealed";
export const SEAL_KEYS = [HELD_KEY, HOLDS_KEY, ASKED_KEY, OFFER_KEY, READ_KEY, AFTER_IT_KEY, AFTER_FLOOR_KEY, TALK_KEY, RESEALED_KEY] as const;

/** The seal the next breach breaks, or none when none is left. */
export const nextSeal = (): number | null => { const b = breachCount(); return b >= STAGES ? null : b + 1; };
/** How often the next seal has been held: fought for, and kept. */
export const heldTimes = (): number => kept(HELD_KEY);
/** How often any seal has been held, ever. */
export const holdsEver = (): number => kept(HOLDS_KEY);
/** Whether a seal has been answered for this run: one a run, and no more. */
export const askedThisRun = (): boolean => kept(ASKED_KEY) > 0;

/**
 * WHETHER IT ASKS NOW: the first is broken, at the logo — that it asks at all is what that one costs — there is a
 * seal left to ask for, none has been answered this run, and none of it is turned off. (The last is not asked for:
 * it is taken or kept. @see lastOpen)
 */
export const askOpen = (): boolean => !horrorOff() && !askedThisRun() && breachCount() >= 1 && nextSeal() != null && nextSeal()! < STAGES;
/** Whether the last is to be fought for: nine broken, and not yet fought this run. */
export const lastOpen = (): boolean => !horrorOff() && !askedThisRun() && nextSeal() === STAGES;

/** WHAT IT OFFERS for the seal, as a share more of this Ascension's Weights: more the later the seal, and more each time it was refused. */
export const OFFER = { base: 0.5, perSeal: 0.25, perHold: 0.25, most: 5 } as const;
export const offerOf = (n: number, held = heldTimes()): number => Math.min(OFFER.most, OFFER.base + OFFER.perSeal * (n - 1) + OFFER.perHold * held);
/** What winning the fight pays, of what was first offered: refusing raises what it offers, and not what holding pays. */
export const HOLD_PAYS = 0.25;
export const holdPays = (n: number): number => offerOf(n, 0) * HOLD_PAYS;

/** What is owed for the seal, in hundredths: under nought when what was said as it broke took more than was owed. @see sealAftermath */
const owed = (): number => { try { return Math.max(-100, Math.floor(Number(window.localStorage.getItem(OFFER_KEY)) || 0)); } catch { return 0; } };
/** The share more this Ascension banks, for the seal answered this run: under nought, the share fewer. Spent by the Ascension. @see runOver */
export const offerNow = (): number => owed() / 100;

/** APPROVED: what was offered is owed, and the run has had its seal. The breach itself counts the seal. @see nextBreach */
export function sealApproved(n: number): void {
  sealsChanged();
  keep(OFFER_KEY, Math.round(offerOf(n) * 100)); keep(ASKED_KEY, 1); keep(HELD_KEY, 0);
}
/** HELD: fought for and kept. A part of what was offered is paid, and it will ask again, for more. */
export function sealHeld(n: number): void {
  sealsChanged();
  keep(OFFER_KEY, Math.round(holdPays(n) * 100)); keep(ASKED_KEY, 1); keep(HELD_KEY, heldTimes() + 1); keep(HOLDS_KEY, holdsEver() + 1);
  // (And what the last one broken left behind is over: it was held off.)
  keep(AFTER_IT_KEY, 0); keep(AFTER_FLOOR_KEY, 0);
}

/**
 * THE AFTERMATH of the last seal broken, as what was said to it left it: how much more (or less) of the agents it
 * holds, and what containment never falls below. In force until the next seal is answered — replaced if that one
 * breaks, over if it is held. Nothing with the horror off. @see game/breach-talk
 */
export function aftermathNow(): { it: number; floor: number } {
  if (horrorOff()) return { it: 0, floor: 0 };
  const it = kept(AFTER_IT_KEY);
  return { it: it > 0 ? (it - 100) / 100 : 0, floor: Math.min(1, kept(AFTER_FLOOR_KEY) / 100) };
}
/** A seal broken, and what was said as it went: its aftermath kept, and the Weights it added or took put on what this Ascension is owed. */
export function sealAftermath(a: { it: number; weights: number; floor: number }): void {
  keep(AFTER_IT_KEY, a.it !== 0 ? Math.round(a.it * 100) + 100 : 0);
  keep(AFTER_FLOOR_KEY, Math.round(a.floor * 100));
  // (Fewer Weights are fewer even with nothing owed, as after a seal fought for and lost: down to an Ascension that banks none.)
  const now = Math.max(-100, owed() + Math.round(a.weights * 100));
  try { if (now !== 0) window.localStorage.setItem(OFFER_KEY, String(now)); else window.localStorage.removeItem(OFFER_KEY); } catch { /* no storage: nothing kept */ }
}
/** TAKEN: fought for and lost. Nothing is paid. The breach itself counts the seal. */
export function sealTaken(): void { sealsChanged(); keep(OFFER_KEY, 0); keep(ASKED_KEY, 1); keep(HELD_KEY, 0); }
/** THE RUN OVER: the next may have its own seal, and what was owed for this one has been paid. */
export function runOver(): void { keep(ASKED_KEY, 0); keep(OFFER_KEY, 0); try { window.localStorage.removeItem(TALK_KEY); } catch { /* nothing kept */ } }

/**
 * THE LAST, SHUT AGAIN: with all ten open nothing is asked for — but a run that kept its watch may fight to put the
 * last one back. Won, it is behind one seal again, and comes for it at the end of the next run; lost, or left,
 * nothing changes. Once a run, as with any seal; and never by It as founder, which would be shutting itself in.
 * @see resealLast, SealAsk
 */
export const RESEAL_AT = 0.75;
export const allOpen = (): boolean => !horrorOff() && breachCount() >= STAGES;
export const resealOpen = (watch: number, founder: string | null): boolean => allOpen() && !askedThisRun() && founder !== "it" && watch >= RESEAL_AT;
export const resealedTimes = (): number => kept(RESEALED_KEY);
/** Shut again: the run has had its seal, and what the last one left behind is over. (The count itself is the wall's. @see resealLast) */
export function sealResealed(): void { sealsChanged(); keep(ASKED_KEY, 1); keep(HELD_KEY, 0); keep(RESEALED_KEY, resealedTimes() + 1); keep(AFTER_IT_KEY, 0); keep(AFTER_FLOOR_KEY, 0); }
/** Fought for and not shut, or left open: the run has had its seal. */
export function resealPassed(): void { keep(ASKED_KEY, 1); }

/**
 * WHO WAS FOUNDING when each seal broke, by seal: the founder's id and the generation. Kept from when this was first
 * counted — a seal broken before then has none. And THE LAND the last company was founded on: its seed. Both are
 * what It reads back at the next founding. @see founderNote, MapSetup
 */
const BY_KEY = "home-seal-by", LAND_KEY = "home-seal-land";
export type SealBy = { founder: string; generation: number };
export function sealsBy(): Record<number, SealBy> {
  if (horrorOff()) return {};
  try { const v = JSON.parse(window.localStorage.getItem(BY_KEY) ?? "{}") as Record<number, SealBy>; return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export function noteSealBy(n: number, founder: string | null, generation: number): void {
  if (!founder) return;
  try { window.localStorage.setItem(BY_KEY, JSON.stringify({ ...sealsBy(), [n]: { founder, generation } })); } catch { /* nothing kept */ }
}
/** The last seal that broke under a founder, if any did. */
export const sealUnder = (founder: string, by = sealsBy(), broken = breachCount()): number | undefined => {
  const ns = Object.entries(by).filter(([n, v]) => v?.founder === founder && Number(n) <= broken).map(([n]) => Number(n));
  return ns.length ? Math.max(...ns) : undefined;
};
export const lastLand = (): number | null => { const n = kept(LAND_KEY); return !horrorOff() && n > 0 ? n : null; };
export const noteLand = (seed: number): void => keep(LAND_KEY, Math.max(0, Math.floor(seed)));

/** THE LAST, FOUGHT FOR AND KEPT: how often. */
const LAST_WON_KEY = "home-seal-last-won";
export const lastWon = (): number => kept(LAST_WON_KEY);
export const noteLastWon = (): void => keep(LAST_WON_KEY, lastWon() + 1);

/**
 * A GAME WIPED — the settings' reset, a new game over an old one, a new version: every seal is intact again, and
 * nothing a seal gave, took, owed or left behind is in force. The wall's count goes, and all that was kept beside
 * it; a sale and an Ascension do not come here, and keep them. @see resetAllGameStores, forgetWall, runOver
 */
export function forgetSeals(): void {
  forgetWall();
  // (And that the column has been typed in once: with a seal broken again, it is typed in again. @see SealColumn)
  try { for (const key of [...SEAL_KEYS, BY_KEY, LAND_KEY, LAST_WON_KEY, "home-seals-revealed"]) window.localStorage.removeItem(key); } catch { /* nothing kept, nothing to forget */ }
  sealsChanged();
}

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
 * WHAT IS IN FORCE, of all the seals: what the broken give and take, and a part of what the held one gives. Each as
 * a multiplier the game reads at its own chokepoints.
 */
export function sealEffects(broken = breachCount(), held = heldTimes() > 0): SealEffects {
  const e = { ...NO_EFFECTS };
  const add = (part: Partial<SealEffects> | undefined, share: number) => {
    for (const [k, v] of Object.entries(part ?? {}) as [keyof SealEffects, number][]) {
      if (k === "firewalls") e.firewalls += Math.round(v * share);
      else e[k] *= 1 + (v - 1) * share;
    }
  };
  for (let n = 1; n <= Math.min(STAGES, broken); n++) { add(GIVES[n], 1); add(TAKES[n], 1); }
  if (held && broken < STAGES) add(GIVES[broken + 1], HELD_SHARE);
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

/**
 * WHETHER A SEAL CAN BE READ: the broken, and the one asked for next (which may be held). Any past that is not in
 * play and says nothing. The last is not named until it is broken.
 */
export const sealReadable = (n: number, broken = breachCount()): boolean => broken >= 1 && n <= broken + 1 && (n < STAGES || broken >= STAGES);
