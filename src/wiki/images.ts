/**
 * THE WIKI'S PICTURES: which page shows what.
 *  - a building, shot alone on the map as the map draws it (`baked-buildings.json`); and, where it has them, a loop
 *    of it at work (in place of the still), of it going up and of it coming down, cut out on a clear ground
 *    (`baked-loops.json`);
 *  - a founder, by their icon;
 *  - a baked picture: a model rendered by the game's rasteriser, or a scene shot of the map,
 *    listed by the bake scripts in `baked-*.json`. @see dev/bake-wiki.ts, dev/shoot-wiki.ts, dev/loop-wiki.ts
 */
import { PROJECTS } from "../game/projects";
import { AI_BUILDINGS, LEVEE, PROCESSOR_DEFS, PUMP, RACK, SEAPORT, structureDef, FARM_DEF } from "../world/structures/def";
import bakedBuildings from "./baked-buildings.json";
import bakedLoops from "./baked-loops.json";
import bakedModels from "./baked-models.json";
import bakedScenes from "./baked-scenes.json";
import { FOLDED_NAME } from "./folded";
import type { Page } from "./model";
import { buildingsOn, shortName } from "./pages/buildings";

export type Pic =
  | { founder: string; caption?: string }
  /** A baked picture in `public/wiki-art/`, by file name. */
  | { baked: string; caption?: string };

type Baked = Record<string, readonly { file: string; caption?: string }[]>;
const BAKED: Baked = { ...(bakedModels as Baked) };
for (const [id, list] of Object.entries(bakedScenes as Baked)) BAKED[id] = [...(BAKED[id] ?? []), ...list];

const SHOT: Record<string, string> = bakedBuildings;
const LOOP: Record<string, { work?: string; build?: string; raze?: string }> = bakedLoops;
/** A building's picture: at work, if it has a loop of that; else its shot (homes are tiles, their kits baked as models instead). */
const drawn = (defId: string, caption?: string): Pic[] => {
  const file = LOOP[defId]?.work ?? SHOT[defId];
  return file ? [{ baked: file, caption }] : [];
};
/** A building going up, and coming down. */
const loops = (defId: string): Pic[] => [LOOP[defId]?.build, LOOP[defId]?.raze].filter((f): f is string => !!f).map((baked) => ({ baked }));
/** A building's own page: its picture, it going up, and it coming down. */
const own = (defId: string): Pic[] => [...drawn(defId), ...loops(defId)];
/** A page for a set of the same kind: each one's picture (a home's model), named; then their loops. */
const set = (ids: string[]): Pic[] => [
  ...ids.flatMap((id) => {
    const def = structureDef(id), name = def ? shortName(def) : id;
    const pics = drawn(id, name);
    return pics.length ? pics : (BAKED[`building-${id}`] ?? []).map((b) => ({ baked: b.file, caption: name }));
  }),
  ...ids.flatMap(loops),
];

/** Pages that show buildings that are not their own. */
const SHOWS: Record<string, () => Pic[]> = {
  seaports: () => own(SEAPORT.id),
  racks: () => drawn(RACK.id),
  "flood-walls": () => drawn(LEVEE.id),
  farms: () => own(FARM_DEF.id),
  pumps: () => own(PUMP.id),
  processors: () => PROCESSOR_DEFS.flatMap((d) => drawn(d.id, d.name)),
  "ai-buildings": () => AI_BUILDINGS.flatMap((d) => drawn(d.id, d.name)),
  landmarks: () => PROJECTS.filter((p) => p.bonus).flatMap((p) => drawn(p.structure, p.name)),
};

/** Every picture a page shows, first the one it leads with. */
export function picturesOf(p: Page): Pic[] {
  const out: Pic[] = [];
  const [head, ...rest] = p.id.split("-");
  const tail = rest.join("-");
  if (head === "building") { const ids = buildingsOn(p.id); out.push(...(ids.length > 1 ? set(ids) : own(tail))); }
  if (head === "project") { const pr = PROJECTS.find((x) => x.id === tail); if (pr) out.push(...own(pr.structure)); }
  if (head === "founder") out.push({ founder: tail });
  out.push(...(SHOWS[p.id]?.() ?? []));
  for (const b of BAKED[p.id] ?? []) out.push({ baked: b.file, caption: b.caption });
  // A page merged into this one brings its baked pictures (a ship's model, a scene), captioned with its name.
  for (const id of p.also ?? []) for (const b of BAKED[id] ?? []) out.push({ baked: b.file, caption: b.caption ?? FOLDED_NAME.get(id) });
  const seen = new Set<string>();
  return out.filter((x) => { const k = "baked" in x ? x.baked : `founder:${x.founder}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Every baked picture any page asks for, for the test that each was baked. */
export const bakedFiles = (): { page: string; file: string }[] => [
  ...Object.entries(BAKED).flatMap(([page, list]) => list.map((b) => ({ page, file: b.file }))),
  // (A building's shot is filed under its building page.)
  ...Object.entries(SHOT).map(([def, file]) => ({ page: `building-${def}`, file })),
  ...Object.entries(LOOP).flatMap(([def, l]) => [l.work, l.build, l.raze].filter((f): f is string => !!f).map((file) => ({ page: `building-${def}`, file }))),
];
