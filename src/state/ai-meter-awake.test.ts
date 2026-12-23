/**
 * THE METER'S FAULTS, held fixed: asleep with no Data Centre; the Lattice's
 * hold while away; a full reset to nought; the readouts' rate. @see aiAwake,
 * awayHoldFrom, resetAllGameStores, meterRate
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { setProjectReader, type ProjectReading } from "../game/projects";
import { TEST, guardNeed, testPeriod } from "../game/compute";
import { resetAllGameStores, resetRunStores } from "../simulation/reset-game-stores";
import { assignment, testingNow, useAgentsStore } from "./agents.store";
import { useCalendarStore } from "./calendar.store";
import { useCounterStore } from "./counter.store";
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

  test("the culture deck's journal is empty again", () => {
    useGenerationStore.getState().discover(["x" as never]);
    resetAllGameStores();
    expect(useGenerationStore.getState().discovered).toEqual([]);
  });

  test("the calendar is back in its first year, its seasons running", () => {
    useCalendarStore.getState().setYear(6.4);
    useCalendarStore.getState().setRunning(false);
    resetAllGameStores();
    expect(useCalendarStore.getState().at).not.toBeNull();
    expect(useCalendarStore.getState().real()).toBeLessThan(0.01);
  });
});

describe("a company sold", () => {
  test("takes the AI's open counter with it: what it names was the last map's", () => {
    useCounterStore.getState().raise({ x: 3, y: 4 }, { at: { x: 5, y: 6 }, def: "office-intern", into: "node", why: "" });
    expect(useCounterStore.getState().open).not.toBeNull();
    resetRunStores();
    expect(useCounterStore.getState().open).toBeNull();
  });
});

describe("the behaviour log, under a test of the watch", () => {
  afterEach(() => { delete (globalThis as { window?: unknown }).window; localStorage.removeItem("home-breaches"); resetAllGameStores(); });

  test("a watch that meets the plain need and not the test's is not fully watched", () => {
    // (Three seals broken, from when It tests the watch: the count is the window's to keep. @see breachCount)
    (globalThis as { window?: unknown }).window = { localStorage, location: { search: "" } };
    localStorage.setItem("home-breaches", "3");
    const agents = 20;
    useAgentsStore.setState({ agents, running: null, train: 0, guard: guardNeed(agents) / agents, testClock: 0 });
    expect(assignment().guard).toBe(guardNeed(agents));
    const log = () => useGenerationStore.getState().log;
    // Before the test: watched, so held back.
    useAiSingularityStore.getState().tick(1);
    expect(log().throttled).toBe(1);
    expect(log().full).toBe(0);
    // Into the test: the need doubles, and the same watch is half of it.
    useAgentsStore.setState({ testClock: testPeriod(3) - TEST.lasts });
    expect(testingNow().on).toBe(true);
    useAiSingularityStore.getState().tick(1);
    expect(log().throttled).toBe(1);
    expect(log().full).toBe(1);
  });
});
