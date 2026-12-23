/**
 * PASS 4 on the device — the twin of `columns.ts`'s `applyDepths`.
 *
 * The per-cell half is the easiest yet: a depth moves by its own delta, a rate
 * falls out of that delta, and a material is taken from whatever filled the
 * cell. Nothing is shared, nothing is ordered.
 *
 * THE OTHER HALF IS A REDUCTION, and it is the first thing in this port that
 * genuinely needs atomics. Three numbers have to be agreed by every thread at
 * once:
 *
 *  - the DEEPEST column, which sizes the next substep;
 *  - the ACTIVE BOX, which every other pass is bounded by;
 *  - whether anything is BREAKING, which decides if the diffusion runs at all.
 *
 * All three are combined with operations that do not care what order they
 * arrive in — max, min, or — so the answer is exact and reproducible however
 * the device schedules its threads. That is the whole reason to reduce with
 * min and max rather than with a sum: `atomicAdd` on floats does not exist in
 * WGSL, and even where it does, float addition does not associate and the
 * answer would depend on the scheduling.
 *
 * DEEPEST IS A FLOAT IN AN INTEGER ATOMIC. Every depth here is non-negative —
 * the line above clamps it — and for non-negative IEEE floats the bit pattern
 * orders the same way the value does. So the bits go through `atomicMax` and
 * come back a float. For anything that could be negative this would be wrong,
 * and the clamp is what makes it safe.
 *
 * A BOX THAT NOTHING IS IN. The CPU starts it inside out — x0 at nx, x1 at
 * minus one — so that a map with no wet cell leaves it that way and `activeBox`
 * reads it as empty. The atomics are seeded the same, and for the same reason.
 */
import { FILM_COLD, FREEZE, POND_SHARE, UNDER_KEEP, INSULATE, LOCK, MELT, SHEET_RATE, SKIN, V_STILL } from "../ice";
import { BREAK_START, BREAK_STOP, FOUL_SETTLE, PERSIST, VERTICAL } from "../columns";
import {
  CLAMP_SCALE, CLAMP_SLOT, DELTA_SCALE, DELTA_SLOT, REDUCE_SLOTS,
  AIR_SLOT, DEPTH_LANES, DEPTH_SLOT, TILEN_SLOT, WATER_SCALE, WET_SLOT,
  STATE_WGSL, beginPass, bindState, stateLayout, type GpuState, shaderModule,} from "./state";
import type { Box } from "./accelerate";

const WORKGROUP = 8;

/**
 * A number as a WGSL FLOAT literal.
 *
 * `PERSIST` is 5 and interpolates as "5", which WGSL reads as an i32 and then
 * refuses to multiply by an f32. Every constant crossing into a shader goes
 * through here so that none of them has to be remembered individually.
 */
const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));

const APPLY_WGSL = `
${STATE_WGSL}

// NO BACKTICKS IN HERE — see the note at the top of the shared header.

/**
 * How hard this cell is breaking, from the rate its surface just moved at.
 *
 * The twin of columns.ts's stepBreaking. A wave qualifies above a bar set by
 * its own wave speed, the bar drops once it HAS qualified so a breaker does not
 * flicker in and out, and what comes out ramps in over the first half of the
 * way past the bar rather than arriving at full strength.
 */
fn stepBreaking(i: i32, d: f32) {
  let wave = sqrt(gravity() * d);
  let age = breakAgeAt(i);
  var bar = ${f(BREAK_START)} * wave;
  if (age >= 0.0) {
    let over = ${f(PERSIST)} * (d * ${f(VERTICAL)}) / wave;
    let t = select(1.0, min(1.0, age / over), over > 0.0);
    bar = (${f(BREAK_START)} + (${f(BREAK_STOP)} - ${f(BREAK_START)}) * t) * wave;
  }
  if (rateAt(i) < bar) {
    setBreakAge(i, -1.0);
    setBroke(i, 0.0);
    return;
  }
  setBreakAge(i, select(age + dt(), 0.0, age < 0.0));
  let b = min(1.0, (rateAt(i) / bar - 1.0) * 2.0);
  let broke = select(0.0, b, b > 0.0);
  setBroke(i, broke);
  // Left as a per-cell atomic: it is a MAX to one, so the hardware can drop
  // every write after the first, and it only fires where something is
  // actually breaking rather than on every cell of the map.
  if (broke > 0.0) { atomicMax(&reduce[5], 1); }
}

/**
 * ONE WORKGROUP'S SHARE OF THE RUNNING TOTALS, so that sixty five thousand
 * threads do not queue up on six addresses.
 *
 * Every one of the reductions below is an atomic on a SINGLE slot, and an
 * atomic on a single slot is a queue: the hardware serialises them, so the
 * cost goes as the number of threads and not as the work. Timed, on a flooded
 * map, this pass was FIVE MILLISECONDS — seven times the whole of the rest of
 * the solver — and the arithmetic in it is trivial. Combined in workgroup
 * memory first and handed up by one thread in sixty four, it is one atomic per
 * workgroup instead of one per cell.
 *
 * The box's min and max are here for the same reason and were there before:
 * four more per wet cell, which is what made the pass expensive in the first
 * place rather than anything the counting added.
 */
var<workgroup> partDelta: array<f32, ${WORKGROUP * WORKGROUP}>;
var<workgroup> partClamp: array<f32, ${WORKGROUP * WORKGROUP}>;
var<workgroup> partDeep: array<f32, ${WORKGROUP * WORKGROUP}>;
var<workgroup> partX0: array<i32, ${WORKGROUP * WORKGROUP}>;
var<workgroup> partY0: array<i32, ${WORKGROUP * WORKGROUP}>;
var<workgroup> partX1: array<i32, ${WORKGROUP * WORKGROUP}>;
var<workgroup> partY1: array<i32, ${WORKGROUP * WORKGROUP}>;

@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let at = cellOf(gid, wid, lid);
  let x = at.x;
  let y = at.y;
  // NOT AN EARLY RETURN ANY MORE. There is a workgroup barrier below and a
  // barrier reached by only some of a workgroup's threads is undefined
  // behaviour, not a slow path — so the threads outside the region stay, do
  // nothing, and contribute an identity to the reduction.
  let inside = at.x >= 0;
  // The identities: nothing to add, nothing to clamp, no depth, and a box
  // that is inside out. @see reduceSeed
  partDelta[li] = 0.0;
  partClamp[li] = 0.0;
  partDeep[li] = 0.0;
  partX0[li] = nx();
  partY0[li] = ny();
  partX1[li] = -1;
  partY1[li] = -1;
  if (inside) { cell(x, y, li); }
  workgroupBarrier();
  if (li == 0u) { handUp(); }
}

/** One workgroup's totals, combined and sent up. @see partDelta */
fn handUp() {
  var dSum = 0.0;
  var cSum = 0.0;
  var deep = 0.0;
  var x0 = nx();
  var y0 = ny();
  var x1 = -1;
  var y1 = -1;
  for (var k = 0u; k < ${WORKGROUP * WORKGROUP}u; k = k + 1u) {
    dSum = dSum + partDelta[k];
    cSum = cSum + partClamp[k];
    deep = max(deep, partDeep[k]);
    x0 = min(x0, partX0[k]);
    y0 = min(y0, partY0[k]);
    x1 = max(x1, partX1[k]);
    y1 = max(y1, partY1[k]);
  }
  atomicAdd(&reduce[${DELTA_SLOT}], i32(dSum * ${f(DELTA_SCALE)}));
  if (cSum > 0.0) {
    atomicAdd(&reduce[${CLAMP_SLOT}], i32(cSum * ${f(CLAMP_SCALE)}));
  }
  atomicMax(&reduce[4], bitcast<i32>(deep));
  if (x1 >= 0) {
    atomicMin(&reduce[0], x0);
    atomicMin(&reduce[1], y0);
    atomicMax(&reduce[2], x1);
    atomicMax(&reduce[3], y1);
  }
}

fn cell(x: i32, y: i32, li: u32) {
  let i = y * nx() + x;
  let L = slots();
  // THE BOX IS A COLUMN'S, NOT A SLOT'S. It bounds a walk over x and y and
  // every pass walks every slot of what it reaches, so a column with water in
  // either storey has to be in it.
  var keep = false;

  for (var a = 0; a < L; a = a + 1) {
    let ia = slotBase(a) + i;
    let wasDry = depthAt(ia) <= dryDepth();
    // The limiter guarantees this is already non-negative; the max only
    // guards against a rounding residue leaving a tiny negative behind. It is
    // also what makes the atomicMax on the bits below safe.
    // AND IT COUNTS WHAT IT EATS, because if that guarantee fails the water
    // goes without a word. @see CLAMP_SLOT
    // EVERY DELTA, ADDED UP, because the divergence's conservation is a claim
    // about telescoping and this is what holds it to account. @see DELTA_SLOT
    partDelta[li] = partDelta[li] + deltaAt(ia);
    let raw = depthAt(ia) + deltaAt(ia);
    if (raw < 0.0) { partClamp[li] = partClamp[li] - raw; }
    let d = max(0.0, raw);
    setDepth(ia, d);
    partDeep[li] = max(partDeep[li], d);
    setRate(ia, abs(deltaAt(ia)) / dt());

    if (d > dryDepth() && breakingOn() > 0.0 && !openEdgeRim(i)) {
      stepBreaking(ia, d);
    } else {
      setBreakAge(ia, -1.0);
      setBroke(ia, 0.0);
    }

    // THE COLD: water to ice and back, where there is ice or it is cold enough for some. The twin of applyDepths
    // in fluid/columns, and of the rates in fluid/ice.
    var dl = d;
    var ic = 0.0;
    if (icedOn()) {
      let had = iceAt(ia);
      let sheet = had >= ${f(LOCK)};
      // (With what drifted in and out of it: a sheet does not drift. @see iceCarried)
      ic = select(max(0.0, had + iceInAt(ia)), had, sheet);
      let temp = iceTemp();
      var un = max(0.0, underAt(ia) + underInAt(ia));
      // (What ran in under a sheet that has since been worn to less than one: its water.)
      if (!sheet && un > 0.0) { dl = dl + un; un = 0.0; setUnder(ia, 0.0); setDepth(ia, dl); }
      // (What was drawn of it, for a sheet that is stiffening.)
      let drawn = shownAt(ia);
      if (ic > 0.0 || had > 0.0 || (temp < 0.0 && dl > 0.0)) {
        let p = pairBase(a, a) + i;
        var q = abs(fxAt(p));
        var w = abs(fyAt(p));
        if (x > 0) { q = max(q, abs(fxAt(p - 1))); }
        if (y > 0) { w = max(w, abs(fyAt(p - nx()))); }
        let speed = select(0.0, max(q, w) / max(dl, 0.05), dl > 0.0);
        if (sheet) {
          // A SHEET: the water on it freezes on from above, fast where it lies still; its underside grows down
          // into what is parked, slowly; a thaw takes it from the top, into ponds on it, and from under. The twin
          // of applyDepths in fluid/columns.
          if (temp < 0.0) {
            if (dl > 0.0) {
              let on = min(dl, ${f(FILM_COLD * FREEZE)} * -temp * iceStill(speed, temp) * iceDt());
              dl = dl - on;
              ic = ic + on;
            }
            if (un > ${f(UNDER_KEEP)}) {
              let grow = min(un - ${f(UNDER_KEEP)}, ${f(FREEZE)} * -temp / (1.0 + ic / ${f(INSULATE)}) * iceDt());
              un = un - grow;
              ic = ic + grow;
            }
          } else if (temp > 0.0) {
            let melt = min(ic, ${f(MELT)} * temp * (1.0 + speed / ${f(V_STILL)}) * thawPatch(x, y) * iceDt());
            dl = dl + melt * ${f(POND_SHARE)};
            un = un + melt * ${f(1 - POND_SHARE)};
            ic = ic - melt;
          }
          // (Thinned to less than a sheet it floats again, on what was under it and what was on it.)
          if (ic < ${f(LOCK)}) { dl = dl + un; un = 0.0; }
        } else {
          if (temp < 0.0 && dl > 0.0) {
            let grow = min(dl, ${f(FREEZE)} * -temp * iceStill(speed, temp) / (1.0 + ic / ${f(INSULATE)}) * onSnow(dl, temp) * iceDt());
            dl = dl - grow;
            ic = ic + grow;
          } else if (temp > 0.0 && ic > 0.0) {
            let melt = min(ic, ${f(MELT)} * temp * (1.0 + speed / ${f(V_STILL)}) * thawPatch(x, y) * iceDt());
            dl = dl + melt;
            ic = ic - melt;
            if (materialAt(ia) == 0u) { setMaterial(ia, select(1.0, bestMatAt(ia), bestMatAt(ia) != 0.0)); }
          }
          // LOCKED, IT IS A SHEET: the water under it is parked, and nothing stands on it yet.
          if (ic >= ${f(LOCK)}) { un = dl; dl = 0.0; }
        }
        if (dl > 0.0 && materialAt(ia) == 0u) { setMaterial(ia, select(1.0, bestMatAt(ia), bestMatAt(ia) != 0.0)); }
        // (Its ice and what is parked before its depth: setDepth draws a slot by them.)
        setIce(ia, ic);
        setUnder(ia, un);
        setDepth(ia, dl);
        if (ic > 0.0) {
          keep = true;
          if (ic >= ${f(SKIN)} && ic < ${f(LOCK)}) {
            setBreakAge(ia, -1.0);
            setBroke(ia, 0.0);
            // STIFFENING: between a skin and a sheet what is drawn follows the level at no more than a rate.
            let stiff = clamp((ic - ${f(SKIN)}) / ${f(LOCK - SKIN)}, 0.0, 1.0);
            let gap = dl + ic - drawn;
            setShown(ia, drawn + mix(gap, clamp(gap, -${f(SHEET_RATE)} * dt(), ${f(SHEET_RATE)} * dt()), stiff));
          }
        }
      }
    }

    // THE MIX: what stayed keeps its strength, what came in brought its own.
    // Mostly clean, it settles out; mostly fouling, it is sludge and stays.
    // FROZEN, OR PARKED UNDER A SHEET, IT IS STILL THAT WATER and as fouled: a lake that freezes over keeps its
    // fouling for the thaw. As applyDepths has it.
    var s = foulAt(ia);
    var whole = dl;
    if (icedOn()) { whole = dl + ic + underAt(ia); }
    if (whole <= 0.0) { s = 0.0; }
    else if (volInAt(ia) > 0.0) { s = (s * max(0.0, whole - volInAt(ia)) + foulInAt(ia)) / whole; }
    if (s > 0.0 && s < 0.5) { s = s * exp(-dt() / ${f(FOUL_SETTLE)}); }
    s = clamp(s, 0.0, 1.0);
    setFoul(ia, s);

    if (dl <= 0.0) {
      // (Frozen to the bed, it is still that water.)
      if (ic <= 0.0) { setMaterial(ia, 0.0); }
      // A COLUMN WITH WATER IN THE AIR off one of its edges stays in the box
      // even when nothing is standing on it. Dropped out, the fall stops
      // being stepped and whatever is falling hangs there for ever. Every
      // plane of every edge it owns, because a deck's fall and the channel's
      // are different planes of the same two columns.
      for (var b = 0; b < L; b = b + 1) {
        let k = (pairBase(a, b) + i) * 2;
        if (airAt(k) > 0.0 || airAt(k + 1) > 0.0) { keep = true; }
      }
    } else {
      keep = true;
      if (wasDry && bestMatAt(ia) != 0.0) { setMaterial(ia, bestMatAt(ia)); }
      // WHICH OF THE TWO IT IS CALLED is which side of a half its strength
      // lies. Any other material is itself. @see CLEAN_MATERIAL
      let m = materialAt(ia);
      if (m == 1u || m == 2u) { setMaterial(ia, select(1.0, 2.0, s >= 0.5)); }
    }
  }

  if (keep) {
    partX0[li] = x;
    partY0[li] = y;
    partX1[li] = x;
    partY1[li] = y;
  }
}
`;

export type ApplyPass = {
  /** Over `box`, or over the listed tiles where `tiles` is their dispatch. @see createTiles */
  encode: (enc: GPUCommandEncoder, s: GpuState, box: Box, tiles?: GPUBuffer) => void;
  layout: GPUBindGroupLayout;
};

/**
 * What the reduction starts at: a box that is inside out, no depth, nothing
 * breaking, and no drops asked for. @see GpuState.reduce
 */
export const reduceSeed = (nx: number, ny: number) => {
  const out = new Int32Array(REDUCE_SLOTS);
  out[0] = nx; out[1] = ny; out[2] = -1; out[3] = -1;
  return out;
};

/** The columns' water, its lanes summed in a double. @see DEPTH_LANES */
const lanesOf = (raw: Int32Array) => {
  let sum = 0;
  for (let k = 0; k < DEPTH_LANES; k++) sum += raw[DEPTH_SLOT + k] ?? 0;
  return sum;
};

/** The reduction read back as the numbers it stands for. */
export const readReduce = (raw: Int32Array) => ({
  x0: raw[0], y0: raw[1], x1: raw[2], y1: raw[3],
  deepest: new Float32Array(new Int32Array([raw[4]]).buffer)[0],
  breaking: raw[5] !== 0,
  /** How many drops the spray CLAIMED — which can exceed what it got. */
  spawned: raw[6],
  /** How many edges the cliff pass found. @see createCliffs */
  cliffN: raw[7],
  /** Water the clamp ate, which should be nought. @see CLAMP_SLOT */
  clamped: raw[CLAMP_SLOT] / CLAMP_SCALE,
  /** Every delta summed, which should also be nought. @see DELTA_SLOT */
  deltaSum: raw[DELTA_SLOT] / DELTA_SCALE,
  /** Tiles whose mean depth is over the dry depth. @see WET_SLOT */
  wet: raw[WET_SLOT],
  /** Tiles the water passes ran over; nought by the box. @see TILEN_SLOT */
  tiles: raw[TILEN_SLOT],
  /**
   * What the COLUMNS hold, summed on the device. @see DEPTH_SLOT
   *
   * The leak alarm's number: this alone is what the device's own passes are
   * responsible for, and on a closed map with nothing pouring it is a
   * constant. @see GpuFrame.deviceWater
   */
  depth: lanesOf(raw) / WATER_SCALE,
  /** And what is still in the air off a lip. @see AIR_SLOT */
  air: raw[AIR_SLOT] / WATER_SCALE,
  /** The two together, which is what the readout puts on the screen. */
  water: (lanesOf(raw) + raw[AIR_SLOT]) / WATER_SCALE,
});

export function createApply(device: GPUDevice): ApplyPass {
  const layout = stateLayout(device);
  const pipeline = device.createComputePipeline({
    label: "apply",
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    compute: {
      module: shaderModule(device, APPLY_WGSL, "apply"),
      entryPoint: "main",
    },
  });
  return {
    layout,
    encode: (enc, s, box, tiles) => {
      const pass = beginPass(enc, s, "apply");
      pass.setPipeline(pipeline);
      bindState(pass, s, layout);
      if (tiles) pass.dispatchWorkgroupsIndirect(tiles, 0);
      else {
        pass.dispatchWorkgroups(
          Math.ceil((box.x1 - box.x0 + 1) / WORKGROUP),
          Math.ceil((box.y1 - box.y0 + 1) / WORKGROUP),
        );
      }
      pass.end();
    },
  };
}

export const applySource = () => APPLY_WGSL;
