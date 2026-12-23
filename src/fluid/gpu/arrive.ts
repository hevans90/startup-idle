/**
 * What the host put in, added to what the device has.
 *
 * The first thing a frame does, and the reason the device can run ahead of the
 * host at all. Everything on this side that makes water — a spring, a pipe,
 * the brush, a drop landing out of the drip list — writes into the host's copy
 * of the field, and that copy is up to three frames behind the device because
 * that is what a readback costs. Sending it back as a STATE would rewind the
 * device to whatever it was three frames ago, every frame, for ever. Sent as
 * the DIFFERENCE since the host last looked, it lands correctly on whatever
 * the device holds now, and nobody has to wait for anybody.
 *
 * `addWater` is the rule being mirrored here, and it is mirrored rather than
 * shared because the host's copy of it has already run — this is the same
 * arithmetic applied a second time, to a different number.
 *
 * ONE THREAD PER ARRIVAL, not per column, and the list is COALESCED before it
 * gets here: two writes to one cell in a frame arrive as one entry. That is
 * what makes this safe without an atomic — every thread owns its cell alone —
 * and it is why the accumulator on the host side is per cell with a list of
 * which cells were touched, rather than an append-only log.
 */
import {
  STATE_WGSL, beginPass, bindState, stateLayout, type GpuState, shaderModule,} from "./state";

const WORKGROUP = 64;

const ARRIVE_WGSL = `
${STATE_WGSL}

// NO BACKTICKS IN HERE — see the note at the top of the shared header.

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let n = i32(gid.x);
  if (n >= arriveCount()) { return; }
  // A SLOT INDEX, NOT A COLUMN ONE. The host writes water into the storey it
  // is pouring on — a bridge takes it on the deck — and the bound here was
  // one map of columns, so everything aimed at an upper storey was dropped
  // silently. What that looked like: the solver ran, the picture was right,
  // and water poured on a span vanished on the frame the device answered.
  let i = i32(arriveAt(n, 0));
  if (i < 0 || i >= nx() * ny() * slots()) { return; }
  let cell = i % (nx() * ny());
  let x = cell % nx();
  let y = cell / nx();

  // The fluxes first, because a crater is a flux and it arrives with its
  // water rather than after it. On the plane the host wrote them to, which
  // for a slot is that slot's own plane against itself.
  let e = pairBase(i / (nx() * ny()), i / (nx() * ny())) + cell;
  let ax = arriveAt(n, 2);
  let ay = arriveAt(n, 3);
  if (ax != 0.0) { setFx(e, fxAt(e) + ax); }
  if (ay != 0.0) { setFy(e, fyAt(e) + ay); }

  let d = arriveAt(n, 1);
  if (d == 0.0) { return; }
  // Never below nothing, which is what addWater guarantees on the host: a
  // drain that asks for more than is there takes what is there.
  let next = max(0.0, depthAt(i) + d);
  // A column takes the arriving material only where water arrived, which is
  // the same test addWater makes, and loses it when it runs dry.
  let mat = arriveAt(n, 4);
  // WHAT ARRIVES MIXES IN: the fouling material at full strength, the clean
  // one at none, anything else at what is already there. @see addWater
  if (d > 0.0 && next > 0.0) {
    let was = foulAt(i);
    let came = select(select(was, 0.0, mat == 1.0), 1.0, mat == 2.0);
    // (With all of the column's water, its ice and what is parked under a sheet too. As addWater.)
    var had = depthAt(i);
    if (icedOn()) { had = had + iceAt(i) + underAt(i); }
    setFoul(i, (was * had + came * d) / (had + d));
  }
  if (d > 0.0 && mat != 0.0) { setMaterial(i, mat); }
  // (Poured on a sheet it lies on top, on less it breaks through: what actually came, as the host counts it.
  // @see ontoIce)
  // (Taken from under a sheet too, once what is on it has gone: an intake under the ice draws on. As addWater.)
  if (d < 0.0 && d > -1.0e5 && icedOn() && underAt(i) > 0.0) {
    let short = -(depthAt(i) + d);
    if (short > 0.0) { setUnder(i, max(0.0, underAt(i) - short)); }
  }
  let came = next - depthAt(i);
  var into = next;
  if (came > 0.0) { into = depthAt(i) + ontoIce(i, came, false); }
  setDepth(i, into);
  // (A column emptied — something solid put where its water was — loses its ice with it. See emptyColumn.)
  // (Dry on top of a sheet, or frozen to the bed, it still has water, and that water its fouling.)
  if (next <= 0.0) { if (d <= -1.0e5 || !icedOn() || (iceAt(i) <= 0.0 && underAt(i) <= 0.0)) { setFoul(i, 0.0); } if (d <= -1.0e5) { setIce(i, 0.0); setUnder(i, 0.0); } if (d <= -1.0e5 || !icedOn() || iceAt(i) <= 0.0) { setMaterial(i, 0.0); } }
  // (What is drawn of it, again, now its ice is settled. See setDepth.)
  if (d <= -1.0e5) { setDepth(i, next); }

  // AND IT JOINS THE ACTIVE BOX. A spring on dry ground is the one thing that
  // can put water where the reduction has never looked, and a box that does
  // not know about it is a spring that does not run until something else
  // wakes the region up.
  if (next > 0.0) {
    atomicMin(&reduce[0], x);
    atomicMin(&reduce[1], y);
    atomicMax(&reduce[2], x);
    atomicMax(&reduce[3], y);
  }
}
`;

export type ArrivePass = {
  encode: (enc: GPUCommandEncoder, s: GpuState, count: number) => void;
  layout: GPUBindGroupLayout;
};

export function createArrive(device: GPUDevice): ArrivePass {
  const layout = stateLayout(device);
  const pipeline = device.createComputePipeline({
    label: "arrive",
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    compute: {
      module: shaderModule(device, ARRIVE_WGSL, "arrive"),
      entryPoint: "main",
    },
  });
  return {
    layout,
    encode: (enc, s, count) => {
      if (count <= 0) return;
      const pass = beginPass(enc, s, "arrive");
      pass.setPipeline(pipeline);
      bindState(pass, s, layout);
      pass.dispatchWorkgroups(Math.ceil(count / WORKGROUP));
      pass.end();
    },
  };
}

export const arriveSource = () => ARRIVE_WGSL;
