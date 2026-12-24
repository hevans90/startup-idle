/**
 * ONE TAB OWNS THE SAVE. Two open on the same company each wrote over the other's: money earned in one was gone at the
 * next tick of the other, and time away was paid in both. So the game asks for the save before it loads, by a lock the
 * browser gives to one tab; a second shows that it is open elsewhere, and can take it over — the first writes all it
 * has, lets go, and becomes the one that is not playing.
 *
 * NOTHING IS WRITTEN BY A TAB THAT IS NOT THE OWNER, whatever still runs in it: from the page's first moment every write
 * to localStorage goes through `mayWrite`, and the saved maps' too — which asks the name written beside the save, so
 * that a tab asleep while it was taken from cannot wake and write. Without locks (an old browser, a page not served
 * securely) the tab opened last has it, and the other is told by that name. @see main.tsx, setSaveGate
 *
 * Imported right after the fixture's sandbox. The routes that are not the game — a fixture, the editor, the kits —
 * neither ask nor are asked. @see onFixture
 */
import { savesSettled, setSaveGate } from "../world/io/save-store";

const LOCK = "startup-idle-save", OWNER = "save-owner";
/** In the tab's own storage: it is to take the save as it loads; or has just let it go. */
const TAKE = "save-take", YIELDED = "save-yielded";
/** How long a tab that has just been closed or reloaded may take to let go, ms; and how long one is asked to. */
const CLOSING_MS = 800, ASK_MS = 3000;

const NOT_THE_GAME = ["world", "fixture", "uikit", "questkit"] as const;

/** This page, by name, this once. */
const me = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
let guarded = false, mine = false;
let store: Storage | null = null;
/** The browser's own, under the guard. */
let real: Pick<Storage, "getItem" | "setItem"> | null = null;

const here = typeof window === "undefined" ? null : window;
const flag = (key: string): boolean => {
  try { const s = here!.sessionStorage, on = s.getItem(key) === "1"; if (on) s.removeItem(key); return on; } catch { return false; }
};
/** Load the page again, having noted what for. */
const reload = (why: string) => {
  try { here!.sessionStorage.setItem(why, "1"); } catch { /* no storage: it asks as any other */ }
  here!.location.reload();
};

/** Whether this tab may write the save now. */
export function mayWrite(): boolean {
  if (!guarded) return true;
  if (!mine || !store || !real) return false;
  const owner = real.getItem.call(store, OWNER);
  // (Storage cleared under it: nobody else has it, so it is this one's still.)
  if (owner === null) { try { real.setItem.call(store, OWNER, me); } catch { /* full: as it was */ } return true; }
  return owner === me;
}

/** Every write to localStorage asked for by whoever owns the save. */
function guard(): void {
  if (guarded || typeof window === "undefined" || typeof Storage === "undefined") return;
  if (NOT_THE_GAME.some((r) => new URLSearchParams(window.location.search).has(r))) return;
  try { store = window.localStorage; } catch { return; }
  const p = Storage.prototype, { getItem, setItem, removeItem, clear } = p, theirs = store;
  real = { getItem, setItem };
  p.setItem = function (this: Storage, k: string, v: string) { if (this !== theirs || mayWrite()) setItem.call(this, k, v); };
  p.removeItem = function (this: Storage, k: string) { if (this !== theirs || mayWrite()) removeItem.call(this, k); };
  p.clear = function (this: Storage) {
    if (this !== theirs) { clear.call(this); return; }
    if (!mayWrite()) return;
    clear.call(this);
    setItem.call(this, OWNER, me);
  };
  guarded = true;
  setSaveGate(mayWrite);
}
guard();

const channel = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(LOCK));

/** The save is another tab's now: this one stops, and loads again as the one that is not playing. */
function lost(): void {
  if (!mine) return;
  mine = false;
  reload(YIELDED);
}

/** It is this tab's: its name put to it, and the others heard. */
function own(): void {
  mine = true;
  try { real?.setItem.call(store!, OWNER, me); } catch { /* full: `mayWrite` finds the last one's name, and nothing could be written anyway */ }
  here!.addEventListener("storage", (e) => { if (e.key === OWNER && e.newValue !== null && e.newValue !== me) lost(); });
  const ch = channel();
  if (ch) ch.onmessage = (e) => { if (e.data === "ask" && mine) void letGo(ch); };
}

/** Asked for the save: all that is unsaved written, as when the page is left, and then let go. */
async function letGo(ch: BroadcastChannel): Promise<void> {
  here!.dispatchEvent(new Event("pagehide"));
  await savesSettled();
  if (!mine) return;
  mine = false;
  ch.postMessage("gone");
  reload(YIELDED);
}

/** Ask for the save, as the game loads: whether this tab has it. Held until the page goes. */
export function claimSave(): Promise<boolean> {
  if (!guarded) return Promise.resolve(true);
  const take = flag(TAKE);
  if (flag(YIELDED) && !take) return Promise.resolve(false);
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) { own(); return Promise.resolve(true); }
  return new Promise((resolve) => {
    let had = false;
    const hold = () => { had = true; own(); resolve(true); return new Promise<never>(() => {}); };
    const late = new AbortController();
    if (!take) setTimeout(() => { if (!had) late.abort(); }, CLOSING_MS);
    locks.request(LOCK, take ? { steal: true } : { signal: late.signal }, hold).catch(() => { if (had) lost(); else resolve(false); });
  });
}

/** Play here: the tab that has the save is asked to write it and let go, and this one loads with it — or takes it, if that one does not answer. */
export async function playHere(): Promise<void> {
  const ch = channel();
  if (ch) {
    await new Promise<void>((done) => {
      ch.onmessage = (e) => { if (e.data === "gone") done(); };
      setTimeout(done, ASK_MS);
      ch.postMessage("ask");
    });
    ch.close();
  }
  reload(TAKE);
}
