/**
 * THE ASCENSION'S SOFT LIGHT: what a line cannot draw. The effects are lines
 * and flat shapes on a Graphics; a glow made of those is rings of flat colour,
 * a column a hard-edged strip. These are sprites of three small pictures, made
 * once — a round falloff, a soft ring, a strip bright along its middle — added
 * onto the map, tinted and stretched: a glow, a shockwave, the column.
 * Pooled, and handed out afresh each frame, as the Graphics is drawn afresh.
 * Where there is no document to make a picture in (a test), nothing is drawn.
 * @see drawAscension, createAiLayer
 */
import { Container, Sprite, Texture, type Matrix } from "pixi.js";

/** Sprites kept at most: a frame that asks for more goes without. */
const MOST = 1600;

export type Lights = {
  /** A new frame: every light handed back. `at` is where the map is on the screen, where the light is drawn over it. */
  begin: (at?: Matrix | null) => void;
  /** A round soft light, `r` pixels out; `squash` flattens it onto the ground. */
  glow: (x: number, y: number, r: number, colour: number, alpha: number, squash?: number) => void;
  /** A soft ring, `r` pixels out, flattened by `squash`. */
  ring: (x: number, y: number, r: number, colour: number, alpha: number, squash?: number) => void;
  /** A column of light up from (x, y): `w` wide, `h` high, bright along its middle. */
  beam: (x: number, y: number, w: number, h: number, colour: number, alpha: number) => void;
  clear: () => void;
  destroy: () => void;
};

type Kind = "glow" | "ring" | "beam";

function picture(kind: Kind): Texture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  const size = kind === "beam" ? 128 : 256;
  c.width = size; c.height = kind === "beam" ? 64 : size;
  const x = c.getContext("2d");
  if (!x) return null;
  if (kind === "beam") {
    // Across: nothing, a skirt, the bright middle, a skirt, nothing. Up: its foot soft, and thinning to the top.
    const across = x.createLinearGradient(0, 0, size, 0);
    for (const [at, a] of [[0, 0], [0.2, 0.05], [0.36, 0.22], [0.46, 0.7], [0.5, 1], [0.54, 0.7], [0.64, 0.22], [0.8, 0.05], [1, 0]]) across.addColorStop(at, `rgba(255,255,255,${a})`);
    x.fillStyle = across; x.fillRect(0, 0, size, 64);
    x.globalCompositeOperation = "destination-in";
    const up = x.createLinearGradient(0, 0, 0, 64);
    for (const [at, a] of [[0, 0.55], [0.5, 0.85], [0.93, 1], [1, 0]]) up.addColorStop(at, `rgba(255,255,255,${a})`);
    x.fillStyle = up; x.fillRect(0, 0, size, 64);
  } else {
    const h = size / 2, g = x.createRadialGradient(h, h, 0, h, h, h);
    const stops = kind === "glow"
      ? [[0, 1], [0.1, 0.8], [0.25, 0.46], [0.45, 0.2], [0.65, 0.08], [0.85, 0.02], [1, 0]]
      : [[0, 0], [0.6, 0], [0.72, 0.1], [0.8, 0.45], [0.86, 1], [0.9, 0.45], [0.96, 0.08], [1, 0]];
    for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`);
    x.fillStyle = g; x.fillRect(0, 0, size, size);
  }
  return Texture.from(c);
}

export function makeLights(parent: Container, zIndex: number): Lights {
  const box = new Container();
  box.eventMode = "none";
  box.zIndex = zIndex;
  parent.addChild(box);
  const made: Partial<Record<Kind, Texture | null>> = {};
  const pools: Record<Kind, Sprite[]> = { glow: [], ring: [], beam: [] };
  const used: Record<Kind, number> = { glow: 0, ring: 0, beam: 0 };
  let count = 0;
  const take = (kind: Kind): Sprite | null => {
    const tex = kind in made ? made[kind] : (made[kind] = picture(kind));
    if (!tex) return null;
    const pool = pools[kind];
    let sp = pool[used[kind]];
    if (!sp) {
      if (count >= MOST) return null;
      sp = new Sprite(tex);
      sp.blendMode = "add";
      sp.anchor.set(0.5, kind === "beam" ? 1 : 0.5);
      box.addChild(sp);
      pool.push(sp);
      count++;
    }
    used[kind]++;
    sp.visible = true;
    return sp;
  };
  const put = (kind: Kind, x: number, y: number, w: number, h: number, colour: number, alpha: number) => {
    if (alpha <= 0.004 || w <= 0.5 || h <= 0.5 || !Number.isFinite(x + y + w + h)) return;
    const sp = take(kind);
    if (!sp) return;
    sp.position.set(x, y);
    sp.width = w; sp.height = h;
    sp.tint = colour;
    sp.alpha = Math.min(1, alpha);
  };
  const hide = () => {
    for (const kind of ["glow", "ring", "beam"] as const) {
      for (let k = 0; k < used[kind]; k++) pools[kind][k].visible = false;
      used[kind] = 0;
    }
  };
  return {
    begin: (at) => { hide(); if (at) box.setFromMatrix(at); },
    glow: (x, y, r, colour, alpha, squash = 1) => put("glow", x, y, r * 2, r * 2 * squash, colour, alpha),
    ring: (x, y, r, colour, alpha, squash = 1) => put("ring", x, y, (r * 2) / 0.86, ((r * 2) / 0.86) * squash, colour, alpha),
    beam: (x, y, w, h, colour, alpha) => put("beam", x, y, w, h, colour, alpha),
    clear: hide,
    destroy: () => {
      box.parent?.removeChild(box);
      box.destroy({ children: true });
      for (const t of Object.values(made)) t?.destroy(true);
    },
  };
}
