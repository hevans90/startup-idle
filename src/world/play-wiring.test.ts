import { describe, expect, test } from "bun:test";

import { agentsARack } from "../game/agents";
import { useGenerationStore } from "../state/generation.store";
import { useWorldStore } from "../state/world.store";
import { commit, createHistory } from "./edit/commands";
import { createGrid, fillTerrain } from "./grid";
import { projectReader } from "./play-wiring";
import { structureDef } from "./structures/def";
import { placeCommand } from "./structures/place";

describe("what the economy reads of the map", () => {
  test("the racks' room follows how many agents a rack runs, with nothing built or taken down", () => {
    const g = createGrid(12, 12);
    fillTerrain(g, 1);
    for (const x of [2, 4, 6]) commit(g, createHistory(), placeCommand(g, structureDef("rack")!, x, 2)!);
    const machine = useGenerationStore.getState().machine;
    useWorldStore.setState({ grid: g });
    try {
      const read = projectReader();
      const each = agentsARack(), before = read().racks;
      expect(before.powered + before.unpowered).toBe(3 * each);
      // Rack Density, a ring of it: one more agent a rack, and the map as it was.
      useGenerationStore.setState({ machine: [...(machine ?? []), "machine_rack-density_1"] });
      expect(agentsARack()).toBe(each + 1);
      const after = read().racks;
      expect(after.powered + after.unpowered).toBe(3 * (each + 1));
    } finally {
      useGenerationStore.setState({ machine });
    }
  });
});
