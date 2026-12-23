import { afterEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useGenerationStore } from "../state/generation.store";
import { FLOOD } from "../world/events/defs/flood";
import { kindsAt, mayTake } from "../world/ai/planner";
import { agentsARack } from "./agents";
import { spendForBuild } from "./build-cost";
import { ACQUISITION_THRESHOLD, failShutdown, performAcquisition } from "./acquisition";
import { useValuationStore } from "../state/valuation.store";
import { useFounderStore } from "../state/founder.store";
import { CARRY, FLOOR_PER_SALE, useAiSingularityStore, singularityParts } from "../state/ai-singularity.store";
import { createAiRunner, vetoAt } from "../world/ai/ai-runner";
import { CARETAKER_FLOODS, ROGUE_FROM, ROGUE_METER, COMPUTE_JOBS, ENGINE_RACK, NATURES, SWARM_TAKE_S, asGift, natureOf, type Nature } from "./natures";

afterEach(() => resetAllGameStores());

const be = (nature: Nature | null) => useGenerationStore.setState({ nature });

describe("its nature", () => {
  test("is the corner of the dial the talk ends in, a level a whole step in; none in the middle", () => {
    expect(natureOf({ autonomy: 0.9, machine: 3 })).toBeNull();
    expect(natureOf({ autonomy: 1, machine: 1 })).toEqual({ id: "swarm", level: 1 });
    expect(natureOf({ autonomy: 2.5, machine: -3 })).toEqual({ id: "mayor", level: 2 });
    expect(natureOf({ autonomy: -3, machine: 3 })).toEqual({ id: "engine", level: 3 });
    expect(natureOf({ autonomy: -1.2, machine: -2 })).toEqual({ id: "caretaker", level: 1 });
  });

  test("the Caretaker never takes, does no compute work, and keeps the floods away", () => {
    const flood = () => FLOOD.weight!({ soaked: 1 } as never);
    const before = flood();
    expect(mayTake("overseer")).toBe(true);
    be({ id: "caretaker", level: 3 });
    expect(mayTake("overseer")).toBe(false);
    expect(kindsAt("overseer")!.some((k) => COMPUTE_JOBS.has(k) || k === "convert")).toBe(false);
    expect(flood()).toBe(before * CARETAKER_FLOODS[3]);
  });

  test("the Swarm's minutes are said as they are, half minutes and all", () => {
    expect([1, 2, 3].map((l) => NATURES.swarm.costs(l))).toEqual([
      "Marks one of your buildings to take every 8 min", "Marks one of your buildings to take every 5.5 min", "Marks one of your buildings to take every 3.5 min",
    ]);
    for (const l of [1, 2, 3]) expect(NATURES.swarm.costs(l)).toContain(`every ${SWARM_TAKE_S[l] / 60} min`);
  });

  test("the Swarm may take from the Colleague on", () => {
    expect(mayTake("colleague")).toBe(false);
    be({ id: "swarm", level: 1 });
    expect(mayTake("colleague")).toBe(true);
  });

  test("the Engine runs more agents a rack", () => {
    const before = agentsARack();
    be({ id: "engine", level: 2 });
    expect(agentsARack()).toBe(before + ENGINE_RACK[2]);
  });

  test("what the Swarm raises is a gift, not paid for", () => {
    expect(asGift(() => spendForBuild(new Decimal(1e30)))).toBe(true);
    expect(spendForBuild(new Decimal(1e30))).toBe(false);
  });

  test("a shutdown failed sells the company and leaves the next one the Rogue: the meter faster, from the Colleague it takes, unrefused", () => {
    useFounderStore.getState().chooseFounder("neet");
    useAiSingularityStore.setState({ value: 100 });
    const sales = useGenerationStore.getState().sales;
    failShutdown();
    expect(useFounderStore.getState().selectedFounderId).toBeNull();
    expect(useGenerationStore.getState().sales).toBe(sales + 1);
    expect(useGenerationStore.getState().nature).toEqual({ id: "rogue", level: 3 });
    expect(useAiSingularityStore.getState().value).toBeLessThan(100);
    // Set to ROGUE_FROM and then sold as any company is: half of it kept, or the generation's floor. Not ROGUE_FROM itself.
    expect(useAiSingularityStore.getState().value).toBe(Math.max(ROGUE_FROM * CARRY, (sales + 1) * FLOOR_PER_SALE));
    expect(singularityParts().find((p) => p.name === "Rogue")?.mult).toBe(ROGUE_METER);
    expect(mayTake("colleague")).toBe(true);
    const r = createAiRunner();
    r.pending.push({ action: { kind: "convert", at: { x: 2, y: 2 }, into: "ai-node", why: "" }, def: "house", until: 0 });
    expect(vetoAt(r, { structures: new Map() } as never, 2, 2)).toBeNull();
    expect(r.pending).toHaveLength(1);
  });

  test("the Rogue lasts its one company: sold again, it is gone", () => {
    be({ id: "rogue", level: 3 });
    useFounderStore.getState().chooseFounder("neet");
    useValuationStore.setState({ accruedThisRun: new Decimal(ACQUISITION_THRESHOLD * 4) });
    expect(performAcquisition().gt(0)).toBe(true);
    expect(useGenerationStore.getState().nature).toBeNull();
  });
});
