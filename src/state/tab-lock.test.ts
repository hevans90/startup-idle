/**
 * TWO TABS, ONE SAVE. Each "tab" is the module loaded afresh over its own window and session storage, with one
 * localStorage, one set of locks and one channel between them.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

type Lock = typeof import("./tab-lock");
type Listener = (e: { data: unknown }) => void;

const g = globalThis as unknown as Record<string, unknown>;
const KEYS = ["window", "navigator", "Storage", "BroadcastChannel"] as const;
let was: Map<string, unknown>;

/** A Storage with a prototype to be guarded, as a browser's is. */
const storageClass = (data: Map<string, string>) => class {
  getItem(k: string) { return data.get(k) ?? null; }
  setItem(k: string, v: string) { data.set(k, String(v)); }
  removeItem(k: string) { data.delete(k); }
  clear() { data.clear(); }
};

let shared: Map<string, string>;
let holder: { lose: () => void } | null;
let waiting: (() => void)[];
let ears: { on: Listener | null }[];

/** What the browser's locks do: one holder, the others queued till they give up; `steal` takes it from whoever has it. */
const locks = {
  request: (_: string, o: { steal?: boolean; signal?: AbortSignal }, hold: () => Promise<never>) => new Promise((_ok, fail) => {
    const grant = () => { holder = { lose: () => fail(new Error("stolen")) }; void hold(); };
    if (o.steal) { holder?.lose(); grant(); return; }
    if (!holder) { grant(); return; }
    waiting.push(grant);
    o.signal?.addEventListener("abort", () => { waiting = waiting.filter((w) => w !== grant); fail(new Error("late")); });
  }),
};

let made = 0;
/** Open a tab — or load one again, with the session storage it had. */
async function tab(search = "", session = new Map<string, string>()) {
  const Store = storageClass(shared), store = new Store();
  const Session = storageClass(session);
  const win = Object.assign(new EventTarget(), { localStorage: store, sessionStorage: new Session(), location: { search, reload: () => { page.reloads++; } } });
  const page = { reloads: 0, session, store, win, lock: null as unknown as Lock };
  const mine = { window: win, navigator: { locks }, Storage: Store };
  /** Each tab's globals are its own: put back whenever it is spoken to. */
  const as = <T>(f: () => T): T => { Object.assign(g, mine); return f(); };
  as(() => {});
  page.lock = await import(`./tab-lock?tab=${made++}`) as Lock;
  return { ...page, page, as, claim: () => as(() => page.lock.claimSave()), play: () => as(() => page.lock.playHere()) };
}

beforeEach(() => {
  jest.useRealTimers();
  was = new Map(KEYS.map((k) => [k, g[k]]));
  shared = new Map([["money", "1"]]); holder = null; waiting = []; ears = [];
  g.BroadcastChannel = class {
    me = { on: null as Listener | null };
    constructor() { ears.push(this.me); }
    set onmessage(f: Listener) { this.me.on = f; }
    postMessage(data: unknown) { for (const e of [...ears]) if (e !== this.me) queueMicrotask(() => e.on?.({ data })); }
    close() { ears = ears.filter((e) => e !== this.me); }
  };
});
afterEach(() => { for (const [k, v] of was) g[k] = v; });

describe("the save, with the game open twice", () => {
  test("nothing is written before it is this tab's; then all is, and a wipe leaves it this tab's", async () => {
    const a = await tab();
    a.store.setItem("money", "2");
    expect(shared.get("money")).toBe("1");
    expect(await a.claim()).toBe(true);
    a.store.setItem("money", "2");
    expect(shared.get("money")).toBe("2");
    a.store.clear();
    a.store.setItem("money", "3");
    expect(shared.get("money")).toBe("3");
  });

  test("the second tab does not have it, and never writes", async () => {
    const a = await tab();
    expect(await a.claim()).toBe(true);
    const b = await tab();
    expect(await b.claim()).toBe(false);
    b.store.setItem("money", "99"); b.store.removeItem("money"); b.store.clear();
    expect(shared.get("money")).toBe("1");
    expect(b.lock.mayWrite()).toBe(false);
    a.store.setItem("money", "2");
    expect(shared.get("money")).toBe("2");
  });

  test("play here: the first writes what it has, lets go and loads again as the one not playing; the second loads with it", async () => {
    const a = await tab();
    await a.claim();
    a.win.addEventListener("pagehide", () => a.store.setItem("money", "last"));
    const b = await tab();
    expect(await b.claim()).toBe(false);
    // (The first tab answers over its own globals.)
    const asked = b.play();
    a.as(() => {});
    await new Promise((r) => setTimeout(r, 5));
    b.as(() => {});
    await asked;
    expect(shared.get("money")).toBe("last");
    expect([a.page.reloads, b.page.reloads]).toEqual([1, 1]);
    a.store.setItem("money", "late");
    expect(shared.get("money")).toBe("last");
  });

  test("a tab told to take it does, from one that never answered: which can write nothing more, and stops", async () => {
    const a = await tab();
    await a.claim();
    const b = await tab("", new Map([["save-take", "1"]]));
    expect(await b.claim()).toBe(true);
    a.store.setItem("money", "asleep");
    expect(shared.get("money")).toBe("1");
    b.store.setItem("money", "here");
    expect(shared.get("money")).toBe("here");
    await new Promise((r) => setTimeout(r, 5));
    expect(a.page.reloads).toBe(1);
  });

  test("the one that let it go does not ask for it as it loads again; loaded once more, it does", async () => {
    const session = new Map([["save-yielded", "1"]]);
    expect(await (await tab("", session)).claim()).toBe(false);
    expect(await (await tab("", session)).claim()).toBe(true);
  });

  test("a fixture, the editor and the kits neither ask nor are asked", async () => {
    await (await tab()).claim();
    const b = await tab("?world=1");
    expect(await b.claim()).toBe(true);
    b.store.setItem("theme", "dark");
    expect(shared.get("theme")).toBe("dark");
    expect(holder).not.toBeNull();
  });
});
