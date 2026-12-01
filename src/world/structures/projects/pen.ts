/**
 * World v2 — the drawing kit a project's building is made with.
 *
 * EVERYTHING IN THE TILE PLANE, nothing in pixels. A pole is a box a few
 * hundredths of a tile across, a window a quad on a face, a brace a strip of
 * a given width in tiles — so the whole site scales with the zoom. The kit it
 * replaces stroked its scaffolds and fences in screen pixels, which read as
 * wire zoomed out and as felt pen zoomed in.
 *
 * LIT FROM THE LEFT, as the town's sprites are. Measured off them: the face
 * looking down and left (the +v face here) is the colour itself, the top a
 * shade lighter, and the face looking down and right (+u) three quarters of
 * it — wall, stone and skirt alike. @see TOP, RIGHT
 *
 * ONE TILE AT A TIME. A building is drawn as a Graphics per tile of its
 * footprint, each filed in that tile's band, so a house beside any part of
 * it stands in front of or behind that part as it should. Everything here is
 * clipped to the tile it is drawing: tops to its square, a +u face only in
 * the tiles along the line it stands on, a +v face likewise. @see makePen
 *
 * LOCAL COORDINATES: `u` across the footprint from 0 to its width, `v` from 0
 * to its depth, `z` in half steps above the ground it stands on. The tile at
 * column `c`, row `r` is `c <= u <= c + 1`, `r <= v <= r + 1`.
 */
import type { Graphics } from "pixi.js";

import { HEIGHT_UNIT, HH, HW } from "../../iso";
import { SHADOW_RUN, SUN_X, SUN_Y, faceGain, sunHome } from "../../light";

/** How much lighter a top is than the face lit from the left. */
export const TOP = 1.06;
/** How dark the face looking down and right is, against the one lit from the left. */
export const RIGHT = 0.76;

/** A shadow on a building's own yard: the ground's blue shade, about as deep. @see light SHADOW_TINT */
const SHADOW_COLOUR = 0x1c2438, SHADOW_ALPHA = 0.3;
/** The convex hull of points, anticlockwise (Andrew's monotone chain). */
function hullOf(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], hi: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
/** A colour scaled channel by channel, `k` above one lightening it. */
export function tone(c: number, k: number): number {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * k)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** A colour moved `t` of the way toward another. */
export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export type Pt = [number, number];

export type Pen = {
  /** Projection of a local point to the Graphics' own space. */
  P: (u: number, v: number, z: number) => Pt;
  /** The tile being drawn: its column in local `u`, its row in `v`. */
  cu0: number;
  cu1: number;
  cv0: number;
  cv1: number;
  /** The view's scale, for anything that has to know it. */
  sc: number;
  /** A polygon in screen space, filled. */
  poly: (pts: Pt[], colour: number, alpha?: number) => void;
  /**
   * A box: its top and the two faces the camera sees, shaded from `colour`
   * (the left face's). `top` overrides the top's colour as given, unshaded.
   */
  box: (
    u0: number, v0: number, u1: number, v1: number, z0: number, z1: number,
    colour: number, o?: { top?: number; noTop?: boolean; alpha?: number; right?: number },
  ) => void;
  /** THE SHADOW a box standing over `u0…v1` to `z1` throws on the level at `z`, from the sun where it stands. */
  shadow: (u0: number, v0: number, u1: number, v1: number, z1: number, z: number, alpha?: number) => void;
  /** A level rectangle at height `z`, unshaded. */
  flat: (u0: number, v0: number, u1: number, v1: number, z: number, colour: number, alpha?: number) => void;
  /** A rectangle on a +v face (the one lit from the left) at `v`, across `a0..a1` in `u`. */
  onV: (v: number, a0: number, a1: number, z0: number, z1: number, colour: number, alpha?: number) => void;
  /** A rectangle on a +u face (the darker) at `u`, across `b0..b1` in `v`. */
  onU: (u: number, b0: number, b1: number, z0: number, z1: number, colour: number, alpha?: number) => void;
  /**
   * A strip `w` tiles wide from one point to another, for braces, cables and
   * anything else not along an axis. Cut to the column like everything else.
   */
  strut: (a: [number, number, number], b: [number, number, number], w: number, colour: number, alpha?: number) => void;
  /** A disc, `r` tiles across, standing in screen space at a point. */
  dot: (u: number, v: number, z: number, r: number, colour: number, alpha?: number) => void;
  /**
   * A PLANE over a rectangle — a pitched roof's slope — its height at each point `z(u, v)` (linear across it), cut
   * to the tile like a flat.
   */
  slope: (u0: number, v0: number, u1: number, v1: number, z: (u: number, v: number) => number, colour: number, alpha?: number) => void;
  /**
   * AN END WALL with a shaped top — a gable — standing on the +u face at `at` (`axis` "u") or the +v face (`axis`
   * "v"): `top` its outline as [across, z] from one end to the other, filled down to `z0`. Shaded as that face.
   */
  gable: (axis: "u" | "v", at: number, top: [number, number][], z0: number, colour: number, alpha?: number) => void;
  /**
   * A ROUND THING STANDING: a cylinder of radius `r` at (u, v) from `z0` to `z1`, shaded round from the light, with
   * a cone `cap` high on it (0 for a flat top). Drawn whole by the tile its middle is in.
   */
  cylinder: (u: number, v: number, r: number, z0: number, z1: number, colour: number, o?: { cap?: number; top?: number }) => void;
};

/** The tile a pen draws, by its column and row in the footprint; null for no clipping at all. */
export type Cell = { c: number; r: number } | null;

/** Snow lying, as a building's tops are whitened by it. @see makePen */
const SNOW = 0xe8edf3;

/**
 * A pen for one TILE of a footprint — column `c`, row `r` — whose local
 * origin is the world point `(ou, ov)` on ground `ground` half steps up, at
 * view scale `sc`. A null cell draws unclipped: for what stands clear above
 * the whole building, a crane's jib, drawn once in front of everything.
 * @see site
 *
 * A TILE AT A TIME, in that tile's own band. It was a column at a time in the
 * band of the column's front tile, and that filed the BACK of a deep building
 * as late as its front — over a house standing beside its back corner, which
 * is in front of that part of it and in an earlier band. Everything drawn in
 * a tile stays inside that tile's strip of the screen, so tiles drawn band by
 * band are drawn back to front.
 *
 * `snow`: how much lies on what it draws, whitening every face turned to the sky.
 * `tint`: every colour drawn passed through it last — the AI's buildings turned to its stance. @see aiTint
 */
export function makePen(g: Graphics, ou: number, ov: number, ground: number, sc: number, cell: Cell, snow = 0, tint?: (c: number) => number): Pen {
  /** A face turned to the sky, under the snow lying (0–1) on it. */
  const up = (c: number) => (snow > 0 ? mix(c, SNOW, snow * 0.85) : c);
  // THE WALLS LIT BY THE SUN where it stands: each face's colour by how it turns to it, against how it was drawn lit
  // from the left. One at home: nothing changes. @see faceGain
  const gv = faceGain(0, 1), gu = faceGain(1, 0), lit = !sunHome();
  const V = (c: number) => (gv === 1 ? c : tone(c, gv)), U = (c: number) => (gu === 1 ? c : tone(c, gu));
  const P = (u: number, v: number, z: number): Pt => [
    (ou + u - (ov + v)) * HW * sc,
    (ou + u + ov + v) * HH * sc - (ground + z) * HEIGHT_UNIT * sc,
  ];
  const BIG = 1e9;
  const cu0 = cell ? cell.c : -BIG, cu1 = cell ? cell.c + 1 : BIG;
  const cv0 = cell ? cell.r : -BIG, cv1 = cell ? cell.r + 1 : BIG;
  const EPS = 1e-6;
  const poly = (pts: Pt[], colour: number, alpha = 1) => {
    g.poly(pts.flat());
    g.fill({ color: tint ? tint(colour) : colour, alpha });
  };
  /** Whether a face standing at `u` (or `v`) is this tile's to draw: the tile it is the far edge of. */
  const ownsU = (u: number) => u > cu0 + EPS && u <= cu1 + EPS;
  const ownsV = (v: number) => v > cv0 + EPS && v <= cv1 + EPS;

  const flat: Pen["flat"] = (u0, v0, u1, v1, z, colour, alpha = 1) => {
    const a = Math.max(u0, cu0), b = Math.min(u1, cu1);
    const c = Math.max(v0, cv0), d = Math.min(v1, cv1);
    if (b <= a + EPS || d <= c + EPS) return;
    poly([P(a, c, z), P(b, c, z), P(b, d, z), P(a, d, z)], up(colour), alpha);
  };
  const onV: Pen["onV"] = (v, a0, a1, z0, z1, colour, alpha = 1) => {
    const a = Math.max(a0, cu0), b = Math.min(a1, cu1);
    if (!ownsV(v) || b <= a + EPS || z1 <= z0) return;
    poly([P(a, v, z1), P(b, v, z1), P(b, v, z0), P(a, v, z0)], V(colour), alpha);
  };
  const onU: Pen["onU"] = (u, b0, b1, z0, z1, colour, alpha = 1) => {
    const c = Math.max(b0, cv0), d = Math.min(b1, cv1);
    if (!ownsU(u) || d <= c + EPS || z1 <= z0) return;
    poly([P(u, c, z1), P(u, d, z1), P(u, d, z0), P(u, c, z0)], U(colour), alpha);
  };
  const box: Pen["box"] = (u0, v0, u1, v1, z0, z1, colour, o = {}) => {
    const a = Math.max(u0, cu0), b = Math.min(u1, cu1);
    const c = Math.max(v0, cv0), d = Math.min(v1, cv1);
    if (b <= a + EPS || d <= c + EPS || z1 <= z0) return;
    const alpha = o.alpha ?? 1;
    // The +u face, then the +v, then the top: the top's edges lie over both.
    if (ownsU(u1)) poly([P(u1, c, z1), P(u1, d, z1), P(u1, d, z0), P(u1, c, z0)], U(o.right ?? tone(colour, RIGHT)), alpha);
    if (ownsV(v1)) poly([P(a, v1, z1), P(b, v1, z1), P(b, v1, z0), P(a, v1, z0)], V(colour), alpha);
    if (!o.noTop) poly([P(a, c, z1), P(b, c, z1), P(b, d, z1), P(a, d, z1)], up(o.top ?? tone(colour, TOP)), alpha);
  };
  /** The part of a segment from `a` to `b`, as a range of its parameter, inside one slab of the tile. */
  const slab = (a: number, b: number, lo: number, hi: number, t: [number, number]): boolean => {
    const d = b - a;
    if (Math.abs(d) < EPS) return a > lo - EPS && a <= hi + EPS;
    const ta = (lo - a) / d, tb = (hi - a) / d;
    t[0] = Math.max(t[0], Math.min(ta, tb));
    t[1] = Math.min(t[1], Math.max(ta, tb));
    return t[1] > t[0] + EPS;
  };
  const strut: Pen["strut"] = (pa, pb, w, colour, alpha = 1) => {
    const t: [number, number] = [0, 1];
    if (!slab(pa[0], pb[0], cu0, cu1, t) || !slab(pa[1], pb[1], cv0, cv1, t)) return;
    const at = (k: number) => P(pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k, pa[2] + (pb[2] - pa[2]) * k);
    const [x0, y0] = at(t[0]), [x1, y1] = at(t[1]);
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-3) return;
    const half = Math.max(0.5, (w * HW * sc) / 2);
    const nx = (-(y1 - y0) / len) * half, ny = ((x1 - x0) / len) * half;
    poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], colour, alpha);
  };
  const dot: Pen["dot"] = (u, v, z, r, colour, alpha = 1) => {
    if (!ownsU(u) || !ownsV(v)) return;
    const [x, y] = P(u, v, z);
    g.circle(x, y, Math.max(0.6, r * HW * sc));
    g.fill({ color: tint ? tint(colour) : colour, alpha });
  };
  const slope: Pen["slope"] = (u0, v0, u1, v1, z, colour, alpha = 1) => {
    const a = Math.max(u0, cu0), b = Math.min(u1, cu1);
    const c = Math.max(v0, cv0), d = Math.min(v1, cv1);
    if (b <= a + EPS || d <= c + EPS) return;
    // (A roof's pitch lit by the way it falls: half as much as a wall would be, the steeper the more.)
    let col = colour;
    if (lit) {
      const du = (z(b, c) + z(b, d) - z(a, c) - z(a, d)) / (2 * (b - a)), dv = (z(a, d) + z(b, d) - z(a, c) - z(b, c)) / (2 * (d - c)), steep = Math.hypot(du, dv);
      if (steep > 0.05) col = tone(colour, 1 + (faceGain(-du, -dv) - 1) * Math.min(1, steep) * 0.5);
    }
    poly([P(a, c, z(a, c)), P(b, c, z(b, c)), P(b, d, z(b, d)), P(a, d, z(a, d))], up(col), alpha);
  };
  const gable: Pen["gable"] = (axis, at, top, z0, colour, alpha = 1) => {
    if (axis === "u" ? !ownsU(at) : !ownsV(at)) return;
    const lo = axis === "u" ? cv0 : cu0, hi = axis === "u" ? cv1 : cu1;
    // The outline cut to the tile's span across the face, then closed down to the foot.
    const cut: [number, number][] = [];
    for (let k = 0; k < top.length; k++) {
      const [b0, z0k] = top[k], inside = b0 >= lo - EPS && b0 <= hi + EPS;
      if (inside) cut.push([b0, z0k]);
      if (k + 1 < top.length) {
        const [b1, z1k] = top[k + 1];
        for (const edge of b0 < b1 ? [lo, hi] : [hi, lo]) {
          if ((b0 - edge) * (b1 - edge) < 0) cut.push([edge, z0k + ((z1k - z0k) * (edge - b0)) / (b1 - b0)]);
        }
      }
    }
    if (cut.length < 2) return;
    const at3 = (b: number, zz: number) => (axis === "u" ? P(at, b, zz) : P(b, at, zz));
    const pts = cut.map(([b, zz]) => at3(b, zz));
    pts.push(at3(cut[cut.length - 1][0], z0), at3(cut[0][0], z0));
    poly(pts, axis === "u" ? U(tone(colour, RIGHT)) : V(colour), alpha);
  };
  const cylinder: Pen["cylinder"] = (u, v, r, z0, z1, colour, o = {}) => {
    if (!ownsU(u) || !ownsV(v)) return;
    // The half the camera sees, from the far left edge round the front to the far right, in strips lit from the left.
    const N = 12, A0 = -Math.PI / 4, A1 = (3 * Math.PI) / 4;
    const shade = (t: number) => tone(colour, 0.8 + 0.24 * ((Math.sin(t) - Math.cos(t)) / Math.SQRT2));
    for (let k = 0; k < N; k++) {
      const t0 = A0 + ((A1 - A0) * k) / N, t1 = A0 + ((A1 - A0) * (k + 1)) / N;
      const a = [u + r * Math.cos(t0), v + r * Math.sin(t0)], b = [u + r * Math.cos(t1), v + r * Math.sin(t1)];
      const tm = (t0 + t1) / 2;
      poly([P(a[0], a[1], z1), P(b[0], b[1], z1), P(b[0], b[1], z0), P(a[0], a[1], z0)], lit ? tone(shade(tm), faceGain(Math.cos(tm), Math.sin(tm))) : shade(tm));
    }
    const cap = o.cap ?? 0, M = 24;
    if (cap <= 0) {
      poly(Array.from({ length: M }, (_, k) => P(u + r * Math.cos((k / M) * Math.PI * 2), v + r * Math.sin((k / M) * Math.PI * 2), z1)), up(o.top ?? tone(colour, TOP)));
      return;
    }
    // A cone: its triangles back to front, each lit by the way it faces.
    const tris = Array.from({ length: M }, (_, k) => (k / M) * Math.PI * 2).sort((p, q) => Math.cos(p) + Math.sin(p) - (Math.cos(q) + Math.sin(q)));
    const top = up(o.top ?? colour);
    for (const t of tris) {
      const t1 = t + (Math.PI * 2) / M;
      const tm = t + Math.PI / M, k = 0.86 + 0.26 * ((Math.sin(tm) - Math.cos(tm)) / Math.SQRT2) * 0.5 + 0.12;
      poly([P(u, v, z1 + cap), P(u + r * Math.cos(t), v + r * Math.sin(t), z1), P(u + r * Math.cos(t1), v + r * Math.sin(t1), z1)], tone(top, lit ? k * (1 + (faceGain(Math.cos(tm), Math.sin(tm)) - 1) * 0.6) : k));
    }
  };
  /** The shape `pts` (u, v) cut to this tile's square: Sutherland–Hodgman, a side at a time. */
  const clipped = (pts: [number, number][]): [number, number][] => {
    let out = pts;
    for (const [axis, edge, keepAbove] of [[0, cu0, true], [0, cu1, false], [1, cv0, true], [1, cv1, false]] as const) {
      const src = out; out = [];
      for (let k = 0; k < src.length; k++) {
        const a = src[k], b = src[(k + 1) % src.length], ina = keepAbove ? a[axis] >= edge : a[axis] <= edge, inb = keepAbove ? b[axis] >= edge : b[axis] <= edge;
        if (ina) out.push(a);
        if (ina !== inb) { const t = (edge - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      if (out.length < 3) return [];
    }
    return out;
  };
  const shadow: Pen["shadow"] = (u0, v0, u1, v1, z1, z, alpha = SHADOW_ALPHA) => {
    if (z1 <= z + EPS) return;
    // THE BOX'S SHADOW on the level at `z`: its foot and its top thrown away from the sun, and the hull of the two.
    const run = (z1 - z) * SHADOW_RUN, du = -SUN_X * run, dv = -SUN_Y * run;
    const pts: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0 + du, v0 + dv], [u1 + du, v0 + dv], [u1 + du, v1 + dv], [u0 + du, v1 + dv]];
    const hull = hullOf(pts), cut = clipped(hull);
    if (cut.length < 3) return;
    poly(cut.map(([u, v]) => P(u, v, z)), SHADOW_COLOUR, alpha);
  };
  return { P, cu0, cu1, cv0, cv1, sc, poly, box, flat, onV, onU, strut, dot, slope, gable, cylinder, shadow };
}
