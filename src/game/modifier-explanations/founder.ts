import { useFounderStore } from "../../state/founder.store";
import { useGeneratorStore } from "../../state/generators.store";
import { usePrestigeStore } from "../../state/prestige.store";
import type { BreakdownRow, ModifierBreakdown } from "./types";
import { titled } from "./utils";
import { percent, times } from "../wording";
import { fusionNow } from "../fusion";

export const entries: Record<string, () => ModifierBreakdown> = {
  founderGlobalMoney: () => {
    const mult = useFounderStore.getState().globalMoneyMult;
    return {
      label: titled("Money", "founder"),
      rows: mult !== 1
        ? [{ source: "Founder", value: times(mult), tone: mult > 1 ? "good" : "bad" }]
        : [{ source: "None from this founder", value: "—", tone: "neutral" }],
      total: times(mult),
    };
  },

  founderValuation: () => {
    const own = useFounderStore.getState().valuationAccrualMult;
    const bound = fusionNow().valuationMult;
    const rows: BreakdownRow[] = [];
    if (own !== 1) rows.push({ source: "Founder", value: times(own), tone: own > 1 ? "good" : "bad" });
    if (bound !== 1) rows.push({ source: "Bound by the AI's books", value: times(bound), tone: "good" });
    if (!rows.length) rows.push({ source: "None from this founder", value: "—", tone: "neutral" });
    return { label: titled("Valuation", "founder"), rows, total: times(own * bound) };
  },

  headcountMoney: () => {
    const founder = useFounderStore.getState();
    const prestige = usePrestigeStore.getState().modifiers;
    const totalEmployees = useGeneratorStore
      .getState()
      .generators.reduce((n, g) => n + g.amount, 0);
    const rate = founder.headcountMoneyPerEmployee + prestige.headcountPerEmployee;
    const total = 1 + rate * totalEmployees;
    const rows: BreakdownRow[] = [];
    if (founder.headcountMoneyPerEmployee > 0)
      rows.push({
        source: `Founder: ${percent(founder.headcountMoneyPerEmployee * 100)} an employee`,
        value: "",
        tone: "neutral",
      });
    if (prestige.headcountPerEmployee > 0)
      rows.push({
        source: `Skill tree: ${percent(prestige.headcountPerEmployee * 100)} an employee`,
        value: "",
        tone: "neutral",
      });
    rows.push({
      source: `${totalEmployees} employees × ${percent(rate * 100)}`,
      value: times(total),
      tone: total > 1 ? "good" : "neutral",
    });
    return { label: "Money per employee", rows, total: times(total) };
  },
};
