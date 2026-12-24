import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type ExitRecord = {
  /** Number of acquisitions completed with this founder. */
  count: number;
  /** Sum of accrued valuations at exit (raw number for display/scaling). */
  totalValuation: number;
};

/** A sale, for its recap: whose company, the valuation it reached, the Equity banked, and the founders it opened, by id. */
export type Sale = { founder: string; valuation: number; equity: number; opened: string[] };

export type ExitsState = {
  exits: Record<string, ExitRecord>;
  /** Best (highest) valuation achieved in any single exit across all founders. */
  bestExitValuation: number;
  recordExit: (founderId: string, valuation: number) => void;
  /** A due diligence passed on every count: the next company's investors ask one less. @see SWEETENER */
  sweetener: boolean;
  setSweetener: (on: boolean) => void;
  /** THE SALE JUST MADE, until its recap is put away: what was banked, and who it opened. @see SaleRecap */
  sale: Sale | null;
  setSale: (sale: Sale | null) => void;
  getExitsForFounder: (founderId: string) => ExitRecord;
  /** Full wipe — only call from clearAll flows. */
  clearAll: () => void;
};

const EMPTY_RECORD: ExitRecord = { count: 0, totalValuation: 0 };

/**
 * COMPANIES SOLD, ever, by every founder: what unlocks a founder and what the achievements count. Not the Exits
 * held, which are spent on respecs and rerolls; `held` is counted in for a save from before each sale was recorded.
 */
export const exitsMade = (held = 0, records: Record<string, ExitRecord> = useExitsStore.getState().exits): number =>
  Math.max(held, Object.values(records).reduce((n, r) => n + (r?.count ?? 0), 0));

export const useExitsStore = create<ExitsState>()(
  persist(
    (set, get) => ({
      exits: {},
      bestExitValuation: 0,
      sweetener: false,
      setSweetener: (sweetener) => set({ sweetener }),
      sale: null,
      setSale: (sale) => set({ sale }),

      recordExit: (founderId, valuation) => {
        set((s) => {
          const prev = s.exits[founderId] ?? EMPTY_RECORD;
          return {
            exits: {
              ...s.exits,
              [founderId]: {
                count: prev.count + 1,
                totalValuation: prev.totalValuation + valuation,
              },
            },
            bestExitValuation: Math.max(s.bestExitValuation, valuation),
          };
        });
      },

      getExitsForFounder: (founderId) =>
        get().exits[founderId] ?? EMPTY_RECORD,

      clearAll: () => {
        set({ exits: {}, bestExitValuation: 0, sweetener: false, sale: null });
        useExitsStore.persist.clearStorage();
      },
    }),
    {
      name: "founder-exits",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ exits: s.exits, bestExitValuation: s.bestExitValuation, sweetener: s.sweetener, sale: s.sale }),
      merge: (persisted, current) => {
        const p = persisted as {
          exits?: Record<string, ExitRecord>;
          bestExitValuation?: number;
          sweetener?: boolean;
          sale?: Sale | null;
        } | null;
        return {
          ...current,
          exits: p?.exits ?? {},
          bestExitValuation: p?.bestExitValuation ?? 0,
          sweetener: p?.sweetener ?? false,
          sale: p?.sale ?? null,
        };
      },
    },
  ),
);
