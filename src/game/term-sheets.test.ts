import { afterEach, describe, expect, test } from "bun:test";

import { useAgentsStore } from "../state/agents.store";
import { useExitsStore } from "../state/exits.store";
import { useGeneratorStore } from "../state/generators.store";
import { useSessionStore } from "../state/session.store";
import { EVENT_DEFS } from "../world/events/defs";
import { cultureNow } from "./culture-now";
import { moralePartsNow } from "./morale-parts";
import { SPONSORS, SWEETENER, sponsorSaleMult, sponsorWeight, stakeOffered } from "./sponsors";
import { QUICK_SALE, TERM_SHEETS, setTermReader, termBonusNow, termNow, termSheet, termSheetsFor, termStatus, forgetRerolls, noteReroll, rerollsPaid } from "./term-sheets";

afterEach(() => {
  useSessionStore.getState().reset();
  useAgentsStore.getState().reset();
  useExitsStore.getState().setSweetener(false);
});

describe("sponsors", () => {
  test("eight, each with a house rule both ways, an event of their own and a goal that reads", () => {
    expect(SPONSORS).toHaveLength(8);
    expect(new Set(SPONSORS.map((s) => s.id)).size).toBe(8);
    expect(new Set(SPONSORS.map((s) => s.event)).size).toBe(8);
    for (const s of SPONSORS) {
      expect(s.rule.up && s.rule.down).toBeTruthy();
      expect(EVENT_DEFS[s.event]).toBeDefined();
      expect(termSheet(s.id)!.goal).toBeTruthy();
      expect(s.kicker).toBeGreaterThan(0);
      expect(s.stake).toBeGreaterThan(0);
    }
  });

  test("four are offered, the same four for the same land; a reroll draws others", () => {
    const a = termSheetsFor(1234).map((t) => t.id), b = termSheetsFor(1234).map((t) => t.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(4);
    expect(termSheetsFor(1234, 4, 1).map((t) => t.id)).not.toEqual(a);
    expect(termSheetsFor(1234, 5)).toHaveLength(5);
    const seen = new Set<string>();
    for (let seed = 1; seed < 50; seed++) for (const t of termSheetsFor(seed)) seen.add(t.id);
    expect(seen.size).toBe(TERM_SHEETS.length);
  });

  test("a reroll never deals the sponsors just on offer again, in any order", () => {
    const ids = (seed: number, n: number, r: number) => termSheetsFor(seed, n, r).map((t) => t.id).sort().join();
    // (Land 10 dealt the same four at its first reroll.)
    expect(ids(10, 4, 1)).not.toBe(ids(10, 4, 0));
    for (let seed = 1; seed <= 3000; seed++) for (const n of [4, 5]) for (let r = 1; r <= 3; r++) {
      if (ids(seed, n, r) === ids(seed, n, r - 1)) throw new Error(`seed ${seed}, ${n} offered, reroll ${r}: the same sponsors`);
    }
    // (The same land and reroll, the same ones still.)
    expect(termSheetsFor(77, 4, 2).map((t) => t.id)).toEqual(termSheetsFor(77, 4, 2).map((t) => t.id));
  });

  test("the rerolls paid for are kept for one founding, and forgotten after it", () => {
    forgetRerolls();
    expect(rerollsPaid(42)).toBe(0);
    noteReroll(42); noteReroll(42);
    expect(rerollsPaid(42)).toBe(2);
    expect(rerollsPaid(43)).toBe(0);
    forgetRerolls();
    expect(rerollsPaid(42)).toBe(0);
  });

  test("their own event comes only while they back you", () => {
    const v = { door: { x: 1, y: 1 } } as never;
    expect(EVENT_DEFS["demo-day"].where(v)).toBeNull();
    useSessionStore.getState().setTermSheet("quick");
    expect(EVENT_DEFS["demo-day"].where(v)).toEqual({ x: 1, y: 1 });
    expect(EVENT_DEFS["job-fair"].where(v)).toBeNull();
  });

  test("the house rule holds all run, on the map and on the payroll", () => {
    const before = cultureNow().buildSpeed, price = useGeneratorStore.getState().getEmployeeCostMult("intern");
    useSessionStore.getState().setTermSheet("quick");
    expect(cultureNow().buildSpeed).toBeCloseTo(before * 1.5);
    expect(useGeneratorStore.getState().getEmployeeCostMult("intern")).toBeCloseTo(price * 0.85);
    expect(moralePartsNow({}).intern.events).toBe(-6);
    useSessionStore.getState().setTermSheet(null);
    expect(cultureNow().buildSpeed).toBeCloseTo(before);
  });

  test("their weights make other events likelier", () => {
    expect(sponsorWeight("river-flood")).toBe(1);
    useSessionStore.getState().setTermSheet("harbour");
    expect(sponsorWeight("river-flood")).toBe(2);
    expect(sponsorWeight("convoy")).toBe(2);
  });

  test("their stake comes off the sale; a sweetener halves it", () => {
    const s = SPONSORS[0];
    expect(stakeOffered(s)).toBe(s.stake);
    useExitsStore.getState().setSweetener(true);
    expect(stakeOffered(s)).toBe(s.stake * SWEETENER);
    useSessionStore.setState({ termSheet: s.id, termStake: stakeOffered(s) });
    expect(sponsorSaleMult()).toBeCloseTo(1 - s.stake * SWEETENER);
  });
});

describe("goals", () => {
  test("with none signed there is no kicker", () => {
    expect(termStatus()).toBeNull();
    expect(termBonusNow()).toBe(0);
  });

  test("pay their kicker only when the goal is met", () => {
    useSessionStore.getState().setTermSheet("town");
    const stop = setTermReader(() => ({ houses: 89, wonders: 0 }));
    expect(termBonusNow()).toBe(0);
    expect(termStatus()!.progress.text).toBe("89/90 lived-in houses");
    stop();
    const stop2 = setTermReader(() => ({ houses: 90, wonders: 0 }));
    expect(termBonusNow()).toBe(termSheet("town")!.bonus);
    stop2();
  });

  test("a quick sale runs out; a patient one has to wait", () => {
    useSessionStore.setState({ termSheet: "quick", incorporatedAt: Date.now() - (2 * 3600 + 60) * 1000 });
    expect(termStatus()!.progress).toMatchObject({ met: false, text: "Too late" });
    useSessionStore.setState({ termSheet: "patient", incorporatedAt: Date.now() - 3600 * 1000 });
    expect(termStatus()!.progress.met).toBe(false);
    useSessionStore.setState({ incorporatedAt: Date.now() - 3 * 3600 * 1000 });
    expect(termStatus()!.progress.met).toBe(true);
    expect(QUICK_SALE).toBeGreaterThan(0);
  });

  test("a count reads the company", () => {
    useSessionStore.getState().setTermSheet("agents");
    useAgentsStore.setState({ agents: 16 });
    expect(termStatus()!.progress.met).toBe(true);
    useAgentsStore.getState().reset();
    expect(termStatus()!.progress.met).toBe(false);
  });

  test("how far it has come is said as finely as what is asked, and never as met before it is", () => {
    const now = termNow();
    const said = (unit: RegExp, over: Partial<typeof now>) => TERM_SHEETS.find((t) => unit.test(t.goal))!.progress({ ...now, ...over }).text;
    expect(said(/average morale/, { morale: 8.171 })).toBe("8.1/10 average morale");
    expect(said(/average morale/, { morale: 9.999 })).toBe("9.9/10 average morale");
    expect(said(/average morale/, { morale: 12 })).toBe("10/10 average morale");
    expect(said(/innovation a second/, { ips: 0.1519 })).toBe("0.15/0.2 innovation a second");
  });

  test("a sponsor no longer offered pays nothing: a run signed with them keeps no kicker or rule", () => {
    useSessionStore.getState().setTermSheet("luddite");
    expect(termStatus()).toBeNull();
    expect(sponsorSaleMult()).toBe(1);
  });
});
