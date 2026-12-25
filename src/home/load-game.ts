/**
 * THE GAME, FETCHED APART FROM HOME: it is five hundred files to home's few dozen, and home was not drawn until every
 * one had come. Asked for once — as soon as home is up, so it is most often there by the time anything is pressed —
 * and waited for by whatever enters it. @see Home, main.tsx
 */
let game: Promise<typeof import("../App")> | null = null;
export const loadGame = () => (game ??= import("../App").catch((e) => {
  // (The connection dropped: asked for again the next time, and not this answer for ever.)
  game = null;
  throw e;
}));
