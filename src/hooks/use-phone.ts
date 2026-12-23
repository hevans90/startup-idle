/**
 * THE PHONE: a screen this narrow or narrower gets the phone's layout — the
 * map and the company a tab each, comms one card, the build bar's views behind
 * a button, dialogs the whole screen. Read once, as the layout is chosen once.
 * @see App
 */
export const PHONE_MAX = 768;

/** Whether a window this wide is a phone's. */
export const phoneWide = (width: number): boolean => width <= PHONE_MAX;

/** The first reading, kept: every later ask is answered as the first was, whatever the window has become since. */
let chosen: boolean | null = null;
export const isPhone = (): boolean => {
  if (typeof window === "undefined") return false;
  return (chosen ??= phoneWide(window.innerWidth));
};
