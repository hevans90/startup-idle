/**
 * World v2 — WHICH BUILDINGS THE THING IN HAND CAN GO TO, for the map to light: with a pipe tool, those a run could
 * start or end at, and the one it has started from; with a leader, those they could lead. And which of them is under
 * the pointer, by the tools' own rule: on its plot, or at its port. Pure. @see createBuildingTargets, connectPoints
 */
import { idx, inBounds, structureAt, type Grid } from "../grid";
import { portsOf } from "../water/ports";
import type { ConnectPoint } from "./connect-points";
import { pipeKindOf } from "./stroke-route";
import type { Stroke } from "../edit/tools";

type Cell = { x: number; y: number };

/** The buildings behind a list of connect points, each once. */
export const pointBuildings = (points: readonly ConnectPoint[]): number[] =>
  [...new Set(points.flatMap((p) => (p.building === undefined ? [] : [p.building])))];

/** The building of `ids` a pipe's end at `c` goes to: the one it is on, else the one with a port nearest, within a tile. @see snapToConnect */
export function targetAt(g: Grid, c: Cell | null, points: readonly ConnectPoint[]): number | null {
  if (!c || !inBounds(g, c.x, c.y)) return null;
  const on = structureAt(g, c.x, c.y);
  if (on >= 0) return points.some((p) => p.building === on) ? on : null;
  let best: number | null = null, bestD = Infinity;
  for (const p of points) {
    if (p.building === undefined) continue;
    const dx = Math.abs((p.cell % g.w) - c.x), dy = Math.abs(((p.cell / g.w) | 0) - c.y);
    if (Math.max(dx, dy) <= 1 && dx + dy < bestD) { best = p.building; bestD = dx + dy; }
  }
  return best;
}

/** The building a run in hand was started from, or null: the one its first tile is on, or is the port of. */
export function strokeSource(g: Grid, s: Stroke): number | null {
  const c = s.pins?.[0] ?? s.anchor;
  if (!inBounds(g, c.x, c.y)) return null;
  const fluid = pipeKindOf(s) === "main" ? "water" : "slop", at = idx(g, c.x, c.y), on = structureAt(g, c.x, c.y);
  const has = (id: number) => portsOf(g, g.structures.get(id)!).some((p) => p.port.fluid === fluid && (on === id || p.i === at));
  if (on >= 0) return has(on) ? on : null;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    if (!inBounds(g, c.x + dx, c.y + dy)) continue;
    const id = structureAt(g, c.x + dx, c.y + dy);
    if (id >= 0 && has(id)) return id;
  }
  return null;
}
