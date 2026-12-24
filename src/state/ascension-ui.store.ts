/**
 * THE AI, WAITING: at 100% it asks once, and can be told "not yet" — then it
 * waits, through sales and reloads, till you begin from the AI tab or the HUD.
 * While it waits the map is an ordinary one. @see AscensionCard, stepSequence,
 * plans/ascension-overhaul.md
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { aiAwake, useAiSingularityStore } from "./ai-singularity.store";
import { useTalkStore } from "./talk.store";

type AscensionUiState = {
  /** Told "not yet": the card stays shut till begun. */
  waiting: boolean;
  later: () => void;
  /** Taken up again. With no Data Centre standing there is nothing to begin, and it waits on. @see canBegin */
  begin: () => void;
  /** Answered, one way or another: nothing waits, and a talk half had is forgotten. */
  settled: () => void;
  /**
   * A FIGHT BEGUN, kept till it is over: a page loaded again in the middle of one is no way out of it. The first time
   * it is begun again from the start; `again` says that has been, and the next time it is lost. Missing from saves
   * before it was kept. @see HoldLine
   */
  fight: "shutdown" | "seal" | null;
  again: boolean;
  /** In this page: whether it is up here; and whether it was left once too often, and is lost. Not saved. */
  live: boolean;
  forfeit: boolean;
  fightBegun: (what: "shutdown" | "seal") => void;
  /** The page loaded with one begun: taken up again, or lost. */
  fightLeft: () => void;
  fightOver: () => void;
};
const NO_FIGHT = { fight: null, again: false, live: false, forfeit: false } as const;

export const useAscensionUiStore = create<AscensionUiState>()(persist((set) => ({
  waiting: false,
  later: () => set({ waiting: true }),
  // A talk already under way: straight back into it. @see useTalkStore
  begin: () => {
    if (!aiAwake()) return;
    set({ waiting: false });
    if (useTalkStore.getState().state) useTalkStore.getState().begin();
  },
  settled: () => { set({ waiting: false, ...NO_FIGHT }); useTalkStore.getState().clear(); },
  ...NO_FIGHT,
  fightBegun: (fight) => set({ fight, again: false, live: true, forfeit: false }),
  fightLeft: () => set((s) => (s.fight && !s.live ? { live: true, forfeit: s.again, again: true } : s)),
  fightOver: () => set(NO_FIGHT),
}), {
  name: "ascension-waiting",
  storage: createJSONStorage(() => localStorage),
  partialize: (s) => ({ waiting: s.waiting, fight: s.fight, again: s.again }),
}));

/** The meter full and the AI told to wait: whether it can be begun now, or sleeps till a Data Centre stands; null, not waiting. */
export function canBegin(): "now" | "asleep" | null {
  if (!useAscensionUiStore.getState().waiting || useAiSingularityStore.getState().value < 100) return null;
  return aiAwake() ? "now" : "asleep";
}
