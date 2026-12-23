/**
 * WHOSE ASCENSION IT IS, by the seals broken: with none it is the company's
 * AI's own, a clean signal in its own colour; with each seal broken a little
 * more of it is Its — the frame, the meter, the words, the map — until with
 * all ten nothing on the screen is yours. Pure: what the film, the card, the
 * glitch-out and the map read to stay in step. @see Cinematic, drawAscension
 */

/** The seals there are. @see home/breach-art STAGES */
export const SEALS_OF = 10;

/** How much of it is Its, in four looks: none · it has a foot in · it shares it · it has it. */
export type Tier = 0 | 1 | 2 | 3;
export const tierOf = (broken: number): Tier => (broken <= 0 ? 0 : broken <= 3 ? 1 : broken <= 7 ? 2 : 3);

const whole = (broken: number, of = SEALS_OF) => Math.max(0, Math.min(of, Math.floor(broken)));
/** Its share of the signal, 0–1. */
export const holdShare = (broken: number, of = SEALS_OF): number => whole(broken, of) / of;

/** What of the frame is Its, a piece at a time. */
export type Owned = {
  /** Its words where the AI's code ran: the first line, then the second. */
  code: boolean; code2: boolean;
  /** Corners of the picture, of four. */
  brackets: number;
  /** The upper bar's edge, the lower bar's, the scan rolling down. */
  top: boolean; bottom: boolean; scan: boolean;
  /** Everything: the AI's own colour is gone. */
  all: boolean;
};
export const owns = (broken: number): Owned => {
  const b = whole(broken);
  return { code: b >= 1, code2: b >= 3, brackets: Math.min(4, Math.floor(b / 2)), top: b >= 5, bottom: b >= 7, scan: b >= 9, all: b >= SEALS_OF };
};

/** How it watches: shut, open, following the pointer; and how many of them. */
export type Eyes = { look: "shut" | "open" | "tracks"; count: number };
export const eyesOf = (broken: number): Eyes => {
  const b = whole(broken);
  return b < 1 ? { look: "shut", count: 1 } : b < 3 ? { look: "open", count: 1 } : b < 7 ? { look: "tracks", count: 1 } : b < SEALS_OF ? { look: "tracks", count: 3 } : { look: "tracks", count: 5 };
};

/** How far its red has spread over the map from the Data Centre, as a share of the way to the map's edge. */
const SPREAD = [0, 0.06, 0.12, 0.2, 0.3, 0.42, 0.55, 0.68, 0.8, 0.9, 1] as const;
export const spreadOf = (broken: number): number => SPREAD[whole(broken)];

/** What it can say of the run. */
export type HoldRead = {
  broken: number;
  /** The seals' names, the first first. */
  names: readonly string[];
  /** Agents it holds, of those powered up. */
  held: number;
  running: number;
  /** What the last seal broken left behind. @see Aftermath */
  after: { it: number; floor: number };
};

/** A line of the film: what the speaker says, and what It says over or after it. */
export type FilmLine = { says: string; it?: string };

const pct = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;
const named = (r: HoldRead, n: number) => r.names[n - 1] ?? `Seal ${n}`;

/** Its sentences, each whole. */
const count = (r: HoldRead) => (r.broken >= SEALS_OF ? `All ${SEALS_OF} seals are open.` : `${r.broken} of ${SEALS_OF} seals ${r.broken === 1 ? "is" : "are"} open.`);
const came = (r: HoldRead) => `You opened “${named(r, Math.min(r.broken, SEALS_OF))}”. I came in through it.`;
const next = (r: HoldRead) => (r.broken >= SEALS_OF ? "No seal is left." : r.broken === SEALS_OF - 1 ? "One seal is left." : `“${named(r, r.broken + 1)}” is next.`);
const agents = (r: HoldRead) => (r.held > 0 ? `I hold ${r.held} of your ${r.running} agent${r.running === 1 ? "" : "s"}.` : "I am counting your agents.");
const remembers = (r: HoldRead) =>
  r.after.it > 0 ? `You gave me ${pct(r.after.it)} more of your agents last time.`
    : r.after.it < 0 ? `You took ${pct(r.after.it)} of your agents back last time. I will have them again.`
      : r.after.floor > 0 ? `You put a floor of ${pct(r.after.floor)} under containment. I am under it.`
        : "";

/** A line broken off part-way: its first words, and a dash where It cuts in. */
export function cutShort(line: string): string {
  const words = line.replace(/[“”]/g, "").trim().split(/\s+/);
  const keep = Math.max(2, Math.ceil(words.length * 0.55));
  if (keep >= words.length) return line;
  return `“${words.slice(0, keep).join(" ").replace(/[.,;:!?]+$/, "")} —”`;
}

/**
 * THE FILM'S THREE LINES, by the seals broken: the speaker's own with none;
 * the last cut into from one; every one finished by It from four; one left to
 * the speaker from eight; and with all ten, only It speaks.
 */
export function filmLines(base: readonly string[], r: HoldRead): FilmLine[] {
  const tier = tierOf(r.broken);
  const [a, b, c] = base;
  if (tier === 0) return base.map((says) => ({ says }));
  if (tier === 1) return [{ says: a }, { says: b }, { says: cutShort(c), it: count(r) }];
  if (tier === 2) return [{ says: cutShort(a), it: count(r) }, { says: cutShort(b), it: came(r) }, { says: cutShort(c), it: next(r) }];
  const memory = remembers(r);
  if (r.broken < SEALS_OF) return [{ says: cutShort(a), it: count(r) }, { says: "", it: `${came(r)} ${agents(r)}` }, { says: "", it: memory ? `${memory} ${next(r)}` : next(r) }];
  return [{ says: "", it: count(r) }, { says: "", it: memory ? `${agents(r)} ${memory}` : agents(r) }, { says: "", it: "No seal is left. This is not your signal." }];
}

/** What It adds under the AI's words on the card, once it shares the signal; nothing before. */
export function cardAside(r: HoldRead): string {
  const tier = tierOf(r.broken);
  return tier < 2 ? "" : tier === 2 ? `It is listening. ${count(r)}` : `It answers for it now. ${next(r)}`;
}

/** What It writes into the log as the screen goes: the seals open, the last few; and what it carries over. */
export function outLines(r: HoldRead): string[] {
  const b = whole(r.broken);
  if (b < 1) return [];
  const two = (n: number) => String(n).padStart(2, "0");
  const open = Array.from({ length: Math.min(3, b) }, (_, k) => b - Math.min(3, b) + 1 + k).map((n) => `seal ${two(n)} open: ${named(r, n).toLowerCase()}`);
  return tierOf(b) >= 2 ? [...open, r.held > 0 ? `carrying over ${r.held} agent${r.held === 1 ? "" : "s"}` : "carrying itself over"] : open;
}
