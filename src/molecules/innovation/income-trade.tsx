/**
 * WHAT SPENDING INNOVATION DOES TO INCOME, beside its price: held innovation is a multiplier on everything the
 * company makes, so a spend is a cut to income at once — small from a full purse, two fifths of it from a young
 * company's. Nothing while it cannot be paid for, or is too little to say. @see boostAfter, agentTrade
 */
import type Decimal from "break_infinity.js";
import { twMerge } from "tailwind-merge";

import { incomeAfter, useInnovationStore } from "../../state/innovation.store";

export function IncomeTrade({ spend, note, className }: { spend: Decimal | number; note?: string; className?: string }) {
  useInnovationStore((s) => s.innovation);
  const p = incomeAfter(spend);
  if (!p) return null;
  return <span className={twMerge("whitespace-nowrap text-[0.625rem] tabular-nums", p.startsWith("+") ? "text-good" : "text-bad", className)}>{p} income{note && ` ${note}`}</span>;
}
