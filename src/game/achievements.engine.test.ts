import { describe, expect, test } from "bun:test";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { ACHIEVEMENT_CATALOG } from "./achievements.catalog";
import { JUICE_BRANCHES, JUICE_SHOP_UPGRADES, JUICE_TREE } from "./achievements.juice-shop";
import { achievementsNewlyMet, buildAchievementContext } from "./achievements.engine";
import { useAiSingularityStore } from "../state/ai-singularity.store";
import { FOUNDERS } from "./founders.catalog";
import { setProjectReader, type ProjectReading } from "./projects";

const zeroCtx = {
  internCount: 0,
  vibeCoderCount: 0,
  dev10xCount: 0,
  money: 0,
  mps: 0,
  innovation: 0,
  valuation: 0,
  managersUnlocked: false,
  employeeManagementUnlocked: false,
  purchasedUpgradeCount: 0,
  managerTierTotal: 0,
  aiSingularity: 0,
  exits: 0,
  allocatedNodes: 0,
  totalMandateLevels: 0,
  juiceUpgradeCount: 0,
  founderExitCounts: {} as Record<string, number>,
  wallBreaches: 0,
  wallReseals: 0,
  wallResealedAll: false,
  wallAgains: 0,
  sealHolds: 0,
  sealDiffsRead: 0,
  sealLastWon: 0,
};

describe("achievementsNewlyMet", () => {
  test("first intern when count >= 1 and not unlocked", () => {
    const ctx = { ...zeroCtx, internCount: 1 };
    const met = achievementsNewlyMet(ctx, new Set());
    expect(met.some((a) => a.id === "first_intern")).toBe(true);
  });

  test("excludes already unlocked ids", () => {
    const ctx = { ...zeroCtx, internCount: 10 };
    const met = achievementsNewlyMet(
      ctx,
      new Set(["first_intern", "intern_squad"]),
    );
    expect(met.some((a) => a.id === "first_intern")).toBe(false);
    expect(met.some((a) => a.id === "intern_squad")).toBe(false);
  });

  test("cash_titan at money threshold", () => {
    const ctx = { ...zeroCtx, money: 1e12 };
    const met = achievementsNewlyMet(ctx, new Set());
    expect(met.some((a) => a.id === "cash_titan")).toBe(true);
  });
});

describe("what the catalog counts", () => {
  const met = (over: Partial<typeof zeroCtx>, id: string) => achievementsNewlyMet({ ...zeroCtx, ...over }, new Set()).some((a) => a.id === id);
  const idOf = (name: string) => ACHIEVEMENT_CATALOG.find((a) => a.name === name)!.id;

  test("Full rig takes every vape upgrade there is", () => {
    const id = idOf("Full rig");
    expect(met({ juiceUpgradeCount: JUICE_SHOP_UPGRADES.length - 1 }, id)).toBe(false);
    expect(met({ juiceUpgradeCount: JUICE_SHOP_UPGRADES.length }, id)).toBe(true);
  });

  test("every founder is every founder on the roster, The Model too", () => {
    const id = ACHIEVEMENT_CATALOG.find((a) => a.description.startsWith("Sell at least one company with every founder"))!.id;
    const sold = (ids: string[]) => ({ founderExitCounts: Object.fromEntries(ids.map((f) => [f, 1])) });
    const roster = FOUNDERS.map((f) => f.id);
    expect(met(sold(roster.filter((f) => f !== "model")), id)).toBe(false);
    for (const out of roster) expect(met(sold(roster.filter((f) => f !== out)), id)).toBe(false);
    expect(met(sold(roster), id)).toBe(true);
  });

  test("the meter a sale carried in is nothing while the AI is asleep", () => {
    useAiSingularityStore.setState({ value: 60 });
    const unwire = setProjectReader(() => ({ built: new Set() as ProjectReading["built"], away: {} }));
    expect(buildAchievementContext().aiSingularity).toBe(0);
    unwire();
    expect(buildAchievementContext().aiSingularity).toBe(60);
    useAiSingularityStore.setState({ value: 0 });
  });
});

describe("ACHIEVEMENT_CATALOG", () => {
  test("unique ids", () => {
    const ids = ACHIEVEMENT_CATALOG.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("useVapeAchievementsStore", () => {
  test("recordAchievementUnlock is idempotent per id", () => {
    useVapeAchievementsStore.getState().reset();
    const a = useVapeAchievementsStore.getState().recordAchievementUnlock("x", 10);
    const b = useVapeAchievementsStore.getState().recordAchievementUnlock("x", 10);
    expect(a).toBe(true);
    expect(b).toBe(false);
    expect(useVapeAchievementsStore.getState().vapeJuice.toNumber()).toBe(10);
  });

  const full = (id: string) => useVapeAchievementsStore.getState().purchasedJuiceUpgradeIds.includes(id);
  const fresh = (juice: number) => { useVapeAchievementsStore.getState().clearAll(); useVapeAchievementsStore.getState().recordAchievementUnlock("seed", juice); return useVapeAchievementsStore.getState(); };

  test("a vessel part-filled gives nothing, full its bonus", () => {
    const s = fresh(500);
    expect(s.pourJuice("juice_coil_polish", 30)).toBe(30);
    expect(useVapeAchievementsStore.getState().juiceMpsMultBonus).toBe(0);
    expect(s.pourJuice("juice_coil_polish", 30)).toBe(10);
    expect(useVapeAchievementsStore.getState().juiceMpsMultBonus).toBeCloseTo(0.08, 5);
    expect(useVapeAchievementsStore.getState().vapeJuice.toNumber()).toBe(460);
    expect(full("juice_coil_polish")).toBe(true);
  });

  test("one is poured into only with the one above it full, and drained only with those below it empty", () => {
    const s = fresh(500);
    expect(s.pourJuice("juice_deep_steep", 10)).toBe(0);
    s.pourJuice("juice_coil_polish", 40);
    expect(s.pourJuice("juice_deep_steep", 10)).toBe(10);
    expect(s.drainJuice("juice_coil_polish", 40)).toBe(0);
    expect(s.drainJuice("juice_deep_steep", 99)).toBe(10);
    expect(s.drainJuice("juice_coil_polish", 40)).toBe(40);
    expect(useVapeAchievementsStore.getState().vapeJuice.toNumber()).toBe(500);
    expect(useVapeAchievementsStore.getState().juiceMpsMultBonus).toBe(0);
  });

  test("no more is poured than there is", () => {
    const s = fresh(25);
    expect(s.pourJuice("juice_coil_polish", 40)).toBe(25);
    expect(s.pourJuice("juice_coil_polish", 40)).toBe(0);
  });

  test("a save from before the still: what was bought is full, its bonuses as they were", () => {
    const merge = useVapeAchievementsStore.persist.getOptions().merge!;
    const s = merge({ purchasedJuiceUpgradeIds: ["juice_coil_polish", "juice_triple_coil"] }, useVapeAchievementsStore.getState()) as ReturnType<typeof useVapeAchievementsStore.getState>;
    expect(s.juiceFills).toEqual({ juice_coil_polish: 40, juice_triple_coil: 510 });
    expect(s.juiceMpsMultBonus).toBeCloseTo(0.38, 5);
  });

  test("Full rig can be earned: the juice of every other achievement fills each vessel in its turn, drained between, and a save keeps the count", () => {
    const rig = ACHIEVEMENT_CATALOG.find((a) => a.name === "Full rig")!;
    const s = fresh(ACHIEVEMENT_CATALOG.reduce((n, a) => n + a.juiceReward, 0) - rig.juiceReward);
    const earned = () => rig.check(buildAchievementContext());
    for (const b of JUICE_BRANCHES) {
      for (const u of JUICE_TREE[b]) { expect(earned()).toBe(false); expect(s.pourJuice(u.id, u.cost)).toBe(u.cost); }
      for (const u of [...JUICE_TREE[b]].reverse()) expect(s.drainJuice(u.id, u.cost)).toBe(u.cost);
    }
    const now = useVapeAchievementsStore.getState();
    expect(now.purchasedJuiceUpgradeIds).toEqual([]);
    expect(now.everFullJuiceUpgradeIds).toHaveLength(JUICE_SHOP_UPGRADES.length);
    expect(earned()).toBe(true);
    const { merge, partialize } = useVapeAchievementsStore.persist.getOptions();
    const back = merge!(JSON.parse(JSON.stringify(partialize!(now))), useVapeAchievementsStore.getState()) as typeof now;
    expect(back.everFullJuiceUpgradeIds).toHaveLength(JUICE_SHOP_UPGRADES.length);
    // A save from before the count was kept: those full in it.
    const old = merge!({ juiceFills: { juice_coil_polish: 40 } }, useVapeAchievementsStore.getState()) as typeof now;
    expect(old.everFullJuiceUpgradeIds).toEqual(["juice_coil_polish"]);
    useVapeAchievementsStore.getState().clearAll();
    expect(useVapeAchievementsStore.getState().everFullJuiceUpgradeIds).toEqual([]);
  });

  test("the upgrades compete: all of them come to far more than every achievement pays", () => {
    const all = JUICE_SHOP_UPGRADES.reduce((n, u) => n + u.cost, 0), paid = ACHIEVEMENT_CATALOG.reduce((n, a) => n + a.juiceReward, 0);
    expect(all).toBeGreaterThan(paid * 1.7);
  });
});

describe("the wall's achievements", () => {
  const met = (over: Partial<typeof zeroCtx>) => achievementsNewlyMet({ ...zeroCtx, ...over }, new Set()).map((a) => a.id).filter((id) => id.startsWith("wall_"));
  test("one more of the series at each of its counts, and all of it at ten", () => {
    expect(met({})).toEqual([]);
    expect(met({ wallBreaches: 1 })).toEqual(["wall_knocked"]);
    let before = 0;
    for (let n = 1; n <= 10; n++) { const now = met({ wallBreaches: n }).length; expect(now).toBeGreaterThanOrEqual(before); before = now; }
    expect(met({ wallBreaches: 10 })).toEqual(["wall_knocked", "wall_twice", "wall_stirring", "wall_half", "wall_seen", "wall_last_seal", "wall_down"]);
  });
  test("pressing again, and putting it back, are their own", () => {
    expect(met({ wallAgains: 1 })).toEqual(["wall_again"]);
    expect(met({ sealHolds: 1 })).toEqual(["wall_held"]);
    expect(met({ sealHolds: 5 })).toEqual(["wall_held", "wall_held_five"]);
    expect(met({ sealDiffsRead: 8 })).toEqual(["wall_read", "wall_read_all"]);
    expect(met({ sealLastWon: 1 })).toEqual(["wall_last_held"]);
    expect(met({ wallReseals: 1 })).toEqual(["wall_resealed"]);
    expect(met({ wallReseals: 1, wallResealedAll: true })).toEqual(["wall_resealed", "wall_resealed_all"]);
  });
});
