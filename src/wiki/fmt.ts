/**
 * THE WIKI'S FIGURES, put as the game puts them: money as the counters show
 * it, times as its clocks do, multipliers as "×1.5", shares as "25%".
 */
import type Decimal from "break_infinity.js";

import { formatCurrency } from "../utils/money-utils";
import { formatDuration } from "../utils/time-utils";

export const money = (n: number | Decimal) => formatCurrency(n);
/** A duration in ms. */
export const time = (ms: number) => formatDuration(ms);
/** A duration in seconds. */
export const secs = (s: number) => formatDuration(s * 1000);
export const times = (m: number) => `×${round(m)}`;
export const pct = (share: number) => `${round(share * 100)}%`;
/** A change as a share: +25%, −10%. */
export const delta = (share: number) => `${share >= 0 ? "+" : "−"}${round(Math.abs(share) * 100)}%`;
/** A plain number, to as many places as it needs and no more. */
export function round(n: number, places = 3): string {
  if (!Number.isFinite(n)) return n > 0 ? "∞" : "−∞";
  if (n !== 0 && (Math.abs(n) >= 1e7 || Math.abs(n) < 1e-3)) return n.toExponential(2);
  return String(Number(n.toFixed(places))).replace("-", "−");
}
/** A height or a depth, kept in half steps, in the unit the map and its cards show: slabs, two half steps each. */
export const slabs = (halfSteps: number) => round(halfSteps / 2);
/** Anything the game says with a function, read without breaking the page if it cannot be. */
export function safe<T>(f: () => T, otherwise: T): T {
  try { return f(); } catch { return otherwise; }
}
/** "a, b and c". */
export const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** First letter up. */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
