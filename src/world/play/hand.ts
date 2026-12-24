/**
 * World v2 — PUTTING DOWN WHAT IS IN HAND, by the right button and by Escape. A right DRAG is the camera's; let go
 * where it went down it is a right-click, and takes back one thing: the last corner of a pipe being laid, or the tool.
 * @see world-scene's picking
 */
import { useWorldStore } from "../../state/world.store";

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

/** A stroke under way called off with nothing done, the tool still in hand: whether there was one. */
export function calledOff(): boolean {
  const st = useWorldStore.getState();
  if (!st.playing || !st.stroke) return false;
  st.cancelStroke();
  return true;
}
