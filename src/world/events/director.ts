/**
 * World v2 — THE EVENTS' DIRECTOR: when the next event comes, and which.
 *
 * Nothing at all until the company is 100 strong; the first a few minutes
 * after, then one every 15–25 minutes of play, drawn from those that can come
 * by their weights, and the last one less likely to come again straight
 * after. One at a time: none starts while another is under way, though the
 * clock runs on. Kept with the company. @see EventDef.weight
 */
import { sponsorWeight } from "../../game/sponsors";
import type { EventDef, EventKind, TownView } from "./events";

export type Director = {
  /** Seconds of play until the next is due; null until the company is big enough for any. */
  gap: number | null;
  /** The last that came. */
  last: EventKind | null;
  /** A follow-up due, and when (ms since the epoch): it comes then, ahead of the gap. @see Outcome.next */
  next?: { kind: EventKind; at: number } | null;
  /** The follow-ups waiting behind that one, soonest first: one queued does not put out another. @see queueFollowUp */
  more?: { kind: EventKind; at: number }[];
};

/** People hired, every kind summed, before any event comes. */
export const EVENT_HEADCOUNT = 100;
/** Seconds from reaching it to the first. */
export const FIRST_GAP = 180;
/** Seconds between one starting and the next being due. */
export const GAP: readonly [number, number] = [15 * 60, 25 * 60];
/** What being the last one does to a kind's chance of coming next. */
export const AGAIN = 0.25;

/** A follow-up that fell due with the page shut comes this long after the load, ms: not into the face of whoever has just come back. */
export const LATE_FOLLOW_UP = 90_000;

/** @param now the wall clock at a load: what is overdue by it is put off a little. @see LATE_FOLLOW_UP */
export function createDirector(saved?: Partial<Director> | null, now?: number): Director {
  if (saved && now !== undefined) {
    const late = <Q extends { at: number }>(q: Q): Q => (q.at <= now ? { ...q, at: now + LATE_FOLLOW_UP } : q);
    return createDirector({ ...saved, next: saved.next ? late(saved.next) : null, ...(Array.isArray(saved.more) ? { more: saved.more.map(late) } : {}) });
  }
  return { gap: typeof saved?.gap === "number" ? saved.gap : null, last: saved?.last ?? null, next: saved?.next ?? null, ...(Array.isArray(saved?.more) && saved.more.length ? { more: [...saved.more] } : {}) };
}

/** `dt` seconds of play; the clock is started once there are `headcount` enough. */
export function tickDirector(d: Director, dt: number, headcount: number): void {
  if (d.gap === null) {
    if (headcount >= EVENT_HEADCOUNT) d.gap = FIRST_GAP;
    return;
  }
  d.gap -= dt;
}

/** The kinds that are a stroke of luck, not trouble: what the Hustler draws more of. @see HUSTLER_EVENTS */
export const OPPORTUNITIES: readonly EventKind[] = ["convoy", "hackathon", "offer", "viral"];

/** A follow-up due now, and nothing under way: its kind, once it can come. Null without. @see Outcome.next */
export function dueFollowUp(d: Director, v: TownView, defs: readonly EventDef[], live: boolean): EventDef | null {
  // (The one before it come and gone: the soonest of those waiting is the one due.)
  if (!d.next && d.more?.length) waiting(d, d.more);
  if (!d.next || live) return null;
  // THE SOONEST THAT CAN COME: one due that cannot come yet does not hold up those behind it. It is put first, for
  // whoever starts it to clear.
  const all = [d.next, ...(d.more ?? [])];
  for (const q of all) {
    if (v.now < q.at) continue;
    const def = defs.find((x) => x.kind === q.kind);
    if (!def?.where(v)) continue;
    if (q !== d.next) waiting(d, [q, ...all.filter((x) => x !== q)]);
    return def;
  }
  return null;
}

/**
 * A follow-up queued, to come `inMs` from `now`. BEHIND OR AHEAD OF WHAT IS QUEUED ALREADY, by when each is due, and
 * in place of one of its own kind: a sponsor's event coming back is not lost to an inspector's return queued after it.
 */
export function queueFollowUp(d: Director, kind: EventKind, now: number, inMs: number): void {
  const all = [...(d.next ? [d.next] : []), ...(d.more ?? [])].filter((q) => q.kind !== kind);
  all.push({ kind, at: now + inMs });
  all.sort((a, b) => a.at - b.at);
  waiting(d, all);
}
/** The follow-ups a director has waiting, set: the first of them next, the rest behind it. */
function waiting(d: Director, all: readonly { kind: EventKind; at: number }[]): void {
  d.next = all[0] ?? null;
  if (all.length > 1) d.more = all.slice(1);
  else delete d.more;
}

/**
 * The event to start now, if one is due and none is under way: drawn by
 * weight from those that can come, `roll` in [0, 1). Null with none. The
 * opportunities weigh `luck` times as much, and the sponsor's weights apply. @see OPPORTUNITIES, sponsorWeight
 */
export function pickEvent(d: Director, v: TownView, defs: readonly EventDef[], live: boolean, roll: number, luck = 1): EventDef | null {
  if (d.gap === null || d.gap > 0 || live) return null;
  const pool = defs.flatMap((def) => {
    const w = !def.followUp && def.where(v) ? (def.weight?.(v) ?? 1) * sponsorWeight(def.kind) * (def.kind === d.last ? AGAIN : 1) * (OPPORTUNITIES.includes(def.kind) ? luck : 1) : 0;
    return w > 0 ? [{ def, w }] : [];
  });
  const total = pool.reduce((s, p) => s + p.w, 0);
  let r = roll * total;
  for (const p of pool) if ((r -= p.w) < 0) return p.def;
  return pool.length ? pool[pool.length - 1].def : null;
}

/** One has started: the next put off, `roll` in [0, 1). */
export function eventStarted(d: Director, kind: EventKind, roll: number): void {
  d.gap = GAP[0] + roll * (GAP[1] - GAP[0]);
  d.last = kind;
}
