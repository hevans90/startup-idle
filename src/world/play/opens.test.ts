import { describe, expect, test } from "bun:test";

import { clickTakesOver, opensSomething, takesOver } from "./opens";

describe("what on the map can be clicked", () => {
  test("a finished building that opens something, and the Data Centre", () => {
    expect(opensSomething("garage", undefined)).toBe(true);
    expect(opensSomething("hq", undefined)).toBe(true);
    expect(opensSomething("datacentre", undefined)).toBe(true);
  });

  test("not one still building, nor one that opens nothing, nor a house", () => {
    expect(opensSomething("datacentre", { done: 1, need: 100 })).toBe(false);
    expect(opensSomething("townhall", undefined)).toBe(false);
    expect(opensSomething("kit:intern.t0", undefined)).toBe(false);
  });

  test("takes the click from every tool but the one for pulling buildings down", () => {
    expect(clickTakesOver("paintRoad")).toBe(true);
    expect(clickTakesOver("placeStructure")).toBe(true);
    expect(clickTakesOver("inspect")).toBe(true);
    expect(clickTakesOver("demolish")).toBe(false);
  });

  test("with a tool in hand, only on its own plot: the ground its walls stand in front of can be built on", () => {
    const hq = { def: "hq", x: 10, y: 10, w: 5, h: 3 };
    expect(takesOver("placeStructure", hq, { x: 12, y: 11 })).toBe(true);
    expect(takesOver("placeStructure", hq, { x: 7, y: 6 })).toBe(false);
    expect(takesOver("paintRoad", hq, { x: 10, y: 9 })).toBe(false);
    // Looking, all of it: roof and wall.
    expect(takesOver("inspect", hq, { x: 7, y: 6 })).toBe(true);
    expect(takesOver("inspect", hq, null)).toBe(true);
    expect(takesOver("demolish", hq, { x: 12, y: 11 })).toBe(false);
  });
});
