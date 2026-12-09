import { fieldWater } from "./water-mode";
import { groundMode } from "./ground-mode";
import { PIECE } from "./water-piece";
import { FALL_STOP, LATCH_ROW } from "../../fluid/falls";
import { OPEN_SKY } from "../../fluid/slots";
import { flatIndexWgsl, groups1d, shaderModule } from "../../fluid/gpu/state";
import { stampsNow } from "../debug/gpu-stamps";
/**
 * WHICH QUADS ARE WORTH DRAWING, gathered once a frame.
 *
 * The water mesh emits five quads for every column of every band — three
 * hundred and twenty seven thousand a frame on a sixty four square map — and
 * about sixty five thousand of them draw anything. The rest collapse their
 * four corners onto a point, which makes no fragments and costs four vertex
 * invocations all the same. Timed on the device's own clocks, that is the
 * whole of the frame: the render pass is three milliseconds of having the
 * hundred and twenty seven draws at all plus eleven and a half PROPORTIONAL
 * to the quad count, against a third of a millisecond with the water hidden,
 * and quartering the pixels does not move it.
 *
 * So this walks the columns, asks {@link quadDraws} the same question the
 * vertex shader asks, and writes the ones that survive into a per-band list.
 * The band then draws that many instances instead of all of them.
 *
 * FROM THE TEXTURES, not from the solver's buffer, and that is what keeps the
 * rule single. `cornerRuleSource` and `quadRuleSource` are written against a
 * handful of functions — `inside`, `depthAt`, `groundAt`, `dryDepth`,
 * `fallMin` and the rest — and the vertex shader answers them from these same
 * textures: the depth and the ground, and since storeys and the fall latch,
 * the roof, the brink and `uFalling` beside them. Answering them from the
 * packed field instead would mean a second spelling of the rule and a second
 * answer to disagree with the first.
 *
 * THE ORDER IS WHATEVER THE ATOMIC GAVE OUT. Nothing downstream cares: a quad
 * carries its own column and part, so the list is a set and not a sequence.
 */
import { brinkRuleSource, cornerRuleSource } from "./corner-rule";
import { quadRuleSource } from "./quad-rule";
import { sheetGroupSource } from "./sheet-group";

const WORKGROUP = 64;

/**
 * Bands gathered beyond those on screen, above and below. A band's count
 * reaches its mesh a frame late, so one that scrolls in having not been
 * gathered would draw only its spare for a frame; this many bands is more
 * than a frame of any pan. @see roomFor
 */
export const BAND_MARGIN = 8;

/** Quads a column gets. The twin of `PARTS` in `water-gpu`. */
const PARTS = 5;
/**
 * Columns a side of a block the gathering asks "any water here?" of. No smaller than the furthest a quad is
 * drawn from a wet column — a fall's reach down a face and a column more — since a block's neighbours are all
 * that is looked at. @see blockNear, POUR_REACH
 */
const BLOCK = 16;

const QUADS_WGSL = (drawdown: number) => `
struct Say {
  dims: vec4<i32>,        // nx, ny, columns per tile, tiles high
  a: vec4<f32>,           // dryDepth, fallMin, faces on, slots
  b: vec4<f32>,           // brink texture filled, fall latch fresh, the screen's tx - ty from, to
  c: vec4<i32>,           // where the roofed tier's list begins (0: one tier), bands, zoomed out, culled to the screen
  d: vec4<i32>,           // the bands to gather, first and last, when culled; cheap gradient; the water as one smooth field
  e: vec4<i32>,           // the corner table's row, whether it is kept, the water as one smooth field, deck slots
  f: vec4<i32>,           // tiles a side of a block of the slots' table, blocks across, spare, spare
};
@group(0) @binding(0) var<uniform> say : Say;
@group(0) @binding(1) var uDepth : texture_2d<f32>;
@group(0) @binding(2) var uGround : texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> list : array<u32>;
@group(0) @binding(4) var<storage, read_write> counts : array<atomic<u32>>;
// WHERE EACH BAND'S SLICE STARTS, and how long it is. The list used to be a
// rectangle with the widest band's stride, which is two copies of the map in a
// texture that can only address one. @see quadList
@group(0) @binding(5) var<storage, read> slice : array<vec2<u32>>;
// The underside of whatever is over a slot, or the open sky. See fluid/slots.
@group(0) @binding(6) var uRoof : texture_2d<f32>;
// How hard each slot is leaving, worked out once a frame. See brink-gpu.
@group(0) @binding(7) var uBrink : texture_2d<f32>;
// Which edges the solver says are falling. See water-gpu's latchAt.
@group(0) @binding(8) var uFalling : texture_2d<f32>;
// WHETHER EACH TILE IS ONE FLAT PIECE OF ONE SHEET, per storey, worked out
// by the tiles stage below and read by main. @see tiles
@group(0) @binding(9) var<storage, read_write> tileFlat : array<u32>;
// WHERE MAIN MARKS, at each quad's own index, for compact to squeeze into the
// list. Two buffers and not one, so the squeeze can run in parallel: in place,
// a thread writing its entries down the band would land on slots a thread
// before it had not read yet. @see compact
@group(0) @binding(10) var<storage, read_write> marks : array<u32>;
// WHICH CORNERS OF THE SMOOTH FIELD A QUAD KEPT HERE WILL READ, for the corner table to work out and no others.
// @see water-gpu's cornerTableSource
@group(0) @binding(11) var<storage, read_write> need : array<atomic<u32>>;
fn needCorner(vx: i32, vy: i32) { atomicStore(&need[vy * say.e.x + vx], 1u); }
// AND THE DECK TABLE'S QUADS: every quad but the smooth field's surface a slot, its list entry pointing there.
// @see water-gpu's deckCorner
@group(0) @binding(12) var<storage, read_write> deckAt : array<u32>;
// [0] how many, from [4] each slot's band
@group(0) @binding(13) var<storage, read_write> deckMeta : array<atomic<u32>>;
fn listEntry(id: u32, band: i32, tier: u32) -> u32 {
  if (say.e.w <= 0) { return id; }
  let q = i32(id & 0x03ffffffu) - 1;
  let L = slots();
  // (The smooth field's surface is the corner table's; every other quad takes a slot, and the deck rule's surfaces
  // and the slim draw's rare quads are worked out in it. @see water-gpu's rareTable)
  if ((q / L) % ${PARTS} == 2 && q % L == 0 && say.e.z > 0) { return id; }
  let s = atomicAdd(&deckMeta[0], 1u);
  if (s >= u32(say.e.w)) { return id; }
  deckAt[s] = id;
  atomicStore(&deckMeta[4u + s], u32(band) | (tier << 16u));
  return s | 0x80000000u;
}

// NO BACKTICKS IN HERE — a backtick in a comment ends the template literal.

fn nx() -> i32 { return say.dims.x; }
fn ny() -> i32 { return say.dims.y; }
fn dryDepth() -> f32 { return say.a.x; }
// As one smooth field, a dry column beside water draws a surface too. @see quad-rule's skirtAt, water-mode
fn skirtOn() -> bool { return say.d.w > 0; }
// (On ground drawn as one continuous surface, 2, every column is of a piece with the one beside it, however steep.)
fn onePiece(g: f32, gq: f32) -> bool { return say.d.w > 1 || abs(g - gq) < ${PIECE}; }
fn fallMin() -> f32 { return say.a.y; }
fn fallStop() -> f32 { return ${FALL_STOP}.0; }
// How many STOREYS a column has, and where a storey's plane of rows begins.
// See water-gpu, where the layout is argued.
fn slots() -> i32 { return i32(say.a.w); }
fn slotRow(y: i32, a: i32) -> i32 { return a * ny() + y; }
fn inside(x: i32, y: i32) -> bool {
  return x >= 0 && y >= 0 && x < nx() && y < ny();
}
fn depthAt(x: i32, y: i32, a: i32) -> f32 {
  return textureLoad(uDepth, vec2<i32>(x, slotRow(y, a)), 0).r;
}
fn groundAt(x: i32, y: i32, a: i32) -> f32 {
  return textureLoad(uGround, vec2<i32>(x, slotRow(y, a)), 0).r;
}
fn roofAt(x: i32, y: i32, a: i32) -> f32 {
  return textureLoad(uRoof, vec2<i32>(x, slotRow(y, a)), 0).r;
}
// A corner's contributors as a bitmask — see water-gpu's twin, where the two
// spellings are argued. This pass shares the corner rule with the vertex
// shader and so has to group water exactly as it does. @see render/sheet-group
// IS THERE WATER HERE. One spelling of the one threshold, because there used
// to be several and they drifted: a run at moving the cutoff changed some of
// them and not the others, and what that made was a column feeding a corner's
// HEIGHT but not its alpha — a hole with extra steps, on the device only, that
// the mesh builder could not reproduce. @see wetRule
fn wet(d: f32) -> bool { return d > dryDepth(); }
fn bitOf(k: i32) -> i32 { return 1i << u32(k); }
fn bitAt(m: i32, k: i32) -> i32 { return (m >> u32(k)) & 1; }
fn brinkOn() -> bool { return say.b.x > 0.5; }
// Whether the solver's latch says this edge is already falling — water-gpu's
// twin, where the packing and the fallback are argued. This pass groups water
// exactly as the vertex shader does, so it has to ask the same bar.
fn latchAt(x: i32, y: i32, axis: i32, a: i32, b: i32) -> bool {
  if (say.b.y < 0.5) { return false; }
  let k = ((a * slots() + b) * nx() * ny() + y * nx() + x) * 2 + axis;
  return textureLoad(uFalling, vec2<i32>(k % ${LATCH_ROW}, k / ${LATCH_ROW}), 0).r > 0.0;
}

${brinkRuleSource("wgsl")}
// Read where the brink pass has been, run where it has not — this pass shares
// the corner rule with the vertex shader and has to answer it the same way.
// @see brink-gpu
fn atBrink(cx: i32, cy: i32, a: i32) -> f32 {
  if (brinkOn()) { return textureLoad(uBrink, vec2<i32>(cx, slotRow(cy, a)), 0).r; }
  return brinkCalc(cx, cy, a);
}
${sheetGroupSource("wgsl")}
${cornerRuleSource("wgsl", drawdown)}
${quadRuleSource("wgsl")}

@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  // FLAT OVER TWO DIMENSIONS where one cannot hold the quads. @see groups1d
  let n = ${flatIndexWgsl(WORKGROUP)};
  let L = slots();
  let cells = nx() * ny();
  if (n >= cells * ${PARTS} * L) { return; }
  // A PART, A STOREY AND A COLUMN, unpacked exactly as the vertex shader
  // packs it — see water-gpu's mainVertex. The two have to agree to the
  // number or this pass hands the mesh the id of a different quad.
  let part = n % ${PARTS};
  let cell = n / ${PARTS};
  let a = cell % L;
  let i = cell / L;
  let cx = i % nx();
  let cy = i / nx();

  // EVERY CHEAP NO BEFORE THE DEAR ONE. quadDraws runs the corner rule four
  // times for a side face, and this asked it of every quad on the map before
  // asking whether the quad was on screen, or was a zoomed-out tile's fifteen
  // surfaces that are thrown away regardless. On a flooded 204 tile map that
  // was 53 ms a frame. Each test below is the same test it was, moved ahead.
  //
  // WHICH BAND, AND WHICH QUAD OF IT. Both are the vertex shader's own
  // arithmetic run backwards: a band is the diagonal the tile sits on, and a
  // quad is its tile's place along that diagonal, then the column within the
  // tile, then the part.
  // NO WATER ANYWHERE NEAR, and there is nothing to ask. @see blockNear
  if (!nearWater(cx, cy)) { return; }
  let cpt = say.dims.z;
  let tx = cx / cpt;
  let ty = cy / cpt;
  let band = tx + ty;
  // ABOVE AND BELOW THE SCREEN. The bands there are not drawn, so their quads
  // are not wanted — with a margin, because a band's count reaches its mesh a
  // frame late, and one that scrolls in ungathered would draw short. @see
  // BAND_MARGIN
  if (say.c.w > 0 && (band < say.d.x || band > say.d.y)) { return; }
  let tx0 = max(0, band - (say.dims.w - 1));
  let tileIdx = tx - tx0;
  let sub = (cy % cpt) * cpt + (cx % cpt);
  // PART OUTSIDE STOREY, which is the vertex shader's packing and, because a
  // band draws its list in order, the painter's order too. @see water-gpu
  let quad = ((tileIdx * cpt * cpt + sub) * ${PARTS} + part) * L + a;

  let here = slice[band];
  // WHERE IN ITS BAND'S STRETCH THE TILE'S SLOTS ARE, by the table kept after the bands' pairs: an entry for each
  // block of tiles and each band that crosses it — where the block's first tile on that band has its slots — and
  // none for a block with no water near it, whose quads have nowhere to go and are not looked at. A band's stretch
  // was room for every tile on it, wet or dry: 19 MB of marks and as much of list on a map of a thousand tiles.
  // @see water-gpu quadLayout
  let T = say.f.x;
  let bX = tx / T;
  let bY = ty / T;
  let entry = (bY * say.f.y + bX) * (2 * T - 1) + (band - (bX + bY) * T);
  let pair = slice[u32(say.c.y) + u32(entry >> 1u)];
  let base = select(pair.x, pair.y, (entry & 1) == 1);
  if (base == 0xffffffffu) { return; }
  let txFirst = max(bX * T, band - min(bY * T + T - 1, say.dims.w - 1));
  let slot = base + u32((((tx - txFirst) * cpt * cpt + sub) * ${PARTS} + part) * L + a);
  if (slot >= here.y) { return; }
  // OFF THE SIDES OF THE SCREEN. A band is a diagonal of the map and the
  // camera culls whole bands above and below it — but a visible band on a big
  // map runs the map's whole width, and a tile's x on screen is tx - ty and
  // nothing else, whatever its height. @see cullFor
  if (say.c.w > 0) {
    let across = f32(tx - ty);
    if (across < say.b.z || across > say.b.w) { return; }
  }
  // ZOOMED OUT, A FLAT TILE IS ONE QUAD. Its first column's surface stands
  // for all sixteen, marked so the vertex shader spans the tile; the other
  // fifteen surfaces are not drawn. @see tiles, water-gpu's tileQuad
  var whole = 0u;
  if ((say.c.z & 1) > 0 && part == 2) {
    let tw = nx() / cpt;
    if (tileFlat[(ty * tw + tx) * L + a] == 1u) {
      if (sub != 0) { return; }
      whole = 1u;
    }
  }
  if (!quadDraws(cx, cy, part, cpt, say.a.z > 0.5, a)) { return; }
  // (The corners of the column the quad belongs to — the one behind, for a face filed forward — or of its whole tile.)
  if (say.e.y > 0 && a == 0 && skirtOn()) {
    var ox = cx; var oy = cy;
    if (part <= 1) { ox = cx - select(0, 1, part == 0); oy = cy - select(1, 0, part == 0); }
    let span = select(1, cpt, whole == 1u);
    needCorner(ox, oy); needCorner(ox + span, oy); needCorner(ox, oy + span); needCorner(ox + span, oy + span);
  }
  // WHICH TIER DRAWS IT, asked exactly as the vertex shader's gate asks it:
  // of the column the quad HANGS OFF, which for a far-edge face is the column
  // behind. Marked in the top bit, and sorted into the roofed tier's own list
  // by compact, so neither tier's mesh runs a vertex shader on a quad only to
  // throw it away. @see QuadList.second, water-gpu's roofedTier
  var roofed = 0u;
  if (say.c.x > 0) {
    let back = part <= 1;
    let ocx = cx - select(0, select(0, 1, part == 0), back);
    let ocy = cy - select(0, select(1, 0, part == 0), back);
    if (inside(ocx, ocy) && roofAt(ocx, ocy, a) < ${OPEN_SKY}.0) { roofed = 1u; }
  }
  // AT ITS OWN INDEX, not at the next free slot.
  //
  // This used to claim a slot with an atomicAdd, which is the obvious way to
  // compact a list and is WRONG HERE, because the order threads arrive in is
  // not the order anything else in this system uses. The water is translucent,
  // so two quads that overlap blend differently depending on which is drawn
  // first — and with an atomic the permutation is fresh every frame. Read the
  // list back twice on a scene with the clock STOPPED and 13,826 of its 14,258
  // filled slots hold a different quad the second time, in pairwise swaps. On
  // screen that is a faint shimmer along the overlaps that never settles, and
  // it is why the pixel comparison could not be made to pass with the
  // gathering on: 47 pixels one run, 78 the next, against nought for the
  // ungathered identity order.
  //
  // So the mark goes at the quad's own place and compact() squeezes the gaps
  // out IN ORDER, which is the order the mesh builder pushes its quads in and
  // the order the ungathered path draws them in. @see compact
  //
  // STORED ONE HIGHER, so that a slot nothing marked reads as empty rather
  // than as quad nought. @see quadCap
  // And a surface to shade cheaply, when its tiles are small on screen.
  // @see GRAD_TILE_PX
  let cheap = select(0u, 1u, say.d.z == 1 && part == 2);
  marks[here.x + slot] = u32(quad + 1) | (roofed << 31u) | (whole << 30u) | (cheap << 29u);
}

// A THREAD PER BLOCK of ${BLOCK} columns a side: whether any column of it, on any storey, holds water. Then, a
// thread per block again: whether it or any block round it does. Kept past the tiles' flags in the same
// buffer. Nothing of the water is drawn further from a wet column than a fall's reach and a skirt — nine
// columns — so a column whose block has no water near it has no quad, and main is told so by one load
// before it asks anything dearer. On a thousand tiles with a river down it that is nearly every column.
// @see nearWater, POUR_REACH
fn blocksAcross() -> i32 { return (nx() + ${BLOCK - 1}) / ${BLOCK}; }
fn blocksDown() -> i32 { return (ny() + ${BLOCK - 1}) / ${BLOCK}; }
fn blockBase() -> i32 { return (nx() / say.dims.z) * (ny() / say.dims.z) * slots(); }
fn nearWater(cx: i32, cy: i32) -> bool {
  return tileFlat[blockBase() + blocksAcross() * blocksDown() + (cy / ${BLOCK}) * blocksAcross() + cx / ${BLOCK}] != 0u;
}

@compute @workgroup_size(${WORKGROUP})
fn blockWet(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  let n = ${flatIndexWgsl(WORKGROUP)};
  if (n >= blocksAcross() * blocksDown()) { return; }
  let x0 = (n % blocksAcross()) * ${BLOCK};
  let y0 = (n / blocksAcross()) * ${BLOCK};
  var any = 0u;
  for (var a = 0; a < slots() && any == 0u; a = a + 1) {
    for (var y = y0; y < min(ny(), y0 + ${BLOCK}) && any == 0u; y = y + 1) {
      for (var x = x0; x < min(nx(), x0 + ${BLOCK}); x = x + 1) {
        if (depthAt(x, y, a) > 0.0) { any = 1u; break; }
      }
    }
  }
  tileFlat[blockBase() + n] = any;
}

@compute @workgroup_size(${WORKGROUP})
fn blockNear(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  let n = ${flatIndexWgsl(WORKGROUP)};
  let count = blocksAcross() * blocksDown();
  if (n >= count) { return; }
  let bx = n % blocksAcross();
  let by = n / blocksAcross();
  var any = 0u;
  for (var k = 0; k < 9; k = k + 1) {
    let qx = bx + k % 3 - 1;
    let qy = by + k / 3 - 1;
    if (qx < 0 || qy < 0 || qx >= blocksAcross() || qy >= blocksDown()) { continue; }
    if (tileFlat[blockBase() + qy * blocksAcross() + qx] != 0u) { any = 1u; }
  }
  tileFlat[blockBase() + count + n] = any;
}

// ONE THREAD PER TILE PER STOREY: whether all sixteen of its columns are one
// flat piece of one sheet, so that zoomed out, where a column is a pixel or
// less, the tile can be drawn as a single quad. Every column shows; all are
// in the same tier; and every pair of neighbours inside the tile is joined
// with no fall between them — the corner rule's own tests. A tile with a
// shore, a lip or a roof edge in it is drawn column by column as ever.
// @see water-gpu's LOD_TILE_PX
@compute @workgroup_size(${WORKGROUP})
fn tiles(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(num_workgroups) nwg: vec3<u32>,
) {
  let n = ${flatIndexWgsl(WORKGROUP)};
  let L = slots();
  let cpt = say.dims.z;
  let tw = nx() / cpt;
  let th = ny() / cpt;
  if (n >= tw * th * L) { return; }
  let a = n % L;
  let t = n / L;
  let x0 = (t % tw) * cpt;
  let y0 = (t / tw) * cpt;
  // Only the tiles of the bands main gathers. @see BAND_MARGIN
  if (say.c.w > 0) {
    let band = t % tw + t / tw;
    if (band < say.d.x || band > say.d.y) { return; }
  }
  var flat = 1u;
  let roofed = roofAt(x0, y0, a) < ${OPEN_SKY}.0;
  for (var k = 0; k < cpt * cpt; k = k + 1) {
    let x = x0 + k % cpt;
    let y = y0 + k / cpt;
    let d = depthAt(x, y, a);
    let g = groundAt(x, y, a);
    let r = roofAt(x, y, a);
    if (!(wet(d) && g + d < r) || (r < ${OPEN_SKY}.0) != roofed) { flat = 0u; break; }
    // East and south, inside the tile.
    for (var e = 0; e < 2; e = e + 1) {
      let jx = x + select(0, 1, e == 0);
      let jy = y + select(1, 0, e == 0);
      if (jx >= x0 + cpt || jy >= y0 + cpt) { continue; }
      let dj = depthAt(jx, jy, a);
      let gj = groundAt(jx, jy, a);
      let rj = roofAt(jx, jy, a);
      if (min(r, rj) <= max(g, gj)) { flat = 0u; break; }
      let drop = max(g - min(gj + dj, rj), gj - min(g + d, r));
      if (drop >= fallStop()) { flat = 0u; break; }
    }
    if (flat == 0u) { break; }
  }
  tileFlat[n] = flat;
}

// A WORKGROUP PER BAND, squeezing that band's marks down to the front of its
// stretch of the list, in order.
//
// It was ONE THREAD per band walking the band's whole range, which its own
// note said would want revisiting on a bigger map: 127 threads each looping
// through ten thousand slots, and then again zeroing the tail, cost 1.6 ms a
// frame on a 64 tile map — more than the rest of the solver put together, and
// unseen, because this pass was the one nobody had put a timestamp on.
//
// Now each of the 64 threads takes a contiguous chunk of the band, counts the
// marks in it, the counts are summed into offsets in workgroup memory, and
// each thread writes its chunk's entries from its offset. Contiguous chunks
// and an ordered sum, so the list comes out in exactly the order the serial
// walk made — which matters, because the water is translucent and two quads
// that overlap blend by which is drawn first. @see main
//
// Out of marks and into list. The marks are put out as they are read, and the
// tail the band held past this frame's count is zeroed by its count of last frame.
var<workgroup> openFrom : array<u32, ${WORKGROUP}>;
var<workgroup> roofFrom : array<u32, ${WORKGROUP}>;
var<workgroup> openN : u32;
var<workgroup> roofN : u32;

@compute @workgroup_size(${WORKGROUP})
fn compact(
  @builtin(workgroup_id) wid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  // BANDS GATHERED AS ONE, far out: a group of them is one list, in band order, drawn by its last band, and each
  // entry says how many bands back of that one its own is. One band a group, close in. @see bandsAsOne
  let K = max(1, say.c.z >> 8);
  let nb = say.c.y;
  let first = i32(wid.x) * K;
  if (first >= nb) { return; }
  let band = min(nb - 1, first + K - 1);
  let here = vec2<u32>(slice[first].x, slice[band].x + slice[band].y - slice[first].x);
  let was = atomicLoad(&counts[band]);
  var wasRoofed = 0u;
  if (say.c.x > 0) { wasRoofed = atomicLoad(&counts[say.c.y + band]); }
  workgroupBarrier();
  if (say.c.w > 0 && (band < say.d.x || first > say.d.y)) {
    for (var k = u32(lid.x); k < was; k = k + ${WORKGROUP}u) { list[here.x + k] = 0u; }
    for (var k = u32(lid.x); k < wasRoofed; k = k + ${WORKGROUP}u) { list[u32(say.c.x) + here.x + k] = 0u; }
    if (lid.x == 0u) {
      atomicStore(&counts[band], 0u);
      if (say.c.x > 0) { atomicStore(&counts[say.c.y + band], 0u); }
    }
    return;
  }
  let cap = i32(here.y);
  let t = i32(lid.x);
  let per = (cap + ${WORKGROUP - 1}) / ${WORKGROUP};
  let s0 = min(cap, t * per);
  let s1 = min(cap, s0 + per);
  // THE ROOFED ONES TO THEIR OWN LIST, in the same order, and the rest to the
  // front of this one. @see QuadList.second
  let second = u32(max(say.c.x, 0));
  var o = 0u;
  var r = 0u;
  for (var k = s0; k < s1; k = k + 1) {
    let v = marks[here.x + u32(k)];
    if (v == 0u) { continue; }
    if ((v >> 31u) == 1u) { r = r + 1u; } else { o = o + 1u; }
  }
  openFrom[t] = o;
  roofFrom[t] = r;
  workgroupBarrier();
  // Sixty four numbers: summed by one thread, which is nothing beside a band.
  if (t == 0) {
    var so = 0u;
    var sr = 0u;
    for (var j = 0; j < ${WORKGROUP}; j = j + 1) {
      let a = openFrom[j];
      let b = roofFrom[j];
      openFrom[j] = so;
      roofFrom[j] = sr;
      so = so + a;
      sr = sr + b;
    }
    openN = so;
    roofN = sr;
  }
  workgroupBarrier();
  var w = openFrom[t];
  var rr = roofFrom[t];
  // (Whose band slot k is: the group's slices lie end to end.)
  var at = first;
  var end = i32(slice[at].x + slice[at].y - here.x);
  for (var k = s0; k < s1; k = k + 1) {
    let v = marks[here.x + u32(k)];
    if (v == 0u) { continue; }
    marks[here.x + u32(k)] = 0u;
    while (k >= end && at < band) { at = at + 1; end = i32(slice[at].x + slice[at].y - here.x); }
    let id = (v & 0x7fffffffu) | (u32(band - at) << 26u);
    if ((v >> 31u) == 1u) {
      list[second + here.x + rr] = listEntry(id, at, 1u);
      rr = rr + 1u;
    } else {
      list[here.x + w] = listEntry(id, at, 0u);
      w = w + 1u;
    }
  }
  // And the tail it held last frame past what it holds now, a thread's share each.
  for (var k = openN + (u32(t) + ${WORKGROUP}u - openN % ${WORKGROUP}u) % ${WORKGROUP}u; k < was; k = k + ${WORKGROUP}u) { list[here.x + k] = 0u; }
  for (var k = roofN + (u32(t) + ${WORKGROUP}u - roofN % ${WORKGROUP}u) % ${WORKGROUP}u; k < wasRoofed; k = k + ${WORKGROUP}u) { list[second + here.x + k] = 0u; }
  if (t == 0) {
    atomicStore(&counts[band], openN);
    if (second > 0u) { atomicStore(&counts[say.c.y + band], roofN); }
  }
}
`;

export type QuadsPass = {
  /** Clear last frame's list, then gather this one's. */
  encode: (enc: GPUCommandEncoder, cells: number) => void;
  layout: GPUBindGroupLayout;
  bind: (
    depth: GPUTextureView, ground: GPUTextureView, roof: GPUTextureView,
    brink: GPUTextureView, falling: GPUTextureView,
    need?: GPUBuffer | null, needRow?: number,
    decks?: { at: GPUBuffer; meta: GPUBuffer; slots: number; field: boolean } | null,
  ) => void;
  /** Where the ids go, for the copy into the shader's texture. */
  /** The list as gathered. Another buffer after {@link relay} has made it longer. */
  list: GPUBuffer;
  counts: GPUBuffer;
  /** Another layout of the slots, and how many there is room for: the list and the marks made again if that is more. */
  relay: (slices: Slices, slots: number) => void;
  say: (
    nx: number, ny: number, cpt: number, tilesHigh: number,
    dryDepth: number, fallMin: number, faces: boolean, slots: number,
    brinkOn: boolean, latchOn: boolean, zoomedOut: boolean,
    cull: { from: number; to: number; lo?: number; hi?: number } | null,
    cheap?: boolean, group?: number,
  ) => void;
  /** Empty the list and its counts: the bands are grouped another way than they were. @see bandsAsOne */
  regroup: (enc: GPUCommandEncoder) => void;
  destroy: () => void;
};

/** Offset and length per band, as the shader wants them. @see quadList */
/** Where each band's slots are, and each block of tiles' within its bands'. @see water-gpu quadLayout */
export type Slices = { offsets: Uint32Array; caps: Uint32Array; total: number; second: number; table: Uint32Array; T: number; bx: number };

export function createQuadsPass(
  device: GPUDevice, slices: Slices, slots: number, drawdown: number, tiles: number,
  /** Columns across and down, for the blocks. @see BLOCK */
  nx: number, ny: number,
): QuadsPass {
  const blocks = Math.ceil(nx / BLOCK) * Math.ceil(ny / BLOCK);
  const bands = slices.caps.length;
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
      {
        binding: 1, visibility: GPUShaderStage.COMPUTE,
        texture: { sampleType: "unfilterable-float", viewDimension: "2d" },
      },
      {
        binding: 2, visibility: GPUShaderStage.COMPUTE,
        texture: { sampleType: "unfilterable-float", viewDimension: "2d" },
      },
      {
        binding: 3, visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
      {
        binding: 4, visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
      {
        binding: 5, visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "read-only-storage" },
      },
      {
        binding: 6, visibility: GPUShaderStage.COMPUTE,
        texture: { sampleType: "unfilterable-float", viewDimension: "2d" },
      },
      {
        binding: 7, visibility: GPUShaderStage.COMPUTE,
        texture: { sampleType: "unfilterable-float", viewDimension: "2d" },
      },
      {
        binding: 8, visibility: GPUShaderStage.COMPUTE,
        texture: { sampleType: "unfilterable-float", viewDimension: "2d" },
      },
      {
        binding: 9, visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
      {
        binding: 10, visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
      {
        binding: 11, visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
      ...[12, 13].map((binding) => ({
        binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" as const },
      })),
    ],
  });
  const module = shaderModule(device, QUADS_WGSL(drawdown), "quads");
  // WHAT THE COMPILER ACTUALLY SAID, because the alternative is what it says
  // at the other end: "invalid due to a previous error", on the pipeline, once
  // a frame, with no line and no reason. A module that will not compile takes
  // the gathering with it, and a gathering that produces nothing is a map with
  // no water on it — which is how this was found rather than reported.
  void module.getCompilationInfo?.().then((info) => {
    for (const m of info.messages) {
      if (m.type === "info") continue;
      console.error(`WATER: the gathering shader, line ${m.lineNum}: ${m.message}`);
    }
  }).catch(() => { /* older implementations have no compilation info */ });
  const pipes = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const pipeline = device.createComputePipeline({
    label: "quads", layout: pipes, compute: { module, entryPoint: "main" },
  });
  // And the squeeze, which shares the bind group and touches only the buffers.
  // And the tile test, which main reads and so must run first. @see tiles
  const tileTest = device.createComputePipeline({
    label: "quads tiles", layout: pipes,
    compute: { module, entryPoint: "tiles" },
  });
  const [blockWet, blockNear] = ["blockWet", "blockNear"].map((entryPoint) => device.createComputePipeline({
    label: `quads ${entryPoint}`, layout: pipes, compute: { module, entryPoint },
  }));
  const squeeze = device.createComputePipeline({
    label: "quads compact", layout: pipes,
    compute: { module, entryPoint: "compact" },
  });
  const uniform = device.createBuffer({
    size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: "quads say",
  });
  let room = slots;
  const makeList = () => device.createBuffer({
    // As long as the TEXTURE is, not as long as the quads are: the copy out
    // moves whole rows, so the last row has to exist even where nothing in the
    // map reaches it.
    size: Math.max(16, room * 4),
    // COPY_DST is for the CLEAR, which is a copy as far as the API is
    // concerned — without it the clear is invalid, and an invalid command
    // takes the whole command buffer with it: no gathering, no copy, and a
    // map with no water on it and nothing in the console.
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
      | GPUBufferUsage.COPY_DST,
    label: "quad list",
  });
  // WHERE MAIN MARKS, for compact to squeeze into `list`. @see compact
  const makeMarks = () => device.createBuffer({
    size: Math.max(16, room * 4),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: "quad marks",
  });
  let list = makeList(), marks = makeMarks();
  let now = slices;
  /** Whether the list, the marks and the counts are to be emptied before the next gathering: another layout's. */
  let stale = false;
  // A COUNT PER BAND PER TIER. @see QuadList.second
  // (Room for two tiers whether or not this layout has both: a layout with nothing in it has no second to tell by.)
  const tiers = 2;
  const counts = device.createBuffer({
    size: Math.max(16, bands * tiers * 4),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
      | GPUBufferUsage.COPY_DST,
    label: "quad counts",
  });
  // A word per tile per storey. @see tiles
  const tileFlat = device.createBuffer({
    // (And two words a block after them. @see blockNear)
    size: Math.max(16, (tiles + blocks * 2) * 4),
    usage: GPUBufferUsage.STORAGE,
    label: "quad tiles",
  });
  // The layout, uploaded once: it is a function of the map's shape and the map
  // is rebuilt rather than resized.
  // (The bands' pairs, then the table of the blocks' slots, two to an element.)
  const tableLen = slices.table.length + (slices.table.length & 1);
  const slice = device.createBuffer({
    size: Math.max(16, bands * 8 + tableLen * 4),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: "quad list slices",
  });
  const sendSlices = () => {
    const pairs = new Uint32Array(bands * 2 + tableLen);
    for (let b = 0; b < bands; b++) {
      pairs[b * 2] = now.offsets[b];
      pairs[b * 2 + 1] = now.caps[b];
    }
    pairs.set(now.table, bands * 2);
    device.queue.writeBuffer(slice, 0, pairs);
  };
  sendSlices();

  let group: GPUBindGroup | null = null;
  // (Something to bind where there is no corner table to mark for.)
  const noNeed = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE, label: "quad corners (none)" });
  const noDeckAt = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE, label: "quad decks (none)" });
  const noDeckMeta = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE, label: "quad decks count (none)" });
  let needRow = 0;
  let needOn = false;
  let deckSlots = 0;
  let deckField = false;
  /**
   * Frames still to be checked for validation errors.
   *
   * The same guard the solver's frame carries and for the same reason: a
   * command this pass gets wrong does not throw and does not draw wrong, it
   * poisons the encoder and the whole buffer is dropped. What that looks like
   * is a map with no water on it and an empty console. It cost a clear that
   * wanted a usage flag it had not been given.
   */
  let watch = 4;
  let grouped = 1;

  let bound: Parameters<QuadsPass["bind"]> | null = null;
  const old: GPUBuffer[] = [];
  const out: QuadsPass = {
    layout, list, counts,

    relay: (next, slots2) => {
      now = next;
      sendSlices();
      stale = true;
      if (slots2 <= room) return;
      // (Let go once the frame that may still name them is gone.)
      old.push(list, marks);
      room = slots2;
      list = makeList(); marks = makeMarks();
      out.list = list;
      if (bound) out.bind(...bound);
    },
    bind: (depth, ground, roof, brink, falling, need = null, row = 0, decks = null) => {
      bound = [depth, ground, roof, brink, falling, need, row, decks];
      needOn = need !== null;
      needRow = row;
      deckSlots = decks?.slots ?? 0;
      deckField = decks?.field ?? false;
      // ONCE PER TEXTURE PAIR, not once per dispatch. The pair only changes
      // when the scene is rebuilt.
      group = device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          { binding: 1, resource: depth },
          { binding: 2, resource: ground },
          { binding: 3, resource: { buffer: list } },
          { binding: 4, resource: { buffer: counts } },
          { binding: 5, resource: { buffer: slice } },
          { binding: 6, resource: roof },
          { binding: 7, resource: brink },
          { binding: 8, resource: falling },
          { binding: 9, resource: { buffer: tileFlat } },
          { binding: 10, resource: { buffer: marks } },
          { binding: 11, resource: { buffer: need ?? noNeed } },
          { binding: 12, resource: { buffer: decks?.at ?? noDeckAt } },
          { binding: 13, resource: { buffer: decks?.meta ?? noDeckMeta } },
        ],
      });
    },
    say: (nx, ny, cpt, tilesHigh, dryDepth, fallMin, faces, slots, brinkOn, latchOn, zoomedOut, cull, cheap = false, group = 1) => {
      grouped = Math.max(1, group);
      const buf = new ArrayBuffer(112);
      new Int32Array(buf, 96, 4).set([now.T, now.bx, 0, 0]);
      new Int32Array(buf, 0, 4).set([nx, ny, cpt, tilesHigh]);
      // The fourth was the cap, which is per band now and comes from `slice`.
      new Float32Array(buf, 16, 4).set([dryDepth, fallMin, faces ? 1 : 0, slots]);
      new Float32Array(buf, 32, 4).set([
        brinkOn ? 1 : 0, latchOn ? 1 : 0, cull?.from ?? 0, cull?.to ?? 0,
      ]);
      new Int32Array(buf, 48, 4).set([now.second, bands, (zoomedOut ? 1 : 0) | (grouped << 8), cull ? 1 : 0]);
      // Gathered a margin beyond the bands on screen. @see BAND_MARGIN
      new Int32Array(buf, 64, 4).set([
        (cull?.lo ?? 0) - BAND_MARGIN, (cull?.hi ?? bands) + BAND_MARGIN, cheap ? 1 : 0, groundMode() === "smooth" ? 2 : fieldWater() ? 1 : 0,
      ]);
      new Int32Array(buf, 80, 4).set([needRow, needOn ? 1 : 0, deckField ? 1 : 0, deckSlots]);
      device.queue.writeBuffer(uniform, 0, buf);
    },
    encode: (enc, cells) => {
      if (!group) return;
      for (const b of old.splice(0)) b.destroy();
      if (stale) { stale = false; enc.clearBuffer(list); enc.clearBuffer(marks); enc.clearBuffer(counts); }
      watch = Math.max(0, watch - 1);
      // (Nothing is cleared first: what a band held last frame, compact takes away. @see compact)
      // THREE PASSES, EACH TIMED, where there was one untimed: the gathering
      // was the one GPU pass nobody had put a timestamp on, and it was the
      // most expensive thing in the frame — 54 ms of it on a flooded 204 tile
      // map. Separate passes so each stage says what it costs; a pass
      // boundary orders the three as the dispatches in one pass did.
      const begin = (label: string) => {
        const writes = stampsNow()?.take(label);
        const p = enc.beginComputePass(writes ? { label, timestampWrites: writes } : { label });
        p.setBindGroup(0, group);
        return p;
      };
      // THE TILES FIRST, which main reads. @see tiles
      let pass = begin("quads:tiles");
      pass.setPipeline(tileTest);
      pass.dispatchWorkgroups(...groups1d(tiles, WORKGROUP));
      // AND WHERE THE WATER IS AT ALL, a block at a time, then each with its neighbours: two dispatches of
      // one pass, in that order. @see blockNear
      pass.setPipeline(blockWet);
      pass.dispatchWorkgroups(...groups1d(blocks, WORKGROUP));
      pass.setPipeline(blockNear);
      pass.dispatchWorkgroups(...groups1d(blocks, WORKGROUP));
      pass.end();
      pass = begin("quads:main");
      pass.setPipeline(pipeline);
      pass.dispatchWorkgroups(...groups1d(cells * PARTS, WORKGROUP));
      pass.end();
      // THEN THE SQUEEZE, which must see all of main. @see compact
      pass = begin("quads:compact");
      pass.setPipeline(squeeze);
      pass.dispatchWorkgroups(Math.ceil(bands / grouped));
      pass.end();
    },
    regroup: (enc) => { enc.clearBuffer(list); enc.clearBuffer(counts); },
    destroy: () => {
      for (const b of old.splice(0)) b.destroy();
      uniform.destroy(); list.destroy(); counts.destroy(); slice.destroy(); tileFlat.destroy();
      marks.destroy(); noNeed.destroy(); noDeckAt.destroy(); noDeckMeta.destroy();
    },
  };
  return out;
}

export const quadsSource = (drawdown = 0) => QUADS_WGSL(drawdown);
