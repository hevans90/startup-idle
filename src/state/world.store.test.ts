/**
 * Store-level tests for the editor.
 *
 * The serializer has its own round-trip coverage; what this file guards is the
 * WIRING between it and the store — the seam where a saved map's palette went
 * missing because the load path destructured only the grid.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import Decimal from "break_infinity.js";

import { useMoneyStore } from "./money.store";

import { deserializeWorld, serializeWorld, toJSON } from "../world/io/serialize";
import {
  DIRT, GRASS, INITIAL_TERRAIN_PALETTE, SAND, WOODS, drainDirty, getNetwork, readoutFromUrl, startAutosave,
  useWorldStore,
} from "./world.store";
import { loadSaved, setSaveSlot } from "../world/io/world-save";
import { MAIN_AI, MAIN_BORE, MAIN_SEWER, SEWER_FIT, createGrid, fillTerrain, idx, setHeight, setInflow } from "../world/grid";
import { hasSewer } from "../world/sewers/solve";
import { commit, createHistory } from "../world/edit/commands";
import { structureDef } from "../world/structures/def";
import { placeCommand } from "../world/structures/place";
import { laySewerPath } from "../world/play/build-actions";
import { findMains, layMain, planMain } from "../world/water/mains";
import { asAi } from "../world/ai/district";
import { boreCost, buildCost } from "../game/build-cost";
import { fellCost } from "../game/vegetation-cost";
import { groundMode, setGroundMode } from "../world/render/ground-mode";
import { fellingOf } from "../world/vegetation/tend";
import { componentCount } from "../world/roads/network";
import { DEFAULT_GEN, GEN_SLIDERS } from "../world/gen/params";
import { generatePlayableMap } from "../world/gen/generate-map";
import { RAMP, rampDir, rampRise } from "../world/iso";
import { COLUMNS_PER_TILE, SOLID_LIFT, pourAt } from "../world/water/field";
import { onSteps } from "../world/render/steps.test-kit";
import { creditTrade, tradeLevel } from "../world/boats/trade";

const s = () => useWorldStore.getState();

/** Save exactly what the edit panel saves, then load it exactly as it loads. */
function roundTrip() {
  const json = toJSON(serializeWorld(s().grid, { terrain: s().palette, paved: [null] }));
  const { grid, palette } = deserializeWorld(JSON.parse(json));
  s().loadGrid(grid, palette.terrain);
}

describe("world store", () => {
  beforeEach(() => {
    s().resize(8, 8);
    useWorldStore.setState({ palette: [...INITIAL_TERRAIN_PALETTE], material: GRASS });
  });

  test("a map saved with the old sheet's frame names loads named as the ground is now", () => {
    s().loadGrid(s().grid, [null, "landscapeTiles_067.png", "landscapeTiles_083.png", "landscapeTiles_059.png", "landscapeTiles_067_trees2.png", "buildingTiles_003.png"]);
    expect(s().palette).toEqual([null, "grass", "dirt", "sand", "wood2", "grass"]);
    roundTrip();
    expect(s().palette).toEqual([null, "grass", "dirt", "sand", "wood2", "grass"]);
  });

  test("the ports' trade starts again from nought on a new map, and on one loaded", () => {
    for (const k of ["materials", "hardware", "ferries", "yachts"] as const) creditTrade(k, 5);
    s().resize(8, 8);
    expect((["materials", "hardware", "ferries", "yachts"] as const).map(tradeLevel)).toEqual([0, 0, 0, 0]);
    creditTrade("ferries", 5);
    s().loadGrid(s().grid);
    expect(tradeLevel("ferries")).toBe(0);
  });

  test("loading a shorter palette clamps the selected material", () => {
    s().loadGrid(s().grid, [...INITIAL_TERRAIN_PALETTE, "grass", "grass"]);
    s().setMaterial(INITIAL_TERRAIN_PALETTE.length + 1);
    s().loadGrid(s().grid, [...INITIAL_TERRAIN_PALETTE]);
    expect(s().material).toBe(INITIAL_TERRAIN_PALETTE.length - 1);
    expect(s().palette.length).toBe(INITIAL_TERRAIN_PALETTE.length);
  });

  test("loading clears history, so a fresh map cannot be undone into the old one", () => {
    s().setMaterial(DIRT); // painting grass onto grass is a no-op and adds no history
    s().beginStroke({ x: 1, y: 1 });
    s().endStroke();
    expect(s().undoDepth).toBe(1);

    roundTrip();
    expect(s().undoDepth).toBe(0);
    expect(s().redoDepth).toBe(0);
  });
});

describe("derived ramps", () => {
  onSteps();
  beforeEach(() => {
    s().resize(12, 12);
    useWorldStore.setState({ palette: [...INITIAL_TERRAIN_PALETTE], material: GRASS });
  });

  /** Raise y >= 6 by `rise` half-steps, then pave the whole column. */
  const roadOntoStep = (rise: number) => {
    s().setTool("raise");
    s().setBrushRadius(0);
    s().setHeightStep(rise);
    for (let y = 6; y <= 9; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }
    s().setTool("paintRoad");
    for (let y = 2; y <= 9; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }
  };
  const at = (x: number, y: number) => s().grid.ramp[y * 12 + x];

  test("paving across a FULL step puts a ramp on the LOWER cell, facing up", () => {
    roadOntoStep(2);
    // (4,5) is the last cell at height 0; (4,6) is the step
    expect(rampDir(at(4, 5))).toBe(RAMP.W);      // W is (0,+1), toward (4,6)
    expect(rampRise(at(4, 5))).toBe(2);
    expect(rampDir(at(4, 6))).toBe(RAMP.NONE);   // the upper cell stays flat
    expect(s().netComponents).toBe(1);           // and the road is joined
  });

  test("no tool, no direction to choose — the ramp just appears", () => {
    roadOntoStep(2);
    // nothing in the store selects a ramp any more
    expect("rampDir" in s()).toBe(false);
    expect(rampDir(at(4, 5))).not.toBe(RAMP.NONE);
  });

  test("a HALF step is bridged too, by a ramp half as steep", () => {
    roadOntoStep(1);
    expect(rampDir(at(4, 5))).toBe(RAMP.W);
    expect(rampRise(at(4, 5))).toBe(1);
    expect(s().netComponents).toBe(1);
  });

  test("a step of two or more is not bridged either", () => {
    s().setTool("raise");
    s().setBrushRadius(0);
    s().setHeightStep(2);
    for (let y = 6; y <= 9; y++) {
      s().beginStroke({ x: 4, y }); s().endStroke();
      s().beginStroke({ x: 4, y }); s().endStroke();      // two full steps
    }
    s().setTool("paintRoad");
    for (let y = 2; y <= 9; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }
    expect(rampDir(at(4, 5))).toBe(RAMP.NONE);
    expect(s().netComponents).toBe(2);
  });

  test("a cell facing TWO higher neighbours is not bridged — one ramp, one direction", () => {
    s().setTool("raise");
    s().setBrushRadius(0);
    s().setHeightStep(2);
    for (const [x, y] of [[4, 5], [5, 4]] as const) { s().beginStroke({ x, y }); s().endStroke(); }
    s().setTool("paintRoad");
    for (const [x, y] of [[4, 4], [4, 5], [5, 4]] as const) { s().beginStroke({ x, y }); s().endStroke(); }
    expect(rampDir(at(4, 4))).toBe(RAMP.NONE);
  });

  test("ONE undo takes the road AND its ramp", () => {
    roadOntoStep(2);
    expect(rampDir(at(4, 5))).not.toBe(RAMP.NONE);
    // the last stroke paved (4,9); undo back to before (4,5) was paved
    while (s().undoDepth && s().grid.paved[5 * 12 + 4]) s().doUndo();
    expect(s().grid.paved[5 * 12 + 4]).toBe(0);
    expect(rampDir(at(4, 5))).toBe(RAMP.NONE);
  });

  test("erasing the road takes the ramp with it", () => {
    roadOntoStep(2);
    s().setTool("eraseRoad");
    s().beginStroke({ x: 4, y: 5 });
    s().endStroke();
    expect(rampDir(at(4, 5))).toBe(RAMP.NONE);
    expect(s().grid.paved[5 * 12 + 4]).toBe(0);
  });

  test("levelling the ground takes the ramp too", () => {
    roadOntoStep(2);
    expect(rampDir(at(4, 5))).not.toBe(RAMP.NONE);
    s().setTool("lower");
    s().setHeightStep(2);
    for (let y = 6; y <= 9; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }
    expect(rampDir(at(4, 5))).toBe(RAMP.NONE);
    expect(s().netComponents).toBe(1);
  });

  test("raising a cell UNDER a road ramps both approaches automatically", () => {
    s().setTool("paintRoad");
    s().setBrushRadius(0);
    for (let y = 2; y <= 8; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }
    expect(s().netComponents).toBe(1);

    s().setTool("raise");
    s().setHeightStep(2);
    s().beginStroke({ x: 4, y: 5 });
    s().endStroke();

    // the two neighbours each ramp up toward the raised cell, so it stays joined
    expect(rampDir(at(4, 4))).toBe(RAMP.W);
    expect(rampDir(at(4, 6))).toBe(RAMP.E);
    expect(rampDir(at(4, 5))).toBe(RAMP.NONE);
    expect(s().netComponents).toBe(1);
  });

  test("a staircase ramps continuously, every cell to the next one up", () => {
    s().setTool("raise");
    s().setBrushRadius(0);
    s().setHeightStep(2);
    for (let y = 3; y <= 8; y++) {
      for (let k = 3; k <= y; k++) { s().beginStroke({ x: 4, y }); s().endStroke(); }
    }
    s().setTool("paintRoad");
    for (let y = 2; y <= 8; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }
    for (let y = 2; y <= 7; y++) expect(rampDir(at(4, y))).toBe(RAMP.W);
    expect(s().netComponents).toBe(1);
  });
});

describe("road network", () => {
  onSteps();
  beforeEach(() => { s().resize(12, 12); });

  const paveRun = (x: number, y0: number, y1: number) => {
    s().setTool("paintRoad");
    s().setBrushRadius(0);
    for (let y = y0; y <= y1; y++) { s().beginStroke({ x, y }); s().endStroke(); }
  };

  test("the mirrored component count tracks the graph, not just the graph", () => {
    // The mirror is what the UI renders, and a stale mirror is invisible in the
    // graph's own tests — this is the seam that actually broke.
    expect(s().netComponents).toBe(0);
    paveRun(4, 2, 8);
    expect(s().netComponents).toBe(1);
    expect(componentCount(getNetwork()!)).toBe(1);

    s().setTool("eraseRoad");
    s().beginStroke({ x: 4, y: 5 });
    s().endStroke();
    expect(s().netComponents).toBe(2);
    expect(componentCount(getNetwork()!)).toBe(2);
  });

  test("undo and redo of a road edit both re-mirror", () => {
    paveRun(4, 2, 8);
    s().setTool("eraseRoad");
    s().beginStroke({ x: 4, y: 5 });
    s().endStroke();
    expect(s().netComponents).toBe(2);

    s().doUndo();
    expect(s().netComponents).toBe(1);
    expect(componentCount(getNetwork()!)).toBe(1);

    s().doRedo();
    expect(s().netComponents).toBe(2);
  });

  test("raising half a road auto-ramps the join, so it stays ONE network", () => {
    paveRun(4, 2, 8);
    expect(s().netComponents).toBe(1);

    s().setTool("raise");
    s().setHeightStep(2);
    for (let y = 6; y <= 8; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }

    // the last flat cell derives a ramp up to the step — no tool involved
    expect(rampDir(s().grid.ramp[5 * 12 + 4])).toBe(RAMP.W);
    expect(s().netComponents).toBe(1);
  });

  test("a DIAGONAL line drag lays one connected road, not a string of squares", () => {
    s().setTool("paintRoad");
    s().setBrush("line");
    s().setBrushRadius(0);
    s().beginStroke({ x: 2, y: 2 });
    s().updateStroke({ x: 8, y: 6 });
    s().endStroke();

    // Bresenham would have left 7 cells touching only at their corners, which
    // this engine does not treat as adjacent: 7 components and no corner art.
    expect(s().netComponents).toBe(1);
    expect(componentCount(getNetwork()!)).toBe(1);
    expect(s().grid.paved[2 * 12 + 8]).toBe(1);      // the bend itself is paved
  });

  test("a height edit a ramp CANNOT bridge still splits the road", () => {
    paveRun(4, 2, 8);
    s().setTool("raise");
    s().setHeightStep(2);
    s().beginStroke({ x: 4, y: 5 }); s().endStroke();
    s().beginStroke({ x: 4, y: 5 }); s().endStroke();   // two steps up: too tall for a ramp
    expect(rampDir(s().grid.ramp[4 * 12 + 4])).toBe(RAMP.NONE);
    expect(s().netComponents).toBe(3);    // the raised cell is stranded
  });

  test("a half step raised under a road is ramped up to from both sides", () => {
    paveRun(4, 2, 8);
    s().setTool("raise");
    s().setHeightStep(1);
    s().beginStroke({ x: 4, y: 5 }); s().endStroke();
    expect(rampDir(s().grid.ramp[4 * 12 + 4])).not.toBe(RAMP.NONE);
    expect(s().netComponents).toBe(1);
  });

  test("a fresh map has no networks", () => {
    paveRun(4, 2, 8);
    expect(s().netComponents).toBe(1);
    s().resize(8, 8);
    expect(s().netComponents).toBe(0);
  });
});

describe("dirty accumulation", () => {
  beforeEach(() => { s().resize(12, 12); drainDirty(s().grid); });

  /**
   * The failure this guards: several commits inside ONE task collapse into a
   * single React re-render. When each commit overwrote the dirty set the
   * renderer saw only the last one's cells, so every earlier edit was in the
   * grid and absent from the screen — silently.
   */
  test("edits made back-to-back all survive to a single drain", () => {
    s().setTool("paintRoad");
    s().setBrushRadius(0);
    for (let y = 2; y <= 8; y++) { s().beginStroke({ x: 4, y }); s().endStroke(); }

    const drained = drainDirty(s().grid);
    const keys = new Set(drained.map((c) => `${c.x},${c.y}`));
    for (let y = 2; y <= 8; y++) expect(keys.has(`4,${y}`)).toBe(true);
  });

  test("draining twice yields nothing the second time", () => {
    s().setTool("paintRoad");
    s().beginStroke({ x: 4, y: 4 });
    s().endStroke();
    expect(drainDirty(s().grid).length).toBeGreaterThan(0);
    expect(drainDirty(s().grid)).toEqual([]);
  });

  test("a height edit contributes its NEIGHBOURS too", () => {
    s().setTool("raise");
    s().beginStroke({ x: 5, y: 5 });
    s().endStroke();
    const keys = new Set(drainDirty(s().grid).map((c) => `${c.x},${c.y}`));
    for (const k of ["5,5", "4,5", "6,5", "5,4", "5,6"]) expect(keys.has(k)).toBe(true);
  });

  test("a resize clears it — the scene rebuilds wholesale", () => {
    s().setTool("paintRoad");
    s().beginStroke({ x: 4, y: 4 });
    s().endStroke();
    s().resize(8, 8);
    expect(drainDirty(s().grid)).toEqual([]);
  });

  test("undo marks dirty as well, so reverting redraws", () => {
    s().setTool("paintRoad");
    s().beginStroke({ x: 4, y: 4 });
    s().endStroke();
    drainDirty(s().grid);
    s().doUndo();
    const keys = new Set(drainDirty(s().grid).map((c) => `${c.x},${c.y}`));
    expect(keys.has("4,4")).toBe(true);
  });

  /**
   * THE SOLVER'S BED IS NOT THE TERRAIN. A built-on cell stands `SOLID_LIFT`
   * above its ground, so placing and demolishing move the bed without moving
   * the height — and `demolishCommand` writes `structureAt` and nothing else,
   * which is how a demolish stayed invisible to every one of these paths at
   * once. One test per path because they were three separate omissions.
   */
  describe("a structure moves the water's bed", () => {
    /** The bed under a tile, read at the tile's first column. */
    const bedAt = (x: number, y: number) => {
      const f = s().getWaterField();
      if (!f) throw new Error("no water field");
      const c = f.columns;
      return c.ground[(y * COLUMNS_PER_TILE) * c.nx + x * COLUMNS_PER_TILE];
    };

    /** Place, and refuse to go on if the bed did not move — so the tests
     *  below cannot pass by nothing ever having happened. */
    const place = (x: number, y: number) => {
      const before = bedAt(x, y);
      s().setTool("place");
      s().commitStructure({ x, y });
      expect(bedAt(x, y)).toBe(before + SOLID_LIFT);
      return before;
    };

    beforeEach(() => {
      s().setStructureDef("kit:intern.t0");
    });

    /**
     * ON FLAT GROUND A PLACE WRITES `structureAt` AND NOTHING ELSE. The
     * levelling patch is there, but `build` drops a cell whose before equals
     * its after — so the command that lifts the bed carries no height patch at
     * all, and the predicate that decides whether to re-read the bed never saw
     * it. Building beside water simply did not move the bed.
     */
    test("placing lifts it", () => {
      place(3, 3);
    });

    test("demolishing drops it back", () => {
      const before = place(3, 3);
      s().setTool("demolish");
      s().commitStructure({ x: 3, y: 3 });
      expect(bedAt(3, 3)).toBe(before);
    });

    test("undo drops it back", () => {
      const before = place(3, 3);
      s().doUndo();
      expect(bedAt(3, 3)).toBe(before);
    });

    test("redo lifts it again", () => {
      const before = place(3, 3);
      s().doUndo();
      s().doRedo();
      expect(bedAt(3, 3)).toBe(before + SOLID_LIFT);
    });
  });
});

/**
 * THE SIZE IS A GENERATION SETTING, and the reason it is worth a test is that
 * it is the one setting `generateMap` cannot apply: the grid is allocated
 * before there is anything to generate into it. If `generateWorld` stopped
 * reading it, the slider would move, the panel would show the new number, and
 * pressing generate would quietly hand back a map of the old size — which
 * looks like the button not working rather than like a bug.
 */
describe("the map is generated at the size the settings ask for", () => {
  test("a changed size is what the next generate builds", () => {
    s().setGenParam("size", 32);
    s().generateWorld(7);
    expect(s().grid.w).toBe(32);
    expect(s().grid.h).toBe(32);

    s().setGenParam("size", 96);
    s().generateWorld(7);
    expect(s().grid.w).toBe(96);
  });

  test("a caller that names a size still gets it", () => {
    s().setGenParam("size", 96);
    s().generateWorld(7, 16);
    expect(s().grid.w).toBe(16);
  });

  test("and a nonsense size is clamped rather than obeyed", () => {
    s().setGenParam("size", 4);
    expect(s().gen.size).toBe(16);
    s().setGenParam("size", 9999);
    // The top of the slider, wherever the renderer's own limits put it.
    expect(s().gen.size).toBe(
      GEN_SLIDERS.find((x) => x.key === "size")!.max,
    );
  });

  test("resetting the settings puts it back", () => {
    s().setGenParam("size", 16);
    s().resetGenParams();
    expect(s().gen.size).toBe(DEFAULT_GEN.size);
  });
});

/**
 * `?readout=0`, which is the one query flag here that turns something OFF.
 *
 * The others are bare presence flags — `?gpucheck`, `?fixture=` — because
 * what they name is off by default. The cell readout is on by default, so
 * the interesting request is to take it away, and a presence flag cannot
 * express that.
 */
describe("the cell readout's query flag", () => {
  test("is on when nothing asks otherwise", () => {
    expect(readoutFromUrl("")).toBe(true);
    expect(readoutFromUrl("?world=1")).toBe(true);
  });

  test("and off when something does", () => {
    expect(readoutFromUrl("?readout=0")).toBe(false);
    expect(readoutFromUrl("?readout=false")).toBe(false);
    expect(readoutFromUrl("?readout=off")).toBe(false);
    expect(readoutFromUrl("?world=1&readout=0")).toBe(false);
  });

  test("and a typo leaves it ON rather than quietly taking it away", () => {
    // The failure modes are not symmetric. A readout that will not go away
    // is a nuisance you can see; one that silently never appears looks like
    // the editor being broken, and you would go looking in the renderer.
    expect(readoutFromUrl("?readout=nope")).toBe(true);
    expect(readoutFromUrl("?readout=")).toBe(true);
    expect(readoutFromUrl("?readout")).toBe(true);
    expect(readoutFromUrl("?reedout=0")).toBe(true);
  });
});

describe("autosave", () => {
  test("water poured after the last edit is saved when the tab is left", () => {
    // Pouring is not an edit: it bumps no revision and queues no save. The
    // flush on leaving wrote only a save an edit had queued, so a lake filled
    // after the last edit was never written, and the map came back with the
    // water as it stood at that edit. @see startAutosave
    const on: Record<string, () => void> = {};
    const doc = globalThis.document as unknown as Record<string, unknown>;
    const g0 = globalThis as unknown as Record<string, unknown>;
    const was = { add: doc.addEventListener, remove: doc.removeEventListener, window: g0.window };
    const listen = { addEventListener: (k: string, f: () => void) => { on[k] = f; }, removeEventListener: () => {} };
    Object.assign(doc, listen);
    g0.window = listen;
    try {
      const g = createGrid(8, 8);
      fillTerrain(g, GRASS);
      for (let y = 3; y <= 4; y++) for (let x = 3; x <= 4; x++) setHeight(g, x, y, -6);
      s().loadGrid(g, [...INITIAL_TERRAIN_PALETTE]);
      const stop = startAutosave();
      jest.runAllTimers();                     // the first save, of the dry map
      expect(loadSaved()!.grid.pool[idx(g, 3, 3)]).toBe(0);

      pourAt(s().getWaterField()!, 3, 3, 8, 1);
      on.pagehide();
      expect(loadSaved()!.grid.pool[idx(g, 3, 3)]).toBeGreaterThan(0);
      stop();
    } finally {
      doc.addEventListener = was.add;
      doc.removeEventListener = was.remove;
      g0.window = was.window;
    }
  });
});

describe("a seaport under play rules", () => {
  /**
   * A river across the map, rows 6 to 9, and a road along row 3 — so a port at
   * row 4 is on the bank and has frontage, as play rules need.
   */
  const harbour = () => {
    const g = createGrid(24, 16);
    fillTerrain(g, 1);
    for (let y = 6; y <= 9; y++) for (let x = 0; x < g.w; x++) { g.pool[idx(g, x, y)] = 4; g.fluid[idx(g, x, y)] = 1; }
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 3)] = 1;
    for (let y = 6; y <= 9; y++) setInflow(g, 0, y, 4);   // a river, not a long lake
    s().loadGrid(g);
    s().setTool("placeStructure");
    s().setStructureDef("seaport");
    s().setPlaying(true);
  };
  const money = (n: number) => useMoneyStore.setState({ money: new Decimal(n) });
  const port = () => [...s().grid.structures.values()].find((p) => p.def.startsWith("seaport"));

  afterEach(() => s().setPlaying(false));

  test("is bought, then upgraded for the step up, a tier at a time", () => {
    harbour();
    money(5000);
    s().commitStructure({ x: 8, y: 4 });
    expect(port()?.def).toBe("seaport");
    expect(useMoneyStore.getState().money.toNumber()).toBe(5000 - 200);
    s().commitStructure({ x: 8, y: 4 });
    expect(port()?.def).toBe("seaport-2");
    expect(useMoneyStore.getState().money.toNumber()).toBe(5000 - 505);
    s().commitStructure({ x: 8, y: 4 });
    expect(port()?.def).toBe("seaport-3");
    // Built a tier at a time, it costs what the top tier does outright.
    expect(useMoneyStore.getState().money.toNumber()).toBe(5000 - 1029);
  });

  test("still a building site, it is not upgraded, so Undo has no earlier loads to pay back", () => {
    harbour();
    money(5000);
    s().commitStructure({ x: 8, y: 4 });
    s().forgetHistory();
    port()!.build = { done: 0, need: 480, delivered: 5, deliveries: 5, cost: 200, paid: 200, priority: 2, updatedAt: 0 } as never;
    const was = useMoneyStore.getState().money.toNumber();
    s().commitStructure({ x: 8, y: 4 });
    expect(port()?.def).toBe("seaport");
    expect(s().notice?.text).toBe("Still being built");
    s().undoLastBuild();
    expect(useMoneyStore.getState().money.toNumber()).toBe(was);
  });

  test("a row of lots dragged across it goes down either side: the port is not upgraded, and nothing is paid for it", () => {
    harbour();
    money(5000);
    s().commitStructure({ x: 8, y: 4 });
    s().setStructureDef("kit:intern.t0");
    s().beginStroke({ x: 3, y: 4 }); s().updateStroke({ x: 14, y: 4 }); s().endStroke();
    expect(port()?.def).toBe("seaport");
    const lots = [...s().grid.structures.values()].filter((x) => x.def === "kit:intern.t0").length;
    expect(lots).toBeGreaterThan(0);
    expect(useMoneyStore.getState().money.toNumber()).toBeCloseTo(5000 - 200 - 15 * lots, 6);
    expect(s().notice).toBeNull();
  });

  test("and is refused, with nothing spent, when the money is not there", () => {
    harbour();
    money(199);
    s().commitStructure({ x: 8, y: 4 });
    expect(port()).toBeUndefined();
    expect(useMoneyStore.getState().money.toNumber()).toBe(199);
    money(300);
    s().commitStructure({ x: 8, y: 4 });
    expect(port()?.def).toBe("seaport");
    s().commitStructure({ x: 8, y: 4 });                 // 305 for the step up: short
    expect(port()?.def).toBe("seaport");
    expect(useMoneyStore.getState().money.toNumber()).toBe(100);
  });
});

describe("the land chosen when founding", () => {
  test("is the land founded: the preview's map and the game's are the same map", () => {
    // As the founder screen previews it. @see MapSetup
    const params = { ...DEFAULT_GEN, size: 48, relief: 30, rivers: 2, trees: 0.5 };
    const preview = createGrid(params.size, params.size);
    const report = generatePlayableMap(preview, { seed: 1234567, material: GRASS, dirt: DIRT, sand: SAND, woods: WOODS, params });
    // As the company's map makes it from the choice. @see useFoundWorld
    s().generateWorld(report.seed, params.size, params);
    const g = s().grid;
    expect([g.w, g.h]).toEqual([48, 48]);
    expect([...g.height]).toEqual([...preview.height]);
    expect([...g.terrain]).toEqual([...preview.terrain]);
    expect([...g.paved]).toEqual([...preview.paved]);
    expect([...g.pool]).toEqual([...preview.pool]);
  });
});

describe("in the game, road costs money and a refusal says why", () => {
  afterEach(() => { s().setPlaying(false); useMoneyStore.setState({ money: new Decimal(0) }); });

  test("a road is paid for a new tile at a time, and refused whole when it cannot be", () => {
    s().resize(12, 12);
    s().setPlaying(true);
    s().setTool("paintRoad");
    s().setBrush("point");
    useMoneyStore.setState({ money: new Decimal(3) });
    s().beginStroke({ x: 2, y: 2 }); s().endStroke();
    expect(s().grid.paved[idx(s().grid, 2, 2)]).not.toBe(0);
    expect(useMoneyStore.getState().money.toNumber()).toBe(1);
    // Two more dollars is one tile, and there is one: refused, and said so.
    useMoneyStore.setState({ money: new Decimal(1) });
    s().beginStroke({ x: 3, y: 2 }); s().endStroke();
    expect(s().grid.paved[idx(s().grid, 3, 2)]).toBe(0);
    expect(s().notice?.text).toMatch(/Not enough money/);
  });

  test("a road is refused over a sewer connection, and nothing is paid", () => {
    s().resize(12, 12);
    s().setPlaying(true);
    // A connection lying on open ground at (5, 5) to (5, 7).
    const g = s().grid;
    for (let y = 5; y <= 7; y++) g.main[idx(g, 5, y)] |= MAIN_SEWER;
    g.rev++;
    s().setTool("paintRoad");
    s().setBrush("point");
    useMoneyStore.setState({ money: new Decimal(100) });
    s().beginStroke({ x: 5, y: 6 }); s().endStroke();
    expect(s().grid.paved[idx(s().grid, 5, 6)]).toBe(0);
    expect(s().notice?.text).toBe("A road can't go over a sewer connection");
    expect(useMoneyStore.getState().money.toNumber()).toBe(100);
    // Beside it, a road goes down as ever.
    s().beginStroke({ x: 6, y: 6 }); s().endStroke();
    expect(s().grid.paved[idx(s().grid, 6, 6)]).not.toBe(0);
  });

  test("a building that cannot go there says why", () => {
    s().resize(12, 12);
    s().setPlaying(true);
    useMoneyStore.setState({ money: new Decimal(1000) });
    s().setTool("placeStructure");
    s().setStructureDef("kit:intern.t0");
    s().commitStructure({ x: 6, y: 6 });     // no road anywhere
    // (In the words of the line by the pointer. @see refusalText)
    expect(s().notice?.text).toBe("Needs a road beside it");
  });
});

describe("lots dragged in a line", () => {
  afterEach(() => { s().setPlaying(false); useMoneyStore.setState({ money: new Decimal(0) }); });

  test("a lot on every cell of the drag that takes one, paid for each, until the money runs out", () => {
    s().resize(14, 8);
    const g = s().grid;
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 4)] = 1;
    s().loadGrid(g, s().palette);
    s().setPlaying(true);
    s().setTool("placeStructure");
    s().setStructureDef("kit:intern.t0");
    useMoneyStore.setState({ money: new Decimal(15 * 5 + 7) });   // five lots, and change
    s().beginStroke({ x: 1, y: 3 });
    s().updateStroke({ x: 12, y: 3 });
    s().endStroke();
    const lots = [...s().grid.structures.values()].filter((x) => x.def === "kit:intern.t0");
    expect(lots.length).toBe(5);
    expect(lots.every((l) => l.y === 3 && l.residents === 0)).toBe(true);
    expect(s().notice?.text).toMatch(/Not enough money/);
  });
});

describe("undo in the game", () => {
  afterEach(() => { s().setPlaying(false); useMoneyStore.setState({ money: new Decimal(0) }); });
  const street = () => {
    s().resize(14, 8);
    const g = s().grid;
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 4)] = 1;
    s().loadGrid(g, s().palette);
    s().setPlaying(true);
    s().setTool("placeStructure");
    s().setStructureDef("kit:intern.t0");
  };
  const lots = () => [...s().grid.structures.values()].filter((x) => x.def === "kit:intern.t0").length;

  test("takes back the last placement, with its money", () => {
    street();
    useMoneyStore.setState({ money: new Decimal(100) });
    s().commitStructure({ x: 3, y: 3 });
    expect(lots()).toBe(1);
    expect(s().lastBuild?.refund).toBe(15);
    s().undoLastBuild();
    expect(lots()).toBe(0);
    expect(useMoneyStore.getState().money.toNumber()).toBe(100);
    expect(s().lastBuild).toBeNull();
  });

  test("takes back a dragged row whole, and only that row", () => {
    street();
    useMoneyStore.setState({ money: new Decimal(1000) });
    s().commitStructure({ x: 1, y: 5 });                      // an earlier lot, kept
    s().beginStroke({ x: 3, y: 3 }); s().updateStroke({ x: 7, y: 3 }); s().endStroke();
    expect(lots()).toBe(6);
    expect(s().lastBuild?.refund).toBe(75);
    s().undoLastBuild();
    expect(lots()).toBe(1);
    expect(useMoneyStore.getState().money.toNumber()).toBe(1000 - 15);
  });

  test("not once something else has been done to the map", () => {
    street();
    useMoneyStore.setState({ money: new Decimal(100) });
    s().commitStructure({ x: 3, y: 3 });
    s().setTool("eraseRoad");
    s().setBrush("point");
    s().beginStroke({ x: 10, y: 4 }); s().endStroke();
    s().undoLastBuild();
    expect(lots()).toBe(1);
    expect(useMoneyStore.getState().money.toNumber()).toBe(85);
  });
});

describe("projects under play rules", () => {
  afterEach(() => { s().setPlaying(false); s().placeProject(null); });

  test("only one is started at a time: another waits until it stands", () => {
    const g = createGrid(30, 14);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
    s().loadGrid(g);
    s().setPlaying(true);
    s().placeProject("studio");
    s().commitStructure({ x: 12, y: 6 });
    expect([...s().grid.structures.values()].filter((x) => x.build).map((x) => x.def)).toEqual(["studio"]);
    s().placeProject("hq");
    expect(s().placingProject).toBeNull();
    expect(s().notice?.text).toMatch(/One project at a time: Vibe Coder Studio/);
  });
});

describe("the company's map under play rules", () => {
  beforeEach(() => setSaveSlot("run"));
  afterEach(() => { s().setPlaying(false); setSaveSlot("editor"); });

  test("builds anywhere by a road: there is no land to buy", () => {
    const g = createGrid(64, 64);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 20)] = 1;
    s().loadGrid(g);
    s().setPlaying(true);
    useMoneyStore.setState({ money: new Decimal(1e6) });
    s().setTool("placeStructure");
    s().setStructureDef("kit:intern.t0");
    s().commitStructure({ x: 10, y: 19 });
    s().commitStructure({ x: 60, y: 19 });
    expect([...s().grid.structures.values()].map((x) => [x.x, x.y])).toEqual([[10, 19], [60, 19]]);
  });
});

describe("flood walls under play rules", () => {
  afterEach(() => s().setPlaying(false));

  test("go down with no road beside them, a row at a drag, and stand as walls to the water", () => {
    const g = createGrid(24, 16);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 2)] = 1;
    s().loadGrid(g);
    s().setPlaying(true);
    useMoneyStore.setState({ money: new Decimal(1e6) });
    s().setTool("placeStructure");
    s().setStructureDef("levee");
    s().setBrush("point");
    s().beginStroke({ x: 4, y: 10 });
    s().updateStroke({ x: 9, y: 10 });
    s().endStroke();
    const walls = [...s().grid.structures.values()].filter((x) => x.def === "levee");
    expect(walls.map((w) => w.x)).toEqual([4, 5, 6, 7, 8, 9]);
    const field = s().getWaterField()!;
    const i = 10 * COLUMNS_PER_TILE * field.columns.nx + 6 * COLUMNS_PER_TILE;
    expect(field.columns.ground[i]).toBeGreaterThanOrEqual(SOLID_LIFT);
  });
});

describe("lifting under play rules", () => {
  afterEach(() => { s().setPlaying(false); s().setLiftPipe(false); });

  test("lifts road, or pipe, never the other", () => {
    const g = createGrid(20, 12);
    fillTerrain(g, 1);
    for (let x = 2; x < 18; x++) { g.paved[idx(g, x, 6)] = 1; g.main[idx(g, x, 6)] = x === 2 ? 4 : x === 17 ? 1 : 5; }
    g.mainEnd[idx(g, 2, 6)] = 4; g.mainEnd[idx(g, 17, 6)] = 4;
    s().loadGrid(g);
    s().setPlaying(true);
    s().setTool("eraseRoad");
    useWorldStore.setState({ stroke: { tool: "eraseRoad", brush: "line", anchor: { x: 8, y: 6 }, head: { x: 10, y: 6 } } });
    s().endStroke();
    expect(s().grid.paved[idx(s().grid, 9, 6)]).toBe(0);
    expect(s().grid.main[idx(s().grid, 9, 6)]).not.toBe(0);
    s().setLiftPipe(true);
    useWorldStore.setState({ stroke: { tool: "eraseRoad", brush: "line", anchor: { x: 12, y: 6 }, head: { x: 13, y: 6 } } });
    s().endStroke();
    expect(s().grid.main[idx(s().grid, 12, 6)]).toBe(0);
    expect(s().grid.paved[idx(s().grid, 12, 6)]).toBe(1);
    // The neighbours left with an open end are capped.
    expect(s().grid.mainEnd[idx(s().grid, 11, 6)]).toBe(4);
    expect(s().grid.mainEnd[idx(s().grid, 14, 6)]).toBe(4);
  });

  test("Demolish dragged from a pipe lifts pipe; from a road, road", () => {
    const g = createGrid(20, 12);
    fillTerrain(g, 1);
    for (let x = 2; x < 18; x++) { g.paved[idx(g, x, 6)] = 1; g.paved[idx(g, x, 8)] = 1; g.main[idx(g, x, 6)] = x === 2 ? 4 : x === 17 ? 1 : 5; }
    g.mainEnd[idx(g, 2, 6)] = 4; g.mainEnd[idx(g, 17, 6)] = 4;
    s().loadGrid(g);
    s().setPlaying(true);
    s().setTool("demolish");
    useWorldStore.setState({ stroke: { tool: "demolish", brush: "line", anchor: { x: 8, y: 6 }, head: { x: 10, y: 6 } } });
    s().endStroke();
    expect(s().grid.main[idx(s().grid, 9, 6)]).toBe(0);
    expect(s().grid.paved[idx(s().grid, 9, 6)]).toBe(1);
    useWorldStore.setState({ stroke: { tool: "demolish", brush: "line", anchor: { x: 8, y: 8 }, head: { x: 10, y: 8 } } });
    s().endStroke();
    expect(s().grid.paved[idx(s().grid, 9, 8)]).toBe(0);
    // Demolish still in hand, Lift's choice as it was.
    expect(s().tool).toBe("demolish");
    expect(s().liftPipe).toBe(false);
  });
});

describe("mains under play rules", () => {
  afterEach(() => { s().setPlaying(false); useMoneyStore.setState({ money: new Decimal(0) }); });
  const field = () => {
    const g = createGrid(20, 12);
    fillTerrain(g, 1);
    s().loadGrid(g);
    s().setPlaying(true);
    s().setTool("pipe");
  };

  test("the AI's are marked as its own; the player's are not", () => {
    field();
    useMoneyStore.setState({ money: new Decimal(1e9) });
    useWorldStore.setState({ stroke: { tool: "pipe", brush: "line", anchor: { x: 2, y: 3 }, head: { x: 9, y: 3 } } });
    s().endStroke();
    asAi(() => {
      useWorldStore.setState({ stroke: { tool: "pipe", brush: "line", anchor: { x: 2, y: 8 }, head: { x: 9, y: 8 } } });
      s().endStroke();
    });
    const g = s().grid;
    expect(g.main[idx(g, 5, 3)] & MAIN_AI).toBe(0);
    expect(g.main[idx(g, 5, 8)] & MAIN_AI).toBe(MAIN_AI);
    expect(findMains(g).list.find((n) => n.cells.includes(idx(g, 5, 8)))!.ai).toBe(true);
  });

  test("widening a main pays for its tiles not yet widened, and widens every one", () => {
    field();
    useMoneyStore.setState({ money: new Decimal(1e9) });
    useWorldStore.setState({ stroke: { tool: "pipe", brush: "line", anchor: { x: 2, y: 3 }, head: { x: 9, y: 3 }, path: Array.from({ length: 8 }, (_, k) => ({ x: 2 + k, y: 3 })) } });
    s().endStroke();
    const before = useMoneyStore.getState().money.toNumber();
    s().widenMainAt({ x: 5, y: 3 });
    const g = s().grid;
    expect(before - useMoneyStore.getState().money.toNumber()).toBeCloseTo(boreCost(8).toNumber(), 3);
    for (let x = 2; x <= 9; x++) expect(g.main[idx(g, x, 3)] & MAIN_BORE).toBe(MAIN_BORE);
    // Wide already: nothing more to pay.
    const after = useMoneyStore.getState().money.toNumber();
    s().widenMainAt({ x: 5, y: 3 });
    expect(useMoneyStore.getState().money.toNumber()).toBe(after);
  });
});

describe("building on trees", () => {
  const ground = groundMode();
  afterEach(() => { s().setRoadWorks(false); s().setPlaying(false); setGroundMode(ground); });

  test("a contractor's site wants the felling in hand and no more, as it wants nothing on bare ground", () => {
    setGroundMode("smooth");
    const g = createGrid(20, 20);
    fillTerrain(g, GRASS);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 8)] = 1;
    // A wood along the road, where the offices go.
    for (let y = 9; y < 13; y++) for (let x = 4; x < 18; x++) g.terrain[idx(g, x, y)] = WOODS[2];
    s().loadGrid(g, [...INITIAL_TERRAIN_PALETTE]);
    s().setPlaying(true);
    s().setRoadWorks(true);
    s().setTool("placeStructure");
    s().setStructureDef("office-intern");
    const { w, h } = structureDef("office-intern")!.footprint;
    const trees = fellingOf(s().grid, s().palette, Array.from({ length: w * h }, (_, k) => ({ x: 5 + (k % w), y: 9 + Math.floor(k / w) }))).trees;
    expect(trees).toBeGreaterThan(0);
    const fellPrice = fellCost(trees).toNumber(), price = buildCost("office-intern")!.toNumber();
    // Enough to fell, far short of the building: which nobody pays for now.
    const had = fellPrice + price / 10;
    expect(had).toBeLessThan(fellPrice + price);
    useMoneyStore.setState({ money: new Decimal(had) });
    const offices = () => [...s().grid.structures.values()].filter((x) => x.def === "office-intern");

    s().commitStructure({ x: 5, y: 9 });
    expect(offices().length).toBe(1);
    expect(offices()[0].build).toBeDefined();
    // The felling was paid (the timber's price aside), and nothing of the building.
    expect(useMoneyStore.getState().money.toNumber()).toBeGreaterThanOrEqual(had - fellPrice);

    // And short of the felling itself, it is refused for the felling.
    useMoneyStore.setState({ money: new Decimal(0) });
    s().commitStructure({ x: 13, y: 9 });
    expect(offices().length).toBe(1);
    expect(s().notice?.text).toContain("to clear");
    expect(s().notice?.text).not.toContain("and build");
  });

  test("a landmark's site is cleared of its trees, and nothing asked for it", () => {
    setGroundMode("smooth");
    /** What is left in hand after a Studio is sited, on woodland or on grass. */
    const sited = (wood: boolean) => {
      const g = createGrid(30, 16);
      fillTerrain(g, GRASS);
      for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
      if (wood) for (let y = 6; y < 13; y++) for (let x = 6; x < 24; x++) g.terrain[idx(g, x, y)] = WOODS[2];
      s().loadGrid(g, [...INITIAL_TERRAIN_PALETTE]);
      s().setPlaying(true);
      useMoneyStore.setState({ money: new Decimal(1e6) });
      s().placeProject("studio");
      s().commitStructure({ x: 12, y: 6 });
      const site = [...s().grid.structures.values()].find((x) => x.def === "studio")!;
      const cells = Array.from({ length: site.w * site.h }, (_, k) => ({ x: site.x + (k % site.w), y: site.y + Math.floor(k / site.w) }));
      expect(fellingOf(s().grid, s().palette, cells).trees).toBe(0);
      return useMoneyStore.getState().money.toNumber();
    };
    expect(sited(true)).toBe(sited(false));
  });
});

describe("derelict buildings", () => {
  afterEach(() => s().setPlaying(false));

  test("cost to clear", () => {
    const g = createGrid(20, 20);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 8)] = 1;
    s().loadGrid(g);
    s().setTool("placeStructure");
    s().setStructureDef("derelict");
    s().commitStructure({ x: 5, y: 9 });
    const d = [...s().grid.structures.values()].find((x) => x.def === "derelict")!;
    s().setPlaying(true);
    s().setTool("demolish");
    useMoneyStore.setState({ money: new Decimal(1e6) });
    s().commitStructure({ x: d.x, y: d.y });
    expect(s().grid.structures.has(d.id)).toBe(false);
    expect(useMoneyStore.getState().money.toNumber()).toBeLessThanOrEqual(1e6 - 200);
  });

  test("cost to clear once: a click on one already ordered down pays nothing more", () => {
    const g = createGrid(20, 20);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 8)] = 1;
    s().loadGrid(g);
    s().setTool("placeStructure");
    s().setStructureDef("derelict");
    s().commitStructure({ x: 5, y: 9 });
    const d = [...s().grid.structures.values()].find((x) => x.def === "derelict")!;
    s().setPlaying(true);
    s().setRoadWorks(true);
    try {
      s().setTool("demolish");
      useMoneyStore.setState({ money: new Decimal(1e6) });
      s().commitStructure({ x: d.x, y: d.y });
      // Ordered down, and standing until the gang has had its time at it.
      expect(s().grid.razeJobs.length).toBe(1);
      expect(s().grid.structures.has(d.id)).toBe(true);
      const after = useMoneyStore.getState().money.toNumber();
      expect(after).toBeLessThanOrEqual(1e6 - 200);
      s().commitStructure({ x: d.x, y: d.y });
      s().commitStructure({ x: d.x, y: d.y });
      expect(s().grid.razeJobs.length).toBe(1);
      expect(useMoneyStore.getState().money.toNumber()).toBe(after);
    } finally {
      s().setRoadWorks(false);
    }
  });
});


describe("sewers under play rules", () => {
  afterEach(() => { s().setPlaying(false); useMoneyStore.setState({ money: new Decimal(0) }); });
  /** Ground at 4, a pond along x = 0. */
  const field = () => {
    const g = createGrid(20, 12);
    fillTerrain(g, 1);
    for (let i = 0; i < g.w * g.h; i++) g.height[i] = 4;
    for (let y = 0; y < g.h; y++) g.pool[idx(g, 0, y)] = 1;
    s().loadGrid(g);
    s().setPlaying(true);
    s().setTool("sewer");
  };
  const drag = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    useWorldStore.setState({ stroke: { tool: "sewer", brush: "line", anchor: a, head: b } });
    s().endStroke();
  };

  test("a drag lays a trunk underground, paid for, with its outfall and manholes; undo takes it up", () => {
    field();
    useMoneyStore.setState({ money: new Decimal(1e9) });
    drag({ x: 0, y: 4 }, { x: 12, y: 4 });
    const g = s().grid;
    expect(g.sewerFit[idx(g, 1, 4)]).toBe(SEWER_FIT.outfall);
    expect(g.sewerFit[idx(g, 12, 4)]).toBe(SEWER_FIT.node);
    expect(hasSewer(g, idx(g, 6, 4))).toBe(true);
    // Not the old above-ground kind.
    expect(g.main[idx(g, 6, 4)]).toBe(0);
    expect(useMoneyStore.getState().money.lt(1e9)).toBe(true);
    s().doUndo();
    expect(hasSewer(s().grid, idx(s().grid, 6, 4))).toBe(false);
  });

  test("without the money, nothing is laid", () => {
    field();
    drag({ x: 0, y: 4 }, { x: 12, y: 4 });
    expect(hasSewer(s().grid, idx(s().grid, 6, 4))).toBe(false);
    expect(s().notice?.text).toMatch(/Not enough money/);
  });

  test("a save with the old above-ground sewers has them underground once play starts", () => {
    const g = createGrid(20, 12);
    fillTerrain(g, 1);
    for (let i = 0; i < g.w * g.h; i++) g.height[i] = 4;
    for (let y = 0; y < g.h; y++) g.pool[idx(g, 0, y)] = 1;
    const p = planMain(g, Array.from({ length: 8 }, (_, k) => ({ x: 1 + k, y: 5 })), (x) => x === 0, false, true);
    if ("refused" in p) throw new Error(p.refused);
    layMain(g, p.cells, true);
    s().loadGrid(g);
    roundTrip();
    expect(s().grid.main[idx(s().grid, 4, 5)] & MAIN_SEWER).toBeTruthy();
    s().setPlaying(true);
    expect(s().grid.main[idx(s().grid, 4, 5)]).toBe(0);
    expect(hasSewer(s().grid, idx(s().grid, 4, 5))).toBe(true);
    expect(s().grid.sewerFit[idx(s().grid, 1, 5)]).toBe(SEWER_FIT.outfall);
  });

  test("a click on a trunk adds a manhole there, free", () => {
    field();
    useMoneyStore.setState({ money: new Decimal(1e9) });
    drag({ x: 0, y: 4 }, { x: 6, y: 4 });
    const had = useMoneyStore.getState().money;
    drag({ x: 3, y: 4 }, { x: 3, y: 4 });
    expect(s().grid.sewerFit[idx(s().grid, 3, 4)]).toBe(SEWER_FIT.node);
    expect(useMoneyStore.getState().money.eq(had)).toBe(true);
  });

  test("the AI lays a trunk along its own route, then a lateral down into it", () => {
    const g = createGrid(20, 12);
    fillTerrain(g, 1);
    for (let i = 0; i < g.w * g.h; i++) g.height[i] = 4;
    for (let y = 0; y < g.h; y++) g.pool[idx(g, 0, y)] = 1;
    commit(g, createHistory(), placeCommand(g, { ...structureDef("office-vibe")!, placement: undefined }, 10, 3)!);
    s().loadGrid(g);
    s().setPlaying(true);
    useMoneyStore.setState({ money: new Decimal(1e9) });
    // Beside its slop port (12, 4), round the south of it, to the pond.
    const trunk = [{ x: 13, y: 4 }, { x: 13, y: 5 }, { x: 13, y: 6 }, ...Array.from({ length: 12 }, (_, k) => ({ x: 12 - k, y: 6 }))];
    expect(laySewerPath(trunk)).toBe(true);
    const h = s().grid;
    expect(h.sewerFit[idx(h, 13, 4)]).toBe(SEWER_FIT.node);
    expect(h.sewerFit[idx(h, 1, 6)]).toBe(SEWER_FIT.outfall);
    expect(laySewerPath([{ x: 12, y: 4 }, { x: 13, y: 4 }], true)).toBe(true);
    expect(s().grid.main[idx(s().grid, 12, 4)] & MAIN_SEWER).toBeTruthy();
  });
});

describe("one tree is one tree", () => {
  const ground = groundMode();
  afterEach(() => { s().setPlaying(false); setGroundMode(ground); useMoneyStore.setState({ money: new Decimal(0) }); });

  test("too little to fell one: \"1 tree\", under Demolish and under a road", () => {
    setGroundMode("smooth");
    const g = createGrid(12, 12);
    fillTerrain(g, GRASS);
    // The smallest wood that holds exactly one tree.
    let at: { x: number; y: number } | null = null;
    for (const w of WOODS) {
      for (let k = 0; k < g.w * g.h && !at; k++) {
        g.terrain[k] = w;
        const c = { x: k % g.w, y: Math.floor(k / g.w) };
        if (fellingOf(g, [...INITIAL_TERRAIN_PALETTE], [c]).trees === 1 && c.x > 1 && c.x < g.w - 2) at = c; else g.terrain[k] = GRASS;
      }
    }
    expect(at).not.toBeNull();
    s().loadGrid(g, [...INITIAL_TERRAIN_PALETTE]);
    s().setPlaying(true);
    useMoneyStore.setState({ money: new Decimal(0) });
    s().setTool("demolish");
    s().beginStroke(at!); s().endStroke();
    expect(s().notice?.text).toMatch(/^Not enough money to clear 1 tree: /);
    useWorldStore.setState({ notice: null });
    s().setTool("paintRoad");
    s().beginStroke(at!); s().endStroke();
    expect(s().notice?.text).toMatch(/^Not enough money to clear 1 tree: /);
  });
});

describe("what is kept by a building's number is its own map's", () => {
  test("a strike, a farm's milk and its last pay do not carry to a new company's map, where the numbers start again", async () => {
    const { houseWork, setHouseWork } = await import("../world/events/closures");
    const { dairy, harvestMilk } = await import("../world/farms/oat-milk");
    const { lastPay } = await import("../world/farms/ledger");
    const fresh = () => { const g = createGrid(12, 12); fillTerrain(g, 1); return g; };
    useWorldStore.getState().loadGrid(fresh());
    const until = Date.now() + 3_600_000;
    setHouseWork([1, 2], 0.4, until);
    harvestMilk(dairy, 3, 10);
    dairy.stock.set(4, 2);
    lastPay.set(3, 500);
    // The same map still: nothing forgotten by a step, or by asking.
    expect(houseWork(1)).toBe(0.4);
    // Another map: its home 1 is not on strike, its farm 3 has an empty silo and has been paid nothing.
    useWorldStore.getState().loadGrid(fresh());
    expect(houseWork(1)).toBe(1);
    expect(houseWork(2)).toBe(1);
    expect(dairy.silo.size + dairy.stock.size + dairy.from.size + dairy.vans.size).toBe(0);
    expect(lastPay.size).toBe(0);
    // And a blank map made by resizing, likewise.
    setHouseWork([1], 0.4, until);
    lastPay.set(1, 9);
    useWorldStore.getState().resize(12, 12);
    expect(houseWork(1)).toBe(1);
    expect(lastPay.size).toBe(0);
  });
});

describe("an event's answer", () => {
  test("a free choice that has been done on the map is kept, as a paid one is; one not yet done may still be changed", () => {
    const choices = [{ id: "lean", label: "Lean in", cost: "" }, { id: "bank", label: "Bank it", cost: "" }];
    const ev = { id: 7, kind: "viral", phase: "warning", where: { x: 1, y: 1 }, title: "", text: "", strikesAt: Date.now() + 20_000, choices, chosen: "lean" };
    useWorldStore.setState({ events: [ev] as never });
    useWorldStore.getState().respondToEvent(7, "bank");
    expect(useWorldStore.getState().events[0].chosen).toBe("bank");
    // Leaned in, and its rule in force already: banking it as well is refused.
    useWorldStore.setState({ events: [{ ...ev, acted: "lean" }] as never });
    useWorldStore.getState().respondToEvent(7, "bank");
    expect(useWorldStore.getState().events[0].chosen).toBe("lean");
    useWorldStore.setState({ events: [] });
  });
});
