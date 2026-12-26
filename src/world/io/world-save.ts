/**
 * The map, kept across reloads.
 *
 * WHY NOT `persist` MIDDLEWARE, which every other store here uses. Zustand's
 * `partialize` runs on every `set()`, and the world store sets on every brush
 * stroke — so the map would be serialised, base64'd and written to localStorage
 * once per painted cell. A 64² map is tens of kilobytes; a drag is hundreds of
 * writes. The other stores hold a handful of numbers and do not have this
 * problem.
 *
 * So saving is EXPLICIT and debounced, on the same triggers the session store
 * already uses for presence — an interval and page-hide (`App.tsx`). @see touch
 *
 * THE FORMAT IS THE ONE THAT ALREADY EXISTS. `serializeWorld` is versioned,
 * round-trips through tests, and is what the editor's save button writes. A
 * second format for autosave would be a second thing to migrate.
 *
 * KEPT IN IndexedDB, once the page has read it (`primeSaves`): its layers as
 * typed arrays, the last file a slot held in memory to load from. Where there
 * is no such store it is JSON in localStorage, as it was. @see save-store
 */
import {
  WorldFileError, deserializeWorld, serializeWorld, serializeWorldBinary, toJSON,
  type LayerArray, type WorldFile,
} from "./serialize";
import { SAVE_KEYS, forget, hasKept, inStore, keep, kept, mapUnread, setAside } from "./save-store";
import type { Grid } from "../grid";
import type { Fleet } from "../boats/fleet";
import type { WaterField } from "../water/field";

/**
 * Where the autosave lives. Distinct from the game's own persisted stores.
 *
 * TWO SLOTS, because there are two maps. The EDITOR's (`?world=1`) is
 * somebody's authored map, kept until they throw it away. The RUN's is the
 * company's, made new for every company and thrown away when it is sold. Kept
 * apart so that ending a run can never take the editor's map with it — the
 * game's first exit would otherwise have deleted a map built by hand.
 * @see setSaveSlot, retireRunSave
 */
const SLOTS = SAVE_KEYS;
export type SaveSlot = keyof typeof SLOTS;
let KEY: string = SLOTS.editor;

/** Which map this page saves to and loads from. Set before anything loads. */
export function setSaveSlot(slot: SaveSlot): void {
  KEY = SLOTS[slot];
}

/** Whether the map up is a company's own, rather than the editor's. */
export const onRunMap = () => KEY === SLOTS.run;

/**
 * Saving held off, while a map is in memory that must not be written: the
 * one a sold company left behind, between its exit and the next company's
 * map. Its last flush on unmount, and any save still queued, would otherwise
 * write it straight back over the slot that was just cleared. @see retireRunSave
 */
let suspended = false;
export function suspendSaving(on: boolean): void {
  suspended = on;
  if (on) { if (timer !== null) { clearTimeout(timer); timer = null; } pending = null; since = null; }
}

/**
 * How long after the last edit the map is written.
 *
 * Long enough that a drag is one write rather than a hundred; short enough that
 * a tab closed straight after an edit still keeps it — and page-hide flushes
 * anyway, which is the case that actually matters. @see saveNow
 */
const DEBOUNCE_MS = 1000;
/** And the longest a change waits, while others keep coming: a busy town may never be still for a second. */
const LONGEST_MS = 10_000;
/** When the oldest change not yet written was made. */
let since: number | null = null;

let timer: ReturnType<typeof setTimeout> | null = null;
/** A file to save: for JSON, or with its layers as arrays for the store. */
type AnyFile = WorldFile | WorldFile<LayerArray>;
let pending: (() => AnyFile) | null = null;

/**
 * A file as it is kept: its layers are its own already, and the rest — the
 * structures, the jobs — is copied here, being the map's live records. The
 * store copies a file when it writes it, and that can be after a write still
 * under way; the copy in memory is loaded from later still.
 */
function held(file: AnyFile): AnyFile {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(file)) {
    out[k] = v !== null && typeof v === "object" && !ArrayBuffer.isView(v) ? JSON.parse(JSON.stringify(v)) : v;
  }
  return out as AnyFile;
}

/** Write immediately, cancelling any debounce. Safe to call when nothing waits. */
export function saveNow(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  const make = pending;
  pending = null;
  since = null;
  if (!make || suspended) return;
  try {
    const file = make();
    if (inStore()) keep(KEY, held(file));
    else localStorage.setItem(KEY, toJSON(file as WorldFile));
  } catch {
    // A full or blocked localStorage must not take the editor down with it.
    // The map is still in memory and the manual save button still works.
  }
}

/**
 * Note that the map changed; write it a moment later.
 *
 * Takes a THUNK rather than a `WorldFile` so an edit costs nothing but storing
 * a closure — the serialisation happens once, when the debounce fires, however
 * many edits arrived in between.
 */
export function saveSoon(make: () => AnyFile): void {
  // (A saved map out of reach is not written over. @see mapUnread)
  if (suspended || mapUnread()) return;
  pending = make;
  if (timer !== null) clearTimeout(timer);
  since ??= Date.now();
  timer = setTimeout(saveNow, Math.max(0, Math.min(DEBOUNCE_MS, since + LONGEST_MS - Date.now())));
}

/** The whole of what a caller needs to hand over. @see serializeWorld */
export type SaveInput = {
  grid: Grid;
  palette: { terrain: readonly (string | null)[]; paved: readonly (string | null)[] };
  water?: WaterField;
  fleet?: Fleet;
  /** Called as the file is made: puts down on the map what is only in hand, and returns what takes it up again. */
  whole?: () => () => void;
};

/** Queue a save of this world. @see saveSoon */
export const scheduleSave = (get: () => SaveInput): void =>
  saveSoon(() => {
    const { grid, palette, water, fleet, whole } = get(), again = whole?.();
    // The store takes the layers as they are; localStorage needs text. @see serializeWorldBinary
    try { return inStore() ? serializeWorldBinary(grid, palette, water, fleet) : serializeWorld(grid, palette, water, fleet); } finally { again?.(); }
  });

/**
 * The saved map, or null if there is none or it cannot be read.
 *
 * NEVER THROWS. A map that will not parse — a half-written entry, a file from a
 * future version — must start a new world rather than a blank screen, and the
 * loader already refuses an unknown version by throwing `WorldFileError`.
 */
export function loadSaved(): ReturnType<typeof deserializeWorld> | null {
  unreadable = false;
  let raw: string | null = null;
  if (!inStore()) {
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      return null;                              // storage blocked entirely
    }
    if (!raw) return null;
  } else if (!hasKept(KEY)) return null;
  try {
    return deserializeWorld(raw === null ? kept(KEY) : JSON.parse(raw));
  } catch (e) {
    setAside(KEY);
    unreadable = true;
    console.warn(
      "WORLD: the saved map could not be read, and a copy of it has been kept —",
      e instanceof WorldFileError ? e.message : e,
    );
    return null;
  }
}

let unreadable = false;
/** Whether the last {@link loadSaved} found a map and could not read it. */
export const savedUnreadable = (): boolean => unreadable;

/** Whether a map has been saved at all. Cheap: no parse. */
export function hasSaved(): boolean {
  if (inStore()) return hasKept(KEY);
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Forget the saved map. Used by a deliberate reset, not by a failed load. */
export function clearSaved(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  pending = null;
  forget(KEY);
}

/**
 * THE COMPANY WAS SOLD, and its map goes with it.
 *
 * Forgets the run's saved map and, if this page is saving to it, holds saving
 * off until the next map is loaded — so the sold company's map, still in
 * memory and flushed by the world's unmount, is not written straight back.
 * The next company's map is made when the world next mounts and finds no save:
 * generated fresh from the day it was incorporated. The editor's map is never
 * touched, whichever slot this page is on. @see resetRunStores, useFoundWorld
 */
export function retireRunSave(): void {
  if (KEY === SLOTS.run) suspendSaving(true);
  forget(SLOTS.run);
}
