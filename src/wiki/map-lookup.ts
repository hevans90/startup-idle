/**
 * WHAT IS ON THE MAP UNDER THE POINTER, in the wiki: the building drawn
 * there (as the label hover finds it), else what stands on the tile, else
 * the map itself. @see WikiRoot (Alt-click, F1)
 */
import { useWorldStore } from "../state/world.store";
import { structureOf } from "../world/grid";
import { projectForStructure } from "../game/projects";
import { pageForElement, pageForHandle } from "./registry";

export function mapPageAt(_x: number, _y: number): string | undefined {
  const st = useWorldStore.getState();
  if (!st.playing) return undefined;
  const id = st.hoverBuilding ?? st.hoverOpen;
  const s = id != null ? st.grid.structures.get(id) : st.hover ? structureOf(st.grid, st.hover.x, st.hover.y) : null;
  if (!s) return pageForHandle("map");
  // A landmark: the landmark's page, not its building's.
  const p = projectForStructure(s.def);
  return (p && pageForHandle(`project-${p.id}`)) || pageForHandle(`building-${s.def}`) || pageForHandle(s.def) || pageForHandle("map");
}

/** The page for what is at a point on the screen: on the map, what is on that tile; else the nearest handle. */
export function pageAtPoint(x: number, y: number, el: Element | null): string | undefined {
  if (el?.closest("[data-wiki-screen]")) return undefined;
  if (el instanceof HTMLCanvasElement && el.closest('[data-hint="map"]')) return mapPageAt(x, y) ?? pageForElement(el);
  return pageForElement(el);
}

