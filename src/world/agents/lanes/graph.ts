/**
 * World v2 — THE LANE GRAPH: the roads as traffic and walkers use them, built
 * from the road cells once per change of the roads.
 *
 * STREETS (`roads/streets.ts`) are the runs of road between junctions. A
 * CLEAN street is straight: slices of the same width across, each joined to
 * the next all the way across, and nothing joining it from the side. Each
 * gets LANES, a straight line each from end to end, placed where the paint
 * puts them: a lone lane each way ±0.12 from the middle of a one-cell road,
 * a lane a cell on a road two wide, more on wider roads. Traffic keeps right.
 *
 * JUNCTIONS are the rest: the cells no clean street has, joined up into
 * regions. The streets meeting there are its ARMS. Through a junction run
 * CONNECTORS, a curve from each lane in to each lane out it may take — the
 * right-hand lane turns right, the left-hand turns left, any goes straight —
 * and where two of those come within a lane's width of each other, a
 * CONFLICT ZONE, which phase 2's rules hand out one car at a time. A
 * ROUNDABOUT is a ring instead: lanes round it from port to port, with
 * curves on and off. A dead end gets a U-turn, and a street off the edge of
 * the map is where trips from the world beyond come and go.
 *
 * PAVEMENTS are wherever a road cell has no road beside it, as the paint
 * has them: a strip along each kerb, joined along the street, round outer
 * corners, and round the kerb's nub where a side street leaves. Across each
 * street's mouth at a junction, a CROSSING joins the kerbs either side. A
 * walker gets anywhere on the pavements, crossing only there.
 *
 * Pure: from the grid to plain data, in tile space (a cell's middle at its
 * whole coordinates). Heights are the road's, looked up where a mover is.
 */
import { NEIGHBOUR } from "../../../iso/dir";
import { idx, inBounds, structureAt, type Grid } from "../../grid";
import { connects, isPaved } from "../../roads/mask";
import { roadsKey, streetsOf } from "../../roads/streets";
import { YARD_DEFS } from "../../landmarks/yard";
import { groundMode } from "../../render/ground-mode";
import {
  add, arc, chaikin, cross, cubic, distToLine, dot, lengths, minRadius, norm, pointAt, right, sub, turnCurve, type Pt, FAR_TURN, KEEP, NEAR_TURN } from "./geometry";

/** How far back of a crossing's middle a car's nose waits at a junction, tiles: clear of its stripes. @see render/road-paint stopLine */
export const CROSS_HOLD = 0.3;
/** The pavement's width with its kerb, tiles: `WALK` in render/road-paint.ts. */
export const WALK = 0.26;
/** How far from a cell's middle a walker on its pavement is. */
export const PAVE_AT = 0.5 - WALK / 2;
/** How far a lay-by sets the kerb back into the pavement, tiles: a parked car out of the lane. */
export const LAYBY = 0.175;
/** How far from a cell's middle a walker on the pavement beside a lay-by is. */
export const LAYBY_AT = 0.5 - (WALK - LAYBY) / 2;
/**
 * Two curves nearer than this, tiles, are in each other's way; or nearer
 * than {@link LANE_SWEEP} where they cross at an angle, since a car's body
 * swings wide of its line on a turn. Lanes side by side, either way, are not.
 */
export const LANE_CLEAR = 0.22;
export const LANE_SWEEP = 0.42;
/** How clear of the junction's other curves a car waiting at its line keeps its nose. */
export const HOLD_CLEAR = 0.3;

const DIRS = ["N", "E", "S", "W"] as const;
export type Dir = (typeof DIRS)[number];
const V = (d: Dir): Pt => ({ x: NEIGHBOUR[d][0], y: NEIGHBOUR[d][1] });
const dirOf = (h: Pt): Dir => (h.x < 0 ? "N" : h.x > 0 ? "S" : h.y < 0 ? "E" : "W");

export type Turn = "straight" | "left" | "right" | "uturn";

export type Lane = {
  id: number;
  /** A street's lane; a curve through a junction; a ring's piece between ports; on or off a ring. */
  kind: "street" | "connector" | "ring" | "entry" | "exit";
  pts: Pt[];
  at: Float32Array;
  len: number;
  /** The lanes it leads into. */
  next: number[];
  /** A street lane's street, its slot from the middle (0 nearest it), and how many lanes its way has. */
  street?: number;
  slot?: number;
  lanes?: number;
  /** A street lane's neighbours going the same way, a slot either side: where a car may change lane to. */
  beside?: number[];
  /** Where along a street's lane it turns sharply — the two ends of its slant through a jog: a long vehicle swings there. */
  kinks?: number[];
  /** On a street one cell wide, the lane the other way: what a long vehicle turning in swings over. */
  opposite?: number;
  /** A curve's junction, the arm it comes in from (an index into the junction's arms), the way it turns, and its tightest radius. */
  junction?: number;
  arm?: number;
  turn?: Turn;
  radius?: number;
  /** Where it starts or ends at the edge of the map: trips from or to the world beyond. */
  source?: boolean;
  sink?: boolean;
  /** Conflict zones along it, by id. */
  zones: number[];
  /**
   * Into a junction: how far short of its end a car waiting to go in keeps
   * its nose, clear of every curve across the junction but its own. @see HOLD_CLEAR
   */
  hold?: number;
};

/** Where two curves of a junction come within {@link LANE_CLEAR}: `sa` along `a`, `sb` along `b`. */
/** Two curves that come near: where along each they first do (`sa`, `sb`) and last do (`ea`, `eb`). */
export type Zone = { id: number; junction: number; a: number; sa: number; ea: number; b: number; sb: number; eb: number; merge: boolean };

export type JunctionKind = "end" | "bend" | "priority" | "signals" | "roundabout";

export type Arm = {
  street: number;
  /** Which end of its street: 0 the low end along its axis, 1 the high. */
  end: 0 | 1;
  /** Out of the junction, along the street. */
  out: Pt;
  /** Cells across. */
  width: number;
  /** Its lanes into the junction and out of it, by slot. */
  inLanes: number[];
  outLanes: number[];
  /** On the main road through a priority junction. */
  major: boolean;
  crossing?: number;
};

export type Junction = { id: number; kind: JunctionKind; cells: number[]; centre: Pt; arms: Arm[] };

export type Street = {
  id: number;
  axis: "x" | "y";
  /** Its first and last slice along the axis. */
  a0: number;
  a1: number;
  /** Each slice's first and last cell across, from `a0` on. */
  span: [number, number][];
  /** Cells across, as most of it is. */
  width: number;
  /** Its middle across at each slice, smoothed: a road drawn as a staircase is driven as a slope. */
  mid: number[];
  /** What each end meets: a junction (its id), the edge of the map, or nothing. */
  ends: [StreetEnd, StreetEnd];
  lanes: number[];
};
export type StreetEnd = { kind: "junction"; junction: number } | { kind: "rim" } | { kind: "dead" };

/**
 * A PARKING BAY at the kerb, out of the lanes: the lane it is beside and where
 * along it, how far to the lane's right a car in it stands, where that is and
 * which way it faces, its cell and the kerb's side of it. On a street one cell
 * wide it is in a `layby`, the kerb set back into the pavement; on a wider
 * one, in the parking strip. Painted as bays. @see agents/parking, render/road-paint
 */
export type Bay = { id: number; lane: number; s: number; side: number; x: number; y: number; heading: number; cell: number; kerb: Dir; layby: boolean };
/**
 * A BUS STOP's site, at the kerb: the lane a bus stops in and where along it,
 * how far to the lane's right it stands, in at the kerb, where that is and
 * which way it faces; the
 * cell and its kerb; and on the pavement, where people wait for it.
 * @see agents/bus-routes
 */
export type Stop = {
  id: number; lane: number; s: number; side: number; x: number; y: number; heading: number;
  cell: number; kerb: Dir; wait: Pt; street: number;
};

export type WalkEdge = { a: number; b: number; len: number; crossing?: number };
/**
 * A way over a street, kerb to kerb, across the middle of one slice of it: at
 * the mouth of a junction (`junction`, `end`), or along it (`junction` -1).
 * `cells`, the slice's cells across. `long`: along a street long enough to
 * have a zebra, on a fine enough one, as a junction's mouth does. @see render/street-props roadDressOf
 */
export type Crossing = { id: number; a: number; b: number; junction: number; street: number; end?: 0 | 1; cells: number[]; long?: true };

export type LaneGraph = {
  lanes: Lane[];
  zones: Zone[];
  junctions: Junction[];
  streets: Street[];
  /** The pavements: points, the stretches between them, and each point's stretches. */
  /** The pavements: points, stretches between them, and each point's stretches; `at`, a point by its cell corner (`x,y,sx,sy`) or kerb middle (`x,y,m,side`). */
  walk: { nodes: Pt[]; edges: WalkEdge[]; adj: number[][]; at: Map<string, number> };
  crossings: Crossing[];
  bays: Bay[];
  /** Where a bus may stop: a site every few cells along each kerb of a long enough street. @see agents/bus-routes */
  stops: Stop[];
  /** Road cells left out of any street or junction: joined to nothing. */
  loose: number;
};

/**
 * THE LANES OF A ROAD `k` cells wide: a lane each way a cell, up to four —
 * each about as wide as a one-cell street's — between the middle and a
 * parking strip along each kerb (a one-cell street parks in its lane).
 * `laneSpan`, how wide they are together, each way, tiles; `laneOffset`,
 * where slot `i` runs, right of the middle, slot 0 innermost; `laneLines`,
 * where the paint divides them, right of the middle: the centre line first.
 * @see roads/looks Look.ln, render/road-paint laneLines
 */
/** A U-turn at a dead end: how far past its lanes' ends it bulges, as a share of the way across it; and how far past the last cell's middle there is road to turn on. @see turnCurve */
const UTURN_BULGE = 0.675, UTURN_ROOM = 0.16;
export const PARK_STRIP = 0.2;
/** From this many cells wide a road has a hard shoulder where a narrower one has parking bays. */
export const SHOULDERED = 3;
export const lanesFor = (k: number) => (k <= 1 ? 1 : Math.min(4, k));
/**
 * A LANE AT ITS WIDEST, tiles: 3.65 m, a motorway's — a wider road has a wider shoulder, not wider lanes. And HALF
 * THE CENTRAL RESERVATION of a road with one (three cells wide or more): 1.8 m across; its lanes begin a marginal
 * strip clear of it. @see cars/models TILES_PER_M, roads/looks MEDIAN_FROM
 */
export const LANE_MAX = 3.65 * 0.09, MEDIAN_HALF = 0.081, MEDIAN_CLEAR = 0.025;
/** Where a road's lanes begin, out from its middle: past its central reservation, where it has one. */
export const laneInner = (k: number) => (k >= 3 ? MEDIAN_HALF + MEDIAN_CLEAR : 0);
export const laneSpan = (k: number) => Math.min(lanesFor(k) * LANE_MAX, k / 2 - WALK - laneInner(k) - (k > 1 ? PARK_STRIP : 0));
/** Where its lanes end, out from its middle: its shoulder line, or its bays'. */
export const laneEdge = (k: number) => laneInner(k) + laneSpan(k);
export const laneOffset = (k: number, i: number) => laneInner(k) + ((i + 0.5) * laneSpan(k)) / lanesFor(k);
/**
 * HOW A JOG IS SPREAD. Where a wide road steps a cell sideways in the length of a cell, a line `q` out from its
 * middle crosses not in the jog's own slice but `q × (1 − spread)` along from it — sooner on the side the road
 * steps toward, later on the other — so the lanes keep their distance through the slant, which sheared straight
 * across would bring them to seven tenths of it and their traffic into each other. As far as that goes (√2,
 * lanes their full width apart) while the outside lane's traffic stays off the pavement. @see roads/looks, render/road-paint
 */
export const jogSpread = (k: number) => Math.max(1, Math.min(Math.SQRT2, (k / 2 - WALK - 0.02 - 0.115) / laneOffset(k, lanesFor(k) - 1)));
export const laneLines = (k: number): number[] => {
  const n = lanesFor(k), out = [0];
  for (let i = 1; i < n; i++) { const q = laneInner(k) + (i * laneSpan(k)) / n; out.push(q, -q); }
  return out;
};

/**
 * A map's lanes, built once for each state of its roads: a road laid built them for the roads' looks and again for
 * the traffic, each a walk of every street. Read only. @see roadsKey
 */
type Built = { rev: number; roads: string; G: LaneGraph; due?: { roads: string; rev: number; steps: Generator<void, LaneGraph> }; /** Frames to go, after new lanes are done, before what waits on them last is worked out. @see lanesSettling */ settle?: number };
const built = new WeakMap<Grid, Built>();
let deferring = false;
/**
 * NOT ALL AT ONCE, where it is on: a map whose roads change goes on with the lanes it had — a road laid has none
 * yet, as a road being built has none — while its new ones are built a little a frame by {@link pumpLanes}. A
 * town's lanes are a hundredth of a second and more to build, and laying one tile of road stopped the game for it.
 * Off, as it is for anything that does not draw frames, the lanes are always the roads'.
 */
export const deferLanes = (on: boolean) => { deferring = on; };
/** Whether a map's lanes are behind its roads: new ones are being built. @see deferLanes */
export const lanesDue = (g: Grid) => { buildLaneGraph(g); return built.get(g)?.due !== undefined; };
/**
 * WHAT WAITS ON NEW LANES COMES A FRAME AFTER ANOTHER, so no one frame has all of it: how many frames a map's lanes
 * have yet to settle — Infinity while they are behind its roads, then counted down a frame at a time from
 * {@link SETTLE} by {@link pumpLanes}, and 0 once all that waits on them has been worked out. The bus routes are
 * worked out from {@link SETTLE_BUSES} down, a little a frame, until the traffic takes the lanes up at {@link SETTLE_TRAFFIC}, the roads' looks
 * are gone over at {@link SETTLE_LOOKS}, who sits where at {@link SETTLE_SEATS}, and the streets' levels at 0.
 */
export const SETTLE = 8, SETTLE_BUSES = 7, SETTLE_TRAFFIC = 3, SETTLE_LOOKS = 2, SETTLE_SEATS = 1;
export const lanesSettle = (g: Grid): number => (!deferring ? 0 : lanesDue(g) ? Infinity : built.get(g)?.settle ?? 0);
/** Whether a map's lanes are behind its roads, or only just caught up. @see lanesSettle */
export const lanesSettling = (g: Grid) => lanesSettle(g) > 0;
/** What a map's lanes are kept by: its roads, and where anything is built — a lay-by is cut only beside a building. @see baysOf */
function lanesKey(g: Grid): string {
  let on = 0;
  for (let i = 0; i < g.structureAt.length; i++) if (g.structureAt[i] >= 0) on = (Math.imul(on ^ (i + 1), 0x01000193) + i) | 0;
  return `${roadsKey(g)}|${on}`;
}
const finish = (steps: Generator<void, LaneGraph>): LaneGraph => { for (;;) { const r = steps.next(); if (r.done) return r.value; } };
export function buildLaneGraph(g: Grid): LaneGraph {
  const was = built.get(g);
  if (was && was.rev === g.rev && was.roads.startsWith(groundMode())) return was.G;
  const roads = lanesKey(g);
  if (was && was.roads === roads) { was.rev = g.rev; was.due = undefined; return was.G; }
  if (deferring && was) {
    // (The lanes it had, and the new ones begun: begun again if the roads have changed since they were.)
    if (!was.due || was.due.roads !== roads) was.due = { roads, rev: g.rev, steps: lanesSteps(g) };
    else was.due.rev = g.rev;
    was.rev = g.rev;
    return was.G;
  }
  const G = finish(lanesSteps(g));
  built.set(g, { rev: g.rev, roads, G });
  return G;
}
/**
 * Build a little more of a map's new lanes, for about `ms`: true when they are done, and the map's lanes are its
 * roads' again. Once a frame. @see deferLanes
 */
export function pumpLanes(g: Grid, ms: number): boolean {
  buildLaneGraph(g);
  const was = built.get(g), due = was?.due;
  if (!was || !due) { if (was?.settle) was.settle--; return false; }
  const t0 = performance.now();
  for (;;) {
    const r = due.steps.next();
    if (r.done) { was.G = r.value; was.roads = due.roads; was.due = undefined; was.settle = SETTLE; return true; }
    if (performance.now() - t0 >= ms) return false;
  }
}
/**
 * THE LANES, BUILT A STAGE AT A TIME: it stops between its stages, and between one junction and the next, to be
 * taken up again — in a later frame, where a town's worth is not to be had inside one. @see pumpLanes
 */
function* lanesSteps(g: Grid): Generator<void, LaneGraph> {
  const n = g.w * g.h;
  const S = streetsOf(g);
  const cellOf = (i: number): Pt => ({ x: i % g.w, y: (i / g.w) | 0 });
  const ways = (i: number) => { const c = cellOf(i); return DIRS.filter((d) => connects(g, c.x, c.y, d)); };

  // ── streets: which are clean ──────────────────────────────────────────
  const streets: Street[] = [];
  const streetOf = new Int32Array(n).fill(-1);
  const junctionCell = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (S.of[i] < 0 && isPaved(g, i % g.w, (i / g.w) | 0) && ways(i).length) junctionCell[i] = 1;
  const drafts: Draft[] = [];
  const of = S.of.slice();
  let ids = S.tiles.length;
  for (const cells of S.tiles) {
    const d = cleanStreet(g, cells, of);
    if (d) { drafts.push(d); continue; }
    // NOT STRAIGHT: cut it at its corners, and try the pieces.
    const { pieces, corners } = cutAtCorners(g, cells);
    for (const i of corners) { junctionCell[i] = 1; of[i] = -1; }
    for (const piece of pieces) {
      const id = ids++;
      for (const i of piece) of[i] = id;
      const p = cleanStreet(g, piece, of);
      if (p) drafts.push(p);
      else for (const i of piece) junctionCell[i] = 1;
    }
  }

  yield;
  // ── junction regions ─────────────────────────────────────────────────
  const region = new Int32Array(n).fill(-1);
  const junctions: Junction[] = [];
  for (let i0 = 0; i0 < n; i0++) {
    if (!junctionCell[i0] || region[i0] >= 0) continue;
    const id = junctions.length, cells = [i0];
    region[i0] = id;
    for (let q = 0; q < cells.length; q++) {
      const c = cellOf(cells[q]);
      for (const d of DIRS) {
        if (!connects(g, c.x, c.y, d)) continue;
        const j = idx(g, c.x + NEIGHBOUR[d][0], c.y + NEIGHBOUR[d][1]);
        if (junctionCell[j] && region[j] < 0) { region[j] = id; cells.push(j); }
      }
    }
    const centre = cells.reduce((p, i) => add(p, cellOf(i), 1 / cells.length), { x: 0, y: 0 });
    junctions.push({ id, kind: "end", cells, centre, arms: [] });
  }

  yield;
  // ── street lanes ─────────────────────────────────────────────────────
  const lanes: Lane[] = [];
  const mk = (l: Omit<Lane, "id" | "at" | "len" | "next" | "zones">): Lane => {
    const at = lengths(l.pts);
    const lane: Lane = { ...l, id: lanes.length, at, len: at[at.length - 1], next: [], zones: [] };
    lanes.push(lane);
    return lane;
  };
  for (const d of drafts) {
    const id = streets.length;
    for (const i of d.cells) streetOf[i] = id;
    const k = d.width;
    const ends: [StreetEnd, StreetEnd] = [0, 1].map((e) => {
      if (d.ends[e] !== "junction") return { kind: d.ends[e] } as StreetEnd;
      return { kind: "junction", junction: region[d.into[e]] } as StreetEnd;
    }) as [StreetEnd, StreetEnd];
    // A road one cell wide is smoothed through its steps: there is a kerb's width to spare either side. A wider
    // one keeps to its cells' middle, slice by slice — its lanes fill it, and smoothed they ran over the kerb
    // where it jogs a cell sideways. @see roads/looks, which paints its lines the same way
    // (A slice wider than the road and no jog — a cell of paving beside it — is the road where it was: the part of
    // the slice nearest the slice before, not its middle.)
    const rawMid: number[] = [];
    d.span.forEach(([b0, b1], q) => {
      const jogs = q > 0 && q + 1 < d.span.length && d.span[q - 1][0] !== d.span[q + 1][0];
      if (b1 - b0 + 1 <= k || jogs || k < 2) { rawMid.push((b0 + b1) / 2); return; }
      const want = q > 0 ? rawMid[q - 1] : (b0 + b0 + k - 1) / 2, lo = b0 + (k - 1) / 2, hi = b1 - (k - 1) / 2;
      rawMid.push(Math.max(lo, Math.min(hi, want)));
    });
    const mid = d.width > 1 ? rawMid : smooth(rawMid);
    const st: Street = { id, axis: d.axis, a0: d.a0, a1: d.a1, span: d.span, width: k, mid, ends, lanes: [] };
    streets.push(st);
    // A lane runs from gate to gate; at a dead end it stops short, for the U-turn.
    // SHORT ENOUGH that the widest turn — its outside lane round to the inside lane back, bulging two thirds of
    // the way across between them — stays on the road: on a road four cells wide that is most of a cell back.
    const short = Math.min(-0.05, UTURN_ROOM - UTURN_BULGE * (laneOffset(k, lanesFor(k) - 1) + laneOffset(k, 0)));
    const endAt = (e: 0 | 1) => (e ? d.a1 + (ends[1].kind === "dead" ? short : 0.5) : d.a0 - (ends[0].kind === "dead" ? short : 0.5));
    const P = (a: number, b: number): Pt => (d.axis === "x" ? { x: a, y: b } : { x: b, y: a });
    const hPlus: Pt = d.axis === "x" ? { x: 1, y: 0 } : { x: 0, y: 1 };
    const rPlus = right(hPlus), bSign = d.axis === "x" ? rPlus.y : rPlus.x;
    // A stub too short to turn in has no lanes.
    const room = endAt(1) - endAt(0) > 0.2;
    for (const sign of room ? [1, -1] : []) {
      const way: Lane[] = [];
      for (let s = 0; s < lanesFor(k); s++) {
        const off = bSign * sign * laneOffset(k, s);
        const line: Pt[] = [P(endAt(0), mid[0] + off)];
        let past = -Infinity;
        for (let a = d.a0; a <= d.a1; a++) {
          const at = a === d.a0 ? Math.max(a, endAt(0)) : a === d.a1 ? Math.min(a, endAt(1)) : a;
          // WHERE A WIDE ROAD JOGS a cell sideways — the one slice a cell wider — the lane crosses in that slice,
          // edge to edge, as the kerbs and the lines do, and runs straight either side of it. @see roads/looks
          const n = a - d.a0, [b0, b1] = d.span[n];
          if (k > 1 && b1 - b0 + 1 > k && a > d.a0 && a < d.a1 && mid[n + 1] !== mid[n - 1]) {
            // (Each lane a little along from the slice, by how far out it is. @see jogSpread)
            const sh = Math.sign(mid[n + 1] - mid[n - 1]) * off * (1 - jogSpread(k));
            const x0 = Math.max(endAt(0) + 0.05, a - 0.5 + sh), x1 = Math.min(endAt(1) - 0.05, a + 0.5 + sh);
            // The slices' own points either side that this takes the place of: on the straight it leaves and joins.
            while (line.length > 1 && (d.axis === "x" ? line[line.length - 1].x : line[line.length - 1].y) >= x0 - 0.02) line.pop();
            line.push(P(x0, mid[n - 1] + off), P(x1, mid[n + 1] + off));
            past = x1;
            continue;
          }
          if (at <= past + 0.02) continue;
          line.push(P(at, mid[n] + off));
        }
        line.push(P(endAt(1), mid[mid.length - 1] + off));
        const pts = straighten(sign > 0 ? line : line.reverse());
        const startEnd = sign > 0 ? 0 : 1, finishEnd = sign > 0 ? 1 : 0;
        const l = mk({
          kind: "street", pts, street: id, slot: s, lanes: lanesFor(k),
          ...(ends[startEnd].kind === "rim" ? { source: true } : {}),
          ...(ends[finishEnd].kind === "rim" ? { sink: true } : {}),
        });
        // Where it turns by more than a little: a jog's two corners.
        const kinks: number[] = [];
        for (let q = 1; q + 1 < pts.length; q++) {
          const h0 = norm(sub(pts[q], pts[q - 1])), h1 = norm(sub(pts[q + 1], pts[q]));
          if (Math.abs(cross(h0, h1)) > 0.3) kinks.push(l.at[q]);
        }
        if (kinks.length) l.kinks = kinks;
        st.lanes.push(l.id);
        way.push(l);
      }
      for (let s = 1; s < way.length; s++) {
        (way[s - 1].beside ??= []).push(way[s].id);
        (way[s].beside ??= []).push(way[s - 1].id);
      }
    }
    // One cell wide: each way the other's opposite, swung over by a long vehicle turning in.
    if (k === 1 && st.lanes.length === 2) {
      lanes[st.lanes[0]].opposite = st.lanes[1];
      lanes[st.lanes[1]].opposite = st.lanes[0];
    }
    // Its ends as arms of their junctions.
    for (const e of [0, 1] as const) {
      const end = ends[e];
      if (end.kind !== "junction" || end.junction < 0) continue;
      const out: Pt = e ? { x: -hPlus.x, y: -hPlus.y } : hPlus;
      const inward = (l: Lane) => dot(heading(l), out) < 0;
      const mine = st.lanes.map((x) => lanes[x]);
      const bySlot = (a: Lane, b: Lane) => a.slot! - b.slot!;
      junctions[end.junction].arms.push({
        street: id, end: e, out, width: k, major: false,
        inLanes: mine.filter(inward).sort(bySlot).map((l) => l.id),
        outLanes: mine.filter((l) => !inward(l)).sort(bySlot).map((l) => l.id),
      });
    }
    // DEAD ENDS turn round: each lane in to the lane out beside the middle.
    for (const e of [0, 1] as const) {
      if (ends[e].kind !== "dead") continue;
      const into = st.lanes.map((x) => lanes[x]).filter((l) => (e ? heading(l)[d.axis] > 0 : heading(l)[d.axis] < 0));
      const back = st.lanes.map((x) => lanes[x]).find((l) => l.slot === 0 && !into.includes(l));
      if (!back) continue;
      for (const l of into) {
        const p0 = l.pts[l.pts.length - 1], p1 = back.pts[0];
        const u = mk({ kind: "connector", pts: turnCurve(p0, heading(l), p1, heading(back), 8), turn: "uturn" });
        u.radius = minRadius(u.pts);
        l.next.push(u.id);
        u.next.push(back.id);
      }
    }
  }

  yield;
  // ── junctions: what each is, and the way through ─────────────────────
  const zones: Zone[] = [];
  for (const J of junctions) {
    yield;
    J.kind = kindOf(J, g.w);
    if (J.kind === "priority") markMajor(J, streets);
    const inner: Lane[] = J.kind === "roundabout" ? ring(J, lanes, mk) : throughJunction(g, J, lanes, mk, region);
    for (const l of inner) l.junction = J.id;
    findZones(J.id, inner, zones);
    // WHERE TO WAIT on each lane in: back from the edge until clear of the
    // curves of everyone else crossing the junction.
    for (const A of J.arms) for (const id of A.inLanes) {
      const l = lanes[id];
      const others = inner.filter((c) => !l.next.includes(c.id));
      let hold = 0.12;
      while (hold < 0.6 && others.some((c) => distToLine(pointAt(l.pts, l.at, l.len - hold).p, c.pts) < HOLD_CLEAR)) hold += 0.04;
      l.hold = hold;
    }
  }
  for (const z of zones) { lanes[z.a].zones.push(z.id); lanes[z.b].zones.push(z.id); }

  yield;
  // ── pavements ────────────────────────────────────────────────────────
  const { walk, crossings, mouths } = pavements(g, streets, junctions);
  yield;
  // Cars wait behind a junction's crossings, clear of them for whoever walks over — and, crossed or not, of a bus swinging round.
  for (const J of junctions) {
    for (const A of J.arms) {
      const m = mouths.get(A);
      if (!m) continue;
      for (const id of A.inLanes) {
        const l = lanes[id], e = l.pts[l.pts.length - 1];
        const back = Math.abs(dot({ x: e.x - m.x, y: e.y - m.y }, heading(l)));
        l.hold = Math.max(l.hold ?? 0, back + CROSS_HOLD);
      }
    }
  }

  let loose = 0;
  for (let i = 0; i < n; i++) if (isPaved(g, i % g.w, (i / g.w) | 0) && streetOf[i] < 0 && region[i] < 0) loose++;
  yield;
  const { stops, kept } = stopsOf(g, streets, lanes, crossings);
  yield;
  const bays = baysOf(g, streets, lanes, crossings, kept);
  layBack(g, walk, bays);
  return { lanes, zones, junctions, streets, walk, crossings, bays, stops, loose };
}

/** A parked car's half width and the gap it keeps from the kerb, tiles. */
const BAY_HALF = 0.085, BAY_KERB = 0.005;
/** Bays a cell, along the kerb; and slices clear of a street's end, or of a crossing, before the first. */
export const BAYS_A_CELL = 2;
const BAY_CLEAR = 2;
/** On a street one cell wide, at most this many cells of lay-by together, and this many clear between. */
const RUN_CELLS = 3, RUN_GAP = 2;

/**
 * BUS STOP SITES: on each kerb of a street at
 * least `STOP_STREET` long, one every `STOP_EVERY` cells, the two kerbs
 * staggered; where the kerb has no road off it, clear of ramps, crossings and
 * the junctions. Each keeps the kerb a cell either side of it clear of
 * parking. `kept`, those cells.
 */
const STOP_STREET = 6, STOP_EVERY = 7, STOP_CLEAR = 2;
/** A bus's half width, tiles, and how far in from the kerb it stands. */
const BUS_HALF = 0.11, BUS_KERB = 0.015;
/** How far in a bus stands at a stop on a street a cell wide, at most: not pulled in (& so not passed). @see town pulled */
const BUS_NARROW = 0.08;
function stopsOf(g: Grid, streets: readonly Street[], lanes: readonly Lane[], crossings: readonly Crossing[]): { stops: Stop[]; kept: Set<string> } {
  const stops: Stop[] = [], kept = new Set<string>();
  const crossed = new Set<string>();
  for (const c of crossings) {
    const st = streets[c.street], cell = { x: c.cells[0] % g.w, y: (c.cells[0] / g.w) | 0 };
    const a = st.axis === "x" ? cell.x : cell.y;
    for (let k = -1; k <= 1; k++) crossed.add(`${st.id},${a + k}`);
  }
  // Nor where a wide road jogs a cell sideways, nor a cell either side: nothing stands at a kerb that slants.
  for (const st of streets) st.span.forEach(([b0, b1], n) => { if (st.width > 1 && b1 - b0 + 1 > st.width) for (let k = -1; k <= 1; k++) crossed.add(`${st.id},${st.a0 + n + k}`); });
  for (const st of streets) {
    if (st.a1 - st.a0 + 1 < STOP_STREET || st.ends.some((e) => e.kind === "dead")) continue;
    const outer = st.lanes.map((id) => lanes[id]).filter((l) => l.slot === (l.lanes ?? 1) - 1);
    for (const l of outer) {
      const r0 = right(pointAt(l.pts, l.at, l.len / 2).h);
      const sign = st.axis === "x" ? Math.sign(r0.y) : Math.sign(r0.x);
      const kerb = dirOf(st.axis === "x" ? { x: 0, y: sign } : { x: sign, y: 0 });
      const v = V(kerb), clear = STOP_CLEAR;
      for (let a = st.a0 + clear; a <= st.a1 - clear; a++) {
        if ((a - st.a0 + (sign > 0 ? 0 : 3)) % STOP_EVERY !== 3 || crossed.has(`${st.id},${a}`)) continue;
        const [b0, b1] = st.span[a - st.a0];
        const b = sign > 0 ? b1 : b0;
        const x = st.axis === "x" ? a : b, y = st.axis === "x" ? b : a;
        if (g.ramp[idx(g, x, y)] || connects(g, x, y, kerb) || !inBounds(g, x + v.x, y + v.y)) continue;
        // In at the kerb, out of the lane.
        const edge = (st.axis === "x" ? y : x) + sign * (0.5 - WALK);
        const p = st.axis === "x" ? { x: a, y: edge } : { x: edge, y: a };
        const { s, h } = nearestPoint(p, l);
        const on = pointAt(l.pts, l.at, s).p, r = right(h);
        // (On a street a cell wide, only a little: still in its lane, those behind wait for it.)
        const side = Math.min(dot({ x: p.x - on.x, y: p.y - on.y }, r) - BUS_HALF - BUS_KERB, st.width < 2 ? BUS_NARROW : Infinity);
        if (s < 1 || s > l.len - 1) continue;
        stops.push({
          id: stops.length, lane: l.id, s, side, x: on.x + r.x * side, y: on.y + r.y * side, heading: Math.atan2(h.y, h.x),
          cell: idx(g, x, y), kerb, wait: { x: x + v.x * PAVE_AT, y: y + v.y * PAVE_AT }, street: st.id,
        });
        for (let k = -1; k <= 1; k++) kept.add(`${st.id},${a + k},${sign}`);
      }
    }
  }
  return { stops, kept };
}

/**
 * THE PARKING BAYS. Along the kerbs of a street where buildings front it, two
 * a cell, clear of its ends and its crossings: on a street one cell wide in
 * lay-bys on one side only, the side more of them front, each run of them
 * with a plain kerb either end for the lay-by to taper in along; on a wider
 * one, both, in the parking strip beside its outer lanes.
 */
function baysOf(g: Grid, streets: readonly Street[], lanes: readonly Lane[], crossings: readonly Crossing[], kept: ReadonlySet<string> = new Set()): Bay[] {
  const bays: Bay[] = [];
  const crossed = new Set<string>();
  for (const c of crossings) {
    const st = streets[c.street], cell = { x: c.cells[0] % g.w, y: (c.cells[0] / g.w) | 0 };
    const a = st.axis === "x" ? cell.x : cell.y;
    for (let k = -1; k <= 1; k++) crossed.add(`${st.id},${a + k}`);
  }
  // Nor where a wide road jogs a cell sideways, nor a cell either side: nothing stands at a kerb that slants.
  for (const st of streets) st.span.forEach(([b0, b1], n) => { if (st.width > 1 && b1 - b0 + 1 > st.width) for (let k = -1; k <= 1; k++) crossed.add(`${st.id},${st.a0 + n + k}`); });
  for (const st of streets) {
    // A road four cells wide or more keeps no bays: its strip is a hard shoulder.
    if (st.width >= SHOULDERED) continue;
    const outer = st.lanes.map((id) => lanes[id]).filter((l) => l.slot === (l.lanes ?? 1) - 1);
    const narrow = st.width === 1;
    // Each outer lane: its kerb's side across, and its cells along that kerb fronted by a building.
    const sides = outer.map((l) => {
      const r = right(pointAt(l.pts, l.at, l.len / 2).h);
      const sign = st.axis === "x" ? Math.sign(r.y) : Math.sign(r.x);
      const kerb = dirOf(st.axis === "x" ? { x: 0, y: sign } : { x: sign, y: 0 });
      const v = V(kerb);
      const cellAt = (a: number) => {
        const [b0, b1] = st.span[a - st.a0];
        const b = sign > 0 ? b1 : b0;
        return st.axis === "x" ? { a, x: a, y: b } : { a, x: b, y: a };
      };
      // A plain kerb there: for a lay-by beside it to taper in along.
      const plain = (a: number) => {
        if (a < st.a0 || a > st.a1 || crossed.has(`${st.id},${a}`)) return false;
        const { x, y } = cellAt(a);
        return !connects(g, x, y, kerb) && inBounds(g, x + v.x, y + v.y);
      };
      const away = dirOf(st.axis === "x" ? { x: 0, y: -sign } : { x: -sign, y: 0 });
      const turnsBy = (a: number) => {
        for (let k = -1; k <= 1; k++) {
          if (a + k < st.a0 || a + k > st.a1) continue;
          const [b0, b1] = st.span[a + k - st.a0], near = sign > 0 ? b1 : b0, far = sign > 0 ? b0 : b1;
          const at = (b: number) => (st.axis === "x" ? { x: a + k, y: b } : { x: b, y: a + k });
          const n = at(near), f = at(far);
          if (connects(g, n.x, n.y, kerb) || connects(g, f.x, f.y, away)) return true;
        }
        return false;
      };
      let cells: { a: number; x: number; y: number }[] = [];
      for (let a = st.a0 + BAY_CLEAR; a <= st.a1 - BAY_CLEAR; a++) {
        if (crossed.has(`${st.id},${a}`) || kept.has(`${st.id},${a},${sign}`)) continue;
        const c = cellAt(a), { x, y } = c;
        if (g.ramp[idx(g, x, y)] || connects(g, x, y, kerb) || !inBounds(g, x + v.x, y + v.y)) continue;
        const front = structureAt(g, x + v.x, y + v.y);
        if (front < 0) continue;
        // KEPT CLEAR where a long one swings: in front of a lorry yard, and by a road off either kerb, a cell either
        // side of it — a lorry turning in or out puts its tail over the corner.
        if (YARD_DEFS.includes(g.structures.get(front)?.def ?? "") || turnsBy(a)) continue;
        cells.push(c);
      }
      // A lay-by's runs, a few cells at most, each with a plain kerb beyond either end.
      if (narrow) {
        const runs: typeof cells = [];
        let n = 0, last = -Infinity;
        for (const c of cells) {
          if (n > 0 && n < RUN_CELLS && c.a === last + 1) n++;
          else if (c.a - last - 1 >= RUN_GAP) n = 1;
          else continue;
          runs.push(c);
          last = c.a;
        }
        cells = runs;
        const set = new Set(cells.map((c) => c.a));
        let changed = true;
        while (changed) {
          changed = false;
          for (const a of [...set]) {
            const end0 = !set.has(a - 1) && !plain(a - 1), end1 = !set.has(a + 1) && !plain(a + 1);
            if (end0 || end1) { set.delete(a); changed = true; }
          }
        }
        cells = cells.filter((c) => set.has(c.a));
      }
      return { l, sign, kerb, cells };
    });
    // One cell wide: the side more buildings front.
    const use = narrow ? sides.sort((p, q) => q.cells.length - p.cells.length || p.l.id - q.l.id).slice(0, 1) : sides;
    for (const { l, sign, kerb, cells } of use) {
      for (const c of cells) {
        // The kerb's line across — set back, by a lay-by — and the bay just in from it.
        const edge = (st.axis === "x" ? c.y : c.x) + sign * (0.5 - WALK + (narrow ? LAYBY : 0));
        for (let k = 0; k < BAYS_A_CELL; k++) {
          const along = c.a - 0.5 + (k + 0.5) / BAYS_A_CELL;
          const p = st.axis === "x" ? { x: along, y: edge } : { x: edge, y: along };
          const { s, h } = nearestPoint(p, l);
          const on = pointAt(l.pts, l.at, s).p;
          const r = right(h);
          const side = dot({ x: p.x - on.x, y: p.y - on.y }, r) - BAY_HALF - BAY_KERB;
          bays.push({
            id: bays.length, lane: l.id, s, side, x: on.x + r.x * side, y: on.y + r.y * side, heading: Math.atan2(h.y, h.x),
            cell: idx(g, c.x, c.y), kerb, layby: narrow,
          });
        }
      }
    }
  }
  return bays;
}

/**
 * THE BAYS AS THE PAINT HAS THEM: per cell, its kerbs with bays — a lay-by's
 * a bit a side, a wide road's marked bays a bit a side shifted up four, a bus
 * stop's cage (of the stops `served`) a bit a side shifted up eight — the
 * sides as roads/looks numbers them. @see roads/looks Look.bay
 */
export function bayMarksOf(G: LaneGraph, g: Grid, served?: ReadonlySet<number>): Uint16Array {
  const out = new Uint16Array(g.w * g.h);
  const sideOf = (kerb: Dir) => { const [dx, dy] = NEIGHBOUR[kerb]; return dx < 0 ? 0 : dx > 0 ? 1 : dy < 0 ? 2 : 3; };
  for (const b of G.bays) out[b.cell] |= (1 << sideOf(b.kerb)) << (b.layby ? 0 : 4);
  // AND THE BUS STOPS a route calls at, a bit a side shifted up eight: a cage on the road at each.
  if (served) for (const s of G.stops) if (served.has(s.id)) out[s.cell] |= (1 << sideOf(s.kerb)) << 8;
  return out;
}

/** The pavement beside a lay-by: its points set back with the kerb, the stretches to them measured again. */
function layBack(g: Grid, walk: LaneGraph["walk"], bays: readonly Bay[]) {
  const done = new Set<string>();
  for (const b of bays) {
    if (!b.layby || done.has(`${b.cell},${b.kerb}`)) continue;
    done.add(`${b.cell},${b.kerb}`);
    const x = b.cell % g.w, y = (b.cell / g.w) | 0, v = V(b.kerb);
    for (const e of [-1, 1]) {
      const n = walk.at.get(`${x},${y},${v.x || e},${v.y || e}`);
      if (n === undefined) continue;
      if (v.x) walk.nodes[n].x = x + v.x * LAYBY_AT; else walk.nodes[n].y = y + v.y * LAYBY_AT;
    }
  }
  for (const E of walk.edges) E.len = Math.hypot(walk.nodes[E.a].x - walk.nodes[E.b].x, walk.nodes[E.a].y - walk.nodes[E.b].y);
}

/** Cells between crossings along a street, about. */
export const CROSS_EVERY = 16;
/** The longest way round, tiles, there need be no crossing to save; what each crossing on it counts for. */
export const CROSS_ROUND = 20;
const CROSS_COUNTS = 1;
/**
 * Where along a street of `n` slices it is crossed, as well as at its ends:
 * slices from its start. One in the middle of anything four long or more, and
 * one every {@link CROSS_EVERY} on a long one. @see render/street-props roadDressOf
 */
export function alongCrossings(n: number): number[] {
  const k = n >= 4 ? Math.max(1, Math.floor(n / CROSS_EVERY)) : 0;
  return Array.from({ length: k }, (_, i) => Math.floor(((i + 0.5) * n) / k));
}

/** Whether there is a way along the pavements from `a` to `b` no longer than `most`. */
function near(edges: readonly WalkEdge[], ends: ReadonlyMap<number, readonly number[]>, a: number, b: number, most: number): boolean {
  const cost = new Map<number, number>([[a, 0]]), heap: [number, number][] = [[0, a]];
  while (heap.length) {
    const [c, n] = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
      }
    }
    if (n === b) return true;
    if (c > cost.get(n)!) continue;
    for (const k of ends.get(n) ?? []) {
      const e = edges[k], m = e.a === n ? e.b : e.a, nc = c + e.len + (e.crossing !== undefined ? CROSS_COUNTS : 0);
      if (nc > most || nc >= (cost.get(m) ?? Infinity)) continue;
      cost.set(m, nc); heap.push([nc, m]);
      for (let k = heap.length - 1; k > 0;) { const q = (k - 1) >> 1; if (heap[q][0] <= heap[k][0]) break; [heap[q], heap[k]] = [heap[k], heap[q]]; k = q; }
    }
  }
  return false;
}

/** The way a lane runs at its end. */
export const heading = (l: Lane): Pt => pointAt(l.pts, l.at, l.len).h;

type Draft = {
  cells: number[]; axis: "x" | "y"; a0: number; a1: number; span: [number, number][]; width: number;
  ends: ("junction" | "rim" | "dead")[];
  /** The cell each end runs on into, where it meets a junction. */
  into: [number, number];
};

/**
 * Whether a street is CLEAN, and its shape if so. It runs along the axis it
 * is joined along most; each SLICE across it is one run of cells, joined to
 * the next where they meet, and nothing joins it from the side. The slices
 * may step sideways — a road built as a staircase — and be a cell wider at a
 * step, but no slice is far wider than the road: that is a corner, and the
 * street is a junction's. What each end meets: a junction, the edge of the
 * map, or nothing.
 */
function cleanStreet(g: Grid, cells: readonly number[], of: Int32Array): Draft | null {
  const me = of[cells[0]];
  let ax = 0, ay = 0;
  for (const i of cells) {
    const x = i % g.w, y = (i / g.w) | 0;
    for (const d of DIRS) if (connects(g, x, y, d)) { if (NEIGHBOUR[d][0]) ax++; else ay++; }
  }
  const axis: "x" | "y" = ax >= ay ? "x" : "y";
  const A = (i: number) => (axis === "x" ? i % g.w : (i / g.w) | 0);
  const B = (i: number) => (axis === "x" ? (i / g.w) | 0 : i % g.w);
  let a0 = Infinity, a1 = -Infinity;
  for (const i of cells) { a0 = Math.min(a0, A(i)); a1 = Math.max(a1, A(i)); }
  const span: [number, number][] = Array.from({ length: a1 - a0 + 1 }, () => [Infinity, -Infinity]);
  const count = new Int32Array(a1 - a0 + 1);
  for (const i of cells) {
    const r = span[A(i) - a0];
    r[0] = Math.min(r[0], B(i)); r[1] = Math.max(r[1], B(i));
    count[A(i) - a0]++;
  }
  for (let k = 0; k < span.length; k++) if (!count[k] || span[k][1] - span[k][0] + 1 !== count[k]) return null;
  const widths = span.map(([b0, b1]) => b1 - b0 + 1).sort((p, q) => p - q);
  const width = widths[widths.length >> 1];
  if (widths[widths.length - 1] > width + 1) return null;
  const xy = (a: number, b: number) => (axis === "x" ? [a, b] : [b, a]) as [number, number];
  const at = (a: number, b: number) => { const [x, y] = xy(a, b); return inBounds(g, x, y) ? idx(g, x, y) : -1; };
  const [fwd, back] = axis === "x" ? (["S", "N"] as const) : (["W", "E"] as const);
  const [lo, hi] = axis === "x" ? (["E", "W"] as const) : (["N", "S"] as const);
  for (let a = a0; a <= a1; a++) {
    const [b0, b1] = span[a - a0];
    let joined = a === a1;
    for (let b = b0; b <= b1; b++) {
      const [x, y] = xy(a, b);
      // Along: on to this street's next slice, or at its ends, out of it.
      if (a < a1 && connects(g, x, y, fwd)) { if (of[at(a + 1, b)] !== me) return null; joined = true; }
      if (a > a0 && connects(g, x, y, back) && of[at(a - 1, b)] !== me) return null;
    }
    if (!joined) return null;
    // Nothing from the side: the outer cells' outer sides are kerbs.
    { const [x, y] = xy(a, b0); if (connects(g, x, y, lo)) return null; }
    { const [x, y] = xy(a, b1); if (connects(g, x, y, hi)) return null; }
  }
  const into: [number, number] = [-1, -1];
  const endOf = (e: 0 | 1): "junction" | "rim" | "dead" => {
    const a = e ? a1 : a0, d = e ? fwd : back, step = e ? 1 : -1;
    const [b0, b1] = span[a - a0];
    for (let b = b0; b <= b1; b++) {
      const [x, y] = xy(a, b);
      if (connects(g, x, y, d)) { into[e] = at(a + step, b); return "junction"; }
    }
    const [x, y] = xy(a + step, b0);
    return inBounds(g, x, y) ? "dead" : "rim";
  };
  const ends = [endOf(0), endOf(1)];
  return { cells: [...cells], axis, a0, a1, span, width, ends, into };
}

/** A middle line smoothed, up to two slices either way: fewer toward its ends, which stay where they are. */
function smooth(v: readonly number[]): number[] {
  return v.map((_, k) => {
    const r = Math.min(2, k, v.length - 1 - k);
    let t = 0;
    for (let j = k - r; j <= k + r; j++) t += v[j];
    return t / (2 * r + 1);
  });
}

/**
 * A street that is not straight, cut at its CORNERS: the cells the road runs
 * on through both ways further than it is wide — the same rule the streets
 * are cut at junctions by, with the road's own width in place of the widest
 * any road is. The rest falls into pieces between them.
 * @see streetsOf
 */
function cutAtCorners(g: Grid, cells: readonly number[]): { pieces: number[][]; corners: number[] } {
  const mine = new Set(cells);
  const run = (i: number, d0: Dir, d1: Dir) => {
    let n = 1;
    for (const d of [d0, d1]) {
      let x = i % g.w, y = (i / g.w) | 0;
      while (connects(g, x, y, d) && mine.has(idx(g, x + NEIGHBOUR[d][0], y + NEIGHBOUR[d][1]))) { x += NEIGHBOUR[d][0]; y += NEIGHBOUR[d][1]; n++; }
    }
    return n;
  };
  const rx = new Map(cells.map((i) => [i, run(i, "N", "S")]));
  const ry = new Map(cells.map((i) => [i, run(i, "E", "W")]));
  const narrow = cells.map((i) => Math.min(rx.get(i)!, ry.get(i)!)).sort((a, b) => a - b);
  const W = narrow[narrow.length >> 1];
  const corners = cells.filter((i) => rx.get(i)! > W && ry.get(i)! > W);
  const corner = new Set(corners);
  const seen = new Set<number>();
  const pieces: number[][] = [];
  for (const i0 of cells) {
    if (corner.has(i0) || seen.has(i0)) continue;
    const piece = [i0];
    seen.add(i0);
    for (let q = 0; q < piece.length; q++) {
      const x = piece[q] % g.w, y = (piece[q] / g.w) | 0;
      for (const d of DIRS) {
        if (!connects(g, x, y, d)) continue;
        const j = idx(g, x + NEIGHBOUR[d][0], y + NEIGHBOUR[d][1]);
        if (mine.has(j) && !corner.has(j) && !seen.has(j)) { seen.add(j); piece.push(j); }
      }
    }
    pieces.push(piece);
  }
  return { pieces, corners };
}

/** A line without the points along it that are in a straight line with their neighbours. */
function straighten(raw: readonly Pt[]): Pt[] {
  const pts = raw.filter((p, k) => k === 0 || Math.hypot(p.x - raw[k - 1].x, p.y - raw[k - 1].y) > 1e-6);
  if (pts.length < 3) return pts;
  const out: Pt[] = [pts[0]];
  for (let k = 1; k < pts.length - 1; k++) {
    const a = out[out.length - 1], b = pts[k], c = pts[k + 1];
    if (Math.abs(cross({ x: b.x - a.x, y: b.y - a.y }, { x: c.x - b.x, y: c.y - b.y })) > 1e-9 || dot({ x: b.x - a.x, y: b.y - a.y }, { x: c.x - b.x, y: c.y - b.y }) <= 0) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * WHAT A JUNCTION IS. Two arms, a bend; one, the end of a road. Four, all of
 * roads two cells wide or more, a roundabout; four with any such, lights.
 * The rest give way to the main road.
 */
function kindOf(J: Junction, w: number): JunctionKind {
  const arms = J.arms.length;
  if (arms <= 1) return "end";
  if (arms === 2) return "bend";
  const wide = J.arms.filter((a) => a.width >= 2).length;
  // (A roundabout only where the roads cross squarely: a block of road as wide as they are and no wider, all of it
  // road. A sprawl of a junction — roads meeting askew, a square — has no middle for an island to stand in.)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const i of J.cells) { const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const most = Math.max(...J.arms.map((a) => a.width));
  const square = J.cells.length === (x1 - x0 + 1) * (y1 - y0 + 1) && x1 - x0 + 1 <= most && y1 - y0 + 1 <= most;
  if (arms === 4 && wide === 4 && square) return "roundabout";
  if (arms >= 4 && wide > 0) return "signals";
  return "priority";
}

/** The MAIN ROAD through a priority junction: the straight-through pair, widest, then longest. */
function markMajor(J: Junction, streets: readonly Street[]) {
  const len = (a: Arm) => { const s = streets[a.street]; return s.a1 - s.a0 + 1; };
  let best: [Arm, Arm] | null = null, score = -Infinity;
  for (let p = 0; p < J.arms.length; p++) for (let q = p + 1; q < J.arms.length; q++) {
    const a = J.arms[p], b = J.arms[q];
    if (dot(a.out, b.out) > -0.9) continue;
    const s = Math.min(a.width, b.width) * 1000 + len(a) + len(b);
    if (s > score) { score = s; best = [a, b]; }
  }
  if (!best) {
    const w = [...J.arms].sort((a, b) => b.width - a.width || len(b) - len(a));
    best = [w[0], w[1]];
  }
  best[0].major = best[1].major = true;
}

/** The way a car turns from heading `h0` to `h1`. */
export function turnOf(h0: Pt, h1: Pt): Turn {
  const d = dot(h0, h1);
  if (d > 0.5) return "straight";
  if (d < -0.5) return "uturn";
  return cross(h0, h1) > 0 ? "right" : "left";
}

/**
 * THE WAY THROUGH an ordinary junction: from each lane in to each lane out it
 * may take. One lane in takes every turn; with more, the right-hand lane turns
 * right into the right-hand lane out, the left-hand turns left into the
 * left-hand, and each goes straight on into its own.
 *
 * A curve that would leave the road — a junction of an odd shape — goes cell
 * by cell through the junction instead, its corners cut.
 */
function throughJunction(g: Grid, J: Junction, lanes: Lane[], mk: (l: Omit<Lane, "id" | "at" | "len" | "next" | "zones">) => Lane, region: Int32Array): Lane[] {
  const out: Lane[] = [];
  const lone = J.arms.length === 1;
  for (const A of J.arms) for (const B of J.arms) {
    if (A === B && !lone) continue;
    const h0: Pt = { x: -A.out.x, y: -A.out.y }, h1 = B.out;
    const turn = A === B ? "uturn" : turnOf(h0, h1);
    if (turn === "uturn" && !lone) continue;
    const ni = A.inLanes.length, no = B.outLanes.length;
    const pairs: [number, number][] = [];
    if (turn === NEAR_TURN) pairs.push([ni - 1, no - 1]);
    else if (turn === FAR_TURN || turn === "uturn") pairs.push([0, 0]);
    else for (let s = 0; s < ni; s++) pairs.push([s, Math.min(s, no - 1)]);
    // EVERY LANE IN GOES SOMEWHERE: one with no way on — round a bend, or
    // the middle of three at a T — the way the lanes beside it go, in its
    // place across the road. (Straight on if it can; else the turn.)
    const ways = J.arms.filter((X) => X !== A).map((X) => turnOf(h0, X.out));
    const fallback = ways.includes("straight") ? "straight" : ways.includes(FAR_TURN) ? FAR_TURN : NEAR_TURN;
    if (turn === fallback && turn !== "straight") {
      for (let s = 0; s < ni; s++) {
        if (pairs.some(([si]) => si === s)) continue;
        pairs.push([s, turn === NEAR_TURN ? Math.max(0, no - ni + s) : Math.min(s, no - 1)]);
      }
    }
    for (const [si, so] of pairs) {
      const li = lanes[A.inLanes[si]], lo = lanes[B.outLanes[so]];
      if (!li || !lo) continue;
      const p0 = li.pts[li.pts.length - 1], p1 = lo.pts[0];
      let pts = turnCurve(p0, h0, p1, h1, 10);
      if (!pts.every((p) => isPaved(g, Math.round(p.x), Math.round(p.y)))) pts = cellByCell(g, J, region, p0, p1) ?? pts;
      const c = mk({ kind: "connector", pts, turn, arm: J.arms.indexOf(A) });
      c.radius = minRadius(pts);
      li.next.push(c.id);
      c.next.push(lo.id);
      out.push(c);
    }
  }
  return out;
}

/** A way through a junction's own cells from one point to another, its corners cut; null if none. */
function cellByCell(g: Grid, J: Junction, region: Int32Array, p0: Pt, p1: Pt): Pt[] | null {
  const near = (p: Pt) => J.cells.reduce((b, i) => {
    const c = { x: i % g.w, y: (i / g.w) | 0 };
    return Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot((b % g.w) - p.x, ((b / g.w) | 0) - p.y) ? i : b;
  }, J.cells[0]);
  const s = near(p0), t = near(p1);
  const prev = new Map<number, number>([[s, -1]]);
  const q = [s];
  for (let k = 0; k < q.length && !prev.has(t); k++) {
    const i = q[k], x = i % g.w, y = (i / g.w) | 0;
    for (const d of DIRS) {
      if (!connects(g, x, y, d)) continue;
      const j = idx(g, x + NEIGHBOUR[d][0], y + NEIGHBOUR[d][1]);
      if (region[j] !== J.id || prev.has(j)) continue;
      prev.set(j, i);
      q.push(j);
    }
  }
  if (!prev.has(t)) return null;
  const path: Pt[] = [];
  for (let i = t; i >= 0; i = prev.get(i)!) path.push({ x: i % g.w, y: (i / g.w) | 0 });
  return chaikin([p0, ...path.reverse(), p1], 3);
}

/**
 * A ROUNDABOUT: a ring round the junction's middle, travelled with the island
 * on the offside — clockwise where traffic keeps left — and each arm a PORT on it, where
 * its lane in comes on just before the lane out goes off. The ring's lanes
 * run port to port; curves join each arm's lane in to the ring and the ring
 * to each arm's lane out. An arm's outer lane turns off at the next arm without going round.
 */
export const RING_OF = 0.62;
/** A street as short as this, tiles, leaves no room to change lanes on: its outer lane goes onto the ring like the other. */
const ROOM_TO_CHOOSE = 8;
/** How far straight on the way round the corner outside a ring runs before it turns, tiles: little, or it swings into the ring. */
const BY_THE_CORNER = 0.1;
function ring(J: Junction, lanes: Lane[], mk: (l: Omit<Lane, "id" | "at" | "len" | "next" | "zones">) => Lane): Lane[] {
  const C = J.centre;
  const span = Math.sqrt(J.cells.length);
  const R = (span / 2) * RING_OF;
  type Port = { a: number; on?: Lane; off?: Lane; arm: Arm; kind: "on" | "off" };
  const ports: Port[] = [];
  for (const A of J.arms) {
    const th = Math.atan2(A.out.y, A.out.x);
    const lin = lanes[A.inLanes[A.inLanes.length - 1]];
    const side = lin ? Math.min(0.95, distToLine(lin.pts[lin.pts.length - 1], [C, add(C, A.out, 10)]) / R) : 0.5;
    const delta = Math.asin(side);
    ports.push({ a: th - KEEP * delta, arm: A, kind: "on" }, { a: th + KEEP * delta, arm: A, kind: "off" });
  }
  // Round the ring the way traffic goes: angles falling where it keeps right, rising where it keeps left.
  ports.sort((p, q) => (q.a - p.a) * KEEP);
  const at = (a: number): Pt => ({ x: C.x + Math.cos(a) * R, y: C.y + Math.sin(a) * R });
  const tangent = (a: number): Pt => ({ x: Math.sin(a) * KEEP, y: -Math.cos(a) * KEEP });
  const out: Lane[] = [];
  const pieces: Lane[] = ports.map((p, k) => {
    const q = ports[(k + 1) % ports.length];
    let a1 = q.a;
    while ((a1 - p.a) * KEEP >= 0) a1 -= Math.PI * 2 * KEEP;
    const l = mk({ kind: "ring", pts: arc(C, R, p.a, a1, 0.15) });
    l.radius = R;
    out.push(l);
    return l;
  });
  // THE OUTER LANE TURNS OFF AT THE NEXT ARM BY A WAY OF ITS OWN, not onto the ring: it waits for no opening. What is
  // on the ring goes off there into the lane beside it.
  const slipped = new Set<Arm>(), fed = new Set<Arm>();
  for (const A of J.arms) {
    const h0: Pt = { x: -A.out.x, y: -A.out.y };
    const B = J.arms.find((X) => X !== A && turnOf(h0, X.out) === NEAR_TURN);
    if (!B || A.inLanes.length < 2 || B.outLanes.length < 2) continue;
    const li = lanes[A.inLanes[A.inLanes.length - 1]], lo = lanes[B.outLanes[B.outLanes.length - 1]];
    if (Math.min(li.len, lo.len) < ROOM_TO_CHOOSE) continue;
    const p0 = li.pts[li.pts.length - 1], p1 = lo.pts[0];
    const x = mk({ kind: "connector", pts: cubic(p0, add(p0, h0, BY_THE_CORNER), add(p1, B.out, -BY_THE_CORNER), p1, 10), turn: NEAR_TURN, arm: J.arms.indexOf(A) });
    x.radius = minRadius(x.pts);
    li.next.push(x.id);
    x.next.push(lo.id);
    out.push(x);
    slipped.add(A); fed.add(B);
  }
  ports.forEach((p, k) => {
    const into = pieces[k], from = pieces[(k - 1 + ports.length) % ports.length];
    from.next.push(into.id);
    if (p.kind === "on") {
      // (Every lane on but one that turns off by its own way, at the port the outer lane turns right onto it at: their curves meet, and the zones take them one at a time.)
      for (const id of slipped.has(p.arm) ? p.arm.inLanes.slice(0, -1) : p.arm.inLanes) {
        const li = lanes[id];
        const e = mk({ kind: "entry", pts: turnCurve(li.pts[li.pts.length - 1], heading(li), at(p.a), tangent(p.a), 8), turn: NEAR_TURN, arm: J.arms.indexOf(p.arm) });
        e.radius = minRadius(e.pts);
        li.next.push(e.id);
        e.next.push(into.id);
        out.push(e);
      }
    } else {
      for (const id of fed.has(p.arm) ? p.arm.outLanes.slice(-2, -1) : p.arm.outLanes.slice(-1)) {
        const lo = lanes[id];
        const x = mk({ kind: "exit", pts: turnCurve(at(p.a), tangent(p.a), lo.pts[0], p.arm.out, 8), turn: NEAR_TURN });
        x.radius = minRadius(x.pts);
        from.next.push(x.id);
        x.next.push(lo.id);
        out.push(x);
      }
    }
  });
  return out;
}

/**
 * Where a junction's curves come within a lane's width of each other. Two
 * from the same lane part ways, and one running on into the other follows
 * it, so neither is a conflict; every other pair that comes that near is.
 */
/**
 * A JUNCTION'S ZONES ARE ITS OWN: read from its curves alone — where each runs, which way it turns, what it leads
 * into — and from nothing else on the map. So they are kept by those, and a road laid finds again only the zones of
 * the junctions it changed: in a town of a hundred junctions it was finding all of them, every curve walked along
 * every other a step at a time, for most of a twentieth of a second.
 *
 * Kept as which of the junction's curves, by their place among them: the lanes are numbered afresh each time.
 */
type ZoneIn = { i: number; j: number; sa: number; ea: number; sb: number; eb: number; merge: boolean };
const zonesKept = new Map<string, ZoneIn[]>();
/** Forget every junction's zones. For a test that must find them afresh. */
export const forgetZones = () => zonesKept.clear();
const TURNS = ["", "left", "right", "straight", "uturn"];
let keyBuf = new Float64Array(1024), keyWords = new Uint32Array(keyBuf.buffer);
/** What a junction's zones are read from, as a key: two sums over every number of it. */
function zonesKey(inner: readonly Lane[]): string {
  let n = 0;
  const put = (v: number) => {
    if (n === keyBuf.length) { const b = new Float64Array(n * 2); b.set(keyBuf); keyBuf = b; keyWords = new Uint32Array(b.buffer); }
    keyBuf[n++] = v;
  };
  const place = new Map<number, number>();
  inner.forEach((l, k) => place.set(l.id, k));
  // (A lane led into that is not one of these: by the order they are first met in, which is all that is asked of
  // it — whether two curves lead into the same one.)
  const outside = new Map<number, number>();
  put(inner.length);
  for (const l of inner) {
    put(l.pts.length); put(l.len); put(TURNS.indexOf(l.turn ?? "") + 7);
    for (const p of l.pts) { put(p.x); put(p.y); }
    put(l.next.length);
    for (const x of l.next) {
      const k = place.get(x);
      if (k !== undefined) put(k);
      else { let o = outside.get(x); if (o === undefined) outside.set(x, (o = outside.size)); put(-1 - o); }
    }
  }
  let a = 0x811c9dc5 | 0, b = 0x9e3779b9 | 0;
  for (let k = 0; k < n * 2; k++) { const w = keyWords[k]; a = Math.imul(a ^ w, 0x01000193); b = (Math.imul(b + w, 0x85ebca6b) ^ (b >>> 13)) | 0; }
  return `${n}|${a}|${b}`;
}
function findZones(junction: number, inner: readonly Lane[], zones: Zone[]) {
  const key = zonesKey(inner);
  let kept = zonesKept.get(key);
  if (!kept) {
    const found: Zone[] = [], place = new Map<number, number>();
    inner.forEach((l, k) => place.set(l.id, k));
    zonesFound(junction, inner, found);
    kept = found.map((z) => ({ i: place.get(z.a)!, j: place.get(z.b)!, sa: z.sa, ea: z.ea, sb: z.sb, eb: z.eb, merge: z.merge }));
    if (zonesKept.size > 4096) zonesKept.clear();
    zonesKept.set(key, kept);
  }
  for (const z of kept) zones.push({ id: zones.length, junction, a: inner[z.i].id, sa: z.sa, ea: z.ea, b: inner[z.j].id, sb: z.sb, eb: z.eb, merge: z.merge });
}
function zonesFound(junction: number, inner: readonly Lane[], zones: Zone[]) {
  const near = (a: Lane, b: Lane, s: number): boolean => {
    const { p, h } = pointAt(a.pts, a.at, s);
    const d = distToLine(p, b.pts);
    return d < LANE_CLEAR || (d < LANE_SWEEP && Math.abs(cross(h, nearestPoint(p, b).h)) > 0.5);
  };
  const first = (a: Lane, b: Lane): number => {
    for (let s = 0; s <= a.len; s += 0.04) if (near(a, b, s)) return s;
    return -1;
  };
  const last = (a: Lane, b: Lane): number => {
    for (let s = a.len; s >= 0; s -= 0.04) if (near(a, b, s)) return s;
    return -1;
  };
  const box = (l: Lane) => l.pts.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const boxes = inner.map(box);
  const same = (p: Pt, q: Pt) => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
  for (let i = 0; i < inner.length; i++) for (let j = i + 1; j < inner.length; j++) {
    const a = inner[i], b = inner[j], A = boxes[i], B = boxes[j];
    // (Near enough for two cars' bodies to touch, a car's length.)
    const M = 2 * BODY_HALF[0] + 0.05;
    if (A[0] > B[2] + M || B[0] > A[2] + M || A[1] > B[3] + M || B[1] > A[3] + M) continue;
    if (same(a.pts[0], b.pts[0])) continue;
    if (a.next.includes(b.id) || b.next.includes(a.id)) continue;
    let sa = first(a, b), sb = first(b, a);
    // WHERE THE BODIES MEET, which the lines alone can miss: two cars on a
    // turn swing wide of their lines, and come together though the lines
    // keep apart. The zone runs over both.
    const bx = bodies(a, b);
    if (bx && (sa < 0 || sb < 0)) { zones.push({ id: zones.length, junction, a: a.id, sa: bx.sa, ea: bx.ea, b: b.id, sb: bx.sb, eb: bx.eb, merge: false }); continue; }
    if (sa < 0 || sb < 0) {
      // A left and a right round the same corner, one just inside the other: side by side only
      // where they are level, the corners of a car on one swing into the other. In each other's way.
      const lr = (l: Lane) => l.turn === "left" || l.turn === "right";
      if (lr(a) && lr(b) && a.turn !== b.turn && a.pts.some((p) => distToLine(p, b.pts) < LANE_CLEAR + 0.03)) {
        zones.push({ id: zones.length, junction, a: a.id, sa: 0, ea: a.len, b: b.id, sb: 0, eb: b.len, merge: false });
      }
      continue;
    }
    const merge = same(a.pts[a.pts.length - 1], b.pts[b.pts.length - 1]) || a.next.some((x) => b.next.includes(x));
    let ea = last(a, b), eb = last(b, a);
    if (bx && !merge) { sa = Math.min(sa, bx.sa); ea = Math.max(ea, bx.ea); sb = Math.min(sb, bx.sb); eb = Math.max(eb, bx.eb); }
    zones.push({ id: zones.length, junction, a: a.id, sa, ea, b: b.id, sb, eb, merge });
  }
}

/** A car's half length and half width, tiles, with a little to spare: for where two on curves would touch. */
const BODY_HALF = [0.21, 0.085] as const;
const BODY_STEP = 0.04;

/** Whether two cars, at `p` facing `h` and at `q` facing `k`, touch: their outlines overlap. */
function touch(p: Pt, h: Pt, q: Pt, k: Pt): boolean {
  const [L, W] = BODY_HALF;
  for (const [ux, uy] of [[h.x, h.y], [-h.y, h.x], [k.x, k.y], [-k.y, k.x]]) {
    const c = (p.x - q.x) * ux + (p.y - q.y) * uy;
    const r = L * Math.abs(h.x * ux + h.y * uy) + W * Math.abs(-h.y * ux + h.x * uy)
      + L * Math.abs(k.x * ux + k.y * uy) + W * Math.abs(-k.y * ux + k.x * uy);
    if (Math.abs(c) > r) return false;
  }
  return true;
}

/** Where along each of two curves a car would touch one on the other: the first and last of it on each, or null if never. */
function bodies(a: Lane, b: Lane): { sa: number; ea: number; sb: number; eb: number } | null {
  const along = (l: Lane) => {
    const out: { s: number; p: Pt; h: Pt }[] = [];
    for (let s = 0; s <= l.len + 1e-6; s += BODY_STEP) { const q = pointAt(l.pts, l.at, Math.min(s, l.len)); out.push({ s, p: q.p, h: q.h }); }
    return out;
  };
  const A = along(a), B = along(b);
  let sa = Infinity, ea = -1, sb = Infinity, eb = -1;
  for (const x of A) for (const y of B) {
    if (Math.abs(x.p.x - y.p.x) > 0.5 || Math.abs(x.p.y - y.p.y) > 0.5 || !touch(x.p, x.h, y.p, y.h)) continue;
    sa = Math.min(sa, x.s); ea = Math.max(ea, x.s); sb = Math.min(sb, y.s); eb = Math.max(eb, y.s);
  }
  return ea < 0 ? null : { sa, ea, sb, eb };
}

/** The nearest point of a lane to a point, and the lane's heading there. */
function nearestPoint(p: Pt, l: Lane): { s: number; h: Pt } {
  let best = Infinity, bs = 0;
  for (let k = 1; k < l.pts.length; k++) {
    const a = l.pts[k - 1], b = l.pts[k];
    const abx = b.x - a.x, aby = b.y - a.y, l2 = abx * abx + aby * aby;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2)) : 0;
    const d = Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y);
    if (d < best) { best = d; bs = l.at[k - 1] + t * (l.at[k] - l.at[k - 1]); }
  }
  return { s: bs, h: pointAt(l.pts, l.at, bs).h };
}

/**
 * THE PAVEMENTS. A point at each corner of a road cell, in from its sides by
 * {@link PAVE_AT}; a stretch along each side with no road beyond it; stretches
 * on to the next cell where the kerb runs on, and round the kerb's nub, corner
 * to corner, where it turns into a side street. Then a crossing over each
 * street's mouth at a junction.
 */
function pavements(g: Grid, streets: readonly Street[], junctions: readonly Junction[]) {
  const nodes: Pt[] = [];
  const key = new Map<string, number>();
  const node = (x: number, y: number, sx: number, sy: number) => {
    const k = `${x},${y},${sx},${sy}`;
    let id = key.get(k);
    if (id === undefined) { id = nodes.length; nodes.push({ x: x + sx * PAVE_AT, y: y + sy * PAVE_AT }); key.set(k, id); }
    return id;
  };
  /** The middle of a cell's kerb on side `d`. */
  const mid = (x: number, y: number, d: Dir) => {
    const k = `${x},${y},m,${d}`;
    let id = key.get(k);
    if (id === undefined) { const v = V(d); id = nodes.length; nodes.push({ x: x + v.x * PAVE_AT, y: y + v.y * PAVE_AT }); key.set(k, id); }
    return id;
  };
  const edges: WalkEdge[] = [];
  const seen = new Set<string>();
  const edge = (a: number, b: number, crossing?: number) => {
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (a === b || seen.has(k)) return;
    seen.add(k);
    edges.push({ a, b, len: Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y), ...(crossing !== undefined ? { crossing } : {}) });
  };
  /** A kerb: a side with no road beyond it, inside the map. */
  const kerb = (x: number, y: number, d: Dir) =>
    isPaved(g, x, y) && !connects(g, x, y, d) && inBounds(g, x + NEIGHBOUR[d][0], y + NEIGHBOUR[d][1]);
  // WHERE THE CROSSINGS GO: over the middle of a street's last slice at each
  // junction of three ways or more, and along a long street, every so often.
  type Plan = { st: Street; a: number; junction: number; end?: 0 | 1; long?: true };
  const plans: Plan[] = [];
  const cellsOf = (st: Street, a: number) => {
    const [b0, b1] = st.span[a - st.a0];
    const at = (b: number) => (st.axis === "x" ? { x: a, y: b } : { x: b, y: a });
    // The kerbs either side: off the low side and the high side across.
    const [lo, hi] = st.axis === "x" ? (["E", "W"] as const) : (["N", "S"] as const);
    return { first: at(b0), last: at(b1), lo: lo as Dir, hi: hi as Dir };
  };
  const across = (st: Street, a: number) => {
    const { first, last, lo, hi } = cellsOf(st, a);
    const lv = V(lo);
    // The low side is the one toward smaller coordinates across.
    const [dl, dh] = (st.axis === "x" ? lv.y : lv.x) < 0 ? [lo, hi] : [hi, lo];
    return kerb(first.x, first.y, dl) && kerb(last.x, last.y, dh) ? { first, last, dl, dh } : null;
  };
  for (const J of junctions) for (const A of J.arms) {
    // Round a bend, or at the end of a road, the pavement runs round: nothing to cross.
    if (J.arms.length < 3) continue;
    const st = streets[A.street];
    plans.push({ st, a: A.end ? st.a1 : st.a0, junction: J.id, end: A.end });
  }
  for (const st of streets) {
    const n = st.a1 - st.a0 + 1;
    for (const k of alongCrossings(n)) plans.push({ st, a: st.a0 + k, junction: -1, ...(n >= CROSS_EVERY ? { long: true as const } : {}) });
  }
  const split = new Set<string>();
  const ok = plans.filter((P) => {
    const c = across(P.st, P.a);
    if (!c) return false;
    split.add(`${c.first.x},${c.first.y},${c.dl}`); split.add(`${c.last.x},${c.last.y},${c.dh}`);
    return true;
  });
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    if (!isPaved(g, x, y)) continue;
    for (const d of DIRS) {
      if (!kerb(x, y, d)) continue;
      const dv = V(d);
      // The two ways along this kerb.
      const along: Pt[] = dv.x ? [{ x: 0, y: -1 }, { x: 0, y: 1 }] : [{ x: -1, y: 0 }, { x: 1, y: 0 }];
      const [e0, e1] = along;
      const n0 = node(x, y, dv.x || e0.x, dv.y || e0.y), n1 = node(x, y, dv.x || e1.x, dv.y || e1.y);
      // Through its middle, where a crossing sets off from it.
      if (split.has(`${x},${y},${d}`)) { const m = mid(x, y, d); edge(n0, m); edge(m, n1); }
      else edge(n0, n1);
      for (const e of along) {
        const ed = dirOf(e);
        if (!connects(g, x, y, ed)) continue;
        const nx = x + e.x, ny = y + e.y;
        const here = node(x, y, dv.x || e.x, dv.y || e.y);
        // The kerb runs on into the next cell…
        if (kerb(nx, ny, d)) { edge(here, node(nx, ny, dv.x || -e.x, dv.y || -e.y)); continue; }
        // …or turns round its nub, up the side street.
        const mx = nx + dv.x, my = ny + dv.y;
        // (By the nub's own corner, on the road's side of the block's corner, not across it.)
        if (connects(g, nx, ny, d) && kerb(mx, my, dirOf({ x: -e.x, y: -e.y }))) {
          const nub = node(nx, ny, dv.x || -e.x, dv.y || -e.y);
          edge(here, nub);
          edge(nub, node(mx, my, -e.x || -dv.x, -e.y || -dv.y));
        }
      }
    }
  }
  // THE CROSSINGS, kerb middle to kerb middle: every one at lights; elsewhere only where the way round without it is a
  // long one — the narrowest roads first, a side road before the one it joins, junctions before the middle of a street.
  // (Every way into every junction and the middle of every block was crossed: the traffic stood at one after another.)
  const crossings: Crossing[] = [];
  const lit = (P: Plan) => P.junction >= 0 && junctions[P.junction].kind === "signals";
  const ends = new Map<number, number[]>();
  const tie = (k: number) => { for (const n of [edges[k].a, edges[k].b]) { const l = ends.get(n); if (l) l.push(k); else ends.set(n, [k]); } };
  edges.forEach((_, k) => tie(k));
  const rank = (P: Plan) => {
    if (lit(P)) return -1;
    if (P.junction < 0) return 1000;
    const arms = junctions[P.junction].arms, out = arms.find((r) => r.street === P.st.id && r.end === P.end)!.out;
    return P.st.width * 2 + (arms.some((r) => r.out.x * out.x + r.out.y * out.y < -0.5) ? 1 : 0);
  };
  for (const P of ok.map((P) => ({ P, r: rank(P) })).sort((p, q) => p.r - q.r).map(({ P }) => P)) {
    const { first, last, dl, dh } = across(P.st, P.a)!;
    if (!lit(P) && near(edges, ends, mid(first.x, first.y, dl), mid(last.x, last.y, dh), CROSS_ROUND)) continue;
    const c: Crossing = {
      id: crossings.length, a: mid(first.x, first.y, dl), b: mid(last.x, last.y, dh), junction: P.junction, street: P.st.id,
      ...(P.end !== undefined ? { end: P.end } : {}), ...(P.long ? { long: true as const } : {}),
      cells: Array.from({ length: Math.abs(last.x - first.x) + Math.abs(last.y - first.y) + 1 }, (_, k) =>
        idx(g, first.x + Math.sign(last.x - first.x) * k, first.y + Math.sign(last.y - first.y) * k)),
    };
    crossings.push(c);
    if (P.junction >= 0) {
      const A = junctions[P.junction].arms.find((r) => r.street === P.st.id && r.end === P.end);
      if (A) A.crossing = c.id;
    }
    const k = edges.length;
    edge(c.a, c.b, c.id);
    if (edges.length > k) tie(k);
  }
  const adj: number[][] = nodes.map(() => []);
  edges.forEach((e, k) => { adj[e.a].push(k); adj[e.b].push(k); });
  // The middle of each way into a junction that might be crossed.
  const mouths = new Map<Junction["arms"][number], Pt>();
  for (const P of ok) {
    const A = P.junction >= 0 ? junctions[P.junction].arms.find((r) => r.street === P.st.id && r.end === P.end) : undefined;
    if (!A) continue;
    const { first, last, dl, dh } = across(P.st, P.a)!, a = nodes[mid(first.x, first.y, dl)], b = nodes[mid(last.x, last.y, dh)];
    mouths.set(A, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  return { walk: { nodes, edges, adj, at: key }, crossings, mouths };
}
