import { useGeneratorStore } from "../../state/generators.store";
import { useInnovationStore } from "../../state/innovation.store";
import { usePrestigeStore } from "../../state/prestige.store";
import { MANDATES, useValuationStore } from "../../state/valuation.store";
import {
  SATISFACTION_MAX,
  SATISFACTION_MIN,
  SATISFACTION_REVENUE_MULT_AT_MAX,
  SATISFACTION_REVENUE_MULT_AT_MIN,
  satisfactionRevenueMultiplier,
} from "../satisfaction";
import type { BonusStat } from "../skill-tree";
import type { BreakdownRow, ModifierBreakdown } from "./types";
import { orNone, PrestigeMods, prestigeRows, satRows } from "./utils";
import { percent, times } from "../wording";

export const NO_JUICE_ROW: BreakdownRow = {
  source: "None yet: achievements earn juice for the vape shop",
  value: "—",
  tone: "neutral",
};

export const SAT_REV_BASE =
  `Morale 0 = ×1; +${SATISFACTION_MAX} = ×${SATISFACTION_REVENUE_MULT_AT_MAX}; ` +
  `${SATISFACTION_MIN} = ×${SATISFACTION_REVENUE_MULT_AT_MIN}.`;

export function simplePrestigeEntry(
  label: string,
  stat: BonusStat,
  getMult: (m: PrestigeMods) => number,
  goodDir: "up" | "down" = "up",
): () => ModifierBreakdown {
  return () => ({
    label,
    rows: orNone(prestigeRows(stat, goodDir)),
    total: times(getMult(usePrestigeStore.getState().modifiers)),
  });
}

export function managerEntry(
  managerKey: "corpo" | "agile" | "sales",
  label: string,
): () => ModifierBreakdown {
  return () => {
    const { managers, unlocks } = useInnovationStore.getState();
    const prestige = usePrestigeStore.getState().modifiers;
    const active = !prestige.disableManagers && (unlocks.managers?.unlocked ?? false);
    const tier = managers[managerKey].tier.toNumber();
    const mult = managers[managerKey].bonusMultiplier.toNumber();
    return {
      label,
      rows: active
        ? [{ source: `Tier ${tier}`, value: times(mult), tone: "good" }]
        : [{
            source: prestige.disableManagers
              ? "Off: Bootstrapped"
              : "Not open yet",
            value: "—",
            tone: "neutral",
          }],
      total: times(active ? mult : 1),
    };
  };
}

export function juiceEntry(
  label: string,
  getBonus: () => number,
): () => ModifierBreakdown {
  return () => {
    const bonus = getBonus();
    return {
      label,
      rows: bonus > 0
        ? [{ source: "Vape achievements", value: percent(bonus * 100), tone: "good" }]
        : [NO_JUICE_ROW],
      total: times(1 + bonus),
    };
  };
}

export function mandateEntry(
  label: string,
  multiplierKey: "money" | "innovation",
  perLevelKey: "moneyMultPerLevel" | "innovationMultPerLevel",
): () => ModifierBreakdown {
  return () => {
    const { mandateLevels } = useValuationStore.getState();
    const total = useValuationStore.getState().getEconomyMultipliers()[multiplierKey];
    const rows = MANDATES.filter(
      (m) => m[perLevelKey] > 0 && mandateLevels[m.id] > 0,
    ).map((m) => ({
      source: `${m.name}, level ${mandateLevels[m.id]}`,
      value: percent(m[perLevelKey] * mandateLevels[m.id] * 100),
      tone: "good" as const,
    }));
    // BOARD SYNERGY, on what the rest come to. @see getEconomyMultipliers
    const synergy = MANDATES.find((m) => m.synergyMultPerLevel), level = synergy ? mandateLevels[synergy.id] : 0;
    if (synergy && level > 0 && rows.length)
      rows.push({ source: `${synergy.name}, level ${level}`, value: `mandates ${percent((synergy.synergyMultPerLevel ?? 0) * level * 100)}`, tone: "good" as const });
    return { label, rows: orNone(rows), total: times(total) };
  };
}

export function satisfactionRevenueEntry(
  label: string,
  genKey: "intern" | "vibe_coder" | "10x_dev",
  description: string,
): () => ModifierBreakdown {
  return () => {
    const score = useGeneratorStore.getState().satisfactionScores[genKey];
    const effScore = useGeneratorStore.getState().getEffectiveSatisfaction(genKey);
    const prestige = usePrestigeStore.getState().modifiers;
    const mult = satisfactionRevenueMultiplier(effScore);
    const tone: BreakdownRow["tone"] = mult >= 1 ? "good" : "bad";
    const rows = satRows(score, effScore, mult, tone, prestige);
    return { label, description, rows, total: times(mult) };
  };
}
