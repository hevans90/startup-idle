/**
 * World v2 — a boat's wake: the foam it leaves on the water, and the water
 * it moves aside. @see fleet
 *
 * THE FOAM IS THE WATER'S OWN. Where a wake's arms and the churn behind a
 * hull lie, the columns are marked as a splash is — the way a drop landing
 * or the foot of a fall is — and the foam field is born there: carried by
 * the current, fading on its own clock, drawn with every other white on the
 * water and hidden by what stands in front of it. Nothing is drawn here.
 * @see foamWake, fluid/drips markSplash, render/foam
 *
 * A wake is a list of points dropped under a boat as it goes, one every
 * `SPACING` tiles TRAVELLED rather than every so often, so a boat at rest
 * leaves none and a fast one leaves them no closer together. Each point is two
 * arms of foam either side of where the boat went, spreading out and fading
 * as it ages, which is the V a boat draws behind it; consecutive points of one
 * boat are joined into those arms. @see boats-render
 *
 * The points ride the sheet: their height is the surface under them NOW, read
 * when they are drawn, not where it was when the boat went by.
 */
import type { ColumnField } from "../../fluid/columns";
import { addWater, wantDepth, type ColumnField as Columns } from "../../fluid/columns";
import { markSplash } from "../../fluid/drips";
import { COLUMNS_PER_TILE } from "../water/field";
import { classOf } from "./classes";
import { BOAT_BEAM, sampleWater, type Fleet } from "./fleet";

/** How far a boat goes between points, in tiles. */
const SPACING = 0.12;
/** How long a point lasts, seconds. */
export const WAKE_LIFE = 3.5;
/** How fast the arms spread apart, tiles a second either side. */
const SPREAD = 0.32;
/**
 * The slowest a boat goes and still leaves a wake, the speed of a full one,
 * and how strong the wake of the slowest is: a river drifts a boat at a
 * quarter of a tile a second, and a wake scaled to nothing from there was
 * foam nobody could see.
 */
const MIN_SPEED = 0.06;
const FULL_SPEED = 0.5;
const LEAST = 0.45;
/** The most points one boat keeps. */
const MAX_POINTS = 64;

export type WakePoint = {
  boat: number;
  /** Where the boat was, in tile coordinates, and the way it was going. */
  x: number;
  y: number;
  hx: number;
  hy: number;
  /** When it was dropped, on the wake's clock. */
  born: number;
  /** How strong a wake, nought to one, from how fast the boat was going. */
  strength: number;
};

export type Wake = {
  points: WakePoint[];
  t: number;
  /** The fleet it was dropped by: a new one restarts the ids. */
  fleet: Fleet | null;
};

export const createWake = (): Wake => ({ points: [], t: 0, fleet: null });

/** How much of each new point's direction is the way the boat just went. */
const STEER = 0.3;

/** Age the wake by `dt`, drop points behind every boat under way, forget the old. */
export function stepWake(w: Wake, f: Fleet, dt: number): void {
  if (w.fleet !== f) { w.points.length = 0; w.fleet = f; }
  w.t += Math.max(0, dt);
  const keep = w.t - WAKE_LIFE;
  let n = 0;
  for (const p of w.points) if (p.born > keep) w.points[n++] = p;
  w.points.length = n;

  // The newest point of each boat, to measure how far it has gone since.
  const last = new Map<number, WakePoint>();
  const count = new Map<number, number>();
  for (const p of w.points) { last.set(p.boat, p); count.set(p.boat, (count.get(p.boat) ?? 0) + 1); }
  for (const b of f.boats) {
    const speed = Math.hypot(b.vx, b.vy);
    if (!b.afloat || speed < MIN_SPEED) continue;
    // FROM ITS MIDDLE, not its stern: the stern swings out every time the bow
    // turns, and the wake drew every swing. The hull covers the first of it.
    const s = { x: b.x, y: b.y };
    const l = last.get(b.id);
    const gone = l ? Math.hypot(s.x - l.x, s.y - l.y) : 0;
    if (l && gone < SPACING) continue;
    // THE WAY IT WENT, from the last point and eased into the way it was
    // going before, rather than the way the bow points this frame: a direction
    // that swings with every eddy put a zigzag in both arms. @see STEER
    let hx = Math.cos(b.heading), hy = Math.sin(b.heading);
    if (l) {
      hx = l.hx * (1 - STEER) + ((s.x - l.x) / gone) * STEER;
      hy = l.hy * (1 - STEER) + ((s.y - l.y) / gone) * STEER;
      const n = Math.hypot(hx, hy) || 1;
      hx /= n; hy /= n;
    }
    w.points.push({
      boat: b.id, x: s.x, y: s.y, hx, hy,
      born: w.t, strength: LEAST + (1 - LEAST) * Math.min(1, speed / FULL_SPEED),
    });
    if ((count.get(b.id) ?? 0) + 1 > MAX_POINTS) {
      const k = w.points.findIndex((p) => p.boat === b.id);
      w.points.splice(k, 1);
    }
  }
}

/** One point of a wake as drawn: its two arms and its middle, on the sheet. */
export type WakeMark = {
  boat: number;
  /** Tile coordinates and surface height, port arm, middle, starboard arm. */
  left: { x: number; y: number; z: number };
  mid: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
  /** How opaque the arms, and the churned water in the middle, nought to one. */
  arm: number;
  churn: number;
};

/**
 * The wake's points as marks to draw, oldest first per boat, on the surface
 * as it stands. A point on water that has since drained is dropped.
 */
export function wakeMarks(w: Wake, c: ColumnField): WakeMark[] {
  const out: WakeMark[] = [];
  for (const p of w.points) {
    const age = w.t - p.born;
    const life = 1 - age / WAKE_LIFE;
    if (life <= 0) continue;
    const half = BOAT_BEAM * 0.5 + SPREAD * age;
    // Across the heading, either side.
    const ax = -p.hy * half, ay = p.hx * half;
    // ONE HEIGHT for the point, its middle's: the arms are a third of a tile
    // either side, and reading the chop under each one shook them up and down.
    const s = sampleWater(c, p.x, p.y);
    if (!s.wet) continue;
    const z = s.surface;
    out.push({
      boat: p.boat,
      left: { x: p.x + ax, y: p.y + ay, z },
      mid: { x: p.x, y: p.y, z },
      right: { x: p.x - ax, y: p.y - ay, z },
      arm: p.strength * life ** 1.5,
      churn: p.strength * Math.max(0, 1 - age / (WAKE_LIFE * 0.35)),
    });
  }
  return out;
}

/** How far apart two of a boat's points may be and still be joined, tiles: further, and it is another stretch of wake. */
const WAKE_GAP = 0.5;
/**
 * How white a wake's arms make the water at their strongest, and the churn
 * straight behind the hull; and how slowly that falls off with the wake's own
 * strength — a power under one. A mark is one column wide and the foam born
 * from it is as white as the mark and no whiter: marked in proportion to an
 * arm's strength, which is a quarter on average, a wake measured as two
 * pixels in a hundred gone white behind a coaster at full speed. @see markSplash
 */
export const ARM_WHITE = 1;
export const CHURN_WHITE = 0.9;
const WHITE_EASE = 0.6;

/**
 * THE WAKE, LEFT ON THE WATER: every column an arm or the churn of it lies
 * over is marked, as white as that part of the wake is strong, for the foam
 * to be born from. One boat's points at a time, each joined to its next.
 * On the lowest storey: a boat is on a river, not a bridge. How many marks
 * it made.
 */
export function foamWake(marks: readonly WakeMark[], c: Columns): number {
  const byBoat = new Map<number, WakeMark[]>();
  for (const m of marks) { const l = byBoat.get(m.boat); if (l) l.push(m); else byBoat.set(m.boat, [m]); }
  const col = (t: number) => Math.round((t + 0.5) * COLUMNS_PER_TILE - 0.5);
  let made = 0;
  /** Every column from `a` to `b`, half a column a step. */
  const line = (a: { x: number; y: number }, b: { x: number; y: number }, white: number) => {
    if (white < 0.03) return;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * COLUMNS_PER_TILE * 2));
    for (let k = 0; k <= steps; k++) {
      const cx = col(a.x + ((b.x - a.x) * k) / steps), cy = col(a.y + ((b.y - a.y) * k) / steps);
      if (cx < 0 || cy < 0 || cx >= c.nx || cy >= c.ny) continue;
      // Not asked whether it is wet: where the device has the water the host's copy of a column a little way
      // off the hull may be stale, and the foam is not born on a dry column whatever is marked there. @see render/foam
      markSplash(c.drips, cy * c.nx + cx, white);
      made++;
    }
  };
  for (const trail of byBoat.values()) for (let k = 1; k < trail.length; k++) {
    const a = trail[k - 1], b = trail[k];
    if (Math.hypot(a.mid.x - b.mid.x, a.mid.y - b.mid.y) > WAKE_GAP) continue;
    line(a.mid, b.mid, CHURN_WHITE * Math.min(a.churn, b.churn) ** WHITE_EASE);
    const arm = ARM_WHITE * Math.min(a.arm, b.arm) ** WHITE_EASE;
    line(a.left, b.left, arm);
    line(a.right, b.right, arm);
  }
  return made;
}

/**
 * How much water a hull moves aside, in half steps over one column, for
 * every tile it travels and every tile of its beam.
 */
export const PUSH = 1.6;
/** The slowest a hull goes and still moves water; and the least water it will take a column down to, half steps. */
const PUSH_FROM = 0.08;
const PUSH_KEEPS = 1;
/** Where the bow wave is put, each side: how far along her from her middle (shares of her length) and how many columns further out. */
const PUSH_ONTO: readonly (readonly [number, number])[] = [[0.48, 0], [0.38, 0], [0.28, 0], [0.43, 1], [0.33, 1]];
/** The most a step raises any one column of it, half steps. */
const PUSH_MOST = 0.03;

/**
 * HULLS MOVE THE WATER. A hull under way takes a little from the column
 * under its stern and spreads it over a few columns either side of its
 * bow: the bow wave, and the hollow behind that the river runs back into. So
 * a wake is the water's own, and it rocks what is moored nearby.
 *
 * NOTHING IS MADE OR LOST: what is taken is what is put down, to the last
 * drop, and no more is taken than leaves the column deep — against the host's
 * copy of it, which every column touched is asked for by name. Through
 * `addWater`, so on the device it goes up with the arrivals. @see addWater
 */
export function pushWater(f: Fleet, c: Columns, dt: number): void {
  if (dt <= 0) return;
  const col = (t: number) => Math.round((t + 0.5) * COLUMNS_PER_TILE - 0.5);
  for (const b of f.boats) {
    const speed = Math.hypot(b.vx, b.vy);
    if (!b.afloat || b.moor || speed < PUSH_FROM) continue;
    const cls = classOf(b.cls);
    const hx = b.vx / speed, hy = b.vy / speed;
    const sx = col(b.x - hx * cls.length * 0.45), sy = col(b.y - hy * cls.length * 0.45);
    if (sx < 0 || sy < 0 || sx >= c.nx || sy >= c.ny) continue;
    const from = sy * c.nx + sx;
    wantDepth(c, from);
    // Either side of the bow, clear of the hull, ALONG her and a column further out — a swell, not a point: put
    // all on the one column each side, a long step's worth stood up as a peak of water beside her for a frame,
    // and the water in front of her was drawn over her side. Only onto water.
    const out = cls.beam / 2 + 1 / COLUMNS_PER_TILE, spots = new Set<number>();
    for (const k of [1, -1]) for (const [along, wide] of PUSH_ONTO) {
      const px = col(b.x + hx * cls.length * along - hy * (out + wide / COLUMNS_PER_TILE) * k), py = col(b.y + hy * cls.length * along + hx * (out + wide / COLUMNS_PER_TILE) * k);
      if (px < 0 || py < 0 || px >= c.nx || py >= c.ny || c.depth[py * c.nx + px] <= c.params.dryDepth) continue;
      spots.add(py * c.nx + px);
    }
    if (!spots.size) continue;
    // (And no more in a step than raises each of them a little: the rest is not taken.)
    const take = Math.min(PUSH * speed * cls.beam * dt, Math.max(0, c.depth[from] - PUSH_KEEPS), PUSH_MOST * spots.size);
    if (take <= 0) continue;
    const before = c.depth[from];
    addWater(c, sx, sy, -take);
    const took = before - c.depth[from];
    // (To the last drop: what the columns hold is kept in single precision, so what each was really given is added
    // up, and whatever of what was taken that leaves over is given back where it came from.)
    let put = 0;
    for (const i of spots) { wantDepth(c, i); const was = c.depth[i]; addWater(c, i % c.nx, Math.floor(i / c.nx), took / spots.size); put += c.depth[i] - was; }
    if (put !== took) addWater(c, sx, sy, took - put);
  }
}
