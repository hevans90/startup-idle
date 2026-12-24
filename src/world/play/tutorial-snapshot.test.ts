import { describe, expect, test } from "bun:test";

import { YEAR_SECONDS } from "../calendar";
import { MAIN_SEWER, createGrid } from "../grid";
import { weatherAt } from "../weather";
import { frostNear, waterMainTiles } from "./tutorial-snapshot";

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
});
