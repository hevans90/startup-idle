import { describe, expect, test } from "bun:test";

import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx } from "../grid";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { lightsOf } from "./lights";

describe("the town's lights", () => {
  test("a lived-in house glows, an empty one is dark; lamps at junctions and along streets", () => {
    const g = createGrid(16, 16);
    fillTerrain(g, 1);
    for (let x = 2; x < 14; x++) g.paved[idx(g, x, 8)] = 1;
    g.paved[idx(g, 6, 9)] = 1;
    for (const x of [4, 5]) commit(g, createHistory(), placeCommand(g, structureDef("kit:intern.t0")!, x, 7, { needsRoad: true })!);
    const [lived, empty] = [...g.structures.values()];
    lived.residents = 2;
    empty.residents = 0;
    const l = lightsOf(g);
    const windows = l.filter((x) => x.kind === "window");
    expect(windows.map((w) => w.x)).toEqual([lived.x]);
    const lamps = l.filter((x) => x.kind === "lamp");
    expect(lamps.some((p) => p.x === 6 && p.y === 8)).toBe(true);
    expect(lamps.length).toBeGreaterThan(2);
    expect(lamps.length).toBeLessThan(12);
  });

  /** A light is put out by its building's id: a sign with none stays lit over a dark street. @see lights.dark */
  test("the sign of a shop in a house is that house's, as its window is: a blackout puts out both", () => {
    const g = createGrid(16, 16);
    fillTerrain(g, 1);
    for (let x = 2; x < 14; x++) g.paved[idx(g, x, 9)] = 1;
    g.structures.set(7, { id: 7, def: "kit:intern.t0", x: 8, y: 8, w: 1, h: 1, residents: 1, shop: "bakery" });
    const l = lightsOf(g);
    const signs = l.filter((x) => x.kind === "sign");
    expect(signs).toHaveLength(1);
    expect(signs[0].id).toBe(7);
    expect(l.find((x) => x.kind === "window")?.id).toBe(7);
  });

  test("Crunch Week: the workplaces lit cold and bright, the houses as they were", () => {
    const g = createGrid(16, 16);
    fillTerrain(g, 1);
    g.structures.set(1, { id: 1, def: "garage", x: 2, y: 2, w: 2, h: 1 });
    g.structures.set(2, { id: 2, def: "kit:intern.t0", x: 8, y: 8, w: 1, h: 1, residents: 1 });
    const lit = (crunch: boolean) => lightsOf(g, crunch).filter((l) => l.kind === "window").map((l) => !!l.crunch);
    expect(lit(false)).toEqual([false, false]);
    expect(lit(true)).toEqual([true, false]);
  });
});
