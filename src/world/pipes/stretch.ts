/**
 * World v2 — A STRETCH of a main: the run between two JOINTS, which is what
 * a player means by "this bit". A joint is where the pipe stops being one
 * run — a fitting (an intake, a pump, an outlet, a cap), or a place three or
 * four runs meet. A bend is not one, nor are the points the graph keeps
 * every few tiles of a straight: a stretch goes on through those.
 *
 * So a stretch can be widened by itself (the graph has a bore a link, and a
 * reducer is drawn where it changes), or lifted by itself, leaving what it
 * was joined to standing with a cap where that leaves a loose end.
 * For water mains and sewer connections: the pipes above the ground.
 * @see pipeGraph, plans/pipe-network.md
 */
import { DIR, NEIGHBOUR } from "../../iso/dir";
import { MAIN_BORE, MAIN_END, SEWER_BORE, SEWER_FIT, idx, type Grid } from "../grid";
import { SEWER_KIND, hasSewer, sewerJoined, solveSewers } from "../sewers/solve";
import { pipeGraph, type PipeGraph, type PipeNode } from "./graph";

export type Stretch = {
  /** Its tiles in order, both ends in. */
  cells: number[];
  /** Whether each end is a joint other runs still hang on once this one is gone: a tee, a cross, a fitting on a run that carries on. */
  shared: [boolean, boolean];
  /** How many of its tiles are not yet widened. */
  narrow: number;
};

/** Whether a node ends a stretch: a fitting, or where the runs that meet are not just two. */
const isJoint = (n: PipeNode, graph: PipeGraph) =>
  n.kind !== "joint" || n.links.filter((l) => graph.links[l].kind !== "drop").length !== 2;

/** The stretch of main through a tile, or null where there is no main. On a joint itself: the run that leaves it first, as the graph lists them. */
export function stretchAt(g: Grid, cell: number): Stretch | null {
  const graph = pipeGraph(g);
  const node = graph.nodeAt.main[cell];
  let first = graph.linkAt.main[cell];
  if (first < 0 && node >= 0) first = graph.nodes[node].links.find((l) => graph.links[l].kind !== "drop") ?? -1;
  if (first < 0) {
    // A lone fitting, joined to nothing: itself.
    return node >= 0 ? { cells: [cell], shared: [false, false], narrow: g.main[cell] & MAIN_BORE ? 0 : 1 } : null;
  }
  const start = graph.links[first];
  /** Walk on from a link's end node while it is not a joint: the tiles passed, and the node stopped at. */
  const walk = (from: number, through: number): { cells: number[]; end: number; ring: boolean } => {
    const cells: number[] = [];
    let node = from, link = through;
    for (let guard = 0; guard < graph.links.length + 1; guard++) {
      const n = graph.nodes[node];
      if (isJoint(n, graph)) break;
      const next = n.links.find((l) => l !== link && graph.links[l].kind !== "drop");
      if (next === undefined) break;
      // Round to the link it set out on: a ring with no joint on it, walked once.
      if (next === first) return { cells, end: node, ring: true };
      const l = graph.links[next], run = l.a === node ? l.cells : [...l.cells].reverse();
      cells.push(...run.slice(1));
      node = l.a === node ? l.b : l.a;
      link = next;
    }
    return { cells, end: node, ring: false };
  };
  const back = walk(start.a, first);
  // A RING WITH NO JOINT ON IT is all one stretch, each tile of it once: it has no end other runs hang on.
  if (back.ring || (start.a === start.b && !isJoint(graph.nodes[start.a], graph))) {
    const cells = [...back.cells.reverse().slice(1), ...start.cells];
    if (start.a === start.b) cells.pop();
    return { cells, shared: [false, false], narrow: cells.filter((i) => !(g.main[i] & MAIN_BORE)).length };
  }
  const on = walk(start.b, first);
  const cells = [...back.cells.reverse(), ...start.cells, ...on.cells];
  const others = (id: number) => graph.nodes[id].links.filter((l) => graph.links[l].kind !== "drop").length > 1;
  return { cells, shared: [others(back.end), others(on.end)], narrow: cells.filter((i) => !(g.main[i] & MAIN_BORE)).length };
}

/** Whether two tiles are on the same stretch. */
export function sameStretch(g: Grid, a: number, b: number): boolean {
  const s = stretchAt(g, a);
  return !!s && s.cells.includes(b) && !!stretchAt(g, b)?.cells.includes(a);
}

/**
 * Whether a tile is AN END OF THE STRETCH through `looked` THAT CAN BE TAKEN
 * HOLD OF and moved: one of its two ends, with nothing else hanging on it —
 * a tee's other runs would be left without their joint.
 */
export function movableEnd(g: Grid, looked: number, cell: number): boolean {
  const s = stretchAt(g, looked);
  if (!s || s.cells.length < 2) return false;
  const last = s.cells.length - 1;
  return (cell === s.cells[0] && !s.shared[0]) || (cell === s.cells[last] && !s.shared[1]);
}

const SIDES = ["N", "E", "S", "W"] as const;

/**
 * WHAT LIFTING A STRETCH LEAVES: every tile's new `main` and `mainEnd`, for
 * the tiles it changes. Its own tiles go — but an end other runs hang on
 * stays, without its join this way; and where that leaves a pipe with one
 * join and no fitting, a CAP goes on it.
 */
export function deleteStretch(g: Grid, s: Stretch): { cell: number; main: number; end: number }[] {
  const out = new Map<number, { cell: number; main: number; end: number }>();
  const last = s.cells.length - 1;
  const keep = (k: number) => (k === 0 && s.shared[0]) || (k === last && s.shared[1]);
  const set = (cell: number, main: number, end: number) => out.set(cell, { cell, main, end });
  for (const [k, cell] of s.cells.entries()) if (!keep(k)) set(cell, 0, 0);
  // THE ENDS THAT STAY lose their join toward the stretch; a loose end is capped.
  for (const k of [0, last]) {
    if (!keep(k) || s.cells.length < 2) continue;
    const cell = s.cells[k], beside = s.cells[k === 0 ? 1 : last - 1];
    const x = cell % g.w, y = (cell / g.w) | 0, dx = (beside % g.w) - x, dy = ((beside / g.w) | 0) - y;
    const side = SIDES.find((sd) => NEIGHBOUR[sd][0] === dx && NEIGHBOUR[sd][1] === dy);
    if (!side) continue;
    const flags = g.main[cell] & ~15, joins = (g.main[cell] & 15) & ~DIR[side];
    const count = SIDES.filter((sd) => joins & DIR[sd]).length;
    const end = g.mainEnd[cell] || (count === 1 ? MAIN_END.cap : 0);
    set(cell, count || end ? flags | joins : 0, count || end ? end : 0);
  }
  return [...out.values()];
}

/** The tiles a sewer's tile is joined to. */
const sewerJoins = (g: Grid, i: number): number[] => {
  const x = i % g.w, y = (i / g.w) | 0;
  return SIDES.filter((s) => sewerJoined(g, x, y, s)).map((s) => idx(g, x + NEIGHBOUR[s][0], y + NEIGHBOUR[s][1]));
};

/** The stretch of UNDERGROUND SEWER through a tile, from one end or junction to the next: manholes and bends along it are part of it. @see stretchAt */
export function sewerStretchAt(g: Grid, cell: number): Stretch | null {
  if (!hasSewer(g, cell)) return null;
  const cells = [cell], first = sewerJoins(g, cell);
  /** On from the tile, away from the one before, to where the run is no longer one run; true if it came round to where it began. */
  const walk = (from: number, add: (i: number) => void): boolean => {
    let was = cell, at = from;
    for (let n = 0; n < g.sewer.length; n++) {
      if (at === cell) return true;
      add(at);
      const next = sewerJoins(g, at);
      if (next.length !== 2) return false;
      const on = next[0] === was ? next[1] : next[0];
      was = at; at = on;
    }
    return true;
  };
  // (On a junction itself: the first of the runs that leave it.)
  const ring = first.length > 0 && walk(first[0], (i) => cells.push(i));
  if (first.length === 2 && !ring) walk(first[1], (i) => cells.unshift(i));
  const shared = (i: number) => !ring && cells.length > 1 && sewerJoins(g, i).length > 1;
  return { cells, shared: [shared(cells[0]), shared(cells[cells.length - 1])], narrow: cells.filter((i) => !(g.sewer[i] & SEWER_BORE)).length };
}

/** What taking a stretch of underground sewer up leaves: an end other runs hang on stays, with a manhole where that makes it the end of one. @see deleteStretch */
export function deleteSewerStretch(g: Grid, s: Stretch): { cell: number; sewer: number; fit: number }[] {
  const last = s.cells.length - 1, solve = solveSewers(g);
  return s.cells.map((cell, k) => {
    if (!((k === 0 && s.shared[0]) || (k === last && s.shared[1]))) return { cell, sewer: 0, fit: 0 };
    const beside = s.cells[k === 0 ? 1 : last - 1], x = cell % g.w, y = (cell / g.w) | 0;
    const side = SIDES.find((d) => idx(g, x + NEIGHBOUR[d][0], y + NEIGHBOUR[d][1]) === beside)!;
    const sewer = g.sewer[cell] & ~DIR[side], left = SIDES.filter((d) => sewer & DIR[d]).length;
    const fit = g.sewerFit[cell] || (left === 1 && solve.kind[cell] === SEWER_KIND.buried ? SEWER_FIT.node : 0);
    return { cell, sewer, fit };
  });
}
