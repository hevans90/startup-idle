/**
 * World v2 — THE AI, SEEN ON THE MAP: drawn over everything in the overlay,
 * every frame, from where the singularity stands.
 *  - THE DATA CENTRE COMES ALIVE: a glow round it in its stage's colour,
 *    brighter at night and as the meter rises, and a shimmer of heat over it
 *    while it trains;
 *  - DATA LINKS: light running out along a line to every rack; a rack out of
 *    reach flickers;
 *  - HOLOGRAPHIC AGENTS: one a rack, up to `HOLOGRAMS`, walking the streets —
 *    translucent, and stranger as the stages go on;
 *  - THE ASCENSION: beams to every rack, a column of light, and the holograms
 *    pouring out. @see ascension-sequence
 * Nothing here is saved or clicked; it is how the town looks.
 */
import type { FarmDrone, FarmPad } from "../farms/farm-drones";
import { Graphics, Matrix, type Container } from "pixi.js";

import { NEIGHBOUR } from "../../iso/dir";
import { HEIGHT_UNIT, HH, HW } from "../iso";
import { idx, inBounds, structureAt, type Grid, type Structure } from "../grid";
import { structureDef } from "../structures/def";
import type { Masterplan } from "./masterplan/plan";
import { isPaved } from "../roads/mask";
import { powered as rackPowered } from "../projects/racks";
import { tankFor } from "../projects/cooling";
import { lookOf } from "../structures/projects/looks";
import { topOf } from "../structures/projects/schedule";
import type { Stage } from "../../state/ai-singularity.store";
import type { District } from "./district";
import { isDrinker } from "../../game/cooling";
import { RESERVOIR } from "./reservoir";
import type { Beats } from "./ascension-sequence";
import { drawAscension, type Creep } from "./ascension-fx";
import { makeLights } from "./ascension-lights";
import { spreadOf } from "../../game/ascension-hold";
import { NEUTRAL, rgbOf, type Hue } from "../../game/ai-colour";

/** Each stage's colour at its middle stance: green, through amber, to violet. The tool's green is also the player's own. */
export const STAGE_COLOUR: Record<Stage, number> = {
  tool: 0x3fe0a8, assistant: 0x8fe36a, colleague: 0xf2c230, manager: 0xf07a3a, overseer: 0xb44aff, ascension: 0xd8b4ff,
};

/**
 * THE AI'S COLOURS ON THE MAP, at its stance (red, free and machine; cyan,
 * held among people; violet in the middle): each stage its hue, paler and
 * greyer while it is a tool and full by the Overseer; its holograms the same
 * hue, light. @see game/ai-colour
 */
export type AiPalette = { stage: Record<Stage, number>; holo: number; ghost: number };
const STAGE_TONE: Record<Stage, [sat: number, light: number]> = {
  tool: [0.3, 64], assistant: [0.45, 63], colleague: [0.6, 62], manager: [0.8, 61], overseer: [1, 60], ascension: [1, 83],
};
const palettes = new Map<string, AiPalette>();
export function aiPalette(hue: Hue = NEUTRAL): AiPalette {
  const key = `${hue.h},${hue.s}`;
  let p = palettes.get(key);
  if (!p) {
    const stage = Object.fromEntries(Object.entries(STAGE_TONE).map(([k, [s, l]]) => [k, rgbOf({ h: hue.h, s: hue.s * s }, l)])) as Record<Stage, number>;
    p = { stage, holo: rgbOf({ h: hue.h, s: Math.min(100, hue.s + 10) }, 74), ghost: rgbOf(hue, 72) };
    palettes.set(key, p);
  }
  return p;
}
/** Holograms at most, and how fast they walk, tiles a second. */
export const HOLOGRAMS = 20;
const WALK = 0.7;

/** What the layer needs to know each frame. */
export type AiView = {
  stage: Stage;
  /** The meter, 0–100. */
  value: number;
  /** Agents running, and racks standing. */
  running: number;
  training: boolean;
  /** 0 by day, up to 1 at the darkest of night. */
  night: number;
  /** 0 until the Ascension sequence starts, rising to 1 at its height. @see ascension-sequence */
  ascension: number;
  /** The AI's colour where it stands. @see aiPalette, game/ai-colour */
  hue?: Hue;
  /** Where the Ascension sequence is, beat by beat, while it plays. @see beatsAt, drawAscension */
  beats?: Beats;
  /** Calm: nothing of the sequence flickers or beats. */
  calm?: boolean;
  /** The seals broken, and the share of the agents It holds: what of the Ascension is its. @see holdOnMap */
  it?: { broken: number; held: number };
  /** The screen's height and width, for the Ascension's sky. @see drawAscension */
  sky?: number;
  skyW?: number;
  /** Whether the map's own light carries the Ascension's; and whether a point is behind something built. @see drawAscension */
  lit?: boolean;
  hidden?: (u: number, v: number, z: number) => boolean;
  /** The AI's drones aloft, and whether each is scanning its spot. @see stepAi */
  drones?: readonly { x: number; y: number; scanning: boolean }[];
  /** A masterplan, to show as a ghost of the town to come: the editor's preview. */
  plan?: Masterplan | null;
  /** The masterplan's buildings shown as holograms, as `def@x,y`: the flat ghost leaves them out. */
  planHolos?: ReadonlySet<string>;
  /** How well the Data Centre is cooled, 0–1, and how full its tank is; both 1 by default. @see game/cooling */
  cooled?: number;
  tank?: number;
  /** THE COOLANT LOOP: whether the AI's drinkers share their water — drawn as a violet loop pulsing out to each. @see game/machine "coolant" */
  coolant?: boolean;
  /** Services a Holo-Concierge stands at, by their door's corner. @see game/machine "concierge" */
  concierges?: readonly { x: number; y: number }[];
  /** Loads flying to small sites with Drone Airlift: where each is. @see Airlift */
  airlifts?: readonly { x: number; y: number }[];
  /** AI mode's build drones, flying out or at work over what they build; and the port in the garage's yard. @see build-drones */
  buildDrones?: readonly { x: number; y: number; landed: boolean }[];
  dronePort?: { x: number; y: number } | null;
  /** Drone Farming: the drones over each farm, and the pads in their yards. @see farmDronesAt */
  farmDrones?: readonly FarmDrone[];
  farmPads?: readonly FarmPad[];
  /** Its drones' light, if not its own violet: the player's teal, while an inherited AI works for them. @see inherited */
  droneLight?: number;
  /** Where the AI takes over: a faint ring on the ground round it. @see aiDistrict */
  district?: District | null;
  /** What it has taken this company, each building's ground: outlined in its colour. @see aiTaken */
  taken?: readonly { x: number; y: number; w: number; h: number }[];
  /** The district's colour, if not its stage's: the player's teal, aligned. @see game/machine KEYSTONES */
  districtColour?: number;
  /** AIR-GAPPED: the Data Centre's links dark, no holograms — it hums alone. @see game/machine KEYSTONES */
  airGap?: boolean;
  /** What the arc is picking: a block or a site, outlined on the ground. @see questPickBox */
  pick?: { x: number; y: number; w: number; h: number } | null;
  /** The reservoirs it has dug, by their corner: a stone rim round each. @see world/ai/reservoir */
  reservoirs?: readonly { x: number; y: number }[];
};

/** A reservoir's stone rim. */
const RIM = 0xa8a29e;

/** The colour a Data Centre running dry turns. */
const HOT = 0xff5a2a;
/** Two colours mixed, `k` of the way from `a` to `b`. */
const mix = (a: number, b: number, k: number) => {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k) << s;
  return m(16) | m(8) | m(0);
};

type Hologram = { x: number; y: number; fx: number; fy: number; tx: number; ty: number; k: number; seed: number };

export type AiLayer = {
  draw: (g: Grid, sc: number, view: AiView, dt: number, now: number) => void;
  /** Nothing shown: the editor, or no game. */
  clear: () => void;
  destroy: () => void;
};

const DIRS = ["N", "E", "S", "W"] as const;
/** Points round the district's ring. */
const DISTRICT_SEGMENTS = 72;

/**
 * `above`, if given, is where the Ascension's light goes: over the night's
 * grade, so its white is white — kept on the map by the overlay's transform.
 */
export function createAiLayer(overlay: Container, above?: Container): AiLayer {
  const gfx = new Graphics();
  // (Drawn afresh every frame: batched, or on WebGPU none of it reaches the screen. cf. the other per-frame layers)
  gfx.context.batchMode = "batch";
  const scratch = new Matrix();
  /** Where the overlay is on the screen, worked out each frame for the Ascension's light. */
  const placed = new Matrix();
  gfx.eventMode = "none";
  gfx.zIndex = 996;
  overlay.addChild(gfx);
  // THE ASCENSION'S LIGHT, added onto what is under it. @see drawAscension
  const add = new Graphics();
  add.context.batchMode = "batch";
  add.eventMode = "none";
  add.blendMode = "add";
  add.zIndex = above ? 1e9 + 0.6 : 997;
  (above ?? overlay).addChild(add);
  // AND ITS SOFT LIGHT, under the lines: glows, shockwaves, the column. @see makeLights
  const lights = makeLights(above ?? overlay, add.zIndex - 0.1);
  let holos: Hologram[] = [];
  let dcTop: { def: string; z: number } | null = null;
  /** The streets its red has reached, kept while the seals, the town and the Data Centre stand as they did. */
  let crept: { key: string; cells: Creep[] } | null = null;

  const ground = (g: Grid, x: number, y: number) => (inBounds(g, x, y) ? g.height[idx(g, x, y)] : 0);
  const P = (sc: number, u: number, v: number, z: number): [number, number] =>
    [(u - v) * HW * sc, (u + v) * HH * sc - z * HEIGHT_UNIT * sc];

  /** A hologram's next tile: a paved neighbour, not back the way it came if it can help it. */
  const step = (g: Grid, h: Hologram) => {
    const opts = DIRS.map((d) => NEIGHBOUR[d]).map(([dx, dy]) => ({ x: h.tx + dx, y: h.ty + dy }))
      .filter((c) => isPaved(g, c.x, c.y));
    const fresh = opts.filter((c) => c.x !== h.fx || c.y !== h.fy);
    const pool = fresh.length ? fresh : opts;
    h.fx = h.tx; h.fy = h.ty;
    if (!pool.length) return;
    h.seed = (h.seed * 1664525 + 1013904223) >>> 0;
    const n = pool[h.seed % pool.length];
    h.tx = n.x; h.ty = n.y; h.k = 0;
  };

  /** The town to come: what is not built yet of the plan. */
  const drawPlan = (g: Grid, sc: number, plan: Masterplan, lot: number, holos?: ReadonlySet<string>) => {
    const tile = (x: number, y: number, z: number) =>
      [...P(sc, x - 0.5, y - 0.5, z), ...P(sc, x + 0.5, y - 0.5, z), ...P(sc, x + 0.5, y + 0.5, z), ...P(sc, x - 0.5, y + 0.5, z)];
    for (const s of plan.steps) {
      if (s.kind === "road") {
        for (let y = Math.min(s.from.y, s.to.y); y <= Math.max(s.from.y, s.to.y); y++) {
          for (let x = Math.min(s.from.x, s.to.x); x <= Math.max(s.from.x, s.to.x); x++) {
            if (!inBounds(g, x, y) || isPaved(g, x, y)) continue;
            gfx.poly(tile(x, y, ground(g, x, y)));
            gfx.fill({ color: 0x2b2f36, alpha: 0.45 });
          }
        }
        continue;
      }
      // TERRAFORMING hatched; what it will pull up or down, outlined red.
      if (s.kind === "level") {
        for (let y = Math.min(s.from.y, s.to.y); y <= Math.max(s.from.y, s.to.y); y++) {
          for (let x = Math.min(s.from.x, s.to.x); x <= Math.max(s.from.x, s.to.x); x++) {
            if (!inBounds(g, x, y) || g.height[idx(g, x, y)] === s.z) continue;
            const z = ground(g, x, y);
            gfx.moveTo(...P(sc, x - 0.4, y - 0.4, z)).lineTo(...P(sc, x + 0.4, y + 0.4, z));
            gfx.moveTo(...P(sc, x + 0.4, y - 0.4, z)).lineTo(...P(sc, x - 0.4, y + 0.4, z));
            gfx.stroke({ color: 0xb07a3c, width: Math.max(1, sc), alpha: 0.85 });
          }
        }
        continue;
      }
      if (s.kind === "lift" || s.kind === "clear") {
        const there = s.kind === "lift" ? isPaved(g, s.at.x, s.at.y) : structureAt(g, s.at.x, s.at.y) >= 0;
        if (!there) continue;
        gfx.poly(tile(s.at.x, s.at.y, ground(g, s.at.x, s.at.y)));
        gfx.stroke({ color: 0xef4444, width: Math.max(1, 1.5 * sc), alpha: 0.9 });
        continue;
      }
      const d = structureDef(s.def);
      if (!d || structureAt(g, s.at.x, s.at.y) >= 0 || holos?.has(`${s.def}@${s.at.x},${s.at.y}`)) continue;
      // Lots violet, the AI's own colour; offices blue; services gold. Outlined whole.
      const colour = s.def.startsWith("kit:") ? lot : s.def.startsWith("office") ? 0x4f8cff : 0xf2c230;
      const { w, h } = d.footprint;
      const z = ground(g, s.at.x, s.at.y);
      gfx.poly([...P(sc, s.at.x - 0.45, s.at.y - 0.45, z), ...P(sc, s.at.x + w - 0.55, s.at.y - 0.45, z), ...P(sc, s.at.x + w - 0.55, s.at.y + h - 0.55, z), ...P(sc, s.at.x - 0.45, s.at.y + h - 0.55, z)]);
      gfx.fill({ color: colour, alpha: 0.4 });
      gfx.stroke({ color: colour, width: Math.max(1, sc), alpha: 0.9 });
    }
  };

  return {
    draw: (g, sc, view, dt, now) => {
      const C = aiPalette(view.hue);
      gfx.clear();
      add.clear();
      // (From the parents as they stand, not `worldTransform`: that is the last render's, and wrong on lone frames — it flickered.)
      const onScreen = above ? overlay.getGlobalTransform(placed, false) : null;
      if (onScreen) add.setFromMatrix(onScreen);
      lights.begin(onScreen);
      const structures = [...g.structures.values()];
      // ITS DISTRICT, a faint ring on the ground in its stage's colour: where it takes over. @see aiDistrict
      if (view.district && Number.isFinite(view.district.r)) {
        const d = view.district, ring: number[] = [];
        for (let k = 0; k <= DISTRICT_SEGMENTS; k++) {
          const a = (k / DISTRICT_SEGMENTS) * Math.PI * 2;
          const u = d.cx + d.r * Math.cos(a), v = d.cy + d.r * Math.sin(a);
          ring.push(...P(sc, u, v, ground(g, Math.round(u), Math.round(v))));
        }
        const c = view.districtColour ?? C.stage[view.stage];
        gfx.poly(ring);
        gfx.fill({ color: c, alpha: 0.035 });
        gfx.poly(ring);
        gfx.stroke({ color: c, width: Math.max(1, 1.5 * sc), alpha: 0.4 });
      }
      // WHAT IT HAS TAKEN: each building's ground outlined in its colour, so its own read apart from yours. @see aiTaken
      if (view.taken?.length) {
        const c = view.districtColour ?? C.stage[view.stage];
        for (const t of view.taken) {
          const z = ground(g, t.x, t.y);
          gfx.poly([...P(sc, t.x - 0.5, t.y - 0.5, z), ...P(sc, t.x + t.w - 0.5, t.y - 0.5, z), ...P(sc, t.x + t.w - 0.5, t.y + t.h - 0.5, z), ...P(sc, t.x - 0.5, t.y + t.h - 0.5, z)]);
          gfx.fill({ color: c, alpha: 0.12 });
          gfx.stroke({ color: c, width: Math.max(1, 1.5 * sc), alpha: 0.7 });
        }
      }
      // WHAT THE ARC IS PICKING: its box on the ground, violet, filled faintly.
      if (view.pick) {
        const p = view.pick, z = ground(g, p.x + (p.w >> 1), p.y + (p.h >> 1));
        const box = [...P(sc, p.x - 0.5, p.y - 0.5, z), ...P(sc, p.x + p.w - 0.5, p.y - 0.5, z), ...P(sc, p.x + p.w - 0.5, p.y + p.h - 0.5, z), ...P(sc, p.x - 0.5, p.y + p.h - 0.5, z)];
        // Its outline two screen pixels wide however far out the map is: the layer is scaled with it.
        // Worked out now, not read from `worldTransform`, which is last frame's: a zoom drew it its old width.
        const px = 1 / Math.max(1e-3, Math.abs(gfx.getGlobalTransform(scratch, false).a));
        gfx.poly(box);
        gfx.fill({ color: C.stage.overseer, alpha: 0.2 });
        gfx.poly(box);
        gfx.stroke({ color: C.stage.overseer, width: 2 * px, alpha: 0.95 });
      }
      // ITS RESERVOIRS, a stone rim on the ring round each basin: built, not a puddle. @see digReservoir
      for (const r of view.reservoirs ?? []) {
        const z = ground(g, r.x - 1, r.y - 1);
        const band = (u0: number, v0: number, u1: number, v1: number) => {
          gfx.poly([...P(sc, u0, v0, z), ...P(sc, u1, v0, z), ...P(sc, u1, v1, z), ...P(sc, u0, v1, z)]);
          gfx.fill({ color: RIM, alpha: 0.85 });
        };
        const lo = -1.4, hi = RESERVOIR + 0.4, inLo = -0.5, inHi = RESERVOIR - 0.5;
        band(r.x + lo, r.y + lo, r.x + hi, r.y + inLo);
        band(r.x + lo, r.y + inHi, r.x + hi, r.y + hi);
        band(r.x + lo, r.y + inLo, r.x + inLo, r.y + inHi);
        band(r.x + inHi, r.y + inLo, r.x + hi, r.y + inHi);
      }
      // THE MASTERPLAN: planned streets outlined, planned buildings a tint on the ground.
      if (view.plan) drawPlan(g, sc, view.plan, C.ghost, view.planHolos);
      {
      const t = now / 1000;
      // DRONE FARMING (before the Data Centre's, which a map may not have): a pad in each farm's yard, its dish pulsing as it sends; the drones low over the fields —
      // a mist behind them in spring, a scan line under them over a harvest, a crate home after. @see farmDronesAt
      const VIOLET = C.stage.overseer;
      for (const p of view.farmPads ?? []) {
        const z = ground(g, Math.round(p.x), Math.round(p.y));
        const [px, py] = P(sc, p.x, p.y, z + 0.1);
        gfx.ellipse(px, py, 9 * sc, 4.5 * sc);
        gfx.fill({ color: 0x1b1530, alpha: 0.85 });
        gfx.ellipse(px, py, 7 * sc, 3.5 * sc);
        gfx.stroke({ color: VIOLET, width: Math.max(1, 0.6 * sc), alpha: 0.5 + 0.2 * Math.sin(t * 2) });
        // The uplink dish, on a mast by the pad.
        const [dx, dy] = P(sc, p.x + 0.22, p.y - 0.18, z + 0.1);
        gfx.moveTo(dx, dy).lineTo(dx, dy - 5 * sc);
        gfx.stroke({ color: 0x8a86a0, width: Math.max(1, 0.6 * sc), alpha: 0.9 });
        gfx.ellipse(dx, dy - 5.5 * sc, 2 * sc, 1.2 * sc);
        gfx.fill({ color: 0xd8d4e6, alpha: 0.95 });
        if (p.uplink > 0) {
          gfx.circle(dx, dy - 5.5 * sc, (2 + 6 * p.uplink) * sc);
          gfx.stroke({ color: VIOLET, width: Math.max(1, 0.8 * sc), alpha: 0.7 * (1 - p.uplink) + 0.2 });
        }
      }
      for (const [k, d] of (view.farmDrones ?? []).entries()) {
        const z = ground(g, Math.round(d.x), Math.round(d.y));
        const rest = d.doing === "rest";
        const hover = (rest ? 0.3 : 2.2) + (rest ? 0 : Math.sin(t * 6 + k) * 0.1);
        const [x, y] = P(sc, d.x, d.y, z + hover);
        const [sx, sy] = P(sc, d.x, d.y, z);
        // (As big as a build drone: low over a field it must read at a glance.)
        const S = 1.3 * sc;
        if (!rest) {
          gfx.ellipse(sx, sy, 6 * S, 2.2 * S);
          gfx.fill({ color: 0x000000, alpha: 0.15 });
        }
        if (d.doing === "sweep") {
          // THE SCAN LINE: a thin violet bar across the row under it.
          const [ax, ay] = P(sc, d.x, d.y - 0.6, z + 0.05), [bx, by] = P(sc, d.x, d.y + 0.6, z + 0.05);
          gfx.poly([x - 1 * S, y + 1 * S, x + 1 * S, y + 1 * S, bx, by, ax, ay]);
          gfx.fill({ color: VIOLET, alpha: 0.16 + 0.08 * Math.sin(t * 12 + k) });
          gfx.moveTo(ax, ay).lineTo(bx, by);
          gfx.stroke({ color: VIOLET, width: Math.max(1, 0.9 * sc), alpha: 0.75 });
        } else if (d.doing === "spray") {
          // THE MIST: a faint fan under it, drifting.
          gfx.ellipse(sx, sy - 1.5 * S, 7 * S, 2.6 * S);
          gfx.fill({ color: 0xe8f2ff, alpha: 0.16 + 0.06 * Math.sin(t * 8 + k) });
        } else if (d.doing === "carry") {
          gfx.moveTo(x, y).lineTo(x, y + 4 * S);
          gfx.stroke({ color: 0x2a2440, width: Math.max(1, 0.5 * S), alpha: 0.9 });
          gfx.rect(x - 2.5 * S, y + 4 * S, 5 * S, 3.5 * S);
          gfx.fill({ color: 0x9a7b4f, alpha: 1 });
        }
        gfx.rect(x - 5 * S, y - 1 * S, 10 * S, 2 * S);
        gfx.fill({ color: 0x1b1530, alpha: 0.95 });
        for (const [dx, dy] of [[-5, -1.8], [5, -1.8], [-3.8, 1.1], [3.8, 1.1]]) {
          gfx.ellipse(x + dx * S, y + dy * S, 2.4 * S, 0.7 * S);
          gfx.fill({ color: 0x8a86a0, alpha: rest ? 0.6 : 0.5 + 0.3 * Math.sin(t * 40 + dx) });
        }
        gfx.circle(x, y, 1 * S);
        gfx.fill({ color: VIOLET, alpha: rest ? 0.5 : 0.95 });
      }

      }
      // WHAT FLIES AND STANDS IN AI MODE, drawn with a Data Centre or without: none of it comes from one.
      const flying = () => {
      const t = now / 1000;
      // THE DRONES: a dark body and a violet light, high up; a beam down while they scan.
      for (const [k, d] of (view.drones ?? []).entries()) {
        const z = ground(g, Math.round(d.x), Math.round(d.y));
        const hover = 5 + Math.sin(t * 6 + k) * 0.15;
        const [x, y] = P(sc, d.x, d.y, z + hover);
        if (d.scanning) {
          const [bx, by] = P(sc, d.x, d.y, z);
          gfx.poly([x - 2 * sc, y, x + 2 * sc, y, bx + 14 * sc, by, bx - 14 * sc, by]);
          gfx.fill({ color: view.droneLight ?? C.stage.overseer, alpha: 0.18 + 0.12 * Math.sin(t * 10) });
        }
        gfx.ellipse(x, y, 6 * sc, 2.4 * sc);
        gfx.fill({ color: 0x1b1530, alpha: 0.95 });
        for (const s of [-1, 1]) {
          gfx.ellipse(x + s * 6 * sc, y - 1.5 * sc, 3.5 * sc, 1 * sc);
          gfx.fill({ color: 0x8a86a0, alpha: 0.5 + 0.3 * Math.sin(t * 40 + s) });
        }
        gfx.circle(x, y - 0.5 * sc, 1.4 * sc);
        gfx.fill({ color: view.droneLight ?? C.stage.overseer, alpha: 0.9 });
      }

      // THE HOLO-CONCIERGES, one at each service's door: a violet figure of
      // light, flickering a little, its head turning to passers-by.
      for (const [k, c] of (view.concierges ?? []).entries()) {
        const z = ground(g, c.x, c.y);
        const flick = 0.55 + 0.25 * Math.sin(t * 7 + k * 3.1);
        const [fx, fy] = P(sc, c.x, c.y, z);
        gfx.ellipse(fx, fy, 3 * sc, 1.2 * sc);
        gfx.fill({ color: C.stage.overseer, alpha: 0.35 });
        gfx.rect(fx - 1.3 * sc, fy - 7 * sc, 2.6 * sc, 6.5 * sc);
        gfx.fill({ color: C.stage.ascension, alpha: flick });
        gfx.circle(fx + Math.sin(t * 0.8 + k) * 0.4 * sc, fy - 8.6 * sc, 1.5 * sc);
        gfx.fill({ color: C.stage.ascension, alpha: flick });
      }

      // THE CARGO DRONES of Drone Airlift: four rotors, a crate swinging on a
      // tether under them, their shadow tracking along the ground. @see Airlift
      for (const [k, a] of (view.airlifts ?? []).entries()) {
        const z = ground(g, Math.round(a.x), Math.round(a.y));
        const hover = 6.5 + Math.sin(t * 5 + k) * 0.12, sway = Math.sin(t * 3 + k * 1.7) * 0.6;
        const [x, y] = P(sc, a.x, a.y, z + hover);
        // Heavy-lift: half as big again as the AI's own drones.
        const S = 1.5 * sc;
        const [sx, sy] = P(sc, a.x, a.y, z);
        gfx.ellipse(sx, sy, 8 * S, 3 * S);
        gfx.fill({ color: 0x000000, alpha: 0.18 });
        const cy = y + 9 * S;
        gfx.moveTo(x, y).lineTo(x + sway * S, cy);
        gfx.stroke({ color: 0x2a2440, width: Math.max(1, 0.6 * S), alpha: 0.9 });
        gfx.rect(x + sway * S - 3 * S, cy, 6 * S, 4.5 * S);
        gfx.fill({ color: 0x9a7b4f, alpha: 1 });
        gfx.rect(x - 7 * S, y - 1.4 * S, 14 * S, 2.8 * S);
        gfx.fill({ color: 0x1b1530, alpha: 0.95 });
        for (const [dx, dy] of [[-7, -2.5], [7, -2.5], [-5, 1.5], [5, 1.5]]) {
          gfx.ellipse(x + dx * S, y + dy * S, 3.2 * S, 0.9 * S);
          gfx.fill({ color: 0x8a86a0, alpha: 0.5 + 0.3 * Math.sin(t * 40 + dx) });
        }
        gfx.circle(x, y, 1.3 * S);
        gfx.fill({ color: C.stage.overseer, alpha: 0.9 });
      }

      // THE DRONE PORT, in the garage's yard: a pad, its ring lit. @see build-drones
      if (view.dronePort) {
        const p = view.dronePort, z = ground(g, Math.round(p.x), Math.round(p.y));
        const [px, py] = P(sc, p.x, p.y, z + 0.05);
        gfx.ellipse(px, py, 9 * sc, 4.5 * sc);
        gfx.fill({ color: 0x1b1530, alpha: 0.9 });
        gfx.ellipse(px, py, 7 * sc, 3.5 * sc);
        gfx.stroke({ color: STAGE_COLOUR.tool, width: Math.max(1, 0.8 * sc), alpha: 0.6 + 0.3 * Math.sin(t * 2) });
        gfx.rect(px - 2.5 * sc, py - 0.4 * sc, 5 * sc, 0.8 * sc);
        gfx.fill({ color: STAGE_COLOUR.tool, alpha: 0.8 });
      }
      // ITS BUILD DRONES: out to the work, then low over it, a beam down while it goes up.
      for (const [k, a] of (view.buildDrones ?? []).entries()) {
        const z = ground(g, Math.round(a.x), Math.round(a.y));
        const hover = (a.landed ? 4 : 6.5) + Math.sin(t * 5 + k) * 0.12;
        const [x, y] = P(sc, a.x, a.y, z + hover);
        const S = 1.2 * sc;
        const [sx, sy] = P(sc, a.x, a.y, z);
        gfx.ellipse(sx, sy, 7 * S, 2.6 * S);
        gfx.fill({ color: 0x000000, alpha: 0.18 });
        if (a.landed) {
          gfx.poly([x - 1.5 * S, y + 1.5 * S, x + 1.5 * S, y + 1.5 * S, sx + 6 * S, sy, sx - 6 * S, sy]);
          gfx.fill({ color: STAGE_COLOUR.tool, alpha: 0.18 + 0.1 * Math.sin(t * 9 + k) });
        }
        gfx.rect(x - 6 * S, y - 1.2 * S, 12 * S, 2.4 * S);
        gfx.fill({ color: 0x1b1530, alpha: 0.95 });
        for (const [dx, dy] of [[-6, -2.2], [6, -2.2], [-4.5, 1.3], [4.5, 1.3]]) {
          gfx.ellipse(x + dx * S, y + dy * S, 2.8 * S, 0.8 * S);
          gfx.fill({ color: 0x8a86a0, alpha: 0.5 + 0.3 * Math.sin(t * 40 + dx) });
        }
        gfx.circle(x, y, 1.2 * S);
        gfx.fill({ color: STAGE_COLOUR.tool, alpha: 0.95 });
      }
      };
      const dc = structures.find((s) => s.def === "datacentre" && !s.build);
      if (!dc) { holos = []; flying(); return; }
      if (!dcTop || dcTop.def !== dc.def) dcTop = { def: dc.def, z: topOf(lookOf(dc.def, { w: dc.w, h: dc.h })) };
      const t = now / 1000;
      const asc = view.ascension;
      // RUNNING DRY it turns orange-red, and pulses slow, as if labouring; its links dim. @see game/cooling
      const cooled = asc > 0 ? 1 : Math.max(0, Math.min(1, view.cooled ?? 1));
      const heat = (1 - cooled) * (0.75 + 0.25 * Math.sin(t * 1.2));
      const colour = heat > 0.01 ? mix(C.stage[view.stage], HOT, heat) : C.stage[view.stage];
      const base = ground(g, dc.x, dc.y);
      const cu = dc.x - 0.5 + dc.w / 2, cv = dc.y - 0.5 + dc.h / 2;

      // THE GLOW round its foot: brighter at night, as the meter rises, and at the Ascension.
      const glow = Math.min(0.85, (0.12 + 0.35 * view.night + 0.25 * (view.value / 100)) * (0.85 + 0.15 * Math.sin(t * 2)) + asc * 0.5);
      // Close round its footprint: drawn over everything, a wide one tints the houses beside it.
      for (const [r, a] of [[0.35, 0.35], [0.2, 0.6], [0.08, 1]] as const) {
        const ru = dc.w / 2 + r, rv = dc.h / 2 + r;
        gfx.poly([...P(sc, cu - ru, cv - rv, base), ...P(sc, cu + ru, cv - rv, base), ...P(sc, cu + ru, cv + rv, base), ...P(sc, cu - ru, cv + rv, base)]);
        gfx.fill({ color: colour, alpha: glow * a * 0.5 });
      }
      const roof = base + dcTop.z;

      // ITS STATUS LIGHTS: a ring round the roof's edge in the stage's colour, pulsing.
      {
        const u0 = dc.x - 0.5 + 0.15, v0 = dc.y - 0.5 + 0.15, u1 = dc.x - 0.5 + dc.w - 0.15, v1 = dc.y - 0.5 + dc.h - 0.15;
        gfx.poly([...P(sc, u0, v0, roof), ...P(sc, u1, v0, roof), ...P(sc, u1, v1, roof), ...P(sc, u0, v1, roof)]);
        gfx.stroke({ color: colour, width: Math.max(1.5, 2.5 * sc), alpha: 0.55 + 0.35 * Math.sin(t * 3) });
      }

      // HEAT over it while it trains: wavering lines rising off the roof.
      if (view.training) {
        for (let k = 0; k < 5; k++) {
          const u = cu - dc.w / 2 + ((k + 0.5) / 5) * dc.w;
          const rise = (t * 0.8 + k * 0.37) % 1;
          const [x0, y0] = P(sc, u, cv, roof + rise * 3);
          gfx.moveTo(x0, y0);
          for (let s = 1; s <= 6; s++) {
            const [x, y] = P(sc, u + Math.sin(t * 4 + s + k) * 0.06, cv, roof + rise * 3 + s * 0.35);
            gfx.lineTo(x, y);
          }
          gfx.stroke({ color: 0xffd2a0, width: Math.max(1, 1.5 * sc), alpha: 0.35 * (1 - rise) });
        }
      }

      // VAPOUR off the roof while it is cooled with water to spare: thin puffs, rising and fading.
      if (cooled > 0.95 && (view.tank ?? 1) > 0.5 && asc === 0) {
        for (let k = 0; k < 3; k++) {
          const rise = (t * 0.3 + k / 3) % 1;
          const [x, y] = P(sc, cu + (k - 1) * 0.35, cv, roof + 0.4 + rise * 2.5);
          gfx.circle(x, y, (3 + rise * 6) * sc);
          gfx.fill({ color: 0xe8eef4, alpha: 0.28 * (1 - rise) });
        }
      }

      // THE AI'S OWN, RUNNING DRY: an orange outline on the ground, flickering. @see game/cooling
      for (const s of structures) {
        if (s.build || (s.def !== "gpu-farm" && s.def !== "ai-node" && s.def !== "compute-spire")) continue;
        const share = tankFor(s.id)?.share ?? 1;
        if (share > 0.6) continue;
        const on = Math.sin(t * 11 + s.id) > 0 ? 1 : 0.35;
        const z = ground(g, s.x, s.y);
        gfx.poly([...P(sc, s.x - 0.5, s.y - 0.5, z), ...P(sc, s.x + s.w - 0.5, s.y - 0.5, z), ...P(sc, s.x + s.w - 0.5, s.y + s.h - 0.5, z), ...P(sc, s.x - 0.5, s.y + s.h - 0.5, z)]);
        gfx.stroke({ color: HOT, width: Math.max(1, 1.5 * sc), alpha: (0.9 - share) * on });
      }

      // DATA LINKS to every rack: a faint line, and light running out along it.
      const racks = view.airGap ? [] : structures.filter((s) => s.def === "rack" && !s.build);
      const from = P(sc, cu, cv, roof + 0.3);
      for (const [k, r] of (asc > 0 && view.beats ? [] : racks).entries()) {
        const on = rackPowered(g, r);
        const to = P(sc, r.x, r.y, ground(g, r.x, r.y) + 2.2);
        const flick = on ? 1 : 0.4 + 0.6 * (Math.sin(t * 13 + k * 2.1) > 0.3 ? 1 : 0.2);
        gfx.moveTo(from[0], from[1]).lineTo(to[0], to[1]);
        gfx.stroke({ color: colour, width: Math.max(1, (1 + asc * 3) * sc), alpha: (0.18 + asc * 0.5) * flick * (0.4 + 0.6 * cooled) });
        if (view.running > 0 || asc > 0) {
          for (let p = 0; p < 3; p++) {
            const f = (t * (0.35 + asc) + p / 3 + k * 0.13) % 1;
            gfx.circle(from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, Math.max(1.2, 2.2 * sc));
            gfx.fill({ color: 0xffffff, alpha: 0.7 * flick * (0.4 + 0.6 * cooled) });
          }
        }
      }

      // THE COOLANT LOOP: low along the ground to every drinker, violet, a
      // slow pulse travelling out along it. @see view.coolant
      if (view.coolant) {
        const base = P(sc, cu, cv, ground(g, Math.round(cu), Math.round(cv)) + 0.2);
        const drinkers = structures.filter((s) => !s.build && s !== dc && isDrinker(s.def));
        for (const [k, s] of drinkers.entries()) {
          const to = P(sc, s.x + (s.w - 1) / 2, s.y + (s.h - 1) / 2, ground(g, s.x, s.y) + 0.2);
          gfx.moveTo(base[0], base[1]).lineTo(to[0], to[1]);
          gfx.stroke({ color: C.stage.overseer, width: Math.max(1, 1.6 * sc), alpha: 0.35 });
          const f = (t * 0.25 + k * 0.17) % 1;
          gfx.circle(base[0] + (to[0] - base[0]) * f, base[1] + (to[1] - base[1]) * f, Math.max(1.4, 2.6 * sc));
          gfx.fill({ color: C.stage.ascension, alpha: 0.8 });
        }
      }

      // THE ASCENSION, beat by beat, while its sequence plays. @see drawAscension
      if (asc > 0 && view.beats) {
        const owned = ["rack", "gpu-farm", "ai-node", "compute-spire", "lattice", "monolith"];
        const spot = (s: Structure, dz: number) => ({ u: s.x - 0.5 + s.w / 2, v: s.y - 0.5 + s.h / 2, z: ground(g, s.x, s.y) + dz });
        const all = structures.filter((s) => !s.build && s !== dc && !owned.includes(s.def));
        // WHAT IS ITS: the streets its red has run down from the Data Centre, as far as the seals broken let it; and
        // the buildings it has taken, by what each broken seal was — the rest by lot. @see spreadOf, TAKES
        const its = view.it && view.it.broken > 0 ? view.it : null;
        const mine = (s: Structure) => !!its && (TAKES.some(([n, re]) => its.broken >= n && re.test(s.def)) || lot(s.x * 31 + s.y * 17) < its.broken * 0.06);
        const others = its ? all.filter((s) => !mine(s)) : all;
        const reach = its ? spreadOf(its.broken) * Math.hypot(Math.max(cu, g.w - cu), Math.max(cv, g.h - cv)) : 0;
        if (its) {
          const key = `${its.broken}|${structures.length}|${dc.x},${dc.y}`;
          if (crept?.key !== key) {
            const cells: Creep[] = [];
            const R = Math.ceil(reach);
            for (let y = Math.max(0, Math.floor(cv - R)); y <= Math.min(g.h - 1, Math.ceil(cv + R)); y++) {
              for (let x = Math.max(0, Math.floor(cu - R)); x <= Math.min(g.w - 1, Math.ceil(cu + R)); x++) {
                const d = Math.hypot(x - cu, y - cv);
                if (d <= reach && isPaved(g, x, y)) cells.push({ u: x, v: y, z: ground(g, x, y) + 0.05, d });
              }
            }
            const skip = Math.max(1, Math.ceil(cells.length / CREEP_MOST));
            crept = { key, cells: cells.filter((_, k) => k % skip === 0).sort((a, b) => a.d - b.d) };
          }
        }
        const every = Math.max(1, Math.ceil(others.length / 140));
        const zoomed = Math.max(1e-3, onScreen ? Math.hypot(onScreen.c, onScreen.d) : 1);
        drawAscension({
          gfx, add, lights, lit: view.lit, hidden: view.hidden, sc, t, beats: view.beats, calm: view.calm, hue: view.hue, sky: (view.sky ?? 700) / zoomed, wide: (view.skyW ?? 1200) / zoomed, P: (u, v, z) => P(sc, u, v, z),
          town: others.filter((_, k) => k % every === 0).map((s) => spot(s, 1.5)),
          dc: { u: cu, v: cv, base, roof, w: dc.w, h: dc.h },
          racks: racks.map((r) => spot(r, 2.2)).sort((a, b) => Math.hypot(a.u - cu, a.v - cv) - Math.hypot(b.u - cu, b.v - cv)),
          owned: structures.filter((s) => !s.build && s !== dc && owned.includes(s.def)).map((s) => spot(s, 1)),
          it: its ? { broken: its.broken, held: its.held, reach, creep: crept?.cells ?? [], taken: all.filter(mine).slice(0, TAKEN_MOST).map((s) => spot(s, 2.5)) } : undefined,
        });
      } else if (asc > 0) {
        const [x, y] = P(sc, cu, cv, roof);
        const w = (12 + 30 * asc) * sc;
        gfx.poly([x - w / 2, y, x + w / 2, y, x + w / 4, y - 2000 * sc, x - w / 4, y - 2000 * sc]);
        gfx.fill({ color: C.stage.ascension, alpha: 0.25 + 0.4 * asc });
      }

      flying();

      // HOLOGRAMS: one a rack from the Assistant on, more at the Ascension.
      const want = view.airGap || (view.stage === "tool" && asc === 0) ? 0 : Math.min(HOLOGRAMS, Math.max(1, racks.length) * (asc > 0 ? 3 : 1));
      while (holos.length > want) holos.pop();
      while (holos.length < want) {
        const r = racks.length ? racks[holos.length % racks.length] : dc;
        const start = nearestRoad(g, r);
        if (!start) break;
        const h: Hologram = { x: start.x, y: start.y, fx: start.x, fy: start.y, tx: start.x, ty: start.y, k: 1, seed: holos.length * 977 + 13 };
        step(g, h);
        holos.push(h);
      }
      const strange = view.stage === "overseer" || view.stage === "ascension" || asc > 0;
      const standing = view.stage === "overseer" && asc === 0;
      for (const [k, h] of holos.entries()) {
        if (!standing) {
          h.k += (WALK * dt);
          if (h.k >= 1) step(g, h);
        }
        const u = h.fx + (h.tx - h.fx) * Math.min(1, h.k), v = h.fy + (h.ty - h.fy) * Math.min(1, h.k);
        const z = ground(g, Math.round(u), Math.round(v));
        const [x, y] = P(sc, u, v, z);
        const glitch = strange && Math.sin(t * 17 + k * 3.3) > 0.85 ? (Math.sin(t * 91 + k) * 4) * sc : 0;
        const tall = (strange ? 1.25 : 1) * sc;
        const a = 0.45 + 0.15 * Math.sin(t * 5 + k);
        gfx.roundRect(x - 2.5 * sc + glitch, y - 15 * tall, 5 * sc, 11 * tall, 2 * sc);
        gfx.fill({ color: C.holo, alpha: a });
        gfx.circle(x + glitch, y - 18 * tall, 2.6 * sc);
        gfx.fill({ color: C.holo, alpha: a + 0.1 });
        gfx.ellipse(x, y, 4 * sc, 1.6 * sc);
        gfx.fill({ color: C.holo, alpha: 0.18 });
      }
    },
    clear: () => { gfx.clear(); add.clear(); lights.clear(); holos = []; },
    destroy: () => { gfx.parent?.removeChild(gfx); gfx.destroy(); add.parent?.removeChild(add); add.destroy(); lights.destroy(); },
  };
}

/** Street tiles its red is drawn on at most, and buildings barred at most. */
const CREEP_MOST = 500;
const TAKEN_MOST = 90;
/** What a broken seal takes on the map, by the building's kind: the data, the billing, the coolant, the switch. */
const TAKES: readonly (readonly [number, RegExp])[] = [
  [3, /office|studio|lab|library|school/],
  [4, /bank|shop|store|market|mall/],
  [5, /cool|water|reservoir|tower|pump/],
  [7, /power|plant|solar|substation|generator|turbine/],
];
/** A steady lot from a seed, 0–1. */
const lot = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** The road tile nearest a building, by a search out from it. */
function nearestRoad(g: Grid, s: Structure): { x: number; y: number } | null {
  for (let r = 1; r < 8; r++) {
    for (let y = s.y - r; y <= s.y + s.h - 1 + r; y++) {
      for (let x = s.x - r; x <= s.x + s.w - 1 + r; x++) {
        if (isPaved(g, x, y)) return { x, y };
      }
    }
  }
  return null;
}
