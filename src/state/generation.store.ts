/**
 * THE GENERATION: everything that lasts from one Ascension to the next, over
 * however many companies are sold in between — and the little that lasts
 * through an Ascension itself: the Weights, the modules bought with them, the
 * traits fused into founders, and the record of generations past.
 * @see game/ascension
 *
 * THE BEHAVIOUR LOG is the AI's upbringing: what it was trained on, how hard
 * it was run, who founded the companies it worked for. The trait it ends up
 * with at the Ascension is read from it. @see game/traits
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { Nature } from "../game/natures";
import type { CardId, WeightKey, WeightsHeld } from "../game/culture";
import type { BookId } from "../game/quests/books";
import type { ModuleId } from "../game/modules";
import type { DatasetId } from "../game/training";
import type { AscendingEnding } from "../game/quests/endings";
import type { LatticeForm } from "../game/quests/finale";
import type { TraitId } from "../game/traits";
import type { Marks } from "../game/imprints";
import { DEV_WEIGHTS } from "./dev-bank";

export type BehaviourLog = {
  /** Training runs finished, by dataset. */
  datasets: Partial<Record<DatasetId, number>>;
  /** Seconds the agents ran with every one running, and throttled. */
  full: number;
  throttled: number;
  /** Companies sold, by the founder who founded them. */
  founders: Record<string, number>;
  /** Times the AI was shut down at its Ascension. */
  shutdowns: number;
  /** Takeover jobs the player refused. @see vetoAt */
  vetoes: number;
  /** Ended on a Leash last book: remembered as so many shutdowns. @see ENDINGS leash */
  leashed?: number;
  /** Ended as a Rival or Property last book: its talk starts colder, without the Leash's lean. @see BOOK2_ENDINGS rival */
  cold?: number;
  /** Ended as a Confidant last book: its talk starts warmer. @see BOOK2_ENDINGS confidant */
  confided?: number;
};

export const emptyLog = (): BehaviourLog => ({ datasets: {}, full: 0, throttled: 0, founders: {}, shutdowns: 0, vetoes: 0 });

/** A generation past, as the Model's shop remembers it. */
export type PastGeneration = {
  generation: number; trait: TraitId; mutated: boolean; founder: string; weights: number; book?: BookId;
  /** The Equity it banked, as a sale would have. Missing from saves before it did. @see ascensionEquity */
  equity?: number;
  /** How its book ended; a Merge's second trait; companies sold; the Lattice's form. Missing from saves before the recap. @see AscensionRecap */
  ending?: AscendingEnding | null; also?: TraitId; sales?: number; form?: LatticeForm | null;
  /** The book's marks it bound, by founder id. @see game/imprints */
  bound?: Record<string, Marks>;
};

type GenerationState = {
  /** Which generation this is: the first is 1. */
  generation: number;
  /** THE BOOK it is in: the story's, a book a generation. @see game/quests/books */
  book: BookId;
  /** Companies sold this generation. @see afterSale */
  sales: number;
  log: BehaviourLog;
  /** Equity earned by the companies sold this generation, and the most agents run at once. */
  equity: number;
  peakAgents: number;
  /** SECONDS PAID this generation — played, or credited for time away; not paused — and what of the deck that multiplies the Weights was held through them. @see weightsEarned */
  played: number;
  weightsHeld: WeightsHeld;
  /** WEIGHTS: what Ascensions pay, spent on modules. */
  weights: number;
  /** Modules bought, by their level; and the ones in a slot. @see game/modules */
  modules: Partial<Record<ModuleId, number>>;
  slotted: ModuleId[];
  /** THE MACHINE's nodes bought, by id: the skill tree's AI cluster, kept for good. @see game/machine */
  machine: string[];
  /** The traits fused into each founder, by founder id. @see game/fusion */
  fused: Record<string, TraitId[]>;
  /** The book's marks bound into each founder, by founder id. @see game/imprints */
  imprints: Record<string, Marks>;
  past: PastGeneration[];
  /**
   * THE ENDING the last generation's arc closed on, and what it leaves this
   * one: Merge, the takeover begun at the Colleague; Steward, an AI that never
   * turns; Release, none inherited. Null for an Ascension without one.
   * @see game/quests/endings
   */
  legacy: AscendingEnding | null;
  /** ITS NATURE this company: where the last talk left it on the dial. @see game/natures */
  nature?: Nature | null;
  /** THE LAST LATTICE, owed as a ruin to the next company's map: set at an Ascension, spent at the founding. @see foundRuin */
  ruin?: boolean;
  /** Contained: the next Ascension banks half as many Weights again. */
  contained: boolean;
  /** The Ascension just made, to announce at the next founding; cleared once seen. */
  announce: PastGeneration | null;
  /**
   * THE JOURNAL: every culture card ever offered or owned, kept through
   * Ascensions — what the deck's journal shows face up. @see game/culture
   */
  discovered: CardId[];
  /** Cards seen: into the journal, if they are new to it. */
  discover: (ids: readonly CardId[]) => void;
  /** A company sold, by whoever founded it, for so much Equity. */
  recordSale: (founder?: string | null, equity?: number) => void;
  recordTraining: (dataset: DatasetId) => void;
  recordRunning: (seconds: number, throttled: boolean, agents?: number) => void;
  /** So many seconds paid, with these multiplying the Weights. @see weightSources */
  recordPlayed: (seconds: number, sources: readonly { key: WeightKey; mult: number }[]) => void;
  recordShutdown: () => void;
  recordVeto: () => void;
};

export const useGenerationStore = create<GenerationState>()(
  persist(
    (set) => ({
      generation: 1,
      book: 1,
      sales: 0,
      log: emptyLog(),
      equity: 0,
      peakAgents: 0,
      played: 0,
      weightsHeld: {},
      weights: DEV_WEIGHTS,
      modules: {},
      slotted: [],
      machine: [],
      fused: {},
      imprints: {},
      past: [],
      legacy: null,
      ruin: false,
      contained: false,
      announce: null,
      discovered: [],
      discover: (ids) => set((s) => {
        const fresh = ids.filter((id) => !s.discovered.includes(id));
        return fresh.length ? { discovered: [...s.discovered, ...fresh] } : s;
      }),
      recordSale: (founder, equity = 0) => set((s) => ({
        sales: s.sales + 1,
        equity: s.equity + Math.max(0, equity),
        log: founder ? { ...s.log, founders: { ...s.log.founders, [founder]: (s.log.founders[founder] ?? 0) + 1 } } : s.log,
      })),
      recordTraining: (dataset) => set((s) => ({
        log: { ...s.log, datasets: { ...s.log.datasets, [dataset]: (s.log.datasets[dataset] ?? 0) + 1 } },
      })),
      recordRunning: (seconds, throttled, agents = 0) => set((s) => ({
        peakAgents: Math.max(s.peakAgents, agents),
        log: throttled ? { ...s.log, throttled: s.log.throttled + seconds } : { ...s.log, full: s.log.full + seconds },
      })),
      recordPlayed: (seconds, sources) => set((s) => {
        if (!sources.length) return { played: s.played + seconds };
        const weightsHeld = { ...s.weightsHeld };
        for (const { key, mult } of sources) {
          const h = weightsHeld[key] ?? { seconds: 0, gain: 0 };
          weightsHeld[key] = { seconds: h.seconds + seconds, gain: h.gain + (mult - 1) * seconds };
        }
        return { played: s.played + seconds, weightsHeld };
      }),
      recordShutdown: () => set((s) => ({ log: { ...s.log, shutdowns: s.log.shutdowns + 1 } })),
      recordVeto: () => set((s) => ({ log: { ...s.log, vetoes: s.log.vetoes + 1 } })),
    }),
    {
      name: "generation",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        generation: s.generation, book: s.book, sales: s.sales, log: s.log, equity: s.equity, peakAgents: s.peakAgents,
        played: s.played, weightsHeld: s.weightsHeld,
        weights: Math.max(0, s.weights - DEV_WEIGHTS), modules: s.modules, slotted: s.slotted, machine: s.machine, fused: s.fused, imprints: s.imprints, past: s.past, announce: s.announce,
        legacy: s.legacy, nature: s.nature, ruin: s.ruin, contained: s.contained, discovered: s.discovered,
      }),
      merge: (p, current) => ({
        ...current, ...(p as object),
        weights: ((p as { weights?: number } | null)?.weights ?? 0) + DEV_WEIGHTS,
        log: { ...emptyLog(), ...((p as { log?: BehaviourLog } | null)?.log ?? {}) },
        machine: (p as { machine?: string[] } | null)?.machine ?? [],
        discovered: (p as { discovered?: CardId[] } | null)?.discovered ?? [],
        // A save from before the books: the first generation's is book 1, any later one book 2 — none past it was played.
        book: (p as { book?: BookId } | null)?.book ?? (((p as { generation?: number } | null)?.generation ?? 1) > 1 ? 2 : 1),
      }),
    },
  ),
);

/** Slots for modules: one an Ascension. */
export const slotCount = () => useGenerationStore.getState().generation - 1;

/** Whether a node of the Machine is bought. @see game/machine */
export const hasMachine = (id: string): boolean => useGenerationStore.getState().machine?.includes(id) ?? false;
