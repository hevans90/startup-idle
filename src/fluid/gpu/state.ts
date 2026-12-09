/**
 * The solver's state, on the device.
 *
 * Storage buffers rather than textures, and raw WebGPU rather than anything of
 * Pixi's, because `src/fluid` is the physics and knows nothing about drawing.
 * The spike in `render/compute-spike` proved a Pixi `Buffer` with
 * `BufferUsage.STORAGE` is a real `GPUBuffer` a vertex shader can read, so the
 * renderer can wrap this when it comes to read it; nothing here has to change.
 *
 * ONE BUFFER, NOT ONE PER ARRAY, and that is not tidiness. A compute stage is
 * guaranteed only EIGHT storage bindings — this adapter allows ten, others
 * allow eight and no more — and the solver has around twenty arrays. Bound
 * separately it does not fit, and the way it does not fit is worth writing
 * down, because it cost a pass to find:
 *
 *   The number of storage buffers (9) in the Compute stage exceeds the
 *   maximum per-stage limit (8).
 *
 * Nine was ground, depth, material, fx, fy, scale, windX, windY and keepOf.
 * Raising the limit to the adapter's ten would have bought one more pass. So
 * every array lives in one `array<f32>` at a known offset, which binds once,
 * uploads in one call, and has no limit worth the name.
 *
 * MATERIAL IS STORED AS A FLOAT. It is an integer 0 to 15 and every one of
 * those is exact in f32, so the shader reads it back with `u32()` and loses
 * nothing. A separate u32 buffer would be a second binding for sixteen
 * distinct values.
 *
 * WHAT SYNCHRONISES, and every pass after this one depends on it. Within one
 * compute pass, each dispatch is its own synchronization scope and they behave
 * AS IF RUN SERIALLY: the API inserts the barriers, and a dispatch reads
 * whatever the dispatch before it wrote. A WebGPU spec editor, on gpuweb
 * discussion 4434:
 *
 *   dispatches are each their own synchronization scope so in terms of memory
 *   it is as-if they were run serially. However implementation should optimize
 *   this so that two dispatches that only read from the same resource (but
 *   don't write to any shared resource) run in parallel.
 *
 * So a pass that has to see all of another pass's output splits into two
 * DISPATCHES, not two passes, and nothing has to be encoded between them. What
 * is NOT synchronised is anything inside a single dispatch: two threads of one
 * dispatch writing the same word still need an atomic, or to be proved unable
 * to collide, which is what `gpu/limit` proves about its edges.
 *
 * This was settled by reading rather than by testing, and deliberately. The
 * obvious experiment — put two dependent dispatches in one pass and look for a
 * race — came back clean five times out of five, which says nothing at all,
 * because a guarantee cannot be distinguished from a coincidence by observing
 * it hold.
 *
 * INDEXING IS THE CPU'S, EXACTLY. A cell is `y * nx + x`; the flux arrays are
 * cell-indexed too, `fx[i]` being the edge from `i` to `i + 1` and `fy[i]` the
 * edge from `i` to `i + nx`. Anything else would need a translation on every
 * upload and every readback, and a translation is a place to be wrong that
 * nothing in the physics is asking for.
 */
import { COLD_STILLS, FILM_COLD, PATCH_BROAD, PATCH_FINE, ICE_BREAK, SNOW_DEEP, UNDER_RUN, LOCK, MILD, SKIN, V_STILL, WEAR } from "../ice";
import {
  MATERIAL_SLOTS, MAX_FLOW_SPEED, rimLength, type Arrivals, type ColumnField,
  GUSTS,
} from "../columns";
import { CLING, FALL_MIN, FALL_STOP, FALL_THROW, LATCH_ROW } from "../falls";
import type { Stamps } from "./stamps";

/** A number WGSL will read as an f32 — an integer needs its point. */
const num = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));

/**
 * Bytes in the uniform block. Twenty-six `vec4`s — see `writeConsts`.
 *
 * GROWS WITH THE STRUCT, and forgetting that is a real failure rather than a
 * tidy-up: the binding is made at exactly this size, so a `Consts` that has
 * gained a `vec4` the number has not is a device rejecting every pass with
 * "buffer bound with size 320 is too small, the pipeline requires 336". The
 * compare harness is what caught it. @see CONSTS_STRIDE, which is a multiple
 * of 256 and has plenty of room.
 */
const CONSTS_BYTES = 448;

/**
 * How far apart one substep's constants sit from the next.
 *
 * A DYNAMIC OFFSET has to be a multiple of 256, and that is the whole reason
 * this is not just `CONSTS_BYTES`. Twelve of these is six kilobytes, which
 * buys the frame down from one command buffer PER SUBSTEP to one for the
 * lot: the uniform used to be a single block rewritten between substeps, so
 * every substep had to be submitted before the next could overwrite it, and a
 * frame with four substeps cost seven submits and the driver overhead of each.
 */
export const CONSTS_STRIDE = 512;

/** Substeps' worth of constants the buffer holds. @see MAX_SUBSTEPS */
export const CONSTS_SLOTS = 16;

/**
 * x0, y0, x1, y1, deepest, breaking, drops shed, cliff edges, the clamp's
 * and the delta's tallies, the wet count, the columns' water and the air's.
 * @see GpuState.reduce
 */
export const REDUCE_SLOTS = 13 + 64;

/**
 * THE WET TILES, and the side of one in columns: a workgroup's worth.
 *
 * The passes that move water were dispatched over one box round all of it,
 * and a river's box is most of the map: fourteen tiles in a hundred wet on a
 * generated map, seventy nine in a hundred dispatched. So the device lists the
 * tiles that hold water, widened by as far as a frame can carry it, and those
 * passes run a workgroup per listed tile. A dry map lists none and runs none.
 * @see createTiles, cellOf
 */
export const TILE = 8;

/** How many tiles a map of this many columns is cut into. @see TILE */
export const tileCount = (nx: number, ny: number) =>
  Math.ceil(nx / TILE) * Math.ceil(ny / TILE);

/** The slot the listed tiles are counted in — the one the old tally left. */
export const TILEN_SLOT = 11;

/** Workgroups across the listed tiles' dispatch; the rest wrap onto rows. */
export const TILE_ROW = 1024;

/** The slot the spray's spawn counter claims from. @see REDUCE_SLOTS */
export const SPAWNED_SLOT = 6;

/** The slot the cliff index is counted in. @see REDUCE_SLOTS */
export const CLIFFN_SLOT = 7;

/**
 * What the landed box's low corner is stored against: a cleared word is
 * nought, so the least x is kept as the greatest of this minus x. Past any
 * map's width. @see landBoxAt
 */
export const LAND_BOX_FAR = 1 << 20;

/**
 * One lip's row in the falls outbox: the edge, then what is on it.
 *
 * Ten floats — which edge, the water in the air off it, how far the front and
 * the head have got, the lip's two smoothed throw components, the wash and the
 * foam standing on it, how hard it is POURING over that edge, and what the
 * water is made of. Six of those are per EDGE and four per COLUMN; the
 * column's ride along on the edge's row rather than needing a list of their
 * own, because a column with two falling edges is two rows saying the same
 * thing, which is cheaper than a second list.
 *
 * The POUR is the flux on this row's own edge and nothing else — `pourOf` asks
 * for `fx` on an east lip and `fy` on a south one, never both — so one float
 * carries what two whole maps of flux used to.
 *
 * That is everything `drawFalls` reads that is not `depth`, `ground` or
 * `material` — and those three come back whole for other reasons.
 *
 * The lip NEXT DOOR is always in the list too, which is what makes this
 * complete rather than nearly complete: `alongLip` only returns a neighbour it
 * has already asked `falling` about, so every column the renderer reads a
 * throw, a reach, a wash or a foam from is itself a lip.
 */
export const FALL_OUT_STRIDE = 10;

/**
 * How many lips the outbox holds.
 *
 * Sixteen thousand, against a waterfall fixture that has seven hundred and
 * thirty two — a map would have to be nearly all cliff to reach it. Overflow
 * costs the lips past the cap their sheet for a frame and nothing else: no
 * water is in the outbox, only a picture of it.
 */
export const FALL_OUT_MAX = 16384;

/**
 * The slot the CLAMP's losses are counted in, and it should always read nought.
 *
 * `applyDepths` takes `max(0, depth + delta)` on both solvers, and the comment
 * either side of it says the same thing: the limiter guarantees the sum is
 * already non-negative and the max is only there to swallow a rounding
 * residue. If that guarantee ever fails the water goes SILENTLY — no error, no
 * discontinuity, just a total that sags — and a solver losing eight per cent of
 * a pour looks exactly like one that is merely spreading it thin.
 *
 * So the clamp counts what it eats. In fixed point, because it is an atomic
 * sum across every thread and WGSL has no float `atomicAdd` — the same reason
 * the landings are fixed point. @see CLAMP_SCALE
 */
export const CLAMP_SLOT = 8;

/**
 * Fixed point for {@link CLAMP_SLOT}: a thousandth of a half step.
 *
 * Small, deliberately. What this counts should be zero or a rounding residue,
 * and if it is ever large enough to overflow an `i32` at this scale the
 * number itself has stopped being the point.
 */
export const CLAMP_SCALE = 1024;

/**
 * The slot every cell's `delta` is summed into, which should also read nought.
 *
 * The divergence is a GATHER and its whole claim to conserving water is that
 * it telescopes: every edge is debited by the cell it leaves and credited by
 * the cell it arrives at, so the sum over the map cancels to nothing. That is
 * a claim about indices and guards, and the cheapest way to hold it to account
 * is to add the answers up. A frame whose deltas do not sum to nought is
 * creating or destroying water in the arithmetic, wherever it looks like it is
 * happening on screen.
 *
 * At {@link DELTA_SCALE}, and signed: an `i32` at that scale holds half a
 * million half-steps, which is far more than a map can hold.
 */
export const DELTA_SLOT = 9;
export const DELTA_SCALE = 4096;

/**
 * THE READOUT'S TWO NUMBERS, counted where the water already is.
 *
 * How many tiles are wet and how much water the columns hold: the editor puts
 * both in the corner of the screen and the store worked them out by walking
 * every column of the map, every tick, for ever — sixty five thousand reads a
 * frame for two integers, and the walk is also the last thing that needed the
 * whole depth map on the host. The device has the depths in registers while it
 * is applying them; counting there is free and the answer rides back in the
 * reduction that already comes down.
 *
 * WET is counted per TILE, not per column, because that is what the readout
 * says: a tile is wet when the MEAN of its sixteen columns is over the dry
 * depth. `depthAt` is the rule being mirrored and it is mirrored rather than
 * shared, like every other rule that has to exist in two languages.
 */
export const WET_SLOT = 10;

/**
 * Every drop the COLUMNS hold, summed on the device, a tile at a time.
 *
 * Counted in `createMeta`, which is walking the depths anyway to decide which
 * tiles are wet. The host's own version of this walked sixty five thousand
 * depths every tick to find the few hundred that hold anything.
 *
 * SEPARATE FROM THE AIR, which these two used to share. The readout wants the
 * sum and gets it — that is one addition — but the leak alarm wants the
 * columns ALONE: it asks whether the device's own passes are losing water,
 * and the air is a different question answered by a different pass. Sharing
 * the slot meant the alarm could not be given the device's answer at all, so
 * it summed the whole depth map on the host instead, 43us a frame, and even
 * that stopped being the device's answer the day depth started coming back by
 * the band. @see GpuFrame.deviceWater
 */
export const DEPTH_SLOT = 13;

/**
 * How many slots {@link DEPTH_SLOT} is spread over, from it onwards: a tile
 * adds into the lane its row picks, and the host sums the lanes in a double.
 *
 * ONE SLOT OVERFLOWED. It is an i32 in 256ths, so it carries eight million —
 * which is a 64 tile map flooded four times over and a 204 tile map flooded
 * thirty half steps deep about a third of. Past it the sum wrapped: the
 * readout went negative, a flooded map's total "fell" a million a frame while
 * nothing moved, and the leak alarm read a scene holding still as one pouring
 * water away. Sixty four lanes hold a 204 tile map with a deck on it filled
 * to the brim, at the same precision. Slot 11, where the one tally was, is
 * unused. @see WATER_SCALE
 */
export const DEPTH_LANES = 64;

/**
 * And every drop still in the AIR off a lip, summed per lip in `createFallout`.
 *
 * Its own pass because air lives on lips and nowhere else — a hundred and
 * thirty thousand edges to find the few hundred that hold any, which is the
 * shape the lip list already has.
 */
export const AIR_SLOT = 12;

/**
 * Fixed point for {@link DEPTH_SLOT} and {@link AIR_SLOT}: a two hundred and fifty sixth.
 *
 * The sum is added a TILE at a time, so the rounding happens four thousand
 * times rather than sixty five thousand, and at this scale that is at most
 * sixteen half steps of error on a number the readout rounds to an integer
 * and displays next to five figures. The headroom is what picks the scale:
 * a map flooded to thirty half steps everywhere holds about two million, and
 * an `i32` at this scale carries eight. Which a big map is not: see
 * {@link DEPTH_LANES}, which is how the columns' sum gets past it.
 */
export const WATER_SCALE = 256;

/** Floats per arrival: cell, depth, fx, fy, material. @see Arrivals */
export const ARRIVE_STRIDE = 5;
/** How many arrivals go up in a frame: an eighth of the map's columns, or 65,536, whichever is more — and no more than there are columns. */
export const arriveRoom = (cells: number) => Math.min(cells, Math.max(65536, cells >> 3));

/**
 * How many drops the spray may ask for in ONE step, and what each one costs.
 *
 * A cliff edge sheds at most one drop a step, so the true bound is the cliff
 * set — but that is two per cell and a map's worth of it would be megabytes to
 * hold a few dozen drops. This is the practical ceiling instead: the drip list
 * is a thousand long and `dripRoom` has already throttled the rate to nothing
 * by the time it is full, so four thousand requests in a single step cannot
 * arise from water. It is a guard against a bug, not a budget.
 *
 * EIGHT FLOATS EACH, and TWO KINDS of drop in them, because a fall makes
 * spray twice over and only one of the two was obvious. A breaking sheet
 * sheds drops out of its own mass on the way down; a sheet hitting water
 * throws a CROWN back up off the impact, and that one comes out of the
 * landing rather than the air. The device missed the second entirely at
 * first — the sheet's water matched to the last bit while the landings were
 * out by 0.66 across 41 cells, which is what a plume looks like when nobody
 * throws it.
 *
 *   0  the edge, which is what the drops are put back in ORDER by
 *   1  which kind: nought a shed drop, one a crown
 *   2  the column it belongs to — where a crown comes off; unused by a shed,
 *      whose column is the edge's own
 *   3  how much water
 *   4  how far down the sheet it left from, or the height of the impact
 *   5  the scatter, or the speed of the impact
 *   6  the lip's speed, for a shed drop's arc
 *   7  the material
 *
 * Everything else about where a drop goes is arithmetic the host can do, and
 * does, in the same `dropFrom` and `crown` the CPU path calls.
 */
export const SPAWN_MAX = 4096;

/**
 * Cells one frame may ask the depth of, by name.
 *
 * MAX_DRIPS is 1024 and each drop asks about the five cells it might round
 * into, with MAX_MOUTHS at 256 and the cursor's tile sixteen — so the worst
 * case before deduplication is about 5,400. This is that with room over, and
 * the list is deduplicated, so a waterfall's clustered spray comes in well
 * under it. A list that overran would be a reader
 * silently getting no answer, so it is capped where it is filled and the count
 * is what the pass dispatches over. @see gatherWanted
 */
export const WANT_MAX = 8192;
export const SPAWN_STRIDE = 8;

/** Which sort of drop a record holds. @see SPAWN_MAX */
export const SPAWN_SHED = 0;
export const SPAWN_CROWN = 1;

/** The arrays the packed buffer holds, in order. Offsets follow from this. */
export const FIELDS = [
  "ground", "depth", "material", "fx", "fy", "scale", "windX", "windY", "keepOf",
  "delta", "air", "bestMat", "rate", "breakAge", "broke",
  "velo", "iterA", "iterB",
  // The falls. Per EDGE except the smoothed throw and the cliff index.
  "front", "head", "frontSpeed", "headSpeed", "since", "shed",
  "throwX", "throwY", "cliff", "cliffCol",
  // WHAT THE HOST ADDED THIS FRAME, as a LIST rather than as arrays.
  //
  // Five floats a cell — which cell, how much depth, how much on each flux,
  // and what material — for only the cells the host actually touched. A pour
  // is a few dozen of them. The version this replaced sent four whole arrays
  // every frame, a megabyte and a half, and its real cost was not the
  // bandwidth: sending the host's copy of the water back at all means both
  // sides own it, and then every frame has to reconcile two versions across an
  // asynchronous boundary. Every water bug in this port came out of that
  // reconciliation. @see Arrivals
  "arrive",
  // THE FLOW WASH, which is a rendering field rather than a physical one: the
  // pattern the current carries. It lives here because advecting it is a
  // gather over the same fluxes the solver already holds, and doing it on the
  // host cost more than the whole of the rest of a frame's water.
  "washNow", "washNext", "washSeed",
  // THE FOAM, carried the same way, and the splash it is partly born from.
  // `splashNow` is the device's own copy of what `drips.splash` holds on the
  // host: a plunge marks it from the device and a landing drop marks it from
  // here, so it has to live somewhere both can reach.
  "foamNow", "foamNext", "splashNow", "splashIn",
  // What the landings banked, once it is a push. Per EDGE, like the fluxes.
  "kickX", "kickY", "capX", "capY",
  // Not state: an OUTBOX. The falls pass appends a drop's worth of request per
  // shed and the host drains it. @see SPAWN_MAX
  "spawn",
  // THE MATERIALS, PACKED FOUR TO A WORD, for the texture to be copied from.
  //
  // The surface samples material as an `r8unorm` texture and the device holds
  // it as a float, and a buffer-to-texture copy does not convert — so the one
  // texture the device could not fill went on being uploaded from the host
  // every frame, which meant the host's copy had to be kept current, which
  // meant a quarter of a megabyte coming back to keep it so. Four materials
  // bit-packed into a word is the same bytes the texture wants, laid out the
  // way it wants them. @see createMatpack
  "matByte",
  // HOW FOULED EACH SLOT'S FLUID IS, and the divergence's two sums that mix
  // it: what flowed in this substep, and how much of that was fouling. At the
  // end of the list so no run of fields is disturbed. @see ColumnField.foul
  "foul", "foulIn", "volIn",
  // NOR IS THIS ONE, and it is what stopped two megabytes a frame.
  //
  // `air`, `front`, `head` and the two throws are per EDGE over the whole map
  // — two megabytes of it — and the only thing on the host that reads any of
  // them is the falls renderer, which draws about five hundred quads. A busy
  // map has a few hundred lips on it. So the device writes those few hundred
  // out as a LIST and the host scatters it back into the arrays the renderer
  // already indexes, which leaves the renderer untouched and the transfer
  // three orders of magnitude smaller. @see FALL_OUT_STRIDE
  "fallOut",
  // AND THE DEPTH THE HOST STILL WANTS, as a list of cells and their answers.
  //
  // The depth band was 254KB of a 263KB readback — 97% of it — for the two
  // hundred and ninety cells anything on the host actually reads: the drops
  // deciding whether they have landed, the pipe mouths deciding whether they
  // are drowned, and the cursor. It received sixty five thousand. The band
  // bought nothing on a flooded map either, because the active box is then the
  // whole map.
  //
  // So the host writes down which cells it wants, the device answers exactly
  // those, and the whole band comes back on the slow refresh instead — which
  // keeps every other reader (the save, the handover to the CPU solver) seeing
  // a field that is stale rather than one that is frozen. @see WANT_MAX
  "wantAt", "wantOut",
  "rim", "roof",
  // WHICH STOREYS EACH COLUMN HAS, a bit a slot, as the bits of a float. One
  // deck makes the whole field two storeys deep, and every pass then did four
  // planes of loads and arithmetic for every column where almost everywhere
  // one plane exists — 9.1 ms of compute on a flooded 204 tile bridge against
  // 3.8 for the same flood with no bridge. A pass asks this first and, for a
  // storey that is not there, makes the writes it would have made without
  // the reads. @see slotMaskOf, hasSlot
  "slotMask",
  // WHICH EDGES WERE FALLING when the frame began: the latch FALL_STOP is held
  // in. Per edge of a slot pair, like air, and the device's own — set in the
  // cliffs pass and read by dropAt. @see FallState.falling
  "falling",
  // AND THE SAME LATCH AS BYTES, four to a word, for the renderer's texture of
  // it: packed by matpack's second entry point, copied out LATCH_ROW wide.
  // A quarter of the copy the floats were. @see LATCH_ROW
  "fallByte",
  // WHICH TILES THE WATER PASSES RUN OVER this frame, as a flag a tile and as
  // the list the dispatch walks. The device's own. @see TILE
  "tileOn", "tileList",
  // WATER LOCKED AS ICE, a slot. Last, so no run before it moves. @see fluid/ice
  "ice", "iceIn",
  // WHAT STANDS ON A SHEET, for what is drawn of it; and THE WATER PARKED UNDER ONE. @see ColumnField.under
  "over", "under",
  // And the divergence's count of what ran in under each sheet, less what ran out. @see fluid/ice underMoved
  "underIn",
  // WHAT IS DRAWN OF A SLOT: its water and its ice together, which is where its surface is. Written with every
  // depth (@see setDepth), and what the depth's texture is filled from. @see copyOut
  "shown",
  // WHERE EACH EDGE KEEPS ITS FALL, or nought for an edge that has none: a place in the eight arrays a fall is
  // made of, which are as long as the cliffs are many and not as the map is wide. The host's, sent. @see FALL_FIELDS
  "edgeSlot",
  // WHERE EACH COLUMN'S PAGED NUMBERS ARE: a place in the pool for every slot and for every pair of slots, nought
  // for a column with no page. Then the pool, LAST, so that it can be made longer with nothing else moved.
  // @see PAGED_SLOT
  "slotAt", "pairAt", "pool",
] as const;
export type FieldName = (typeof FIELDS)[number];

/**
 * THE FIELDS KEPT ONLY WHERE THERE IS WATER, a page of columns at a time.
 *
 * Nearly all of the state was a number for every column of the map, and nearly all of a map is dry: thirty four
 * words a column, a hundred and forty megabytes of a thousand tiles, for a river five thousand columns wet. So
 * these live in a POOL. The map is cut into blocks of {@link PAGE} columns a side; a block that holds water, or is
 * near some, is given a page of the pool, and `slotAt` says for each column where in the pool it is (nought: no
 * page). A column with no page reads as a column at rest (the pool's first place, never written), and a write to
 * it is not made; the tiles pass does not walk a tile with no page, and a tile not walked is a wall to its
 * neighbours, as it always was — so water waits at a block with no page and is never lost into one.
 *
 * The pool is made of CHUNKS of {@link CHUNK_PAGES} pages, each holding every field's stretch for its pages one
 * after another: a field's place for a column is the column's place plus a constant, a field of a chunk is one
 * run to read back, and a longer pool is the same buffer with chunks after it. @see givePages, growPool
 *
 * What is not here is what is not the water's: the ground, the roofs, which storeys a column has, the wash's seed
 * and the splash marks the host sends.
 */
export const PAGED_SLOT = [
  "depth", "material", "scale", "delta", "bestMat", "rate", "breakAge", "broke", "throwX", "throwY", "cliffCol",
  "foul", "foulIn", "volIn", "washNow", "washNext", "foamNow", "foamNext", "splashNow",
  "ice", "iceIn", "over", "under", "underIn", "shown",
] as const;
/** And those kept for every PAIR of storeys. */
export const PAGED_PAIR = ["fx", "fy", "velo", "iterA", "iterB", "kickX", "kickY", "capX", "capY"] as const;
/** Columns a side of a block. Two of the solver's tiles: a tile is all in one block. @see TILE */
export const PAGE = 16;
const PAGE_COLS = PAGE * PAGE;
/** Pages a chunk of the pool. */
export const CHUNK_PAGES = 64;
const CHUNK_COLS = CHUNK_PAGES * PAGE_COLS;
/** What a field holds in a column at rest, where it is not nought. */
const REST: Partial<Record<FieldName, number>> = { breakAge: -1 };
const restOf = (name: FieldName) => REST[name] ?? 0;
/** Whether a field is paged: 1 by the slot, 2 by the pair of slots, 0 not. */
export const pagedKind = (name: FieldName): 0 | 1 | 2 =>
  (PAGED_SLOT as readonly string[]).includes(name) ? 1 : (PAGED_PAIR as readonly string[]).includes(name) ? 2 : 0;
/** Words of the pool a column, and chunks enough for every block of a map (and the first page, which is nobody's). */
const poolWords = (layers: number) => PAGED_SLOT.length * layers + PAGED_PAIR.length * layers * layers;
const blocksOf = (nx: number, ny: number) => Math.ceil(nx / PAGE) * Math.ceil(ny / PAGE);
const chunksForAll = (nx: number, ny: number) => Math.ceil((blocksOf(nx, ny) + 1) / CHUNK_PAGES);

/**
 * THE ARRAYS A FALL IS MADE OF, KEPT ONLY WHERE THERE IS A CLIFF.
 *
 * Each was a number for every edge of every pair of storeys — sixteen words a column at one storey, sixty four at
 * two, a quarter of the whole state and then a third of it — and a fall can only be where the ground makes a cliff
 * (@see createCliffs), which is a small share of any map's edges. So an edge that can fall is given a place by the
 * host (`edgeSlot`: nought is none, and place nought of each array is never written, and holds a fall at rest), and
 * the arrays are as long as there are places. A place once given is kept: water in the air over an edge the ground
 * no longer makes a cliff of goes on falling. @see slotEdges
 */
export const FALL_FIELDS = ["air", "front", "head", "frontSpeed", "headSpeed", "since", "shed", "falling"] as const;
const isFall = (name: FieldName): name is (typeof FALL_FIELDS)[number] => (FALL_FIELDS as readonly string[]).includes(name);
/** Places over what the map's cliffs need when its state is made: for the cliffs an edit makes. Past them the state is made again. @see GpuState.fallFull */
const FALL_SPARE = 1.5, FALL_SPARE_MIN = 16384, FALL_SPARE_SHARE = 1 / 16;

export type GpuState = {
  device: GPUDevice;
  nx: number;
  /** How many STOREYS a column has. @see ColumnField.layers */
  layers: number;
  ny: number;
  /** Cells, which is also the length of each per-cell array. */
  cells: number;
  /**
   * Which slice of the constants the next pass encoded should read.
   *
   * Mutable, and set by whoever is encoding a substep before it encodes one.
   * It lives here rather than in every pass's signature because a substep's
   * passes all read the same slice and none of them has an opinion about
   * which. @see CONSTS_STRIDE
   */
  constsAt: number;
  /**
   * The whole state, bound once. Every pass uses it and nothing in it changes.
   * @see bindState
   */
  bound: GPUBindGroup | null;
  /**
   * WHEN THE GPU STARTED AND STOPPED, pass by pass, or null where the device
   * cannot say. Every pass is begun through {@link beginPass}, so switching
   * this on times all of them and forgetting one is not possible. @see Stamps
   */
  stamps: Stamps | null;
  /** Every array, back to back. Made again, longer, when the pool grows. @see FIELDS, growPool */
  field: GPUBuffer;
  /**
   * The numbers that are not per cell: the box, the deepest column, whether
   * anything is breaking, and the tallies the passes keep between them.
   *
   * ITS OWN BUFFER because these are ATOMICS and the rest are not. WGSL types
   * a whole binding, so `array<atomic<i32>>` and `array<f32>` cannot be the
   * same one, and reinterpreting is not worth the reading it would cost.
   *
   * THIRTEEN `i32`, and this said six and then seven — the tallies were added
   * one at a time and the count was not. See {@link REDUCE_SLOTS}, which is
   * the number, and the `*_SLOT` constants beside it, which are what they are
   * for: x0, y0, x1, y1, deepest, breaking, then SPAWNED, CLIFFN, CLAMP,
   * DELTA, WET, DEPTH and AIR.
   *
   * `deepest` holds the BIT PATTERN of a float and is combined with
   * `atomicMax`, which works because every depth is non-negative and IEEE bit
   * order matches value order there — see `readReduce`.
   */
  reduce: GPUBuffer;
  /**
   * The landings, in FIXED POINT, because they are the only true scatter left.
   *
   * Two lips can land in one cell, so the water and the momentum arriving
   * there are sums across threads — and WGSL has no float `atomicAdd`, which
   * is just as well: float addition does not associate, so a float scatter
   * would answer differently depending on how the device scheduled it. In
   * integers it associates exactly and the answer is the answer.
   *
   * Four regions of `cells` each: landing, impulse, the packed material argmax
   * — see `LAND_SCALE` and `packMat` — and the splash whiteness, which is a
   * max rather than a sum and needs no scale.
   */
  acc: GPUBuffer;
  consts: GPUBuffer;
  /** Where each array starts, in floats. */
  offset: Record<FieldName, number>;
  /** How long each is, in floats. */
  length: Record<FieldName, number>;
  /** Floats in the whole buffer. */
  floats: number;
  /** Whether nothing has been written to `field` yet: it is all nought, as the device made it. @see upload */
  blank: boolean;
  /** Each edge's place among the falls (nought: none), the edge each place is of, and how many are given (the first, never given, counted). @see FALL_FIELDS */
  edgeSlot: Int32Array;
  slotEdge: Int32Array;
  slotN: number;
  /** Whether an edge wanted a place and there was none left: the state is to be made again, with room. */
  fallFull: boolean;
  /** The pages. @see PAGED_SLOT */
  paging: Paging;
  destroy: () => void;
};

export type Paging = {
  /** Storeys, words of the pool a column, blocks across and down. */
  L: number; W: number; bx: number; by: number;
  /** Chunks the pool has, and the most it could ever want. */
  chunks: number; most: number;
  /** Each block's page (nought: none), each page's block, and pages given — the first, nobody's, counted. */
  pageOf: Int32Array; blockOf: Int32Array; used: number;
  /** The tables as the device has them: a place for each slot, and for each pair where there is more than one storey. */
  slotTab: Int32Array; pairTab: Int32Array | null;
  /** Each paged field's start within a chunk, how many planes it has, and how long it is to one reading it whole. */
  sub: Partial<Record<FieldName, number>>; planes: Partial<Record<FieldName, number>>; virtual: Record<FieldName, number>;
  /** What a page is given when it is made, past nought: a value, or the host's own numbers for its columns. */
  inits: { name: FieldName; value?: number; src?: ArrayLike<number> }[];
  /** Pages given and not yet sent. @see flushPages */
  fresh: number[];
  /** Whether pages are given only where there is water. Not: every block has one from the first. */
  sparse: boolean;
  /** Counts the buffers the state has had: a group made over an older one is stale. @see growPool */
  rev: number;
  restSent: boolean;
};

export type PassUniforms = {
  /** Whether any ice is looked at this step, and the warmth over the water, °C. Left out: none, and mild. @see fluid/ice */
  iced?: boolean; iceTemp?: number; iceSnow?: number; iceSpeed?: number;
  /** The gusts, for a device that works the wind out itself: left out, it reads the wind it was sent. @see gustsNow */
  gusts?: { phase: number[]; amp: number; cell: number };
  x0: number; y0: number; x1: number; y1: number;
  gain: number; bedGain: number; hMax: number; minHead: number;
  dt: number; windDepth: number; spread: number;
  /** Whether the outermost ring is emptied every substep. @see spill */
  openEdge: boolean;
  dryDepth: number; fallMin: number; gravity: number; breaking: number;
  diffScale: number; room: number; cell: number; cliffN: number;
  /** The frame's own dt, for the fields carried once a frame. @see washNow */
  frameDt: number;
  /** How many arrivals the host has for this frame. @see Arrivals */
  arriveN: number;
  /** How many cells the host wants the depth of. @see WANT_MAX */
  wantN: number;
  /** Which fluid arrives over the rim. @see ColumnField.rimMaterial */
  rimMaterial: number;
  /** Whether any of the rim is held at a level. @see ColumnField.rim */
  rimHeld: boolean;
  /** How many STOREYS a column has. @see ColumnField.layers */
  slots: number;
  /** Whether the water passes walk the listed tiles, not the box. @see TILE */
  tiles?: boolean;
  /** How many tiles round a wet one are listed with it. @see createTiles */
  tileReach?: number;
};

/**
 * How many words each field of the solver's state takes, for a map `nx` by
 * `ny` columns of `layers` storeys with a wind grid of `wind` cells.
 *
 * A FUNCTION OF ITS OWN so the size can be asked before anything is made: the
 * whole state is one storage buffer, and a map too big for the device's
 * buffer limits is a map whose water silently stops. @see mapSizeCeiling
 */
export function fieldSizes(
  nx: number, ny: number, layers: number, wind: number,
  /** Places for falls, the unwritten first among them; every edge's, where it is not said. @see FALL_FIELDS */
  fallCap = nx * ny * layers * layers * 2 + 1,
  /** Chunks of the pool; enough for the whole map, where it is not said. @see PAGED_SLOT */
  chunks = chunksForAll(nx, ny),
): Record<FieldName, number> {
  const sizes = virtualSizes(nx, ny, layers, wind, fallCap);
  // (A paged field has no stretch of its own: its numbers are in the pool.)
  for (const name of FIELDS) if (pagedKind(name)) sizes[name] = 0;
  sizes.slotAt = nx * ny * layers;
  sizes.pairAt = layers > 1 ? nx * ny * layers * layers : 0;
  sizes.pool = chunks * CHUNK_COLS * poolWords(layers);
  return sizes;
}
/** {@link fieldSizes} with every field as long as the map makes it, paged or not: what a field is to one that reads it whole. */
export function virtualSizes(
  nx: number, ny: number, layers: number, wind: number,
  fallCap = nx * ny * layers * layers * 2 + 1,
): Record<FieldName, number> {
  const cells = nx * ny;
  const slotCells = cells * layers;
  const pairCells = cells * layers * layers;
  return {
    ground: slotCells, depth: slotCells, material: slotCells,
    fx: pairCells, fy: pairCells,
    // A SCALE PER SLOT: it is one slot's water paying for its own outflows.
    scale: slotCells,
    windX: wind * CONSTS_SLOTS, windY: wind * CONSTS_SLOTS,
    keepOf: MATERIAL_SLOTS * CONSTS_SLOTS,
    // `air` is per EDGE of a slot PAIR — the CPU's own index, plane first.
    delta: slotCells, air: fallCap, bestMat: slotCells,
    rate: slotCells, breakAge: slotCells, broke: slotCells,
    // THE DIFFUSION'S SCRATCH, per slot PAIR: it runs on one plane's fluxes
    // at a time and the host walks the planes one at a time reusing a
    // column's worth. On the device every plane is in flight at once, so each
    // needs its own. @see diffuse
    velo: pairCells, iterA: pairCells, iterB: pairCells,
    front: fallCap, head: fallCap, frontSpeed: fallCap,
    headSpeed: fallCap, since: fallCap, shed: fallCap,
    throwX: slotCells, throwY: slotCells,
    // (The list of cliffs is of edges with a place among the falls: no longer than those are many.)
    cliff: fallCap, cliffCol: slotCells,
    fallOut: FALL_OUT_MAX * FALL_OUT_STRIDE,
    // A word to four columns, and the map's width is a multiple of four.
    matByte: Math.ceil(slotCells / 4),
    foul: slotCells, foulIn: slotCells, volIn: slotCells,
    kickX: pairCells, kickY: pairCells, capX: pairCells, capY: pairCells,
    // (As many as a frame's pours come to and more, not one for every column: what does not fit waits a frame. @see arriveRoom)
    arrive: arriveRoom(cells) * ARRIVE_STRIDE,
    washNow: cells, washNext: cells, washSeed: cells,
    // A PLANE PER STOREY for the foam and the splash, because both are born
    // in a SLOT — the solver's `broke` always was per slot, and a plunge lands
    // in one. `splashIn` is the host's drop marks, which are per column and
    // land in storey nought's plane; the rest of it stays nought. @see stepFoam
    foamNow: slotCells, foamNext: slotCells,
    splashNow: slotCells, splashIn: slotCells,
    spawn: SPAWN_MAX * SPAWN_STRIDE,
    wantAt: WANT_MAX, wantOut: WANT_MAX,
    // The PERIMETER, not the area: the rim is an edge. @see rimAt
    rim: rimLength(nx, ny),
    // THE UNDERSIDE OF WHATEVER IS OVER A SLOT, one per slot, like the
    // ground it is the ceiling of. @see ColumnField.roof
    roof: slotCells,
    slotMask: cells,
    falling: fallCap,
    // Whole rows of LATCH_ROW bytes, so the copy never reads past the field.
    fallByte: Math.ceil((pairCells * 2) / LATCH_ROW) * (LATCH_ROW / 4),
    tileOn: tileCount(nx, ny), tileList: tileCount(nx, ny),
    ice: slotCells, iceIn: slotCells, over: slotCells, under: slotCells, underIn: slotCells, shown: slotCells,
    edgeSlot: pairCells * 2,
    slotAt: 0, pairAt: 0, pool: 0,
  };
}

/** The whole state buffer, in bytes. @see fieldSizes */
export const stateBytes = (nx: number, ny: number, layers: number, wind: number) =>
  Object.values(fieldSizes(nx, ny, layers, wind)).reduce((a, n) => a + n, 0) * 4;

/**
 * Every edge the ground makes a cliff of, in rows `y0`…`y1` of the map: the device's own rule (@see createCliffs),
 * a hair wider so that no edge it takes for one is left out.
 */
function cliffEdges(f: ColumnField, y0: number, y1: number, each: (k: number) => void) {
  const { nx, ny, layers: L } = f, cells = nx * ny, g = f.ground, r = f.roof, min = FALL_MIN - 1e-4;
  for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) {
    const pa = a * cells, pb = b * cells, pk = (a * L + b) * cells;
    for (let y = Math.max(0, y0); y <= Math.min(ny - 1, y1); y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x, ia = pa + i, ga = g[ia], ra = r[ia];
      if (x + 1 < nx) { const j = pb + i + 1; if (Math.min(ra, r[j]) > Math.max(ga, g[j]) && Math.abs(ga - g[j]) >= min) each((pk + i) * 2); }
      if (y + 1 < ny) { const j = pb + i + nx; if (Math.min(ra, r[j]) > Math.max(ga, g[j]) && Math.abs(ga - g[j]) >= min) each((pk + i) * 2 + 1); }
    }
  }
}
/** Every edge with anything of a fall on it, as the host holds them. */
function fallingEdges(f: ColumnField, each: (k: number) => void) {
  const s2 = f.falls, n = f.nx * f.ny * f.layers * f.layers * 2;
  for (let k = 0; k < n; k++) if (s2.air[k] || s2.front[k] || s2.head[k] || s2.frontSpeed[k] || s2.headSpeed[k] || s2.since[k] < CLING || s2.shed[k] || s2.falling[k]) each(k);
}
/** How many edges of a field want a place among the falls. */
function fallEdges(f: ColumnField): number {
  let n = 0;
  cliffEdges(f, 0, f.ny - 1, () => { n++; });
  fallingEdges(f, () => { n++; });
  return n;
}
/**
 * GIVE A PLACE TO EVERY EDGE THAT CAN FALL and has none: those the ground makes a cliff of in rows `rows` (all of
 * the map, unsaid), and with `held` those the host holds a fall on. @returns the edges newly placed, for sending.
 */
export function slotEdges(s: GpuState, f: ColumnField, rows?: readonly [number, number] | null, held = false): number[] {
  const fresh: number[] = [], tab = s.edgeSlot, cap = s.slotEdge.length;
  const want = (k: number) => {
    if (tab[k] !== 0) return;
    if (s.slotN >= cap) { s.fallFull = true; return; }
    tab[k] = s.slotN; s.slotEdge[s.slotN++] = k; fresh.push(k);
  };
  // (A row's edges down are of it and the row after: a row that changed changes the edges of the row before too.)
  cliffEdges(f, rows ? rows[0] - 1 : 0, rows ? rows[1] : f.ny - 1, want);
  if (held) fallingEdges(f, want);
  return fresh;
}
/** Send the places of `edges` (as slotEdges gave them): one write where they are few, their whole stretch where many. */
export function sendSlots(s: GpuState, edges: readonly number[]) {
  if (!edges.length) return;
  const q = s.device.queue, at = s.offset.edgeSlot;
  if (edges.length <= 256) { for (const k of edges) q.writeBuffer(s.field, (at + k) * 4, new Float32Array([s.edgeSlot[k]])); return; }
  let lo = edges[0], hi = edges[0];
  for (const k of edges) { if (k < lo) lo = k; if (k > hi) hi = k; }
  q.writeBuffer(s.field, (at + lo) * 4, Float32Array.from(s.edgeSlot.subarray(lo, hi + 1)));
}
/** One of a fall's arrays as the device keeps it: by place. @see FALL_FIELDS */
function packFall(s: GpuState, dense: ArrayLike<number>, rest = 0): Float32Array {
  const out = new Float32Array(s.slotN);
  // (The first place is what an edge with none reads: a fall at rest.)
  out[0] = rest;
  for (let n = 1; n < s.slotN; n++) out[n] = dense[s.slotEdge[n]];
  return out;
}
/** And back: `packed` (from its place nought) laid out by edge into `into`, nought wherever no place is. */
export function unpackFall(s: GpuState, packed: ArrayLike<number>, into: { fill: (v: number) => unknown; [k: number]: number }, rest = 0) {
  into.fill(rest);
  for (let n = 1; n < s.slotN; n++) into[s.slotEdge[n]] = packed[n];
}

export function createGpuState(device: GPUDevice, f: ColumnField, sparse = false): GpuState {
  const cells = f.nx * f.ny;
  // PER SLOT, and per slot PAIR. At one storey both are `cells` and every
  // index below is the index it always was — the same dimension-not-a-mode
  // the host solver took. @see ColumnField.layers
  const { layers } = f;
  const slotCells = cells * layers;
  // A SUBSTEP'S WORTH EACH, for the three that change BETWEEN substeps.
  //
  // The wind gusts on the clock and the drag is raised to the substep's own
  // dt, so both are rewritten every substep — which was safe while every
  // substep was its own command buffer and is not safe now that the frame is
  // one. `queue.writeBuffer` takes effect where it is CALLED in the queue, and
  // every one of these calls happens before the single submit, so the last
  // substep's wind landed before the first substep's dispatches ran and every
  // substep read the same, wrong, weather. A ring, like the constants, and the
  // slot goes into the OFFSET the constants already carry — so no shader
  // changes at all. @see CONSTS_SLOTS
  const wind = f.windX.length;
  const edges = cells * layers * layers * 2;
  const fallCap = Math.min(edges + 1, Math.ceil(fallEdges(f) * FALL_SPARE) + Math.max(FALL_SPARE_MIN, Math.ceil(edges * FALL_SPARE_SHARE)));
  // (Pages for every block where they are not given by the water; else a chunk, and more as they are wanted.)
  const most = chunksForAll(f.nx, f.ny);
  const chunks = sparse ? 1 : most;
  const sizes = fieldSizes(f.nx, f.ny, layers, wind, fallCap, chunks);
  const offset = {} as Record<FieldName, number>;
  let at = 0;
  for (const name of FIELDS) {
    offset[name] = at;
    at += sizes[name];
  }
  // A paged field "starts" where its stretch of the first chunk does: a column's place in the pool is added to it.
  const W = poolWords(layers), sub: Paging["sub"] = {}, planes: Paging["planes"] = {};
  PAGED_SLOT.forEach((name, j) => { sub[name] = j * CHUNK_COLS * layers; planes[name] = layers; });
  PAGED_PAIR.forEach((name, m) => { sub[name] = PAGED_SLOT.length * CHUNK_COLS * layers + m * CHUNK_COLS * layers * layers; planes[name] = layers * layers; });
  for (const name of FIELDS) if (pagedKind(name)) offset[name] = offset.pool + sub[name]!;
  if (layers === 1) offset.pairAt = offset.slotAt;
  const blocks = blocksOf(f.nx, f.ny);
  const paging: Paging = {
    L: layers, W, bx: Math.ceil(f.nx / PAGE), by: Math.ceil(f.ny / PAGE), chunks, most,
    pageOf: new Int32Array(blocks), blockOf: new Int32Array(blocks + 1), used: 1,
    slotTab: new Int32Array(cells * layers), pairTab: layers > 1 ? new Int32Array(cells * layers * layers) : null,
    sub, planes, virtual: virtualSizes(f.nx, f.ny, layers, wind, fallCap),
    inits: [{ name: "breakAge", value: -1 }], fresh: [], sparse, rev: 0, restSent: false,
  };

  const field = device.createBuffer({
    size: at * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    label: "solver state",
  });
  const acc = device.createBuffer({
    // FIVE REGIONS, each a SLOT's worth: a landing is banked against the slot
    // it arrives in, and a bridge has two. @see ACC
    // AND FOUR WORDS MORE: the box everything landed in. @see LAND_BOX_FAR
    size: slotCells * 5 * 4 + 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    label: "landings",
  });
  const reduce = device.createBuffer({
    // AND A FLAG A TILE after the slots: whether it holds water. Atomics, so
    // here rather than with the floats. @see TILE
    size: (REDUCE_SLOTS + tileCount(f.nx, f.ny)) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    label: "reduce",
  });
  const consts = device.createBuffer({
    size: CONSTS_STRIDE * CONSTS_SLOTS,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: "consts",
  });

  const made: GpuState = {
    device, nx: f.nx, ny: f.ny, cells, layers, field, reduce, acc, consts, constsAt: 0,
    bound: null,
    // Off unless the solver turns it on, so a harness that only wants an
    // answer does not pay for a query set it never reads. @see createStamps
    stamps: null,
    offset, length: sizes, floats: at, blank: true,
    edgeSlot: new Int32Array(edges), slotEdge: new Int32Array(fallCap), slotN: 1, fallFull: false,
    paging,
    destroy: () => {
      made.field.destroy(); reduce.destroy(); acc.destroy(); consts.destroy();
    },
  };
  return made;
}

/** A column's place in the pool, for plane `plane` of a field: page `page`, column `l` of its block. Never nought for a page given. */
const placeOf = (pg: Paging, page: number, plane: number, l: number) =>
  ((page / CHUNK_PAGES) | 0) * CHUNK_COLS * pg.W + plane * CHUNK_COLS + (page % CHUNK_PAGES) * PAGE_COLS + l;

/**
 * GIVE A PAGE to each of `blocks` that has none. On the host only: the tables and what a new page starts with go
 * to the device at {@link flushPages}, which is also where the pool is made longer for them.
 */
export function givePages(s: GpuState, blocks: Iterable<number>): void {
  const pg = s.paging, { nx, ny, cells } = s, L = pg.L;
  for (const b of blocks) {
    if (b < 0 || b >= pg.pageOf.length || pg.pageOf[b] !== 0) continue;
    const page = pg.used++;
    pg.pageOf[b] = page; pg.blockOf[page] = b; pg.fresh.push(page);
    const x0 = (b % pg.bx) * PAGE, y0 = ((b / pg.bx) | 0) * PAGE;
    for (let ly = 0; ly < PAGE && y0 + ly < ny; ly++) for (let lx = 0; lx < PAGE && x0 + lx < nx; lx++) {
      const c = (y0 + ly) * nx + x0 + lx, l = ly * PAGE + lx;
      for (let a = 0; a < L; a++) pg.slotTab[a * cells + c] = placeOf(pg, page, a, l);
      if (pg.pairTab) for (let q = 0; q < L * L; q++) pg.pairTab[q * cells + c] = placeOf(pg, page, q, l);
    }
  }
}
/** A page for every block in `ring` blocks of one of `blocks`. */
export function givePagesNear(s: GpuState, blocks: Iterable<number>, ring = 1): void {
  const pg = s.paging, want: number[] = [];
  for (const b of blocks) {
    const x = b % pg.bx, y = (b / pg.bx) | 0;
    for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      const u = x + dx, v = y + dy;
      if (u >= 0 && v >= 0 && u < pg.bx && v < pg.by && pg.pageOf[v * pg.bx + u] === 0) want.push(v * pg.bx + u);
    }
  }
  if (want.length) givePages(s, want);
}
/** The block a column is in. */
export const blockOfColumn = (s: GpuState, c: number) =>
  (((c / s.nx) | 0) / PAGE | 0) * s.paging.bx + ((c % s.nx) / PAGE | 0);

/**
 * THE POOL MADE LONGER, to `chunks` chunks: a new buffer with the old one copied into the front of it. Nothing
 * moves — the pool is last — so every offset stands, and only what was made over the old buffer is stale (the
 * groups: `bound` let go here, the rest by `paging.rev`). Call it only with no encoder open over the old one.
 */
export function growPool(s: GpuState, chunks: number): void {
  const pg = s.paging;
  if (chunks <= pg.chunks) return;
  const old = s.field, words = s.offset.pool + chunks * CHUNK_COLS * pg.W;
  const next = s.device.createBuffer({
    size: words * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    label: "solver state",
  });
  const enc = s.device.createCommandEncoder({ label: "pool grows" });
  enc.copyBufferToBuffer(old, 0, next, 0, s.floats * 4);
  s.device.queue.submit([enc.finish()]);
  old.destroy();
  s.field = next; s.floats = words; s.length.pool = chunks * CHUNK_COLS * pg.W; pg.chunks = chunks;
  s.bound = null; pg.rev++;
}

/**
 * SEND WHAT {@link givePages} GAVE: the pool made longer if the pages do not fit it, the tables' new entries, and
 * what each new page starts with. Before a frame's passes are encoded.
 */
export function flushPages(s: GpuState): void {
  const pg = s.paging, q = s.device.queue, { nx, ny, cells } = s;
  const need = Math.ceil(pg.used / CHUNK_PAGES);
  if (need > pg.chunks) growPool(s, Math.min(pg.most, Math.max(need, pg.chunks * 2)));
  if (!pg.restSent) {
    pg.restSent = true;
    // (The pool's first place is what a column with no page reads: a column at rest.)
    for (const name of [...PAGED_SLOT, ...PAGED_PAIR]) if (restOf(name) !== 0) q.writeBuffer(s.field, s.offset[name] * 4, new Float32Array([restOf(name)]));
  }
  if (!pg.fresh.length) return;
  const fresh = pg.fresh; pg.fresh = [];
  const tabs: [number, Int32Array, number][] = [[s.offset.slotAt, pg.slotTab, pg.L]];
  if (pg.pairTab) tabs.push([s.offset.pairAt, pg.pairTab, pg.L * pg.L]);
  if (fresh.length > 24) {
    // (Many: the rows they lie in, whole, a plane at a time.)
    let lo = ny, hi = 0;
    for (const page of fresh) { const y0 = ((pg.blockOf[page] / pg.bx) | 0) * PAGE; if (y0 < lo) lo = y0; if (y0 + PAGE > hi) hi = y0 + PAGE; }
    hi = Math.min(hi, ny);
    for (const [at, tab, planes] of tabs) for (let a = 0; a < planes; a++) {
      const from = a * cells + lo * nx, n = (hi - lo) * nx;
      q.writeBuffer(s.field, (at + from) * 4, tab.buffer, tab.byteOffset + from * 4, n * 4);
    }
  } else {
    for (const page of fresh) {
      const b = pg.blockOf[page], x0 = (b % pg.bx) * PAGE, y0 = ((b / pg.bx) | 0) * PAGE, n = Math.min(PAGE, nx - x0);
      for (const [at, tab, planes] of tabs) for (let a = 0; a < planes; a++) for (let ly = 0; ly < PAGE && y0 + ly < ny; ly++) {
        const from = a * cells + (y0 + ly) * nx + x0;
        q.writeBuffer(s.field, (at + from) * 4, tab.buffer, tab.byteOffset + from * 4, n * 4);
      }
    }
  }
  // WHAT A NEW PAGE STARTS WITH, where that is not nought (the pool is made of noughts).
  const row = new Float32Array(PAGE_COLS);
  for (const init of pg.inits) {
    const planes = pg.planes[init.name]!, src = init.src;
    const has = src ? Math.min(planes, Math.floor(src.length / cells)) : planes;
    for (const page of fresh) {
      const b = pg.blockOf[page], x0 = (b % pg.bx) * PAGE, y0 = ((b / pg.bx) | 0) * PAGE;
      for (let a = 0; a < has; a++) {
        if (src) {
          row.fill(restOf(init.name));
          let any = false;
          for (let ly = 0; ly < PAGE && y0 + ly < ny; ly++) for (let lx = 0; lx < PAGE && x0 + lx < nx; lx++) {
            const v = src[a * cells + (y0 + ly) * nx + x0 + lx];
            row[ly * PAGE + lx] = v;
            if (v !== 0) any = true;
          }
          if (!any) continue;
        } else row.fill(init.value ?? 0);
        q.writeBuffer(s.field, (s.offset[init.name] + placeOf(pg, page, a, 0)) * 4, row);
      }
    }
  }
}

/**
 * SEND A WHOLE FIELD, as the host holds it (as long as the map makes it): where it lies if it is not paged, and
 * into the pages if it is — what the host holds for a column with no page is not sent, and is that column at rest
 * or there would be a page. `skipBlank`: nothing is sent of a chunk that is all rest, into a pool nothing has
 * written yet.
 */
export function putField(s: GpuState, name: FieldName, data: ArrayLike<number> & { length: number }, skipBlank = false): void {
  const q = s.device.queue;
  if (!pagedKind(name)) {
    if (skipBlank) {
      let any = false;
      for (let k = 0; k < data.length; k++) if (data[k] !== 0) { any = true; break; }
      if (!any) return;
    }
    q.writeBuffer(s.field, s.offset[name] * 4, data instanceof Float32Array ? data : Float32Array.from(data));
    return;
  }
  const pg = s.paging, { nx, ny, cells } = s, rest = restOf(name);
  const planes = Math.min(pg.planes[name]!, Math.floor(data.length / cells));
  const chunks = Math.ceil(pg.used / CHUNK_PAGES);
  for (let K = 0; K < chunks; K++) {
    const buf = new Float32Array(CHUNK_COLS * planes);
    if (rest !== 0) buf.fill(rest);
    let any = rest !== 0;
    for (let page = Math.max(1, K * CHUNK_PAGES); page < Math.min(pg.used, (K + 1) * CHUNK_PAGES); page++) {
      const b = pg.blockOf[page], x0 = (b % pg.bx) * PAGE, y0 = ((b / pg.bx) | 0) * PAGE, at = (page % CHUNK_PAGES) * PAGE_COLS;
      for (let a = 0; a < planes; a++) for (let ly = 0; ly < PAGE && y0 + ly < ny; ly++) for (let lx = 0; lx < PAGE && x0 + lx < nx; lx++) {
        const v = data[a * cells + (y0 + ly) * nx + x0 + lx];
        if (v !== rest) { buf[a * CHUNK_COLS + at + ly * PAGE + lx] = v; any = true; }
      }
    }
    if (skipBlank && !any) continue;
    q.writeBuffer(s.field, (s.offset[name] + K * CHUNK_COLS * pg.W) * 4, buf);
  }
}

/** Where pages `p0` up to `p1` of a paged field lie, a run for each chunk and plane: what to copy to read them back. */
export function pagedRuns(s: GpuState, name: FieldName, p0 = 1, p1 = s.paging.used): { at: number; len: number }[] {
  const pg = s.paging, planes = pg.planes[name]!, out: { at: number; len: number }[] = [];
  for (let K = (p0 / CHUNK_PAGES) | 0; K * CHUNK_PAGES < p1; K++) {
    const q0 = Math.max(p0, K * CHUNK_PAGES) - K * CHUNK_PAGES, q1 = Math.min(p1, (K + 1) * CHUNK_PAGES) - K * CHUNK_PAGES;
    if (q1 <= q0) continue;
    for (let a = 0; a < planes; a++) out.push({ at: s.offset[name] + K * CHUNK_COLS * pg.W + a * CHUNK_COLS + q0 * PAGE_COLS, len: (q1 - q0) * PAGE_COLS });
  }
  return out;
}
/**
 * OUT OF A COPY OF THE STATE (`raw`, laid out as the buffer is) INTO THE HOST'S OWN ARRAY: pages `p0` up to `p1`
 * of a paged field, each column where the map has it — only rows `y0`…`y1` of them, where those are said, and as
 * many planes as `into` has. A column with no page is left as the host has it.
 */
export function pullPaged(
  s: GpuState, raw: Float32Array, name: FieldName, into: { set: (a: ArrayLike<number>, at: number) => void; length: number },
  p0 = 1, p1 = s.paging.used, y0 = 0, y1 = s.ny - 1,
): void {
  const pg = s.paging, { nx, ny, cells } = s;
  const planes = Math.min(pg.planes[name]!, Math.floor(into.length / cells));
  for (let page = Math.max(1, p0); page < p1; page++) {
    const b = pg.blockOf[page], x0 = (b % pg.bx) * PAGE, by0 = ((b / pg.bx) | 0) * PAGE, n = Math.min(PAGE, nx - x0);
    if (by0 > y1 || by0 + PAGE <= y0) continue;
    for (let a = 0; a < planes; a++) {
      const w = s.offset[name] + placeOf(pg, page, a, 0);
      for (let ly = 0; ly < PAGE && by0 + ly < ny; ly++) {
        const y = by0 + ly;
        if (y < y0 || y > y1) continue;
        into.set(raw.subarray(w + ly * PAGE, w + ly * PAGE + n), a * cells + y * nx + x0);
      }
    }
  }
}
/** Every block in which the host holds anything but a column at rest, in the fields that are paged. */
function restlessBlocks(s: GpuState, f: ColumnField): number[] {
  const pg = s.paging, { nx, ny, cells } = s, on = new Uint8Array(pg.pageOf.length);
  const look = (data: ArrayLike<number>, rest = 0) => {
    const planes = Math.floor(data.length / cells);
    for (let a = 0; a < planes; a++) for (let y = 0; y < ny; y++) {
      const row = a * cells + y * nx, br = ((y / PAGE) | 0) * pg.bx;
      for (let x = 0; x < nx; x++) if (data[row + x] !== rest) on[br + ((x / PAGE) | 0)] = 1;
    }
  };
  look(f.depth); look(f.fx); look(f.fy); look(f.delta); look(f.rate); look(f.breakAge, -1); look(f.broke);
  look(f.velo); look(f.iterA); look(f.iterB); look(f.falls.throwX); look(f.falls.throwY); look(f.material);
  look(f.foul); look(f.ice); look(f.over); look(f.under); look(f.bestMat); look(f.falls.cliffCol);
  const out: number[] = [];
  for (let b = 0; b < on.length; b++) if (on[b]) out.push(b);
  return out;
}

/** Widened once, so `material` can ride in the float buffer with the rest. */
const wideScratch = new WeakMap<ColumnField, Float32Array>();
const cliffScratch = new WeakMap<ColumnField, Float32Array>();

/**
 * The arrays the HOST can still write, and therefore the only ones that have
 * to go up once the device owns the state.
 *
 * Everything else — the fall state, the breaking state, the scratch the
 * passes use between themselves — is the device's from the first frame, and
 * sending the host's stale copy of it back every frame is not just wasted
 * bandwidth, it would overwrite the device's own work with a readback that is
 * a frame old. What the host does write is water: a spring pours, a pipe
 * pours, a brush paints, a drop lands, the editor raises the ground.
 *
 * @see uploadArrivals
 */
export const HOST_WRITES = ["ground", "depth", "material", "fx", "fy"] as const;

/**
 * The runs of the packed buffer the host still reads, as [first, last] pairs.
 *
 * The whole field is nearly ten megabytes on a 256 square map and it was all
 * coming back every frame, which cost about fifty milliseconds and paced the
 * simulation to itself. Most of it is the device talking to itself: the
 * limiter's scale, the diffusion's three iterates, the divergence's delta, the
 * landings' kicks and caps, the material argmax, the cliff index. Nothing on
 * this side has ever read one of them outside the comparison harness.
 *
 * WHAT IS LEFT, and why:
 *   depth, material, fx, fy   the surface mesh, the foam, the flow wash, a
 *                             drop looking for what is under it, the volume
 *                             and wet-tile counts in the store
 * `broke` is not here either: the foam that read it is a device pass now.
 *   air                       a sheet in the air, drawn and painted
 *   front, head               how far down its wall a fall has got, which is
 *                             the whole of what the sheet renderer needs of it
 *   throwX, throwY            the launch the sheet is drawn on
 *   washNow, foamNow          the two fields the current carries, advected on
 *                             the device now and drawn from textures here
 *   spawn                     the spray's outbox
 *
 * `ground` is not here: the host owns it, the device never writes it. Neither
 * are `rate` and `breakAge` — grep says nothing outside the solver has ever
 * read either.
 *
 * NOR ARE `frontSpeed`, `headSpeed`, `since` AND `shed`, and that one is a
 * trade rather than a fact. They are a fall's own workings, nothing draws
 * them, and together they are two thirds of what was coming back. The cost is
 * that switching BACK to the CPU mid-fall hands it speeds and timers a frame
 * or two old: a sheet re-accelerates from slightly the wrong speed and a
 * spray bank restarts. Both settle inside a frame and neither is visible; a
 * readback four times the size, every frame, for ever, is visible.
 *
 * The runs are named in pairs because the fields are laid out in `FIELDS`
 * order and a run of them is one copy rather than one per array.
 *
 * DEPTH IS NOT HERE EITHER, and it is the one field that is neither a list nor
 * a slow refresh: it comes back by the BAND, the rows the device's own
 * dispatch region covered, because those are the only rows it can have
 * changed. See `setDepthBand`, which is where the argument is.
 *
 * NOR IS THE SPRAY'S OUTBOX, which is a head and not a run: the drops are
 * claimed in order from the front, so what is worth copying is however many
 * were claimed and not the whole ceiling of four thousand. That leaves this
 * list empty, and it is kept because the SHAPE is the point — a run that has
 * to come back whole, every frame, would go here, and nothing does any more.
 */
export const READ_BACK: readonly (readonly [FieldName, FieldName])[] = [];

/**
 * THE CARRIED FIELDS, and they come back SLOWLY.
 *
 * The flow wash and the foam are half a megabyte a frame, and the surface is
 * no longer drawn from the host's copy of either — the device fills those
 * textures itself. What is left reading them is the falls renderer, which
 * samples them at the lips and nowhere else, and that is what the lip list
 * carries.
 *
 * The MATERIAL and the two FLUXES are here for the same reason and by the same
 * argument. Nothing reads a flux on the host but `pourOf`, which asks about
 * one edge of one lip; nothing reads a material but the falls' colour and the
 * surface's texture, and the texture is filled from `matByte` now. Both ride
 * the lip row per frame, and come back whole only for the handover.
 *
 * So why come back at all? THE HANDOVER. Switch the solver off and
 * `drawGpuWater` starts advecting these arrays again from wherever they are,
 * and the textures go back to being views over them — so a host copy that is
 * minutes stale shows a visibly wrong pattern for the second it takes to
 * re-settle. Once every {@link CARRY_EVERY} readbacks keeps it under half a
 * second stale, which is invisible on a pattern that drifts this slowly, for
 * a thirtieth of the bandwidth.
 */
export const CARRIED_BACK: readonly (readonly [FieldName, FieldName])[] = [
  ["material", "fy"],
  ["washNow", "washNow"],
  ["foamNow", "foamNow"],
];

/**
 * How many readbacks apart the carried fields came back whole, before they
 * were rolled; kept as the bound a harness waits for a full one inside.
 * @see requestFull
 */
export const CARRY_EVERY = 30;

/**
 * How many readbacks the DEPTH takes to come back whole, a slice of rows each.
 *
 * The host's copy is read now by name — the drops, the pipe mouths, the
 * cursor ask for the cells they read, and the device answers those — so the
 * rest of it is only the slow refresh the save and the handover to the CPU
 * solver see. That used to be the whole band, every frame nothing was named
 * and every thirty when something was: on a flooded 204 tile map with a deck,
 * five megabytes. A thirtieth of the rows each readback keeps the same
 * staleness, the whole map every thirty, for a thirtieth of the bytes.
 */
export const DEPTH_ROLL = 30;

/**
 * And how many the CARRIED FIELDS take — the material, both fluxes on every
 * slot pair, the wash and the foam. Nothing reads them while the device runs
 * but the handover back to the CPU solver, so they roll slower: on the same
 * map they were twenty seven megabytes in one frame every thirty. @see
 * CARRIED_BACK
 */
export const CARRY_ROLL = 120;

/**
 * The FALLS, which do not come back as arrays at all. @see FALL_OUT_STRIDE
 *
 * `air`, `front`, `head`, `throwX` and `throwY` used to be three runs of this
 * list and two megabytes of the three and a half that came down every frame.
 * They are now a list of the lips that actually have anything on them, and the
 * length of the copy is decided per frame from how many there were last time —
 * which is why this is not one of the runs above, where the length is fixed
 * when the solver is built.
 */
export const FALL_OUT_BACK: readonly (readonly [FieldName, FieldName])[] = [
  ["air", "air"], ["front", "head"], ["throwX", "throwY"],
];

/**
 * A texture the DEVICE fills, and the field of the packed buffer it is filled
 * from.
 *
 * The water surface is drawn from six single-channel textures, and until now
 * every one of them was a view over a host array that Pixi re-uploaded every
 * frame — a megabyte and three quarters going up to say what the device had
 * just sent down. The arrays are still the host's copy, because the falls
 * renderer, the pipes and the wet count all read them, but the TEXTURE no
 * longer comes from them: a buffer-to-texture copy on the end of the solver's
 * own command buffer fills it straight from the state the passes just wrote.
 *
 * @see copyOut, which is where the alignment rule is stated.
 */
export type Sink = {
  name: FieldName;
  texture: GPUTexture;
  /**
   * Bytes a texel, which is four for the `r32float` fields and ONE for the
   * material — whose texture is `r8unorm` and whose source is therefore a
   * field of packed bytes rather than a field of floats. @see createMatpack
   */
  texel?: 1 | 4;
  /**
   * Texels a ROW, where the field is not laid out a map row at a time. The
   * fall latch is a flat list and is copied LATCH_ROW wide, which any map can
   * take. Absent, a row is the map's width. @see LATCH_ROW
   */
  width?: number;
};

/**
 * Fill the render textures from the packed buffer, in the frame's own encoder.
 *
 * ON THE END OF THE SOLVER'S COMMAND BUFFER and not on its own, because the
 * queue runs command buffers in submission order: the copy is after every
 * pass that writes what it copies, and before the render that samples it,
 * without a single barrier or fence of our own.
 *
 * THE 256-BYTE ROW RULE. `bytesPerRow` must be a multiple of 256 whenever more
 * than one row is copied, and a row here is `nx` floats. A 256-column map —
 * which is what a 64-tile map is — gives 1024 and is fine; a map whose width
 * is not a multiple of 64 is not. Such a field is first copied into rows that
 * ARE 256 bytes apart by `createPadOut`, and `padded` says where each went; a
 * caller that does not pad keeps the old answer, which is to not wire those
 * sinks up and upload from the host.
 */
export function copyOut(
  enc: GPUCommandEncoder, s: GpuState, sinks: readonly Sink[],
  padded?: ReadonlyMap<Sink, { buffer: GPUBuffer; offset: number; bytesPerRow: number; rows: number }>,
) {
  for (const sink of sinks) {
    const texel = sink.texel ?? 4;
    // ROWS THE WRONG WIDTH were put somewhere they are not. @see createPadOut
    const p = padded?.get(sink);
    if (p) {
      enc.copyBufferToTexture(
        { buffer: p.buffer, offset: p.offset, bytesPerRow: p.bytesPerRow, rowsPerImage: p.rows },
        { texture: sink.texture },
        { width: sink.width ?? s.nx, height: p.rows, depthOrArrayLayers: 1 },
      );
      continue;
    }
    // AS MANY ROWS AS THE FIELD HAS, which is not `ny` on a map with storeys.
    //
    // Every per-slot field is a stack of planes — depth and the material are
    // `cells * layers`, the fluxes are `cells * layers * layers` — and the
    // textures are built that tall, a plane per storey. This copied `ny` rows
    // of them: plane nought and nothing else. So on a bridged map the deck's
    // plane of the depth texture was never written by the device at all. It
    // held the zeros it was created with, the shader read every column on
    // every span as dry, and dropped the quad.
    //
    // Which is water that is correctly solved, correctly read back, correctly
    // labelled into a sheet — and drawn by nothing. It cost four rounds of
    // looking in the wrong place, because every check that uploads the depths
    // from the host's copy draws it perfectly.
    //
    // Taken off the field's own length rather than a table of which field is
    // which shape, so nothing has to be kept in step with `LENGTHS`: the field
    // is `length` floats, a row is `nx` texels, and the rest is division. At
    // one layer every one of these is the `ny` it used to be.
    const across = sink.width ?? s.nx;
    // (A paged field has no rows to copy: it comes through the padding pass, always. @see rowFits)
    if (pagedKind(sink.name)) continue;
    const rows = Math.min(
      Math.floor((s.length[sink.name] * 4) / (across * texel)),
      sink.texture.height,
    );
    if (rows <= 0) continue;
    enc.copyBufferToTexture(
      {
        buffer: s.field,
        offset: s.offset[sink.name] * 4,
        bytesPerRow: across * texel,
        rowsPerImage: rows,
      },
      { texture: sink.texture },
      { width: across, height: rows, depthOrArrayLayers: 1 },
    );
  }
}

/**
 * A shader module that SAYS WHY it would not compile.
 *
 * `createShaderModule` never throws. A module with a syntax error in it is
 * handed back looking perfectly well, and the first sign of trouble is the
 * PIPELINE built from it reporting "invalid due to a previous error" — on
 * submit, once a frame, with no line, no reason and nothing to search for. The
 * pass then does nothing, and a pass doing nothing is not a blank screen: it
 * is water that does not move, or foam that never appears, or a gathering that
 * hands back an empty list. Every one of those has been chased as a logic bug
 * at least once in this file's history, twice in one afternoon.
 *
 * So every module in the engine goes through here, and the compiler's own
 * message — with its LINE — reaches the console. It costs one promise per
 * module at startup and nothing per frame.
 *
 * The two that caught me, for the flavour of it: `u32 + i32` in the
 * gathering's list write, and a parameter named `top` in the foam's sampler
 * where the body already had a local by that name. Both one-liners, both
 * silent, both hours.
 */
export function shaderModule(
  device: GPUDevice, code: string, label: string,
): GPUShaderModule {
  const module = device.createShaderModule({ code, label });
  void module.getCompilationInfo?.().then((info) => {
    for (const m of info.messages) {
      if (m.type === "info") continue;
      console.error(
        `GPU: the ${label} shader, line ${m.lineNum}:${m.linePos} — ${m.message}`,
      );
    }
  }).catch(() => { /* an implementation without compilation info */ });
  return module;
}

/**
 * Whether a map is the right shape for {@link copyOut}, PER TEXEL SIZE.
 *
 * The 256-byte row rule is about BYTES, so it is a different question for a
 * four-byte float than for the material's single byte: 256 columns gives 1024
 * and 256, both fine, while 128 columns gives 512 and 128 — the floats can
 * still be copied and the material cannot. Asked once for the whole layer this
 * came out as the stricter answer for everything, which quietly took the five
 * float textures off the device on any map narrower than 256.
 */
export const canCopyOut = (nx: number, texel: 1 | 4) =>
  (nx * texel) % 256 === 0;

/** Where a run starts and how long it is, in floats. @see READ_BACK */
export function runsOf(s: GpuState): { at: number; len: number }[] {
  return READ_BACK.map(([first, last]) => ({
    at: s.offset[first],
    len: s.offset[last] + s.length[last] - s.offset[first],
  }));
}

/**
 * WHAT THE HOST ADDED, as a list, and nothing else.
 *
 * This is the piece that lets the device own the water. Sending the host's
 * copy up — whole arrays, or a difference of them — means both sides hold the
 * state and every frame has to reconcile two versions of it across a boundary
 * three to five frames wide. That reconciliation is where every water fault in
 * this port came from: pours wiped by a readback older than the upload that
 * carried them, water lost at the edge of a region, totals that drifted down
 * as a puddle spread. A list of what was ADDED has nothing to reconcile. It is
 * also about four orders of magnitude smaller.
 *
 * Returns how many arrivals went up, which is what the pass is sized from.
 */
export function uploadArrivals(
  s: GpuState, f: ColumnField, a: Arrivals, scratch: Float32Array,
): number {
  if (a.n === 0) return 0;
  const n = Math.min(a.n, (scratch.length / ARRIVE_STRIDE) | 0);
  for (let k = 0; k < n; k++) {
    const i = a.cell[k], at2 = k * ARRIVE_STRIDE;
    scratch[at2] = i;
    scratch[at2 + 1] = a.depth[i];
    scratch[at2 + 2] = a.fx[i];
    scratch[at2 + 3] = a.fy[i];
    scratch[at2 + 4] = a.mat[i];
  }
  s.device.queue.writeBuffer(
    s.field, s.offset.arrive * 4, scratch, 0, n * ARRIVE_STRIDE,
  );
  void f;
  return n;
}

/**
 * Put the whole of a CPU field onto the device.
 *
 * All of it, every time, because this is the COMPARISON path: a partial upload
 * that happens to be right for one scene is a fault waiting for another. What
 * the real solver uploads per frame is a much shorter list — see the plan's
 * "host side per frame" — and that is an optimisation to make once the passes
 * are right, not before.
 */
export function upload(s: GpuState, f: ColumnField) {
  const q = s.device.queue;
  // NOUGHT IS NOT SENT TO A BUFFER THAT IS ALL NOUGHT. A buffer just made is, and most of a new map's state is —
  // every flux, every scratch plane, every fall's — so the first upload copied megabytes of zeroes over zeroes:
  // an eighth of a second on a new 96 tile map. Only the first: after it the buffer holds whatever ran.
  const blank = s.blank;
  s.blank = false;
  // THE PAGES FIRST: one for every block, or for those the host holds water in and the blocks round them — what
  // it holds anywhere else is a column at rest, which is what a column with no page is. @see PAGED_SLOT
  if (s.paging.sparse) givePagesNear(s, restlessBlocks(s, f));
  else givePages(s, Array.from(s.paging.pageOf, (_, b) => b));
  flushPages(s);
  void q;
  const put = (name: FieldName, data: Float32Array) => putField(s, name, data, blank);
  put("ground", f.ground);
  put("depth", f.depth);
  put("roof", f.roof);
  put("slotMask", slotMaskOf(f));
  // ONLY WHEN THERE IS ONE. A map with no inflow leaves the slice untouched
  // and the shader never reads it, because `rimHeld` is false. @see spill
  if (f.rim) put("rim", f.rim);
  put("fx", f.fx);
  put("fy", f.fy);
  put("windX", f.windX);
  put("windY", f.windY);
  put("keepOf", f.keepOf);
  put("delta", f.delta);
  put("rate", f.rate);
  put("breakAge", f.breakAge);
  put("broke", f.broke);
  put("velo", f.velo);
  put("iterA", f.iterA);
  put("iterB", f.iterB);
  const s2 = f.falls;
  // (Every edge that can fall its place, before any fall is sent to one. @see FALL_FIELDS)
  slotEdges(s, f, null, true);
  put("edgeSlot", Float32Array.from(s.edgeSlot));
  put("front", packFall(s, s2.front));
  put("head", packFall(s, s2.head));
  put("frontSpeed", packFall(s, s2.frontSpeed));
  put("headSpeed", packFall(s, s2.headSpeed));
  put("since", packFall(s, s2.since, CLING));
  put("shed", packFall(s, s2.shed));
  put("throwX", s2.throwX);
  put("throwY", s2.throwY);

  // The cliff index is integers, and rides here as floats like `material`:
  // an index up to a few hundred thousand is exact in f32 to 2^24.
  let idx = cliffScratch.get(f);
  if (!idx || idx.length !== s.length.cliff) {
    idx = new Float32Array(s.length.cliff);
    cliffScratch.set(f, idx);
  }
  idx.fill(-1);
  for (let k = 0; k < s2.cliffN && k < idx.length; k++) idx[k] = s2.cliff[k];
  put("cliff", idx);
  put("air", packFall(s, f.falls.air));
  // `bestMat` is a Uint8Array on the CPU and rides here as floats, the same
  // way `material` does and for the same reason.

  let wide = wideScratch.get(f);
  if (!wide || wide.length !== f.material.length) {
    wide = new Float32Array(f.material.length);
    wideScratch.set(f, wide);
  }
  for (let i = 0; i < f.material.length; i++) wide[i] = f.material[i];
  put("material", wide);
  put("foul", f.foul);
  put("ice", f.ice);
  put("over", f.over);
  put("under", f.under);
  { const shown = new Float32Array(f.depth.length); for (let i = 0; i < shown.length; i++) shown[i] = f.depth[i] + f.ice[i] + f.under[i]; put("shown", shown); }
  for (let i = 0; i < f.bestMat.length; i++) wide[i] = f.bestMat[i];
  put("bestMat", wide);
  // READ BEFORE IT IS WRITTEN by the cliff pass — it is how a column knows
  // whether it was already a lip — so it has to go up with the rest, and it is
  // a byte array, so it rides widened like the material does.
  for (let i = 0; i < s2.cliffCol.length; i++) wide[i] = s2.cliffCol[i];
  put("cliffCol", wide);
  // The fall latch, READ BEFORE IT IS WRITTEN for the same reason, and per
  // edge so it is longer than the scratch above. @see FALL_STOP
  // Bytes on the host, floats here, and the host's is padded to whole rows.
  put("falling", packFall(s, s2.falling));
}

/**
 * The uniform block, as six `vec4`s.
 *
 * Vectors rather than a flat struct of scalars because a uniform buffer aligns
 * members to sixteen bytes: a hand-packed run of loose floats is a silent
 * mismatch where the shader reads the right bytes for the first two fields and
 * rubbish for the rest, which looks exactly like a physics bug.
 */
/**
 * Scratch for {@link writeConsts}, so a substep allocates nothing.
 *
 * MODULE-WIDE rather than per state, because it is written and handed to
 * `writeBuffer` on the same line and never read again — `writeBuffer` copies
 * out of it before it returns, so nothing holds a reference past the call and
 * two states cannot collide over it. Three hundred and twenty bytes and two
 * views, several times a frame, for a block that is overwritten every time.
 *
 * SAFE BECAUSE EVERY CALL WRITES THE SAME SLOTS. A fresh buffer came zeroed,
 * so a slot nobody wrote read as nought; reused, it would read as whatever the
 * last call left there. Nothing below is conditional — the same fixed set goes
 * in every time — so the handful of slots nobody writes are still the zeroes
 * this was allocated with. Add a conditional write here and that stops being
 * true, and the symptom is a pass reading another pass's uniform.
 */
const CONSTS_SCRATCH = new ArrayBuffer(CONSTS_BYTES);
const CONSTS_I32 = new Int32Array(CONSTS_SCRATCH);
const CONSTS_F32 = new Float32Array(CONSTS_SCRATCH);

export function writeConsts(
  s: GpuState, u: PassUniforms, wnx: number, wstride: number, slot = 0,
) {
  const buf = CONSTS_SCRATCH;
  const i32 = CONSTS_I32;
  const f32 = CONSTS_F32;
  i32[0] = u.x0; i32[1] = u.y0; i32[2] = u.x1; i32[3] = u.y1;
  i32[4] = s.nx; i32[5] = s.ny; i32[6] = wnx; i32[7] = wstride;
  f32[8] = u.gain; f32[9] = u.bedGain; f32[10] = u.hMax; f32[11] = u.minHead;
  f32[12] = u.dt; f32[13] = u.windDepth; f32[14] = 1 / u.windDepth;
  f32[15] = u.spread;
  // Nine offsets need three vectors, not two. Squeezing the ninth into a spare
  // slot of the second is how the first draft of this read `keepOf` out of the
  // middle of the wind.
  const o = s.offset;
  i32[16] = o.ground; i32[17] = o.depth; i32[18] = o.material; i32[19] = o.fx;
  // THE RING'S SLOT, folded into the offset rather than sent as an index: the
  // shader reads these three through the offsets it is given, so a substep
  // pointing at its own slice needs nothing on the device to know about it.
  const wcells = s.length.windX / CONSTS_SLOTS;
  const at = slot % CONSTS_SLOTS;
  i32[20] = o.fy; i32[21] = o.scale;
  i32[22] = o.windX + at * wcells; i32[23] = o.windY + at * wcells;
  i32[24] = o.keepOf + at * MATERIAL_SLOTS;
  i32[25] = o.delta; i32[26] = o.air; i32[27] = o.bestMat;
  f32[28] = u.dryDepth; f32[29] = u.fallMin;
  f32[30] = u.gravity; f32[31] = u.breaking;
  i32[32] = o.rate; i32[33] = o.breakAge; i32[34] = o.broke; i32[35] = o.velo;
  i32[36] = o.iterA; i32[37] = o.iterB; i32[38] = o.front; i32[39] = o.head;
  i32[40] = o.frontSpeed; i32[41] = o.headSpeed; i32[42] = o.since;
  i32[43] = o.shed;
  i32[44] = o.throwX; i32[45] = o.throwY; i32[46] = o.cliff; i32[47] = u.cliffN;
  f32[48] = u.diffScale; f32[49] = u.room; f32[50] = u.cell;
  i32[52] = o.spawn; i32[53] = SPAWN_MAX; i32[54] = SPAWN_STRIDE;
  i32[56] = o.kickX; i32[57] = o.kickY; i32[58] = o.capX; i32[59] = o.capY;
  i32[60] = o.cliffCol;
  i32[61] = o.arrive; i32[62] = u.arriveN; i32[63] = ARRIVE_STRIDE;
  i32[64] = o.washNow; i32[65] = o.washNext; i32[66] = o.washSeed;
  i32[67] = o.fallOut;
  i32[72] = o.matByte;
  i32[73] = u.openEdge ? 1 : 0;
  i32[74] = o.wantAt; i32[75] = o.wantOut;
  i32[76] = u.wantN;
  i32[77] = o.rim;
  i32[78] = u.rimMaterial;
  i32[79] = u.rimHeld ? 1 : 0;
  i32[80] = o.roof; i32[81] = u.slots; i32[82] = o.falling; i32[83] = o.fallByte;
  i32[84] = o.slotMask;
  i32[85] = o.foul; i32[86] = o.foulIn; i32[87] = o.volIn;
  i32[68] = o.foamNow; i32[69] = o.foamNext;
  i32[70] = o.splashNow; i32[71] = o.splashIn;
  f32[51] = u.frameDt;
  i32[88] = u.tiles ? 1 : 0; i32[89] = o.tileOn; i32[90] = o.tileList;
  i32[91] = u.tileReach ?? 1;
  // The ice: where it is kept, whether any of it is looked at, and how warm it is over the water. @see fluid/ice
  i32[92] = o.ice; i32[93] = u.iced ? 1 : 0; f32[94] = u.iceTemp ?? MILD; i32[95] = o.shown;
  i32[96] = o.iceIn; i32[97] = o.over; i32[98] = o.under; f32[99] = u.iceSnow ?? 0;
  i32[100] = o.underIn; f32[101] = u.iceSpeed ?? 1; i32[102] = o.edgeSlot; i32[103] = s.length.cliff;
  i32[108] = o.slotAt; i32[109] = o.pairAt;
  // The gusts: each one's phase, how hard it blows (under nought: the wind as sent is read), tiles a wind cell.
  f32[104] = u.gusts?.phase[0] ?? 0; f32[105] = u.gusts?.phase[1] ?? 0; f32[106] = u.gusts ? u.gusts.amp : -1; f32[107] = u.gusts?.cell ?? 1;
  s.device.queue.writeBuffer(s.consts, (slot % CONSTS_SLOTS) * CONSTS_STRIDE, buf);
}

/**
 * Which storeys each column has, a bit a slot, as the bit patterns of floats
 * — the field buffer is floats and the shader bitcasts. A slot is there where
 * its roof is above its ground: the rule every pass already tests, once per
 * plane per edge, after loading both. @see hasSlot
 */
export function slotMaskOf(f: ColumnField): Float32Array {
  const bits = new Uint32Array(f.cells);
  for (let a = 0; a < f.layers; a++) {
    const base = a * f.cells;
    for (let i = 0; i < f.cells; i++) {
      if (f.roof[base + i] > f.ground[base + i]) bits[i] |= 1 << a;
    }
  }
  return new Float32Array(bits.buffer);
}

/** Copy any buffer back off the device, as raw bytes. */
export async function readRaw(
  device: GPUDevice, src: GPUBuffer, bytes: number, from = 0,
): Promise<ArrayBuffer> {
  const staging = device.createBuffer({
    size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(src, from, staging, 0, bytes);
  device.queue.submit([enc.finish()]);
  await staging.mapAsync(GPUMapMode.READ);
  const out = staging.getMappedRange().slice(0);
  staging.unmap();
  staging.destroy();
  return out;
}

/** Copy one array back off the device. */
export async function readField(
  s: GpuState, name: FieldName,
): Promise<Float32Array> {
  if (pagedKind(name)) {
    // (Out of the pool: every chunk's stretch of it, laid out as the map is, at rest where there is no page.)
    const pg = s.paging, planes = pg.planes[name]!;
    const dense = new Float32Array(pg.virtual[name]).fill(restOf(name));
    const raw = new Float32Array(s.floats);
    for (let K = 0; K * CHUNK_PAGES < pg.used; K++) {
      const at = s.offset[name] + K * CHUNK_COLS * pg.W, n = CHUNK_COLS * planes;
      const got = new Float32Array(await readRaw(s.device, s.field, n * 4, at * 4));
      raw.set(got, at);
    }
    pullPaged(s, raw, name, dense);
    return dense;
  }
  const bytes = s.length[name] * 4;
  const staging = s.device.createBuffer({
    size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const enc = s.device.createCommandEncoder();
  enc.copyBufferToBuffer(s.field, s.offset[name] * 4, staging, 0, bytes);
  s.device.queue.submit([enc.finish()]);
  await staging.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(staging.getMappedRange().slice(0));
  staging.unmap();
  staging.destroy();
  // (A fall's array comes back by place: laid out by edge, as every reader of one has it. @see FALL_FIELDS)
  if (isFall(name)) { const dense = new Float32Array(s.edgeSlot.length); unpackFall(s, out, dense, name === "since" ? CLING : 0); return dense; }
  return out;
}

/**
 * The shared head of every solver shader: the state, the constants, and the
 * accessors that turn an array name and an index into an offset.
 *
 * ONE TEXT, so the layout cannot drift between passes — the same argument
 * `render/corner-rule` makes, and it was right there. The accessors are
 * functions rather than pointers because WGSL has no pointers into storage
 * that survive a function boundary, and reading
 * `groundAt(i)` rather than `ground[i]` is the whole of the price.
 */
export const STATE_WGSL = `
// NO BACKTICKS BELOW THIS LINE. Everything here is inside a template literal,
// so one in a WGSL comment ends the shader and leaves TypeScript parsing the
// rest of the file as code. It has cost three separate debugging sessions.
struct Consts {
  box: vec4<i32>,        // x0, y0, x1, y1 — the active box, inclusive
  dims: vec4<i32>,       // nx, ny, wind columns, columns per wind cell
  a: vec4<f32>,          // gain, bedGain, hMax, minHead
  b: vec4<f32>,          // dt, windDepth, 1 / windDepth, spread
  o0: vec4<i32>,         // offsets: ground, depth, material, fx
  o1: vec4<i32>,         // offsets: fy, scale, windX, windY
  o2: vec4<i32>,         // offsets: keepOf, delta, air, bestMat
  c: vec4<f32>,          // dryDepth, fallMin, gravity, breaking on
  o3: vec4<i32>,         // offsets: rate, breakAge, broke, velo
  o4: vec4<i32>,         // offsets: iterA, iterB, front, head
  o5: vec4<i32>,         // offsets: frontSpeed, headSpeed, since, shed
  o6: vec4<i32>,         // offsets: throwX, throwY, cliff, and cliffN
  d: vec4<f32>,          // diffScale, room, cell, spare
  o7: vec4<i32>,         // offset: spawn, then its ceiling and its stride
  o8: vec4<i32>,         // offsets: kickX, kickY, capX, capY
  o9: vec4<i32>,         // cliffCol, then arrive: offset, count, stride
  o10: vec4<i32>,        // offsets: washNow, washNext, washSeed, fallOut
  o11: vec4<i32>,        // offsets: foamNow, foamNext, splashNow, splashIn
  o12: vec4<i32>,        // offset: matByte, open edge, wantAt, wantOut
  o13: vec4<i32>,        // wantN, then the rim: offset, material, whether held
  o14: vec4<i32>,        // roof: offset, how many storeys; falling, fallByte: offsets
  o15: vec4<i32>,        // offsets: slotMask, foul, foulIn, volIn
  o16: vec4<i32>,        // tiles: whether walked, tileOn, tileList, reach
  o17: vec4<i32>,        // ice: offset, whether looked at, the warmth over the water (a float's bits); shown: offset
  o18: vec4<i32>,        // offsets: iceIn (what drifted into a slot, less what drifted out), over, under; the snow lying (a float's bits)
  o19: vec4<i32>,        // offset: underIn (what ran in under a slot's sheet, less what ran out); how hurried the ice is (a float's bits); edgeSlot: offset; how long the list of cliffs may be
  gust: vec4<f32>,       // the two gusts' phases, how hard the wind blows (under nought: read as sent), tiles a wind cell
  o20: vec4<i32>,        // offsets: slotAt, pairAt (each column's place in the pool, by the slot and by the pair)
};

@group(0) @binding(0) var<uniform> consts : Consts;
@group(0) @binding(1) var<storage, read_write> field : array<f32>;
@group(0) @binding(2) var<storage, read_write> reduce : array<atomic<i32>>;
@group(0) @binding(3) var<storage, read_write> acc : array<atomic<i32>>;

// THE BOX THIS SUBSTEP'S LANDINGS FELL IN, after the four regions of acc, so
// it is cleared with them. Four atomicMax words, since a cleared word is
// nought: LAND_BOX_FAR minus the least x and y, then one past the greatest.
// Nothing landed reads as an empty box. @see bankLanding, createLandings
fn landBoxAt() -> i32 { return nx() * ny() * slots() * 5; }

fn nx() -> i32 { return consts.dims.x; }
fn ny() -> i32 { return consts.dims.y; }

// THE TILES. A pass that moves water asks cellOf which column its thread has:
// by the box, or by the list of tiles holding water. @see TILE
fn tileMode() -> bool { return consts.o16.x != 0; }
fn tilesAcross() -> i32 { return (nx() + ${TILE - 1}) / ${TILE}; }
fn tilesDown() -> i32 { return (ny() + ${TILE - 1}) / ${TILE}; }
fn tileReach() -> i32 { return consts.o16.w; }
fn tileOnAt(t: i32) -> bool { return field[consts.o16.y + t] == 1.0; }
fn setTileOn(t: i32, v: f32) { field[consts.o16.y + t] = v; }
fn tileListAt(k: i32) -> i32 { return i32(field[consts.o16.z + k]); }
fn setTileList(k: i32, t: i32) { field[consts.o16.z + k] = f32(t); }
// AN EDGE'S PLACE AMONG THE FALLS, nought for none: place nought of each of a fall's arrays is never written, so
// it reads as nothing, and a write to it is not made. @see FALL_FIELDS
fn fallAt(k: i32) -> i32 { return i32(field[consts.o19.z + k]); }
// A COLUMN'S PLACE IN THE POOL, by the slot and by the pair of slots: nought for a column with no page, which is
// the place of a column at rest and is never written. @see PAGED_SLOT
fn sAt(i: i32) -> i32 { return bitcast<i32>(field[consts.o20.x + i]); }
fn pAt(i: i32) -> i32 { return bitcast<i32>(field[consts.o20.y + i]); }
fn tileOf(x: i32, y: i32) -> i32 { return (y / ${TILE}) * tilesAcross() + x / ${TILE}; }

// WHETHER A NEIGHBOUR WAS WALKED this substep. One that was not carries
// whatever it last held, and nothing may be read off it.
fn inRegion(x: i32, y: i32) -> bool {
  if (tileMode()) {
    if (x < 0 || y < 0 || x >= nx() || y >= ny()) { return false; }
    return tileOnAt(tileOf(x, y));
  }
  return x >= consts.box.x && x <= consts.box.z && y >= consts.box.y && y <= consts.box.w;
}

// THE COLUMN A THREAD WORKS, or x below nought for none. By the box it is the
// box's corner plus the thread; by the tiles the workgroup takes the next
// listed tile and its threads are that tile's columns.
fn cellOf(gid: vec3<u32>, wid: vec3<u32>, lid: vec3<u32>) -> vec2<i32> {
  if (!tileMode()) {
    let x = consts.box.x + i32(gid.x);
    let y = consts.box.y + i32(gid.y);
    if (x > consts.box.z || y > consts.box.w) { return vec2<i32>(-1, -1); }
    return vec2<i32>(x, y);
  }
  let k = i32(wid.y) * ${TILE_ROW} + i32(wid.x);
  if (k >= atomicLoad(&reduce[${TILEN_SLOT}])) { return vec2<i32>(-1, -1); }
  let t = tileListAt(k);
  let x = (t % tilesAcross()) * ${TILE} + i32(lid.x);
  let y = (t / tilesAcross()) * ${TILE} + i32(lid.y);
  if (x >= nx() || y >= ny()) { return vec2<i32>(-1, -1); }
  return vec2<i32>(x, y);
}
fn wnx() -> i32 { return consts.dims.z; }
fn wstride() -> i32 { return consts.dims.w; }
fn gain() -> f32 { return consts.a.x; }
fn bedGain() -> f32 { return consts.a.y; }
fn hMax() -> f32 { return consts.a.z; }
fn minHead() -> f32 { return consts.a.w; }
fn dt() -> f32 { return consts.b.x; }
fn windDepth() -> f32 { return consts.b.y; }
fn invWindDepth() -> f32 { return consts.b.z; }
fn spread() -> f32 { return consts.b.w; }

fn groundAt(i: i32) -> f32 { return field[consts.o0.x + i]; }
fn depthAt(i: i32) -> f32 { return field[consts.o0.y + sAt(i)]; }
// Stored as a float because every material index is exact in f32 — see the
// note at the top of state.ts.
fn materialAt(i: i32) -> u32 { return u32(field[consts.o0.z + sAt(i)]); }
fn fxAt(i: i32) -> f32 { return field[consts.o0.w + pAt(i)]; }
fn fyAt(i: i32) -> f32 { return field[consts.o1.x + pAt(i)]; }
fn scaleAt(i: i32) -> f32 { return field[consts.o1.y + sAt(i)]; }
// THE WIND OVER A WIND CELL. Two gusts, each a plain wave across the map, summed: worked out HERE from their phases
// — sent whole it was a quarter of a megabyte an array a substep on a map of a thousand tiles, to say two sines.
// (Under a wind of less than nought, the wind as the host sent it. @see columns.ts stirWind, gustsNow)
fn windAt(i: i32) -> vec2<f32> {
  if (consts.gust.z < 0.0) { return vec2<f32>(field[consts.o1.z + i], field[consts.o1.w + i]); }
  let at = vec2<f32>(f32(i % wnx()) + 0.5, f32(i / wnx()) + 0.5) * consts.gust.w;
  var v = vec2<f32>(0.0);
${GUSTS.map((g, k) => `  { let d = vec2<f32>(${g.dx}, ${g.dy}); v += d * (consts.gust.z * ${g.weight.toFixed(4)} * sin(dot(at, d) * ${((Math.PI * 2) / g.length).toFixed(8)} + consts.gust.${k === 0 ? "x" : "y"})); }`).join("\n")}
  return v;
}
fn keepOfAt(i: u32) -> f32 { return field[consts.o2.x + i32(i)]; }
fn deltaAt(i: i32) -> f32 { return field[consts.o2.y + sAt(i)]; }
fn airAt(k: i32) -> f32 { return field[consts.o2.z + fallAt(k)]; }
fn bestMatAt(i: i32) -> f32 { return field[consts.o2.w + sAt(i)]; }
fn dryDepth() -> f32 { return consts.c.x; }
fn fallMin() -> f32 { return consts.c.y; }
fn gravity() -> f32 { return consts.c.z; }
fn breakingOn() -> f32 { return consts.c.w; }
/** Whether the map's rim is emptied every substep. @see openEdgeRim */
fn openEdgeOn() -> bool { return consts.o12.y != 0; }

/** Which cell the host's k-th question is about. @see WANT_MAX */
fn wantAt(k: i32) -> i32 { return i32(field[consts.o12.z + k]); }
/** And where its answer goes. */
fn setWantOut(k: i32, v: f32) { field[consts.o12.w + k] = v; }
/** How many it asked. */
fn wantN() -> i32 { return consts.o13.x; }

/** The level the rim's k-th step is held at. @see Grid.inflow */
fn rimLevelAt(k: i32) -> f32 { return field[consts.o13.y + k]; }
/** Which fluid arrives over the rim. */
fn rimMaterial() -> f32 { return f32(consts.o13.z); }
/** Whether any of the rim is held at a level at all. */
fn rimHeld() -> bool { return consts.o13.w != 0; }

/** The underside of whatever is over a slot, or the open sky. @see fluid/slots */
fn roofAt(i: i32) -> f32 { return field[consts.o14.x + i]; }
/** How many STOREYS a column has. @see ColumnField.layers */
fn slots() -> i32 { return consts.o14.y; }
/** Which storeys column i has, a bit a slot. @see slotMaskOf */
fn slotMaskAt(i: i32) -> u32 { return bitcast<u32>(field[consts.o15.x + i]); }
// HOW FOULED A SLOT'S FLUID IS, nought to one, and the two sums that mix it.
// The materials that mix are 1, clean, and 2, fouling. @see CLEAN_MATERIAL
// WATER LOCKED AS ICE, and the rates it comes and goes by: the twins of fluid/ice, which says why.
fn icedOn() -> bool { return consts.o17.y != 0; }
fn iceTemp() -> f32 { return bitcast<f32>(consts.o17.z); }
fn iceSnow() -> f32 { return bitcast<f32>(consts.o18.w); }
// A THAW IS NOT EVEN: what a column's thaw is multiplied by, where it is. Whole numbers and a hash of them — the
// twins of fluid/ice patchHash, patchNoise and thawPatch, to the bit of the hash.
fn patchHash(x: i32, y: i32, salt: u32) -> f32 {
  var h = (bitcast<u32>(x) * 0x27d4eb2du) ^ (bitcast<u32>(y) * 0x165667b1u) ^ (salt * 0x9e3779b1u);
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  h = h ^ (h >> 13u);
  return f32(h) / 4294967296.0;
}
fn patchNoise(x: i32, y: i32, period: i32, salt: u32) -> f32 {
  let i = x / period;
  let j = y / period;
  let u = (f32(x - i * period) + 0.5) / f32(period);
  let v = (f32(y - j * period) + 0.5) / f32(period);
  let a = u * u * (3.0 - 2.0 * u);
  let b = v * v * (3.0 - 2.0 * v);
  let top = patchHash(i, j, salt) * (1.0 - a) + patchHash(i + 1, j, salt) * a;
  let low = patchHash(i, j + 1, salt) * (1.0 - a) + patchHash(i + 1, j + 1, salt) * a;
  return top * (1.0 - b) + low * b;
}
fn thawPatch(x: i32, y: i32) -> f32 {
  return 0.4 + 1.2 * (0.65 * patchNoise(x, y, ${PATCH_BROAD}, 11u) + 0.35 * patchNoise(x, y, ${PATCH_FINE}, 29u));
}
// (The step its freezing and thawing go by: the step, times how hurried it is asked to be.)
fn iceDt() -> f32 { return dt() * bitcast<f32>(consts.o19.y); }
// What shallow water's freezing is multiplied by on snow, or ground frozen hard. The twin of fluid/ice onSnow.
fn onSnow(depth: f32, temp: f32) -> f32 {
  if (depth >= ${num(SNOW_DEEP)} || temp >= 0.0) { return 1.0; }
  let cold = clamp(max(iceSnow(), -temp / 8.0), 0.0, 1.0);
  return 1.0 + ${num(FILM_COLD - 1)} * (1.0 - depth / ${num(SNOW_DEEP)}) * cold;
}
fn iceAt(i: i32) -> f32 { return field[consts.o17.x + sAt(i)]; }
fn setIce(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o17.x + p] = v; } }
fn iceInAt(i: i32) -> f32 { return field[consts.o18.x + sAt(i)]; }
fn setIceIn(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o18.x + p] = v; } }
// DRIFT: how freely ice of a thickness goes with the water, and what goes with a move of it. The twins of
// fluid/ice driftOf and iceCarried.
fn iceDrift(ice: f32) -> f32 { return clamp(1.0 - ice / ${num(LOCK)}, 0.0, 1.0); }
fn iceCarried(amt: f32, src: i32, dst: i32) -> f32 {
  let ice = iceAt(src);
  let depth = field[consts.o0.y + sAt(src)];
  if (ice <= 0.0 || depth <= 0.0) { return 0.0; }
  return ice * min(1.0, amt / depth) * iceDrift(ice) * iceDrift(iceAt(dst));
}
fn iceCover(ice: f32) -> f32 {
  let t = clamp(ice / ${num(SKIN)}, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
// (The colder, the faster water may run and still freeze. The twin of fluid/ice stillOf.)
fn iceStill(speed: f32, temp: f32) -> f32 { let r = speed / (${num(V_STILL)} * (1.0 + max(0.0, -temp) / ${num(COLD_STILLS)})); return 1.0 / (1.0 + r * r); }
fn foulAt(i: i32) -> f32 { return field[consts.o15.y + sAt(i)]; }
fn setFoul(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o15.y + p] = v; } }
fn foulInAt(i: i32) -> f32 { return field[consts.o15.z + sAt(i)]; }
fn setFoulIn(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o15.z + p] = v; } }
fn volInAt(i: i32) -> f32 { return field[consts.o15.w + sAt(i)]; }
fn setVolIn(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o15.w + p] = v; } }
/** Whether column i has storey a: a slot whose roof is above its ground. */
fn hasSlot(i: i32, a: i32) -> bool { return ((slotMaskAt(i) >> u32(a)) & 1u) != 0u; }
/** The start of slot a's plane, which is a whole map of columns. */
fn slotBase(a: i32) -> i32 { return a * nx() * ny(); }
/**
 * THE FLUX PLANE from slot a to slot b, as a base index.
 *
 * An edge between two columns is not one channel once the columns have slots
 * in them: a road alongside a bridge meets both the deck and the channel
 * under it, and each is its own edge with its own momentum. The twin of
 * ColumnField.fx, plane for plane.
 */
fn pairBase(a: i32, b: i32) -> i32 { return (a * slots() + b) * nx() * ny(); }

/**
 * Whether this column is the rim water LEAVES by, rather than water.
 *
 * With an open edge the outermost ring is emptied every substep and refilled
 * from inside, so the rate there is a whole column arriving and going again —
 * the largest there is, and nothing to do with a wave coming apart.
 */
fn openEdgeRim(i: i32) -> bool {
  if (!openEdgeOn()) { return false; }
  let x = i % nx();
  let y = i / nx();
  return x == 0 || y == 0 || x == nx() - 1 || y == ny() - 1;
}
fn rateAt(i: i32) -> f32 { return field[consts.o3.x + sAt(i)]; }
fn breakAgeAt(i: i32) -> f32 { return field[consts.o3.y + sAt(i)]; }
fn brokeAt(i: i32) -> f32 { return field[consts.o3.z + sAt(i)]; }
fn setRate(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o3.x + p] = v; } }
fn setBreakAge(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o3.y + p] = v; } }
fn setBroke(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o3.z + p] = v; } }
// (And what is drawn of it with it: the water and its ice together. Set a slot's ice BEFORE its depth.)
// A SHEET IS THE FLOOR: where a slot's ice is locked, what is parked under it and the ice are ground to the water
// on it, and that water is its depth. Elsewhere the ice floats in the depth. The twins of fluid/columns.
fn underAt(i: i32) -> f32 { return field[consts.o18.z + sAt(i)]; }
fn setUnder(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o18.z + p] = v; } }
fn underInAt(i: i32) -> f32 { return field[consts.o19.x + sAt(i)]; }
fn setUnderIn(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o19.x + p] = v; } }
// UNDER THE SHEETS the water still runs. A slot's level for it (a sheet floats on what is under it), what of a
// slot this rule may move (all that is parked; of open water a quarter), and what goes by one edge in a step.
// The twins of fluid/ice underMoved and fluid/columns underFlow.
fn underLevel(i: i32) -> f32 {
  let ic = iceAt(i);
  return groundAt(i) + select(depthAt(i), underAt(i), ic >= ${num(LOCK)}) + ic;
}
fn underHas(i: i32) -> f32 { return select(depthAt(i) * 0.25, underAt(i), iceAt(i) >= ${num(LOCK)}); }
fn underMoved(amount: f32, top: f32, other: f32) -> f32 {
  let fall = top - other;
  if (amount <= 0.0 || fall <= 0.0) { return 0.0; }
  return min(min(amount * 0.25, fall * 0.25), ${num(UNDER_RUN)} * amount * fall * dt());
}
fn sheetAt(i: i32) -> bool { return icedOn() && iceAt(i) >= ${num(LOCK)}; }
fn floorAt(i: i32) -> f32 {
  if (!icedOn()) { return groundAt(i); }
  let ic = iceAt(i);
  return groundAt(i) + select(0.0, ic + underAt(i), ic >= ${num(LOCK)});
}
// (The ice that floats on a slot's water: none of a sheet's.)
fn floatAt(i: i32) -> f32 {
  if (!icedOn()) { return 0.0; }
  let ic = iceAt(i);
  return select(ic, 0.0, ic >= ${num(LOCK)});
}
fn shownAt(i: i32) -> f32 { return field[consts.o17.w + sAt(i)]; }
fn setShown(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o17.w + p] = v; } }
// (What is drawn of it goes with it. On a sheet: what is parked, the ice, and the water on it — and that water,
// by itself, for the look. Under a skin or none: the water and its ice. Between the two the sheet is stiffening,
// and what is drawn follows in the apply pass, held to a rate. Set a slot's ice and what is parked BEFORE its depth.)
fn setDepth(i: i32, v: f32) {
  // (A column with no page holds no water, and none is put in it. @see PAGED_SLOT)
  let p = sAt(i);
  if (p == 0) { return; }
  field[consts.o0.y + p] = v;
  let ic = field[consts.o17.x + p];
  if (ic >= ${num(LOCK)}) {
    field[consts.o17.w + p] = field[consts.o18.z + p] + ic + v;
    field[consts.o18.y + p] = v;
  } else {
    field[consts.o18.y + p] = 0.0;
    if (ic < ${num(SKIN)}) { field[consts.o17.w + p] = v + ic; }
  }
}
// WATER THAT CAME DOWN ON A SLOT: what of it, and of what it set loose, joins the slot's depth. On a sheet it is
// on top already; it wears a little of the ice into itself, and a sheet worn to less than one floats again on
// what was parked. On less than a sheet it breaks through, with the ice it opened. The twin of fluid/columns
// ontoIce.
fn ontoIce(i: i32, came: f32, fell: bool) -> f32 {
  if (!icedOn() || came <= 0.0) { return came; }
  let ic = iceAt(i);
  if (ic <= 0.0) { return came; }
  if (ic >= ${num(LOCK)}) {
    let worn = select(0.0, min(ic, came * ${num(WEAR)}), fell);
    setIce(i, ic - worn);
    var into = came + worn;
    if (ic - worn < ${num(LOCK)}) { into = into + underAt(i); setUnder(i, 0.0); }
    return into;
  }
  let m = min(ic, came * ${num(ICE_BREAK)});
  setIce(i, ic - m);
  return came + m;
}
fn setMaterial(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o0.z + p] = v; } }
fn veloAt(i: i32) -> f32 { return field[consts.o3.w + pAt(i)]; }
fn iterAAt(i: i32) -> f32 { return field[consts.o4.x + pAt(i)]; }
fn iterBAt(i: i32) -> f32 { return field[consts.o4.y + pAt(i)]; }
fn setVelo(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o3.w + p] = v; } }
fn setIterA(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o4.x + p] = v; } }
fn setIterB(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o4.y + p] = v; } }
fn diffScale() -> f32 { return consts.d.x; }
fn roomNow() -> f32 { return consts.d.y; }
fn cellSize() -> f32 { return consts.d.z; }
/**
 * How fast the water over a lip is going, per axis, capped.
 *
 * The twin of columns.ts's flowX and flowY: the mean of the two fluxes either
 * side of a column over a FLOORED depth, so a film does not divide its way to
 * an enormous speed.
 */
fn flowXAt(ia: i32) -> f32 {
  // AT THE ONE THRESHOLD, as the host is: below it the reported speed is not
  // a measurement, because the divisor is floored at eight dry depths and a
  // column holding a billionth of a unit would answer with a full river.
  // @see flowX in fluid/columns
  let d = depthAt(ia);
  if (d <= dryDepth()) { return 0.0; }
  let by = max(d, dryDepth() * 8.0);
  let L = slots();
  let cells = nx() * ny();
  let a = ia / cells;
  let i = ia % cells;
  // SUMMED OVER EVERYWHERE THIS SLOT'S WATER CAN GO, which is a plane per
  // slot on the far side of the edge — off the end of a bridge onto the road
  // and over the parapet beside it, from the same water. The twin of outX and
  // inX in fluid/columns.
  var west = 0.0;
  var east = 0.0;
  for (var b = 0; b < L; b = b + 1) {
    east = east + fxAt(pairBase(a, b) + i);
    if ((i % nx()) > 0) { west = west + fxAt(pairBase(b, a) + i - 1); }
  }
  let v = (west + east) * 0.5 / by;
  return clamp(v, -${num(MAX_FLOW_SPEED)}, ${num(MAX_FLOW_SPEED)});
}

fn flowYAt(ia: i32) -> f32 {
  // AT THE ONE THRESHOLD, as the host is: below it the reported speed is not
  // a measurement, because the divisor is floored at eight dry depths and a
  // column holding a billionth of a unit would answer with a full river.
  // @see flowX in fluid/columns
  let d = depthAt(ia);
  if (d <= dryDepth()) { return 0.0; }
  let by = max(d, dryDepth() * 8.0);
  let L = slots();
  let cells = nx() * ny();
  let a = ia / cells;
  let i = ia % cells;
  var north = 0.0;
  var south = 0.0;
  for (var b = 0; b < L; b = b + 1) {
    south = south + fyAt(pairBase(a, b) + i);
    if ((i / nx()) > 0) { north = north + fyAt(pairBase(b, a) + i - nx()); }
  }
  let v = (north + south) * 0.5 / by;
  return clamp(v, -${num(MAX_FLOW_SPEED)}, ${num(MAX_FLOW_SPEED)});
}

/**
 * What a lip throws at that speed. @see throwOf
 *
 * A CAP ON THE MAGNITUDE, both ways, as the host's is. This clamped at nought
 * after the host stopped, so every west- and north-facing lip on the device
 * threw nothing and hung dead vertical, and the across component lost its
 * sign. __cliffCompare counted 769 lips differing, every one a negative throw
 * on the host and nought here. The outward rule is not here; it is applied
 * where the axis is known — the twin of outward() in fluid/falls.
 */
fn throwOf(speed: f32) -> f32 {
  return clamp(speed, -${num(FALL_THROW)}, ${num(FALL_THROW)});
}

fn kickXAt(i: i32) -> f32 { return field[consts.o8.x + pAt(i)]; }
fn kickYAt(i: i32) -> f32 { return field[consts.o8.y + pAt(i)]; }
fn capXAt(i: i32) -> f32 { return field[consts.o8.z + pAt(i)]; }
fn capYAt(i: i32) -> f32 { return field[consts.o8.w + pAt(i)]; }
fn setKickX(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o8.x + p] = v; } }
fn setKickY(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o8.y + p] = v; } }
fn setCapX(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o8.z + p] = v; } }
fn setCapY(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o8.w + p] = v; } }
fn cliffColAt(i: i32) -> f32 { return field[consts.o9.x + sAt(i)]; }
/** Whether edge k was falling when the frame began. The latch, see FALL_STOP. */
fn fallingAt(k: i32) -> f32 { return field[consts.o14.z + fallAt(k)]; }
fn setFalling(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o14.z + n] = v; } }
fn setFallByte(n: i32, v: u32) { field[consts.o14.w + n] = bitcast<f32>(v); }
/** The arrivals list: how many, and the nth one's five numbers. */
fn arriveCount() -> i32 { return consts.o9.z; }
fn arriveAt(n: i32, part: i32) -> f32 {
  return field[consts.o9.y + n * consts.o9.w + part];
}
fn washNowAt(i: i32) -> f32 { return field[consts.o10.x + sAt(i)]; }
fn setWashNow(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o10.x + p] = v; } }
fn washNextAt(i: i32) -> f32 { return field[consts.o10.y + sAt(i)]; }
fn setWashNext(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o10.y + p] = v; } }
fn washSeedAt(i: i32) -> f32 { return field[consts.o10.z + i]; }
/**
 * THE ACTIVE BOX AS activeBox GIVES IT — the wet region padded by one, read
 * from the reduction rather than from the uniform.
 *
 * For the fields carried once a frame, and it has to be this and not the
 * region the physics passes were dispatched over. That one is padded by a
 * whole frame's reach, so it is bigger; a carried field recomputed in the
 * extra ring is recomputed in cells the CPU leaves alone, and a cell the CPU
 * leaves alone keeps whatever white it last had. Measured, that showed up as
 * a foam disagreement of exactly 0.9 — the landing constant, to the bit.
 */
fn carriedBox() -> vec4<i32> {
  return vec4<i32>(
    max(0, atomicLoad(&reduce[0]) - 1),
    max(0, atomicLoad(&reduce[1]) - 1),
    min(nx() - 1, atomicLoad(&reduce[2]) + 1),
    min(ny() - 1, atomicLoad(&reduce[3]) + 1),
  );
}

// THE COLUMN A CARRIED FIELD'S THREAD WORKS: one inside carriedBox, and by the
// tiles one of a listed tile's too. Water ends a frame inside the list, so no
// wet column is left out; a dry one outside it keeps what it had, as one
// outside the box always did. @see cellOf
fn carriedCell(gid: vec3<u32>, wid: vec3<u32>, lid: vec3<u32>) -> vec2<i32> {
  var at = vec2<i32>(i32(gid.x), i32(gid.y));
  if (tileMode()) {
    at = cellOf(gid, wid, lid);
    if (at.x < 0) { return at; }
  }
  let b = carriedBox();
  if (at.x < b.x || at.y < b.y || at.x > b.z || at.y > b.w) { return vec2<i32>(-1, -1); }
  return at;
}

fn foamNowAt(i: i32) -> f32 { return field[consts.o11.x + sAt(i)]; }
fn setFoamNow(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o11.x + p] = v; } }
fn foamNextAt(i: i32) -> f32 { return field[consts.o11.y + sAt(i)]; }
fn setFoamNext(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o11.y + p] = v; } }
fn splashNowAt(i: i32) -> f32 { return field[consts.o11.z + sAt(i)]; }
fn setSplashNow(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o11.z + p] = v; } }
fn splashInAt(i: i32) -> f32 { return field[consts.o11.w + i]; }
/** The WHOLE frame's dt, which the carried fields step on — not a substep's. */
fn frameDt() -> f32 { return consts.d.w; }
/** How many edges the cliff index holds, as the cliff pass left it. */
fn cliffCount() -> i32 { return atomicLoad(&reduce[${CLIFFN_SLOT}]); }
fn setCliffCol(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o9.x + p] = v; } }
fn spawnBase() -> i32 { return consts.o7.x; }
fn spawnMax() -> i32 { return consts.o7.y; }
fn spawnStride() -> i32 { return consts.o7.z; }

/**
 * THE SPRAY'S OUTBOX, appended to by whoever makes a drop.
 *
 * Claim first, write second, and take the water out only if the claim landed
 * inside the buffer: a request that cannot be recorded must not happen at
 * all, or the water goes somewhere no drop ever carries it. Returns whether
 * the slot was real.
 */
fn postSpawn(
  k: i32, kind: i32, cell: i32, volume: f32, a: f32, b: f32, lip: f32, mat: f32,
) -> bool {
  let slot = atomicAdd(&reduce[${SPAWNED_SLOT}], 1);
  if (slot >= spawnMax()) { return false; }
  let at = spawnBase() + slot * spawnStride();
  field[at + 0] = f32(k);
  field[at + 1] = f32(kind);
  field[at + 2] = f32(cell);
  field[at + 3] = volume;
  field[at + 4] = a;
  field[at + 5] = b;
  field[at + 6] = lip;
  field[at + 7] = mat;
  return true;
}

/**
 * The spray's scatter — the exact twin of scatterOf in falls.ts, and it has
 * to be exact: the sin-based hash it replaced gave 0.147 in f64 and 0.941 in
 * f32 for the same edge. A u32 multiply wraps in both languages and a float's
 * BIT PATTERN is the same number on both sides, so every step here is equality
 * rather than approximation.
 */
fn scatterOf(k: i32, speed: f32, salt: i32) -> f32 {
  var h: u32 = bitcast<u32>(speed)
    ^ (bitcast<u32>(k) * 0x9e3779b9u)
    ^ (bitcast<u32>(salt) * 0x632be5abu);
  h = (h ^ (h >> 16u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  h = h ^ (h >> 16u);
  return f32(h >> 8u) / 16777216.0;
}
fn cliffN() -> i32 { return consts.o6.w; }

fn frontAt(k: i32) -> f32 { return field[consts.o4.z + fallAt(k)]; }
fn headAt(k: i32) -> f32 { return field[consts.o4.w + fallAt(k)]; }
fn frontSpeedAt(k: i32) -> f32 { return field[consts.o5.x + fallAt(k)]; }
fn headSpeedAt(k: i32) -> f32 { return field[consts.o5.y + fallAt(k)]; }
fn sinceAt(k: i32) -> f32 { return field[consts.o5.z + fallAt(k)]; }
fn shedAt(k: i32) -> f32 { return field[consts.o5.w + fallAt(k)]; }
fn throwXAt(i: i32) -> f32 { return field[consts.o6.x + sAt(i)]; }
fn throwYAt(i: i32) -> f32 { return field[consts.o6.y + sAt(i)]; }
fn cliffAt(n: i32) -> i32 { return i32(field[consts.o6.z + n]); }
/** One word of four packed materials. @see createMatpack */
fn setMatByte(n: i32, v: u32) { field[consts.o12.x + n] = bitcast<f32>(v); }
/** One float of one lip's row in the falls outbox. @see FALL_OUT_STRIDE */
fn setFallOut(n: i32, part: i32, v: f32) {
  field[consts.o10.w + n * ${FALL_OUT_STRIDE} + part] = v;
}
fn setCliff(n: i32, v: f32) { field[consts.o6.z + n] = v; }

fn setFront(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o4.z + n] = v; } }
fn setHead(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o4.w + n] = v; } }
fn setFrontSpeed(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o5.x + n] = v; } }
fn setHeadSpeed(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o5.y + n] = v; } }
fn setSince(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o5.z + n] = v; } }
fn setShed(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o5.w + n] = v; } }
fn setThrowX(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o6.x + p] = v; } }
fn setThrowY(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o6.y + p] = v; } }
fn setAir(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o2.z + n] = v; } }

fn setFx(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o0.w + p] = v; } }
fn setFy(i: i32, v: f32) { let p = pAt(i); if (p != 0) { field[consts.o1.x + p] = v; } }
fn setScale(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o1.y + p] = v; } }
fn setDelta(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o2.y + p] = v; } }
fn addAir(k: i32, v: f32) { let n = fallAt(k); if (n > 0) { field[consts.o2.z + n] = field[consts.o2.z + n] + v; } }
fn setBestMat(i: i32, v: f32) { let p = sAt(i); if (p != 0) { field[consts.o2.w + p] = v; } }

/**
 * Where a neighbour's water, or failing that its ground, stands, and how far
 * water leaving a cell over one edge would fall.
 *
 * The twin of besideAt and dropAt in fluid/falls. Here rather than in a
 * pass because the DIVERGENCE asks it of its own edges and of its two
 * upstream neighbours' — a cell has to be able to work out whether the water
 * coming towards it was diverted into the air before it arrived, which is what
 * makes that pass a gather instead of a scatter.
 */
fn besideAt(j: i32) -> f32 {
  let dj = depthAt(j);
  // The water's own TOP and not its hydraulic surface: this asks what a
  // falling sheet will hit, and a full culvert is hit at its soffit. The twin
  // of wetTop in fluid/slots.
  let top = min(groundAt(j) + dj, roofAt(j));
  return select(groundAt(j), top, dj > dryDepth());
}

/**
 * How far water goes over one of a column's edges, SIGNED: positive falls
 * from slot a of i toward slot b of the cell east or south of it, negative
 * falls back the other way, and nought is a step in a river.
 *
 * THE SIGN IS THE DIRECTION, which is the whole of what lets a fall face four
 * ways. The twin of falls.ts's dropAt, argument for argument — see the long
 * note it carries.
 *
 * i is a COLUMN and a, b are storeys: a drop is measured from the slot the
 * water LEAVES to the slot it is aimed at, so coming off the side of a deck
 * is a fall and running onto the road at the end of one is not.
 */
fn dropAt(i: i32, axis: i32, a: i32, b: i32) -> f32 {
  let x = i % nx();
  let y = i / nx();
  let jx = select(x, x + 1, axis == 0);
  let jy = select(y + 1, y, axis == 0);
  if (jx >= nx() || jy >= ny()) { return 0.0; }
  // (An edge with no place among the falls has nowhere to keep water in the air: it is no drop, and what crosses
  // it runs as over any other edge. None is, that the ground makes a cliff of. @see FALL_FIELDS)
  if (fallAt((pairBase(a, b) + i) * 2 + axis) == 0) { return 0.0; }
  let ia = slotBase(a) + i;
  let jb = slotBase(b) + jy * nx() + jx;
  // FALL_MIN TO START, FALL_STOP TO KEEP GOING, off the latch the cliffs pass
  // sets once a frame. The twin of dropAt in fluid/falls. See FALL_STOP.
  let bar = select(fallMin(), ${num(FALL_STOP)}, fallingAt((pairBase(a, b) + i) * 2 + axis) > 0.5);
  let there = groundAt(ia) - besideAt(jb);
  if (there >= bar) { return there; }
  let back = groundAt(jb) - besideAt(ia);
  return select(0.0, -back, back >= bar);
}
`;

/** The bind group layout the head above describes: one uniform, one buffer. */
/**
 * ONE LAYOUT PER DEVICE, and the memo is not tidiness.
 *
 * Every pass asks for this when it is built, so fourteen identical layout
 * objects were being made — harmless in itself, but it is what stopped the
 * BIND GROUP from being shared: a bind group belongs to the layout it was
 * made with, and with a layout each, every pass had to have its own. One
 * layout makes one bind group legal everywhere. @see bindState
 */
const layouts = new WeakMap<GPUDevice, GPUBindGroupLayout>();

export function stateLayout(device: GPUDevice): GPUBindGroupLayout {
  const had = layouts.get(device);
  if (had) return had;
  const made = device.createBindGroupLayout({
    entries: [
      {
        binding: 0, visibility: GPUShaderStage.COMPUTE,
        // @see CONSTS_STRIDE — one slice per substep, chosen at bind time.
        buffer: { type: "uniform", hasDynamicOffset: true },
      },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
    ],
  });
  layouts.set(device, made);
  return made;
}

/**
 * Bind the whole solver state, at the substep's own slice of the constants.
 *
 * Every pass goes through this rather than calling `setBindGroup` itself, so
 * that the dynamic offset cannot be forgotten in one of them — which is a
 * silent wrong answer rather than an error, since the pass would simply read
 * whichever substep's numbers happened to be in slot nought.
 */
/**
 * Begin a compute pass, TIMED where the device can be asked.
 *
 * Every pass in the solver goes through this rather than calling
 * `beginComputePass` itself, for the same reason they all go through
 * `bindState`: a timing that has to be remembered in sixteen places is a
 * timing that is missing from one of them, and a readout that is quietly short
 * of a pass is worse than one that has none. @see Stamps
 */
/**
 * The most workgroups a dispatch may ask for along one dimension, which
 * WebGPU guarantees and no device here exceeds.
 */
export const MAX_GROUPS = 65535;

/**
 * A one-dimensional dispatch of `threads`, as the workgroups to ask for.
 *
 * SPLIT OVER Y WHEN X CANNOT HOLD IT. A pass that is a thread per edge, or per
 * quad, outgrows one dimension on a big map with a deck: at 204 tiles the
 * falls want 83,000 workgroups and the quad gathering 104,000, against 65,535.
 * The dispatch does not throw — it is refused, the command buffer with it,
 * and every frame after says only that something before it was invalid. The
 * shader rebuilds its flat index with {@link flatIndexWgsl}; below the limit
 * this is the dispatch it always was, with a Y of one.
 */
export function groups1d(threads: number, workgroup: number): [number, number] {
  const g = Math.max(1, Math.ceil(threads / workgroup));
  const gx = Math.min(g, MAX_GROUPS);
  return [gx, Math.ceil(g / gx)];
}

/**
 * The flat thread index of a {@link groups1d} dispatch, as WGSL. Needs the
 * entry point to take `gid` (global_invocation_id) and `nwg` (num_workgroups).
 */
export const flatIndexWgsl = (workgroup: number) =>
  `i32(gid.y * nwg.x * ${workgroup}u + gid.x)`;

export function beginPass(
  enc: GPUCommandEncoder, s: GpuState, label: string,
): GPUComputePassEncoder {
  const timestampWrites = s.stamps?.take(label);
  return enc.beginComputePass(
    timestampWrites ? { label, timestampWrites } : { label },
  );
}

export function bindState(
  pass: GPUComputePassEncoder, s: GpuState, layout: GPUBindGroupLayout,
): void {
  // MADE ONCE. This called `stateBindGroup` per pass, so a frame with two
  // substeps built about forty six identical bind groups over buffers that
  // never change — the only thing that varies between passes is the dynamic
  // offset, and that is an argument to `setBindGroup` rather than part of the
  // group. @see stateLayout
  s.bound = s.bound ?? stateBindGroup(s, layout);
  pass.setBindGroup(0, s.bound, [s.constsAt]);
}

export function stateBindGroup(s: GpuState, layout: GPUBindGroupLayout): GPUBindGroup {
  return s.device.createBindGroup({
    layout,
    entries: [
      { binding: 0, resource: { buffer: s.consts, size: CONSTS_BYTES } },
      { binding: 1, resource: { buffer: s.field } },
      { binding: 2, resource: { buffer: s.reduce } },
      { binding: 3, resource: { buffer: s.acc } },
    ],
  });
}
