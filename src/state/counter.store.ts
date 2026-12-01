/**
 * THE AI'S COUNTER: a takeover refused, it answers — another building instead,
 * a bigger allowance, or neither, and it remembers. One open at a time; left
 * unanswered `COUNTER_WAIT` seconds of play, it is neither: a player away is
 * never taken from by default. Not saved: a reload is neither.
 * @see vetoAt, plans/ai-meter-takeover-ascension.md phase 3
 */
import { create } from "zustand";

/** Seconds of play it waits for an answer. */
export const COUNTER_WAIT = 120;
/** How much more of income the allowance takes, and the most it may come to by counters. */
export const COUNTER_SHARE = 0.05;
export const COUNTER_SHARE_MOST = 0.75;

type Cell = { x: number; y: number };
/** The other building it would take instead: where, what it was, what it becomes, and what it says of it. */
export type CounterAlt = { at: Cell; def: string; into: string; why: string };
export type Counter = { refused: Cell; alt: CounterAlt | null; waited: number };

type CounterState = {
  open: Counter | null;
  raise: (refused: Cell, alt: CounterAlt | null) => void;
  /** Its time moved on; whether it ran out just now. */
  step: (dt: number) => boolean;
  close: () => void;
};

export const useCounterStore = create<CounterState>()((set, get) => ({
  open: null,
  raise: (refused, alt) => { if (!get().open) set({ open: { refused, alt, waited: 0 } }); },
  step: (dt) => {
    const o = get().open;
    if (!o) return false;
    if (o.waited + dt >= COUNTER_WAIT) { set({ open: null }); return true; }
    set({ open: { ...o, waited: o.waited + dt } });
    return false;
  },
  close: () => set({ open: null }),
}));
