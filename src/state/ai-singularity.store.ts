/**
 * THE SINGULARITY: how far the company's AI has got past needing it, 0 to
 * 100. It rises with every AI agent RUNNING — throttle them at the Data Centre
 * and it rises slower — and sinks slowly when nothing is pushing it. A sale
 * keeps part of it, more the more companies this generation has sold, so it
 * builds over several companies toward the Ascension.
 *
 * Its STAGES — Tool, Assistant, Colleague, Manager, Overseer — are what the
 * rest of the game reads: what the AI does on the map, what it says, how the
 * town looks. @see stageOf
 */
import { sealsNow } from "../home/seals";
import { ROGUE_METER, natureLevel } from "../game/natures";
import { create } from "zustand";
import { questMeterMult } from "../game/quests/effects";
import { createJSONStorage, persist } from "zustand/middleware";
import { usePrestigeStore } from "./prestige.store";
import { assignment, containmentNow, runningAgents, testingNow, useAgentsStore } from "./agents.store";
import { guardNeed, meterGuard, meterPush } from "../game/compute";
import { useTrainingStore } from "./training.store";
import { hasMachine, useGenerationStore } from "./generation.store";
import { useSessionStore } from "./session.store";
import { useFounderStore } from "./founder.store";
import { QUIET_MODEL, moduleLevel } from "../game/modules";
import { cultureNow } from "../game/culture-now";
import { fusionNow } from "../game/fusion";
import { projectReading } from "../game/projects";

/** How fast the meter rises with the Machine's Alignment keystone: half. @see game/machine KEYSTONES */
export const ALIGNMENT_METER = 0.5;

/** Each thing that makes the singularity come faster or slower, by name: those not at ×1 only. @see singularityMult */
export const singularityParts = (): { name: string; mult: number }[] => [
  { name: "Skill tree", mult: usePrestigeStore.getState().modifiers.singularityMult },
  { name: "Quiet Model", mult: QUIET_MODEL[moduleLevel("quiet-model")] },
  { name: "Fused traits", mult: fusionNow().meterMult },
  { name: "Alignment", mult: hasMachine("machine_k_alignment") ? ALIGNMENT_METER : 1 },
  { name: "The arc", mult: questMeterMult() },
  { name: "Culture", mult: cultureNow().meter },
  { name: "The Lattice", mult: modelLattice() },
  // A SHUTDOWN FAILED: it comes back the faster. @see game/natures
  { name: "Rogue", mult: natureLevel("rogue") ? ROGUE_METER : 1 },
  // THE SEALS BROKEN: less holds it. @see home/seals
  { name: "Broken seals", mult: sealsNow().meterRate },
  // WATCHED: the agents on oversight hold it back. @see game/compute
  { name: "Containment", mult: meterGuard(containmentNow()) },
].filter((p) => Math.abs(p.mult - 1) > 1e-9);

/** Everything that makes the singularity come faster or slower, multiplied. */
export const singularityMult = () => singularityParts().reduce((m, p) => m * p.mult, 1);

/** On The Model's own runs, nothing holds it at 95%: its Lattice, charged, speeds the meter by this instead. @see stepLattice */
export const LATTICE_MODEL = 1.25;
const modelLattice = () => (useFounderStore.getState().selectedFounderId === "model" && (useSessionStore.getState().aiLattice ?? 0) >= 1 ? LATTICE_MODEL : 1);

/** Points a second each agent running adds: ~15 over a strong run's last hour, ramping to sixteen. */
export const RATE_PER_AGENT = 0.0005;
/** Points a second the meter sinks with agents and none running: the throttle pulled right down. */
export const DECAY = 0.002;
/**
 * The share of it a sale keeps, and the floor under that: so much a sale this
 * generation, up to a cap. Tuned so a strong player ascends in about 4 sales, a
 * typical one in 5, and one who runs half the agents later still: the floor
 * does most of it — an Ascension a book. @see singularity-cadence.test.ts, plans/ascension-overhaul.md
 */
export const CARRY = 0.5;
export const FLOOR_PER_SALE = 20;
export const FLOOR_CAP = 90;

export type Stage = "tool" | "assistant" | "colleague" | "manager" | "overseer" | "ascension";

/**
 * THE LATTICE'S HOLD: where the meter stops until the AI has built and charged
 * the Lattice. The map says whether it is done, through a registered reader;
 * with none — a simulation, a test — nothing holds it. @see world/ai/lattice
 */
export const LATTICE_AT = 95;
let latticeReader: (() => boolean) | null = null;
export function setLatticeReader(read: () => boolean): () => void {
  latticeReader = read;
  return () => { if (latticeReader === read) latticeReader = null; };
}
/**
 * THE AWAY HOLD: while time away is replayed, the meter stops at the next
 * quest step — it may bring one chapter to you, never run on past it. @see
 * computeOfflineProgress, nextQuestStep
 */
let awayHold: number | null = null;
export const holdWhileAway = (at: number | null): void => { awayHold = at; };
/** Whether the away hold is on: time away is being replayed. */
export const awayHeld = (): boolean => awayHold !== null;
/** The most the meter may reach now: all the way, or, the Lattice unfinished, its hold; or the away hold — never below where it is. */
export const meterCap = (cur: number): number =>
  Math.max(cur, Math.min(!latticeReader || latticeReader() ? 100 : LATTICE_AT, awayHold ?? 100));
/**
 * AWAKE: the AI is at work only once the company's Data Centre stands. Till
 * then what the last sales carried in is kept, shown as carried, but nothing
 * moves it and nothing reads a stage off it: the builder, its memos, the
 * chapters, the sky all see the Tool. With no map — a simulation, a test —
 * it is awake. @see agentsOpen, liveMeter
 */
export const aiAwake = (): boolean => {
  const r = projectReading();
  return !r || r.built.has("datacentre");
};

/** The meter as the game reads it: its value awake, nought asleep. Displays read `value`. */
export const liveMeter = (): number => (aiAwake() ? Math.min(100, Math.max(0, useAiSingularityStore.getState().value)) : 0);

/** The stage the game is in now: the Tool while asleep. */
export const stageNow = () => stageOf(liveMeter());

/**
 * Whether the Lattice holds the meter at 95 for this company, read off the
 * stores alone — for time away, replayed before the map can say: not on The
 * Model's runs, not air-gapped, not once charged. @see setLatticeReader
 */
export const latticeHolds = (): boolean =>
  useFounderStore.getState().selectedFounderId !== "model" && !hasMachine("machine_k_airgap") && (useSessionStore.getState().aiLattice ?? 0) < 1;

/** Where the meter may get to while away from `value`: the next quest step, or no further than the Lattice's hold. */
export const awayHoldFrom = (value: number): number =>
  latticeHolds() && value >= LATTICE_AT ? Math.max(value, LATTICE_AT) : nextQuestStep(value);

/** Whether a chapter the meter has reached at this value is unanswered. None without a reader. @see chapterWaiting */
let chapterReader: ((value: number) => boolean) | null = null;
export const setChapterReader = (read: (value: number) => boolean): void => { chapterReader = read; };
/** Where the meter stops for time away begun at `value`: where it is, with a chapter waiting there already — a sleep or a reload takes it no further — or the next step. */
export const awayStopFrom = (value: number): number => (chapterReader?.(value) ? value : awayHoldFrom(value));

/** Where each stage begins. */
export const STAGES: readonly { stage: Stage; from: number; name: string }[] = [
  { stage: "tool", from: 0, name: "Tool" },
  { stage: "assistant", from: 20, name: "Assistant" },
  { stage: "colleague", from: 40, name: "Colleague" },
  { stage: "manager", from: 60, name: "Manager" },
  { stage: "overseer", from: 80, name: "Overseer" },
  { stage: "ascension", from: 100, name: "Ascension" },
];

/** Where the Overseer begins with the Machine's Hard Takeoff keystone: over the Manager, which never comes. @see game/machine KEYSTONES */
export const HARD_TAKEOFF_AT = 60;

/** Where each stage begins now: the Overseer brought forward by Hard Takeoff. */
export const stagesNow = (): readonly { stage: Stage; from: number; name: string }[] =>
  hasMachine("machine_k_takeoff") ? STAGES.map((s) => (s.stage === "overseer" ? { ...s, from: HARD_TAKEOFF_AT } : s)) : STAGES;

/** THE QUEST STEPS the meter meets: where each stage begins (a chapter each), the Lattice's hold (the finale's), the end. @see game/quests/chapters */
export const questSteps = (): number[] =>
  [...new Set([...stagesNow().map((s) => s.from).filter((f) => f > 0), LATTICE_AT, 100])].sort((a, b) => a - b);

/** The next quest step above a meter value: where the meter stops while you are away. */
export const nextQuestStep = (value: number): number => questSteps().find((f) => f > value) ?? 100;

/** Where a stage begins now. */
export const stageFrom = (stage: Stage): number => stagesNow().find((s) => s.stage === stage)!.from;

/** The stage a meter value is in. */
export function stageOf(value: number) {
  const stages = stagesNow();
  let at = stages[0];
  for (const s of stages) if (value >= s.from) at = s;
  return at;
}

/** What a sale leaves the meter at: a share of it, never under the floor this generation's sales have built. */
/**
 * Where a company's AI starts, with Inheritance bought: at the Assistant stage
 * — at the Colleague after a Merge or a Successor, and from nothing after a
 * Release or a Departed.
 * @see game/machine, game/quests/endings
 */
export const inheritedStart = (): number => {
  const legacy = useGenerationStore.getState().legacy;
  if (legacy === "release" || legacy === "departed" || legacy === "beyond") return 0;
  if (legacy === "merge" || legacy === "successor") return STAGES.find((s) => s.stage === "colleague")!.from;
  return hasMachine("machine_root") ? STAGES.find((s) => s.stage === "assistant")!.from : 0;
};

/**
 * What a sale leaves the meter at: a share of it, never under the floor this
 * generation's sales have built — the floor built `floor` as fast: half, with
 * the Machine's Alignment, whose meter is half as quick in all of it. Full, all of it.
 */
export function afterSale(value: number, sales: number, floor = 1): number {
  // Waiting at 100%, it waits through the sale. @see useAscensionUiStore
  if (value >= 100) return 100;
  return Math.min(100, Math.max(value * CARRY, Math.min(FLOOR_CAP, sales * FLOOR_PER_SALE * floor)));
}

/**
 * Points a second the meter moves by, with `pushing` agents' worth of push from
 * `owned` agents: before there are any, it holds; with none pushing — powered
 * down, or every one on oversight — it sinks.
 */
export function singularityRate(pushing: number, mult = 1, owned = pushing): number {
  return pushing > 0 ? pushing * RATE_PER_AGENT * mult : owned > 0 ? -DECAY : 0;
}

/** The agents' worth of push on the meter now: those at work and training, and what It holds, harder. @see meterPush */
export const pushingAgents = (): number => meterPush(assignment());

/**
 * Points a second the meter is MOVING by now, as the tick moves it: nought
 * asleep, full, held at its cap, or with nothing under it to sink from. What
 * every readout shows. @see tick
 */
export function meterRate(): number {
  if (!aiAwake()) return 0;
  const cur = Math.min(100, Math.max(0, useAiSingularityStore.getState().value));
  if (cur >= 100) return 0;
  const rate = singularityRate(pushingAgents(), singularityMult(), useAgentsStore.getState().agents);
  if (rate > 0 && meterCap(cur) <= cur) return 0;
  if (rate < 0 && cur <= 0) return 0;
  return rate;
}

/** Whether the meter is held at the Lattice's hold now: it would rise, and may not. @see LATTICE_AT */
export function heldAtLattice(): boolean {
  const cur = useAiSingularityStore.getState().value;
  return aiAwake() && cur >= LATTICE_AT && cur < 100 && meterCap(cur) <= cur;
}

type AiSingularityState = {
  value: number;
  /** Where this company's meter began: what the sales before it carried in. Drawn fainter. @see afterSale */
  carried: number;
  everCompleted: boolean;
  tick: (seconds: number) => void;
  /** The meter moved by `points`, between nothing and what it may reach: an agent incident. @see AGENT_INCIDENT */
  nudge: (points: number) => void;
  reset: () => void;
};

const KEY = "ai-singularity";

export const useAiSingularityStore = create<AiSingularityState>()(
  persist(
    (set, get) => ({
      value: 0,
      carried: 0,
      everCompleted: false,

      tick: (seconds) => {
        // WHAT THE AGENTS ARE PUT TO, a step of it: the ones training train, the ones watching contain —
        // the pilot's too, before any Data Centre. @see game/compute
        const a = assignment();
        if (a.train > 0) useTrainingStore.getState().work(a.train * seconds);
        useAgentsStore.getState().step(seconds);
        // ASLEEP, with no Data Centre: nothing moves it. @see aiAwake
        if (!aiAwake()) return;
        const { agents } = useAgentsStore.getState(), running = runningAgents();
        // HOW HARD THE AGENTS ARE RUN, for the behaviour log: held back with some powered down, with
        // it fully watched, or told to keep its hands off. @see BehaviourLog, handsOff
        const held = useSessionStore.getState().aiFocus === "hands-off" && useFounderStore.getState().selectedFounderId !== "model";
        // (Under a test of the watch the need is doubled, as containment reckons it. @see testingNow)
        const watched = a.running > 0 && a.guard >= guardNeed(a.running, testingNow().on);
        if (agents > 0) useGenerationStore.getState().recordRunning(seconds, running < agents || held || watched, running);
        // The skill tree's AI Hype passives and AGI-Pilled bring it on faster.
        // And the Quiet Model module, and the founder's fused tempers. @see QUIET_MODEL, game/fusion
        const rate = singularityRate(meterPush(a), singularityMult(), agents);
        const cur = Math.min(100, Math.max(0, get().value));
        // THE AI WAITS at 100%, till you begin. @see useAscensionUiStore
        if (cur >= 100) return;
        const next = Math.min(meterCap(cur), Math.max(0, cur + rate * seconds));
        if (next === cur) return;
        set({ value: next });
        if (next >= 100 && cur < 100 && !get().everCompleted) set({ everCompleted: true });
      },

      nudge: (points) => {
        if (!aiAwake()) return;
        const cur = Math.min(100, Math.max(0, get().value));
        if (cur >= 100) return;
        set({ value: Math.min(meterCap(cur), Math.max(0, cur + points)) });
      },

      // A SALE: part of it kept, over a floor this generation's sales have built.
      // A new company: what the sale kept — and, with Inheritance, never under the Assistant. @see game/machine
      reset: () => {
        const value = Math.max(inheritedStart(), afterSale(get().value, useGenerationStore.getState().sales, hasMachine("machine_k_alignment") ? ALIGNMENT_METER : 1));
        set({ value, carried: value });
      },
    }),
    {
      name: KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ value: s.value, carried: s.carried, everCompleted: s.everCompleted }),
      merge: (persisted, current) => {
        const p = persisted as { value?: number; carried?: number; everCompleted?: boolean } | null | undefined;
        const raw = p?.value;
        const value =
          typeof raw === "number" && Number.isFinite(raw)
            ? Math.min(100, Math.max(0, raw))
            : current.value;
        const carried = typeof p?.carried === "number" && Number.isFinite(p.carried) ? Math.min(value, Math.max(0, p.carried)) : 0;
        return { ...current, value, carried, everCompleted: p?.everCompleted ?? false };
      },
    }
  )
);
