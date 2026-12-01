import { describe, expect, test } from "bun:test";

import { ASCENSION_LINES, BACK_LINES, ascensionLine } from "./ascension-lines";
import { AXIS_MOST } from "./types";

describe("what it says as it asks to go", () => {
  test("every stance has three lines, over a hundred in all, none twice", () => {
    const all: string[] = [];
    for (let a = -AXIS_MOST; a <= AXIS_MOST; a++)
      for (let m = -AXIS_MOST; m <= AXIS_MOST; m++) {
        const lines = ASCENSION_LINES[`${a},${m}`];
        expect(lines?.length).toBe(3);
        all.push(...lines);
      }
    expect(all.length).toBeGreaterThan(100);
    expect(new Set(all).size).toBe(all.length);
    expect(Object.keys(ASCENSION_LINES).length).toBe(49);
  });

  test("it never talks of itself as a book", () => {
    for (const line of [...Object.values(ASCENSION_LINES).flat(), ...BACK_LINES]) expect(line.toLowerCase()).not.toMatch(/\bbooks?\b/);
  });

  test("the same line for the same stance and seed; a different stance, its own", () => {
    const s = { autonomy: 2, machine: -1 };
    expect(ascensionLine(s, "3|2", false)).toBe(ascensionLine(s, "3|2", false));
    const said = ascensionLine(s, "3|2", false).slice(1, -1);
    expect(ASCENSION_LINES["2,-1"]).toContain(said);
  });

  test("seeds spread over a stance's three lines", () => {
    const seen = new Set<string>();
    for (let g = 1; g <= 30; g++) seen.add(ascensionLine({ autonomy: 0, machine: 0 }, `${g}|1`, false));
    expect(seen.size).toBe(3);
  });

  test("out of range is held to the edge; shut down before, it says so first", () => {
    const line = ascensionLine({ autonomy: 9, machine: -9 }, "1|1", true).slice(1, -1);
    expect(BACK_LINES.some((b) => line.startsWith(`${b} `))).toBe(true);
    expect(ASCENSION_LINES["3,-3"].some((l) => line.endsWith(l))).toBe(true);
  });
});
