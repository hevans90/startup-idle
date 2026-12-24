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
  /** Stages skipped, not done: their tutorials are not seen, and go on once they are done. @see waitsOnSkipped */
  skipped: string[];
  /** Tutorials broken off, by a stage skipped or by turning them off: they go on from where the company is. @see nextTip */
  left: string[];
  off: boolean;
  /** Put away: shown, or not needed. */
  see: (ids: readonly string[]) => void;
  /** Broken off, at a stage skipped if there is one. */
  leave: (id: string, stage?: string) => void;
  /** Tips off, or on again — and on again, what was skipped is shown again. */
  setOff: (off: boolean) => void;
  /** Every tip to be shown again. */
  reset: () => void;
};

export const useTutorialStore = create<TutorialState>()(
  persist(
    (set) => ({
      seen: [],
      skipped: [],
      left: [],
      off: false,
      leave: (id, stage) => set((s) => ({
        left: s.left.includes(id) ? s.left : [...s.left, id],
        skipped: !stage || s.skipped.includes(stage) ? s.skipped : [...s.skipped, stage],
      })),
      see: (ids) => set((s) => {
        const fresh = ids.filter((id) => !s.seen.includes(id));
        return fresh.length ? { seen: [...s.seen, ...fresh] } : s;
      }),
      setOff: (off) => set(off ? { off } : { off, skipped: [] }),
      reset: () => set({ seen: [], skipped: [], left: [], off: false }),
    }),
    { name: "tutorial" },
  ),
);
