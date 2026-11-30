/**
 * Ice, as properties: that it is the same water, that it starts no current, that still water freezes before
 * moving water, that nothing leaves a column frozen to its bed, and that a thaw gives back what froze.
 */
import { describe, expect, test } from "bun:test";
import { FLOW_DEFAULTS, addWater, createColumnField, stepFlow, totalWater, type ColumnField } from "./columns";
import { FILM_COLD, FILM_MIN, ICE_BREAK, INSULATE, LOCK, SKIN, WEAR, coverOf, driftOf, filmFreeze, filmMoved, freezeRate, iceBroken, iceCarried, stiffOf, stillOf, thawRate } from "./ice";

const CALM = { ...FLOW_DEFAULTS, wind: 0 };
const flat = (nx = 16, ny = 16) => { const f = createColumnField(nx, ny, CALM, 0.5); f.ground.fill(0); return f; };
const run = (f: ColumnField, seconds: number, temp: number) => { f.iceTemp = temp; for (let n = 0; n < Math.round(seconds * 60); n++) stepFlow(f, 1 / 60); };
const iceIn = (f: ColumnField) => f.ice.reduce((a, b) => a + b, 0);
const flux = (f: ColumnField) => { let m = 0; for (let i = 0; i < f.fx.length; i++) m = Math.max(m, Math.abs(f.fx[i]), Math.abs(f.fy[i])); return m; };
/** A basin with walls round it, filled level. */
const pond = (deep: number, n = 16) => { const f = flat(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (x === 0 || y === 0 || x === n - 1 || y === n - 1) f.ground[y * n + x] = 50; else addWater(f, x, y, deep); } return f; };

describe("how fast ice comes and goes", () => {
  test("none above nought, more the colder, less the faster the water and the thicker the ice", () => {
    expect(freezeRate(1, 0, 0)).toBe(0);
    expect(freezeRate(-6, 0, 0)).toBeCloseTo(2 * freezeRate(-3, 0, 0), 12);
    expect(freezeRate(-3, 1, 0)).toBeLessThan(freezeRate(-3, 0, 0) * 0.05);
    expect(freezeRate(-3, 0, INSULATE)).toBeCloseTo(freezeRate(-3, 0, 0) / 2, 12);
    expect(stillOf(0)).toBe(1);
    expect(thawRate(-1, 0)).toBe(0);
    expect(thawRate(4, 1)).toBeGreaterThan(thawRate(4, 0));
    expect(coverOf(0)).toBe(0); expect(coverOf(SKIN)).toBe(1); expect(coverOf(SKIN / 2)).toBeCloseTo(0.5, 6);
  });
});

describe("ice in the solver", () => {
  test("is the same water: not a drop gained or lost in a freeze and a thaw, and none of it left", () => {
    const f = pond(2);
    const before = totalWater(f);
    run(f, 120, -4);
    expect(iceIn(f)).toBeGreaterThan(1);
    expect(totalWater(f)).toBeCloseTo(before, 2);
    for (let i = 0; i < f.depth.length; i++) expect(f.depth[i]).toBeGreaterThanOrEqual(0);
    run(f, 600, 6);
    expect(iceIn(f)).toBe(0);
    expect(f.iced).toBe(false);
    expect(totalWater(f)).toBeCloseTo(before, 2);
  });

  test("starts no current: a still pond freezing stays still", () => {
    const f = pond(3);
    run(f, 20, 10);
    const calm = flux(f);
    run(f, 120, -5);
    expect(iceIn(f)).toBeGreaterThan(1);
    expect(flux(f)).toBeLessThanOrEqual(calm + 1e-4);
  });

  test("still water is covered while water that runs is not", () => {
    // A channel on a slope, fed at its head; and a pond beside it, walled off.
    const n = 32, f = flat(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      f.ground[i] = y < 8 ? (n - x) * 0.25 : 50;
      if (y >= 12 && y < 28 && x >= 4 && x < 28) { f.ground[i] = 0; }
    }
    for (let y = 12; y < 28; y++) for (let x = 4; x < 28; x++) addWater(f, x, y, 2);
    f.iceTemp = -3;
    for (let k = 0; k < 60 * 90; k++) { for (let y = 1; y < 7; y++) addWater(f, 1, y, 0.02); stepFlow(f, 1 / 60); }
    const pondIce = f.ice[20 * n + 16], streamIce = f.ice[4 * n + 16];
    expect(coverOf(pondIce)).toBe(1);
    expect(streamIce).toBeLessThan(pondIce * 0.5);
  });

  test("shallow water freezes to the bed, and then nothing leaves it", () => {
    const f = pond(0.05);
    run(f, 600, -5);
    const mid = 8 * 16 + 8;
    expect(f.depth[mid]).toBe(0);
    expect(f.ice[mid]).toBeCloseTo(0.05, 4);
    // The wall beside it taken away: ice does not run out.
    const before = f.ice[mid];
    for (let y = 0; y < 16; y++) f.ground[y * 16 + 15] = -5;
    run(f, 30, -5);
    expect(f.ice[mid]).toBeCloseTo(before, 6);
  });
});

describe("drifting ice", () => {
  /** A walled channel `len` long and four wide, deeper at its west end so it runs east; `bed(x)` its ground. */
  const channel = (len = 48, bed = (_x: number) => 0) => {
    const f = createColumnField(len, 6, CALM, 0.5);
    for (let y = 0; y < 6; y++) for (let x = 0; x < len; x++) {
      const i = y * len + x, wall = y === 0 || y === 5 || x === 0 || x === len - 1;
      f.ground[i] = wall ? 50 : bed(x);
      if (!wall) addWater(f, x, y, x < 12 ? 3 : 1.5);
    }
    return f;
  };
  /** Freeze `ice` out of the water of columns x0 to x1, where there is that much. */
  const freeze = (f: ColumnField, x0: number, x1: number, ice: number) => {
    for (let y = 1; y < 5; y++) for (let x = x0; x <= x1; x++) { const i = y * f.nx + x; if (f.depth[i] > ice) { f.depth[i] -= ice; f.ice[i] = ice; } }
    f.iced = true;
  };
  const between = (f: ColumnField, x0: number, x1: number) => { let s = 0; for (let y = 1; y < 5; y++) for (let x = x0; x <= x1; x++) s += f.ice[y * f.nx + x]; return s; };
  const middle = (f: ColumnField) => { let s = 0, m = 0; for (let i = 0; i < f.ice.length; i++) { s += f.ice[i]; m += f.ice[i] * (i % f.nx); } return m / s; };

  test("thin ice moves freely, less as it thickens, and a sheet not at all; none into a sheet", () => {
    expect(driftOf(0)).toBe(1);
    expect(driftOf(LOCK / 2)).toBeCloseTo(0.5, 9);
    expect(driftOf(LOCK)).toBe(0);
    expect(iceCarried(0.5, 0.02, 1, 0)).toBeCloseTo(0.01 * driftOf(0.02), 6);
    expect(iceCarried(0.5, 0.02, 1, LOCK)).toBe(0);
    expect(iceCarried(0.5, LOCK, 1, 0)).toBe(0);
    expect(iceCarried(0.5, 0.02, 0, 0)).toBe(0);
    // Never more than is there, however the water left.
    expect(iceCarried(2, 0.02, 1, 0)).toBeLessThanOrEqual(0.02);
  });

  test("floes go downstream with the water, and are the same ice and the same water", () => {
    const f = channel();
    freeze(f, 14, 20, 0.03);
    const ice = iceIn(f), water = totalWater(f), from = middle(f);
    run(f, 6, 0);
    expect(middle(f)).toBeGreaterThan(from + 1.5);
    expect(iceIn(f)).toBeCloseTo(ice, 3);
    expect(totalWater(f)).toBeCloseTo(water, 2);
    for (let i = 0; i < f.ice.length; i++) expect(f.ice[i]).toBeGreaterThanOrEqual(0);
  });

  test("a sheet stays where it froze, in the same current", () => {
    const f = channel();
    freeze(f, 14, 20, 0.4);
    const was = f.ice.slice();
    run(f, 6, 0);
    expect(Array.from(f.ice)).toEqual(Array.from(was));
  });

  test("floes stop against a sheet across the channel and pile there: none goes through", () => {
    // A river kept running: fed at its head, taken off at its foot.
    const f = channel();
    freeze(f, 26, 30, 0.4);
    const sheet = between(f, 26, 30);
    f.iceTemp = 0;
    let fed = 0;
    for (let n = 0; n < 150 * 60; n++) {
      for (let y = 1; y < 5; y++) { addWater(f, 2, y, 0.02); const i = y * f.nx + f.nx - 3; f.depth[i] = Math.max(0.5, f.depth[i] - 0.02); }
      // Floes sent down it, a little thin ice at a time, for the first forty seconds.
      if (n < 40 * 60 && n % 30 === 0) for (let y = 1; y < 5; y++) { const i = y * f.nx + 8; f.depth[i] -= 0.004; f.ice[i] += 0.004; fed += 0.004; f.iced = true; }
      stepFlow(f, 1 / 60);
    }
    expect(between(f, 26, 30)).toBeCloseTo(sheet, 4);
    expect(between(f, 31, 47)).toBe(0);
    expect(between(f, 1, 25)).toBeCloseTo(fed, 2);
    // Most of what was sent lies in the few columns up against the sheet, thicker than any of it was sent.
    expect(between(f, 22, 25)).toBeGreaterThan(fed * 0.8);
    let most = 0;
    for (let x = 22; x <= 25; x++) most = Math.max(most, f.ice[2 * f.nx + x]);
    expect(most).toBeGreaterThan(0.1);
  });

  test("none goes over a lip: it gathers at the top of the fall", () => {
    const f = channel(48, (x) => (x >= 28 ? -10 : 0));
    freeze(f, 14, 24, 0.03);
    const ice = iceIn(f);
    run(f, 10, 0);
    expect(between(f, 28, 47)).toBe(0);
    expect(iceIn(f)).toBeCloseTo(ice, 3);
    expect(between(f, 24, 27)).toBeGreaterThan(4 * 4 * 0.03);
  });
});

describe("water poured on ice", () => {
  const sheet = (thick: number, deep = 3) => {
    const f = pond(deep);
    for (let i = 0; i < f.depth.length; i++) if (f.depth[i] > 1) { f.depth[i] -= thick; f.ice[i] = thick; }
    f.iced = true; f.iceTemp = 0;
    return f;
  };
  const overIn = (f: ColumnField) => f.over.reduce((a, b) => a + b, 0);

  test("the rules: thin ice opens by what came, a film runs downhill and never past level, and freezes on only where it lies still", () => {
    expect(iceBroken(0.02, 0.1)).toBeCloseTo(0.02 * ICE_BREAK, 9);
    expect(iceBroken(5, 0.1)).toBe(0.1);
    expect(iceBroken(-1, 0.1)).toBe(0);
    expect(stiffOf(SKIN / 2)).toBe(0);
    expect(stiffOf(LOCK)).toBe(1);
    expect(filmMoved(0.5, 1, 1, 1 / 60)).toBe(0);
    expect(filmMoved(0.5, 1, 2, 1 / 60)).toBe(0);
    expect(filmMoved(FILM_MIN, 2, 1, 1 / 60)).toBe(0);
    expect(filmMoved(1, 2, 1, 1 / 60)).toBeGreaterThan(0);
    expect(filmMoved(1, 2, 1, 1)).toBeLessThanOrEqual(0.25);
    expect(filmMoved(1, 1.01, 1, 1)).toBeLessThanOrEqual(0.0025 + 1e-9);
    expect(filmFreeze(3, 0)).toBe(0);
    expect(filmFreeze(-5, 0)).toBeCloseTo(FILM_COLD * freezeRate(-5, 0, 0), 12);
    expect(filmFreeze(-5, 0.6)).toBeLessThan(filmFreeze(-5, 0) * 0.01);
  });

  test("on a sheet it lies on top: the water under is not added to, nor the sheet opened, and it is the same water", () => {
    const f = sheet(0.4), before = totalWater(f), i = 8 * f.nx + 8, under = f.depth[i];
    addWater(f, 8, 8, 0.5);
    expect(f.over[i]).toBeCloseTo(0.5 * (1 + WEAR), 5);
    expect(f.ice[i]).toBeCloseTo(0.4 - 0.5 * WEAR, 5);
    expect(f.depth[i]).toBeCloseTo(under, 5);
    expect(f.overed).toBe(true);
    expect(totalWater(f)).toBeCloseTo(before + 0.5, 4);
    // Taking water off a column pours nothing on it.
    addWater(f, 4, 4, -0.2);
    expect(f.over[4 * f.nx + 4]).toBe(0);
  });

  test("it runs out across the ice, and the water under the sheet does not stir", () => {
    const f = sheet(0.4), before = totalWater(f), i = 8 * f.nx + 8;
    run(f, 2, 0);
    const still = flux(f), was = Array.from(f.depth, (d, k) => d + f.ice[k]);
    addWater(f, 8, 8, 2);
    run(f, 3, 0);
    expect(f.over[i]).toBeLessThan(0.5);
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) expect(f.over[(8 + dy) * f.nx + 8 + dx]).toBeGreaterThan(0.01);
    expect(overIn(f)).toBeCloseTo(2 * (1 + WEAR), 3);
    expect(totalWater(f)).toBeCloseTo(before + 2, 3);
    // Under it: no current the pour started, and no column's water and ice moved but where the pour wore it.
    expect(flux(f)).toBeLessThanOrEqual(still + 1e-3);
    let moved = 0;
    for (let k = 0; k < was.length; k++) if (k !== i) moved = Math.max(moved, Math.abs(f.depth[k] + f.ice[k] - was[k]));
    expect(moved).toBeLessThan(0.02);
  });

  test("off the edge of the sheet it pours into the open water", () => {
    const f = pond(3);
    // Ice over the west half only.
    for (let y = 1; y < 15; y++) for (let x = 1; x < 8; x++) { const i = y * f.nx + x; f.depth[i] -= 0.4; f.ice[i] = 0.4; }
    f.iced = true; f.iceTemp = 0;
    const before = totalWater(f);
    for (let y = 6; y < 10; y++) addWater(f, 6, y, 2);
    const poured = overIn(f);
    expect(poured).toBeGreaterThan(8);
    run(f, 20, 0);
    expect(overIn(f)).toBeLessThan(poured * 0.6);
    expect(totalWater(f)).toBeCloseTo(before + 8, 2);
    // None of it lies on the open water.
    for (let y = 1; y < 15; y++) for (let x = 9; x < 15; x++) expect(f.over[y * f.nx + x]).toBe(0);
  });

  test("less than a sheet breaks through, and the water goes under", () => {
    const f = sheet(0.1), i = 8 * f.nx + 8;
    addWater(f, 8, 8, 0.02);
    expect(f.over[i]).toBe(0);
    expect(f.ice[i]).toBeCloseTo(0.1 - 0.02 * ICE_BREAK, 6);
    expect(f.depth[i]).toBeCloseTo(2.9 + 0.02 + 0.02 * ICE_BREAK, 5);
  });

  test("in the cold it freezes on: nothing left lying, the sheet thicker where it was poured, the same water", () => {
    const f = sheet(0.4), before = totalWater(f);
    for (let y = 7; y < 10; y++) for (let x = 7; x < 10; x++) addWater(f, x, y, 0.3);
    run(f, 240, -10);
    expect(overIn(f)).toBeLessThan(0.05);
    expect(f.ice[8 * f.nx + 8]).toBeGreaterThan(f.ice[2 * f.nx + 2]);
    expect(totalWater(f)).toBeCloseTo(before + 2.7, 2);
  });

  test("a fall kept up wears its pool open, and one pour does not", () => {
    // A shelf with a spring on it, a drop, and a pool below under a sheet.
    const n = 24, f = flat(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, wall = x === 0 || y === 0 || x === n - 1 || y === n - 1;
      f.ground[i] = wall ? 60 : x < 10 ? 12 : 0;
      if (!wall && x >= 10) addWater(f, x, y, 2);
    }
    for (let i = 0; i < f.depth.length; i++) if (f.depth[i] > 1) { f.depth[i] -= 0.3; f.ice[i] = 0.3; }
    f.iced = true; f.iceTemp = 0;
    const foot = () => { let m = 1; for (let y = 9; y < 15; y++) for (let x = 10; x <= 13; x++) m = Math.min(m, f.ice[y * n + x]); return m; };
    for (let s = 0; s < 2 * 60; s++) { for (let y = 8; y < 16; y++) addWater(f, 5, y, 0.01); stepFlow(f, 1 / 60); }
    expect(foot()).toBeGreaterThanOrEqual(LOCK);
    for (let s = 0; s < 60 * 60; s++) { for (let y = 8; y < 16; y++) addWater(f, 5, y, 0.01); stepFlow(f, 1 / 60); }
    expect(foot()).toBeLessThan(0.03);
    // Far from it, the sheet is as it was.
    let far = 0;
    for (let y = 9; y < 15; y++) far += f.ice[y * n + 21];
    expect(far).toBeCloseTo(6 * 0.3, 1);
    // And one pour on a sheet: flooded, not holed.
    const g = sheet(0.6);
    addWater(g, 8, 8, 2);
    run(g, 5, 0);
    expect(g.ice[8 * g.nx + 8]).toBeGreaterThanOrEqual(LOCK);
  });

  test("in a thaw a sheet melts into ponds on itself, which go through as it thins: all of it water again", () => {
    const f = sheet(0.6), before = totalWater(f);
    run(f, 12, 6);
    expect(overIn(f)).toBeGreaterThan(1);
    expect(f.ice[8 * f.nx + 8]).toBeGreaterThanOrEqual(LOCK);
    run(f, 400, 6);
    expect(overIn(f)).toBe(0);
    expect(iceIn(f)).toBe(0);
    expect(f.overed).toBe(false);
    // (To a part in ten thousand of what melted: each step's sliver is rounded into a 32-bit number, twice.)
    expect(Math.abs(totalWater(f) - before)).toBeLessThan(0.03);
  });
});
