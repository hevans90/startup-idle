import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setProjectReader, type ProjectReading } from "./projects";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useAgentsStore } from "../state/agents.store";
import { LATTICE_AT, setLatticeReader, useAiSingularityStore } from "../state/ai-singularity.store";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { DISTRICT_RADIUS } from "../world/ai/district";
import { INTERVAL } from "../world/ai/planner";
import { meterMovers, meterStatus, nextStage, stageChanges } from "./ai-stages";

let unwire: (() => void)[] = [];
beforeEach(() => {
  localStorage.clear();
  resetAllGameStores();
  useFounderStore.setState({ selectedFounderId: "hacker" as never });
});
afterEach(() => { for (const u of unwire) u(); unwire = []; });

describe("what each stage brings and takes, off the game's own numbers", () => {
  test("the Colleague: its district and its pace, as the planner and district have them", () => {
    const { brings, takes } = stageChanges("colleague");
    expect(brings).toContain(`Its district reaches ${DISTRICT_RADIUS.colleague} tiles`);
    expect(brings).toContain(`A job every ${INTERVAL.colleague} s with every agent powered up`);
    expect(brings).toContain("Zones lots");
    expect(takes).toEqual([]);
  });

  test("the Manager takes; the Overseer holds the streets", () => {
    expect(stageChanges("manager").takes).toContain("May take idle houses and offices");
    expect(stageChanges("manager").brings).toContain(`A job every ${INTERVAL.manager} s with every agent powered up`);
    expect(stageChanges("overseer").takes).toContain("Its district's streets are its own");
    expect(stageChanges("overseer").takes).not.toContain("May take idle houses and offices");
  });

  test("aligned, it never takes nor holds the streets", () => {
    useGenerationStore.setState({ machine: ["machine_root", "machine_k_alignment"] });
    expect(stageChanges("manager").takes).toEqual([]);
    expect(stageChanges("overseer").takes).toEqual([]);
  });

  test("air-gapped, it says so and nothing else", () => {
    useGenerationStore.setState({ machine: ["machine_k_airgap"] });
    expect(stageChanges("manager")).toEqual({ brings: ["Air-gapped: it stays off the map"], takes: [] });
  });
});

describe("the status line", () => {
  test("one of each, as the meter stands", () => {
    unwire.push(setProjectReader(() => ({ built: new Set() as ProjectReading["built"], away: {} })));
    expect(meterStatus().kind).toBe("asleep");
    for (const u of unwire) u();
    unwire = [];
    useAiSingularityStore.setState({ value: 50 });
    expect(meterStatus().kind).toBe("still");
    useAgentsStore.setState({ agents: 10, running: null });
    expect(meterStatus().kind).toBe("rising");
    expect(meterStatus().text).toMatch(/^\+\d\.\d\d\/min$/);
    useAgentsStore.setState({ agents: 10, running: 0 });
    expect(meterStatus().kind).toBe("sinking");
    unwire.push(setLatticeReader(() => false));
    useAgentsStore.setState({ agents: 10, running: null });
    useAiSingularityStore.setState({ value: LATTICE_AT });
    expect(meterStatus().kind).toBe("held");
    useAiSingularityStore.setState({ value: 100 });
    expect(meterStatus().kind).toBe("waiting");
  });

  test("the next stage, and the time to it at this rate", () => {
    useAiSingularityStore.setState({ value: 55 });
    useAgentsStore.setState({ agents: 10, running: null });
    const n = nextStage()!;
    expect(n.stage).toBe("manager");
    expect(n.minutes).toBeGreaterThan(0);
    expect(meterMovers()[0]).toMatch(/^10 agents at work and training/);
  });
});
