/**
 * THE SHUTDOWN, PLAYED: one board of circuit tiles, turned by a click, and
 * several things to do on it at once before the clock runs out.
 *  - YOUR SIGNAL runs from the kill switch on the left edge through every tile
 *    joined end to end. What it reaches it HOLDS: the AI cannot turn a held
 *    tile, nor run its own signal through one.
 *  - THREE BREAKERS on the edges — its power, its network, its backup — cut
 *    when your signal reaches them, in any order; cut, they stay cut.
 *  - ITS CORE in the middle, sealed till all three are cut; then reach it,
 *    and it is shut down.
 *  - ITS SIGNAL runs from the core through what you do not hold, and it turns
 *    tiles to carry it to its UPLINK on an edge. Reached: it is out, and the
 *    shutdown has failed. Your held tiles wall it off.
 *  - FIREWALLS, a few: a tile locked — the AI cannot turn it, and its
 *    signal cannot pass through it.
 * Each breaker cut, it surges — loose tiles scrambled — and turns the faster.
 * Pure. @see ShutdownPuzzle
 */

/** A tile's ends, as bits: north, east, south, west. */
export const N = 1, E = 2, S = 4, W = 8;

/** The board's size, the seconds there are, and the firewalls you have. */
export const SIZE = 7;
export const SECONDS = 150;
export const FIREWALLS = 3;

export type PortId = "power" | "network" | "backup" | "uplink";
export type BreakerId = Exclude<PortId, "uplink">;
/** A port on the board's edge: the tile beside it, and that tile's end that must face out. */
export type Port = { id: PortId; tile: number; out: number };
export const BREAKERS: readonly BreakerId[] = ["power", "network", "backup"];
export const BREAKER_NAMES: Record<BreakerId, string> = { power: "Power", network: "Network", backup: "Backup" };

/** Seconds between the AI's turns: at the start, at the end of the clock; × this each breaker cut; never quicker than the least. */
export const TURN_S = { start: 6, end: 3.5, perCut: 0.9, least: 2.5 } as const;
/** Seconds before its first turn: the board yours to read. */
export const GRACE_S = 10;
/** How long a tile it means to turn shows it first, s. */
export const WARN_S = 1.2;
/** Tiles a surge scrambles, as a breaker is cut. */
export const SURGE = 2;
/** How often it turns a tile beside your signal instead of working toward its uplink. */
export const SABOTAGE = 0.15;
/** The fewest turns its uplink may start from its signal. */
export const UPLINK_FAR = 8;
/** The nearest, in tiles, its uplink may stand to its core. */
export const UPLINK_TILES = 4;

export type Tile = { ends: number; turns: number; locked?: boolean };
export type Board = { size: number; tiles: Tile[]; from: number; core: number; ports: Port[] };

/** Ends turned a quarter clockwise, k times (back, for negative k). */
export const turned = (ends: number, k = 1): number => {
  let e = ends;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) e = ((e << 1) | (e >> 3)) & 15;
  return e;
};
/** A tile's ends as it now lies. */
export const endsOf = (t: Tile): number => turned(t.ends, t.turns);

const STEPS = [{ dx: 0, dy: -1, out: N, back: S }, { dx: 1, dy: 0, out: E, back: W }, { dx: 0, dy: 1, out: S, back: N }, { dx: -1, dy: 0, out: W, back: E }];
/** Shapes for the tiles off the ways: ends, straights, bends, tees. */
const SPARE = [N, N | S, N | E, N | E | S, N | S, N | E];

/** A tile's neighbours on the board, with its end that faces each and their end back. */
export function around(size: number, i: number): { j: number; out: number; back: number }[] {
  const x = i % size, y = Math.floor(i / size);
  return STEPS.filter((s) => x + s.dx >= 0 && x + s.dx < size && y + s.dy >= 0 && y + s.dy < size)
    .map((s) => ({ j: (y + s.dy) * size + x + s.dx, out: s.out, back: s.back }));
}

function shuffled<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** A flood through tiles joined end to end, from `start`, over the tiles `may` lets in. */
function flood(b: Board, start: number[], may: (j: number) => boolean): Set<number> {
  const out = new Set(start), queue = [...start];
  while (queue.length) {
    const i = queue.pop()!, ends = i === b.core ? 15 : endsOf(b.tiles[i]);
    for (const { j, out: o, back } of around(b.size, i)) {
      if (!(ends & o) || out.has(j) || !may(j) || !(endsOf(b.tiles[j]) & back)) continue;
      out.add(j); queue.push(j);
    }
  }
  return out;
}

/** The tiles your signal holds: from the switch, never into its core. */
export function held(b: Board): Set<number> {
  const start = b.from * b.size;
  if (!(endsOf(b.tiles[start]) & W)) return new Set();
  return flood(b, [start], (j) => j !== b.core);
}

/** The tiles its signal reaches: from its core, through what you do not hold. */
export function itsSignal(b: Board, yours: Set<number> = held(b)): Set<number> {
  return flood(b, [b.core], (j) => !yours.has(j) && !b.tiles[j].locked);
}

export const port = (b: Board, id: PortId): Port => b.ports.find((p) => p.id === id)!;

/** Whether a signal reaches a port: its tile reached, and facing out. */
export const reaches = (b: Board, signal: Set<number>, p: Port): boolean => signal.has(p.tile) && !!(endsOf(b.tiles[p.tile]) & p.out);

/** Whether your signal reaches its core: a held tile beside it, facing it. */
export const atCore = (b: Board, yours: Set<number> = held(b)): boolean =>
  around(b.size, b.core).some(({ j, back }) => yours.has(j) && !!(endsOf(b.tiles[j]) & back));

/** What it costs its signal to cross a tile by these ends: 0 as it lies, 1 a turn away, Infinity never (a firewall, or the wrong shape). */
function crossing(t: Tile, need: number): number {
  if (t.locked) return Infinity;
  if ((endsOf(t) & need) === need) return 0;
  return [1, 2, 3].some((k) => (turned(t.ends, t.turns + k) & need) === need) ? 1 : Infinity;
}

/** ITS ROUTE: the fewest turns that carry its signal to the uplink, and the tiles it would cross, with the ends each needs. */
export type Route = { turns: number; path: { i: number; need: number }[] };

export function itsRoute(b: Board, yours: Set<number> = held(b), its: Set<number> = itsSignal(b, yours)): Route {
  if (reaches(b, its, port(b, "uplink"))) return { turns: 0, path: [] };
  // A route may cross a tile twice, two ways at once, which no tile can: searched again with that tile as it lies, till none does.
  const frozen = new Set<number>();
  for (let tries = 0; ; tries++) {
    const r = search(b, yours, frozen);
    const seen = new Set<number>(), twice = r.path.filter((p) => seen.has(p.i) || !seen.add(p.i));
    if (!twice.length || tries >= 6) return r;
    for (const p of twice) frozen.add(p.i);
  }
}

function search(b: Board, yours: Set<number>, frozen: Set<number>): Route {
  const up = port(b, "uplink");
  const cross = (i: number, need: number) => (frozen.has(i) ? ((endsOf(b.tiles[i]) & need) === need ? 0 : Infinity) : crossing(b.tiles[i], need));
  // Cheapest first, by turns, out from its core through all you do not hold — its own tiles too, which it may turn: a node is a tile and the end its signal comes in by.
  const SIDE = [N, E, S, W];
  const key = (i: number, side: number) => i * 4 + SIDE.indexOf(side);
  const cost = new Map<number, number>(), prev = new Map<number, { from: number | null; need: number }>();
  // Buckets by cost: every crossing costs 0 or 1, so cheapest first is a bucket at a time.
  const buckets: { i: number; side: number }[][] = [[]];
  const push = (c: number, n: { i: number; side: number }) => { while (buckets.length <= c) buckets.push([]); buckets[c].push(n); };
  for (const { j, back } of around(b.size, b.core)) {
    if (yours.has(j) || b.tiles[j].locked) continue;
    const k = key(j, back);
    if (!cost.has(k)) { cost.set(k, 0); prev.set(k, { from: null, need: 0 }); push(0, { i: j, side: back }); }
  }
  let best: { k: number; c: number; need: number } | null = null;
  for (let c = 0; c < buckets.length && !(best && best.c <= c); c++) {
    for (let q = 0; q < buckets[c].length; q++) {
      const { i, side } = buckets[c][q];
      const here = key(i, side);
      if (c > (cost.get(here) ?? Infinity)) continue;
      for (const x of SIDE) {
        if (x === side) continue;
        const step = cross(i, side | x);
        if (step === Infinity) continue;
        const nc = c + step;
        if (i === up.tile && x === up.out) { if (!best || nc < best.c) best = { k: here, c: nc, need: side | x }; continue; }
        const n = around(b.size, i).find((a) => a.out === x);
        if (!n || yours.has(n.j) || n.j === b.core) continue;
        const nk = key(n.j, n.back);
        if (nc < (cost.get(nk) ?? Infinity)) { cost.set(nk, nc); prev.set(nk, { from: here, need: side | x }); push(nc, { i: n.j, side: n.back }); }
      }
    }
  }
  if (!best) return { turns: Infinity, path: [] };
  const path: { i: number; need: number }[] = [{ i: Math.floor(best.k / 4), need: best.need }];
  for (let k: number | null = best.k; k !== null;) {
    const p: { from: number | null; need: number } = prev.get(k)!;
    if (p.from !== null) path.unshift({ i: Math.floor(p.from / 4), need: p.need });
    k = p.from;
  }
  return { turns: best.c, path };
}

/** How near its signal is to the uplink, in turns: 0, out; Infinity, walled off. */
export const uplinkDistance = (b: Board, yours: Set<number> = held(b), its: Set<number> = itsSignal(b, yours)): number => itsRoute(b, yours, its).turns;

/** Whether the AI may turn a tile: not held, not locked, not its core. */
export const turnable = (b: Board, i: number, yours: Set<number>): boolean => i !== b.core && !yours.has(i) && !b.tiles[i].locked;

/** A tile turned a quarter, clockwise or back. */
export const turn = (b: Board, i: number, k = 1): Board => ({ ...b, tiles: b.tiles.map((t, j) => (j === i ? { ...t, turns: (t.turns + k + 4) % 4 } : t)) });
/** A tile locked, or unlocked. */
export const lock = (b: Board, i: number, on: boolean): Board => ({ ...b, tiles: b.tiles.map((t, j) => (j === i ? { ...t, locked: on } : t)) });

/**
 * ITS TURN: of the tiles on and beside its route and its signal, the turn
 * that leaves it fewest turns from its uplink — those on its route first for
 * ties, never one that walls itself off. Now and then, or when nothing brings
 * it nearer, a loose tile beside your signal turned instead, to slow you.
 * Null: nothing it can turn.
 */
export function aiTurn(b: Board, rand: () => number = Math.random): { i: number; k: number } | null {
  const yours = held(b), its = itsSignal(b, yours), route = itsRoute(b, yours, its);
  const onRoute = new Set(route.path.map((p) => p.i));
  const near = new Set<number>();
  for (const i of [...onRoute, ...its]) {
    if (turnable(b, i, yours)) near.add(i);
    for (const { j } of around(b.size, i)) if (turnable(b, j, yours)) near.add(j);
  }
  let best: { i: number; k: number; d: number; on: boolean; r: number } | null = null;
  for (const i of near) for (const k of [1, 2, -1]) {
    const next = turn(b, i, k), d = itsRoute(next).turns, on = onRoute.has(i), r = rand();
    if (!best || d < best.d || (d === best.d && (on && !best.on || (on === best.on && r < best.r)))) best = { i, k, d, on, r };
  }
  if (best && best.d < route.turns && rand() >= SABOTAGE) return { i: best.i, k: best.k };
  // SABOTAGE: a loose tile beside your signal turned — never so as to carry your signal further.
  const by = shuffled([...new Set([...yours].flatMap((i) => around(b.size, i).map((a) => a.j)))].filter((j) => turnable(b, j, yours)), rand);
  for (const i of by) for (const k of shuffled([1, 2, -1], rand)) if (held(turn(b, i, k)).size <= yours.size) return { i, k };
  return best && best.d < Infinity ? { i: best.i, k: best.k } : null;
}

/** Tiles a surge would scramble: loose ones, anywhere. */
export function surgeAt(b: Board, rand: () => number = Math.random, n = SURGE): number[] {
  const yours = held(b);
  return shuffled(b.tiles.map((_, i) => i).filter((i) => turnable(b, i, yours)), rand).slice(0, n);
}

/** Seconds till its next turn, `share` of the clock gone, `cuts` breakers cut. */
export const turnEvery = (share: number, cuts: number): number =>
  Math.max(TURN_S.least, (TURN_S.start + (TURN_S.end - TURN_S.start) * Math.min(1, share)) * Math.pow(TURN_S.perCut, cuts));

/**
 * A BOARD: the switch on the left; the breakers on the top, right and bottom
 * edges, its uplink on an edge apart; its core in the middle. Ways from the
 * switch to every breaker and to the core, shaped into the tiles they cross,
 * the rest spare shapes — then every tile turned at random. Never dealt with
 * a breaker cut, the core reached, or its signal near the uplink — nor
 * walled off already.
 */
export function makeBoard(rand: () => number = Math.random, size = SIZE): Board {
  for (;;) {
    const b = tryBoard(rand, size);
    if (!b) continue;
    for (let tries = 0; tries < 50; tries++) {
      for (const t of b.tiles) t.turns = Math.floor(rand() * 4);
      const yours = held(b), its = itsSignal(b, yours);
      if (b.ports.some((p) => reaches(b, p.id === "uplink" ? its : yours, p)) || atCore(b, yours)) continue;
      const d = uplinkDistance(b, yours, its);
      if (d < UPLINK_FAR || d === Infinity) continue;
      return b;
    }
  }
}

/** The board as dealt, every tile put back: the ways joined, every breaker and the core reached. */
export const unturned = (b: Board): Board => ({ ...b, tiles: b.tiles.map((t) => ({ ...t, turns: 0 })) });

function tryBoard(rand: () => number, size: number): Board | null {
  const at = (x: number, y: number) => y * size + x;
  const mid = Math.floor(size / 2);
  const core = at(mid + Math.floor(rand() * 2), mid + Math.floor(rand() * 3) - 1);
  const from = Math.floor(rand() * size);
  const pick = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  // The edges: the breakers on top, right and bottom, which is which at random.
  const breakers: Port[] = shuffled([{ tile: at(pick(1, size - 2), 0), out: N }, { tile: at(size - 1, pick(1, size - 2)), out: E }, { tile: at(pick(1, size - 2), size - 1), out: S }], rand)
    .map((p, k) => ({ ...p, id: BREAKERS[k] }));
  // Its uplink: an edge tile apart from them, far from its core.
  const taken = new Set([core, from * size, ...breakers.map((p) => p.tile)]);
  const far = (i: number) => Math.abs((i % size) - (core % size)) + Math.abs(Math.floor(i / size) - Math.floor(core / size)) >= UPLINK_TILES;
  const edges: [number, number][] = [
    ...Array.from({ length: size }, (_, x) => [at(x, 0), N] as [number, number]),
    ...Array.from({ length: size }, (_, y) => [at(size - 1, y), E] as [number, number]),
    ...Array.from({ length: size }, (_, x) => [at(x, size - 1), S] as [number, number]),
  ].filter(([i]) => !taken.has(i) && far(i) && !breakers.some((p) => around(size, p.tile).some((n) => n.j === i)));
  if (!edges.length) return null;
  const [upTile, upOut] = edges[Math.floor(rand() * edges.length)];
  const ports: Port[] = [...breakers, { id: "uplink", tile: upTile, out: upOut }];

  // THE WAYS: a tree from the switch, a branch to each breaker and one to the core.
  const ends = new Array<number>(size * size).fill(0);
  const tree = new Set<number>([from * size]);
  ends[from * size] |= W;
  const join = (a: number, c: number) => {
    const s = around(size, a).find((n) => n.j === c)!;
    ends[a] |= s.out; ends[c] |= s.back;
  };
  const avoid = new Set<number>([core, upTile]);
  const branch = (target: number, finish: (last: number) => void): boolean => {
    // Breadth first from the tree through tiles off it, a few left untried at random so it winds.
    const prev = new Map<number, number>();
    const queue = shuffled([...tree], rand);
    const seen = new Set(queue);
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      if (i === target) {
        for (let c = i; prev.has(c); c = prev.get(c)!) { join(prev.get(c)!, c); tree.add(c); }
        tree.add(target); finish(target);
        return true;
      }
      for (const { j } of shuffled(around(size, i), rand)) {
        if (seen.has(j) || avoid.has(j) || tree.has(j)) continue;
        if (j !== target && rand() < 0.25) continue;
        seen.add(j); prev.set(j, i); queue.push(j);
      }
    }
    return false;
  };
  for (const p of breakers) if (!branch(p.tile, (t) => { ends[t] |= p.out; })) return null;
  // To the core: a tile beside it, facing it.
  const beside = shuffled(around(size, core).filter((n) => !avoid.has(n.j)), rand)[0];
  if (!beside || !branch(beside.j, (t) => { ends[t] |= beside.back; })) return null;
  // ITS WAY: from its core to its uplink, crossing yours where it must — so it can always get out, unless you stop it.
  {
    const prev = new Map<number, number>();
    const starts = shuffled(around(size, core).filter((n) => n.j !== from * size), rand).map((n) => n.j);
    const queue = [...starts], seen = new Set([core, from * size, ...starts]);
    for (let q = 0; q < queue.length && !prev.has(upTile) && !starts.includes(upTile); q++) {
      for (const { j } of shuffled(around(size, queue[q]), rand)) {
        if (seen.has(j)) continue;
        seen.add(j); prev.set(j, queue[q]); queue.push(j);
      }
    }
    if (!prev.has(upTile) && !starts.includes(upTile)) return null;
    let c = upTile;
    while (prev.has(c)) { join(prev.get(c)!, c); c = prev.get(c)!; }
    ends[c] |= around(size, c).find((n) => n.j === core)!.out;
    ends[upTile] |= ports.find((p) => p.id === "uplink")!.out;
  }
  // The ways' tiles keep their shapes; the rest, spare shapes.
  const tiles: Tile[] = ends.map((e) => ({ ends: e || turned(SPARE[Math.floor(rand() * SPARE.length)], Math.floor(rand() * 4)), turns: 0 }));
  tiles[core] = { ends: 15, turns: 0 };
  return { size, tiles, from, core, ports };
}
