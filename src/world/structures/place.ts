/**
 * World v2 — where a structure may stand, and the command that puts it there.
 *
 * Placement is a whole-FOOTPRINT question, but the build cursor tints per cell,
 * so validation reports both: a verdict for every cell and one summary. The two
 * cannot be collapsed — "the ground is uneven" is true of the footprint and of
 * no single cell in it.
 *
 * Placing is ONE command. Auto-flatten, stamping the footprint and creating the
 * record all travel together, so a single undo reverses the lot; a player who
 * flattened a hillside by placing a building would otherwise have to undo twice
 * to get their hill back.
 */
import { PatchBuilder, type Command } from "../edit/commands";
import { onRoadJob } from "../roads/jobs";
import { onLineJob } from "../lines/jobs";
import type { CellVerdict } from "../edit/cursor";
import {
  VOID, footprintCells, idx, inBounds, structureAt, type Grid, type Structure,
} from "../grid";
import { RAMP } from "../iso";
import { NEIGHBOUR } from "../../iso/dir";
import { SHIP_CLASSES } from "../boats/classes";
import { riverAt, riverWithin, type RiverMap } from "../boats/river";
import {
  FACINGS, PORT_DEPTH, QUAY_MAX_DROP, alongX, bestFacing, portShape, quayLength, quayLevel, quayRiver, quayTiles, steadyRivers,
  type Facing, type Rect,
} from "../boats/quay";
import { placementOf, structureDef, type StructureDef } from "./def";
import { hasSewer } from "../sewers/solve";
import { lateralReach } from "../sewers/reach";
import { portTiles } from "../water/ports";
import { YARD_DEFS, YARD_WIDTH, gateRoad, yardPlot } from "../landmarks/yard";

/** Where a structure stroke places: the head cell, with the definition's footprint. */
export function strokeFootprint(
  def: StructureDef | null,
  _anchor: { x: number; y: number },
  head: { x: number; y: number },
): { x: number; y: number; w: number; h: number } {
  if (!def) return { x: head.x, y: head.y, w: 1, h: 1 };
  return { x: head.x, y: head.y, w: def.footprint.w, h: def.footprint.h };
}

export type PlacementCheck = {
  ok: boolean;
  /** One verdict per footprint cell, row-major — for the cursor's per-cell tint. */
  cells: CellVerdict[];
  /** Why the whole placement fails, or null. */
  reason: string | null;
  /** The height the footprint would be levelled to. */
  groundHeight: number;
  /**
   * The footprint judged, which is where it would stand. A seaport's turns to
   * face the water, so it is not always the definition's. @see validatePort
   */
  at: Rect;
  /** A seaport's: the side its quay would be on. A yard's: the side its gate is on, where that is not the front of its plot. */
  facing?: Facing;
  /** Every reason it fails, not only the first; empty when it may stand. */
  reasons: string[];
  /** A seaport's: the tiles of bank it would fill or cut to make its quay straight, if any. @see straightenFor */
  straighten?: Straighten;
};

const OK: CellVerdict = { ok: true };

/**
 * Rules the GAME imposes on top of structural legality.
 *
 * `validatePlacement` answers whether a placement is possible at all — on the
 * map, on ground, not already occupied. Those are facts about the data and the
 * editor must obey them too. Whether a building needs a street in front of it
 * is a rule of PLAY, and the editor has to stay able to author a map with a
 * building anywhere it likes — a fixture dropping one on bare ground should not
 * have to lay a road first.
 *
 * So it arrives here, per call, from whoever is enforcing the game.
 */
export type PlaceRules = {
  /**
   * The footprint must touch paving. Orthogonally — a corner is not frontage.
   *
   * This is what makes the opening a choice rather than a click: the map starts
   * with one road across it, so where you build is where the road is.
   */
  needsRoad?: boolean;
  /**
   * The map's rivers as they stand, for a building that must be on a bank.
   * The water is live state and placement is a question about the grid, so
   * whoever has the water hands this in; without it no bank can be found.
   * @see Placement.riverside
   */
  rivers?: RiverMap;
  /** Whether a cell may be built on: the AI keeps its plans to a block, and off the water's edge. @see planTown */
  owned?: (x: number, y: number) => boolean;
  /**
   * A building that makes slop needs a live sewer manhole — on a network
   * with an exit — within a lateral's reach of its slop port. A rule of play,
   * once slop is made; an upgrade keeps its place.
   */
  needsSewer?: boolean;
  /** A building growing where it stands: its yard's gate is where it was, road or none. @see planUpgrade */
  keepsGate?: boolean;
  /**
   * The player's hand, not a plan: a yard hovered NEAR a road is slid, and turned, to the nearest plot whose gate
   * opens on it — so the cursor need not find the one tile. @see validatePlacement
   */
  near?: boolean;
};

/**
 * Whether a building of `def` set down at (x, y) would have a live sewer
 * manhole in reach of its slop port — BY THE ROUTE a connection would take,
 * over open ground and never a road, not by how near it is. True for one
 * that makes no slop. @see lateralReach
 */
export function sewerInReach(grid: Grid, def: StructureDef, x: number, y: number, plot: { w: number; h: number } = def.footprint): boolean {
  const ports = portTiles(grid, def.id, x, y, plot.w, plot.h).filter((p) => p.port.fluid === "slop" && p.port.dir === "out");
  if (!ports.length) return true;
  const reach = lateralReach(grid);
  return ports.some((p) => inBounds(grid, p.x, p.y) && reach[idx(grid, p.x, p.y)] >= 0);
}

const NO_RULES: PlaceRules = {};

/** Per-cell rules. Everything here is decidable without looking at the others. */
function cellVerdict(
  grid: Grid, def: StructureDef, x: number, y: number, rules: PlaceRules,
): CellVerdict {
  if (!inBounds(grid, x, y)) return { ok: false, reason: "off map" };
  const i = idx(grid, x, y);
  if (grid.terrain[i] === VOID) return { ok: false, reason: "no ground" };
  if (rules.owned && !rules.owned(x, y)) return { ok: false, reason: "out of bounds" };
  if (structureAt(grid, x, y) >= 0) return { ok: false, reason: "occupied" };
  // A road ordered and not built yet has its ground. @see roads/jobs
  if (grid.roadJobs.length && onRoadJob(grid, x, y)) return { ok: false, reason: "road works" };
  // Nor a pipe ordered and not laid yet: built over, it could not go on. @see lines/jobs
  if (grid.lineJobs.length && onLineJob(grid, x, y)) return { ok: false, reason: "pipe works" };
  // A sewer's land is kept: nothing is built over a trunk.
  if (hasSewer(grid, i)) return { ok: false, reason: "over a sewer" };
  if (!placementOf(def).allowOnPaved && grid.paved[i] !== VOID) {
    return { ok: false, reason: "on a road" };
  }
  if (placementOf(def).riverside && rules.rivers && riverAt(rules.rivers, x, y)) {
    return { ok: false, reason: "in the river" };
  }
  // (The water the map was made with: a river, a lake. @see Grid.pool)
  if (placementOf(def).dry && grid.pool[i] > 0) return { ok: false, reason: "in the water" };
  return OK;
}

/**
 * Whether a cell orthogonally touches paving.
 *
 * Its own four-neighbour test rather than `cellsAdjacentToNet`, which answers
 * the inverse question by walking the whole map to list every cell beside a
 * given component. Placement asks about ONE cell and asks it per footprint cell
 * per pointer move, so it wants the cheap direction.
 *
 * Any paving, not a particular network: "does this house front a street" is a
 * question about the street outside it, not about where that street goes. When
 * reachability starts to matter, the component is what to ask. @see Network
 */
export function touchesRoad(grid: Grid, x: number, y: number): boolean {
  // A ROAD BEING BUILT is a road to front: what is put beside it waits for it to open, as it would for any load.
  if (grid.roadJobs.length && (onRoadJob(grid, x + 1, y) || onRoadJob(grid, x - 1, y) || onRoadJob(grid, x, y + 1) || onRoadJob(grid, x, y - 1))) return true;
  return (
    (inBounds(grid, x + 1, y) && grid.paved[idx(grid, x + 1, y)] !== VOID)
    || (inBounds(grid, x - 1, y) && grid.paved[idx(grid, x - 1, y)] !== VOID)
    || (inBounds(grid, x, y + 1) && grid.paved[idx(grid, x, y + 1)] !== VOID)
    || (inBounds(grid, x, y - 1) && grid.paved[idx(grid, x, y - 1)] !== VOID)
  );
}

/**
 * The height a footprint levels to: the LOWER median of its cells.
 *
 * Median rather than mean so the result is a height the ground actually has —
 * a mean lands between steps and would need rounding, which is the same choice
 * made less honestly. Lower median on an even count, so the rule is total and
 * two runs on the same ground never differ.
 */
export function medianHeight(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[(sorted.length - 1) >> 1];
}

/** Whether a definition is a yard's building, on a plot with the yard. @see landmarks/yard */
const yardDef = (def: StructureDef) => def.footprint.w >= YARD_WIDTH && YARD_DEFS.includes(def.id);
/** The sides a yard's gate is tried on: the front of its plot first, then the back, then the plot turned to a road up either side. */
const YARD_FACINGS: readonly Facing[] = ["S", "N", "E", "W"];
/** Whether a yard set down at (ox, oy) facing `f` would have road at its gate. */
function gateOpens(grid: Grid, def: StructureDef, ox: number, oy: number, f: Facing): boolean {
  const gate = gateRoad({ x: ox, y: oy, ...yardPlot(def.footprint, f), facing: f });
  return inBounds(grid, gate.x, gate.y) && grid.paved[idx(grid, gate.x, gate.y)] !== VOID;
}

export function validatePlacement(
  grid: Grid,
  def: StructureDef,
  ox: number,
  oy: number,
  rules: PlaceRules = NO_RULES,
  facing?: Facing,
): PlacementCheck {
  if (placementOf(def).riverside) return validatePort(grid, def, ox, oy, rules, facing);
  if (!yardDef(def)) return validateAt(grid, def, ox, oy, rules);
  // THE YARD'S GATE OPENS ON A ROAD: its lorries drive out of it. The tile its gate is at, and no other. An
  // upgrade keeps its place: the yard it has is the yard it had, facing as it faced. @see landmarks/yard
  if (facing || rules.keepsGate) return validateAt(grid, def, ox, oy, rules, facing ?? "S", !!facing && gateOpens(grid, def, ox, oy, facing));
  // IT FACES WHICHEVER SIDE HAS THE ROAD: the front of its plot first, then the back, then — the road running up its
  // side — the whole plot turned to it. With no road at any gate it stands as it is drawn, and play refuses it.
  const open = YARD_FACINGS.filter((f) => gateOpens(grid, def, ox, oy, f));
  let first: PlacementCheck | null = null;
  for (const f of open.includes("S") ? open : [...open, "S" as const]) {
    const check = validateAt(grid, def, ox, oy, rules, f, open.includes(f));
    if (check.ok) return check;
    first ??= check;
  }
  // NEAR A ROAD IS ENOUGH, under the player's hand: the nearest plot that may stand with its gate on a road, a few
  // tiles off at most, turned as that road needs.
  if (rules.near && rules.needsRoad) {
    const reach = Math.max(def.footprint.w, def.footprint.h);
    const shifts: { dx: number; dy: number }[] = [];
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (dx || dy) shifts.push({ dx, dy });
    shifts.sort((a, b) => a.dx * a.dx + a.dy * a.dy - (b.dx * b.dx + b.dy * b.dy));
    for (const { dx, dy } of shifts) {
      for (const f of YARD_FACINGS) {
        if (!gateOpens(grid, def, ox + dx, oy + dy, f)) continue;
        const check = validateAt(grid, def, ox + dx, oy + dy, rules, f, true);
        if (check.ok) return check;
      }
    }
  }
  return first!;
}

/** A footprint judged where it is put. A yard's with its gate on side `yard` — its plot turned for a side — and whether that gate has its road. */
function validateAt(grid: Grid, def: StructureDef, ox: number, oy: number, rules: PlaceRules, yard?: Facing, gated = false): PlacementCheck {
  const { w, h } = yardPlot(def.footprint, yard);
  const at = { x: ox, y: oy, w, h };
  const cells = footprintCells(ox, oy, w, h);
  const verdicts = cells.map((c) => cellVerdict(grid, def, c.x, c.y, rules));

  const heights = cells
    .filter((c) => inBounds(grid, c.x, c.y))
    .map((c) => grid.height[idx(grid, c.x, c.y)]);
  const groundHeight = medianHeight(heights);
  /** Refused as a whole: every cell says why. */
  const whole = (reason: string): PlacementCheck =>
    ({ ok: false, cells: verdicts.map(() => ({ ok: false, reason })), reason, reasons: [reason], groundHeight, at });

  const firstBad = verdicts.find((v) => !v.ok);
  if (firstBad) {
    const reason = firstBad.reason ?? "blocked";
    return { ok: false, cells: verdicts, reason, reasons: [reason], groundHeight, at };
  }

  // BESIDE a road, which is not the same as ON one — and both rules apply, so
  // a building wants cells that are bare themselves, and frontage.
  //
  // FRONTAGE IS THE FOOTPRINT'S, not every cell's: a door on one side is
  // a door.
  if (rules.needsRoad && !placementOf(def).noFrontage && !cells.some((c) => inBounds(grid, c.x, c.y) && touchesRoad(grid, c.x, c.y))) {
    return whole("no road access");
  }
  if (yard && !rules.keepsGate && rules.needsRoad && !gated) return whole("Yard gate needs a road");
  // (Said of one that faces anywhere but the front of its plot, with its road there or kept from before.)
  const yardFaces = yard && yard !== "S" && (gated || rules.keepsGate) ? yard : undefined;

  // A SEWER IN REACH, for what makes slop. @see sewerInReach
  if (rules.needsSewer && !sewerInReach(grid, def, ox, oy, at)) return whole("No manhole in reach");

  // NEAR A RIVER, likewise: some river tile within reach of the footprint — as it runs now, or as it normally stands, in a drought.
  const near = placementOf(def).nearRiver;
  if (near !== undefined && !(rules.rivers && (riverWithin(rules.rivers, ox, oy, w, h, near) || riverWithin(steadyRivers(grid), ox, oy, w, h, near)))) return whole("too far from a river");

  // BESIDE STANDING WATER, likewise: a footprint cell's neighbour is pool.
  if (placementOf(def).waterside && !waterBeside(grid, ox, oy, w, h)) return whole("not beside water");

  // Uneven ground is a property of the FOOTPRINT, so it can only be judged
  // here — and only matters when nothing is going to level it.
  if (!placementOf(def).autoFlatten && new Set(heights).size > 1) return whole("uneven ground");
  return { ok: true, cells: verdicts, reason: null, reasons: [], groundHeight, at, ...(yardFaces ? { facing: yardFaces } : {}) };
}

/**
 * Whether a SEAPORT may stand with its footprint's corner at (ox, oy): a
 * length of quay along the bank, facing the water, two tiles deep.
 *
 * IT TURNS TO FACE THE WATER. With no facing asked for, each side is tried —
 * the camera's first — and the first that may stand is the answer; failing
 * all, the one with the most of its quay on the water, so what is said to be
 * wrong is what is nearest to right.
 *
 * AGAINST THE STANDING WATER, whatever rivers the rules carry: a flood or a
 * drought does not move the bank, and the cursor and the click cannot be
 * handed different rivers. @see steadyRivers
 *
 * OR WITH (ox, oy) A TILE OF ITS QUAY: the bank tiles are what is lit to
 * build on, so a port that cannot stand cornered there is tried with that
 * tile anywhere along its quay — or, pointed at the water, with that tile
 * one of its berths. Where it then stands is the check's `at`.
 *
 * A SLANTED BANK IS STRAIGHTENED where no straight one is to be had there:
 * the check says what it would fill and cut. @see straightenFor
 */
function validatePort(grid: Grid, def: StructureDef, ox: number, oy: number, rules: PlaceRules, facing?: Facing): PlacementCheck {
  let best: PlacementCheck | null = null, bestWet = -1;
  const rivers = steadyRivers(grid);
  const length = def.footprint.w;
  // One that may stand only by straightening the bank is kept for last: a place where the bank is straight already is taken first.
  let mended: PlacementCheck | null = null;
  const judge = (at: Rect, f: Facing): PlacementCheck | null => {
    const check = portCheck(grid, def, at, f, rules);
    if (check.ok && check.straighten) { mended ??= check; return null; }
    if (check.ok) return check;
    const wet = quayTiles(at, f).filter((q) => riverAt(rivers, q.wx, q.wy)).length - check.reasons.length / 16;
    if (wet > bestWet) { best = check; bestWet = wet; }
    return null;
  };
  for (const f of facing ? [facing] : FACINGS) {
    const ok = judge({ x: ox, y: oy, ...portShape(length, f) }, f);
    if (ok) return ok;
  }
  if (facing) return mended ?? best!;
  // Pointed at the water off a bank, it is that bank's: the tile is its berth.
  const wet = riverAt(rivers, ox, oy) !== 0;
  for (const f of FACINGS) {
    const [dx, dy] = NEIGHBOUR[f];
    const qx = wet ? ox - dx : ox, qy = wet ? oy - dy : oy;
    if (riverAt(rivers, qx, qy) || !riverAt(rivers, qx + dx, qy + dy)) continue;
    for (let k = 0; k < length; k++) {
      const ok = judge(quayWith(qx, qy, k, f, length), f);
      if (ok) return ok;
    }
  }
  return mended ?? best!;
}

/** The footprint of a port facing `f` whose quay has (x, y) as its `k`th tile. */
function quayWith(x: number, y: number, k: number, f: Facing, length: number): Rect {
  const [dx, dy] = NEIGHBOUR[f];
  return alongX(f)
    ? { x: x - k, y: dy > 0 ? y - (PORT_DEPTH - 1) : y, ...portShape(length, f) }
    : { x: dx > 0 ? x - (PORT_DEPTH - 1) : x, y: y - k, ...portShape(length, f) };
}

/**
 * A BANK STRAIGHTENED. What a port set down at `at`, facing `f`, would have
 * to do to a slanted bank to have a straight quay on the water:
 *  - FILL a tile of its quay the river has got into — one against the bank,
 *    with the river still beyond it — up to the quay's level;
 *  - CUT the land in front of a tile of its quay where the bank sticks out —
 *    empty ground with the river just past it, no higher over the water
 *    than a quay may be — down to the river's bed there, to the same depth.
 * A tile or two, by the port's size, and never all of its quay: a port
 * straightens a bank, it does not make one. Null where it has nothing to
 * do, or more than that, or something in the way. @see STRAIGHTEN_MOST
 */
export type Straighten = { fill: { x: number; y: number }[]; cut: { x: number; y: number; height: number; pool: number }[] };
/** How many tiles of bank a port may fill or cut, for a quay this long. */
export const STRAIGHTEN_MOST = (length: number) => Math.max(1, Math.floor(length / 2));

export function straightenFor(grid: Grid, at: Rect, f: Facing): Straighten | null {
  const rivers = steadyRivers(grid), quay = quayTiles(at, f), [dx, dy] = NEIGHBOUR[f];
  const out: Straighten = { fill: [], cut: [] };
  let river = 0, onWater = 0;
  /** The one river, all along it. */
  const same = (k: number) => { if (!river) river = k; return k === river; };
  for (const q of quay) {
    if (!inBounds(grid, q.x, q.y) || !inBounds(grid, q.wx, q.wy)) return null;
    const here = riverAt(rivers, q.x, q.y), front = riverAt(rivers, q.wx, q.wy);
    if (here) {
      // IN THE RIVER: filled, where it is the river's edge and the river goes on in front.
      if (!front || !same(here) || !same(front) || rivers.shore[idx(grid, q.x, q.y)] > 1) return null;
      out.fill.push({ x: q.x, y: q.y });
    } else if (!front) {
      // LAND IN FRONT: cut, where it is bare ground and the river is the next tile on.
      const bx = q.wx + dx, by = q.wy + dy;
      if (!inBounds(grid, bx, by)) return null;
      const i = idx(grid, q.wx, q.wy), j = idx(grid, bx, by), beyond = riverAt(rivers, bx, by);
      if (!beyond || !same(beyond) || structureAt(grid, q.wx, q.wy) >= 0 || grid.paved[i] !== VOID || hasSewer(grid, i) || grid.terrain[i] === VOID) return null;
      if (grid.height[i] - (grid.height[j] + grid.pool[j]) > QUAY_MAX_DROP) return null;
      out.cut.push({ x: q.wx, y: q.wy, height: grid.height[j], pool: grid.pool[j] });
    } else {
      if (!same(front)) return null;
      onWater++;
    }
  }
  const n = out.fill.length + out.cut.length;
  return n > 0 && n <= STRAIGHTEN_MOST(quay.length) && onWater > 0 ? out : null;
}

/**
 * A port's footprint judged with its quay on side `f`. Every reason it
 * fails is given, and the cells that are the trouble say so themselves:
 *  - EVERY TILE OF QUAY has the one river beside it, so it has its berths;
 *  - BUILT AT THE WATER: levelled to a half step over it, and refused on a
 *    bank that stands too far above — but not `standing`, for one being
 *    grown, which is at the height it is;
 *  - THE GATE IS LANDWARD: the road it needs is behind it, across from the quay.
 */
function portCheck(grid: Grid, def: StructureDef, at: Rect, f: Facing, rules: PlaceRules, standing = false): PlacementCheck {
  const rivers = steadyRivers(grid);
  const cells = footprintCells(at.x, at.y, at.w, at.h);
  const verdicts = cells.map((c) => cellVerdict(grid, def, c.x, c.y, { ...rules, rivers }));
  const quay = quayTiles(at, f);
  const river = quayRiver(rivers, quay);
  // A SLANTED BANK, straightened by the port that is built on it: a tile of quay in the river is filled,
  // and land in front of one is cut. Not for one being grown, which stands where it stands. @see straightenFor
  const fix = standing ? null : straightenFor(grid, at, f);
  for (const q of quay) {
    const k = (q.y - at.y) * at.w + (q.x - at.x);
    if (fix?.fill.some((c) => c.x === q.x && c.y === q.y) && verdicts[k].reason === "in the river") verdicts[k] = OK;
    const cut = fix?.cut.some((c) => c.x === q.wx && c.y === q.wy);
    if (verdicts[k].ok && !cut && !(river && riverAt(rivers, q.wx, q.wy) === river)) verdicts[k] = { ok: false, reason: "quay off the water" };
  }
  const reasons = [...new Set(verdicts.filter((v) => !v.ok).map((v) => v.reason ?? "blocked"))];

  const heights = cells.filter((c) => inBounds(grid, c.x, c.y)).map((c) => grid.height[idx(grid, c.x, c.y)]);
  const level = quayLevel(grid, quay);
  const groundHeight = level ?? medianHeight(heights);
  const whole: string[] = [];
  if (!standing && level !== null && medianHeight(heights) - level > QUAY_MAX_DROP) whole.push("too high above the water");
  if (rules.needsRoad && !quay.some((q) => inBounds(grid, q.bx, q.by) && grid.paved[idx(grid, q.bx, q.by)] !== VOID)) whole.push("no road at the gate");
  // What is wrong with the whole of it is said by every cell that had nothing of its own to say.
  if (whole.length) for (let k = 0; k < verdicts.length; k++) if (verdicts[k].ok) verdicts[k] = { ok: false, reason: whole[0] };
  reasons.push(...whole);
  return { ok: !reasons.length, cells: verdicts, reason: reasons[0] ?? null, reasons, groundHeight, at, facing: f, ...(fix && !reasons.length ? { straighten: fix } : {}) };
}

/**
 * The command that places one structure, or null if it may not stand there.
 *
 * The id comes from `grid.nextStructureId` but the grid is NOT advanced here —
 * applying the command does that, which is what lets redo restore the record
 * under its original id. Two commands built before either is committed would
 * therefore collide; build one, commit it, build the next.
 */
export function placeCommand(
  grid: Grid,
  def: StructureDef,
  ox: number,
  oy: number,
  rules: PlaceRules = NO_RULES,
  facing?: Facing,
): Command | null {
  const check = validatePlacement(grid, def, ox, oy, rules, facing);
  if (!check.ok) return null;

  // Where the check says, which for a seaport has turned to face the water.
  const { x, y, w, h } = check.at;
  const b = new PatchBuilder(grid);
  const structure: Structure = { id: grid.nextStructureId, def: def.id, x, y, w, h, ...(check.facing ? { facing: check.facing } : {}) };

  for (const c of footprintCells(x, y, w, h)) {
    if (placementOf(def).autoFlatten) {
      b.set("height", c.x, c.y, check.groundHeight);
      // A ramp under a structure is a contradiction: the cell is flat now.
      b.set("ramp", c.x, c.y, RAMP.NONE);
    }
    b.set("structureAt", c.x, c.y, structure.id);
  }
  // THE BANK MADE STRAIGHT under and in front of a port's quay: what it fills stands dry, at the quay's
  // level with the rest; what it cuts is river, to the bed and the depth of the river beside it.
  for (const c of check.straighten?.fill ?? []) b.set("pool", c.x, c.y, 0);
  for (const c of check.straighten?.cut ?? []) {
    b.set("height", c.x, c.y, c.height);
    b.set("pool", c.x, c.y, c.pool);
    b.set("ramp", c.x, c.y, RAMP.NONE);
  }
  b.addStructure(structure);
  return b.build(`place ${def.name}`);
}

/**
 * The command that removes one structure.
 *
 * It writes only `structureAt`. `clearsTerrain` never erased the material — the
 * renderer skips those cells while something stands on them — so the ground
 * reappears the moment the footprint is freed, with nothing to restore. Had the
 * placement zeroed the layer instead, demolishing would have had to remember
 * what used to be there, and a map edited and reloaded in between would not.
 *
 * Note this does NOT undo the levelling: flattening a hill to build on it is a
 * change to the GROUND, and knocking the building down does not put the hill
 * back. Undo does, because undo reverses the whole command.
 */
export function demolishCommand(grid: Grid, id: number): Command | null {
  const s = grid.structures.get(id);
  if (!s) return null;
  const b = new PatchBuilder(grid);
  for (const c of footprintCells(s.x, s.y, s.w, s.h)) {
    if (structureAt(grid, c.x, c.y) === id) b.set("structureAt", c.x, c.y, -1);
  }
  b.removeStructure(s);
  return b.build(`demolish ${s.def}`);
}

/**
 * Growing a structure into its next tier, in place: where it would stand and
 * whether it may. Null when there is nothing to upgrade it to.
 *
 * IT GROWS OUT OF ITSELF. The new footprint keeps the old one's row and takes
 * a column more on the east, or failing that on the west — the old footprint
 * judged as if empty, since the building on it is the one growing. The rest is
 * the ordinary placement check, rules and all, so a bigger seaport must still
 * stand on the bank. @see validatePlacement
 */
export type UpgradePlan = PlacementCheck & {
  from: Structure;
  to: StructureDef;
  x: number;
  y: number;
};

export function planUpgrade(
  grid: Grid, id: number, rules: PlaceRules = NO_RULES, into?: StructureDef,
): UpgradePlan | null {
  const from = grid.structures.get(id);
  const to = from && (into ?? structureDef(structureDef(from.def)?.upgradesTo ?? ""));
  // GROWN, a building keeps its place: it needs no sewer it didn't. @see needsSewer
  rules = { ...rules, needsSewer: false, keepsGate: true };
  if (!from || !to) return null;
  // A BUILDING SITE is finished first: grown, it would carry its loads and what was paid for them with it.
  if (from.build) {
    const reason = "still being built";
    return { ok: false, at: { x: from.x, y: from.y, w: from.w, h: from.h }, cells: [{ ok: false, reason }], reason, reasons: [reason], from, to, x: from.x, y: from.y } as UpgradePlan;
  }
  // (A yard turned to a road up its side grows as it stands: turned.)
  const faces = yardDef(to) ? from.facing : undefined, plot = yardPlot(to.footprint, faces);
  const grow = Math.max(0, plot.w - from.w), growV = Math.max(0, plot.h - from.h);
  const old = footprintCells(from.x, from.y, from.w, from.h).filter((c) => inBounds(grid, c.x, c.y));
  // Judged as if the old footprint were empty, and put back exactly after.
  const held = old.map((c) => grid.structureAt[idx(grid, c.x, c.y)]);
  for (const c of old) grid.structureAt[idx(grid, c.x, c.y)] = -1;
  let first: UpgradePlan | null = null;
  try {
    if (placementOf(to).riverside) return planQuay(grid, from, to, rules);
    // Where it stands first, then grown out back or left. A landmark from an
    // older save grows out of a smaller first tier. @see tierBelow
    const at: [number, number][] = [];
    for (let dy = 0; dy <= growV; dy++) for (const dx of grow ? [0, grow, ...Array.from({ length: grow - 1 }, (_, k) => k + 1)] : [0]) at.push([from.x - dx, from.y - dy]);
    for (const [x, y] of at) {
      const check = validatePlacement(grid, to, x, y, rules, faces);
      const plan = { ...check, from, to, x, y };
      if (check.ok) return plan;
      first ??= plan;
    }
  } finally {
    old.forEach((c, k) => { grid.structureAt[idx(grid, c.x, c.y)] = held[k]; });
  }
  return first;
}

/**
 * EVERY BANK A SEAPORT OF THIS TIER COULD GO ON: the tiles that would be quay
 * in some placement that may stand, as cell indices. The road it needs is not
 * asked — a bank is a fact about the water, and the road can be laid to it.
 * Each with the biggest class of ship that could come alongside it there,
 * by number. For lighting them while a port is in hand. @see validatePort
 */
export function quayBanks(grid: Grid, def: StructureDef, rules: PlaceRules = NO_RULES): { i: number; cls: number }[] {
  const rivers = steadyRivers(grid), lit = new Map<number, number>();
  // The biggest ship a port of this size takes. @see SHIP_CLASSES
  let top = 0;
  for (let k = 0; k < SHIP_CLASSES.length; k++) if (SHIP_CLASSES[k].tier <= (def.port?.berths ?? 1)) top = k;
  const bare = { ...rules, needsRoad: false, needsSewer: false };
  const length = def.footprint.w;
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      if (riverAt(rivers, x, y)) continue;
      for (const f of FACINGS) {
        const [dx, dy] = NEIGHBOUR[f];
        if (!riverAt(rivers, x + dx, y + dy)) continue;
        // Every port whose quay on this side has this tile in it.
        for (let k = 0; k < length; k++) {
          const at = quayWith(x, y, k, f, length);
          if (!portCheck(grid, def, at, f, bare).ok) continue;
          // By the biggest ship that can come alongside that tile of it.
          for (const q of quayTiles(at, f)) {
            const i = idx(grid, q.x, q.y);
            const cls = Math.min(top, rivers.reach[idx(grid, q.wx, q.wy)] - 1);
            lit.set(i, Math.max(lit.get(i) ?? 0, cls));
          }
        }
      }
    }
  }
  return [...lit].map(([i, cls]) => ({ i, cls }));
}

/**
 * A SEAPORT GROWS ALONG ITS QUAY: the same side to the water, the same two
 * tiles deep, and longer at one end or the other — every new tile of quay on
 * the water like the old. One whose quay is not its long side, from before
 * ports faced the water, has no quay to lengthen. @see validatePort
 */
function planQuay(grid: Grid, from: Structure, to: StructureDef, rules: PlaceRules): UpgradePlan {
  const f = from.facing ?? bestFacing(steadyRivers(grid), from);
  const grow = to.footprint.w - quayLength(from, f);
  const deep = (alongX(f) ? from.h : from.w) === PORT_DEPTH;
  if (grow < 0 || !deep) {
    const check = portCheck(grid, to, from, f, rules, true);
    const reason = "quay off the water";
    return { ...check, ok: false, cells: check.cells.map(() => ({ ok: false, reason })), reason, reasons: [reason], from, to, x: from.x, y: from.y };
  }
  let first: UpgradePlan | null = null;
  for (const k of grow ? [0, grow, ...Array.from({ length: grow - 1 }, (_, j) => j + 1)] : [0]) {
    const x = from.x - (alongX(f) ? k : 0), y = from.y - (alongX(f) ? 0 : k);
    const check = portCheck(grid, to, { x, y, ...portShape(to.footprint.w, f) }, f, rules, true);
    const plan = { ...check, from, to, x, y };
    if (check.ok) return plan;
    first ??= plan;
  }
  return first!;
}

/**
 * The command that upgrades one structure in place, or null if it cannot be.
 *
 * ONE COMMAND, like placing: the record swapped for the next tier's under the
 * SAME ID — so anything bound for it, a boat on its way to a port, is still
 * bound for it — the new cells stamped, and the ground under them levelled to
 * the height the building already stands at, so it does not step.
 */
export function upgradeCommand(grid: Grid, id: number, rules: PlaceRules = NO_RULES, into?: StructureDef): Command | null {
  const plan = planUpgrade(grid, id, rules, into);
  if (!plan?.ok) return null;
  const { from, to } = plan;
  const b = new PatchBuilder(grid);
  const ground = grid.height[idx(grid, from.x, from.y)];
  const next: Structure = { ...from, def: to.id, ...plan.at, ...(plan.facing ? { facing: plan.facing } : {}) };
  for (const c of footprintCells(next.x, next.y, next.w, next.h)) {
    b.set("height", c.x, c.y, ground);
    b.set("ramp", c.x, c.y, RAMP.NONE);
    b.set("structureAt", c.x, c.y, id);
  }
  b.removeStructure(from);
  b.addStructure(next);
  return b.build(`upgrade ${from.def} to ${to.name}`);
}

/** Whether standing water lies beside a footprint, on any side. @see Placement.waterside */
export function waterBeside(grid: Grid, ox: number, oy: number, w: number, h: number): boolean {
  for (let y = oy - 1; y <= oy + h; y++) {
    for (let x = ox - 1; x <= ox + w; x++) {
      const inside = x >= ox && x < ox + w && y >= oy && y < oy + h;
      const corner = (x === ox - 1 || x === ox + w) && (y === oy - 1 || y === oy + h);
      if (inside || corner || !inBounds(grid, x, y)) continue;
      if (grid.pool[idx(grid, x, y)]) return true;
    }
  }
  return false;
}
