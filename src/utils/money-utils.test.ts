import { expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { formatCurrency } from "./money-utils";

test("money is written out below $10M and in e-notation from there", () => {
  expect(formatCurrency(1234.56)).toBe("$1,234.6");
  expect(formatCurrency(1e7)).toBe("$1.00e+7");
  expect(formatCurrency(new Decimal("3.57e828"))).toBe("$3.57e+828");
});

test("a small figure is a figure, not nought: two of them under one, cents under ten dollars", () => {
  const plain = (n: number) => formatCurrency(n, { showDollarSign: false });
  expect(plain(0.43)).toBe("0.43");
  expect(plain(0.0213)).toBe("0.021");
  expect(plain(0.0001)).toBe("<0.001");
  expect(plain(0)).toBe("0");
  expect(formatCurrency(0.85)).toBe("$0.85");
  expect(formatCurrency(4.257)).toBe("$4.26");
});

test("a debt takes the true minus, before the dollar", () => {
  expect(formatCurrency(-5)).toBe("−$5");
  expect(formatCurrency(-1.2e9)).toBe("−$1.20e+9");
});

test("without limit is ∞, never the word", () => {
  expect(formatCurrency(Infinity)).toBe("$∞");
  expect(formatCurrency(-Infinity)).toBe("−$∞");
  expect(formatCurrency(Infinity, { showDollarSign: false })).toBe("∞");
});
