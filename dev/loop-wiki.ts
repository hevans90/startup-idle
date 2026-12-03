/**
 * THE WIKI'S MOVING PICTURES: a building at work, going up, or coming down, as an animated WebP with a clear background — drawn
 * by the game itself on the `showcase` fixture, in headless Chrome, the clock stepped by hand. Everything on the
 * map but the building's own display objects is faded out, and each frame read back from the renderer; the frames
 * are cropped to what any of them covers and encoded with `img2webp`. Listed in `src/wiki/baked-loops.json`.
 *
 *     bun run loop:wiki                # every loop
 *     bun run loop:wiki ai-node build-cafe   # only these (by name)
 *
 * Needs the isolated server up (http://127.0.0.1:5174), Chrome, and `img2webp` (brew install webp).
 * @see dev/shoot-wiki.ts, buildShowcase, src/wiki/images.ts
 */
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { allStructureDefs } from "../src/world/structures/def.ts";
import { HELPER, Page, kill, launch, up } from "./shoot-wiki.ts";

const ORIGIN = "http://127.0.0.1:5174";
const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "public/wiki-art");
const MANIFEST = join(ROOT, "src/wiki/baked-loops.json");
const TMP = join(tmpdir(), "loop-wiki");
/** The building's width on the screen, px, when it is framed: at work, and going up (with room for its crane). */
const WIDE = { work: 300, build: 250 };

type Loop = {
  /** The file is `l-<name>.webp`. */
  name: string;
  /** The structure it shows; and what it shows of it. */
  building: string;
  kind: "work" | "build" | "raze";
  /** Shot on another fixture than the showcase, the structure standing at this tile; with the boats alongside it. */
  on?: { fixture: string; x: number; y: number; settle: number };
};

/** What works: an AI building's coolant, circuits and fans. @see projects/ai-live */
const AT_WORK = ["ai-node", "gpu-farm", "compute-spire", "datacentre", "lattice"];
/** What is built as a project, site and all — everything drawn by the project renderer, the AI's own buildings aside. */
const GOING_UP = [
  "garage", "studio", "hq", "boardroom", "campus", "agency", "townhall", "harbour", "datacentre", "conference", "hackerspace", "ipo",
  "agritech", "climatelab", "office-intern", "office-vibe", "office-10x", "cafe", "club", "coworking", "cinema", "doctor", "climbing",
  "park", "gym", "refinery", "dataplant", "contentfarm", "farm", "lab",
];

export const LOOPS: Loop[] = [
  ...AT_WORK.map((b): Loop => ({ name: b, building: b, kind: "work" })),
  // THE PORTS AT WORK: on the crane gallery, where ships call (the showcase's river has none), the north bank's
  // ports, the water toward the camera; after the first ships have come in.
  { name: "seaport-3", building: "seaport-3", kind: "work", on: { fixture: "cranes", x: 8, y: 8, settle: 1500 } },
  { name: "seaport-2", building: "seaport-2", kind: "work", on: { fixture: "cranes", x: 20, y: 8, settle: 1500 } },
  ...GOING_UP.map((b): Loop => ({ name: `build-${b}`, building: b, kind: "build" })),
  // COMING DOWN: every building there is, houses too, pulled down by the game's own demolition.
  ...allStructureDefs().map((d): Loop => ({ name: `raze-${d.id.replace(/[:.]/g, "-")}`, building: d.id, kind: "raze" })),
];

/* ── IN THE PAGE ───────────────────────────────────────────────────────────── */

/** The recorder, installed as `window.__L` (after the shoot script's `__S`). */
const RECORDER = `(() => {
  const L = window.__L = {};
  const S = window.__S;
  const isC = (v) => v && typeof v === "object" && "children" in v && "visible" in v && typeof v.getBounds === "function";
  /** Every display object the building's handle holds: its columns, live layer, crane, plant, crew, props. */
  L.keep = () => {
    const keep = new Set();
    const add = (v, d) => {
      if (!v || d > 3) return;
      if (isC(v)) { keep.add(v); return; }
      if (Array.isArray(v)) { for (const x of v) add(x, d + 1); return; }
      if (v instanceof Map) { for (const x of v.values()) add(x, d + 1); return; }
      if (typeof v === "object" && d < 2 && v.constructor === Object) for (const x of Object.values(v)) add(x, d + 1);
    };
    let quay = null;
    for (const m of __structures.mounted.values()) {
      if (L.at && (m.s.x !== L.at.x || m.s.y !== L.at.y)) continue;
      for (const [k, v] of Object.entries(m.handle)) if (k !== "model") add(v, 0);
      quay = m.handle.columns;
    }
    // And, once the demolition is under way, everything drawn since it began on its plot: its pieces, dust, tape,
    // digger, lorry (not a boat come by on the river).
    if (L.base) {
      const z = L.zone, on = (c) => { const r = c.getBounds().rectangle; return !(r.width > 0) || (r.x < z.x + z.w && r.x + r.width > z.x && r.y < z.y + z.h && r.y + r.height > z.y); };
      const walk = (n) => { for (const ch of n.children) { if (!L.base.has(ch)) { if (on(ch)) keep.add(ch); } else walk(ch); } };
      walk(__app.stage);
    }
    // And a boat alongside: one whose middle is on the quay's own picture. (Those passing on the river are left
    // out: with no water drawn they would float in the air.)
    const b = L.at && quay && L.bounds(new Set(quay));
    if (b && window.__boatLayer?.()) for (const c of __boatLayer().pieces().values()) {
      const r = c.getBounds().rectangle, mx = r.x + r.width / 2, my = r.y + r.height / 2;
      if (mx > b.x && mx < b.x + b.w && my > b.y && my < b.y + b.h) keep.add(c);
    }
    return keep;
  };
  /** Everything else faded out: not hidden, which the culling would undo every frame. */
  L.isolate = () => {
    const keep = L.keep(), anc = new Set();
    for (const c of keep) for (let p = c.parent; p; p = p.parent) anc.add(p);
    const walk = (n) => { for (const ch of n.children) { if (keep.has(ch)) continue; if (anc.has(ch)) { walk(ch); continue; } ch.alpha = 0; } };
    walk(__app.stage);
    return keep;
  };
  L.bounds = (keep) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of keep) {
      const b = c.getBounds().rectangle;
      if (!(b.width > 0 && b.height > 0)) continue;
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
    }
    return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  L.site = () => [...__world.getState().grid.structures.values()][0];
  /** Where the building itself is drawn: its columns (its handle holds things far bigger, a site's whole sky). */
  L.body = () => {
    L.isolate();
    for (const m of __structures.mounted.values()) {
      if (L.at && (m.s.x !== L.at.x || m.s.y !== L.at.y)) continue;
      const cols = m.handle.columns ?? [];
      if (cols.length) return L.bounds(new Set(cols));
    }
    return null;
  };
  /** Only the structure at this tile, when the map has others. */
  L.at = null;
  /** Every display object on the map before a demolition began. */
  L.base = null;
  L.mark = () => { const b = new Set(); const walk = (n) => { b.add(n); for (const ch of n.children) walk(ch); }; walk(__app.stage); L.base = b; };
  /** The camera on it, the building WIDE px across. */
  L.frameUp = (wide) => {
    const b = L.body();
    if (!b) throw new Error("nothing drawn");
    const v = S.vp(), at = v.toWorld(b.x + b.w / 2, b.y + b.h / 2);
    v.setZoom(v.scale.x * wide / b.w, true);
    v.moveCenter(at.x, at.y);
  };
  L.frames = [];
  /** One frame, read back clear wherever nothing of it is drawn. */
  L.grab = (r) => {
    L.isolate();
    const Rect = __app.stage.getBounds().rectangle.constructor;
    const p = __app.renderer.extract.pixels({ target: __app.stage, frame: new Rect(r.x, r.y, r.w, r.h), clearColor: [0, 0, 0, 0], resolution: 1 });
    L.frames.push({ w: p.width, h: p.height, px: new Uint8ClampedArray(p.pixels) });
  };
  /** The frames cropped to what any of them covers (and a little round it), as PNGs. */
  L.out = (pad) => {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    // (And how much of it touches the frame's edge: cut off there, the frame was too small.)
    L.edge = 0;
    for (const f of L.frames) for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      if (f.px[(y * f.w + x) * 4 + 3] < 8) continue;
      if (x === 0 || y === 0 || x === f.w - 1 || y === f.h - 1) L.edge++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return [];
    const f0 = L.frames[0];
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(f0.w - 1, x1 + pad); y1 = Math.min(f0.h - 1, y1 + pad);
    const c = document.createElement("canvas"); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    const g = c.getContext("2d");
    const out = L.frames.map((f) => {
      g.clearRect(0, 0, c.width, c.height);
      g.putImageData(new ImageData(f.px, f.w, f.h), -x0, -y0);
      return c.toDataURL("image/png");
    });
    L.frames = [];
    return out;
  };
})()`;

/* ── ONE LOOP ──────────────────────────────────────────────────────────────── */

/** Frames of it at work: three seconds at fifteen a second, two ticks of the clock (at thirty) a frame. */
const WORK = { frames: 45, step: 2 };
/** A port's: six seconds at ten a second. */
const PORT = { frames: 60, step: 3 };
/** Frames of it going up, the ground broken to the last of the cladding; then it opens, and is held. */
const BUILD = { frames: 44, step: 3, opened: 18 };
/** Frames of it coming down, standing to a cleared plot, whatever its size; the plot's width on the screen, px. */
const RAZE = { frames: 60, wide: 250, perTile: 90 };

/**
 * COMING DOWN, as the game pulls it down: a demolition put on it (one that would start again, so the building is never
 * really taken off the map), the plot framed first — the demolition takes its picture of the building from where the
 * camera is — and everything drawn after it began kept.
 */
async function recordRaze(page: Page): Promise<{ pngs: string[]; first: number; last: number }> {
  const rect = await page.eval<{ x: number; y: number; w: number; h: number }>(`(async () => {
    __S.hideUi(); window.__dayPhase = 0.45; await __S.pump(30);
    const s = __L.site(), v = __S.vp(), c = __S.canvas();
    const wide = Math.min(${RAZE.wide}, ${RAZE.perTile} * (s.w + s.h)), D = wide / 2;
    v.setZoom(wide / ((s.w + s.h) * 66), true);
    // (The plot low on the screen: a tower, and the dust it throws up, have the height of the screen above it.)
    const low = 0.25 * c.h;
    v.moveCenter((s.x + (s.w - 1) / 2 - (s.y + (s.h - 1) / 2)) * 66, (s.x + (s.w - 1) / 2 + s.y + (s.h - 1) / 2) * 33 - low / v.scale.y);
    await __S.pump(4);
    const cx = c.w / 2, cy = c.h / 2 + low, x = Math.max(0, cx - 2 * D), y = Math.max(0, cy - 7 * D);
    // (The plot itself, for what is kept: a little round its diamond, and up to the sky.)
    __L.zone = { x: cx - 1.4 * D, w: 2.8 * D, y: 0, h: cy + 1.1 * D };
    return { x: Math.floor(x), y: Math.floor(y), w: Math.floor(Math.min(c.w - x, 4 * D)), h: Math.floor(Math.min(c.h - y, cy + 1.3 * D - y)) };
  })()`);
  const r = JSON.stringify(rect);
  // Started four seconds off, so the digger's and the lorry's sprites are in before the first bite.
  const need = await page.eval<number>(`(async () => {
    __L.mark();
    const g = __world.getState().grid, s = __L.site(), need = Math.min(30, 5 + 3 * s.w * s.h);
    g.razeJobs.push({ id: g.nextLineJob++, structure: s.id, x: s.x, y: s.y, t: -4, need, at: Date.now(), loop: true });
    const j = g.razeJobs[g.razeJobs.length - 1];
    for (let i = 0; i < 8; i++) { for (let k = 0; k < 15 && j.t < -0.8; k++) await __S.pump(1); await new Promise((r) => setTimeout(r, 150)); }
    return need;
  })()`);
  // From a moment before the first of it goes to the plot cleared (it starts again 2.5 s after its time is up): each
  // frame when the demolition's own clock says, whatever the game's speed.
  await page.eval(`(async () => {
    const j = __world.getState().grid.razeJobs[0], n = ${RAZE.frames}, from = -0.3, to = ${need} + 0.9;
    for (let i = 0; i < n; i++) {
      const at = from + (i * (to - from)) / (n - 1);
      for (let k = 0; k < 120 && j.t < at; k++) await __S.pump(1);
      if (j.t < from - 0.01) throw new Error("the demolition started again");
      __L.grab(${r});
    }
  })()`);
  return { pngs: await page.eval<string[]>("__L.out(4)"), first: 700, last: 1200 };
}

async function record(page: Page, l: Loop): Promise<{ pngs: string[]; first?: number; last: number }> {
  const q = new URLSearchParams(l.on ? { fixture: l.on.fixture, year: "6.28" } : { fixture: "showcase", show: l.building, year: "6.28" });
  if (l.kind === "build") q.set("build", "0.9");
  await page.navigate(`${ORIGIN}/?${q}&nosave`);
  for (let i = 0; i < 100; i++) {
    await Bun.sleep(200);
    if (await page.eval<boolean>("!!(window.__app && window.__world && window.__structures)").catch(() => false)) break;
  }
  await page.eval(HELPER);
  if (!(await page.eval<boolean>("__S.ready()"))) throw new Error(`${l.name}: the map never finished loading`);
  await page.eval(RECORDER);
  if (l.kind === "raze") return recordRaze(page);
  if (l.on) await page.eval(`(async () => { __L.at = { x: ${l.on.x}, y: ${l.on.y} }; await __S.pump(${l.on.settle}); })()`);
  // FRAMED as it stands at its biggest — finished, or the last of the work, its crane still up — with room above for
  // the crane's jib and round it for the plant; what is never drawn is cropped off after.
  await page.eval(`(async () => { __S.hideUi(); window.__dayPhase = 0.45; await __S.pump(30); __L.frameUp(${l.on ? 230 : WIDE[l.kind]}); await __S.pump(4); })()`);
  const rect = await page.eval<{ x: number; y: number; w: number; h: number }>(`(() => {
    const b = __L.body(), c = __S.canvas();
    // (Room above: for a crane's jib; for a port's cranes, which stand far above its quay, the frame's own body.)
    const side = ${l.kind === "build" ? 0.9 : l.on ? 0.9 : 0.3}, up = ${l.kind === "build" ? 1.1 : l.on ? 3 : 0.15};
    const x = Math.max(0, b.x - b.w * side), y = Math.max(0, b.y - b.h * up);
    return { x: Math.floor(x), y: Math.floor(y), w: Math.floor(Math.min(c.w - x, b.w * (1 + 2 * side))), h: Math.floor(Math.min(c.h - y, b.h * (1.45 + up))) };
  })()`);
  const r = JSON.stringify(rect);
  if (process.env.LOOP_DEBUG) console.log(l.name, r, await page.eval("JSON.stringify([__S.canvas(), __L.body()])"));
  if (l.kind === "work") {
    // (A port's cranes work slowly: twice as long, at ten frames a second.)
    const n = l.on ? PORT.frames : WORK.frames, step = l.on ? PORT.step : WORK.step;
    await page.eval(`(async () => { for (let i = 0; i < ${n}; i++) { await __S.pump(${step}); __L.grab(${r}); } })()`);
    return { pngs: await page.eval<string[]>("__L.out(4)"), last: 0 };
  }
  // GOING UP: the work moved on by hand, eased so the ground and the frame are not over in a blink; then finished.
  await page.eval(`(async () => {
    const s = __L.site();
    for (let i = 0; i < ${BUILD.frames}; i++) {
      const t = i / (${BUILD.frames} - 1);
      s.build = { done: 100 * Math.min(0.999, 0.004 + t * t * (3 - 2 * t) * 0.995), need: 100, delivered: 8, deliveries: 8, cost: 0, priority: 2, updatedAt: Date.now() };
      await __S.pump(${BUILD.step});
      __L.grab(${r});
    }
    delete s.build;
    for (let i = 0; i < ${BUILD.opened}; i++) { await __S.pump(2); __L.grab(${r}); }
  })()`);
  return { pngs: await page.eval<string[]>("__L.out(4)"), last: 1600 };
}

async function encode(name: string, pngs: string[], last: number, ms: number, first?: number): Promise<number> {
  const dir = join(TMP, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const files = pngs.map((d, i) => {
    const f = join(dir, `${String(i).padStart(3, "0")}.png`);
    writeFileSync(f, Buffer.from(d.slice(d.indexOf(",") + 1), "base64"));
    return f;
  });
  const out = join(OUT, `l-${name}.webp`);
  // Lossy, alpha kept; the finished building held a moment before it loops round to the empty plot.
  const args = ["img2webp", "-loop", "0", "-min_size", "-lossy", "-q", "60", "-m", "6"];
  if (first) args.push("-d", String(first), files[0]);
  args.push("-d", String(ms), ...files.slice(first ? 1 : 0, -1));
  args.push("-d", String(last || ms), files[files.length - 1], "-o", out);
  const p = Bun.spawn(args, { stdout: "ignore", stderr: "inherit" });
  if ((await p.exited) !== 0) throw new Error(`img2webp failed on ${name}`);
  return statSync(out).size;
}

/** The manifest: by building, its loops, at work first. */
function writeManifest(): void {
  const by: Record<string, { work?: string; build?: string; raze?: string }> = {};
  for (const l of LOOPS) {
    const file = `l-${l.name}.webp`;
    if (existsSync(join(OUT, file))) (by[l.building] ??= {})[l.kind] = file;
  }
  writeFileSync(MANIFEST, `${JSON.stringify(by, null, 2)}\n`);
}

async function main(): Promise<void> {
  const want = process.argv.slice(2);
  const loops = want.length ? LOOPS.filter((l) => want.includes(l.name)) : LOOPS;
  if ((await fetch(ORIGIN).catch(() => null))?.status !== 200) throw new Error(`loop-wiki: ${ORIGIN} is not up`);
  if (Bun.spawnSync(["img2webp", "-version"]).exitCode !== 0) throw new Error("loop-wiki: img2webp is not installed (brew install webp)");
  mkdirSync(TMP, { recursive: true });
  const borrowed = await up();
  let total = 0;
  try {
    let page: Page | null = null;
    for (const l of loops) {
      for (let tries = 0; ; tries++) {
        try {
          if (!page) { if (!borrowed) await launch(); page = new Page(); await page.open(); }
          const { pngs, first, last } = await record(page, l);
          if (pngs.length < 2) throw new Error("nothing drawn");
          const edge = await page.eval<number>("__L.edge");
          if (edge > 0) console.warn(`${l.name}: CUT OFF — ${edge} pixels touch the frame's edge; give it more room`);
          const bytes = await encode(l.name, pngs, last, l.on ? 100 : l.kind === "work" ? 66 : l.kind === "raze" ? 80 : 60, first);
          total += bytes;
          console.log(`l-${l.name}.webp  ${pngs.length} frames  ${(bytes / 1024).toFixed(0)} KB`);
          break;
        } catch (e) {
          console.warn(`${l.name}: ${(e as Error).message}`);
          page?.close(); page = null; await kill();
          if (tries >= 1 || borrowed) { console.warn(`${l.name}: skipped`); break; }
        }
      }
    }
    page?.close();
  } finally {
    await kill();
  }
  writeManifest();
  console.log(`loop-wiki: ${loops.length} loops, ${(total / 1024).toFixed(0)} KB`);
}

if (import.meta.main) await main();

