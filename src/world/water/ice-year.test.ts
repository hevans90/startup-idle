/**
 * Ice against the weather there is: over three years of it, a still pond is covered for most of each winter, the
 * middle of a river freezes over only in the depth of it, fast water never more than skims, and nothing is frozen
 * from spring to autumn.
 * (The rates alone, a second at a time, at a fixed speed of water: what the solver does with them is its own test.)
 */
import { describe, expect, test } from "bun:test";
import { YEAR_SECONDS } from "../calendar";
import { weatherAt } from "../weather";
import { SKIN, coverOf, freezeRate, thawRate } from "../../fluid/ice";

/** Ice through `years` at a speed of water, a second at a time: the share of each season's seconds it covers, and the most there was. */
function through(years: number, speed: number, deep: number) {
  let ice = 0, most = 0;
  const cover = [0, 0, 0, 0], of = [0, 0, 0, 0], perWinter: number[] = [];
  let winter = 0, winterOf = 0;
  for (let s = 0; s < years * YEAR_SECONDS; s++) {
    const t = s / YEAR_SECONDS, temp = weatherAt(t).temp, y = t - Math.floor(t), season = Math.floor(y * 4);
    if (temp < 0) ice = Math.min(deep, ice + freezeRate(temp, speed, ice));
    else ice = Math.max(0, ice - thawRate(temp, speed));
    if (ice > most) most = ice;
    const c = coverOf(ice);
    cover[season] += c; of[season]++;
    if (season === 3) { winter += c; winterOf++; } else if (winterOf) { perWinter.push(winter / winterOf); winter = 0; winterOf = 0; }
  }
  if (winterOf) perWinter.push(winter / winterOf);
  return { share: cover.map((c, k) => c / of[k]), most, perWinter };
}

describe("ice over three years of the weather", () => {
  test("a still pond is covered for most of each winter, and never in summer", () => {
    const pond = through(3, 0, 2);
    for (const w of pond.perWinter) expect(w).toBeGreaterThan(0.75);
    expect(pond.share[1]).toBe(0);
    expect(pond.share[0]).toBeLessThan(0.2);
    // Thick enough to stand on the shallows' beds, and a lake keeps its water under it.
    expect(pond.most).toBeGreaterThan(0.5);
    expect(pond.most).toBeLessThan(1.5);
  });
  test("a river's middle freezes over in the depth of winter, later and thinner than a pond; fast water never more than skims", () => {
    const pond = through(3, 0, 2), river = through(3, 0.6, 2), race = through(3, 1.1, 2);
    // Some ice on it for part of each winter, and less of each than a pond has.
    river.perWinter.forEach((w, k) => { expect(w).toBeGreaterThan(0.2); expect(w).toBeLessThan(pond.perWinter[k]); });
    expect(river.most).toBeGreaterThan(SKIN);
    expect(river.most).toBeLessThan(pond.most * 0.5);
    expect(river.share[1]).toBe(0);
    expect(river.share[0]).toBeLessThan(0.01);
    expect(race.most).toBeLessThan(SKIN);
    // And slower water sooner and thicker.
    const slow = through(3, 0.15, 2);
    expect(slow.most).toBeGreaterThan(river.most);
  });
});
