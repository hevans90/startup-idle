/**
 * THE WIKI, OPEN OR NOT: the page shown, and the way back. Not saved: a load
 * never opens on it. @see WikiOverlay
 */
import { create } from "zustand";

type WikiState = {
  /** The page shown; null while it is shut. "" is its contents. */
  page: string | null;
  /** The pages before this one, for Back. */
  back: readonly string[];
  /** Opened on a page, or its contents. */
  open: (page?: string) => void;
  /** On to another page, this one kept for Back. */
  go: (page: string) => void;
  goBack: () => void;
  close: () => void;
};

export const useWikiStore = create<WikiState>()((set, get) => ({
  page: null,
  back: [],
  open: (page = "") => set({ page, back: [] }),
  go: (page) => {
    const now = get().page;
    if (now === page) return;
    set({ page, back: now === null ? [] : [...get().back, now].slice(-50) });
  },
  goBack: () => {
    const back = get().back;
    if (!back.length) return;
    set({ page: back[back.length - 1], back: back.slice(0, -1) });
  },
  close: () => set({ page: null, back: [] }),
}));

/** Opened from anywhere in the game: on its page, or its contents. */
export const openWiki = (page?: string) => useWikiStore.getState().open(page);
