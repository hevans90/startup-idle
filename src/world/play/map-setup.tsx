/**
 * World v2 — FOUNDING, step two: choosing the land.
 *
 * The map generator run live as the player chooses, with the result drawn as
 * the company will see it — a diamond, the way the game is drawn — and the
 * choice kept for the run, so the map it is founded on is the map that was
 * shown. @see useFoundWorld, Session.mapChoice
 *
 * A FEW PLAIN CHOICES up front — size, hills, rivers, lakes, woods, and a dice
 * for a new seed — and every setting the generator has behind "All settings",
 * from its own table, so nothing here can drift from what it can do.
 * @see GEN_SLIDERS
 *
 * AND WHAT IT HAS READ OF IT, with seals open: the road nearest the middle of
 * the land, out as far as it reaches at the Ascension, drawn in its red; and
 * from six seals, the seed the last company was founded on, offered back.
 * @see spreadOf, lastLand
 */
import { hasRiver } from "../boats/river";
import { IconBus, IconDice5 } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { DIRT, GRASS, SAND, WOODS } from "../../state/world.store";
import { WATER_VIEW } from "../agents/mood-rules";
import { BUS_CRUISE } from "../agents/town";
import { HILLY, ruggedness } from "../gen/rugged";
import { Button, Slider, Tile } from "../../ui/console";
import { FoundingShell } from "../../molecules/founding-shell";
import { generatePlayableMap, type GenReport } from "../gen/generate-map";
import { DEFAULT_GEN, FOUNDING_SIZES, GEN_SLIDERS, type GenParams } from "../gen/params";
import { createGrid, type Grid } from "../grid";
import { spreadOf } from "../../game/ascension-hold";
import { SEED_FROM } from "../../game/founding-hold";
import { lastLand } from "../../home/seals";
import { ItLine, useSeals } from "../../molecules/founding-its";
import { InfoPop } from "../../ui/InfoPop";
import { uiScale } from "../../ui/scale";

/** The sizes on offer, in tiles across. @see FOUNDING_SIZES */
const SIZE_NAMES = ["Small", "Medium", "Large", "Huge"];
const SIZES: [number, string][] = FOUNDING_SIZES.map((n, k) => [n, SIZE_NAMES[k]]);

/** How long a bus takes from the edge of a map so many tiles across to its middle, on a straight road, seconds. */
const busSeconds = (size: number) => Math.round(size / 2 / BUS_CRUISE);

/** The few settings worth a plain control, and how to say their values. */
/**
 * WHERE A COMPANY STARTS: the generator's defaults, but a straight road and
 * flat land — the easiest ground to build a first town on. Only founding's;
 * the editor and the tests keep `DEFAULT_GEN`. The sliders move either.
 */
const FOUNDING_GEN: GenParams = { ...DEFAULT_GEN, size: FOUNDING_SIZES[0], wander: 0, relief: 2 };

const PLAIN: { key: keyof GenParams; label: string; words: (v: number) => string }[] = [
  { key: "relief", label: "Hills", words: (v) => (v <= 4 ? "Flat" : v <= 14 ? "Rolling" : v <= 26 ? "Hilly" : "Mountainous") },
  { key: "rivers", label: "Rivers", words: (v) => (v === 0 ? "None" : `${v}`) },
  { key: "lakes", label: "Lakes", words: (v) => (v === 0 ? "None" : `${v}`) },
  { key: "trees", label: "Woods", words: (v) => (v < 0.05 ? "None" : v < 0.2 ? "Sparse" : v < 0.4 ? "Some" : "Dense") },
];

const GROUPS: [string, string][] = [
  ["map", "Map"], ["land", "Land"], ["road", "Road"], ["water", "Water"], ["cover", "Ground cover"],
];

const randomSeed = () => Math.floor(Math.random() * 0x7fffffff);

/** Generate a map just as the game will, into a grid of its own. */
function generate(seed: number, params: GenParams): { grid: Grid; report: GenReport } {
  const grid = createGrid(params.size, params.size);
  const report = generatePlayableMap(grid, { seed, material: GRASS, dirt: DIRT, sand: SAND, woods: WOODS, params });
  return { grid, report };
}

/** A terrain material's colour, from above. */
function groundColour(material: number): [number, number, number] {
  if (material === DIRT) return [176, 138, 90];
  if (material === SAND) return [227, 210, 155];
  const wood = (WOODS as readonly number[]).indexOf(material);
  if (wood >= 0) return [[86, 140, 70], [66, 120, 58], [50, 98, 48]][wood] as [number, number, number];
  return [123, 182, 97];
}

/** What It has read of a land: the road within `r` of (x, y). */
type Read = { x: number; y: number; r: number; tiles: number };
/** THE ROAD IT HAS READ: from the paved cell nearest the middle, out a share of the way to the furthest corner. */
function readOf(g: Grid, broken: number): Read | null {
  const share = spreadOf(broken);
  if (share <= 0) return null;
  let at = -1, best = Infinity;
  for (let i = 0; i < g.paved.length; i++) {
    if (g.paved[i] === 0) continue;
    const d = Math.hypot((i % g.w) - g.w / 2, Math.floor(i / g.w) - g.h / 2);
    if (d < best) { best = d; at = i; }
  }
  if (at < 0) return null;
  const x = at % g.w, y = Math.floor(at / g.w);
  const r = share * Math.max(Math.hypot(x, y), Math.hypot(g.w - x, y), Math.hypot(x, g.h - y), Math.hypot(g.w - x, g.h - y));
  let tiles = 0;
  for (let i = 0; i < g.paved.length; i++) if (g.paved[i] !== 0 && Math.hypot((i % g.w) - x, Math.floor(i / g.w) - y) <= r) tiles++;
  return { x, y, r, tiles };
}

/** A cell's colour in the preview: its ground lit from the top left, or its road, or its water. */
function shade(g: Grid, i: number, x: number, y: number, read: Read | null = null): [number, number, number] {
  const at = (j: number) => g.height[j];
  let [r, gr, b] = groundColour(g.terrain[i]);
  // Lit from the top left: brighter facing it, darker facing away.
  const west = x > 0 ? at(i - 1) : at(i), north = y > 0 ? at(i - g.w) : at(i);
  const slope = (at(i) - west) + (at(i) - north);
  const lift = Math.max(-40, Math.min(40, slope * 9)) + (at(i) - g.minHeight) * 0.8;
  // THE ROAD FIRST: a bridge is a paved cell with water under its deck, and is drawn as the road it is. @see Grid.deck
  if (g.paved[i] !== 0) {
    // (Read by It: its red, darker toward where it started.)
    const d = read ? Math.hypot(x - read.x, y - read.y) : Infinity;
    [r, gr, b] = read && d <= read.r ? [150 + 105 * (d / Math.max(1, read.r)), 10, 46] : [96, 100, 108];
  } else if (g.pool[i] > 0) {
    const deep = Math.min(1, g.pool[i] / 8);
    [r, gr, b] = [70 - 30 * deep, 140 - 40 * deep, 200 - 30 * deep];
  } else {
    r += lift; gr += lift; b += lift;
  }
  return [r, gr, b];
}

/**
 * The map from above, as a diamond the way the game draws it, shaded as if
 * lit from the top left so the hills read, with its water and its road.
 */
function drawPreview(cv: HTMLCanvasElement, g: Grid, px: number, read: Read | null): void {
  const w = px, h = px / 2;
  // At the screen's own resolution, so a large preview stays sharp.
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round((w + 8) * dpr);
  cv.height = Math.round((h + 8) * dpr);
  cv.style.width = `${Math.round(w + 8)}px`;
  cv.style.height = `${Math.round(h + 8)}px`;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w + 8, h + 8);
  const k = w / (g.w + g.h);
  // A BIG MAP, A PIXEL AT A TIME: its cells are smaller than a pixel, and a million little diamonds are seconds
  // to fill. Each pixel asks which cell it is over. The same colours as below. @see shade
  if (k < 2) {
    const W = cv.width, H = cv.height, img = ctx.createImageData(W, H), kd = k * dpr;
    for (let py = 0; py < H; py++) {
      const b = (py - 4 * dpr) * 2 / kd;
      for (let pxl = 0; pxl < W; pxl++) {
        const a = (pxl - 4 * dpr) / kd - g.h;
        const x = Math.floor((a + b) / 2), y = Math.floor((b - a) / 2);
        if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
        const [r, gr, bl] = shade(g, y * g.w + x, x, y, read);
        const o = (py * W + pxl) * 4;
        img.data[o] = r; img.data[o + 1] = gr; img.data[o + 2] = bl; img.data[o + 3] = 255;
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(img, 0, 0);
    return;
  }
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const i = y * g.w + x;
      const [r, gr, b] = shade(g, i, x, y, read);
      ctx.fillStyle = `rgb(${r | 0},${gr | 0},${b | 0})`;
      // The cell's diamond: x runs down to the right, y down to the left.
      const cx = 4 + (x - y + g.h) * k, cy = 4 + (x + y) * (k / 2);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + k, cy + k / 2);
      ctx.lineTo(cx, cy + k);
      ctx.lineTo(cx - k, cy + k / 2);
      ctx.closePath();
      ctx.fill();
    }
  }
}

export type MapSetupProps = {
  /** Who is founding, for the heading. */
  founder: string;
  /** What is held between companies, in the HUD as on the step before. */
  meta?: ReactNode;
  onBack: () => void;
  /** Found the company on this land. */
  onFound: (choice: { seed: number; params: GenParams }) => void;
};

export default function MapSetup({ founder, meta, onBack, onFound }: MapSetupProps) {
  const [seed, setSeed] = useState(randomSeed);
  const [params, setParams] = useState<GenParams>({ ...FOUNDING_GEN });
  // (With what it was made from: a land is only founded on while it is the one asked for. @see shown)
  const [map, setMap] = useState<{ grid: Grid; report: GenReport; seed: number; params: GenParams } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // THE PREVIEW'S SIZE: as wide as its box, as tall as the screen allows (the diamond is half as tall as it is wide). @see drawPreview
  const box = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(520);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const byWidth = el.clientWidth - 32 * uiScale();
      // (And no taller than what the header, the title and the way on leave, which grow with the interface.)
      const byHeight = Math.min(window.innerHeight * 0.62, window.innerHeight - 260 * uiScale()) * 2;
      setPx(Math.max(280, Math.min(1400, Math.floor(Math.min(byWidth, byHeight)))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, []);

  // Generated a moment after the last change, so dragging a slider does not
  // queue a map for every pixel it passes.
  useEffect(() => {
    const id = setTimeout(() => setMap({ ...generate(seed, params), seed, params }), 120);
    return () => clearTimeout(id);
  }, [seed, params]);
  // THE LAND ON SCREEN IS THE LAND CHOSEN: not so for the moment after a change, until its map is made.
  const shown = !!map && map.seed === seed && map.params === params;
  const broken = useSeals();
  const read = useMemo(() => (map ? readOf(map.grid, broken) : null), [map, broken]);
  const itsSeed = broken >= SEED_FROM ? lastLand() : null;
  useEffect(() => {
    if (map && canvas.current) drawPreview(canvas.current, map.grid, px, read);
  }, [map, px, read]);

  const set = (key: keyof GenParams, v: number) => setParams((p) => ({ ...p, [key]: v }));
  const slider = (key: keyof GenParams) => GEN_SLIDERS.find((s) => s.key === key)!;
  const stats = useMemo(() => {
    if (!map) return null;
    let water = 0;
    for (let i = 0; i < map.grid.pool.length; i++) if (map.grid.pool[i] > 0) water++;
    // (As the game asks it: one too shallow or broken for ships is no river to it.)
    const river = hasRiver(map.grid);
    return { plots: map.report.frontage, road: map.report.road, water, river, hills: ruggedness(map.grid) > HILLY };
  }, [map]);

  return (
    <FoundingShell step="land" title="Choose your land" subtitle={<>Where will {founder} found the company?</>}
      back={onBack} meta={meta}
      // The REPORTED seed: the generator rerolls a map with too little
      // to build on, and the one shown is the one to make again.
      next={{ label: "Next: sign a term sheet →", disabled: !shown, onClick: () => map && shown && onFound({ seed: map.report.seed, params }) }}>
      <div className="mx-auto flex w-full max-w-[110rem] flex-col gap-6 lg:flex-row">
        {/* THE PREVIEW */}
        <div className="flex flex-1 flex-col items-center gap-3">
          <div ref={box} className="relative flex min-h-[18.125rem] w-full items-center justify-center border border-line-quiet bg-surface-1 p-3">
            <canvas ref={canvas} className="h-auto max-w-full" />
            {!map && <span className="absolute text-sm text-fg-muted">Surveying…</span>}
          </div>
          {stats && (
            <div className="flex gap-6 text-xs tabular-nums opacity-80">
              <span><b>{stats.plots}</b> building plots by the road</span>
              <span><b>{stats.road}</b> road tiles</span>
              <span><b>{stats.water}</b> tiles of water</span>
              {read && (
                <InfoPop title="Read by It" trigger={<ItLine text={`${read.tiles} road tiles read`} size={15} />}>
                  <span>The road It reaches from the middle of the land at the Ascension, with the seals open now.</span>
                </InfoPop>
              )}
            </div>
          )}
          {/* WHAT THIS LAND MEANS: each kind of ground's reason to pick it, and its cost. */}
          {stats && (stats.river || stats.water > 0 || stats.hills) && (
            <ul className="flex flex-col gap-0.5 text-xs opacity-80">
              {stats.river && <li><b>River:</b> seaports trade on it, and it floods.</li>}
              {stats.water > 0 && <li><b>Water:</b> houses in sight of it +{WATER_VIEW} desirability.</li>}
              {stats.hills && <li><b>Hills:</b> every ramp on the road to work counts double.</li>}
            </ul>
          )}
        </div>

        {/* THE CHOICES */}
        <div className="flex w-full flex-col gap-4 lg:w-80">
          <div className="flex items-center gap-2">
            <Button className="flex-1 py-2 font-bold" onClick={() => setSeed(randomSeed())}>
              <IconDice5 size="1rem" aria-hidden /> New land
            </Button>
            <label className="flex items-center gap-2" title="The same seed and settings always give the same land">
            <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Seed</span>
            <input
              aria-label="Seed"
              className="w-28 border border-line bg-surface-1 px-2 py-2 text-xs tabular-nums"
              value={seed}
              onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) setSeed(Math.floor(Math.abs(n))); }}
            />
            </label>
          </div>
          {itsSeed != null && (
            <InfoPop className="w-full" title="It has played this one."
              trigger={
                <button type="button" onClick={() => setSeed(itsSeed)} className="flex w-full cursor-pointer items-center justify-between border px-2 py-1.5"
                  style={{ borderColor: "#5c0312", background: "#0d0004" }}>
                  <ItLine text="Its seed" size={15} />
                  <ItLine text={String(itsSeed)} size={15} />
                </button>
              }>
              <span>The land your last company was founded on.</span>
            </InfoPop>
          )}

          <div>
            <p className="mb-1 text-[0.625rem] uppercase tracking-widest text-fg-muted">Size</p>
            <div className="grid grid-cols-4 gap-1">
              {SIZES.map(([n, name]) => (
                <Tile key={n} selected={params.size === n} onClick={() => set("size", n)} className="flex flex-col items-center px-2 py-1.5 text-sm"
                  title={`${n}×${n} tiles. The bus from the edge to the middle: about ${busSeconds(n)} s.`}>
                  {name}
                  <span className="text-[0.625rem] text-fg-muted">{n}×{n}</span>
                  {/* WHAT A BIGGER ONE COSTS: every load and every hire comes in from its edge. */}
                  <span className="flex items-center gap-0.5 text-[0.625rem] tabular-nums text-fg-muted"><IconBus size="0.6875rem" aria-label="Bus to the middle" />{busSeconds(n)} s</span>
                </Tile>
              ))}
            </div>
          </div>

          {PLAIN.map(({ key, label, words }) => {
            const s = slider(key);
            return (
              <label key={key} className="block" title={s.hint}>
                <span className="flex justify-between text-xs">
                  <span className="uppercase tracking-widest opacity-60">{label}</span>
                  <span>{words(params[key])}</span>
                </span>
                <Slider label={label} className="mt-1 w-full" min={s.min} max={s.max} step={s.step} value={params[key]}
                  onChange={(v) => set(key, v)} />
              </label>
            );
          })}

          <details className="border border-line-quiet bg-surface-1 p-2.5 text-xs">
            <summary className="cursor-pointer font-bold">All settings</summary>
            {GROUPS.map(([group, name]) => (
              <fieldset key={group} className="mt-2">
                <legend className="uppercase tracking-widest opacity-60">{name}</legend>
                {GEN_SLIDERS.filter((s) => s.group === group && s.key !== "size").map((s) => (
                  <label key={s.key} className="mt-1 grid grid-cols-[6rem_1fr_2.5rem] items-center gap-2" title={s.hint}>
                    <span className="truncate">{s.label}</span>
                    <Slider label={s.label} className="w-full" min={s.min} max={s.max} step={s.step} value={params[s.key]}
                      onChange={(v) => set(s.key, v)} />
                    <span className="text-right tabular-nums">{params[s.key]}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            <Button size="sm" className="mt-3 w-full" onClick={() => setParams({ ...FOUNDING_GEN, size: params.size })}>
              Usual settings
            </Button>
          </details>

        </div>
      </div>
    </FoundingShell>
  );
}
