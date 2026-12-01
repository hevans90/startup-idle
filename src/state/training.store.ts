/**
 * THE TRAINING RUN under way, if there is one: what it is trained on, and
 * when it ends; and THE SKILLS the AI has learned this company, a level a
 * dataset. Kept with the run, and cleared at a sale: a new company is a new
 * upbringing. When a run ends the skill goes up, the singularity jumps and
 * the behaviour log is told. @see game/training
 */
import { dataPlantJump, dataPlantSpeed } from "../game/processors";
import { TRUTH_JUMP, TRUTH_SPEED, resetGroundTruth, spendGroundTruth, truthShare } from "../game/ground-truth";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { FARM_TRAINING, MAX_FARMS, MAX_SKILL, TRAINING_SECONDS, dataset, type DatasetId } from "../game/training";
import { projectReading } from "../game/projects";

/** The GPU farms standing, each a run the quicker. @see FARM_TRAINING */
export const farmSpeed = () => 1 + FARM_TRAINING * Math.min(MAX_FARMS, projectReading()?.farms ?? 0);
import { aiAwake, meterCap, useAiSingularityStore } from "./ai-singularity.store";
import { PRE_TRAINED, moduleLevel } from "../game/modules";
import { fusionNow } from "../game/fusion";
import { cultureNow } from "../game/culture-now";
import { useGeneratorStore } from "./generators.store";
import { useGenerationStore } from "./generation.store";

type TrainingState = {
  /** The run under way; `truth`, how full the ground-truth bank was when it started. @see spendGroundTruth */
  current: { dataset: DatasetId; endsAt: number; truth?: number } | null;
  /** Levels learned this company, by dataset. */
  skills: Partial<Record<DatasetId, number>>;
  /** Why a run cannot start now, or null if it can. */
  blocked: () => "running" | null;
  /** How long the next run lasts, seconds. */
  seconds: () => number;
  /** Start a run on a dataset. Whether it started. */
  start: (id: DatasetId, now?: number) => boolean;
  /** Finish the run if its time is up: the skill, the jump, and the log. */
  tick: (now?: number) => void;
  reset: () => void;
};

export const useTrainingStore = create<TrainingState>()(
  persist(
    (set, get) => ({
      current: null,
      skills: {},
      // Shorter with the Pre-trained module and Ego fused in, the data plants busy, and Self-Improving. @see dataPlantSpeed
      // (And ground truth banked by the farms' drones. @see groundTruth)
      seconds: () => (TRAINING_SECONDS * PRE_TRAINED[moduleLevel("pre-trained")] * fusionNow().trainingTimeMult) / dataPlantSpeed() / cultureNow().trainingSpeed / farmSpeed() / (1 + TRUTH_SPEED * truthShare()),
      blocked: () => (get().current ? "running" : null),
      start: (id, now = Date.now()) => {
        if (get().blocked() || !dataset(id)) return false;
        const secs = get().seconds();
        const truth = spendGroundTruth();
        set({ current: { dataset: id, endsAt: now + secs * 1000, ...(truth > 0 ? { truth } : {}) } });
        return true;
      },
      tick: (now = Date.now()) => {
        const c = get().current;
        if (!c || now < c.endsAt) return;
        set((s) => ({ current: null, skills: { ...s.skills, [c.dataset]: Math.min(MAX_SKILL, (s.skills[c.dataset] ?? 0) + 1) } }));
        const d = dataset(c.dataset);
        // Its jump, the AI awake: a run finished with the Data Centre gone moves nothing. @see aiAwake
        if (d && aiAwake()) useAiSingularityStore.setState((s) => ({ value: Math.min(meterCap(s.value), s.value + d.jump * fusionNow().trainingJumpMult * dataPlantJump() * (1 + TRUTH_JUMP * (c.truth ?? 0))) }));
        useGenerationStore.getState().recordTraining(c.dataset);
        // SELF-IMPROVING'S RULE: every card a rank up, a while. @see SURGE_SECONDS
        if (cultureNow().surge) useGeneratorStore.getState().surgeDeck(now);
      },
      reset: () => { resetGroundTruth(); set({ current: null, skills: {} }); },
    }),
    {
      name: "training",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ current: s.current, skills: s.skills }),
    },
  ),
);

/** The dataset being trained on now, or null. */
export function training(now = Date.now()): DatasetId | null {
  const c = useTrainingStore.getState().current;
  return c && now < c.endsAt ? c.dataset : null;
}

/** The level of a dataset's skill the AI has learned this company, 0–3. */
export const skillOf = (id: DatasetId): number => useTrainingStore.getState().skills?.[id] ?? 0;
