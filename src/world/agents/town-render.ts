/**
 * World v2 — the town's traffic, drawn.
 *
 * Drawn the way the boats are, there being no car or person in the art set:
 * outlines worked out in the tile plane round each one's heading, stood up to
 * a height, and projected — only the sides that face the camera, lit a little
 * from the left. A car is a body and a cabin on it. @see boats-render
 *
 * A PERSON WALKS: two legs swinging through a stride, each bending at the knee
 * as it comes through, two arms swinging against them, a torso that rises and
 * falls with each step, and a head with hair. The stride is as long as the
 * ground covered, so feet do not skate. Limbs on the far side from the camera
 * are drawn first and a shade darker, so they read as behind. @see STRIDE
 *
 * IN THE BAND OF ITS FRONTMOST POINT, among the movers, and ordered within the
 * band by how far into it it is, so the ground in front of it covers it and
 * two cars side by side overlap the right way round. @see BandLayer.dynamicOf
 */
import { braking, lampsOf, signalOf } from "./lamps";
import { halfLength } from "./cars/fleet";
import { Container, Graphics, Matrix, Rectangle, RenderTexture, Sprite, Texture, type Renderer } from "pixi.js";

import { HEIGHT_UNIT, HH, HW } from "../iso";
import type { BandLayer } from "../render/bands";
import { baseCorners, bakedCars, headingIndex, loadCarSprites, modelFor, pitchMatrix, poseOf, type CarSprites } from "./cars/car-sheet";
import { beaconsOf, HALF_STEPS_PER_M, seatsOf, TILES_PER_M, pitchAngle } from "./cars/models";
import { flashing } from "./emergency";
import { BIKE_LENGTH, BIKE_WIDTH, COLLAR, DOGS } from "./people/people-format";

/** A bike's footprint, tiles: what decides its band. */
const BIKE_BASE = { length: BIKE_LENGTH * TILES_PER_M, width: BIKE_WIDTH * TILES_PER_M };
import { figureFor, hairOf, heightOf, legsOf, riderFor, skinOf, whoOf } from "./people/cast";
import { crewFor } from "./cars/crew";
import { makeRiders, poseRiders, type Riders } from "./cars/occupants";
import { bakedPeople, peopleSprites, posePerson, type PeopleSprites, type PoseSet } from "./people/people-sheet";
import { AI_TRUCK_COLOUR, atWork, HALF_STEP_IN_TILES, LEG, SWING, type Mover, type Town } from "./town";
import { offRoad } from "../fleet/fleet";
import { aiLight } from "../../game/ai-colour-now";

/** A car, tiles long and wide, and its body and cabin heights in half steps. */
const CAR_L = 0.38;
const CAR_W = 0.2;
const BODY = 0.42;
const CABIN = 0.78;
/**
 * A person, in half steps up and tiles across: hip and shoulder heights, the
 * leg and arm lengths, the head's height, and the hips' and shoulders' half
 * widths. @see drawPerson
 */
const HIP = 0.5;
const SHOULDER = 0.92;
const ARM = 0.38;
const HEAD = 1.1;
const HIP_W = 0.022;
const SHOULDER_W = 0.036;
/** How far the knee bends as the leg comes through. */
const KNEE = 0.7;

const GLASS = 0x2a3a4a;
const HARD_HAT = 0xf2c230;
/** A lorry: tiles long and wide, its cab's height, and its load. */
const TRUCK_L = 0.56;
const TRUCK_W = 0.24;
const TRUCK_CAB = 0.7;
/** A bus and a limousine: tiles long and wide. */
const BUS_L = 0.62;
const BUS_W = 0.24;
const BUS_SKIRT = 0.5;
const BUS_ROOF = 0.98;
const BUS_STRIPE = 0x2b2f36;
const LIMO_L = 0.6;
const LIMO_W = 0.21;
const CHROME = 0xd8dde3;
const BED = 0x5b5f66;
const LOAD = 0xb08a55;
const LOAD_TOP = 0xc9a46c;
/** The Machine's lorry: its light bar, and its crates. */
const AI_LOAD = 0x2a2440;
const AI_LOAD_TOP = 0x3b3358;


/** Darker, by a share. */
const shade = (c: number, k: number) =>
  (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);

/** `night`, how dark it is, 0–1: the vehicles' head and tail lamps on. */
/**
 * WHERE A VEHICLE'S LAMPS ARE LIT OVER THE NIGHT: a container over the night's own sheet, in the map's space, and
 * whether a point of the map (tiles, half steps up) is hidden behind what stands nearer. Its lamps are drawn there
 * again — the same pieces of its own picture, so they sit on its bulbs — and not where a building hides them.
 * @see render/gi, render/lit-windows hiddenAt
 */
export type LampsOver = { root: Container; hidden: (x: number, y: number, z: number) => boolean };
/**
 * THE WEATHER ON WHAT MOVES: how wet everything out in it is (0–1: rain falling, or not long stopped), how much snow
 * lies on a vehicle (0–1), and how much is settling on people as it falls (0–1).
 * - **Wet** is the paint and the cloth a shade darker and cooler: a tint, changed a step at a time.
 * - **Snow on a vehicle** is a layer of its own baked with it (its roof, its bonnet, its load), faded in by its alpha
 *   alone, as its lamps are lit: nothing in the band's draw list changes. @see cars/raster bakeSnowFrame
 * - **Snow on people** is their hair, their shoulders and their coats paled toward it: a figure is a few pixels
 *   across, and a cap of snow on it would be two of them.
 */
export type MoverWeather = { wet: number; snow: number; dust: number };
const WET_STEPS = 6, DUST_STEPS = 4, SNOW_WHITE = 0xf2f5fa;
/** A colour as it is wet through: darker, and a little bluer. */
export function wetTint(c: number, wet: number): number {
  if (wet <= 0) return c;
  return (Math.round(((c >> 16) & 255) * (1 - 0.26 * wet)) << 16) | (Math.round(((c >> 8) & 255) * (1 - 0.22 * wet)) << 8) | Math.round((c & 255) * (1 - 0.15 * wet));
}
/** A colour with snow settled on it, `k` of the way to white. */
export function snowTint(c: number, k: number): number {
  if (k <= 0) return c;
  const ch = (s: number) => Math.round(((c >> s) & 255) + (((SNOW_WHITE >> s) & 255) - ((c >> s) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
export type TownLayer = { draw: (town: Town, scale: number, night?: number, zoom?: number, over?: LampsOver | null, weather?: MoverWeather | null) => void; destroy: () => void };
/** How large the map is on the screen — its scale by the view's zoom — before anybody is drawn in a vehicle: below it a head is a pixel or two, and not worth its sprites. */
export const RIDERS_FROM = 0.75;

/**
 * MOVERS AS SPRITES, from one atlas. Each look is drawn ONCE, by the drawing
 * below, into a page of a shared texture — and a mover is a sprite put where
 * it is and shown the frame for how it looks now. Moving a sprite, or showing
 * it another frame of the same page, is nothing to the renderer; redrawing a
 * Graphics, or handing it another drawing, rebuilt its band's whole draw list
 * — for nine hundred movers, most of a frame, every frame. @see Atlas
 *
 * A VEHICLE is one sprite, baked in its own colour — the colours are a short
 * palette. A PERSON is four, stacked — trousers, shirt, skin, hair — each
 * baked in white with its shading, and tinted: a tint multiplies, so a white
 * part shaded to 0.72 tinted blue is the blue shaded to 0.72 the drawing gave.
 * So every outfit shares one set of frames: a heading by a stride.
 *
 * Baked at `BAKE` texels to a unit of the map, so close in they stay sharp to
 * well past the usual zoom.
 */
export const HEADINGS = { vehicle: 32, person: 16 } as const;
export const STRIDES = 12;
const BAKE = 3;
const PAGE = 2048;
const PAD = 2;
const PERSON_PARTS = ["legs", "shirt", "skin", "hair"] as const;
const WHITE = { skin: 0xffffff, legs: 0xffffff, hair: 0xffffff };

/** A mover's look, as a key, and the mover to draw it from: at the origin, heading and stride snapped. */
export function lookOf(m: Mover): { key: string; canon: Mover } {
  const n = m.kind === "person" ? HEADINGS.person : HEADINGS.vehicle;
  const step = (Math.PI * 2) / n;
  const h = ((Math.round(m.heading / step) % n) + n) % n;
  const pitch = Math.round((m.pitch ?? 0) * 20) / 20;
  let phase = m.phase, key: string;
  if (m.kind === "person") {
    // Every outfit shares a person's frames: only the pose is in the key.
    const p = (((m.phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
    const f = Math.round(p * STRIDES) % STRIDES;
    phase = (f / STRIDES) * Math.PI * 2;
    key = `person|${h}|${atWork(m) ? "w" : ""}${f}`;
  } else key = `${m.kind}|${m.colour}|${h}|${pitch}`;
  return { key, canon: { ...m, x: 0, y: 0, z: 0, heading: h * step, phase, pitch, ...(m.kind === "person" ? { colour: 0xffffff } : {}) } };
}

/** What a mover is drawn with: a Graphics, or — baking a person's part — an `OccludedPen`. */
export type Pen = {
  clear(): Pen;
  poly(points: number[]): Pen;
  circle(x: number, y: number, r: number): Pen;
  moveTo(x: number, y: number): Pen;
  lineTo(x: number, y: number): Pen;
  arc(x: number, y: number, r: number, a0: number, a1: number): Pen;
  closePath(): Pen;
  fill(style: { color: number; alpha?: number }): Pen;
  stroke(style: { color: number; alpha?: number; width: number; cap?: "round"; join?: "round" }): Pen;
};

/**
 * ONE PART OF A PERSON, IN FRONT OF WHAT IS BEHIND IT AND BEHIND WHAT IS IN
 * FRONT: the whole person drawn in order, the part's own shapes painted and
 * every other part's erasing what is under it — so a pixel of the part is
 * kept only where the part was the last thing drawn there. Each part is its
 * own sprite, stacked in a fixed order, and without this a far hand in the
 * skin's sprite showed through the shirt's torso. A shape painted with
 * alpha 0 is another part's. @see Paint, createTownLayer
 */
class OccludedPen implements Pen {
  readonly root = new Container();
  private path: ((g: Graphics) => void)[] = [];
  private at: Graphics | null = null;
  private erasing = false;
  /** The Graphics a shape goes in: the last one, while it paints or erases the same. */
  private target(erase: boolean) {
    if (!this.at || this.erasing !== erase) {
      this.at = new Graphics();
      if (erase) this.at.blendMode = "erase";
      this.root.addChild(this.at);
      this.erasing = erase;
    }
    const g = this.at;
    for (const op of this.path) op(g);
    this.path = [];
    return g;
  }
  clear() { this.root.removeChildren().forEach((c) => c.destroy()); this.at = null; this.path = []; return this; }
  poly(points: number[]) { this.path.push((g) => g.poly(points)); return this; }
  circle(x: number, y: number, r: number) { this.path.push((g) => g.circle(x, y, r)); return this; }
  moveTo(x: number, y: number) { this.path.push((g) => g.moveTo(x, y)); return this; }
  lineTo(x: number, y: number) { this.path.push((g) => g.lineTo(x, y)); return this; }
  arc(x: number, y: number, r: number, a0: number, a1: number) { this.path.push((g) => g.arc(x, y, r, a0, a1)); return this; }
  closePath() { this.path.push((g) => g.closePath()); return this; }
  fill(style: { color: number; alpha?: number }) {
    const erase = style.alpha === 0;
    this.target(erase).fill(erase ? { color: 0xffffff } : style);
    return this;
  }
  stroke(style: { color: number; alpha?: number; width: number; cap?: "round"; join?: "round" }) {
    const erase = style.alpha === 0;
    this.target(erase).stroke(erase ? { ...style, color: 0xffffff, alpha: 1 } : style);
    return this;
  }
  destroy() { this.root.destroy({ children: true }); }
}

/** A baked frame: its texture, where the mover's foot is in it, and its base's points for the band. */
type Frame = { tex: Texture; ax: number; ay: number };
type Look = { frames: Frame[]; front: { u: number; v: number }[] };

/** Pages of baked frames, packed in shelves. */
function createAtlas(renderer: Renderer) {
  const pages: RenderTexture[] = [];
  let x = PAGE, y = 0, shelf = 0;
  // ANTIALIASED IN A SCRATCH, THEN COPIED TO ITS PAGE texel for texel. A page
  // antialiased itself keeps a multisampled twin four times its size for as
  // long as it lives (64 MB beside its 16), to smooth a bake that happens once.
  let scratch: RenderTexture | null = null;
  const stamp = new Sprite();
  return {
    /** Bake `g` into a free slot; its frame, anchored at the drawing's origin. */
    add(g: Container): Frame {
      const b = g.getLocalBounds();
      const w = Math.max(1, Math.ceil(b.width * BAKE)) + 2 * PAD, h = Math.max(1, Math.ceil(b.height * BAKE)) + 2 * PAD;
      if (x + w > PAGE) { x = 0; y += shelf; shelf = 0; }
      if (!pages.length || y + h > PAGE) {
        pages.push(RenderTexture.create({ width: PAGE, height: PAGE, antialias: false }));
        x = 0; y = 0; shelf = 0;
      }
      const page = pages[pages.length - 1];
      const sx = x, sy = y;
      if (!scratch || scratch.width < w || scratch.height < h) {
        const was = scratch;
        scratch = RenderTexture.create({ width: Math.max(256, was?.width ?? 0, w), height: Math.max(256, was?.height ?? 0, h), antialias: true });
        was?.destroy(true);
      }
      renderer.render({ container: g, target: scratch, clear: true, transform: new Matrix(BAKE, 0, 0, BAKE, PAD - b.x * BAKE, PAD - b.y * BAKE) });
      const copy = new Texture({ source: scratch.source, frame: new Rectangle(0, 0, w, h) });
      stamp.texture = copy;
      renderer.render({ container: stamp, target: page, clear: false, transform: new Matrix(1, 0, 0, 1, sx, sy) });
      stamp.texture = Texture.EMPTY;
      copy.destroy(false);
      // The drawing's origin — the mover's foot — lands here in the page.
      const ox = sx + PAD - b.x * BAKE, oy = sy + PAD - b.y * BAKE;
      const tex = new Texture({ source: page.source, frame: new Rectangle(sx, sy, w, h) });
      x += w; shelf = Math.max(shelf, h);
      return { tex, ax: (ox - sx) / w, ay: (oy - sy) / h };
    },
    destroy() {
      for (const p of pages) p.destroy(true);
      pages.length = 0;
      scratch?.destroy(true); scratch = null;
      stamp.destroy();
    },
  };
}

/** A baked person's footprint for the band: a few centimetres round their feet. */
const PERSON_BASE = [{ u: 0.02, v: 0.02 }, { u: -0.02, v: 0.02 }, { u: 0.02, v: -0.02 }, { u: -0.02, v: -0.02 }];

/** One mover on the map: a container of its sprites — one for a vehicle, a part each for a person. */
type Shown = {
  c: Container; parts: Sprite[]; band: number; key: string; baked: boolean; tilted: boolean; flash?: Sprite[]; lead?: Graphics;
  /** A baked vehicle's lamps, in `LAMPS` order; and its speed when last drawn, for its brake lights. */
  lamps?: Sprite[]; was?: { speed: number; t: number; brakes: boolean };
  /** A baked vehicle's snow, over its trim; and a person's look as last tinted (how wet, how snowed on). @see MoverWeather */
  snow?: Sprite; look?: number;
  /** Its lamps drawn again over the night. @see LampsOver */
  over?: { c: Container; lamps: Sprite[] };
  /** A baked vehicle's people, once there is a sheet to draw them from; null, one nobody is seen in. @see cars/occupants */
  riders?: Riders | null;
  /** Its depth in its band, as last worked out: what it is sorted by may be older. @see misordered */
  z: number;
  /** Where it stands this frame, its outline, and the band it is filed in (`band`, by its front) and drawn in (`at`). */
  foot?: Foot;
  /** How far to either side of its place it is drawn at most, map units at scale 1. */
  reach: number;
  /** Drawn under its band's buildings, not over them. @see BandLayer.tuckedOf */
  tucked?: boolean;
};

/** The lamps lit: headlamps warm white, tail lamps and brake lights red, indicators amber. @see raster LAMPS */
const LAMP_TINT = [0xfff1cc, 0xff2414, 0xffa015, 0xffa015] as const;
/** How strongly a lit lamp is drawn again over the night. @see LampsOver */
const LAMPS_OVER = 0.9;

/** A walker's pose: stood still, running, hand in hand, or walking. @see posePerson */
export function walkerPose(m: Mover): PoseSet {
  if (m.sit) return "sit";
  if (atWork(m)) return "work";
  if (m.speed < 0.02) return "stand";
  return m.jog ? "run" : m.hand !== undefined ? "hold" : "walk";
}

/** A lead, from the walker's hand to the dog's collar. */
const LEAD_COLOUR = 0x2b2420;

/** Blue lights: their colour, and flashes a second, each end of the bar in turn. */
const BLUE = 0x4a8dff;
const FLASHES = 2.5;

export function createTownLayer(bands: BandLayer, renderer: Renderer, standsAt?: (x: number, y: number) => boolean): TownLayer {
  const drawn = new Map<number, Shown>();
  const looks = new Map<string, Look>();
  let atlas = createAtlas(renderer), atScale = NaN;
  // THE BAKED VEHICLES, once their sheet has loaded: until then, and for any
  // kind it has no model of, the box cars. @see cars/car-sheet
  let sheet: CarSprites | null = null, gone = false;
  if (bakedCars()) {
    loadCarSprites().then((s) => {
      if (gone) return;
      sheet = s;
      // Every vehicle drawn as a box so far is drawn again from the sheet.
      for (const [id, d] of drawn) if (!d.baked && d.parts.length === 1) { d.c.destroy({ children: true }); drawn.delete(id); }
    }).catch((e) => console.warn("car sheet failed to load; drawing box cars", e));
  }
  // THE BAKED PEOPLE likewise: drawn people until their sheet is in. @see people/people-sheet
  let people: PeopleSprites | null = null;
  if (bakedPeople()) {
    peopleSprites().then((p) => {
      if (gone) return;
      people = p;
      for (const [id, d] of drawn) if (!d.baked && d.parts.length === PERSON_PARTS.length) { d.c.destroy({ children: true }); drawn.delete(id); }
    }).catch((e) => console.warn("people sheet failed to load; drawing people", e));
  }

  const bake = (m: Mover, scale: number): Look => {
    const { key, canon } = lookOf(m);
    let look = looks.get(key);
    if (look) return look;
    const frames: Frame[] = [];
    let front: { u: number; v: number }[] = [];
    if (m.kind === "person") {
      for (const part of PERSON_PARTS) {
        const pen = new OccludedPen();
        // The one part, white with its shading; the rest erasing it where they stand in front.
        front = drawMoverFront(pen, canon, scale, (p, color) => (p === part ? { color } : { color: 0, alpha: 0 }), WHITE);
        frames.push(atlas.add(pen.root));
        pen.destroy();
      }
    } else {
      const g = new Graphics();
      front = drawMoverFront(g, canon, scale);
      frames.push(atlas.add(g));
      g.destroy();
    }
    look = { frames, front };
    looks.set(key, look);
    return look;
  };

  // A SOFT DOT for a blue light, made once.
  let glow: Texture | null = null;
  const glowTex = () => {
    if (glow) return glow;
    const gr = new Graphics();
    for (const [r, a] of [[8, 0.12], [5, 0.3], [3, 0.7], [1.6, 1]] as const) gr.circle(0, 0, r).fill({ color: 0xffffff, alpha: a });
    glow = renderer.generateTexture({ target: gr, resolution: 2 });
    gr.destroy();
    return glow;
  };

  /** Into the band its front is in, ordered in it by depth, `dz` nearer the camera. */
  const file = (d: Shown, mx: number, my: number, front: readonly { u: number; v: number }[], dz: number) => {
    let band = -Infinity;
    for (const p of front) band = Math.max(band, Math.round(mx + p.u) + Math.round(my + p.v));
    d.foot = { x: mx, y: my, pts: front, dz, band: Math.max(0, Math.min(bands.bands.length - 1, band)) };
    filing.push(d);
  };
  /** The movers as this frame files them; and of each band. */
  const filing: Shown[] = [];
  const filed = new Map<number, Shown[]>();
  /**
   * EACH INTO THE BAND AND TIER `place` GIVES IT, and the bands sorted again where one has come to be drawn the wrong
   * side of another it is by — and only there; within a band, two by two, not by their middles. @see place, stack
   */
  const order = (scale: number) => {
    const n = bands.bands.length;
    place(filing.map((d) => d.foot!), standsAt);
    for (const d of filing) {
      const band = Math.min(n - 1, d.foot!.at!), tuck = !!d.foot!.tuck;
      if (band !== d.band || tuck !== !!d.tucked) {
        d.c.parent?.removeChild(d.c);
        d.c.zIndex = d.foot!.x + d.foot!.y - band + d.foot!.dz;
        (tuck ? bands.tuckedOf : bands.dynamicOf)[band].addChild(d.c);
        d.band = band; d.tucked = tuck;
      }
      const l = filed.get(band);
      if (l) l.push(d); else filed.set(band, [d]);
    }
    filing.length = 0;
    for (const [band, l] of filed) {
      stack(l, band);
      for (const tuck of [false, true]) {
        const tier = l.filter((d) => !!d.tucked === tuck);
        const layer = (tuck ? bands.tuckedOf : bands.dynamicOf)[band];
        if (tier.length && misordered(tier, layer.children, scale, layer.sortableChildren && !layer.sortDirty)) for (const d of tier) if (d.c.zIndex !== d.z) d.c.zIndex = d.z;
      }
      l.length = 0;
    }
    filed.clear();
  };
  /** Where a point is on the screen: `l` forward and `w` to the right of (x, y) facing `heading`, tiles, `up` metres over `z`. */
  const screenAt = (x: number, y: number, z: number, heading: number, l: number, w: number, up: number, scale: number) => {
    const u = x + l * Math.cos(heading) - w * Math.sin(heading), v = y + l * Math.sin(heading) + w * Math.cos(heading);
    return { x: (u - v) * HW * scale, y: (u + v) * HH * scale - (z + up * HALF_STEPS_PER_M) * HEIGHT_UNIT * scale };
  };

  /** A walker's dog, drawn as one of the people sheet's figures, under its own id; and its lead, drawn with the walker. */
  const walkDog = (m: Mover, ox: number, oy: number, owner: Shown, scale: number) => {
    const g = m.dog!, id = -m.id;
    live.add(id);
    let d = drawn.get(id);
    if (!d) {
      const c = new Container();
      c.eventMode = "none";
      const parts = Array.from({ length: 5 }, () => { const sp = new Sprite(); c.addChild(sp); return sp; });
      const [coat, marks] = DOGS[g.breed].coats[g.coat];
      parts[2].tint = coat; parts[3].tint = marks;
      d = { c, parts, band: -1, key: "", baked: true, tilted: false, z: 0, reach: PERSON_REACH };
      drawn.set(id, d);
    }
    d.key = posePerson(d.parts, people!, `dog-${g.breed}`, g.sniff > 0 ? "sniff" : "walk", g.heading, g.phase, scale, 1, d.key);
    const dx = (g.x - g.y) * HW * scale, dy = (g.x + g.y) * HH * scale - g.z * HEIGHT_UNIT * scale;
    d.c.position.set(dx, dy);
    file(d, g.x, g.y, PERSON_BASE, 0);
    // THE LEAD: from the walker's left hand, sagging a little, to the collar.
    if (!owner.lead) { owner.lead = new Graphics(); owner.c.addChild(owner.lead); }
    const k = heightOf(whoOf(m));
    const hand = screenAt(m.x, m.y, m.z, m.heading, 0.04 * TILES_PER_M, -0.3 * TILES_PER_M, 0.82 * k, scale);
    const C = COLLAR[g.breed], col = screenAt(g.x, g.y, g.z, g.heading, C.l * TILES_PER_M, 0, C.z, scale);
    const hx = hand.x - ox, hy = hand.y - oy, cx = col.x - ox, cy = col.y - oy;
    const sag = Math.min(3, Math.hypot(cx - hx, cy - hy) * 0.15) * scale;
    owner.lead.clear().moveTo(hx, hy).quadraticCurveTo((hx + cx) / 2, (hy + cy) / 2 + sag, cx, cy)
      .stroke({ width: 0.3 * scale, color: LEAD_COLOUR });
  };

  let live = new Set<number>();
  const draw = (town: Town, scale: number, night = 0, zoom = 1, over: LampsOver | null = null, weather: MoverWeather | null = null) => {
    // (In steps: a tint is set, and a sprite faded, only as one passes.)
    const wetS = Math.round(Math.max(0, Math.min(1, weather?.wet ?? 0)) * WET_STEPS), dustS = Math.round(Math.max(0, Math.min(1, weather?.dust ?? 0)) * DUST_STEPS);
    const wetK = wetS / WET_STEPS, snowA = Math.round(Math.max(0, Math.min(1, weather?.snow ?? 0)) * 8) / 8;
    const riding = !!people && scale * zoom >= RIDERS_FROM;
    // A new scale is every look baked again.
    if (scale !== atScale) {
      atlas.destroy(); atlas = createAtlas(renderer); looks.clear(); atScale = scale;
      for (const d of drawn.values()) d.key = "";
    }
    live = new Set<number>();
    // (The parked cars too, in their bays.)
    // (The parked cars too, in their bays; and the company's lorries off the road — in their yard, on a site. @see fleet)
    const off = offRoad(town);
    for (const was of town.parked.length || off.length ? [...town.movers, ...town.parked, ...off] : town.movers) {
      // (Drawn turned by its turn across its lane as it steers: only drawn so. @see Mover.yaw)
      const m = was.yaw ? { ...was, heading: was.heading + was.yaw } : was;
      // A BUILDER AT WORK is drawn by the site, where the work is: on the
      // frame, on the scaffold, in the yard. Here they would only be stood
      // wherever they were put down. @see projects/crew
      if (m.job?.role === "working") continue;
      // (Nor one waiting out of sight to set off. @see Mover.held)
      if (m.held) continue;
      live.add(m.id);
      const model = sheet && m.kind !== "person" ? modelFor(m) : null;
      const car = model ? sheet!.looks.get(model) ?? null : null;
      // A CYCLIST is a rider from the people sheet, on the bike baked under them.
      const bike = m.kind === "bike";
      const figId = people && m.kind === "person" ? figureFor(m) : people && bike ? riderFor(m) : null;
      const fig = figId ? people!.figures.get(figId) ?? null : null;
      let d = drawn.get(m.id);
      if (!d) {
        const c = new Container();
        c.eventMode = "none";
        const n = m.kind === "person" ? (fig ? 5 : PERSON_PARTS.length) : fig ? 5 : car ? 2 : 1;
        const parts = Array.from({ length: n }, () => { const sp = new Sprite(); sp.scale.set(1 / BAKE); c.addChild(sp); return sp; });
        // A person's parts tinted their own colours, once: they never change.
        if (m.kind === "person" || fig) {
          const o = outfitOf(m);
          // Baked: skin, bottoms, top, hair and the rest; drawn: trousers, shirt, skin, hair.
          (fig ? [o.skin, o.legs, m.colour, o.hair, 0xffffff] : [o.legs, m.colour, o.skin, o.hair]).forEach((t, k) => { parts[k].tint = t; });
        }
        d = { c, parts, band: -1, key: "", baked: !!car || !!fig, tilted: false, z: 0, reach: m.kind === "person" ? (m.dog ? PERSON_REACH * 3 : PERSON_REACH) : bike ? PERSON_REACH * 2 : HW };
        if (car) parts[0].tint = m.colour;
        // ITS SNOW, over its trim and under its lamps, shown by its alpha alone.
        if (car) { d.snow = new Sprite(); d.snow.alpha = 0; c.addChild(d.snow); }
        // ITS LAMPS, over the trim, each lit by its alpha alone: nothing in the band's draw list changes.
        if (car && car.at(0).lamps.length) {
          d.lamps = LAMP_TINT.map((t) => { const sp = new Sprite(); sp.tint = t; sp.alpha = 0; c.addChild(sp); return sp; });
        }
        // BLUE LIGHTS on the roof of an emergency vehicle, over everything of it.
        if (car && m.siren) {
          d.flash = [0, 1].map(() => {
            const sp = new Sprite(glowTex());
            sp.anchor.set(0.5); sp.tint = BLUE; sp.blendMode = "add"; sp.alpha = 0;
            c.addChild(sp);
            return sp;
          });
        }
        drawn.set(m.id, d);
      }
      // A PERSON OUT IN IT: wet cloth darker (not their skin), and snow settling on hair, shoulders and coat.
      if ((m.kind === "person" || fig) && d.look !== wetS * 8 + dustS) {
        d.look = wetS * 8 + dustS;
        const o = outfitOf(m), k = (dustS / DUST_STEPS) * 0.42;
        const tints = fig ? [o.skin, o.legs, m.colour, o.hair, 0xffffff] : [o.legs, m.colour, o.skin, o.hair];
        const settles = fig ? [0, 0.3, 1, 1, 0.4] : [0.3, 1, 0, 1], skin = fig ? 0 : 2;
        tints.forEach((t, i) => { if (d!.parts[i]) d!.parts[i].tint = snowTint(i === skin ? t : wetTint(t, wetK), k * settles[i]); });
      }
      let front: readonly { u: number; v: number }[];
      let litNow: readonly number[] | null = null;
      const x = (m.x - m.y) * HW * scale, y = (m.x + m.y) * HH * scale - m.z * HEIGHT_UNIT * scale;
      if (car) {
        // FROM THE SHEET: the paint tinted, the trim over it, the frame for its heading.
        const h = headingIndex(m.heading, sheet!.headings);
        // ON A SLOPE, the frame baked leaning as it stands there. @see car-sheet poseOf
        const pose = poseOf(sheet!, car, h, m.pitch ?? 0), P = pose.from, f = pose.k;
        const key = `baked|${car.id}|${pose.key}|${scale}|${wetS}`;
        if (d.key !== key) {
          d.key = key;
          const F = P.at(f);
          d.parts[0].texture = F.paint.tex; d.parts[1].texture = F.trim.tex;
          // (Its paint as it is now: a lorry of the fleet is repainted as it is loaded and emptied — which is its model too.)
          d.parts[0].tint = wetTint(m.colour, wetK); d.parts[1].tint = wetTint(0xffffff, wetK);
          d.parts[0].anchor.set(F.paint.anchor.x, F.paint.anchor.y);
          if (d.snow) { d.snow.texture = F.snow.tex; d.snow.anchor.set(F.snow.anchor.x, F.snow.anchor.y); d.snow.scale.set(scale / sheet!.res); }
          d.parts[1].anchor.set(F.trim.anchor.x, F.trim.anchor.y);
          for (const sp of d.parts) sp.scale.set(scale / sheet!.res);
          d.lamps?.forEach((sp, k) => {
            const l = F.lamps[k];
            sp.texture = l.tex; sp.anchor.set(l.anchor.x, l.anchor.y); sp.scale.set(scale / sheet!.res);
          });
        }
        // ITS PEOPLE, sat in it — not in one parked, and not from so far off that they could not be told. Put in once,
        // between its trim and its lamps, and after that only shown and hidden.
        if (d.snow && d.snow.alpha !== snowA) d.snow.alpha = snowA;
        if (riding && !m.park) {
          if (d.riders === undefined) {
            const crew = crewFor(m, car.id);
            d.riders = crew.length ? makeRiders(crew) : null;
            if (d.riders) d.c.addChildAt(d.riders.c, 2);
          }
          if (d.riders) {
            if (!d.riders.c.visible) d.riders.c.visible = true;
            poseRiders(d.riders, people!, seatsOf(car.id), P, f, pose.heading, pose.lean, scale, sheet!.res, m.colour, key);
          }
        } else if (d.riders?.c.visible) d.riders.c.visible = false;
        if (d.lamps) {
          // Braking: slowing hard, or stood; held a moment, so it does not flicker as it creeps up a queue.
          const w = d.was, dt = w ? town.t - w.t : 0;
          const now = braking(m, w?.speed ?? m.speed, dt);
          const brakes = now || (!!w?.brakes && m.speed < 0.3);
          if (!w || dt > 0) d.was = { speed: m.speed, t: town.t, brakes };
          const lit = lampsOf(m, signalOf(town.traffic?.G ?? null, m), brakes, night, town.t);
          d.lamps.forEach((sp, k) => { if (sp.alpha !== lit[k]) sp.alpha = lit[k]; });
          litNow = lit;
        }
        // What is left of its pitch, sheared; set straight again where there is none.
        const tilt = pitchMatrix(pose.heading, pose.shear);
        if (tilt) { tilt.tx = x; tilt.ty = y; d.c.setFromMatrix(tilt); d.tilted = true; }
        else {
          if (d.tilted) { d.c.scale.set(1); d.c.skew.set(0, 0); d.c.rotation = 0; d.tilted = false; }
          d.c.position.set(x, y);
        }
        // ITS LAMPS AGAIN, OVER THE NIGHT: the same pieces, where the vehicle is, as bright as each is lit — its
        // head lamps not where its nose is behind a building, nor its tail lamps where its tail is.
        if (over && d.lamps && litNow && night > 0.02) {
          if (!d.over) {
            const oc = new Container();
            const sprites = LAMP_TINT.map((t) => { const sp = new Sprite(); sp.tint = t; sp.blendMode = "add"; sp.alpha = 0; oc.addChild(sp); return sp; });
            over.root.addChild(oc);
            d.over = { c: oc, lamps: sprites };
          }
          // (Its container put back, if the one it was in has gone.)
          if (d.over.c.parent !== over.root) over.root.addChild(d.over.c);
          const o = d.over, half = halfLength(m), ch = Math.cos(pose.heading), sh = Math.sin(pose.heading);
          if (tilt) o.c.setFromMatrix(tilt); else { o.c.scale.set(1); o.c.skew.set(0, 0); o.c.rotation = 0; o.c.position.set(x, y); }
          const noseHid = over.hidden(m.x + ch * half, m.y + sh * half, m.z + 0.4), tailHid = over.hidden(m.x - ch * half, m.y - sh * half, m.z + 0.4);
          o.lamps.forEach((sp, k) => {
            const src = d!.lamps![k];
            if (sp.texture !== src.texture) sp.texture = src.texture;
            sp.anchor.copyFrom(src.anchor); sp.scale.copyFrom(src.scale);
            // (Head first, then tail, then the indicators, right and left: one at each end of it.)
            sp.alpha = (k === 0 ? noseHid : k === 1 ? tailHid : noseHid && tailHid) ? 0 : litNow![k] * LAMPS_OVER;
          });
          o.c.visible = true;
        } else if (d.over) d.over.c.visible = false;
        front = baseCorners(car, pose.heading);
        if (d.flash) {
          const b = beaconsOf(car.id), on = flashing(m);
          const tick = Math.floor(town.t * FLASHES * 2 + m.id) % 2;
          d.flash.forEach((sp, k) => {
            sp.alpha = on && b && tick === k ? 1 : 0;
            if (!b || !on) return;
            // The bar's end, on the roof, turned with the vehicle.
            const hh = pose.heading, ch = Math.cos(hh), sh = Math.sin(hh);
            const y = (k ? 1 : -1) * b.w * 0.8;
            // (Leant with the vehicle: along it and up, turned by its slope.)
            const th = pitchAngle(pose.lean), bl = b.l * Math.cos(th) - b.z * Math.sin(th), bz = b.l * Math.sin(th) + b.z * Math.cos(th);
            const u = (bl * ch - y * sh) * TILES_PER_M, v = (bl * sh + y * ch) * TILES_PER_M;
            sp.position.set((u - v) * HW * scale, (u + v) * HH * scale - bz * HALF_STEPS_PER_M * HEIGHT_UNIT * scale);
            sp.scale.set(scale * 0.5);
          });
        }
      } else if (fig && d.baked) {
        // FROM THE PEOPLE SHEET: the frame for their heading and step, or their hammer's swing.
        const pose = bike ? "ride" : walkerPose(m);
        // Stood, swaying slowly from foot to foot.
        const phase = pose === "stand" ? town.t * 0.9 + m.id : m.phase;
        d.key = posePerson(d.parts, people!, figId!, pose, m.heading, phase, scale, heightOf(whoOf(m)), d.key);
        d.c.position.set(x, y);
        front = bike ? baseCorners(BIKE_BASE, m.heading) : PERSON_BASE;
      } else {
      const { key } = lookOf(m);
      const look = looks.get(key) ?? bake(m, scale);
      if (d.key !== key) {
        d.key = key;
        look.frames.forEach((f, k) => { const sp = d!.parts[k]; sp.texture = f.tex; sp.anchor.set(f.ax, f.ay); });
      }
      d.c.position.set(x, y);
      front = look.front;
      }
      // SAT ON A BENCH: in front of one that faces the camera, behind the back of one that faces away. @see street-props
      file(d, m.x, m.y, front, m.sit ? 0.06 * Math.sign(Math.cos(m.heading) + Math.sin(m.heading)) : 0);
      // A DOG on its lead, and the lead from the hand to its collar.
      if (m.dog && people && fig && d.baked) walkDog(m, x, y, d, scale);
    }
    for (const [id, d] of drawn) {
      if (live.has(id)) continue;
      d.c.destroy({ children: true });
      d.over?.c.destroy({ children: true });
      drawn.delete(id);
    }
    order(scale);
  };

  return {
    draw,
    destroy: () => {
      gone = true;
      for (const d of drawn.values()) d.c.destroy({ children: true });
      drawn.clear();
      looks.clear();
      atlas.destroy();
      glow?.destroy(true);
    },
  };
}

/** How far to either side of their place a walker is drawn at most, map units at scale 1. */
const PERSON_REACH = 8;

type Filed = { c: Container; z: number; reach: number };

/** A mover's place in the tile plane, its outline's points from there, how much nearer than its middle it sorts, and its bands. */
export type Foot = { x: number; y: number; pts: readonly { u: number; v: number }[]; dz: number; band: number; at?: number; tuck?: boolean };
/**
 * HOW FAR INTO THE SCREEN an outline reaches along one column of it (`x - y` fixed): the middle of where the column
 * crosses it, in `x + y`. Null if it does not.
 */
function depthAt(f: Foot, col: number): number | null {
  let lo = Infinity, hi = -Infinity;
  const P = f.pts;
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const ax = f.x + P[i].u, ay = f.y + P[i].v, bx = f.x + P[j].u, by = f.y + P[j].v, a = ax - ay, b = bx - by;
    if ((a - col) * (b - col) > 0) continue;
    if (Math.abs(a - b) < 1e-9) { lo = Math.min(lo, ax + ay, bx + by); hi = Math.max(hi, ax + ay, bx + by); continue; }
    const t = (col - a) / (b - a), d = ax + ay + t * (bx + by - ax - ay);
    lo = Math.min(lo, d); hi = Math.max(hi, d);
  }
  return lo <= hi ? (lo + hi) / 2 : null;
}
/** The columns of the screen an outline covers, in `x - y`. */
function columns(f: Foot): [number, number] {
  let a = Infinity, b = -Infinity;
  for (const p of f.pts) { const c = f.x + p.u - (f.y + p.v); a = Math.min(a, c); b = Math.max(b, c); }
  return [a, b];
}
/**
 * WHETHER ONE STANDS IN FRONT OF ANOTHER, as the camera sees them: their outlines across the same column of the screen,
 * and the one nearer along it. Null if they share no column, or stand too far apart for one to be drawn over the other.
 */
export function inFront(a: Foot, b: Foot): boolean | null {
  const [a0, a1] = columns(a), [b0, b1] = columns(b), c0 = Math.max(a0, b0), c1 = Math.min(a1, b1);
  if (c1 - c0 < 0.01) return null;
  const col = (c0 + c1) / 2, da = depthAt(a, col), db = depthAt(b, col);
  if (da === null || db === null || Math.abs(da - db) > 1.5 || Math.abs(da - db) < 1e-6) return null;
  return da + a.dz > db + b.dz;
}
/**
 * WHICH BAND EACH IS DRAWN IN, `at`, and whether under its buildings, `tuck`. Two whose outlines share a column of the
 * screen are drawn as they stand, the nearer over: one whose own front is a band short of the other's is raised to that
 * band — under its buildings, with the other, where one of them stands in front of it. And one a building of its own
 * band stands in front of — a car passing behind the corner of one across the road — is drawn under that band's
 * buildings too. `standsAt`: a building is on a tile.
 */
export function place(feet: readonly Foot[], standsAt?: (x: number, y: number) => boolean): void {
  for (const f of feet) { f.at = f.band; f.tuck = false; }
  const grid = new Map<number, Foot[]>();
  for (const f of feet) {
    const k = Math.floor(f.x) * 4096 + Math.floor(f.y), l = grid.get(k);
    if (l) l.push(f); else grid.set(k, [f]);
  }
  const near = (f: Foot, each: (o: Foot) => boolean | void) => {
    const cx = Math.floor(f.x), cy = Math.floor(f.y);
    for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) for (const o of grid.get(i * 4096 + j) ?? []) if (o !== f && each(o) === true) return true;
    return false;
  };
  // (Raised, each to the band of one it is in front of, till none is behind: a few times over at most. The one it is
  // raised to meet must not stand on a building, if it is to be drawn under them.)
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const fa of feet) near(fa, (fb) => {
      if (fb.at! <= fa.at! || inFront(fa, fb) !== true) return;
      const v = raise(fa, fb.at!, standsAt);
      if (v === "no" || (v === "tuck" && !mayTuck(fb, fb.at!, standsAt))) return;
      fa.at = fb.at; fa.tuck = v === "tuck"; moved = true;
    });
    if (!moved) break;
  }
  for (const f of feet) if (!f.tuck && f.at === f.band && behindOwn(f, standsAt) && mayTuck(f, f.band, standsAt)) f.tuck = true;
  // (Any one a tucked one is in front of, in its band, tucked too, to be drawn before it; where that one may not be,
  // the tucked one goes back to its own band.)
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const p of feet) {
      if (!p.tuck) continue;
      moved = near(p, (q) => {
        if (q.tuck || q.at !== p.at || inFront(p, q) !== true) return;
        if (mayTuck(q, q.at!, standsAt) && raise(q, q.at!, standsAt) !== "no") q.tuck = true;
        else { p.tuck = false; p.at = p.band; }
        return true;
      }) || moved;
    }
    if (!moved) break;
  }
}
/**
 * WHETHER ONE MAY BE DRAWN IN A LATER BAND THAN ITS OWN, `to`: freely, where nothing stands just in front of it in the
 * bands it is drawn past; under that band's buildings, where only one of that band does; not at all, where one of a
 * band between does. (One in its own band or before it is drawn over already, raised or not.)
 */
function raise(f: Foot, to: number, standsAt?: (x: number, y: number) => boolean): "free" | "tuck" | "no" {
  if (!standsAt) return "free";
  let tuck = false;
  for (const p of f.pts) {
    const cx = Math.round(f.x + p.u), cy = Math.round(f.y + p.v);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
      const k = cx + dx + cy + dy;
      if (k <= f.band || k > to || !standsAt(cx + dx, cy + dy)) continue;
      if (k < to) return "no";
      tuck = true;
    }
  }
  return tuck ? "tuck" : "free";
}
/** A tile's outline, from its middle. */
const TILE = [{ u: 0.5, v: 0.5 }, { u: 0.5, v: -0.5 }, { u: -0.5, v: -0.5 }, { u: -0.5, v: 0.5 }] as const;
/** Whether a building of its own band stands in front of one, across a column of the screen, on a tile it is not on. */
function behindOwn(f: Foot, standsAt?: (x: number, y: number) => boolean): boolean {
  if (!standsAt) return false;
  const cx = Math.round(f.x), cy = Math.round(f.y);
  for (let j = cy - 2; j <= cy + 2; j++) {
    const i = f.band - j;
    if (Math.abs(i - cx) > 2 || !standsAt(i, j)) continue;
    let on = false;
    for (const p of f.pts) if (Math.round(f.x + p.u) === i && Math.round(f.y + p.v) === j) on = true;
    if (!on && inFront(f, { x: i, y: j, pts: TILE, dz: 0, band: f.band }) === false) return true;
  }
  return false;
}
/** Whether one may be drawn under band `b`'s buildings: it stands on none of them. */
function mayTuck(f: Foot, b: number, standsAt?: (x: number, y: number) => boolean): boolean {
  if (!standsAt) return true;
  for (const p of f.pts) {
    const cx = Math.round(f.x + p.u), cy = Math.round(f.y + p.v);
    if (cx + cy === b && standsAt(cx, cy)) return false;
  }
  return true;
}

/**
 * A BAND'S MOVERS IN THE ORDER THEY ARE DRAWN: by their middles, but each drawn after any it stands in front of (and
 * that before it) — a pair at a time, where they share a column. Their depths, `z`, nudged to keep that order.
 */
export function stack(l: { z: number; foot?: Foot }[], band: number): void {
  for (const d of l) d.z = d.foot!.x + d.foot!.y - band + d.foot!.dz;
  if (l.length < 2) return;
  l.sort((a, b) => a.z - b.z);
  const n = l.length, next = l.map(() => [] as number[]), need = new Array<number>(n).fill(0);
  let any = false;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const f = inFront(l[i].foot!, l[j].foot!);
    if (f === null) continue;
    // (The farther drawn first: i, unless i is the nearer.)
    const [p, q] = f ? [j, i] : [i, j];
    next[p].push(q); need[q]++;
    if (f) any = true;
  }
  if (!any) return;
  // Kahn's: the farthest-in first, of those with nothing left to wait for; in a knot, by the middles.
  const out: typeof l = [], done = new Array<boolean>(n).fill(false);
  while (out.length < n) {
    let k = -1;
    for (let i = 0; i < n; i++) if (!done[i] && need[i] === 0) { k = i; break; }
    if (k < 0) for (let i = 0; i < n; i++) if (!done[i]) { k = i; break; }
    done[k] = true; out.push(l[k]);
    for (const q of next[k]) need[q]--;
  }
  let z = -Infinity;
  for (const d of out) { d.z = Math.max(d.z, z + 1e-4); z = d.z; }
}

/**
 * Whether a band's movers must be sorted again: one of them sorted the wrong side of another, or of something
 * standing in the band, that it is near enough across the screen to be drawn over. Two a street apart may be drawn
 * in either order — and each sort is the band's draw list made again, so a busy street's was, every frame.
 */
export function misordered(movers: readonly Filed[], children: readonly Container[], scale: number, sorted = false): boolean {
  const mine = new Set<Container>();
  for (const d of movers) mine.add(d.c);
  // (`sorted`: the children lie in the order of their depths, as a layer's do once it has been sorted. Then only
  // those between where a mover is sorted and where it now is are looked at — none, most frames — and not every
  // sprite of the band for every mover in it: a third of a millisecond a frame, in a town.)
  if (sorted) {
    for (const d of movers) {
      const lo = Math.min(d.z, d.c.zIndex), hi = Math.max(d.z, d.c.zIndex);
      let a = 0, b = children.length;
      while (a < b) { const m = (a + b) >> 1; if (children[m].zIndex < lo) a = m + 1; else b = m; }
      for (let k = a; k < children.length; k++) {
        const o = children[k];
        if (o.zIndex > hi) break;
        if (o.zIndex === d.z || mine.has(o)) continue;
        if (!(o instanceof Sprite) || Math.abs(o.x - d.c.x) < (d.reach + 2 * HW) * scale) return true;
      }
    }
  } else for (const o of children) {
    if (mine.has(o)) continue;
    // (A sprite's place is where it is drawn; anything else may be drawn anywhere.)
    const placed = o instanceof Sprite;
    for (const d of movers) {
      if (d.z !== o.zIndex && (d.z - o.zIndex) * (d.c.zIndex - o.zIndex) <= 0 && (!placed || Math.abs(o.x - d.c.x) < (d.reach + 2 * HW) * scale)) return true;
    }
  }
  for (let i = 0; i < movers.length; i++) {
    const a = movers[i];
    for (let j = i + 1; j < movers.length; j++) {
      const b = movers[j];
      if (a.z !== b.z && (a.z - b.z) * (a.c.zIndex - b.c.zIndex) <= 0 && Math.abs(a.c.x - b.c.x) < (a.reach + b.reach) * scale) return true;
    }
  }
  return false;
}

/**
 * Whether moving a child's depth to `z` would carry it past one of its
 * siblings: only then is its band's order — and so its draw list — changed.
 * Set every frame, every mover's band was sorted and rebuilt every frame.
 */
export function crosses(c: Container, z: number): boolean {
  const from = c.zIndex, lo = Math.min(from, z), hi = Math.max(from, z);
  if (lo === hi) return false;
  for (const o of c.parent?.children ?? []) {
    if (o !== c && o.zIndex >= lo && o.zIndex <= hi) return true;
  }
  return false;
}

/** Draw one; answers the band it belongs in. Exported for a harness to draw one still. */
export function drawMover(g: Graphics, m: Mover, s: number, bandsN: number): number {
  let band = -Infinity;
  for (const p of drawMoverFront(g, m, s)) band = Math.max(band, Math.round(p.u) + Math.round(p.v));
  return Math.max(0, Math.min(bandsN - 1, band));
}

/** Draw one; answers the points along its base that decide its band, in tiles. */
export function drawMoverFront(
  g: Pen, m: Mover, s: number, paint: Paint = asIs, outfit: { skin: number; legs: number; hair: number } = outfitOf(m),
): { u: number; v: number }[] {
  const ch = Math.cos(m.heading), sh = Math.sin(m.heading);
  // The body is highest mid-stride, over a straight leg, and lowest between.
  const bob = m.kind === "person" && !atWork(m) ? Math.abs(Math.cos(m.phase)) * 0.05 : 0;
  /** `l` along the heading and `w` across it, tiles, `up` half steps over the road. */
  const at = (l: number, w: number, up: number) => {
    const u = m.x + l * ch - w * sh;
    const v = m.y + l * sh + w * ch;
    const tilt = (m.pitch ?? 0) * l;
    return { u, v, px: (u - v) * HW * s, py: (u + v) * HH * s - (m.z + up + bob + tilt) * HEIGHT_UNIT * s };
  };
  /**
   * An outline stood up from `z0` to `z1`: the sides that face the camera,
   * then the top. The outline is wound so its outward normal is (dv, −du).
   */
  const prism = (outline: readonly (readonly [number, number])[], z0: number, z1: number, colour: number, top = colour, part: Part = "body") => {
    const lo = outline.map(([l, w]) => at(l, w, z0));
    const hi = outline.map(([l, w]) => at(l, w, z1));
    const n = outline.length;
    for (let k = 0; k < n; k++) {
      const a = hi[k], b = hi[(k + 1) % n];
      const nu = b.v - a.v, nv = -(b.u - a.u);
      if (nu + nv <= 0) continue;
      g.poly([a.px, a.py, b.px, b.py, lo[(k + 1) % n].px, lo[(k + 1) % n].py, lo[k].px, lo[k].py]);
      // (The side toward +v the lit one, as the sun stands. @see world/light)
      g.fill(paint(part, nv > nu ? colour : shade(colour, 0.72)));
    }
    g.poly(hi.flatMap((p) => [p.px, p.py]));
    g.fill(paint(part, top));
    return hi;
  };
  const box = (l: number, w: number) => [[l, w], [-l, w], [-l, -w], [l, -w]] as const;
  /** A box from `l0` forward to `l1` back, `w` either side. */
  const box2 = (l0: number, l1: number, w: number) => [[l0, w], [l1, w], [l1, -w], [l0, -w]] as const;

  g.clear();
  let front: { u: number; v: number }[];
  if (m.kind === "truck") {
    // A LORRY of materials: a cab, and a flatbed behind it stacked with a
    // pallet of something. @see stepWorks
    //
    // IN DEPTH ORDER, the cab and the cargo as two pieces, the further first.
    // Drawn cab-then-cargo always, a lorry turned toward the camera had its
    // load painted over its cab — right only while it was driving away.
    const front0 = TRUCK_L / 2, cabBack = TRUCK_L * 0.18;
    // THE CAB: a solid lower body, and over it a cabin of glass sides with a
    // painted roof — as the car's is. A windscreen drawn as a box of its own
    // inside the cab put its dark top through the cab's roof, a hole in it.
    // THE MACHINE'S LORRY, with Autonomous Freight: white, no glass in its
    // cab — nobody drives it — a violet light bar across the roof, and its
    // load in the AI's dark crates. @see AI_TRUCK_COLOUR
    const ai = m.colour === AI_TRUCK_COLOUR;
    const drawCab = () => {
      prism([[front0, TRUCK_W / 2], [cabBack, TRUCK_W / 2], [cabBack, -TRUCK_W / 2], [front0, -TRUCK_W / 2]],
        0.04, TRUCK_CAB * 0.55, m.colour);
      prism([[front0 - 0.02, TRUCK_W * 0.46], [cabBack, TRUCK_W * 0.46], [cabBack, -TRUCK_W * 0.46], [front0 - 0.02, -TRUCK_W * 0.46]],
        TRUCK_CAB * 0.55, TRUCK_CAB, ai ? shade(m.colour, 0.94) : GLASS, shade(m.colour, 0.92));
      if (ai) prism(box2(cabBack + 0.1, cabBack + 0.02, TRUCK_W * 0.4), TRUCK_CAB, TRUCK_CAB + 0.05, aiLight());
    };
    const drawCargo = () => {
      prism(box2(cabBack - 0.02, -TRUCK_L / 2, TRUCK_W / 2), 0.04, 0.32, BED);
      prism(box2(cabBack - 0.06, -TRUCK_L / 2 + 0.05, TRUCK_W * 0.4), 0.32, 0.72, ai ? AI_LOAD : LOAD, ai ? AI_LOAD_TOP : LOAD_TOP);
    };
    // Nearer the camera is further along u + v; the cab is ahead along the heading.
    const cabNearer = ch + sh > 0;
    if (cabNearer) { drawCargo(); drawCab(); } else { drawCab(); drawCargo(); }
    // ITS BAND from the whole lorry, not the cab: driving away, its tail is
    // the nearest part, and filed by the cab the ground in front painted over it.
    front = [front0, -TRUCK_L / 2].flatMap((l) => [at(l, TRUCK_W / 2, 0), at(l, -TRUCK_W / 2, 0)]);
  } else if (m.kind === "bus") {
    // THE INTERNS' BUS: a long yellow box, a band of windows down its sides
    // under a pale roof, and a dark stripe along the skirt.
    const body = prism(box(BUS_L / 2, BUS_W / 2), 0.04, BUS_SKIRT * 0.3, BUS_STRIPE);
    prism(box(BUS_L / 2, BUS_W / 2), BUS_SKIRT * 0.3, BUS_SKIRT, m.colour);
    prism(box(BUS_L / 2 - 0.01, BUS_W / 2 - 0.004), BUS_SKIRT, BUS_ROOF - 0.08, GLASS);
    prism(box(BUS_L / 2, BUS_W / 2), BUS_ROOF - 0.08, BUS_ROOF, m.colour, 0xf4efe2);
    front = body;
  } else if (m.kind === "limo") {
    // THE 10X DEV'S LIMOUSINE: long, low and black, a stretched cabin of dark
    // glass, and a line of chrome along its waist.
    const body = prism(box(LIMO_L / 2, LIMO_W / 2), 0.04, BODY * 0.9, m.colour);
    prism(box(LIMO_L / 2 - 0.005, LIMO_W / 2 + 0.002), BODY * 0.9 - 0.04, BODY * 0.9, CHROME, m.colour);
    prism([[LIMO_L * 0.2, LIMO_W * 0.42], [-LIMO_L * 0.38, LIMO_W * 0.42], [-LIMO_L * 0.38, -LIMO_W * 0.42], [LIMO_L * 0.2, -LIMO_W * 0.42]],
      BODY * 0.9, CABIN * 0.88, 0x1d2630, shade(m.colour, 1.4));
    front = body;
  } else if (m.kind === "car") {
    const body = prism(box(CAR_L / 2, CAR_W / 2), 0.04, BODY, m.colour);
    // The cabin, set back from the bonnet, glass on its sides.
    prism([[CAR_L * 0.12, CAR_W * 0.42], [-CAR_L * 0.32, CAR_W * 0.42], [-CAR_L * 0.32, -CAR_W * 0.42], [CAR_L * 0.12, -CAR_W * 0.42]],
      BODY, CABIN, GLASS, shade(m.colour, 0.9));
    front = body;
  } else {
    front = drawPerson(g, m, s, at, prism, paint, outfit);
  }
  return front.map((p) => ({ u: p.u, v: p.v }));
}

type At = (l: number, w: number, up: number) => { u: number; v: number; px: number; py: number };
type Prism = (
  outline: readonly (readonly [number, number])[], z0: number, z1: number, colour: number, top?: number, part?: Part,
) => { u: number; v: number; px: number; py: number }[];

/** The parts a person is drawn in, each its own colour: a vehicle is all `body`. @see Paint */
export type Part = "body" | "legs" | "shirt" | "skin" | "hair";
/**
 * How a part is filled: as it is, or — baking a person part by part for the
 * atlas — the one part in white, keeping its shading, and the rest not at all,
 * so a tint puts the colour back. @see createTownLayer
 */
export type Paint = (part: Part, colour: number) => { color: number; alpha?: number };
const asIs: Paint = (_part, color) => ({ color });

/** A person's skin, trousers and hair — a hard hat, at work — the same each frame. */
export function outfitOf(m: Mover): { skin: number; legs: number; hair: number } {
  return {
    skin: skinOf(whoOf(m)), legs: legsOf(whoOf(m)),
    // A BUILDER wears a hard hat, so a crew can be told from a crowd. @see stepWorks
    hair: m.job && m.job.role !== "moving-in" ? HARD_HAT : hairOf(whoOf(m)),
  };
}

/**
 * A person mid-stride. Their phase runs π a step: the legs swing opposite
 * ways through `SWING` either side of down, the one coming through bent at the
 * knee, and each arm swings against the leg on its side.
 */
function drawPerson(g: Pen, m: Mover, s: number, at: At, prism: Prism, paint: Paint, outfit: { skin: number; legs: number; hair: number }) {
  const { skin, legs, hair } = outfit;
  const ch = Math.cos(m.heading), sh = Math.sin(m.heading);
  // Which side is nearer the camera, which looks down the +u +v diagonal.
  const nearSide = -sh + ch >= 0 ? 1 : -1;
  const px = (n: number) => Math.max(1, n * Math.hypot(HW, HH) * s);

  /** A limb from a joint: `angle` forward of straight down, in the person's own plane. */
  const swing = (from: { l: number; up: number }, len: number, angle: number) => ({
    l: from.l + Math.sin(angle) * len * HALF_STEP_IN_TILES,
    up: from.up - Math.cos(angle) * len,
  });
  /** A limb through its joints, `w` tiles to the side of the body's middle. */
  const limb = (w: number, pts: { l: number; up: number }[], part: Part, colour: number, width: number) => {
    g.moveTo(...xy(at(pts[0].l, w, pts[0].up)));
    for (const p of pts.slice(1)) g.lineTo(...xy(at(p.l, w, p.up)));
    g.stroke({ ...paint(part, colour), width: px(width), cap: "round", join: "round" });
  };
  const xy = (p: { px: number; py: number }): [number, number] => [p.px, p.py];

  const working = atWork(m);
  const parts = (side: number) => {
    // AT WORK: feet planted, and a hammer arm — the near one — beating.
    if (working) {
      const hip = { l: 0, up: HIP };
      const foot = { l: side * 0.004, up: 0 };
      const knee = { l: 0.01, up: HIP / 2 };
      const shoulder = { l: 0, up: SHOULDER - 0.04 };
      const beat = side === nearSide ? 1.2 + 0.9 * Math.sin(m.phase) : 0.5;
      const elbow = swing(shoulder, ARM / 2, beat);
      const hand = swing(elbow, ARM / 2, beat + 0.6);
      return { leg: [hip, knee, foot], arm: [shoulder, elbow, hand] };
    }
    const p = m.phase + (side > 0 ? 0 : Math.PI);
    const thigh = SWING * Math.sin(p);
    // The knee bends as the leg comes forward through the stride.
    const bend = KNEE * Math.max(0, Math.cos(p));
    const hip = { l: 0, up: HIP };
    const knee = swing(hip, LEG / 2, thigh);
    const foot = swing(knee, LEG / 2, thigh - bend);
    const arm = -0.8 * thigh;
    const shoulder = { l: 0, up: SHOULDER - 0.04 };
    const elbow = swing(shoulder, ARM / 2, arm);
    const hand = swing(elbow, ARM / 2, arm + 0.35);
    return { leg: [hip, knee, foot], arm: [shoulder, elbow, hand] };
  };
  const dim = (c: number) => shade(c, 0.78);

  // THE FAR SIDE first, darker, then the body, then the near side over it.
  const far = parts(-nearSide), near = parts(nearSide);
  limb(-nearSide * HIP_W, far.leg, "legs", dim(legs), 0.026);
  limb(-nearSide * SHOULDER_W, far.arm, "shirt", dim(m.colour), 0.02);
  // HANDS, each at the end of its arm: the far one under the body, the near one over it.
  const hand = (side: number, arm: { l: number; up: number }[], c: number) => {
    const h = at(arm[2].l, side * SHOULDER_W, arm[2].up);
    g.circle(h.px, h.py, px(0.012));
    g.fill(paint("skin", c));
  };
  hand(-nearSide, far.arm, dim(skin));
  const torso = prism(
    [[0.022, SHOULDER_W], [-0.022, SHOULDER_W], [-0.022, -SHOULDER_W], [0.022, -SHOULDER_W]],
    HIP - 0.04, SHOULDER, m.colour, m.colour, "shirt",
  );
  limb(nearSide * HIP_W, near.leg, "legs", legs, 0.026);
  limb(nearSide * SHOULDER_W, near.arm, "shirt", m.colour, 0.02);
  hand(nearSide, near.arm, skin);
  // THE HEAD, and hair over the top of it — centred on the head on screen: a
  // cap set back along the heading slides sideways in this view, off the head.
  const head = at(0, 0, HEAD), r = px(0.034);
  g.circle(head.px, head.py, r);
  g.fill(paint("skin", skin));
  const top = head.py - r * 0.2;
  g.moveTo(head.px - r, top).arc(head.px, top, r, Math.PI, 0).closePath();
  g.fill(paint("hair", hair));
  return torso;
}
