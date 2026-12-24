/**
 * THE SALE JUST MADE, said once over the founding of the next company: the Equity banked, the Exit, whoever it
 * opened, and the way to spend what is held. An Ascension has its own. @see executeAcquisition, AscensionRecap
 */
import { founderOf } from "../game/founders.catalog";
import type { Sale } from "../state/exits.store";
import { usePrestigeStore } from "../state/prestige.store";
import { Button, CountUp, Dialog, PopRow } from "../ui/console";
import { formatCurrency } from "../utils/money-utils";

const plain = (n: number) => formatCurrency(Math.floor(n), { showDollarSign: false });

export function SaleRecap({ sale, exits, onSpend, onDone }: {
  sale: Sale;
  /** Companies sold, this one with them. */
  exits: number;
  /** To the skill tree. */
  onSpend: () => void;
  onDone: () => void;
}) {
  const equity = usePrestigeStore((s) => s.equity);
  // (Only where it buys something: the next node's price.)
  const buys = usePrestigeStore((s) => s.equity.gte(s.getNextCost()));
  return (
    <Dialog title="Company sold" kicker={`Exit ${exits}`} tone="warn" onClose={onDone}
      actions={<>
        <Button variant={buys ? "secondary" : "primary"} onClick={onDone}>Choose a founder</Button>
        {buys && <Button variant="primary" tone="warn" data-autofocus onClick={onSpend}>Spend {formatCurrency(equity, { showDollarSign: false })} Equity</Button>}
      </>}>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-fg-muted">Equity banked</span>
          <CountUp to={sale.equity} format={(v) => `+${plain(v)}`} role="good" className="font-display text-2xl" />
        </div>
        <PopRow label="Sold by" value={founderOf(sale.founder)?.name ?? sale.founder} />
        <PopRow label="Valuation" value={plain(sale.valuation)} />
        {sale.opened.map((id) => <PopRow key={id} label="Founder unlocked" value={founderOf(id)?.name ?? id} valueClass="text-good" />)}
      </div>
    </Dialog>
  );
}
