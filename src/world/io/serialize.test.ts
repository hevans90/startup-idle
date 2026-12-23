import { describe, expect, test } from "bun:test";
import { DIR } from "../../iso/dir";
import { createFleet, restoreFleet } from "../boats/fleet";
import {
  RAMP, createGrid, fillTerrain, idx, rampAt, setDeck, setHeight, setPaved, setRamp,
  setTerrain, setInflow, setSource, sourceAt,
} from "../grid";
import { commit, createHistory } from "../edit/commands";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import {
  DECK_SLOT, createWaterField, depthAt, pourAt, setWaterEdge, slotDepthAt, stepWater, totalVolume,
} from "../water/field";
import { setGroundMode } from "../render/ground-mode";
import {
  WORLD_FILE_VERSION, WorldFileError, deserializeWorld, fromJSON,
  serializeWorld, toJSON,
} from "./serialize";

/** A test of the stepped ground's own exactness: a tile's floor flat, so its depth comes back to the half step. */
const onSteps = (fn: () => void) => () => { setGroundMode("steps"); try { fn(); } finally { setGroundMode("smooth"); } };

const PAL = { terrain: [null, "grass.png", "dirt.png"], paved: [null, "road.png"] };

function sample(w = 12, h = 9) {
  const g = createGrid(w, h);
  fillTerrain(g, 1);
  setTerrain(g, 3, 4, 2);
  setTerrain(g, 0, 0, 0);          // a void cell
  setHeight(g, 5, 5, 6);
  setHeight(g, 6, 6, -4);          // negative, to exercise Int8
  setPaved(g, 2, 2, 1);
  g.pool[idx(g, 5, 5)] = 7;        // standing water, which a map is allowed to have
  g.fluid[idx(g, 5, 5)] = 1;
  return g;
}

describe("round trip", () => {
  test("a demolition under way keeps its number to itself: the next job ordered after a load takes a new one", () => {
    const g = sample();
    g.razeJobs.push({ id: 1, structure: 7, x: 2, y: 2, t: 0, need: 20, at: 0 }, { id: 2, structure: 8, x: 6, y: 2, t: 0, need: 20, at: 0 });
    g.nextLineJob = 3;
    const { grid } = fromJSON(toJSON(serializeWorld(g, PAL)));
    expect(grid.razeJobs.map((j) => j.id)).toEqual([1, 2]);
    expect(grid.nextLineJob).toBe(3);
  });

  test("a lot saved half set out — when a lot was a site — opens finished; a site of anything else stays one", () => {
    const g = sample();
    commit(g, createHistory(), placeCommand(g, structureDef("kit:intern.t0")!, 8, 2)!);
    commit(g, createHistory(), placeCommand(g, structureDef("office-intern")!, 8, 5)!);
    const build = { done: 3, need: 24, delivered: 1, deliveries: 1, cost: 10, priority: 2, updatedAt: 0 };
    for (const s of g.structures.values()) s.build = { ...build };
    const { grid } = deserializeWorld(serializeWorld(g, PAL));
    const back = [...grid.structures.values()];
    expect(back.find((s) => s.def === "kit:intern.t0")!.build).toBeUndefined();
    expect(back.find((s) => s.def === "office-intern")!.build).toMatchObject({ done: 3, need: 24 });
  });

  test("the sewers under the ground survive, and a map without any saves none", () => {
    const g = sample();
    expect(serializeWorld(g, PAL)).not.toHaveProperty("sewer");
    g.sewer[idx(g, 3, 3)] = DIR.S | 16;
    g.sewer[idx(g, 4, 3)] = DIR.N;
    g.sewerFit[idx(g, 4, 3)] = 2;
    const { grid } = deserializeWorld(serializeWorld(g, PAL));
    expect([...grid.sewer]).toEqual([...g.sewer]);
    expect([...grid.sewerFit]).toEqual([...g.sewerFit]);
  });

  test("every layer survives exactly", () => {
    const g = sample();
    const { grid } = deserializeWorld(serializeWorld(g, PAL));
    expect(grid.w).toBe(g.w);
    expect(grid.h).toBe(g.h);
    expect([...grid.terrain]).toEqual([...g.terrain]);
    expect([...grid.height]).toEqual([...g.height]);
    expect([...grid.paved]).toEqual([...g.paved]);
    expect([...grid.pool]).toEqual([...g.pool]);
  });

  test("a saved map keeps its water", () => {
    // It did not, and the reason it did not was that the grid had nowhere to
    // put a depth: `fluid` recorded WHICH fluid had been poured on a cell and
    // never how much, so every lake on a map went down the drain on save and
    // the map opened as the empty basin it had been carved out of.
    const g = sample();
    const { grid } = fromJSON(toJSON(serializeWorld(g, PAL)));
    expect(grid.pool[idx(grid, 5, 5)]).toBe(7);
    expect(grid.fluid[idx(grid, 5, 5)]).toBe(1);
  });

  test("saving a RUNNING world keeps the water where it has got to", onSteps(() => {
    // Pouring is not an edit. It puts water into the running world rather than
    // into the grid, which is why it is not undoable and why the grid knows
    // nothing about it — so a file written from the grid alone comes back as
    // the empty basin the map started as, however long you spent filling it.
    const g = createGrid(12, 12);
    fillTerrain(g, 1);
    for (let y = 4; y <= 7; y++) for (let x = 4; x <= 7; x++) setHeight(g, x, y, -6);
    const field = createWaterField(g);
    setWaterEdge(field, false);
    pourAt(field, 5, 5, 40, 1);
    for (let n = 0; n < 120; n++) stepWater(field, 1 / 60);   // let it find its level

    // Without the field: the authored layer, which is nothing.
    const dry = deserializeWorld(serializeWorld(g, PAL)).grid;
    expect([...dry.pool].every((v) => v === 0)).toBe(true);

    // With it: the water as it stands.
    const wet = deserializeWorld(serializeWorld(g, PAL, field)).grid;
    expect([...wet.pool].some((v) => v > 0)).toBe(true);
    // And re-opening it puts that water back where it was. Near enough, and
    // the bound is the ROUNDING and not a number picked to pass: the layer
    // holds whole half steps, so a tile can be out by half of one, and the
    // depth that comes back is within that of the depth that went in.
    //
    // EVERY TILE, AT THE SAME INSTANT, and not one tile against a number. Two
    // seconds is not long enough for this basin to find its level — it is
    // still sloshing between one and three at the centre, and fifteen seconds
    // on it is out by a third — so "the middle is deeper than one" sampled the
    // slosh, and failed whenever the trough was passing. The snapshot is of
    // the water as it STANDS, wave and all, and that is what is checked.
    const again = createWaterField(wet);
    let held = 0;
    for (let y = 0; y < g.h; y++) {
      for (let x = 0; x < g.w; x++) {
        expect(Math.abs(depthAt(again, x, y) - depthAt(field, x, y))).toBeLessThanOrEqual(0.5 + 1e-6);
        held += depthAt(again, x, y);
      }
    }
    expect(held).toBeGreaterThan(16);                 // a basin's worth, not a film
    // Whole-map volume the same way: a tile may lose what rounding can take
    // off it, half a step a column OR ALL OF IT if it holds less, and nothing
    // may be gained that was not there. Counted off the FIELD, and not off
    // the tiles the file came back wet on: the film a slosh leaves on the rim
    // is under half a step a tile, rounds to nothing, and so was exactly the
    // water the old count left out — this passed or failed on how many rim
    // tiles happened to round up at the instant it was saved, 22 one way and
    // 16 the other.
    let slack = 0;
    for (let y = 0; y < g.h; y++) {
      for (let x = 0; x < g.w; x++) slack += Math.min(depthAt(field, x, y), 0.5) * 16;
    }
    expect(Math.abs(totalVolume(again, wet) - totalVolume(field, g))).toBeLessThan(slack);
  }));

  test("on the continuous surface a lake at rest by sloping shores comes back the same size, at the same level", () => {
    // Saved as its LEVEL over each tile's height, as it is filled back: a depth saved by a shore came back short. (A
    // shore tile whose middle stands over the water still comes back dry: what is lost is a shoreline's film.)
    const g = createGrid(16, 16);
    fillTerrain(g, 1);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) setHeight(g, x, y, Math.min(0, Math.round(Math.hypot(x - 7.5, y - 7.5) * 2 - 10)));
    const field = createWaterField(g);
    setWaterEdge(field, false);
    pourAt(field, 7, 7, 60, 1);
    for (let n = 0; n < 6000; n++) stepWater(field, 1 / 30);
    const again = createWaterField(deserializeWorld(serializeWorld(g, PAL, field)).grid);
    const v0 = totalVolume(field, g), v1 = totalVolume(again, g);
    expect(v0).toBeGreaterThan(100);
    expect(Math.abs(v1 - v0) / v0).toBeLessThan(0.12);
    expect(Math.abs(depthAt(again, 7, 7) - depthAt(field, 7, 7))).toBeLessThan(0.5);
  }, 30_000);

  test("and the water ON A BRIDGE comes back on the bridge", onSteps(() => {
    // The file's pool layer is one number a tile, and a bridged tile has two
    // surfaces. Saved from the ground storey alone, the puddle on the span
    // was lost and the river under it kept — or, poured from the old layer,
    // would have gone into the river. Each storey has its own layer now.
    const g = createGrid(8, 8);
    fillTerrain(g, 1);
    for (let y = 0; y < 8; y++) for (let x = 3; x <= 4; x++) setHeight(g, x, y, -8);
    for (let x = 3; x <= 4; x++) setDeck(g, x, 4, 1, 4);
    const field = createWaterField(g);
    setWaterEdge(field, false);
    pourAt(field, 3, 4, 3, 1);                      // onto the deck
    pourAt(field, 4, 2, 5, 1);                      // into the channel, off it
    const before = {
      deck: slotDepthAt(field, 3, 4, DECK_SLOT), ground: depthAt(field, 3, 4),
      channel: depthAt(field, 4, 2),
    };
    expect(before.deck).toBe(3);
    expect(before.ground).toBe(0);

    const wet = deserializeWorld(serializeWorld(g, PAL, field)).grid;
    expect(wet.deckPool[idx(wet, 3, 4)]).toBe(3);
    expect(wet.pool[idx(wet, 3, 4)]).toBe(0);
    const again = createWaterField(wet);
    expect(slotDepthAt(again, 3, 4, DECK_SLOT)).toBe(before.deck);
    expect(depthAt(again, 3, 4)).toBe(before.ground);
    expect(depthAt(again, 4, 2)).toBe(before.channel);
  }));

  test("and a deck taken down since drops what was saved on it", () => {
    // A deck pool with no deck has nothing to stand on. It is dropped rather
    // than written into a slot that is not there — or onto the riverbed,
    // which would be water the map never had in that place.
    const g = createGrid(6, 6);
    fillTerrain(g, 1);
    g.deckPool[idx(g, 2, 2)] = 4;
    const field = createWaterField(g);
    expect(depthAt(field, 2, 2)).toBe(0);
    expect(totalVolume(field, g)).toBe(0);
  });

  test("but the snapshot is only what is STANDING", () => {
    // A film thinner than half a half step rounds away, which is deliberate:
    // friction always leaves one on a flat plain, and a saved map that came
    // back with a millimetre of water over every tile would be worse than one
    // that came back dry.
    const g = createGrid(8, 8);
    fillTerrain(g, 1);
    const field = createWaterField(g);
    setWaterEdge(field, false);
    pourAt(field, 4, 4, 0.3, 1);                  // a smear, under half a step
    const { grid } = deserializeWorld(serializeWorld(g, PAL, field));
    expect([...grid.pool].every((v) => v === 0)).toBe(true);
  });

  test("and a file written before maps could hold any opens dry", () => {
    // Optional on read rather than a version bump, like `ramp`: a map from
    // before this is a valid map, and it is a dry one.
    const file = serializeWorld(sample(), PAL);
    delete (file as { pool?: string }).pool;
    const { grid } = deserializeWorld(file);
    expect([...grid.pool].every((v) => v === 0)).toBe(true);
  });

  test("a river fed over the edge is still fed when the map comes back", () => {
    // The layer is small and it is the whole difference between a map that
    // opens with a river running and one that opens with a river draining:
    // `pool` saves the water that is in the channel, so a file that lost its
    // inflow would look right for about a minute. @see Grid.inflow
    const g = sample();
    setInflow(g, 0, 3, 8);
    setInflow(g, g.w - 1, 4, -2);        // signed: a level below the ground
    const { grid } = fromJSON(toJSON(serializeWorld(g, PAL)));
    expect([...grid.inflow]).toEqual([...g.inflow]);
  });

  test("and a file written before there were any opens with none", () => {
    const file = serializeWorld(sample(), PAL);
    delete (file as { inflow?: string }).inflow;
    const { grid } = deserializeWorld(file);
    expect([...grid.inflow].every((v) => v === 0)).toBe(true);
  });

  test("through JSON text too", () => {
    const g = sample();
    const { grid } = fromJSON(toJSON(serializeWorld(g, PAL)));
    expect([...grid.terrain]).toEqual([...g.terrain]);
    expect([...grid.height]).toEqual([...g.height]);
  });

  test("negative heights survive (Int8, not Uint8)", () => {
    const g = createGrid(4, 4);
    setHeight(g, 1, 1, -128);
    setHeight(g, 2, 2, 127);
    const { grid } = deserializeWorld(serializeWorld(g, PAL));
    expect(grid.height[1 * 4 + 1]).toBe(-128);
    expect(grid.height[2 * 4 + 2]).toBe(127);
  });

  test("the height range is recomputed on load, not trusted", () => {
    const g = sample();
    const { grid } = deserializeWorld(serializeWorld(g, PAL));
    expect(grid.minHeight).toBe(-4);
    expect(grid.maxHeight).toBe(6);
  });

  test("structureAt is reset to empty", () => {
    const { grid } = deserializeWorld(serializeWorld(sample(), PAL));
    expect([...grid.structureAt].every((v) => v === -1)).toBe(true);
  });

  test("the palette travels with the file", () => {
    const { palette } = deserializeWorld(serializeWorld(sample(), PAL));
    expect(palette.terrain).toEqual(PAL.terrain);
    expect(palette.paved).toEqual(PAL.paved);
  });

  /**
   * base64 keeps a big map small — JSON number arrays would not.
   *
   * Five dense layers at 64²: terrain and paved and fluid as Uint16, height as
   * Int8, ramp as Uint8 — about 44KB of base64 all told, against several
   * hundred KB as decimal text. Every layer added costs its own share, which is
   * the price of the format being a plain dump; a run-length pass would mostly
   * erase it, since a typical map is almost entirely zeroes outside `terrain`.
   */
  test("a 64² map encodes compactly", () => {
    const g = createGrid(64, 64);
    fillTerrain(g, 1);
    const json = toJSON(serializeWorld(g, PAL));
    // Twelve dense layers of 4,096 cells, base64. The budget is a guard
    // against a layer being written as something other than packed bytes, not
    // a tight fit — each byte-wide one costs about 5.5KB and it should be
    // obvious in a diff when one arrives. It has caught two: `inflow`, and
    // `deck`, which arrived as a Uint16 of materials and left as a Uint8 flag
    // once the budget made the duplicated material obvious.
    // @see Grid.inflow, Grid.deck
    expect(json.length).toBeLessThan(88_000);
    const { grid } = fromJSON(json);
    expect([...grid.terrain]).toEqual([...g.terrain]);
  });

  test("a large map survives the base64 chunking path", () => {
    const g = createGrid(128, 128);
    for (let i = 0; i < g.terrain.length; i++) g.terrain[i] = i % 3;
    const { grid } = deserializeWorld(serializeWorld(g, PAL));
    expect([...grid.terrain]).toEqual([...g.terrain]);
  });
});

describe("rejects malformed files", () => {
  const bad = (f: unknown) => () => deserializeWorld(f);
  test("non-objects", () => {
    expect(bad(null)).toThrow(WorldFileError);
    expect(bad("nope")).toThrow(WorldFileError);
  });
  test("wrong version", () => {
    const f = serializeWorld(sample(), PAL);
    expect(bad({ ...f, version: 99 })).toThrow(/unsupported version/);
  });
  test("bad size", () => {
    const f = serializeWorld(sample(), PAL);
    expect(bad({ ...f, w: 0 })).toThrow(/bad size/);
    expect(bad({ ...f, h: 4.5 })).toThrow(/bad size/);
  });
  test("missing layers", () => {
    const f = serializeWorld(sample(), PAL);
    expect(bad({ ...f, height: undefined })).toThrow(/missing layer/);
  });
  test("version is stamped", () => {
    expect(serializeWorld(sample(), PAL).version).toBe(WORLD_FILE_VERSION);
  });
});

describe("palette index 0 stays VOID", () => {
  /** If index 0 were a material, every other index would shift by one. */
  test("a file claiming otherwise is corrected", () => {
    const f = serializeWorld(sample(), PAL);
    const { palette } = deserializeWorld({
      ...f,
      palette: { terrain: ["oops.png", "grass.png"], paved: ["oops.png"] },
    });
    expect(palette.terrain[0]).toBeNull();
    expect(palette.paved[0]).toBeNull();
  });
});

describe("ramp layer", () => {
  test("round-trips, so a labelled ramp survives a save", () => {
    const grid = createGrid(6, 6, 1);
    setRamp(grid, 2, 3, RAMP.E);
    setRamp(grid, 4, 1, RAMP.W);
    const { grid: back } = fromJSON(toJSON(serializeWorld(grid, PAL)));
    expect(rampAt(back, 2, 3)).toBe(RAMP.E);
    expect(rampAt(back, 4, 1)).toBe(RAMP.W);
    expect(rampAt(back, 0, 0)).toBe(RAMP.NONE);
  });

  test("a file written before ramps existed still opens, entirely level", () => {
    const grid = createGrid(6, 6, 1);
    setRamp(grid, 2, 3, RAMP.E);
    const file = serializeWorld(grid, PAL);
    delete file.ramp;
    const { grid: back } = deserializeWorld(JSON.parse(JSON.stringify(file)));
    expect(back.ramp.some((v) => v !== 0)).toBe(false);
  });
});

describe("the old pipe layer", () => {
  test("a file from before water mains opens with its pipes made mains: joined as they touched, and none written back", () => {
    const grid = createGrid(6, 6, 1);
    const file = serializeWorld(grid, PAL);
    expect(file.pipe).toBeUndefined();
    // As such a file had them: a facing a cell, base64 of bytes.
    const old = new Uint8Array(36);
    old[idx(grid, 2, 3)] = DIR.S; old[idx(grid, 3, 3)] = DIR.S;
    file.pipe = btoa(String.fromCharCode(...old));
    const { grid: back } = fromJSON(toJSON(file));
    // S is x+1: the two touch, and are one run capped at its open end.
    expect(back.main[idx(back, 2, 3)]).toBe(DIR.S);
    expect(back.main[idx(back, 3, 3)]).toBe(DIR.N);
    expect(back.mainEnd[idx(back, 3, 3)]).not.toBe(0);
    expect(serializeWorld(back, PAL).pipe).toBeUndefined();
  });

  test("a file with none still opens, with no mains", () => {
    const { grid: back } = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(createGrid(6, 6, 1), PAL))));
    expect(back.main.some((v) => v !== 0)).toBe(false);
  });
});

describe("source layer", () => {
  test("springs and drains round-trip, signs and all", () => {
    // The water they produce does not survive a save and should not: depth is
    // live state. The TAP does, which is what makes a river reload as a river
    // rather than as the puddle it happened to be when you saved.
    const grid = createGrid(6, 6, 1);
    setSource(grid, 1, 2, 8);
    setSource(grid, 4, 4, -8);
    const { grid: back } = fromJSON(toJSON(serializeWorld(grid, PAL)));
    expect(sourceAt(back, 1, 2)).toBe(8);
    expect(sourceAt(back, 4, 4)).toBe(-8);
    expect(sourceAt(back, 0, 0)).toBe(0);
  });

  test("a file written before springs existed still opens, with none", () => {
    const grid = createGrid(6, 6, 1);
    setSource(grid, 1, 2, 8);
    const file = serializeWorld(grid, PAL);
    delete file.source;
    const { grid: back } = deserializeWorld(JSON.parse(JSON.stringify(file)));
    expect(back.source.some((v) => v !== 0)).toBe(false);
  });
});

describe("structures", () => {
  test("survive a round trip, and the layer is rebuilt from them", () => {
    const g = createGrid(8, 8);
    fillTerrain(g, 1);
    const hist = createHistory();
    commit(g, hist, placeCommand(g, structureDef("kit:intern.t1")!, 2, 2)!);
    commit(g, hist, placeCommand(g, structureDef("kit:intern.t0")!, 0, 7)!);

    const back = fromJSON(toJSON(serializeWorld(g, { terrain: [null, "a"], paved: [null] }))).grid;
    expect([...back.structures.values()]).toEqual([...g.structures.values()]);
    // structureAt is NOT in the file — stamping the records must reproduce it
    expect([...back.structureAt]).toEqual([...g.structureAt]);
  });

  test("the next id clears every id in the file, so nothing aliases", () => {
    const g = createGrid(8, 8);
    fillTerrain(g, 1);
    const hist = createHistory();
    commit(g, hist, placeCommand(g, structureDef("kit:intern.t0")!, 1, 1)!);
    const back = fromJSON(toJSON(serializeWorld(g, { terrain: [null, "a"], paved: [null] }))).grid;
    expect(back.nextStructureId).toBeGreaterThan(
      Math.max(...[...back.structures.keys()]),
    );
  });

  test("a file with no structures loads as a map with none", () => {
    const g = createGrid(4, 4);
    const file = serializeWorld(g, { terrain: [null], paved: [null] });
    delete file.structures;
    expect(fromJSON(toJSON(file)).grid.structures.size).toBe(0);
  });

  test("one unreadable record is skipped, not fatal for the whole map", () => {
    const g = createGrid(6, 6);
    fillTerrain(g, 1);
    const file = serializeWorld(g, { terrain: [null, "a"], paved: [null] });
    file.structures = [
      { id: 1, def: "kit:intern.t0", x: 1, y: 1, w: 1, h: 1 },
      { id: 2, def: 7, x: 2, y: 2, w: 1, h: 1 } as never,   // def is not a string
    ];
    const back = fromJSON(toJSON(file)).grid;
    expect(back.structures.size).toBe(1);
    expect(back.terrain[0]).toBe(1);                        // the rest of the map survived
  });

  test("a site's build drone is kept, in the air or landed, and one that will not read is dropped", () => {
    const g = createGrid(8, 8);
    fillTerrain(g, 1);
    const file = serializeWorld(g, { terrain: [null, "a"], paved: [null] });
    const build = { done: 0, need: 10, delivered: 0, deliveries: 2, cost: 100, priority: 2 as const, updatedAt: 5 };
    const drone = { from: { x: 0.5, y: 0.5 }, to: { x: 4, y: 4 }, t: 0.25, fly: 0.75 };
    file.structures = [
      { id: 1, def: "office", x: 1, y: 1, w: 2, h: 2, build: { ...build, drone, plant: false } },
      { id: 2, def: "office", x: 4, y: 4, w: 2, h: 2, build: { ...build, drone: { ...drone, fly: "far" } as never } },
      { id: 3, def: "office", x: 1, y: 5, w: 2, h: 2, build },
    ];
    const back = fromJSON(toJSON(file)).grid;
    expect(back.structures.get(1)!.build).toEqual({ ...build, drone, plant: false });
    expect(back.structures.get(2)!.build).toEqual(build);
    expect(back.structures.get(3)!.build).toEqual(build);
  });
});

describe("boats", () => {
  const fleetOf = (...boats: [number, number, number][]) => {
    const f = createFleet();
    for (const [x, y, heading] of boats) {
      f.boats.push({
        id: f.next++, x, y, vx: 0.3, vy: 0, heading, z: 1, vz: 0, pitch: 0, roll: 0,
        afloat: true, phase: 0, motor: 0,
      });
    }
    return f;
  };

  test("where they are and which way they face survive the file", () => {
    const f = fleetOf([3.25, 4.5, 0.7], [8, 2.125, -2]);
    const { boats } = fromJSON(toJSON(serializeWorld(sample(), PAL, undefined, f)));
    expect(boats).toEqual([{ x: 3.25, y: 4.5, heading: 0.7 }, { x: 8, y: 2.125, heading: -2 }]);
  });

  test("a file from before boats opens with none, and a bad record is skipped", () => {
    expect(deserializeWorld(serializeWorld(sample(), PAL)).boats).toEqual([]);
    const file = serializeWorld(sample(), PAL, undefined, fleetOf([3, 3, 0]));
    (file as { boats: unknown[] }).boats.push(
      { x: 99, y: 3, heading: 0 },            // off the map
      { x: 2, y: "3", heading: 0 },           // not a number
      null,
    );
    expect(deserializeWorld(file).boats).toEqual([{ x: 3, y: 3, heading: 0 }]);
  });

  test("and come back on the water when the map is loaded", () => {
    const g = sample();
    const field = createWaterField(g);
    const f = createFleet();
    restoreFleet(f, field.columns, [{ x: 3, y: 3, heading: 1 }]);
    expect(f.boats).toHaveLength(1);
    expect(f.boats[0]).toMatchObject({ x: 3, y: 3, heading: 1, vx: 0, vy: 0 });
  });
});
