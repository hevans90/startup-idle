/**
 * THE GAME, PAUSED: held while anything asks — a tutorial tip, for one — and
 * running again when the last lets go. Not saved: a load is never paused.
 *
 * What stops: the money and innovation ticks (their clocks re-stamped, so the
 * pause is not paid out after), the map's simulation (its frame's time held at
 * nought), the calendar; and the wall-clock deadlines — an event's warning, a
 * training run, a takeover's minute — moved on by the time it stood still.
 * @see App (the ticks), world-scene (the frame), shiftClocks
 */
import { create } from "zustand";

type PauseState = {
  /** Who is holding it: paused while any is. */
  holds: readonly string[];
  /** When it stopped, wall clock; null while it runs. */
  since: number | null;
  hold: (who: string) => void;
  /** `at`: when it was over, if that was before now — the machine asleep since. @see sleptReading */
  release: (who: string, at?: number) => void;
};

/** Called once the last hold lets go, with how long it stood still, ms. @see onResume */
const resumers = new Set<(ms: number, now: number) => void>();
/** Called the moment it stops. */
const pausers = new Set<(now: number) => void>();

export const usePauseStore = create<PauseState>()((set, get) => ({
  holds: [],
  since: null,
  hold: (who) => {
    const { holds, since } = get();
    if (holds.includes(who)) return;
    const now = Date.now();
    set({ holds: [...holds, who], since: since ?? now });
    if (since === null) for (const f of pausers) f(now);
  },
  release: (who, at) => {
    const { holds, since } = get();
    if (!holds.includes(who)) return;
    const left = holds.filter((h) => h !== who);
    if (left.length) { set({ holds: left }); return; }
    const now = Math.max(since ?? 0, at ?? Date.now());
    set({ holds: [], since: null });
    if (since !== null) stood += Math.max(0, now - since);
    if (since !== null) for (const f of resumers) f(Math.max(0, now - since), now);
  },
}));

/** How long it has stood still in all, ms, over the pauses that are over. @see playNow */
let stood = 0;

/** Whether the game stands still now. */
export const isPaused = (): boolean => usePauseStore.getState().since !== null;

/**
 * THE WALL CLOCK AS A DEADLINE IS READ BY: held where it stood while the game is paused. The deadlines themselves are
 * moved on when it runs again (@see shiftClocks), so a reading against one neither runs on in a pause nor jumps after.
 */
export const heldNow = (now: number = Date.now()): number => usePauseStore.getState().since ?? now;

/**
 * THE CLOCK THE GAME HAS RUN BY: the wall clock less every pause, so it stands still in one and goes on from where it
 * was after. For what is counted from a time of its own ("every two seconds"), which no one moves on at a resume.
 */
export const playNow = (now: number = Date.now()): number => heldNow(now) - stood;

/** What to do when it stops; returns the way to stop listening. */
export function onPause(f: (now: number) => void): () => void {
  pausers.add(f);
  return () => { pausers.delete(f); };
}

/** What to do when it runs again, told how long it stood still; returns the way to stop listening. */
export function onResume(f: (ms: number, now: number) => void): () => void {
  resumers.add(f);
  return () => { resumers.delete(f); };
}
