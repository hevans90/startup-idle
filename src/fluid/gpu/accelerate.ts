/**
 * PASS 1 on the device — the twin of `columns.ts`'s `accelerate`.
 *
 * Transcribed line for line rather than rewritten, because the only thing that
 * makes a port checkable is that the two can be read side by side. Every
 * deviation below is deliberate and noted; anything else is a bug.
 *
 * WHY THIS PASS FIRST. It is a pure GATHER — an edge reads only the two cells
 * it lies between and writes only itself — so there is no scatter, no atomic,
 * no ordering, and nothing that can go wrong except the arithmetic. If the
 * arithmetic cannot be made to agree here it will not agree anywhere, and that
 * is worth finding out on the pass with the fewest other explanations.
 *
 * WHAT WILL NOT AGREE EXACTLY, and why that is fine. The CPU computes in
 * JavaScript numbers — f64 — and rounds to f32 only when it stores. The device
 * computes in f32 throughout. So the two differ by rounding from the first
 * step, and `fluid/compare` is built around exactly that: the measured horizon
 * is about a second, and one pass run once is far inside it.
 */
import { BAND_FULL, BAND_GONE, FLUX_FLOOR, type ColumnField } from "../columns";
import { OPEN_SKY, PRESSURE_SLOT } from "../slots";
import { ICE_FRICTION } from "../ice";

/** A number WGSL will read as an f32. */
const num = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));
import {
  STATE_WGSL, beginPass, bindState, stateLayout, type GpuState, shaderModule,} from "./state";

/**
 * One thread per CELL, not per edge.
 *
 * A cell owns two edges — its east one and its south one — exactly as the CPU
 * loop does, so the two write the same arrays at the same indices. Splitting
 * it into a thread per edge would be a tidier dispatch and a different
 * program, and a different program is one nobody can diff against the
 * original.
 */
const WORKGROUP = 8;

const ACCELERATE_WGSL = `
${STATE_WGSL}

/**
 * The head across one edge, and the water able to carry it.
 *
 * BOTH SIDES MEASURED FROM THE SILL between them, not from the sea floor —
 * hydrostatic reconstruction, Audusse et al. 2004. See the twin in columns.ts
 * for what it looks like without this: water on a plateau driven by a head as
 * tall as the cliff, evacuating its cell in a tenth of a second.
 */
struct Edge { head: f32, carry: f32, drag: f32, joined: bool };

/**
 * The HYDRAULIC surface of a slot: what the head is measured to.
 *
 * Below the roof this is the plain floor plus depth it has always been. Above
 * it each unit of extra depth buys PRESSURE_SLOT of height, so a conduit
 * running full goes on flowing under pressure instead of quietly stopping —
 * Preissmann. The twin of head in fluid/slots, which says why the slot is as
 * wide as the conduit.
 */
fn headOf(i: i32) -> f32 {
  let floor = groundAt(i);
  let room = roofAt(i) - floor;
  let d = depthAt(i);
  return select(roofAt(i) + (d - room) * ${PRESSURE_SLOT}, floor + d, d <= room);
}

/**
 * How far slot i's hydraulic surface stands above a sill, never below nought.
 *
 * WRITTEN FROM THE FLOOR, not as headOf(i) minus the sill. That subtraction
 * cancels: on ground four up, four plus a film of 7e-9 IS four in f32, so a
 * film the host's f64 sees and moves was no water at all on the device, its
 * edge kept whatever flux it had, and the live check caught one such edge
 * holding -0.015 the host had dragged to nothing. (floor - sill) + depth is
 * exact wherever the floor is the sill, which is nearly every edge — and
 * there it is exactly what the host gets. @see headOf
 */
fn aboveSill(i: i32, sill: f32, ice: f32) -> f32 {
  let floor = groundAt(i);
  let room = roofAt(i) - floor;
  // (Its ice with it: ice floats, and the level is the two together. See fluid/ice.)
  let d = depthAt(i) + ice;
  return max(select(roofAt(i) + (d - room) * ${PRESSURE_SLOT} - sill, (floor - sill) + d, d <= room), 0.0);
}

fn edgeAt(i: i32, j: i32) -> Edge {
  var e: Edge;
  let gi = groundAt(i);
  let gj = groundAt(j);
  let sill = max(gi, gj);
  // THE ONE RULE. Two slots that do not overlap are not joined, and an absent
  // slot overlaps nothing — so a deck and the channel under it, and a road
  // and the channel under the deck beside it, are both simply edges that are
  // not there. It is what an abutment used to be, derived rather than
  // classified. See fluid/slots.
  let lid = min(roofAt(i), roofAt(j));
  e.joined = lid > sill;
  if (!e.joined) { return e; }
  // AND FROM THE LID DOWNWARDS, which is the same argument stood on its head:
  // an edge is a GAP and a gap has a top. Water four steps deep against an
  // opening one step tall pushes through one step of opening — so the CARRY
  // is capped by the gap. The HEAD is not: capped too, a slot running full
  // reads exactly the gap on both sides, a head of nought, and never pushes
  // back, so momentum rams water into it with nothing to stop it. The twin of
  // accelerate in fluid/columns. On an uncovered slot the lid is the sky and
  // neither cap binds.
  let gap = lid - sill;
  // UNDER ICE the level is the water and its ice, what is carried is the liquid alone, and the ice's underside
  // drags on it. The twin of accelerate in fluid/columns.
  let ici = select(0.0, iceAt(i), icedOn());
  let icj = select(0.0, iceAt(j), icedOn());
  let hi = aboveSill(i, sill, ici);
  let hj = aboveSill(j, sill, icj);
  let head = hi - hj;
  // carry is the depth on whichever side is UPHILL: the water with a path
  // across the edge. It doubles as the dry gate, and on level ground it is the
  // upstream depth. NO BACKTICKS ANYWHERE BELOW: this is a template literal,
  // and one in a shader comment ends the shader.
  let icf = select(icj, ici, head > 0.0);
  let liquid = max((groundAt(select(j, i, head > 0.0)) - sill) + depthAt(select(j, i, head > 0.0)), 0.0);
  let carry = min(hMax(), min(select(select(hj, hi, head > 0.0), liquid, icf > 0.0), gap));
  // upstream, not "from": that is a RESERVED KEYWORD in WGSL, and a shader
  // that fails to parse does not throw — the pass silently does nothing and
  // the readback shows the input unchanged, which reads exactly like a physics
  // bug. See the error scopes in compare-pass, which is what caught it.
  let upstream = select(j, i, head > 0.0);
  e.head = head;
  e.carry = carry;
  // Between clean and fouled the drag is the mix's. @see foulAt
  let strength = foulAt(upstream);
  let drag0 = select(
    keepOfAt(materialAt(upstream)), mix(keepOfAt(1u), keepOfAt(2u), strength), strength > 0.0,
  );
  e.drag = select(drag0, drag0 * (1.0 - (1.0 - exp(-${num(ICE_FRICTION)} * dt())) * iceCover(icf)), icf > 0.0);
  return e;
}

/** One edge's new flux, from its old one. */
fn fluxAt(old: f32, e: Edge, wind: f32) -> f32 {
  // THE DEAD BAND IS FOR SHALLOW WATER: whole to BAND_FULL of carry, gone by
  // BAND_GONE. The twin of deadBand in fluid/columns, which says what it
  // did to deep water.
  let band = minHead() * clamp((${BAND_GONE}.0 - e.carry) / (${BAND_GONE - BAND_FULL}.0), 0.0, 1.0);
  let push = e.carry > 0.0 && abs(e.head) > band;
  let q = select(old * e.drag, (old + gain() * e.carry * e.head) * e.drag, push);
  // NOTHING WHERE NOTHING STANDS ABOVE THE SILL, on either side: water below
  // a sill cannot cross it, and kept momentum here lifted a lake up onto a
  // building put down in it. The twin of accelerate in fluid/columns.
  if (e.carry <= 0.0) { return 0.0; }
  // THE SQUARE OF A DENORMAL DEPTH IS NOUGHT IN f32, AND THIS IS A DIVISION.
  //
  // The bed drag is a ratio over the carry squared, and a carry of 1e-37 —
  // which is an ordinary sight in water the wind is pushing into a dry cell,
  // and was measured at exactly that in this scene — squares to zero in a
  // float. With the flux at zero too that is 0/0, which is NaN, and NaN is the
  // worst possible answer here: the next pass takes max(0, depth + NaN),
  // which is zero on every device I can find, so the cell goes DRY and its
  // water is gone. No error, no discontinuity, just a total that sags. It cost
  // eight per cent of a pour over twenty four frames, it only ever happened
  // with the wind ON because nothing else makes depths that small, and it did
  // not show up in a pass-by-pass comparison because the CPU does the same
  // arithmetic in DOUBLE, where 1e-37 squared is an ordinary number.
  //
  // The limit is not NaN and is not the old flux either: as the carry falls
  // away the denominator goes to infinity, so the dragged flux goes to
  // nothing. That is what an underflowed carry means, and it is what is
  // written here.
  let c2 = e.carry * e.carry;
  let dragged = select(0.0, q / (1.0 + bedGain() * abs(q) / c2), c2 > 0.0);
  // The wind is added AFTER the drag, so it is this step's push rather than
  // something the drag has already taken a bite out of, and only where there
  // is water to push.
  let lift = select(1.0, e.carry * invWindDepth(), e.carry < windDepth());
  // AND THE FLOOR, the same one the host applies in the same place. A
  // precursor film is not water, and the two cannot agree about one: f64
  // carries it and f32 underflows it. @see FLUX_FLOOR
  // THE WIND ONLY WHERE THERE IS WATER TO PUSH, which is what the host does:
  // its whole expression is guarded on a positive carry and returns the
  // undragged flux with no wind at all below that. Added unconditionally here,
  // a dry edge got a push the host never gave it.
  let out = select(q, dragged + wind * lift, c2 > 0.0);
  return select(0.0, out, out > ${FLUX_FLOOR} || out < ${-FLUX_FLOOR});
}

/** Whether the far end of an edge is walked. By the box, as it always was: yes. */
fn walked(x: i32, y: i32) -> bool {
  return !tileMode() || tileOnAt(tileOf(x, y));
}

@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let at = cellOf(gid, wid, lid);
  if (at.x < 0) { return; }
  let x = at.x;
  let y = at.y;
  // ONLY THE COLUMNS cellOf HANDS OUT — the box's, or the listed tiles' — and
  // nothing outside them, as the CPU walks its box: an edge never touched
  // keeps last step's flux, and a device that helpfully updated it would
  // disagree everywhere the water is not.
  let i = y * nx() + x;

  // The wind grid is coarser than the columns — one cell every wstride — and
  // both indices truncate, which for non-negative x and y is what the CPU's
  // bitwise-or-zero does.
  let wrow = (y / wstride()) * wnx();
  let wc = x / wstride();
  let wxv = windXAt(wrow + wc) * dt();
  let wyv = windYAt(wrow + wc) * dt();

  let L = slots();
  // EVERY SLOT OF THIS COLUMN AGAINST EVERY SLOT OF THE NEXT. A road beside a
  // bridge meets both the deck and the channel under it, and those are two
  // edges with two momenta. At one storey this is the single edge it was.
  // WHICH STOREYS THIS COLUMN AND ITS TWO NEIGHBOURS HAVE, read once. An edge
  // with a storey missing at either end is not joined, and its flux is nought
  // — written without the loads that would have said so. @see hasSlot
  // AND BY THE TILES, AN EDGE OUT OF THE LIST IS A WALL. What crosses it would
  // leave a column that is walked for one that is not, and be gone. The list
  // reaches past anywhere water can get to in a frame, so this holds nothing
  // back that was going anywhere; it is what makes a short list a stall
  // instead of a leak. @see createTiles
  let east = select(0u, slotMaskAt(i + 1), x + 1 < nx() && walked(x + 1, y));
  let south = select(0u, slotMaskAt(i + nx()), y + 1 < ny() && walked(x, y + 1));
  for (var a = 0; a < L; a = a + 1) {
    let ia = slotBase(a) + i;
    if (!hasSlot(i, a)) {
      for (var b = 0; b < L; b = b + 1) {
        let p = pairBase(a, b) + i;
        setFx(p, 0.0);
        setFy(p, 0.0);
      }
      continue;
    }
    // SHELTERED SLOTS GET NO WEATHER: a gust happens to a surface open to the
    // sky, and the water under a bridge is not. On a map with no decks every
    // slot is, so this is the wind the field always had.
    let open = roofAt(ia) >= ${OPEN_SKY}.0;
    // (No wind reaches water under a cover.)
    let bare = select(1.0, 1.0 - iceCover(iceAt(ia)), icedOn());
    let wx = select(0.0, wxv * bare, open);
    let wy = select(0.0, wyv * bare, open);
    for (var b = 0; b < L; b = b + 1) {
      let p = pairBase(a, b) + i;
      let bit = 1u << u32(b);
      if ((east & bit) == 0u) {
        setFx(p, 0.0);                          // no storey there, or the map edge
      } else if (x + 1 < nx()) {
        let e = edgeAt(ia, slotBase(b) + i + 1);
        setFx(p, select(0.0, fluxAt(fxAt(p), e, wx), e.joined));
      } else {
        setFx(p, 0.0);                          // the map edge is a wall
      }
      if ((south & bit) == 0u) {
        setFy(p, 0.0);
      } else if (y + 1 < ny()) {
        let e = edgeAt(ia, slotBase(b) + i + nx());
        setFy(p, select(0.0, fluxAt(fyAt(p), e, wy), e.joined));
      } else {
        setFy(p, 0.0);
      }
    }
  }
}
`;

export type AcceleratePass = {
  /** Encode the dispatch into an existing encoder, for the real solver. */
  /** Over `box`, or over the listed tiles where `tiles` is their dispatch. @see createTiles */
  encode: (enc: GPUCommandEncoder, s: GpuState, box: Box, tiles?: GPUBuffer) => void;
  layout: GPUBindGroupLayout;
};

export type Box = { x0: number; y0: number; x1: number; y1: number };

export function createAccelerate(device: GPUDevice): AcceleratePass {
  const layout = stateLayout(device);
  const pipeline = device.createComputePipeline({
    label: "accelerate",
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    compute: {
      module: shaderModule(device, ACCELERATE_WGSL, "accelerate"),
      entryPoint: "main",
    },
  });

  return {
    layout,
    encode: (enc, s, box, tiles) => {
      const pass = beginPass(enc, s, "accelerate");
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

/** The source, so a test can count what it declares. @see corner-rule */
export const accelerateSource = () => ACCELERATE_WGSL;

/** What a CPU field's flux arrays look like, for diffing against a readback. */
export const fluxOf = (f: ColumnField) => ({ fx: f.fx.slice(), fy: f.fy.slice() });
