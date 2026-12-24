/**
 * THE SIDEBAR'S TAB, LENT TO A LESSON: a card opens the tab it is about, and the one the player was on comes back
 * after it — but only while the tab open is one a card opened. One the player has chosen since, by any press on a
 * tab, is theirs, and is what comes back from then on. Pure but for the two it is given. @see TutorialTip
 */
export type TabKeeper<T> = {
  /** A card's tab, opened for it. */
  open: (tab: T) => void;
  /** The player pressed a tab: whatever is open from here is their choice. */
  chose: () => void;
  /** The lesson is over: their tab put back, if a card's is the one open. */
  giveBack: () => void;
};

export function tabKeeper<T>(now: () => T, set: (tab: T) => void): TabKeeper<T> {
  let lent: { tab: T; was: T } | null = null;
  return {
    open: (tab) => {
      const at = now();
      if (at === tab) return;
      lent = { tab, was: lent && at === lent.tab ? lent.was : at };
      set(tab);
    },
    chose: () => { lent = null; },
    giveBack: () => { if (lent && now() === lent.tab) set(lent.was); lent = null; },
  };
}
