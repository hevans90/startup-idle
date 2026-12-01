import { describe, expect, test } from "bun:test";
import { GENERATOR_TYPES } from "../state/generators.store";
import { FOUNDERS } from "./founders.catalog";

const GEN_IDS = new Set(GENERATOR_TYPES.map((g) => g.id));

describe("FOUNDERS catalog", () => {
  test("7 founders with unique ids: six, and The Model", () => {
    expect(FOUNDERS.length).toBe(7);
    expect(new Set(FOUNDERS.map((f) => f.id)).size).toBe(FOUNDERS.length);
  });

  test("each founder has name, tagline, icon, startingCash, scalingModifier, and perks function", () => {
    for (const f of FOUNDERS) {
      expect(f.name.length).toBeGreaterThan(0);
      expect(f.tagline.length).toBeGreaterThan(0);
      expect(f.icon).toBeDefined();
      expect(typeof f.perks).toBe("function");
      expect(f.startingCash).toBeGreaterThan(0);
      expect(f.startingCash).toBeLessThanOrEqual(500);
      expect(f.scalingModifier.label.length).toBeGreaterThan(0);
      expect(f.scalingModifier.perExitDescription.length).toBeGreaterThan(0);
    }
  });

  test("perks(0) returns non-empty array for every founder", () => {
    for (const f of FOUNDERS) {
      const perks = f.perks(0);
      expect(Array.isArray(perks)).toBe(true);
      expect(perks.length).toBeGreaterThan(0);
    }
  });

  test("perks(n) returns strings for every founder", () => {
    for (const exits of [0, 1, 5]) {
      for (const f of FOUNDERS) {
        const perks = f.perks(exits);
        for (const p of perks) expect(typeof p).toBe("string");
      }
    }
  });

  test("scalingModifier.compute(0) returns valid FounderModifiers for every founder", () => {
    for (const f of FOUNDERS) {
      const mods = f.scalingModifier.compute(0, 0);
      expect(typeof mods).toBe("object");

      if (mods.costExponentReduction != null) {
        expect(mods.costExponentReduction).toBeGreaterThan(0);
        expect(mods.costExponentReduction).toBeLessThan(0.1);
      }
      if (mods.innovationLogMult != null)
        expect(mods.innovationLogMult).toBeGreaterThanOrEqual(1);
      if (mods.valuationAccrualMult != null)
        expect(mods.valuationAccrualMult).toBeGreaterThanOrEqual(1);
      if (mods.autoBuyMult != null)
        expect(mods.autoBuyMult).toBeGreaterThanOrEqual(1);
      if (mods.onlyGenerator)
        expect(GEN_IDS.has(mods.onlyGenerator)).toBe(true);

      for (const map of [mods.generatorMoneyMult, mods.generatorInnovationMult]) {
        for (const [id, v] of Object.entries(map ?? {})) {
          expect(GEN_IDS.has(id as never)).toBe(true);
          expect(v).toBeGreaterThan(0);
        }
      }
    }
  });

  test("scaling is strictly stronger at exits=3 than exits=0 for each founder (The Model's is its traits)", () => {
    for (const f of FOUNDERS.filter((f) => f.id !== "model")) {
      const m0 = f.scalingModifier.compute(0, 0);
      const m3 = f.scalingModifier.compute(3, 0);

      // At least one numeric modifier must be strictly larger (or globalMoneyMult larger).
      const keys: (keyof typeof m0)[] = [
        "innovationLogMult",
        "costExponentReduction",
        "valuationAccrualMult",
        "headcountMoneyPerEmployee",
        "globalMoneyMult",
      ];
      const generatorMultKeys: ("generatorMoneyMult" | "generatorInnovationMult")[] = [
        "generatorMoneyMult",
        "generatorInnovationMult",
      ];

      let stronger = false;
      for (const k of keys) {
        const v0 = m0[k] as number | undefined;
        const v3 = m3[k] as number | undefined;
        if (v0 != null && v3 != null && v3 > v0) { stronger = true; break; }
        if (v0 == null && v3 != null && v3 > 0) { stronger = true; break; }
      }
      if (!stronger) {
        for (const k of generatorMultKeys) {
          const map0 = m0[k] ?? {};
          const map3 = m3[k] ?? {};
          for (const id of Object.keys(map3)) {
            if ((map3[id as never] as number) > ((map0[id as never] as number) ?? 0)) {
              stronger = true; break;
            }
          }
          if (stronger) break;
        }
      }

      expect(stronger).toBe(true);
    }
  });

  test("NEET: compute(0) globalMoneyMult=1, half the way at 3 exits, never past ×3", () => {
    const neet = FOUNDERS.find((f) => f.id === "neet")!;
    expect(neet.scalingModifier.compute(0, 0).globalMoneyMult).toBe(1);
    expect(neet.scalingModifier.compute(3, 0).globalMoneyMult).toBe(2);
    expect(neet.scalingModifier.compute(1000, 0).globalMoneyMult).toBeLessThan(3);
  });

  test("every founder's exit bonus is bounded: a thousand exits buy little more than twenty", () => {
    const nums = (m: object): number[] => Object.values(m).flatMap((v) => (typeof v === "number" ? [v] : v && typeof v === "object" ? nums(v) : []));
    for (const f of FOUNDERS) {
      const at20 = nums(f.scalingModifier.compute(20, 0)), at1000 = nums(f.scalingModifier.compute(1000, 0));
      at20.forEach((v, k) => expect(at1000[k] / v).toBeLessThan(1.2));
    }
  });

  test("each curve-bending dimension is covered by at least one founder at exits=0", () => {
    const allMods = FOUNDERS.map((f) => f.scalingModifier.compute(0, 0));

    const covered = (key: string) =>
      allMods.some((m) => (m as Record<string, unknown>)[key] != null);

    for (const dim of [
      "costExponentReduction",
      "innovationLogMult",
      "valuationAccrualMult",
      "mandateCostGrowthReduction",
      "headcountMoneyPerEmployee",
      "autoBuyMult",
      "onlyGenerator",
      "generatorMoneyMult",
      "generatorInnovationMult",
      "globalMoneyMult",
    ]) {
      expect(covered(dim)).toBe(true);
    }
  });
});
