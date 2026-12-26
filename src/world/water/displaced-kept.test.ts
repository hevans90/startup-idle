/** WATER MOVED OUT OF THE WAY keeps what is in it, and water with nothing under it falls. @see syncSlots, displace */
import { describe, expect, test } from "bun:test";

import { totalWater } from "../../fluid/columns";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx } from "../grid";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { DECK_SLOT, createWaterField, setWaterEdge, syncGround } from "./field";
import { foulingIn } from "./pollution";

/** A map with a pond across the middle, fouled to `strength`. */
const pond = (strength: number) => {
  const g = createGrid(24, 24);
  fillTerrain(g, 1);
  for (let y = 6; y < 18; y++) for (let x = 6; x < 18; x++) g.pool[idx(g, x, y)] = 3;
  const f = createWaterField(g);
  setWaterEdge(f, false);
  const c = f.columns;
  for (let i = 0; i < c.depth.length; i++) if (c.depth[i] > 0) c.foul[i] = strength;
  c.fouled = true;
  return { g, f };
};

describe("water moved out of the way", () => {
  for (const strength of [0, 0.4, 0.8, 1]) test(`fouled to ${strength}, it is as fouled after a building is put in it`, () => {
    const { g, f } = pond(strength);
    const water = totalWater(f.columns), foul = foulingIn(f);
    commit(g, createHistory(), placeCommand(g, structureDef("studio")!, 10, 10)!);
    syncGround(f, g);
    expect(totalWater(f.columns)).toBeCloseTo(water, 2);
    // (Within a column or two's worth: each is given it whole or clean.)
    expect(Math.abs(foulingIn(f) - foul)).toBeLessThan(1);
  });

  test("on a bridge taken down, it falls to the ground under it", () => {
    const g = createGrid(12, 12);
    fillTerrain(g, 1);
    const t = idx(g, 5, 5);
    g.deck[t] = 1; g.deckZ[t] = 8; g.deckPool[t] = 2;
    const f = createWaterField(g), c = f.columns;
    const deck = () => { let d = 0; for (let i = DECK_SLOT * c.cells; i < (DECK_SLOT + 1) * c.cells; i++) d += c.depth[i]; return d; };
    const had = totalWater(c);
    expect(deck()).toBeGreaterThan(0);
    g.deck[t] = 0; g.deckZ[t] = 0;
    syncGround(f, g);
    expect(deck()).toBe(0);
    expect(totalWater(c)).toBeCloseTo(had, 4);
  });
});
