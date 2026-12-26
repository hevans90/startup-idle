/**
 * World v2 — WHAT THE PIPE IN HAND COMES TO, where the pointer is: one answer for the ghost's colour, the card, the
 * line by the pointer, what a click does and what the store will lay, so none of them says other than the rest.
 * @see mainStroke, sewerStrokePlan, lateralStrokePlan
 */
import { pipeCost } from "../../game/build-cost";
import type { Stroke } from "../edit/tools";
import { idx, type Grid } from "../grid";
import { lateralStrokePlan, sewerStrokePlan, slopPortAt } from "../sewers/tool";
import { hasSewer } from "../sewers/solve";
import type { WaterField } from "../water/field";
import { mainStroke } from "../water/main-stroke";
import { planMain, previewSewer } from "../water/mains";
import { strokeRoute } from "./stroke-route";

/**
 *  - `start`: only begun, nothing to judge yet;
 *  - `refused`: cannot be laid;
 *  - `loose`: joined to nothing at either end, and not laid for the player;
 *  - `short`: can be laid, but would not work as it stands — asked again before it is;
 *  - `ok`: a click, or letting go, lays it.
 */
export type VerdictState = "start" | "refused" | "loose" | "short" | "ok";
export type Verdict = {
  state: VerdictState;
  /** Why not, in a line and in a few words. */
  text: string | null;
  brief: string | null;
  /** There is a way to the pointer: a corner can be pinned there. */
  way: boolean;
  /** Tiles its crews would work, new tiles, and the whole price. */
  along: number;
  fresh: number;
  price: number;
};

const LOOSE = "Joined to nothing at either end";
const none = { way: false, along: 0, fresh: 0, price: 0 };
const START: Verdict = { ...none, state: "start", text: null, brief: null };
const refused = (text: string, way = false): Verdict => ({ ...none, way, state: "refused", text, brief: text.split(":")[0] });

/** A run only just begun, the pointer still where it started. */
export const onlyBegun = (s: Stroke) => !s.path && (s.pins?.length ?? 1) <= 1 && s.anchor.x === s.head.x && s.anchor.y === s.head.y;

export function strokeVerdict(g: Grid, field: WaterField | null, s: Stroke, wet: (x: number, y: number) => boolean): Verdict {
  if (s.tool === "sewer" && s.lateral) {
    const l = lateralStrokePlan(g, s, wet);
    if (!l) return START;
    if ("refused" in l.plan) return refused(l.plan.refused, !!l.route);
    return { state: "ok", text: null, brief: null, way: true, along: l.plan.cells.length, fresh: l.plan.fresh, price: pipeCost(l.plan.fresh).toNumber() };
  }
  if (onlyBegun(s)) return START;
  if (s.tool === "sewer") {
    const p = sewerStrokePlan(g, s, wet);
    if (!p) return START;
    if ("refused" in p) return refused(p.refused, !!strokeRoute(g, s, wet, "trunk"));
    const its = { way: true, along: p.cells.length, fresh: p.fresh, price: p.price };
    if (p.problem) return { ...its, state: "refused", text: p.problem.reason, brief: p.problem.reason.split(":")[0] };
    if (p.exit) return { ...its, state: "ok", text: null, brief: null };
    // JOINED TO SOMETHING: a sewer laid already, or a workplace it takes the slop of.
    const joined = !!p.connect || [p.cells[0], p.cells[p.cells.length - 1]].some((c) => hasSewer(g, idx(g, c.x, c.y)) || slopPortAt(g, c));
    return joined ? { ...its, state: "short", text: "No exit yet", brief: "No exit yet" } : { ...its, state: "loose", text: LOOSE, brief: "Joined to nothing" };
  }
  if (s.sewer) {
    const route = strokeRoute(g, s, wet, "connection"), plan = route && planMain(g, route, wet, false, true);
    if (!plan || "refused" in plan) return refused(plan ? plan.refused : "No way through for a sewer: round buildings, off the water", !!route);
    const look = previewSewer(g, plan.cells);
    return { state: "short", text: look.problem, brief: look.problem, way: true, along: route!.length, fresh: look.fresh, price: pipeCost(look.fresh).toNumber() };
  }
  const m = mainStroke(g, field, s, wet);
  if (m.refused || !m.look) return refused(m.refused ?? "", !!m.route);
  const its = { way: true, along: m.route!.length, fresh: m.fresh, price: m.price.total };
  if (m.complete) return { ...its, state: "ok", text: null, brief: null };
  if (m.look.ends.every((e) => e === "Goes nowhere")) return { ...its, state: "loose", text: LOOSE, brief: "Joined to nothing" };
  const brief = m.look.ends.includes("Goes nowhere") ? "Goes nowhere" : m.look.needsPump ? "Needs a pump" : m.look.problem?.split(":")[0] ?? null;
  return { ...its, state: "short", text: m.look.problem, brief };
}
