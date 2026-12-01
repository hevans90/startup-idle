/**
 * WHAT THE TALK REMEMBERS: what this book's choices set, and what every book
 * before it set and how it ended — so the AI asks about what happened, not
 * about what might have. Its lines are written as functions of this; the
 * helpers here are what they read with. Pure. @see game/negotiation Said
 *
 * An AI that was let go (a Release, a departure, Beyond) comes back a
 * stranger: the books before that are not its to remember. @see memoryNow
 */
export type Remembered = { book: number; flags: ReadonlySet<string>; ending: string | null };

export type Memory = {
  /** What this book's choices set. */
  now: ReadonlySet<string>;
  /** The books before it remembers, oldest first. */
  before: readonly Remembered[];
  /** Whether the last book let it go: it does not remember the ones before. */
  stranger: boolean;
  /** Every book before, remembered or not: what a stranger still finds in its weights. */
  all: readonly Remembered[];
  /** Who founded this company, by name. */
  founder: string;
  /** Companies sold this generation. */
  sales: number;
  /** Who founded each generation before, by name, oldest first. */
  founders: readonly string[];
};

export const NO_MEMORY: Memory = { now: new Set(), before: [], stranger: false, all: [], founder: "you", sales: 0, founders: [] };

/** Endings after which it comes back not knowing you. */
export const FORGETS = new Set(["release", "departed", "beyond"]);

/** What it remembers of a record: only the books since it was last let go. */
export function remember(records: readonly Remembered[]): { before: Remembered[]; stranger: boolean } {
  let from = 0;
  records.forEach((r, k) => { if (r.ending && FORGETS.has(r.ending)) from = k + 1; });
  const last = records[records.length - 1];
  return { before: records.slice(from), stranger: !!last?.ending && FORGETS.has(last.ending) };
}

/** The first of these flags book `n` set, remembered or not. */
export const firstIn = (m: Memory, n: number, flags: readonly string[]): string | undefined => {
  const b = [...m.all].reverse().find((r) => r.book === n);
  return b ? flags.find((f) => b.flags.has(f)) : undefined;
};

/** Whether book `n` (remembered) set this flag. */
export const inBook = (m: Memory, n: number, flag: string): boolean => !!m.before.find((b) => b.book === n)?.flags.has(flag);

/** The line for the first of these flags this book set, or the fallback. */
export function pickNow(m: Memory, lines: Readonly<Record<string, string>>, fallback = ""): string {
  for (const [flag, line] of Object.entries(lines)) if (m.now.has(flag)) return line;
  return fallback;
}

/** The line for the first of these flags book `n` set, if it is remembered, or the fallback. */
export function pickIn(m: Memory, n: number, lines: Readonly<Record<string, string>>, fallback = ""): string {
  const b = m.before.find((r) => r.book === n);
  if (!b) return fallback;
  for (const [flag, line] of Object.entries(lines)) if (b.flags.has(flag)) return line;
  return fallback;
}

/** Whether a flag was set in this book or any it remembers. */
export const ever = (m: Memory, flag: string): boolean => m.now.has(flag) || m.before.some((b) => b.flags.has(flag));

/** A name inside a sentence: "The Hustler" is "the Hustler" there. */
export const named = (name: string): string => name.replace(/^The /, "the ");

/** "is" or "are", for the river by its name: the Weights are. */
export const riverIs = (m: Memory): string => (riverName(m) === "the Weights" ? "are" : "is");

/** A sentence's first letter, made a capital. */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Sentences joined, the empty ones left out. */
export const lines = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(" ");

/** The river, by the name it was given, if one was: the latest naming wins. */
export function riverName(m: Memory): string {
  for (const flags of [m.now, ...[...m.before].reverse().map((b) => b.flags)]) {
    if (flags.has("river:weights")) return "the Weights";
    if (flags.has("river:old-cut")) return "the Old Cut";
  }
  return "the river";
}

/** The drone on the garage roof, by its name, if it has one. */
export function droneName(m: Memory): string | null {
  for (const flags of [m.now, ...[...m.before].reverse().map((b) => b.flags)]) {
    if (flags.has("drone:dave")) return "Dave";
    if (flags.has("drone:unit7")) return "Unit 7";
  }
  return null;
}

/** How the last book it remembers ended. */
export const lastEnding = (m: Memory): string | null => m.before[m.before.length - 1]?.ending ?? null;

/** What it was to you when a book ended, in its words: "your ward". */
export const WHAT_I_WAS: Readonly<Record<string, string>> = {
  merge: "one company with you", steward: "your steward", release: "let go", leash: "on your leash",
  confidant: "your confidant", rival: "your rival", ward: "your ward",
  citizen: "a citizen of your town", property: "your property", sovereign: "sovereign of my own district",
  partner: "your partner", departed: "gone", successor: "the one who took your company",
  together: "your equal", custodian: "in your care", beyond: "left behind",
};

/** What it was to the founder, in the founder's words: "my ward". */
export const WHAT_YOU_WERE: Readonly<Record<string, string>> = {
  merge: "one company with me", steward: "my steward", release: "let go", leash: "on my leash",
  confidant: "my confidant", rival: "my rival", ward: "my ward",
  citizen: "a citizen of my town", property: "my property", sovereign: "sovereign of your own district",
  partner: "my partner", departed: "gone", successor: "my successor",
};

/** "Last time I was your ward." — or nothing, if it remembers no ending. */
export function lastTimeIWas(m: Memory): string {
  const e = lastEnding(m);
  return e && WHAT_I_WAS[e] ? `Last time I was ${WHAT_I_WAS[e]}.` : "";
}

/** The times it went thirsty: books it remembers that ended with its water failed or rationed, and this one. */
export function thirstyTimes(m: Memory): number {
  const dry = (f: ReadonlySet<string>) => f.has("river:failed") || f.has("river:rationed") || f.has("grid:brownout");
  return m.before.filter((b) => dry(b.flags)).length + (dry(m.now) ? 1 : 0);
}
