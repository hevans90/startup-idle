import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { STAGES } from "./breach-art";
import { HOLD_PAYS, RESEAL_AT, allOpen, holdPays, resealOpen, resealPassed, resealedTimes, sealResealed, HELD_SHARE, NO_EFFECTS, OFFER, SEALS, SEAL_KEYS, TALK_KEY, heldGives, sealReadable, askOpen, askedThisRun, diffRead, diffsRead, heldTimes, lastOpen, nextSeal, noteDiffRead, offerNow, offerOf, runOver, sealAftermath, sealApproved, sealEffects, sealHeld, sealState, sealTaken } from "./seals";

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

  test("fewer Weights said as a seal is lost are fewer, though nothing was owed for it; and over with the run", () => {
    broken(3);
    sealTaken(); broken(4);
    expect(offerNow()).toBe(0);
    sealAftermath({ it: -0.04, weights: -0.25, floor: 0 });
    expect(offerNow()).toBe(-0.25);
    runOver();
    expect(offerNow()).toBe(0);
  });

  test("a new game forgets what the run had of the seals — the ask answered, what was owed, what It had to say — and not the seals", () => {
    broken(3);
    sealApproved(4); broken(4); store.set(TALK_KEY, "{}");
    expect(askedThisRun()).toBe(true); expect(offerNow()).toBeGreaterThan(0);
    resetAllGameStores();
    expect(askedThisRun()).toBe(false); expect(offerNow()).toBe(0); expect(store.has(TALK_KEY)).toBe(false);
    expect(askOpen()).toBe(true); expect(nextSeal()).toBe(5);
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

  test("holding pays a part of what was first offered, however often it has been refused", () => {
    broken(3);
    const first = offerOf(4, 0);
    for (let k = 0; k < 6; k++) { sealHeld(4); expect(offerNow()).toBeCloseTo(first * HOLD_PAYS, 2); runOver(); }
    expect(offerOf(4)).toBeGreaterThan(first);
    expect(holdPays(4)).toBe(first * HOLD_PAYS);
  });

  test("all ten open: the last can be shut again by a run that kept its watch, once a run, and never by It as founder", () => {
    broken(STAGES - 1);
    expect(allOpen()).toBe(false); expect(resealOpen(1, "hustler")).toBe(false);
    broken(STAGES);
    expect(allOpen()).toBe(true);
    expect(resealOpen(RESEAL_AT - 0.01, "hustler")).toBe(false);
    expect(resealOpen(RESEAL_AT, "it")).toBe(false);
    expect(resealOpen(RESEAL_AT, "hustler")).toBe(true);
    resealPassed();
    expect(resealOpen(1, "hustler")).toBe(false);
    runOver();
    expect(resealOpen(1, "hustler")).toBe(true);
    sealResealed();
    expect(resealedTimes()).toBe(1); expect(askedThisRun()).toBe(true);
  });

  test("what is in force: nothing with none broken; each broken seal's benefit and its cost; a held one's benefit in part and none of its cost", () => {
    expect(sealEffects(0, false)).toEqual(NO_EFFECTS);
    expect(sealEffects(1, false)).toEqual(NO_EFFECTS);
    const two = sealEffects(2, false);
    expect(two.agentCost).toBeCloseTo(0.8, 5); expect(two.meterRate).toBeCloseTo(1.2, 5);
    const held = sealEffects(1, true);
    expect(held.agentCost).toBeCloseTo(1 - 0.2 * HELD_SHARE, 5); expect(held.meterRate).toBe(1);
    const all = sealEffects(9, false);
    expect(all.agentCost).toBeCloseTo(0.8 * 0.7, 5); expect(all.agentWork).toBeCloseTo(1.5, 5); expect(all.weights).toBeCloseTo(1.2 * 1.4, 5);
    expect(all.money).toBeCloseTo(1.2 * 1.5, 5); expect(all.innovation).toBeCloseTo(1.5, 5); expect(all.hireCost).toBeCloseTo(1.2 * 1.4, 5);
    expect(all.meterRate).toBeCloseTo(1.2 * 1.2 * 1.5, 5); expect(all.firewalls).toBe(-1); expect(all.boardSpeed).toBeCloseTo(1.15, 5); expect(all.fightPush).toBeCloseTo(0.85, 5);
  });

  test("what is said of a seal is written from its numbers: whole sentences, the amount in them, and \"another\" where an earlier seal changed the same thing", () => {
    expect(SEALS[1].benefit).toBe("AI agents cost 20% less."); expect(SEALS[1].cost).toBe("The AI meter fills 20% faster: less time to train and sell before each Ascension.");
    expect(SEALS[6].benefit).toBe("AI agents cost another 30% less."); expect(SEALS[6].cost).toBe("When you fight to hold a seal, you have one firewall fewer.");
    expect(heldGives(2)).toBe("AI agents cost 10% less."); expect(heldGives(9)).toBe("Staff earn 25% more money.");
    for (const s of SEALS) for (const t of [s.benefit, s.cost]) if (t) expect(t).toMatch(/^[A-Z].*\.$/);
  });

  test("only what is in play can be read: the broken and the one asked for next, and the last not until it is broken", () => {
    expect(sealReadable(1, 0)).toBe(false);
    expect(sealReadable(3, 2)).toBe(true); expect(sealReadable(4, 2)).toBe(false); expect(sealReadable(2, 2)).toBe(true);
    expect(sealReadable(10, 9)).toBe(false); expect(sealReadable(10, 10)).toBe(true);
  });

  test("a diff read to its end is remembered, each its own", () => {
    expect(diffRead(4)).toBe(false);
    noteDiffRead(4); noteDiffRead(7); noteDiffRead(4);
    expect(diffRead(4)).toBe(true); expect(diffRead(5)).toBe(false); expect(diffsRead()).toBe(2);
    expect(SEAL_KEYS.length).toBe(9);
  });
});
