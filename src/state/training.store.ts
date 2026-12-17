/**
 * TRAINING: the dataset the model is being trained on — its CURRICULUM — how
 * far each dataset's next level has got, in agent-seconds, and THE SKILLS
 * learned, a level a dataset. The agents assigned to training do the work:
 * more of them, sooner. A level done, the skill goes up, the singularity
 * jumps and the behaviour log is told; the curriculum carries on to the next.
 *
 * The skills are the model's: they come along through a sale, and go with it
 * at the Ascension. @see game/training, game/compute, assignment
 */
import { dataPlantJump, dataPlantSpeed } from "../game/processors";
import { TRUTH_JUMP, TRUTH_SPEED, resetGroundTruth, spendGroundTruth, truthShare } from "../game/ground-truth";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { FARM_TRAINING, MAX_FARMS, MAX_SKILL, TRAINING_SECONDS, dataset, type DatasetId } from "../game/training";
import { projectReading } from "../game/projects";
import { trainNeed } from "../game/compute";

/** The GPU farms standing, each a run the quicker. @see FARM_TRAINING */
export const farmSpeed = () => 1 + FARM_TRAINING * Math.min(MAX_FARMS, projectReading()?.farms ?? 0);
import { aiAwake, meterCap, useAiSingularityStore } from "./ai-singularity.store";
import { PRE_TRAINED, moduleLevel } from "../game/modules";
import { fusionNow } from "../game/fusion";
import { cultureNow } from "../game/culture-now";
import { useGeneratorStore } from "./generators.store";
import { useGenerationStore } from "./generation.store";
import { assignment } from "./agents.store";

type TrainingState = {
  /** The curriculum: the dataset the training agents work on, or none. */
  current: { dataset: DatasetId } | null;
  /** Agent-seconds done toward each dataset's next level. */
  progress: Partial<Record<DatasetId, number>>;
  /** Levels learned this generation, by dataset. */
  skills: Partial<Record<DatasetId, number>>;
  /** What every multiplier makes of a standard run's length, seconds: the shorter, the faster training goes. */
  seconds: () => number;
  /** How fast training goes against its base pace. */
  speed: () => number;
  /** Agent-seconds a dataset's next level takes, and how far it has got, nought to one. */
  need: (id: DatasetId) => number;
  share: (id: DatasetId) => number;
  /** Set the curriculum, or clear it. Whether it was set. */
  start: (id: DatasetId | null) => boolean;
  /** So many agent-seconds of training done on the curriculum: levels finished as they are reached. */
  work: (agentSeconds: number, now?: number) => void;
  /** A sale: the skills, the curriculum and its progress all stay. */
  newCompany: () => void;
  /** An Ascension, or a new game: everything forgotten. */
  reset: () => void;
};

export const useTrainingStore = create<TrainingState>()(
  persist(
    (set, get) => ({
      current: null,
      progress: {},
      skills: {},
      // Shorter with the Pre-trained module and Ego fused in, the data plants busy, and Self-Improving. @see dataPlantSpeed
      // (And ground truth banked by the farms' drones. @see groundTruth)
      seconds: () => (TRAINING_SECONDS * PRE_TRAINED[moduleLevel("pre-trained")] * fusionNow().trainingTimeMult) / dataPlantSpeed() / cultureNow().trainingSpeed / farmSpeed() / (1 + TRUTH_SPEED * truthShare()),
      speed: () => TRAINING_SECONDS / get().seconds(),
      need: (id) => trainNeed(get().skills[id] ?? 0),
      share: (id) => Math.min(1, (get().progress[id] ?? 0) / get().need(id)),
      start: (id) => {
        if (id !== null && !dataset(id)) return false;
        set({ current: id ? { dataset: id } : null });
        return true;
      },
      work: (agentSeconds, now = Date.now()) => {
        const c = get().current;
        if (!c || !(agentSeconds > 0)) return;
        const d = dataset(c.dataset);
        if (!d) return;
        let done = (get().progress[d.id] ?? 0) + agentSeconds * get().speed();
        // (Never more than a few levels a step: a long gap is made up in chunks. @see computeOfflineProgress)
        for (let k = 0; k < 8 && done >= get().need(d.id); k++) {
          done -= get().need(d.id);
          set((s) => ({ skills: { ...s.skills, [d.id]: Math.min(MAX_SKILL, (s.skills[d.id] ?? 0) + 1) } }));
          // GROUND TRUTH, spent on the level done: its jump the further. @see spendGroundTruth
          const truth = spendGroundTruth();
          // Its jump, the AI awake: a level learned with no Data Centre moves nothing. @see aiAwake
          if (aiAwake()) useAiSingularityStore.setState((s) => ({ value: Math.min(meterCap(s.value), s.value + d.jump * fusionNow().trainingJumpMult * dataPlantJump() * (1 + TRUTH_JUMP * truth)) }));
          useGenerationStore.getState().recordTraining(d.id);
          // SELF-IMPROVING'S RULE: every card a rank up, a while. @see SURGE_SECONDS
          if (cultureNow().surge) useGeneratorStore.getState().surgeDeck(now);
        }
        set((s) => ({ progress: { ...s.progress, [d.id]: done } }));
      },
      newCompany: () => { resetGroundTruth(); },
      reset: () => { resetGroundTruth(); set({ current: null, progress: {}, skills: {} }); },
    }),
    {
      name: "training",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ current: s.current, progress: s.progress, skills: s.skills }),
      // A SAVE FROM BEFORE: a run on a clock becomes the curriculum, its time left forgotten.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<TrainingState>;
        return { ...current, current: p.current?.dataset && dataset(p.current.dataset) ? { dataset: p.current.dataset } : null, progress: p.progress ?? {}, skills: p.skills ?? {} };
      },
    },
  ),
);

/** The dataset being trained on now, or null: a curriculum set, and agents on it. */
export function training(): DatasetId | null {
  const c = useTrainingStore.getState().current;
  return c && assignment().train > 0 ? c.dataset : null;
}

/** The level of a dataset's skill the model has learned, 0–3. */
export const skillOf = (id: DatasetId): number => useTrainingStore.getState().skills?.[id] ?? 0;
