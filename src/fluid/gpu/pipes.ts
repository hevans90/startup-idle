/**
 * The water mains, solved on the device beside the water.
 *
 * The host's link-and-node solver (`world/pipes/hydraulics`), run here as ONE
 * pass a frame so that what a main draws and what the water has are decided
 * from the same numbers: an intake reads the depth the device holds NOW, not
 * a readback three frames old, and takes its water out of the very column it
 * read. @see plans/pipe-network.md
 *
 * ONE THREAD, and that is a choice. Every network on a map is a few hundred
 * links; the falls pass, dispatched over every edge of the map, was measured
 * at 0.019 ms a frame. A single invocation walking the links in order is the
 * host's algorithm line for line — no two threads to prove unable to collide,
 * no atomics, and nothing that can come out different because of the order
 * threads happened to run in. It would be the wrong shape for sixty thousand
 * columns and it is the right one for this.
 *
 * ITS OWN BUFFER, in a second bind group, rather than a field in the state
 * buffer. The eight-binding limit that put every array of the water in one
 * buffer does not bite here — this pass binds the water's four and one more —
 * and a field of its own would have meant another offset in a uniform block
 * that is full. The pass reads and writes the water through the shared
 * header's accessors like any other.
 *
 * WHAT THE HOST KEEPS. The tanks: the game reads them, so an outlet here is a
 * boundary with an allowance. The host GRANTS each outlet water up to what
 * its tank has room for; the device delivers no more than is granted, and
 * counts what it delivered — cumulatively, so a readback that is late or
 * skipped loses nothing. The host fills the tank by the difference since it
 * last looked. The steady flow the cards quote is the host's too.
 *
 * THE LAYOUT IS THE HOST'S TO PACK and this file's to read: a header, a block
 * the host rewrites every frame, a block only the device writes and the host
 * reads back, the network itself, and scratch. @see packPipes
 */
import { PIPE_STEP, PIPE_TALL, SLOT } from "../../world/pipes/hydraulics";
import {
  STATE_WGSL, beginPass, bindState, shaderModule, stateLayout, type GpuState,
} from "./state";

/** Words in the header: counts, the frame's steps and their length, and which upload this is. */
export const PIPE_HEADER = 16;
/** Header words. @see PIPE_HEADER */
export const H_NODES = 0, H_LINKS = 1, H_INTAKES = 2, H_OUTLETS = 3, H_STEPS = 4, H_DT = 5, H_GEN = 6, H_DRAINS = 7;
/** Columns an intake may draw from: its own tile's and the four beside it. */
export const INTAKE_CANDIDATES = 5;
/** Words a node, a link, an intake and an outlet have in the network block. */
export const NODE_WORDS = 3, LINK_WORDS = 3, INTAKE_WORDS = 3 + INTAKE_CANDIDATES, OUTLET_WORDS = 4;
/** Words an outlet has in the frame block: whether it takes anything, and what it has been granted, whole and part. */
export const OUTLET_FRAME = 3;
/**
 * A STORM DRAIN: a grate in the street over a sewer. It is the sewers', which
 * the host routes — but what goes down it is taken here, from the depth the
 * device holds this step, and never more than the host has GRANTED: the room
 * its pipe and shaft have. In the network block, its tile's first column and
 * the columns' stride; in the frame block, its grant, whole and part; in the
 * device's, what it has taken and how much of that was fouling, each whole
 * and part. @see world/sewers/flow, stormOnDevice
 */
export const DRAIN_WORDS = 2, DRAIN_FRAME = 2, DRAIN_DYN = 4;
/** Columns along a tile's side, as the water has them; what a drain takes a second, summed over its tile's columns; the depth it leaves standing. */
export type DrainRule = { side: number; rate: number; least: number };
/** The most words the buffer holds: about two thousand tiles of main. Past it, the host solves. */
export const PIPE_WORDS = 1 << 15;
/** How many frames' answers can be on their way back at once. */
const RING = 4;

/** Where each block of a network of this size starts, and how long the whole is. Shared by the packer and the shader. */
export function pipeOffsets(n: number, l: number, i: number, o: number, d = 0) {
  const frame = PIPE_HEADER;
  const drainFrame = frame + i + OUTLET_FRAME * o;
  const dyn = drainFrame + DRAIN_FRAME * d;
  // The device's own: which upload it belongs to, then what each node holds, each link carries,
  // each outlet has delivered and each intake has drawn — those two whole and part.
  const held = dyn + 1, flow = held + n, delivered = flow + l, drawn = delivered + 2 * o;
  const taken = drawn + 2 * i;
  const net = taken + DRAIN_DYN * d;
  const nodes = net, links = nodes + NODE_WORDS * n, intakes = links + LINK_WORDS * l, outlets = intakes + INTAKE_WORDS * i;
  const drains = outlets + OUTLET_WORDS * o;
  const scratch = drains + DRAIN_WORDS * d;
  return { frame, drainFrame, dyn, held, flow, delivered, drawn, taken, nodes, links, intakes, outlets, drains, scratch, dynWords: net - dyn, words: scratch + 3 * n + 3 * i + o };
}

/** The storm drains' rule, as the sewers have it: set once, before the pass is made. @see setDrainRule */
let drainRule: DrainRule = { side: 4, rate: 16, least: 0.08 };
let body: string | null = null;
/** Say how a storm drain takes water: the sewers' numbers, which this file does not reach for. */
export function setDrainRule(rule: DrainRule) { drainRule = rule; body = null; }

/** The pass less its bindings: the solver itself, which a test runs as written. @see pipes.test-kit */
const pipesBodyOf = (rule: DrainRule) => `
// NO BACKTICKS IN HERE — see the note at the top of the shared header.

const P_TALL = ${PIPE_TALL}.0;
const P_SLOT = ${SLOT};
const P_INERTIA = 2.0;
const P_WET = 0.5;
const P_BIG = 1.0e30;

fn pn() -> i32 { return i32(pipes[${H_NODES}]); }
fn pl() -> i32 { return i32(pipes[${H_LINKS}]); }
fn pin() -> i32 { return i32(pipes[${H_INTAKES}]); }
fn po() -> i32 { return i32(pipes[${H_OUTLETS}]); }
fn pd() -> i32 { return i32(pipes[${H_DRAINS}]); }
const P_STORM = ${rule.rate.toFixed(4)};
const P_LEAST = ${rule.least.toFixed(4)};
const P_SIDE = ${rule.side};

// THE BLOCKS, in the order the host packs them. @see pipeOffsets
fn pFrame() -> i32 { return ${PIPE_HEADER}; }
fn pDrainFrame() -> i32 { return pFrame() + pin() + ${OUTLET_FRAME} * po(); }
fn pDyn() -> i32 { return pDrainFrame() + ${DRAIN_FRAME} * pd(); }
fn pHeld() -> i32 { return pDyn() + 1; }
fn pFlow() -> i32 { return pHeld() + pn(); }
fn pDelivered() -> i32 { return pFlow() + pl(); }
fn pDrawn() -> i32 { return pDelivered() + 2 * po(); }
fn pTaken() -> i32 { return pDrawn() + 2 * pin(); }
fn pNodes() -> i32 { return pTaken() + ${DRAIN_DYN} * pd(); }
fn pLinks() -> i32 { return pNodes() + ${NODE_WORDS} * pn(); }
fn pIntakes() -> i32 { return pLinks() + ${LINK_WORDS} * pl(); }
fn pOutlets() -> i32 { return pIntakes() + ${INTAKE_WORDS} * pin(); }
fn pDrains() -> i32 { return pOutlets() + ${OUTLET_WORDS} * po(); }
fn pHead() -> i32 { return pDrains() + ${DRAIN_WORDS} * pd(); }
fn pLeaving() -> i32 { return pHead() + pn(); }
fn pShare() -> i32 { return pLeaving() + pn(); }
fn pSrcHead() -> i32 { return pShare() + pn(); }
fn pSrcMost() -> i32 { return pSrcHead() + pin(); }
fn pSrcCol() -> i32 { return pSrcMost() + pin(); }
fn pWant() -> i32 { return pSrcCol() + pin(); }

/** Which intake a node is, or -1. */
fn pIntakeOf(node: i32) -> i32 { return i32(pipes[pNodes() + node * ${NODE_WORDS} + 2]); }
/** A node's head from what it holds: up its bore till full, then up the slot. */
fn pHeadOf(node: i32) -> f32 {
  let full = pipes[pNodes() + node * ${NODE_WORDS}];
  let base = pipes[pNodes() + node * ${NODE_WORDS} + 1];
  let held = pipes[pHeld() + node];
  if (held <= full) { return base + P_TALL * (held / full); }
  return base + P_TALL + (held - full) / P_SLOT;
}
/** What an intake may draw on in a column: its water, and under a sheet of ice what is parked there. As the host's "standing". */
fn pStanding(col: i32) -> f32 {
  if (icedOn()) { return depthAt(col) + underAt(col); }
  return depthAt(col);
}
/** Add to a count kept whole and part, so a long game's total stays exact in floats. */
fn pCount(at: i32, v: f32) {
  let part = pipes[at + 1] + v;
  let whole = floor(part);
  pipes[at] = pipes[at] + whole;
  pipes[at + 1] = part - whole;
}

@compute @workgroup_size(1)
fn main() {
  let steps = i32(pipes[${H_STEPS}]);
  let h = pipes[${H_DT}];
  if (steps <= 0 || h <= 0.0) { return; }
  let N = pn(); let L = pl(); let I = pin(); let O = po(); let D = pd();
  // WHICH UPLOAD THIS ANSWERS, so the host can tell an answer to the network it has now from one to the last.
  pipes[pDyn()] = pipes[${H_GEN}];

  for (var step = 0; step < steps; step++) {
    // THE SOURCES: each intake's deepest water among the columns it may draw from, as it stands now.
    for (var t = 0; t < I; t++) {
      let at = pIntakes() + t * ${INTAKE_WORDS};
      var best = -1; var deep = 0.0;
      for (var c = 0; c < ${INTAKE_CANDIDATES}; c++) {
        let col = i32(pipes[at + 3 + c]);
        if (col < 0) { continue; }
        let d = pStanding(col);
        if (d >= P_WET && (best < 0 || d > deep)) { best = col; deep = d; }
      }
      let on = pipes[pFrame() + t] > 0.0;
      pipes[pSrcCol() + t] = f32(best);
      if (best >= 0) {
        // A pump lifts, and moves only so much; unpaid, it is an intake like any other.
        // (Under a sheet of ice the water is parked, and an intake draws on it as on any: its level is the sheet's
        // top. As the host's intakeWater.)
        var level = groundAt(best) + depthAt(best);
        if (icedOn()) { level += iceAt(best) + underAt(best); }
        pipes[pSrcHead() + t] = level + select(0.0, pipes[at + 2], on);
        pipes[pSrcMost() + t] = select(P_BIG, pipes[at + 1], on);
      }
    }
    for (var i = 0; i < N; i++) {
      let t = pIntakeOf(i);
      if (t >= 0 && pipes[pSrcCol() + t] >= 0.0) { pipes[pHead() + i] = pipes[pSrcHead() + t]; }
      else { pipes[pHead() + i] = pHeadOf(i); }
      pipes[pLeaving() + i] = 0.0;
    }
    // A PUMP moves only so much, BY ALL ITS RUNS TOGETHER: where they would take more at its lift, it stands
    // at the head that lets just its most out. Each run's flow this step is a straight line in that head, so
    // the head is found outright — again for each run it shuts, and a node has four at most.
    for (var t = 0; t < I; t++) {
      let most = pipes[pSrcMost() + t];
      if (pipes[pSrcCol() + t] < 0.0 || most >= P_BIG) { continue; }
      let node = i32(pipes[pIntakes() + t * ${INTAKE_WORDS}]);
      for (var turn = 0; turn < 4; turn++) {
        var whole = 0.0; var still = 0.0; var rise = 0.0;
        for (var k = 0; k < L; k++) {
          let at = pLinks() + k * ${LINK_WORDS};
          let a = i32(pipes[at]); let b = i32(pipes[at + 1]);
          if (a != node && b != node) { continue; }
          let other = select(a, b, a == node);
          let was = select(-pipes[pFlow() + k], pipes[pFlow() + k], a == node);
          // Nothing goes from one intake into another.
          if (pIntakeOf(other) >= 0) { continue; }
          let stiff = 1.0 + h * P_INERTIA * pipes[at + 2] * abs(was);
          let q = (was + h * P_INERTIA * (pipes[pHead() + node] - pipes[pHead() + other])) / stiff;
          if (q <= 0.0) { continue; }
          whole += q;
          still += (was - h * P_INERTIA * pipes[pHead() + other]) / stiff;
          rise += (h * P_INERTIA) / stiff;
        }
        if (whole <= most) { break; }
        pipes[pHead() + node] = (most - still) / rise;
      }
    }
    // THE LINKS: pushed by the head across, held back by the square of the flow.
    for (var k = 0; k < L; k++) {
      let at = pLinks() + k * ${LINK_WORDS};
      let a = i32(pipes[at]); let b = i32(pipes[at + 1]); let loss = pipes[at + 2];
      let was = pipes[pFlow() + k];
      var q = (was + h * P_INERTIA * (pipes[pHead() + a] - pipes[pHead() + b])) / (1.0 + h * P_INERTIA * loss * abs(was));
      // None back into an intake, and none out of a dry one.
      let ta = pIntakeOf(a);
      if (ta >= 0 && (pipes[pSrcCol() + ta] < 0.0 || q < 0.0)) { q = 0.0; }
      let tb = pIntakeOf(b);
      if (tb >= 0 && (pipes[pSrcCol() + tb] < 0.0 || q > 0.0)) { q = 0.0; }
      pipes[pFlow() + k] = q;
      if (q > 0.0) { pipes[pLeaving() + a] += q * h; } else { pipes[pLeaving() + b] += -q * h; }
    }
    // THE OUTLETS: what the head over the floor pushes out, if it has been granted any.
    for (var k = 0; k < O; k++) {
      let at = pOutlets() + k * ${OUTLET_WORDS};
      let node = i32(pipes[at]);
      let fr = pFrame() + I + k * ${OUTLET_FRAME};
      let room = (pipes[fr + 1] - pipes[pDelivered() + 2 * k]) + (pipes[fr + 2] - pipes[pDelivered() + 2 * k + 1]);
      let over = pipes[pHead() + node] - pipes[at + 1];
      var want = 0.0;
      if (pipes[fr] > 0.0 && room > 0.0 && over > 0.0) { want = min(pipes[at + 3], sqrt(over / pipes[at + 2])); }
      pipes[pWant() + k] = want;
      pipes[pLeaving() + node] += want * h;
    }
    // NOTHING LEAVES A NODE THAT IT DOES NOT HOLD: what would, cut back in proportion.
    for (var i = 0; i < N; i++) {
      let out = pipes[pLeaving() + i];
      let has = pipes[pHeld() + i];
      var part = 1.0;
      if (pIntakeOf(i) < 0 && out > has) { part = has / out; }
      pipes[pShare() + i] = part;
    }
    for (var k = 0; k < L; k++) {
      let at = pLinks() + k * ${LINK_WORDS};
      let q = pipes[pFlow() + k];
      let giver = select(i32(pipes[at + 1]), i32(pipes[at]), q > 0.0);
      let s = pipes[pShare() + giver];
      if (s < 1.0) { pipes[pFlow() + k] = q * s; }
    }
    // AN INTAKE gives what the water has: taken out of the column it was read from, its links cut back to that.
    for (var t = 0; t < I; t++) {
      let col = i32(pipes[pSrcCol() + t]);
      if (col < 0) { continue; }
      let node = i32(pipes[pIntakes() + t * ${INTAKE_WORDS}]);
      var draw = 0.0;
      for (var k = 0; k < L; k++) {
        let at = pLinks() + k * ${LINK_WORDS};
        if (i32(pipes[at]) == node) { draw += pipes[pFlow() + k]; }
        else if (i32(pipes[at + 1]) == node) { draw -= pipes[pFlow() + k]; }
      }
      if (draw <= 0.0) { continue; }
      let got = min(draw * h, pStanding(col));
      if (got > 0.0) {
        // What stands on top first, and then from under the sheet. As addWater.
        let above = depthAt(col);
        let left = max(0.0, above - got);
        setDepth(col, left);
        if (got > above) { setUnder(col, max(0.0, underAt(col) - (got - above))); }
        if (left <= 0.0) { setMaterial(col, 0.0); }
        pCount(pDrawn() + 2 * t, got);
      }
      if (got < draw * h) {
        let part = got / (draw * h);
        for (var k = 0; k < L; k++) {
          let at = pLinks() + k * ${LINK_WORDS};
          if (i32(pipes[at]) == node || i32(pipes[at + 1]) == node) { pipes[pFlow() + k] *= part; }
        }
      }
    }
    for (var k = 0; k < L; k++) {
      let at = pLinks() + k * ${LINK_WORDS};
      let a = i32(pipes[at]); let b = i32(pipes[at + 1]);
      let v = pipes[pFlow() + k] * h;
      if (pIntakeOf(a) < 0) { pipes[pHeld() + a] -= v; }
      if (pIntakeOf(b) < 0) { pipes[pHeld() + b] += v; }
    }
    for (var k = 0; k < O; k++) {
      let at = pOutlets() + k * ${OUTLET_WORDS};
      let node = i32(pipes[at]);
      let fr = pFrame() + I + k * ${OUTLET_FRAME};
      let room = (pipes[fr + 1] - pipes[pDelivered() + 2 * k]) + (pipes[fr + 2] - pipes[pDelivered() + 2 * k + 1]);
      let went = min(min(pipes[pWant() + k] * h * pipes[pShare() + node], max(0.0, pipes[pHeld() + node])), max(0.0, room));
      if (went <= 0.0) { continue; }
      pipes[pHeld() + node] -= went;
      pCount(pDelivered() + 2 * k, went);
    }
    for (var i = 0; i < N; i++) { if (pipes[pHeld() + i] < 0.0) { pipes[pHeld() + i] = 0.0; } }
    // THE STORM DRAINS: what stands over a grate goes down it — as fast as a drain takes, no more than
    // stands there over what it leaves, and no more than its sewer was granted room for.
    for (var d = 0; d < D; d++) {
      let at = pDrains() + d * ${DRAIN_WORDS};
      let first = i32(pipes[at]); let stride = i32(pipes[at + 1]);
      let fr = pDrainFrame() + d * ${DRAIN_FRAME};
      let dy = pTaken() + d * ${DRAIN_DYN};
      let room = (pipes[fr] - pipes[dy]) + (pipes[fr + 1] - pipes[dy + 1]);
      if (room <= 0.0) { continue; }
      var there = 0.0;
      for (var cy = 0; cy < P_SIDE; cy++) {
        for (var cx = 0; cx < P_SIDE; cx++) { there += max(0.0, depthAt(first + cy * stride + cx) - P_LEAST); }
      }
      let take = min(min(P_STORM * h, there), room);
      if (take <= 0.0) { continue; }
      let part = take / there;
      var fouling = 0.0;
      for (var cy = 0; cy < P_SIDE; cy++) {
        for (var cx = 0; cx < P_SIDE; cx++) {
          let col = first + cy * stride + cx;
          let got = max(0.0, depthAt(col) - P_LEAST) * part;
          if (got <= 0.0) { continue; }
          fouling += got * foulAt(col);
          setDepth(col, depthAt(col) - got);
        }
      }
      pCount(dy, take);
      pCount(dy + 2, fouling);
    }
  }
  // ONE FRAME'S WORTH, once: the host says again when it wants another.
  pipes[${H_STEPS}] = 0.0;
}
`;

const bodyNow = () => (body ??= pipesBodyOf(drainRule));
const pipesWgsl = () => `
${STATE_WGSL}

@group(1) @binding(0) var<storage, read_write> pipes : array<f32>;
${bodyNow()}`;

/** What the host is handed to run its mains on the device. @see ColumnField.pipes */
export type PipePort = {
  /** The most words a network may pack to. */
  words: number;
  /** A network, whole: header, frame, the device's block as it should start, and the network. Replaces what was there. */
  load: (all: Float32Array) => void;
  /** This frame: the block the host rewrites, and how long the frame is. The pass runs once for it. */
  frame: (block: Float32Array, dt: number) => void;
  /** The device's block as last read back — upload number first — or null before the first answer. Not to be kept. */
  latest: () => Float32Array | null;
};

export type PipesPass = {
  port: PipePort;
  /** Run the pass, if the host has asked for a frame since the last. */
  encode: (enc: GPUCommandEncoder, s: GpuState) => void;
  /** Ask for the device's block back, and take whatever has arrived. Once a frame, after the frame is submitted. */
  readback: () => void;
  destroy: () => void;
};

export function createPipes(device: GPUDevice): PipesPass {
  const layout = stateLayout(device);
  const own = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }],
  });
  const pipeline = device.createComputePipeline({
    label: "pipes",
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout, own] }),
    compute: { module: shaderModule(device, pipesWgsl(), "pipes"), entryPoint: "main" },
  });
  const buffer = device.createBuffer({
    label: "pipes", size: PIPE_WORDS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const group = device.createBindGroup({ layout: own, entries: [{ binding: 0, resource: { buffer } }] });
  // THE ANSWERS, a ring of them: a readback takes a frame or three to come back and nothing waits on it.
  const ring = Array.from({ length: RING }, (_, k) => ({
    buffer: device.createBuffer({ label: `pipes back ${k}`, size: PIPE_WORDS * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    busy: false,
  }));
  let dynAt = 0, dynWords = 0, loaded = false, pending = false, dead = false;
  let answer: Float32Array | null = null;
  const port: PipePort = {
    words: PIPE_WORDS,
    load: (all) => {
      const o = pipeOffsets(all[H_NODES], all[H_LINKS], all[H_INTAKES], all[H_OUTLETS], all[H_DRAINS]);
      dynAt = o.dyn; dynWords = o.dynWords;
      // The scratch after it needs no upload: the pass writes all of it before it reads any.
      device.queue.writeBuffer(buffer, 0, all.buffer, all.byteOffset, Math.min(all.length, PIPE_WORDS) * 4);
      loaded = all[H_NODES] > 0 || all[H_DRAINS] > 0;
      pending = false;
      answer = null;
    },
    frame: (block, dt) => {
      if (!loaded || !(dt > 0)) return;
      const steps = Math.max(1, Math.ceil(dt / PIPE_STEP));
      device.queue.writeBuffer(buffer, PIPE_HEADER * 4, block.buffer, block.byteOffset, block.length * 4);
      device.queue.writeBuffer(buffer, H_STEPS * 4, new Float32Array([steps, dt / steps]));
      pending = true;
    },
    latest: () => answer,
  };
  return {
    port,
    encode: (enc, s) => {
      if (!loaded || !pending || dead) return;
      pending = false;
      const pass = beginPass(enc, s, "pipes");
      pass.setPipeline(pipeline);
      bindState(pass, s, layout);
      pass.setBindGroup(1, group);
      pass.dispatchWorkgroups(1);
      pass.end();
    },
    readback: () => {
      if (!loaded || dead || dynWords <= 0) return;
      const slot = ring.find((r) => !r.busy);
      if (!slot) return;
      slot.busy = true;
      const at = dynAt, words = dynWords;
      const enc = device.createCommandEncoder({ label: "pipes readback" });
      enc.copyBufferToBuffer(buffer, at * 4, slot.buffer, 0, words * 4);
      device.queue.submit([enc.finish()]);
      slot.buffer.mapAsync(GPUMapMode.READ, 0, words * 4).then(() => {
        // (One in the air when the network was loaded again is handed on too: it says which upload it answers,
        // and the host counts what that one delivered in its last frames. @see settleRetired)
        if (!dead) answer = new Float32Array(slot.buffer.getMappedRange(0, words * 4).slice(0));
        slot.buffer.unmap();
        slot.busy = false;
      }).catch(() => { slot.busy = false; });
    },
    destroy: () => {
      dead = true;
      buffer.destroy();
      for (const r of ring) r.buffer.destroy();
    },
  };
}

export const pipesSource = () => pipesWgsl();
export const pipesBody = () => bodyNow();
