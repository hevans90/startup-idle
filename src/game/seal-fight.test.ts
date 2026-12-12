import { describe, expect, test } from "bun:test";

import { NO_EFFECTS, sealEffects } from "../home/seals";
import { BUDGET, OFF, ON, RULES, fightEvery, fightOf, holds, shown } from "./seal-fight";
import { FIREWALLS, SECONDS, turnEvery } from "./shutdown-puzzle";

describe("the fight for a seal", () => {
  test("a rule a seal, each its own, and said", () => {
    for (let n = 1; n <= 10; n++) expect(RULES[n].length).toBeGreaterThan(10);
    const only = (n: number) => { const f = fightOf(n); return [f.wakes, f.reads, f.pairs, f.review, f.fog].filter((r) => r === ON).length + (f.budget ? 1 : 0) + (f.coolant ? 1 : 0); };
    for (const n of [2, 3, 4, 5, 6, 7, 8]) expect(only(n)).toBe(1);
    expect(only(1)).toBe(0);
    expect(fightOf(9).seconds).toBeLessThan(SECONDS); expect(fightOf(9).surge).toBeGreaterThan(fightOf(2).surge);
  });

  test("the last has all of them: some from the start, the rest as its breakers are cut", () => {
    const f = fightOf(10);
    for (const r of [f.wakes, f.reads, f.pairs, f.review, f.fog]) expect(r).not.toBe(OFF);
    expect(holds(f.reads, 0)).toBe(true); expect(holds(f.fog, 0)).toBe(false); expect(holds(f.fog, 1)).toBe(true); expect(holds(f.pairs, 1)).toBe(false); expect(holds(f.pairs, 2)).toBe(true);
    expect(f.budget).toBe(BUDGET.last); expect(f.coolant).not.toBeNull();
  });

  test("harder each time it was held, and for what the broken seals cost; never fewer firewalls than none", () => {
    expect(fightOf(3, 2).pace).toBeLessThan(fightOf(3, 0).pace);
    expect(fightOf(4, 3).budget!).toBeLessThan(fightOf(4, 0).budget!); expect(fightOf(4, 99).budget).toBe(BUDGET.least);
    const all = sealEffects(9, false);
    expect(fightOf(10, 0, all).firewalls).toBe(FIREWALLS - 1); expect(fightOf(10, 0, all).pace).toBeLessThan(1);
    expect(fightOf(2, 0, { ...NO_EFFECTS, firewalls: -9 }).firewalls).toBe(0);
  });

  test("its turns: as the board's with no rule; asleep, slower, and faster than the board's by the third cut; more of them, sooner", () => {
    expect(fightEvery(fightOf(1), 0.2, 1)).toBeCloseTo(turnEvery(0.2, 1), 5);
    const wake = fightOf(2);
    expect(fightEvery(wake, 0, 0)).toBeGreaterThan(turnEvery(0, 0)); expect(fightEvery(wake, 0.5, 3)).toBeLessThan(turnEvery(0.5, 3));
    expect(fightEvery(fightOf(7), 0.3, 0)).toBeLessThan(turnEvery(0.3, 0) * 0.7);
  });

  test("in the fog: what is beside your signal, and beside the switch, and nothing else", () => {
    const yours = new Set([3 * 7 + 3]);
    expect(shown(7, 3 * 7 + 4, yours, 0)).toBe(true); expect(shown(7, 2 * 7 + 2, yours, 0)).toBe(true); expect(shown(7, 6 * 7 + 6, yours, 0)).toBe(false);
    expect(shown(7, 0, new Set(), 0)).toBe(true); expect(shown(7, 1 * 7 + 1, new Set(), 0)).toBe(true); expect(shown(7, 5 * 7, new Set(), 0)).toBe(false);
  });
});
