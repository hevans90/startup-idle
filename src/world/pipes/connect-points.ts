/**
 * World v2 — WHERE A PIPE CAN START OR END: the places on the map a stroke of
 * each kind connects to, for the tool to light and for an end to snap to.
 *
 *  - a WATER MAIN: water it can draw (the bank beside it), a thirsty
 *    building's free inlet, the end of a main already laid;
 *  - a SEWER CONNECTION: a workplace's free slop port, a live manhole off the
 *    road;
 *  - a TRUNK: a bank to pour out at, a processor's inlet, the end of a trunk.
 *
 * ONCE A STROKE HAS BEGUN, only the ends that would finish it: from water, the
 * inlets and mains; from an inlet, the water and mains; from a slop port, the
 * manholes — and the other way about. Pure. @see plans/pipe-network.md
 */
import { isDrinker } from "../../game/cooling";
import { NEIGHBOUR } from "../../iso/dir";
import { MAIN_END, MAIN_SEWER, SEWER_FIT, VOID, idx, inBounds, type Grid } from "../grid";
import { lateralFrom, lateralReach } from "../sewers/reach";
import { hasSewer } from "../sewers/solve";
import { portsOf } from "../water/ports";
import { orderedCells, worksCells } from "./ordered";
import type { PipeKind } from "./stroke-route";

export type ConnectKind = "water" | "inlet" | "main-end" | "slop-port" | "manhole" | "processor" | "trunk-end";
/** A place a pipe connects: its tile, what it is, and the building whose tank it stands for, if any. */
export type ConnectPoint = { cell: number; kind: ConnectKind; building?: number };

type Cell = { x: number; y: number };
const SIDES = Object.values(NEIGHBOUR);

/** Every place a pipe of `kind` can connect; with `from`, a stroke's start, only those that would finish it. */
export function connectPoints(g: Grid, kind: PipeKind, wet: (x: number, y: number) => boolean, from?: Cell): ConnectPoint[] {
  const out: ConnectPoint[] = [];
  const hasMain = (i: number) => g.main[i] !== 0 || g.mainEnd[i] !== 0;
  // (Nor where a pipe on order is to go: it is spoken for. @see orderedCells)
  const ordered = orderedCells(g, kind), works = worksCells(g, kind === "trunk");
  const open = (i: number) => g.structureAt[i] < 0 && !ordered.has(i);
  /** Dry ground with water beside it: where an intake or an outfall stands. */
  const banks = () => {
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const i = idx(g, x, y);
      if (!open(i) || wet(x, y) || hasMain(i) || (kind === "trunk" && hasSewer(g, i))) continue;
      if (SIDES.some(([dx, dy]) => inBounds(g, x + dx, y + dy) && wet(x + dx, y + dy))) out.push({ cell: i, kind: "water" });
    }
  };
  if (kind === "main") {
    for (const s of g.structures.values()) {
      if (s.build || !isDrinker(s.def)) continue;
      for (const p of portsOf(g, s)) if (p.port.fluid === "water" && p.port.dir === "in" && open(p.i) && !hasMain(p.i)) out.push({ cell: p.i, kind: "inlet", building: s.id });
    }
    for (let i = 0; i < g.main.length; i++) if (g.mainEnd[i] === MAIN_END.cap && !(g.main[i] & MAIN_SEWER) && !works.has(i)) out.push({ cell: i, kind: "main-end" });
    banks();
  } else if (kind === "connection") {
    for (const s of g.structures.values()) {
      if (s.build) continue;
      for (const p of portsOf(g, s)) if (p.port.fluid === "slop" && p.port.dir === "out" && open(p.i) && !hasMain(p.i) && g.paved[p.i] === VOID) out.push({ cell: p.i, kind: "slop-port", building: s.id });
    }
    // A live manhole a connection can come down into: off the road. @see lateralReach
    const reach = lateralReach(g);
    for (let i = 0; i < reach.length; i++) if (reach[i] === 0 && g.sewerFit[i] === SEWER_FIT.node) out.push({ cell: i, kind: "manhole" });
  } else {
    for (const s of g.structures.values()) {
      if (s.build) continue;
      for (const p of portsOf(g, s)) if (p.port.fluid === "slop" && p.port.dir === "in" && open(p.i) && !hasSewer(g, p.i)) out.push({ cell: p.i, kind: "processor", building: s.id });
    }
    for (let i = 0; i < g.sewer.length; i++) {
      if (!(g.sewer[i] & 15) || g.sewerFit[i] === SEWER_FIT.outfall || g.sewerFit[i] === SEWER_FIT.inlet) continue;
      // A trunk's end: joined on one side only.
      const joins = (g.sewer[i] & 15).toString(2).split("1").length - 1;
      if (joins === 1 && !works.has(i)) out.push({ cell: i, kind: "trunk-end" });
    }
    banks();
  }
  if (!from || !inBounds(g, from.x, from.y)) return out;
  // WHAT THE START IS decides what can finish it.
  // (On a building is at its port: the run starts from there. @see snapToPort)
  const at = idx(g, from.x, from.y), on = g.structureAt[at];
  const near = (k: ConnectKind) => out.some((p) => p.kind === k && Math.abs((p.cell % g.w) - from.x) + Math.abs(((p.cell / g.w) | 0) - from.y) <= 1);
  const start: ConnectKind | null = out.find((p) => p.cell === at || (on >= 0 && p.building === on))?.kind ?? (wet(from.x, from.y) || near("water") ? "water" : null);
  const ends: Partial<Record<ConnectKind, ConnectKind[]>> = {
    water: kind === "main" ? ["inlet", "main-end"] : ["processor", "trunk-end"],
    inlet: ["water", "main-end"],
    "slop-port": ["manhole"],
    manhole: ["slop-port"],
    processor: ["trunk-end", "water"],
  };
  const want = start ? ends[start] : undefined;
  if (!want) return out.filter((p) => p.cell !== at);
  // A CONNECTION, only to what it can reach from there. @see lateralFrom
  const inReach = kind === "connection" ? lateralFrom(g, from) : null;
  return out.filter((p) => want.includes(p.kind) && (!inReach || inReach.has(p.cell)));
}

/** Where a main's end pressed on a building goes: to its free inlet nearest, so that a press anywhere on the building is one on its inlet. Anywhere else, there. @see sewerPoint */
export function mainPoint(g: Grid, c: Cell): Cell {
  const on = inBounds(g, c.x, c.y) ? g.structureAt[idx(g, c.x, c.y)] : -1;
  if (on < 0) return c;
  let best = c, bestD = Infinity;
  for (const p of connectPointsKept(g, "main")) {
    if (p.kind !== "inlet" || p.building !== on) continue;
    const x = p.cell % g.w, y = (p.cell / g.w) | 0, d = Math.abs(x - c.x) + Math.abs(y - c.y);
    if (d < bestD) { best = { x, y }; bestD = d; }
  }
  return best;
}

/** The connect point an end should go to: the one it is on, else the nearest within a tile, the bank last; else where it is. */
export function snapToConnect(g: Grid, c: Cell, points: readonly ConnectPoint[]): Cell {
  if (!inBounds(g, c.x, c.y)) return c;
  let best: ConnectPoint | null = null, bestD = Infinity;
  for (const p of points) {
    if (p.kind === "water") continue;
    const dx = Math.abs((p.cell % g.w) - c.x), dy = Math.abs(((p.cell / g.w) | 0) - c.y);
    if (Math.max(dx, dy) > 1) continue;
    const d = dx + dy;
    if (d < bestD) { best = p; bestD = d; }
  }
  return best ? { x: best.cell % g.w, y: (best.cell / g.w) | 0 } : c;
}

/**
 * WHAT A CLICK WITH A PIPE TOOL IS, on a tile: on the middle of a pipe of
 * the tool's own kind — a water main with Pipe; a connection or a trunk with
 * Sewer — it SELECTS it. On open ground, on a pipe's open end, or on a
 * manhole, it STARTS a run there.
 */
export function pipeClick(g: Grid, tool: "pipe" | "sewer", c: Cell): "select" | "start" {
  const i = idx(g, c.x, c.y);
  const main = g.main[i] !== 0 || g.mainEnd[i] !== 0, slop = (g.main[i] & MAIN_SEWER) !== 0;
  if (tool === "pipe") return main && !slop && g.mainEnd[i] !== MAIN_END.cap ? "select" : "start";
  if (main && slop) return "select";
  if (!hasSewer(g, i) || g.sewerFit[i] === SEWER_FIT.node) return "start";
  // A trunk's own end, joined on one side only, is carried on from; its middle is the trunk.
  const joins = [1, 2, 4, 8].filter((b) => g.sewer[i] & b).length;
  return joins <= 1 && !g.sewerFit[i] ? "start" : "select";
}

const kept = new WeakMap<Grid, Map<string, { rev: number; points: ConnectPoint[] }>>();

/** `connectPoints`, kept till the map changes: for whoever asks every frame. The bank follows the standing water, not this second's. */
export function connectPointsKept(g: Grid, kind: PipeKind, from?: Cell): ConnectPoint[] {
  const key = `${kind}|${from ? `${from.x},${from.y}` : ""}`;
  let by = kept.get(g);
  if (!by) kept.set(g, (by = new Map()));
  const was = by.get(key);
  if (was && was.rev === g.rev) return was.points;
  if (by.size > 8) by.clear();
  const points = connectPoints(g, kind, (x, y) => g.pool[idx(g, x, y)] > 0, from);
  by.set(key, { rev: g.rev, points });
  return points;
}
