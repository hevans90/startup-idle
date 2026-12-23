import { beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";
import { useMoneyStore } from "./money.store";

describe("a legacy save of money, a Decimal's plain string", () => {
  beforeEach(() => {
    localStorage.clear();
    useMoneyStore.setState({ money: new Decimal(0) });
  });

  test("is read as the money it was, though the string is JSON too", async () => {
    for (const [raw, want] of [["1500", 1500], ["1234.5", 1234.5], ["1.5e+21", 1.5e21]] as const) {
      localStorage.setItem("money", raw);
      await useMoneyStore.persist.rehydrate();
      expect(useMoneyStore.getState().money).toBeInstanceOf(Decimal);
      expect(useMoneyStore.getState().money.toNumber()).toBeCloseTo(want, 5);
    }
  });

  test("past what a number holds, too", async () => {
    localStorage.setItem("money", "1e+400");
    await useMoneyStore.persist.rehydrate();
    expect(useMoneyStore.getState().money.exponent).toBe(400);
  });

  test("and a save in the store's own shape is read as before", async () => {
    localStorage.setItem("money", JSON.stringify({ state: { money: { type: "decimal", mantissa: 4.2, exponent: 1 } }, version: 0 }));
    await useMoneyStore.persist.rehydrate();
    expect(useMoneyStore.getState().money.toNumber()).toBeCloseTo(42, 5);
  });
});
