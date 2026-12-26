/**
 * World v2 — the RTS build cursor (plan §6.1).
 *
 * Engine feature, not debug chrome: every tool routes through it, so a 1×1
 * terrain brush, a drag stroke and a future 5×5 structure all get the same
 * affordance from one code path. The tool only ever supplies cells.
 *
 * An outline and a tint per cell, in the OVERLAY above the world: always
 * readable, even where something tall would hide the footprint.
 */
import { Container, Graphics, MeshSimple, Texture } from "pixi.js";

import { HEIGHT_UNIT, HH, HW, cellToWorld, type Cell } from "../iso";
import { VOID, idx, inBounds, surfaceHeightAt, type Grid } from "../grid";
import { cellDiamond, drawDeckPiers } from "../render/overlays";
import { bankCorners } from "../render/drawn";
import type { ToolId } from "./tools";

/** Green when placeable, red when not. Per CELL, never per footprint. */
export const CURSOR_OK = 0x7cfc9a;
export const CURSOR_BLOCKED = 0xff6b6b;
/** What Demolish will take, a stronger red than a cell refused; and a tile it has nothing to take on. @see demolishTakes */
export const CURSOR_TAKES = 0xff3b30;
/** A pipe that could be laid but would not work as it stands. @see strokeVerdict */
export const CURSOR_SHORT = 0xf0b040;
export const CURSOR_IDLE = 0xaab4c2;

export type CellVerdict = { ok: boolean; reason?: string };

/**
 * Per-cell validity. A boolean for the whole footprint is the frustrating
 * version: when a 5×5 is blocked you need to know WHICH cells are the problem.
 */
export type Validator = (grid: Grid, x: number, y: number) => CellVerdict;

const OFF_MAP: CellVerdict = { ok: false, reason: "off map" };

export const validatePaint: Validator = (grid, x, y) =>
  inBounds(grid, x, y) ? { ok: true } : OFF_MAP;

export const validateErase: Validator = (grid, x, y) => {
  if (!inBounds(grid, x, y)) return OFF_MAP;
  if (grid.terrain[idx(grid, x, y)] === VOID) return { ok: false, reason: "already empty" };
  return { ok: true };
};

export function validatorFor(tool: ToolId): Validator {
  return tool === "erase" ? validateErase : validatePaint;
}

/**
 * The four diamond edges of a cell, each paired with the neighbour it faces.
 *
 * Worth deriving rather than guessing: a step of +1 in x moves the cell
 * down-RIGHT in world space (+HW, +HH), which bisects the East and South
 * vertices — so the E→S edge is the one facing (x+1, y), and so on round.
 * Getting this wrong yields a perimeter with holes in it.
 */
const EDGES = [
  { dx: 0, dy: -1, a: 0, b: 1 },  // N→E faces (x, y-1)
  { dx: 1, dy: 0, a: 1, b: 2 },   // E→S faces (x+1, y)
  { dx: 0, dy: 1, a: 2, b: 3 },   // S→W faces (x, y+1)
  { dx: -1, dy: 0, a: 3, b: 0 },  // W→N faces (x-1, y)
] as const;

/** The same diamond as the tile layers, as [N, E, S, W] vertex pairs; tilted, where its corners are given heights of their own. */
function vertices(x: number, y: number, h: number, scale: number, tilt?: Tilt) {
  const p = cellDiamond(x, y, tilt ? 0 : h, scale), up = (k: number) => (tilt ? tilt[k] * HEIGHT_UNIT * scale : 0);
  return [[p[0], p[1] - up(0)], [p[2], p[3] - up(1)], [p[4], p[5] - up(2)], [p[6], p[7] - up(3)]] as const;
}

/** A cell's four corners' heights, in half steps: the top of its diamond, then round to the right, the bottom, the left. */
export type Tilt = readonly [number, number, number, number];

/** The level a cell's cursor is drawn at: its surface, or its standing water's when `wet`. */
function levelAt(grid: Grid, x: number, y: number, wet = false): number {
  const i = idx(grid, x, y);
  return surfaceHeightAt(grid, x, y) + (wet && grid.deck[i] === 0 ? grid.pool[i] : 0);
}

/**
 * A cell's corners where the ground under the cursor is DRAWN as a bank (@see render/drawn.ts) and the cursor is
 * on that ground — not at a level it was told, nor on the water over it: the outline lies on the bank.
 */
function bankTilt(grid: Grid, x: number, y: number, wet = false, level?: (x: number, y: number) => number | undefined): Tilt | undefined {
  if (!inBounds(grid, x, y) || level?.(x, y) !== undefined) return undefined;
  const i = idx(grid, x, y);
  if (grid.deck[i] !== 0 || (wet && grid.pool[i] > 0)) return undefined;
  return bankCorners(grid, x, y);
}

/**
 * Outer boundary of a footprint as world-space segments.
 *
 * An edge is on the perimeter when the cell across it is not in the footprint.
 * Each segment uses its OWN cell's SURFACE height, so a footprint straddling a
 * step traces the terrain rather than floating at one level — and one
 * straddling the end of a bridge climbs onto the span. @see surfaceHeightAt
 */
export function footprintPerimeter(
  grid: Grid,
  cells: readonly Cell[],
  scale: number,
  wet = false,
  level?: (x: number, y: number) => number | undefined,
  tilt?: (x: number, y: number) => Tilt | undefined,
): [number, number, number, number][] {
  // A MASK OVER THE GRID, not a set of "x,y" strings: a pour dragged over a
  // 128 tile map is sixteen thousand cells, and this ran on every pointer
  // move. Cells off the map are rare and keep a set of their own.
  const mask = new Uint8Array(grid.w * grid.h);
  const off = new Set<string>();
  for (const c of cells) {
    if (inBounds(grid, c.x, c.y)) mask[c.y * grid.w + c.x] = 1;
    else off.add(`${c.x},${c.y}`);
  }
  const has = (x: number, y: number) => inBounds(grid, x, y)
    ? mask[y * grid.w + x] === 1
    : off.size > 0 && off.has(`${x},${y}`);
  const out: [number, number, number, number][] = [];
  for (const c of cells) {
    if (!inBounds(grid, c.x, c.y)) continue;
    // AN INTERIOR CELL HAS NO EDGE TO DRAW, and is most of a big footprint:
    // asked first, so only the rim works out its corners.
    if (EDGES.every((e) => has(c.x + e.dx, c.y + e.dy))) continue;
    const v = vertices(c.x, c.y, level?.(c.x, c.y) ?? levelAt(grid, c.x, c.y, wet), scale, tilt?.(c.x, c.y) ?? bankTilt(grid, c.x, c.y, wet, level));
    for (const e of EDGES) {
      if (has(c.x + e.dx, c.y + e.dy)) continue;
      out.push([v[e.a][0], v[e.a][1], v[e.b][0], v[e.b][1]]);
    }
  }
  return out;
}

export type CursorInput = {
  cells: readonly Cell[];
  tool: ToolId;
  scale: number;
  /**
   * Per-cell validity for this footprint, when the tool's own is not the
   * whole story — a structure that must stand on a river's bank, say, which
   * no cell can answer alone. @see validatorFor
   */
  valid?: Validator;
  /**
   * Drawn on the WATER, where a cell has any standing: for a tool that works
   * the river as it is seen, whose bed may lie well below. @see levelAt
   */
  wet?: boolean;
  /**
   * Where a cell WILL stand, in half steps, where the tool moves the ground:
   * a road graded over a hill is shown as it will lie. @see gradeRoad
   */
  level?: (x: number, y: number) => number | undefined;
  /** And how it will tilt: a ramp of that road, by its corners. Must change only when `level` does. @see Tilt */
  tilt?: (x: number, y: number) => Tilt | undefined;
  /** One colour for all of it, in place of green and red: a tool that takes away. @see CURSOR_TAKES */
  colour?: number;
};

/**
 * Cheap identity for a cursor state.
 *
 * The cursor redraws on CHANGE, not per frame — the same discipline as the
 * tile layers. Cells, heights, validity and scale are everything the
 * drawing depends on, so if the signature matches, the picture would too.
 */
export function cursorSignature(grid: Grid, input: CursorInput, valid: Validator): string {
  // HASHED, NOT SPELLED OUT. A part per cell joined into one string was a
  // string of sixteen thousand parts for a pour dragged over a 128 tile map,
  // built on every pointer move to find out whether anything changed. Two
  // independent 32 bit hashes of the same numbers, and the count, say the
  // same thing for a few integer multiplies a cell.
  let h1 = 0x811c9dc5 | 0, h2 = 0x5bd1e995 | 0;
  const mix = (v: number) => {
    h1 = Math.imul(h1 ^ v, 0x01000193);
    h2 = Math.imul(h2 ^ v, 0x5bd1e995) ^ (h2 >>> 15);
  };
  for (const c of input.cells) {
    // THE HEIGHT IT DRAWS AT, not the terrain's: laying a deck under the
    // pointer moves the cursor and changes nothing else, and a signature off
    // the ground would call that the same picture and skip the redraw.
    const on = inBounds(grid, c.x, c.y);
    const h = on ? input.level?.(c.x, c.y) ?? levelAt(grid, c.x, c.y, input.wet) : 0;
    const t = on ? input.tilt?.(c.x, c.y) ?? bankTilt(grid, c.x, c.y, input.wet, input.level) : undefined;
    if (t) for (const z of t) mix(Math.round(z * 64));
    const d = on ? grid.deck[idx(grid, c.x, c.y)] : 0;
    mix(c.x); mix(c.y); mix(Math.round(h * 64)); mix(d);
    mix(valid(grid, c.x, c.y).ok ? 1 : 0);
  }
  return [
    input.tool, input.scale.toFixed(4), input.colour ?? "",
    input.cells.length, h1 >>> 0, h2 >>> 0,
  ].join("|");
}

export type BuildCursor = {
  outline: Graphics;
  /** Cells the last update drew, and how many were blocked. */
  cells: readonly Cell[];
  blocked: number;
  update: (grid: Grid, input: CursorInput) => boolean;
  clear: () => void;
  destroy: () => void;
};

/** @param overlay container ABOVE the world, inside the viewport */
export function createBuildCursor(overlay: Container): BuildCursor {
  const outline = new Graphics();
  outline.eventMode = "none";
  outline.zIndex = 1000;      // above the debug overlays, whatever order they mount in
  overlay.addChild(outline);

  // THE TINT AS TWO MESHES, open and blocked, under the outline. It was a
  // diamond and a fill per cell in the outline's Graphics, and Pixi builds a
  // shape object per call: a pour dragged over a 128 tile map was sixteen
  // thousand of them and 159 ms on every pointer move. Four corners a cell in
  // a typed array is the same picture for well under a millisecond.
  const tints: (MeshSimple | null)[] = [null, null];
  const setTint = (k: 0 | 1, corners: Float32Array, n: number, color: number) => {
    let m = tints[k];
    if (n === 0) { if (m) m.visible = false; return; }
    const verts = corners.subarray(0, n * 8);
    if (!m || m.vertices.length !== n * 8) {
      m?.destroy();
      const indices = new Uint32Array(n * 6);
      for (let q = 0; q < n; q++) {
        const o = q * 4, w = q * 6;
        indices[w] = o; indices[w + 1] = o + 1; indices[w + 2] = o + 2;
        indices[w + 3] = o; indices[w + 4] = o + 2; indices[w + 5] = o + 3;
      }
      m = new MeshSimple({
        texture: Texture.WHITE, vertices: Float32Array.from(verts),
        uvs: new Float32Array(n * 8), indices,
      });
      m.eventMode = "none";
      m.zIndex = 999;                            // under the outline
      m.alpha = 0.28;
      overlay.addChild(m);
      tints[k] = m;
    } else {
      m.vertices = Float32Array.from(verts);
    }
    m.tint = color;
    m.visible = true;
  };

  const cursor: BuildCursor = {
    outline,
    cells: [],
    blocked: 0,
    update: () => false,
    clear: () => {},
    destroy: () => {},
  };

  let signature = "";

  cursor.clear = () => {
    outline.clear();
    for (const m of tints) if (m) m.visible = false;
    cursor.cells = [];
    cursor.blocked = 0;
    signature = "";
  };

  cursor.update = (grid, input) => {
    const valid = input.valid ?? validatorFor(input.tool);
    const sig = cursorSignature(grid, input, valid);
    if (sig === signature) return false;
    signature = sig;

    outline.clear();

    if (!input.cells.length) {
        cursor.cells = [];
      cursor.blocked = 0;
      return true;
    }

    let blocked = 0;

    // THREE SWEEPS, not one shape at a time. A diamond and a fill per cell was
    // sixteen thousand fills for a pour dragged over a 128 tile map, and Pixi
    // tessellates every one again when the outline is next drawn — the render
    // call's own time went from 5 ms to 19 with the drag. So the piers, then
    // every open cell's diamond under ONE fill, then every blocked one under
    // another: the same picture, piers under the tint as before, in three
    // instructions. @see drawDeckPiers
    const heights = new Float64Array(input.cells.length);
    const oks = new Uint8Array(input.cells.length);
    for (let n = 0; n < input.cells.length; n++) {
      const c = input.cells[n];
      if (!inBounds(grid, c.x, c.y)) { blocked++; continue; }
      // ON THE SURFACE PICKING CHOSE. A deck and the ground under it share a
      // cell, and the march stops at the deck — so a cursor drawn off
      // `grid.height` sat in the channel under the span the pointer was on,
      // which is the one reading of a bridge nobody wants.
      heights[n] = input.level?.(c.x, c.y) ?? levelAt(grid, c.x, c.y, input.wet);
      const ok = valid(grid, c.x, c.y).ok;
      oks[n] = ok ? 1 : 2;
      if (!ok) blocked++;
      // And say what it is standing on, or two surfaces one above the other
      // are one diamond and the picture is ambiguous. @see drawDeckPiers
      drawDeckPiers(outline, grid, c.x, c.y, input.scale, input.colour ?? (ok ? CURSOR_OK : CURSOR_BLOCKED));
    }
    // per-cell tint, so a partly blocked footprint says which cells
    for (const want of [1, 2] as const) {
      const corners = new Float32Array(input.cells.length * 8);
      let q = 0;
      const hw = HW * input.scale, hh = HH * input.scale;
      for (let n = 0; n < input.cells.length; n++) {
        if (oks[n] !== want) continue;
        const c = input.cells[n];
        // cellDiamond's four corners, written straight into the array; each at its own height on a ramp to be.
        const t = input.tilt?.(c.x, c.y) ?? bankTilt(grid, c.x, c.y, input.wet, input.level);
        const { wx, wy } = cellToWorld(c.x, c.y, t ? 0 : heights[n], input.scale);
        const up = (k: number) => (t ? t[k] * HEIGHT_UNIT * input.scale : 0);
        const o = q * 8;
        corners[o] = wx; corners[o + 1] = wy - hh - up(0);
        corners[o + 2] = wx + hw; corners[o + 3] = wy - up(1);
        corners[o + 4] = wx; corners[o + 5] = wy + hh - up(2);
        corners[o + 6] = wx - hw; corners[o + 7] = wy - up(3);
        q++;
      }
      setTint(want === 1 ? 0 : 1, corners, q, input.colour ?? (want === 1 ? CURSOR_OK : CURSOR_BLOCKED));
    }
    // perimeter last and bolder, so the footprint reads as one shape
    for (const [x0, y0, x1, y1] of footprintPerimeter(grid, input.cells, input.scale, input.wet, input.level, input.tilt)) {
      outline.moveTo(x0, y0).lineTo(x1, y1);
    }
    outline.stroke({
      color: input.colour ?? (blocked ? CURSOR_BLOCKED : CURSOR_OK),
      width: 2,
      alpha: 0.95,
      pixelLine: true,
    });

    cursor.cells = input.cells;
    cursor.blocked = blocked;
    return true;
  };

  cursor.destroy = () => {
    cursor.clear();
    for (const m of tints) m?.destroy();
    outline.destroy();
  };

  return cursor;
}
