/**
 * The materials, packed four to a word, so the texture can be COPIED into.
 *
 * The surface's shader samples material as an `r8unorm` texture — one byte a
 * column — and the solver holds it as a float like everything else in the
 * packed buffer. A buffer-to-texture copy does not convert, so material was
 * the one texture of the seven the device could not fill itself: it went on
 * being uploaded from the host every frame, which meant the host's copy had to
 * be kept current, which meant a quarter of a megabyte coming back down every
 * frame to keep it so. A quarter up and a quarter down to say what the device
 * already knew.
 *
 * So one thread packs four columns into a word, little-endian, which is the
 * order a row of `r8unorm` texels is in. Bitcast rather than converted: the
 * buffer is typed `array<f32>` and what wants writing is a bit pattern, not a
 * number, and `bitcast` is the way to say that without the float conversion
 * mangling it.
 *
 * FOUR IS FREE HERE. A map is a whole number of tiles and a tile is four
 * columns across, so a row is always a multiple of four and a word never
 * straddles two rows. If that ever stops being true this needs a remainder,
 * and the assert for it is that `cells` divides by four.
 */
import { ICE_FULL } from "../ice";
import {
  STATE_WGSL, beginPass, bindState, flatIndexWgsl, groups1d, stateLayout, type GpuState, shaderModule,} from "./state";
import { LATCH_ROW } from "../falls";

const WORKGROUP = 64;

const MATPACK_WGSL = `
${STATE_WGSL}

// NO BACKTICKS IN HERE — see the note at the top of the shared header.

fn iceStep(i: i32) -> u32 {
  if (!icedOn()) { return 0u; }
  return u32(round(15.0 * sqrt(clamp(iceAt(i) / ${ICE_FULL}, 0.0, 1.0))));
}
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  // FLAT OVER TWO DIMENSIONS where one cannot hold the words: a thousand tiles across is four million. @see groups1d
  let n = ${flatIndexWgsl(WORKGROUP)};
  // FOUR BYTES TO A WORD, which is the texel's width and not the tile's — this
  // four has nothing to do with COLUMNS_PER_TILE and must not follow it.
  let i = n * 4;
  // THE LAST PARTIAL WORD IS DROPPED, and on every shape this runs on there is
  // no partial word to drop: a column count is a tile count times
  // COLUMNS_PER_TILE, so it is a multiple of four before it is anything else.
  // The host asserts it rather than leaving this comparison to decide it
  // quietly. @see createMatpack
  if (i + 3 >= nx() * ny() * slots()) { return; }
  // materialAt returns the index as a u32 already; masked because a texel is a
  // byte and a material out of range would spill into its neighbour rather
  // than merely being wrong about itself.
  // AND ITS ICE IN THE BYTE'S TOP HALF: how thick, in sixteen steps, the thin ones closest together — a material
  // is under sixteen, and the picture reads both from the one texel. The twin of iceByte in fluid/ice.
  let a = (materialAt(i) & 15u) | (iceStep(i) << 4u);
  let b = (materialAt(i + 1) & 15u) | (iceStep(i + 1) << 4u);
  let c = (materialAt(i + 2) & 15u) | (iceStep(i + 2) << 4u);
  let d = (materialAt(i + 3) & 15u) | (iceStep(i + 3) << 4u);
  setMatByte(n, a | (b << 8u) | (c << 16u) | (d << 24u));
}

// AND THE FALL LATCH, the same way: four edges to a word, a byte each, 255
// for falling so the texture reads one. Every word of the field is written,
// the padding past the last edge with noughts, so a row the copy takes whole
// never carries last frame's tail. See LATCH_ROW in fluid/falls.
@compute @workgroup_size(${WORKGROUP})
fn latch(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) nwg: vec3<u32>) {
  let n = ${flatIndexWgsl(WORKGROUP)};
  let edges = nx() * ny() * 2 * slots() * slots();
  // (Threads past the field's last word, where the dispatch is rounded up over two dimensions, write nothing.)
  if (n >= ((edges + ${LATCH_ROW - 1}) / ${LATCH_ROW}) * ${LATCH_ROW / 4}) { return; }
  var word = 0u;
  for (var j = 0; j < 4; j = j + 1) {
    let k = n * 4 + j;
    if (k < edges && fallingAt(k) > 0.5) { word = word | (255u << u32(j * 8)); }
  }
  setFallByte(n, word);
}
`;

export type MatpackPass = {
  encode: (enc: GPUCommandEncoder, s: GpuState) => void;
  /** The fall latch, packed for the renderer's texture of it. @see latch */
  encodeLatch: (enc: GPUCommandEncoder, s: GpuState) => void;
  layout: GPUBindGroupLayout;
};

export function createMatpack(device: GPUDevice): MatpackPass {
  const layout = stateLayout(device);
  const module = shaderModule(device, MATPACK_WGSL, "matpack");
  const pipeline = device.createComputePipeline({
    label: "matpack",
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    compute: { module, entryPoint: "main" },
  });
  const latchPipeline = device.createComputePipeline({
    label: "matpack:latch",
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    compute: { module, entryPoint: "latch" },
  });
  return {
    layout,
    encode: (enc, s) => {
      // THE TAIL IS NOT PACKED. The shader drops the last partial word rather
      // than masking it, so a cell count that is not a multiple of four leaves
      // up to three columns' material at whatever the texture last held — and
      // the map would draw those three in the wrong fluid, once, somewhere in
      // the last row, which is not a thing anybody would find by looking.
      //
      // It cannot happen: a column count is a tile count times
      // COLUMNS_PER_TILE, so the product is a multiple of four before it is
      // anything else. Asserted rather than assumed, because the assumption
      // was doing the work and nothing said so.
      if (import.meta.env.DEV && (s.nx * s.ny) % 4 !== 0) {
        throw new Error(
          `matpack: ${s.nx}x${s.ny} is ${(s.nx * s.ny) % 4} columns past a whole`
          + " word, and the tail would keep the material it last held",
        );
      }
      const words = Math.ceil((s.nx * s.ny * s.layers) / 4);
      const pass = beginPass(enc, s, "matpack");
      pass.setPipeline(pipeline);
      bindState(pass, s, layout);
      pass.dispatchWorkgroups(...groups1d(words, WORKGROUP));
      pass.end();
    },
    encodeLatch: (enc, s) => {
      // Every word of the field, padding and all. @see latch
      const words = s.length.fallByte;
      const pass = beginPass(enc, s, "matpack");
      pass.setPipeline(latchPipeline);
      bindState(pass, s, layout);
      pass.dispatchWorkgroups(...groups1d(words, WORKGROUP));
      pass.end();
    },
  };
}

export const matpackSource = () => MATPACK_WGSL;
