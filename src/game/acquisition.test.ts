import { beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { seasonsOn, useCalendarStore } from "../state/calendar.store";
import { useExitsStore } from "../state/exits.store";
import { useFounderStore } from "../state/founder.store";
import { useMoneyStore } from "../state/money.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useTutorialStore } from "../state/tutorial.store";
import { useValuationStore } from "../state/valuation.store";
import {
  ACQUISITION_THRESHOLD,
  accruedForEquity,
  askSaleConfirm,
  canAcquire,
  equityForAccrued,
  performAcquisition,
  SALE_ASK_MS,
  takeSaleAsk,
} from "./acquisition";

describe("accruedForEquity (inverse of equityForAccrued)", () => {
  beforeEach(() => {
    localStorage.clear();
    resetAllGameStores();
  });

  test("a hair above the threshold pays the target; well below pays less", () => {
    // targets must be achievable offers (≥ the base granted at the threshold)
    for (const n of [16, 30, 100]) {
      const accrued = accruedForEquity(n);
      expect(equityForAccrued(accrued.mul(1.001)).toNumber()).toBeGreaterThanOrEqual(n);
      expect(equityForAccrued(accrued.mul(0.9)).toNumber()).toBeLessThan(n);
    }
  });

  test("is monotonic in the target", () => {
    expect(accruedForEquity(100).gt(accruedForEquity(30))).toBe(true);
  });

  test("with the Acqui-hire premium mandate owned, it is still the inverse: the offer now is reached, the next is not", () => {
    const v = useValuationStore.getState();
    useValuationStore.setState({ mandateLevels: { ...v.mandateLevels, acquihire_premium: 10 } });
    expect(useValuationStore.getState().getEconomyMultipliers().equityBoost).toBeGreaterThan(1);
    const accrued = new Decimal(ACQUISITION_THRESHOLD * 40);
    const offer = equityForAccrued(accrued).toNumber();
    expect(accruedForEquity(offer).lte(accrued)).toBe(true);
    expect(accruedForEquity(offer + 1).gt(accrued)).toBe(true);
    for (const n of [30, 100]) expect(equityForAccrued(accruedForEquity(n).mul(1.001)).toNumber()).toBeGreaterThanOrEqual(n);
    useValuationStore.getState().clearMandates();
  });
});

describe("a sale's confirmation asked for from the map", () => {
  test("is kept for a tab not yet shown, taken once, and dropped if left too long", () => {
    expect(takeSaleAsk(0)).toBe(false);
    askSaleConfirm(1000);
    expect(takeSaleAsk(1200)).toBe(true);
    expect(takeSaleAsk(1300)).toBe(false);
    askSaleConfirm(1000);
    expect(takeSaleAsk(1000 + SALE_ASK_MS + 1)).toBe(false);
  });
});

describe("equityForAccrued", () => {
  test("zero below the threshold", () => {
    expect(equityForAccrued(new Decimal(0)).toNumber()).toBe(0);
    expect(
      equityForAccrued(new Decimal(ACQUISITION_THRESHOLD - 1)).toNumber(),
    ).toBe(0);
  });

  test("pays the base exactly at the threshold (~5 starter nodes)", () => {
    expect(
      equityForAccrued(new Decimal(ACQUISITION_THRESHOLD)).toNumber(),
    ).toBe(15);
  });

  test("diminishing returns: 100x accrued is not 100x Equity", () => {
    const at1x = equityForAccrued(new Decimal(ACQUISITION_THRESHOLD)).toNumber();
    const at100x = equityForAccrued(
      new Decimal(ACQUISITION_THRESHOLD * 100),
    ).toNumber();
    expect(at100x).toBe(at1x * 10); // sqrt(100) = 10
  });

  test("monotonic in accrued valuation", () => {
    let prev = -1;
    for (const mult of [0, 1, 2, 5, 10, 50, 100, 1000]) {
      const e = equityForAccrued(
        new Decimal(ACQUISITION_THRESHOLD * mult),
      ).toNumber();
      expect(e).toBeGreaterThanOrEqual(prev);
      prev = e;
    }
  });
});

describe("performAcquisition", () => {
  beforeEach(() => {
    localStorage.clear();
    resetAllGameStores();
    useFounderStore.getState().chooseFounder("bootstrapper");
  });

  test("not eligible below the threshold → no-op", () => {
    useValuationStore.getState().increaseValuation(ACQUISITION_THRESHOLD - 1);
    expect(canAcquire()).toBe(false);
    const banked = performAcquisition();
    expect(banked.toNumber()).toBe(0);
    expect(usePrestigeStore.getState().exits).toBe(0);
    expect(useFounderStore.getState().selectedFounderId).not.toBeNull();
  });

  test("is told of at the next founding: what was banked, and the founders it opened", () => {
    useValuationStore.getState().increaseValuation(ACQUISITION_THRESHOLD * 4);
    const banked = performAcquisition().toNumber();
    expect(useExitsStore.getState().sale).toEqual({ founder: "bootstrapper", valuation: ACQUISITION_THRESHOLD * 4, equity: banked, opened: ["bootstrapper"] });
    // The second exit opens the next of them, and only that.
    useFounderStore.getState().chooseFounder("bootstrapper");
    useValuationStore.getState().increaseValuation(ACQUISITION_THRESHOLD);
    performAcquisition();
    expect(useExitsStore.getState().sale?.opened).toEqual(["hacker"]);
    // A new game has none to tell of.
    resetAllGameStores();
    expect(useExitsStore.getState().sale).toBeNull();
  });

  test("the next company begins on the first of spring, held until its map is up; the frost is told of again if no winter was lived through", () => {
    const cal = () => useCalendarStore.getState();
    useTutorialStore.getState().see(["map", "first-frost"]);
    cal().setYear(0.7);
    useValuationStore.getState().increaseValuation(ACQUISITION_THRESHOLD);
    performAcquisition();
    expect(cal().real(Date.now() + 3600_000)).toBe(0);
    expect(seasonsOn(cal())).toBe(true);
    const up = Date.now() + 60_000;
    cal().begin(up);
    expect(cal().real(up)).toBe(0);
    expect(cal().real(up + 1000)).toBeGreaterThan(0);
    expect(useTutorialStore.getState().seen).toEqual(["map"]);
    // Through a winter: not told again. And Seasons switched off stay off.
    useTutorialStore.getState().see(["first-frost"]);
    cal().setYear(1.2);
    cal().setRunning(false);
    useFounderStore.getState().chooseFounder("bootstrapper");
    useValuationStore.getState().increaseValuation(ACQUISITION_THRESHOLD);
    performAcquisition();
    expect(useTutorialStore.getState().seen).toContain("first-frost");
    cal().begin();
    expect(seasonsOn(cal())).toBe(false);
    expect(cal().real()).toBe(0);
    cal().setRunning(true);
  });

  test("banks Equity, increments exits, and soft-resets the run", () => {
    // Spend some Equity first so we can prove the rest is preserved.
    usePrestigeStore.getState().grantEquity(5);
    usePrestigeStore.getState().allocate("core"); // cost 1 → 4 left
    const equityBefore = usePrestigeStore.getState().equity.toNumber();

    useValuationStore.getState().increaseValuation(ACQUISITION_THRESHOLD * 4);
    useMoneyStore.getState().increaseMoney(9999);
    const offer = equityForAccrued(
      useValuationStore.getState().accruedThisRun,
    ).toNumber();
    expect(offer).toBeGreaterThan(0);

    const banked = performAcquisition().toNumber();
    expect(banked).toBe(offer);

    const p = usePrestigeStore.getState();
    expect(p.equity.toNumber()).toBe(equityBefore + offer); // prestige preserved + banked
    expect(p.exits).toBe(1);
    expect(p.allocated).toEqual(["core"]); // skill tree preserved

    // Run is reset.
    expect(useValuationStore.getState().accruedThisRun.toNumber()).toBe(0);
    expect(useMoneyStore.getState().money.toNumber()).toBe(0);
    expect(useFounderStore.getState().selectedFounderId).toBeNull(); // re-pick
  });
});

describe("due diligence", () => {
  test("values a sale by what it found, until the next", async () => {
    const { accruedForEquity, equityForAccrued } = await import("./acquisition");
    const { useSessionStore } = await import("../state/session.store");
    const accrued = new Decimal(1_000_000);
    const plain = equityForAccrued(accrued).toNumber();
    useSessionStore.getState().setDiligence(1.25);
    expect(equityForAccrued(accrued).toNumber()).toBeGreaterThanOrEqual(Math.floor(plain * 1.25) - 1);
    expect(equityForAccrued(accruedForEquity(100).mul(1.001)).toNumber()).toBeGreaterThanOrEqual(100);
    useSessionStore.getState().setDiligence(1);
    expect(equityForAccrued(accrued).toNumber()).toBe(plain);
  });
});
