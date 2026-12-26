/**
 * World v2 — PUTTING DOWN WHAT IS IN HAND, by the right button and by Escape. A right DRAG is the camera's; let go
 * where it went down it is a right-click, and takes back one thing: the last corner of a pipe being laid, or the tool.
 * @see world-scene's picking
 */
import { useWorldStore } from "../../state/world.store";
import type { Stroke } from "../edit/tools";

/** A right-click on the map, in the game: whether it did anything. */
export function rightClick(): boolean {
  const st = useWorldStore.getState();
  if (!st.playing) return false;
  if (st.stroke?.pins) { st.unpinStroke(); return true; }
  if (st.tool === "inspect") return false;
  st.setTool("inspect");
  st.setBrush("point");
  return true;
}

/** What was looked at put away: its card, its label pinned up, and what is lit for it. @see LookedCard */
export const closeLooked = () => useWorldStore.setState({ lookedAt: null });

/** A stroke under way called off with nothing done, the tool still in hand — of a pipe laid by clicks, its last corner only, as a right-click takes: whether there was one. */
export function calledOff(): boolean {
  const st = useWorldStore.getState();
  if (!st.playing || !st.stroke) return false;
  if (st.stroke.pins) { st.unpinStroke(); return true; }
  st.cancelStroke();
  return true;
}

/** How long a warning that a run is about to be dropped stands, ms. */
const WARNED_MS = 4000;
let warned: { at: number; pins: Stroke["pins"] } | null = null;
/** WHETHER THE TOOL MAY BE CHANGED: a pipe with corners pinned is not dropped at the first press, which says so. */
export function mayDropRun(): boolean {
  const st = useWorldStore.getState(), now = Date.now(), pins = st.stroke?.pins, told = warned;
  warned = null;
  if (!st.playing || !pins || pins.length < 2 || (told?.pins === pins && now - told.at < WARNED_MS)) return true;
  warned = { at: now, pins };
  useWorldStore.setState({ notice: { text: "Press again to drop the pipe in hand", at: now } });
  return false;
}
