/**
 * World v2 — WHY A BUILDING CANNOT GO HERE, as the player reads it: one wording for the line by the pointer and for
 * the notice when it is clicked all the same. @see validatePlacement, PlaceReadout, commitStructure
 */
import { structureDef } from "../structures/def";

const REFUSAL: Record<string, string> = {
  "off map": "Off the map",
  "no ground": "No ground here",
  "out of bounds": "Not your land",
  occupied: "Something stands here",
  "on a road": "On a road",
  "road works": "On a road being built",
  "pipe works": "On a pipe being laid",
  "over a sewer": "Over a sewer",
  "Yard gate needs a road": "Yard gate needs a road",
  "in the river": "In the river",
  "in the water": "In the water",
  "no road access": "Needs a road beside it",
  "too far from a river": "Too far from the river",
  "not on a river bank": "Needs a river bank",
  "not beside water": "Needs water beside it",
  "uneven ground": "Ground too uneven",
  "quay off the water": "Quay must be on the water",
  "too high above the water": "Too high above the water",
  "no road at the gate": "Needs a road behind it",
  "No manhole in reach": "No manhole in reach",
  "still being built": "Still being built",
  blocked: "Can't build here",
};

/** Every reason of a refusal at once, for what would have been built: `def`, for the one that has a number to give. */
export function refusalText(check: { reason?: string | null; reasons?: readonly string[] }, def?: string): string {
  const why = check.reasons?.length ? check.reasons : [check.reason ?? "blocked"];
  const near = def ? structureDef(def)?.placement?.nearRiver : undefined;
  return [...new Set(why.map((r) => (r === "too far from a river" && near ? `Must be within ${near} tiles of a river` : REFUSAL[r] ?? REFUSAL.blocked)))].join(" · ");
}
