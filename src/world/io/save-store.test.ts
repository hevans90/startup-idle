/**
 * The map kept in IndexedDB: read once, answered from memory, written behind.
 *
 * A fake store stands in for the browser's, with writes that land when the
 * test says — the order they land in is the whole of what can go wrong.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";

import {
  forgetAllSaves, inStore, mapUnread, patience, primeSaves, resetSaveStore, savesSettled, type SaveBackend,
} from "./save-store";
import {
  clearSaved, hasSaved, loadSaved, retireRunSave, saveNow, saveSoon, scheduleSave, setSaveSlot, suspendSaving,
} from "./world-save";
import { deserializeWorld, serializeWorld, serializeWorldBinary, toJSON, type WorldFile } from "./serialize";
import { createGrid, fillTerrain, idx, setHeight, type Grid } from "../grid";
import { createWaterField, pourAt } from "../water/field";

const PALETTE = { terrain: [null, "grass.png"], paved: [null] } as const;

function world(height = 6) {
  const grid = createGrid(8, 8);
  fillTerrain(grid, 1);
  setHeight(grid, 2, 2, height);
  grid.paved[idx(grid, 3, 3)] = 1;
  const field = createWaterField(grid);
  pourAt(field, 1, 1, 4, 1);
  return { grid, field };
}
const fileOf = (height: number) => { const w = world(height); return serializeWorld(w.grid, PALETTE, w.field); };
const heightIn = (file: unknown) => { const g = deserializeWorld(file).grid; return g.height[idx(g, 2, 2)]; };

/** A store whose writes can be held back and let go one at a time, or made to fail. */
function fakeStore(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(initial));
  const log: string[] = [];
  let held: (() => void)[] | null = null;
  let failing = false;
  let busy = 0, overlapped = false;
  const op = (name: string, apply: () => void) => {
    log.push(name);
    if (++busy > 1) overlapped = true;
    return new Promise<void>((ok, fail) => {
      const land = () => { busy--; if (failing) fail(new Error("no")); else { apply(); ok(); } };
      if (held) held.push(land); else land();
    });
  };
  const store: SaveBackend = {
    get: async (k) => data.get(k),
    // (Copied when asked, as the real one does.)
    put: (k, v) => { const copy = structuredClone(v); return op(`put ${k}`, () => data.set(k, copy)); },
    delete: (k) => op(`delete ${k}`, () => { data.delete(k); }),
  };
  return {
    store, data, log,
    hold: () => { held = []; },
    /** Let the oldest held write land. */
    land: async () => { held!.shift()!(); await tick(); },
    release: async () => { const h = held ?? []; held = null; for (const f of h) f(); await tick(); },
    fail: (on: boolean) => { failing = on; },
    overlapped: () => overlapped,
  };
}
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

const put = (make: () => WorldFile) => { saveSoon(make); saveNow(); };

beforeEach(() => { localStorage.clear(); setSaveSlot("run"); suspendSaving(false); });
afterEach(() => { clearSaved(); resetSaveStore(); setSaveSlot("editor"); suspendSaving(false); });

describe("a layer is read either way it was written", () => {
  test("typed arrays come back as the same map as base64", () => {
    const w = world();
    w.grid.main[idx(w.grid, 5, 5)] = 4;
    const a = deserializeWorld(JSON.parse(toJSON(serializeWorld(w.grid, PALETTE, w.field)))).grid;
    const b = deserializeWorld(structuredClone(serializeWorldBinary(w.grid, PALETTE, w.field))).grid;
    for (const k of ["terrain", "height", "paved", "fluid", "pool", "deckPool", "ramp", "source", "inflow", "deck", "deckZ", "main", "mainEnd"] as const) {
      expect([...(b[k] as Grid["terrain"])]).toEqual([...(a[k] as Grid["terrain"])]);
    }
    expect([...b.veg.cover]).toEqual([...a.veg.cover]);
    expect(b.pool[idx(b, 1, 1)]).toBeGreaterThan(0);
  });

  test("the arrays are the file's own, not the map's", () => {
    const w = world(6);
    const file = serializeWorldBinary(w.grid, PALETTE, w.field);
    setHeight(w.grid, 2, 2, 9);
    expect(heightIn(file)).toBe(6);
  });

  test("an array part-way into a buffer still reads", () => {
    const w = world(6);
    const file = serializeWorldBinary(w.grid, PALETTE, w.field);
    const shifted = new Uint8Array(file.terrain.byteLength + 1);
    shifted.set(new Uint8Array(file.terrain.buffer), 1);
    const g = deserializeWorld({ ...file, terrain: shifted.subarray(1) }).grid;
    expect(g.terrain[0]).toBe(1);
  });

  test("a file with no layers is still refused", () => {
    expect(() => deserializeWorld({ version: 1, w: 2, h: 2, terrain: 5, height: "", paved: "" })).toThrow();
  });
});

describe("the saved maps are read once and answered from memory", () => {
  test("nothing is in the store until it is read; then a slot loads, and loads again", async () => {
    const f = fakeStore({ "world-run": fileOf(7) });
    resetSaveStore(f.store);
    expect(inStore()).toBe(false);
    await primeSaves();
    expect(inStore()).toBe(true);
    expect(hasSaved()).toBe(true);
    expect(loadSaved()!.grid.height[idx(createGrid(8, 8), 2, 2)]).toBe(7);
    expect(loadSaved()).not.toBeNull();          // a remount
    setSaveSlot("editor");
    expect(hasSaved()).toBe(false);
    expect(loadSaved()).toBeNull();
  });

  test("a save goes to the store as arrays, not to localStorage, and loads from memory at once", async () => {
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    const w = world(5);
    scheduleSave(() => ({ grid: w.grid, palette: PALETTE, water: w.field }));
    saveNow();
    expect(hasSaved()).toBe(true);
    expect(loadSaved()!.grid.height[idx(w.grid, 2, 2)]).toBe(5);
    await savesSettled();
    expect(localStorage.getItem("world-run")).toBeNull();
    expect((f.data.get("world-run") as { terrain: unknown }).terrain).toBeInstanceOf(Uint16Array);
    expect(heightIn(f.data.get("world-run"))).toBe(5);
  });

  test("what is kept is the map as saved, whatever is done to it after", async () => {
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    const w = world(5);
    w.grid.structures.set(1, { id: 1, def: "hut", x: 4, y: 4, w: 1, h: 1 });
    scheduleSave(() => ({ grid: w.grid, palette: PALETTE, water: w.field }));
    saveNow();
    setHeight(w.grid, 2, 2, 9);
    w.grid.structures.get(1)!.x = 6;
    const back = loadSaved()!.grid;
    expect(back.height[idx(back, 2, 2)]).toBe(5);
    expect(back.structures.get(1)!.x).toBe(4);
  });

  test("a file that will not read is refused, not thrown, and left in the store", async () => {
    const f = fakeStore({ "world-run": { version: 99 } });
    resetSaveStore(f.store);
    await primeSaves();
    expect(() => loadSaved()).not.toThrow();
    expect(loadSaved()).toBeNull();
    await savesSettled();
    expect(f.data.has("world-run")).toBe(true);
  });

  test("with no store there is localStorage, as before", async () => {
    resetSaveStore(null);
    await primeSaves();
    expect(inStore()).toBe(false);
    put(() => fileOf(4));
    expect(localStorage.getItem("world-run")).not.toBeNull();
    expect(loadSaved()!.grid.height[idx(createGrid(8, 8), 2, 2)]).toBe(4);
  });

  test("a store that cannot be read is left out, and localStorage is not moved", async () => {
    const f = fakeStore();
    f.store.get = () => Promise.reject(new Error("no"));
    localStorage.setItem("world-run", toJSON(fileOf(3)));
    resetSaveStore(f.store);
    await primeSaves();
    expect(inStore()).toBe(false);
    expect(localStorage.getItem("world-run")).not.toBeNull();
    expect(loadSaved()).not.toBeNull();
  });
});

describe("writes land in order", () => {
  test("a later save never loses to an earlier one, and no two are written at once", async () => {
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    f.hold();
    put(() => fileOf(1));                         // under way
    put(() => fileOf(2));                         // waiting
    put(() => fileOf(3));                         // takes its place
    expect(f.log).toEqual(["put world-run"]);
    await f.land();
    await f.release();
    await savesSettled();
    expect(f.overlapped()).toBe(false);
    expect(f.log).toEqual(["put world-run", "put world-run"]);   // the second was never written
    expect(heightIn(f.data.get("world-run"))).toBe(3);
    expect(loadSaved()!.grid.height[idx(createGrid(8, 8), 2, 2)]).toBe(3);
  });

  test("forgetting wins over a write still under way", async () => {
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    f.hold();
    put(() => fileOf(1));
    clearSaved();
    expect(hasSaved()).toBe(false);
    expect(loadSaved()).toBeNull();
    await f.release();
    await savesSettled();
    expect(f.log).toEqual(["put world-run", "delete world-run"]);
    expect(f.data.has("world-run")).toBe(false);
  });

  test("and over one still waiting, which is never written", async () => {
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    f.hold();
    setSaveSlot("editor");
    put(() => fileOf(1));                         // holds the queue
    setSaveSlot("run");
    put(() => fileOf(2));                         // waiting behind it
    retireRunSave();
    await f.release();
    await savesSettled();
    expect(f.log).toEqual(["put world-map", "delete world-run"]);
    expect(f.data.has("world-run")).toBe(false);
    expect(f.data.has("world-map")).toBe(true);
    // The sold company's map is not written back by the unmount's flush.
    put(() => fileOf(2));
    await savesSettled();
    expect(f.data.has("world-run")).toBe(false);
  });

  test("a write that fails is swallowed, and the next one lands", async () => {
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    f.fail(true);
    expect(() => put(() => fileOf(1))).not.toThrow();
    await savesSettled();
    expect(f.data.has("world-run")).toBe(false);
    expect(loadSaved()).not.toBeNull();           // still this session's
    f.fail(false);
    put(() => fileOf(2));
    await savesSettled();
    expect(heightIn(f.data.get("world-run"))).toBe(2);
  });

  test("a wipe forgets both maps", async () => {
    const f = fakeStore({ "world-run": fileOf(1), "world-map": fileOf(2) });
    resetSaveStore(f.store);
    await primeSaves();
    forgetAllSaves();
    await savesSettled();
    expect(f.data.size).toBe(0);
    expect(hasSaved()).toBe(false);
  });

  test("a map forgotten before the store was read does not come back from it", async () => {
    const f = fakeStore({ "world-run": fileOf(1), "world-map": fileOf(2) });
    localStorage.setItem("world-run", toJSON(fileOf(1)));
    resetSaveStore(f.store);
    retireRunSave();
    await primeSaves();
    await savesSettled();
    expect(f.data.has("world-run")).toBe(false);
    expect(hasSaved()).toBe(false);
    setSaveSlot("editor");
    expect(hasSaved()).toBe(true);
  });
});

describe("a save from before the move", () => {
  test("is moved across from localStorage and loads", async () => {
    localStorage.setItem("world-run", toJSON(fileOf(8)));
    localStorage.setItem("world-map", toJSON(fileOf(9)));
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    expect(localStorage.getItem("world-run")).toBeNull();
    expect(localStorage.getItem("world-map")).toBeNull();
    expect(heightIn(f.data.get("world-run"))).toBe(8);
    expect(heightIn(f.data.get("world-map"))).toBe(9);
    expect(loadSaved()!.grid.height[idx(createGrid(8, 8), 2, 2)]).toBe(8);
  });

  test("does not replace what the store already has", async () => {
    localStorage.setItem("world-run", toJSON(fileOf(8)));
    const f = fakeStore({ "world-run": fileOf(2) });
    resetSaveStore(f.store);
    await primeSaves();
    expect(heightIn(f.data.get("world-run"))).toBe(2);
    expect(loadSaved()!.grid.height[idx(createGrid(8, 8), 2, 2)]).toBe(2);
  });

  test("stays in localStorage if the store would not take it, and still loads", async () => {
    localStorage.setItem("world-run", toJSON(fileOf(8)));
    const f = fakeStore();
    f.fail(true);
    resetSaveStore(f.store);
    await primeSaves();
    expect(localStorage.getItem("world-run")).not.toBeNull();
    expect(loadSaved()!.grid.height[idx(createGrid(8, 8), 2, 2)]).toBe(8);
    // Once a save does land, the old copy goes: it must not come back over a later delete.
    f.fail(false);
    put(() => fileOf(3));
    await savesSettled();
    expect(localStorage.getItem("world-run")).toBeNull();
  });

  test("is left alone if it is not JSON", async () => {
    localStorage.setItem("world-run", "{ broken");
    const f = fakeStore();
    resetSaveStore(f.store);
    await primeSaves();
    expect(localStorage.getItem("world-run")).toBe("{ broken");
    expect(f.data.has("world-run")).toBe(false);
    expect(loadSaved()).toBeNull();
  });
});

describe("a map that cannot be reached, or read", () => {
  const asItIs = { ...patience };
  beforeEach(() => { jest.useRealTimers(); patience.wait = 40; patience.every = 5; });
  afterEach(() => { Object.assign(patience, asItIs); });
  /** The store as it was, known to hold a map, and one that will not be read `times` times. */
  const flaky = async (times: number) => {
    const f = fakeStore({ "world-run": fileOf(5) });
    resetSaveStore(f.store);
    await primeSaves();
    let left = times;
    resetSaveStore({ ...f.store, get: async (k) => { if (left-- > 0) throw new Error("busy"); return f.data.get(k); } });
    return f;
  };

  test("is tried again until the store answers", async () => {
    patience.wait = 5000;
    await flaky(6);
    await primeSaves();
    expect(mapUnread()).toBe(false);
    expect(heightIn(serializeWorld(loadSaved()!.grid, PALETTE))).toBe(5);
  });

  test("and if it never does, what is built meanwhile is not saved, and the map is there at the next load", async () => {
    const f = await flaky(1e9);
    await primeSaves();
    expect(mapUnread()).toBe(true);
    expect(loadSaved()).toBeNull();
    put(() => fileOf(9));
    expect(localStorage.getItem("world-run")).toBeNull();
    resetSaveStore(f.store);
    await primeSaves();
    expect(heightIn(f.data.get("world-run"))).toBe(5);
  });

  test("sold while out of reach, the old map does not come back, and the next company's is kept", async () => {
    const f = await flaky(1e9);
    await primeSaves();
    retireRunSave();
    suspendSaving(false);
    put(() => fileOf(9));
    resetSaveStore(f.store);
    await primeSaves();
    await savesSettled();
    expect(heightIn(f.data.get("world-run"))).toBe(9);
  });

  test("with no map known of, an empty or missing store is not waited for", async () => {
    resetSaveStore(null);
    await primeSaves();
    expect(mapUnread()).toBe(false);
  });

  test("one that will not load is copied before the slot is written again", async () => {
    const odd = { version: 99, note: "from a newer build" };
    const f = fakeStore({ "world-run": odd });
    resetSaveStore(f.store);
    await primeSaves();
    expect(loadSaved()).toBeNull();
    put(() => fileOf(3));
    await savesSettled();
    expect(heightIn(f.data.get("world-run"))).toBe(3);
    expect(f.data.get("unreadable:world-run")).toEqual(odd);
  });
});
