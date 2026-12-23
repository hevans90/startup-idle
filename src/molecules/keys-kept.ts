/**
 * A SCREEN OVER THE MAP KEEPS THE MAP'S KEYS: the build bar hears 1 to 9 at the window as "take this tool", whatever
 * is up over it. A film, a talk or a choice that fills the screen takes those keys first, so a figure pressed at it
 * does not put a tool in hand underneath. Only those: Tab, Escape, Enter and the rest go on as they did.
 * @see BuildBar, HoldLine, ItCutsIn
 */
import { useEffect } from "react";

/** Whether a key down is one the map under a screen would take as a tool: a figure, with nothing held. */
export function mapsKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean {
  return !e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9]$/.test(e.key);
}

/** While `on`, the figures pressed stop at the window, before the map's own listeners there. */
export function useKeysKept(on = true): void {
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (mapsKey(e)) e.stopPropagation(); };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [on]);
}
