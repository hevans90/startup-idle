/**
 * World v2 — R&D LABS: innovation on the map, the way housing put beds there.
 * Each lab standing adds a share to every kind's innovation, twice as much
 * near the campus or the Data Centre, where the 10x devs are. @see labBonus
 */
import type { Grid, Structure } from "../grid";

/** What a lab adds to innovation, and twice that within LAB_REACH tiles of the campus or Data Centre. */
export const LAB_SHARE = 0.1;
export const LAB_REACH = 10;
export const HUBS = new Set(["campus", "agency", "datacentre"]);

/** Tiles between two footprints, edge to edge. */
const gap = (a: Structure, b: Structure) =>
  Math.max(
    Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1)),
    Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1)),
  );

/** The hub a lab stands near, the nearest of them; null with none in reach. */
export function hubNear(g: Grid, lab: Structure): Structure | null {
  let best: Structure | null = null, least = LAB_REACH;
  for (const h of g.structures.values()) {
    if (!HUBS.has(h.def) || h.build) continue;
    const d = gap(lab, h);
    if (d < least || (d === least && !best)) { best = h; least = d; }
  }
  return best;
}

/** Whether a lab stands near a hub. */
export const nearHub = (g: Grid, lab: Structure) => hubNear(g, lab) !== null;

/** The labs standing, and what they multiply innovation by; and with them those going up, for the next one's price. */
export function labReading(g: Grid): { count: number; mult: number; ordered: number } {
  let count = 0, share = 0, ordered = 0;
  for (const s of g.structures.values()) {
    if (s.def !== "lab") continue;
    ordered++;
    if (s.build) continue;
    count++;
    share += nearHub(g, s) ? 2 * LAB_SHARE : LAB_SHARE;
  }
  return { count, mult: 1 + share, ordered };
}
