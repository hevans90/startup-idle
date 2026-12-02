/**
 * THE TUTORIAL'S MEMORY: which tips have been shown, for good — kept through a
 * sale and an Ascension, so a system is explained the first time it is met
 * and never again; wiped only with everything else. And whether tips are on.
 * @see TutorialTip, game/tutorial
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

type TutorialState = {
  seen: string[];
  off: boolean;
  /** Put away: shown, or not needed. */
  see: (ids: readonly string[]) => void;
  setOff: (off: boolean) => void;
  /** Every tip to be shown again. */
  reset: () => void;
};

export const useTutorialStore = create<TutorialState>()(
  persist(
    (set) => ({
      seen: [],
      off: false,
      see: (ids) => set((s) => {
        const fresh = ids.filter((id) => !s.seen.includes(id));
        return fresh.length ? { seen: [...s.seen, ...fresh] } : s;
      }),
      setOff: (off) => set({ off }),
      reset: () => set({ seen: [], off: false }),
    }),
    { name: "tutorial" },
  ),
);
