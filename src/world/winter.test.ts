import { afterEach, describe, expect, test } from "bun:test";

import { createGrid, type Structure } from "./grid";
import { MOOD, moodsOf } from "./agents/mood";
import { commuteFactor } from "./agents/commute";
import {
  COLD_WORK, HEAT_REACH, PLOUGH_REACH, SNOW_SLOW, boilerUpkeep, coldDesksAway, isCold, ploughedCells, setLit, setWinter, snowCommute, stepHeat, winterNow,
} from "./winter";

/** A grid with these structures on it, by id. */
function town(list: Partial<Structure>[]) {
  const g = createGrid(60, 60);
  list.forEach((s, k) => g.structures.set(k + 1, { id: k + 1, x: 0, y: 0, w: 1, h: 1, def: "kit:intern.t0", ...s } as Structure));
  return g;
}
const at = (g: ReturnType<typeof town>, id: number) => g.structures.get(id)!;

afterEach(() => { setWinter(null, 0); setLit(true); });

describe("heating", () => {
  test("a home is cold only while it freezes, and only out of a boiler house's reach", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }, { x: 40, y: 40, residents: 2 }, { def: "boiler", x: 5 + HEAT_REACH, y: 5, w: 2, h: 2 }]);
    expect(isCold(g, at(g, 1))).toBe(false);
    setWinter(-3, 0);
    expect(isCold(g, at(g, 1))).toBe(false);
    expect(isCold(g, at(g, 2))).toBe(true);
    expect(isCold(g, at(g, 3))).toBe(false);
    // A boiler house going up warms nobody yet.
    at(g, 3).build = {} as never; g.rev++;
    expect(isCold(g, at(g, 1))).toBe(true);
  });

  test("freezing comes in at nought and goes at a degree over, so a day at nought is one or the other", () => {
    setWinter(0.5, 0);
    expect(winterNow().cold).toBe(false);
    setWinter(-0.1, 0);
    setWinter(0.5, 0);
    expect(winterNow().cold).toBe(true);
    setWinter(1.2, 0);
    expect(winterNow().cold).toBe(false);
  });

  test("the cold costs a home's mood", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }]);
    const parts = (cold: boolean) => moodsOf(g, new Map(), new Map(), new Set(), new Set(), undefined, 0, undefined, undefined, undefined, new Set(), undefined, null, () => cold).get(1)!;
    expect(parts(true).parts).toContainEqual({ why: "no heating", points: MOOD.cold });
    expect(parts(true).total).toBe(parts(false).total + MOOD.cold);
  });

  test("a cold workplace keeps a share of who sits there from work", () => {
    const g = town([{ def: "garage", x: 5, y: 5, w: 2, h: 2 }]);
    const desks = new Map([[1, { used: 10 }]]);
    expect(coldDesksAway(g, desks, () => "intern")).toEqual({});
    setWinter(-5, 0);
    expect(coldDesksAway(g, desks, () => "intern")).toEqual({ intern: 10 * COLD_WORK });
  });

  test("the boilers burn money while it freezes, and go out when it cannot be paid", () => {
    const g = town([{ def: "boiler", x: 5, y: 5, w: 2, h: 2 }, { def: "boiler", x: 20, y: 5, w: 2, h: 2 }, { x: 4, y: 4, residents: 1 }]);
    let paid = 0;
    stepHeat(g, 1, (c) => { paid += c; return true; }, 1000);
    expect(paid).toBe(0);
    setWinter(-5, 0);
    stepHeat(g, 2, (c) => { paid += c; return true; }, 1000);
    expect(paid).toBeCloseTo(boilerUpkeep(1000) * 2 * 2);
    expect(isCold(g, at(g, 3))).toBe(false);
    stepHeat(g, 1, () => false, 1000);
    expect(winterNow().lit).toBe(false);
    expect(isCold(g, at(g, 3))).toBe(true);
  });
});

describe("snow on the roads", () => {
  test("slows a commute by how much lies, but not on roads a depot clears", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }, { x: 50, y: 50, residents: 2 }, { def: "depot", x: 5 + PLOUGH_REACH, y: 5, w: 2, h: 2 }]);
    setWinter(-2, 1);
    expect(snowCommute(g, at(g, 1))).toBe(1);
    expect(snowCommute(g, at(g, 2))).toBeCloseTo(1 - SNOW_SLOW);
    setWinter(-2, 0);
    expect(snowCommute(g, at(g, 2))).toBe(1);
  });

  test("takes its share off the work a home's commute gives", () => {
    const g = town([{ x: 50, y: 50, residents: 4 }]);
    const commutes = new Map([[1, { tiles: 3, eff: 1, to: 2 }]]);
    const before = commuteFactor(g, commutes, { intern: 4 }, {}).intern!;
    setWinter(-2, 1);
    expect(commuteFactor(g, commutes, { intern: 4 }, {}).intern).toBeCloseTo(before * (1 - SNOW_SLOW));
  });

  test("a depot clears the cells within its reach, the same array till something changes", () => {
    const g = town([{ def: "depot", x: 20, y: 20, w: 2, h: 2 }]);
    const a = ploughedCells(g)!;
    expect(a[20 * 60 + 20 - PLOUGH_REACH]).toBe(1);
    expect(a[20 * 60 + 20 - PLOUGH_REACH - 1]).toBe(0);
    expect(a[(21 + PLOUGH_REACH) * 60 + 21 + PLOUGH_REACH]).toBe(1);
    g.rev++;
    expect(ploughedCells(g)).toBe(a);
    expect(ploughedCells(town([]))).toBeNull();
  });
});
