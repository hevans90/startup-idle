/**
 * World v2 — THE LINES BY THE POINTER, worked out: what Demolish will do, and
 * whether a click asks for more than there is. @see PlaceReadout
 */
import Decimal from "break_infinity.js";

import { canAfford } from "../../game/build-cost";
import { fellCost } from "../../game/vegetation-cost";
import { clearingPrice } from "../../state/world.store";
import { formatCurrency } from "../../utils/money-utils";
import { structureDef } from "../structures/def";
import { saleName } from "./building-info";
import type { DemolishTake } from "./demolish";

export type Line = { text: string; price: string | null; tone: "ok" | "bad" };

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** What Demolish's click or drag will do, and what it costs, if anything. @see demolishTakes */
export function demolishLine(t: DemolishTake): Line {
  if (t.kind === "works") return { text: `Call off · ${t.what === "road" ? "road works" : t.what === "dredge" ? "dredging" : "pipe works"}`, price: null, tone: "bad" };
  if (t.kind === "trees") return { text: `Fell · ${count(t.trees, "tree")}`, price: formatCurrency(fellCost(t.trees)), tone: "bad" };
  if (!("of" in t)) return { text: `Delete ${t.kind} · ${count(t.cells.length, "tile")}`, price: null, tone: "bad" };
  const def = structureDef(t.of.def), name = def ? saleName(def) : "Building";
  if (t.kind === "keep") return { text: `Call off demolition · ${name}`, price: null, tone: "ok" };
  if (t.kind === "site") return { text: `Call off site · ${name}`, price: null, tone: "bad" };
  return { text: `Demolish · ${name}`, price: t.of.def === "derelict" ? formatCurrency(clearingPrice()) : null, tone: "bad" };
}

/**
 * WHAT A CLICK TAKES NOW, if it is more than there is: a contractor's site is paid a load at a time and takes only
 * its trees' felling; whatever else is for sale is paid whole. Null where it can be paid. @see commitStructure
 */
export function shortAtClick(price: Decimal | null, inLoads: boolean, trees: number): { text: string; price: string | null } | null {
  const fell = trees ? fellCost(trees) : new Decimal(0);
  if (trees && !canAfford(fell)) return { text: `not enough money to clear ${count(trees, "tree")}`, price: formatCurrency(fell) };
  if (inLoads) return null;
  const due = price && price.plus(fell);
  return canAfford(due) ? null : { text: "not enough money", price: due && formatCurrency(due) };
}
