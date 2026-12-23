/**
 * HOW OFTEN THE WALL HAS COME DOWN: counted on this machine and kept, apart from any save — it is the menu's own; a
 * sale and an Ascension keep it, and a game wiped puts the wall back. Read by the menu, which shows the next time; by the company's AI, which
 * built the wall and knows what each press costs it; and by the achievements. Nothing here needs the game loaded.
 * `?breach=N`, in development, is the Nth time and is not counted.
 * @see stageOf, AI_WARNINGS
 */
import { useSyncExternalStore } from "react";

import { STAGES, stageOf } from "./breach-art";

const BREACHES_KEY = "home-breaches";
// What is kept of it besides, for the achievements: the most it has ever been down (putting it back does not take
// that away), how often it has been put back, whether it has been put back from nothing, and how often the logo has
// been pressed with no wall left.
const MOST_KEY = "home-breaches-most", RESEALS_KEY = "home-reseals", RESEALED_ALL_KEY = "home-resealed-all", AGAINS_KEY = "home-agains";
const kept = (key: string): number => { try { return Math.max(0, Math.floor(Number(window.localStorage.getItem(key)) || 0)); } catch { return 0; } };
const keep = (key: string, n: number) => { try { window.localStorage.setItem(key, String(n)); } catch { /* no storage: nothing kept */ } };

/**
 * ALL OF IT, OFF: the settings' own switch. With it off the menu is as it was before the wall was ever touched — no
 * count shown, nothing leaking, nothing said that is not the AI's, and the logo's presses bring nothing down. What
 * has been counted is kept, and is there again when it is turned back on. @see useHorrorOff
 */
const OFF_KEY = "home-horror-off", OFF_EVENT = "home-horror";
export const horrorOff = (): boolean => { try { return window.localStorage.getItem(OFF_KEY) === "1"; } catch { return false; } };
export function setHorrorOff(off: boolean): void {
  try { if (off) window.localStorage.setItem(OFF_KEY, "1"); else window.localStorage.removeItem(OFF_KEY); window.dispatchEvent(new Event(OFF_EVENT)); } catch { /* no storage: it stays as it is */ }
}
const watchHorror = (heard: () => void) => { window.addEventListener(OFF_EVENT, heard); return () => window.removeEventListener(OFF_EVENT, heard); };
export const useHorrorOff = (): boolean => useSyncExternalStore(watchHorror, horrorOff, () => false);

const askedBreach = (): number | null => {
  try {
    if (!import.meta.env?.DEV || horrorOff()) return null;
    const asked = Number(new URLSearchParams(window.location.search).get("breach"));
    return asked >= 1 ? stageOf(asked - 1) : null;
  } catch { return null; /* no window: nothing asked */ }
};

/**
 * WHERE THE REST ARE BROKEN: the first seal is the menu's, and the logo's presses break it. The others are asked for
 * in the game, one at the end of a run — the logo does nothing for them. (Asked for by number, in development, it
 * still does.) @see SealAsk
 */
export const restInGame = (): boolean => askedBreach() == null && breachCount() >= 1 && breachCount() < STAGES;

/** The times it has come down so far. (No storage: none, every time.) */
export function breachCount(): number {
  if (horrorOff()) return 0;
  try { return Math.max(0, Math.floor(Number(window.localStorage.getItem(BREACHES_KEY)) || 0)); } catch { return 0; }
}

/** Which time the next will be, without its having happened: for what leads up to it. */
export const upcomingBreach = (): number => askedBreach() ?? stageOf(breachCount());

/** Which time this is, now that it is happening: counted. */
export function nextBreach(): number {
  const asked = askedBreach();
  if (asked != null) return asked;
  // (With all of it turned off nothing comes down: the count that is kept is not the nought read here, and is not written over.)
  if (horrorOff()) return stageOf(0);
  const before = breachCount();
  // (However it went, by an answer in the game or by the logo, a seal that is broken is no longer one held. @see sealState)
  try { window.localStorage.setItem(BREACHES_KEY, String(before + 1)); window.localStorage.removeItem("home-seal-held"); } catch { /* as above */ }
  keep(MOST_KEY, Math.max(kept(MOST_KEY), Math.min(STAGES, before + 1)));
  return stageOf(before);
}

/**
 * Whether what was behind it is out: the wall has come down every time it can. The AI, which held it, has nothing
 * more to say at the menu after that.
 */
export const wallGone = (): boolean => askedBreach() == null && breachCount() >= STAGES;

/** The wall put back, every seal: the count forgotten. Whether there was anything to forget. @see EGG_LINES.rebuilt */
export function rebuildWall(): boolean {
  // (Turned off, there is nothing here to put back: what was counted is kept as it is. @see horrorOff)
  if (horrorOff()) return false;
  const down = breachCount(), had = down > 0;
  if (had) {
    // (What it had been is not forgotten with the count.)
    keep(MOST_KEY, Math.max(kept(MOST_KEY), Math.min(STAGES, down)));
    keep(RESEALS_KEY, kept(RESEALS_KEY) + 1);
    if (down >= STAGES) keep(RESEALED_ALL_KEY, 1);
  }
  try {
    window.localStorage.removeItem(BREACHES_KEY); window.localStorage.removeItem(FOLLOWED_KEY);
    // (And what the seals kept of being held and asked for: with none broken there is nothing held, and nothing a
    // broken one left behind. @see SEAL_KEYS, aftermathNow)
    for (const key of ["home-seal-held", "home-seal-asked", "home-seal-offer", "home-seal-by", "home-seal-talk", "home-seal-after-it", "home-seal-after-floor"]) window.localStorage.removeItem(key);
  } catch { /* nothing kept, nothing to forget */ }
  return had;
}

/**
 * A GAME WIPED, the wall with it: the count and all that was kept of it — what the achievements read, the revert
 * spent, what followed into the game. Whatever the switch says: turned off, it is still the game's progress, and goes
 * with the game. (The switch itself is a setting, and stays. The seals' own keys go with these. @see forgetSeals)
 */
export function forgetWall(): void {
  try { for (const key of [BREACHES_KEY, MOST_KEY, RESEALS_KEY, RESEALED_ALL_KEY, AGAINS_KEY, FOLLOWED_KEY, REVERTED_KEY]) window.localStorage.removeItem(key); } catch { /* nothing kept, nothing to forget */ }
}

/** The last seal shut again, from the game: nine down, and one standing. Whether it was — only with all of them down. @see sealResealed */
export function resealLast(): boolean {
  if (breachCount() < STAGES) return false;
  try { window.localStorage.setItem(BREACHES_KEY, String(STAGES - 1)); } catch { return false; }
  return true;
}

/**
 * IT CAME WITH YOU: the first time the game is gone into after the last of the wall, it is in there too — once, and
 * said in the game's own messages. Whether this is that time; and if it is, that it has been. Putting the wall back
 * forgets it. @see FOLLOWED_MEMO
 */
const FOLLOWED_KEY = "home-followed";
export function followsIntoGame(): boolean {
  if (!wallGone() || kept(FOLLOWED_KEY) > 0) return false;
  keep(FOLLOWED_KEY, 1);
  return true;
}
/** What is in the game's messages, that time: headed as the AI's memos are, and not one of them. */
export const FOLLOWED_MEMO = { title: "Memo from the AI", text: "I came with you.", lines: ["This memo was not written by the AI.", "Carry on. I am counting the hours you spend in here."] } as const;
/** The seconds into the game before it is said. */
export const FOLLOWED_AFTER = 6;

/**
 * THE WAY BACK THAT IS SHOWN, once nothing holds: a revert, on the menu, and not the old code. It is paid for in
 * the holding of it, and it works once on this machine — after that there is only the other way, which is not shown.
 * @see REVERT
 */
const REVERTED_KEY = "home-reverted";
export const revertSpent = (): boolean => kept(REVERTED_KEY) > 0;
/** Everything put back, by the revert: whether it was (it is not, twice). */
export function revertWall(): boolean {
  if (revertSpent() || !wallGone()) return false;
  keep(REVERTED_KEY, 1);
  return rebuildWall();
}

/** The logo pressed through with no wall left to bring down: counted. @see WallAfter */
export const noteAgain = (): void => keep(AGAINS_KEY, kept(AGAINS_KEY) + 1);

/** All that is kept of the wall, for the achievements. @see wallContext */
export const wallRecord = (): { most: number; reseals: number; resealedAll: boolean; agains: number } => ({
  most: Math.max(kept(MOST_KEY), Math.min(STAGES, breachCount())), reseals: kept(RESEALS_KEY), resealedAll: kept(RESEALED_ALL_KEY) > 0, agains: kept(AGAINS_KEY),
});
