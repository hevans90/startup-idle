import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { loadConditions, setConditionsSink, type Condition } from "../game/conditions";
import type { Director } from "../world/events/director";

/** What the company's AI is told to work at. @see world/ai/focus */
export type AiFocus = "grow" | "machine" | "people" | "hands-off";

/**
 * Tracks when the player was last present, persisted so we can credit offline
 * progression on the next visit. `touch()` is called periodically and on
 * page-hide; the gap between the last touch and the next load is the time away.
 */
type SessionState = {
  lastSeenAt: number;
  /** Wall-clock time the current company was founded (set when a founder is
   * chosen); persists across reloads so "incorporated X ago" is real elapsed time. */
  incorporatedAt: number;
  /**
   * Beds this company has OFF the map — people who live elsewhere and work
   * here — per kind of employee, or null before its map is founded. Set once,
   * when the map is: a new company's starter crew, and a company that hired
   * before it had a map keeps everyone it already had. @see foundingRemoteBeds
   */
  remoteBeds: Record<string, number> | null;
  setRemoteBeds: (beds: Record<string, number>) => void;
  /**
   * THE LAND CHOSEN for this company when it was founded: the generator's
   * seed and settings, as previewed. The map is made from it the first time
   * it mounts, so it is the map that was shown. Null before a choice, and for
   * a company founded before there was one to make. @see MapSetup
   */
  mapChoice: { seed: number; params: Record<string, number> } | null;
  setMapChoice: (choice: { seed: number; params: Record<string, number> } | null) => void;
  /**
   * Projects this company has been SHOWN as available, by id: the projects
   * log pulses for any available one not in here, and opening the log
   * marks what it shows. Reset with the company. @see ProjectsLog
   */
  seenProjects: string[];
  markProjectsSeen: (ids: readonly string[]) => void;
  /**
   * What the seaports were earning a second when the map last ran: what they
   * are credited for the time away. @see computeOfflineProgress, recordCall
   */
  portIncomePerSecond: number;
  setPortIncome: (perSecond: number) => void;
  /**
   * FIRST-RUN HINTS this company is done with — shown and met, dismissed, or
   * met before they were ever needed — and whether they are off altogether.
   * @see HintCard
   */
  hintsDone: string[];
  markHintsDone: (ids: readonly string[]) => void;
  hintsOff: boolean;
  /** Whether floods, overflows and the like stay away. @see stepEvents */
  mapEventsOff: boolean;
  /** The map events' director: when the next comes, and what came last; kept across loads. @see Director */
  eventDirector: Director | null;
  setEventDirector: (d: Director) => void;
  /** What events have left on the company, kept across loads. @see game/conditions */
  conditions: readonly Condition[];
  /** Regular routes won by serving convoys: each adds to every port call. @see ROUTE_BONUS */
  routes: number;
  addRoute: (max: number) => void;
  /** The investors' term sheet chosen at founding, by id. @see game/term-sheets */
  termSheet: string | null;
  setTermSheet: (id: string | null) => void;
  /**
   * The clauses negotiated into it, clause by clause; null for a run founded
   * before there were clauses, which keeps the old terms exactly. @see game/term-deal
   */
  termClauses: Record<string, string> | null;
  setTermClauses: (clauses: Record<string, string> | null) => void;
  /** Whether the slop pit has overflowed this run. */
  overflowed: boolean;
  markOverflowed: () => void;
  /** What the last due diligence made of the company: on a sale's Equity, until the next. @see DILIGENCE_MULT */
  diligence: number;
  setDiligence: (mult: number) => void;
  /** When the company's AI last worked, for what it did while nobody watched. @see catchUpAi */
  aiAt: number | null;
  setAiAt: (at: number) => void;
  /** The stages the AI has announced arriving at, this company. @see ARRIVALS */
  aiSaid: string[];
  markAiSaid: (stage: string) => void;
  /** Whether the Ascension's sequence has been seen at this 100%: a reload goes straight to the card. @see skipSequence */
  aiSequenceSeen: boolean;
  /** A Rival's wallet, filled once this company as it woke. @see creditWallet */
  aiWalletStarted?: boolean;
  /** Buildings refused to the AI this company, by their corner: never announced again. @see vetoAt, refusedAt */
  aiRefused: { x: number; y: number }[];
  /** Buildings the AI has taken this company, by their corner: its own, not the player's to pull down. @see takenAt */
  aiTaken: { x: number; y: number }[];
  /** Takeovers announced and not yet done, with the ms of warning they had left: kept through a reload. @see AiRunner.pending */
  aiPending: { at: { x: number; y: number }; into: string; why: string; def: string; left: number }[];
  /**
   * AI MODE: whether the pilot is playing the company.
   * @see world/ai/pilot
   */
  aiMode: boolean;
  /**
   * HOW AI MODE IS STEERED: what it leans toward, the seconds of income it
   * keeps back, and the desks switched off, whose controls are the player's
   * again. @see world/ai/pilot, plans/ai-mode-rebuild.md "Steering"
   */
  aiGoal: "grow" | "landmark";
  aiReserve: number;
  aiDesksOff: string[];
  steerAi: (patch: Partial<{ aiGoal: "grow" | "landmark"; aiReserve: number; aiDesksOff: string[] }>) => void;
  /**
   * THE COMPANY'S AI'S ALLOWANCE: the share of income it may spend (`aiShare`),
   * and what it has to spend now (`aiWallet`), in money. @see world/ai/wallet
   */
  aiShare: number;
  aiWallet: number;
  setAiWallet: (patch: Partial<{ aiShare: number; aiWallet: number }>) => void;
  /** The reservoirs the company's AI has dug, by their corner. @see world/ai/reservoir */
  aiReservoirs: { x: number; y: number }[];
  setAiReservoirs: (aiReservoirs: { x: number; y: number }[]) => void;
  /** How far the Lattice is charged, 0–1. @see world/ai/lattice */
  aiLattice: number;
  setAiLattice: (aiLattice: number) => void;
  /** What the company's AI is to work at. @see world/ai/focus */
  aiFocus: AiFocus;
  setAiFocus: (aiFocus: AiFocus) => void;
  setAiMode: (patch: Partial<{ aiMode: boolean }>) => void;
  setMapEventsOff: (off: boolean) => void;
  setHintsOff: (off: boolean) => void;
  /** Whether the projects log is open or folded away. */
  projectsOpen: boolean;
  setProjectsOpen: (open: boolean) => void;
  touch: () => void;
  /** Stamp a fresh incorporation — a new company begins. */
  incorporate: () => void;
  reset: () => void;
};

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      lastSeenAt: Date.now(),
      incorporatedAt: Date.now(),
      remoteBeds: null,
      setRemoteBeds: (remoteBeds) => set({ remoteBeds }),
      mapChoice: null,
      setMapChoice: (mapChoice) => set({ mapChoice }),
      seenProjects: [],
      markProjectsSeen: (ids) => set((s) => {
        const fresh = ids.filter((id) => !s.seenProjects.includes(id));
        return fresh.length ? { seenProjects: [...s.seenProjects, ...fresh] } : s;
      }),
      hintsDone: [],
      markHintsDone: (ids) => set((s) => {
        const fresh = ids.filter((id) => !s.hintsDone.includes(id));
        return fresh.length ? { hintsDone: [...s.hintsDone, ...fresh] } : s;
      }),
      hintsOff: false,
      mapEventsOff: false,
      eventDirector: null,
      setEventDirector: (eventDirector) => set({ eventDirector }),
      conditions: [],
      routes: 0,
      addRoute: (max) => set((s) => ({ routes: Math.min(max, (s.routes ?? 0) + 1) })),
      termSheet: null,
      setTermSheet: (termSheet) => set({ termSheet }),
      termClauses: null,
      setTermClauses: (termClauses) => set({ termClauses }),
      overflowed: false,
      markOverflowed: () => set((s) => (s.overflowed ? s : { overflowed: true })),
      diligence: 1,
      setDiligence: (diligence) => set({ diligence }),
      aiAt: null,
      setAiAt: (aiAt) => set({ aiAt }),
      aiMode: false,
      aiGoal: "grow",
      aiReserve: 0,
      aiDesksOff: [],
      steerAi: (patch) => set(patch),
      aiShare: 0.2,
      aiWallet: 0,
      setAiWallet: (patch) => set(patch),
      aiReservoirs: [],
      aiLattice: 0,
      setAiLattice: (aiLattice) => set({ aiLattice }),
      setAiReservoirs: (aiReservoirs) => set({ aiReservoirs }),
      aiFocus: "grow",
      setAiFocus: (aiFocus) => set({ aiFocus }),
      setAiMode: (patch) => set(patch),
      aiSaid: [],
      aiPending: [],
      aiRefused: [],
      aiTaken: [],
      aiSequenceSeen: false,
      aiWalletStarted: false,
      markAiSaid: (stage) => set((s) => ({ aiSaid: [...(s.aiSaid ?? []), stage] })),
      setMapEventsOff: (mapEventsOff) => set({ mapEventsOff }),
      setHintsOff: (hintsOff) => set({ hintsOff }),
      portIncomePerSecond: 0,
      setPortIncome: (portIncomePerSecond) => set({ portIncomePerSecond }),
      projectsOpen: true,
      setProjectsOpen: (projectsOpen) => set({ projectsOpen }),
      touch: () => set({ lastSeenAt: Date.now() }),
      incorporate: () => set({ incorporatedAt: Date.now() }),
      reset: () => set({
        lastSeenAt: Date.now(), incorporatedAt: Date.now(), remoteBeds: null, mapChoice: null, seenProjects: [],
        portIncomePerSecond: 0, hintsDone: [], eventDirector: null, conditions: [], routes: 0, termSheet: null, termClauses: null, overflowed: false, diligence: 1, aiAt: null, aiSaid: [], aiPending: [], aiRefused: [], aiTaken: [], aiSequenceSeen: false, aiWalletStarted: false, aiMode: false, aiGoal: "grow", aiReserve: 0, aiDesksOff: [], aiWallet: 0, aiReservoirs: [], aiLattice: 0,
      }),
    }),
    {
      name: "session",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        lastSeenAt: s.lastSeenAt,
        incorporatedAt: s.incorporatedAt,
        remoteBeds: s.remoteBeds,
        mapChoice: s.mapChoice,
        seenProjects: s.seenProjects,
        projectsOpen: s.projectsOpen,
        portIncomePerSecond: s.portIncomePerSecond,
        hintsDone: s.hintsDone,
        hintsOff: s.hintsOff,
        mapEventsOff: s.mapEventsOff,
        eventDirector: s.eventDirector,
        conditions: s.conditions,
        routes: s.routes,
        termSheet: s.termSheet,
        termClauses: s.termClauses,
        overflowed: s.overflowed,
        diligence: s.diligence,
        aiAt: s.aiAt,
        aiSaid: s.aiSaid,
        aiPending: s.aiPending,
        aiRefused: s.aiRefused,
        aiTaken: s.aiTaken,
        aiSequenceSeen: s.aiSequenceSeen,
        aiWalletStarted: s.aiWalletStarted,
        aiMode: s.aiMode,
        aiGoal: s.aiGoal,
        aiReserve: s.aiReserve,
        aiDesksOff: s.aiDesksOff,
        aiShare: s.aiShare,
        aiWallet: s.aiWallet,
        aiFocus: s.aiFocus,
        aiReservoirs: s.aiReservoirs,
        aiLattice: s.aiLattice,
      }),
    },
  ),
);

/**
 * THE CONDITIONS, kept: every change made to them saved here, and whatever
 * this store is given — a load, a reset, another company — handed back.
 * @see game/conditions
 */
let sunk: readonly Condition[] | null = null;
loadConditions(useSessionStore.getState().conditions);
setConditionsSink((l) => { sunk = l; useSessionStore.setState({ conditions: l }); });
useSessionStore.subscribe((s, prev) => {
  if (s.conditions !== prev.conditions && s.conditions !== sunk) loadConditions(s.conditions);
});
