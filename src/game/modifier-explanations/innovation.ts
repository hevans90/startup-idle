import Decimal from "break_infinity.js";

import { useFounderStore } from "../../state/founder.store";
import { boostOf, useInnovationStore } from "../../state/innovation.store";
import { formatCurrency } from "../../utils/money-utils";
import type { BreakdownRow, ModifierBreakdown } from "./types";
import { times } from "../wording";

/** What so much held gives, by the founder's own curve. */
const innovRef = (i: number) => times(boostOf(new Decimal(i)));

export const entries: Record<string, () => ModifierBreakdown> = {
  innovationCurve: () => {
    const innov = useInnovationStore.getState();
    const founder = useFounderStore.getState();
    const total = innov.getMultiplier().toNumber();
    const rows: BreakdownRow[] = [
      {
        source: `1 + log₁₀(${formatCurrency(innov.innovation, { showDollarSign: false })} + 1)`,
        value: times(total),
        tone: "good",
      },
    ];
    if (founder.innovationLogMult !== 1)
      rows.push({
        source: `Founder: steeper ×${Number(founder.innovationLogMult.toFixed(2))}`,
        value: "",
        tone: "good",
      });
    return {
      label: "Innovation's boost",
      description: `By innovation held:\n1 → ${innovRef(1)}, 10 → ${innovRef(10)}, 100 → ${innovRef(100)}, 1,000 → ${innovRef(1000)}.`,
      rows,
      total: times(total),
    };
  },
};
