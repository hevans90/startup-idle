/**
 * World v2 — WHAT DEMOLISH WOULD TAKE, from where it is pressed to where it is
 * let go: the cells that will go and what they are. The cursor and the readout
 * by the pointer both ask this, so what is marked is what the click takes. In
 * the order the click tries them. @see WorldState.endStroke, PlaceReadout
 */
import { keystone } from "../../game/machine";
import { stageNow } from "../../state/ai-singularity.store";
import { useSessionStore } from "../../state/session.store";
import { demolishLifts, fellingFor, useWorldStore } from "../../state/world.store";
import { aiDistrict, aiHoldsRoads, inDistrict } from "../ai/district";
import { strokeCells, strokeFootprint, type Stroke } from "../edit/tools";
import { footprintCells, idx, inBounds, structureOf, VOID, type Grid, type Structure } from "../grid";
import type { LineKind } from "../lines/jobs";
import { hasMain } from "../water/mains";

type Cell = { x: number; y: number };
export type DemolishTake =
  /** Works called off: a road's, or a line's, by what it lays. */
  | { kind: "works"; what: "road" | LineKind; cells: Cell[] }
  | { kind: "road" | "pipe"; cells: Cell[] }
  | { kind: "trees"; trees: number; cells: Cell[] }
  /** Nothing: what is there is the AI's, a building it took or its district's streets, and the click is refused. */
  | { kind: "ai"; what: "building" | "streets"; cells: Cell[] }
  /** A finished building ordered down; a site called off at once; or one already ordered down, kept after all. @see callOffRaze */
  | { kind: "raze" | "site" | "keep"; of: Structure; cells: Cell[] };

/** Of these cells, those in the AI's district while its streets are its alone: no road tool of the player's works there. @see aiHoldsRoads */
export function aiStreets(g: Grid, cells: readonly Cell[]): Cell[] {
  if (!aiHoldsRoads()) return [];
  const d = aiDistrict(g, stageNow().stage);
  return cells.filter((c) => inDistrict(d, c.x, c.y));
}

export function demolishTakes(g: Grid, stroke: Stroke, brushRadius = 0): DemolishTake | null {
  const { playing, palette } = useWorldStore.getState();
  const s0: Stroke = { ...stroke, tool: "demolish", brush: "line" }, line = strokeCells(g, s0);
  const hit = new Set(line.map((c) => idx(g, c.x, c.y)));
  const lines = g.lineJobs.filter((j) => !j.finished && j.cells.some((c) => hit.has(idx(g, c.x, c.y))));
  if (lines.length) return { kind: "works", what: lines[0].kind, cells: lines.flatMap((j) => j.cells.map((c) => ({ x: c.x, y: c.y }))) };
  // (Of a road being built, what is not open yet. @see cancelRoadJobs)
  const roads = g.roadJobs.map((j) => j.cells.slice(j.opened)).filter((cells) => cells.some((c) => hit.has(idx(g, c.x, c.y))));
  if (roads.length) return { kind: "works", what: "road", cells: roads.flatMap((cells) => cells.filter((c) => c.fresh).map((c) => ({ x: c.x, y: c.y }))) };
  const lifts = demolishLifts(g, s0.anchor);
  if (lifts === "pipe" || (lifts && playing)) {
    // As the eraser takes it up: round a corner, not across it. @see elbowCells
    const cells = strokeFootprint(g, { ...s0, tool: "eraseRoad" }, brushRadius).filter((c) => {
      const i = idx(g, c.x, c.y);
      return lifts === "pipe" ? hasMain(g, i) : g.paved[i] !== VOID;
    });
    if (lifts === "road" && playing && aiStreets(g, cells).length) return { kind: "ai", what: "streets", cells };
    return { kind: lifts, cells };
  }
  if (playing && inBounds(g, s0.anchor.x, s0.anchor.y) && !structureOf(g, s0.anchor.x, s0.anchor.y)) {
    const f = fellingFor(g, palette, line.filter((c) => !structureOf(g, c.x, c.y) && g.paved[idx(g, c.x, c.y)] === VOID));
    if (f) return { kind: "trees", trees: f.trees, cells: f.cells };
  }
  const of = inBounds(g, s0.head.x, s0.head.y) ? structureOf(g, s0.head.x, s0.head.y) : null;
  if (!of) return null;
  // WHAT THE AI TOOK is its own, unless it is aligned: marked as refused before the click is. @see commitStructure
  if (playing && !keystone("alignment") && (useSessionStore.getState().aiTaken ?? []).some((c) => c.x === of.x && c.y === of.y)) {
    return { kind: "ai", what: "building", cells: footprintCells(of.x, of.y, of.w, of.h) };
  }
  const kind = g.razeJobs.some((j) => j.structure === of.id && !j.down) ? "keep" : of.build ? "site" : "raze";
  return { kind, of, cells: footprintCells(of.x, of.y, of.w, of.h) };
}
