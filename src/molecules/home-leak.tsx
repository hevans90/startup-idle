/**
 * WHAT GETS OUT, ONTO HOME. The menu's grid is not a pattern: it is the near side of the wall, a membrane, and what
 * the wall holds is pressed against the far side of it. Each time the wall comes down, this screen is left worse:
 *
 *    1  a dent in the grid, breathing                   6  nearer, and awake; a hand follows the pointer
 *    2  the dent deeper, and lit from behind            7  searching; the grid worn through in patches
 *    3  the first threads of the grid give              8  pressed against the grid, which bows with it
 *    4  it can be made out behind the grid: far off,    9  the membrane torn open round it; it is coming round
 *       asleep, and things move near it                    to look
 *    5  nearer; it is listening                        10  nothing between it and you: it looks, and it follows
 *
 * IT IS THE ONE FROM BEHIND THE WALL — the same thing, drawn the same way, doing what it was doing behind the wall
 * that time. @see lifeformFrame
 *
 * ALL OF IT IN CHARACTERS. The membrane is a lattice of them — `+` where its lines cross, `-` and `:` along them —
 * each drawn where it has been pushed to, heavier and redder the harder it is pushed. It is a weave, and it does
 * not crack: it WEARS. Where it is pressed hardest its threads strain, fray and part, in patches that widen each
 * time and breathe with what is behind them; a parted thread hangs loose and sways. The light behind it is drawn
 * small and out of sight, then read back a cell at a time: how bright a cell is picks its character; and the small
 * picture itself is laid under them, blurred by its smallness, as the glow of a tube. Nothing holds quite still.
 *
 * Behind the menu's words and never in their way — nothing here takes a click. With motion calmed it is drawn once
 * and holds still. Put back by the old code, it is gone. @see breachCount, rebuildWall
 */
import { useEffect, useRef, useState } from "react";

import { STAGES, faceSeconds, lifeformFrame, seeded } from "../home/breach-art";
import { useThemeStore } from "../state/theme.store";

const RED = "255,10,46";
/** Where it presses: right of the menu, a little above the middle. Fractions of the screen. */
const AT = { x: 0.76, y: 0.47 };
/** How wide it is drawn, in the screen's own unit, by how often the wall has come down; not at all before the fourth. */
const WIDE: readonly number[] = [0, 0, 0, 0, 300, 380, 470, 560, 660, 760, 880];
/** From which time the weave wears, and how far out from where it presses it has worn by each, in the screen's unit. */
const WEARS = 3;
const wornOut = (level: number) => 110 + 60 * (level - WEARS);
/** The screen's own unit: one at 1600 by 900, more on a larger window. */
const unitOf = (w: number, h: number) => Math.max(0.55, Math.min(2.4, Math.min(w / 1600, h / 900)));

/** Light, from least to most: what a cell of the picture is written in. */
const RAMP = " .,:;-~=+*x%#@";
/** The membrane's own, under pressure; and what a cell rots to. */
const GLYPHS = RAMP + "|░▒▓'`";
const ROT = RAMP.length + 1;
/** The inks, as a pixel's low three bytes: blue, green, red. The membrane's is the console's own, read from the page. */
const ink = (r: number, g: number, b: number) => (b << 16) | (g << 8) | r;
const DEEP = ink(0x8f, 0x00, 0x18), REDINK = ink(0xff, 0x0a, 0x2e);
/** A number from a cell and a moment, the same each time asked: the shimmer. */
const hash = (a: number, b: number, c: number) => { let n = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

type Bulge = { x: number; y: number; r: number; s: number };

/** How far a point of the membrane is pushed, by all that presses on it: out from each, most near its middle. */
function pushed(px: number, py: number, bulges: readonly Bulge[]): [number, number] {
  let dx = 0, dy = 0;
  for (const b of bulges) {
    const ox = px - b.x, oy = py - b.y, d2 = ox * ox + oy * oy, r2 = b.r * b.r;
    if (d2 >= r2 || d2 < 0.01) continue;
    const q = d2 / r2, fall = (1 - q) * (1 - q), d = Math.sqrt(d2);
    // (A lens: most at a third of the way out, nothing at the middle or the rim.)
    const k = (b.s * fall * Math.min(1, (d / b.r) * 3)) / d;
    dx += ox * k; dy += oy * k;
  }
  return [dx, dy];
}

/** A number that changes smoothly from place to place, the same each time asked: where the weave is weak. */
function grain(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, 91), b = hash(xi + 1, yi, 91), c = hash(xi, yi + 1, 91), d = hash(xi + 1, yi + 1, 91);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * IT, behind the grid: the one from behind the wall, in its own characters, doing what it was doing there that time —
 * far off and asleep the fourth, and by the last looking straight out, at wherever the pointer is. Dim and soft while
 * the wall mostly holds; plain by the end.
 */
function Entity({ level, calm }: { level: number; calm: boolean }) {
  const [tick, setTick] = useState(0);
  const pointer = useRef({ x: 0, y: 0 });
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const resized = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", resized);
    if (calm) return () => window.removeEventListener("resize", resized);
    const id = window.setInterval(() => setTick((n) => n + 1), 100);
    // (Where the pointer is from where it is: it looks from there.)
    const move = (e: PointerEvent) => { pointer.current = { x: Math.max(-1, Math.min(1, (e.clientX / window.innerWidth - AT.x) * 2.4)), y: Math.max(-1, Math.min(1, (e.clientY / window.innerHeight - AT.y) * 2.4)) }; };
    window.addEventListener("pointermove", move);
    return () => { window.clearInterval(id); window.removeEventListener("resize", resized); window.removeEventListener("pointermove", move); };
  }, [calm]);
  const out = level >= STAGES, dice = seeded(tick * 2654435761 + level), t = tick * 0.1;
  // (Out, it only looks — but for a frame now and then, when it is not held still.)
  const rows = lifeformFrame({ t: out ? faceSeconds(STAGES) + 1 : t % 40, of: out ? faceSeconds(STAGES) : 40, stage: level, look: pointer.current, still: out && (calm || dice() > 0.12), dice });
  const wide = WIDE[level] * unitOf(size.w, size.h), depth = (level - 4) / (STAGES - 4);
  return (
    <pre data-home-leak-it={level} style={{
      position: "absolute", left: `${AT.x * 100}%`, top: `${AT.y * 100}%`, margin: 0, transform: "translate(-50%, -50%)",
      // (Eighty-four characters across, each six tenths as wide as it is tall.)
      fontFamily: "ui-monospace, Consolas, 'Courier New', monospace", fontWeight: 700, fontSize: `${(wide / (84 * 0.6)).toFixed(2)}px`, lineHeight: 1, letterSpacing: 0,
      color: `rgb(${RED})`, opacity: 0.42 + 0.5 * depth, filter: level < 8 ? `blur(${((8 - level) * 0.28).toFixed(2)}px)` : "none",
      textShadow: `2px 0 rgba(0,229,255,${(0.15 + 0.4 * depth).toFixed(2)}), -2px 0 rgb(${RED}), 0 0 ${Math.round(6 + 12 * depth)}px rgb(${RED})`,
    }}>{rows.join("\n")}</pre>
  );
}

export function HomeLeak({ level, calm }: { /** Times the wall has come down, 0 to `STAGES`. */ level: number; /** Motion calmed: drawn once. */ calm: boolean }) {
  const L = Math.max(0, Math.min(STAGES, Math.floor(level)));
  const canvas = useRef<HTMLCanvasElement>(null), under = useRef<HTMLCanvasElement>(null);
  const theme = useThemeStore((s) => s.theme);
  useEffect(() => {
    const el = canvas.current, small = under.current, ctx = el?.getContext("2d"), pic = small?.getContext("2d", { willReadFrequently: true });
    if (!el || !small || !ctx || !pic || L <= 0) return;
    // THE SCREEN, AS CELLS: `cols` by `rows` of them, each `gw` by `gh` dots. What is drawn is written dot by dot
    // into one picture and put up whole — a character is a list of the dots it lights, made once.
    let w = 0, h = 0, unit = 1, gw = 7, gh = 12, cols = 1, rows = 1, tone = 0;
    let image: ImageData | null = null, dots = new Uint32Array(0), lit: Int32Array[] = [], how: Uint8Array[] = [];
    const size = () => {
      const box = el.parentElement!;
      w = box.clientWidth; h = box.clientHeight;
      unit = unitOf(w, h);
      // (A cell small, so the picture is fine; a character's own shape, so it is not squashed.)
      const px = Math.round(Math.max(10, Math.min(15, 10.5 * unit))), font = `700 ${px}px ui-monospace, Consolas, "Courier New", monospace`;
      ctx.font = font;
      gw = Math.max(5, Math.round(ctx.measureText("M").width)); gh = px;
      cols = Math.ceil(w / gw); rows = Math.ceil(h / gh);
      const W = cols * gw, H = rows * gh;
      for (const c of [el, small]) { c.style.width = `${W}px`; c.style.height = `${H}px`; }
      el.width = W; el.height = H; small.width = cols; small.height = rows;
      image = ctx.createImageData(W, H); dots = new Uint32Array(image.data.buffer);
      // Each glyph, drawn once and read back: which dots of its cell it lights, and how much.
      const one = document.createElement("canvas"), g = one.getContext("2d", { willReadFrequently: true })!;
      one.width = gw; one.height = gh;
      lit = []; how = [];
      for (const glyph of GLYPHS) {
        g.clearRect(0, 0, gw, gh); g.font = font; g.textBaseline = "top"; g.fillStyle = "#fff"; g.fillText(glyph, 0, 0);
        const a = g.getImageData(0, 0, gw, gh).data, at: number[] = [], by: number[] = [];
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const v = a[(y * gw + x) * 4 + 3]; if (v > 28) { at.push(y * W + x); by.push(v); } }
        lit.push(Int32Array.from(at)); how.push(Uint8Array.from(by));
      }
      const rgb = getComputedStyle(el).color.match(/[\d.]+/g)?.map(Number) ?? [120, 220, 200];
      tone = ink(rgb[0] | 0, rgb[1] | 0, rgb[2] | 0);
    };
    size();
    /** A glyph, its corner at a dot, in an ink, `much` of the way lit. */
    const put = (glyph: number, x: number, y: number, colour: number, much: number) => {
      const W = cols * gw;
      if (x < 0 || y < 0 || x + gw > W || y + gh > rows * gh) return;
      const base = y * W + x, at = lit[glyph], by = how[glyph];
      for (let i = 0; i < at.length; i++) dots[base + at[i]] = (((by[i] * much) | 0) << 24) | colour;
    };
    const G = (g: string) => GLYPHS.indexOf(g);
    const pointer = { x: w * 0.4, y: h * 0.5 }, hand = { x: w * 0.6, y: h * 0.6 };
    const move = (e: PointerEvent) => { const r = el.getBoundingClientRect(); pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; };
    const start = performance.now();

    const draw = () => {
      if (!image) return;
      const t = calm ? 3 : (performance.now() - start) / 1000, cx = w * AT.x, cy = h * AT.y, S = Math.sin, beat = Math.floor(t * 9);
      // WHAT PRESSES. The one place it always does, breathing; from the fourth time, others that travel; from the
      // sixth, one that comes after the pointer — slowly, and it does not lose it.
      const breath = 1 + 0.14 * S(t * 0.9) + 0.05 * S(t * 2.3);
      const bulges: Bulge[] = [{ x: cx, y: cy, r: (80 + 36 * L) * unit, s: (7 + 4.6 * L) * unit * breath }];
      for (let i = 0; i < Math.max(0, L - 3); i++) {
        const a = t * (0.12 + 0.03 * i) + i * 2.1, far = (120 + 70 * i) * unit * (1 + 0.2 * S(t * 0.3 + i));
        bulges.push({ x: cx + Math.cos(a) * far * 1.5, y: cy + S(a * 1.3) * far, r: (48 + 9 * L) * unit, s: (6 + 1.8 * L) * unit * (0.7 + 0.3 * S(t * 1.7 + i)) });
      }
      if (L >= 6) {
        if (!calm) { hand.x += (pointer.x - hand.x) * 0.035; hand.y += (pointer.y - hand.y) * 0.035; }
        bulges.push({ x: hand.x, y: hand.y, r: (64 + 8 * L) * unit, s: (8 + 2.2 * L) * unit * (0.8 + 0.2 * S(t * 3)) });
      }
      // (Torn open round it, from the ninth time.)
      const torn = L >= 9 ? WIDE[L] * unit * (L >= STAGES ? 0.36 : 0.27) : 0;

      // THE PICTURE, small: a cell of the screen a dot of it. The light behind the membrane.
      pic.setTransform(1, 0, 0, 1, 0, 0);
      pic.clearRect(0, 0, cols, rows);
      pic.setTransform(1 / gw, 0, 0, 1 / gh, 0, 0);
      if (L >= 2) {
        const r = (170 + 62 * L) * unit * breath, light = pic.createRadialGradient(cx, cy, 0, cx, cy, r);
        light.addColorStop(0, `rgba(${RED},${0.1 + 0.03 * L})`); light.addColorStop(0.5, `rgba(${RED},${0.03 + 0.012 * L})`); light.addColorStop(1, `rgba(${RED},0)`);
        pic.fillStyle = light; pic.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      const data = pic.getImageData(0, 0, cols, rows).data;

      dots.fill(0);
      // THE CHARACTERS: a cell's light picks its glyph, its colour its ink. A cell in a few a step off its own, a beat.
      const top = RAMP.length - 1, rots = L >= 7 ? 0.004 * (L - 6) : 0;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4, al = data[i + 3];
        if (al < 10) continue;
        const lum = (data[i] / 255) * (al / 255);
        if (lum < 0.05) continue;
        const n = hash(c, r, beat);
        let g = Math.round(lum ** 0.75 * top + (n < 0.18 ? -1 : n > 0.86 ? 1 : 0));
        if (g <= 0) continue;
        if (g > top) g = top;
        put(rots > 0 && n > 1 - rots ? ROT + (Math.floor(n * 9973) % 3) : g, c * gw, r * gh, lum > 0.34 ? REDINK : DEEP, 1);
      }

      // THE MEMBRANE, over it: home's grid as a lattice of characters, each drawn where it is pushed to — heavier and
      // redder the harder. Torn open round it, from the ninth; and ragged where it is torn.
      // WORN, where it is pressed hardest: a thread there strains and reddens, then frays, then parts — in patches,
      // by where the weave is weak, which widen each time and open and close a little as what is behind it breathes.
      const nx = 6, ny = 3, holeX = torn * 1.15, holeY = torn * 0.9;
      const far = L >= WEARS ? wornOut(L) * unit * (0.96 + 0.3 * (breath - 1)) : 0, hard = 0.35 + 0.65 * ((L - WEARS + 1) / (STAGES - WEARS + 1)), weak = 1 / (74 * unit);
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c += r % ny === 0 ? 2 : nx) {
        const node = r % ny === 0 && c % nx === 0, x = c * gw, y = r * gh;
        const [dx, dy] = pushed(x, y, bulges), push = Math.hypot(dx, dy) / (10 * unit);
        let ragged = false;
        if (torn > 0) {
          const q = ((x - cx) / holeX) ** 2 + ((y - cy) / holeY) ** 2, lip = 1 + 0.5 * hash(c, r, 7);
          if (q < lip * 0.85) continue;
          ragged = q < lip * 1.5;
        }
        let worn = 0;
        if (far > 0 && !ragged) {
          const d = Math.hypot((x - cx) / 1.15, (y - cy) / 0.9) / far;
          if (d < 1.5) worn = (1 - d) * hard + (0.65 * grain(x * weak, y * weak) + 0.35 * grain(x * weak * 2.7 + 40, y * weak * 2.7)) * 0.9 - 0.45;
        }
        if (worn > 0.56) {
          // PARTED: nothing — but one thread in a few, hanging loose, and swaying.
          const loose = hash(c, r, 3);
          if (loose < 0.14) put(G(loose < 0.05 ? "~" : loose < 0.1 ? "," : "'"), Math.round(x + dx - gw / 2 + S(t * 1.3 + c * 0.7 + r) * 2.2 * unit), Math.round(y + dy - gh / 2 + S(t * 0.9 + c) * 1.2 * unit), DEEP, 0.75);
          continue;
        }
        if (worn > 0.4) {
          // FRAYED: what is left of a thread, thin, and not where it was.
          if (hash(c, r, 5) < 0.3) continue;
          put(G(node ? ":" : r % ny === 0 ? (hash(c, r, 9) < 0.5 ? "~" : ".") : "`"), Math.round(x + dx - gw / 2 + S(t * 2.1 + c + r * 1.7) * 1.2 * unit), Math.round(y + dy - gh / 2), REDINK, 0.5 + 0.25 * hash(c, r, beat >> 1));
          continue;
        }
        const red = push > 0.12 || ragged || worn > 0.24;
        const glyph = ragged ? ROT + Math.floor(hash(c, r, beat >> 2) * 3)
          : node ? (push > 0.8 ? G("#") : push > 0.35 ? G("x") : G("+"))
          : r % ny === 0 ? (push > 0.5 ? G("=") : G("-")) : (push > 0.5 ? G("|") : G(":"));
        put(glyph, Math.round(x + dx - gw / 2), Math.round(y + dy - gh / 2), red ? REDINK : tone, ragged ? 0.85 : red ? Math.min(0.95, Math.max(0.3 + 0.5 * push, worn > 0.24 ? 0.55 : 0)) : 0.2);
      }
      ctx.putImageData(image, 0, 0);
    };

    draw();
    const resized = () => { size(); if (calm) draw(); };
    window.addEventListener("resize", resized);
    if (calm) return () => window.removeEventListener("resize", resized);
    let frame = 0, last = 0;
    // (Twenty frames a second: it is a tube, not a film.)
    const loop = (now: number) => { frame = requestAnimationFrame(loop); if (now - last < 50) return; last = now; draw(); };
    frame = requestAnimationFrame(loop);
    window.addEventListener("pointermove", move);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resized); window.removeEventListener("pointermove", move); };
  }, [L, calm, theme]);

  if (L <= 0) return null;
  return (
    <div data-home-leak={L} aria-hidden className="pointer-events-none absolute inset-0 select-none overflow-hidden">
      {/* The edges of the screen, reddening, from the fifth time. */}
      {L >= 5 && <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at center, transparent 45%, rgba(${RED},${(0.045 * (L - 4)).toFixed(3)}) 100%)` }} />}
      {/* The small picture itself, under the characters: the glow they sit in. */}
      <canvas ref={under} className="absolute left-0 top-0 opacity-40" />
      {L >= 4 && <Entity level={L} calm={calm} />}
      <canvas ref={canvas} className="absolute left-0 top-0" style={{ color: "var(--frame-tone, var(--ui-console))" }} />
    </div>
  );
}
