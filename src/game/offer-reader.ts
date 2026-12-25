/**
 * Until when an acquirer's offer looked at is on the table, ms since the
 * epoch, or null with none: read off the live event, so it is held, saved and
 * lapses with it. In a file of its own, importing nothing, so the world store
 * can register it whichever of the two is loaded first. @see offerPremiumNow
 */
let read: () => number | null = () => null;
export const setOfferReader = (r: () => number | null): void => { read = r; };
export const offerUntil = (): number | null => read();
