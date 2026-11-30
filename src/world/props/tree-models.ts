/**
 * THE TREES THROUGH THE YEAR, as models: each kind in leaf as it always was (`TREES`), and under it a skeleton of
 * its own — trunk, limbs and twigs, the habit of the kind — that the other looks are made on: buds breaking at the
 * twigs' ends, a crown thinning as it falls, bare, and snow lying along the branches. A pine keeps its needles and
 * only takes the snow. Baked by `bun run bake:trees`. @see world/calendar TREE_STATES, render/tree-mesh
 */
import type { Mat } from "../agents/cars/models";
import type { Tri, V3 } from "../agents/cars/raster";
import { ball, limb } from "../agents/people/figures";
import { crown, seeded, shadowOf, trunk, TREES, type Prop, type PropShadow } from "./models";
import type { TreeState } from "../calendar";

/** A kind's habit: how its trunk, limbs and twigs go, metres. */
type Habit = {
  seed: number;
  /** Where its limbs leave the trunk, from and to. */
  base: [number, number];
  /** The crown's middle, its reach round and up and down. */
  z: number; rx: number; rz: number;
  /** The trunk's radius at its foot, and how far up its leader goes past the crown's middle (a share of `rz`). */
  r: number; leader: number;
  limbs: number; twigs: number;
  /** How a limb leaves the trunk: 0 level, 1 straight up. */
  rise: number;
  /** How a limb's end hangs, metres down (a birch's). */
  droop?: number;
  trunk: Mat; twig: Mat;
  /** The shadow's reach in leaf. */
  shade: number;
};

const HABIT: Readonly<Record<string, Habit>> = {
  oak: { seed: 111, base: [2.6, 4.2], z: 6, rx: 3.4, rz: 2.3, r: 0.26, leader: 0.5, limbs: 6, twigs: 4, rise: 0.35, trunk: "bark", twig: "bark", shade: 3.4 },
  lime: { seed: 123, base: [2.2, 4.6], z: 5.2, rx: 2.3, rz: 2.6, r: 0.17, leader: 0.85, limbs: 6, twigs: 3, rise: 0.6, trunk: "bark", twig: "bark", shade: 2.4 },
  hornbeam: { seed: 137, base: [1.8, 5.5], z: 4.8, rx: 1.4, rz: 2.9, r: 0.15, leader: 0.9, limbs: 7, twigs: 3, rise: 0.8, trunk: "bark", twig: "bark", shade: 1.6 },
  cherry: { seed: 141, base: [1.5, 2.4], z: 3.6, rx: 2.8, rz: 1.4, r: 0.16, leader: 0.3, limbs: 5, twigs: 4, rise: 0.4, trunk: "bark", twig: "bark", shade: 2.8 },
  willow: { seed: 171, base: [1.8, 2.8], z: 4.4, rx: 3.0, rz: 1.8, r: 0.3, leader: 0.3, limbs: 7, twigs: 4, rise: 0.75, droop: 1.8, trunk: "bark", twig: "bark", shade: 3.0 },
  poplar: { seed: 181, base: [1.4, 8.2], z: 6.8, rx: 1.25, rz: 4.4, r: 0.2, leader: 1.0, limbs: 14, twigs: 3, rise: 0.95, trunk: "bark", twig: "bark", shade: 1.4 },
  apple: { seed: 191, base: [1.2, 1.8], z: 3.0, rx: 2.4, rz: 1.3, r: 0.16, leader: 0.2, limbs: 5, twigs: 4, rise: 0.45, trunk: "bark", twig: "bark", shade: 2.5 },
  hawthorn: { seed: 211, base: [0.5, 1.5], z: 2.0, rx: 1.6, rz: 1.15, r: 0.11, leader: 0.45, limbs: 8, twigs: 4, rise: 0.55, trunk: "bark", twig: "bark", shade: 1.7 },
  shrub: { seed: 201, base: [0.1, 0.5], z: 0.9, rx: 1.0, rz: 0.6, r: 0.06, leader: 0.4, limbs: 7, twigs: 2, rise: 0.75, trunk: "bark", twig: "bark", shade: 1.1 },
  birch: { seed: 153, base: [3.4, 6.4], z: 5.6, rx: 1.5, rz: 2.2, r: 0.12, leader: 1.0, limbs: 7, twigs: 3, rise: 0.55, droop: 0.6, trunk: "birchBark", twig: "bark", shade: 1.8 },
};

type Seg = { a: V3; b: V3; ra: number; rb: number };
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A kind's skeleton: its segments, and the ends of its twigs and limbs, where its leaves come. */
function skeleton(h: Habit): { segs: Seg[]; ends: V3[]; fine: V3[]; mats: Mat[] } {
  const rand = seeded(h.seed), segs: Seg[] = [], ends: V3[] = [], fine: V3[] = [], mats: Mat[] = [];
  const add = (a: V3, b: V3, ra: number, rb: number, mat: Mat) => { segs.push({ a, b, ra, rb }); mats.push(mat); };
  const top = h.z + h.rz * h.leader;
  add([0, 0, 0], [0, 0, 0.35], h.r * 1.7, h.r * 1.2, h.trunk);
  add([0, 0, 0], [0, 0, h.base[0]], h.r * 1.25, h.r, h.trunk);
  add([0, 0, h.base[0]], [0, 0, top], h.r, h.r * 0.3, h.trunk);
  ends.push([0, 0, top]);
  for (let i = 0; i < h.limbs; i++) {
    const a = (i / h.limbs) * Math.PI * 2 + (rand() - 0.5) * 0.9;
    const z0 = h.base[0] + (h.base[1] - h.base[0]) * (i / Math.max(1, h.limbs - 1)) * (0.7 + 0.3 * rand());
    const start: V3 = [0, 0, z0];
    const reach = h.rx * (0.7 + 0.25 * rand());
    const zEnd = Math.min(top - 0.2, z0 + reach * (0.35 + h.rise * 1.1) + (rand() - 0.5) * h.rz * 0.4);
    const end: V3 = [Math.cos(a) * reach, Math.sin(a) * reach, zEnd - (h.droop ?? 0)];
    // A knee a little over the line, so a limb arches out and does not run straight.
    const knee: V3 = [Math.cos(a) * reach * 0.5, Math.sin(a) * reach * 0.5, z0 + (zEnd - z0) * 0.62 + 0.25];
    const rr = h.r * (0.75 - 0.2 * (i / h.limbs));
    add(start, knee, rr, rr * 0.7, h.trunk);
    add(knee, end, rr * 0.7, rr * 0.3, h.twig === h.trunk ? h.trunk : h.twig);
    ends.push(end);
    for (let j = 0; j < h.twigs; j++) {
      const t = 0.35 + 0.6 * rand(), from = t < 0.5 ? lerp(start, knee, t * 2) : lerp(knee, end, (t - 0.5) * 2);
      const b = a + (rand() - 0.5) * 1.6, len = h.rx * (0.3 + 0.3 * rand());
      const to: V3 = [from[0] + Math.cos(b) * len, from[1] + Math.sin(b) * len, from[2] + len * (h.rise * 0.9 + (rand() - 0.4) * 0.6) - (h.droop ?? 0) * 0.5];
      add(from, to, rr * 0.45, rr * 0.14, h.twig);
      ends.push(to);
      // THE FINE TWIGS off it, that make a bare crown a mass and not a few sticks.
      for (let q = 0; q < 3; q++) {
        const f = lerp(from, to, 0.45 + 0.5 * rand()), c = b + (rand() - 0.5) * 2.2, l = len * (0.35 + 0.35 * rand());
        const tip: V3 = [f[0] + Math.cos(c) * l, f[1] + Math.sin(c) * l, f[2] + l * (0.3 + h.rise * 0.6 + (rand() - 0.5) * 0.7)];
        add(f, tip, 0.035, 0.012, h.twig);
        fine.push(tip);
      }
    }
  }
  return { segs, ends, fine, mats };
}

/** The skeleton as tris; and, with `snow`, snow lying along the top of every branch that is not too steep to hold it. */
function branches(h: Habit, out: Tri[], snow: boolean) {
  const { segs, mats } = skeleton(h);
  segs.forEach((s, k) => limb(s.a, s.b, s.ra, s.rb, mats[k], out, k < 3 ? 10 : 6, false));
  if (!snow) return;
  for (const s of segs) {
    const d: V3 = [s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]], len = Math.hypot(...d);
    if (len < 0.2 || Math.abs(d[2]) / len > 0.9 || s.ra < 0.03) continue;
    // Thicker than the branch it lies on, and over it: what shows from above and the side is the snow.
    const ra = Math.max(0.07, s.ra * 1.05), rb = Math.max(0.05, s.rb * 1.1);
    limb([s.a[0], s.a[1], s.a[2] + s.ra * 0.9], [s.b[0], s.b[1], s.b[2] + s.rb * 0.9], ra, rb, "snow", out, 6, false);
    // A little lodged where it forks off.
    ball([s.a[0], s.a[1], s.a[2] + s.ra], [ra * 1.5, ra * 1.5, ra], "snow", out, undefined, 7, 4);
  }
  // And a cap where the limbs leave the trunk.
  ball([0, 0, h.base[0] + 0.1], [h.r * 1.4, h.r * 1.4, h.r * 0.8], "snow", out, undefined, 8, 5);
}

/** Leaves at the ends of the twigs: `size` how big a clump (a bud's small), `keep` the share of ends that have one. */
function clumps(h: Habit, out: Tri[], size: number, keep: number) {
  const rand = seeded(h.seed + 7), { ends } = skeleton(h);
  for (const e of ends) {
    const r = size * (0.75 + 0.5 * rand());
    if (rand() > keep) continue;
    ball(e, [r, r, r * 0.85], "leaf", out, undefined, 9, 6);
    // (A second, smaller, beside the first: a clump is not a ball.)
    const a = rand() * Math.PI * 2;
    ball([e[0] + Math.cos(a) * r * 0.8, e[1] + Math.sin(a) * r * 0.8, e[2] - r * 0.3], [r * 0.7, r * 0.7, r * 0.6], "leaf", out, undefined, 8, 5);
  }
}

/** A pine's snow: a ring on the shoulder of each tier of needles. @see models.ts TREES pine */
function pineSnow(out: Tri[]) {
  const rand = seeded(907);
  for (let k = 0; k < 5; k++) {
    const z = 2.2 + k * 1.45, r = 2.3 * (1 - k / 5.6);
    // Pads of it lying on the tier's shoulder, gaps between, no two the same: not a band painted round it.
    const n = 9 + Math.round(r * 3);
    for (let i = 0; i < n; i++) {
      if (rand() < 0.22) continue;
      const a = ((i + rand() * 0.6) / n) * Math.PI * 2, d = r * (0.7 + 0.12 * rand()), zz = z + 0.32 + (0.82 - d / r) * 1.4;
      const pr = r * (0.26 + 0.14 * rand());
      ball([Math.cos(a) * d, Math.sin(a) * d, zz], [pr, pr, pr * 0.32], "snow", out, undefined, 8, 5);
    }
  }
  ball([0, 0, 9.45], [0.18, 0.18, 0.22], "snow", out, undefined, 8, 5);
}

/**
 * A REED BED IS NOT ONE CLUMP SET DOWN A HUNDRED TIMES. Three more kinds stand in it with the reeds, each as it is
 * and — `snow` — as a winter leaves it, which is not the same clump with a pad on it:
 *
 * - RUSHES: low, dense, every blade arching out and over. Under snow a white hump, the tips of it showing.
 * - BULRUSHES: few and tall and nearly straight, a fat brown head on most. Under snow each head wears a cap and the
 *   foot is drifted in.
 * - BEATEN REEDS: what the wind and the frost leave of a clump — some stems standing short, the rest snapped at the
 *   knee and lying out. Under snow the lying ones carry it: a low wide drift with the stumps through it.
 */
function rushes(snow: boolean): Tri[] {
  const r = seeded(241), out: Tri[] = [];
  for (let k = 0; k < 46; k++) {
    const a = r() * Math.PI * 2, d = 0.34 * Math.sqrt(r()), h = 0.55 + 0.6 * r(), reach = 0.35 + 0.45 * r();
    const foot: V3 = [Math.cos(a) * d, Math.sin(a) * d, 0], knee: V3 = [foot[0] + Math.cos(a) * reach * 0.45, foot[1] + Math.sin(a) * reach * 0.45, h];
    const tip: V3 = [foot[0] + Math.cos(a) * reach, foot[1] + Math.sin(a) * reach, h * (0.55 + 0.3 * r())];
    limb(foot, knee, 0.05, 0.03, "leaf", out, 5, false);
    limb(knee, tip, 0.03, 0.012, "leaf", out, 5, false);
  }
  if (snow) {
    // (Buried to its shoulders: the hump first, then what lies on the blades that stand out of it.)
    ball([0, 0, 0.36], [0.6, 0.6, 0.4], "snow", out, undefined, 12, 7);
    const s = seeded(243);
    for (let k = 0; k < 7; k++) { const a = s() * Math.PI * 2, d = 0.3 + 0.3 * s(); ball([Math.cos(a) * d, Math.sin(a) * d, 0.5 + 0.2 * s()], [0.2, 0.2, 0.09], "snow", out, undefined, 8, 5); }
  }
  return out;
}
function bulrushes(snow: boolean): Tri[] {
  const r = seeded(251), out: Tri[] = [];
  // (A few short blades at its foot.)
  for (let k = 0; k < 12; k++) {
    const a = r() * Math.PI * 2, d = 0.3 * Math.sqrt(r()), h = 0.5 + 0.5 * r();
    limb([Math.cos(a) * d, Math.sin(a) * d, 0], [Math.cos(a) * (d + 0.3), Math.sin(a) * (d + 0.3), h], 0.05, 0.015, "leaf", out, 5, false);
  }
  for (let k = 0; k < 13; k++) {
    const a = r() * Math.PI * 2, d = 0.36 * Math.sqrt(r()), h = 2.1 + 1.1 * r(), lean = 0.05 + 0.2 * r();
    const foot: V3 = [Math.cos(a) * d, Math.sin(a) * d, 0], tip: V3 = [foot[0] + Math.cos(a) * lean, foot[1] + Math.sin(a) * lean, h];
    limb(foot, tip, 0.06, 0.03, "leaf", out, 5, false);
    if (k % 4 !== 3) {
      ball([tip[0], tip[1], tip[2] - 0.28], [0.1, 0.1, 0.3], "bark", out, undefined, 7, 5);
      if (snow) ball([tip[0], tip[1], tip[2] + 0.02], [0.13, 0.13, 0.08], "snow", out, undefined, 7, 4);
    }
  }
  if (snow) { ball([0, 0, 0.1], [0.62, 0.62, 0.2], "snow", out, undefined, 10, 5); cushionSnow(out, 953, 0.55, 0.22); }
  return out;
}
function beatenReeds(snow: boolean): Tri[] {
  const r = seeded(261), out: Tri[] = [];
  for (let k = 0; k < 32; k++) {
    const a = r() * Math.PI * 2, d = 0.42 * Math.sqrt(r()), foot: V3 = [Math.cos(a) * d, Math.sin(a) * d, 0];
    if (k % 2) {
      // (Standing yet, and short.)
      const h = 0.8 + 0.8 * r(), lean = 0.2 + 0.4 * r();
      limb(foot, [foot[0] + Math.cos(a) * lean, foot[1] + Math.sin(a) * lean, h], 0.06, 0.02, "leaf", out, 5, false);
    } else {
      // (Snapped at the knee: the top of it lying out, its end on the ground or near it.)
      const knee = 0.3 + 0.35 * r(), out2 = 0.7 + 0.7 * r(), b = a + (r() - 0.5) * 1.6;
      const k1: V3 = [foot[0] + Math.cos(a) * 0.08, foot[1] + Math.sin(a) * 0.08, knee];
      limb(foot, k1, 0.06, 0.045, "leaf", out, 5, false);
      limb(k1, [k1[0] + Math.cos(b) * out2, k1[1] + Math.sin(b) * out2, 0.06 + 0.14 * r()], 0.045, 0.02, "leaf", out, 5, false);
    }
  }
  if (snow) {
    ball([0, 0, 0.16], [0.95, 0.95, 0.24], "snow", out, undefined, 12, 6);
    const s = seeded(263);
    for (let k = 0; k < 8; k++) { const a = s() * Math.PI * 2, d = 0.25 + 0.55 * s(); ball([Math.cos(a) * d, Math.sin(a) * d, 0.3 + 0.12 * s()], [0.24, 0.24, 0.1], "snow", out, undefined, 8, 5); }
  }
  return out;
}
/** The reed bed's kinds, as a winter leaves each. @see TREE_LOOKS */
const REED_SNOW: Record<string, () => Tri[]> = { rushes: () => rushes(true), bulrush: () => bulrushes(true), reedfall: () => beatenReeds(true) };

/**
 * THE KINDS ONLY THE FOREST HAS, in leaf: a weeping willow and a poplar by the water, a wild apple, a shrub of the
 * scrub a wood comes back through and reeds at the shore. @see render/forest biomes
 */
export const WILD: readonly Prop[] = [
  {
    // A willow: a broad crown on a short stout trunk, its leaves hanging in curtains to the ground.
    id: "willow", shadow: shadowOf(3.0),
    tris: () => {
      const r = seeded(171), out: Tri[] = [];
      trunk(r, out, 2.4, 0.3, "bark", 4, 1.6);
      crown(r, out, 10, 4.6, 2.6, 1.3, 0.8, 1.2);
      for (let k = 0; k < 30; k++) {
        const a = (k / 30) * Math.PI * 2 + r() * 0.3, d = 2.2 + 0.9 * r(), len = 1.3 + 1.2 * r();
        ball([Math.cos(a) * d, Math.sin(a) * d, 4.3 - len * 0.6], [0.42, 0.42, len], "leaf", out, undefined, 8, 6);
      }
      return out;
    },
  },
  {
    // A poplar: a tall narrow column.
    id: "poplar", shadow: shadowOf(1.4),
    tris: () => {
      const r = seeded(181), out: Tri[] = [];
      trunk(r, out, 2.0, 0.2, "bark", 0);
      ball([0, 0, 6.6], [1.05, 1.05, 4.6], "leaf", out, undefined, 14, 10);
      for (let k = 0; k < 14; k++) { const a = r() * Math.PI * 2, z = 3 + r() * 7.4, w = 0.75 * Math.sin(((z - 2) / 9.2) * Math.PI) + 0.2; ball([Math.cos(a) * w, Math.sin(a) * w, z], [0.55, 0.55, 0.85], "leaf", out, undefined, 9, 6); }
      return out;
    },
  },
  {
    // A wild apple: low and round, white in blossom.
    id: "apple", shadow: shadowOf(2.5),
    tris: () => { const r = seeded(191), out: Tri[] = []; trunk(r, out, 1.6, 0.16, "bark", 4, 1.4); crown(r, out, 13, 3.0, 2.4, 1.3, 0.6, 1.0); return out; },
  },
  {
    // A hawthorn: a small thorny tree, low and wide, white with blossom in May, red by the autumn.
    id: "hawthorn", shadow: shadowOf(1.7),
    tris: () => { const r = seeded(211), out: Tri[] = []; trunk(r, out, 1.0, 0.11, "bark", 4, 0.9); crown(r, out, 14, 2.0, 1.6, 1.15, 0.45, 0.8); return out; },
  },
  {
    // A shrub: a mound of leaves on no trunk to speak of.
    id: "shrub", shadow: shadowOf(1.1, 0.24),
    tris: () => {
      const r = seeded(201), out: Tri[] = [];
      ball([0, 0, 0.7], [0.95, 0.95, 0.7], "leaf", out, undefined, 12, 8);
      for (let k = 0; k < 9; k++) { const a = r() * Math.PI * 2, d = 0.5 + 0.4 * r(); ball([Math.cos(a) * d, Math.sin(a) * d, 0.5 + r() * 0.7], [0.45 + 0.2 * r(), 0.45 + 0.2 * r(), 0.4], "leaf", out, undefined, 9, 6); }
      return out;
    },
  },
  {
    // Reeds: a clump of tall thin blades, leaning, a few brown heads.
    id: "reeds", shadow: shadowOf(0.7, 0.14),
    tris: () => {
      const r = seeded(221), out: Tri[] = [];
      for (let k = 0; k < 34; k++) {
        const a = r() * Math.PI * 2, d = 0.45 * Math.sqrt(r()), h = 1.4 + 1.1 * r(), lean = 0.15 + 0.35 * r();
        const foot: V3 = [Math.cos(a) * d, Math.sin(a) * d, 0], tip: V3 = [foot[0] + Math.cos(a) * lean, foot[1] + Math.sin(a) * lean, h];
        limb(foot, tip, 0.07, 0.02, "leaf", out, 5, false);
        if (k % 7 === 0) ball([tip[0], tip[1], tip[2] - 0.15], [0.06, 0.06, 0.2], "bark", out, undefined, 6, 4);
      }
      return out;
    },
  },
  { id: "rushes", shadow: shadowOf(0.75, 0.14), tris: () => rushes(false) },
  { id: "bulrush", shadow: shadowOf(0.6, 0.14), tris: () => bulrushes(false) },
  { id: "reedfall", shadow: shadowOf(0.95, 0.12), tris: () => beatenReeds(false) },
];

/** PLANTED AND CUT: a stump where a tree was felled, and a clump of a flower bed. Only the player makes these. */
export const MADE: readonly Prop[] = [
  {
    // A stump: a short cut trunk, its face pale where the saw went through.
    id: "stump", shadow: shadowOf(0.6, 0.18),
    tris: () => {
      const out: Tri[] = [];
      limb([0, 0, 0], [0, 0, 0.45], 0.34, 0.28, "bark", out, 10, false);
      limb([0, 0, 0.44], [0, 0, 0.47], 0.27, 0.27, "wood", out, 10, true);
      // A root or two over the ground.
      for (const a of [0.4, 2.3, 4.1]) limb([0, 0, 0.12], [Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0], 0.12, 0.05, "bark", out, 6, false);
      return out;
    },
  },
  {
    // Flowers: a mound of leaves, stems up out of it, a head on each — the heads the colour of the season.
    id: "flowers", shadow: shadowOf(0.6, 0.14),
    tris: () => { const out: Tri[] = []; flowerBed(out, true, 1); return out; },
  },
];

/**
 * SCATTER: what lies about on the ground (@see render/forest scatterOn) — boulders under a steep face and on the
 * heights, a fallen log in a wood, a tuft of rough grass. Their moss and blades are the tinted layer.
 */
export const SCATTER: readonly Prop[] = [
  {
    // Rocks: a boulder and two smaller, sunk a little, moss on their tops.
    id: "rock", shadow: shadowOf(0.7, 0.2),
    tris: () => {
      const r = seeded(241), out: Tri[] = [];
      const stones: [V3, V3][] = [[[0, 0, 0.18], [0.62, 0.5, 0.42]], [[0.62, -0.3, 0.08], [0.34, 0.3, 0.24]], [[-0.45, 0.42, 0.05], [0.26, 0.22, 0.17]]];
      for (const [c, rr] of stones) {
        const n0 = out.length;
        ball(c, rr, "stone", out, undefined, 7, 5);
        // (Each a grey of its own, faceted: a stone, not a ball.)
        const tone = 0.82 + 0.25 * r();
        for (let t = n0; t < out.length; t++) { const k = tone * (0.92 + 0.16 * r()); out[t].c = [0.6 * k, 0.59 * k, 0.56 * k]; }
        ball([c[0] - rr[0] * 0.15, c[1] + rr[1] * 0.1, c[2] + rr[2] * 0.72], [rr[0] * 0.55, rr[1] * 0.5, rr[2] * 0.25], "leaf", out, undefined, 6, 3);
      }
      return out;
    },
  },
  {
    // A fallen log: a trunk lying, a broken stub of a branch, moss along its top.
    id: "log", shadow: shadowOf(1.2, 0.16),
    tris: () => {
      const out: Tri[] = [];
      limb([-1.5, -0.2, 0.22], [1.5, 0.25, 0.18], 0.24, 0.18, "bark", out, 8, true);
      limb([0.5, 0.15, 0.3], [0.8, 0.55, 0.6], 0.07, 0.04, "bark", out, 5, false);
      limb([-1.5, -0.2, 0.22], [-1.52, -0.2, 0.22], 0.22, 0.22, "wood", out, 8, true);
      for (const t of [-0.9, -0.2, 0.6]) ball([t, t * 0.15, 0.4], [0.32, 0.14, 0.06], "leaf", out, undefined, 6, 3);
      return out;
    },
  },
  {
    // A tuft of rough grass: blades fanning up and out.
    id: "tuft", shadow: shadowOf(0.25, 0.1),
    tris: () => {
      const r = seeded(251), out: Tri[] = [];
      for (let k = 0; k < 16; k++) {
        const a = r() * Math.PI * 2, lean = 0.12 + 0.2 * r(), h = 0.35 + 0.3 * r();
        limb([Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [Math.cos(a) * lean, Math.sin(a) * lean, h], 0.035, 0.008, "leaf", out, 3, false);
      }
      return out;
    },
  },
];

/** Paint what was added to `out` since `n0` one colour, each face a little of its own. */
function tone(out: Tri[], n0: number, c: V3, rand: () => number, vary = 0.16) {
  for (let t = n0; t < out.length; t++) { const k = 1 - vary / 2 + vary * rand(); out[t].c = [c[0] * k, c[1] * k, c[2] * k]; }
}

/**
 * THE HEATH'S OWN, AND THE OPEN LAND'S: what grows where no wood does (@see render/forest heathOn, scatterOn) — each
 * a thing of its own shape, so a heath is plants and not a colour. Heather in low cushions, purple with flower late
 * in the summer; gorse, dark and spined, yellow in spring; bracken's arching fronds, copper in autumn; a juniper,
 * dark and upright; foxgloves' spires in a wood's edge; a tussock of moor grass, pale. Their flowers and fronds are
 * the tinted layer, the year's colour on it (@see calendar LEAF_YEAR); the rest as it is.
 */
export const HEATH: readonly Prop[] = [
  {
    // Heather: a low cushion of many small sprays, woody and dark beneath.
    id: "heather", shadow: shadowOf(0.7, 0.14),
    tris: () => {
      const r = seeded(261), out: Tri[] = [];
      const n0 = out.length;
      ball([0, 0, 0.1], [0.62, 0.62, 0.2], "bark", out, undefined, 10, 5);
      tone(out, n0, [0.23, 0.25, 0.16], r);
      for (let k = 0; k < 26; k++) {
        const a = r() * Math.PI * 2, d = 0.62 * Math.sqrt(r()), top = 0.3 * (1 - (d / 0.62) ** 2) + 0.12;
        const s = 0.1 + 0.08 * r();
        ball([Math.cos(a) * d, Math.sin(a) * d, top + 0.05 * r()], [s, s, s * 1.25], "leaf", out, undefined, 6, 4);
      }
      return out;
    },
  },
  {
    // Gorse: a dense dark bush, spines out of it all over, its flowers small on its outside.
    id: "gorse", shadow: shadowOf(1.0, 0.24),
    tris: () => {
      const r = seeded(263), out: Tri[] = [];
      const n0 = out.length;
      ball([0, 0, 0.55], [0.72, 0.72, 0.6], "bark", out, undefined, 11, 7);
      const lumps: V3[] = [];
      for (let k = 0; k < 9; k++) {
        const a = r() * Math.PI * 2, d = 0.35 + 0.4 * r(), z = 0.35 + 0.75 * r();
        lumps.push([Math.cos(a) * d, Math.sin(a) * d, z]);
        ball(lumps[k], [0.36 + 0.14 * r(), 0.36 + 0.14 * r(), 0.34], "bark", out, undefined, 8, 5);
      }
      for (let k = 0; k < 46; k++) {
        const c = lumps[k % lumps.length], a = r() * Math.PI * 2, up = 0.2 + 0.9 * r(), l = 0.42 + 0.22 * r();
        limb(c, [c[0] + Math.cos(a) * l * Math.cos(up), c[1] + Math.sin(a) * l * Math.cos(up), c[2] + l * Math.sin(up)], 0.035, 0.006, "bark", out, 3, false);
      }
      tone(out, n0, [0.19, 0.32, 0.17], r, 0.22);
      for (let k = 0; k < 38; k++) {
        const c = lumps[k % lumps.length], a = r() * Math.PI * 2, up = 0.1 + 1.1 * r(), l = 0.36 + 0.1 * r();
        ball([c[0] + Math.cos(a) * l * Math.cos(up), c[1] + Math.sin(a) * l * Math.cos(up), c[2] + l * Math.sin(up)], [0.07, 0.07, 0.07], "leaf", out, undefined, 5, 3);
      }
      return out;
    },
  },
  {
    // Bracken: fronds arching up and over from one foot, leaflets down each side of each.
    id: "bracken", shadow: shadowOf(0.8, 0.14),
    tris: () => {
      const r = seeded(267), out: Tri[] = [];
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + r() * 0.5, reach = 0.6 + 0.4 * r(), h = 0.55 + 0.35 * r();
        const at = (t: number): V3 => [Math.cos(a) * reach * t, Math.sin(a) * reach * t, h * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62)];
        for (let j = 0; j < 5; j++) limb(at(j / 5), at((j + 1) / 5), 0.022, 0.016, "leaf", out, 3, false);
        // (Leaflets: flat, out to each side, shorter toward its tip.)
        for (let j = 1; j <= 6; j++) {
          const t = j / 6.5, p = at(t), w = 0.24 * (1 - t * 0.75);
          for (const side of [-1, 1]) {
            const q: V3 = [p[0] - Math.sin(a) * w * side, p[1] + Math.cos(a) * w * side, p[2] - 0.04];
            ball([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [0.05 + Math.abs(Math.sin(a)) * w * 0.5, 0.05 + Math.abs(Math.cos(a)) * w * 0.5, 0.025], "leaf", out, undefined, 5, 3);
          }
        }
      }
      return out;
    },
  },
  {
    // A juniper: dark, upright, ragged — tufts of it one on another, leaning a little.
    id: "juniper", shadow: shadowOf(0.8, 0.24),
    tris: () => {
      const r = seeded(269), out: Tri[] = [];
      limb([0, 0, 0], [0.05, 0, 0.5], 0.07, 0.05, "bark", out, 6, false);
      for (let k = 0; k < 13; k++) {
        const t = k / 12, z = 0.35 + t * 1.9, w = 0.5 * (1 - t * 0.72) + 0.08;
        const a = r() * Math.PI * 2, d = w * 0.45 * r();
        ball([Math.cos(a) * d + t * 0.12, Math.sin(a) * d, z], [w * (0.75 + 0.3 * r()), w * (0.75 + 0.3 * r()), 0.26 + 0.1 * r()], "leaf", out, undefined, 8, 5);
      }
      return out;
    },
  },
  {
    // Foxgloves: a rosette of leaves and a few tall spires out of it, bells up the top of each.
    id: "foxglove", shadow: shadowOf(0.4, 0.1),
    tris: () => {
      const r = seeded(271), out: Tri[] = [];
      const n0 = out.length;
      for (let k = 0; k < 7; k++) { const a = r() * Math.PI * 2, d = 0.16 + 0.12 * r(); ball([Math.cos(a) * d, Math.sin(a) * d, 0.06], [0.16, 0.16, 0.04], "bark", out, undefined, 6, 3); }
      const tips: [V3, V3][] = [];
      for (let k = 0; k < 5; k++) {
        const a = r() * Math.PI * 2, d = 0.2 * r(), h = 0.9 + 0.7 * r(), lean = 0.12 * r();
        const foot: V3 = [Math.cos(a) * d, Math.sin(a) * d, 0.05], tip: V3 = [foot[0] + Math.cos(a) * lean, foot[1] + Math.sin(a) * lean, h];
        limb(foot, tip, 0.028, 0.012, "bark", out, 4, false);
        tips.push([foot, tip]);
      }
      tone(out, n0, [0.3, 0.44, 0.22], r);
      for (const [foot, tip] of tips) for (let j = 0; j < 9; j++) {
        const t = 0.42 + 0.56 * (j / 8), p = lerp(foot, tip, t), a = j * 2.4, s = 0.075 * (1.15 - 0.5 * (j / 8));
        ball([p[0] + Math.cos(a) * 0.05, p[1] + Math.sin(a) * 0.05, p[2]], [s, s, s * 1.3], "leaf", out, undefined, 5, 3);
      }
      return out;
    },
  },
  {
    // A tussock of moor grass: a thick fountain of long blades, arching out and over.
    id: "tussock", shadow: shadowOf(0.5, 0.12),
    tris: () => {
      const r = seeded(273), out: Tri[] = [];
      for (let k = 0; k < 44; k++) {
        const a = r() * Math.PI * 2, lean = 0.18 + 0.45 * r(), h = 0.45 + 0.4 * r(), d = 0.12 * r();
        const foot: V3 = [Math.cos(a) * d, Math.sin(a) * d, 0], mid: V3 = [Math.cos(a) * (d + lean * 0.45), Math.sin(a) * (d + lean * 0.45), h], tip: V3 = [Math.cos(a) * (d + lean), Math.sin(a) * (d + lean), h * (0.72 + 0.2 * r())];
        limb(foot, mid, 0.03, 0.018, "leaf", out, 3, false);
        limb(mid, tip, 0.018, 0.005, "leaf", out, 3, false);
      }
      return out;
    },
  },
];


/** A clump of flowers: leaves low (fixed green), thin stems up out of them, a head on each — the heads the tinted layer. */
function flowerClump(seed: number, n: number, h0: number, h1: number, spread: number, head: number, flat = 1): Tri[] {
  const r = seeded(seed), out: Tri[] = [];
  const n0 = out.length;
  for (let k = 0; k < 5; k++) { const a = r() * Math.PI * 2, d = spread * 0.6 * r(); ball([Math.cos(a) * d, Math.sin(a) * d, 0.05], [0.16, 0.16, 0.06], "bark", out, undefined, 6, 3); }
  const tips: V3[] = [];
  for (let k = 0; k < n; k++) {
    const a = r() * Math.PI * 2, d = spread * Math.sqrt(r()), h = h0 + (h1 - h0) * r();
    const foot: V3 = [Math.cos(a) * d * 0.6, Math.sin(a) * d * 0.6, 0.04], tip: V3 = [Math.cos(a) * d, Math.sin(a) * d, h];
    limb(foot, tip, 0.016, 0.01, "bark", out, 3, false);
    tips.push(tip);
  }
  tone(out, n0, [0.3, 0.46, 0.22], r);
  for (const t of tips) ball(t, [head, head, head * flat], "leaf", out, undefined, 6, 4);
  return out;
}

/**
 * WHAT ELSE LIES ABOUT AND GROWS IN ODD CORNERS (@see render/forest scatterOn): twenty small things, so that a wood's
 * floor, a meadow, a crag's foot and a shore are each littered with their own. The dead wood of a wood — a snag
 * standing, a tree down, a root plate torn up, brushwood, an old stump under moss and bracket fungus; toadstools and
 * an anthill; stone — an erratic boulder, scree, a cairn; what digs — molehills, a burrow; and what flowers and
 * stings — nettles, thistles, buttercups, poppies, cow parsley, bluebells, a bramble; and driftwood on a shore.
 */
export const LITTER: readonly Prop[] = [
  {
    // A snag: a dead tree standing, its top broken off, a few bare stubs of boughs.
    id: "snag", shadow: shadowOf(0.7, 0.18),
    tris: () => {
      const r = seeded(301), out: Tri[] = [];
      limb([0, 0, 0], [0.1, 0.05, 2.2], 0.24, 0.17, "bark", out, 8, false);
      limb([0.1, 0.05, 2.2], [0.22, 0, 3.7], 0.17, 0.1, "bark", out, 7, false);
      for (const a of [0.3, 2.2, 4.4]) limb([0.22, 0, 3.6], [0.22 + Math.cos(a) * 0.12, Math.sin(a) * 0.12, 4.0 + 0.25 * r()], 0.06, 0.01, "bark", out, 4, false);
      for (let k = 0; k < 4; k++) { const a = r() * Math.PI * 2, z = 1.6 + k * 0.5, l = 0.5 + 0.7 * r(); limb([0.1, 0, z], [0.1 + Math.cos(a) * l, Math.sin(a) * l, z + 0.3 + 0.3 * r()], 0.07, 0.02, "bark", out, 5, false); }
      tone(out, 0, [0.46, 0.42, 0.37], r, 0.2);
      return out;
    },
  },
  {
    // A tree down: its trunk along the ground, bare branches up from it, moss along its top.
    id: "deadfall", shadow: shadowOf(1.8, 0.16),
    tris: () => {
      const r = seeded(303), out: Tri[] = [];
      limb([-2.0, -0.2, 0.28], [1.4, 0.3, 0.2], 0.28, 0.16, "bark", out, 8, true);
      limb([1.4, 0.3, 0.2], [2.5, 0.5, 0.35], 0.16, 0.05, "bark", out, 6, false);
      for (let k = 0; k < 6; k++) { const t = -1 + k * 0.6, a = (r() - 0.5) * 2.4, l = 0.6 + 0.8 * r(); limb([t, t * 0.14, 0.3], [t + 0.3 * r(), t * 0.14 + Math.sin(a) * l, 0.3 + Math.cos(a) * l * 0.9], 0.06, 0.012, "bark", out, 4, false); }
      tone(out, 0, [0.4, 0.35, 0.29], r, 0.2);
      for (const t of [-1.6, -0.9, -0.1, 0.7]) ball([t, t * 0.14, 0.5], [0.34, 0.16, 0.06], "leaf", out, undefined, 6, 3);
      return out;
    },
  },
  {
    // A root plate: a blown tree's roots stood on edge with the earth in them, its pit beside, its trunk lying away.
    id: "rootplate", shadow: shadowOf(1.3, 0.2),
    tris: () => {
      const r = seeded(305), out: Tri[] = [];
      ball([0, 0, 0.85], [0.22, 1.0, 0.85], "bark", out, undefined, 10, 7);
      tone(out, 0, [0.34, 0.26, 0.18], r, 0.3);
      let n0 = out.length;
      for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, l = 0.9 + 0.5 * r(); limb([-0.1, 0, 0.85], [-0.25 - 0.2 * r(), Math.cos(a) * l, 0.85 + Math.sin(a) * l * 0.9], 0.07, 0.015, "bark", out, 4, false); }
      limb([0.1, 0, 0.75], [3.2, 0.3, 0.3], 0.3, 0.2, "bark", out, 8, true);
      tone(out, n0, [0.38, 0.32, 0.26], r, 0.2);
      n0 = out.length;
      ball([-0.9, 0, 0.0], [0.7, 0.8, 0.07], "bark", out, undefined, 8, 3);
      tone(out, n0, [0.2, 0.15, 0.11], r, 0.15);
      return out;
    },
  },
  {
    // Brushwood: a low heap of fallen sticks, every way.
    id: "brushwood", shadow: shadowOf(0.7, 0.12),
    tris: () => {
      const r = seeded(307), out: Tri[] = [];
      for (let k = 0; k < 18; k++) {
        const a = r() * Math.PI, d = 0.35 * r(), b = r() * Math.PI * 2, l = 0.5 + 0.5 * r(), z = 0.06 + 0.3 * r();
        const c: V3 = [Math.cos(b) * d, Math.sin(b) * d, z];
        limb([c[0] - Math.cos(a) * l, c[1] - Math.sin(a) * l, z * 0.4], [c[0] + Math.cos(a) * l, c[1] + Math.sin(a) * l, z + 0.1 * r()], 0.035, 0.015, "bark", out, 4, false);
      }
      tone(out, 0, [0.4, 0.31, 0.22], r, 0.3);
      return out;
    },
  },
  {
    // An old stump: rotted, jagged at its top, moss over it and bracket fungus up its side.
    id: "mossystump", shadow: shadowOf(0.6, 0.18),
    tris: () => {
      const r = seeded(309), out: Tri[] = [];
      limb([0, 0, 0], [0, 0, 0.5], 0.4, 0.3, "bark", out, 10, false);
      for (let k = 0; k < 5; k++) { const a = r() * Math.PI * 2; limb([Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.45], [Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.62 + 0.2 * r()], 0.09, 0.02, "bark", out, 4, false); }
      for (const a of [0.5, 2.6, 4.3]) limb([0, 0, 0.14], [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0], 0.14, 0.05, "bark", out, 6, false);
      tone(out, 0, [0.36, 0.29, 0.22], r, 0.2);
      const n0 = out.length;
      for (let k = 0; k < 4; k++) ball([0.36, -0.12 + 0.08 * k, 0.16 + 0.1 * k], [0.16, 0.14, 0.035], "bark", out, undefined, 7, 3);
      tone(out, n0, [0.82, 0.68, 0.46], r, 0.12);
      for (let k = 0; k < 6; k++) { const a = r() * Math.PI * 2, d = 0.25 * r(); ball([Math.cos(a) * d, Math.sin(a) * d, 0.5 + 0.06 * r()], [0.2, 0.2, 0.08], "leaf", out, undefined, 6, 3); }
      ball([-0.3, 0.2, 0.25], [0.16, 0.2, 0.2], "leaf", out, undefined, 6, 4);
      return out;
    },
  },
  {
    // Toadstools: a troop of them, red caps and brown.
    id: "mushrooms", shadow: shadowOf(0.25, 0.08),
    tris: () => {
      const r = seeded(311), out: Tri[] = [];
      for (let k = 0; k < 7; k++) {
        const a = r() * Math.PI * 2, d = 0.4 * Math.sqrt(r()), h = 0.1 + 0.16 * r(), w = 0.07 + 0.07 * r(), x = Math.cos(a) * d, y = Math.sin(a) * d;
        let n0 = out.length;
        limb([x, y, 0], [x, y, h], 0.025, 0.02, "bark", out, 5, false);
        tone(out, n0, [0.9, 0.87, 0.78], r, 0.08);
        n0 = out.length;
        ball([x, y, h], [w, w, w * 0.55], "bark", out, undefined, 8, 4);
        tone(out, n0, k % 3 ? [0.8, 0.17, 0.12] : [0.56, 0.38, 0.22], r, 0.12);
      }
      return out;
    },
  },
  {
    // An anthill: a mound of needles and litter.
    id: "anthill", shadow: shadowOf(0.6, 0.16),
    tris: () => {
      const r = seeded(313), out: Tri[] = [];
      ball([0, 0, 0.08], [0.62, 0.62, 0.42], "bark", out, undefined, 10, 6);
      ball([0.05, 0, 0.36], [0.34, 0.34, 0.26], "bark", out, undefined, 8, 5);
      tone(out, 0, [0.47, 0.35, 0.22], r, 0.34);
      return out;
    },
  },
  {
    // A boulder: one great stone the ice left, a smaller against it, lichen on its top.
    id: "boulder", shadow: shadowOf(1.1, 0.26),
    tris: () => {
      const r = seeded(315), out: Tri[] = [];
      ball([0, 0, 0.5], [1.0, 0.8, 0.78], "stone", out, undefined, 7, 5);
      ball([0.85, -0.5, 0.18], [0.45, 0.4, 0.34], "stone", out, undefined, 6, 4);
      tone(out, 0, [0.62, 0.6, 0.57], r, 0.22);
      ball([-0.15, 0.1, 1.1], [0.55, 0.45, 0.22], "leaf", out, undefined, 6, 3);
      return out;
    },
  },
  {
    // Scree: small stones fallen and lying flat, a spread of them.
    id: "scree", shadow: shadowOf(0.5, 0.08),
    tris: () => {
      const r = seeded(317), out: Tri[] = [];
      for (let k = 0; k < 16; k++) {
        const a = r() * Math.PI * 2, d = 1.0 * Math.sqrt(r()), s = 0.1 + 0.16 * r(), n0 = out.length;
        ball([Math.cos(a) * d, Math.sin(a) * d, s * 0.3], [s, s * (0.6 + 0.4 * r()), s * 0.5], "stone", out, undefined, 6, 4);
        const g = 0.5 + 0.2 * r(); tone(out, n0, [g, g * 0.98, g * 0.93], r, 0.14);
      }
      return out;
    },
  },
  {
    // A cairn: stones piled one on another by whoever came this way.
    id: "cairn", shadow: shadowOf(0.6, 0.2),
    tris: () => {
      const r = seeded(319), out: Tri[] = [];
      for (let k = 0; k < 9; k++) {
        const t = k / 8, w = 0.5 * (1 - t * 0.75), a = r() * Math.PI * 2, d = w * 0.5 * r() * (1 - t), n0 = out.length;
        ball([Math.cos(a) * d, Math.sin(a) * d, 0.1 + t * 0.9], [w * (0.7 + 0.3 * r()), w * (0.7 + 0.3 * r()), 0.13], "stone", out, undefined, 6, 4);
        const g = 0.52 + 0.18 * r(); tone(out, n0, [g, g * 0.98, g * 0.94], r, 0.14);
      }
      return out;
    },
  },
  {
    // Molehills: a few heaps of fresh earth in a line.
    id: "molehills", shadow: shadowOf(0.4, 0.08),
    tris: () => {
      const r = seeded(321), out: Tri[] = [];
      for (let k = 0; k < 5; k++) { const w = 0.2 + 0.1 * r(); ball([-0.8 + k * 0.42 + 0.1 * r(), (r() - 0.5) * 0.5, 0.02], [w, w, w * 0.6], "bark", out, undefined, 8, 4); }
      tone(out, 0, [0.37, 0.28, 0.19], r, 0.22);
      return out;
    },
  },
  {
    // A burrow: a dark hole, the earth dug from it thrown out in front.
    id: "burrow", shadow: shadowOf(0.4, 0.06),
    tris: () => {
      const r = seeded(323), out: Tri[] = [];
      for (let k = 0; k < 5; k++) { const a = -0.9 + k * 0.45; ball([Math.cos(a) * 0.45 + 0.1, Math.sin(a) * 0.5, 0.03], [0.3, 0.26, 0.12], "bark", out, undefined, 7, 4); }
      tone(out, 0, [0.47, 0.37, 0.25], r, 0.2);
      const n0 = out.length;
      ball([-0.05, 0, 0.05], [0.24, 0.2, 0.09], "bark", out, undefined, 8, 4);
      tone(out, n0, [0.08, 0.07, 0.06], r, 0.1);
      return out;
    },
  },
  {
    // Nettles: a bed of upright stems, leaves in pairs up each.
    id: "nettles", shadow: shadowOf(0.6, 0.14),
    tris: () => {
      const r = seeded(325), out: Tri[] = [];
      for (let k = 0; k < 20; k++) {
        const a = r() * Math.PI * 2, d = 0.55 * Math.sqrt(r()), h = 0.55 + 0.5 * r(), x = Math.cos(a) * d, y = Math.sin(a) * d;
        limb([x, y, 0], [x + 0.04, y, h], 0.016, 0.01, "leaf", out, 3, false);
        for (let j = 1; j <= 4; j++) ball([x + 0.04 * (j / 4), y, h * (j / 4.3)], [0.09 * (1.2 - j / 6), 0.09 * (1.2 - j / 6), 0.035], "leaf", out, undefined, 5, 3);
      }
      return out;
    },
  },
  {
    // A thistle: stout spined stems, a purple head on each.
    id: "thistle", shadow: shadowOf(0.35, 0.1),
    tris: () => {
      const r = seeded(327), out: Tri[] = [];
      const tips: V3[] = [];
      for (let k = 0; k < 4; k++) {
        const a = r() * Math.PI * 2, d = 0.15 * r(), h = 0.7 + 0.5 * r(), x = Math.cos(a) * d, y = Math.sin(a) * d;
        limb([x, y, 0], [x, y, h], 0.03, 0.018, "bark", out, 4, false);
        for (let j = 0; j < 7; j++) { const b = r() * Math.PI * 2, z = h * (0.1 + 0.75 * r()), l = 0.2 * (1.1 - z / h); limb([x, y, z], [x + Math.cos(b) * l, y + Math.sin(b) * l, z + 0.05], 0.035, 0.004, "bark", out, 3, false); }
        tips.push([x, y, h + 0.04]);
      }
      tone(out, 0, [0.36, 0.48, 0.34], r, 0.16);
      for (const t of tips) ball(t, [0.075, 0.075, 0.085], "leaf", out, undefined, 7, 4);
      return out;
    },
  },
  // Buttercups, low and many; poppies, taller, a bigger head; cow parsley, tall, a flat plate of flower; bluebells, a low drift.
  { id: "buttercups", shadow: shadowOf(0.4, 0.06), tris: () => flowerClump(329, 18, 0.14, 0.3, 0.5, 0.04, 0.6) },
  { id: "poppies", shadow: shadowOf(0.4, 0.08), tris: () => flowerClump(331, 11, 0.35, 0.65, 0.45, 0.065, 0.55) },
  { id: "cowparsley", shadow: shadowOf(0.5, 0.1), tris: () => flowerClump(333, 9, 0.7, 1.15, 0.4, 0.13, 0.22) },
  { id: "bluebells", shadow: shadowOf(0.5, 0.06), tris: () => flowerClump(335, 30, 0.16, 0.34, 0.7, 0.045, 1.3) },
  {
    // A bramble: canes arching up and over to root again, leaves along them, dark fruit.
    id: "bramble", shadow: shadowOf(1.0, 0.18),
    tris: () => {
      const r = seeded(337), out: Tri[] = [];
      const pts: V3[] = [];
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + r(), reach = 0.8 + 0.6 * r(), h = 0.45 + 0.4 * r();
        const at = (t: number): V3 => [Math.cos(a) * reach * t, Math.sin(a) * reach * t, h * Math.sin(t * Math.PI * 0.95)];
        for (let j = 0; j < 5; j++) { limb(at(j / 5), at((j + 1) / 5), 0.022, 0.016, "bark", out, 3, false); pts.push(at((j + 0.5) / 5)); }
      }
      tone(out, 0, [0.36, 0.2, 0.2], r, 0.2);
      const n0 = out.length;
      for (let k = 0; k < 16; k++) { const p = pts[Math.floor(r() * pts.length)]; ball([p[0], p[1], p[2] + 0.03], [0.035, 0.035, 0.035], "bark", out, undefined, 5, 3); }
      tone(out, n0, [0.16, 0.08, 0.2], r, 0.2);
      for (const p of pts) ball([p[0] + (r() - 0.5) * 0.16, p[1] + (r() - 0.5) * 0.16, p[2] + 0.05], [0.13, 0.13, 0.06], "leaf", out, undefined, 5, 3);
      return out;
    },
  },
  {
    // Driftwood: a bleached bough thrown up on a shore, forked, and a smaller piece by it.
    id: "driftwood", shadow: shadowOf(0.9, 0.1),
    tris: () => {
      const r = seeded(339), out: Tri[] = [];
      limb([-1.1, -0.1, 0.1], [0.4, 0.1, 0.12], 0.11, 0.08, "bark", out, 6, true);
      limb([0.4, 0.1, 0.12], [1.1, 0.5, 0.2], 0.08, 0.03, "bark", out, 5, false);
      limb([0.4, 0.1, 0.12], [1.0, -0.3, 0.32], 0.07, 0.02, "bark", out, 5, false);
      limb([-0.4, 0.6, 0.05], [0.2, 0.8, 0.06], 0.05, 0.03, "bark", out, 5, true);
      tone(out, 0, [0.78, 0.74, 0.66], r, 0.12);
      return out;
    },
  },
];
/** Where snow lies on each of them: how wide, how high. */
const LITTER_SNOW: Readonly<Record<string, [number, number]>> = {
  snag: [0.2, 3.9], deadfall: [1.6, 0.52], rootplate: [0.9, 1.72], brushwood: [0.7, 0.4], mossystump: [0.45, 0.66], mushrooms: [0.35, 0.26], anthill: [0.5, 0.6],
  boulder: [1.0, 1.28], scree: [0.9, 0.2], cairn: [0.4, 1.06], molehills: [0.7, 0.2], burrow: [0.5, 0.16], nettles: [0.6, 0.9], thistle: [0.3, 1.0],
  buttercups: [0.5, 0.26], poppies: [0.45, 0.5], cowparsley: [0.45, 1.0], bluebells: [0.7, 0.3], bramble: [1.0, 0.75], driftwood: [1.0, 0.24],
};

/** A clump of a bed: its leaves (fixed green), and with `heads` a share `keep` of its flowers. */
function flowerBed(out: Tri[], heads: boolean, keep: number) {
  const r = seeded(231);
  for (let k = 0; k < 5; k++) { const a = r() * Math.PI * 2, d = 0.3 * r(); ball([Math.cos(a) * d, Math.sin(a) * d, 0.1], [0.32, 0.32, 0.2], "liveryGreen", out, undefined, 8, 5); }
  for (let k = 0; k < 16; k++) {
    const a = r() * Math.PI * 2, d = 0.45 * Math.sqrt(r()), h = 0.35 + 0.3 * r(), go = r() < keep;
    const foot: V3 = [Math.cos(a) * d * 0.5, Math.sin(a) * d * 0.5, 0.1], tip: V3 = [Math.cos(a) * d, Math.sin(a) * d, h];
    limb(foot, tip, 0.025, 0.018, heads ? "liveryGreen" : "bark", out, 4, false);
    if (heads && go) ball(tip, [0.1, 0.1, 0.07], "leaf", out, undefined, 7, 4);
  }
}

/** Snow on what is low and round: pads lying on its top. */
function cushionSnow(out: Tri[], seed: number, r: number, z: number) {
  const rand = seeded(seed);
  for (let k = 0; k < 6; k++) { const a = rand() * Math.PI * 2, d = r * 0.5 * rand(); ball([Math.cos(a) * d, Math.sin(a) * d, z], [r * 0.45, r * 0.45, r * 0.14], "snow", out, undefined, 8, 5); }
}

export type TreeLook = { id: string; state: TreeState; tris: () => Tri[]; shadow: PropShadow };

/** Every kind in every look it takes; a pine and reeds only as they are and in snow. */
export const TREE_LOOKS: readonly TreeLook[] = [...TREES, ...WILD, ...MADE, ...SCATTER, ...HEATH, ...LITTER].flatMap((t): TreeLook[] => {
  const withSnow = (f: (o: Tri[]) => void): TreeLook[] => [
    { id: t.id, state: "full", tris: t.tris, shadow: t.shadow },
    { id: t.id, state: "snow", tris: () => { const out = t.tris(); f(out); return out; }, shadow: t.shadow },
  ];
  if (t.id === "pine") return withSnow(pineSnow);
  // (A drift at its foot and pads caught half way up it: a pad alone was a clump with a speck on it.)
  if (t.id === "reeds") return withSnow((o) => { ball([0, 0, 0.12], [0.6, 0.6, 0.22], "snow", o, undefined, 10, 5); cushionSnow(o, 911, 0.7, 0.5); cushionSnow(o, 912, 0.55, 0.95); });
  const winter = REED_SNOW[t.id];
  if (winter) return [{ id: t.id, state: "full", tris: t.tris, shadow: t.shadow }, { id: t.id, state: "snow", tris: winter, shadow: t.shadow }];
  if (t.id === "stump") return withSnow((o) => cushionSnow(o, 913, 0.5, 0.48));
  if (t.id === "rock") return withSnow((o) => cushionSnow(o, 919, 0.9, 0.5));
  if (t.id === "log") return withSnow((o) => cushionSnow(o, 923, 1.4, 0.4));
  if (t.id === "tuft") return withSnow((o) => cushionSnow(o, 929, 0.3, 0.2));
  const lie = LITTER_SNOW[t.id];
  if (lie) return withSnow((o) => { ball([0, 0, lie[1] - 0.06], [lie[0] * 0.8, lie[0] * 0.8, 0.12], "snow", o, undefined, 9, 4); cushionSnow(o, 951 + t.id.length, lie[0], lie[1]); });
  // (A cushion under snow is a white hump, a little of it showing at its foot: pads alone left it a brown lump on the snow.)
  if (t.id === "heather") return withSnow((o) => { ball([0, 0, 0.5], [0.66, 0.66, 0.24], "snow", o, undefined, 10, 5); cushionSnow(o, 931, 0.6, 0.4); });
  if (t.id === "gorse") return withSnow((o) => { ball([0, 0, 1.3], [0.8, 0.8, 0.3], "snow", o, undefined, 10, 5); cushionSnow(o, 933, 1.0, 0.95); });
  if (t.id === "bracken") return withSnow((o) => { ball([0, 0, 0.8], [0.8, 0.8, 0.22], "snow", o, undefined, 10, 5); cushionSnow(o, 937, 0.9, 0.5); });
  if (t.id === "juniper") return withSnow((o) => { cushionSnow(o, 939, 0.4, 2.3); cushionSnow(o, 941, 0.6, 1.2); });
  if (t.id === "foxglove") return withSnow((o) => cushionSnow(o, 943, 0.35, 0.14));
  if (t.id === "tussock") return withSnow((o) => cushionSnow(o, 947, 0.5, 0.5));
  if (t.id === "flowers") {
    // Leaves first, then in flower, going over, cut back to dead stalks, and snowed on.
    const bed = (f: (o: Tri[]) => void) => () => { const o: Tri[] = []; f(o); return o; };
    return [
      { id: t.id, state: "bud", tris: bed((o) => flowerBed(o, true, 0)), shadow: t.shadow },
      { id: t.id, state: "full", tris: t.tris, shadow: t.shadow },
      { id: t.id, state: "thin", tris: bed((o) => flowerBed(o, true, 0.35)), shadow: t.shadow },
      { id: t.id, state: "bare", tris: bed((o) => flowerBed(o, false, 0)), shadow: shadowOf(0.4, 0.08) },
      { id: t.id, state: "snow", tris: bed((o) => { flowerBed(o, false, 0); cushionSnow(o, 917, 0.7, 0.3); }), shadow: shadowOf(0.4, 0.08) },
    ];
  }
  const h = HABIT[t.id];
  if (!h) return [{ id: t.id, state: "full", tris: t.tris, shadow: t.shadow }];
  const out = (f: (o: Tri[]) => void) => () => { const o: Tri[] = []; f(o); return o; };
  // (A shrub's buds are its leaves' size: it is small all over.)
  const small = t.id === "shrub" ? 0.35 : 1;
  return [
    { id: t.id, state: "full", tris: t.tris, shadow: t.shadow },
    { id: t.id, state: "bud", tris: out((o) => { branches(h, o, false); clumps(h, o, 0.26 * small, 1); }), shadow: shadowOf(h.shade, 0.16) },
    { id: t.id, state: "thin", tris: out((o) => { branches(h, o, false); clumps(h, o, 0.75 * small, 0.55); }), shadow: shadowOf(h.shade, 0.2) },
    { id: t.id, state: "bare", tris: out((o) => branches(h, o, false)), shadow: shadowOf(h.shade, 0.12) },
    { id: t.id, state: "snow", tris: out((o) => branches(h, o, true)), shadow: shadowOf(h.shade, 0.12) },
  ];
});
