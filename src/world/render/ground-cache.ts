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
  Container, GpuBlendModesToPixi, Matrix, Mesh, RenderTexture, RendererType, type BLEND_MODES, type Geometry, type Renderer, type Shader, type UniformGroup,
} from "pixi.js";
import { cacheUniforms, groundShader, type GroundMesh } from "./ground-mesh";
import type { Ranged } from "./mesh-range";

/** The least time between two copies made for the year's and the weather's small steps alone, ms. @see GroundMesh.drift */
const DRIFT_EVERY = 10000;
/** Frames a view must hold before it is copied: a pan's pause is not a stop. */
const STILL = 2;
/**
 * And how long, ms: the whole copy is the ground worked out in full at every pixel of the window, in one frame —
 * a frame of twenty milliseconds, close in. Made after two frames held, it was made at every pause between two
 * notches of a wheel and between two cells of a stroke with a tool, and thrown away at the next: a zoom and an
 * edit stuttered by it. Till then the moving view's copy, made once for the place held, is read.
 */
const STILL_MS = 160;
/** The moving view's copy against the window, pixels each way. */
const LOW = 0.5;
/**
 * How far the view may slide from where the moving view's copy was made and still read it, against the window's
 * shorter side. A pan moves the ground and changes nothing in it: the copy is read from where each pixel was, and
 * only the strip the pan uncovered is worked out. Past this the copy is made again. (Made again every frame of a
 * pan, it was two thousand draws a frame on a map of a thousand tiles.)
 */
const REACH = 0.2;
/**
 * And how far it may ZOOM: the copy read bigger or smaller by no more than this, and only while no more than
 * {@link BARE} of the window lies off the copy's edge — that part is worked out in full, and past a little of it
 * the copy made again is the cheaper. On a map of many bands, far out, the making is the dear part (two thousand
 * draws) and most of the window is not ground at all: more may lie bare there.
 */
const ZOOM = 1.25, BARE = 0.15, BARE_FAR = 0.45, FAR_BANDS = 800;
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

type Copy = {
  gm: GroundMesh;
  colour: RenderTexture | null;
  /** The moving view's copy: the ground at half the window's pixels each way, made again every frame the view is not still. @see late */
  low: RenderTexture | null;
  /** What that copy was made of: the group's place, the ground's count of its changes, and which bands showed. */
  lowAt: Matrix; lowRev: number; lowDrift: number; lowBands: Float64Array; lowValid: boolean;
  /** The meshes again, over the same quads, drawing the copy. */
  fill: Container;
  fillOf: Mesh<Geometry, Shader>[];
  /** What the copies are filled by: its second number says the copy is the moving view's, which holds no rock. @see ground-mesh rockAt */
  fillU: UniformGroup;
  /** What the copy was made of, what the last frame was drawn from, and this frame's. @see signature */
  made: Float64Array; seen: Float64Array; now: Float64Array;
  /** Which of the ground's meshes `now` was last read from: the chunks' (far out) or the bands'. */
  far: boolean | null;
  valid: boolean;
  /** Frames the view has held. */
  still: number;
  /** Whether every band showing is at full strength: a faded ground is not solid. */
  solid: boolean;
  at: Matrix;
};

export type GroundCache = {
  /** Once a frame, before it is drawn: copy the ground if the view has held. */
  step: () => void;
  /** Once a frame, after the view has been moved and just before it is drawn. @see createGroundCache `late` */
  late: () => void;
  /** How many copies have been made, and whether the last frame read one. */
  says: () => { made: number; reading: boolean };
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
    return { step: () => {}, late: () => {}, says: () => ({ made: 0, reading: false }), destroy: () => {} };
  }
  let copy: Copy | null = null;
  let driftSeen = -1, driftAt = -1e9;
  /** When the picture last changed, by the clock. @see STILL_MS */
  let heldSince = performance.now();
  let filling = false;
  /**
   * Whether the map has been drawn into some other texture since the window was last drawn: the water's strip of
   * the town over the screen's top, every fifteenth frame of a still view. Pixi leaves the ground's place as THAT
   * drawing had it until the window is drawn again — so the next frame's ground looked moved, was worked out in
   * full, and a still view stuttered four times a second. Till the window is drawn the place is taken as it was.
   */
  let elsewhere = false;
  const held = (c: Copy) => { if (elsewhere) for (let k = 0; k < 6; k++) c.now[k] = c.seen[k]; };
  let made = 0;
  let reading = false;

  const drop = () => {
    if (!copy) return;
    const c = copy;
    copy = null;
    setMode(c.gm, 0);
    // Out of the ground's shader before they go, if the ground is still there. @see sized
    if (c.gm.drawn.length && c.gm.shader.groups?.[2]?.resources) {
      c.gm.shader.resources.uCache = c.gm.blank;
    }
    // The quads are the ground's own: the meshes go, the geometry stays.
    for (const m of c.fillOf) { m.parent?.removeChild(m); m.destroy(); }
    c.fill.destroy();
    if (c.colour) { giveBack(c.colour); c.colour.destroy(true); }
    if (c.low) c.low.destroy(true);
  };

  const setMode = (gm: GroundMesh, mode: number, sx = 0, sy = 0, sk = 1) => {
    const u = gm.cacheU.uniforms.uCacheMode as Float32Array, sh = gm.cacheU.uniforms.uCacheShift as Float32Array;
    // (And one over the window's size in pixels: the moving view's copy is read by where on the window, not by which pixel.)
    const iw = 1 / Math.max(1, renderer.screen.width * renderer.resolution), ih = 1 / Math.max(1, renderer.screen.height * renderer.resolution);
    if (u[0] === mode && u[2] === iw && u[3] === ih && sh[0] === sx && sh[1] === sy && sh[2] === sk) return;
    u[0] = mode; u[2] = iw; u[3] = ih; sh[0] = sx; sh[1] = sy; sh[2] = sk;
    gm.cacheU.update();
  };
  /** Which copy the ground's shader reads: set only when it changes. */
  const reads = (c: Copy, t: RenderTexture | null) => {
    const src = t ? t.source : c.gm.blank;
    if (c.gm.shader.resources.uCache !== src) c.gm.shader.resources.uCache = src;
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
  const placed = new Matrix();
  const groupOf = (c: Copy): Container | null => {
    for (let b = 0; b < c.gm.drawn.length; b++) if (c.now[12 + b] >= 0) return c.gm.drawn[b].parentRenderGroup?.root ?? null;
    return null;
  };
  const sameBands = (c: Copy) => { for (let b = 0; b < c.lowBands.length; b++) if (c.lowBands[b] !== c.now[12 + b]) return false; return true; };
  /**
   * Whether the view at `a` can read the copy made at `b`: the same view slid by no more than {@link REACH}, or
   * zoomed by no more than {@link ZOOM} with little of the window off the copy. `slide` is then where a pixel of
   * this frame was in the copy: its place times `k`, plus `x`, `y`, in the window's points.
   */
  const slide = { x: 0, y: 0, k: 1 };
  const near = (a: Matrix, b: Matrix, bands: number) => {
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
    if (1 - (w * h) / (W * H * k * k) > (bands >= FAR_BANDS ? BARE_FAR : BARE)) return false;
    slide.k = k; slide.x = x; slide.y = y;
    return true;
  };
  const shownBands = (c: Copy) => { let n = 0; for (let b = 0; b < c.lowBands.length; b++) if (c.now[12 + b] >= 0) n++; return n; };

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
    const c: Copy = {
      gm, colour: null, fill, fillOf, fillU: fillGroup,
      made: new Float64Array(n), seen: new Float64Array(n), now: new Float64Array(n),
      valid: false, far: null, still: 0, solid: false, at: new Matrix(),
      low: null, lowAt: new Matrix(), lowRev: -1, lowDrift: -1, lowBands: new Float64Array(gm.drawn.length), lowValid: false,
    };
    gm.gone.push(() => { if (copy === c) drop(); });
    return c;
  };

  /** Everything the ground's picture depends on, into `c.now`. @see Copy.made */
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
    if (c.far !== gm.far) { now.fill(-1, 12); c.far = gm.far; }
    if (gm.far) k += gm.meshes.length;
    for (const m of gm.far ? gm.wide : gm.meshes) {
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
    // THE GROUP'S OWN PLACE, which is what the window's drawing hands the shader, with each mesh's place in the
    // group beside it. The copy is drawn through the same two, not through their product: the sums come out a
    // last bit apart otherwise, and the ground's finest grain turns on a last bit.
    const group = first?.parentRenderGroup;
    if (group) c.at.copyFrom(group.worldTransform);
    now[0] = t?.a ?? 0; now[1] = t?.b ?? 0; now[2] = t?.c ?? 0; now[3] = t?.d ?? 0;
    now[4] = t?.tx ?? 0; now[5] = t?.ty ?? 0;
    now[6] = renderer.screen.width; now[7] = renderer.screen.height; now[8] = renderer.resolution;
    // (A uniform written is counted by the ground itself: not read off the group's own dirty mark, which is set
    // before every render now and cleared at the first draw — it changed with how many renders a frame had.)
    // THE YEAR'S AND THE WEATHER'S SMALL STEPS, taken up no oftener than every few seconds: each is too small to
    // see, they come every second or two, and a copy made again for each was the ground worked out in full for
    // three frames of every sixty.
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

  // BEFORE EVERY FRAME IS DRAWN, whoever draws it: the copy is read only by a frame of the very picture it was
  // made of, on the window itself. A view that moved, an edit, a frame drawn into some other texture — worked out.
  const guard = {
    prerender: (o: { target?: unknown }) => {
      if (filling) return;
      const c = wanted ? current() : (drop(), null);
      if (!c) { reading = false; return; }
      if (o.target !== renderer.view.renderTarget) { setMode(c.gm, 0); elsewhere = true; return; }
      signature(c);
      held(c);
      elsewhere = false;
      if (same(c.now, c.seen)) c.still++;
      else { c.still = 0; c.seen.set(c.now); heldSince = performance.now(); }
      reading = c.valid && c.solid && same(c.now, c.made);
      if (reading) { reads(c, c.colour); setMode(c.gm, 2); return; }
      // THE MOVING VIEW'S COPY, if one was made for this very frame: the same place, the same ground, the same bands.
      const root = c.lowValid && c.solid && c.low && c.lowRev === c.gm.rev && sameBands(c) ? groupOf(c) : null;
      if (root && near(placeNow(root, placed), c.lowAt, shownBands(c))) {
        reads(c, c.low);
        // (Where this frame's pixel was in the copy, in the window's own pixels.)
        setMode(c.gm, 3, slide.x * renderer.resolution, slide.y * renderer.resolution, slide.k);
      } else setMode(c.gm, 0);
    },
  };
  renderer.runners.prerender.add(guard);

  // DRAWN THROUGH THE WINDOW'S OWN SAMPLES. A texture drawn sample by sample keeps a second one four times its
  // size to draw into, used only while it is drawn — and the window has one exactly like it, which holds nothing
  // between two frames (a frame clears it) and a copy is made between two frames. So the copy's is destroyed and
  // the window's stands in for it: the window's size, four samples a pixel, not held twice. Taken out again
  // before the copy is destroyed, or the window's would go with it. With no samples on the window (`?noaa`), or
  // a window of another size for a moment, the copy keeps its own.
  type Samples = { pixelWidth: number; pixelHeight: number; destroy: () => void };
  type Target = { msaaTextures: Samples[] };
  const targets = renderer.renderTarget as unknown as { getGpuRenderTarget: (t: unknown) => Target; getRenderTarget: (t: unknown) => unknown };
  const lent = new WeakSet<RenderTexture>();
  const borrow = (t: RenderTexture) => {
    if (lent.has(t)) return;
    const own = targets.getGpuRenderTarget(targets.getRenderTarget(t)), view = targets.getGpuRenderTarget(renderer.view.renderTarget);
    const mine = own.msaaTextures[0], theirs = view.msaaTextures[0];
    if (!mine || !theirs || own.msaaTextures.length !== 1 || mine === theirs) return;
    if (mine.pixelWidth !== theirs.pixelWidth || mine.pixelHeight !== theirs.pixelHeight) return;
    mine.destroy();
    own.msaaTextures[0] = theirs;
    lent.add(t);
  };
  const giveBack = (t: RenderTexture) => {
    if (!lent.delete(t)) return;
    targets.getGpuRenderTarget(targets.getRenderTarget(t)).msaaTextures.length = 0;
  };

  const sized = (c: Copy) => {
    const w = renderer.screen.width, h = renderer.screen.height, resolution = renderer.resolution;
    const fits = (t: RenderTexture | null) =>
      !!t && t.width === w && t.height === h && t.source.resolution === resolution;
    if (fits(c.colour)) return;
    const old = c.colour;
    // SAMPLE BY SAMPLE, as the window is drawn: an edge is then the part of a pixel it is, in the colour and in
    // the count.
    c.colour = RenderTexture.create({ width: w, height: h, resolution, antialias: true, scaleMode: "nearest" });
    setMode(c.gm, 0);
    reads(c, c.colour);
    // THE OLD ONE AFTER THE NEW IS IN: a texture destroyed while a shader still holds it takes the shader's
    // whole set of bindings with it.
    if (old) { giveBack(old); old.destroy(true); }
  };

  return {
    step: () => {
      const c = copy;
      if (!wanted || !c || filling) return;
      if (c.still < STILL || !c.solid || performance.now() - heldSince < STILL_MS) return;
      signature(c);
      // Held, and not the picture the copy is of.
      if (!same(c.now, c.seen) || (c.valid && same(c.now, c.made))) return;
      sized(c);
      // (Asked before every copy till it is had: the window's own are not its new size till it has drawn at it.)
      borrow(c.colour!);
      for (let b = 0; b < c.gm.drawn.length; b++) {
        const shown = c.now[12 + b] >= 0;
        const m = c.fillOf[b];
        if (m.visible !== shown) m.visible = shown;
        if (!shown) continue;
        const rel = c.gm.drawn[b].relativeGroupTransform;
        // A shift alone is set as one, so nothing is taken apart and put together again.
        if (rel.a === 1 && rel.b === 0 && rel.c === 0 && rel.d === 1) {
          if (m.position.x !== rel.tx || m.position.y !== rel.ty) m.position.set(rel.tx, rel.ty);
        } else m.setFromMatrix(rel);
      }
      filling = true;
      try {
        { const u = c.fillU.uniforms.uCacheMode as Float32Array; if (u[1] !== 0) { u[1] = 0; c.fillU.update(); } }
        renderer.render({ container: c.fill, target: c.colour!, clear: true, clearColor: [0, 0, 0, 0], transform: c.at });
      } finally { filling = false; }
      c.made.set(c.now);
      c.valid = true;
      made++;
    },
    /**
     * THE MOVING VIEW, once a frame, AFTER everything that moves the view and just before the frame is drawn: while
     * the view is not still the ground is drawn into a copy at HALF THE WINDOW'S PIXELS each way — a quarter of the
     * shading — and the frame's own ground reads it, smoothed, wherever a pixel is under one whole face; the edges
     * of faces, where the copy cannot say, are worked out as ever, so the ground's outline stays sharp. A little
     * soft while it moves; the still view's copy, whole, as soon as it stops. (Worked out in full every frame of a
     * pan, a zoom or an edit, the ground was most of the frame on a screen of many pixels.)
     */
    late: () => {
      const c = copy;
      if (!wanted || !moving || !c || filling || !c.gm.drawn.length) return;
      signature(c);
      held(c);
      c.lowValid = false;
      // (Still, and its copy made: that is read. Faded: nothing is.)
      if (!c.solid || (c.valid && same(c.now, c.made))) return;
      const root = groupOf(c);
      if (!root) return;
      const w = renderer.screen.width, h = renderer.screen.height, resolution = renderer.resolution * LOW;
      // THE COPY MADE LAST FRAME IS THIS FRAME'S TOO where nothing moved and nothing changed: a view held — a pause
      // in a zoom, the moment before the whole copy is made — reads it again and is not drawn into it again.
      if (c.low && c.low.width === w && c.low.height === h && c.low.source.resolution === resolution && c.lowRev === c.gm.rev && c.lowDrift === c.now[10] && sameBands(c) && near(placeNow(root, placed), c.lowAt, shownBands(c))) { c.lowValid = true; return; }
      if (!c.low || c.low.width !== w || c.low.height !== h || c.low.source.resolution !== resolution) {
        const old = c.low;
        c.low = RenderTexture.create({ width: w, height: h, resolution, antialias: true, scaleMode: "linear" });
        if (old) { if (c.gm.shader.resources.uCache === old.source) { setMode(c.gm, 0); reads(c, null); } old.destroy(true); }
      }
      // (Not the copy the shader may be holding from the last frame: a texture is not drawn into and read at once.)
      if (c.gm.shader.resources.uCache === c.low.source) { setMode(c.gm, 0); reads(c, c.colour); }
      for (let b = 0; b < c.gm.drawn.length; b++) {
        const shown = c.now[12 + b] >= 0, m = c.fillOf[b];
        if (m.visible !== shown) m.visible = shown;
        if (!shown) continue;
        const rel = c.gm.drawn[b].relativeGroupTransform;
        if (rel.a === 1 && rel.b === 0 && rel.c === 0 && rel.d === 1) {
          if (m.position.x !== rel.tx || m.position.y !== rel.ty) m.position.set(rel.tx, rel.ty);
        } else m.setFromMatrix(rel);
      }
      placeNow(root, c.lowAt);
      filling = true;
      try {
        { const u = c.fillU.uniforms.uCacheMode as Float32Array; if (u[1] !== 1) { u[1] = 1; c.fillU.update(); } }
        renderer.render({ container: c.fill, target: c.low, clear: true, clearColor: [0, 0, 0, 0], transform: c.lowAt });
      } finally { filling = false; }
      c.lowRev = c.gm.rev; c.lowDrift = c.now[10];
      for (let b = 0; b < c.lowBands.length; b++) c.lowBands[b] = c.now[12 + b];
      c.lowValid = true;
    },
    says: () => ({ made, reading }),
    destroy: () => { renderer.runners.prerender.remove(guard); drop(); },
  };
}
