import { describe, expect, test } from "bun:test";

import { YEAR_SECONDS } from "../calendar";
import { MAIN_SEWER, createGrid } from "../grid";
import { weatherAt } from "../weather";
import { frostNear, waterMainTiles, winterForSale } from "./tutorial-snapshot";

describe("what the tutorial sees", () => {
  test("a sewer's connection is not a water main", () => {
    const g = createGrid(8, 8);
    g.main[3] = 5 | MAIN_SEWER;
    g.main[4] = 1 | MAIN_SEWER;
    expect(waterMainTiles(g)).toBe(0);
    g.main[10] = 5;
    expect(waterMainTiles(g)).toBe(1);
  });

  test("the first frost is told of minutes before it, and never on a year held where it is", () => {
    let first = 0;
    while (weatherAt(first / YEAR_SECONDS).temp >= 0) first++;
    expect(frostNear((first - 600) / YEAR_SECONDS, true)).toBe(false);
    expect(frostNear((first - 120) / YEAR_SECONDS, true)).toBe(true);
    expect(frostNear((first - 120) / YEAR_SECONDS, false)).toBe(false);
    expect(frostNear((first + 1) / YEAR_SECONDS, false)).toBe(true);
  });

  test("winter's buildings are not for sale in a first spring; they are whenever the frost is told of, and from the first autumn on", () => {
    expect(winterForSale(0, true)).toBe(false);
    for (let t = 0; t < 1; t += 1 / 120) if (frostNear(t, true)) expect(winterForSale(t, true)).toBe(true);
    expect(winterForSale(0.5, true)).toBe(true);
    expect(winterForSale(1.1, false)).toBe(true);
  });
});
