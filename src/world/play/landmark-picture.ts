/**
 * A BUILDING'S PICTURE, for its card: the building photographed finished and alone on the map, as the map draws it,
 * by `bun run shoot:wiki buildings` — the same picture the wiki shows. Null for one never photographed (homes are
 * tiles, and have their own block). @see dev/shoot-wiki.ts, buildShowcase, LandmarksPanel, BuildingThumb
 */
import shots from "../../wiki/baked-buildings.json";

const SHOTS: Record<string, string> = shots;

/** A structure's picture as an image URL, or null if it has none. */
export function landmarkPicture(defId: string): string | null {
  const file = SHOTS[defId];
  return file ? `${import.meta.env.BASE_URL}wiki-art/${file}` : null;
}

/** The same, for a component. */
export const useLandmarkPicture = (defId: string): string | null => landmarkPicture(defId);
