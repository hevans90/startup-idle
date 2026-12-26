/**
 * World v2 — THE LINES BY THE POINTER, worked out: what Demolish will do, what a row of lots, a planting or a stretch
 * dredged comes to, and whether a click asks for more than there is. @see PlaceReadout
 */
import Decimal from "break_infinity.js";

import { buildCost, canAfford, dredgeCost } from "../../game/build-cost";
import { projectForStructure, tierBelow } from "../../game/projects";
import { fellCost, plantCost } from "../../game/vegetation-cost";
import { clearingPrice } from "../../state/world.store";
import { formatCurrency } from "../../utils/money-utils";
import { structureDef, type StructureDef } from "../structures/def";
import type { Planting } from "../vegetation/tend";
import { saleName } from "./building-info";
import type { DemolishTake } from "./demolish";
import { PLANT_NAMES } from "./dock-tools";

export type Line = { text: string; price: string | null; tone: "ok" | "warn" | "bad" };

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** What Demolish's click or drag will do, and what it costs, if anything. @see demolishTakes */
export function demolishLine(t: DemolishTake): Line {
  if (t.kind === "ai") return { text: t.what === "streets" ? "The AI's streets" : "It is the AI's", price: null, tone: "bad" };
  if (t.kind === "works") return { text: `Call off · ${t.what === "road" ? "road works" : t.what === "dredge" ? "dredging" : "pipe works"}`, price: null, tone: "bad" };
  if (t.kind === "trees") return { text: `Fell · ${count(t.trees, "tree")}`, price: formatCurrency(fellCost(t.trees)), tone: "bad" };
  if (!("of" in t)) return { text: `Demolish ${t.kind} · ${count(t.cells.length, "tile")}`, price: null, tone: "bad" };
  const def = structureDef(t.of.def), name = def ? saleName(def) : "Building";
  if (t.kind === "keep") return { text: `Call off demolition · ${name}`, price: null, tone: "ok" };
  if (t.kind === "site") {
    // (A landmark's next tier: what it rises from stands again. @see stepDownCommand)
    const p = projectForStructure(t.of.def), below = p && tierBelow(p.id);
    return { text: `Call off site · ${name}${below ? ` · ${below.name} stays` : ""}`, price: null, tone: "bad" };
  }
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

/** THE TREES a building or road stands on: how many, and what felling them costs. "" with none. */
export const treesLine = (trees: number): string => (trees ? ` · ${count(trees, "tree")} to clear ${formatCurrency(fellCost(trees))}` : "");

/**
 * A ROW OF LOTS dragged out: how many go up and what they cost together — and, short of that, how many the money is
 * enough for, since they are paid one by one until it runs out. `n`: the tiles of the row that take one; `felled`: the
 * trees on each. @see lotLine
 */
export function rowLine(def: StructureDef, n: number, felled: readonly number[] = []): Line {
  const each = buildCost(def.id) ?? new Decimal(0), trees = felled.reduce((a, b) => a + b, 0);
  /** The first `k` of them, each with its own trees. */
  const sum = (k: number) => felled.slice(0, k).reduce((d, t) => (t ? d.plus(fellCost(t)) : d), each.times(k));
  const all = sum(n);
  const what = `${saleName(def)} · ${n}`;
  if (canAfford(all)) return { text: `${what}${treesLine(trees)}`, price: formatCurrency(all), tone: "ok" };
  let can = 0;
  while (can < n && canAfford(sum(can + 1))) can++;
  return { text: `${what} · money for ${can}`, price: formatCurrency(all), tone: "bad" };
}

/** WHAT THE PLANT TOOL'S DRAG PLANTS: its tiles that take it, and their price. @see plantable */
export function plantLine(what: Planting, tiles: number): Line {
  if (!tiles) return { text: `${PLANT_NAMES[what]} · nowhere to plant here`, price: null, tone: "bad" };
  const price = plantCost(what, tiles), can = canAfford(price);
  return { text: `${PLANT_NAMES[what]} · ${count(tiles, "tile")}${can ? "" : " · not enough money"}`, price: formatCurrency(price), tone: can ? "ok" : "bad" };
}

/** WHAT A DREDGE'S DRAG DEEPENS, and its price — paid a load at a time where works are (`inLoads`). @see dredgeCells */
export function dredgeLine(tiles: number, inLoads: boolean): Line {
  if (!tiles) return { text: "Dredge a river bed", price: null, tone: "bad" };
  const price = dredgeCost(tiles), can = inLoads || canAfford(price);
  return { text: `Dredge · ${count(tiles, "tile")}${can ? "" : " · not enough money"}`, price: formatCurrency(price), tone: can ? "ok" : "bad" };
}
