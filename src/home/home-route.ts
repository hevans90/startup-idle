/**
 * HOME, AND WHERE IT LEADS: the screen a fresh open lands on — the game there is, a new one, or the creative map —
 * shown before the game is mounted, so no time away is credited and no clock runs while the player chooses.
 *
 * A RELOAD IS NOT A FRESH OPEN: once through home, the tab remembers (sessionStorage), and a reload — a new build,
 * the dev server's — goes back to the game. "Main menu" in the settings forgets, and comes back here: in place,
 * the game kept loaded and paused behind it, so neither way waits on a load.
 * @see HomeScreen, main.tsx
 */
import type Decimal from "break_infinity.js";

import { founderOf } from "../game/founders.catalog";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { useMoneyStore } from "../state/money.store";
import { usePrestigeStore } from "../state/prestige.store";
import { backupVersion, CURRENT_VERSION, hasMajorOrMinorChanged, useVersionStore } from "../state/version.store";

const PASSED = "home-passed";

/** The routes that are their own page, or a session of their own: none of them opens on home. */
const OWN_ROUTES = ["world", "fixture", "uikit", "questkit"] as const;

/**
 * Whether this load opens on home: not on a route of its own, not when asked straight into the game (`?play`), and
 * not on a reload of a tab already through it.
 */
export function opensOnHome(search: string, passed: boolean): boolean {
  const q = new URLSearchParams(search);
  if (q.has("play") || OWN_ROUTES.some((r) => q.has(r))) return false;
  return !passed;
}

/** Whether this tab has been through home. (No storage: it has not, and home is shown.) */
export function homePassed(): boolean {
  try { return sessionStorage.getItem(PASSED) === "1"; } catch { return false; }
}

export function passHome(): void {
  try { sessionStorage.setItem(PASSED, "1"); } catch { /* no storage: home again on a reload */ }
}

/** The address without its query: where home is. The built app's is a file, the site's a path. */
const base = () => window.location.pathname;

/** Whoever can show home where the page stands, with no load: the game's own wrapper. @see Home */
let inPlace: (() => void) | null = null;

/** Say how home is shown without leaving the page; returns the way to take that back. */
export function onHomeAsked(show: () => void): () => void {
  inPlace = show;
  return () => { if (inPlace === show) inPlace = null; };
}

/**
 * Back to home. From the game, at once and in place: the game stays loaded behind it, paused, so going back in is
 * as quick. From anywhere else — the editor, a fixture — a load of the page. @see onHomeAsked
 */
export function goHome(): void {
  try { sessionStorage.removeItem(PASSED); } catch { /* as above */ }
  if (inPlace) { inPlace(); return; }
  window.location.assign(base());
}

/** The creative map: the editor's route, its own page and its own saved map. @see WorldEditor */
export function goCreative(): void {
  window.location.assign(`${base()}?world=1`);
}

/** The game there is to continue, as home shows it. */
export type SavedGame = {
  /** The company's founder; null between companies, at founding. */
  founder: string | null;
  money: Decimal;
  generation: number;
  /** Companies sold, this generation and before. */
  exits: number;
};

/**
 * THE GAME THERE IS, or null: a company founded, or anything kept from one sold. A save from another version is
 * none — the game wipes it as it opens. Dev's own Equity and Weights are not progress, so neither is read.
 * @see useCompareVersion, dev-bank
 */
export function savedGame(): SavedGame | null {
  return hasMajorOrMinorChanged(useVersionStore.getState().version, CURRENT_VERSION) ? null : inSave();
}

/**
 * THE VERSION OF A SAVE THIS ONE CANNOT OPEN, or null: one found as the page loads, before the game has put it aside,
 * or one put aside earlier. @see clearAllStorageExceptVersion
 */
export function oldSave(): string | null {
  const { version } = useVersionStore.getState();
  if (hasMajorOrMinorChanged(version, CURRENT_VERSION) && inSave()) return version;
  return backupVersion();
}

/** What the stores hold, whatever version it is of. */
function inSave(): SavedGame | null {
  const founderId = useFounderStore.getState().selectedFounderId;
  const { generation, sales, past } = useGenerationStore.getState();
  const exits = Math.max(usePrestigeStore.getState().exits, sales);
  if (founderId == null && exits < 1 && generation <= 1 && past.length === 0) return null;
  return {
    founder: founderId == null ? null : founderOf(founderId)?.name ?? null,
    money: useMoneyStore.getState().money,
    generation,
    exits,
  };
}
