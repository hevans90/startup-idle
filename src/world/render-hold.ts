/**
 * THE MAP, NOT DRAWN: for as long as something stands over the whole screen and nothing of the map can be seen
 * through it, there is no use in drawing it — and on a large screen, drawing it for nobody is what makes whatever is
 * over it stutter. Whoever covers the screen holds it; the map's clock stops while anyone does, and starts again
 * when the last lets go. The game itself goes on: only the picture of it waits. @see WorldScene, WallBreach
 */
let holds = 0;
const heard = new Set<() => void>();
const tell = () => { for (const fn of heard) fn(); };

/** Hold the map's drawing. What is given back lets go of it, once. */
export function holdRender(): () => void {
  let let_go = false;
  holds++; tell();
  return () => { if (let_go) return; let_go = true; holds--; tell(); };
}
export const renderHeld = () => holds > 0;
/** Told each time it is held or let go. */
export function onRenderHold(fn: () => void): () => void { heard.add(fn); return () => { heard.delete(fn); }; }
