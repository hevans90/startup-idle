import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { resetAllGameStores, resetForAscension, resetRunStores } from "../simulation/reset-game-stores";
import { STAGES } from "./breach-art";
import { breachCount, wallRecord } from "./breaches";
import { claimWallAchievements } from "./wall-achievements";
import { aftermathNow, noteLand, noteLastWon, noteSealBy, sealsChanged, sealsNow, HOLD_PAYS, RESEAL_AT, allOpen, holdPays, resealOpen, resealPassed, resealedTimes, sealResealed, HELD_SHARE, NO_EFFECTS, OFFER, SEALS, SEAL_KEYS, TALK_KEY, heldGives, sealReadable, askOpen, askedThisRun, diffRead, diffsRead, heldTimes, lastOpen, nextSeal, noteDiffRead, offerNow, offerOf, runOver, sealAftermath, sealApproved, sealEffects, sealHeld, sealState, sealTaken } from "./seals";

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

  test("with none broken nothing is asked for: the first is the logo's, and that it asks is what it costs", () => {
    expect(nextSeal()).toBe(1); expect(askOpen()).toBe(false);
    broken(1);
    expect(nextSeal()).toBe(2); expect(askOpen()).toBe(true);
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

  test("a game wiped puts every seal back — the count, what was held, what one left behind, what was owed and asked, what the achievements read — whatever the switch says, and keeps the switch", () => {
    for (const off of [false, true]) {
      store.clear();
      broken(6); sealsChanged();
      sealApproved(7); broken(7); store.set(TALK_KEY, "{}");
      sealAftermath({ it: 0.08, weights: 0, floor: 0.25 });
      noteDiffRead(3); noteSealBy(7, "hustler", 2); noteLand(20241); noteLastWon();
      for (const k of ["home-seal-held", "home-seal-holds", "home-seal-resealed", "home-breaches-most", "home-reseals", "home-resealed-all", "home-agains", "home-followed", "home-reverted", "home-seals-revealed"]) store.set(k, "1");
      expect(sealsNow().agentCost).toBeLessThan(1);
      if (off) store.set("home-horror-off", "1");
      resetAllGameStores();
      expect([...store.keys()].filter((k) => k !== "home-horror-off")).toEqual([]);
      expect(store.has("home-horror-off")).toBe(off);
      store.delete("home-horror-off");
      expect(breachCount()).toBe(0); expect(nextSeal()).toBe(1); expect(sealState(1)).toBe("next"); expect(sealState(2)).toBe("intact");
      expect(sealsNow()).toEqual(NO_EFFECTS); expect(aftermathNow()).toEqual({ it: 0, floor: 0 });
      expect(askedThisRun()).toBe(false); expect(offerNow()).toBe(0); expect(heldTimes()).toBe(0);
      expect(wallRecord()).toEqual({ most: 0, reseals: 0, resealedAll: false, agains: 0 });
      expect(claimWallAchievements()).toEqual([]);
    }
  });

  test("a sale and an Ascension keep the seals", () => {
    broken(6); store.set("home-seal-held", "2"); sealAftermath({ it: 0.08, weights: 0, floor: 0.25 });
    resetRunStores(); resetForAscension();
    expect(nextSeal()).toBe(7); expect(heldTimes()).toBe(2); expect(aftermathNow()).toEqual({ it: 0.08, floor: 0.25 });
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
    expect(SEALS[1].benefit).toBe("AI agents cost 20% less."); expect(SEALS[1].cost).toBe("The AI meter fills 20% faster: its takeover comes sooner.");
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
