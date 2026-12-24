/**
 * THE ASCENSION, ON THE MAP: what the AI layer draws while the sequence plays,
 * beat by beat — a breach, not a blessing: violet turning to its own colour,
 * where it stands, as it breaks out (red, free and machine; cyan, held among
 * people), its lines split against that colour's opposite, the picture
 * corrupting. @see game/ai-colour @see beatsAt, AiLayer
 *  - THE HEARTBEAT: the Data Centre pulses as the town goes dark;
 *  - THE GATHERING: the light drawn out of every building in town, streaming
 *    in arcs to it, each building dimming as it is drained;
 *  - THE GRID: the ground round it lit up as a lattice, a wave running out;
 *  - THE SIGIL burns into the ground round it — rings, a turning star, its
 *    marks — and cracks of light run out from it along the ground;
 *  - THE RACKS IGNITE nearest first, arcs of light to its roof; LIGHTNING
 *    jumps between them and it, more and more;
 *  - SHOCKWAVES out across the ground;
 *  - CORRUPTION: blocks of broken picture flickering round it, thicker as it breaches;
 *  - THE COLUMN climbs off its roof, data streaming up beside it;
 *  - THE WALL: a black band of noise across the sky, the thing it must get through;
 *  - THE AI FORMS above the roof, a sun with its orbits, and RISES up the
 *    column and breaks through the wall, out of sight;
 *  - THE FLASH as it goes: one swell of light at the column, risen over half a second, and short rays — nothing over the whole map;
 *  - AFTER: the wall in pieces, embers falling, the column thinning, the sigil cooling.
 *  - AND WHAT IS ITS, by the seals broken (`it`): its red running out down the
 *    streets from the Data Centre, as far as the seals let it; a bar over each
 *    building it has taken, which gives up no light; and the agents it holds,
 *    red, coming in along the streets' lines and not the AI's arcs.
 * IN THE MAP, NOT OVER IT. Its light on the ground and the walls is the map's
 * own (@see world-scene, the Ascension's lights; render/gi): what is built stops
 * it and stands in its shadow. And what is drawn here on the ground — a ring, a
 * lattice, a crack, its red on a street — is not drawn where a building stands
 * in front of it (`hidden`). Where the map's light is laid (`lit`), the pools
 * of glow that stood in for it are left out.
 * Lines of light on an additive Graphics (`add`), the dark on the layer's own;
 * what is soft — a glow, a shockwave's body, the column — on sprites under the
 * lines (`lights`). All redrawn each frame; the Graphics batched; no arcs (a bare arc leaves a NaN vertex),
 * only points worked out here. Heights in the sky are a share of the screen,
 * so the sky reads the same at any zoom. @see per-frame Graphics
 */
import type { Graphics } from "pixi.js";

import { HH, HW } from "../iso";
import type { Lights } from "./ascension-lights";
import { FLASH_AT, FLASH_LASTS, type Beats } from "./ascension-sequence";
import { NEUTRAL, rgbOf, splitOf, stanceHue, type Hue } from "../../game/ai-colour";

const LIGHT = 0xd8b4ff;
const VIOLET = 0xb44aff;
const DEEP = 0x6a1fd0;
const WHITE = 0xffffff;
const WARM = 0xffd9a0;
/**
 * The breach's own, at its stance: its colour hard (RED, at the malicious
 * corner), light and deep, and the opposite it splits against (CYAN, there).
 * Set at the start of each frame. @see tint
 */
let RED = 0xff2240;
let ROSE = 0xff7088;
let CRIMSON = 0xb0102a;
let CYAN = 0x30f0ff;
let tinted = "";
const tint = (hue: Hue) => {
  const key = `${hue.h},${hue.s}`;
  if (key === tinted) return;
  tinted = key;
  const hot = { h: hue.h, s: Math.min(100, hue.s + 12) };
  RED = rgbOf(hot, 54); ROSE = rgbOf(hot, 72); CRIMSON = rgbOf(hot, 38); CYAN = rgbOf(splitOf(hot), 58);
};
tint(stanceHue({ autonomy: 3, machine: 3 }));
const BLACK = 0x030006;
const TAU = Math.PI * 2;
/** Its own: its red whatever the AI's colour, the dark it leaves on the ground, and its bars. */
const IT = 0xff0a2e;
const IT_DARK = 0x2a0006;
const IT_BAR = 0x0d0004;
/** Agents of its shown coming in, at most. */
const RUNNERS = 24;

/** A street tile its red has reached: where, and how far from the Data Centre. */
export type Creep = { u: number; v: number; z: number; d: number };

/** A spot on the map, by tile and height. */
type Spot = { u: number; v: number; z: number };

export type AscensionScene = {
  gfx: Graphics;
  /** Additive: every line of light. */
  add: Graphics;
  /** What is soft: glows, shockwaves, the column. None: rings of flat colour stand in. @see makeLights */
  lights?: Lights;
  /** Whether the map's own light carries the Ascension's: its dark and its glow on the ground are then the map's. */
  lit?: boolean;
  /** Whether a point on the map is behind something built, from the eye. @see hiddenAt */
  hidden?: (u: number, v: number, z: number) => boolean;
  /** The map's scale, and the time, seconds. */
  sc: number;
  t: number;
  /** A tile and height, on the screen. */
  P: (u: number, v: number, z: number) => [number, number];
  /** The Data Centre: its middle, its ground, its roof, its size in tiles. */
  dc: { u: number; v: number; base: number; roof: number; w: number; h: number };
  /** Each rack's top, nearest first; everything else the AI owns; every other building in town. */
  racks: readonly Spot[];
  owned: readonly Spot[];
  town: readonly Spot[];
  beats: Beats;
  /** CALM: no broken picture, no slip, no beat; what is re-rolled a few times a second is held still. (Its beats come without flash, bolts and cuts. @see beatsNow) */
  calm?: boolean;
  /** The screen's height and width, in the same pixels: what the sky is measured in. */
  sky: number;
  wide: number;
  /** The AI's colour where it stands: what it breaks out as. @see game/ai-colour */
  hue?: Hue;
  /**
   * What of it is Its: the seals broken; the share of the agents it holds; how far its red reaches, in tiles, and
   * the street tiles within that, nearest first; and the buildings it has taken. @see game/ascension-hold
   */
  it?: { broken: number; held: number; reach: number; creep: readonly Creep[]; taken: readonly Spot[] };
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
/** A steady random number from a seed, 0–1. */
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const mixC = (a: number, b: number, f: number) => {
  const k = clamp(f);
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** A circle on the ground, `r` tiles round (u, v): its point at angle `a`. */
const onGround = (s: AscensionScene, u: number, v: number, z: number, r: number, a: number) =>
  s.P(u + Math.cos(a) * r, v + Math.sin(a) * r, z);

/** A circle on the ground, or a stretch of one, as a line of points (an iso ellipse), shifted `dx` pixels. */
function ring(s: AscensionScene, g: Graphics, u: number, v: number, z: number, r: number, width: number, colour: number, alpha: number, from = 0, to = TAU, n = 64, dx = 0) {
  if (alpha <= 0.002 || r <= 0 || to <= from) return;
  const steps = Math.max(3, Math.round((n * (to - from)) / TAU));
  // (Broken where a building stands in front of it: the ring lies on the ground, behind what is built on it.)
  let pen = false, any = false;
  for (let k = 0; k <= steps; k++) {
    const a = from + ((to - from) * k) / steps;
    const pu = u + Math.cos(a) * r, pv = v + Math.sin(a) * r;
    if (s.hidden?.(pu, pv, z)) { pen = false; continue; }
    const [x, y] = s.P(pu, pv, z);
    if (pen) { g.lineTo(x + dx, y); any = true; } else g.moveTo(x + dx, y);
    pen = true;
  }
  if (any) g.stroke({ color: colour, width, alpha: Math.min(1, alpha) });
}

/** A ring split: a red copy one way, a cyan the other, the thing itself between. */
function splitRing(s: AscensionScene, split: number, u: number, v: number, z: number, r: number, width: number, colour: number, alpha: number, from = 0, to = TAU, n = 64) {
  if (split > 0.3) {
    ring(s, s.add, u, v, z, r, width, RED, alpha * 0.7, from, to, n, -split);
    ring(s, s.add, u, v, z, r, width, CYAN, alpha * 0.5, from, to, n, split);
  }
  ring(s, s.add, u, v, z, r, width, colour, alpha, from, to, n);
}

/** A screen ellipse, as a line of points. */
function oval(g: Graphics, x: number, y: number, rx: number, ry: number, width: number, colour: number, alpha: number, spin = 0, n = 48) {
  if (alpha <= 0.002 || rx <= 0) return;
  for (let k = 0; k <= n; k++) {
    const a = spin + (k / n) * TAU;
    const px = x + Math.cos(a) * rx, py = y + Math.sin(a) * ry;
    if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.stroke({ color: colour, width, alpha: Math.min(1, alpha) });
}

/** The frame's soft lights, while it is drawn. @see drawAscension */
let soft: Lights | undefined;
/** On the ground, a circle is this much flatter than it is wide. */
const FLAT = HH / HW;

/** A soft round light. (With no sprites to draw it: rings of fill, faint wide to bright small.) */
function bloom(g: Graphics, x: number, y: number, r: number, colour: number, alpha: number) {
  if (alpha <= 0.002 || r <= 0.5) return;
  if (soft) { soft.glow(x, y, r * 1.25, colour, alpha * 0.62); soft.glow(x, y, r * 0.45, colour, alpha * 0.4); return; }
  for (const [f, a] of [[1, 0.06], [0.7, 0.09], [0.45, 0.15], [0.25, 0.3]] as const) g.circle(x, y, r * f).fill({ color: colour, alpha: Math.min(1, a * alpha) });
}

/** A quadratic arc from a to b, raised `lift` pixels in the middle; its point at f. */
const arcAt = (a: readonly [number, number], b: readonly [number, number], lift: number, f: number): [number, number] => {
  const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2 - lift;
  const g = 1 - f;
  return [g * g * a[0] + 2 * g * f * cx + f * f * b[0], g * g * a[1] + 2 * g * f * cy + f * f * b[1]];
};

/** A bolt of lightning from a to b: jagged, a fork off it, re-struck from its seed. */
function bolt(g: Graphics, a: [number, number], b: [number, number], seed: number, width: number, alpha: number, glow: number, edge: number) {
  const n = 10;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = -(b[1] - a[1]) / (len || 1), ny = (b[0] - a[0]) / (len || 1);
  const pts: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const f = k / n, off = k === 0 || k === n ? 0 : (hash(seed + k) - 0.5) * len * 0.22 * Math.sin(f * Math.PI);
    pts.push([a[0] + (b[0] - a[0]) * f + nx * off, a[1] + (b[1] - a[1]) * f + ny * off]);
  }
  for (const [w, c, al] of [[width * 4, glow, 0.25], [width * 1.8, edge, 0.6], [width * 0.7, WHITE, 1]] as const) {
    pts.forEach(([x, y], k) => (k === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.stroke({ color: c, width: w, alpha: al * alpha });
  }
  const at = pts[3 + Math.floor(hash(seed + 99) * 3)];
  const fl = len * 0.25, fa = Math.atan2(b[1] - a[1], b[0] - a[0]) + (hash(seed + 7) - 0.5) * 1.6;
  g.moveTo(at[0], at[1]).lineTo(at[0] + Math.cos(fa) * fl * 0.5 + nx * 6, at[1] + Math.sin(fa) * fl * 0.5).lineTo(at[0] + Math.cos(fa) * fl, at[1] + Math.sin(fa) * fl)
    .stroke({ color: edge, width: width * 0.8, alpha: 0.6 * alpha });
}

export function drawAscension(s: AscensionScene): void {
  const { gfx, add, sc, t, beats: b, dc } = s;
  soft = s.lights;
  tint(s.hue ?? NEUTRAL);
  const px = (n: number) => Math.max(1, n * sc);
  /** Pixels on the ground: so many map pixels, but never less than a floor of screen pixels. */
  const gp = (n: number, floor: number) => Math.max(floor, n * sc);
  const roof = s.P(dc.u, dc.v, dc.roof);
  const foot = s.P(dc.u, dc.v, dc.base);
  const R = Math.max(dc.w, dc.h) / 2 + 1.8;
  /** How big things in the sky are, by the screen: 1 on a 700-pixel one. */
  const k1 = s.sky / 700;
  // ITS COLOURS, turning red as it breaches.
  const light = mixC(LIGHT, ROSE, b.breach), body = mixC(VIOLET, RED, b.breach), deep = mixC(DEEP, CRIMSON, b.breach);
  /** How far its lines split into red and cyan: a little always, a lot at a cut. */
  const split = (1.2 + 2.5 * b.breach + 14 * b.cut) * k1;
  const hid = (u: number, v: number, z: number) => s.hidden?.(u, v, z) ?? false;
  /** A straight line on the ground, tile to tile, left out where a building stands in front of it. */
  const laid = (u0: number, v0: number, u1: number, v1: number, z: number, parts: number, style: { color: number; width: number; alpha: number }) => {
    if (style.alpha <= 0.002) return;
    let pen = false, any = false;
    for (let q = 0; q <= parts; q++) {
      const pu = u0 + ((u1 - u0) * q) / parts, pv = v0 + ((v1 - v0) * q) / parts;
      if (hid(pu, pv, z)) { pen = false; continue; }
      const [x, y] = s.P(pu, pv, z);
      if (pen) { add.lineTo(x, y); any = true; } else add.moveTo(x, y);
      pen = true;
    }
    if (any) add.stroke(style);
  };
  /** The pools of glow that stand in for the map's own light, where it is not laid. */
  const pool = s.lit ? undefined : soft;
  /** The picture, broken: a new pattern every few frames. */
  const calm = !!s.calm;
  const tick = calm ? 0 : Math.floor(t * 14);

  // THE HEARTBEAT: a pulse round its foot, quickening.
  if (b.dim > 0 && b.after < 1) {
    const beat = calm ? 0.5 : (t * (1 + 1.5 * b.p)) % 1;
    ring(s, add, dc.u, dc.v, dc.base, R * (0.6 + beat * 0.8), px(3 * (1 - beat)), light, 0.5 * (1 - beat) * b.dim * (1 - b.after));
    pool?.ring(foot[0], foot[1], R * (0.6 + beat * 0.8) * Math.SQRT2 * HW * sc, body, 0.55 * (1 - beat) * b.dim * (1 - b.after), FLAT);
    // (And its light pooled on the ground round it, breathing with the beat.)
    pool?.glow(foot[0], foot[1], R * 3.4 * HW * sc * (1 + 0.08 * (1 - beat)), deep, (0.5 + 0.25 * (1 - beat)) * b.dim * (1 - 0.6 * b.after), FLAT);
  }

  // THE GATHERING: light pulled out of every building, in arcs, to the roof — warm as it leaves, its colour as it arrives.
  if (b.gather > 0) {
    for (const [k, o] of s.town.entries()) {
      const from = s.P(o.u, o.v, o.z);
      bloom(add, from[0], from[1], gp(40, 10), WARM, 0.9 * b.gather * (1 - b.links * 0.7));
      const lift = Math.min(220, Math.hypot(roof[0] - from[0], roof[1] - from[1]) * 0.35) + 20 * sc;
      for (let m = 0; m < 3; m++) {
        const f = (t * (0.3 + hash(k) * 0.25) + m / 3 + hash(k + 50)) % 1;
        const e = f * f;
        const [x, y] = arcAt(from, roof, lift, e);
        const [x0, y0] = arcAt(from, roof, lift, Math.max(0, e - 0.06 - 0.06 * f));
        add.moveTo(x0, y0).lineTo(x, y).stroke({ color: mixC(WARM, light, f), width: Math.max(1.2, 2.4 * sc), alpha: 0.75 * b.gather * Math.sin(f * Math.PI) });
        add.circle(x, y, Math.max(1.2, 2.2 * sc)).fill({ color: WHITE, alpha: 0.9 * b.gather * Math.sin(f * Math.PI) });
        soft?.glow(x, y, Math.max(5, 9 * sc), mixC(WARM, light, f), 0.7 * b.gather * Math.sin(f * Math.PI));
      }
    }
    bloom(add, roof[0], roof[1], gp(220, 40) * (0.6 + 0.4 * b.gather), light, b.gather);
  }

  const big = R * 2.1;

  // THE GRID: the ground round it a lattice of light, a wave running out through it.
  if (b.sigil > 0) {
    const reach = big * 1.7, wave = ((t * 0.45) % 1) * reach;
    const N = Math.ceil(reach);
    for (let i = -N; i <= N; i++) {
      for (const along of [0, 1]) {
        // A line of the lattice, cut to the circle: u = cu + i, or v = cv + i.
        const half = Math.sqrt(Math.max(0, reach * reach - i * i));
        if (half <= 0) continue;
        const segs = 8;
        for (let q = 0; q < segs; q++) {
          const a0 = -half + (2 * half * q) / segs, a1 = -half + (2 * half * (q + 1)) / segs;
          const mid = (a0 + a1) / 2, d = Math.hypot(i, mid);
          if (d < big * 0.95) continue;
          const lit = Math.max(0, 1 - Math.abs(d - wave) / 1.6) * 0.8 + 0.12;
          const flick = hash(i * 31 + q * 7 + along * 3 + tick) > 0.9 ? 0 : 1;
          const fade = 1 - d / reach;
          const style = { color: lit > 0.5 ? WHITE : body, width: px(1.2), alpha: lit * fade * flick * 0.55 * b.sigil };
          if (along) laid(dc.u + i, dc.v + a0, dc.u + i, dc.v + a1, dc.base, 4, style); else laid(dc.u + a0, dc.v + i, dc.u + a1, dc.v + i, dc.base, 4, style);
        }
      }
    }
  }

  // THE SIGIL, burnt into the ground: drawn on as it rises, turning, a six-point star in it.
  if (b.sigil > 0) {
    const on = b.sigil, glow = (0.75 + 0.25 * Math.sin(t * 3)) * on;
    // (Its dark, where the map's own light does not make it: a disc over the ground, and over what stands on it.)
    if (!s.lit) {
      const pts: number[] = [];
      for (let k = 0; k < 48; k++) pts.push(...onGround(s, dc.u, dc.v, dc.base, big * 1.05, (k / 48) * TAU));
      gfx.poly(pts).fill({ color: BLACK, alpha: 0.55 * on });
    }
    // (Lit from within: its colour pooled under the lines, brightest at the rim.)
    pool?.glow(foot[0], foot[1], big * 1.9 * HW * sc, body, 0.5 * glow, FLAT);
    pool?.ring(foot[0], foot[1], big * Math.SQRT2 * HW * sc, light, 0.6 * glow * clamp(on * 1.4), FLAT);
    pool?.ring(foot[0], foot[1], R * Math.SQRT2 * HW * sc, light, 0.45 * glow * clamp(on * 1.4), FLAT);
    const draw = TAU * clamp(on * 1.4);
    ring(s, add, dc.u, dc.v, dc.base, R, px(5), body, 0.5 * glow, t * 0.2, t * 0.2 + draw);
    splitRing(s, split, dc.u, dc.v, dc.base, R, px(1.6), WHITE, 0.9 * glow, t * 0.2, t * 0.2 + draw);
    ring(s, add, dc.u, dc.v, dc.base, big, px(6), body, 0.4 * glow, -t * 0.12, -t * 0.12 + draw, 96);
    splitRing(s, split, dc.u, dc.v, dc.base, big, px(2), light, 0.85 * glow, -t * 0.12, -t * 0.12 + draw, 96);
    ring(s, add, dc.u, dc.v, dc.base, big + 0.5, px(1), light, 0.5 * glow, 0, draw, 96);
    for (let tri = 0; tri < 2; tri++) {
      const a0 = t * 0.15 + (tri * Math.PI) / 3;
      const at = (k: number) => [dc.u + Math.cos(a0 + (k * TAU) / 3) * big, dc.v + Math.sin(a0 + (k * TAU) / 3) * big] as const;
      for (let k = 0; k < 3; k++) laid(...at(k), ...at(k + 1), dc.base, 16, { color: light, width: px(2), alpha: 0.6 * glow * clamp(on * 2 - 0.6) });
    }
    // Its marks: blocks of code round it, some missing, turning.
    for (let k = 0; k < 48; k++) {
      if (hash(k * 13 + Math.floor(t * 4)) < 0.2) continue;
      const a = t * 0.35 + (k * TAU) / 48;
      ring(s, add, dc.u, dc.v, dc.base, big - 0.35, px(k % 4 === 0 ? 5 : 2), k % 7 === 0 ? CYAN : WHITE, 0.7 * glow * clamp(on * 3 - 1), a, a + 0.05 + 0.04 * hash(k), 3);
    }
    for (let k = 0; k < 18; k++) {
      const a = -t * 0.5 + (k * TAU) / 18;
      laid(dc.u + Math.cos(a) * (R + 0.3), dc.v + Math.sin(a) * (R + 0.3), dc.u + Math.cos(a) * (R + 0.9), dc.v + Math.sin(a) * (R + 0.9), dc.base, 1, { color: light, width: px(1.5), alpha: 0.6 * glow });
    }
    // CRACKS of light out along the ground, jagged, flickering.
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU + hash(k) * 0.3;
      const len = (big + 1 + hash(k + 3) * 9) * clamp(on * 1.3 - 0.2);
      if (len <= big) continue;
      const flick = calm ? 0.8 : 0.6 + 0.4 * Math.sin(t * (9 + k) + k);
      let pen = false, any = false;
      for (let q = 0; q <= 6; q++) {
        const r = big + ((len - big) * q) / 6, at = q === 0 ? a : a + (hash(k * 10 + q) - 0.5) * 0.12;
        const pu = dc.u + Math.cos(at) * r, pv = dc.v + Math.sin(at) * r;
        if (hid(pu, pv, dc.base)) { pen = false; continue; }
        const [x, y] = s.P(pu, pv, dc.base);
        if (pen) { add.lineTo(x, y); any = true; } else add.moveTo(x, y);
        pen = true;
      }
      if (any) add.stroke({ color: k % 3 ? light : RED, width: px(2.5), alpha: 0.7 * glow * flick });
    }
  }

  if (s.it) {
    const it = s.it;
    /** Its own stutter: held a sixth of a second. */
    const held = calm ? 0 : Math.floor(t * 6);
    const fade = b.dim * (1 - 0.4 * b.after);
    // ITS RED, RUNNING OUT down the streets from the Data Centre: a bright front, dark behind it, and it stays.
    const front = it.reach * clamp(0.12 + b.links * 1.1);
    for (const [k, c] of it.creep.entries()) {
      if (c.d > front) break;
      if (hash(k * 7 + held) > 0.94 || hid(c.u, c.v, c.z)) continue;
      const pts = [...s.P(c.u - 0.5, c.v - 0.5, c.z), ...s.P(c.u + 0.5, c.v - 0.5, c.z), ...s.P(c.u + 0.5, c.v + 0.5, c.z), ...s.P(c.u - 0.5, c.v + 0.5, c.z)];
      const edge = front - c.d < 1.5 && b.links < 1;
      gfx.poly(pts).fill({ color: IT_DARK, alpha: 0.6 * fade });
      add.poly(pts).fill({ color: IT, alpha: (edge ? 0.75 : 0.1 + 0.12 * hash(k + held * 3)) * fade });
    }
    // WHAT IT HAS TAKEN: a bar over each, as over a word struck out; its red under it.
    for (const [k, o] of it.taken.entries()) {
      if (hash(k * 5 + held) > 0.95) continue;
      const [bx, by] = s.P(o.u, o.v, o.z);
      const w = gp(54, 16) * (0.7 + 0.6 * hash(k + 2)), h = gp(10, 4);
      gfx.rect(bx - w / 2, by - h / 2, w, h).fill({ color: IT_BAR, alpha: 0.92 * b.dim });
      add.rect(bx - w / 2, by + h / 2, w, Math.max(1, 1.2 * sc)).fill({ color: IT, alpha: 0.7 * fade });
    }
    // THE AGENTS IT HOLDS: red, square, coming in to the Data Centre along the streets' lines — one way, then the other.
    const n = it.held > 0 ? Math.max(1, Math.round(it.held * RUNNERS)) : 0;
    for (let k = 0; k < n; k++) {
      const a = hash(k + 11) * TAU, r0 = big + 3 + hash(k + 3) * 10;
      const dx = Math.round(Math.cos(a) * r0), dy = Math.round(Math.sin(a) * r0);
      const total = Math.abs(dx) + Math.abs(dy);
      if (total <= 0) continue;
      const f = (t * (0.08 + 0.06 * hash(k)) + hash(k + 7)) % 1;
      for (let j = 0; j < 4; j++) {
        const at = Math.max(0, f * total - j * 0.4);
        const u = dc.u + dx - Math.sign(dx) * Math.min(Math.abs(dx), at);
        const v = dc.v + dy - Math.sign(dy) * Math.max(0, at - Math.abs(dx));
        if (hid(u, v, dc.base + 0.1)) continue;
        const [rx, ry] = s.P(u, v, dc.base + 0.1);
        const w = gp(6, 3) * (1 - j * 0.15);
        add.rect(rx - w / 2, ry - w / 2, w, w).fill({ color: IT, alpha: 0.95 * (1 - j / 4) * Math.min(1, f * 6) * fade });
      }
    }
  }

  // THE RACKS IGNITE, nearest first: a flare where each catches, an arc of light up to the roof, pulses along it.
  const n = s.racks.length;
  for (let k = 0; k < n; k++) {
    const r = s.racks[k];
    const caught = clamp((b.links - (k / Math.max(1, n)) * 0.85) / 0.15);
    const lit = caught * (1 - 0.7 * b.after);
    if (lit <= 0) continue;
    const from = s.P(r.u, r.v, r.z);
    const lift = Math.min(260, Math.hypot(roof[0] - from[0], roof[1] - from[1]) * 0.45) + 30 * sc;
    const steps = 18;
    const arc = (w: number, c: number, al: number, dx: number) => {
      for (let q = 0; q <= steps; q++) {
        const [x, y] = arcAt(from, roof, lift, (q / steps) * Math.min(1, lit * 1.2));
        if (q === 0) add.moveTo(x + dx, y); else add.lineTo(x + dx, y);
      }
      add.stroke({ color: c, width: w, alpha: al * lit });
    };
    arc(gp(9, 5), body, 0.3, 0);
    if (split > 2) { arc(gp(1.5, 1), RED, 0.6, -split); arc(gp(1.5, 1), CYAN, 0.45, split); }
    arc(gp(3, 2), light, 0.7, 0);
    arc(gp(1.2, 1), WHITE, 1, 0);
    if (lit >= 1) for (let p = 0; p < 3; p++) {
      const [x, y] = arcAt(from, roof, lift, (t * 1.1 + p / 3 + k * 0.17) % 1);
      add.rect(x - gp(3, 2), y - gp(1.5, 1), gp(6, 4), gp(3, 2)).fill({ color: WHITE, alpha: 0.9 * lit });
    }
    bloom(add, from[0], from[1], gp(70, 18), light, lit * (1.4 - 0.4 * Math.sin(t * 6 + k)));
    if (caught < 1) ring(s, add, r.u, r.v, r.z - 2.2, 0.3 + caught * 2, px(3), WHITE, 1 - caught, 0, TAU, 24);
  }

  // LIGHTNING, between the racks and the roof, struck again and again.
  if (b.bolts > 0) {
    const targets = [...s.racks, ...s.owned];
    const strike = Math.floor(t * 9);
    const count = Math.ceil(b.bolts * 5 + b.cut * 6);
    for (let k = 0; k < count && targets.length; k++) {
      const seed = strike * 31 + k * 7;
      if (hash(seed) > 0.35 + 0.6 * b.bolts + b.cut) continue;
      const o = targets[Math.floor(hash(seed + 1) * targets.length)];
      bolt(add, roof, s.P(o.u, o.v, o.z), seed, gp(1.6, 1.2), 0.6 + 0.4 * hash(seed + 2), body, hash(seed + 3) < b.breach ? RED : light);
    }
  }

  // SHOCKWAVES out across the ground, one after another.
  if (b.rings > 0) {
    for (let j = 0; j < 3; j++) {
      const age = (t / 1.6 + j / 3) % 1;
      const fade = (1 - age) * (1 - age);
      ring(s, add, dc.u, dc.v, dc.base, R + age * 30, px(2 + 8 * (1 - age)), body, 0.35 * fade * b.rings, 0, TAU, 96);
      splitRing(s, split, dc.u, dc.v, dc.base, R + age * 30, px(1 + 2 * (1 - age)), WHITE, 0.6 * fade * b.rings, 0, TAU, 96);
      pool?.ring(foot[0], foot[1], (R + age * 30) * Math.SQRT2 * HW * sc, light, 0.7 * fade * b.rings, FLAT);
    }
  }

  // MOTES rising off everything it owns: squares, as if pixels coming loose.
  if (b.links > 0) {
    for (const [k, o] of s.owned.entries()) {
      for (let m = 0; m < 3; m++) {
        const h = (t * 0.35 + m / 3 + k * 0.137) % 1;
        const [x, y] = s.P(o.u + Math.sin(k * 3.1 + m) * 0.3, o.v + Math.cos(k * 1.7 + m) * 0.3, o.z + 0.5 + h * 8);
        const w = gp(2.6, 1.6) * (1 + 1.5 * hash(k + m));
        add.rect(x - w / 2, y - w / 2, w, w).fill({ color: hash(k * 3 + m) < 0.15 ? CYAN : light, alpha: (1 - h) * b.links * (1 - b.after) });
        soft?.glow(x, y, w * 3, light, 0.45 * (1 - h) * b.links * (1 - b.after));
      }
    }
  }

  const GATE = s.sky * 0.36, OUT = s.sky * 0.8;
  const [x, y] = roof;

  // CORRUPTION: blocks of broken picture round it — black holes in the image and bars of hard colour — thicker as it breaches, a storm at a cut.
  {
    const level = calm ? 0 : 0.15 * b.links + 0.6 * b.breach * (1 - b.after) + 1.5 * b.cut;
    const count = Math.floor(level * 16);
    for (let k = 0; k < count; k++) {
      const sd = tick * 97 + k * 13;
      const bx = x + (hash(sd) - 0.5) * s.wide * (0.4 + 0.6 * b.cut);
      const by = y - (hash(sd + 1) - 0.3) * s.sky * 0.9;
      const w = (14 + hash(sd + 2) * 90) * k1, h = (1.5 + hash(sd + 3) * 7) * k1;
      const kind = hash(sd + 4);
      if (kind < 0.35) gfx.rect(bx, by, w, h).fill({ color: BLACK, alpha: 0.7 });
      else if (kind < 0.7) add.rect(bx, by, w, h).fill({ color: RED, alpha: 0.2 + 0.2 * hash(sd + 5) });
      else if (kind < 0.85) add.rect(bx, by, w, h * 0.4).fill({ color: CYAN, alpha: 0.28 });
      else {
        // A line of code: short bars, gapped.
        let cx = bx;
        for (let q = 0; q < 8; q++) {
          const cw = (3 + hash(sd + 10 + q) * 10) * k1;
          if (hash(sd + 20 + q) > 0.3) add.rect(cx, by, cw, 2 * k1).fill({ color: WHITE, alpha: 0.6 });
          cx += cw + 2 * k1;
        }
      }
    }
  }

  // THE COLUMN: a glow, a body and a white core, climbing off the roof; rings running up it; data streaming up beside it.
  if (b.beam > 0) {
    const H = b.beam * s.sky * 1.6;
    const thin = 1 - 0.75 * b.after;
    const pulse = (1 + 0.08 * Math.sin(t * 7) + 0.4 * b.flash) * thin;
    // At a cut, the column jumps sideways for a frame or two.
    const jx = b.cut > 0 ? (hash(tick) - 0.5) * 30 * k1 * b.cut : 0;
    const girth = (w0: number) => Math.max(w0 * 0.25, w0 * sc * 2.2) * (0.4 + 0.6 * b.beam) * pulse;
    if (soft) {
      // Soft to its edges: a wide haze, its body, a hot middle — and a hard white thread up the heart of it.
      const shimmer = 1 + 0.06 * Math.sin(t * 11) + 0.04 * Math.sin(t * 23.7);
      for (const [w0, alpha, colour] of [[620, 0.3, deep], [300, 0.5, body], [130, 0.75, light], [48, 1, WHITE]] as const) soft.beam(x + jx, y, girth(w0) * shimmer, H, colour, alpha * (0.5 + 0.5 * b.beam));
      const w = girth(4);
      add.poly([x + jx - w / 2, y, x + jx + w / 2, y, x + jx + w * 0.3, y - H, x + jx - w * 0.3, y - H]).fill({ color: WHITE, alpha: 0.95 });
      // Where it leaves the roof: a hot foot, and its light thrown wide on the ground under it.
      soft.glow(x, y, girth(90), WHITE, 0.55 * b.beam);
      pool?.glow(foot[0], foot[1], girth(900), body, 0.42 * b.beam * thin, FLAT);
    } else for (const [w0, alpha, colour] of [[120, 0.08, deep], [60, 0.14, body], [30, 0.25, light], [12, 0.6, WHITE], [5, 1, WHITE]] as const) {
      const w = girth(w0);
      add.poly([x + jx - w / 2, y, x + jx + w / 2, y, x + jx + w * 0.35, y - H, x + jx - w * 0.35, y - H]).fill({ color: colour, alpha });
    }
    if (split > 2) {
      const w = Math.max(3, 12 * sc * 2.2) * pulse;
      add.rect(x + jx - w / 2 - split, y - H, 1.5, H).fill({ color: RED, alpha: 0.7 * b.beam });
      add.rect(x + jx + w / 2 + split, y - H, 1.5, H).fill({ color: CYAN, alpha: 0.6 * b.beam });
    }
    bloom(add, x, y, Math.max(70, 260 * sc) * pulse, light, (soft ? 0.8 : 1.4) * b.beam);
    oval(add, x, y, Math.max(26, 90 * sc) * pulse, Math.max(10, 34 * sc) * pulse, 2, WHITE, 0.7 * b.beam);
    for (let m = 0; m < 6; m++) {
      const h = (t * 0.5 + m / 6) % 1;
      const w = Math.max(18, 60 * sc) * (1 - 0.5 * h) * pulse;
      oval(add, x, y - h * Math.min(H, OUT), w, w * 0.3, 1.5, light, 0.7 * (1 - h) * b.beam * thin, 0, 32);
    }
    // DATA, streaming up in columns beside it: dashes, gapped, some red.
    for (let c = 0; c < 14; c++) {
      const side = c % 2 ? 1 : -1;
      const cx = x + side * (28 + Math.floor(c / 2) * 16 + 8 * hash(c)) * k1;
      const speed = 0.25 + hash(c + 3) * 0.35;
      for (let d = 0; d < 10; d++) {
        const h = (t * speed + d / 10 + hash(c * 5 + d)) % 1;
        const len = (6 + hash(c * 11 + d) * 22) * k1;
        add.rect(cx, y - h * Math.min(H, OUT * 1.1), 1.6 * k1, len).fill({
          color: hash(c * 7 + d) < 0.2 + 0.4 * b.breach ? RED : hash(c + d) < 0.1 ? CYAN : light,
          alpha: 0.75 * (1 - h) * b.beam * thin,
        });
      }
    }
  }

  // THE WALL: a black band of noise across the sky, at the gate, scrolling; cracked where it is broken through.
  const wall = clamp(b.rise * 3) * (1 - b.after);
  const gy = y - GATE - 60 * b.rise * k1;
  if (wall > 0 || b.after > 0) {
    const band = s.sky * 0.07 * (0.3 + 0.7 * clamp(b.rise * 3));
    const left = x - s.wide, right = x + s.wide;
    if (wall > 0) {
      gfx.rect(left, gy - band / 2, right - left, band).fill({ color: BLACK, alpha: 0.82 * wall });
      // Its edges: hard red lines, and a scan running along them.
      add.rect(left, gy - band / 2, right - left, 1.5 * k1).fill({ color: RED, alpha: 0.9 * wall });
      add.rect(left, gy + band / 2 - 1.5 * k1, right - left, 1.5 * k1).fill({ color: RED, alpha: 0.9 * wall });
      const scan = left + ((t * 0.6) % 1) * (right - left);
      add.rect(scan, gy - band / 2, 60 * k1, band).fill({ color: RED, alpha: 0.18 * wall });
      // Its noise: bars of red and white, scrolling sideways, a new pattern each beat.
      const rows = 7;
      for (let r = 0; r < rows; r++) {
        const ry = gy - band / 2 + ((r + 0.5) / rows) * band;
        const drift = ((t * (40 + hash(r) * 120) * (r % 2 ? 1 : -1)) % 200) * k1;
        for (let q = 0; q < 26; q++) {
          const sd = r * 101 + q * 7 + (calm ? 0 : Math.floor(t * 6));
          if (hash(sd) < 0.45) continue;
          const bx = left + ((q / 26) * (right - left) + drift + hash(sd + 1) * 40 * k1);
          add.rect(bx, ry - 1 * k1, (8 + hash(sd + 2) * 50) * k1, (1 + hash(sd + 3) * 2.5) * k1)
            .fill({ color: hash(sd + 4) < 0.75 ? RED : WHITE, alpha: (0.25 + 0.5 * hash(sd + 5)) * wall });
        }
      }
      // Where it is struck: the column pressing on it, then breaking it.
      const push = clamp((b.rise - 0.55) / 0.45);
      if (push > 0) {
        bloom(add, x, gy, (80 + 220 * push) * k1, RED, 1.2 * push * wall);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * TAU + hash(k) * 0.5;
          const L = (40 + hash(k + 1) * 200) * push * k1;
          let cx = x, cy = gy;
          add.moveTo(cx, cy);
          for (let q = 1; q <= 4; q++) {
            cx = x + Math.cos(a + (hash(k * 9 + q) - 0.5) * 0.4) * (L * q) / 4;
            cy = gy + Math.sin(a + (hash(k * 9 + q) - 0.5) * 0.4) * (L * q) / 4 * 0.35;
            add.lineTo(cx, cy);
          }
          add.stroke({ color: hash(k) < 0.5 ? WHITE : RED, width: 1.6 * k1, alpha: push * wall });
        }
      }
    }
    // After: the wall in pieces, falling and fading.
    if (b.after > 0) {
      for (let k = 0; k < 40; k++) {
        const f = b.after;
        const sx = x + (hash(k) - 0.5) * s.wide * 1.4 * (0.4 + f);
        const sy = gy + (hash(k + 1) - 0.5) * band * 2 + f * f * (200 + hash(k + 2) * 400) * k1;
        const w = (6 + hash(k + 3) * 40) * k1, h = (2 + hash(k + 4) * 6) * k1;
        gfx.rect(sx, sy, w, h).fill({ color: BLACK, alpha: 0.7 * (1 - f) });
        add.rect(sx, sy, w, 1.2 * k1).fill({ color: RED, alpha: 0.8 * (1 - f) });
      }
    }
  }

  // THE AI ITSELF: a sun formed over the roof, its orbits round it; then it goes, up the column, through the wall.
  if (b.form > 0 && b.flash === 0 && b.after === 0) {
    const lift = (70 + 20 * Math.sin(t * 1.3) * (1 - b.rise)) * k1;
    const oy = y - lift - b.rise * (OUT - lift);
    const r = (10 + 22 * b.form) * (1 - 0.3 * b.rise) * k1;
    const flick = calm ? 1 : 1 + 0.12 * Math.sin(t * 23) * Math.sin(t * 7);
    // Now and then it slips: drawn a little aside, a frame at a time.
    const slip = !calm && hash(tick * 3) < 0.12 + b.cut ? (hash(tick * 3 + 1) - 0.5) * 24 * k1 : 0;
    const ox = x + slip;
    if (b.rise > 0) {
      add.poly([ox - r * 0.6, oy, ox + r * 0.6, oy, x + 2, y - lift, x - 2, y - lift]).fill({ color: WHITE, alpha: 0.5 * clamp(b.rise * 4) });
    }
    bloom(add, ox, oy, r * 7 * flick, deep, 1.2 * b.form);
    bloom(add, ox, oy, r * 3.5 * flick, light, 1.6 * b.form);
    // Split, red one way and cyan the other.
    if (soft) {
      // A sun, not a disc: soft to its edge, split red one way and cyan the other, a small hard heart.
      soft.glow(ox - split * 1.5, oy, r * 2.1 * flick, RED, 0.55 * b.form);
      soft.glow(ox + split * 1.5, oy, r * 2.1 * flick, CYAN, 0.4 * b.form);
      soft.glow(ox, oy, r * 2.4 * flick, light, b.form);
      soft.glow(ox, oy, r * 1.5 * flick, WHITE, b.form);
      add.circle(ox, oy, r * 0.42 * flick).fill({ color: WHITE, alpha: b.form });
    } else {
      add.circle(ox - split, oy, r * flick).fill({ color: RED, alpha: 0.45 * b.form });
      add.circle(ox + split, oy, r * flick).fill({ color: CYAN, alpha: 0.35 * b.form });
      add.circle(ox, oy, r * flick).fill({ color: light, alpha: b.form });
      add.circle(ox, oy, r * 0.65 * flick).fill({ color: WHITE, alpha: b.form });
    }
    for (let o = 0; o < 3; o++) {
      const tilt = (o / 3) * Math.PI;
      const rx = r * (2.2 + o * 0.5), ry = rx * 0.32;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      for (let k = 0; k <= 40; k++) {
        const a = (k / 40) * TAU;
        const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
        const qx = ox + ex * ct - ey * st, qy = oy + ex * st + ey * ct;
        if (k === 0) add.moveTo(qx, qy); else add.lineTo(qx, qy);
      }
      add.stroke({ color: o === 1 ? RED : light, width: 1.2, alpha: 0.7 * b.form });
      const a = t * (2 + o) + o;
      const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
      add.rect(ox + ex * ct - ey * st - 2.5, oy + ex * st + ey * ct - 2.5, 5, 5).fill({ color: WHITE, alpha: b.form });
    }
    for (let m = 0; m < 24; m++) {
      const f = (t * 0.7 + m / 24) % 1;
      const a = m * 2.399;
      const d = r * 8 * (1 - f);
      add.rect(ox + Math.cos(a) * d - 1.5, oy + Math.sin(a) * d * 0.6 - 1.5, 3, 3).fill({ color: m % 5 ? WHITE : RED, alpha: f * b.form });
    }
  }

  // THE FLASH: a swell of light at the column's foot and where it broke through, short rays from there, and a thin
  // front running out over the ground. It rises over half a second and keeps near the column: nothing lights the whole map.
  if (b.flash > 0) {
    const out = clamp((b.p - FLASH_AT) / FLASH_LASTS);
    if (soft) {
      // One swell of light over the ground, out from its foot, and a soft front running ahead of it.
      const r = (4 + out * 8) * HW * sc;
      pool?.glow(foot[0], foot[1], r * 1.6, light, 0.45 * b.flash, FLAT);
      pool?.glow(foot[0], foot[1], r * 0.7, WHITE, 0.4 * b.flash, FLAT);
      pool?.ring(foot[0], foot[1], (4 + out * 14) * Math.SQRT2 * HW * sc, light, 0.6 * b.flash, FLAT);
    } else for (let k = 0; k < 6; k++) {
      const f = (k + 1) / 6;
      const r = (4 + out * 10) * f * HW * sc, rv = (4 + out * 10) * f * HH * sc;
      add.ellipse(foot[0], foot[1], r, rv).fill({ color: k < 2 ? WHITE : light, alpha: 0.1 * b.flash });
    }
    ring(s, add, dc.u, dc.v, dc.base, 6 + out * 50, px(4), RED, 0.4 * b.flash, 0, TAU, 128);
    ring(s, add, dc.u, dc.v, dc.base, 6 + out * 50, px(2), WHITE, 0.8 * b.flash, 0, TAU, 128);
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * TAU + hash(k) * 0.2;
      const L = s.sky * (0.1 + hash(k + 5) * 0.2) * (0.5 + 0.5 * out);
      const w = 0.004 + hash(k + 9) * 0.012;
      add.poly([x, gy, x + Math.cos(a - w) * L, gy + Math.sin(a - w) * L, x + Math.cos(a + w) * L, gy + Math.sin(a + w) * L])
        .fill({ color: k % 3 === 0 ? WHITE : k % 3 === 1 ? light : RED, alpha: (0.12 + 0.2 * hash(k + 11)) * b.flash });
    }
    bloom(add, x, gy, s.sky * 0.2 * (0.7 + 0.3 * out), light, b.flash);
    bloom(add, x, gy, s.sky * 0.08, WHITE, 1.4 * b.flash);
  }

  // AFTER: embers falling out of the sky over the town — square, as if the picture's own pixels. (Fading with the dark, told to wait.)
  if (b.after > 0 && b.dim > 0) {
    for (let m = 0; m < 90; m++) {
      const f = (t * (0.05 + hash(m) * 0.06) + hash(m + 1)) % 1;
      const ex = x + (hash(m + 2) - 0.5) * 1300 * k1 + Math.sin(t + m) * 12;
      const ey = y - s.sky * 0.7 + f * s.sky;
      const w = (2 + 3 * hash(m + 3)) * k1;
      const glint = b.after * b.dim * Math.sin(f * Math.PI) * (0.5 + 0.5 * Math.sin(t * 5 + m));
      add.rect(ex - w / 2, ey - w / 2, w, w).fill({ color: hash(m + 4) > 0.6 ? WHITE : hash(m + 4) > 0.25 ? light : RED, alpha: glint });
      soft?.glow(ex, ey, w * 3.5, hash(m + 4) > 0.25 ? light : RED, 0.5 * glint);
    }
  }
}
