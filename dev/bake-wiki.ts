/**
 * Bakes the wiki's model pictures: the people, homes, boats, cranes, cars, trees and crops its pages are about,
 * each drawn by the vehicles' rasteriser in the map's own view and light, tinted as the game tints it.
 *
 *     bun run bake:wiki
 *
 * Writes `public/wiki-art/m-<name>.webp` (lossy, alpha kept, cut to what is drawn) and lists them by page in
 * `src/wiki/baked-models.json`. Only `m-` files are its own there. @see src/wiki/images.ts, bake-people.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { bakeTris, modelTris, type Tri, type V3 } from "../src/world/agents/cars/raster.ts";
import { modelById, type Mat } from "../src/world/agents/cars/models.ts";
import { BUS_COLOUR, SHUTTLE_COLOUR } from "../src/world/agents/cars/fleet.ts";
import { figureById, figureTris, layerOfMat } from "../src/world/agents/people/figures.ts";
import { PERSON_SHADOW } from "../src/world/agents/people/people-format.ts";
import { cargoOf, slotTint } from "../src/world/boats/cargo.ts";
import { BOATS, boatLayerOf, LIVERIES, YACHT_HULLS } from "../src/world/boats/models.ts";
import { HOUSES, houseLayerOf } from "../src/world/houses/models.ts";
import { CRANE_PARTS, craneLayerOf, HARBOUR, LUFFING, STS } from "../src/world/structures/cranes/models.ts";
import { propLayerOf, type PropShadow } from "../src/world/props/models.ts";
import { TREE_LOOKS } from "../src/world/props/tree-models.ts";
import { CROP_LOOKS, type CropKind } from "../src/world/props/crop-models.ts";
import { leafColour } from "../src/world/calendar.ts";
import { HH, HW } from "../src/world/iso.ts";
import { encodePng, type Image } from "./png-min.ts";

const OUT_DIR = "public/wiki-art";
const MANIFEST = "src/wiki/baked-models.json";
/** The long side a picture is drawn to, px, and a group's. */
const ONE = 300, GROUP = 400;
const MARGIN = 6;

// ─── A SCENE: things stood on the ground, each baked and tinted as the game draws it ───────────────────────────

/** One thing in a picture: its triangles, how they split into layers and what each layer is tinted (null as baked). */
type Item = {
  tris: Tri[];
  layerOf: (m: Mat) => number;
  tints: (number | null)[];
  shadow: PropShadow;
  /** Its heading, radians, and where it stands, tiles across the ground. */
  heading?: number;
  at?: [number, number];
  flat?: boolean;
  /** More of it baked with it, each with its own layers and tints, so each hides and is hidden as it should: a ship's cargo, box by box. */
  more?: { tris: Tri[]; layerOf: (m: Mat) => number; tints: (number | null)[] }[];
};

const rgb = (c: number): V3 => [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
/** Moved by `d` metres. */
const shift = (tris: readonly Tri[], d: V3): Tri[] =>
  tris.map((t) => ({ ...t, p: t.p.map((q) => [q[0] + d[0], q[1] + d[1], q[2] + d[2]]) as Tri["p"] }));

/** Draw `src`, tinted, OVER `dst` at `dx, dy`: straight alpha both. */
function over(dst: Image, src: Image, tint: V3, dx: number, dy: number) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const s = (y * src.w + x) * 4, a = src.px[s + 3] / 255;
    if (!a) continue;
    const X = dx + x, Y = dy + y;
    if (X < 0 || Y < 0 || X >= dst.w || Y >= dst.h) continue;
    const d = (Y * dst.w + X) * 4, da = dst.px[d + 3] / 255, keep = da * (1 - a), out = a + keep;
    for (let c = 0; c < 3; c++) dst.px[d + c] = Math.round((src.px[s + c] * tint[c] * a + dst.px[d + c] * keep) / out);
    dst.px[d + 3] = Math.round(out * 255);
  }
}

/** The box of what is drawn, alpha over a whisper. */
function bounds(img: Image): [number, number, number, number] | null {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (img.px[(y * img.w + x) * 4 + 3] < 10) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

/** The scene at `res`, far things first, cut to what is drawn with a margin. */
function draw(items: readonly Item[], res: number): Image {
  const baked = [...items].sort((p, q) => (p.at ?? [0, 0])[0] + (p.at ?? [0, 0])[1] - ((q.at ?? [0, 0])[0] + (q.at ?? [0, 0])[1])).map((it) => {
    // Its own layers last, the shadow in the very last; what is baked with it before them.
    const groups = [...(it.more ?? []), { tris: it.tris, layerOf: it.layerOf, tints: it.tints }];
    const of = new Map<Tri, number>(), first: number[] = [];
    let n = 0;
    groups.forEach((g, k) => { first.push(n); n += g.tints.length; for (const t of g.tris) of.set(t, k); });
    const b = bakeTris(groups.flatMap((g) => g.tris), it.heading ?? 0, res, {
      layers: n, layerOf: it.layerOf, layerAt: (m, _p, t) => first[of.get(t)!] + groups[of.get(t)!].layerOf(m), shadow: it.shadow, flat: it.flat,
    });
    const tints = groups.flatMap((g) => g.tints);
    const [u, v] = it.at ?? [0, 0];
    return { tints, b, x: Math.round((u - v) * HW * res - b.ox), y: Math.round((u + v) * HH * res - b.oy) };
  });
  const X0 = Math.min(...baked.map((k) => k.x)), Y0 = Math.min(...baked.map((k) => k.y));
  const W = Math.max(...baked.map((k) => k.x + k.b.layers[0].w)) - X0, H = Math.max(...baked.map((k) => k.y + k.b.layers[0].h)) - Y0;
  const img: Image = { w: W, h: H, px: new Uint8Array(W * H * 4) };
  for (const { b, tints, x, y } of baked) b.layers.forEach((l, k) => over(img, l, tints[k] === null ? [1, 1, 1] : rgb(tints[k]!), x - X0, y - Y0));
  const box = bounds(img);
  if (!box) throw new Error("nothing drawn");
  const w = box[2] - box[0] + MARGIN * 2, h = box[3] - box[1] + MARGIN * 2, px = new Uint8Array(w * h * 4);
  for (let r = box[1]; r < box[3]; r++) px.set(img.px.subarray((r * W + box[0]) * 4, (r * W + box[2]) * 4), ((r - box[1] + MARGIN) * w + MARGIN) * 4);
  return { w, h, px };
}

/** The scene drawn so its long side is about `long` px. */
function fit(items: readonly Item[], long: number): Image {
  const probe = draw(items, 1), side = Math.max(probe.w, probe.h) - MARGIN * 2;
  return draw(items, long / side);
}

// ─── THE THINGS ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Somebody walking, three-quarters toward the camera: skin, legs, shirt, hair. */
const person = (id: string, c: { skin: number; legs: number; shirt: number; hair: number }, at: [number, number] = [0, 0], heading = Math.PI / 4 - 0.45): Item => ({
  tris: figureTris(figureById.get(id)!, 0.6, "walk", 1), layerOf: layerOfMat,
  tints: [c.skin, c.legs, c.shirt, c.hair, null], shadow: PERSON_SHADOW, heading, at,
});
// Representative figures: nothing in the town tells the kinds apart, so each is dressed in its own colour's nearest shirt.
const INTERN = (at?: [number, number], h?: number) => person("casual", { skin: 0xe0b48e, legs: 0x2f4a6b, shirt: 0xe6c35c, hair: 0x4a3324 }, at, h);
const VIBE = (at?: [number, number], h?: number) => person("longHair", { skin: 0xf1d0b0, legs: 0x2b2b2b, shirt: 0x9b6bc2, hair: 0x8a5a2b }, at, h);
const TENX = (at?: [number, number], h?: number) => person("suit", { skin: 0x9c6a43, legs: 0x3a3f4b, shirt: 0x5aa36b, hair: 0x1c1c1c }, at, h);

/** A home kit stood to its full height, its walls one of its own tints. */
function home(id: string, at: [number, number] = [0, 0], tint = 0): Item {
  const h = HOUSES.find((x) => x.id === id)!, parts = h.parts();
  const tris = [...parts.ground];
  for (let f = 1; f < h.floors; f++) tris.push(...shift(parts.mids[(f - 1) % parts.mids.length], [0, 0, (f - 1) * h.storey]));
  tris.push(...shift(parts.roof, [0, 0, (h.floors - 1) * h.storey]));
  return { tris, layerOf: houseLayerOf, tints: [h.tints[tint % h.tints.length], 0xffffff, null], shadow: h.shadow, at };
}

/** A boat, her house aboard, her hull painted, laden: each box or crate in its slot, in its own colour. @see boats/cargo */
function boat(id: string, hull: number, at: [number, number] = [0, 0], heading = -0.5): Item {
  const m = BOATS.find((b) => b.id === id)!, house = BOATS.find((b) => b.id === `${id}-house`), cargo = cargoOf(id);
  const more = (cargo?.slots ?? []).map((s, k) => ({
    tris: shift(part(cargo!.kind).tris(), [s.x, s.y, s.z]), layerOf: craneLayerOf, tints: [slotTint(cargo!.kind, id.length, k), null],
  }));
  return { tris: [...m.tris(), ...(house?.tris() ?? [])], layerOf: boatLayerOf, tints: [hull, null], shadow: m.shadow, heading, at, more };
}

/** A vehicle in its paint. */
function vehicle(id: string, paint: number, at: [number, number] = [0, 0], heading = 1.15): Item {
  const m = modelById.get(id)!;
  return {
    tris: modelTris(m), layerOf: (mat) => (mat === "paint" ? 0 : 1), tints: [paint, null],
    shadow: { hl: m.length / 2 - 0.25, hw: m.width / 2 - 0.25, edge: 0.08, soft: 0.4, strength: 0.42, reach: 0.35 }, heading, at,
  };
}

/** What a tree or a crop is in summer: its leaves the colour they are then. */
const SUMMER = 0.35;
function tree(id: string, at: [number, number] = [0, 0]): Item {
  const l = TREE_LOOKS.find((x) => x.id === id && x.state === "full")!;
  return { tris: l.tris(), layerOf: propLayerOf, tints: [leafColour(id, SUMMER), null], shadow: l.shadow, at };
}
/** A tile of a crop, its four patches, at its best or as it stands ripe. @see dev/preview-crops.ts */
function crop(kind: CropKind, state: "full" | "thin", when: number): Item[] {
  const l = CROP_LOOKS.find((x) => x.id === kind && x.state === state)!;
  return ([[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]] as const).map(([u, v], k) => ({
    tris: l.tris(k), layerOf: propLayerOf, tints: [leafColour(kind, when), null], shadow: l.shadow, at: [u, v] as [number, number],
  }));
}

/** A port's cranes put together from their parts as the game stands them, the steel in a fitting's paint. @see seaport-renderer */
const part = (id: string) => CRANE_PARTS.find((p) => p.id === id)!;
const PAINT = { gantry: 0x2f6ea8, crane: 0xe3ac1f, hardware: 0x8f959e, trade: 0xc9562c } as const;
function turning(harbour: boolean, paint: number, heading: number): Item {
  const t = harbour ? HARBOUR : LUFFING, base = part(harbour ? "harbour-base" : "luff-portal");
  const tris = [...base.tris(), ...part(harbour ? "harbour-house" : "luff-house").tris(), ...shift(part(harbour ? "harbour-jib" : "luff-jib").tris(), [t.foot[0], 0, t.foot[1]])];
  return { tris, layerOf: craneLayerOf, tints: [paint, null], shadow: base.shadow, heading };
}
function gantry(heading: number): Item {
  const tris = [...part("sts-side-a").tris(), ...part("sts-side-b").tris(), ...part("sts-top").tris(), ...shift(part("sts-boom").tris(), STS.hinge)];
  return { tris, layerOf: craneLayerOf, tints: [PAINT.gantry, null], shadow: part("sts-side-a").shadow, heading };
}

// ─── THE PAGES ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Where the `k`th of a row stands, `gap` tiles apart across the screen; and that moved `d` tiles away from the camera (toward it if less than nought). */
const side = (k: number, gap: number): [number, number] => [(k * gap) / 2, (-k * gap) / 2];
const back = ([u, v]: [number, number], d: number): [number, number] => [u - d / 2, v - d / 2];

type Shot = { name: string; items: Item[]; long?: number; caption?: string };
const KITS = ["intern", "vibe_coder", "10x_dev"].flatMap((k) => ["t0", "t1", "t2", "landmark"].map((t) => `${k}.${t}`));
const CROPS: [CropKind, string, number][] = [["wheat", "Wheat", 0.18], ["barley", "Barley", 0.18], ["rape", "Rapeseed", 0.2], ["maize", "Maize", 0.18], ["kale", "Kale", 0.18]];

const PAGES: Record<string, Shot[]> = {
  "kind-intern": [{ name: "intern", items: [INTERN()] }],
  "kind-vibe_coder": [{ name: "vibe-coder", items: [VIBE()] }],
  "kind-10x_dev": [{ name: "10x-dev", items: [TENX()] }],
  hiring: [{ name: "hires", items: [INTERN(side(-1, 0.09)), VIBE(side(0, 0.09)), TENX(side(1, 0.09))], long: GROUP }],
  ...Object.fromEntries(KITS.map((id) => [`building-kit:${id}`, [{ name: `kit-${id.replace(".", "-").replace("_", "-")}`, items: [home(id)] }]])),
  housing: [{ name: "homes", items: [home("intern.t0", side(-0.5, 1.1), 0), home("vibe_coder.t0", side(0.5, 1.1), 2)], long: GROUP }],
  "house-growth": [{ name: "growth", items: [home("intern.t0", side(-1, 1.1), 2), home("intern.t1", side(0, 1.1), 2), home("intern.t2", side(1, 1.1), 2)], long: GROUP }],
  "ship-boat": [{ name: "boats", items: [boat("fishing", LIVERIES[0], back(side(-1, 1.2), 0.4)), boat("yacht", YACHT_HULLS[0], side(0, 1.2)), boat("tug", LIVERIES[5], back(side(1, 1.2), -0.4))], long: GROUP }],
  "ship-coaster": [{ name: "coaster", items: [boat("coaster", LIVERIES[1])], long: GROUP }],
  "ship-ship": [{ name: "ship", items: [boat("container", LIVERIES[2])], long: GROUP }],
  boats: [{ name: "fleet", long: 480, items: [
    boat("container", LIVERIES[2], back(side(0.2, 1), 1.7)), boat("coaster", LIVERIES[1], back(side(-1, 1), 0.6)),
    boat("ferry", LIVERIES[7], back(side(1.05, 1), 0.55)),
    ...(["dinghy", "fishing", "yacht", "tug"] as const).map((id, k) => boat(id, id === "yacht" ? YACHT_HULLS[0] : LIVERIES[[3, 0, 0, 5][k]], back(side(k - 1.5, 0.95), -0.5))),
  ] }],
  ferries: [{ name: "ferry", items: [boat("ferry", LIVERIES[7])] }],
  "fitting-trade": [{ name: "harbour-crane", items: [turning(true, PAINT.trade, Math.PI * 0.85)] }],
  "fitting-crane": [{ name: "cargo-crane", items: [turning(false, PAINT.crane, Math.PI * 0.85)] }],
  "fitting-hardware": [{ name: "hardware-crane", items: [turning(false, PAINT.hardware, Math.PI * 0.85)] }],
  "fitting-gantry": [{ name: "gantry", items: [gantry(Math.PI / 2)], long: GROUP }],
  arrivals: [{ name: "arrivals", long: GROUP, items: [vehicle("minibus", BUS_COLOUR, side(-1, 0.42)), vehicle("hatchback", 0xc0392b, side(0, 0.42)), vehicle("limo", 0x17181c, side(1, 0.42))] }],
  traffic: [{ name: "traffic", long: GROUP, items: [
    vehicle("doubleDecker", SHUTTLE_COLOUR, side(-1.5, 0.4)), vehicle("saloon", 0xf2f0ea, side(-0.5, 0.4)), vehicle("smallSuv", 0x2e6fb5, side(0.5, 0.4)), vehicle("police", 0xf2f0ea, side(1.5, 0.4)),
  ] }],
  commute: [{ name: "commute", long: GROUP, items: [vehicle("hatchback", 0x7c8691, back(side(0.3, 1), 0.12)), INTERN(side(-0.3, 1)), VIBE(back(side(-0.17, 1), 0.04))] }],
  "card-shuttle": [{ name: "shuttle", items: [vehicle("singleDecker", SHUTTLE_COLOUR)] }],
  vegetation: [{ name: "trees", long: GROUP, items: [tree("oak", back(side(-1.5, 0.5), -0.1)), tree("birch", side(-0.5, 0.5)), tree("pine", back(side(0.5, 0.5), -0.1)), tree("cherry", side(1.5, 0.5))] }],
  crops: CROPS.map(([kind, caption, when]) => ({ name: `crop-${kind}`, items: crop(kind, "full", when), long: 220, caption })),
  harvest: [{ name: "harvest", items: crop("wheat", "thin", 0.36), long: 260 }],
};

// ─── OUT ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const t0 = performance.now();
mkdirSync(OUT_DIR, { recursive: true });
for (const f of readdirSync(OUT_DIR)) if (/^m-.*\.webp$/.test(f)) rmSync(join(OUT_DIR, f));
const tmp = mkdtempSync(join(tmpdir(), "bake-wiki-"));
const manifest: Record<string, { file: string; caption?: string }[]> = {};
let files = 0, bytes = 0;
for (const [page, shots] of Object.entries(PAGES)) {
  manifest[page] = [];
  for (const s of shots) {
    const img = fit(s.items, s.long ?? ONE), file = `m-${s.name}.webp`, png = join(tmp, `${s.name}.png`), out = join(OUT_DIR, file);
    writeFileSync(png, encodePng(img));
    execFileSync("cwebp", ["-quiet", "-q", "82", "-alpha_q", "90", "-m", "6", "-sharp_yuv", png, "-o", out]);
    const size = statSync(out).size;
    files++; bytes += size;
    manifest[page].push(s.caption ? { file, caption: s.caption } : { file });
    console.log(`${file.padEnd(32)} ${String(img.w).padStart(4)}×${String(img.h).padEnd(4)} ${(size / 1024).toFixed(1)} KB`);
  }
}
rmSync(tmp, { recursive: true });
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
console.log(`${files} pictures, ${(bytes / 1024).toFixed(0)} KB, for ${Object.keys(manifest).length} pages in ${Math.round(performance.now() - t0)} ms`);
