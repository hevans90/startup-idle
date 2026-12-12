import { describe, expect, test } from "bun:test";

import { STAGES, faceSeconds, seeded } from "./breach-art";
import { SCENE_H, SCENE_W, sceneFrame } from "./breach-scenes";

const frame = (stage: number, k: number) => sceneFrame({ stage, t: k * faceSeconds(stage), of: faceSeconds(stage), dice: seeded(stage * 31 + Math.round(k * 100)) });
const ink = (rows: string[]) => rows.join("").replace(/ /g, "").length;

describe("what is seen when the wall is down", () => {
  test("every time, a full screen of characters, the same size, whenever it is asked", () => {
    for (let s = 1; s <= STAGES; s++) for (const k of [0, 0.1, 0.33, 0.5, 0.77, 0.99, 1.04]) {
      const rows = frame(s, k);
      expect(rows.length).toBe(SCENE_H);
      for (const row of rows) expect(row.length).toBe(SCENE_W);
    }
  });

  test("no two times are the same scene, and each has something in it by its end", () => {
    const ends = Array.from({ length: STAGES }, (_, i) => frame(i + 1, 0.9));
    for (const rows of ends) expect(ink(rows)).toBeGreaterThan(80);
    for (let a = 0; a < STAGES; a++) for (let b = a + 1; b < STAGES; b++) {
      let same = 0;
      for (let r = 0; r < SCENE_H; r++) for (let c = 0; c < SCENE_W; c++) if (ends[a][r][c] === ends[b][r][c]) same++;
      expect(same / (SCENE_W * SCENE_H)).toBeLessThan(0.97);
    }
  });

  test("each changes as it goes; and the last opens on nothing, and ends with it filling the screen", () => {
    for (let s = 1; s <= STAGES; s++) expect(frame(s, 0.15).join("\n")).not.toBe(frame(s, 0.9).join("\n"));
    expect(ink(frame(STAGES, 0))).toBe(0);
    expect(ink(frame(STAGES, 1.02))).toBeGreaterThan(ink(frame(STAGES, 0.3)) * 4);
  });

  test("it says what it is looking at, and then corrects itself", () => {
    expect(frame(1, 0.7).join("\n")).toContain("ONE OBJECT. AT REST.");
    expect(frame(1, 0.99).join("\n")).toContain("THE CONTACT IS NOT THE OBJECT.");
    expect(frame(5, 0.99).join("\n")).toContain("THESE WERE NOT STARS.");
    expect(frame(9, 0.95).join("\n")).toContain("YOU ARE HERE");
    expect(frame(8, 0.02).join("\n")).toContain("[ MERGING ]");
    expect(frame(8, 0.9).join("\n")).toContain("APPROVED BY: YOU.");
  });
});
