import { useSyncExternalStore } from "react";

/**
 * THE PHONE: a screen this narrow or narrower gets the phone's layout — the
 * map and the company a tab each, comms one card, the build bar's views behind
 * a button, dialogs the whole screen. By the window as it is now, and never by
 * the interface's scale: a larger one is held to what the desktop has room
 * for, a smaller one leaves a phone a phone. @see App, fitScale
 */
export const PHONE_MAX = 768;

/** Whether a window this wide is a phone's. */
export const phoneWide = (width: number): boolean => width <= PHONE_MAX;

/** Whether the window is a phone's, now. In a component that is up while it may change, `usePhone`. */
export const isPhone = (): boolean => typeof window !== "undefined" && phoneWide(window.innerWidth);

const onResize = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};
/** The same, drawn again when the answer changes — a window made full size, a phone turned — and at no other resize. */
export const usePhone = (): boolean => useSyncExternalStore(onResize, isPhone, () => false);
