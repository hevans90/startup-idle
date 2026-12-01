/**
 * THE PHONE: a screen this narrow or narrower gets the phone's layout — the
 * map and the company a tab each, comms one card, the build bar's views behind
 * a button, dialogs the whole screen. Read once, as the layout is chosen once.
 * @see App
 */
export const PHONE_MAX = 768;

export const isPhone = (): boolean => typeof window !== "undefined" && window.innerWidth <= PHONE_MAX;
