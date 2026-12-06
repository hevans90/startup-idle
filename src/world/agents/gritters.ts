/**
 * GRITTERS: while snow lies, each gritting depot keeps a yellow lorry out on a round of the roads it clears — to a
 * door within its reach and home again, then out to another. Cosmetic: what the depot clears it clears by standing
 * there. @see world/winter
 */
import type { Grid } from "../grid";
import { DEPOT, PLOUGH_REACH, winterNow } from "../winter";
import type { Place } from "./roads";
import { sendOnJob, type Town } from "./town";

/** How much snow lies before the gritters go out; seconds between looks for one to send. */
export const GRIT_AT = 0.15;
const LOOK_EVERY = 2;
export const GRITTER_COLOUR = 0xe8c228;

let since = LOOK_EVERY;

const reach = (p: Place, d: { x: number; y: number; w: number; h: number }) =>
  Math.max(Math.max(0, p.x - (d.x + d.w - 1), d.x - p.x), Math.max(0, p.y - (d.y + d.h - 1), d.y - p.y));

export function stepGritters(t: Town, g: Grid, dt: number): void {
  const doorOf = (id: number) => t.places.find((p) => p.kind === "door" && p.structure === id);
  // AT THE END OF A ROUND: home to the depot.
  for (const m of t.arrived) {
    if (m.job?.role !== "gritter") continue;
    const site = m.job.site, home = doorOf(site);
    const here = t.places.find((p) => Math.round(p.x) === Math.round(m.x) && Math.round(p.y) === Math.round(m.y));
    if (!home || !here || !g.structures.has(site)) continue;
    const back = sendOnJob(t, g, "truck", here, home, { site, role: "gritter-back" }, m);
    if (back) { back.colour = m.colour; back.x = m.x; back.y = m.y; }
  }
  if ((since += dt) < LOOK_EVERY) return;
  since = 0;
  if (winterNow().snow < GRIT_AT) return;
  const out = new Set<number>();
  for (const m of t.movers) if (m.job?.role === "gritter" || m.job?.role === "gritter-back") out.add(m.job.site);
  for (const d of g.structures.values()) {
    if (d.def !== DEPOT || d.build || out.has(d.id)) continue;
    const from = doorOf(d.id);
    if (!from) continue;
    const ends = t.places.filter((p) => p.kind === "door" && p.net === from.net && p.structure !== d.id && reach(p, d) <= PLOUGH_REACH);
    if (!ends.length) continue;
    const to = ends[Math.floor(Math.random() * ends.length)];
    const m = sendOnJob(t, g, "truck", from, to, { site: d.id, role: "gritter" });
    if (m) m.colour = GRITTER_COLOUR;
  }
}
