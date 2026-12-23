import { describe, expect, test } from "bun:test";

import { createGrid, fillTerrain, idx, type Structure } from "../grid";
import { MOOD, MOVE_OUT_EVERY, NEED_MOOD, liveMoods, moodOffsets, moodsOf, moodWord, stepMood, tooUnhappy } from "./mood";
import type { NeedId } from "./services";
import { commit, createHistory } from "../edit/commands";
import { createNetwork } from "../roads/network";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";

/** A grid with these structures on it, by id. */
function town(list: Partial<Structure>[]) {
  const g = createGrid(40, 40);
  list.forEach((s, k) => g.structures.set(k + 1, { id: k + 1, x: 0, y: 0, w: 1, h: 1, def: "kit:intern.t0", ...s } as Structure));
  return g;
}
const cover = (entries: [number, NeedId[]][]) => new Map(entries.map(([id, s]) => [id, new Set(s)]));

describe("a house's mood", () => {
  test("minds the flood line, unless a flood is on it already, and likes a farm's fields round it", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }, { x: 9, y: 9, residents: 2 }]);
    const at = (flooded: Set<number>) => moodsOf(g, new Map(), new Map(), new Set(), flooded, undefined, 0, undefined, undefined, undefined, new Set([1]), (s) => s.id === 2);
    expect(at(new Set()).get(1)!.parts.map((p) => p.why)).toContain("floods here");
    expect(at(new Set([1])).get(1)!.parts.map((p) => p.why)).not.toContain("floods here");
    expect(at(new Set()).get(2)!.parts).toContainEqual({ why: "fresh food", points: MOOD.fresh });
    expect(at(new Set()).get(2)!.parts.map((p) => p.why)).not.toContain("floods here");
    // And the weather is in every house's mood, one way or the other or not at all.
    const under = (w: "grim" | "fair" | "firstSnow" | null) => moodsOf(g, new Map(), new Map(), new Set(), new Set(), undefined, 0, undefined, undefined, undefined, new Set(), undefined, w).get(1)!;
    expect(under("grim").parts).toContainEqual({ why: "grim weather", points: MOOD.grimWeather });
    expect(under("fair").parts).toContainEqual({ why: "fine weather", points: MOOD.fairWeather });
    expect(under("firstSnow").parts).toContainEqual({ why: "first snow", points: MOOD.firstSnow });
    expect(under("grim").total).toBe(under(null).total + MOOD.grimWeather);
  });

  test("enjoys a water view — unless slop has fouled the water", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }]);
    const sees = () => true;
    const clean = moodsOf(g, new Map(), cover([[1, ["food"]]]), new Set(), new Set(), sees).get(1)!;
    const fouled = moodsOf(g, new Map(), cover([[1, ["food"]]]), new Set(), new Set(), sees, 0, new Set([1])).get(1)!;
    expect(clean.parts.map((p) => p.why)).toContain("water view");
    expect(fouled.parts.map((p) => p.why)).toEqual(["food", "polluted water"]);
    expect(fouled.total).toBe(NEED_MOOD.intern + MOOD.polluted);
  });

  test("adds up its kind's needs met — not another kind's — and has none to complain of near work", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }, { def: "garage", x: 1, y: 1, w: 2 }]);
    const moods = moodsOf(g, new Map([[1, { tiles: 3, eff: 1, to: 2 }]]), cover([[1, ["food", "nightlife", "coffee"]]]));
    expect(moods.get(1)!.parts.map((p) => p.why)).toEqual(["food", "nightlife"]);
    expect(moods.get(1)!.total).toBe(2 * NEED_MOOD.intern);
    expect(moodWord(moods.get(1)!.total)).toBe("Content");
  });

  test("suffers a long commute, no services, and spilled sludge on the doorstep", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }, { def: "garage", x: 30, y: 30, w: 2 }]);
    const commute = new Map([[1, { tiles: 40, eff: 0.6, to: 2 }]]);
    const clean = moodsOf(g, commute, new Map()).get(1)!;
    const sludged = moodsOf(g, commute, new Map(), new Set([1])).get(1)!;
    expect(clean.parts.map((p) => p.why)).toEqual(["long commute", "unmet needs"]);
    expect(sludged.parts.map((p) => p.why)).toEqual(["long commute", "unmet needs", "sludge"]);
    expect(sludged.total).toBe(Math.max(-40, -24 + MOOD.unmet + MOOD.sludge));
    expect(tooUnhappy(sludged)).toBe(true);
  });

  test("does not count a commute against anyone with nowhere to work yet", () => {
    const g = town([{ x: 5, y: 5, residents: 2 }]);
    const moods = moodsOf(g, new Map([[1, { tiles: null, eff: 0.25, to: null }]]), cover([[1, ["food"]]]));
    expect(moods.get(1)!.parts.some((p) => p.why === "no road to work")).toBe(false);
  });

  test("a dense house of a kind that needs quiet wants a park, and a wonder nearby cheers anyone", () => {
    const g = town([{ def: "kit:10x_dev.t2", x: 5, y: 5, residents: 12 }, { def: "kit:intern.t2", x: 7, y: 5, residents: 12 }, { def: "datacentre", x: 9, y: 5, w: 3, h: 3 }]);
    const moods = moodsOf(g, new Map(), cover([[1, ["health"]], [2, ["food"]]]));
    expect(moods.get(1)!.parts.map((p) => p.why)).toEqual(["a doctor", "crowded", "near a wonder"]);
    expect(moods.get(2)!.parts.map((p) => p.why)).toEqual(["food", "near a wonder"]);
  });

  test("trees round a house are greenery, and quiet it as a park would", () => {
    const g = town([{ def: "kit:10x_dev.t2", x: 5, y: 5, residents: 12 }]);
    const moods = moodsOf(g, new Map(), cover([[1, ["health"]]]), new Set(), new Set(), () => false, 0, new Set(), new Map(), () => true);
    expect(moods.get(1)!.parts.map((p) => p.why)).toEqual(["a doctor", "greenery"]);
    expect(moods.get(1)!.total).toBe(NEED_MOOD["10x_dev"] + MOOD.green);
  });

  test("greenery is counted from the trees within reach, and only on the continuous surface", async () => {
    const { greenAround } = await import("./desirability");
    const { setGroundMode } = await import("../render/ground-mode");
    const { COVER } = await import("../vegetation/fields");
    const g = createGrid(20, 20);
    for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) { g.veg.cover[y * 20 + x] = COVER.wood; g.veg.density[y * 20 + x] = 2; }
    setGroundMode("steps");
    expect(greenAround(g)[4 * 20 + 7]).toBe(0);
    setGroundMode("smooth");
    try {
      const green = greenAround(g);
      expect(green[4 * 20 + 7]).toBe(4);
      expect(green[4 * 20 + 4]).toBe(16);
      expect(green[4 * 20 + 9]).toBe(0);
    } finally { setGroundMode("smooth"); }
  });
});

describe("the town's mood", () => {
  test("leans each kind toward its houses, weighted by who lives where", () => {
    const g = town([{ x: 1, y: 1, residents: 1 }, { def: "kit:intern.t1", x: 3, y: 3, residents: 3 }, { def: "kit:vibe_coder.t0", x: 5, y: 5, residents: 0 }]);
    const moods = new Map([[1, { total: 20, parts: [] }], [2, { total: -20, parts: [] }], [3, { total: 30, parts: [] }]]);
    expect(moodOffsets(g, moods)).toEqual({ intern: (20 - 60) / 4 });
  });

  test("a miserable house loses someone every so often, and a content one nobody", () => {
    const g = town([{ x: 1, y: 1, residents: 2 }, { x: 3, y: 3, residents: 2 }]);
    const moods = new Map([[1, { total: -30, parts: [] }], [2, { total: 5, parts: [] }]]);
    const u = new Map();
    expect(stepMood(u, g, moods, MOVE_OUT_EVERY - 1)).toEqual([]);
    expect(stepMood(u, g, moods, 2)).toEqual([1]);
    expect(g.structures.get(1)!.residents).toBe(1);
    expect(g.structures.get(2)!.residents).toBe(2);
  });
});

describe("the moods kept", () => {
  test("are worked out again when people move in, which is no edit of the map", () => {
    const g = createGrid(40, 10);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
    const h = createHistory();
    for (const [def, x] of [["garage", 0], ["kit:intern.t0", 38]] as const) {
      const d = structureDef(def)!;
      commit(g, h, placeCommand(g, d, x, 5 - d.footprint.h)!);
    }
    const net = createNetwork(g), house = [...g.structures.values()].find((s) => s.def === "kit:intern.t0")!;
    house.residents = 0;
    const was = liveMoods(g, net), rev = g.rev;
    expect(liveMoods(g, net)).toBe(was);
    house.residents = 2;
    expect(g.rev).toBe(rev);
    expect(liveMoods(g, net)).not.toBe(was);
  });
});
