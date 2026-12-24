import { create } from "zustand";
import { persist } from "zustand/middleware";
import { backUpSaves, forgetAllSaves } from "../world/io/save-store";

export const CURRENT_VERSION = "0.2.0";
const VERSION_STORAGE_KEY = "game_version";

/**
 * localStorage keys that are user PREFERENCES, not game progress — they survive
 * a version wipe (e.g. your dark/light theme shouldn't reset on an update).
 */
// (Of the start screen's own, under `home-`, only its switch is a setting: the seals and the wall's count are
// progress, and a wipe puts them back. @see horrorOff, forgetSeals)
const PRESERVED_KEYS = [VERSION_STORAGE_KEY, "theme", "global-settings", "home-horror-off"];

/**
 * THE SAVE A NEW VERSION CANNOT OPEN, KEPT: everything that was in localStorage, as it was, with the version it is of;
 * its maps beside it in their own store. Nothing reads it back; it is there so that a version is never the end of a
 * game. Home says that it is. @see oldSave, backUpSaves
 */
const BACKUP_KEY = "save-backup";
export type SaveBackup = { version: string; at: number; items: Record<string, string> };

/** A persisted store's state as it is in localStorage, unread by the store. */
const raw = (key: string): Record<string, unknown> => {
  try { return (JSON.parse(localStorage.getItem(key) ?? "{}") as { state?: Record<string, unknown> }).state ?? {}; } catch { return {}; }
};
/** Whether what is in localStorage is a game somebody has played. */
const played = (): boolean => {
  const g = raw("generation");
  return raw("founder").selectedFounderId != null || Number(raw("prestige").exits) > 0 || Number(g.sales) > 0 || Number(g.generation) > 1;
};

/** The backup there is, by its version; null with none. */
export function backupVersion(): string | null {
  try { return (JSON.parse(localStorage.getItem(BACKUP_KEY) ?? "null") as SaveBackup | null)?.version ?? null; } catch { return null; }
}

/** All that a wipe is about to take, as text; or the backup there is already, when there is nothing to take. */
function backup(): string | null {
  const had = localStorage.getItem(BACKUP_KEY);
  if (!played()) return had;
  const items: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== null && key !== BACKUP_KEY) items[key] = localStorage.getItem(key) ?? "";
  }
  backUpSaves();
  return JSON.stringify({ version: String(raw(VERSION_STORAGE_KEY).version ?? "?"), at: Date.now(), items } satisfies SaveBackup);
}

// Utility: wipe game progress but keep the version + user preferences — and a copy of what is wiped.
export const clearAllStorageExceptVersion = () => {
  const old = backup();
  const preserved = PRESERVED_KEYS.map(
    (key) => [key, localStorage.getItem(key)] as const,
  );
  localStorage.clear();
  // The maps are not in localStorage now, and go with the rest. @see save-store
  forgetAllSaves();
  for (const [key, value] of preserved) {
    if (value != null) localStorage.setItem(key, value);
  }
  // (Last, and nothing lost to it if there is no room.)
  try { if (old !== null) localStorage.setItem(BACKUP_KEY, old); } catch { /* full: not kept */ }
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
