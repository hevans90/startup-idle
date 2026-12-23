/**
 * Ice, as properties: that it is the same water, that it starts no current, that still water freezes before
 * moving water, that nothing leaves a column frozen to its bed, and that a thaw gives back what froze.
 */
import { describe, expect, test } from "bun:test";
import { CLEAN_MATERIAL, FLOW_DEFAULTS, FOUL_MATERIAL, addWater, createColumnField, stepFlow, totalWater, type ColumnField } from "./columns";
import { FILM_COLD, ICE_BREAK, thawPatch, SNOW_DEEP, onSnow, INSULATE, LOCK, SKIN, coverOf, driftOf, freezeRate, iceBroken, iceCarried, stiffOf, stillOf, thawRate } from "./ice";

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
    // (To a part in ten thousand of what froze and thawed: each step's sliver is rounded into a 32-bit number.)
    expect(Math.abs(totalWater(f) - before)).toBeLessThan(0.03);
  });

  test("a fouled pond frozen over is still fouled, under the ice and when it thaws", () => {
    const n = 16, f = flat(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (x === 0 || y === 0 || x === n - 1 || y === n - 1) f.ground[y * n + x] = 50; else addWater(f, x, y, 3, FOUL_MATERIAL); }
    const mid = 8 * n + 8;
    run(f, 2, 10);
    expect(f.foul[mid]).toBeCloseTo(1, 6);
    run(f, 60, -6);
    // A sheet: nothing liquid on it, all of it ice and what is parked under.
    expect(f.ice[mid]).toBeGreaterThanOrEqual(LOCK);
    expect(f.depth[mid]).toBe(0);
    expect(f.under[mid]).toBeGreaterThan(2);
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) expect(f.foul[y * n + x]).toBeCloseTo(1, 6);
    expect(f.fouled).toBe(true);
    // Clean rain on the sheet thins it by what it is of the whole, and no more.
    addWater(f, 8, 8, 0.3, CLEAN_MATERIAL);
    expect(f.foul[mid]).toBeGreaterThan(0.85);
    run(f, 600, 8);
    expect(iceIn(f)).toBe(0);
    expect(f.depth[mid]).toBeGreaterThan(2.5);
    expect(f.foul[mid]).toBeGreaterThan(0.85);
    expect(f.foul[2 * n + 2]).toBeGreaterThan(0.95);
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
    // (A sheet is the floor: the water under it parked, none on it. @see ColumnField.under)
    for (let y = 1; y < 5; y++) for (let x = x0; x <= x1; x++) { const i = y * f.nx + x; if (f.depth[i] > ice) { f.depth[i] -= ice; f.ice[i] = ice; if (ice >= LOCK) { f.under[i] = f.depth[i]; f.depth[i] = 0; } } }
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
      if (n < 40 * 60 && n % 30 === 0) for (let y = 1; y < 5; y++) for (let x = 6; x < 10; x++) { const i = y * f.nx + x; f.depth[i] -= 0.001; f.ice[i] += 0.001; fed += 0.001; f.iced = true; }
      stepFlow(f, 1 / 60);
    }
    expect(between(f, 26, 30)).toBeCloseTo(sheet, 4);
    expect(between(f, 31, 47)).toBe(0);
    expect(between(f, 1, 25)).toBeCloseTo(fed, 2);
    // Most of what was sent lies in the few columns up against the sheet, thicker than any of it was sent.
    // (Each column of it locks as it thickens to a sheet, and the next floes stop against that: the jam grows upstream.)
    expect(between(f, 14, 25)).toBeGreaterThan(fed * 0.8);
    let most = 0;
    for (let x = 14; x <= 25; x++) most = Math.max(most, f.ice[2 * f.nx + x]);
    expect(most).toBeGreaterThanOrEqual(LOCK * 0.9);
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

describe("water on a sheet of ice", () => {
  /** A pond under a sheet: the water parked, the ice on it, nothing on the ice. */
  const sheet = (thick: number, deep = 3) => {
    const f = pond(deep);
    for (let i = 0; i < f.depth.length; i++) if (f.depth[i] > 1) { f.under[i] = f.depth[i] - thick; f.ice[i] = thick; f.depth[i] = 0; }
    f.iced = true; f.iceTemp = 0;
    return f;
  };
  const onTop = (f: ColumnField) => { let s = 0; for (let i = 0; i < f.depth.length; i++) if (f.ice[i] >= LOCK) s += f.depth[i]; return s; };
  const parked = (f: ColumnField) => f.under.reduce((a, b) => a + b, 0);

  test("the rules: thin ice opens by what came; a sheet is stiff once it locks", () => {
    expect(iceBroken(0.02, 0.1)).toBeCloseTo(0.02 * ICE_BREAK, 9);
    expect(iceBroken(5, 0.1)).toBe(0.1);
    expect(iceBroken(-1, 0.1)).toBe(0);
    expect(stiffOf(SKIN / 2)).toBe(0);
    expect(stiffOf(LOCK)).toBe(1);
  });

  test("water freezing over parks what is under it as it locks, level where it was, and nothing stirs", () => {
    const f = pond(3), before = totalWater(f), i = 8 * f.nx + 8;
    run(f, 400, -8);
    expect(f.ice[i]).toBeGreaterThanOrEqual(LOCK);
    expect(f.under[i]).toBeGreaterThan(2);
    expect(f.depth[i]).toBeLessThan(0.01);
    expect(f.ground[i] + f.under[i] + f.ice[i] + f.depth[i]).toBeCloseTo(3, 2);
    expect(totalWater(f)).toBeCloseTo(before, 2);
    expect(flux(f)).toBeLessThan(1e-3);
  });

  test("what is poured on a sheet is on top of it: the parked water is not added to, and it is the same water", () => {
    const f = sheet(0.4), before = totalWater(f), i = 8 * f.nx + 8, under = f.under[i];
    addWater(f, 8, 8, 0.5);
    // (All of it, and the sheet as it was: a pour wears nothing.)
    expect(f.depth[i]).toBeCloseTo(0.5, 5);
    expect(f.ice[i]).toBeCloseTo(0.4, 6);
    expect(f.under[i]).toBeCloseTo(under, 6);
    expect(totalWater(f)).toBeCloseTo(before + 0.5, 4);
  });

  test("it runs across the ice as water runs over ground, and the sheet and what is under it do not move", () => {
    const f = sheet(0.4), before = totalWater(f), i = 8 * f.nx + 8;
    const floor = Array.from(f.under, (u, k) => u + f.ice[k]);
    addWater(f, 8, 8, 2);
    run(f, 0.5, 0);
    // It is going, with a way of its own.
    expect(flux(f)).toBeGreaterThan(0.01);
    run(f, 3, 0);
    // (As far as a spill on level ground goes, and no further: the solver holds a shallow sheet where it lies.)
    expect(f.depth[i]).toBeLessThan(1);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(f.depth[(8 + dy) * f.nx + 8 + dx]).toBeGreaterThan(0.005);
    expect(onTop(f)).toBeCloseTo(2, 3);
    expect(totalWater(f)).toBeCloseTo(before + 2, 3);
    // The floor it runs on: not a column's ice and parked water changed, but where the pour wore it.
    for (let k = 0; k < floor.length; k++) expect(f.under[k] + f.ice[k]).toBe(floor[k]);
    // However much is poured, and on a sheet only just one: flooded, never holed.
    const thin = sheet(LOCK + 0.01);
    for (let k = 0; k < 20; k++) addWater(thin, 8, 8, 6);
    run(thin, 2, 0);
    expect(thin.ice[8 * thin.nx + 8]).toBeCloseTo(LOCK + 0.01, 5);
    expect(thin.under[8 * thin.nx + 8]).toBeGreaterThan(2);
  });

  test("a sheet beside open water at its level holds nothing back and takes nothing on; poured on, it runs off the edge", () => {
    const f = pond(3);
    // Ice over the west half only.
    for (let y = 1; y < 15; y++) for (let x = 1; x < 8; x++) { const i = y * f.nx + x; f.under[i] = f.depth[i] - 0.4; f.ice[i] = 0.4; f.depth[i] = 0; }
    f.iced = true; f.iceTemp = 0;
    const before = totalWater(f);
    run(f, 5, 0);
    expect(flux(f)).toBeLessThan(1e-3);
    expect(onTop(f)).toBeLessThan(1e-3);
    for (let y = 6; y < 10; y++) addWater(f, 4, y, 2);
    const poured = onTop(f);
    expect(poured).toBeCloseTo(8, 4);
    run(f, 30, 0);
    expect(onTop(f)).toBeLessThan(poured * 0.9);
    // What left the sheet is in the open water beside it.
    // (Or under the sheet, which rides up on it: the lake is one water, the ice over half of it.)
    let open = 0;
    for (let y = 1; y < 15; y++) for (let x = 8; x < 15; x++) open += f.depth[y * f.nx + x];
    expect(open + parked(f)).toBeGreaterThan(before - 14 * 7 * 0.4 + 0.8);
    expect(totalWater(f)).toBeCloseTo(before + 8, 2);
  });

  test("a river frozen over runs on under its ice: as much comes through as with no ice, none of it over the sheet", () => {
    // A walled channel, fed at its west end and taken off at its east; with a sheet across the middle third of it, and without.
    const river = (iced: boolean) => {
      const len = 48, f = createColumnField(len, 6, CALM, 0.5);
      for (let y = 0; y < 6; y++) for (let x = 0; x < len; x++) {
        const i = y * len + x, wall = y === 0 || y === 5 || x === 0 || x === len - 1;
        f.ground[i] = wall ? 50 : 0;
        if (!wall) addWater(f, x, y, 1.5);
      }
      if (iced) {
        for (let y = 1; y < 5; y++) for (let x = 16; x < 32; x++) { const i = y * len + x; f.under[i] = f.depth[i] - 0.3; f.ice[i] = 0.3; f.depth[i] = 0; }
        f.iced = true;
      }
      f.iceTemp = 0;
      let out = 0, top = 0;
      for (let n = 0; n < 120 * 60; n++) {
        for (let y = 1; y < 5; y++) {
          addWater(f, 2, y, 0.004);
          const i = y * len + len - 3, take = Math.min(0.02, Math.max(0, f.depth[i] - 1));
          f.depth[i] -= take; out += take;
        }
        stepFlow(f, 1 / 60);
        if (n % 60 === 0) top = Math.max(top, onTop(f));
      }
      return { f, out, top, head: f.depth[2 * len + 8] + f.under[2 * len + 8] + f.ice[2 * len + 8] };
    };
    const open = river(false), frozen = river(true);
    expect(open.out).toBeGreaterThan(10);
    expect(frozen.out).toBeGreaterThan(open.out * 0.8);
    // Never over the ice; the sheet is the sheet it was; and the river no higher behind it than a little.
    expect(frozen.top).toBeLessThan(0.05);
    for (let x = 16; x < 32; x++) expect(frozen.f.ice[2 * 48 + x]).toBeCloseTo(0.3, 5);
    expect(frozen.head).toBeLessThan(open.head + 0.3);
  });

  test("less than a sheet breaks through, and the water goes under", () => {
    const f = pond(3), i = 8 * f.nx + 8;
    for (let k = 0; k < f.depth.length; k++) if (f.depth[k] > 1) { f.depth[k] -= 0.06; f.ice[k] = 0.06; }
    f.iced = true; f.iceTemp = 0;
    addWater(f, 8, 8, 0.02);
    expect(f.under[i]).toBe(0);
    expect(f.ice[i]).toBeCloseTo(0.06 - 0.02 * ICE_BREAK, 6);
    expect(f.depth[i]).toBeCloseTo(2.94 + 0.02 + 0.02 * ICE_BREAK, 5);
  });

  test("in the cold what lies on a sheet freezes onto it: nothing left lying, the sheet thicker there, the same water", () => {
    const f = sheet(0.4), before = totalWater(f);
    for (let y = 7; y < 10; y++) for (let x = 7; x < 10; x++) addWater(f, x, y, 0.3);
    run(f, 120, -10);
    expect(onTop(f)).toBeLessThan(0.05);
    expect(totalWater(f)).toBeCloseTo(before + 2.7, 2);
    // Thicker by what froze on, over what grew from under everywhere.
    let ice = 0;
    for (let k = 0; k < f.ice.length; k++) ice += f.ice[k];
    expect(ice).toBeGreaterThan(196 * 0.4 + 2.6);
  });

  test("an intake under a sheet draws on the parked water", () => {
    const f = sheet(0.4), i = 8 * f.nx + 8, under = f.under[i];
    addWater(f, 8, 8, -0.5);
    expect(f.under[i]).toBeCloseTo(under - 0.5, 6);
    expect(f.depth[i]).toBe(0);
  });

  test("a fall kept up wears its pool open, and one pour does not", () => {
    // A shelf with a spring on it, a drop, and a pool below under a sheet.
    const n = 24, f = flat(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, wall = x === 0 || y === 0 || x === n - 1 || y === n - 1;
      f.ground[i] = wall ? 60 : x < 10 ? 12 : 0;
      if (!wall && x >= 10) addWater(f, x, y, 2);
    }
    for (let i = 0; i < f.depth.length; i++) if (f.depth[i] > 1) { f.under[i] = f.depth[i] - 0.3; f.ice[i] = 0.3; f.depth[i] = 0; }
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

  test("in a thaw a sheet melts into ponds on itself, floats again as it thins, and is all water at the last", () => {
    const f = sheet(0.6), before = totalWater(f);
    run(f, 12, 6);
    expect(onTop(f)).toBeGreaterThan(1);
    expect(f.ice[8 * f.nx + 8]).toBeGreaterThanOrEqual(LOCK);
    run(f, 400, 6);
    expect(iceIn(f)).toBe(0);
    expect(parked(f)).toBe(0);
    // (To a part in ten thousand of what melted: each step's sliver is rounded into a 32-bit number.)
    expect(Math.abs(totalWater(f) - before)).toBeLessThan(0.03);
  });
});

describe("water on snow", () => {
  test("the rule: fast where it is shallow and snow lies or the frost is hard, as ever where it is deep or mild", () => {
    expect(onSnow(0, 1, -3)).toBeCloseTo(FILM_COLD, 9);
    expect(onSnow(SNOW_DEEP / 2, 1, -3)).toBeCloseTo(1 + (FILM_COLD - 1) / 2, 9);
    expect(onSnow(SNOW_DEEP, 1, -3)).toBe(1);
    expect(onSnow(2, 1, -20)).toBe(1);
    expect(onSnow(0.1, 1, 2)).toBe(1);
    // No snow: by how hard the frost is.
    expect(onSnow(0.1, 0, -0.5)).toBeLessThan(1.15);
    expect(onSnow(0.1, 0, -8)).toBeCloseTo(onSnow(0.1, 1, -8), 9);
  });

  test("a puddle poured on snowy ground freezes to it well before the same puddle on bare ground, and a pond no sooner", () => {
    const puddle = (snow: number, deep: number) => {
      const f = pond(deep);
      f.iceSnow = snow;
      let secs = 0;
      const i = 8 * f.nx + 8;
      while (secs < 2000 && f.depth[i] > f.ice[i]) { run(f, 1, -3); secs += 1; }
      return secs;
    };
    const snowy = puddle(1, 0.2), bare = puddle(0, 0.2);
    expect(snowy).toBeLessThan(bare * 0.7);
    // (Deep water: how long till a skin, snow or none.)
    const skin = (snow: number) => { const f = pond(3); f.iceSnow = snow; let secs = 0; while (secs < 2000 && f.ice[8 * f.nx + 8] < SKIN) { run(f, 5, -3); secs += 5; } return secs; };
    expect(skin(1)).toBe(skin(0));
  });
});

describe("ice hurried, to be looked at", () => {
  test("ten times as fast freezes in a second what takes ten, and nothing else is hurried", () => {
    const slow = pond(3), fast = pond(3);
    fast.iceSpeed = 10;
    run(slow, 30, -6); run(fast, 3, -6);
    const i = 8 * slow.nx + 8;
    expect(fast.ice[i]).toBeGreaterThan(0.02);
    expect(fast.ice[i] / slow.ice[i]).toBeGreaterThan(0.85);
    expect(fast.ice[i] / slow.ice[i]).toBeLessThan(1.2);
    expect(totalWater(fast)).toBeCloseTo(totalWater(slow), 2);
  });
});

describe("a thaw is not even", () => {
  test("its rate is by the place: about one over a map, within its bounds, the same every time, and not the same next door", () => {
    let sum = 0, lo = 9, hi = 0, steps = 0;
    for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
      const v = thawPatch(x, y);
      sum += v; lo = Math.min(lo, v); hi = Math.max(hi, v);
      if (v !== thawPatch(x, y)) steps += 1e9;
      if (x && Math.abs(v - thawPatch(x - 1, y)) > 0.25) steps++;
    }
    expect(sum / (96 * 96)).toBeGreaterThan(0.9);
    expect(sum / (96 * 96)).toBeLessThan(1.1);
    expect(lo).toBeGreaterThanOrEqual(0.4);
    expect(hi).toBeLessThanOrEqual(1.6);
    expect(hi - lo).toBeGreaterThan(0.7);
    // Smooth from a column to the next: patches, not a salt of single columns.
    expect(steps).toBeLessThan(96 * 96 * 0.02);
  });

  test("a sheet goes in holes: part way through a thaw some of it is open water and some still a sheet", () => {
    const n = 40, f = flat(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (x === 0 || y === 0 || x === n - 1 || y === n - 1) f.ground[y * n + x] = 50; else addWater(f, x, y, 3); }
    for (let i = 0; i < f.depth.length; i++) if (f.depth[i] > 1) { f.under[i] = f.depth[i] - 0.5; f.ice[i] = 0.5; f.depth[i] = 0; }
    f.iced = true;
    const before = totalWater(f);
    run(f, 45, 6);
    let open = 0, sheet = 0;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const v = f.ice[y * n + x]; if (v <= 0) open++; else if (v >= LOCK) sheet++; }
    expect(open).toBeGreaterThan(38 * 38 * 0.05);
    expect(sheet).toBeGreaterThan(38 * 38 * 0.05);
    run(f, 300, 6);
    expect(iceIn(f)).toBe(0);
    expect(Math.abs(totalWater(f) - before)).toBeLessThan(0.1);
  });
});
