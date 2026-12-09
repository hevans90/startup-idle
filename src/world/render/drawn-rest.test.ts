import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createGrid, setHeight } from "../grid";
import { cornersHeld, drawnHeight, restCorners, withCorners } from "./drawn";
import { groundMode, setGroundMode } from "./ground-mode";

describe("a big map's kept readings of its surface, let go by the page", () => {
  const was = groundMode();
  beforeAll(() => setGroundMode("smooth"));
  afterAll(() => setGroundMode(was));

  test("a page nothing asks goes after a few turns, one that is asked stays, and what went is worked out the same again", () => {
    const grid = createGrid(300, 300);
    for (let y = 100; y < 110; y++) for (let x = 100; x < 110; x++) setHeight(grid, x, y, 3);
    const read = () => withCorners(grid, 4, () => [drawnHeight(grid, 104, 104), drawnHeight(grid, 104.125, 104.125), drawnHeight(grid, 250, 250)]);
    const first = read();
    const held = cornersHeld();
    expect(held.at).toBeGreaterThanOrEqual(2);
    expect(held.mids).toBeGreaterThanOrEqual(1);
    // (Asked every turn, the near corner's page stays; the far one's goes.)
    for (let i = 0; i < 8; i++) { restCorners(0); withCorners(grid, 4, () => drawnHeight(grid, 104, 104)); }
    expect(cornersHeld().at).toBe(1);
    expect(cornersHeld().mids).toBe(0);
    for (let i = 0; i < 8; i++) restCorners(0);
    expect(cornersHeld().at).toBe(0);
    expect(read()).toEqual(first);
  });
});
