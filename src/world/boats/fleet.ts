/**
 * World v2 — boats: where they are, and what the water under them is doing.
 *
 * A boat is LIVE state, like the water it floats on: placed with a tool, not
 * an edit, and not undoable. It reads the surface the mesh draws — the mean of
 * the wet columns round it, the same thing a corner of the water is — so it
 * sits on the water you can see rather than on a number the solver keeps.
 *
 * BOBBING is a spring and a damper on that surface: the boat is pulled toward
 * the water's height and carries a little momentum, so a wave lifts it a
 * moment late and lets it settle with an overshoot, which is what reads as
 * floating rather than as being glued to the sheet. It PITCHES and ROLLS with
 * the surface's slope along and across its heading.
 *
 * It DRIFTS down the surface's slope — water stands sloped where it is
 * flowing, so a river carries it and a lake that is sloshing rocks it back
 * and forth — against a drag, and stops where the water is too shallow to
 * float in. There is no wind on it and it does not push the water: it is a
 * passenger.
 *
 * UNLESS IT HAS AN ENGINE. A boat that came down a river from a seaport is
 * under way: it pushes itself along whatever way it is steered — downstream,
 * to the river's exit — on top of what the water does to it, because a
 * current alone leaves a boat sitting in every slack reach and pool. Its push
 * is its own and not the water's: nothing it does moves a column. @see traffic
 *
 * On the device the host's depths are refreshed a slice at a time, so every
 * boat asks for the columns it reads, every frame, the way a falling drop
 * does. @see wantFleet, wantDepth
 */
import { wantDepth, type ColumnField } from "../../fluid/columns";
import { ICE_SHIP } from "../../fluid/ice";
import { COLUMNS_PER_TILE } from "../water/field";
import { classOf } from "./classes";

export type Boat = {
  id: number;
  /** Where its middle is, in tile coordinates — a tile's centre is an integer. */
  x: number;
  y: number;
  /** Tiles a second. */
  vx: number;
  vy: number;
  /** Which way the bow points, in radians in the tile plane (atan2 of y, x). */
  heading: number;
  /** The height its waterline is at, in half steps, and how fast that moves. */
  z: number;
  vz: number;
  /** Slope it is riding, along and across its heading, half steps a tile. */
  pitch: number;
  roll: number;
  /** Whether there is water enough under it to float. */
  afloat: boolean;
  /** A phase of its own, so a harbour full of them does not bob in step. */
  phase: number;
  /** Its own push, tiles a second squared; nought for a boat with no engine. */
  motor: number;
  /**
   * Where it is tied up, if it is: held there by a line, its engine off and
   * the current not moving it. @see traffic, which ties and unties it
   */
  moor?: { x: number; y: number } | null;
  /** The seaports still to call at, by structure id, the next first. @see traffic */
  route?: number[];
  /** Seconds left alongside at the one it is at. */
  dockLeft?: number;
  /** Which of that port's berths it has been given, once it has one. */
  berth?: number;
  /** Which size of ship it is; a boat when absent. @see SHIP_CLASSES */
  cls?: number;
  /** The way it lies while tied up, radians: along its quay. */
  lie?: number;
  /** The kind of berth it has come for, by fitting id. @see fittings */
  fit?: string;
  /**
   * How many boxes of its cargo are aboard; none to show when absent. Worked
   * off it, and back onto it, by the cranes while it lies alongside. @see cargo
   */
  boxes?: number;
  /** The work of the call it is making, once tied up; and how many of its boxes have been set down ashore. @see workOf */
  work?: { cap: number; cranes: number; lifts: number; unload: number; reload: boolean };
  landed?: number;
  /** How long its call lasts in all, seconds, once tied up. */
  dockFor?: number;
  /** Seconds it has waited off its port for a berth. @see traffic */
  waited?: number;
  /** One of a convoy: in the convoy's livery. @see Traffic.convoy */
  convoy?: boolean;
  /** THE INVESTOR'S YACHT: come for a pontoon because a term sheet's goal is met. @see callInvestor */
  vip?: boolean;
  /** One of the Machine's freighters: violet, crewless, a light at the bow. @see Market Maker */
  ai?: boolean;
  /**
   * A SHIP TURNED BY A TUG: the way she lay as she came alongside, and how
   * long each of her two swings takes, seconds — round to lie head to the
   * stream as her call begins, and back to head out as it ends. Her call is
   * that much the longer at each end. @see traffic swingOf
   */
  swing?: { lie: number; secs: number; at: { x: number; y: number }; out: { x: number; y: number } };
  /** A PORT'S TUG: whose, by the port's structure id. Not one of the river's boats: it calls nowhere and is not saved. @see traffic stepTugs */
  tug?: number;
};

export type Fleet = { boats: Boat[]; next: number; t: number };

/** How deep the water has to be for a boat to float, in half steps. */
export const DRAFT = 0.5;
/** How long, and how wide, in tiles. @see boats-render */
export const BOAT_LENGTH = 0.84;
export const BOAT_BEAM = 0.36;

/** The spring that holds a boat to the surface, a second squared, and its damper. */
const BOB_STIFF = 70;
const BOB_DAMP = 7;
/** A bob of its own on still water, in half steps, and how fast. */
const IDLE_BOB = 0.06;
const IDLE_RATE = 1.7;
/** How hard a sloped surface pushes it, tiles a second squared per half step a tile. */
const SLOPE_PUSH = 2.4;
/** And how fast it slows, a second. */
const DRAG = 1.1;
/** The fastest it drifts, tiles a second. */
const MAX_SPEED = 1.4;
/** How fast it turns to face its drift, radians a second. */
const TURN = 1.8;
/** Two boats closer than this push apart. */
const KEEP_APART = 0.62;

export const createFleet = (): Fleet => ({ boats: [], next: 1, t: 0 });

/** The water a boat reads, at a point in tile coordinates. */
export type Sample = { surface: number; depth: number; ground: number; wet: boolean; ice: number };

/** Column coordinates of a point in tile coordinates: a tile is four columns. */
const toColumns = (t: number) => (t + 0.5) * COLUMNS_PER_TILE - 0.5;

/**
 * The surface at a point, the way the mesh draws it: the wet columns of the
 * four round it, weighted by how near, and their ground where none is wet.
 * In storey nought — the water a boat could be on, under a bridge or not.
 */
export function sampleWater(c: ColumnField, x: number, y: number): Sample {
  const fx = toColumns(x), fy = toColumns(y);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const dry = c.params.dryDepth;
  // (Its ice with it: the surface a boat rides is the ice's top, and ice thick enough holds it. @see ICE_SHIP)
  const iced = c.iced;
  let sw = 0, ss = 0, sd = 0, gw = 0, gs = 0, si = 0;
  for (let j = 0; j < 2; j++) {
    for (let k = 0; k < 2; k++) {
      const cx = Math.min(c.nx - 1, Math.max(0, x0 + k));
      const cy = Math.min(c.ny - 1, Math.max(0, y0 + j));
      const w = (k ? tx : 1 - tx) * (j ? ty : 1 - ty);
      const i = cy * c.nx + cx;
      // (With what lies under a sheet, out of `depth` while it is locked. @see ColumnField.under)
      const d = c.depth[i] + (iced ? c.under[i] : 0), g = c.ground[i], ice = iced ? c.ice[i] : 0;
      gw += w; gs += w * g;
      if (d + ice > dry) { sw += w; ss += w * (g + d + ice); sd += w * d; si += w * ice; }
    }
  }
  if (sw <= 1e-6) {
    const ground = gw > 0 ? gs / gw : 0;
    return { surface: ground, depth: 0, ground, wet: false, ice: 0 };
  }
  return { surface: ss / sw, depth: sd / sw, ground: gw > 0 ? gs / gw : 0, wet: true, ice: si / sw };
}

/** Whether a boat could float with its middle here. */
const floats = (c: ColumnField, x: number, y: number, draft = DRAFT) => {
  if (x < -0.5 || y < -0.5 || x > c.nx / COLUMNS_PER_TILE - 0.5 || y > c.ny / COLUMNS_PER_TILE - 0.5) {
    return false;
  }
  const s = sampleWater(c, x, y);
  // (Nor into ice it cannot break.)
  return s.depth > draft && s.ice <= ICE_SHIP;
};

/** Put a boat on the water at tile (x, y), if there is water enough there. */
export function addBoat(f: Fleet, c: ColumnField, x: number, y: number, cls = 0): Boat | null {
  if (!floats(c, x, y, classOf(cls).draft)) return null;
  const s = sampleWater(c, x, y);
  const boat: Boat = {
    id: f.next++, x, y, vx: 0, vy: 0,
    // Facing down the screen and to the right, the way the art faces.
    heading: Math.PI / 4,
    z: s.surface, vz: 0, pitch: 0, roll: 0, afloat: true,
    phase: (f.next * 2.399) % (Math.PI * 2), motor: 0, ...(cls ? { cls } : {}),
  };
  f.boats.push(boat);
  return boat;
}

/** Take away the boat nearest (x, y) within `r` tiles. Whether one went. */
export function removeBoatNear(f: Fleet, x: number, y: number, r = 0.6): boolean {
  let best = -1, bestD = r * r;
  for (let k = 0; k < f.boats.length; k++) {
    const b = f.boats[k];
    const d = (b.x - x) ** 2 + (b.y - y) ** 2;
    if (d <= bestD) { best = k; bestD = d; }
  }
  if (best < 0) return false;
  f.boats.splice(best, 1);
  return true;
}

/**
 * Ask for every column the boats will read next frame: a four by four block
 * round each, which covers the sample and the slope either side of it.
 * A no-op on the CPU path. @see wantDepth
 */
export function wantFleet(f: Fleet, c: ColumnField): void {
  for (const b of f.boats) {
    const x0 = Math.floor(toColumns(b.x)) - 1, y0 = Math.floor(toColumns(b.y)) - 1;
    for (let j = 0; j < 4; j++) {
      for (let k = 0; k < 4; k++) {
        const cx = x0 + k, cy = y0 + j;
        if (cx < 0 || cy < 0 || cx >= c.nx || cy >= c.ny) continue;
        wantDepth(c, cy * c.nx + cx);
      }
    }
  }
}

/** Which way a boat with an engine should go, or null for nowhere. */
export type Steer = (b: Boat) => { x: number; y: number } | null;

/** How hard a mooring line pulls a boat to where it is tied, a second squared, and its damper. */
const MOOR_STIFF = 6;
const MOOR_DAMP = 5;

/** One frame of every boat: bob, tilt, drift, push, turn. */
export function stepFleet(f: Fleet, c: ColumnField, dt: number, steer?: Steer): void {
  if (dt <= 0) return;
  const h = Math.min(dt, 1 / 20);       // a long frame is not a launch
  f.t += h;
  // ONE COLUMN EITHER SIDE, for the slope: a quarter of a tile.
  const e = 1 / COLUMNS_PER_TILE;
  for (const b of f.boats) {
    const s = sampleWater(c, b.x, b.y);
    b.afloat = s.depth > classOf(b.cls).draft;
    const sx = (sampleWater(c, b.x + e, b.y).surface - sampleWater(c, b.x - e, b.y).surface) / (2 * e);
    const sy = (sampleWater(c, b.x, b.y + e).surface - sampleWater(c, b.x, b.y - e).surface) / (2 * e);

    // BOB: a spring to the surface, and a little of its own on still water.
    const target = b.afloat
      ? s.surface + (s.ice > ICE_SHIP ? 0 : IDLE_BOB) * Math.sin(f.t * IDLE_RATE * Math.PI * 2 + b.phase)
      : s.ground;
    b.vz += (BOB_STIFF * (target - b.z) - BOB_DAMP * b.vz) * h;
    b.z += b.vz * h;
    // Never under the ground it is sitting on.
    if (b.z < s.ground) { b.z = s.ground; b.vz = 0; }

    // TILT: the slope along the bow and across the beam, eased in.
    const ch = Math.cos(b.heading), sh = Math.sin(b.heading);
    const along = b.afloat ? sx * ch + sy * sh : 0;
    const across = b.afloat ? -sx * sh + sy * ch : 0;
    const ease = 1 - Math.exp(-h * 6);
    b.pitch += (along - b.pitch) * ease;
    b.roll += (across - b.roll) * ease;

    // DRIFT down the surface, against a drag. Aground, it does not move.
    // TIED UP, the line holds it where it was tied whatever the water does.
    if (b.moor) {
      b.vx += (MOOR_STIFF * (b.moor.x - b.x) - MOOR_DAMP * b.vx) * h;
      b.vy += (MOOR_STIFF * (b.moor.y - b.y) - MOOR_DAMP * b.vy) * h;
    } else if (s.ice > ICE_SHIP) {
      // ICED IN: held where it lies until the thaw, and leaving no wake.
      b.vx = 0; b.vy = 0;
    } else if (b.afloat) {
      b.vx += (-SLOPE_PUSH * sx - DRAG * b.vx) * h;
      b.vy += (-SLOPE_PUSH * sy - DRAG * b.vy) * h;
      // AND ITS OWN PUSH, where it has one and somewhere to go.
      const way = b.motor > 0 && steer ? steer(b) : null;
      if (way) { b.vx += b.motor * way.x * h; b.vy += b.motor * way.y * h; }
    } else {
      b.vx = 0; b.vy = 0;
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > MAX_SPEED) { b.vx *= MAX_SPEED / speed; b.vy *= MAX_SPEED / speed; }
  }

  // KEEP APART: two boats closer than their own size push each other off.
  for (let i = 0; i < f.boats.length; i++) {
    for (let j = i + 1; j < f.boats.length; j++) {
      const a = f.boats[i], o = f.boats[j];
      const dx = o.x - a.x, dy = o.y - a.y;
      const d = Math.hypot(dx, dy);
      // By their lengths: a ship keeps more water round it than a boat.
      // A tug is up against the ship it works: it pushes nothing off, and is not pushed.
      if (a.tug !== undefined || o.tug !== undefined) continue;
      const apart = KEEP_APART * (classOf(a.cls).length + classOf(o.cls).length) / (2 * BOAT_LENGTH);
      if (d >= apart || d < 1e-6) continue;
      const push = (apart - d) * 2;
      const ux = dx / d, uy = dy / d;
      a.vx -= ux * push; a.vy -= uy * push;
      o.vx += ux * push; o.vy += uy * push;
    }
  }

  for (const b of f.boats) {
    // MOVE, an axis at a time, and not into water too shallow to float in:
    // a boat drifting onto a shore slides along it rather than stopping dead.
    const draft = classOf(b.cls).draft;
    const nx = b.x + b.vx * h;
    if (floats(c, nx, b.y, draft)) b.x = nx; else b.vx = 0;
    const ny = b.y + b.vy * h;
    if (floats(c, b.x, ny, draft)) b.y = ny; else b.vy = 0;

    // TIED UP ALONGSIDE, it is hauled round to lie along its quay.
    if (b.moor && b.lie !== undefined) {
      const d = Math.atan2(Math.sin(b.lie - b.heading), Math.cos(b.lie - b.heading));
      b.heading += Math.sign(d) * Math.min(Math.abs(d), TURN * 0.6 * h);
      continue;
    }

    // TURN to face the drift, at a boat's pace and not at once.
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0.05) {
      let d = Math.atan2(b.vy, b.vx) - b.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const turn = Math.sign(d) * Math.min(Math.abs(d), TURN * h * Math.min(1, speed / 0.3));
      b.heading += turn;
    }
  }
}

/**
 * A boat as the map file keeps it: where it is and which way it faces. How
 * high it rides and how it is tilted are the water's to say, and they come
 * back from it within a frame or two of loading. @see serializeWorld
 */
export type SavedBoat = { x: number; y: number; heading: number; motor?: number; cls?: number }
  // AND ITS CALL: the ports it is for, the berth it has and how long it has left at it, and what it is. (The cranes'
  // part of a call is not kept: she lies out the rest of it and is paid.)
  & Pick<Boat, "route" | "berth" | "dockLeft" | "fit" | "vip" | "convoy" | "ai">;

export const saveFleet = (f: Fleet): SavedBoat[] =>
  // A port's tug is the port's: made again with it, not kept as a boat.
  f.boats.filter((b) => b.tug === undefined).map((b) => ({ x: b.x, y: b.y, heading: b.heading, ...(b.motor ? { motor: b.motor } : {}), ...(b.cls ? { cls: b.cls } : {}),
    ...(b.route?.length ? { route: [...b.route], ...(b.berth !== undefined ? { berth: b.berth, ...((b.dockLeft ?? 0) > 0 ? { dockLeft: b.dockLeft } : {}) } : {}) } : {}),
    ...(b.fit ? { fit: b.fit } : {}), ...(b.vip ? { vip: true } : {}), ...(b.convoy ? { convoy: true } : {}), ...(b.ai ? { ai: true } : {}) }));

/**
 * Put saved boats back on a fresh field's water.
 *
 * WITHOUT the placing tool's test for water enough to float in: a boat saved
 * beached is still a boat, and one put down on a map whose water is still
 * coming back from its snapshot would otherwise be lost. It rides at the
 * surface there now, water or ground, and the spring takes it from there.
 */
export function restoreFleet(f: Fleet, c: ColumnField, saved: readonly SavedBoat[]): void {
  for (const s of saved) {
    const w = sampleWater(c, s.x, s.y);
    f.boats.push({
      id: f.next++, x: s.x, y: s.y, vx: 0, vy: 0, heading: s.heading,
      z: w.surface, vz: 0, pitch: 0, roll: 0, afloat: w.depth > classOf(s.cls).draft,
      phase: (f.next * 2.399) % (Math.PI * 2), motor: s.motor ?? 0,
      ...(s.cls === 1 || s.cls === 2 ? { cls: s.cls } : {}),
      ...(s.route?.length ? { route: [...s.route], berth: s.berth } : {}),
      // (Tied up where it was, along its quay.)
      ...(s.route?.length && s.dockLeft ? { dockLeft: s.dockLeft, moor: { x: s.x, y: s.y }, lie: s.heading } : {}),
      ...(s.fit ? { fit: s.fit } : {}), ...(s.vip ? { vip: true } : {}), ...(s.convoy ? { convoy: true } : {}), ...(s.ai ? { ai: true } : {}),
    });
  }
}
