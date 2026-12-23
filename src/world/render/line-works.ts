/**
 * World v2 — A LINE BEING LAID, on the map: a main, a sewer, a channel, as
 * far as each of its trades has got. @see lines/jobs
 *
 *  - A SEWER: a trench cut by a digger that backs along the line ahead of it,
 *    its spoil in a ridge beside; the pipe down in it; the ground made good
 *    behind, a scar of turned earth till the job is done.
 *  - A MAIN: the pipe itself, real, a length at a time (the mains' own layer
 *    draws it); here the work — its line pegged out ahead, a digger lowering
 *    the next length in slings, a lorry with the rest, welders at the joint.
 *  - A CHANNEL: a dredger working along it, the water muddied where it is.
 *  - A BUILDING BEING PULLED DOWN: taped off, a digger at its front, dust over it, rubble at its foot.
 *
 * What is on the ground is drawn again only as a trade moves on; the machines
 * are units of the vehicles' sheet, moved by transform. @see plant-kit
 */
import { drawnHeight } from "./drawn";
import { groundMode } from "./ground-mode";
import { Container, Graphics, Sprite, type Geometry, type Mesh, type Renderer, type Shader } from "pixi.js";

import { bakedCars, loadCarSprites, type CarSprites } from "../agents/cars/car-sheet";
import { bakedPeople, peopleLoaded, peopleSprites, posePerson } from "../agents/people/people-sheet";
import { idx, type Grid } from "../grid";
import { HEIGHT_UNIT, HH, HW, bandOf } from "../iso";
import { LINE_CREWS, LINE_LAYS, LINE_STAGES, MAIN, RAZE_PLANT, SEWER, alongLine, lineFront, lineRaw, type LineCrew, type LineJob } from "../lines/jobs";
import { PLANT_COLOUR, type Plant, type PlantKind } from "../fleet/plant";
import { YARDS } from "../lines/line-loads";
import { YARD_BAY, YARD_CRANE, YARD_STACKS, hasYard, inYard, yardStep, yardTurned } from "../landmarks/yard";
import { getTown } from "../../state/world.store";
import { PIPE_EMPTY_COLOUR } from "../agents/cars/fleet";
import type { BandLayer } from "./bands";
import { bakedProps, propSprite, propSprites, propsLoaded } from "../props/props-sheet";
import { BLUE, DIG, DIG_ALL, DRUM, M, T, YELLOW, PARK_TURN, follow, makeUnit, swing, mixerLook, poseUnit, shuttled, type Standing, type Unit } from "./plant-kit";
import { kerbSpot } from "./kerb-spots";
import { RAZE, createRazeFx } from "./raze-fx";
import { shownStructures } from "../structures/layer";
import { walkRound, type Walker } from "./road-plant";
import { destroyPipeDrawable, pipeDrawable } from "./pipe-gpu";
import { BEND_R, CHEEK, CONCRETE, FLANGE_R, FLANGE_T, MATERIAL, SADDLE, ZT, box as meshBox, darker, disc, elbowPath, flange, quad as meshQuad, footing, made, pipeMesh, solid, sweep, tube as meshTube } from "./pipe-mesh";
import { CRANE_LOOKS, CRANE_REACH, SPOIL_LOOKS, craneTip } from "../agents/cars/models";

/** How high a main's middle lies off the ground, half steps. @see mains-layer LIFT */
const LIFT = 1.1;
const SKIN = 0xd9a47a, LEGS = 0x3a4a63;
/** A main's tube: its radius, tiles and half steps; its steel. @see mains-layer TUBE_R, STEEL */
const TUBE_R = 0.09 / Math.SQRT2, STEEL = 0xa6a9aa;
/** How long a length of pipe is as it comes off the lorry, tiles: two to a tile of main. */
/** A job's machines by the mover that brings them: which of its units each is. @see LINE_PLANT */
const PLANT_UNIT: Readonly<Record<string, PlantKind>> = { crane: "crane", mixer: "mixer", footer: "loader", digger: "loader", filler: "loader", roller: "loader", welder: "pickup", low0: "loader", low1: "loader", low2: "loader" };
const PLANT_PAINT = PLANT_COLOUR;
/** The tracked ones, in the order their crew's low-loaders take them home: the footings' digger, the trench's; the fill's digger and roller. */
const LOADER_IDX: Readonly<Record<string, number>> = { footer: 0, digger: 0, filler: 0, roller: 1 };
/** Each machine's crew, by the kind of line. @see lines/jobs LINE_CREWS */
const UNIT_CREW: Readonly<Record<"main" | "sewer", Readonly<Record<string, LineCrew>>>> = {
  main: { footer: "footing", mixer: "footing", crane: "laying", welder: "laying" },
  sewer: { digger: "trench", crane: "laying", welder: "laying", filler: "fill", roller: "fill" },
};
/** Tiles a second a machine makes across a job. */
const PLANT_SPEED = 1.8;
const LENGTH = 0.46;
/**
 * THE INSIDE OF A LOOSE LENGTH, SEEN IN AT ITS END — what is really there. A length is a tube with a wall: at its
 * near end, at (`cu`, `cv`) and running back along -u or -v, the END OF THE WALL, a ring of its own metal inside
 * the flange; and through the hole, THE FAR SIDE OF ITS BORE — the inner wall, facing in, lit as the rest is — as
 * far along it as can be seen past the near rim from where the camera stands, darker the deeper in. (The camera
 * looks down a line (1, 1, 4·ZT): across a tube along u that is (0, 1, 4·ZT), and a point of the far wall is
 * seen to a depth of twice its distance from that rim, over the slope of the line of sight.)
 */
function bore(m: ReturnType<typeof pipeMesh>, scale: number, cu: number, cv: number, alongU: boolean, look: PipeStuff) {
  const WALL = 0.9, ri = look.r * WALL, face = FLANGE_T / 2 - 0.0008, N = 16, BANDS = [0, 0.3, 0.62, 1], TONE = [0.7, 0.48, 0.3];
  // Across the tube: its other level axis, and up. The line of sight, across it; and its slope to the tube's axis.
  const up = 4 * ZT, k = Math.hypot(1, up), cx = 1 / k, cz = up / k;
  const at = (phi: number, t: number): [number, number, number] => {
    const a = Math.cos(phi) * ri, z = Math.sin(phi) * ri;
    return alongU ? [cu + face - t, cv + a, z] : [cu + a, cv + face - t, z];
  };
  made(look.mat, () => {
    for (let q = 0; q < N; q++) {
      // (Round the far half only: where the wall faces back at the camera.)
      const p0 = Math.atan2(cz, cx) + Math.PI / 2 + (Math.PI * q) / N, p1 = p0 + Math.PI / N, pm = (p0 + p1) / 2;
      const deep = (phi: number) => Math.max(0, (-2 * ri * (Math.cos(phi) * cx + Math.sin(phi) * cz)) / k);
      const nx = -Math.cos(pm), nz = -Math.sin(pm);
      for (let b = 0; b < 3; b++) {
        const a0 = at(p0, deep(p0) * BANDS[b]), a1 = at(p1, deep(p1) * BANDS[b]), b1 = at(p1, deep(p1) * BANDS[b + 1]), b0 = at(p0, deep(p0) * BANDS[b + 1]);
        meshQuad(m, scale, [a0, a1, b1, b0], alongU ? 0 : nx, alongU ? nx : 0, nz, solid(darker(look.colour, TONE[b])));
      }
    }
  });
  made(MATERIAL.plain, () => disc(m, scale, cu + (alongU ? face : 0), cv + (alongU ? 0 : face), 0, alongU ? 1 : 0, alongU ? 0 : 1, ri, look.r * 1.02, solid(darker(look.colour, 0.86)), 16));
}
/**
 * A LOOSE LENGTH OF MAIN, as the main itself is made: the very tube — its steel, its welds and seams, lit as it is —
 * a flange at each end, about its own middle and lying along u or along v. Moved by its place; made again only for
 * another scale. @see pipe-mesh, mains-layer
 */
function lengthMesh(alongU: boolean, scale: number, look: PipeStuff): Mesh<Geometry, Shader> {
  const m = pipeMesh(), du = alongU ? 1 : 0, dv = alongU ? 0 : 1, h = LENGTH / 2;
  // FAR TO NEAR, each drawn over the last: the flange at its far end, which the tube stands in front of; the tube,
  // out of that flange's face; the inside of its bore; and the flange at its near end, round the hole.
  const back = FLANGE_T / 2;
  flange(m, scale, -du * h, -dv * h, 0, du, dv, look.r, look.colour, 14, true, false);
  made(look.mat, () => meshTube(m, scale, -du * (h - back), -dv * (h - back), 0, du * h, dv * h, 0, look.r, solid(look.colour), 14));
  bore(m, scale, du * h, dv * h, alongU, look);
  flange(m, scale, du * h, dv * h, 0, du, dv, look.r, look.colour, 14, true, false);
  return pipeDrawable(m);
}
/**
 * A LOOSE ELBOW, as a main's bend is made: the very sweep of a cell's bend (@see pipe-mesh `bendPath`) from the face
 * it comes in at (`a`, the way to the cell before) to the face it leaves by (`b`), a flange at each. About the
 * cell's own middle.
 */
function elbowMesh(a: { dx: number; dy: number }, b: { dx: number; dy: number }, scale: number, look: PipeStuff): Mesh<Geometry, Shader> {
  const m = pipeMesh(), path = elbowPath(0, 0, 0, { ...a, zf: 0 }, { ...b, zf: 0 }, 12);
  // (Its far face's flange behind it, its near face's before it.)
  const ends = [a, b].sort((p, q) => p.dx + p.dy - (q.dx + q.dy));
  flange(m, scale, ends[0].dx * 0.5, ends[0].dy * 0.5, 0, ends[0].dx, ends[0].dy, look.r, look.colour, 14, true, false);
  made(look.mat, () => sweep(m, scale, path, look.r, solid(look.colour), 14));
  // (Seen into only where its near face looks out at the camera.)
  if (ends[1].dx + ends[1].dy > 0) bore(m, scale, ends[1].dx * 0.5, ends[1].dy * 0.5, ends[1].dx !== 0, look);
  flange(m, scale, ends[1].dx * 0.5, ends[1].dy * 0.5, 0, ends[1].dx, ends[1].dy, look.r, look.colour, 14, true, false);
  return pipeDrawable(m);
}
/**
 * A MAIN'S SADDLE, before its main: the very footing and block the main will lie in (@see pipe-mesh `saddle`) —
 * short along the tube, its cheeks out past it; square under a bend. About its own middle, on the ground.
 */
function saddleMesh(along: "u" | "v" | null, scale: number, r: number): Mesh<Geometry, Shader> {
  const m = pipeMesh(), du = along === "u" ? SADDLE / 2 : r * CHEEK, dv = along === "v" ? SADDLE / 2 : r * CHEEK;
  const top = footing(m, scale, -du, -dv, du, dv, 0);
  made(MATERIAL.concrete, () => meshBox(m, scale, -du, -dv, top, du, dv, LIFT * ZT - r * 0.15, solid(CONCRETE)));
  return pipeDrawable(m);
}
/** What a run's lengths are: a main's steel; a drain's cast iron, a little fatter; a sewer's trunk, iron and fatter again. @see mains-layer */
type PipeStuff = { id: string; r: number; colour: number; mat: number };
const IRON = 0x7d5c40;
const STUFF: Record<"main" | "drain" | "sewer", PipeStuff> = {
  main: { id: "steel", r: TUBE_R, colour: STEEL, mat: MATERIAL.steel },
  drain: { id: "iron", r: TUBE_R * 1.25, colour: IRON, mat: MATERIAL.iron },
  sewer: { id: "trunk", r: TUBE_R * 1.1, colour: IRON, mat: MATERIAL.iron },
};

const TRENCH = 0x2a1f15, TRENCH_SIDE = 0x6b4f35, TRENCH_TOP = 0x45331f, TRENCH_END = 0x584029, BEDDING = 0x8f8b84;
/** Steel trench sheets, and the seam between two. */
const SHEET = 0x7d868d, SHEET_SEAM = 0x4f565c;
const SPOIL = 0x8b6a47, SPOIL_TOP = 0xa98660, SPOIL_DARK = 0x6f5338, SCAR = 0x7a5a3c;
/** A sewer's open trench: its half width, in tiles; its depth, in half steps. The trunk is set on its floor. */
const TRENCH_W = 0.32, TRENCH_D = 1.2;
/** Its spoil's ridge: how far from the line and on which of its sides, and its half width at the foot. */
const SPOIL_OFF = 0.62, FAR_SIDE = -1, SPOIL_W = 0.16;
/** Which side of a line running this way is the camera's far side: across, +1 or -1. */
const farSign = (heading: number) => (Math.cos(heading) - Math.sin(heading) > 0 ? -1 : 1);
const MUD = 0x7a6a4a, HULL = 0x7c2f24, HULL_SIDE = 0x5d231b, DECK = 0x8f8f86, CABIN = 0xe6e2d6, JIB = 0xe9a71b;
/** How finely the ground is redrawn as a trade moves: steps a tile. */
const FINE = 10;

export type LineWorks = { sync(g: Grid, rev: number, scale: number, t: number, depth?: (x: number, y: number) => number): void; destroy(): void };

export function createLineWorks(bands: BandLayer, renderer: Renderer | null = null): LineWorks {
  let ground: Graphics[] = [], key = "", cars: CarSprites | null = null, asked = false, last = -1;
  const of = new Map<number, Graphics>(), units = new Map<string, Unit>(), clocks = new Map<number, number>();
  const barges = new Map<number, { c: Container; g: Graphics; band: number }>();
  /** Where each dredger is, sailing or at work. */
  const bargeAt = new Map<number, { x: number; y: number; heading: number }>();
  /** What is drawn round a building being pulled down: its fence, its dust, its rubble. */
  const razing = new Map<number, { g: Graphics; band: number }>();
  /** Where a demolition's digger and its low-loaders are, driving; and which are up on a low-loader. @see plant-kit shuttled */
  const razePoses = new Map<string, { x: number; y: number; heading: number }>(), razeAboard = new Set<string>();
  /** Where a demolition's lorry is, driving (@see plant-kit follow); and the building coming down (@see raze-fx). */
  const razeStand = new Map<string, Standing>(), razeFx = createRazeFx(bands, renderer);
  /** Which way each demolition's digger faces, and is turning to face: settled a turn of its arm at a time. */
  const razeAim = new Map<number, { turn: number; to: number; face: number }>();
  const drop = (c: Container) => { c.parent?.removeChild(c); c.destroy({ children: true }); };
  /**
   * A main being laid: what moves over it each frame — a length in the slings, the concrete off a chute, the sparks;
   * what stands along it till the pipe comes — pits, formwork, plinths, lengths on their skids — a drawing a band;
   * its crew; and the pegs set out ahead of it.
   */
  type Hand = Walker & { c: Container; parts: Sprite[]; key: string; band: number };
  type Laying = { /** The job's pieces in order and its haul track, worked out once. */ plan?: { key: string; pieces: unknown[]; pts: { x: number; y: number }[]; cum: number[]; uCell: number[]; turnAt: number; load: number; byRoad: boolean; trips: number[][]; tripOf: number[] }; g: Graphics; band: number; stood: Map<number, Graphics>; /** What of that stands NEARER than a length down in a trench: the near sheet of its shoring, drawn over the length. */ front: Map<number, Graphics>; stoodKey: string; hands: Map<string, Hand>; pegs: Container[]; pegged: string; /** Its loose lengths, each the real tube: on the lorry, on their skids, in the slings, set and waiting to be made one with the run. */ loose: Map<string, { mesh: Mesh<Geometry, Shader>; key: string; band: number }> };
  const mains = new Map<number, Laying>();
  /** The yards' own: the pieces on the lorry being loaded, and each crane's rope. @see sync, THE YARD'S CRANE */
  const yardLoose = new Map<string, { mesh: Mesh<Geometry, Shader>; key: string; band: number }>();
  const yardRopes = new Map<number, Graphics>();
  /** Where each of a job's machines is, driving: kept from frame to frame, by the unit's name. @see sync `drive` */
  const poses = new Map<string, { x: number; y: number; heading: number; k: number; looks: { look: string; tint: number; heading?: number }[]; h: number }>();
  /** Whether a unit is on the move this frame, not yet where its work is: its rope and its sparks wait for it. */
  const awayNow = new WeakMap<Unit, boolean>();
  const dropMain = (m: Laying) => { for (const q of m.loose.values()) destroyPipeDrawable(q.mesh); m.loose.clear(); drop(m.g); for (const q of m.stood.values()) drop(q); for (const q of m.front.values()) drop(q); for (const h of m.hands.values()) drop(h.c); for (const q of m.pegs) drop(q); };
  /**
   * A MAIN GOING IN, SIX TRADES ALONG IT AT ONCE (@see lines/jobs MAIN). The pipe itself is real — on the map a
   * length at a time, drawn by the mains' own layer — so what is drawn here is everything that comes before it and
   * the work round it:
   *  - FOOTINGS: a small digger ahead on the far side, a pit a tile, its spoil beside;
   *  - POUR: formwork in each pit, a mixer backed up to it, its drum turning, concrete down the chute to a plinth;
   *  - STRINGING: a lorry of pipe, its lengths — the real tube, two to a tile — laid out along the line on skids;
   *  - SETTING: a CRANE on its outriggers beside the line, its boom luffing out with each length: off the skids,
   *    over, down onto the plinths; a banksman sees it in. Set, a length waits there till the run is made one with it;
   *  - WELDING: the welders' truck, a screen stood by the joint, two welders at it and the sparks off it;
   *  - INSPECTION: one in a white hat, behind, walking the run.
   */
  const layMain = (
    g: Grid, j: LineJob, w: number, dt: number, scale: number, P: ReturnType<typeof peopleLoaded>,
    place: (name: string, p: number, looks: { look: string; tint: number; heading?: number }[], turn?: number, across?: number) => Unit | null,
    seenM: Set<number>,
    placeAt: (name: string, x: number, y: number, heading: number, h: number, looks: { look: string; tint: number; heading?: number }[]) => Unit | null,
  ) => {
    const n = j.cells.length, f = Array.from({ length: LINE_STAGES[j.kind] }, (_, q) => lineFront(j, q)), laid = j.laid ?? 0, still = j.stalled > 0;
    // UNDER THE GROUND, a sewer's trunk: the same lengths, the same crane — into a trench, and the trench filled over them.
    const under = j.kind === "sewer", stuff = STUFF[j.kind === "dredge" ? "main" : j.kind], R_HS = stuff.r / ZT;
    /** How far its flanges stand out from its middle: tiles, and half steps. What stacked lengths are spaced by. */
    const FLANGE = stuff.r * FLANGE_R, FLANGE_HS = R_HS * FLANGE_R;
    const done = f[f.length - 1] >= n;
    let m = mains.get(j.id);
    if (!m) { const gr = new Graphics(); gr.eventMode = "none"; gr.context.batchMode = "batch"; m = { g: gr, band: -1, stood: new Map(), front: new Map(), stoodKey: "", hands: new Map(), pegs: [], pegged: "", loose: new Map() }; mains.set(j.id, m); }
    seenM.add(j.id);
    const M_ = m;
    const hAt = (p: number) => { const c = j.cells[Math.max(0, Math.min(n - 1, Math.floor(p)))]; return g.height[idx(g, c.x, c.y)]; };
    /** A place by the line: `p` tiles along it, `across` to its side. */
    const by = (p: number, across = 0) => { const a = alongLine(j.cells, p); return { x: a.x - Math.sin(a.heading) * across, y: a.y + Math.cos(a.heading) * across, heading: a.heading }; };
    /** The side the pipe comes from — its lorry, its skids — and the side it is worked from. */
    // (Beside a trench, clear of its sheets and its lip.)
    const FAR = -1, NEAR = 1, CRANE_AT = (under ? 0.6 : 0.45) * NEAR, PLINTH = LIFT - 0.34;
    /** Where a length lies when it is set: on its plinths, the main's own height; or down in the trench. */
    const SET_Z = under ? -TRENCH_D + 0.1 + FLANGE_HS : LIFT;
    /** A cell's SADDLE: where it stands (a bend's, under the middle of its curve), which way its tube runs, its half sizes. */
    const saddleOf = (c: number) => {
      const k = j.cells[c], a = j.cells[Math.max(0, c - 1)], b = j.cells[Math.min(n - 1, c + 1)];
      const ax = a.x - k.x, ay = a.y - k.y, bx = b.x - k.x, by2 = b.y - k.y;
      const bent = c > 0 && c < n - 1 && (ax + bx !== 0 || ay + by2 !== 0), o = bent ? BEND_R * (1 - Math.SQRT1_2) : 0;
      const along: "u" | "v" | null = bent ? null : (ax || bx) !== 0 ? "u" : "v";
      return { x: k.x + (ax + bx) * o, y: k.y + (ay + by2) * o, along, hx: along === "u" ? SADDLE / 2 : stuff.r * CHEEK, hy: along === "v" ? SADDLE / 2 : stuff.r * CHEEK, i: idx(g, k.x, k.y) };
    };
    /** A loose length at a place by the line, `z` half steps over the ground there: the real tube, kept by name. */
    const seenL = new Set<string>();
    /** A loose piece of the main at a place, `z` half steps over ground `h` there: the real tube, kept by name. */
    const piece = (name: string, key: string, make: () => Mesh<Geometry, Shader>, px: number, py: number, h: number, z: number, lift: number) => {
      let q = M_.loose.get(name);
      if (q && q.key !== key) { destroyPipeDrawable(q.mesh); M_.loose.delete(name); q = undefined; }
      if (!q) { q = { mesh: make(), key, band: -1 }; M_.loose.set(name, q); }
      seenL.add(name);
      const [x, y] = pt(scale, px, py, h + z), band = Math.max(0, Math.min(bands.dynamicOf.length - 1, bandOf(Math.round(px), Math.round(py))));
      q.mesh.position.set(x, y);
      const zi = px + py - band + lift;
      if (band !== q.band || !q.mesh.parent) { q.mesh.zIndex = zi; bands.dynamicOf[band]?.addChild(q.mesh); q.band = band; }
      else if (Math.abs(q.mesh.zIndex - zi) > 0.04) q.mesh.zIndex = zi;
      return { x, y };
    };
    type Slung = { x: number; y: number; at: { x: number; y: number }; ends: [number, number][] };
    const lengthAt = (name: string, a: { x: number; y: number; heading: number }, h: number, z: number, lift: number): Slung => {
      const alongU = Math.abs(Math.cos(a.heading)) > 0.5, ch = Math.cos(a.heading), sh = Math.sin(a.heading);
      const at = piece(name, `${alongU}|${scale}|${stuff.id}`, () => lengthMesh(alongU, scale, stuff), a.x, a.y, h, z, lift);
      return { ...at, at: a, ends: [[ch * LENGTH * 0.36, sh * LENGTH * 0.36], [-ch * LENGTH * 0.36, -sh * LENGTH * 0.36]] };
    };
    /**
     * A BEND of the line, at its cell `k`: the ways to the cell before and the cell after; and the corner of what
     * runs beside the line there — `across` to its side on both legs — which is the bend's middle moved by `mitre`
     * times that. Inside the bend, the near side, or outside it.
     */
    const bendAt = (k: number) => {
      if (k <= 0 || k >= n - 1) return null;
      const c = j.cells[k], a = { dx: j.cells[k - 1].x - c.x, dy: j.cells[k - 1].y - c.y }, b = { dx: j.cells[k + 1].x - c.x, dy: j.cells[k + 1].y - c.y };
      if (a.dx + b.dx === 0 && a.dy + b.dy === 0) return null;
      // (The way it goes in is -a, out is b; a side of a way (dx, dy) is (-dy, dx).)
      const mitre = { x: a.dy - b.dy, y: -a.dx + b.dx }, inside = (a.dy * b.dx - a.dx * b.dy) * NEAR > 0;
      return { c, a, b, mitre, inside, out: { x: -b.dy, y: b.dx } };
    };
    const elbow = (name: string, bd: NonNullable<ReturnType<typeof bendAt>>, px: number, py: number, z: number, lift: number): Slung => {
      const at = piece(name, `elbow|${bd.a.dx},${bd.a.dy},${bd.b.dx},${bd.b.dy}|${scale}|${stuff.id}`, () => elbowMesh(bd.a, bd.b, scale, stuff), px, py, g.height[idx(g, bd.c.x, bd.c.y)], z, lift);
      return { ...at, at: { x: px, y: py }, ends: [[bd.a.dx * 0.36, bd.a.dy * 0.36], [bd.b.dx * 0.36, bd.b.dy * 0.36]] };
    };


    // ── ITS LINE, PEGGED OUT AHEAD of the first trade: a stake a tile, the builder's line between ──
    const Pr = bakedProps() ? propsLoaded() : null;
    if (bakedProps() && !Pr) void propSprites();
    const k0 = Math.floor(f[0]), pk = `${Pr ? 1 : 0}|${k0}|${scale}`;
    if (pk !== m.pegged) {
      m.pegged = pk;
      for (const q of m.pegs) drop(q);
      m.pegs = [];
      if (Pr && f[0] < n) for (let c = k0; c <= n && c < k0 + 40; c++) {
        const a = by(Math.min(n, c), 0.4 * FAR), hh = (x: number, y: number) => (groundMode() === "smooth" ? drawnHeight(g, x + 0.5, y + 0.5) : hAt(c)), band = bandOf(Math.round(a.x), Math.round(a.y));
        const put = (id: string, turn: number, px: number, py: number) => { const sp = propSprite(Pr, id, turn, px, py, hh(px, py), scale), layer = bands.dynamicOf[band]; if (sp && layer) { sp.zIndex = px + py - band; layer.addChild(sp); M_.pegs.push(sp); } };
        put("stake", c & 3, a.x, a.y);
        const bd = c < n ? bendAt(c) : null;
        if (bd) {
          // ROUND A BEND the line turns with the main: a stake at its corner, and the line along each leg to it — longer
          // round the outside of the bend, shorter inside it.
          const PEG = 0.4 * FAR, outside = bd.inside;
          put("stake", (c + 2) & 3, bd.c.x + bd.mitre.x * PEG, bd.c.y + bd.mitre.y * PEG);
          for (const [l, sx, sy] of [[bd.a, bd.a.dy, -bd.a.dx], [bd.b, -bd.b.dy, bd.b.dx]] as const) {
            if (!outside) continue;
            for (const along of [0.25, -0.15]) put("tape", l.dx !== 0 ? 0 : 1, bd.c.x + l.dx * along + sx * PEG, bd.c.y + l.dy * along + sy * PEG);
          }
        } else if (c < n) { const b = by(c + 0.5, 0.4 * FAR); for (const half of [-0.25, 0.25]) put("tape", Math.abs(Math.cos(b.heading)) > 0.5 ? 0 : 1, b.x + Math.cos(b.heading) * half, b.y + Math.sin(b.heading) * half); }
      }
    }

    // ── WHAT STANDS ALONG IT TILL THE PIPE COMES: a pit, its formwork, its plinth; a length on its skids ──
    const sk = `${scale}|${laid}|${f.map((q, k) => Math.floor(q * (k === MAIN.set ? 2 : k < 3 ? 12 : 4))).join(".")}`;
    if (sk !== m.stoodKey) {
      m.stoodKey = sk;
      for (const q of m.stood.values()) q.clear();
      for (const q of m.front.values()) q.clear();
      /** A box stood on the map, seen from the camera: its top and its two near faces. */
      const box = (x: number, y: number, hx: number, hy: number, z0: number, z1: number, h: number, top: number, lit: number, dark: number, front = false) => {
        const band = bandOf(Math.round(x), Math.round(y)), layer = bands.dynamicOf[band];
        if (!layer) return;
        const into2 = front ? M_.front : M_.stood;
        let G = into2.get(band);
        if (!G) { G = new Graphics(); G.eventMode = "none"; G.context.batchMode = "batch"; G.zIndex = front ? 0.45 : -0.05; layer.addChild(G); into2.set(band, G); }
        const Q = (u: number, v: number, z: number) => pt(scale, u, v, h + z);
        G.poly([...Q(x + hx, y - hy, z1), ...Q(x + hx, y + hy, z1), ...Q(x + hx, y + hy, z0), ...Q(x + hx, y - hy, z0)]).fill({ color: lit });
        G.poly([...Q(x - hx, y + hy, z1), ...Q(x + hx, y + hy, z1), ...Q(x + hx, y + hy, z0), ...Q(x - hx, y + hy, z0)]).fill({ color: dark });
        G.poly([...Q(x - hx, y - hy, z1), ...Q(x + hx, y - hy, z1), ...Q(x + hx, y + hy, z1), ...Q(x - hx, y + hy, z1)]).fill({ color: top });
      };
      /** A hole dug in the ground: its floor, and the two walls inside it the camera looks onto. */
      const pit = (x: number, y: number, hx: number, hy: number, d: number, h: number) => {
        const band = bandOf(Math.round(x), Math.round(y)), layer = bands.dynamicOf[band];
        if (!layer) return;
        let G = M_.stood.get(band);
        if (!G) { G = new Graphics(); G.eventMode = "none"; G.context.batchMode = "batch"; G.zIndex = -0.05; layer.addChild(G); M_.stood.set(band, G); }
        const Q = (u: number, v: number, z: number) => pt(scale, u, v, h + z);
        // (No deeper than the far walls can drop inside its mouth: what lies below the near rim the camera cannot see.)
        const dd = Math.min(d, 3.6 * Math.min(hx, hy));
        G.poly([...Q(x - hx, y - hy, 0), ...Q(x + hx, y - hy, 0), ...Q(x + hx, y + hy, 0), ...Q(x - hx, y + hy, 0)]).fill({ color: TRENCH });
        G.poly([...Q(x - hx, y - hy, 0), ...Q(x - hx, y + hy, 0), ...Q(x - hx, y + hy, -dd), ...Q(x - hx, y - hy, -dd)]).fill({ color: TRENCH_END });
        G.poly([...Q(x - hx, y - hy, 0), ...Q(x + hx, y - hy, 0), ...Q(x + hx, y - hy, -dd), ...Q(x - hx, y - hy, -dd)]).fill({ color: TRENCH_SIDE });
      };
      /** A heap of earth: a frustum, its top and its two near slopes. */
      const mound = (x: number, y: number, b: number, t: number, z: number, h: number) => {
        const band = bandOf(Math.round(x), Math.round(y)), layer = bands.dynamicOf[band];
        if (!layer) return;
        let G = M_.stood.get(band);
        if (!G) { G = new Graphics(); G.eventMode = "none"; G.context.batchMode = "batch"; G.zIndex = -0.05; layer.addChild(G); M_.stood.set(band, G); }
        const Q = (u: number, v: number, zz: number) => pt(scale, u, v, h + zz);
        G.poly([...Q(x - b, y - b, 0), ...Q(x + b, y - b, 0), ...Q(x + t, y - t, z), ...Q(x - t, y - t, z)]).fill({ color: SPOIL });
        G.poly([...Q(x - b, y - b, 0), ...Q(x - b, y + b, 0), ...Q(x - t, y + t, z), ...Q(x - t, y - t, z)]).fill({ color: SPOIL });
        G.poly([...Q(x + b, y - b, 0), ...Q(x + b, y + b, 0), ...Q(x + t, y + t, z), ...Q(x + t, y - t, z)]).fill({ color: SPOIL });
        G.poly([...Q(x - b, y + b, 0), ...Q(x + b, y + b, 0), ...Q(x + t, y + t, z), ...Q(x - t, y + t, z)]).fill({ color: SPOIL_DARK });
        G.poly([...Q(x - t, y - t, z), ...Q(x + t, y - t, z), ...Q(x + t, y + t, z), ...Q(x - t, y + t, z)]).fill({ color: SPOIL_TOP });
      };
      // THE WELDERS' SCREEN: two panels on feet beyond the joint they are at, to keep the arc from the rest of the gang.
      if (!under && f[MAIN.weld] > 0.5 && f[MAIN.weld] < n) {
        const kw = Math.floor(f[MAIN.weld]), a = by(Math.max(0.5, kw), 0.36 * -1), along = Math.abs(Math.cos(a.heading)) > 0.5, hj = hAt(kw);
        for (const e of [-0.09, 0.09]) box(a.x + (along ? e : 0), a.y + (along ? 0 : e), along ? 0.085 : 0.012, along ? 0.012 : 0.085, 0.08, 1.05, hj, 0xe8742a, 0xe8742a, 0xc95a1c);
      }
      for (let c = 0; c < n; c++) {
        // (Where the pipe is, the pipe's own saddle stands: nothing of this.)
        if (c < laid) continue;
        const at = by(c + 0.5), h = hAt(c), foot = Math.max(0, Math.min(1, f[0] - c)), pour = Math.max(0, Math.min(1, f[1] - c));
        if (foot <= 0) break;
        if (under) {
          const along = Math.abs(Math.cos(at.heading)) > 0.5;
          // SHORING, from when the trench is shored till it is filled: a steel sheet down each side of it, standing a
          // little proud of the ground, and a prop across between them.
          if (pour >= 1 && f[SEWER.fill] < c + 0.5) {
            // (The near one over whatever is down in the trench; the far one behind it.)
            // Each a pair of sheets a tile — their tops, standing proud; the far pair lines the wall, drawn with it — and hydraulic struts across.
            const fs = farSign(at.heading);
            for (const sg of [-1, 1]) for (const o of [-0.24, 0.24]) {
              const e = by(c + 0.5 + o, TRENCH_W * sg * fs);
              box(e.x, e.y, along ? 0.235 : 0.012, along ? 0.012 : 0.235, -0.02, 0.22, h, 0xa3abb1, SHEET, 0x646c73, sg < 0);
            }
            for (const o of [-0.25, 0.25]) { const e = by(c + 0.5 + o); box(e.x, e.y, along ? 0.018 : TRENCH_W, along ? TRENCH_W : 0.018, 0.04, 0.12, h, 0xe7b43a, 0xd9a325, 0xa87b17, false); }
          }
          // A MANHOLE where the plan puts one: its concrete rings standing in the trench once its length is set; then,
          // the ground made good round it, its cover.
          if (j.marks?.includes(c) && f[SEWER.set] > c + 0.5) {
            if (f[SEWER.fill] > c + 0.5) { box(at.x, at.y, 0.13, 0.13, 0, 0.02, h, 0xc9c4b8, 0xbdb8ac, 0x9d988d); box(at.x, at.y, 0.09, 0.09, 0.02, 0.035, h, 0x3d4046, 0x2e3035, 0x2e3035); }
            else box(at.x, at.y, 0.15, 0.15, -0.4, 0.14, h, 0xc9c4b8, 0xbdb8ac, 0x9d988d);
          }
        } else {
        // NOTHING where the main will stand on none: on a road, where it rides a frame or lies on the paving.
        const sd = saddleOf(c);
        if (!g.paved[sd.i]) {
        // The pit, growing, the shape of the footing to come; its spoil thrown up beside it.
        // (Dug down: dark at its floor, its two far walls lit — what the camera sees into a hole.)
        const px = (sd.hx + 0.07) * (0.5 + 0.5 * foot), py = (sd.hy + 0.07) * (0.5 + 0.5 * foot), dz = 0.9 * foot;
        if (pour < 0.35) pit(sd.x, sd.y, px, py, dz, h);
        else if (pour < 1) box(sd.x, sd.y, px, py, 0, 0.015, h, 0x8d9296, 0x8d9296, 0x8d9296);
        // Its spoil in a heap beside it, thrown back round the footing once the concrete is in.
        const heap = foot * (1 - Math.max(0, Math.min(1, (pour - 0.85) / 0.15)));
        if (heap > 0.02) { const sp = by(c + 0.5, 0.3 * NEAR); mound(sp.x, sp.y, 0.1 * heap, 0.03 * heap, 0.55 * heap, h); }
        else if (pour >= 1) box(sd.x, sd.y, sd.hx + 0.09, sd.hy + 0.09, 0, 0.012, h, SCAR, SCAR, SCAR);
        if (pour > 0 && pour < 1) {
          // FORMWORK round it, ply, the saddle's own shape; the concrete rising in it. Struck when it is up — and what
          // stands then is the main's very saddle. @see below, saddleMesh
          const up = Math.max(0, Math.min(1, (pour - 0.35) / 0.55));
          if (up > 0) box(sd.x, sd.y, sd.hx, sd.hy, 0, (PLINTH + 0.04) * up, h, 0x8d9296, 0x8d9296, 0x7b8084);
          box(sd.x - sd.hx - 0.012, sd.y, 0.012, sd.hy + 0.024, 0, PLINTH + 0.06, h, 0xb9a070, 0xd8c08f, 0xb39a68);
          box(sd.x, sd.y - sd.hy - 0.012, sd.hx + 0.024, 0.012, 0, PLINTH + 0.06, h, 0xb9a070, 0xd8c08f, 0xb39a68);
          box(sd.x + sd.hx + 0.012, sd.y, 0.012, sd.hy + 0.024, 0, PLINTH + 0.06, h, 0xb9a070, 0xd8c08f, 0xb39a68);
          box(sd.x, sd.y + sd.hy + 0.012, sd.hx + 0.024, 0.012, 0, PLINTH + 0.06, h, 0xb9a070, 0xd8c08f, 0xb39a68);
        }
        }
        }
      }
    }

    const G = m.g;
    G.clear();
    const setK = Math.min(n - 1, Math.floor(f[MAIN.set])), at = by(Math.max(0.5, setK));
    const band = Math.max(0, Math.min(bands.dynamicOf.length - 1, bandOf(Math.round(at.x), Math.round(at.y))));
    if (band !== m.band || !G.parent) { G.zIndex = at.x + at.y - band + 0.6; bands.dynamicOf[band]?.addChild(G); m.band = band; }
    const seenH = new Set<string>();
    /** One of the crew, at a place by the line that moves on: stood at it, working, and walking after it when it has gone. */
    const hand = (name: string, p: number, across: number, pose: "work" | "stand", face: number, tints: number[], brisk = 2.4) => {
      if (!P) return null;
      seenH.add(name);
      let hd = M_.hands.get(name);
      if (!hd) {
        const c = new Container(); c.eventMode = "none";
        const parts = tints.map((tint) => { const sp = new Sprite(); sp.tint = tint; c.addChild(sp); return sp; });
        hd = { c, parts, key: "", band: -1 };
        M_.hands.set(name, hd);
      }
      const r2 = walkRound(hd, [{ al: 0, ac: across, pose, dwell: 1e9, face }], p, still ? 0 : dt * brisk);
      const a3 = by(Math.max(0.05, hd.p!), hd.ac!);
      hd.key = posePerson(hd.parts, P, "builder", still && r2.pose === "work" ? "stand" : r2.pose, a3.heading + r2.face, r2.pose === "walk" ? w * 7.5 + name.length : w * 5 + name.length * 1.7, scale, 0.95, hd.key);
      const [sx, sy] = pt(scale, a3.x, a3.y, hAt(hd.p!));
      for (const sp of hd.parts) sp.position.set(sx, sy);
      hd.band = into(hd.c, hd.band, a3.x, a3.y, [{ u: 0.05, v: 0.05 }]);
      return hd;
    };
    const VEST = (k: number) => [SKIN, LEGS, k % 2 ? 0xc8dc32 : 0xf47b20, 0xf5c224, 0xffffff];

    // ── FOOTINGS: a digger ahead, on the far side, turned to the line: a bite a few seconds, a pit a tile ──
    if (!under && f[MAIN.foot] < n) {
      const q = ((w % DIG_ALL) + DIG_ALL) % DIG_ALL, a = by(f[MAIN.foot] + 0.5, 0.5 * FAR), to = by(f[MAIN.foot] + 0.5), toward = Math.atan2(to.y - a.y, to.x - a.x);
      const pose = q < DIG.dig * 0.45 ? "exDig" : q < DIG.dig ? "exDig2" : q < DIG.dig + DIG.lift + DIG.out ? "exLift" : q < DIG.dig + DIG.lift + DIG.out + DIG.tip ? "exDump" : "exLift";
      const slew = q < DIG.dig + DIG.lift ? 0 : q < DIG.dig + DIG.lift + DIG.out ? (q - DIG.dig - DIG.lift) / DIG.out : q < DIG.dig + DIG.lift + DIG.out + DIG.tip ? 1 : 1 - (q - DIG.dig - DIG.lift - DIG.out - DIG.tip) / DIG.back;
      place("footer", f[MAIN.foot] + 0.5, [{ look: "exTracks", tint: YELLOW }, { look: still ? "exLift" : pose, tint: YELLOW, heading: toward + 0.9 * (slew * slew * (3 - 2 * slew)) }], 0, 0.5 * FAR);
    }
    // ── THE POUR: a mixer backed up to the pit square to the line, its drum turning; concrete down its chute; two at the formwork ──
    // (A sewer's second trade is its shoring: two of the gang at the sheets, one each side of the trench.)
    if (under && f[SEWER.shore] > 0 && f[SEWER.shore] < n) {
      hand("shore0", f[SEWER.shore] + 0.2, 0.4 * NEAR, "work", -Math.PI / 2, VEST(0), 1.6);
      hand("shore1", f[SEWER.shore] - 0.2, 0.72 * FAR, "work", Math.PI / 2, VEST(1), 1.6);
    }
    if (!under && f[MAIN.pour] > 0 && f[MAIN.pour] < n) {
      const c = Math.floor(f[MAIN.pour]), fr = f[MAIN.pour] - c, pit = by(c + 0.5), pouring = !still && fr > 0.35 && fr < 0.92;
      // (Its tail to the pit: it faces away from the line, its chute's end over the formwork.)
      // From one pit to the next it pulls out, runs along the line and backs in: it is never lifted from one to the other.
      const mv = c > 0 ? (() => { const q = Math.max(0, Math.min(1, fr / 0.3)); return q * q * (3 - 2 * q); })() : 1, sw = Math.sin(Math.PI * mv);
      place("mixer", c - 0.5 + mv, [{ look: mixerLook(w, pouring), tint: DRUM }], (Math.PI / 2) * FAR * (1 - sw), (0.6 + 0.4 * sw) * FAR);
      if (pouring) {
        const from = by(c + 0.5, 0.14 * FAR), hp = hAt(c);
        for (let q = 0; q < 6; q++) {
          const ph = (w * 2.2 + q / 6) % 1, [x0, y0] = pt(scale, from.x, from.y, hp + 0.95 * M * 2.268 * 0.44 + 0.55), [x1, y1] = pt(scale, pit.x, pit.y, hp + PLINTH * Math.max(0, (fr - 0.35) / 0.55));
          G.circle(x0 + (x1 - x0) * ph, y0 + (y1 - y0) * ph * ph, (1.6 + 0.8 * Math.sin(q * 2.1)) * scale).fill({ color: q % 2 ? 0x93969a : 0xb4b7ba });
        }
      }
      hand("form0", c + 0.28, 0.2 * NEAR, "work", -Math.PI / 2, VEST(0));
      hand("form1", c + 0.72, 0.2 * NEAR, "work", -Math.PI / 2, VEST(1));
    }
    // ── THE PIPE GOES IN A PIECE AT A TIME, OFF LORRIES THAT NEVER LEAVE THE JOB ──
    // The pipe runs from the middle of its first tile to the middle of its last — as the main does — so its pieces
    // are the halves of THAT, two to a tile, and a bend's ELBOW for the two that meet in its cell.
    // A few lorries work the job from first to last, round a HAUL TRACK beside the line: each is loaded with three
    // pieces off the stack at the LAYDOWN behind the line's start, drives up the track, waits its turn, draws up
    // outside the CRANE and stands while the crane takes its pieces one at a time — hooked on the bed, lifted,
    // slewed round over the crane's own front and lowered onto the saddles — then pulls on, turns, and drives back
    // down the far side of the track for more. Where each is, is worked out from how far the pipe has got: nothing
    // appears and nothing is taken away, and a job that stands, stands with them where they were.
    const lengths = Math.max(0, 2 * (n - 1)), setRaw = lineRaw(j, LINE_LAYS[j.kind]);
    type Piece = { i: number; bd: ReturnType<typeof bendAt>; p: number; turns: number };
    const ease = (v: number) => { const q = Math.max(0, Math.min(1, v)); return q * q * (3 - 2 * q); };
    /** Pieces a lorry brings; how far a lorry's bed is behind its middle; the gap in a queue; when the hook lets go. */
    const PER = 3, BED_BACK = 0.12, GAP = 0.95, UNHOOK = 0.66, HOOKED = 0.1;
    /** The haul track: its middle so far from the line, its lanes so far either side of that, lorries so close parked. */
    const TRACK = 1.3, LANE = 0.36, ROW = 0.62;
    const lorries = Math.max(3, Math.min(6, Math.ceil(2.8 + n / 9)));
    let plan = M_.plan;
    // (BY ROAD FROM THE YARD, its lorries come up from the road and go back to it: there is no laydown. @see line-loads)
    const planKey = `${n}|${lorries}|${j.cells[0].x},${j.cells[0].y}|${j.cells[n - 1].x},${j.cells[n - 1].y}|${j.head ? `${j.head.x},${j.head.y}` : ""}`;
    if (!plan || plan.key !== planKey) {
      const pieces: Piece[] = [];
      for (let i = 0; i < lengths; i++) {
        const k = Math.round((i + 0.5) / 2), bd = bendAt(k);
        if (!bd) pieces.push({ i, bd: null, p: (i + 1.5) / 2, turns: 1 });
        else if (i === 2 * k - 1) pieces.push({ i, bd, p: k + 0.5, turns: 2 });
      }
      // THE TRACK'S MIDDLE: from the laydown, behind the line's start, up beside every tile of the line — round the
      // outside or the inside of each bend — and on a little past its end; its corners rounded.
      const way = (k: number) => { const a = j.cells[Math.max(0, k - 1)], b = j.cells[Math.min(n - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
      const d0 = way(0), dn = way(n - 1), turnAt = 0.5, load = turnAt + 0.5 + ROW * lorries, back = load + 0.6 + GAP + 0.4;
      let pts: { x: number; y: number }[] = [];
      const first = { x: j.cells[0].x - d0.y * TRACK * NEAR, y: j.cells[0].y + d0.x * TRACK * NEAR };
      if (j.head) for (const q of [0, 0.34, 0.67]) pts.push({ x: j.head.x + (first.x - j.head.x) * q, y: j.head.y + (first.y - j.head.y) * q });
      else for (const q of [1, 0.66, 0.33]) pts.push({ x: first.x - d0.x * back * q, y: first.y - d0.y * back * q });
      for (let k = 0; k < n; k++) {
        const bd = bendAt(k), d = way(k);
        pts.push(bd ? { x: bd.c.x + bd.mitre.x * TRACK * NEAR, y: bd.c.y + bd.mitre.y * TRACK * NEAR } : { x: j.cells[k].x - d.y * TRACK * NEAR, y: j.cells[k].y + d.x * TRACK * NEAR });
      }
      const last = pts[pts.length - 1];
      pts.push({ x: last.x + dn.x * 1.2, y: last.y + dn.y * 1.2 }, { x: last.x + dn.x * 2.4, y: last.y + dn.y * 2.4 });
      for (let it = 0; it < 2; it++) {
        const o = [pts[0]];
        for (let k = 0; k + 1 < pts.length; k++) { const a = pts[k], b = pts[k + 1]; o.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 }); }
        o.push(pts[pts.length - 1]);
        pts = o;
      }
      const cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
      // (Where along it each tile of the line is abreast: straight tiles by their own place, never going back.)
      const uCell: number[] = [];
      let from = 0;
      for (let k = 0; k < n; k++) {
        const bd = bendAt(k), d = way(k), cx = bd ? bd.c.x + bd.mitre.x * TRACK * NEAR : j.cells[k].x - d.y * TRACK * NEAR, cy = bd ? bd.c.y + bd.mitre.y * TRACK * NEAR : j.cells[k].y + d.x * TRACK * NEAR;
        let best = from, bestD = Infinity;
        for (let q = from; q < pts.length; q++) { const dd = (pts[q].x - cx) ** 2 + (pts[q].y - cy) ** 2; if (dd < bestD) { bestD = dd; best = q; } else if (dd > bestD + 4) break; }
        uCell.push(cum[best]);
        from = best;
      }
      // A LORRY'S LOAD: by road, the three halves of a tile and a half the yard put on it; else three pieces, whatever they are.
      const tripOf = pieces.map((q, k) => (j.head ? Math.floor(q.i / 3) : Math.floor(k / PER))), trips: number[][] = [];
      tripOf.forEach((t, k) => { (trips[t] ??= []).push(k); });
      for (let t = 0; t < trips.length; t++) trips[t] ??= [];
      plan = M_.plan = { key: planKey, pieces, pts, cum, uCell, turnAt, load, byRoad: !!j.head, trips, tripOf };
    }
    const PL = plan, pieces = PL.pieces as Piece[], total = pieces.length, trips = PL.trips.length, byRoad = PL.byRoad;
    /** A place on the track: so far along its middle, so far to its side — towards the line, less than nought. */
    const onTrack = (u: number, side: number) => {
      const at = (v: number) => {
        const q = Math.max(0, Math.min(PL.cum[PL.cum.length - 1], v));
        let lo = 0, hi = PL.cum.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (PL.cum[mid] <= q) lo = mid; else hi = mid; }
        const fr = (q - PL.cum[lo]) / Math.max(1e-6, PL.cum[hi] - PL.cum[lo]);
        return { x: PL.pts[lo].x + (PL.pts[hi].x - PL.pts[lo].x) * fr, y: PL.pts[lo].y + (PL.pts[hi].y - PL.pts[lo].y) * fr };
      };
      const c = at(u), a = at(u - 0.3), b = at(u + 0.3), heading = Math.atan2(b.y - a.y, b.x - a.x);
      return { x: c.x - Math.sin(heading) * side * NEAR, y: c.y + Math.cos(heading) * side * NEAR, heading };
    };
    /** How far along the track a place along the line is abreast of. */
    const uOf = (p: number) => { const q = Math.max(0, Math.min(n - 1, p - 0.5)), k = Math.min(n - 2, Math.floor(q)); return n < 2 ? PL.uCell[0] : PL.uCell[k] + (PL.uCell[k + 1] - PL.uCell[k]) * (q - k); };
    // (Where the ground is DRAWN under a point: a machine crossing a bank stands on the bank. @see drawn.ts)
    const cellH = (x: number, y: number) => drawnHeight(g, x + 0.5, y + 0.5);

    // WHERE THE WORK IS: which piece is the crane's, and how far through its turn; the trip that piece came on.
    const turnF = f[MAIN.set] * 2 - 1, turn = Math.floor(turnF);
    let ci = -1;
    if (turn >= 0 && total) { let lo = 0, hi = total - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pieces[mid].i <= turn) lo = mid; else hi = mid - 1; } if (turn < pieces[lo].i + pieces[lo].turns) ci = lo; }
    const cur = ci >= 0 ? pieces[ci] : null, lf = cur ? (turnF - cur.i) / cur.turns : 0;
    /** How many pieces along the work is, and a fraction: before the first, how long till it; after the last, how long since. */
    const sigma = cur ? ci + lf : turn < 0 ? Math.min(-1e-3, setRaw * 2 - 1) : total + Math.max(0, setRaw * 2 - 1 - lengths);
    const tau = sigma / PER;
    /** Where the crane stands for a trip's pieces: abreast of the middle of them. */
    const craneP = (trip: number) => { const l = PL.trips[Math.max(0, Math.min(trips - 1, trip))]; return l?.length ? (pieces[l[0]].p + pieces[l[l.length - 1]].p) / 2 : 0.5; };
    // (The trip the work is on, and how far through it: by road, three halves of a tile at a time, as the yard loads them.)
    const tripNow = byRoad ? Math.max(0, Math.min(trips - 1, Math.floor(turn / 3))) : Math.max(0, Math.min(trips - 1, Math.floor(Math.max(0, tau))));
    const sNow = byRoad ? (turn < 0 ? 0 : turn >= lengths ? 1 : Math.max(0, Math.min(1, (turnF - 3 * tripNow) / 3))) : tau - tripNow;
    // (It moves up between trips, while one lorry pulls away and the next draws up.)
    const MOVE0 = 0.9, MOVE1 = 0.995;
    const craneU = total ? uOf(craneP(tripNow)) + (uOf(craneP(Math.min(trips - 1, tripNow + 1))) - uOf(craneP(tripNow))) * ease((sNow - MOVE0) / (MOVE1 - MOVE0)) : 0;
    const setShown = (q: Piece) => (under ? q.p > f[SEWER.fill] : q.p > laid - 0.5);
    const put = (q: Piece, at: { x: number; y: number; heading: number }, h: number, z: number, lift: number): Slung =>
      q.bd ? elbow(`l${q.i}`, q.bd, at.x, at.y, z, lift) : lengthAt(`l${q.i}`, at, h, z, lift);
    const setAt = (q: Piece) => (q.bd ? { x: q.bd.c.x, y: q.bd.c.y, heading: 0 } : by(q.p));
    /** A piece's place on its lorry's bed: the `b`th of them — two side by side, and one on the two. */
    const onBed = (lorry: { x: number; y: number; heading: number }, b: number) => {
      // (BY THEIR FLANGES, which stand out past the tube: two side by side flange to flange, the third resting on
      // both — its flanges on theirs — and drawn over them.)
      const ch = Math.cos(lorry.heading), sh = Math.sin(lorry.heading), off = b < 2 ? (b - 0.5) * 2 * FLANGE : 0;
      return { x: lorry.x - ch * BED_BACK - sh * off, y: lorry.y - sh * BED_BACK + ch * off, heading: lorry.heading, z: 1.27 * M + FLANGE_HS * (b < 2 ? 1 : 1 + Math.sqrt(3)), lift: b < 2 ? 0.4 : 0.75 };
    };
    /** The laydown: where a lorry stands to be loaded, the stack it is loaded from, and the machine that loads it. */
    const loadAt = onTrack(PL.load, -LANE), stackAt = onTrack(PL.load, -LANE - 0.46), loaderAt = onTrack(PL.load + 0.75, -LANE - 0.55);

    // ── EVERY LORRY, where it is in its round ──
    // A round, in trips (a trip is the time the crane takes over one lorry's pieces): loaded; up the track; a place
    // back in the queue, then drawn up at the crane; stood while it is unloaded; on, round, and back; round again
    // at the laydown and up to the stack.
    const T_LOAD = 0.5, T_LEAVE = 0.8, T_ON = 0.88, T_ROUND = 1.04, T_HOME = T_ROUND + (lorries - 2.88) / 2, T_IN = T_HOME + 0.16, T_END = T_IN + 0.1;
    const rowU = (slot: number) => PL.load - ROW * (slot + 1);
    const slotU = (trip: number) => uOf(craneP(Math.max(0, Math.min(trips - 1, trip))));
    const beds = new Map<number, { x: number; y: number; heading: number }>();
    let loading: { x: number; y: number } | null = null;
    for (let l = 0; l < lorries && total && !byRoad; l++) {
      // (Its trip: the one it is on its way with, standing with, or coming back from.)
      const trip = l + lorries * Math.ceil((tau - T_END - l) / lorries + 1e-9), s = tau - trip;
      let at: { x: number; y: number; heading: number };
      const parked = (slot: number) => onTrack(rowU(slot), -LANE);
      const lastOf = (t: number) => t - Math.max(0, trips - lorries);
      if (trip < 0) at = parked(l);
      else if (trip >= trips) at = parked(trip - lorries < 0 ? l : lastOf(trip - lorries));
      else if (s < 0) {
        // LOADED, from where it was parked or had come round to; up the track; into the queue; up to the crane.
        const s0 = T_END - lorries, fromU = trip < lorries ? rowU(l) : PL.load, here = slotU(trip), behind = slotU(trip - 1) - GAP;
        if (s < s0 + 0.08) at = onTrack(fromU + (PL.load - fromU) * ease((s - s0) / 0.08), -LANE);
        else if (s < s0 + 0.08 + T_LOAD) at = loadAt;
        else if (s < -1) at = onTrack(PL.load + (Math.max(PL.load, behind) - PL.load) * ease((s - (s0 + 0.08 + T_LOAD)) / Math.max(1e-6, -1 - (s0 + 0.08 + T_LOAD))), -LANE);
        else at = onTrack(Math.max(PL.load, behind) + (here - Math.max(PL.load, behind)) * ease((s + 1 - MOVE0 - 0.02) / (MOVE1 - MOVE0)), -LANE);
        // ITS PIECES ON ITS BED, as they are put there. (The first loaded lies lowest; the crane takes the top one first.)
        const count = Math.min(PER, total - trip * PER);
        for (let q = 0; q < count; q++) {
          const pc = pieces[trip * PER + q], b = count - 1 - q, t0 = s0 + 0.08 + T_LOAD * (b + 0.1) / PER, t1 = s0 + 0.08 + T_LOAD * (b + 0.75) / PER;
          if (s < t0) continue;
          const bed = onBed(at, b), go = ease((s - t0) / (t1 - t0));
          if (go < 1) { const x = stackAt.x + (bed.x - stackAt.x) * go, y = stackAt.y + (bed.y - stackAt.y) * go; put(pc, { x, y, heading: bed.heading }, cellH(x, y), 0.5 + R_HS + (bed.z - 0.5 - R_HS) * go + 1.1 * Math.sin(Math.PI * go), 0.9); loading = { x, y }; }
          else put(pc, bed, cellH(at.x, at.y), bed.z, bed.lift);
        }
      } else {
        const here = slotU(trip), end = trip + lorries >= trips, homeU = end ? rowU(lastOf(trip)) : PL.load;
        if (s < T_LEAVE) at = onTrack(here, -LANE);
        else if (s < T_ON) at = onTrack(here + 1.0 * ease((s - T_LEAVE) / (T_ON - T_LEAVE)), -LANE);
        else if (s < T_ROUND) {
          // ROUND, beyond the crane: out of the near lane, across the track and into the far one, facing back.
          const c = onTrack(here + 1.0, 0), th = Math.PI * ease((s - T_ON) / (T_ROUND - T_ON)), nx = -Math.sin(c.heading) * NEAR, ny = Math.cos(c.heading) * NEAR;
          at = { x: c.x + (-nx * Math.cos(th) + Math.cos(c.heading) * Math.sin(th)) * LANE, y: c.y + (-ny * Math.cos(th) + Math.sin(c.heading) * Math.sin(th)) * LANE, heading: c.heading + th * NEAR };
        } else if (s < T_HOME) { const q = onTrack(here + 1.0 + (PL.turnAt - here - 1.0) * ease((s - T_ROUND) / (T_HOME - T_ROUND)), LANE); at = { ...q, heading: q.heading + Math.PI }; }
        else if (s < T_IN) {
          // ROUND AGAIN, at the laydown: back into the near lane, facing up the track.
          const c = onTrack(PL.turnAt, 0), th = Math.PI * ease((s - T_HOME) / (T_IN - T_HOME)), nx = -Math.sin(c.heading) * NEAR, ny = Math.cos(c.heading) * NEAR;
          at = { x: c.x + (nx * Math.cos(th) - Math.cos(c.heading) * Math.sin(th)) * LANE, y: c.y + (ny * Math.cos(th) - Math.sin(c.heading) * Math.sin(th)) * LANE, heading: c.heading + Math.PI + th * NEAR };
        } else at = onTrack(PL.turnAt + (homeU - PL.turnAt) * ease((s - T_IN) / (T_END - T_IN)), -LANE);
        // WHAT IS STILL ON ITS BED, at the crane: the pieces whose turn has not come, and the one not yet lifted.
        const count = Math.min(PER, total - trip * PER);
        for (let q = 0; q < count; q++) {
          const m = trip * PER + q;
          if (m > ci && ci >= 0 || (m === ci && lf < HOOKED)) { const bed = onBed(at, count - 1 - q); put(pieces[m], bed, cellH(at.x, at.y), bed.z, bed.lift); }
        }
        if (s < T_LEAVE) beds.set(trip, at);
      }
      placeAt(`lorry${l}`, at.x, at.y, at.heading, cellH(at.x, at.y), [{ look: "pipeLorry", tint: PIPE_EMPTY_COLOUR }]);
    }
    // ── THE LAYDOWN: what is left of the pipe, stacked; and the machine that loads it, turned to what it has hold of ──
    if (total && !byRoad) {
      const left = Math.max(0, Math.min(5, total - Math.max(0, Math.floor(tau + lorries - T_END + 1)) * PER));
      for (let q = 0; q < left; q++) {
        const row = q < 3 ? 0 : 1, off = (row ? q - 3.5 : q - 1) * 2 * FLANGE;
        lengthAt(`stk${q}`, { x: stackAt.x - Math.sin(stackAt.heading) * off, y: stackAt.y + Math.cos(stackAt.heading) * off, heading: stackAt.heading }, cellH(stackAt.x, stackAt.y), 0.07 + FLANGE_HS * (1 + row * Math.sqrt(3)), 0.05 + row * 0.35);
      }
      const face = loading ? Math.atan2(loading.y - loaderAt.y, loading.x - loaderAt.x) : Math.atan2(stackAt.y - loaderAt.y, stackAt.x - loaderAt.x);
      placeAt("loader", loaderAt.x, loaderAt.y, loaderAt.heading, cellH(loaderAt.x, loaderAt.y), [{ look: "exTracks", tint: YELLOW }, { look: "exLift", tint: YELLOW, heading: face }]);
    }
    // ── BY ROAD FROM THE YARD: the lorries the yard's crane loaded, each from when it turns off the road till it is back on it ──
    // Up the track with its three pieces; a place in the queue; drawn up at the crane while its pieces are taken;
    // on, round, and back down the far lane to the road — and home. @see line-loads stepLineHaul
    if (byRoad && total) {
      const gone = j.gone ?? 0, backs = j.back ?? [], drives = j.drive ?? [], T_OFF = 0.8, T_FWD = 0.88, T_RND = 0.99;
      const lorry = (trip: number, at: { x: number; y: number; heading: number }, loaded: boolean) => {
        placeAt(`lorry${trip % 12}`, at.x, at.y, at.heading, cellH(at.x, at.y), [{ look: "pipeLorry", tint: PIPE_EMPTY_COLOUR }]);
        const list = PL.trips[trip] ?? [];
        if (loaded) list.forEach((m, q) => {
          if (ci >= 0 ? m > ci || (m === ci && lf < HOOKED) : turn < 0) { const bed = onBed(at, list.length - 1 - q); put(pieces[m], bed, cellH(at.x, at.y), bed.z, bed.lift); }
        });
      };
      const turnU = (trip: number) => slotU(trip) + 1.0;
      /** A place on the track `far` from the road, eased into a place ON the road as it nears it: no step between the two. */
      const join = (on: { x: number; y: number; heading: number }, road: { x: number; y: number; heading: number }, far: number) => {
        const w = ease(far / 1.1);
        let dh = on.heading - road.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
        return { x: road.x + (on.x - road.x) * w, y: road.y + (on.y - road.y) * w, heading: road.heading + dh * w };
      };
      /** Round at the head of the track: out of the near lane, across and into the far one, facing back. */
      const round = (trip: number, v: number) => {
        const c = onTrack(turnU(trip), 0), th = Math.PI * ease(v), nx = -Math.sin(c.heading) * NEAR, ny = Math.cos(c.heading) * NEAR;
        return { x: c.x + (-nx * Math.cos(th) + Math.cos(c.heading) * Math.sin(th)) * LANE, y: c.y + (-ny * Math.cos(th) + Math.sin(c.heading) * Math.sin(th)) * LANE, heading: c.heading + th * NEAR };
      };
      // BACK DOWN IT, empty: the oldest of them nearest the road.
      backs.forEach((b, k) => {
        const trip = gone - backs.length + k, far = turnU(trip) * Math.max(0, b.left / b.of), q = onTrack(far, LANE);
        // (The last of the track is the way onto the road: to where its way home begins, and facing as that goes.)
        lorry(trip, b.to ? join({ ...q, heading: q.heading + Math.PI }, b.to, far) : { ...q, heading: q.heading + Math.PI }, false);
      });
      // THERE: emptied and about to go; at the crane; or waiting its turn behind it.
      for (let trip = gone; trip < j.delivered && trip < trips; trip++) {
        if (trip < tripNow) { const q = round(trip, 1); lorry(trip, q, false); continue; }
        if (trip === tripNow) {
          const at = sNow < T_OFF ? onTrack(slotU(trip), -LANE) : sNow < T_FWD ? onTrack(slotU(trip) + 1.0 * ease((sNow - T_OFF) / (T_FWD - T_OFF)), -LANE) : round(trip, (sNow - T_FWD) / (T_RND - T_FWD));
          lorry(trip, at, sNow < T_OFF);
          if (sNow < T_OFF) beds.set(trip, at);
          continue;
        }
        const k = trip - tripNow, from = slotU(tripNow) - k * GAP, to = slotU(tripNow + 1) - (k - 1) * GAP;
        lorry(trip, onTrack(Math.max(0.4, from + (to - from) * ease((sNow - MOVE0 - 0.02) / (MOVE1 - MOVE0))), -LANE), true);
      }
      // UP IT, from the road: each to the back of the queue as it is.
      drives.forEach((d, k) => {
        const trip = j.delivered + k, tail = Math.max(0.4, slotU(tripNow) - Math.max(0, trip - tripNow) * GAP);
        const far = tail * Math.max(0, Math.min(1, 1 - d.left / d.of));
        // (The first of the track is the way off the road: from where the lorry stopped on it, facing as it did.)
        lorry(trip, join(onTrack(far, -LANE), d.at, far), true);
      });
    }
    // ── THE PIECES IN, and the one in the slings ──
    let load: Slung | null = null, boom = 0, far = CRANE_REACH[0] * T;
    const cr = total ? onTrack(craneU, -(TRACK - CRANE_AT * NEAR)) : null;
    for (let q = Math.max(0, ci < 0 && turn >= 0 ? total - 40 : 0); q < total; q++) {
      const pc = pieces[q];
      if (pc.i < 2 * Math.floor(under ? f[SEWER.fill] : laid) - 5) continue;
      if (ci >= 0 ? q > ci || (q === ci && lf < UNHOOK) : turn < 0) break;
      // (Set, it shows until it is part of the run — or, in a trench, until the trench is filled over it.)
      if (setShown(pc)) put(pc, setAt(pc), hAt(pc.p), SET_Z, under ? 0.1 : 0.3);
    }
    if (cur && cr) {
      // Where it is picked from — its place on the bed of the lorry drawn up outside the crane — and where it is
      // set; round the crane from one to the other, over its front.
      const trip = PL.tripOf[ci], list = PL.trips[trip], lorry = beds.get(trip) ?? onTrack(slotU(trip), -LANE);
      const from = onBed(lorry, list.length - 1 - list.indexOf(ci)), to = setAt(cur);
      const a0 = Math.atan2(from.y - cr.y, from.x - cr.x), a1 = Math.atan2(to.y - cr.y, to.x - cr.x), r0 = Math.hypot(from.x - cr.x, from.y - cr.y), r1 = Math.hypot(to.x - cr.x, to.y - cr.y);
      let sweepBy = a1 - a0;
      while (sweepBy * NEAR > 0) sweepBy -= 2 * Math.PI * NEAR;
      while (sweepBy * NEAR <= -2 * Math.PI) sweepBy += 2 * Math.PI * NEAR;
      // (Hooked on; lifted, slewed and lowered; unhooked; and the boom back round, empty, for the next.)
      const carry = ease((lf - HOOKED) / 0.5), back = ease((lf - 0.72) / 0.26), on = lf < UNHOOK ? carry : 1 - back;
      boom = a0 + sweepBy * on;
      far = r0 + (r1 - r0) * on;
      if (lf >= HOOKED && lf < UNHOOK) load = put(cur, { x: cr.x + Math.cos(boom) * far, y: cr.y + Math.sin(boom) * far, heading: to.heading }, hAt(cur.p), from.z + (SET_Z - from.z) * carry + 1.5 * Math.sin(Math.PI * carry), 0.9);
    } else if (cr) boom = cr.heading + (Math.PI / 2) * NEAR;
    // ── THE CRANE, on its outriggers beside the line, and a banksman to see each piece in ──
    if (cr) {
      const p = cur ? cur.p : turn < 0 ? 0.5 : n - 0.5;
      const rk2 = CRANE_REACH.reduce((best, r0, q) => (Math.abs(r0 * T - far) < Math.abs(CRANE_REACH[best] * T - far) ? q : best), 0);
      const cu = placeAt("crane", cr.x, cr.y, cr.heading, cellH(cr.x, cr.y), [{ look: "craneCarrier", tint: YELLOW }, { look: CRANE_LOOKS[rk2], tint: YELLOW, heading: boom }]);
      // (Its rope hangs once it is stood where it works: not while it is driving there, nor before it has come.)
      const stood = !!cu && !awayNow.get(cu);
      // THE ROPE from the boom's head down to the hook: over the load, slings from it to the piece's two ends; or empty.
      const reach = Math.min(far, CRANE_REACH[CRANE_REACH.length - 1] * T);
      const tip = pt(scale, cr.x + Math.cos(boom) * reach, cr.y + Math.sin(boom) * reach, cellH(cr.x, cr.y) + craneTip(CRANE_REACH[rk2]) * M);
      const lw = Math.max(0.6, 0.55 * scale);
      if (!stood) { /* nothing hangs from a crane on the move */ }
      else if (load) {
        const r = stuff.r * HW * Math.SQRT2 * scale, hook: [number, number] = [load.x, load.y - r - 9 * scale];
        G.moveTo(tip[0], tip[1]).lineTo(hook[0], hook[1]).stroke({ color: 0x1f2226, width: lw });
        G.rect(hook[0] - 1.6 * scale, hook[1] - 2 * scale, 3.2 * scale, 4 * scale).fill({ color: 0xe9a71b });
        for (const [ox, oy] of load.ends) { const ex = (ox - oy) * HW * scale, ey = (ox + oy) * HH * scale; G.moveTo(hook[0], hook[1] + 2 * scale).lineTo(load.x + ex, load.y + ey - r).stroke({ color: 0x1f2226, width: lw }); }
      } else {
        const hook = pt(scale, cr.x + Math.cos(boom) * reach, cr.y + Math.sin(boom) * reach, cellH(cr.x, cr.y) + 2.6);
        G.moveTo(tip[0], tip[1]).lineTo(hook[0], hook[1]).stroke({ color: 0x1f2226, width: lw });
        G.rect(hook[0] - 1.6 * scale, hook[1] - 2 * scale, 3.2 * scale, 4 * scale).fill({ color: 0xe9a71b });
      }
      hand("banks", Math.max(0.3, p - 0.1), (under ? 0.72 : 0.5) * FAR, "stand", Math.PI / 2, VEST(1));
    }
    // ── WELDING: the welders' truck on the near side; a screen stood by the joint; two at it, and the sparks ──
    if (!under && f[MAIN.weld] > 0.5 && f[MAIN.weld] < n) {
      const kw = Math.floor(f[MAIN.weld]), jp = Math.max(0.5, kw), jt = by(jp), hj = hAt(kw);
      // (On the far side: the near one is the lorries' track.)
      place("welder", Math.max(0.5, f[MAIN.weld] - 0.9), [{ look: "pickup", tint: YELLOW }], 0, 0.82 * FAR);
      const w0 = hand("weld0", jp, 0.2 * NEAR, "work", -Math.PI / 2, VEST(0)), w1 = hand("weld1", jp, 0.2 * FAR, "work", Math.PI / 2, VEST(1));
      if (!still && w0?.there && w1?.there) {
        const [jx, jy] = pt(scale, jt.x, jt.y, hj + LIFT), fl = 0.5 + 0.5 * Math.sin(w * 47) * Math.sin(w * 31);
        G.circle(jx, jy, (3 + fl * 2) * scale).fill({ color: 0x9fd0ff, alpha: 0.35 + 0.3 * fl });
        G.circle(jx, jy, (2 + fl * 1.4) * scale).fill({ color: 0xffa62b, alpha: 0.6 + 0.35 * fl });
        G.circle(jx, jy, (0.9 + fl) * scale).fill({ color: 0xffffff });
        for (let q = 0; q < 7; q++) { const ph = (w * 3.1 + q * 0.37) % 1, a = q * 1.9 + Math.floor(w * 3.1 + q * 0.37) * 2.4; G.circle(jx + Math.cos(a) * ph * 11 * scale, jy - ph * 5 * scale + ph * ph * 13 * scale + Math.sin(a) * ph * 3 * scale, 0.75 * scale).fill({ color: 0xffd27a, alpha: 1 - ph }); }
      }
    }
    // ── INSPECTION: one in a white hat, walking the run behind the welders ──
    if (under) {
      // ── JOINTING: two down at the newest joint, one each side of the trench, making it ──
      if (f[SEWER.joint] > 0.5 && f[SEWER.joint] < n) {
        const jp = Math.floor(f[SEWER.joint] * 2) / 2;
        hand("joint0", jp, 0.4 * NEAR, "work", -Math.PI / 2, VEST(0));
        hand("joint1", jp, 0.72 * FAR, "work", Math.PI / 2, VEST(1));
      }
      // ── FILLING: a digger on the spoil's side, pulling the ridge back into the trench a bucket at a time ──
      if (f[SEWER.fill] > 0 && f[SEWER.fill] < n) {
        const q = ((w % DIG_ALL) + DIG_ALL) % DIG_ALL, a = by(f[SEWER.fill] + 0.5, 0.95 * FAR), to = by(f[SEWER.fill] + 0.5), toward = Math.atan2(to.y - a.y, to.x - a.x);
        const pose = q < DIG.dig * 0.45 ? "exDig" : q < DIG.dig ? "exDig2" : q < DIG.dig + DIG.lift + DIG.out ? "exLift" : q < DIG.dig + DIG.lift + DIG.out + DIG.tip ? "exDump" : "exLift";
        place("filler", f[SEWER.fill] + 0.5, [{ look: "exTracks", tint: YELLOW }, { look: still ? "exLift" : pose, tint: YELLOW, heading: toward }], 0, 0.95 * FAR);
      }
      // ── ROLLING: a roller up and down the filled trench behind, and the ground made good under it ──
      if (f[SEWER.roll] > 0 && f[SEWER.roll] < n) place("roller", Math.max(0.4, f[SEWER.roll] + 0.55 + (still ? 0 : 0.4 * Math.sin(w * 0.9))), [{ look: "roller", tint: YELLOW }]);
    }
    if (!under && f[MAIN.inspect] > 0.3 && !done) hand("inspect", f[MAIN.inspect], 0.28 * NEAR, "stand", -Math.PI / 2, [SKIN, LEGS, 0xf2f2f2, 0xf2f2f2, 0xffffff], 1.4);
    for (const [name, hd] of m.hands) if (!seenH.has(name)) { drop(hd.c); m.hands.delete(name); }
    // THE SADDLES, struck and standing till the main's own layer has them: the main's very footing and block.
    if (!under) for (let c = laid; c < n && f[MAIN.pour] - c >= 1; c++) {
      const sd = saddleOf(c);
      if (g.paved[sd.i]) continue;
      const name = `s${c}`, key = `saddle|${sd.along}|${scale}|${stuff.id}`;
      let q = M_.loose.get(name);
      if (q && q.key !== key) { destroyPipeDrawable(q.mesh); M_.loose.delete(name); q = undefined; }
      if (!q) { q = { mesh: saddleMesh(sd.along, scale, stuff.r), key, band: -1 }; M_.loose.set(name, q); }
      seenL.add(name);
      const [x, y] = pt(scale, sd.x, sd.y, drawnHeight(g, sd.x + 0.5, sd.y + 0.5)), band = Math.max(0, Math.min(bands.dynamicOf.length - 1, bandOf(Math.round(sd.x), Math.round(sd.y))));
      q.mesh.position.set(x, y);
      if (band !== q.band || !q.mesh.parent) { q.mesh.zIndex = sd.x + sd.y - band + 0.05; bands.dynamicOf[band]?.addChild(q.mesh); q.band = band; }
    }
    for (const [name, q] of m.loose) if (!seenL.has(name)) { destroyPipeDrawable(q.mesh); m.loose.delete(name); }
  };
  const clear = () => { for (const q of ground) drop(q); ground = []; of.clear(); };
  const pt = (scale: number, u: number, v: number, h: number): [number, number] => [(u - v) * HW * scale, (u + v) * HH * scale - h * HEIGHT_UNIT * scale];
  const into = (c: Container, was: number, x: number, y: number, base: readonly { u: number; v: number }[]): number => {
    let band = -Infinity;
    for (const p of base) band = Math.max(band, bandOf(Math.round(x + p.u), Math.round(y + p.v)));
    band = Math.max(0, Math.min(bands.dynamicOf.length - 1, band));
    const z = x + y - band;
    if (band !== was || !c.parent) { c.zIndex = z; bands.dynamicOf[band]?.addChild(c); }
    else if (Math.abs(c.zIndex - z) > 0.04) c.zIndex = z;
    return band;
  };
  return {
    sync(g, rev, scale, t, depth) {
      const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last));
      last = t;
      const jobs = g.lineJobs;
      const k = `${rev}|${scale}|${jobs.map((j) => [0, 1, 2].map((q) => Math.floor(lineFront(j, q) * FINE)).join(".")).join("|")}`;
      if (k !== key) {
        key = k;
        clear();
        /** The drawing of a band's share of the ground, made when first drawn on. */
        const gfx = (x: number, y: number): Graphics | null => {
          const band = bandOf(Math.round(x), Math.round(y)), layer = bands.pavedOf[band];
          if (!layer) return null;
          let q = of.get(band);
          if (!q) { q = new Graphics(); q.eventMode = "none"; q.context.batchMode = "batch"; layer.addChild(q); of.set(band, q); ground.push(q); }
          return q;
        };
        for (const j of jobs) {
          if (j.kind === "dredge") continue;
          const f = Array.from({ length: LINE_STAGES[j.kind] }, (_, q) => lineFront(j, q)), n = j.cells.length;
          /**
           * A band along the line from `a` to `b` tiles, between two edges each `s` to its side and `z` half steps up or
           * down — `s` toward the camera's far side when `cam`, else to the line's own side — cut into short lengths each
           * drawn with the tile it is on. An edge below the ground runs only from `a + lo` to `b - hi`.
           */
          const band = (a: number, b: number, s0: number, z0: number, s1: number, z1: number, colour: number, o: { cam?: boolean; zOf?: (p: number) => number; lo?: number; hi?: number; alpha?: number } = {}) => {
            if (b - a < 0.02) return;
            const lo = a + (o.lo ?? 0), hi = b - (o.hi ?? 0), deep = (z: number) => z < 0;
            if ((deep(z0) && deep(z1)) && hi - lo < 0.02) return;
            // CUT AT THE QUARTERS OF A TILE, so no piece lies across two tiles: a piece is drawn with the tile its middle is
            // on, and whatever of it lay on the next tile was drawn over by that tile's ground — a gap a tile.
            const cuts = [a];
            for (let k = Math.floor(a * 4) + 1; k / 4 < b; k++) cuts.push(k / 4);
            cuts.push(b);
            for (let q = 0; q + 1 < cuts.length; q++) {
              if (cuts[q + 1] - cuts[q] < 1e-4) continue;
              const c0 = cuts[q], c1 = cuts[q + 1];
              if (deep(z0) && deep(z1) && (c1 <= lo || c0 >= hi)) continue;
              const mid = alongLine(j.cells, (c0 + c1) / 2);
              const c = j.cells[Math.max(0, Math.min(n - 1, Math.floor((c0 + c1) / 2)))], flat = g.height[idx(g, c.x, c.y)];
              const fs = o.cam ? farSign(mid.heading) : 1;
              // (Filed with the tile it lies on — the later, if it lies on two — not the line's: the ground is drawn a
              // band at a time, and a later tile's would be drawn over it.)
              const on = (sd: number) => ({ x: mid.x - Math.sin(mid.heading) * sd * fs, y: mid.y + Math.cos(mid.heading) * sd * fs });
              const e0 = on(s0), e1 = on(s1), late = bandOf(Math.round(e1.x), Math.round(e1.y)) > bandOf(Math.round(e0.x), Math.round(e0.y)) ? e1 : e0;
              const G = gfx(late.x, late.y);
              if (!G) continue;
              // (What is below the ground shows nearer the camera than where it is: over the next tile's ground, which is
              // drawn after this one. So each piece reaches back for what of the tile before shows over its own.)
              const k = Math.cos(mid.heading) + Math.sin(mid.heading), ext = (z: number) => (z < 0 ? -z / 4 : 0);
              const from = (z: number) => (k > 0 ? c0 - ext(z) : c0), to = (z: number) => (k < 0 ? c1 + ext(z) : c1);
              // (On the ground as it is drawn: a trench up a slope is cut up the slope.)
              const side = (pp: number, sd: number, z: number) => {
                const p = alongLine(j.cells, deep(z) ? Math.max(lo, Math.min(hi, pp)) : pp), zz = z * (o.zOf ? o.zOf(pp) : 1);
                const x = p.x - Math.sin(p.heading) * sd * fs, y = p.y + Math.cos(p.heading) * sd * fs;
                return pt(scale, x, y, (groundMode() === "smooth" ? drawnHeight(g, x + 0.5, y + 0.5) : flat) + zz);
              };
              G.poly([...side(from(z0), s0, z0), ...side(to(z0), s0, z0), ...side(to(z1), s1, z1), ...side(from(z1), s1, z1)]).fill({ color: colour, alpha: o.alpha ?? 1 });
            }
          };
          if (j.kind === "sewer") {
            // The scar of the filled trench till it is rolled. THE OPEN TRENCH, between the filling and the cut, as the
            // camera sees into it: its floor, and its far wall, lit, topsoil over clay — no further down either than
            // the near lip lets be seen; stone bedded along the floor once it is shored; the end that faces the camera.
            // (Not a lid over the hole: a later tile's would be drawn over what stands in this one's.)
            const a = f[SEWER.fill], b = f[SEWER.cut], W = TRENCH_W, D = TRENCH_D, d = D / 4;
            band(f[SEWER.roll], a, -W + 0.01, 0, W - 0.01, 0, SCAR, { alpha: 0.9 });
            if (b - a >= 0.02) {
              const k = (p: number) => { const e = alongLine(j.cells, p); return Math.cos(e.heading) + Math.sin(e.heading); };
              const clip = { cam: true, lo: k(a) < 0 ? d : 0, hi: k(b) > 0 ? d : 0 };
              band(a, b, -W + d, -D, W, -D, TRENCH, clip);
              band(a, b, -W + d, -D + 0.1, W - 0.05, -D + 0.1, TRENCH, clip);
              band(a, Math.min(b, Math.floor(f[SEWER.shore])), -W + d, -D + 0.1, W - 0.05, -D + 0.1, BEDDING, { ...clip, hi: Math.floor(f[SEWER.shore]) < b ? 0 : clip.hi });
              band(a, b, W, 0, W, -D, TRENCH_SIDE, clip);
              band(a, b, W, 0, W, -0.3, TRENCH_TOP, clip);
              // THE TRENCH SHEETS lining the far wall, tile by tile as it is shored: steel, a seam at each sheet's edge.
              // (Drawn with the wall, not stood on the map: the next tile's ground would cut their feet off.)
              const sheets = Math.min(b, Math.floor(f[SEWER.shore]));
              if (sheets > a) {
                band(a, sheets, W, 0, W, -D, SHEET, { ...clip, hi: sheets < b ? 0 : clip.hi });
                for (let e = Math.ceil(a * 2) / 2; e <= sheets; e += 0.5) band(Math.max(a, e - 0.015), Math.min(sheets, e + 0.015), W, 0, W, -D, SHEET_SEAM, { cam: true, lo: -d, hi: -d });
              }
              for (const [p, out] of [[a, -1], [b, 1]] as const) {
                const e = alongLine(j.cells, p);
                if ((Math.cos(e.heading) + Math.sin(e.heading)) * out >= -1e-3) continue;
                const G = gfx(e.x, e.y), fs = farSign(e.heading);
                if (!G) continue;
                const c = j.cells[Math.max(0, Math.min(n - 1, Math.floor(p - (out > 0 ? 1e-3 : 0))))], flat = g.height[idx(g, c.x, c.y)];
                const S = (sd: number, z: number) => { const x = e.x - Math.sin(e.heading) * sd * fs, y = e.y + Math.cos(e.heading) * sd * fs; return pt(scale, x, y, (groundMode() === "smooth" ? drawnHeight(g, x + 0.5, y + 0.5) : flat) + z); };
                G.poly([...S(-W, 0), ...S(W, 0), ...S(W, -D), ...S(-W + d, -D)]).fill({ color: TRENCH_END });
                G.poly([...S(-W, 0), ...S(W, 0), ...S(W, -0.3), ...S(-W + 0.075, -0.3)]).fill({ color: TRENCH_TOP });
              }
              // THE SPOIL: a ridge along the far side, its crest rising and falling. Steep enough that its back is hidden
              // behind its crest — a back drawn would show through the next tile's front — so its front is all there is:
              // in shade at its foot, lit near the crest.
              const ridge = (p: number) => 0.95 + 0.16 * Math.sin(p * 5.3 + j.id) + 0.08 * Math.sin(p * 13.1 + 2 * j.id);
              const O = SPOIL_OFF * FAR_SIDE, fm = farSign(alongLine(j.cells, (a + b) / 2).heading), foot = O - fm * SPOIL_W, crest = O + fm * SPOIL_W * 0.15;
              band(a, b, foot, 0, crest, 1, SPOIL_DARK, { zOf: ridge });
              band(a, b, foot + (crest - foot) * 0.45, 0.55, crest, 1, SPOIL, { zOf: ridge });
              band(a, b, foot + (crest - foot) * 0.8, 0.88, crest, 1, SPOIL_TOP, { zOf: ridge });
            }
          }
          // (A MAIN has nothing drawn on the ground: it is the pipe itself that goes in. @see below)
        }
      }

      // ── THE MACHINES ────────────────────────────────────────────────────────────────────
      const seen = new Set<string>(), seenB = new Set<number>(), seenM = new Set<number>();
      let yards = false;
      for (const s of g.structures.values()) if (!s.build && hasYard(s) && YARDS.includes(s.def)) { yards = true; break; }
      if ((jobs.length || g.razeJobs.length || yards) && bakedCars() && !cars && !asked) { asked = true; void loadCarSprites().then((s) => { cars = s; }); }
      const P = bakedPeople() ? peopleLoaded() : null;
      if (bakedPeople() && !P && (jobs.length || g.razeJobs.length)) void peopleSprites();
      for (const j of jobs) {
        const w = (clocks.get(j.id) ?? j.id * 2.9) + (j.stalled > 0 ? 0 : dt);
        clocks.set(j.id, w);
        const n = j.cells.length, f0 = lineFront(j, 0);
        const place = (name: string, p: number, looks: { look: string; tint: number; heading?: number }[], turn = 0, across = 0): Unit | null => {
          if (!cars) return null;
          const id = `${j.id}:${name}`, on = alongLine(j.cells, p), c = j.cells[Math.max(0, Math.min(n - 1, Math.floor(p)))];
          const at = { x: on.x - Math.sin(on.heading) * across, y: on.y + Math.cos(on.heading) * across, heading: on.heading };
          return drive(name, id, at.x, at.y, at.heading + turn, groundMode() === "smooth" ? drawnHeight(g, at.x + 0.5, at.y + 0.5) : g.height[idx(g, c.x, c.y)], looks);
        };
        // ITS MACHINES COME AND GO BY ROAD (@see line-loads stepLinePlant): none of them on it till they have come from
        // the yard; then each DRIVES — from where it turned off the road to its work, from one place of work to the
        // next, back to the road when its trade is done and when the job is — never set down and never taken up.
        // (Each machine's crew's: `null`, no crews — no town to drive them; not there — not sent for, or gone — none of its machines.)
        const crewOfUnit = (name: string): LineCrew | undefined => (name.startsWith("low:") ? (name.slice(4, -1) as LineCrew) : UNIT_CREW[j.kind === "sewer" ? "sewer" : "main"][name]);
        const views = new Map<LineCrew, { plant: Plant | null; here: boolean; leaving: boolean; sent: PlantKind[]; loadersLeft: number; loaders: number } | null>();
        const crewView = (crew: LineCrew | undefined) => {
          if (!crew) return null;
          if (views.has(crew)) return views.get(crew)!;
          const gang = j.gangs?.[crew], kinds = LINE_CREWS[j.kind].find((c) => c.crew === crew)?.plant ?? [];
          const plant = !j.gangs ? null : !gang || gang.gone ? undefined : gang.plant === false ? null : gang.plant ?? undefined;
          const v = plant === undefined ? null : {
            plant, here: !plant || plant.here, leaving: plant?.leaving !== undefined,
            sent: plant?.home ? kinds.filter((k) => k !== "loader" && !plant.home!.includes(k)) : [],
            loadersLeft: plant?.home ? plant.home.filter((k) => k === "loader").length : Infinity, loaders: kinds.filter((k) => k === "loader").length,
          };
          views.set(crew, v);
          return v;
        };
        const hd = j.head ?? j.cells[0], dl = Math.hypot(j.cells[0].x - hd.x, j.cells[0].y - hd.y) || 1;
        const dxh = dl > 0.5 ? (j.cells[0].x - hd.x) / dl : 1, dyh = dl > 0.5 ? (j.cells[0].y - hd.y) / dl : 0;
        /**
         * Where a machine stands when it is not at work: PULLED OVER on the verge of the road it came by, a tile of its
         * own (@see kerb-spots) — a tracked one on the low-loader that brought it. With no verge free, the `k`th of a
         * row of them beside the haul track.
         */
        const park = (name: string, k: number): { x: number; y: number; heading: number } => {
          const spot = name.startsWith("low") ? name : PLANT_UNIT[name] === "loader" ? `low:${crewOfUnit(name)}${LOADER_IDX[name] ?? 0}` : name;
          return kerbSpot(g, `line:${j.id}:${spot}`, hd)
            ?? { x: hd.x + dxh * 1.0 - dyh * (0.75 + 0.62 * k) * -1, y: hd.y + dyh * 1.0 + dxh * (0.75 + 0.62 * k) * -1, heading: Math.atan2(dyh, dxh) };
        };
        /** (`pulled`: where it is sent is where it pulls over — it swings round to lie along the kerb there, not all at once.) */
        const drive = (name: string, id: string, x: number, y: number, heading: number, h: number, looks: { look: string; tint: number; heading?: number }[], pulled = false): Unit | null => {
          const view = crewView(crewOfUnit(name));
          if (!cars || !view || !view.here) return null;
          const { plant, leaving, sent, loadersLeft, loaders } = view;
          const kind = name.startsWith("low:") ? "loader" : PLANT_UNIT[name];
          let px = x, py = y, ph = heading, away = false;
          if (plant && kind) {
            // (Gone home already: the crane, the mixer, the pickup when theirs has set off; the diggers one to a low-loader.)
            const low = name.startsWith("low"), li = low ? Number(name.slice(-1)) : LOADER_IDX[name] ?? 0, goes = loaders - Math.min(loaders, loadersLeft);
            if (kind === "loader" ? li < goes : sent.includes(kind)) { poses.delete(id); return null; }
            // ITS TURN TO GO HOME: to where its way on the road begins — a tracked one up onto its low-loader, which carries it there.
            const going = plant.to && plant.to.kind === kind && (kind !== "loader" || li === goes) ? plant.to : null;
            if (going && kind === "loader" && !low) { poses.delete(id); return null; }
            let st = poses.get(id);
            if (!st) {
              // (Where it turned off the road is where it starts from: the very place its mover stopped.)
              let k = 0; for (const key of poses.keys()) if (key.startsWith(`${j.id}:`)) k++;
              const came = (plant.at ?? []).filter((a) => a.colour === PLANT_PAINT[kind]), from = came[Math.min(came.length - 1, li)] ?? park(name, k);
              st = { x: from.x, y: from.y, heading: "heading" in from ? from.heading : heading, k, looks, h }; poses.set(id, st);
            }
            // (By the road a tracked one stands on its low-loader; the rest in a row beside the track.)
            const rest = park(name, kind === "loader" ? 7 + li : st.k);
            if (going && low) looks = [{ look: "lowLoader", tint: YELLOW }];
            const tx = going ? going.x : leaving ? rest.x : x, ty = going ? going.y : leaving ? rest.y : y, ddx = tx - st.x, ddy = ty - st.y, d = Math.hypot(ddx, ddy), step = PLANT_SPEED * dt;
            if (d <= Math.max(step, 0.03)) { st.x = tx; st.y = ty; if (going) st.heading = going.heading; else if (leaving || pulled) st.heading = swing(st.heading, leaving ? rest.heading : heading, PARK_TURN * dt); else st.heading = heading; }
            else { st.x += (ddx / d) * step; st.y += (ddy / d) * step; st.heading = Math.atan2(ddy, ddx); away = true; }
            st.looks = looks; st.h = h;
            px = st.x; py = st.y; ph = st.heading;
          }
          let u = units.get(id);
          if (!u) { u = makeUnit(looks.length); units.set(id, u); }
          seen.add(id);
          // (Driving, its arm or its boom is carried square to it, not swung to its work.)
          const base = poseUnit(u, cars, away ? looks.map((l) => (l.heading !== undefined ? { ...l, heading: ph } : l)) : looks, { x: px, y: py, z: h, heading: ph, pitch: 0 }, scale, P ? { people: P, id: j.id * 8 + name.length } : null);
          u.band = into(u.c, u.band, px, py, base);
          awayNow.set(u, away);
          return u;
        };
        const placeAt = (name: string, x: number, y: number, heading: number, h: number, looks: { look: string; tint: number; heading?: number }[]): Unit | null => {
          if (!cars) return null;
          return drive(name, `${j.id}:${name}`, x, y, heading, h, looks);
        };
        if (j.kind === "sewer" && f0 < n) {
          // THE DIGGER backs along the line ahead of its trench: a bite out of the end of it, round to the side, tipped on the ridge.
          const q = ((w % DIG_ALL) + DIG_ALL) % DIG_ALL, at = alongLine(j.cells, f0 + 0.62);
          let pose = "exDig", slew = 0;
          if (q < DIG.dig) pose = q < DIG.dig * 0.45 ? "exDig" : "exDig2";
          else if (q < DIG.dig + DIG.lift) pose = "exLift";
          else if (q < DIG.dig + DIG.lift + DIG.out) { pose = "exLift"; slew = (q - DIG.dig - DIG.lift) / DIG.out; }
          else if (q < DIG.dig + DIG.lift + DIG.out + DIG.tip) { pose = "exDump"; slew = 1; }
          else { pose = "exLift"; slew = 1 - (q - DIG.dig - DIG.lift - DIG.out - DIG.tip) / DIG.back; }
          const house = at.heading + Math.PI - 0.95 * (slew * slew * (3 - 2 * slew));
          place("digger", f0 + 0.62, [{ look: "exTracks", tint: YELLOW }, { look: j.stalled > 0 ? "exLift" : pose, tint: YELLOW, heading: house }]);
        }
        if (j.kind !== "dredge") layMain(g, j, w, dt, scale, P, place, seenM, placeAt);
        if (j.gangs) {
          // WHAT IS NOT AT WORK STANDS BY THE ROAD: a machine whose trade has not begun, or is over, drives there and waits.
          for (const [id, st] of poses) if (id.startsWith(`${j.id}:`) && !seen.has(id)) { const name = id.slice(id.indexOf(":") + 1), at = park(name, PLANT_UNIT[name] === "loader" ? 7 + (LOADER_IDX[name] ?? 0) : st.k); drive(name, id, at.x, at.y, at.heading, st.h, st.looks, true); }
          // (Every one of them from when they came — one whose trade has not begun yet stands and waits, as it will after.)
          const hz = drawnHeight(g, hd.x + 0.5, hd.y + 0.5), dig = [{ look: "exTracks", tint: YELLOW }, { look: "exLift", tint: YELLOW, heading: 0 }];
          const stood: [string, { look: string; tint: number; heading?: number }[]][] = j.kind === "sewer"
            ? [["digger", dig], ["filler", dig], ["roller", [{ look: "roller", tint: YELLOW }]], ["crane", [{ look: "craneCarrier", tint: YELLOW }, { look: CRANE_LOOKS[0], tint: YELLOW, heading: 0 }]], ["welder", [{ look: "pickup", tint: YELLOW }]]]
            : [["footer", dig], ["mixer", [{ look: "mixer", tint: DRUM }]], ["crane", [{ look: "craneCarrier", tint: YELLOW }, { look: CRANE_LOOKS[0], tint: YELLOW, heading: 0 }]], ["welder", [{ look: "pickup", tint: YELLOW }]]];
          for (const [q, [name, looks]] of stood.entries()) if (!seen.has(`${j.id}:${name}`)) { const at = park(name, PLANT_UNIT[name] === "loader" ? 7 + (LOADER_IDX[name] ?? 0) : q); drive(name, `${j.id}:${name}`, at.x, at.y, at.heading, hz, looks, true); }
          // AND THE LOW-LOADERS that brought the tracked ones: bare by the road till they take them home.
          for (const c of LINE_CREWS[j.kind]) c.plant.forEach((kind, q) => {
            if (kind !== "loader") return;
            const li = c.plant.slice(0, q).filter((k) => k === "loader").length, name = `low:${c.crew}${li}`, at = park(name, 7 + li);
            drive(name, `${j.id}:${name}`, at.x, at.y, at.heading, drawnHeight(g, at.x + 0.5, at.y + 0.5), [{ look: "lowLoaderEmpty", tint: YELLOW }], true);
          });
        }
        const sail = j.barge || null, voyage = !!sail && (sail.out || sail.s < sail.path.length - 1);
        if (j.kind === "dredge" && (f0 < n || voyage)) {
          // THE DREDGER: a barge on the water over where it is working, a jib over its bow and a grab on a rope; mud in the water round it.
          seenB.add(j.id);
          let b = barges.get(j.id);
          if (!b) { const c = new Container(), gr = new Graphics(); c.eventMode = "none"; gr.context.batchMode = "batch"; c.addChild(gr); b = { c, g: gr, band: -1 }; barges.set(j.id, b); }
          // IT COMES BY WATER, AND GOES BY IT (@see line-loads stepBarge): up the river to the channel before its grab is
          // lowered, away down it when the channel is dug. And between the two it is never moved further than a barge moves.
          let want = alongLine(j.cells, Math.min(n - 1, f0 + 0.2));
          if (sail && voyage) {
            const q = Math.max(0, Math.min(sail.path.length - 1, sail.s)), k = Math.min(sail.path.length - 2, Math.floor(q)), fr = q - k, A = sail.path[k], B = sail.path[k + 1];
            want = { x: A.x + (B.x - A.x) * fr, y: A.y + (B.y - A.y) * fr, heading: Math.atan2(B.y - A.y, B.x - A.x) + (sail.out ? Math.PI : 0) };
          }
          let at = bargeAt.get(j.id);
          if (!at) { at = { ...want }; bargeAt.set(j.id, at); }
          else {
            const dx = want.x - at.x, dy = want.y - at.y, d = Math.hypot(dx, dy), step = 1.5 * dt;
            if (d <= step) { at.x = want.x; at.y = want.y; } else { at.x += (dx / d) * step; at.y += (dy / d) * step; }
            let turn = want.heading - at.heading;
            while (turn > Math.PI) turn -= 2 * Math.PI;
            while (turn < -Math.PI) turn += 2 * Math.PI;
            at.heading += Math.max(-1.6 * dt, Math.min(1.6 * dt, turn));
          }
          const working = !voyage && Math.hypot(want.x - at.x, want.y - at.y) < 0.05;
          const c = { x: Math.max(0, Math.min(g.w - 1, Math.round(at.x))), y: Math.max(0, Math.min(g.h - 1, Math.round(at.y))) };
          const h = g.height[idx(g, c.x, c.y)] + (depth?.(c.x, c.y) ?? 0);
          const G = b.g, ch = Math.cos(at.heading), sh = Math.sin(at.heading);
          /** A point of the barge: along it, across it, tiles; up, half steps — on the screen from its middle. */
          const at2 = (l: number, s: number, up: number): [number, number] => { const [x, y] = pt(scale, l * ch - s * sh, l * sh + s * ch, up); return [x, y]; };
          const box = (l0: number, l1: number, s: number, z0: number, z1: number, top: number, side: number) => {
            for (const sg of [-1, 1]) G.poly([...at2(l0, sg * s, z0), ...at2(l1, sg * s, z0), ...at2(l1, sg * s, z1), ...at2(l0, sg * s, z1)]).fill({ color: side });
            for (const l of [l0, l1]) G.poly([...at2(l, -s, z0), ...at2(l, s, z0), ...at2(l, s, z1), ...at2(l, -s, z1)]).fill({ color: side });
            G.poly([...at2(l0, -s, z1), ...at2(l1, -s, z1), ...at2(l1, s, z1), ...at2(l0, s, z1)]).fill({ color: top });
          };
          G.clear();
          // Mud in the water where the grab has been, drifting behind.
          if (working) for (let q = 0; q < 5; q++) { const ph = (w * 0.25 + q / 5) % 1, [x, y] = at2(-0.1 - ph * 0.7, ((q * 0.37) % 1 - 0.5) * 0.4, 0); G.circle(x, y, (5 + ph * 9) * scale).fill({ color: MUD, alpha: 0.4 * (1 - ph) }); }
          box(-0.34, 0.3, 0.15, 0, 0.3, DECK, HULL);
          box(-0.3, -0.1, 0.1, 0.3, 0.75, CABIN, 0xbfbab0);
          box(-0.36, -0.34, 0.15, 0, 0.3, HULL, HULL_SIDE);
          // The jib from the deck out over the bow, and the grab going down and coming up.
          const dip = working ? 0.5 + 0.5 * Math.sin(w * 1.1) : 0, tip = at2(0.5, 0, 1.3), foot = at2(0.05, 0, 0.3), grab = at2(0.5, 0, 1.15 - dip * 1.1);
          G.moveTo(foot[0], foot[1]).lineTo(tip[0], tip[1]).stroke({ color: JIB, width: Math.max(1.2, 2.4 * scale) });
          G.moveTo(tip[0], tip[1]).lineTo(grab[0], grab[1]).stroke({ color: 0x2b2e33, width: Math.max(0.8, scale) });
          G.poly([grab[0] - 3 * scale, grab[1], grab[0] + 3 * scale, grab[1], grab[0] + 2 * scale, grab[1] + 4 * scale, grab[0] - 2 * scale, grab[1] + 4 * scale]).fill({ color: 0x3a3f46 });
          const [x, y] = pt(scale, at.x, at.y, h);
          b.c.position.set(x, y);
          b.band = into(b.c, b.band, at.x, at.y, [{ u: 0.3, v: 0.3 }]);
        }
      }
      // ── WHAT IS BEING PULLED DOWN: taped off, a digger at its front pulling at it, dust over it, rubble heaping at its foot ──
      const seenR = new Set<number>(), seenFx = new Set<number>();
      for (const j of g.razeJobs) {
        // (Down, the job is only its digger's going: drawn on the plot the building stood on.)
        const s = g.structures.get(j.structure) ?? j.plot;
        if (!s) continue;
        seenR.add(j.id);
        const rp = j.plant || null, biting = !j.down && (!rp || rp.here);
        const w = (clocks.get(-j.id) ?? j.id * 1.7) + dt;
        clocks.set(-j.id, w);
        const h = g.height[idx(g, s.x, s.y)], p = Math.min(1, j.t / j.need);
        const x0 = s.x - 0.5, x1 = s.x + s.w - 0.5, y0 = s.y - 0.5, y1 = s.y + s.h - 0.5;
        let r = razing.get(j.id);
        if (!r) { const gr = new Graphics(); gr.eventMode = "none"; gr.context.batchMode = "batch"; r = { g: gr, band: -1 }; razing.set(j.id, r); }
        const band = Math.max(0, Math.min(bands.dynamicOf.length - 1, s.x + s.w - 1 + s.y + s.h - 1));
        if (band !== r.band || !r.g.parent) { r.g.zIndex = 3; bands.dynamicOf[band]?.addChild(r.g); r.band = band; }
        const G = r.g;
        G.clear();
        // Tape round it on posts, along the two near sides.
        if (!j.down) for (const [a, b] of [[[x0, y1], [x1, y1]], [[x1, y1], [x1, y0]]] as [number[], number[]][]) {
          for (let q = 0; q < 8; q++) {
            const [ax, ay] = pt(scale, a[0] + ((b[0] - a[0]) * q) / 8, a[1] + ((b[1] - a[1]) * q) / 8, h + 0.45), [bx, by] = pt(scale, a[0] + ((b[0] - a[0]) * (q + 1)) / 8, a[1] + ((b[1] - a[1]) * (q + 1)) / 8, h + 0.45);
            G.moveTo(ax, ay).lineTo(bx, by).stroke({ color: q % 2 ? 0xf1efe8 : 0xe8463c, width: Math.max(1, 1.4 * scale) });
          }
        }
        if (!j.down) for (const [u, v] of [[x0, y1], [x1, y1], [x1, y0]]) { const [px, py] = pt(scale, u, v, h); G.rect(px - scale, py - 6 * scale, 2 * scale, 6 * scale).fill({ color: 0xf4efe2 }); }
        // IT COMES DOWN A SECTION AT A TIME, from the digger's side: each shaken, gone onto its footing, masonry thrown and
        // dust up, a heap left where it stood — and the heaps then cleared into the lorry. @see raze-fx
        const came = rp?.at?.[0];
        // (The digger on the plot's own edge, never out in the road: the side it came to by road — it does not drive through the building to get round it — or, simply there, its front.)
        const at = came ? { x: Math.max(x0 + 0.18, Math.min(x1 - 0.18, came.x)), y: Math.max(y0 + 0.18, Math.min(y1 - 0.18, came.y)) } : { x: (x0 + x1) / 2, y: y1 - 0.18 };
        const standing = !j.down && !!g.structures.get(j.structure);
        const mounted = standing ? shownStructures()?.mounted.get(j.structure) : undefined;
        const fx = standing && biting ? razeFx.sync(j.id, g, s, mounted?.renderer.pieces?.(mounted.handle) ?? [], (mounted && g.structures.get(j.structure) && mounted.renderer.massing?.(mounted.handle, g.structures.get(j.structure)!)) || null, p, at, scale, dt, j.need) : null;
        if (standing) seenFx.add(j.id);
        // THE DIGGER at the middle of its front, turned to it: a bite, a pull, and round to drop it.
        if (cars) {
          const id = `raze:${j.id}`, q = ((w % DIG_ALL) + DIG_ALL) % DIG_ALL;
          // (Turned to the section it is pulling at, or the heap it is clearing.)
          // WHAT IT IS AT is settled a bite at a time — where the work was when it began this turn of its arm — and it
          // SLEWS there, no faster than a digger slews: never thrown from one piece to the next and back.
          const turn = Math.floor(w / DIG_ALL);
          let am = razeAim.get(j.id);
          const want = fx?.target && Math.hypot(fx.target.x - at.x, fx.target.y - at.y) > 0.05 ? fx.target : { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
          const wantFace = Math.hypot(want.x - at.x, want.y - at.y) > 0.05 ? Math.atan2(want.y - at.y, want.x - at.x) : -Math.PI / 2;
          if (!am) { am = { turn, to: wantFace, face: wantFace }; razeAim.set(j.id, am); }
          if (am.turn !== turn) { am.turn = turn; am.to = wantFace; }
          { const d = Math.atan2(Math.sin(am.to - am.face), Math.cos(am.to - am.face)), step = 1.2 * dt; am.face += Math.abs(d) <= step ? d : Math.sign(d) * step; }
          const face = am.face;
          // THE LORRY IT FILLS, stood beside it along the plot's edge: come empty, and away with the rubble.
          const nx = came ? came.x - at.x : 0, ny = came ? came.y - at.y : 1, nl = Math.hypot(nx, ny) || 1, tx = -ny / nl, ty = nx / nl;
          const inside = (sg: number) => at.x + tx * 0.85 * sg > x0 + 0.1 && at.x + tx * 0.85 * sg < x1 - 0.1 && at.y + ty * 0.85 * sg > y0 + 0.1 && at.y + ty * 0.85 * sg < y1 - 0.1;
          const side = inside(1) || !inside(-1) ? 1 : -1, lorryAt = { x: at.x + tx * 0.85 * side, y: at.y + ty * 0.85 * side, heading: Math.atan2(ty * side, tx * side) };
          const tipAt = Math.atan2(lorryAt.y - at.y, lorryAt.x - at.x), CAP = SPOIL_LOOKS.length - 1;
          const full = j.down || p >= RAZE.cleared ? 1 : fx?.phase === "clear" ? fx.loaded : 0;
          {
            const lo = rp ? follow(razeStand, `${id}:spoil`, rp, RAZE_PLANT, "spoil", 0, PLANT_COLOUR.spoil, {}, lorryAt, () => lorryAt, dt) : { at: lorryAt, away: false, loaded: false };
            if (lo.at) {
              let u = units.get(`${id}:spoil`);
              if (!u) { u = makeUnit(1); units.set(`${id}:spoil`, u); }
              seen.add(`${id}:spoil`);
              const hz = drawnHeight(g, lo.at.x + 0.5, lo.at.y + 0.5);
              const base = poseUnit(u, cars, [{ look: SPOIL_LOOKS[Math.max(0, Math.min(CAP, Math.round(full * CAP)))], tint: BLUE }], { x: lo.at.x, y: lo.at.y, z: hz, heading: lo.at.heading, pitch: 0 }, scale, P ? { people: P, id: j.id * 5 + 1 } : null);
              u.band = into(u.c, u.band, lo.at.x, lo.at.y, base);
            }
          }
          // IT CAME ON A LOW-LOADER, which did not wait (@see fleet/plant shuttle): driven off it where that stopped, to the
          // building's front; and, the building down, to the one come back for it and up onto it.
          const sh = rp ? shuttled(razePoses, razeAboard, id, rp, RAZE_PLANT, PLANT_COLOUR.loader, () => at, dt) : null;
          const fo = sh ? sh.tracked("digger", 0, { ...at, heading: face }) : { at: { ...at, heading: face }, away: false };
          if (fo.at) {
            let u = units.get(id);
            if (!u) { u = makeUnit(2); units.set(id, u); }
            seen.add(id);
            const work = biting && !fo.away && !!fx && fx.phase !== "done", clearing = fx?.phase === "clear";
            const pose = !work ? "exLift" : q < DIG.dig * 0.45 ? "exDig" : q < DIG.dig ? "exDig2" : q < DIG.dig + DIG.lift + DIG.out ? "exLift" : q < DIG.dig + DIG.lift + DIG.out + DIG.tip ? "exDump" : "exLift";
            const slew = q < DIG.dig + DIG.lift ? 0 : q < DIG.dig + DIG.lift + DIG.out ? (q - DIG.dig - DIG.lift) / DIG.out : q < DIG.dig + DIG.lift + DIG.out + DIG.tip ? 1 : 1 - (q - DIG.dig - DIG.lift - DIG.out - DIG.tip) / DIG.back;
            const hz = drawnHeight(g, fo.at.x + 0.5, fo.at.y + 0.5);
            const base = poseUnit(u, cars, [{ look: "exTracks", tint: YELLOW }, { look: pose, tint: YELLOW, heading: work ? (clearing ? face + Math.atan2(Math.sin(tipAt - face), Math.cos(tipAt - face)) * (slew * slew * (3 - 2 * slew)) : face + 0.9 * (slew * slew * (3 - 2 * slew))) : fo.at.heading }], { x: fo.at.x, y: fo.at.y, z: work ? h : hz, heading: fo.at.heading, pitch: 0 }, scale, P ? { people: P, id: j.id * 5 } : null);
            u.band = into(u.c, u.band, fo.at.x, fo.at.y, base);
          }
          for (const l of sh?.lows() ?? []) {
            let u = units.get(l.id);
            if (!u) { u = makeUnit(1); units.set(l.id, u); }
            seen.add(l.id);
            const hz = drawnHeight(g, l.x + 0.5, l.y + 0.5);
            const base = poseUnit(u, cars, [{ look: l.loaded ? "lowLoader" : "lowLoaderEmpty", tint: YELLOW }], { x: l.x, y: l.y, z: hz, heading: l.heading, pitch: 0 }, scale, null);
            u.band = into(u.c, u.band, l.x, l.y, base);
          }
        }
      }
      razeFx.keep(seenFx);
      for (const id of razeAim.keys()) if (!seenR.has(id)) razeAim.delete(id);
      for (const [id, r] of razing) if (!seenR.has(id)) { for (const k of [...razeStand.keys()]) if (k.startsWith(`raze:${id}:`)) razeStand.delete(k); drop(r.g); razing.delete(id); for (const k of [...razePoses.keys()]) if (k.startsWith(`raze:${id}:`)) razePoses.delete(k); for (const k of [...razeAboard]) if (k.startsWith(`raze:${id}:`)) razeAboard.delete(k); }
      // ── THE YARD'S CRANE: at the company's own building, between its stacks of pipe and its gate ──
      // It stands there always. A load sent for is a lorry drawn up beside it: three pieces off the stack, each
      // hooked, lifted, slewed over and set on the bed; then the lorry out of the gate, and onto the road.
      const seenY = new Set<string>(), town = getTown();
      if (yards && cars) for (const s of g.structures.values()) {
        if (s.build || !hasYard(s) || !YARDS.includes(s.def)) continue;
        const ox = s.x - 0.5, oy = s.y - 0.5, h = g.height[idx(g, s.x, s.y)] + (s.def === "garage" ? 0.15 : 0.3);
        // (A yard that faces the back of its plot is the same yard front to back: its lorry noses that way. One turned
        // to a road up its side is the whole plot turned: its pipe lies along the lorry, across the map. @see yardStep)
        const yc = inYard(YARD_CRANE, s), yb = inYard(YARD_BAY, s), turned = yardTurned(s);
        const cr = { x: ox + yc.u, y: oy + yc.v };
        // WHAT IS UNDER THE CRANE: the lorry stood in the bay being loaded — one of the fleet, drawn with the traffic
        // (@see fleet stepYard) — with pipe for a line, or pallets for a site, or stone for a road; and how far on.
        const ld = town.yard.find((q) => q.yard === s.id && q.phase === "loading") ?? null;
        const pipes = ld && typeof ld.load === "object" ? ld.load.pipes : null, crates = ld && !pipes ? ld : null;
        // ITS PIPE, on its chocks: THE VERY LENGTHS THAT ARE LAID — the mains' steel and, past a garage, the sewers'
        // iron beside it — two and one on them. What the crane loads comes off the stack of its own kind.
        const stacks = (s.def === "garage" ? YARD_STACKS.slice(0, 1) : YARD_STACKS).map((st) => ({ ...inYard(st, s), of: st.of }));
        stacks.forEach((st, si) => {
          const stuff = STUFF[st.of], R = stuff.r / ZT, key = `${scale}|${stuff.id}|${turned}`;
          for (let k = 0; k < 3; k++) {
            const side = yardStep(s, k < 2 ? (k - 0.5) * 2 * stuff.r * FLANGE_R : 0, 0);
            const name = `yard${s.id}:k${si}_${k}`, px = ox + st.u + side.x, py = oy + st.v + side.y, z = 0.055 + R * FLANGE_R * (k < 2 ? 1 : 1 + Math.sqrt(3));
            let m = yardLoose.get(name);
            if (m && m.key !== key) { destroyPipeDrawable(m.mesh); yardLoose.delete(name); m = undefined; }
            if (!m) { m = { mesh: lengthMesh(turned, scale, stuff), key, band: -1 }; yardLoose.set(name, m); }
            seenY.add(name);
            const [sx, sy] = pt(scale, px, py, h + z), band = Math.max(0, Math.min(bands.dynamicOf.length - 1, bandOf(Math.round(px), Math.round(py))));
            m.mesh.position.set(sx, sy);
            if (band !== m.band || !m.mesh.parent) { m.mesh.zIndex = px + py - band + 0.05 + (k < 2 ? 0 : 0.35); bands.dynamicOf[band]?.addChild(m.mesh); m.band = band; }
          }
        });
        const mine = pipes ? stacks.find((st) => st.of === (pipes === "main" ? "main" : "drain")) ?? stacks[0] : stacks[0];
        const stack = { x: ox + mine.u, y: oy + mine.v };
        const q = ld ? 1 - Math.max(0, Math.min(1, ld.left / ld.of)) : -1, ease = (v: number) => { const e = Math.max(0, Math.min(1, v)); return e * e * (3 - 2 * e); };
        const unit = (name: string, x: number, y: number, heading: number, looks: { look: string; tint: number; heading?: number }[]) => {
          const id = `yard${s.id}:${name}`;
          let u = units.get(id);
          if (!u) { u = makeUnit(looks.length); units.set(id, u); }
          seen.add(id);
          const base = poseUnit(u, cars!, looks, { x, y, z: h, heading, pitch: 0 }, scale, P ? { people: P, id: s.id * 8 + name.length } : null);
          u.band = into(u.c, u.band, x, y, base);
        };
        let boom = Math.atan2(stack.y - cr.y, stack.x - cr.x), far = Math.hypot(stack.x - cr.x, stack.y - cr.y), held: { x: number; y: number; z: number } | null = null;
        let crate: { x: number; y: number; z: number } | null = null;
        const lorry = { x: ox + yb.u, y: oy + yb.v };
        if (crates) {
          // PALLETS FOR A SITE, STONE FOR A ROAD: a pallet swung off the ground onto the lorry.
          const qc = q;
          if (qc > 0.1 && qc < 0.9) {
            const e = ease((qc - 0.1) / 0.8), back = yardStep(s, 0, -0.12), bed = { x: lorry.x + back.x, y: lorry.y + back.y }, a0 = Math.atan2(stack.y - cr.y, stack.x - cr.x), a1 = Math.atan2(bed.y - cr.y, bed.x - cr.x);
            let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
            const r0 = Math.hypot(stack.x - cr.x, stack.y - cr.y), r1 = Math.hypot(bed.x - cr.x, bed.y - cr.y);
            boom = a0 + d * e; far = r0 + (r1 - r0) * e;
            crate = { x: cr.x + Math.cos(boom) * far, y: cr.y + Math.sin(boom) * far, z: 0.5 + (1.25 * M - 0.5) * e + 1.5 * Math.sin(Math.PI * e) };
          }
        }
        if (pipes) {
          const stuff = STUFF[pipes], R = stuff.r / ZT;
          for (let b = 0; b < 3; b++) {
            const t0 = 0.04 + b * 0.31, t1 = t0 + 0.27;
            if (q < t0) continue;
            const on = yardStep(s, -(b < 2 ? (b - 0.5) * 2 * stuff.r * FLANGE_R : 0), -0.12);
            const bed = { x: lorry.x + on.x, y: lorry.y + on.y, z: 1.27 * M + R * FLANGE_R * (b < 2 ? 1 : 1 + Math.sqrt(3)) };
            let at = bed;
            if (q < t1) {
              // (Round the crane from the stack to the bed, up and over.)
              const e = ease((q - t0) / (t1 - t0)), a0 = Math.atan2(stack.y - cr.y, stack.x - cr.x), a1 = Math.atan2(bed.y - cr.y, bed.x - cr.x);
              let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
              const r0 = Math.hypot(stack.x - cr.x, stack.y - cr.y), r1 = Math.hypot(bed.x - cr.x, bed.y - cr.y);
              boom = a0 + d * e; far = r0 + (r1 - r0) * e;
              at = { x: cr.x + Math.cos(boom) * far, y: cr.y + Math.sin(boom) * far, z: 0.9 + (bed.z - 0.9) * e + 1.4 * Math.sin(Math.PI * e) };
              held = at;
            }
            const name = `yard${s.id}:p${b}`, key = `${scale}|${stuff.id}|${turned}`;
            let m = yardLoose.get(name);
            if (m && m.key !== key) { destroyPipeDrawable(m.mesh); yardLoose.delete(name); m = undefined; }
            if (!m) { m = { mesh: lengthMesh(turned, scale, stuff), key, band: -1 }; yardLoose.set(name, m); }
            seenY.add(name);
            const [px, py] = pt(scale, at.x, at.y, h + at.z), band = Math.max(0, Math.min(bands.dynamicOf.length - 1, bandOf(Math.round(at.x), Math.round(at.y))));
            m.mesh.position.set(px, py);
            const zi = at.x + at.y - band + (held === at ? 0.9 : b < 2 ? 0.4 : 0.75);
            if (band !== m.band || !m.mesh.parent) { m.mesh.zIndex = zi; bands.dynamicOf[band]?.addChild(m.mesh); m.band = band; }
            else if (Math.abs(m.mesh.zIndex - zi) > 0.04) m.mesh.zIndex = zi;
          }
        }
        const rk = CRANE_REACH.reduce((best, r0, k2) => (Math.abs(r0 * T - far) < Math.abs(CRANE_REACH[best] * T - far) ? k2 : best), 0);
        unit("crane", cr.x, cr.y, turned ? 0 : Math.PI / 2, [{ look: "craneCarrier", tint: YELLOW }, { look: CRANE_LOOKS[rk], tint: YELLOW, heading: boom }]);
        // ITS ROPE AND HOOK: over what it has hold of, or hanging.
        let G = yardRopes.get(s.id);
        if (!G) { G = new Graphics(); G.eventMode = "none"; G.context.batchMode = "batch"; yardRopes.set(s.id, G); }
        const band = Math.max(0, Math.min(bands.dynamicOf.length - 1, bandOf(Math.round(cr.x), Math.round(cr.y)) + 1));
        if (G.parent !== bands.dynamicOf[band]) { G.zIndex = 9; bands.dynamicOf[band]?.addChild(G); }
        G.clear();
        const reach = Math.min(far, CRANE_REACH[CRANE_REACH.length - 1] * T), tip = pt(scale, cr.x + Math.cos(boom) * reach, cr.y + Math.sin(boom) * reach, h + craneTip(CRANE_REACH[rk]) * M);
        const hook = held ? pt(scale, held.x, held.y, h + held.z + 0.75) : pt(scale, cr.x + Math.cos(boom) * reach, cr.y + Math.sin(boom) * reach, h + 2.6), lw = Math.max(0.6, 0.55 * scale);
        G.moveTo(tip[0], tip[1]).lineTo(hook[0], hook[1]).stroke({ color: 0x1f2226, width: lw });
        G.rect(hook[0] - 1.6 * scale, hook[1] - 2 * scale, 3.2 * scale, 4 * scale).fill({ color: 0xe9a71b });
        if (held) { const hp = pt(scale, held.x, held.y, h + held.z); for (const dy of [-0.16, 0.16]) { const e = pt(scale, held.x + (turned ? dy : 0), held.y + (turned ? 0 : dy), h + held.z + 0.2); G.moveTo(hook[0], hook[1] + 2 * scale).lineTo(e[0], e[1] + (hp[1] - hp[1])).stroke({ color: 0x1f2226, width: lw }); } }
        if (crate) {
          // (What it has hold of: a pallet in its wrap, on four chains.)
          const B = (dx: number, dy: number, dz: number) => pt(scale, crate!.x + dx, crate!.y + dy, h + crate!.z + dz), w2 = 0.05, hh = 0.42;
          const hk = pt(scale, crate.x, crate.y, h + crate.z + hh + 0.5);
          G.moveTo(tip[0], tip[1]).lineTo(hk[0], hk[1]).stroke({ color: 0x1f2226, width: lw });
          for (const [dx, dy] of [[-w2, -w2], [w2, -w2], [w2, w2], [-w2, w2]]) { const c = B(dx, dy, hh); G.moveTo(hk[0], hk[1]).lineTo(c[0], c[1]).stroke({ color: 0x1f2226, width: lw }); }
          G.poly([...B(w2, -w2, hh), ...B(w2, w2, hh), ...B(w2, w2, 0), ...B(w2, -w2, 0)]).fill({ color: 0x8f6a3c });
          G.poly([...B(-w2, w2, hh), ...B(w2, w2, hh), ...B(w2, w2, 0), ...B(-w2, w2, 0)]).fill({ color: 0xb98a4e });
          G.poly([...B(-w2, -w2, hh), ...B(w2, -w2, hh), ...B(w2, w2, hh), ...B(-w2, w2, hh)]).fill({ color: 0xcfa468 });
        }
        seenY.add(`rope${s.id}`);
      }
      for (const [name, m] of yardLoose) if (!seenY.has(name)) { destroyPipeDrawable(m.mesh); yardLoose.delete(name); }
      for (const [id, G] of yardRopes) if (!seenY.has(`rope${id}`)) { drop(G); yardRopes.delete(id); }
      for (const [id, u] of units) if (!seen.has(id)) { drop(u.c); units.delete(id); }
      for (const id of poses.keys()) { const jid = Number(id.slice(0, id.indexOf(":"))); if (!jobs.some((q) => q.id === jid)) poses.delete(id); }
      for (const [id, b] of barges) if (!seenB.has(id)) { drop(b.c); barges.delete(id); bargeAt.delete(id); }
      for (const [id, m] of mains) if (!seenM.has(id)) { dropMain(m); mains.delete(id); }
      for (const id of clocks.keys()) if (id >= 0 ? !jobs.some((j) => j.id === id) : !g.razeJobs.some((j) => j.id === -id)) clocks.delete(id);
    },
    destroy() { razeFx.destroy(); for (const m of yardLoose.values()) destroyPipeDrawable(m.mesh); yardLoose.clear(); for (const G of yardRopes.values()) drop(G); yardRopes.clear(); for (const m of mains.values()) dropMain(m); mains.clear(); clear(); for (const r of razing.values()) drop(r.g); razing.clear(); for (const u of units.values()) drop(u.c); for (const b of barges.values()) drop(b.c); units.clear(); barges.clear(); clocks.clear(); },
  };
}
