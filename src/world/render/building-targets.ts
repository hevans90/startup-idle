/**
 * World v2 — THE BUILDINGS THE THING IN HAND CAN GO TO, lit: a clear box round the whole of each, its plot washed, so
 * one stands out among a street of others; and brighter, pulsing, the one under the pointer and the one a pipe was
 * started from. The steady ones are redrawn only when they change; only the few held are drawn each frame.
 * @see pipes/targets, LeaderPlacement
 */
import { Container, Graphics } from "pixi.js";

import { idx, inBounds, type Grid, type Structure } from "../grid";
import { HEIGHT_UNIT, HH, HW } from "../iso";
import { OPEN_COLOUR } from "./open-highlight";

export const TARGET_COLOUR = { leader: OPEN_COLOUR, water: 0x5cc8ff, slop: 0xf0a860 } as const;
/** Pulses a second. */
const PULSE = 1.2;
/** The least a box stands, in local pixels at scale 1: a flat plot still has sides. */
const LOW = 6;

export type BuildingTargets = {
  /**
   * Light `ids`, and `hot` among or beside them brighter. `tall` is how high a building's drawing goes on the screen,
   * its plot and all, in local pixels, or null if it is not drawn; `zoom` the camera's, so a line is as thick at any.
   */
  draw: (g: Grid, ids: readonly number[], hot: readonly number[], colour: number, scale: number, zoom: number, tall: (id: number) => number | null, t: number) => void;
  destroy: () => void;
};

/** A box round a building: its plot's corners on the ground — back, right, front, left — and how far up it goes. */
export function targetBox(g: Grid, s: Structure, sc: number, tall: number | null): { foot: [number, number][]; up: number } {
  const z = inBounds(g, s.x, s.y) ? g.height[idx(g, s.x, s.y)] : 0;
  const P = (u: number, v: number): [number, number] => [(u - v) * HW * sc, (u + v) * HH * sc - z * HEIGHT_UNIT * sc];
  const x0 = s.x - 0.5, y0 = s.y - 0.5, x1 = x0 + s.w, y1 = y0 + s.h;
  // (What it draws, less the plot's own depth on the screen, is what stands above the plot.)
  return { foot: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], up: Math.max(LOW * sc, (tall ?? 0) - (s.w + s.h) * HH * sc) };
}

function box(gfx: Graphics, b: ReturnType<typeof targetBox>, colour: number, fill: number, line: number, width: number) {
  const [k, r, f, l] = b.foot, up = (p: [number, number]): [number, number] => [p[0], p[1] - b.up];
  gfx.poly([...k, ...r, ...f, ...l]).fill({ color: colour, alpha: fill * 1.6 });
  gfx.poly([...up(l), ...up(f), ...f, ...l]).fill({ color: colour, alpha: fill });
  gfx.poly([...up(f), ...up(r), ...r, ...f]).fill({ color: colour, alpha: fill * 0.7 });
  // Its outline, and the three edges that meet at its near corner: the hidden ones are left out.
  const edge = { color: colour, width, alpha: line, join: "round", cap: "round" } as const;
  gfx.poly([...up(k), ...up(r), ...r, ...f, ...l, ...up(l)]).stroke(edge);
  gfx.moveTo(...up(l)).lineTo(...up(f)).lineTo(...up(r)).stroke({ ...edge, alpha: line * 0.7 });
  gfx.moveTo(...up(f)).lineTo(...f).stroke({ ...edge, alpha: line * 0.7 });
}

export function createBuildingTargets(overlay: Container): BuildingTargets {
  const make = (z: number) => {
    const gfx = new Graphics();
    gfx.eventMode = "none"; gfx.zIndex = z; gfx.visible = false;
    // Always batched. @see createConnectGuide
    gfx.context.batchMode = "batch";
    overlay.addChild(gfx);
    return gfx;
  };
  // Under the suggested routes and the rings on the ports.
  const steady = make(993), held = make(994);
  /** How tall each is, kept while the map stands as it is: asked of what it drew, which costs. */
  const heights = new Map<number, number>();
  let rev = -1, grid: Grid | null = null, was = "";
  return {
    draw(g, ids, hot, colour, scale, zoom, tall, t) {
      if (!ids.length && !hot.length) {
        if (was) { was = ""; steady.clear(); }
        if (held.visible) held.clear();
        steady.visible = held.visible = false;
        return;
      }
      if (g !== grid || g.rev !== rev) { heights.clear(); grid = g; rev = g.rev; }
      const boxOf = (id: number) => {
        const s = g.structures.get(id);
        if (!s) return null;
        let h: number | null | undefined = heights.get(id);
        if (h === undefined) { h = tall(id); if (h !== null) heights.set(id, h); }
        return targetBox(g, s, scale, h);
      };
      // A line's thickness by the zoom, to a quarter of a doubling: not redrawn all through a zoom.
      const px = 1 / 2 ** (Math.round(Math.log2(Math.max(zoom, 0.01)) * 4) / 4);
      const lit = ids.filter((id) => !hot.includes(id)), boxes = lit.map(boxOf);
      const key = `${g.rev}|${scale}|${px}|${colour}|${lit.map((id, k) => `${id}:${Math.round(boxes[k]?.up ?? 0)}`).join()}`;
      if (key !== was) {
        was = key;
        steady.clear();
        for (const b of boxes) if (b) box(steady, b, colour, 0.17, 1, 3 * px);
      }
      steady.visible = lit.length > 0;
      held.clear();
      held.visible = hot.length > 0;
      const k = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * PULSE);
      for (const id of hot) {
        const b = boxOf(id);
        if (!b) continue;
        // A soft glow, the box, and a white line on it.
        box(held, b, colour, 0.24 + 0.16 * k, 0.4 + 0.25 * k, 12 * px);
        box(held, b, 0xffffff, 0, 1, 3 * px);
      }
    },
    destroy() { for (const gfx of [steady, held]) { gfx.parent?.removeChild(gfx); gfx.destroy(); } },
  };
}
