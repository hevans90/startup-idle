/**
 * World v2 — THE SEWER TOOL'S PLAN for the stroke in hand, at today's prices:
 * worked out once a move of the drag and shared by its ghost, its card and
 * the stroke that lays it. @see planSewer
 */
import { buildCost, pipeCost } from "../../game/build-cost";
import type { Stroke } from "../edit/tools";
import { MAIN_SEWER, SEWER_FIT, VOID, idx, inBounds, structureOf, type Grid } from "../grid";
import { hasSewer } from "./solve";
import { nearestPort, portsAt } from "../water/ports";
import { routeMain } from "../water/mains";
import { ORDER_IN_WAY, orderInTheWay, strokeKey, strokeRoute } from "../pipes/stroke-route";
import { planDrop, planLateral, planSewer, type LateralPlan, type SewerPlan } from "./lay";
import { lateralGround } from "./reach";

type Cell = { x: number; y: number };

/**
 * WHAT THE SEWER TOOL IS LAYING, worked out from where the stroke starts and
 * where it is: a CONNECTION — the tube above ground from a workplace to a
 * manhole — if it runs between a workplace's slop port (or a connection
 * already laid) and a MANHOLE; else a TRUNK underground, even one dragged to
 * a workplace: it stops beside it, a manhole there to connect to. Begun on a
 * port, it is a connection until it has gone somewhere. There is no switch to
 * set first. @see planLateral, planSewer, slopPortAt
 */
export function laysConnection(g: Grid, a: Cell, b: Cell): boolean {
  const link = (c: Cell) => {
    if (!inBounds(g, c.x, c.y)) return false;
    const i = idx(g, c.x, c.y);
    return (g.main[i] & MAIN_SEWER) !== 0 || slopPortAt(g, c);
  };
  // A manhole in a road takes no connection: from a port to one, a trunk is laid under the road to the port. @see trunkOffPorts
  const node = (c: Cell) => inBounds(g, c.x, c.y) && g.sewerFit[idx(g, c.x, c.y)] === SEWER_FIT.node && g.paved[idx(g, c.x, c.y)] === VOID;
  if (a.x === b.x && a.y === b.y) return link(a);
  return (link(a) && (node(b) || link(b))) || (link(b) && node(a));
}

/**
 * WHERE THE SEWER TOOL IS, pointed at a tile: on a building with a slop port, at its port, as a main's end on a
 * building goes to its inlet; anywhere else, there. @see snapToPort
 */
export function sewerPoint(g: Grid, c: Cell): Cell {
  const s = inBounds(g, c.x, c.y) ? structureOf(g, c.x, c.y) : null;
  const p = s && !s.build ? nearestPort(g, s, c, (i) => g.main[i] !== 0 || g.mainEnd[i] !== 0, "slop") : null;
  return p ? { x: p.x, y: p.y } : c;
}

/** Whether a workplace's slop comes out at a tile. */
export const slopPortAt = (g: Grid, c: Cell) => inBounds(g, c.x, c.y) && portsAt(g, idx(g, c.x, c.y), "slop", "out").length > 0;

/**
 * A TRUNK'S ROUTE, its ends off any workplace's slop port: a trunk dragged to a workplace stops a tile short of
 * it, where its end's manhole is what the workplace connects to. Unless that tile is no ground for a connection —
 * a road, say: then it ends on the port itself, and the workplace drops its slop straight into the manhole there.
 * @see planDrop
 */
export function trunkOffPorts(g: Grid, route: Cell[]): Cell[] {
  const off = (port: Cell, next: Cell) =>
    slopPortAt(g, port) && !hasSewer(g, idx(g, port.x, port.y)) && lateralGround(g, idx(g, next.x, next.y));
  let r = route;
  if (r.length > 2 && off(r[r.length - 1], r[r.length - 2])) r = r.slice(0, -1);
  if (r.length > 2 && off(r[0], r[1])) r = r.slice(1);
  return r;
}

/** A trunk's plan, and the connection laid with it where it was dragged to a workplace: from the slop port into the trunk's end. */
export type SewerStrokePlan = (SewerPlan & { connect?: LateralPlan }) | { refused: string };

let last: { g: Grid; rev: number; key: string; plan: SewerStrokePlan } | null = null;

/** What the Sewer tool's stroke would lay, or why not; null for a click (a node, or nothing). */
export function sewerStrokePlan(g: Grid, s: Stroke, wet: (x: number, y: number) => boolean, ai = false): SewerStrokePlan | null {
  if (s.anchor.x === s.head.x && s.anchor.y === s.head.y && !s.path && !((s.pins?.length ?? 0) > 1)) return null;
  const unit = pipeCost(1).toNumber(), liftPrice = buildCost("pump")?.toNumber() ?? 0;
  const key = `${strokeKey(s)},${unit},${liftPrice},${ai}`;
  if (last && last.g === g && last.rev === g.rev && last.key === key && !s.path) return last.plan;
  // Through its pins, if it is being laid by clicks. @see strokeRoute
  const routed = strokeRoute(g, s, wet, "trunk"), route = routed && trunkOffPorts(g, routed);
  let plan: SewerStrokePlan = route
    ? planSewer(g, route, wet, { unit, liftPrice, ai })
    : { refused: orderInTheWay(g, s, wet, "trunk") ? ORDER_IN_WAY : "No way through for a sewer: round buildings" };
  // DRAGGED TO A WORKPLACE: its connection too, from the port into the manhole at the trunk's end, laid with it and paid with it.
  if (routed && route && !("refused" in plan)) {
    const staged = plan.staged;
    const connect = [routed[0], routed[routed.length - 1]].flatMap((port) => {
      // (Connected already: not twice.)
      if (!slopPortAt(g, port) || (g.main[idx(g, port.x, port.y)] & MAIN_SEWER) !== 0) return [];
      // Ended on the port, its manhole there: a drop. @see trunkOffPorts
      if (route.some((c) => c.x === port.x && c.y === port.y)) { const drop = planDrop(staged, port); return drop ? [drop] : []; }
      const end = Math.abs(port.x - route[0].x) + Math.abs(port.y - route[0].y) === 1 ? route[0] : route[route.length - 1];
      const lat = planLateral(staged, [port, end], wet);
      return "refused" in lat ? [] : [lat];
    })[0];
    if (connect) plan = { ...plan, connect, price: plan.price + pipeCost(connect.fresh).toNumber() };
  }
  last = { g, rev: g.rev, key, plan };
  return plan;
}

let lastLateral: { g: Grid; rev: number; key: string; route: Cell[] | null; plan: LateralPlan | { refused: string } } | null = null;

/** What a Lateral stroke would lay — its route, and the plan or why not; null for a click. */
export function lateralStrokePlan(g: Grid, s: Stroke, wet: (x: number, y: number) => boolean): { route: Cell[] | null; plan: LateralPlan | { refused: string } } | null {
  if (s.anchor.x === s.head.x && s.anchor.y === s.head.y && !s.path && !((s.pins?.length ?? 0) > 1)) {
    // A CLICK on a port with a manhole on it: its drop. @see planDrop
    const drop = planDrop(g, s.anchor);
    return drop ? { route: [s.anchor], plan: drop } : null;
  }
  const key = strokeKey(s);
  if (lastLateral && lastLateral.g === g && lastLateral.rev === g.rev && lastLateral.key === key && !s.path) return lastLateral;
  const route = strokeRoute(g, s, wet, "connection");
  // WHY THERE IS NO WAY: an end in a road, a street across it, or just buildings and water. @see planLateral
  const paved = (c: Cell) => inBounds(g, c.x, c.y) && g.paved[idx(g, c.x, c.y)] !== VOID;
  const blocked = orderInTheWay(g, s, wet, "connection") ? ORDER_IN_WAY
    : paved(s.anchor) || paved(s.head) ? "A connection can't end in a road: lay a sewer into the block"
    : routeMain(g, s.anchor, s.head, wet) ? "A connection can't cross a road: lay a sewer under it"
    : "No way through for a connection: round buildings, off the water";
  const plan = route ? planLateral(g, route, wet) : { refused: blocked };
  lastLateral = { g, rev: g.rev, key, route, plan };
  return lastLateral;
}
