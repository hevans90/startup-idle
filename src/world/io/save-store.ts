/**
 * Where the saved maps are kept: IndexedDB, one record a slot.
 *
 * NOT localStorage, which the map outgrew: a thousand tiles square is twenty
 * megabytes as JSON and a browser allows about five. IndexedDB takes the
 * layers as the typed arrays they are, with no text made of them at all.
 *
 * READ ONCE, ANSWERED FROM MEMORY. The map loads in its first render and
 * cannot wait, so the page reads both slots before anything mounts
 * (`primeSaves`) and the loaders are answered from what was read and what has
 * been written since. Writes go out behind, in order.
 *
 * WITHOUT IndexedDB — a test, storage blocked, a `?fixture=` tab — nothing here
 * is live and `world-save` keeps to localStorage as it always did.
 *
 * Apart from `world-save` so that the page's entry and the version wipe can
 * reach it without the map's file format and all it imports. @see world-save
 */
import { onFixture } from "../../fixture-sandbox";

/** The slots' names: the keys here, and in localStorage before. @see SaveSlot */
export const SAVE_KEYS = { editor: "world-map", run: "world-run" } as const;

/** The least of a store that the saves need. A promise that rejects is a write that failed. */
export type SaveBackend = {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
};

/** The store writes go to, from the moment it is open. */
let backend: SaveBackend | null = null;
/** Whether the slots have been read from it: from then on memory answers. */
let live = false;
/** The last file read or written, a slot. */
const mem = new Map<string, unknown>();
/** Slots forgotten before the store was read: what it holds for them is not to come back. */
const cleared = new Set<string>();

/** A slot to be deleted, in the queue. */
const GONE = Symbol("gone");
/**
 * What is still to be written, a slot: only the LATEST, so a save that waited
 * behind another is not written after a newer one, and a slot forgotten while
 * its write is under way is deleted when that write lands.
 */
const want = new Map<string, unknown>();
let pumping: Promise<void> | null = null;

/** Whether this tab may write: the game's maps are the owner's to save. @see tab-lock */
let gate: () => boolean = () => true;
export const setSaveGate = (g: () => boolean): void => { gate = g; };

function dropOld(key: string): void {
  try { localStorage.removeItem(key); } catch { /* nothing to do and nothing to say */ }
}

/** Write what is waiting, one at a time. Never rejects: a write that fails is lost, as a full localStorage's was. */
function pump(): Promise<void> {
  if (pumping) return pumping;
  if (!backend || want.size === 0) return Promise.resolve();
  const run = async () => {
    while (backend && want.size > 0) {
      // (Another tab's save now: what waits here is not to be written over it.)
      if (!gate()) { want.clear(); break; }
      const [key, value] = want.entries().next().value as [string, unknown];
      want.delete(key);
      try {
        if (value === GONE) await backend.delete(key);
        else {
          await backend.put(key, value);
          note(HOLDS, "1");
          // The copy from before the move, if moving it had failed: it would come back over a deleted save.
          dropOld(key);
        }
      } catch { /* the map is still in memory, and the next save tries again */ }
    }
    pumping = null;
  };
  // (Runs as far as the first write at once, so a file is copied by the store when it is saved, not later.)
  return (pumping = run());
}

/** Whether saves are kept in the store, rather than in localStorage. False until the slots are read. */
export const inStore = (): boolean => live;

/** The file last read or written for a slot, if any. Only when {@link inStore}. */
export const kept = (key: string): unknown => mem.get(key);
export const hasKept = (key: string): boolean => mem.has(key);

/** Keep a file for a slot, and write it behind. Only when {@link inStore}. */
export function keep(key: string, file: unknown): void {
  mem.set(key, file);
  want.set(key, file);
  void pump();
}

/** Forget a slot, everywhere: memory, the store, and localStorage from before the move. Wins over a write under way. */
export function forget(key: string): void {
  mem.delete(key);
  if (!live) cleared.add(key);
  // (Out of reach: remembered, or the old map would be back once it can be read. What is made next is a new map, and may be saved.)
  if (unread) { note(FORGOTTEN, [...new Set([...(noted(FORGOTTEN) ?? "").split(",").filter(Boolean), key])].join(",")); if (key === SAVE_KEYS.run) unread = false; }
  dropOld(key);
  want.set(key, GONE);
  void pump();
}

/** Keep a copy of every saved map beside it, for a wipe the player did not ask for: over the last copy, if there is one to make. @see clearAllStorageExceptVersion */
export function backUpSaves(): void {
  for (const key of Object.values(SAVE_KEYS)) if (mem.has(key)) want.set(`${BACKUP}${key}`, mem.get(key));
  void pump();
}
/** A map that would not load is kept beside its slot, before the next save is written there: a build that can read it still has it. @see loadSaved */
export function setAside(key: string): void {
  if (noSave()) return;
  if (live) { want.set(`${UNREADABLE}${key}`, mem.get(key)); void pump(); return; }
  const raw = noted(key);
  if (raw !== null) note(`${UNREADABLE}${key}`, raw);
}
const UNREADABLE = "unreadable:";
/** Put before a slot's name for its copy. */
const BACKUP = "backup:";

/** Forget every saved map: a wipe of the game. @see clearAllStorageExceptVersion */
export function forgetAllSaves(): void {
  for (const key of Object.values(SAVE_KEYS)) forget(key);
}

/** When everything asked for so far has been written. For tests. */
export const savesSettled = (): Promise<void> => pump();

/** `?nosave`: a session that writes no map, so it does not move one either. @see startAutosave */
const noSave = (): boolean =>
  typeof location !== "undefined" && new URLSearchParams(location.search).has("nosave");

/** How long one try at opening the store may take. A blocked open never answers at all. */
const OPEN_MS = 4000;

/**
 * THE STORE IS KNOWN TO HOLD A MAP: noted in localStorage once it does, so a store that will not answer is told apart
 * from one with nothing in it. @see mapUnread
 */
const HOLDS = "map-in-store";
/** The maps forgotten while the store could not be reached: not to come back when it can. */
const FORGOTTEN = "map-forgotten";
const note = (key: string, value: string | null): void => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* blocked */ }
};
const noted = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };

/** With a map known to be in it, how long the store is tried for, and how often, ms. (Changed by its tests.) */
export const patience = { wait: 20_000, every: 500 };

let unread = false;
/** There is a saved map and it could not be reached: what is on the map now is not it, and is not to be saved over it. @see saveSoon */
export const mapUnread = (): boolean => unread;

let primed: Promise<void> | null = null;
let given: SaveBackend | null | undefined;

/**
 * Read both slots into memory. Awaited before anything that shows a map is
 * mounted; never rejects. @see main.tsx
 *
 * A SAVE FROM BEFORE THE MOVE is in localStorage: where the store has nothing
 * for a slot it is moved across, and taken out of localStorage only once the
 * store has it. One that will not parse is left where it is.
 */
export function primeSaves(): Promise<void> {
  return (primed ??= prime().catch(() => {}));
}

async function prime(): Promise<void> {
  // A FIXTURE TAB's storage is a copy in memory, and its map is never saved: the real store is not its to touch.
  if (onFixture()) return;
  const keys = Object.values(SAVE_KEYS);
  const read = async () => {
    const store = given !== undefined ? given : await openIndexedDb();
    if (!store) return null;
    backend = store;
    for (const key of (noted(FORGOTTEN) ?? "").split(",")) if ((keys as string[]).includes(key)) want.set(key, GONE);
    await pump();                                 // anything forgotten before now
    note(FORGOTTEN, null);
    // All read before any is moved: a store that cannot be read is left out whole, with localStorage as it was.
    return { store, found: await Promise.all(keys.map((k) => store.get(k))) };
  };
  // TRIED AGAIN, while it is known to hold a map: going on without it would put a new town where the player's was.
  const until = Date.now() + (noted(HOLDS) ? patience.wait : 0);
  let got = await read().catch(() => null);
  while (!got && Date.now() < until) {
    await new Promise((r) => setTimeout(r, patience.every));
    got = await read().catch(() => null);
  }
  if (!got) { unread = !!noted(HOLDS); return; }
  const { store, found } = got;
  const readOnly = noSave();
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (cleared.has(key)) continue;
    let file = found[i];
    if (file === undefined || file === null) {
      file = undefined;
      let old: unknown;
      try {
        const raw = localStorage.getItem(key);
        if (raw) old = JSON.parse(raw);
      } catch { /* blocked, or not JSON: left alone */ }
      if (old && typeof old === "object") {
        file = old;
        if (!readOnly) {
          try {
            await store.put(key, old);
            if (!cleared.has(key)) dropOld(key);
          } catch { /* still in localStorage, to be moved another day */ }
        }
      }
    }
    if (file !== undefined && !cleared.has(key)) mem.set(key, file);
  }
  live = true;
  if (mem.size) note(HOLDS, "1");
}

/**
 * For tests: start again with this store (null for none, as where there is no
 * IndexedDB), nothing read and nothing waiting.
 */
export function resetSaveStore(store?: SaveBackend | null): void {
  given = store;
  backend = null;
  live = false;
  primed = null;
  pumping = null;
  unread = false;
  mem.clear();
  want.clear();
  cleared.clear();
}

const DB = "startup-idle-map";
const STORE = "saves";

/** The browser's store, or null where there is none or it will not open. */
export function openIndexedDb(): Promise<SaveBackend | null> {
  return new Promise((resolve) => {
    let idb: IDBFactory | undefined;
    try { idb = globalThis.indexedDB; } catch { /* blocked */ }
    if (!idb) return resolve(null);
    const late = setTimeout(() => resolve(null), OPEN_MS);
    const done = (b: SaveBackend | null) => { clearTimeout(late); resolve(b); };
    let req: IDBOpenDBRequest;
    try { req = idb.open(DB, 1); } catch { return done(null); }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onerror = () => done(null);
    req.onblocked = () => done(null);
    req.onsuccess = () => {
      const db = req.result;
      // Another tab on a newer build wants to change the store: let it.
      db.onversionchange = () => db.close();
      const run = <T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
        new Promise<T>((ok, fail) => {
          const tx = db.transaction(STORE, mode);
          const r = ask(tx.objectStore(STORE));
          // A write is kept when its transaction completes, not when the request answers.
          tx.oncomplete = () => ok(r.result);
          tx.onerror = tx.onabort = () => fail(tx.error ?? r.error);
        });
      done({
        get: (key) => run("readonly", (s) => s.get(key)),
        put: (key, value) => run("readwrite", (s) => s.put(value, key)).then(() => {}),
        delete: (key) => run("readwrite", (s) => s.delete(key)).then(() => {}),
      });
    };
  });
}
