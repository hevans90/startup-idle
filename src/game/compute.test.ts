import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { fightOf } from "./seal-fight";
import { SECONDS, FIREWALLS } from "./shutdown-puzzle";
import { resetAllGameStores, resetForAscension, resetRunStores } from "../simulation/reset-game-stores";
import { assignment, runningAgents, useAgentsStore, workingAgents } from "../state/agents.store";
import { RATE_PER_AGENT, DECAY, meterRate, pushingAgents, singularityMult, useAiSingularityStore } from "../state/ai-singularity.store";
import { useGenerationStore } from "../state/generation.store";
import { useInnovationStore } from "../state/innovation.store";
import { agentsOpen, rackRoom, agentsAtWork } from "./agents";
import {
  CONTAIN_SECONDS, FIGHT_TIME, FIREWALL_AT, GUARD_SHARE, IT_MOST, IT_PUSH, IT_SHARE, METER_GUARD, PILOT_AGENTS, PILOT_COST,
  TEST, WATCH_SECONDS, assign, containTarget, fightFirewalls, fightTime, guardNeed, itAgents, itShare, meterGuard, meterPush, stepContainment, stepWatch, testOf, testPeriod,
} from "./compute";
import { INHERITANCE } from "./machine";
import { sealsChanged } from "../home/seals";
import { setProjectReader } from "./projects";

let stop: (() => void) | null = null;
const map = (built: string[], powered = 0, unpowered = 0) => {
  stop?.();
  stop = setProjectReader(() => ({ built: new Set(built) as never, away: {}, racks: { powered, unpowered } }));
};
// (The seals are kept on the window's storage, and a test has no window: one that hands on the store the game's own is kept in.)
const real = globalThis.window;
beforeEach(() => {
  (globalThis as { window?: unknown }).window = { localStorage: globalThis.localStorage, location: { search: "" }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
});
const breaches = (n: number) => { if (n > 0) localStorage.setItem("home-breaches", String(n)); else localStorage.removeItem("home-breaches"); };
afterEach(() => {
  stop?.(); stop = null;
  breaches(0); localStorage.removeItem("home-horror-off"); sealsChanged();
  (globalThis as { window?: unknown }).window = real;
  resetAllGameStores();
});

describe("what the agents are put to", () => {
  test("It first, then oversight, then training, and the rest work", () => {
    expect(assign(20, { train: 0.25, guard: 0.25 }, 4)).toEqual({ running: 20, it: 4, guard: 4, train: 4, work: 8 });
    expect(assign(10, { train: 0, guard: 0 })).toEqual({ running: 10, it: 0, guard: 0, train: 0, work: 10 });
    // Asked for more than there are: oversight is filled first, and nobody is counted twice.
    const a = assign(10, { train: 0.8, guard: 0.6 });
    expect(a.guard + a.train + a.work).toBe(10);
    expect(a.guard).toBe(6);
    expect(a.train).toBe(4);
  });

  test("the split never asks for more than all of them: the share moved wins", () => {
    const s = () => useAgentsStore.getState();
    s().setSplit({ train: 0.7 });
    s().setSplit({ guard: 0.5 });
    expect(s().guard).toBe(0.5);
    expect(s().train).toBe(0.5);
    s().setSplit({ train: 0.9 });
    expect(s().train).toBe(0.9);
    expect(s().guard).toBeCloseTo(0.1, 9);
  });

  test("only those at work earn", () => {
    useAgentsStore.setState({ agents: 20, running: null, train: 0.25, guard: 0.25 });
    expect(runningAgents()).toBe(20);
    expect(workingAgents()).toBe(10);
  });
});

describe("the watch kept, and its tests", () => {
  test("the watch follows containment slowly: a minute at full is little, an hour is nearly all", () => {
    expect(stepWatch(0, 1, 90)).toBeLessThan(0.1);
    expect(stepWatch(0, 1, WATCH_SECONDS)).toBeCloseTo(1 - Math.exp(-1), 9);
    expect(stepWatch(0, 1, 3600)).toBeGreaterThan(0.98);
    expect(stepWatch(0.6, 0.6, 500)).toBeCloseTo(0.6, 9);
    expect(stepWatch(1, 0, WATCH_SECONDS)).toBeCloseTo(Math.exp(-1), 9);
  });

  test("it tests the watch from three seals, for a while at the end of each period, sooner with more seals", () => {
    expect(testOf(10_000, TEST.from - 1)).toEqual({ on: false, left: Infinity });
    const p = testPeriod(TEST.from);
    expect(p).toBe(TEST.every);
    expect(testOf(0, TEST.from)).toEqual({ on: false, left: p - TEST.lasts });
    expect(testOf(p - TEST.lasts, TEST.from)).toEqual({ on: true, left: TEST.lasts });
    expect(testOf(p - 1, TEST.from)).toEqual({ on: true, left: 1 });
    expect(testOf(p, TEST.from).on).toBe(false);
    expect(testPeriod(10)).toBeLessThan(p);
    expect(testPeriod(99)).toBe(TEST.least);
  });

  test("tested, holding it takes twice the oversight, and never more agents than there are", () => {
    expect(guardNeed(20, true)).toBe(guardNeed(20) * TEST.need);
    expect(guardNeed(2, true)).toBeLessThanOrEqual(2);
    expect(containTarget(4, 20, true)).toBe(0.5);
    expect(containTarget(4, 20)).toBe(1);
  });

  test("the store keeps both, while agents run: the watch rises with containment, and a test pulls it down", () => {
    map(["datacentre"], 2);
    breaches(4);
    useAgentsStore.setState({ agents: 20, running: null, train: 0, guard: 0.2, containment: 1, watch: 0, testClock: 0 });
    useAgentsStore.getState().step(60);
    const { watch, testClock } = useAgentsStore.getState();
    expect(watch).toBeGreaterThan(0); expect(watch).toBeLessThan(0.1);
    expect(testClock).toBe(60);
    // (Into a test: the same four agents are no longer enough, and containment falls.)
    useAgentsStore.setState({ testClock: testPeriod(4) - TEST.lasts });
    useAgentsStore.getState().step(30);
    expect(useAgentsStore.getState().containment).toBeLessThan(1);
  });
});

describe("containment", () => {
  test("holds at one with a fifth of the agents on oversight", () => {
    expect(guardNeed(0)).toBe(0);
    expect(guardNeed(3)).toBe(1);
    expect(guardNeed(24)).toBe(Math.round(24 * GUARD_SHARE));
    expect(containTarget(5, 24)).toBe(1);
    expect(containTarget(2, 20)).toBe(0.5);
    expect(containTarget(0, 20)).toBe(0);
  });

  test("comes up and falls at an even pace, and never past where it is heading", () => {
    expect(stepContainment(0, 1, CONTAIN_SECONDS / 2)).toBeCloseTo(0.5, 9);
    expect(stepContainment(0.9, 1, CONTAIN_SECONDS)).toBe(1);
    expect(stepContainment(1, 0.5, CONTAIN_SECONDS)).toBe(0.5);
    expect(stepContainment(0.4, 0.4, 100)).toBe(0.4);
  });

  test("is built by the meter's tick, and a sale starts it again", () => {
    useAgentsStore.setState({ agents: 20, running: null, guard: GUARD_SHARE });
    useAiSingularityStore.getState().tick(CONTAIN_SECONDS / 2);
    expect(useAgentsStore.getState().containment).toBeCloseTo(0.5, 9);
    useAiSingularityStore.getState().tick(CONTAIN_SECONDS);
    expect(useAgentsStore.getState().containment).toBe(1);
    resetRunStores();
    expect(useAgentsStore.getState().containment).toBe(0);
    // The split is the player's policy: it stays.
    expect(useAgentsStore.getState().guard).toBe(GUARD_SHARE);
  });

  test("slows the meter, and agents on oversight do not push it", () => {
    expect(meterGuard(0)).toBe(1);
    expect(meterGuard(1)).toBe(1 - METER_GUARD);
    useAgentsStore.setState({ agents: 20, running: null, guard: 0.5, containment: 1 });
    expect(pushingAgents()).toBe(10);
    expect(meterRate()).toBeCloseTo(10 * RATE_PER_AGENT * singularityMult(), 12);
    expect(singularityMult()).toBeCloseTo(1 - METER_GUARD, 9);
  });

  test("with every agent on oversight the meter sinks", () => {
    useAiSingularityStore.setState({ value: 50 });
    useAgentsStore.setState({ agents: 10, running: null, guard: 1 });
    expect(meterRate()).toBe(-DECAY);
  });

  test("is what the run brings to a seal fight: time, and a firewall", () => {
    expect(fightTime(0)).toBe(FIGHT_TIME.least);
    expect(fightTime(1)).toBe(FIGHT_TIME.most);
    expect(fightFirewalls(FIREWALL_AT - 0.01)).toBe(0);
    expect(fightFirewalls(FIREWALL_AT)).toBe(1);
    // Not given, it changes nothing.
    expect(fightOf(3).seconds).toBe(SECONDS);
    expect(fightOf(3, 0, undefined, 0).seconds).toBe(Math.round(SECONDS * FIGHT_TIME.least));
    expect(fightOf(3, 0, undefined, 1).seconds).toBe(Math.round(SECONDS * FIGHT_TIME.most));
    expect(fightOf(3, 0, undefined, 1).firewalls).toBe(FIREWALLS + 1);
    expect(fightOf(3, 0, undefined, 0.5).seconds).toBe(SECONDS);
  });
});

describe("It", () => {
  test("holds nothing with one seal broken, and a share for each after it, up to a most", () => {
    expect(itShare(0)).toBe(0);
    expect(itShare(1)).toBe(0);
    expect(itShare(2)).toBe(IT_SHARE);
    expect(itShare(5)).toBeCloseTo(4 * IT_SHARE, 9);
    expect(itShare(99)).toBe(IT_MOST);
  });

  test("holds fewer the better it is contained, and none at full", () => {
    expect(itAgents(25, 5, 0)).toBe(4);
    expect(itAgents(25, 5, 0.5)).toBe(2);
    expect(itAgents(25, 5, 1)).toBe(0);
  });

  test("its agents earn nothing and push the meter harder", () => {
    breaches(5);
    useAgentsStore.setState({ agents: 25, running: null });
    const a = assignment();
    expect(a.it).toBe(4);
    expect(workingAgents()).toBe(21);
    expect(meterPush(a)).toBe(21 + IT_PUSH * 4);
  });

  test("is not in the machine before the Data Centre stands, nor with the horror off", () => {
    breaches(5);
    useAgentsStore.setState({ agents: 25, running: null });
    map([]);
    expect(assignment().it).toBe(0);
    map(["datacentre"]);
    expect(assignment().it).toBe(4);
    localStorage.setItem("home-horror-off", "1");
    expect(assignment().it).toBe(0);
  });
});

describe("the pilot", () => {
  test("opens agents before the Data Centre, for its price in innovation, with room for a couple at full power", () => {
    map([]);
    expect(agentsOpen()).toBe(false);
    expect(useAgentsStore.getState().blocked()).toBe("closed");
    expect(useAgentsStore.getState().startPilot()).toBe(false);
    useInnovationStore.getState().increaseInnovation(PILOT_COST + 100);
    expect(useAgentsStore.getState().startPilot()).toBe(true);
    expect(useInnovationStore.getState().innovation.toNumber()).toBeCloseTo(100, 6);
    expect(useAgentsStore.getState().startPilot()).toBe(false);
    expect(agentsOpen()).toBe(true);
    expect(rackRoom()).toBe(PILOT_AGENTS);
    for (let k = 0; k < PILOT_AGENTS; k++) expect(useAgentsStore.getState().spinUp()).toBe(true);
    expect(useAgentsStore.getState().blocked()).toBe("no-room");
    expect(agentsAtWork(PILOT_AGENTS)).toEqual({ powered: PILOT_AGENTS, unpowered: 0 });
  });

  test("stays through a sale, and goes at an Ascension — unless the Machine's Inheritance keeps it", () => {
    map([]);
    useAgentsStore.setState({ pilot: true, agents: 2 });
    resetRunStores();
    expect(useAgentsStore.getState().agents).toBe(0);
    expect(agentsOpen()).toBe(true);
    resetForAscension();
    expect(agentsOpen()).toBe(false);
    useGenerationStore.setState({ machine: [INHERITANCE] });
    expect(agentsOpen()).toBe(true);
    expect(rackRoom()).toBe(PILOT_AGENTS);
  });

  test("asleep, its agents work and train but the meter does not move", () => {
    map([]);
    useAgentsStore.setState({ pilot: true, agents: 2, running: null });
    useAiSingularityStore.setState({ value: 30 });
    useAiSingularityStore.getState().tick(600);
    expect(useAiSingularityStore.getState().value).toBe(30);
    expect(workingAgents()).toBe(2);
  });
});
