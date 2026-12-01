/**
 * THE METER'S FAULTS, held fixed: asleep with no Data Centre; the Lattice's
 * hold while away; a full reset to nought; the readouts' rate. @see aiAwake,
 * awayHoldFrom, resetAllGameStores, meterRate
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setProjectReader, type ProjectReading } from "../game/projects";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useAgentsStore } from "./agents.store";
import {
  LATTICE_AT, aiAwake, awayHoldFrom, heldAtLattice, liveMeter, meterRate, setLatticeReader, stageNow, useAiSingularityStore,
} from "./ai-singularity.store";
import { useFounderStore } from "./founder.store";
import { useGenerationStore } from "./generation.store";
import { useSessionStore } from "./session.store";

const map = (built: string[]): ProjectReading => ({ built: new Set(built) as ProjectReading["built"], away: {} });
let unwire: (() => void)[] = [];

beforeEach(() => {
  localStorage.clear();
  resetAllGameStores();
  useFounderStore.setState({ selectedFounderId: "hacker" as never });
});
afterEach(() => { for (const u of unwire) u(); unwire = []; });

describe("asleep till the Data Centre stands", () => {
  test("with a map and no Data Centre: no rise, the Tool, and the carried value kept", () => {
    unwire.push(setProjectReader(() => map([])));
    useAiSingularityStore.setState({ value: 60 });
    useAgentsStore.setState({ agents: 10, running: null });
    expect(aiAwake()).toBe(false);
    useAiSingularityStore.getState().tick(600);
    useAiSingularityStore.getState().nudge(5);
    expect(useAiSingularityStore.getState().value).toBe(60);
    expect(liveMeter()).toBe(0);
    expect(stageNow().stage).toBe("tool");
    expect(meterRate()).toBe(0);
  });

  test("the Data Centre up: awake at the carried value, and rising", () => {
    unwire.push(setProjectReader(() => map(["datacentre"])));
    useAiSingularityStore.setState({ value: 60 });
    useAgentsStore.setState({ agents: 10, running: null });
    expect(liveMeter()).toBe(60);
    expect(stageNow().stage).toBe("manager");
    useAiSingularityStore.getState().tick(60);
    expect(useAiSingularityStore.getState().value).toBeGreaterThan(60);
    expect(meterRate()).toBeGreaterThan(0);
  });

  test("with no map at all (a simulation) it is awake", () => {
    expect(aiAwake()).toBe(true);
  });
});

describe("the readouts' rate", () => {
  test("held at the Lattice it is still, not rising", () => {
    unwire.push(setLatticeReader(() => false));
    useAiSingularityStore.setState({ value: LATTICE_AT });
    useAgentsStore.setState({ agents: 30, running: null });
    expect(heldAtLattice()).toBe(true);
    expect(meterRate()).toBe(0);
  });

  test("still with no agents at all; sinking only with agents throttled", () => {
    useAiSingularityStore.setState({ value: 40 });
    useAgentsStore.setState({ agents: 0, running: null });
    expect(meterRate()).toBe(0);
    useAgentsStore.setState({ agents: 5, running: 0 });
    expect(meterRate()).toBeLessThan(0);
  });
});

describe("away, the Lattice still holds", () => {
  test("at 95 with no charge it goes no further; charged, on to 100", () => {
    expect(awayHoldFrom(LATTICE_AT)).toBe(LATTICE_AT);
    expect(awayHoldFrom(97)).toBe(97);
    useSessionStore.setState({ aiLattice: 1 });
    expect(awayHoldFrom(LATTICE_AT)).toBe(100);
  });

  test("The Model's runs have no hold", () => {
    useFounderStore.setState({ selectedFounderId: "model" as never });
    expect(awayHoldFrom(LATTICE_AT)).toBe(100);
  });
});

describe("a full reset", () => {
  test("from a full meter four sales in, back to nought and never completed", () => {
    useGenerationStore.setState({ sales: 4, generation: 3 });
    useAiSingularityStore.setState({ value: 100, everCompleted: true });
    resetAllGameStores();
    expect(useAiSingularityStore.getState().value).toBe(0);
    expect(useAiSingularityStore.getState().everCompleted).toBe(false);
    expect(useGenerationStore.getState().sales).toBe(0);
  });
});
