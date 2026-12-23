/**
 * Test terrain for verticality (plan, Phase 3 tool section).
 *
 * A flat map proves nothing about picking under elevation, and hand-raising
 * cells in the editor gives a shape nobody can describe in a bug report. These
 * build the exact awkward cases on demand, so "the cursor lands on the wrong
 * cell" becomes reproducible.
 */
import { NEIGHBOUR } from "../../iso/dir";
import { mapRiver, poolDepthOf } from "../boats/river";
import { SERVICE_DEFS } from "../agents/needs";
import { startLadder } from "../agents/unlocks";
import { pinBeauty } from "../agents/beauty";
import { commit, createHistory } from "../edit/commands";
import { newLine, type LineKind } from "../lines/jobs";
import {
  AI_BUILDINGS, DERELICT, LAB, LEVEE, OFFICES, PROJECT_BUILDINGS, RACK, SEAPORTS, SERVICES, structureDef, type StructureDef,
} from "../structures/def";
import { placeCommand, validatePlacement } from "../structures/place";
import { planLateral } from "../sewers/lay";
import { layMain, planMain, routeMain } from "../water/mains";
import { setGlassOverride, type GlassTold } from "../render/glass-state";
import { portsOf } from "../water/ports";
import { derivedRamp } from "../roads/ramp-derive";
import { TERRAIN_NAMES } from "../terrain-names";
import { COVER, MATURE, vegAll, vegAt } from "../vegetation/fields";
import { FARM, claimFields, fell, plant } from "../vegetation/tend";
import { floodReach } from "../events/flood-reach";
import { dairy, dairyOn, harvestMilk } from "../farms/oat-milk";
import { FLOODED } from "../events/flood";
import { RAMP, packRamp, type RampDir } from "../iso";
import {
  MAIN_BORE, SEWER_GRATE, createVeg, edited, fillTerrain, idx, inBounds, recomputeHeightRange, setDeck, setInflow, setSource, type Grid,
} from "../grid";

export type FixtureId =
  | "flat" | "ziggurat" | "occluder" | "rampFan"
  | "roadShapes" | "avenue" | "plaza" | "splitTrap"
  | "river" | "inlet" | "harbour" | "bridge" | "crossing" | "spill" | "cascade" | "lake" | "islands" | "plunge"
  | "waterfall" | "brink"
  | "firstRoad" | "projects" | "shops" | "singularity" | "bigtown" | "ascension" | "sewers" | "ports" | "pipeyard" | "glass" | "streets" | "traffic" | "cranes" | "shoal" | "hills" | "junctions" | "demolition" | "terrain" | "rough" | "farms" | "waterfront" | "wildfire" | "ground" | "flood" | "harvest" | "showcase" | "lineworks";

const set = (g: Grid, x: number, y: number, h: number, ramp = 0) => {
  if (!inBounds(g, x, y)) return;
  const i = idx(g, x, y);
  g.height[i] = h;
  g.ramp[i] = ramp;
  edited(g);
};

const clear = (g: Grid, material: number) => {
  fillTerrain(g, material);   // which is itself an edit
  g.height.fill(0);
  g.ramp.fill(0);
  g.paved.fill(0);
  g.source.fill(0);
  g.inflow.fill(0);
  g.deck.fill(0);
  g.deckZ.fill(0);
  g.fluid.fill(0);
  g.pool.fill(0);
  g.deckPool.fill(0);
  g.main.fill(0);
  g.mainEnd.fill(0);
  // What grows: taken afresh from the new ground. @see vegetation/fields
  g.veg = createVeg(g.w * g.h);
};

/**
 * Water that is ALREADY THERE, filled to a waterline.
 *
 * Every fixture used to have to be a spring, because the grid could say a
 * lake had been poured but never how deep — so water arrived by being run in
 * from somewhere and the map had to be watched while it filled. Anything about
 * water at rest, or about what a fall does to a pool that is already there,
 * could only be waited for.
 *
 * Authored as a LEVEL rather than a depth, because a pond is a thing with a
 * waterline: every cell in the box whose ground is under it gets the
 * difference, and everything standing above it stays dry. So a basin fills
 * and the rim round it does not, without anything having to say where the
 * basin is.
 */
const pond = (
  g: Grid, level: number, fluid = 1,
  x0 = 0, y0 = 0, x1 = g.w - 1, y1 = g.h - 1,
) => {
  for (let y = Math.max(0, y0); y <= Math.min(g.h - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(g.w - 1, x1); x++) {
      const i = idx(g, x, y);
      const deep = level - g.height[i];
      if (deep <= 0) continue;
      g.pool[i] = Math.min(255, Math.round(deep));
      g.fluid[i] = fluid;
      edited(g);
    }
  }
};

/** A tap: positive feeds, negative drains. See the `source` layer. */
const tap = (g: Grid, x: number, y: number, rate: number) => setSource(g, x, y, rate);

/** How hard a fixture's springs run, in half steps a second. */
const SPRING = 8;

const pave = (g: Grid, x: number, y: number) => {
  if (!inBounds(g, x, y)) return;
  g.paved[idx(g, x, y)] = 1;
  edited(g);
};
const paveRun = (g: Grid, x0: number, y0: number, x1: number, y1: number) => {
  const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
  let x = x0, y = y0;
  for (;;) {
    pave(g, x, y);
    if (x === x1 && y === y1) break;
    x += dx; y += dy;
  }
};

/**
 * EVERY JUNCTION A WIDE ROAD CAN HAVE, side by side: four main roads across
 * the map — one, two, three and four cells wide — and along each, in the same
 * order, a one-cell road off one side, off the other, across; a two-cell road
 * off it and across it; two side roads close together; and at its end a bend,
 * then a dead end. For looking at what is painted where roads meet.
 */
export function buildJunctions(g: Grid, material: number) {
  clear(g, material);
  const pave = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (inBounds(g, x, y)) g.paved[idx(g, x, y)] = PAVED;
  };
  let top = 10;
  for (const k of [1, 2, 3, 4]) {
    const y0 = top, y1 = top + k - 1;
    pave(4, y0, 84, y1);                      // the main road
    pave(12, y0 - 6, 12, y0 - 1);             // a one-cell road off its far side
    pave(20, y1 + 1, 20, y1 + 6);             // and its near side
    pave(29, y0 - 6, 29, y1 + 6);             // one across it
    pave(38, y1 + 1, 39, y1 + 6);             // a two-cell road off it
    pave(48, y0 - 6, 49, y1 + 6);             // and across it
    pave(58, y1 + 1, 58, y1 + 6);             // two side roads close together
    pave(60, y1 + 1, 60, y1 + 6);
    pave(66, y0 - 6, 66, y0 - 1);             // and two a little further apart, either side
    pave(69, y1 + 1, 69, y1 + 6);
    pave(84 - k + 1, y1 + 1, 84, y1 + 7);     // a bend at its end, as wide as it is
    top += k + 16;
  }
  edited(g);
}

/**
 * HILLS TO LAY ROADS OVER: terraces across the map, each a different climb —
 * half a step, a step, a cliff of three, a valley one cell wide and one of
 * three, a ridge — and nothing paved. The road tool is what is under test:
 * dragged across, it has to leave one road. @see gradeRoad
 */
export function buildHills(g: Grid, material: number) {
  clear(g, material);
  const at = (x: number): number => {
    if (x < 8) return 0;
    if (x < 14) return 1;            // half a step up
    if (x < 20) return 3;            // a step
    if (x < 26) return 9;            // a cliff of three steps
    if (x === 29) return 3;          // a valley one cell wide
    if (x < 34) return 9;
    if (x < 37) return 4;            // a valley of three
    if (x < 41) return 9;
    if (x === 43) return 12;         // a ridge
    return 6;
  };
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) set(g, x, y, at(x));
}

/**
 * Stepped ziggurat with a ramp climbing each face.
 *
 * The point is that every tier has a ramp on it, so picking has to resolve a
 * tilted face that sits directly above and below other tilted faces — the case
 * a flat-diamond test gets wrong without ever looking obviously broken.
 */
export function buildZiggurat(g: Grid, material: number, cx: number, cy: number, tiers = 4) {
  clear(g, material);
  for (let t = 0; t < tiers; t++) {
    const r = (tiers - t) * 3;             // shrinking terrace
    const h = t * 2;                       // one full step per tier
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) set(g, x, y, h);
    }
  }
  // One ramp per face, on the terrace just outside each tier, pointing inward
  // and up. NEIGHBOUR: N=(−1,0) E=(0,−1) S=(1,0) W=(0,1).
  for (let t = 1; t < tiers; t++) {
    const r = (tiers - t) * 3;
    const base = (t - 1) * 2;              // the ramp starts on the tier below
    const up = packRamp(RAMP.N as RampDir, 2);
    const down = packRamp(RAMP.S as RampDir, 2);
    const left = packRamp(RAMP.E as RampDir, 2);
    const right = packRamp(RAMP.W as RampDir, 2);
    set(g, cx + r + 1, cy, base, up);      // rises toward −x, i.e. inward
    set(g, cx - r - 1, cy, base, down);    // rises toward +x
    set(g, cx, cy + r + 1, base, left);    // rises toward −y
    set(g, cx, cy - r - 1, base, right);   // rises toward +y
  }
  recomputeHeightRange(g);
}

/**
 * A tall ridge that lands exactly on top of the ground behind it.
 *
 * The offset is not arbitrary. A cell `n` bands NEARER at height `h` projects
 * to the same screen point as level ground `n` bands away when
 * `h·HEIGHT_UNIT = n·HH`, i.e. `h = 2n` in half steps. So a ridge at height 16
 * covers ground exactly 8 bands behind it, and a click there must resolve to
 * the RIDGE, not to the ground it hides. Getting that wrong is invisible on a
 * flat map and maddening on a hilly one.
 */
export const OCCLUDER_HEIGHT = 16;
/** Bands between the ridge and the ground it covers — see OCCLUDER_HEIGHT. */
export const OCCLUDER_GAP = OCCLUDER_HEIGHT / 2;

export function buildOccluder(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  const band = cx + cy;
  const k = cx - cy;
  // Three bands thick so the ridge is a wall rather than a line, and the
  // occlusion holds for points anywhere on the covered cell's face.
  for (let db = 0; db <= 2; db++) {
    for (let dk = -12; dk <= 12; dk += 2) {
      const b = band + db, kk = k + dk;
      if (((b + kk) & 1) !== 0) continue;          // x must come out integral
      set(g, (b + kk) / 2, (b - kk) / 2, OCCLUDER_HEIGHT);
    }
  }
  recomputeHeightRange(g);
}

/** One ramp of every direction and rise, side by side, for eyeballing the art. */
export function buildRampFan(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  const dirs: RampDir[] = [RAMP.N, RAMP.E, RAMP.S, RAMP.W];
  dirs.forEach((dir, i) => {
    for (const [j, rise] of ([1, 2] as const).entries()) {
      const x = cx + i * 3, y = cy + j * 3;
      set(g, x, y, 0, packRamp(dir, rise));
      // the cell the ramp climbs to, so the join is visible
      const step = [[-1, 0], [0, -1], [1, 0], [0, 1]][dirs.indexOf(dir)];
      set(g, x + step[0], y + step[1], rise);
    }
  });
  recomputeHeightRange(g);
}

/**
 * One of every junction the autotiler can produce: ends, straights on both
 * axes, all four bends, both T orientations and a crossroads. If any mask has
 * no art, this is the fixture that shows it.
 */
export function buildRoadShapes(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  // a cross
  paveRun(g, cx - 4, cy, cx + 4, cy);
  paveRun(g, cx, cy - 4, cx, cy + 4);
  // an L in each quadrant, offset so they stay separate networks
  const bends: [number, number, number, number][] = [
    [cx - 10, cy - 10, 1, 1], [cx + 10, cy - 10, -1, 1],
    [cx - 10, cy + 10, 1, -1], [cx + 10, cy + 10, -1, -1],
  ];
  for (const [bx, by, sx, sy] of bends) {
    paveRun(g, bx, by, bx + 3 * sx, by);
    paveRun(g, bx, by, bx, by + 3 * sy);
  }
  // a lone paved square, which must resolve to fill rather than nothing
  pave(g, cx + 14, cy - 14);
  recomputeHeightRange(g);
}

/** A 2-wide avenue: both columns must resolve to lane tiles, not T-junctions. */
export function buildAvenue(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  for (let d = -10; d <= 10; d++) { pave(g, cx + d, cy); pave(g, cx + d, cy + 1); }
  for (let d = -10; d <= 10; d++) { pave(g, cx, cy + 6 + d); pave(g, cx + 1, cy + 6 + d); }
  recomputeHeightRange(g);
}

/**
 * WHERE THE GAME STARTS: flat ground and one road, and nothing else.
 *
 * Not a test rig like the rest of this file — this is the opening position. A
 * single road crossing the map, no water, no height, so the first thing a
 * player does is choose where along it to put their first housing.
 *
 * TWO LANES WIDE, like `buildAvenue`, because a one-cell road autotiles as a
 * lone strip and reads as a path rather than a street. The length is the whole
 * map: the constraint should be MONEY at the start, not frontage, or the
 * opening is a jigsaw before it is a choice.
 */
export function buildFirstRoad(g: Grid, material: number, _cx: number, cy: number) {
  clear(g, material);
  for (let x = 0; x < g.w; x++) { pave(g, x, cy); pave(g, x, cy + 1); }
  recomputeHeightRange(g);
}

/**
 * ONE OF EACH JUNCTION, BUSY: two avenues crossing at a roundabout, a street
 * across each avenue at lights, and two streets crossing where they give way,
 * with houses along them all so the traffic has somewhere to go.
 * @see agents/lanes/graph kindOf
 */
export function buildTraffic(g: Grid, material: number) {
  clear(g, material);
  const A = 14, B = 34;
  for (let d = 0; d < g.w; d++) {
    pave(g, d, A); pave(g, d, A + 1);   // the avenue across
    pave(g, A, d); pave(g, A + 1, d);   // the avenue down
    pave(g, d, B);                      // a street across
    pave(g, B, d);                      // a street down
  }
  const history = createHistory();
  const house = structureDef("kit:intern.t0");
  if (!house) return;
  const near = (k: number) => [A - 2, A - 1, A, A + 1, A + 2, A + 3, B - 2, B - 1, B, B + 1, B + 2].includes(k);
  for (let k = 2; k < g.w - 2; k += 3) {
    if (near(k)) continue;
    for (const [x, y] of [[k, A - 1], [k, A + 2], [A - 1, k], [A + 2, k], [k, B - 1], [k, B + 1], [B - 1, k], [B + 1, k]]) {
      const cmd = placeCommand(g, house, x, y);
      if (cmd) commit(g, history, cmd);
    }
  }
}

/** A paved blob: interior fill, a rim of lanes, and four corners. */
export function buildPlaza(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  for (let y = cy - 4; y <= cy + 4; y++) {
    for (let x = cx - 4; x <= cx + 4; x++) pave(g, x, y);
  }
  paveRun(g, cx, cy + 5, cx, cy + 12);   // an access road off one side
  recomputeHeightRange(g);
}

/**
 * A road that LOOKS continuous but is two networks, plus the ramp that fixes it.
 *
 * The left arm runs onto a plateau with no ramp — visually a straight road, two
 * components. The right arm has the ramp, so it is one. Side by side the
 * component overlay makes the difference obvious, which is the whole reason the
 * graph exists.
 */
export function buildSplitTrap(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  for (const [arm, withRamp] of [[-6, false], [6, true]] as const) {
    const x = cx + arm;
    paveRun(g, x, cy - 8, x, cy + 8);
    // a plateau over the second half of the run
    for (let y = cy + 1; y <= cy + 9; y++) {
      for (let dx = -2; dx <= 2; dx++) set(g, x + dx, y, 2);
    }
    if (withRamp) {
      // the cell just below the step ramps up toward W, which is +y
      set(g, x, cy, 0, packRamp(RAMP.W as RampDir, 2));
    }
  }
  recomputeHeightRange(g);
}

/**
 * WATER FIXTURES.
 *
 * The others exist so a picking bug is reproducible; these exist so the water
 * is. Every one of them carries its own taps in the `source` layer, so loading
 * it starts a flow rather than handing you a shape to pour into — which is the
 * difference between a scene and a still life, and half an hour of raising
 * terrain by hand before you can look at anything.
 */

/**
 * A graded valley with a spring at its head.
 *
 * The plain river: a source up top, a slope, and the open edge of the map at
 * the bottom. It reaches a standing flow — as much water arriving as leaving —
 * within about half a minute.
 */
export function buildRiver(g: Grid, material: number) {
  clear(g, material);
  const mid = g.h / 2, halfWidth = Math.max(2, Math.round(g.h * 0.09));
  for (let y = 0; y < g.h; y++) {
    const bank = Math.abs(y - mid) > halfWidth ? 10 : 0;
    for (let x = 0; x < g.w; x++) set(g, x, y, Math.round((g.w - 1 - x) * 0.4) + bank);
  }
  for (let d = -1; d <= 1; d++) tap(g, 1, Math.round(mid) + d, SPRING);
}

/**
 * A river that arrives from off the map and leaves by the far side.
 *
 * THE HARD CASE ON PURPOSE, and that is the difference from {@link buildRiver}.
 * The plain river fixture is a straight lane on a grade steep enough that any
 * feed runs down it, so it passes whatever the boundary does; it proved the
 * solver could carry a river long before the maps could hold one. This one is
 * built out of the four things that were actually wrong with generated maps,
 * measured on them:
 *
 *  - A GRADE TOO SLACK TO CARRY A SPRING. `river` falls 0.4 half steps a tile;
 *    generated courses fell 0.05 to 0.07, and at that slope a rate-fed channel
 *    fills for two minutes without reaching its own end.
 *  - A CHANNEL DEEPER THAN A RATE WILL FILL. Cut {@link INLET_CUT} below its
 *    floodplain, against the one to two half steps a spring sustains here — so
 *    "the river is full" is a claim that can fail rather than a foregone one.
 *  - A FEED ON THE RIM ITSELF, where the open edge empties the outer ring
 *    every substep. A tap on the boundary keeps about a sixth of what the same
 *    tap three tiles in keeps; an inflow is not a tap and loses nothing,
 *    because it is the boundary rather than something standing on it.
 *  - A COURSE THAT BENDS, so nothing here is a special case of a straight
 *    solve down one axis.
 *
 * The level is set ABOVE the channel's own brim — see {@link INLET_STAGE} — so
 * the fixture is asking the boundary to overfill it and the banks are the
 * evidence that it cannot. @see Grid.inflow
 */
export function buildInlet(g: Grid, material: number) {
  clear(g, material);
  const mid = g.h / 2;
  const half = Math.max(2, Math.round(g.h * 0.06));
  const amp = g.h * 0.18, period = g.w / 1.7;
  for (let x = 0; x < g.w; x++) {
    const centre = mid + amp * Math.sin(x / period * Math.PI * 2);
    const fall = Math.round((g.w - 1 - x) * INLET_GRADE);
    for (let y = 0; y < g.h; y++) {
      const off = Math.abs(y - centre);
      // Bed, then two tiles of floodplain either side, then the valley wall.
      const rel = off <= half ? -INLET_CUT : off <= half + 2 ? 0 : INLET_BANK;
      set(g, x, y, fall + rel);
    }
  }
  // AND IT OPENS FULL.
  //
  // A river is not a trench that fills while you watch. Fed from dry the
  // channel here takes about a minute to reach its far edge, and for that
  // minute the map is showing something that is not what it is — which reads
  // as the fixture having failed and then thought better of it.
  //
  // COLUMN BY COLUMN, because a river's surface FALLS. `pond` takes one level
  // and a flat one across the whole map would drown the low end and leave the
  // high end dry; a strip at a time, each at the level its own floodplain sits
  // at, is a waterline that descends with the valley. Its rule does the rest:
  // only ground under the line gets water, so the channel fills to its brim
  // and the shoulders and the valley wall stay dry without being told where
  // they are.
  //
  // To the BRIM, which is a shade under where the flow settles at the head and
  // over it at the mouth, so the solver trims both within a second or two of
  // opening. Nothing needs to be exact here: the inflow holds the head and the
  // open edge takes the surplus, so the map converges on the same river
  // whatever it starts with — this only decides whether you watch it happen.
  for (let x = 0; x < g.w; x++) {
    pond(g, Math.round((g.w - 1 - x) * INLET_GRADE), 1, x, 0, x, g.h - 1);
  }

  // THE WHOLE CROSS-SECTION, which is what an inflow is: a river entering a map
  // is a width of water, and holding one tile of it at a level while its
  // neighbours are held at nothing is a hole in a wall rather than a river.
  const centre = mid + amp * Math.sin(0);
  for (let y = Math.round(centre - half); y <= Math.round(centre + half); y++) {
    setInflow(g, 0, y, INLET_STAGE);
  }
}

/**
 * A river with a SEAPORT OF EACH TIER on its bank, and roads to them all.
 *
 * Everything boats do in one place: the river comes in over the west edge and
 * leaves by the east, and with ports on it boats are sent in over the inflow,
 * go to whichever port will turn them round soonest, lie alongside for that
 * port's time, and go on down and out at the far edge, each with a wake behind
 * it. @see world/boats/traffic
 *
 * GENTLE GROUND, not a gorge: FLAT land with the channel cut
 * {@link HARBOUR_CUT} into it, and nothing else. The river is drawn down to
 * the far edge by the open edge alone, not by a valley falling under it. A
 * valley falling in whole steps — whole, so the road along it could ramp them
 * — threw the river over each step, and the fall splashed out over the land
 * either side of it. Flat, the roads need no ramps at all.
 *
 * Held {@link HARBOUR_FREEBOARD} under its brim: at the brim, on land with
 * no valley to hold it, the flow's own head topped the banks and the whole
 * floodplain went under. So its banks are a lip, not a cliff.
 *
 * THE PORTS ARE PLACED BY THE RULE, not stamped: each goes through
 * `placeCommand` against the river as the fixture's own pool maps it, so a
 * port here is one the editor would also have let you put there. Tiers one to
 * three, west to east, a quarter of the map apart, all on the north bank so one
 * road reaches them all: a main road from edge to edge, and a spur from it down
 * to the back of each port. The ramps are derived the way the road tool
 * derives them. @see derivedRamp
 */
export function buildHarbour(g: Grid, material: number, shoal = false) {
  clear(g, material);
  const mid = g.h / 2;
  const half = Math.max(2, Math.round(g.h * 0.05));
  const amp = g.h * 0.1;
  const bend = (x: number) => mid + amp * Math.sin((x / g.w) * Math.PI * 2);
  // Where each port is wanted, west to east. THE BANK RUNS STRAIGHT THERE, a
  // tile past each end: every tile of a quay is on the water, and a bank on
  // the slant has no three in a row. @see validatePort
  const wants = SEAPORTS.map((def, k) => Math.round((g.w * (k + 1)) / (SEAPORTS.length + 1)) - (def.footprint.w >> 1));
  const centre = (x: number) => {
    const k = wants.findIndex((at, j) => x >= at - 1 && x <= at + SEAPORTS[j].footprint.w);
    return k < 0 ? bend(x) : bend(wants[k] + SEAPORTS[k].footprint.w / 2);
  };
  for (let x = 0; x < g.w; x++) {
    for (let y = 0; y < g.h; y++) {
      set(g, x, y, Math.abs(y - centre(x)) <= half ? -HARBOUR_CUT : 0);
    }
    // THE `shoal` FIXTURE: a bar right across the channel above the biggest port,
    // deep enough for a coaster and no more — dredged, the ships come. @see SHIP_CLASSES
    if (shoal && x >= wants[2] - 5 && x <= wants[2] - 4) {
      for (let y = 0; y < g.h; y++) if (Math.abs(y - centre(x)) <= half) set(g, x, y, -HARBOUR_FREEBOARD - SHOAL_DEPTH);
    }
    // A SHELF under the south bank, west of the first port: shallows left to dredge. @see dredgeCells
    if (x >= 5 && x <= 10) for (const k of [1, 2]) set(g, x, Math.floor(centre(x) + half) + k, -HARBOUR_FREEBOARD - 2);
    // Full from the start. @see buildInlet, which says why
    pond(g, -HARBOUR_FREEBOARD, 1, x, 0, x, g.h - 1);
  }
  // The whole cross-section, held just under the brim where it comes in —
  // and held where it goes out too, a little lower, which is what makes it
  // flow. A bare open edge drained the last tiles to under half a step, too
  // shallow to float a boat off the map, and the river had no way out.
  for (let y = 0; y < g.h; y++) {
    if (Math.abs(y - centre(0)) <= half) setInflow(g, 0, y, HARBOUR_CUT - HARBOUR_FREEBOARD);
    if (Math.abs(y - centre(g.w - 1)) <= half) setInflow(g, g.w - 1, y, HARBOUR_CUT - HARBOUR_FREEBOARD - HARBOUR_HEAD);
  }

  // THE PORTS, a tier at a time, west to east.
  const rivers = mapRiver(g, poolDepthOf(g));
  const history = createHistory();
  const ports: { x: number; y: number; w: number }[] = [];
  SEAPORTS.forEach((def, k) => {
    const spot = harbourSpot(g, rivers, def, wants[k]);
    if (!spot) return;
    const cmd = placeCommand(g, def, spot.x, spot.y, { rivers });
    if (!cmd) return;
    commit(g, history, cmd);
    ports.push({ ...spot, w: def.footprint.w });
    // FITTED OUT, so every kind of berth and its gear is here to be seen. @see FITTINGS
    const all = [...g.structures.values()], placed = all[all.length - 1];
    if (placed) placed.fit = [["ferry"], ["crane", "trade"], ["gantry", "gantry", "crane"]][k];
  });

  // THE ROADS: two lanes edge to edge north of the river, and a spur down
  // from it to the back of each port, two lanes wide in the port's middle.
  // On flat ground they need no ramps; derived anyway, so a change to the
  // ground here cannot leave a road that cannot climb it.
  const road = Math.max(1, Math.round(mid - amp - half - 7));
  for (let x = 0; x < g.w; x++) { pave(g, x, road); pave(g, x, road + 1); }
  for (const p of ports) {
    const lane = p.x + ((p.w - 2) >> 1);
    for (let y = road + 2; y < p.y; y++) { pave(g, lane, y); pave(g, lane + 1, y); }
  }
  const read = {
    inBounds: (x: number, y: number) => inBounds(g, x, y),
    paved: (x: number, y: number) => g.paved[idx(g, x, y)] !== 0,
    height: (x: number, y: number) => g.height[idx(g, x, y)],
  };
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) if (read.paved(x, y)) g.ramp[idx(g, x, y)] = derivedRamp(read, x, y);
  }
  // THE HARBOUR OFFICE, on the road: played, the fixture has ports open to buy. @see featureGateOpen
  const office = structureDef("harbour");
  const at = office && placeCommand(g, { ...office, placement: undefined }, 4, road + 2);
  if (at) commit(g, history, at);
}

/**
 * THE CRANE GALLERY: a deep river with a bend in it, so it has a bank facing
 * each of the four ways, and on every bank a port fitted out — a big one with
 * its gantries and a dockside crane, a middling one with a crane and a
 * trading quay. Every crane, with the water toward the camera and away from
 * it, at work. For looking at them. @see seaport-renderer, plans/seaports.md
 *
 * In over the west edge, east along the top, then south and out by the bottom.
 */
export function buildCranes(g: Grid, material: number) {
  clear(g, material);
  const wet = (x: number, y: number) => (y >= 10 && y <= 15 && x <= 37) || (x >= 32 && x <= 37 && y >= 10);
  for (let x = 0; x < g.w; x++) {
    for (let y = 0; y < g.h; y++) set(g, x, y, wet(x, y) ? -HARBOUR_CUT : 0);
    pond(g, -HARBOUR_FREEBOARD, 1, x, 0, x, g.h - 1);
  }
  for (let y = 10; y <= 15; y++) setInflow(g, 0, y, HARBOUR_CUT - HARBOUR_FREEBOARD);
  for (let x = 32; x <= 37; x++) setInflow(g, x, g.h - 1, HARBOUR_CUT - HARBOUR_FREEBOARD - HARBOUR_HEAD);
  // A road along the top and a spur to the back of the north bank's ports, for their lorries.
  for (let x = 0; x < g.w; x++) { pave(g, x, 4); pave(g, x, 5); }
  for (const x of [9, 10, 21, 22]) for (let y = 6; y <= 7; y++) pave(g, x, y);
  const history = createHistory();
  const put = (def: StructureDef, x: number, y: number, fit: string[]) => {
    const cmd = placeCommand(g, def, x, y);
    if (!cmd) return;
    commit(g, history, cmd);
    const all = [...g.structures.values()];
    all[all.length - 1].fit = fit;
  };
  const big = ["gantry", "gantry", "crane"], mid = ["crane", "trade"];
  // North bank, the water toward the camera; south bank, away from it.
  put(SEAPORTS[2], 8, 8, big); put(SEAPORTS[1], 20, 8, mid);
  put(SEAPORTS[2], 8, 16, big); put(SEAPORTS[1], 20, 16, mid);
  // West bank of the reach south, the water toward the camera; east bank, away.
  put(SEAPORTS[2], 30, 20, big); put(SEAPORTS[1], 30, 30, mid);
  put(SEAPORTS[2], 38, 20, big); put(SEAPORTS[1], 38, 30, mid);
  const read = {
    inBounds: (x: number, y: number) => inBounds(g, x, y),
    paved: (x: number, y: number) => g.paved[idx(g, x, y)] !== 0,
    height: (x: number, y: number) => g.height[idx(g, x, y)],
  };
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (read.paved(x, y)) g.ramp[idx(g, x, y)] = derivedRamp(read, x, y);
}

/** Half steps of water over the `shoal` fixture's bar: a coaster's, short of a ship's. */
const SHOAL_DEPTH = 4;
/** Half steps the harbour's channel is cut below the land. */
const HARBOUR_CUT = 9;
/** Half steps the harbour's river is held under its brim. */
const HARBOUR_FREEBOARD = 1;
/** Half steps lower it is held where it leaves than where it comes in. */
const HARBOUR_HEAD = 1;

/**
 * Where a port of this def goes on the north bank, its west end near `x`: the
 * placeable spot with the most river along its south side — the most room for
 * berths — on level ground, nearest `x`. Null if there is none near it.
 */
function harbourSpot(g: Grid, rivers: ReturnType<typeof mapRiver>, def: StructureDef, x: number) {
  const { w, h } = def.footprint;
  let best: { x: number; y: number } | null = null, bestScore = -Infinity;
  for (let d = 0; d < 6; d++) {
    for (const sx of d ? [x + d, x - d] : [x]) {
      for (let y = 1; y < g.h - h - 1; y++) {
        let ok = true, river = 0;
        const h0 = inBounds(g, sx, y) ? g.height[idx(g, sx, y)] : 0;
        for (let k = 0; k < w && ok; k++) {
          for (let j = 0; j < h; j++) if (!inBounds(g, sx + k, y + j) || g.height[idx(g, sx + k, y + j)] !== h0) ok = false;
          if (inBounds(g, sx + k, y + h) && rivers.river[idx(g, sx + k, y + h)]) river++;
        }
        if (!ok || !river || !validatePlacement(g, def, sx, y, { rivers }).ok) continue;
        const score = river * 10 - d;
        if (score > bestScore) { best = { x: sx, y }; bestScore = score; }
      }
    }
  }
  return best;
}

/**
 * How fast the inlet fixture's valley falls, in half steps a tile.
 *
 * At the slack end of what generated maps produce, because a fixture that only
 * works on good ground tests the ground and not the boundary.
 */
const INLET_GRADE = 0.1;

/** Half steps the channel is cut below its floodplain. */
const INLET_CUT = 6;

/**
 * The level the map's edge is held at, above the channel bed.
 *
 * TWO HALF STEPS PROUD OF THE BRIM, so the boundary is being asked for more
 * than the channel can hold and the banks have to say no. Held exactly at the
 * brim the fixture would pass without the thing it exists to check.
 */
const INLET_STAGE = INLET_CUT + 2;

/** How far the valley wall stands above the floodplain. */
const INLET_BANK = 10;

/**
 * The inlet river, with something built OVER it.
 *
 * The first thing on this map that is not a heightfield. A deck is a second
 * surface over a cell with a gap under it — @see Grid.deck — and the reason
 * to want one is sitting in this fixture: the generator forbids a river to go
 * near the street, because with one surface per cell a crossing is a choice
 * between damming the river and washing out the road. A span is the third
 * answer.
 *
 * It is laid at the height of the valley WALL, which is where a road crossing
 * this valley would arrive from: a bridge is only a bridge if it meets the
 * land at either end.
 *
 * THE GROUND UNDER IT IS UNTOUCHED, deliberately and visibly. The river below
 * is the same river it would be with nothing over it — a test asserts exactly
 * that, tile for tile — because the deck is never told to the water solver.
 */
export function buildBridge(g: Grid, material: number) {
  buildInlet(g, material);
  const at = Math.round(g.w / 2);
  const level = Math.round((g.w - 1 - at) * INLET_GRADE) + INLET_BANK;
  for (let y = 0; y < g.h; y++) {
    // Only where it is actually spanning something. On the valley wall the
    // deck would sit AT the ground, which is a road and not a bridge.
    for (const x of [at, at + 1]) setDeck(g, x, y, PAVED, level);
  }
}

/** The paved material a fixture's deck is made of. @see Grid.deck */
const PAVED = 1;

/**
 * A ROAD OVER A RIVER: both halves of a bridge running at once.
 *
 * Everything the two storeys are for, in one scene you can watch. A road runs
 * east to west and a channel runs north to south; where they meet the road is
 * carried over on a deck. Both are fed, so at any moment there is water
 * running ALONG the road, over the span and off the far end, and water
 * running DOWN the channel, under the span and out of the map — and the two
 * never meet.
 *
 * It is the scene every fix to this took, because each failure shows up in it
 * plainly: water pouring off the road into the channel at the mouth of the
 * span (no abutment), water running off the sides as waterfalls instead of
 * standing (no parapet), the surface doubling in density where the road meets
 * the deck (ghosts drawn twice), or simply nothing crossing at all.
 *
 * Small on purpose — @see FIXTURE_SIZE — because all of that is a few tiles
 * across and a 64² map puts it under a thumbnail. THIRTY-TWO and not some
 * rounder-looking number: the device can only copy a layer back when a row is
 * a multiple of 256 bytes, so a map's width in COLUMNS has to be a multiple of
 * sixty-four, which is every sixteenth tile. At 24² the readback silently
 * stopped and the water froze on screen while the solver ran on perfectly
 * behind it. @see canCopyOut
 */
export function buildCrossing(g: Grid, material: number) {
  clear(g, material);
  const mid = Math.round(g.h / 2);
  const lane = { y0: mid - 1, y1: mid + 1 };            // the road, west to east
  const bed = { x0: Math.round(g.w / 2) - 1, x1: Math.round(g.w / 2) + 1 };

  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const onLane = y >= lane.y0 && y <= lane.y1;
      const inBed = x >= bed.x0 && x <= bed.x1;
      // The channel is cut everywhere; the lane is level with the country
      // either side of it, so the only thing standing proud is the verge.
      set(g, x, y, inBed ? CROSSING_BED : onLane ? 0 : CROSSING_VERGE);
    }
  }
  // The road, and the span that carries it over the water.
  for (let y = lane.y0; y <= lane.y1; y++) {
    for (let x = 0; x < g.w; x++) {
      if (x >= bed.x0 && x <= bed.x1) setDeck(g, x, y, PAVED, 0);
      else g.paved[idx(g, x, y)] = PAVED;
    }
  }
  edited(g);
  // FED FROM BOTH, so the two flows are running at the same time and can be
  // seen not to mix: rain on the road at its west end, and the river arriving
  // at the top of the channel.
  for (let y = lane.y0; y <= lane.y1; y++) tap(g, 1, y, SPRING * 4);
  for (let x = bed.x0; x <= bed.x1; x++) tap(g, x, 1, SPRING * 6);
}

/**
 * WATER GOING OFF A DECK: the crossing, with the road dammed at its far end and fed hard, so the water backs up
 * over the span, tops its parapets and falls into the channel. The scene a fall off a bridge is drawn and checked
 * on. @see buildCrossing, water-gpu's sidePart
 */
export function buildSpill(g: Grid, material: number) {
  buildCrossing(g, material);
  const mid = Math.round(g.h / 2);
  for (let y = mid - 1; y <= mid + 1; y++) {
    // (Dammed at BOTH ends: the map's edge is open, and the road would drain off it.)
    set(g, 2, y, CROSSING_VERGE);
    set(g, g.w - 4, y, CROSSING_VERGE);
    tap(g, 1, y, 0);
    tap(g, 5, y, SPRING * 3);
  }
  edited(g);
}

/** How far the channel is cut below the road that crosses it. */
const CROSSING_BED = -14;

/** The verge either side of the road, so the water on it stays on it. */
const CROSSING_VERGE = 4;

/**
 * Terraces, each a full step down from the last, with a spring at the top.
 *
 * Falls, and what they do to a ledge they land on. The treads are wide enough
 * that the water pools on each before it goes over the next, so every riser
 * has a body of water standing at its lip rather than a film racing past it.
 */
export function buildCascade(g: Grid, material: number) {
  clear(g, material);
  const mid = g.h / 2, halfWidth = Math.max(2, Math.round(g.h * 0.11));
  const tread = Math.max(3, Math.round(g.w / 9));
  for (let y = 0; y < g.h; y++) {
    const bank = Math.abs(y - mid) > halfWidth ? 14 : 0;
    for (let x = 0; x < g.w; x++) {
      const step = Math.floor((g.w - 1 - x) / tread);
      // A lip on the downhill side of each tread, so each one holds a pool.
      const lip = (g.w - 1 - x) % tread === 0 ? 1 : 0;
      set(g, x, y, step * 4 + lip + bank);
    }
  }
  for (let d = -1; d <= 1; d++) tap(g, 1, Math.round(mid) + d, SPRING);
}

/**
 * A basin fed from a shelf and drained through a notch in its rim.
 *
 * A body of water with an inflow and an outflow, which is a different thing
 * from a pour: the level finds itself and then stays, and the fall coming into
 * it never stops.
 */
/**
 * AN UNDERGROUND SEWER over ground that makes it work: from the far end,
 * across flat ground, under a hill too high to dig through (so a lift
 * station), across a valley (so a span), to an outfall into a pond — with a
 * node every so often and a branch off to one side. For the sewer layer's
 * looks and everything after. @see world/sewers/solve
 */
export function buildSewers(g: Grid, material: number) {
  clear(g, material);
  const row = Math.round(g.h / 2);
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      let h = 4;
      if (x >= 2 && x <= 8 && Math.abs(y - row) <= 4) h = -2;          // the pond
      else if (x >= 15 && x <= 18) h = 0;                                // the valley
      else if (x >= 25 && x <= 27) h = 11;                               // the hill
      set(g, x, y, h);
    }
  }
  pond(g, 1, 1, 0, 0, 10, g.h - 1);
  // The trunk, along the row from the outfall beside the pond to the far end.
  const lay = (x: number, y: number, bits: number) => { g.sewer[idx(g, x, y)] |= bits; };
  const far = g.w - 6;
  for (let x = 9; x <= far; x++) lay(x, row, (x > 9 ? 1 : 0) | (x < far ? 4 : 0));
  // A branch off it, toward the near side of the map.
  for (let y = row + 1; y <= row + 6; y++) lay(34, y, 2 | (y < row + 6 ? 8 : 0));
  lay(34, row, 8);
  g.sewerFit[idx(g, 9, row)] = 2;
  for (const x of [12, 22, 31, far]) g.sewerFit[idx(g, x, row)] = 1;
  g.sewerFit[idx(g, 34, row)] = 1;
  g.sewerFit[idx(g, 34, row + 6)] = 1;
  // A vibe office below the trunk, its slop port piped to the manhole at x 22 by a lateral.
  const office = structureDef("office-vibe");
  if (office) {
    const cmd = placeCommand(g, { ...office, placement: undefined }, 19, row + 2);
    if (cmd) commit(g, createHistory(), cmd);
    const s = [...g.structures.values()].find((b) => b.def === "office-vibe");
    const port = s && portsOf(g, s).find((p) => p.port.fluid === "slop");
    const route = port && routeMain(g, port, { x: 22, y: row }, () => false, true);
    const lat = route && planLateral(g, route, () => false);
    if (lat && !("refused" in lat)) layMain(g, lat.cells, true);
  }
  edited(g);
}

/** The gallery's levels, speeds (tiles a second) and mixes, in the order its columns and rows go. */
export const GALLERY = {
  fills: [0, 0.25, 0.5, 1], speeds: [0, 0.3, 1.6], slops: [0, 1, 0.4],
  /** Where its rows of runs along u start, and how they are spaced; how long a run is. */
  x0: 2, y0: 3, dx: 8, dy: 3, long: 6,
} as const;

/**
 * THE GLASS GALLERY: every state a window can be in, side by side. Short
 * mains, capped at both ends, each with its one window, and each window TOLD
 * what to show — no solver could be made to hold them all at once.
 *
 *  - nine rows of four, along u: across a row the pipe EMPTY, a QUARTER,
 *    HALF and FULL; down the rows STILL, SLOW and FAST, for WATER, then
 *    SLOP, then a MIX of the two;
 *  - to their right, three runs ALONG V: water, slop and a mix, half full
 *    and going;
 *  - below them a run CLIMBING a slope, half full and going;
 *  - and two that never rest: one FILLING and EMPTYING, the level's front
 *    running through it, and one the other way about.
 * @see render/glass-state, plans/pipe-network.md
 */
export function buildGlassGallery(g: Grid, material: number) {
  clear(g, material);
  const G = GALLERY, slopeY = G.y0 + 9 * G.dy + 2;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) set(g, x, y, y === slopeY && x >= G.x0 && x < G.x0 + G.long ? 4 + (x - G.x0) : 4);
  const told = new Map<number, (t: number) => GlassTold>();
  /** A main along a line of tiles, capped at both ends; what its window is told, on every tile of it. */
  const run = (cells: { x: number; y: number }[], say: (t: number) => GlassTold) => {
    if (!cells.every((c) => inBounds(g, c.x, c.y))) return;
    const plan = planMain(g, cells, () => false, false);
    if ("refused" in plan) return;
    layMain(g, plan.cells);
    for (const c of cells) told.set(idx(g, c.x, c.y), say);
  };
  const alongU = (x: number, y: number) => Array.from({ length: G.long }, (_, k) => ({ x: x + k, y }));
  const alongV = (x: number, y: number) => Array.from({ length: G.long }, (_, k) => ({ x, y: y + k }));
  // THE GRID: a mix a block of rows, a speed a row, a level a column.
  G.slops.forEach((slop, m) => G.speeds.forEach((speed, sp) => G.fills.forEach((fill, f) => {
    run(alongU(G.x0 + f * G.dx, G.y0 + (m * G.speeds.length + sp) * G.dy), () => ({ fill, tilt: 0, speed, slop }));
  })));
  // ALONG V, half full and going.
  G.slops.forEach((slop, k) => run(alongV(G.x0 + G.fills.length * G.dx + 2 + k * 3, G.y0), () => ({ fill: 0.5, tilt: 0, speed: 0.6, slop })));
  // CLIMBING.
  run(alongU(G.x0, slopeY), () => ({ fill: 0.5, tilt: 0, speed: 0.6, slop: 0 }));
  // FILLING AND EMPTYING: the level rising and falling, its front tilted the way it is going.
  const tide = (t: number, slop: number, turn: number): GlassTold => {
    const a = t * 0.5 + turn, rising = Math.cos(a);
    return { fill: 0.5 + 0.55 * Math.sin(a), tilt: -0.35 * rising, speed: 0.5 * rising, slop };
  };
  run(alongU(G.x0 + G.dx, slopeY), (t) => tide(t, 0, 0));
  run(alongU(G.x0 + 2 * G.dx, slopeY), (t) => tide(t, 1, Math.PI));
  const w = g.w, h = g.h;
  setGlassOverride((map, cell, t) => (map.w === w && map.h === h && map.main[cell] ? told.get(cell)?.(t) ?? null : null));
  edited(g);
}

/**
 * THE PIPE YARD: one of every piece a pipe is drawn with, on one map, to look
 * at them by. The `sewers` fixture's ground and trunk — an outfall's headwall
 * at the pond, a span on piers over the valley with a portal at its far bank,
 * a lift station up the hill, manholes, a connection dropping into one — and
 * with them: a storm drain's grate; and a WATER MAIN from a pump at the pond
 * to a Data Centre's inlet, on saddles along the ground, on frames where it
 * rides high over the valley, over a road on a frame that spans it, a
 * stretch of it widened (a reducer at either end), a stub teed off it and
 * capped, a bend or two, and the outlet's valve at the wall.
 * @see plans/pipe-network.md
 */
export function buildPipeYard(g: Grid, material: number) {
  buildSewers(g, material);
  const row = Math.round(g.h / 2);
  const wet = (x: number, y: number) => inBounds(g, x, y) && g.pool[idx(g, x, y)] > 0;
  // A grate on one of the trunk's manholes.
  if (inBounds(g, 31, row) && g.sewerFit[idx(g, 31, row)]) g.sewer[idx(g, 31, row)] |= SEWER_GRATE;
  // A road across the main's way, on the flat between the valley and the hill.
  for (let y = row - 16; y <= row - 5; y++) if (inBounds(g, 21, y)) g.paved[idx(g, 21, y)] = 1;
  // The Data Centre the main feeds, past the hill.
  const dc = structureDef("datacentre");
  const cmd = dc && inBounds(g, 40, row - 13) ? placeCommand(g, { ...dc, placement: undefined }, 38, row - 13) : null;
  if (cmd) commit(g, createHistory(), cmd);
  const built = [...g.structures.values()].find((b) => b.def === "datacentre");
  const inlet = built && portsOf(g, built).find((p) => p.port.fluid === "water");
  // THE MAIN, from the pond's bank: north a way, then east along one row to the inlet.
  const y0 = row - 10;
  const route = inlet && inBounds(g, 9, row - 3) ? [
    ...Array.from({ length: row - 3 - y0 + 1 }, (_, k) => ({ x: 9, y: row - 3 - k })),
    ...Array.from({ length: inlet.x - 9 }, (_, k) => ({ x: 10 + k, y: y0 })),
    ...Array.from({ length: Math.abs(inlet.y - y0) }, (_, k) => ({ x: inlet.x, y: y0 + Math.sign(inlet.y - y0) * (k + 1) })),
  ] : null;
  const plan = route && planMain(g, route, wet, true);
  if (plan && !("refused" in plan)) {
    layMain(g, plan.cells);
    // A stretch of it widened, on the flat before the valley.
    for (let x = 11; x <= 13; x++) g.main[idx(g, x, y0)] |= MAIN_BORE;
    // A stub teed off it and left capped, past the road.
    const stub = planMain(g, [0, 1, 2].map((k) => ({ x: 23, y: y0 - k })), wet, false);
    if (!("refused" in stub)) layMain(g, stub.cells);
  }
  edited(g);
}

/**
 * PORTS: every building with a port, in two rows on flat ground — the far
 * row with its ports open, the near row with a short main joined to each,
 * out from the port and capped. To look at outlets on. @see nozzle
 */
export const PORT_BUILDINGS = ["ai-node", "compute-spire", "gpu-farm", "office-vibe", "refinery", "datacentre", "lattice", "studio"] as const;
export function buildPorts(g: Grid, material: number) {
  clear(g, material);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) set(g, x, y, 4);
  let x = 3;
  for (const id of PORT_BUILDINGS) {
    const def = structureDef(id);
    if (!def) continue;
    for (const [row, joined] of [[4, false], [g.h - 16, true]] as const) {
      const cmd = placeCommand(g, { ...def, placement: undefined }, x, row);
      if (!cmd) continue;
      commit(g, createHistory(), cmd);
      if (!joined) continue;
      const s = [...g.structures.values()].find((b) => b.def === id && b.y === row);
      for (const p of s ? portsOf(g, s) : []) {
        // Out from the port, away from the building, three tiles.
        const [dx, dy] = NEIGHBOUR[p.port.face];
        const cells = [0, 1, 2, 3].map((k) => ({ x: p.x + dx * k, y: p.y + dy * k }));
        const plan = planMain(g, cells, () => false, false, p.port.fluid === "slop");
        if (!("refused" in plan)) layMain(g, plan.cells, p.port.fluid === "slop");
      }
    }
    x += def.footprint.w + 4;
  }
  edited(g);
}

export function buildLake(g: Grid, material: number) {
  clear(g, material);
  const cx = g.w / 2, cy = g.h / 2, r = Math.min(g.w, g.h) * 0.3;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const d = Math.hypot(x - cx, y - cy);
      // A shelf on the up-slope side, the basin in the middle, and a rim.
      const shelf = x < cx - r ? 12 : 0;
      set(g, x, y, d < r ? -6 : Math.max(2, shelf));
    }
  }
  // The notch: one tile of the rim cut down to the basin floor, so the lake
  // overflows there and runs off the map rather than rising for ever.
  for (let y = Math.round(cy) - 1; y <= Math.round(cy) + 1; y++) {
    for (let x = Math.round(cx + r) - 1; x < g.w; x++) set(g, x, y, -4);
  }
  // And it is a LAKE on the first frame, rather than a hole that becomes one
  // in half a minute. Filled to just under the notch, so the spring still has
  // somewhere to take it and the overflow is the thing you watch.
  pond(g, -5);
  for (let d = -1; d <= 1; d++) tap(g, 1, Math.round(cy) + d, SPRING);
}

/**
 * A river off a tall cliff into a pool that is already there.
 *
 * What a waterfall DOES to the water under it is the whole point of this one,
 * and it is the thing that could not be set up before {@link Grid.pool}: the
 * pool had to fill itself from the fall, so for the first half minute the fall
 * was landing on rock and by the time there was anything to plunge into the
 * interesting part had been and gone.
 *
 * A parapet round the plain keeps the pool where it is put, and the shelf is
 * cut with a channel so the river arrives as one fall rather than a curtain
 * along the whole cliff.
 */
export function buildPlunge(g: Grid, material: number) {
  clear(g, material);
  const mid = Math.round(g.h / 2), lip = Math.round(g.w * 0.45);
  const rim = g.w - 2;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const banked = Math.abs(y - mid) > 2 ? 24 : 0;
      const wall = y < 1 || y > g.h - 2 || x > rim ? 40 : 0;
      // A shelf sloping gently down to the lip, then nothing.
      set(g, x, y, x < lip ? 24 + Math.max(0, lip - 4 - x) + banked : Math.max(0, wall));
    }
  }
  // The pool it falls into, four half steps of it, held in by the parapet.
  pond(g, 4, 1, lip, 0, g.w - 1, g.h - 1);
  for (let d = -1; d <= 1; d++) tap(g, 2, mid + d, SPRING);
}

/**
 * ONE STRAIGHT CLIFF, WITH THE RIVER ALREADY OVER IT.
 *
 * The plainest waterfall that can exist, and it exists for looking at. The
 * others in here each bend the water some way to prove something — `plunge`
 * banks its channel, `cascade` steps it, `lake` makes it find a level — and
 * every one of those puts a corner or a slope in the one place you want
 * nothing: the lip. This is a straight edge across the map, square to it, so
 * anything you can see at the brink is the brink and not the shape of the
 * channel.
 *
 * AND IT IS ALREADY RUNNING. A fixture fed only by a spring is dry at the lip
 * for the first several seconds, so every look at a waterfall began by
 * watching a puddle spread — and worse, what you finally saw was a front
 * arriving, which is not what a waterfall looks like once it has settled. The
 * shelf is poured to a level ABOVE the lip, so it is going over on the first
 * frame; the springs behind it are only there to keep it going.
 *
 * There is a pool at the bottom for the same reason: a plunge into bare rock
 * for the first two seconds is a different thing from a plunge into water,
 * and the one worth looking at is the second.
 */
export function buildWaterfall(g: Grid, material: number) {
  clear(g, material);
  const lip = Math.round(g.w * 0.45);
  const TOP = 20, BANK = 34;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      // Banked at the north and south rims so the river stays on the map and
      // arrives at the cliff square to it, and walled at the back so the head
      // of water cannot simply run away behind the springs.
      const rim = y < 2 || y > g.h - 3 || x < 1;
      set(g, x, y, rim ? BANK : x < lip ? TOP : 0);
    }
  }
  // Standing water over the shelf, two half steps above the lip, so the first
  // frame already has a river going over. The bank is higher than the level,
  // so `pond` leaves it dry without being told where the channel is.
  pond(g, TOP + 2, 1, 0, 0, lip - 1, g.h - 1);
  // And something for it to land in.
  pond(g, 3, 1, lip, 0, g.w - 1, g.h - 1);
  // Kept running. Along the whole width, so the sheet is even across the lip
  // rather than a tongue in the middle with dry rock either side of it.
  for (let y = 3; y < g.h - 3; y++) tap(g, 1, y, SPRING);
}

/**
 * THE SMALLEST POSSIBLE WATERFALL, with far too much water going over it.
 *
 * A measuring rig rather than a scene. Everything else in here is a map you
 * can look at; this is five tiles square, so a single lip fills the screen and
 * every column of it can be printed in one line. When something at a brink is
 * wrong by a few pixels, that is the difference between reading it off a
 * screenshot and reading it off the numbers.
 *
 * DELIBERATELY DROWNED. A brink holding a third of a half step and a brink
 * holding ten behave differently, and only the deep one shows the faults that
 * scale with depth — the sheet's top folding over, the drawdown having
 * something to actually sag by. A trickle over an edge looks fine even when
 * the arithmetic under it is wrong, which is exactly how a fold that goes as
 * `depth` survived being looked at for a long time.
 *
 * So: two tiles of shelf, walled on three sides to hold a head of water, a
 * twenty-four half step drop, and a spring feeding it faster than the lip can
 * take. What goes over is a wave, not a film.
 */
export function buildBrink(g: Grid, material: number) {
  clear(g, material);
  const TOP = 24, WALL = 48, LIP = 2;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      // Walled at the back and along the far rim, so the head cannot escape
      // except over the lip, and the lip is square to the map.
      //
      // AND OPEN ALONG THE NEAR ONE, past the lip. A band is `x + y`, so the
      // near rim is the last thing drawn and a wall there stands in front of
      // the very thing this fixture exists to look at — on five tiles it is
      // not a frame round the picture, it IS the picture. It is kept where it
      // holds the shelf up (a rig with no head of water measures nothing) and
      // dropped over the floor, where all it was doing was hiding the fall and
      // the pool it lands in.
      const rim = y === g.h - 1;
      const held = x === 0 || y === 0 || (rim && x < LIP);
      set(g, x, y, held ? WALL : x < LIP ? TOP : 0);
    }
  }
  // Ten half steps standing on the shelf, which is a wave and not a film.
  pond(g, TOP + 10, 1, 1, 1, LIP - 1, g.h - 2);
  // And enough below to plunge into rather than onto.
  pond(g, 4, 1, LIP, 1, g.w - 1, g.h - 2);
  // Fed harder than the lip can pass, so it stays drowned.
  for (let y = 1; y < g.h - 1; y++) tap(g, 1, y, SPRING * 6);
}

/**
 * Blocks at every elevation, each with a spring on top, in a shallow flood.
 *
 * The render bed. Water on a raised tile has been wrong at one step and right
 * at ten, and wrong at ten and right at one, more than once — so here they all
 * are at once: one step, two, four and eight, each pouring off its own edges
 * into water that is already there.
 */
export function buildIslands(g: Grid, material: number) {
  clear(g, material);
  const heights = [2, 4, 8, 16];
  const size = Math.max(3, Math.round(Math.min(g.w, g.h) / 10));
  const gap = size * 2;
  let n = 0;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      const x0 = Math.round(g.w / 2 - gap + col * gap);
      const y0 = Math.round(g.h / 2 - gap + row * gap);
      const h = heights[n++];
      for (let y = y0; y < y0 + size; y++) {
        for (let x = x0; x < x0 + size; x++) set(g, x, y, h);
      }
      tap(g, x0 + (size >> 1), y0 + (size >> 1), SPRING);
    }
  }
  // A rim, so the flood they pour into stays on the map and finds a level.
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (x < 2 || y < 2 || x >= g.w - 2 || y >= g.h - 2) set(g, x, y, 20);
    }
  }
}

/**
 * EVERY SHAPE OF LAND THE GROUND HAS TO DRAW WELL, on one map: a lake whose north bank runs 1:1, 1:2 and 1:3 and
 * whose south is a beach; an island; a round hill, wooded on one side; cliffs of two, four and eight steps, the
 * tallest with a slanting front and a fall off it into the lake; and rolling ground with a level road through it
 * — in a cutting, then on an embankment — and a house on the hillside.
 */
export function buildTerrain(g: Grid, material: number) {
  clear(g, material);
  const DIRT = 2, SAND = 3, WOOD = 5, LEVEL = 2, LAND = 4;
  const mat = (x: number, y: number, m: number) => { if (inBounds(g, x, y)) g.terrain[idx(g, x, y)] = m; };
  const north = (x: number) => x < 10 ? 24 + (x - 2) : x < 22 ? 32 - Math.floor((x - 10) / 2) : x < 40 ? 26 + Math.floor((x - 22) / 3) : 32;
  const south = (x: number) => 42 + Math.round(2 * Math.sin(x / 5));
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    let h = LAND;
    const wet = x >= 2 && x <= 60 && y > north(x) && y < south(x);
    if (wet) {
      const edge = Math.min(y - north(x), south(x) - y, x - 1, 61 - x);
      h = edge <= 1 ? 0 : edge <= 2 ? -2 : -6;
    } else if (y >= south(x) && y < 48) {
      // THE BEACH: half a step a tile up from the water, sand for the first three.
      const up = y - south(x);
      h = Math.min(LAND + 2, LEVEL + 1 + Math.floor(up / 2));
      if (up < 3) mat(x, y, SAND);
    } else if (y >= 48) {
      // ROLLING GROUND, and the road level through it.
      h = 6 + Math.round(4 * Math.sin(x / 6) * Math.min(1, (y - 47) / 3));
    }
    // THE HILL.
    const d = Math.hypot(x - 12, y - 10);
    if (y < 22 && d < 9) { h = LAND + Math.round(10 * (1 - d / 9)); if (x > 12 && d > 2) mat(x, y, WOOD); }
    // THE CLIFFS: two steps, four, eight — the last cut aslant.
    if (y >= 6 && y <= 16) {
      if (x >= 30 && x <= 35) h = LAND + 4;
      if (x >= 38 && x <= 43) h = LAND + 8;
      if (x >= 46 && x <= 56 && y <= 16 - Math.max(0, x - 51)) h = LAND + 16;
    }
    // THE ISLAND.
    const di = Math.hypot(x - 48, y - 37);
    if (di < 4.5) { h = di < 3 ? 5 : 1; if (di >= 3) mat(x, y, SAND); }
    set(g, x, y, h);
  }
  for (let y = 18; y <= 22; y++) for (let x = 26; x <= 30; x++) mat(x, y, DIRT);
  // The fall: a channel across the tall cliff, and down the land to the lake.
  for (let y = 7; y <= 16; y++) set(g, 49, y, LAND + 14);
  for (let y = 17; y <= north(49); y++) set(g, 49, y, LEVEL);
  tap(g, 49, 7, SPRING);
  // And out again over a notch in the east rim, at the lake's level.
  for (let x = 61; x < g.w; x++) set(g, x, 36, LEVEL);
  pond(g, LEVEL, 1, 2, 20, 60, 46);
  for (let x = 0; x < g.w; x++) { set(g, x, 52, 6); pave(g, x, 52); }
  const history = createHistory();
  const house = structureDef("kit:intern.t0");
  for (const x of [8, 20, 30]) { const cmd = house && placeCommand(g, house, x, 54); if (cmd) commit(g, history, cmd); }
  edited(g);
}

/**
 * GROUND AS A HAND LEAVES IT: tiles raised and lowered one at a time and in clumps, by a little and by a lot, with
 * no thought for their neighbours — lone spikes, pits, a ridge a tile wide, plateaus with ragged edges — a pond in
 * the middle of it and a road across. What a way of drawing the ground has to survive.
 */
export function buildRough(g: Grid, material: number) {
  clear(g, material);
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) set(g, x, y, 4);
  // Clumps, raised and sunk; then single tiles on top of them.
  for (let k = 0; k < 40; k++) {
    const cx = Math.floor(rnd() * g.w), cy = Math.floor(rnd() * g.h), r = 1 + Math.floor(rnd() * 4), dz = Math.round((rnd() - 0.4) * 14);
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (inBounds(g, x, y) && rnd() < 0.8) set(g, x, y, Math.max(-6, Math.min(24, g.height[idx(g, x, y)] + dz)));
    }
  }
  for (let k = 0; k < 160; k++) {
    const x = Math.floor(rnd() * g.w), y = Math.floor(rnd() * g.h);
    set(g, x, y, Math.max(-6, Math.min(26, g.height[idx(g, x, y)] + Math.round((rnd() - 0.5) * 10))));
  }
  // A ridge a tile wide, and a trench.
  for (let x = 6; x < 20; x++) { set(g, x, 8, 14); set(g, x, 12, -4); }
  // A pond, filled to a level; and a road across the lot, at one height.
  for (let y = 26; y < 36; y++) for (let x = 26; x < 38; x++) set(g, x, y, Math.hypot(x - 32, y - 31) < 4.5 ? -2 : g.height[idx(g, x, y)]);
  pond(g, 3, 1, 26, 26, 38, 36);
  for (let x = 0; x < g.w; x++) { set(g, x, 40, 6); pave(g, x, 40); }
  edited(g);
}

/**
 * WHAT GROWS AND WHAT THE PLAYER DOES TO IT, on one map: a road
 * across rolling grass; two farms with their fields, one each side of it; a hedge along a field's edge, a row of
 * trees along the road, beds of flowers; a young wood just planted and a grown one with a strip felled to stumps; a
 * pond with reeds; and open grass to plant on and farm. Played, a company with money for all of it.
 * @see vegetation/tend
 */
export function buildFarms(g: Grid, material: number) {
  clear(g, material);
  // (The palette a map starts with: the fields read from it. @see INITIAL_TERRAIN_PALETTE)
  const palette = [null, ...TERRAIN_NAMES];
  const WOOD2 = 5, WOOD3 = 6, ROAD = 24;
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    const out: { x: number; y: number }[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inBounds(g, x, y)) out.push({ x, y });
    return out;
  };
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    // Rolling, gently; level by the road.
    const roll = Math.round(2 * Math.sin(x / 7) * Math.cos(y / 9) + Math.sin((x + y) / 11));
    set(g, x, y, 4 + Math.round(roll * Math.min(1, Math.abs(y - ROAD) / 4)));
  }
  // THE WOOD, north-east, thinner at its rim.
  for (const c of box(36, 3, 46, 16)) g.terrain[idx(g, c.x, c.y)] = c.x === 36 || c.y === 16 || c.x === 46 ? WOOD2 : WOOD3;
  // THE POND, south-west, filled; reeds take its shore.
  for (const c of box(3, 33, 15, 44)) if (Math.hypot(c.x - 9, c.y - 38.5) < 5) set(g, c.x, c.y, 1);
  pond(g, 3, 1, 3, 33, 15, 44);
  for (let x = 0; x < g.w; x++) { set(g, x, ROAD, 4); pave(g, x, ROAD); }
  // TWO FARMS, a side of the road each.
  const history = createHistory(), def = structureDef(FARM);
  const farms = [{ x: 10, y: 18 }, { x: 30, y: 28 }].flatMap((at) => {
    const cmd = def && placeCommand(g, def, at.x, at.y);
    if (!cmd) return [];
    commit(g, history, cmd);
    return cmd.structures?.added ?? [];
  });
  // THE AGRITECH LAB, by the road: played, the fixture has farms open to buy. @see featureGateOpen
  const lab = structureDef("agritech");
  const at = lab && placeCommand(g, { ...lab, placement: undefined }, 40, ROAD + 1);
  if (at) commit(g, history, at);
  vegAll(g, palette);
  for (const f of farms) claimFields(g, palette, f);
  // What has been felled, planted and grown.
  fell(g, palette, box(36, 4, 37, 12));
  plant(g, palette, box(6, 14, 17, 14), "hedge");
  plant(g, palette, box(18, ROAD - 1, 30, ROAD - 1), "row");
  plant(g, palette, box(17, 19, 18, 21), "bed");
  plant(g, palette, box(19, 6, 25, 11), "woods");
  // (The wood planted a few months ago; the hedge and the row grown.)
  for (const c of box(19, 6, 25, 11)) g.veg.age[vegAt(g, palette, c.x, c.y)] = 70;
  for (const c of [...box(6, 14, 17, 14), ...box(18, ROAD - 1, 30, ROAD - 1)]) g.veg.age[vegAt(g, palette, c.x, c.y)] = MATURE;
  edited(g);
}

/**
 * THE FARMS AT WORK: the farms' map (@see buildFarms) with a third farm and a café on the road, the farm's silo
 * full of oat milk so its vans set off at once, and — played — Drone Farming bought, so the drones fly. With the
 * year held at a harvest (`?year=0.43` summer's, `0.69` autumn's, `0.94` winter's) they sweep it; at `?year=0.08`
 * they spray. @see farmDronesAt, stepDairy
 */
export function buildHarvest(g: Grid, material: number) {
  buildFarms(g, material);
  const palette = [null, ...TERRAIN_NAMES], history = createHistory(), ROAD = 24;
  const place = (id: string, x: number, y: number) => {
    const d = structureDef(id), cmd = d && placeCommand(g, { ...d, placement: undefined }, x, y);
    if (!cmd) return null;
    commit(g, history, cmd);
    return cmd.structures?.added?.[0] ?? null;
  };
  const farm = place(FARM, 30, ROAD - 2);
  place("cafe", 16, ROAD + 1);
  place("cafe", 35, ROAD - 1);
  // (Its milk on this map: kept when the map is loaded. @see dairyOn)
  if (farm) { claimFields(g, palette, farm); dairyOn(g); harvestMilk(dairy, farm.id, 30); }
  edited(g);
}

/**
 * A FLOOD WAITING TO HAPPEN: the inlet's river (@see buildInlet), a row of homes on its floodplain that its flood
 * line takes in, and the Climate Lab up on the valley side — so, played, flood walls are for sale, the line is drawn
 * with one in hand, and what a row of them keeps dry can be seen. (`window.__eventNow = "river-flood"` brings one.)
 * @see floodReach
 */
export function buildFlood(g: Grid, material: number) {
  buildInlet(g, material);
  const history = createHistory();
  const reach = floodReach(g);
  const lot = structureDef("kit:intern.t0");
  let homes = 0;
  for (let x = 6; x < g.w - 4 && homes < 6; x += 6) {
    for (let y = 1; y < g.h - 1; y++) {
      const i = idx(g, x, y);
      if (reach.river[i] || reach.depth[i] <= FLOODED + 0.5) continue;
      const cmd = lot && placeCommand(g, { ...lot, placement: undefined }, x, y);
      if (cmd) { commit(g, history, cmd); homes++; break; }
    }
  }
  // THE CLIMATE LAB, on dry ground above the homes.
  const labDef = structureDef("climatelab");
  for (let y = 1; labDef && y < g.h / 2; y++) {
    const ok = [0, 1].every((dy) => [0, 1].every((dx) => reach.depth[idx(g, 4 + dx, y + dy)] <= 0 && !reach.river[idx(g, 4 + dx, y + dy)]));
    const cmd = ok ? placeCommand(g, { ...labDef, placement: undefined }, 4, y) : null;
    if (cmd) { commit(g, history, cmd); break; }
  }
}

/**
 * A WILDFIRE WAITING TO HAPPEN: the farms' map (@see buildFarms) with its grown wood dry and sick, so a wildfire
 * can come to it (in development `window.__eventNow = "wildfire"` brings one now), and a third farm built hard
 * against the wood's edge for it to burn out. @see vegetation/wildfire, vegetation/stress
 */
export function buildWildfire(g: Grid, material: number) {
  buildFarms(g, material);
  for (let y = 3; y <= 16; y++) for (let x = 36; x <= 46; x++) g.veg.health[idx(g, x, y)] = 40;
  const def = structureDef(FARM), cmd = def && placeCommand(g, def, 34, 13);
  if (cmd) commit(g, createHistory(), cmd);
  edited(g);
}

/**
 * WHAT LIES ON THE GROUND: the farms' map (@see buildFarms) with a crag in the south-east, boulders under its face;
 * a meadow of rough tufts beside it; the verges along the road worn by its traffic and a path trodden across the
 * grass to the pond. The wood drops its leaves in the autumn (`&year=6.65`), the blossom its petals in the spring
 * (`&year=6.1`; the cherry and apple of a valley). @see render/forest scatterOn, vegetation/wear, render/falling
 */
export function buildGround(g: Grid, material: number) {
  buildFarms(g, material);
  const palette = [null, ...TERRAIN_NAMES], ROAD = 24, V = g.veg;
  // THE CRAG: a block stood up out of the fields, its face sheer.
  for (let y = 36; y <= 46; y++) for (let x = 32; x <= 46; x++) if (Math.hypot(x - 40, y - 42) < 7.5) set(g, x, y, g.height[idx(g, x, y)] + 6);
  // THE MEADOW beside it.
  for (let y = 30; y <= 35; y++) for (let x = 22; x <= 30; x++) { const i = vegAt(g, palette, x, y); if (V.cover[i] === COVER.grass) V.cover[i] = COVER.meadow; }
  // THE VERGES worn along the road; the row's side kept.
  for (let x = 0; x < g.w; x++) {
    for (const y of [ROAD - 1, ROAD + 1]) { const i = vegAt(g, palette, x, y); if (V.cover[i] === COVER.grass) V.wear[i] = 120 + ((x * 37) % 50); }
  }
  // A PATH trodden from the road to the pond, a cell to the next by their sides.
  const tread = (x: number, y: number) => { const i = vegAt(g, palette, x, y); if (V.cover[i] === COVER.grass) V.wear[i] = 255; };
  for (let k = 0, y = ROAD + 1; k <= 10; k++) {
    const x = 20 - k, to = ROAD + 2 + Math.round(k * 0.6);
    tread(x, y);
    while (y < to) tread(x, ++y);
  }
  edited(g);
}

/**
 * Fixtures that want a map of their own size, rather than the one on screen.
 *
 * A rig is a size as much as it is a shape: `brink` is five tiles because five
 * tiles is what fits in one printed line of numbers, and building it into a
 * sixty-four square map would bury the thing it exists to show.
 */
export const FIXTURE_SIZE: Partial<Record<FixtureId, number>> = { cranes: 48, brink: 5, crossing: 32, spill: 32, projects: 96, shops: 32, bigtown: 128, sewers: 48, pipeyard: 48, glass: 48, streets: 48, traffic: 48, hills: 48, junctions: 96, demolition: 48, terrain: 64, rough: 48, farms: 48, wildfire: 48, ground: 48, waterfront: 48, flood: 48, harvest: 48, showcase: 32, lineworks: 40 };

/**
 * Every fixture id, so `?fixture=` can be checked against something real.
 *
 * Written out rather than derived, because `FixtureId` is a type and types are
 * gone by the time a query string turns up. The test holds the two together.
 */
export const FIXTURE_IDS: readonly FixtureId[] = [
  "flat", "ziggurat", "occluder", "rampFan", "roadShapes", "avenue", "plaza",
  "splitTrap", "river", "inlet", "harbour", "bridge", "crossing", "spill", "cascade", "lake", "islands",
  "plunge", "waterfall", "brink",
  "firstRoad", "projects", "shops", "singularity", "bigtown", "ascension", "sewers", "ports", "pipeyard", "glass", "streets", "traffic", "cranes", "shoal", "hills", "junctions", "demolition", "terrain", "rough", "farms", "wildfire", "ground", "waterfront", "flood", "harvest", "showcase", "lineworks",
];

export function applyFixture(g: Grid, id: FixtureId, material: number) {
  // Only the glass gallery says what its windows show. @see buildGlassGallery
  setGlassOverride(null);
  // Streets at their own levels only on the fixture that pins them. @see buildStreets
  pinBeauty(null);
  const cx = Math.floor(g.w / 2), cy = Math.floor(g.h / 2);
  switch (id) {
    case "flat": clear(g, material); recomputeHeightRange(g); return;
    case "ziggurat": buildZiggurat(g, material, cx, cy); return;
    case "occluder": buildOccluder(g, material, cx, cy); return;
    case "rampFan": buildRampFan(g, material, cx, cy); return;
    case "roadShapes": buildRoadShapes(g, material, cx, cy); return;
    case "avenue": buildAvenue(g, material, cx, cy); return;
    case "firstRoad": buildFirstRoad(g, material, cx, cy); return;
    case "plaza": buildPlaza(g, material, cx, cy); return;
    case "splitTrap": buildSplitTrap(g, material, cx, cy); return;
    case "river": buildRiver(g, material); recomputeHeightRange(g); return;
    case "inlet": buildInlet(g, material); recomputeHeightRange(g); return;
    case "harbour": buildHarbour(g, material); recomputeHeightRange(g); return;
    case "shoal": buildHarbour(g, material, true); recomputeHeightRange(g); return;
    case "cranes": buildCranes(g, material); recomputeHeightRange(g); return;
    case "bridge": buildBridge(g, material); recomputeHeightRange(g); return;
    case "crossing": buildCrossing(g, material); recomputeHeightRange(g); return;
    case "spill": buildSpill(g, material); recomputeHeightRange(g); return;
    case "cascade": buildCascade(g, material); recomputeHeightRange(g); return;
    case "lake": buildLake(g, material); recomputeHeightRange(g); return;
    case "islands": buildIslands(g, material); recomputeHeightRange(g); return;
    case "plunge": buildPlunge(g, material); recomputeHeightRange(g); return;
    case "waterfall": buildWaterfall(g, material); recomputeHeightRange(g); return;
    case "brink": buildBrink(g, material); recomputeHeightRange(g); return;
    case "projects": buildProjects(g, material); recomputeHeightRange(g); return;
    case "shops": buildShops(g, material, cx, cy); recomputeHeightRange(g); return;
    case "streets": buildStreets(g, material); recomputeHeightRange(g); return;
    case "singularity": buildSingularity(g, material, cx, cy); recomputeHeightRange(g); return;
    // The same town, its company at the end of book 1. @see seedAscension
    case "ascension": buildSingularity(g, material, cx, cy); recomputeHeightRange(g); return;
    case "bigtown": buildBigTown(g, material); recomputeHeightRange(g); return;
    case "sewers": buildSewers(g, material); recomputeHeightRange(g); return;
    case "ports": buildPorts(g, material); recomputeHeightRange(g); return;
    case "pipeyard": buildPipeYard(g, material); recomputeHeightRange(g); return;
    case "glass": buildGlassGallery(g, material); recomputeHeightRange(g); return;
    case "traffic": buildTraffic(g, material); recomputeHeightRange(g); return;
    case "hills": buildHills(g, material); recomputeHeightRange(g); return;
    case "junctions": buildJunctions(g, material); recomputeHeightRange(g); return;
    case "demolition": buildDemolition(g, material); recomputeHeightRange(g); return;
    case "terrain": buildTerrain(g, material); recomputeHeightRange(g); return;
    case "rough": buildRough(g, material); recomputeHeightRange(g); return;
    case "farms": buildFarms(g, material); recomputeHeightRange(g); return;
    case "flood": buildFlood(g, material); recomputeHeightRange(g); return;
    case "harvest": buildHarvest(g, material); recomputeHeightRange(g); return;
    case "lineworks": buildLineWorks(g, material); recomputeHeightRange(g); return;
    case "wildfire": buildWildfire(g, material); recomputeHeightRange(g); return;
    case "ground": buildGround(g, material); recomputeHeightRange(g); return;
    case "waterfront": buildWaterfront(g, material); recomputeHeightRange(g); return;
    case "showcase": buildShowcase(g, material, showcaseId()); recomputeHeightRange(g); return;
  }
}

/**
 * How far through its work each site in the `projects` gallery stands, left
 * to right. The last is FINISHED — no build record at all.
 */
export const GALLERY_STAGES = [0.012, 0.03, 0.065, 0.1, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 1] as const;

/**
 * EVERY BUILDING A PROJECT DRAWS, AT EVERY STAGE OF GOING UP: a row per
 * project, a column per stage, each with a house against its back corner and
 * one in front, and everything sold finished — offices, services, the lab,
 * the flood wall, the derelict — in a block of its own.
 *
 * A site on the real map is wherever its crew happens to have got, and looking
 * at one stage means waiting for it. Here every stage stands still: no road,
 * so no crew is ever called and the work never moves; every load already
 * delivered, so nothing is ever bought. @see stepWorks
 */
export function buildProjects(g: Grid, material: number) {
  clear(g, material);
  const history = createHistory();
  const put = (def: StructureDef, x: number, y: number, p: number) => {
    // WITHOUT ITS SITING RULES: the harbour office wants a river, and this is
    // a gallery of how buildings look, not of where they may go.
    const cmd = placeCommand(g, { ...def, placement: undefined }, x, y);
    if (!cmd) return;
    commit(g, history, cmd);
    const s = cmd.structures?.added[0];
    const live = s && g.structures.get(s.id);
    // A house full, so it is drawn as one rather than as an empty lot.
    if (live && p >= 1) delete live.residents;
    if (!live || p >= 1) return;
    live.build = {
      done: p * 100, need: 100, delivered: 8, deliveries: 8, cost: 0, priority: 2,
      // NOW, or the time-away catch-up works every site to the end on load.
      updatedAt: Date.now(),
    };
  };
  const GAP = 2;
  let y = 2;
  // A HOUSE BESIDE EACH, against its back corner and in front of it: a
  // building is drawn among the town's, and where the two meet is where the
  // drawing goes wrong if it does. @see makePen
  const house = structureDef("kit:intern.t2") ?? structureDef("kit:intern.t1");
  for (const def of PROJECT_BUILDINGS) {
    let x = 2;
    for (const p of GALLERY_STAGES) {
      put(def, x, y, p);
      if (house) {
        put(house, x + def.footprint.w, y, 1);
        put(house, x + def.footprint.w - 1, y + def.footprint.h, 1);
      }
      x += 4 + GAP;
    }
    y += def.footprint.h + GAP;
  }
  // AND WHAT IS SOLD FINISHED, in a block to the right.
  const rest = [...OFFICES, ...SERVICES, LAB, LEVEE, DERELICT, RACK];
  let rx = 2 + GALLERY_STAGES.length * (4 + GAP) + 2, ry = 2;
  for (const def of rest) {
    put(def, rx, ry, 1);
    rx += def.footprint.w + GAP;
    if (rx > g.w - 6) { rx = 2 + GALLERY_STAGES.length * (4 + GAP) + 2; ry += 4 + GAP; }
  }
}

/** How the showcase fits out each size of port, a fitting a berth. */
const SHOWCASE_FIT: Record<string, string[]> = { "seaport-2": ["crane", "trade"], "seaport-3": ["gantry", "gantry", "crane"] };

/** How far through its work the showcase's site is, from `&build=`; null for finished. */
const showcaseBuild = () => {
  const v = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("build");
  return v === null ? null : Math.min(0.999, Math.max(0, Number(v) || 0));
};

/** The building `?show=` names, for the showcase. */
const showcaseId = () => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get("show"));

/**
 * ONE BUILDING, FINISHED, ALONE (`?fixture=showcase&show=<def id>`): in the middle of a small flat map, a port on a
 * river's bank with the water toward the camera, a farm with its fields. For its picture in the wiki. @see dev/shoot-wiki.ts
 */
export function buildShowcase(g: Grid, material: number, id: string | null) {
  clear(g, material);
  const def = id ? structureDef(id) : undefined;
  const port = !!def?.port;
  const x = Math.floor((g.w - (def?.footprint.w ?? 0)) / 2), y = Math.floor((g.h - (def?.footprint.h ?? 0)) / 2);
  if (port && def) {
    const wet = (yy: number) => yy >= y + def.footprint.h;
    for (let xx = 0; xx < g.w; xx++) {
      for (let yy = 0; yy < g.h; yy++) set(g, xx, yy, wet(yy) ? -HARBOUR_CUT : 0);
      pond(g, -HARBOUR_FREEBOARD, 1, xx, y + def.footprint.h, xx, g.h - 1);
    }
    for (let yy = y + def.footprint.h; yy < g.h; yy++) setInflow(g, 0, yy, HARBOUR_CUT - HARBOUR_FREEBOARD);
  }
  if (!def) return;
  const cmd = placeCommand(g, port ? def : { ...def, placement: undefined }, x, y);
  if (!cmd) return;
  commit(g, createHistory(), cmd);
  const added = cmd.structures?.added[0];
  const live = added && g.structures.get(added.id);
  if (live) delete live.residents;
  // A PORT FITTED OUT, as the crane gallery fits them: a bare one has a trading quay at every berth. @see buildCranes
  if (live && SHOWCASE_FIT[def.id]) live.fit = SHOWCASE_FIT[def.id];
  // `&build=<0–1>`: a site that far through its work instead, every load delivered and no road, so it stands still
  // till moved on by hand (its `build.done`). @see buildProjects
  const p = showcaseBuild();
  if (live && p !== null) live.build = { done: p * 100, need: 100, delivered: 8, deliveries: 8, cost: 0, priority: 2, updatedAt: Date.now() };
  if (def.id === FARM) {
    const palette = [null, ...TERRAIN_NAMES];
    vegAll(g, palette);
    for (const f of cmd.structures?.added ?? []) claimFields(g, palette, f);
  }
}

/**
 * LINES BEING LAID, to watch (`?fixture=lineworks`, played): a garage and its yard on a road, a road down from it,
 * and three lines ordered from the start — a WATER MAIN straight along the road, a SEWER TRUNK beside the road down,
 * and a DRAIN round a corner — each with its crews to come from the yard. Small, so it runs at full rate. @see lines/jobs
 */
export function buildLineWorks(g: Grid, material: number) {
  clear(g, material);
  g.lineJobs = [];
  for (let x = 1; x < g.w - 1; x++) g.paved[idx(g, x, 11)] = 1;
  for (let y = 12; y < g.h - 2; y++) g.paved[idx(g, 20, y)] = 1;
  const garage = structureDef("garage");
  const cmd = garage && placeCommand(g, { ...garage, placement: undefined }, 4, 8);
  if (cmd) commit(g, createHistory(), cmd);
  type Cell = { x: number; y: number };
  const order = (kind: LineKind, tool: string, a: Cell, b: Cell, cells: Cell[]) => {
    // (Dated ahead: none of it is caught up on as time away while the map loads — it is ordered as the game starts.)
    const j = newLine(g.nextLineJob++, kind, cells, { tool, brush: "line", anchor: a, head: b, ...(kind === "drain" ? { sewer: true } : {}) }, 1000, Date.now() + 3600_000);
    if (kind === "sewer") j.marks = [0, cells.length - 1];
    g.lineJobs.push(j);
  };
  const run = (a: Cell, b: Cell): Cell[] => {
    const out: Cell[] = [];
    for (let x = a.x; x !== b.x; x += Math.sign(b.x - a.x)) out.push({ x, y: a.y });
    for (let y = a.y; ; y += Math.sign(b.y - a.y) || 1) { out.push({ x: b.x, y }); if (y === b.y) break; }
    return out;
  };
  order("main", "pipe", { x: 6, y: 13 }, { x: 18, y: 13 }, run({ x: 6, y: 13 }, { x: 18, y: 13 }));
  order("sewer", "sewer", { x: 22, y: 14 }, { x: 22, y: 30 }, run({ x: 22, y: 14 }, { x: 22, y: 30 }));
  order("drain", "pipe", { x: 6, y: 18 }, { x: 14, y: 26 }, run({ x: 6, y: 18 }, { x: 14, y: 26 }));
}

/**
 * EVERY BUILDING, BEING PULLED DOWN, to look at (`?world=1&fixture=demolition`): one of each — the landmarks' every
 * tier, an office, a service, the lab, houses of a few sizes — in rows, each with a demolition of its own that
 * starts a few seconds after the one before it and, when it is done, STARTS AGAIN: nothing is taken off the map
 * (`RazeJob.loop`). No roads and no yard: each digger and its lorry are simply there.
 */
export function buildDemolition(g: Grid, material: number) {
  clear(g, material);
  g.razeJobs = [];
  const history = createHistory();
  const houses = ["kit:intern.t1", "kit:intern.t2", "kit:intern.t3"].map((id) => structureDef(id)).filter((d): d is StructureDef => !!d);
  const all = [...PROJECT_BUILDINGS, ...OFFICES.slice(0, 2), ...SERVICES.slice(0, 2), LAB, ...houses];
  let x = 3, y = 3, row = 0, k = 0;
  for (const def of all) {
    if (x + def.footprint.w > g.w - 3) { x = 3; y += row + 3; row = 0; }
    if (y + def.footprint.h > g.h - 3) break;
    const cmd = placeCommand(g, { ...def, placement: undefined }, x, y);
    const s = cmd?.structures?.added[0];
    if (cmd && s) {
      commit(g, history, cmd);
      const live = g.structures.get(s.id);
      if (live) {
        delete live.residents;
        // (Long enough to watch, whatever its size; each a little after the last.)
        g.razeJobs.push({ id: g.nextLineJob++, structure: live.id, x: live.x, y: live.y, t: -1.5 - k * 2.5, need: 16 + Math.min(14, live.w * live.h), at: Date.now(), loop: true });
        k++;
      }
    }
    x += def.footprint.w + 3; row = Math.max(row, def.footprint.h);
  }
}

/**
 * EVERY SERVICE THE TOWN OPENS, open, to look at: a street with a house a
 * shop on the north side — its front on the street — and one a shop on the
 * south, its street behind it; the buildings of their own across the road.
 */
export function buildShops(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  const history = createHistory();
  const put = (id: string, x: number, y: number, shop?: string) => {
    const def = structureDef(id);
    if (!def) return;
    const cmd = placeCommand(g, { ...def, placement: undefined }, x, y);
    if (!cmd) return;
    commit(g, history, cmd);
    const live = cmd.structures?.added[0] && g.structures.get(cmd.structures.added[0].id);
    if (!live) return;
    delete live.residents;
    if (shop) live.shop = shop;
  };
  const shops = SERVICE_DEFS.filter((d) => d.shop).map((d) => d.id);
  const big = SERVICE_DEFS.filter((d) => !d.shop).map((d) => d.id);
  const kinds = ["intern", "vibe_coder", "10x_dev"];
  const x0 = Math.max(1, cx - shops.length);
  for (let x = x0; x <= x0 + 2 * shops.length + 1; x++) g.paved[idx(g, x, cy)] = 1;
  shops.forEach((sv, k) => put(`kit:${kinds[k % 3]}.t${1 + (k % 2)}`, x0 + 1 + 2 * k, cy - 1, sv));
  shops.forEach((sv, k) => put(`kit:${kinds[(k + 1) % 3]}.t1`, x0 + 1 + 2 * k, cy + 1, sv));
  // Across a second street, the buildings of their own.
  const y2 = cy + 5;
  const end = x0 + 1 + big.reduce((n, id) => n + (structureDef(id)?.footprint.w ?? 1) + 1, 0);
  for (let x = x0; x <= Math.min(g.w - 1, end); x++) g.paved[idx(g, x, y2)] = 1;
  let x = x0 + 1;
  for (const id of big) { put(id, x, y2 - (structureDef(id)?.footprint.h ?? 1)); x += (structureDef(id)?.footprint.w ?? 1) + 1; }
  // The two streets joined at one end, so what is on one serves the other.
  for (let y = cy; y <= y2; y++) g.paved[idx(g, x0, y)] = 1;
  // EVERYTHING UNLOCKED, so its streets are as fine as what is on them makes them. @see liveBeauty
  startLadder(g, SERVICE_DEFS.map((d) => d.id));
  edited(g);
}

/**
 * THE STREETS MADE FINE, every level side by side: three streets, houses on
 * both sides, at levels one, two and three from the north — trees and bins;
 * lamps, benches, brick and crossings; tables, bunting and murals. Every shop
 * along each, on the north side its front on the street, on the south its
 * street behind it, and down the east road on the faces that look east; the
 * buildings of their own along a fourth street. @see pinBeauty, street-props
 *
 * Its trees through the year (`&year=6.1`, `6.66`); in the winter (`&year=6.9`) snow on the roofs and the roads,
 * slush where the traffic goes. @see planted, snow-cover, paved snowPaved
 */
export function buildStreets(g: Grid, material: number) {
  clear(g, material);
  const history = createHistory();
  const put = (id: string, x: number, y: number, shop?: string) => {
    const def = structureDef(id);
    if (!def) return;
    const cmd = placeCommand(g, { ...def, placement: undefined }, x, y);
    if (!cmd) return;
    commit(g, history, cmd);
    const live = cmd.structures?.added[0] && g.structures.get(cmd.structures.added[0].id);
    if (!live) return;
    delete live.residents;
    if (shop) live.shop = shop;
  };
  const shops = SERVICE_DEFS.filter((d) => d.shop).map((d) => d.id);
  const big = SERVICE_DEFS.filter((d) => !d.shop).map((d) => d.id);
  const kinds = ["intern", "vibe_coder", "10x_dev"];
  const X0 = 3, X1 = g.w - 4, rows = [7, 17, 27], Y3 = g.h - 6;
  for (const y of [...rows, Y3]) for (let x = X0; x <= X1; x++) g.paved[idx(g, x, y)] = 1;
  for (const x of [X0, X1]) for (let y = rows[0]; y <= Y3; y++) g.paved[idx(g, x, y)] = 1;
  let n = 0;
  rows.forEach((y, r) => {
    // A house every other tile each side, out of step, so the pavements show between them; a shop in every other.
    for (let x = X0 + 2, k = 0; x < X1 - 1; x += 2, k++) {
      put(`kit:${kinds[(k + r) % 3]}.t${1 + ((k * 7 + r) % 3 === 0 ? 1 : 0)}`, x, y - 1, k % 2 === 0 ? shops[n++ % shops.length] : undefined);
      put(`kit:${kinds[(k + r + 1) % 3]}.t1`, x + 1, y + 1, k % 2 === 1 ? shops[(n + 4) % shops.length] : undefined);
    }
  });
  // Down the east road, houses facing it on their darker side.
  for (let y = rows[0] + 2; y < Y3 - 1; y++) {
    if (rows.includes(y - 1) || rows.includes(y) || rows.includes(y + 1)) continue;
    put(`kit:${kinds[y % 3]}.t1`, X1 - 1, y, y % 2 ? shops[y % shops.length] : undefined);
  }
  let x = X0 + 2;
  for (const id of big) { put(id, x, Y3 - (structureDef(id)?.footprint.h ?? 1)); x += (structureDef(id)?.footprint.w ?? 1) + 1; }
  startLadder(g, SERVICE_DEFS.map((d) => d.id));
  // Each street at its row's level; the roads joining them, and the fourth, at the finest.
  pinBeauty((_x, y) => (y === rows[0] ? 1 : y === rows[1] ? 2 : 3));
  edited(g);
}

/**
 * A WATERFRONT, to look at the night on: a still dock basin with towers and houses along its two far quays, a
 * promenade behind them at the finest level — so its kerbs have lamp posts — and smaller houses across the road.
 * The buildings stand on the banks AWAY from the eye, so their lit windows lie on the water in front of them.
 * Opened with play rules on and held at midnight, the windows come and go by their own hours, the lamp posts
 * light the promenade, and the basin gives all of it back. @see render/gi, render/lit-windows
 *
 * STILL WATER, a pond and not a river: held a half step under its quay, with nowhere to run, so what is looked at
 * is the light on it and not its flow.
 */
export function buildWaterfront(g: Grid, material: number) {
  clear(g, material);
  const history = createHistory();
  const put = (id: string, x: number, y: number, shop?: string) => {
    const def = structureDef(id);
    if (!def) return;
    const cmd = placeCommand(g, { ...def, placement: undefined }, x, y);
    if (!cmd) return;
    commit(g, history, cmd);
    const live = cmd.structures?.added[0] && g.structures.get(cmd.structures.added[0].id);
    if (!live) return;
    delete live.residents;
    if (shop) live.shop = shop;
  };
  const LAND = 2, BED = -4, LEVEL = 1;
  // The basin: the near corner of the map, its two far sides the quays.
  const B0 = 20, B1 = g.w - 5;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) set(g, x, y, x >= B0 && x <= B1 && y >= B0 && y <= B1 ? BED : LAND);
  pond(g, LEVEL, 1, B0, B0, B1, B1);
  // The promenade: along behind both quays, and joined at the corner.
  const R = 16, R0 = 4;
  for (let k = R0; k <= B1; k++) { g.paved[idx(g, k, R)] = 1; g.paved[idx(g, R, k)] = 1; }
  const shops = SERVICE_DEFS.filter((d) => d.shop).map((d) => d.id);
  // On the quays, a tile back from the water: towers and tall houses, every other tile, a shop in some.
  const tall = ["kit:10x_dev.landmark", "kit:10x_dev.t2", "kit:vibe_coder.landmark", "kit:intern.t2", "kit:vibe_coder.t2", "kit:intern.landmark"];
  let n = 0;
  for (let k = B0 + 1; k <= B1 - 1; k += 2, n++) {
    put(tall[n % tall.length], k, R + 2, n % 3 === 1 ? shops[n % shops.length] : undefined);
    put(tall[(n + 3) % tall.length], R + 2, k, n % 3 === 2 ? shops[(n + 2) % shops.length] : undefined);
  }
  // Across the road from them: smaller houses, out of step with the quays'.
  const small = ["kit:intern.t1", "kit:vibe_coder.t1", "kit:10x_dev.t1", "kit:intern.t0"];
  for (let k = R0 + 2; k <= B1 - 1; k += 2) {
    if (Math.abs(k - R) < 2) continue;
    put(small[k % small.length], k, R - 1);
    put(small[(k + 1) % small.length], R - 1, k);
  }
  // The finest streets, so their kerbs are lit: a lamp post every few tiles. @see street-props
  pinBeauty(() => 3);
  edited(g);
}

/**
 * THE AI'S TOWN, to look at the singularity on: streets in a ring, a finished
 * Data Centre on the middle one with racks in reach, the AI's own buildings
 * along the south street, and houses on the rest. Opened on it, the AI's
 * preview runs through every stage and into the Ascension. @see aiFixturePreview
 *
 * AND ITS WATER: a pond on a terrace to the north-west, piped down to the Data
 * Centre by gravity; a canal along the south, spring-fed and running off the
 * map's edge, with a pump house lifting it up to the GPU farm, and a second
 * pump's run to the compute spire left a tile short, for the Pipe tool to
 * finish. @see game/cooling
 */
export function buildSingularity(g: Grid, material: number, cx: number, cy: number) {
  clear(g, material);
  // THE TERRACE, three slabs up, and the pond dug into it.
  const T = { x0: 3, y0: 3, x1: 13, y1: 20 }, P = { x0: 5, y0: 5, x1: 11, y1: 12 };
  for (let y = T.y0; y <= T.y1; y++) for (let x = T.x0; x <= T.x1; x++) set(g, x, y, 6);
  for (let y = P.y0; y <= P.y1; y++) for (let x = P.x0; x <= P.x1; x++) set(g, x, y, 1);
  pond(g, 5, 1, P.x0, P.y0, P.x1, P.y1);
  // THE CANAL along the south: fed at its east end, off the west edge.
  const C = { y0: g.h - 14, y1: g.h - 11 };
  for (let y = C.y0; y <= C.y1; y++) for (let x = 0; x < g.w; x++) set(g, x, y, -4);
  pond(g, -1, 1, 0, C.y0, g.w - 1, C.y1);
  for (let y = C.y0; y <= C.y1; y++) tap(g, g.w - 1, y, SPRING / 4);
  const history = createHistory();
  const put = (def: StructureDef | null | undefined, x: number, y: number) => {
    if (!def) return;
    const cmd = placeCommand(g, { ...def, placement: undefined }, x, y);
    if (!cmd) return;
    commit(g, history, cmd);
    const live = cmd.structures?.added[0] && g.structures.get(cmd.structures.added[0].id);
    if (live) delete live.residents;
  };
  const x0 = Math.max(2, cx - 14), x1 = Math.min(g.w - 3, cx + 14);
  const rows = [cy - 6, cy, cy + 6];
  for (const y of rows) for (let x = x0; x <= x1; x++) g.paved[idx(g, x, y)] = 1;
  for (const x of [x0, x1]) for (let y = rows[0]; y <= rows[2]; y++) g.paved[idx(g, x, y)] = 1;
  edited(g);
  // THE DATA CENTRE, north of the middle street, and racks either side of it.
  put(structureDef("datacentre"), cx - 1, cy - 3);
  for (const x of [cx - 7, cx - 5, cx + 3, cx + 5]) put(RACK, x, cy - 2);
  for (const x of [cx - 6, cx - 3, cx + 2, cx + 5]) put(RACK, x, cy + 1);
  // ITS OWN BUILDINGS, along the south street.
  let x = x0 + 2;
  for (const def of AI_BUILDINGS) {
    put(def, x, rows[2] + 1);
    x += def.footprint.w + 1;
  }
  // HOUSES on the north street, both sides, for the holograms to walk past.
  const house = structureDef("kit:intern.t1");
  for (let hx = x0 + 1; hx < x1; hx += 2) { put(house, hx, rows[0] - 1); put(house, hx, rows[0] + 1); }

  // THE MAINS, laid as the Pipe tool lays them: each end fitted to what it reaches.
  const wet = (x: number, y: number) => g.pool[idx(g, x, y)] > 0;
  const lay = (cells: { x: number; y: number }[], pump = false) => {
    const plan = planMain(g, cells, wet, pump);
    if (!("refused" in plan)) layMain(g, plan.cells);
  };
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const out: { x: number; y: number }[] = [];
    const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
    for (let x = x0, y = y0; ; x += dx, y += dy) { out.push({ x, y }); if (x === x1 && y === y1) break; }
    return out;
  };
  // From the pond, east along the terrace and down its edge, then south and round the Data Centre's corner to its inlet.
  const dc = [...g.structures.values()].find((s) => s.def === "datacentre");
  if (dc) {
    const px = dc.x + 1, py = P.y0 + 3, side = dc.x + dc.w;
    lay([...line(P.x1 + 1, py, px, py), ...line(px, py + 1, px, dc.y - 1), ...line(px + 1, dc.y - 1, side, dc.y - 1), ...line(side, dc.y, side, dc.y + 1)]);
  }
  // From the canal, a pump each, north to the GPU farm — and to a tile short of the spire, which so feeds nothing.
  const farm = [...g.structures.values()].find((s) => s.def === "gpu-farm");
  const spire = [...g.structures.values()].find((s) => s.def === "compute-spire");
  const bank = C.y0 - 1;
  if (farm) {
    // Up to the farm's wall and along it to its inlet.
    lay([...line(farm.x + 1, bank, farm.x + 1, farm.y + 1), { x: farm.x, y: farm.y + 1 }], true);
  }
  if (spire) {
    lay(line(spire.x, bank, spire.x, spire.y + 2), true);
  }
}

/**
 * A BIG TOWN, TO MEASURE THE ENGINE ON: far bigger than a company builds in a
 * run — a grid of streets three rows apart over the middle of a 128² map, some two thousand buildings, every lot
 * between them built on, houses of every kind and tier with offices, parks,
 * gyms and cafés among them, and a canal along the south. Opened in the game
 * (`/?fixture=bigtown`, and `&crowd=N` for that many cars and people) it is
 * the scene the engine's phases are measured against.
 */
export function buildBigTown(g: Grid, material: number) {
  clear(g, material);
  // (`&town=N`, in dev: the town of an N-tile map in the middle of a bigger one — a big map, not a big town.)
  const of = typeof location === "undefined" ? NaN : Number(new URLSearchParams(location.search).get("town"));
  const span = of >= 16 && of < g.w ? of : g.w;
  const m = Math.floor((g.w - span / 2) / 2);
  const x0 = m, x1 = g.w - m - 1, y0 = m, y1 = g.h - m - 1;
  if (x1 - x0 < 6 || y1 - y0 < 6) return;
  // THE CANAL along the south, spring-fed at its east end and off the west edge.
  const c0 = g.h - 6, c1 = g.h - 4;
  for (let y = c0; y <= c1; y++) for (let x = 0; x < g.w; x++) set(g, x, y, -4);
  pond(g, -1, 1, 0, c0, g.w - 1, c1);
  for (let y = c0; y <= c1; y++) tap(g, g.w - 1, y, SPRING / 4);
  // THE STREETS: rows three apart, and a cross street every sixteen tiles.
  const rows: number[] = [];
  for (let y = y0; y <= y1; y += 3) rows.push(y);
  for (const y of rows) for (let x = x0; x <= x1; x++) g.paved[idx(g, x, y)] = 1;
  for (let x = x0; x <= x1; x += 16) for (let y = rows[0]; y <= rows[rows.length - 1]; y++) g.paved[idx(g, x, y)] = 1;
  edited(g);
  const history = createHistory();
  const put = (id: string, x: number, y: number) => {
    const def = structureDef(id);
    if (!def) return false;
    const cmd = placeCommand(g, { ...def, placement: undefined }, x, y);
    if (!cmd) return false;
    commit(g, history, cmd);
    return true;
  };
  // EVERY LOT BUILT ON: between two streets, two rows; now and then a 2×2
  // across both — an office, a park, a gym — or a café in one.
  const kinds = ["intern", "intern", "intern", "vibe_coder", "vibe_coder", "10x_dev"];
  const tiers = ["t0", "t1", "t1", "t2", "t2", "landmark"];
  const big = ["office-intern", "park", "office-vibe", "gym", "office-intern", "park"];
  let k = 0;
  for (let r = 0; r + 1 < rows.length; r++) {
    const top = rows[r] + 1;
    for (let x = x0; x <= x1; x++) {
      if (g.paved[idx(g, x, top)]) continue;
      k++;
      if (k % 13 === 0 && put(big[(k / 13) % big.length | 0], x, top)) { x++; continue; }
      if (k % 29 === 0 && put("cafe", x, top)) { x++; continue; }
      for (const y of [top, top + 1]) {
        const h = (x * 7 + y * 13 + k) % 997;
        put(`kit:${kinds[h % kinds.length]}.${tiers[(h >> 2) % tiers.length]}`, x, y);
      }
    }
  }
}
