/**
 * AN EARTHQUAKE: rare, and only once the HQ stands. Tremors, then a few
 * seconds of shaking, and the buildings nearest the HQ damaged — the repair
 * crew's, one at a time. Brace them (paid: none damaged), strap down the
 * racks (every vibe coder off work till it is over: the AI's buildings
 * spared), or carry on. @see QUAKE_DAMAGED
 */
import type { Grid, Structure } from "../../grid";
import { RACK, isAiBuilding } from "../../structures/def";
import { CREW_SHARE, type EventDef, type TownView } from "../events";

export const QUAKE_WARN_MS = 45_000;
export const QUAKE_MS = 8_000;
/** How many of the buildings nearest the HQ it damages, carried on. */
export const QUAKE_DAMAGED = 4;
/** Seconds of income bracing costs. */
export const BRACE_SECONDS = 260;
/** Never damaged by it: the HQ, and what came after it. */
const STANDS = ["hq", "boardroom", "ipo"];
/** What strapping down holds: the racks, as it says, and the AI's own buildings. */
const ofTheAi = (s: Structure) => s.def === RACK.id || isAiBuilding(s.def);
/** WHAT IT HITS: the buildings nearest the HQ — with the racks strapped down, the nearest that are not the AI's. */
export function quakeHits(g: Pick<Grid, "structures">, at: { x: number; y: number }, strapped: boolean): Structure[] {
  const far = (s: Structure) => Math.abs(s.x - at.x) + Math.abs(s.y - at.y);
  return [...g.structures.values()]
    .filter((s) => !s.build && !STANDS.includes(s.def) && !(strapped && ofTheAi(s)))
    .sort((a, b) => far(a) - far(b) || a.id - b.id).slice(0, QUAKE_DAMAGED);
}
/** Buildings in words: "Office, Intern lot ×3". */
const named = (list: readonly Structure[], name: (s: Structure) => string) => {
  const n = new Map<string, number>();
  for (const s of list) n.set(name(s), (n.get(name(s)) ?? 0) + 1);
  return [...n].map(([what, k]) => (k > 1 ? `${what} ×${k}` : what)).join(", ");
};
/** The same, for the card and the map's rings, each building called what `name` calls it. @see TownView.quake */
export function quakeView(g: Pick<Grid, "structures">, at: { x: number; y: number }, name: (s: Structure) => string): NonNullable<TownView["quake"]> {
  const hits = quakeHits(g, at, false);
  return { hits: named(hits, name), strapped: named(quakeHits(g, at, true), name), ai: hits.some(ofTheAi), marks: hits.map((s) => ({ x: s.x, y: s.y })) };
}

/** Rare: a fraction of the others' chance. */
export const QUAKE_WEIGHT = 0.35;

export const EARTHQUAKE: EventDef = {
  kind: "earthquake",
  where: (v) => v.hq,
  weight: () => QUAKE_WEIGHT,
  warnMs: QUAKE_WARN_MS,
  activeMs: QUAKE_MS,
  warning: { title: "Tremors", text: () => `The ground is shaking near the HQ. The ${QUAKE_DAMAGED} buildings nearest it will take the worst.` },
  active: { title: "Earthquake", text: "The ground is shaking." },
  choices: [
    { id: "brace", label: "Brace the buildings", price: (v) => v.income * BRACE_SECONDS, note: () => "none damaged", before: true },
    {
      id: "strap", label: "Strap down the racks", crew: { who: "vibe_coder", share: CREW_SHARE.strap, during: "both" }, note: (v) => `the racks and the AI's buildings spared${v.quake?.strapped ? ` · damaged instead: ${v.quake.strapped}` : ""}`, before: true,
      // (With none of the AI's among those it would hit, every vibe coder would be off work for nothing.)
      unavailable: (v) => (!v.datacentre ? "No racks to strap down" : v.quake && !v.quake.ai ? "None of the racks in danger" : undefined),
    },
    { id: "carry-on", label: "Carry on", note: (v) => (v.quake?.hits ? `damaged: ${v.quake.hits}` : `the ${QUAKE_DAMAGED} nearest damaged`), before: true },
  ],
  marks: (v) => v.quake?.marks,
  default: "strap",
  orElse: ["brace", "carry-on"],
  ai: () => "brace",
  outcome: (e) => ({ text: e.chosen === "brace" ? "It held." : `It is over. The crew will see to what it damaged.` }),
};
