import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { STAGES } from "./breach-art";
import { breachCount, nextBreach, rebuildWall, wallRecord } from "./breaches";
import { aftermathNow, heldTimes, nextSeal, sealAftermath, sealEffects, sealHeld, sealState, NO_EFFECTS } from "./seals";

const store = new Map<string, string>();
const real = globalThis.window;
beforeEach(() => {
  store.clear();
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, location: { search: "" }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
});
afterEach(() => { (globalThis as { window?: unknown }).window = real; });
const broken = (n: number) => store.set("home-breaches", String(n));
const horror = (off: boolean) => { if (off) store.set("home-horror-off", "1"); else store.delete("home-horror-off"); };

describe("the wall's count", () => {
  test("the old code, with all of it turned off, puts nothing back and forgets nothing", () => {
    broken(6); store.set("home-seal-held", "2"); store.set("home-seal-offer", "150");
    horror(true);
    expect(rebuildWall()).toBe(false);
    expect(store.get("home-breaches")).toBe("6"); expect(store.get("home-seal-held")).toBe("2"); expect(store.get("home-seal-offer")).toBe("150");
    expect(store.has("home-reseals")).toBe(false);
    horror(false);
    expect(breachCount()).toBe(6);
    // (Turned on, it is put back, and that it was is kept.)
    expect(rebuildWall()).toBe(true);
    expect(breachCount()).toBe(0); expect(wallRecord()).toMatchObject({ most: 6, reseals: 1 });
  });

  test("the wall put back, what the last seal broken left behind is over", () => {
    broken(3);
    sealAftermath({ it: 0.04, weights: 0, floor: 0.25 });
    expect(aftermathNow()).toEqual({ it: 0.04, floor: 0.25 });
    expect(rebuildWall()).toBe(true);
    expect(aftermathNow()).toEqual({ it: 0, floor: 0 });
  });

  test("a seal broken with all of it turned off is not counted, and the count kept is not written over", () => {
    broken(5);
    horror(true);
    expect(breachCount()).toBe(0); expect(nextSeal()).toBe(1);
    nextBreach();
    expect(store.get("home-breaches")).toBe("5");
    horror(false);
    expect(breachCount()).toBe(5);
    expect(nextBreach()).toBe(6); expect(breachCount()).toBe(6);
  });

  test("a seal broken at the logo is no longer one held: the next is not held in its place", () => {
    sealHeld(1);
    expect(heldTimes()).toBe(1); expect(sealState(1)).toBe("held");
    expect(nextBreach()).toBe(1);
    expect(heldTimes()).toBe(0); expect(sealState(1)).toBe("broken"); expect(sealState(2)).toBe("next");
    expect(sealEffects()).toEqual(NO_EFFECTS);
    expect(STAGES).toBeGreaterThan(2);
  });
});
