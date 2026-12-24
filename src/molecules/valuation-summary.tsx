import { useGeneratorStore } from "../state/generators.store";
import { useValuationStore } from "../state/valuation.store";
import { PopCard, PopGroup, PopRow } from "../ui/console";
import { ModifierTag } from "../ui/ModifierTag";
import { formatCurrency } from "../utils/money-utils";
import { formatRate } from "../utils/rate-utils";
import { times } from "../game/wording";

const isActive = (m: number) => Math.abs(m - 1) > 1e-9;

/**
 * Breakdown of where valuation/sec comes from, laid out like the money and
 * innovation popovers: a bold total, the revenue "engine" it's built from, then
 * the multipliers scaling it.
 */
export const ValuationSummary = () => {
  // Subscribe to a PRIMITIVE so the popover refreshes, then read the (fresh)
  // breakdown imperatively — selecting the object trips React's getSnapshot loop.
  useGeneratorStore((s) => s.getValuationPerSecond());
  const valuation = useValuationStore((s) => s.valuation);
  const accrued = useValuationStore((s) => s.accruedThisRun);
  const { total, base, mps, factors } = useGeneratorStore
    .getState()
    .getValuationBreakdown();
  const activeFactors = factors.filter((f) => isActive(f.mult));

  return (
    <PopCard title="Valuation" value={formatRate(total).formatted} tone="valuation" className="w-72">
      {/* THE TWO VALUATIONS: what the board can spend, and what a sale is paid on, which spending never lowers. */}
      <PopGroup>
        <PopRow label="To spend" value={formatCurrency(valuation, { showDollarSign: false })} />
        <PopRow label="Accrued (sets the sale)" value={formatCurrency(accrued, { showDollarSign: false })} />
      </PopGroup>
      <PopGroup>
        <PopRow strong label="Revenue engine" value={formatRate(base).formatted} />
        <PopRow indent label="from income" value={`${formatCurrency(mps)}/s`} />
      </PopGroup>
      {activeFactors.length > 0 && (
        <PopGroup label="Multipliers">
          {activeFactors.map((f) => (
            <PopRow key={f.label}
              label={f.modKey ? <ModifierTag modKey={f.modKey}>{f.label}</ModifierTag> : f.label}
              value={times(f.mult)} />
          ))}
        </PopGroup>
      )}
    </PopCard>
  );
};
