import { afterEach, describe, expect, test } from "bun:test";

import { TRAIN_WORK, trainNeed } from "../game/compute";
import { MAX_SKILL, dataset } from "../game/training";
import { resetAllGameStores, resetForAscension, resetRunStores } from "../simulation/reset-game-stores";
import { useAgentsStore } from "./agents.store";
import { useAiSingularityStore } from "./ai-singularity.store";
import { useGenerationStore } from "./generation.store";
import { skillOf, training, useTrainingStore } from "./training.store";

afterEach(() => {
  resetAllGameStores();
});

const T = () => useTrainingStore.getState();

describe("training", () => {
  test("is the work of the agents put to it: a level done teaches a skill, jumps the AI and goes in the log", () => {
    useAiSingularityStore.setState({ value: 10 });
    expect(T().start("money")).toBe(true);
    T().work(TRAIN_WORK[0] - 1);
    expect(useAiSingularityStore.getState().value).toBe(10);
    expect(skillOf("money")).toBe(0);
    expect(T().share("money")).toBeCloseTo((TRAIN_WORK[0] - 1) / TRAIN_WORK[0], 9);
    T().work(1);
    expect(useAiSingularityStore.getState().value).toBe(10 + dataset("money")!.jump);
    expect(skillOf("money")).toBe(1);
    expect(useGenerationStore.getState().log.datasets.money).toBe(1);
    // And it carries on to the next level, which takes longer.
    expect(T().current?.dataset).toBe("money");
    expect(T().need("money")).toBe(TRAIN_WORK[1]);
    expect(T().share("money")).toBe(0);
  });

  test("with no curriculum, nothing is learned", () => {
    T().work(1e6);
    expect(Object.keys(T().skills)).toHaveLength(0);
  });

  test("each dataset keeps how far it had got when the curriculum changes", () => {
    T().start("money");
    T().work(100);
    T().start("town");
    T().work(50);
    T().start("money");
    expect(T().progress.money).toBe(100);
    expect(T().progress.town).toBe(50);
  });

  test("teaches three levels at most; a further pass costs the last level's and still counts", () => {
    T().start("itself");
    for (let k = 0; k < 5; k++) T().work(T().need("itself"));
    expect(skillOf("itself")).toBe(MAX_SKILL);
    expect(useGenerationStore.getState().log.datasets.itself).toBe(5);
    expect(trainNeed(7)).toBe(TRAIN_WORK[TRAIN_WORK.length - 1]);
    expect(dataset("itself")!.jump).toBeGreaterThan(dataset("money")!.jump);
  });

  test("is under way only with a curriculum and agents on it", () => {
    useAgentsStore.setState({ agents: 10, running: null, train: 0.3 });
    expect(training()).toBeNull();
    T().start("river");
    expect(training()).toBe("river");
    useAgentsStore.setState({ train: 0 });
    expect(training()).toBeNull();
  });

  test("the meter's tick does the training: so many agents, so many seconds", () => {
    useAgentsStore.setState({ agents: 10, running: null, train: 0.4 });
    T().start("town");
    useAiSingularityStore.getState().tick(60);
    expect(T().progress.town).toBe(4 * 60);
  });

  test("the skills come along through a sale, and go at an Ascension", () => {
    T().start("money");
    T().work(TRAIN_WORK[0]);
    resetRunStores();
    expect(skillOf("money")).toBe(1);
    expect(T().current?.dataset).toBe("money");
    resetForAscension();
    expect(skillOf("money")).toBe(0);
    expect(T().current).toBeNull();
  });
});
