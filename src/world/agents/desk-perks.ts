/**
 * World v2 — WHAT A WORKPLACE'S DESKS GET FROM WHERE IT IS: coffee next door
 * — a café or a kombucha bar, in a building or a ground floor — a share more
 * work from the people at its desks, shown on its label. Who leads it is said beside, and what
 * a leader does is game/leaders'.
 * @see deskShare, deskBonus
 */
import type { GeneratorId } from "../../state/generators.store";
import type { Grid, Structure } from "../grid";
import { workplaceKind } from "./commute";
import { serviceDef } from "./needs";
import { serviceIn } from "./services";
import type { Leadership } from "./leaders";
import { serviceOpen } from "./unlocks";
import { OAT_BOOST, OAT_REACH, cafeStock, dairy } from "../farms/oat-milk";

/** What coffee within `CAFE_REACH` tiles adds to a workplace's desks. One counts, however many. */
export const CAFE_BOOST = 0.1;
export const CAFE_REACH = 3;

/** Tiles between two footprints, edge to edge. */
const gap = (a: Structure, b: Structure) =>
  Math.max(Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1)), Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1)));

/** Tiles across one cell of {@link Coffee}'s index. */
const CELL = 8;
const REACH = Math.max(CAFE_REACH, OAT_REACH);

/**
 * Everywhere coffee is served on a map, found once and kept by where it is:
 * asked of every structure for every workplace, a town of twenty thousand
 * buildings spent most of a frame here. Good for as long as nothing opens,
 * closes or runs out of oat milk: made for one reading, not kept. @see cafeNear
 */
export type Coffee = { cells: Map<number, Structure[]>; across: number };

export function coffeeOf(g: Grid): Coffee {
  const cells = new Map<number, Structure[]>(), across = Math.ceil(g.w / CELL) + 2;
  for (const s of g.structures.values()) {
    if (s.build) continue;
    const sv = serviceIn(s);
    if (!sv || !serviceOpen(g, sv) || serviceDef(sv)!.need !== "coffee") continue;
    // In every cell it reaches into, so a workplace asks only the cells it stands in.
    const x0 = Math.floor((s.x - REACH) / CELL) + 1, x1 = Math.floor((s.x + s.w - 1 + REACH) / CELL) + 1;
    const y0 = Math.floor((s.y - REACH) / CELL) + 1, y1 = Math.floor((s.y + s.h - 1 + REACH) / CELL) + 1;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const k = cy * across + cx, l = cells.get(k);
      if (l) l.push(s); else cells.set(k, [s]);
    }
  }
  return { cells, across };
}

/**
 * Whether coffee is served near enough a workplace: "oat" from a café with oat milk in, which reaches further;
 * "plain"; or null. `coffee` is the map's, where many are asked at once. @see world/farms/oat-milk, coffeeOf
 */
export function cafeNear(g: Grid, at: Structure, coffee: Coffee = coffeeOf(g)): "oat" | "plain" | null {
  let near: "plain" | null = null;
  const x0 = Math.floor(at.x / CELL) + 1, x1 = Math.floor((at.x + at.w - 1) / CELL) + 1;
  const y0 = Math.floor(at.y / CELL) + 1, y1 = Math.floor((at.y + at.h - 1) / CELL) + 1;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    for (const s of coffee.cells.get(cy * coffee.across + cx) ?? []) {
      const d = gap(s, at);
      if (d > REACH) continue;
      if (d <= OAT_REACH && cafeStock(dairy, s.id) > 0) return "oat";
      if (d <= CAFE_REACH) near = "plain";
    }
  }
  return near;
}

/** What a workplace's desks get: the share more work, and why. */
export function deskPerks(g: Grid, lead: Leadership, work: Structure, coffeeAt?: Coffee): { share: number; why: string[] } {
  const why: string[] = [];
  let share = 0;
  const names = lead.leads.get(work.id);
  if (names?.length) why.push(`Led by ${names.join(" & ")}`);
  const coffee = cafeNear(g, work, coffeeAt);
  if (coffee === "oat") {
    share += OAT_BOOST;
    why.push(`Oat flat whites · +${Math.round(OAT_BOOST * 100)}%`);
  } else if (coffee) {
    share += CAFE_BOOST;
    why.push(`Coffee next door · +${Math.round(CAFE_BOOST * 100)}%`);
  }
  return { share, why };
}

/**
 * Each kind's share of extra work from its desks' perks: the people at each
 * workplace's desks, times what that workplace gets, over everyone of the
 * kind. 0.1 is +10% to the kind. @see deskBonus
 */
export function deskShare(
  g: Grid, lead: Leadership, desks: ReadonlyMap<number, { used: number }>, owned: Partial<Record<GeneratorId, number>>,
): Partial<Record<GeneratorId, number>> {
  const out: Partial<Record<GeneratorId, number>> = {};
  const coffee = coffeeOf(g);
  for (const [id, d] of desks) {
    const s = g.structures.get(id), who = s && workplaceKind(s.def);
    if (!s || !who || !d.used || !(owned[who] ?? 0)) continue;
    const { share } = deskPerks(g, lead, s, coffee);
    if (share) out[who] = (out[who] ?? 0) + (d.used * share) / owned[who]!;
  }
  return out;
}
