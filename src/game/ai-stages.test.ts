import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setProjectReader, type ProjectReading } from "./projects";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useAgentsStore } from "../state/agents.store";
import { HARD_TAKEOFF_AT, LATTICE_AT, setLatticeReader, stageOf, useAiSingularityStore } from "../state/ai-singularity.store";
import { ACHIEVEMENT_CATALOG } from "./achievements.catalog";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { useSessionStore } from "../state/session.store";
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

  test("at 100%: the whole map its district, every street its own; and the Lattice it is held for, till it is charged", () => {
    const { brings, takes } = stageChanges("ascension");
    expect(brings).toContain("Its district is the whole map");
    expect(takes).toEqual(["Every street is its own", `Held at ${LATTICE_AT}% till the Lattice is charged`]);
    useSessionStore.getState().setAiLattice(1);
    expect(stageChanges("ascension").takes).toEqual(["Every street is its own"]);
    useGenerationStore.setState({ machine: ["machine_k_airgap"] });
    expect(stageChanges("ascension")).toEqual({ brings: ["It asks to go"], takes: [] });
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

  test("with Hard Takeoff the next stage is the Overseer, set against the Colleague it was", () => {
    useGenerationStore.setState({ machine: ["machine_k_takeoff"] });
    useAiSingularityStore.setState({ value: 45 });
    const n = nextStage()!;
    expect([n.stage, n.from]).toEqual(["overseer", 60]);
    const { brings, takes } = stageChanges("overseer");
    expect(brings).toContain(`A job every ${INTERVAL.overseer} s with every agent powered up`);
    // What the Manager's tier would have brought comes with it.
    expect(brings).toContain("Hires on your behalf");
    expect(takes).toContain("May take idle houses and offices");
    // And the achievement unlocked there names the stage it is, with the keystone or without.
    const breach = ACHIEVEMENT_CATALOG.find((a) => a.id === "singularity_breach")!;
    expect(breach.check({ aiSingularity: HARD_TAKEOFF_AT } as never)).toBe(true);
    expect(breach.description).toContain(stageOf(HARD_TAKEOFF_AT).name);
    useGenerationStore.setState({ machine: [] });
    expect(breach.description).toContain(stageOf(HARD_TAKEOFF_AT).name);
  });

  test("no minutes to the Ascension while the Lattice will hold the meter short of it", () => {
    useAgentsStore.setState({ agents: 10, running: null });
    useAiSingularityStore.setState({ value: 85 });
    expect(nextStage()!.stage).toBe("ascension");
    expect(nextStage()!.minutes).toBeGreaterThan(0);
    let charged = false;
    unwire.push(setLatticeReader(() => charged));
    expect(meterStatus().kind).toBe("rising");
    expect(nextStage()).toMatchObject({ stage: "ascension", minutes: null });
    // A stage this side of the hold still has its time.
    useAiSingularityStore.setState({ value: 70 });
    expect(nextStage()!.stage).toBe("overseer");
    expect(nextStage()!.minutes).toBeGreaterThan(0);
    // Charged, nothing holds it.
    charged = true;
    useAiSingularityStore.setState({ value: 85 });
    expect(nextStage()!.minutes).toBeGreaterThan(0);
  });

  test("after a sale: the floor halved by Alignment, never under the inherited start", () => {
    const row = () => meterMovers().find((m) => m.startsWith("After a sale"));
    useAiSingularityStore.setState({ value: 30 });
    useGenerationStore.setState({ sales: 1 });
    expect(row()).toBe("After a sale · 40%");
    useGenerationStore.setState({ machine: ["machine_k_alignment"] });
    expect(row()).toBe("After a sale · 20%");
    useGenerationStore.setState({ machine: [], sales: 0, legacy: "merge" as never });
    useAiSingularityStore.setState({ value: 10 });
    expect(row()).toBe("After a sale · 40%");
    // As the sale itself leaves it.
    useGenerationStore.setState({ sales: 1 });
    useAiSingularityStore.getState().reset();
    expect(useAiSingularityStore.getState().value).toBe(40);
  });

  test("at nought with agents and none pushing, it does not say there are none", () => {
    useAgentsStore.setState({ agents: 10, running: 0 });
    expect(meterStatus()).toEqual({ kind: "still", text: "Still · no agents pushing" });
    useAgentsStore.setState({ agents: 0, running: null });
    expect(meterStatus()).toEqual({ kind: "still", text: "Still · no agents" });
  });
});
