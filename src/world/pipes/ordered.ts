/**
 * World v2 — PIPES ON ORDER: runs the player has ordered whose crews have not laid them yet. Nothing else is to be
 * laid through one, nor to the port one is for; and one can be looked at and called off. Pure. @see lines/jobs
 */
import { idx, type Grid } from "../grid";
import { LINE_GAPS, LINE_LAYS, LINE_PACE, LINE_STAGES, lineFront, lineRaw, lineSeconds, type LineJob } from "../lines/jobs";
import type { PipeKind } from "./stroke-route";

/** What each kind of pipe on order is called. */
export const ORDER_NAME = { main: "Water main", drain: "Connection", sewer: "Sewer" } as const;
export type PipeJob = LineJob & { kind: keyof typeof ORDER_NAME };

/** The pipes on order: not channels, nor those laid whose crews are only packing up. */
export const pipeOrders = (g: Grid): PipeJob[] => g.lineJobs.filter((j): j is PipeJob => j.kind !== "dredge" && !j.finished);

/** The tiles still to be laid of every pipe on order that a run of `kind` would meet: above ground, mains and connections; under it, sewers. */
export function orderedCells(g: Grid, kind: PipeKind): Set<number> {
  const out = new Set<number>();
  for (const j of pipeOrders(g)) {
    if ((j.kind === "sewer") !== (kind === "trunk")) continue;
    for (const c of j.cells.slice(j.laid ?? 0)) out.add(idx(g, c.x, c.y));
  }
  return out;
}

/** Every tile of the pipes on order, laid yet or not, above ground or `under` it. */
export function worksCells(g: Grid, under: boolean): Set<number> {
  const out = new Set<number>();
  for (const j of pipeOrders(g)) if ((j.kind === "sewer") === under) for (const c of j.cells) out.add(idx(g, c.x, c.y));
  return out;
}

/** The pipe on order at a tile, where it is still to be laid. */
export const orderAt = (g: Grid, c: { x: number; y: number }): PipeJob | null =>
  pipeOrders(g).find((j) => j.cells.some((q, k) => k >= (j.laid ?? 0) && q.x === c.x && q.y === c.y)) ?? null;

/** How far an order has got: tiles of pipe set, and seconds of work left with every load to hand. */
export function orderProgress(j: LineJob): { laid: number; left: number } {
  const last = lineRaw(j, LINE_STAGES[j.kind] - 1);
  return {
    laid: Math.floor(lineFront(j, LINE_LAYS[j.kind])),
    left: Math.max(0, (j.cells.length - Math.max(last, -LINE_STAGES[j.kind] * LINE_GAPS[j.kind])) * LINE_PACE[j.kind], lineSeconds(j) - j.t),
  };
}
