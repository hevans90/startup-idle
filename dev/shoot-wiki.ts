/**
 * THE WIKI'S MAP SCENES: pages about what is seen on the map get a shot of it, taken in the game itself — a fixture
 * opened in headless Chrome on the isolated dev server, the clock stepped by hand, the UI hidden, the canvas cropped
 * and encoded to `public/wiki/s-*.webp`; the pages each is for listed in `src/wiki/baked-scenes.json`.
 *
 *     bun run shoot:wiki               # every shot
 *     bun run shoot:wiki seasons ice   # only the shots for these pages (or with these file names)
 *
 * Needs the isolated server up (http://127.0.0.1:5174, never the real save on :5173), Chrome, and `cwebp`.
 * @see src/wiki/images.ts
 */
import { mkdirSync, existsSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";

const ORIGIN = "http://127.0.0.1:5174";
const PORT = 9333;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "public/wiki-art");
const MANIFEST = join(ROOT, "src/wiki/baked-scenes.json");
const BUILDINGS = join(ROOT, "src/wiki/baked-buildings.json");
const TMP = join(tmpdir(), "shoot-wiki");
/** The window, and the part of the canvas kept: cropped here, scaled to the picture's size by cwebp. */
const WINDOW = { w: 1600, h: 1000 };
const CROP = { w: 960, h: 600 };
const SIZE = { w: 720, h: 450 };

/** Where to look: a tile, its height in half steps, and the viewport's zoom. */
type Look = { x: number; y: number; zoom: number; h?: number };
export type Shot = {
  /** The file is `s-<name>.webp`. */
  name: string;
  /** The pages it is shown on, with a caption where a page has several. */
  pages: string[];
  caption?: string;
  fixture: string;
  /** Of the year; summer, dry, unless said. */
  year?: number;
  /** More of the address: `&key=value`. */
  params?: Record<string, string>;
  /** The hour, 0–1 from midnight: mid-morning unless said. */
  phase?: number;
  look: Look;
  /** Run in the page before the clock is stepped (an async function body; `S` is the helper). */
  setup?: string;
  /** Frames stepped, at 30 a second, before the shot. */
  frames?: number;
  /** The camera put on the event under way, at the look's zoom, rather than on the look's tile. */
  follow?: boolean;
  /** Run after the frames, just before the shot. */
  before?: string;
  /** A building's own picture: shown wherever the wiki shows that structure, listed in `baked-buildings.json`. */
  building?: string;
  /** The part of the canvas kept, and the picture's size, if not a scene's. */
  crop?: { w: number; h: number };
  size?: { w: number; h: number };
};

const SUMMER = 6.28;
const DAY = 0.45;

/** Every structure the map draws itself (not the houses, which are tiles), with its footprint. @see allStructureDefs */
const SHOWCASE: [string, number, number][] = (
  "seaport 2x2, seaport-2 3x2, seaport-3 4x2, garage 5x3, studio 4x4, hq 5x3, boardroom 5x3, campus 4x4, agency 4x4, townhall 3x2, " +
  "harbour 2x2, datacentre 3x3, conference 4x3, hackerspace 4x3, ipo 5x3, agritech 3x3, climatelab 2x2, office-intern 2x2, " +
  "office-vibe 2x2, office-10x 3x3, cafe 2x1, club 2x2, coworking 2x2, cinema 2x2, doctor 2x1, climbing 2x2, park 2x2, gym 2x2, " +
  "refinery 2x2, dataplant 2x2, contentfarm 2x2, levee 1x1, farm 2x2, lab 2x2, derelict 2x2, rack 1x1, pump 1x1, ai-node 1x1, " +
  "gpu-farm 2x1, compute-spire 1x1, drone-hangar 2x2, monolith 1x1, lattice 3x3, lattice-ruin 3x3"
).split(", ").map((e) => { const [id, f] = e.split(" "); const [w, h] = f.split("x").map(Number); return [id, w, h]; });
/** The showcase map's size, in tiles. @see FIXTURE_SIZE */
const SHOWCASE_SIZE = 32;
/** How tall each stands, roughly, in half steps a tile of its footprint: where the camera looks above its ground. */
const TALL: Record<string, number> = { ipo: 4.6, boardroom: 4, "seaport-3": 2.2 };
/** Drawn wider or taller than its footprint: how much further out to stand. */
const ZOOM: Record<string, number> = {
  garage: 1.3, studio: 1.15, hq: 0.85, boardroom: 0.8, ipo: 0.7, seaport: 0.8, "seaport-2": 0.85, "seaport-3": 0.72,
};
/** Where its picture's middle is, in tiles from its footprint's: a landmark's yard, a port's quay. */
const SHIFT: Record<string, [number, number]> = {
  garage: [2, 2], studio: [0.5, 0.5], hq: [1.2, 0.3], boardroom: [1.6, 0.6], ipo: [1.4, 0.4], seaport: [0.6, 0], "seaport-2": [0.4, 0], "seaport-3": [-0.8, 0.3],
};

/* ── THE SHOTS ─────────────────────────────────────────────────────────────── */

/** Years whose weather is dry and whose sky is mostly clear, each in its season. (Year six: the woods grown.) */
const seasons: [string, number][] = [["Spring", 6.133], ["Summer", 6.28], ["Autumn", 6.645], ["Winter", 6.928]];

export const SHOTS: Shot[] = [
  // THE TOWN, from a little way out.
  { name: "town", pages: ["map", "start"], fixture: "bigtown", look: { x: 44, y: 92, zoom: 0.2 } },
  // THE YEAR GOING ROUND, on the same corner of the town and the wood beside it.
  ...seasons.map(([caption, year]): Shot => ({
    name: `season-${caption.toLowerCase()}`, pages: ["seasons"], caption, fixture: "bigtown", year, look: { x: 36, y: 100, zoom: 0.3 }, frames: 90,
  })),
  // THE WEATHER, in the streets.
  { name: "snow", pages: ["weather"], fixture: "bigtown", year: 6.98, look: { x: 40, y: 60, zoom: 0.5 }, frames: 150 },
  // NIGHT, the lamps lit.
  { name: "night", pages: ["night"], fixture: "bigtown", phase: 0, look: { x: 48, y: 70, zoom: 0.55 }, frames: 90 },
  // THE RIVER.
  { name: "river", pages: ["water"], fixture: "harbour", look: { x: 22, y: 38, zoom: 0.45 }, frames: 240 },
  // THE RIVER FROZEN, held below freezing.
  { name: "ice", pages: ["ice"], fixture: "harbour", year: 6.928, look: { x: 22, y: 38, zoom: 0.45 }, setup: "window.__iceTemp(-12);", frames: 600 },
  // THE MAINS, with the Pipes view on: a pond piped to the Data Centre, pumps lifting the canal to the AI's buildings.
  { name: "mains", pages: ["pipes", "water-mains", "view-pipes"], fixture: "singularity", look: { x: 26, y: 30, zoom: 0.4 },
    setup: "__world.getState().setWaterOverlay(true);", frames: 240 },
  { name: "cooling", pages: ["cooling"], fixture: "singularity", look: { x: 32, y: 30, zoom: 0.6 }, frames: 120 },
  // THE SEWERS, with the Pipes view on.
  { name: "sewers", pages: ["sewers", "storm-drains"], fixture: "sewers", look: { x: 22, y: 25, zoom: 0.5 },
    setup: "__world.getState().setSewerView(true);", frames: 300 },
  // THE PORTS AT WORK, boats calling.
  { name: "port", pages: ["trade", "ferries", "boats"], fixture: "cranes", look: { x: 20, y: 13, zoom: 0.5 }, frames: 1200 },
  // THE FARMS, at a harvest.
  { name: "farms", pages: ["farms", "crops", "harvest"], fixture: "harvest", year: 6.43, look: { x: 16, y: 20, zoom: 0.75 }, frames: 300 },
  // THE TOWN'S STREETS: busy, made fine, shopping.
  { name: "traffic", pages: ["traffic"], fixture: "bigtown", params: { crowd: "1200" }, look: { x: 48, y: 64, zoom: 0.9 }, frames: 900 },
  { name: "streets", pages: ["beauty"], fixture: "streets", look: { x: 24, y: 24, zoom: 0.7 }, frames: 300 },
  { name: "shops", pages: ["services"], fixture: "shops", look: { x: 16, y: 16, zoom: 0.8 }, frames: 300 },
  // THE VIEWS.
  { name: "mood", pages: ["view-mood", "home-mood", "views"], fixture: "streets", look: { x: 24, y: 24, zoom: 0.5 },
    setup: "__world.getState().setMoodOverlay(true);", frames: 120 },
  // EVENTS WITH SOMETHING TO SEE, each on a map it can come to, the camera on where it struck.
  ...([
    ["wildfire", "wildfire", 0.75, 800],
    ["blackout", "streets", 1, 200],
  ] as const).map(([kind, fixture, zoom, frames]): Shot => ({
    name: `event-${kind}`, pages: [`event-${kind}`], fixture, params: { event: kind }, look: { x: 0, y: 0, zoom },
    setup: `await S.event("${kind}");`, follow: true, frames,
    // (Both strike near the map's edge: the camera drawn back inland, off the void beyond it.)
    before: "const v = S.vp(); v.moveCenter(v.center.x - 160, v.center.y - 110);",
  })),
  // EVERY BUILDING, finished and alone, as the map draws it. @see buildShowcase
  ...SHOWCASE.map(([id, w, h]): Shot => {
    const zoom = Math.min(2.4, 420 / ((w + h) * 60)) * (ZOOM[id] ?? 1);
    return {
      name: `building-${id}`, pages: [], building: id, fixture: "showcase", params: { show: id },
      look: {
        x: Math.floor((SHOWCASE_SIZE - w) / 2) + w / 2 + (SHIFT[id]?.[0] ?? 0), y: Math.floor((SHOWCASE_SIZE - h) / 2) + h / 2 + (SHIFT[id]?.[1] ?? 0),
        zoom, h: (TALL[id] ?? 3) * Math.max(w, h),
      },
      frames: 150, crop: { w: 640, h: 480 }, size: { w: 400, h: 300 },
    };
  }),
];

/* ── CHROME, OVER CDP ──────────────────────────────────────────────────────── */

type Target = { type: string; webSocketDebuggerUrl: string };
type Reply = { id?: number; result?: Record<string, unknown>; error?: { message: string } };

export const up = async (): Promise<boolean> => {
  try { return (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok; } catch { return false; }
};

let chrome: ReturnType<typeof Bun.spawn> | null = null;
export async function launch(): Promise<void> {
  const dir = join(TMP, "profile");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  chrome = Bun.spawn([
    CHROME, "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, "--enable-unsafe-webgpu",
    `--window-size=${WINDOW.w},${WINDOW.h}`, "--hide-scrollbars", "--mute-audio", "about:blank",
  ], { stdout: "ignore", stderr: "ignore" });
  for (let i = 0; i < 100 && !(await up()); i++) await Bun.sleep(100);
  if (!(await up())) throw new Error("shoot-wiki: Chrome did not start");
}
export async function kill(): Promise<void> {
  if (!chrome) return;
  chrome.kill();
  await chrome.exited;
  chrome = null;
  for (let i = 0; i < 50 && (await up()); i++) await Bun.sleep(100);
}

export class Page {
  private ws!: WebSocket;
  private id = 0;
  private waiting = new Map<number, (r: Reply) => void>();
  async open(): Promise<void> {
    let list = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()) as Target[];
    if (!list.some((t) => t.type === "page")) {
      await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" });
      list = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()) as Target[];
    }
    const page = list.find((t) => t.type === "page")!;
    this.ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 1 << 29 });
    await new Promise((r, j) => { this.ws.once("open", r); this.ws.once("error", j); });
    this.ws.on("message", (d) => {
      const m = JSON.parse(String(d)) as Reply;
      if (m.id && this.waiting.has(m.id)) { this.waiting.get(m.id)!(m); this.waiting.delete(m.id); }
    });
    await this.send("Emulation.setDeviceMetricsOverride", { width: WINDOW.w, height: WINDOW.h, deviceScaleFactor: 1, mobile: false });
    await this.send("Page.enable");
    await this.send("Page.addScriptToEvaluateOnNewDocument", { source: FOUNDED });
  }
  close(): void { this.ws?.close(); }
  send(method: string, params: object = {}): Promise<Record<string, unknown>> {
    return new Promise((done, fail) => {
      const i = ++this.id;
      const timer = setTimeout(() => { this.waiting.delete(i); fail(new Error(`${method}: timed out`)); }, 180_000);
      this.waiting.set(i, (r) => { clearTimeout(timer); if (r.error) fail(new Error(`${method}: ${r.error.message}`)); else done(r.result ?? {}); });
      this.ws.send(JSON.stringify({ id: i, method, params }));
    });
  }
  /** An expression's value, awaited. */
  async eval<T = unknown>(expression: string): Promise<T> {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    const ex = r.exceptionDetails as { exception?: { description?: string }; text?: string } | undefined;
    if (ex) throw new Error(ex.exception?.description ?? ex.text ?? "eval failed");
    return (r.result as { value: T }).value;
  }
  async navigate(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
  }
  async png(clip: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
    const r = await this.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
    return Buffer.from(r.data as string, "base64");
  }
}

/* ── IN THE PAGE ───────────────────────────────────────────────────────────── */

/**
 * A FOUNDER CHOSEN, in this Chrome's own profile, so a fixture with no company of its own opens on its map and not on
 * the founder screen. (A fixture session plays on a copy of the storage; this profile is thrown away after.)
 */
const FOUNDED = `if (location.host === "127.0.0.1:5174" && !localStorage.getItem("founder"))
  localStorage.setItem("founder", JSON.stringify({ state: { selectedFounderId: "hustler" }, version: 0 }));`;

/** The helper the page is given as `window.__S`: stepping the clock, the camera, the UI hidden. */
const HELPER = `(() => {
  if (location.host !== "127.0.0.1:5174") throw new Error("shoot-wiki: not the isolated server");
  const S = window.__S = {};
  S.yieldNow = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  S.pump = async (frames) => {
    const tk = __app.ticker; let t = tk.lastTime;
    for (let i = 0; i < frames; i++) { t += 1000 / 30; tk.update(t); await S.yieldNow(); }
  };
  S.hideUi = () => {
    let st = document.getElementById("__shoot_css");
    if (!st) { st = document.createElement("style"); st.id = "__shoot_css"; document.head.appendChild(st); }
    st.textContent = "body *{visibility:hidden !important;transition:none !important} canvas{visibility:visible !important}";
  };
  // AN EVENT BROUGHT NOW (the director's own development hook), and its warning cut short so it strikes at once.
  S.event = async (kind) => {
    window.__eventNow = kind;
    for (let i = 0; i < 120; i++) {
      await S.pump(5);
      const st = __world.getState();
      if (st.events.some((e) => e.kind === kind)) {
        st.setEvents(st.events.map((e) => (e.kind === kind && e.phase === "warning" ? { ...e, strikesAt: Date.now() } : e)));
        await S.pump(30);
        if (!__world.getState().events.some((e) => e.kind === kind && e.phase === "active")) throw new Error(kind + " never struck");
        return;
      }
    }
    throw new Error(kind + " could not come here");
  };
  S.lookEvent = (zoom) => { const e = __world.getState().events.find((x) => x.phase === "active"); if (e) S.look(e.where.x, e.where.y, zoom); };
  S.vp = () => __world.getState().viewport;
  S.look = (x, y, zoom, h = 0) => { const v = S.vp(); v.setZoom(zoom, true); v.moveCenter((x - y) * 66, (x + y) * 33 - h * 16.5); };
  S.canvas = () => { const r = document.querySelector("canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  S.loading = () => /Opening the GPU|Building the map|Loading sprites|Starting the water/.test(document.body.innerText);
  S.ready = async () => {
    for (let i = 0; i < 600; i++) {
      if (window.__app && window.__world && __world.getState().viewport && !S.loading()) {
        // (The trees' and the movers' pictures are not counted by the loading screen: a few seconds more for them.)
        for (let k = 0; k < 50; k++) { await S.pump(2); await new Promise((r) => setTimeout(r, 100)); }
        return true;
      }
      if (window.__app) await S.pump(5); else await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  };
})()`;

const addressOf = (s: Shot): string => {
  const q = new URLSearchParams({ fixture: s.fixture, year: String(s.year ?? SUMMER), nosave: "", ...s.params });
  return `${ORIGIN}/?${q.toString().replace(/=(&|$)/g, "$1")}`;
};

/** One shot, on a page already at its address; the PNG back. */
async function take(page: Page, s: Shot, fresh: boolean): Promise<Buffer> {
  if (fresh) {
    await page.navigate(addressOf(s));
    for (let i = 0; i < 100; i++) {
      await Bun.sleep(200);
      if (await page.eval<boolean>("!!(window.__app && window.__world)").catch(() => false)) break;
    }
    await page.eval(HELPER);
    if (!(await page.eval<boolean>("__S.ready()"))) throw new Error(`${s.name}: the map never finished loading`);
  }
  await page.eval(`(async () => { const S = __S; S.hideUi(); window.__dayPhase = ${s.phase ?? DAY};
    S.look(${s.look.x}, ${s.look.y}, ${s.look.zoom}, ${s.look.h ?? 0}); ${s.setup ?? ""} })()`);
  const look = s.follow ? `S.lookEvent(${s.look.zoom})` : `S.look(${s.look.x}, ${s.look.y}, ${s.look.zoom}, ${s.look.h ?? 0})`;
  await page.eval(`(async () => { const S = __S; await S.pump(${s.frames ?? 60}); ${look};
    ${s.before ?? ""}; await S.pump(2); })()`);
  const c = await page.eval<{ x: number; y: number; w: number; h: number }>("__S.canvas()");
  const crop = s.crop ?? CROP;
  if (c.w < crop.w || c.h < crop.h) throw new Error(`${s.name}: the canvas is ${c.w}×${c.h}, smaller than the crop`);
  return page.png({ x: Math.round(c.x + (c.w - crop.w) / 2), y: Math.round(c.y + (c.h - crop.h) / 2), width: crop.w, height: crop.h });
}

async function encode(png: Buffer, name: string, size = SIZE): Promise<number> {
  const src = join(TMP, `${name}.png`), out = join(OUT, `s-${name}.webp`);
  writeFileSync(src, png);
  const p = Bun.spawn(["cwebp", "-quiet", "-q", "80", "-resize", String(size.w), String(size.h), src, "-o", out], { stderr: "inherit" });
  if ((await p.exited) !== 0) throw new Error(`cwebp failed on ${name}`);
  return statSync(out).size;
}

/** The manifest: every shot whose file is there, by page, in the order listed. */
function writeManifest(): void {
  const by: Record<string, { file: string; caption?: string }[]> = {};
  const buildings: Record<string, string> = {};
  for (const s of SHOTS) {
    const file = `s-${s.name}.webp`;
    if (!existsSync(join(OUT, file))) continue;
    if (s.building) buildings[s.building] = file;
    for (const p of s.pages) (by[p] ??= []).push(s.caption ? { file, caption: s.caption } : { file });
  }
  writeFileSync(MANIFEST, `${JSON.stringify(by, null, 2)}\n`);
  writeFileSync(BUILDINGS, `${JSON.stringify(buildings, null, 2)}\n`);
}

async function main(): Promise<void> {
  const want = process.argv.slice(2);
  const shots = want.length ? SHOTS.filter((s) => want.includes(s.name) || s.pages.some((p) => want.includes(p)) || (want.includes("buildings") && !!s.building)) : SHOTS;
  if ((await fetch(ORIGIN).catch(() => null))?.status !== 200) throw new Error(`shoot-wiki: ${ORIGIN} is not up`);
  if (Bun.spawnSync(["cwebp", "-version"]).exitCode !== 0) throw new Error("shoot-wiki: cwebp is not installed (brew install webp)");
  mkdirSync(TMP, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  // (A Chrome already on the port is used and left running: one this script starts is restarted when it breaks, and closed.)
  const borrowed = await up();
  if (borrowed) console.log(`shoot-wiki: using the Chrome already on port ${PORT}`);
  let total = 0;
  try {
    let page: Page | null = null;
    let at = "";
    for (const s of shots) {
      for (let tries = 0; ; tries++) {
        try {
          if (!page) { if (!borrowed) await launch(); page = new Page(); await page.open(); at = ""; }
          const png = await take(page, s, addressOf(s) !== at);
          at = addressOf(s);
          const bytes = await encode(png, s.name, s.size);
          total += bytes;
          console.log(`s-${s.name}.webp  ${(bytes / 1024).toFixed(0)} KB  (${s.pages.join(", ")})`);
          break;
        } catch (e) {
          // A BROKEN GPU DEVICE, most often: a fresh Chrome, once.
          console.warn(`${s.name}: ${(e as Error).message}`);
          page?.close(); page = null; await kill();
          if (tries >= 1 || borrowed) { console.warn(`${s.name}: skipped`); break; }
        }
      }
    }
    page?.close();
  } finally {
    await kill();
  }
  writeManifest();
  console.log(`shoot-wiki: ${shots.length} shots, ${(total / 1024).toFixed(0)} KB`);
}

if (import.meta.main) await main();

export { HELPER, addressOf, take };
