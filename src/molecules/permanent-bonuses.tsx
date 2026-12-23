/**
 * THE PERMANENT BONUSES, on the founding screen: Equity's figure, and under it
 * — on a hover or a tap — what the tree, the juice and the mandates come to
 * together. @see FounderSelect
 */
import { percent, times } from "../game/wording";
import { usePrestigeStore } from "../state/prestige.store";
import type { PrestigeModifiers } from "../game/skill-tree";
import { useValuationStore } from "../state/valuation.store";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { PopRow } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { formatCurrency } from "../utils/money-utils";
import { HudFigure } from "./founding-shell";

type Row = { label: string; value: string; tone: "good" | "bad" };

type Juice = Pick<ReturnType<typeof useVapeAchievementsStore.getState>, "juiceMpsMultBonus" | "juiceInnovationMultBonus" | "juiceValuationMultBonus" | "juiceHireCostReduction" | "juiceEquityMultBonus">;

/** Every bonus that is not nothing, in the game's words: the mandates' part as the run applies it, Board synergy in. @see getEconomyMultipliers */
export function bonusRows(modifiers: PrestigeModifiers, juice: Juice, mandates: ReturnType<ReturnType<typeof useValuationStore.getState>["getEconomyMultipliers"]>): Row[] {
  const money = modifiers.moneyMult * modifiers.employeeOutputMult * (1 + juice.juiceMpsMultBonus) * mandates.money;
  const innovation = modifiers.innovationMult * modifiers.employeeOutputMult * (1 + juice.juiceInnovationMultBonus) * mandates.innovation;
  const equity = modifiers.equityMult * (1 + juice.juiceEquityMultBonus) * mandates.equityBoost;
  const morale = modifiers.satisfactionGainMult * mandates.satisfactionGain;
  const rows: (Row | false)[] = [
    money !== 1 && { label: "Money", value: times(money), tone: "good" },
    innovation !== 1 && { label: "Innovation", value: times(innovation), tone: "good" },
    modifiers.valuationMult * (1 + juice.juiceValuationMultBonus) !== 1 && { label: "Valuation", value: times(modifiers.valuationMult * (1 + juice.juiceValuationMultBonus)), tone: "good" },
    modifiers.hireCostMult * (1 - juice.juiceHireCostReduction) !== 1 && (() => { const v = modifiers.hireCostMult * (1 - juice.juiceHireCostReduction); return { label: "Hires", value: times(v), tone: v < 1 ? "good" : "bad" } as Row; })(),
    equity !== 1 && { label: "Equity", value: times(equity), tone: "good" },
    modifiers.autoBuyMult !== 1 && { label: "Auto-buy", value: times(modifiers.autoBuyMult), tone: "good" },
    modifiers.managerSpeedMult !== 1 && { label: "Manager speed", value: times(modifiers.managerSpeedMult), tone: "good" },
    morale !== 1 && { label: "Morale recovery", value: times(morale), tone: morale > 1 ? "good" : "bad" },
    modifiers.singularityMult !== 1 && { label: "AI meter", value: times(modifiers.singularityMult), tone: "good" },
    modifiers.internOutputMult !== 1 && { label: "Interns", value: times(modifiers.internOutputMult), tone: modifiers.internOutputMult > 1 ? "good" : "bad" },
    modifiers.headcountPerEmployee > 0 && { label: "Money per employee", value: percent(modifiers.headcountPerEmployee * 100), tone: "good" },
    modifiers.freeStartingLevels > 0 && { label: "Free interns", value: `+${modifiers.freeStartingLevels}`, tone: "good" },
    modifiers.disableManagers && { label: "Managers", value: "off", tone: "bad" },
    modifiers.satisfactionNeutralized && { label: "Morale", value: "off", tone: "bad" },
  ];
  return rows.filter((r): r is Row => !!r);
}

function useBonusRows(): Row[] {
  const modifiers = usePrestigeStore((s) => s.modifiers);
  // (Read for the redraw when a mandate is bought: the figures come from the store's own sum.)
  useValuationStore((s) => s.mandateLevels);
  const juice = useVapeAchievementsStore();
  return bonusRows(modifiers, juice, useValuationStore.getState().getEconomyMultipliers());
}

/** EQUITY, and what has been bought with it under it. */
export function EquityFigure() {
  const equity = usePrestigeStore((s) => s.equity);
  const rows = useBonusRows();
  const figure = <HudFigure label="Equity" value={formatCurrency(equity, { showDollarSign: false })} className="text-warn" />;
  if (!rows.length) return figure;
  return (
    <InfoPop placement="bottom" title="Permanent bonuses" trigger={figure}>
      <div className="flex flex-col divide-y divide-line-quiet">
        {rows.map((r) => <PopRow key={r.label} label={r.label} value={r.value} valueClass={r.tone === "good" ? "text-good" : "text-bad"} />)}
      </div>
    </InfoPop>
  );
}
