/**
 * THE INTERFACE'S SCALE, the player's: everything laid out in `rem` — which is everything but hairlines — drawn that
 * much larger or smaller, by the root's font size. Not by `zoom`: a point on the page is the same point to the
 * pointer, to a popover and to the map, whose canvas is left as it is, and sharp.
 *
 * WHAT IT CHANGES, BESIDES: at 150% a window has room for two thirds as much, so it is laid out as one that wide —
 * the breakpoints (`sm:` … `4xl:`, `short:`) go by the window in the scale's own measure, written on the root as
 * `data-bp`. (But a phone's window is a phone's at any scale.) @see index.css @custom-variant, usePhone
 *
 * AND NEVER MORE THAN FITS: a scale is held to what leaves the window room for the game, so none can put the
 * settings out of reach. What was chosen is kept, and is back in a window it fits. @see fitScale
 */
import { useSyncExternalStore } from "react";

import { useGlobalSettingsStore } from "../state/global-settings.store";

/** The slider's ends and its step. */
export const SCALE = { least: 0.75, most: 2, step: 0.05 } as const;

/** The least room the desktop's layout is given, and the phone's, in the scale's own pixels. */
const ROOM = { wide: 960, high: 540, phone: 320 };
/** A window this narrow or narrower is a phone's. @see use-phone PHONE_MAX */
const PHONE = 768;

const STEPS = Math.round(1 / SCALE.step);
/** The largest scale a window has room for, on the slider's steps; the size it was made at always is one. */
export function fitScale(w: number, h: number): number {
  const fits = w <= PHONE ? w / ROOM.phone : Math.min(w / ROOM.wide, h / ROOM.high);
  return Math.max(1, Math.min(SCALE.most, Math.floor(fits * STEPS + 1e-6) / STEPS));
}

/** The scale used: what was chosen, as far as the window has room. (Anything else in the save is as made.) */
export function scaleIn(chosen: unknown, w: number, h: number): number {
  const want = typeof chosen === "number" && Number.isFinite(chosen) ? chosen : 1;
  return Math.max(SCALE.least, Math.min(fitScale(w, h), want));
}

/** Tailwind's breakpoints and the game's own two, in rem. @see index.css */
const BREAKPOINTS: readonly [name: string, rem: number][] = [["sm", 40], ["md", 48], ["lg", 64], ["xl", 80], ["2xl", 96], ["3xl", 120], ["4xl", 156]];
/** A window no higher than this, in rem, is short. */
const SHORT = 52;

/** The breakpoints a window this large has reached, its sides in rem. */
export function breakpointsAt(w: number, h: number): string {
  return [...BREAKPOINTS.filter(([, at]) => w >= at).map(([name]) => name), ...(h <= SHORT ? ["short"] : [])].join(" ");
}

let now = 1;
/** The scale in use: for what is measured in pixels and must go with it. */
export const uiScale = (): number => now;

/** Pixels, as the interface was drawn at 100%, in rem: for a size given in a style. */
export const rem = (px: number): string => `${px / 16}rem`;

const changed = (f: () => void) => {
  window.addEventListener("resize", f);
  return () => window.removeEventListener("resize", f);
};
/** The same as `uiScale`, drawn again when it changes. */
export const useUiScale = (): number => useSyncExternalStore(changed, uiScale, () => 1);
/** The largest the window has room for, now. */
export const useFitScale = (): number => useSyncExternalStore(changed, () => fitScale(window.innerWidth, window.innerHeight), () => SCALE.most);

/** Keep the root to the setting and the window. Before anything is drawn. Returns how to stop. */
export function installScale(): () => void {
  const root = document.documentElement;
  const apply = () => {
    const was = now, w = window.innerWidth, h = window.innerHeight;
    now = scaleIn(useGlobalSettingsStore.getState().uiScale, w, h);
    // (A share of the browser's own size, which a player may have set larger.)
    root.style.fontSize = now === 1 ? "" : `${now * 100}%`;
    const px = parseFloat(getComputedStyle(root).fontSize) || 16 * now;
    // (Drawn smaller, a phone does not come to have the room of a desktop: its layout is still the phone's.)
    root.dataset.bp = breakpointsAt(w <= PHONE ? Math.min(w / px, w / 16) : w / px, h / px);
    return now !== was;
  };
  apply();
  // (First of the page's listeners, so that whatever measures on a resize measures at the new scale.)
  window.addEventListener("resize", apply);
  // TO WHAT MEASURES IN PIXELS, a new scale is a new window: home, the dock, a popover.
  const stop = useGlobalSettingsStore.subscribe((s, was) => { if (s.uiScale !== was.uiScale && apply()) window.dispatchEvent(new Event("resize")); });
  return () => { stop(); window.removeEventListener("resize", apply); root.style.fontSize = ""; delete root.dataset.bp; now = 1; };
}
