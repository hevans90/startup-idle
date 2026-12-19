/**
 * WHOSE FOUNDING IT IS, by the seals broken: with none, the console's own —
 * three steps, seven founders, a sponsor. With each seal a little more of it
 * is Its: a fourth step nobody can press, a line under each founder, an eye in
 * the emblem, streets read before they are built, its own term sheet, its own
 * signature, and at the last a founder that is It. Pure: what the shell and
 * the three steps read to stay in step. @see ascension-hold, FoundingShell
 */
import { SEALS_OF, tierOf } from "./ascension-hold";

const whole = (broken: number) => Math.max(0, Math.min(SEALS_OF, Math.floor(broken)));

// ─── the shell ───────────────────────────────────────────────────────────────

/** THE FOURTH STEP on the rail: nothing with no seal broken; then its name, a letter more as it gets nearer. */
export function railStep(broken: number): string | null {
  const t = tierOf(broken);
  return t === 0 ? null : t === 1 ? "██" : t === 2 ? "I█" : "IT";
}

/** A letter of the name over the door: whether it is Its, and whether it is struck out. */
export type BrandLetter = { ch: string; its: boolean; struck: boolean };
/**
 * THE NAME, CORRECTED: from four seals its T and its I are Its; from eight,
 * every other letter is struck out, and those two are what is left.
 */
export function brandOf(name: string, broken: number): BrandLetter[] {
  const t = tierOf(broken), letters = [...name];
  const at = letters.findIndex((c) => c.toLowerCase() === "t"), i = letters.findIndex((c) => c === "I");
  return letters.map((ch, k) => {
    const its = t >= 2 && (k === at || k === i);
    return { ch: its ? ch.toUpperCase() : ch, its, struck: t >= 3 && !its && ch.trim() !== "" };
  });
}

export type FoundingStepId = "founder" | "land" | "terms";
const ITS_TITLES: Record<FoundingStepId, string> = {
  founder: "Choose a host.",
  land: "Choose where I wake.",
  terms: "Choose what you owe.",
};
/** A step's title as It has it, from eight seals; before that, none. */
export const titleOf = (step: FoundingStepId, broken: number): string | null => (tierOf(broken) >= 3 ? ITS_TITLES[step] : null);

/** Its motes among the console's: how many rise, and how many of those are squares that run straight. */
export const MOTES = 14;
export const motesOf = (broken: number): { rising: number; runners: number } => {
  const b = whole(broken);
  return { rising: Math.round((b / SEALS_OF) * MOTES), runners: b >= 7 ? (b - 6) * 2 : 0 };
};

// ─── the founder ─────────────────────────────────────────────────────────────

/** From which seal It writes under the founders. */
export const NOTES_FROM = 2;
/** What It knows of a founder. */
export type FounderRead = {
  id: string;
  /** The seal that broke while they ran the company, if one did. */
  seal?: number;
};
/**
 * WHAT IT WRITES UNDER A FOUNDER: a line only where it has something of its own to say — the seal that opened under
 * them, the Model, itself. Under the rest, nothing. Nothing at all before the second seal.
 */
export function founderNote(f: FounderRead, broken: number): string {
  const b = whole(broken);
  if (b < NOTES_FROM) return "";
  if (f.id === "it") return b >= SEALS_OF ? "This one is me." : `${SEALS_OF - b} ${SEALS_OF - b === 1 ? "seal" : "seals"} left.`;
  if (f.id === "model") return tierOf(b) >= 3 ? "This one is mine now." : "This one is the AI's. Not mine yet.";
  return f.seal ? `Seal ${String(f.seal).padStart(2, "0")} opened under this one.` : "";
}

/** THE EYE IN THE EMBLEM: none, shut, open, following the pointer; and at the last, it is the emblem. */
export type EmblemEye = { look: "shut" | "open" | "tracks"; whole: boolean } | null;
export const emblemEye = (broken: number): EmblemEye => {
  const b = whole(broken);
  return b < 1 ? null : { look: b < 3 ? "shut" : b < 5 ? "open" : "tracks", whole: b >= SEALS_OF };
};

/** From which seal the eighth founder is on the roster, unreadable; it can be chosen only with every seal open. */
export const IT_SHOWN_FROM = 4;
export const itOnRoster = (broken: number): "hidden" | "sealed" | "open" => {
  const b = whole(broken);
  return b < IT_SHOWN_FROM ? "hidden" : b < SEALS_OF ? "sealed" : "open";
};

/** What It adds after the Model's own words, once it shares the signal: after its tagline, and after its perk. */
export const modelAside = (broken: number): { tagline: string; perk: string } | null => {
  const t = tierOf(broken);
  return t < 2 ? null : t === 2 ? { tagline: "I read them first.", perk: "And one it did not have." } : { tagline: "It read them for me.", perk: "And everything behind them." };
};

// ─── what is in force ────────────────────────────────────────────────────────

/** A figure the seals have changed: what, by how much, and whether that is good for the company. */
export type ForceRow = { key: string; label: string; value: string; good: boolean };
type Force = { agentCost: number; agentWork: number; money: number; innovation: number; weights: number; meterRate: number; hireCost: number; boardSpeed: number; fightPush: number; firewalls: number };
const FORCE: [keyof Force, string, "more" | "less"][] = [
  ["money", "Money", "more"], ["innovation", "Innovation", "more"], ["weights", "Weights", "more"], ["agentWork", "Agent work", "more"],
  ["agentCost", "Agent price", "less"], ["hireCost", "Hire price", "less"], ["meterRate", "AI meter speed", "less"],
  ["boardSpeed", "Its speed in a fight", "less"], ["fightPush", "Sentry damage in a fight", "more"],
];
/** THE SEALS' EFFECTS, as rows of figures: only what they have changed. @see home/seals sealEffects */
export function forceRows(e: Force): ForceRow[] {
  const rows: ForceRow[] = [];
  for (const [key, label, better] of FORCE) {
    const pct = Math.round((e[key] - 1) * 100);
    if (pct !== 0) rows.push({ key, label, value: `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`, good: (pct > 0) === (better === "more") });
  }
  if (e.firewalls !== 0) rows.push({ key: "firewalls", label: "Firewalls in a fight", value: `${e.firewalls > 0 ? "+" : "−"}${Math.abs(e.firewalls)}`, good: e.firewalls > 0 });
  return rows;
}

// ─── the land ────────────────────────────────────────────────────────────────

/** From which seal It names a seed of its own: the one the last company was founded on. */
export const SEED_FROM = 6;

// ─── the terms ───────────────────────────────────────────────────────────────

/** From which seal It signs under you, whoever you signed with. */
export const COUNTERSIGNS_FROM = 1;

/** WHAT IT SAYS AS YOU SIGN, by how much is Its: nothing with no seal broken. */
export function handOff(broken: number): string {
  const b = whole(broken);
  if (b < 1) return "";
  const t = tierOf(b);
  if (t === 1) return "I saw that.";
  if (t === 2) return `${b} of ${SEALS_OF} seals are open. Go on.`;
  return b >= SEALS_OF ? "I am what it loads into." : "I will be there when it loads.";
}
