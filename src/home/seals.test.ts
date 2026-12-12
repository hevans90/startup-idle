import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { STAGES } from "./breach-art";
import { HELD_SHARE, NO_EFFECTS, OFFER, SEALS, SEAL_KEYS, askOpen, askedThisRun, diffRead, diffsRead, heldTimes, lastOpen, nextSeal, noteDiffRead, offerNow, offerOf, runOver, sealApproved, sealEffects, sealHeld, sealState, sealTaken } from "./seals";

const store = new Map<string, string>();
const real = globalThis.window;
beforeEach(() => {
  store.clear();
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, location: { search: "" }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
});
afterEach(() => { (globalThis as { window?: unknown }).window = real; });
const broken = (n: number) => store.set("home-breaches", String(n));

describe("the ten seals", () => {
  test("ten of them, in order, each named, and all but the last with something offered and something not said", () => {
    expect(SEALS.length).toBe(STAGES);
    SEALS.forEach((s, i) => { expect(s.n).toBe(i + 1); expect(s.name.length).toBeGreaterThan(2); expect(s.cost.length).toBeGreaterThan(5); });
    for (const s of SEALS.slice(0, -1)) { expect(s.benefit.length).toBeGreaterThan(5); expect(s.ask.length).toBeGreaterThan(5); expect(s.really.length).toBeGreaterThan(5); }
    expect(SEALS[STAGES - 1].benefit).toBe("");
  });

  test("one a run: asked for until answered, and not again until the run is over", () => {
    broken(3);
    expect(nextSeal()).toBe(4); expect(askOpen()).toBe(true);
    sealApproved(4); broken(4);
    expect(askedThisRun()).toBe(true); expect(askOpen()).toBe(false); expect(offerNow()).toBeCloseTo(offerOf(4, 0), 2);
    runOver();
    expect(askOpen()).toBe(true); expect(nextSeal()).toBe(5); expect(offerNow()).toBe(0);
  });

  test("the last is not asked for: it is fought, with nine broken", () => {
    broken(9); expect(askOpen()).toBe(false); expect(lastOpen()).toBe(true);
    broken(10); expect(nextSeal()).toBeNull(); expect(lastOpen()).toBe(false); expect(askOpen()).toBe(false);
  });

  test("held: kept, a part paid, and more offered the next time; taken: nothing paid", () => {
    broken(2);
    const first = offerOf(3);
    sealHeld(3);
    expect(heldTimes()).toBe(1); expect(sealState(3)).toBe("held"); expect(offerNow()).toBeGreaterThan(0); expect(offerNow()).toBeLessThan(first);
    runOver();
    expect(offerOf(3)).toBeCloseTo(first + OFFER.perHold, 5);
    sealTaken(); broken(3);
    expect(offerNow()).toBe(0); expect(heldTimes()).toBe(0); expect(sealState(3)).toBe("broken"); expect(sealState(4)).toBe("next"); expect(sealState(5)).toBe("intact");
    expect(offerOf(9, 99)).toBe(OFFER.most);
  });

  test("what is in force: nothing with none broken; each broken seal's benefit and its cost; a held one's benefit in part and none of its cost", () => {
    expect(sealEffects(0, false)).toEqual(NO_EFFECTS);
    expect(sealEffects(1, false)).toEqual(NO_EFFECTS);
    const two = sealEffects(2, false);
    expect(two.agentCost).toBeCloseTo(0.9, 5); expect(two.meterRate).toBeCloseTo(1.1, 5);
    const held = sealEffects(1, true);
    expect(held.agentCost).toBeCloseTo(1 - 0.1 * HELD_SHARE, 5); expect(held.meterRate).toBe(1);
    const all = sealEffects(9, false);
    expect(all.agentCost).toBeCloseTo(0.9 * 0.85 * 0.8, 5); expect(all.agentWork).toBeCloseTo(1.1 * 1.15 * 1.25, 5); expect(all.weights).toBeCloseTo(1.15 * 1.25, 5);
    expect(all.meterRate).toBeGreaterThan(1.9); expect(all.saleCarry).toBeLessThan(0.8); expect(all.firewalls).toBe(-1); expect(all.boardSpeed).toBeCloseTo(1.1, 5);
  });

  test("a diff read to its end is remembered, each its own", () => {
    expect(diffRead(4)).toBe(false);
    noteDiffRead(4); noteDiffRead(7); noteDiffRead(4);
    expect(diffRead(4)).toBe(true); expect(diffRead(5)).toBe(false); expect(diffsRead()).toBe(2);
    expect(SEAL_KEYS.length).toBe(5);
  });
});
