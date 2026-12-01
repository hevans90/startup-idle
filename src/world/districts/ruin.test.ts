import { afterEach, describe, expect, test } from "bun:test";

import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { useGenerationStore } from "../../state/generation.store";
import { useWorldStore } from "../../state/world.store";
import { createGrid, fillTerrain } from "../grid";
import { foundRuin } from "./head-start";

afterEach(() => resetAllGameStores());

describe("the last Lattice, ruined", () => {
  test("stands on the first map after an Ascension, finished, once — and on no other", () => {
    const g = createGrid(40, 40);
    fillTerrain(g, 1);
    useWorldStore.getState().loadGrid(g, [null]);
    const ruins = () => [...useWorldStore.getState().grid.structures.values()].filter((s) => s.def === "lattice-ruin");
    // No Ascension yet: nothing.
    expect(foundRuin()).toBe(false);
    expect(ruins()).toHaveLength(0);
    useGenerationStore.setState({ ruin: true });
    expect(foundRuin()).toBe(true);
    expect(ruins()).toHaveLength(1);
    expect(ruins()[0].build).toBeUndefined();
    // The next company's map: none.
    expect(foundRuin()).toBe(false);
    expect(ruins()).toHaveLength(1);
  });
});
