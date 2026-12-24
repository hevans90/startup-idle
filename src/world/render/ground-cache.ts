/**
 * THE GROUND, COPIED WHILE THE VIEW IS STILL.
 *
 * The ground's shader is most of a frame's drawing — grass, the wood's floor,
 * heather, shade, a pixel at a time — and on a still view it works out the
 * same picture every frame. So once the view has held for a couple of frames
 * the ground is drawn once into a texture, and after that each band's mesh
 * reads its pixels back from it instead.
 *
 * THE MESHES STILL DRAW, band by band, in their places: a band's ground hides
 * the band behind's trees and is hidden by its own, and a flat layer under
 * everything would lose that. Only where the colour comes from changes.
 *
 * THE COPY IS MADE AS THE WINDOW IS DRAWN, sample by sample and averaged, so
 * a pixel two faces share side by side — a top and the wall under it — holds
 * what the two would have averaged to, and both can lay it.
 *
 * ITS FOURTH CHANNEL COUNTS the faces over each sample. Where one face lies
 * over another — a crest against the ground behind it — a band's trees may
 * stand between the two, and one colour for both would be wrong. So the copy
 * is read only where every sample of a pixel is under exactly one solid face,
 * and the rest is worked out as it always was. In the copy's own texture, by
 * a blend that lays the colour over and adds the count up ({@link COPY_BLEND}):
 * a texture of its own for the count was the window's size again, four
 * samples a pixel, and the ground drawn a second time for every copy.
 *
 * WHAT MAKES IT STALE is anything the ground draws from: the view, the
 * window, a texel, a uniform, a band's quads, which bands show and how
 * strongly. All of it is compared before every frame is drawn; one
 * difference and that frame is worked out in full.
 */
import {
  Container, GpuBlendModesToPixi, Matrix, Mesh, RenderTexture, RendererType, type BLEND_MODES, type Geometry, type Renderer, type Shader,
} from "pixi.js";
import { cacheUniforms, groundShader, type GroundMesh } from "./ground-mesh";
import { BAND_CHUNK } from "./bands";
import type { Ranged } from "./mesh-range";
import { pipelinesPending } from "./pipelines-soon";

/** The least time between two copies made for the year's and the weather's small steps alone, ms. @see GroundMesh.drift */
const DRIFT_EVERY = 10000;
/** Frames a view must hold before a copy is begun for the place it holds: a pan's pause is not a stop. */
const STILL = 2;
/**
 * A COPY IS MADE A STRIP A FRAME, this many to the window: the whole of it in one frame is the ground worked out
 * in full at every pixel of the window — a frame of twenty milliseconds, close in — and it was made at every pause
 * between two notches of a wheel. Till the last strip is in, the copy before it is read from where the view was.
 */
const STRIPS = 8;
/** Frames a zoom waits between one copy made and the next begun: a copy always being made was a tenth of the ground drawn again every frame of a zoom, for a grain hardly nearer the view's. */
const IDLE = 4;
let idleLeft = 0;
/**
 * How far the view may slide from where a copy was made and still read it, against the window's shorter side. A
 * pan moves the ground and changes nothing in it: the copy is read from where each pixel was, a whole pixel for a
 * whole pixel, and only the strip the pan uncovered is worked out. A new copy is begun once the view is half a
 * strip from the one it reads: that one laid into it where it was, and the uncovered strip drawn.
 */
const REACH = 0.5;
/**
 * And how far it may ZOOM: the copy read bigger or smaller by no more than this, and only while no more than
 * {@link BARE} of the window lies off the copy's edge — that part is worked out in full. Through a zoom a new copy
 * is made every few frames; one for a zoom in is made no more than {@link ZAHEAD} ahead of the view, and two strips a
 * frame are drawn while the copy read is more than {@link HURRY} from the view's size.
 */
const ZOOM = 1.25, BARE = 0.4, ZAHEAD = 1.15, HURRY = 1.03;
let moving = true;
/** Whether the ground is drawn at fewer pixels while the view moves; off, a moving view is worked out in full. For measuring one against the other. */
export const setGroundMoving = (on: boolean) => { moving = on; };

/** The copy's blend: the colour laid over what is there, the fourth channel added to it. @see ground-mesh.ts mainFragment */
const COPY_BLEND = "ground-copy";
(GpuBlendModesToPixi as Record<string, GPUBlendState>)[COPY_BLEND] = {
  color: { srcFactor: "one", dstFactor: "zero", operation: "add" },
  alpha: { srcFactor: "one", dstFactor: "one", operation: "add" },
};

let wanted = true;
/** Whether the ground may be copied at all; off, every frame is worked out. For measuring one against the other. */
export const setGroundCache = (on: boolean) => { wanted = on; };

/** One copy of the ground, the window's size, and what it was made of: the group's place, the ground's count of its changes, which of its meshes drew. */
type Kept = { tex: RenderTexture | null; at: Matrix; rev: number; drift: number; far: boolean; valid: boolean };
type Copy = {
  gm: GroundMesh;
  /** The copy read, and the one being made. @see late */
  a: Kept; b: Kept;
  /** What a strip of a copy is drawn into, sample by sample, before it is laid in its place. */
  strip: RenderTexture | null;
  /** And an upright one, for what a pan to the side uncovers. */
  post: RenderTexture | null;
  /** What is left to draw of the copy being made: strips, each from row or column `o`, `n` of them wide. */
  tasks: { post: boolean; o: number; n: number }[];
  /** Whether `b` is being made, and which strip of it is next. */
  building: boolean; next: number;
  /** The meshes again, over the same quads, drawing the copy. */
  fill: Container;
  fillOf: Mesh<Geometry, Shader>[];
  /** The chunks of bands whose marks already say they are not shown. @see signature */
  hid: Uint8Array;
  /** What the last frame was drawn from, and this frame's. @see signature */
  seen: Float64Array; now: Float64Array;
  /** Which of the ground's meshes `now` was last read from: the chunks' (far out) or the bands'. */
  far: boolean | null;
  /** Frames the view has held; and frames the ground itself has not changed. */
  still: number; unchanged: number; revSeen: number;
  /** Whether every band showing is at full strength: a faded ground is not solid. */
  solid: boolean;
};

export type GroundCache = {
  /** Once a frame, before it is drawn: copy the ground if the view has held. */
  step: () => void;
  /** Once a frame, after the view has been moved and just before it is drawn. @see createGroundCache `late` */
  late: () => void;
  /** How many copies have been made, and whether the last frame read one. */
  says: () => { made: number; reading: boolean; strips: number };
  destroy: () => void;
};

const same = (a: Float64Array, b: Float64Array) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/**
 * The still view's copy of `ground()`'s drawing, kept on `renderer`. Nothing
 * on a renderer that is not WebGPU: the copy is read by pixel position, and
 * the other shader has no such path.
 */
export function createGroundCache(renderer: Renderer, ground: () => GroundMesh | null): GroundCache {
  if (renderer.type !== RendererType.WEBGPU) {
    return { step: () => {}, late: () => {}, says: () => ({ made: 0, reading: false, strips: 0 }), destroy: () => {} };
  }
  let copy: Copy | null = null;
  let driftSeen = -1, driftAt = -1e9;
  let filling = false;
  /**
   * Whether the map has been drawn into some other texture since the window was last drawn: the water's strip of
   * the town over the screen's top, every fifteenth frame of a still view. Pixi leaves the ground's place as THAT
   * drawing had it until the window is drawn again — so the next frame's ground looked moved. Till the window is
   * drawn the place is taken as it was.
   */
  let elsewhere = false;
  const held = (c: Copy) => { if (elsewhere) for (let k = 0; k < 6; k++) c.now[k] = c.seen[k]; };
  let made = 0;
  let reading = false;
  /** Strips drawn: for measuring. */
  let strips = 0;
  const gpu = renderer as unknown as { gpu: { device: GPUDevice }; texture: { getGpuSource: (s: unknown) => GPUTexture } };

  const reads = (c: Copy, t: RenderTexture | null) => {
    const src = t ? t.source : c.gm.blank;
    if (c.gm.shader.resources.uCache !== src) c.gm.shader.resources.uCache = src;
  };
  const setMode = (gm: GroundMesh, mode: number, sx = 0, sy = 0, sk = 1) => {
    const u = gm.cacheU.uniforms.uCacheMode as Float32Array, sh = gm.cacheU.uniforms.uCacheShift as Float32Array;
    // (And one over the window's size in pixels: a copy slid or scaled is read by where on the window, not by which pixel.)
    const iw = 1 / Math.max(1, renderer.screen.width * renderer.resolution), ih = 1 / Math.max(1, renderer.screen.height * renderer.resolution);
    if (u[0] === mode && u[2] === iw && u[3] === ih && sh[0] === sx && sh[1] === sy && sh[2] === sk) return;
    u[0] = mode; u[2] = iw; u[3] = ih; sh[0] = sx; sh[1] = sy; sh[2] = sk;
    gm.cacheU.update();
  };
  /** A texture gone: out of the ground's shader first — one destroyed while a shader holds it takes the shader's whole set of bindings with it. */
  const free = (c: Copy, t: RenderTexture | null) => {
    if (!t) return;
    if (c.gm.drawn.length && c.gm.shader.groups?.[2]?.resources && c.gm.shader.resources.uCache === t.source) { setMode(c.gm, 0); c.gm.shader.resources.uCache = c.gm.blank; }
    t.destroy(true);
  };

  const drop = () => {
    if (!copy) return;
    const c = copy;
    copy = null;
    setMode(c.gm, 0);
    // The quads are the ground's own: the meshes go, the geometry stays.
    for (const m of c.fillOf) { m.parent?.removeChild(m); m.destroy(); }
    c.fill.destroy();
    free(c, c.a.tex); free(c, c.b.tex); free(c, c.strip); free(c, c.post);
  };

  /**
   * WHERE THE GROUND'S GROUP IS DRAWN THIS FRAME, worked out from its own place and everything it hangs from. Pixi
   * works that out as it draws: asked before, its own answer is last frame's — a frame behind the view while the
   * view moves, and a copy made by it would slide about under the ground's outline.
   */
  const chain: Container[] = [];
  const placeNow = (root: Container, out: Matrix): Matrix => {
    chain.length = 0;
    for (let p: Container | null = root; p; p = p.parent) chain.push(p);
    out.identity();
    for (let i = chain.length - 1; i >= 0; i--) { chain[i].updateLocalTransform(); out.append(chain[i].localTransform); }
    return out;
  };
  const placed = new Matrix(), stripAt = new Matrix(), was = new Matrix(), wasNext = new Matrix();
  let frameNo = 0, wasAt = -9;
  const groupOf = (c: Copy): Container | null => {
    for (let b = 0; b < c.gm.drawn.length; b++) if (c.now[12 + b] >= 0) return c.gm.drawn[b].parentRenderGroup?.root ?? null;
    return null;
  };
  /**
   * Whether the view at `a` can read the copy made at `b`: the same view slid by no more than {@link REACH}, or
   * zoomed by no more than {@link ZOOM} with little of the window off the copy. `slide` is then where a pixel of
   * this frame was in the copy: its place times `k`, plus `x`, `y`, in the window's points.
   */
  const slide = { x: 0, y: 0, k: 1 };
  const near = (a: Matrix, b: Matrix) => {
    const W = renderer.screen.width, H = renderer.screen.height;
    if (a.a === b.a && a.b === b.b && a.c === b.c && a.d === b.d) {
      const reach = REACH * Math.min(W, H);
      slide.k = 1; slide.x = b.tx - a.tx; slide.y = b.ty - a.ty;
      return Math.abs(slide.x) <= reach && Math.abs(slide.y) <= reach;
    }
    // A zoom alone: the same shape, one size for another.
    if (a.b !== 0 || a.c !== 0 || b.b !== 0 || b.c !== 0 || a.a <= 0 || a.d <= 0) return false;
    const k = b.a / a.a;
    if (!(k <= ZOOM && k >= 1 / ZOOM) || Math.abs(b.d / a.d - k) > 1e-6 * k) return false;
    const x = b.tx - a.tx * k, y = b.ty - a.ty * k;
    // How much of this frame's window the copy holds.
    const w = Math.min(W, x + W * k) - Math.max(0, x), h = Math.min(H, y + H * k) - Math.max(0, y);
    if (w <= 0 || h <= 0) return false;
    if (1 - (w * h) / (W * H * k * k) > BARE) return false;
    slide.k = k; slide.x = x; slide.y = y;
    return true;
  };
  const fits = (t: RenderTexture | null) =>
    !!t && t.width === renderer.screen.width && t.height === renderer.screen.height && t.source.resolution === renderer.resolution;
  /**
   * Whether `k` is a picture of the ground as it is: the same ground, the same kind of mesh. (Not the same bands:
   * a band comes into the view and goes out of it as the view slides, and where it was not drawn the copy holds
   * nothing of it — off the copy's edge, which is worked out. Nor the year's small steps: a copy a step behind is
   * read till the one begun for the step is whole.)
   */
  const good = (c: Copy, k: Kept) => k.valid && fits(k.tex) && k.rev === c.gm.rev && k.far === c.gm.far;
  const exact = () => slide.k === 1 && slide.x === 0 && slide.y === 0;

  const adopt = (gm: GroundMesh): Copy => {
    const fillGroup = cacheUniforms();
    (fillGroup.uniforms.uCacheMode as Float32Array)[0] = 1;
    const fillShader = groundShader(gm, fillGroup);
    const fill = new Container();
    const fillOf: Mesh<Geometry, Shader>[] = [];
    for (const real of gm.drawn) {
      const a = new Mesh<Geometry, Shader>({ geometry: real.geometry, shader: fillShader });
      // (The same stretch of the chunk's quads, as it changes. @see mesh-range)
      (a as Ranged).range = (real as Ranged).range;
      a.blendMode = COPY_BLEND as BLEND_MODES;
      fill.addChild(a);
      fillOf.push(a);
    }
    const n = 12 + gm.drawn.length;
    const kept = (): Kept => ({ tex: null, at: new Matrix(), rev: -1, drift: -1, far: false, valid: false });
    const c: Copy = {
      gm, a: kept(), b: kept(), strip: null, post: null, tasks: [], building: false, next: 0, fill, fillOf,
      seen: new Float64Array(n), now: new Float64Array(n),
      far: null, still: 0, unchanged: 0, revSeen: -1, solid: false, hid: new Uint8Array(Math.ceil(gm.meshes.length / BAND_CHUNK) + 1),
    };
    gm.gone.push(() => { if (copy === c) drop(); });
    return c;
  };

  /** Everything the ground's picture depends on, into `c.now`. */
  const signature = (c: Copy) => {
    const { gm, now } = c;
    let k = 12;
    let first: Mesh<Geometry, Shader> | null = null;
    let solid = true;
    // (What a mesh hangs from, asked once for the run of meshes that hang from the same thing: a big map is two
    // thousand bands of them, and each walked up to the stage every frame.)
    let hung: unknown = undefined, hungShown = true, hungAlpha = 1;
    // (Only the meshes that may draw now — the bands', or far out the chunks' — are asked: the others are hidden,
    // and said so once, when one kind took over from the other.)
    if (c.far !== gm.far) { now.fill(-1, 12); c.far = gm.far; c.hid.fill(0); }
    if (gm.far) k += gm.meshes.length;
    const list = gm.far ? gm.wide : gm.meshes;
    for (let q = 0; q < list.length; q++) {
      const m = list[q];
      // (A CHUNK OF BANDS NOT SHOWN, all its bands at once and nothing asked of each: on a big map nearly all are.)
      if (!gm.far && q % BAND_CHUNK === 0) {
        const chunk = m.parent?.parent?.parent, g = q / BAND_CHUNK;
        if (chunk && chunk.isRenderGroup && !chunk.visible) {
          const end = Math.min(list.length, q + BAND_CHUNK);
          if (!c.hid[g]) { c.hid[g] = 1; now.fill(-1, k, k + end - q); }
          k += end - q; q = end - 1;
          continue;
        }
        c.hid[g] = 0;
      }
      // Shown only if everything it hangs from is; and as strong as all of it together.
      if (m.parent !== hung) {
        hung = m.parent; hungShown = true; hungAlpha = 1;
        for (let p = m.parent; p && hungShown; p = p.parent) { hungShown = p.visible; hungAlpha *= p.alpha; }
      }
      const shown = m.visible && hungShown, alpha = m.alpha * hungAlpha;
      now[k++] = shown ? alpha : -1;
      if (!shown) continue;
      if (alpha !== 1) solid = false;
      first ??= m;
    }
    c.solid = solid && first !== null;
    const t = first?.worldTransform;
    now[0] = t?.a ?? 0; now[1] = t?.b ?? 0; now[2] = t?.c ?? 0; now[3] = t?.d ?? 0;
    now[4] = t?.tx ?? 0; now[5] = t?.ty ?? 0;
    now[6] = renderer.screen.width; now[7] = renderer.screen.height; now[8] = renderer.resolution;
    // THE YEAR'S AND THE WEATHER'S SMALL STEPS, taken up no oftener than every few seconds: each is too small to
    // see, they come every second or two, and a copy made again for each was the ground worked out again for each.
    const clock = performance.now();
    if (gm.drift !== driftSeen && clock - driftAt >= DRIFT_EVERY) { driftSeen = gm.drift; driftAt = clock; }
    now[9] = gm.rev; now[10] = driftSeen;
    now[11] = 0;
  };

  const current = (): Copy | null => {
    const gm = ground();
    if (!gm || !gm.drawn.length) { drop(); return null; }
    if (copy && copy.gm !== gm) drop();
    copy ??= adopt(gm);
    return copy;
  };

  // BEFORE EVERY FRAME IS DRAWN, whoever draws it: a copy is read only by a frame drawn on the window itself, of
  // the ground the copy is of. An edit, a frame drawn into some other texture — worked out.
  const guard = {
    prerender: (o: { target?: unknown }) => {
      if (filling) return;
      // (No copy while the map's pipelines are still coming: it would be a copy of ground not yet drawn. @see pipelines-soon)
      const c = wanted && pipelinesPending() === 0 ? current() : (drop(), null);
      if (!c) { reading = false; return; }
      if (o.target !== renderer.view.renderTarget) { setMode(c.gm, 0); elsewhere = true; return; }
      signature(c);
      held(c);
      elsewhere = false;
      if (same(c.now, c.seen)) c.still++;
      else { c.still = 0; c.seen.set(c.now); }
      reading = false;
      const root = c.solid && good(c, c.a) ? groupOf(c) : null;
      if (!root || !near(placeNow(root, placed), c.a.at)) { setMode(c.gm, 0); return; }
      // THE VERY PLACE the copy was made at: a pixel for a pixel.
      if (exact()) { reads(c, c.a.tex); setMode(c.gm, 2); reading = true; return; }
      if (!moving) { setMode(c.gm, 0); return; }
      reads(c, c.a.tex);
      const r = renderer.resolution;
      // SLID: by whole pixels, so what is read is the copy's own pixel and not a mean of four. (Where this frame's
      // pixel was in the copy, in the window's own pixels.) Zoomed, it is read between them.
      if (slide.k === 1) setMode(c.gm, 3, Math.round(slide.x * r), Math.round(slide.y * r), 1);
      else setMode(c.gm, 3, slide.x * r, slide.y * r, slide.k);
    },
  };
  renderer.runners.prerender.add(guard);

  /** The textures, the window's size: two copies, and a strip of one drawn sample by sample as the window is. */
  const sized = (c: Copy) => {
    const w = renderer.screen.width, h = renderer.screen.height, resolution = renderer.resolution;
    let changed = false;
    for (const k of [c.a, c.b]) {
      if (fits(k.tex)) continue;
      changed = true;
      const old = k.tex;
      k.tex = RenderTexture.create({ width: w, height: h, resolution, antialias: false, scaleMode: "linear" });
      k.valid = false;
      free(c, old);
    }
    const rows = Math.ceil(Math.round(h * resolution) / STRIPS), cols = Math.ceil(Math.round(w * resolution) / STRIPS);
    const s = c.strip;
    if (!s || s.width !== w || s.source.pixelHeight !== rows || s.source.resolution !== resolution) {
      c.strip = RenderTexture.create({ width: w, height: rows / resolution, resolution, antialias: true, scaleMode: "nearest" });
      free(c, s);
      changed = true;
    }
    const q = c.post;
    if (!q || q.height !== h || q.source.pixelWidth !== cols || q.source.resolution !== resolution) {
      c.post = RenderTexture.create({ width: cols / resolution, height: h, resolution, antialias: true, scaleMode: "nearest" });
      free(c, q);
      changed = true;
    }
    dims.rows = rows; dims.cols = cols;
    // (A window of another size: what was being made is of the old one.)
    if (changed) c.building = false;
  };
  const dims = { rows: 1, cols: 1 };

  return {
    step: () => {},
    /**
     * ONCE A FRAME, AFTER everything that moves the view and just before the frame is drawn. THE GROUND IS KEPT IN
     * TWO COPIES THE WINDOW'S SIZE: one read, one being made. The one read is read from where the view was when it
     * was made — a pixel for a pixel while the view is there, slid by whole pixels through a pan, between pixels
     * through a zoom — wherever a pixel is under whole faces; the edges of faces, and what the view has uncovered
     * since, are worked out as ever. The other is made a strip a frame: through a pan, the first laid into it
     * where it was and only the uncovered strip drawn; through a zoom, drawn whole, an eighth of the window a
     * frame; and at rest, for the very place. Whole, the two change places. (A copy at half the window's pixels,
     * made in one frame, was soft while the view moved and sharp when it stopped: grass and rock flickered at
     * every notch of a zoom. Worked out in full every moving frame, the ground was most of the frame on a screen
     * of many pixels.)
     */
    late: () => {
      frameNo++;
      const c = copy;
      if (!wanted || !c || filling || !c.gm.drawn.length || pipelinesPending() > 0) return;
      signature(c);
      held(c);
      if (c.gm.rev === c.revSeen) c.unchanged++; else { c.unchanged = 0; c.revSeen = c.gm.rev; }
      const root = c.solid ? groupOf(c) : null;
      if (!root) { c.building = false; return; }
      placeNow(root, placed);
      const wasOk = wasAt === frameNo - 1;
      wasNext.copyFrom(was); was.copyFrom(placed); wasAt = frameNo;
      const { a, b } = c;
      // (The one being made: given up if the ground has changed under it or the view has gone where it cannot be read.)
      let bHere = false;
      if (c.building) sized(c);
      if (c.building) {
        if (b.rev !== c.gm.rev || b.far !== c.gm.far || !fits(b.tex) || !near(placed, b.at)) c.building = false;
        else bHere = exact();
      }
      const aGood = good(c, a) && near(placed, a.at);
      const here = aGood && exact();
      const hurry = !aGood || slide.k > HURRY || slide.k < 1 / HURRY || c.still >= STILL;
      if (here && a.drift === c.now[10]) return;
      const rest = c.still >= STILL;
      // (Come to rest away from where the one being made was begun: that one is given up for one of this place.)
      if (c.building && rest && !bHere && c.still === STILL) c.building = false;
      if (!c.building) {
        if (c.unchanged < 1) return;
        sized(c);
        const r = renderer.resolution;
        // (How far the view has slid from the copy read, in whole pixels; and whether it has slid by nothing else.)
        const sx = Math.round(slide.x * r), sy = Math.round(slide.y * r);
        const slid = aGood && slide.k === 1 && a.drift === c.now[10];
        const even = slid && Math.abs(slide.x * r - sx) < 1e-3 && Math.abs(slide.y * r - sy) < 1e-3;
        const far = !aGood || slide.k !== 1 || Math.abs(sx) > dims.cols / 2 || Math.abs(sy) > dims.rows / 2;
        if (!(rest || (moving && far))) return;
        if (!rest && aGood && slide.k !== 1 && idleLeft-- > 0) return;
        c.tasks.length = 0; c.next = 0;
        // A PAN UNCOVERS A STRIP AND CHANGES NOTHING ELSE: the copy read is laid into the new one where it was, a
        // pixel for a pixel, and only the strip is drawn. (At rest, if the view lies on the copy's own pixels;
        // if it lies between them the copy for the place is drawn whole.)
        if (slid && (rest ? even : true) && (sx !== 0 || sy !== 0)) {
          const pw = a.tex!.source.pixelWidth, ph = a.tex!.source.pixelHeight;
          if (even) b.at.copyFrom(placed); else { b.at.copyFrom(a.at); b.at.tx -= sx / r; b.at.ty -= sy / r; }
          b.rev = c.gm.rev; b.drift = c.now[10]; b.far = c.gm.far; b.valid = false;
          const enc = gpu.gpu.device.createCommandEncoder();
          enc.copyTextureToTexture(
            { texture: gpu.texture.getGpuSource(a.tex!.source), origin: { x: Math.max(0, sx), y: Math.max(0, sy) } },
            { texture: gpu.texture.getGpuSource(b.tex!.source), origin: { x: Math.max(0, -sx), y: Math.max(0, -sy) } },
            { width: pw - Math.abs(sx), height: ph - Math.abs(sy) });
          gpu.gpu.device.queue.submit([enc.finish()]);
          const y0 = sy > 0 ? ph - sy : 0, x0 = sx > 0 ? pw - sx : 0;
          for (let o = 0; o < Math.abs(sy); o += dims.rows) c.tasks.push({ post: false, o: y0 + o, n: Math.min(dims.rows, Math.abs(sy) - o) });
          for (let o = 0; o < Math.abs(sx); o += dims.cols) c.tasks.push({ post: true, o: x0 + o, n: Math.min(dims.cols, Math.abs(sx) - o) });
          c.building = true;
        } else {
          b.at.copyFrom(placed);
          // MADE AHEAD OF A ZOOM IN: of the view as it will be when the copy is whole, by how the view went from
          // the last frame to this — so the copy is read at about its own size, and not from a size behind with
          // the ground's grain of a size behind: softer, at every stretch of a zoom. (Not ahead of a zoom out: the
          // bands above and below the window are not drawn, and a copy of more than the window would lack them.)
          if (!rest && wasOk && wasNext.b === 0 && wasNext.c === 0 && placed.b === 0 && placed.c === 0 && wasNext.a > 0) {
            const z = placed.a / wasNext.a;
            if (z > 1.0005 && Math.abs(placed.d / wasNext.d - z) < 1e-6 * z) {
              const Z = Math.min(Math.pow(z, STRIPS), ZAHEAD), g = (Z - 1) / (z - 1);
              const dx = placed.tx - z * wasNext.tx, dy = placed.ty - z * wasNext.ty;
              b.at.set(placed.a * Z, 0, 0, placed.d * Z, Z * placed.tx + dx * g, Z * placed.ty + dy * g);
            }
          }
          b.rev = c.gm.rev; b.drift = c.now[10]; b.far = c.gm.far; b.valid = false;
          const ph = b.tex!.source.pixelHeight;
          for (let o = 0; o < ph; o += dims.rows) c.tasks.push({ post: false, o, n: Math.min(dims.rows, ph - o) });
          c.building = true;
        }
      }
      for (let i = 0; i < c.gm.drawn.length; i++) {
        const shown = c.now[12 + i] >= 0, m = c.fillOf[i];
        if (m.visible !== shown) m.visible = shown;
        if (!shown) continue;
        const rel = c.gm.drawn[i].relativeGroupTransform;
        // A shift alone is set as one, so nothing is taken apart and put together again.
        if (rel.a === 1 && rel.b === 0 && rel.c === 0 && rel.d === 1) {
          if (m.position.x !== rel.tx || m.position.y !== rel.ty) m.position.set(rel.tx, rel.ty);
        } else m.setFromMatrix(rel);
      }
      // A STRIP A FRAME: drawn as the window is, sample by sample and averaged, then laid in its place in the copy.
      // (Two while there is no copy to read at all — after an edit — and every pixel is being worked out; and
      // while the one read is a good way off the view's size, at a zoom's start.)
      for (let n = hurry ? 2 : 1; n > 0 && c.next < c.tasks.length; n--) {
        const t = c.tasks[c.next++], into = t.post ? c.post! : c.strip!, tex = b.tex!;
        stripAt.copyFrom(b.at);
        if (t.post) stripAt.tx -= t.o / renderer.resolution; else stripAt.ty -= t.o / renderer.resolution;
        filling = true;
        try {
          renderer.render({ container: c.fill, target: into, clear: true, clearColor: [0, 0, 0, 0], transform: stripAt });
        } finally { filling = false; }
        strips++;
        const enc = gpu.gpu.device.createCommandEncoder();
        enc.copyTextureToTexture({ texture: gpu.texture.getGpuSource(into.source) }, { texture: gpu.texture.getGpuSource(tex.source), origin: t.post ? { x: t.o, y: 0 } : { x: 0, y: t.o } },
          t.post ? { width: t.n, height: Math.min(into.source.pixelHeight, tex.source.pixelHeight) } : { width: Math.min(into.source.pixelWidth, tex.source.pixelWidth), height: t.n });
        gpu.gpu.device.queue.submit([enc.finish()]);
      }
      if (c.next < c.tasks.length) return;
      // WHOLE: the two change places.
      b.valid = true;
      c.a = b; c.b = a;
      c.building = false;
      made++;
      idleLeft = IDLE;
    },
    says: () => ({ made, reading, strips }),
    // (The renderer gone first, its runners have no list to be taken from.)
    destroy: () => { if (renderer.runners.prerender?.items) renderer.runners.prerender.remove(guard); drop(); },
  };
}
