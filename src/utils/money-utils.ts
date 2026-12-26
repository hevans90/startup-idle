import Decimal from "break_infinity.js";

import { INFINITY } from "./time-utils";

type FormatCurrencyOptions = {
  exponentBreakpoint?: number;
  decimals?: number;
  showDollarSign?: boolean;
  /**
   * Always the one decimal place, ".0" and all: for a figure that changes as
   * you watch it, whose width — and so its place, centred — should not jump
   * every time the tenths come round to nought. @see Toolbar
   */
  steady?: boolean;
};

export const formatCurrency = (
  amount: Decimal | number,
  {
    exponentBreakpoint = 1e7,
    decimals = 2,
    showDollarSign = true,
    steady = false,
  }: FormatCurrencyOptions = {}
): string => {
  // Without limit: "∞", "$∞", "−$∞" — never the word. @see INFINITY
  const n = typeof amount === "number" ? amount : null;
  if (n === Infinity || n === -Infinity) return (n < 0 ? "−" : "") + (showDollarSign ? "$" : "") + INFINITY;
  const dec = typeof amount === "number" ? new Decimal(amount) : amount;
  // The true minus, before the dollar: "−$5", "−$1.20e+9". @see game/wording
  const sign = dec.lt(0) ? "−" : "";
  const abs = dec.abs();

  if (abs.gte(exponentBreakpoint)) {
    // (Past what a plain number holds, the library rounds 9.999 up to "10.00" and leaves the power as it was.)
    const said = abs.toExponential(decimals);
    const sci = said.startsWith("10") ? `${(1).toFixed(decimals)}e+${abs.exponent + 1}` : said;
    return sign + (showDollarSign ? `$${sci}` : sci);
  }

  // UNDER ONE, and not money: two figures, "0.43", "0.02" — never a nought for what is not nought. (Money's tenths do.)
  if (!showDollarSign && abs.gt(0) && abs.lt(1)) {
    if (abs.lt(LEAST)) return `${sign}<${LEAST}`;
    const small = abs.toNumber().toPrecision(2);
    return sign + (steady ? small : String(Number(small)));
  }

  // (Under ten dollars, the cents: "$0.85". Tenths would be one figure or two.)
  const places = showDollarSign && !steady && abs.lt(10) ? 2 : 1;
  return sign + formatterFor(showDollarSign, steady, places).format(abs.toNumber());
};

/** The least written out: less is "<0.001". */
const LEAST = 0.001;

/**
 * THE FORMATTERS, made once each. An `Intl.NumberFormat` is slow to build and
 * quick to use, and this used to build one for every number it formatted —
 * on a big town, thousands a second for the map's labels alone.
 */
const formatters = new Map<string, Intl.NumberFormat>();
function formatterFor(dollar: boolean, steady: boolean, places: number): Intl.NumberFormat {
  const key = `${dollar}|${steady}|${places}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-US", {
      style: dollar ? "currency" : "decimal",
      currency: "USD",
      maximumFractionDigits: places,
      minimumFractionDigits: steady ? 1 : 0,
    });
    formatters.set(key, f);
  }
  return f;
}
