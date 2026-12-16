import { create } from "zustand";
import { persist } from "zustand/middleware";
import { forgetAllSaves } from "../world/io/save-store";

export const CURRENT_VERSION = "0.2.0";
const VERSION_STORAGE_KEY = "game_version";

/**
 * localStorage keys that are user PREFERENCES, not game progress — they survive
 * a version wipe (e.g. your dark/light theme shouldn't reset on an update).
 */
const PRESERVED_KEYS = [VERSION_STORAGE_KEY, "theme", "global-settings"];
/** The start screen keeps its own under this, apart from any save. @see home/breaches, home/seals */
const MENU_PREFIX = "home-";
/** Of those, what belongs to the run in hand: whether a seal was answered in it, and what was offered. */
const RUN_KEYS = ["home-seal-asked", "home-seal-offer"];

// Utility: wipe game progress but keep the version + user preferences.
export const clearAllStorageExceptVersion = () => {
  // The start screen's own (the seals, the count, its settings) are this machine's, not a save's: a new version
  // does not put the wall back. What a seal owed the run that is gone goes with the run.
  const menus: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(MENU_PREFIX) && !RUN_KEYS.includes(key)) menus.push(key);
  }
  const preserved = [...PRESERVED_KEYS, ...menus].map(
    (key) => [key, localStorage.getItem(key)] as const,
  );
  localStorage.clear();
  // The maps are not in localStorage now, and go with the rest. @see save-store
  forgetAllSaves();
  for (const [key, value] of preserved) {
    if (value != null) localStorage.setItem(key, value);
  }
};

// Compare only major.minor
export const hasMajorOrMinorChanged = (
  oldVersion: string,
  newVersion: string,
): boolean => {
  const [oldMajor, oldMinor] = oldVersion.split(".").map(Number);
  const [newMajor, newMinor] = newVersion.split(".").map(Number);
  return oldMajor !== newMajor || oldMinor !== newMinor;
};

type VersionState = {
  version: string;
  setVersion: (v: string) => void;
};

export const useVersionStore = create<VersionState>()(
  persist(
    (set) => ({
      version: CURRENT_VERSION,
      setVersion: (v) => set({ version: v }),
    }),
    {
      name: VERSION_STORAGE_KEY,
    },
  ),
);
