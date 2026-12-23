import { wallRecord } from "../home/breaches";
import { diffsRead, holdsEver, lastWon } from "../home/seals";
import { liveMeter } from "../state/ai-singularity.store";
import { report } from "../state/comms.store";
import { exitsMade, useExitsStore } from "../state/exits.store";
import { useGeneratorStore } from "../state/generators.store";
import {
  ManagerKeyValues,
  useInnovationStore,
} from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useUpgradeStore } from "../state/upgrades.store";
import { useValuationStore } from "../state/valuation.store";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import {
  ACHIEVEMENT_CATALOG,
  type AchievementContext,
  type AchievementDef,
} from "./achievements.catalog";

export function buildAchievementContext(): AchievementContext {
  const gens = useGeneratorStore.getState().generators;
  const intern = gens.find((g) => g.id === "intern")?.amount ?? 0;
  const vibe = gens.find((g) => g.id === "vibe_coder")?.amount ?? 0;
  const dev10 = gens.find((g) => g.id === "10x_dev")?.amount ?? 0;
  const innovationState = useInnovationStore.getState();
  const unlocks = innovationState.unlocks;
  const managerTierTotal = ManagerKeyValues.reduce(
    (sum, k) => sum + innovationState.managers[k].tier.floor().toNumber(),
    0,
  );

  const prestigeState = usePrestigeStore.getState();
  const valuationState = useValuationStore.getState();
  const totalMandateLevels = Object.values(valuationState.mandateLevels).reduce(
    (sum, lv) => sum + lv,
    0,
  );

  const exitRecords = useExitsStore.getState().exits;
  const founderExitCounts: Record<string, number> = {};
  for (const [id, record] of Object.entries(exitRecords)) {
    founderExitCounts[id] = record.count;
  }

  return {
    internCount: intern,
    vibeCoderCount: vibe,
    dev10xCount: dev10,
    money: useMoneyStore.getState().money.toNumber(),
    mps: useGeneratorStore.getState().getMoneyPerSecond(),
    innovation: innovationState.innovation.toNumber(),
    valuation: valuationState.valuation.toNumber(),
    managersUnlocked: unlocks.managers?.unlocked ?? false,
    employeeManagementUnlocked: unlocks.employeeManagement?.unlocked ?? false,
    purchasedUpgradeCount: useUpgradeStore.getState().unlockedUpgradeIds.length,
    managerTierTotal,
    // The meter as the game reads it: nought asleep, whatever the last sales carried in. @see liveMeter
    aiSingularity: liveMeter(),
    exits: exitsMade(prestigeState.exits),
    allocatedNodes: prestigeState.allocated.length,
    totalMandateLevels,
    // Every one ever full, not those full now: the juice there is fills about half of them at a time. @see JUICE_TREE
    juiceUpgradeCount:
      useVapeAchievementsStore.getState().everFullJuiceUpgradeIds.length,
    founderExitCounts,
    wallBreaches: wallRecord().most,
    wallReseals: wallRecord().reseals,
    wallResealedAll: wallRecord().resealedAll,
    wallAgains: wallRecord().agains,
    sealHolds: holdsEver(),
    sealDiffsRead: diffsRead(),
    sealLastWon: lastWon(),
  };
}

/** Achievements whose condition passes and are not in `unlockedIds` (for tests / batching). */
export function achievementsNewlyMet(
  ctx: AchievementContext,
  unlockedIds: ReadonlySet<string>,
): AchievementDef[] {
  return ACHIEVEMENT_CATALOG.filter(
    (ach) => !unlockedIds.has(ach.id) && ach.check(ctx),
  );
}

/**
 * Checks catalog against ctx; unlocks grant juice once. Shows a report per
 * new unlock — or, with `batch` (the first check on load, what was earned
 * while away), one report listing them all.
 */
export function evaluateAchievements(
  ctx: AchievementContext = buildAchievementContext(),
  { batch = false }: { batch?: boolean } = {},
): void {
  const unlocked = new Set(
    useVapeAchievementsStore.getState().unlockedAchievementIds,
  );

  const earned: { name: string; juiceReward: number }[] = [];
  for (const ach of achievementsNewlyMet(ctx, unlocked)) {
    const isNew = useVapeAchievementsStore
      .getState()
      .recordAchievementUnlock(ach.id, ach.juiceReward);
    if (isNew) {
      unlocked.add(ach.id);
      if (batch) earned.push(ach);
      else report(`${ach.name} (+${ach.juiceReward} juice)`, { title: "Achievement unlocked" });
    }
  }
  if (earned.length === 1) report(`${earned[0].name} (+${earned[0].juiceReward} juice)`, { title: "Achievement unlocked" });
  else if (earned.length > 1) {
    const juice = earned.reduce((n, a) => n + a.juiceReward, 0);
    report(`${earned.map((a) => a.name).join(" · ")} (+${juice} juice)`, { title: `While you were away: ${earned.length} achievements` });
  }
}
