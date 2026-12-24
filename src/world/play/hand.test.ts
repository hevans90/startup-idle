/** WHAT IS IN HAND: put down by the right button, called off, moved and taken back; and what the pointer says of it. */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { DIR } from "../../iso/dir";
import { useMoneyStore } from "../../state/money.store";
import { useSessionStore } from "../../state/session.store";
import { PROJECTS, tierBelow, type ProjectId } from "../../game/projects";
import { fellingFor, stretchDown, useWorldStore } from "../../state/world.store";
import { repayWallet, spendWallet, walletLedger } from "../ai/wallet";
import { commit, createHistory } from "../edit/commands";
import { keepFloodBase, keptFloodBase, restoreFloodBase, savedFloodBase } from "../events/flood";
import { MAIN_SEWER, createGrid, fillTerrain, idx } from "../grid";
import { deserializeWorld, serializeWorld } from "../io/serialize";
import { AIRLIFT_PRICE, builtProjects, startUpgradeCommand } from "../projects/works";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { COVER } from "../vegetation/fields";
import { fell, unfell } from "../vegetation/tend";
import { keepOnMap } from "./camera-keep";
import { demolishTakes } from "./demolish";
import { calledOff, closeLooked, rightClick } from "./hand";
import { labelAt, offMap } from "./label-at";
import { demolishLine, dredgeLine, plantLine, rowLine } from "./readout-lines";
import { refusalText } from "./refusals";

const S = () => useWorldStore.getState();
const money = () => useMoneyStore.getState().money.toNumber();
const MAINS = [3, 4, 5, 6, 7, 8, 9];
const mains = () => MAINS.filter((x) => S().grid.main[idx(S().grid, x, 15)] !== 0).length;

/** A road along row 10; a run of pipe along row 15; the game's rules on. */
beforeEach(() => {
  const g = createGrid(40, 24);
  fillTerrain(g, 1);
  for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 10)] = 1;
  for (const x of MAINS) g.main[idx(g, x, 15)] = (x < 9 ? DIR.S : 0) | (x > 3 ? DIR.N : 0);
  g.mainEnd[idx(g, 3, 15)] = 1;
  g.mainEnd[idx(g, 9, 15)] = 1;
  S().loadGrid(g);
  S().forgetHistory();
  useMoneyStore.setState({ money: new Decimal(1e6) });
  useWorldStore.setState({ playing: true, roadWorks: false, tool: "inspect", brush: "point", stroke: null, notice: null, lookedAt: null });
});
afterEach(() => {
  // (Each group of tools keeps its own brush: the roads' as it was.)
  S().setTool("paintRoad"); S().setBrush("line");
  useSessionStore.setState({ aiTaken: [] });
  useWorldStore.setState({ playing: false, roadWorks: false, tool: "inspect", stroke: null, lastBuild: null, notice: null, lookedAt: null });
});

describe("the right button", () => {
  test("puts the tool down for the pointer, and has nothing to do with the pointer in hand", () => {
    S().setTool("placeStructure");
    expect(rightClick()).toBe(true);
    expect(S().tool).toBe("inspect");
    expect(rightClick()).toBe(false);
  });

  test("takes back a pipe's last corner first, the tool still in hand", () => {
    S().setTool("pipe");
    S().beginStroke({ x: 20, y: 18 });
    S().startPins();
    S().updateStroke({ x: 24, y: 18 });
    S().pinStroke();
    expect(S().stroke?.pins?.length).toBe(2);
    rightClick();
    expect(S().stroke?.pins?.length).toBe(1);
    expect(S().tool).toBe("pipe");
    rightClick();
    expect(S().stroke).toBeNull();
    expect(S().tool).toBe("pipe");
  });

  test("is nothing to the editor, which has a tool of its own on it", () => {
    useWorldStore.setState({ playing: false, tool: "raise" });
    expect(rightClick()).toBe(false);
    expect(S().tool).toBe("raise");
  });
});

test("a stroke called off lays nothing and costs nothing, the tool still in hand", () => {
  S().setTool("paintRoad"); S().setBrush("line");
  S().beginStroke({ x: 5, y: 10 }); S().updateStroke({ x: 5, y: 6 });
  expect(calledOff()).toBe(true);
  expect(S().stroke).toBeNull();
  expect(S().grid.paved[idx(S().grid, 5, 7)]).toBe(0);
  expect(money()).toBe(1e6);
  expect(S().tool).toBe("paintRoad");
  expect(calledOff()).toBe(false);
});

test("a card put away is gone from what is looked at", () => {
  S().lookAt({ x: 5, y: 15 });
  closeLooked();
  expect(S().lookedAt).toBeNull();
});

describe("undo", () => {
  test("puts back a pipe demolished from its card", () => {
    expect(mains()).toBe(7);
    S().deleteMainAt({ x: 5, y: 15 });
    expect(mains()).toBe(0);
    expect(S().lastBuild?.what).toBe("delete");
    S().undoLastBuild();
    expect(mains()).toBe(7);
    expect(money()).toBe(1e6);
  });

  test("a stretch taken up to be moved goes back if it is put down again", () => {
    S().moveStretchAt({ x: 5, y: 15 });
    expect(S().stroke?.pins).toBeDefined();
    expect(mains()).toBe(0);
    S().cancelStroke();
    expect(S().stroke).toBeNull();
    expect(mains()).toBe(7);
    // And if another tool is taken up instead.
    S().moveStretchAt({ x: 5, y: 15 });
    S().setTool("inspect");
    expect(mains()).toBe(7);
  });

  test("is still to be had when something else has been done elsewhere, and is gone when it has been done there", () => {
    S().setTool("eraseRoad"); S().setBrush("line");
    S().beginStroke({ x: 3, y: 10 }); S().updateStroke({ x: 8, y: 10 }); S().endStroke();
    const mine = S().lastBuild;
    expect(mine).not.toBeNull();
    // Another's work, far off, and on top of it: as the gangs and the AI do theirs, which is no last build of yours.
    const other = (x: number) => { useWorldStore.setState({ playing: false, tool: "paintRoad", brush: "point" }); S().beginStroke({ x, y: 10 }); S().endStroke(); useWorldStore.setState({ playing: true }); };
    S().setTool("eraseRoad");
    useWorldStore.setState({ playing: false, brush: "point" });
    S().beginStroke({ x: 30, y: 10 }); S().endStroke();
    useWorldStore.setState({ playing: true });
    expect(S().lastBuild).toEqual(mine);
    other(5);
    expect(S().lastBuild).toBeNull();
  });

  test("calls off a road ordered, and one under way no more", () => {
    useWorldStore.setState({ roadWorks: true });
    const order = () => { S().setTool("paintRoad"); S().setBrush("line"); S().beginStroke({ x: 12, y: 10 }); S().updateStroke({ x: 12, y: 5 }); S().endStroke(); };
    order();
    expect(S().grid.roadJobs.length).toBe(1);
    expect(S().lastBuild).not.toBeNull();
    S().undoLastBuild();
    expect(S().grid.roadJobs.length).toBe(0);
    expect(money()).toBe(1e6);
    order();
    S().grid.roadJobs[0].opened = 1;
    S().undoLastBuild();
    expect(S().grid.roadJobs.length).toBe(1);
    expect(S().notice?.text).toBe("Already under way");
  });

  test("gives back the loads a site has had", () => {
    useWorldStore.setState({ roadWorks: true, tool: "placeStructure", structureDefId: "office-intern" });
    S().commitStructure({ x: 14, y: 11 });
    const site = [...S().grid.structures.values()].find((s) => s.def === "office-intern")!;
    expect(site.build).toBeDefined();
    expect(S().lastBuild).not.toBeNull();
    const b = site.build!;
    // (Flown in, dearer than the plain price of a load: what was paid is what comes back.)
    b.delivered = 1;
    const paid = b.paid = (b.cost / b.deliveries) * AIRLIFT_PRICE, had = money();
    S().undoLastBuild();
    expect(S().grid.structures.has(site.id)).toBe(false);
    expect(money()).toBeCloseTo(had + paid, 3);
  });
});

describe("undo, on woodland and in the AI's district", () => {
  const COLUMN = [4, 5, 6, 7, 8, 9];
  const wood = () => {
    const g = S().grid;
    fellingFor(g, S().palette, [{ x: 12, y: 4 }]);   // (each cell taken from its ground first)
    for (const y of COLUMN) { const i = idx(g, 12, y); fellingFor(g, S().palette, [{ x: 12, y }]); g.veg.cover[i] = COVER.wood; g.veg.density[i] = 5; g.veg.age[i] = 200; }
  };
  const trees = () => fellingFor(S().grid, S().palette, COLUMN.map((y) => ({ x: 12, y })))?.trees ?? 0;
  const road = () => { S().setTool("paintRoad"); S().setBrush("line"); S().beginStroke({ x: 12, y: 10 }); S().updateStroke({ x: 12, y: 4 }); S().endStroke(); };

  for (const roadWorks of [true, false]) {
    test(`a road ${roadWorks ? "ordered" : "laid"} through a wood: every tree and all the money back`, () => {
      useWorldStore.setState({ roadWorks });
      wood();
      expect(trees()).toBe(30);
      road();
      expect(trees()).toBe(0);
      expect(money()).toBeLessThan(1e6);
      S().undoLastBuild();
      expect(trees()).toBe(30);
      expect(money()).toBeCloseTo(1e6, 6);
    });
  }

  test("a building on a wood the same, and its trees are not put under what is built there since", () => {
    useWorldStore.setState({ roadWorks: true, tool: "placeStructure", structureDefId: "office-intern" });
    wood();
    S().commitStructure({ x: 12, y: 8 });
    expect(trees()).toBeLessThan(30);
    S().undoLastBuild();
    expect(trees()).toBe(30);
    expect(money()).toBeCloseTo(1e6, 6);
    const g = S().grid, gone = fell(g, S().palette, [{ x: 12, y: 4 }], true);
    g.paved[idx(g, 12, 4)] = 1;
    unfell(g, gone);
    expect(g.veg.cover[idx(g, 12, 4)]).not.toBe(COVER.wood);
  });

  test("the AI's wallet has back what was there to take, and its ledger no line of it", () => {
    useSessionStore.setState({ aiWallet: 30 });
    const n = walletLedger().length, was = spendWallet(50)!;
    expect(useSessionStore.getState().aiWallet).toBe(0);
    repayWallet(was);
    expect(useSessionStore.getState().aiWallet).toBe(30);
    expect(walletLedger().length).toBe(n);
    useSessionStore.setState({ aiWallet: 0 });
  });
});

describe("a landmark's next tier called off", () => {
  /** The first tier of the landmark `id` is over, standing by the road. */
  const stand = (id: ProjectId) => {
    const g = S().grid, low = structureDef(tierBelow(id)!.structure)!;
    let cmd = null;
    for (let y = 1; y < 10 && !cmd; y++) cmd = placeCommand(g, low, 14, y, { needsRoad: true });
    commit(g, createHistory(), cmd!);
    return [...g.structures.values()].at(-1)!;
  };
  test("leaves the landmark as it stood: every tier under it, its place, its people", () => {
    for (const p of PROJECTS.filter((q) => tierBelow(q.id))) {
      const g = createGrid(40, 24);
      fillTerrain(g, 1);
      for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 10)] = 1;
      S().loadGrid(g);
      const low = stand(p.id);
      low.residents = 7;
      const before = { ...low }, built = [...builtProjects(g)], cells = [...g.structureAt];
      for (const reloaded of [false, true]) {
        const up = startUpgradeCommand(S().grid, p, {}, Date.now(), 0);
        expect(up).not.toBeNull();
        commit(S().grid, createHistory(), up!);
        if (reloaded) S().loadGrid(deserializeWorld(serializeWorld(S().grid, { terrain: S().palette, paved: [null] })).grid);
        const site = S().grid.structures.get(low.id)!;
        site.build!.delivered = 1;
        const at = { x: site.x, y: site.y }, had = money();
        const t = demolishTakes(S().grid, { tool: "demolish", brush: "line", anchor: at, head: at })!;
        expect(demolishLine(t).text).toContain(`${tierBelow(p.id)!.name} stays`);
        useWorldStore.setState({ tool: "demolish", roadWorks: true });
        S().commitStructure(at);
        expect(S().grid.structures.get(low.id)).toEqual(before);
        expect([...builtProjects(S().grid)]).toEqual(built);
        expect([...S().grid.structureAt]).toEqual(cells);
        expect(money()).toBe(had);   // its loads are spent, as any site's
      }
    }
  });
  test("in a save from before the tier under it was kept, that tier stands on its plot, by the road", () => {
    const p = PROJECTS.find((q) => tierBelow(q.id))!, low = stand(p.id);
    commit(S().grid, createHistory(), startUpgradeCommand(S().grid, p, {}, Date.now(), 0)!);
    const site = S().grid.structures.get(low.id)!;
    delete site.build!.from;
    useWorldStore.setState({ tool: "demolish", roadWorks: true });
    S().commitStructure({ x: site.x, y: site.y });
    expect(S().grid.structures.get(low.id)).toMatchObject({ def: low.def, w: low.w, h: low.h });
    expect(S().grid.structures.get(low.id)!.build).toBeUndefined();
  });
});

test("the map saved with a stretch in hand has it where it lay, and it is still in hand", () => {
  S().moveStretchAt({ x: 5, y: 15 });
  expect(mains()).toBe(0);
  const again = stretchDown();
  const file = serializeWorld(S().grid, { terrain: S().palette, paved: [null] });
  again();
  expect(mains()).toBe(0);
  expect(S().stroke?.moved).toBe(true);
  const back = deserializeWorld(file).grid;
  expect(MAINS.filter((x) => back.main[idx(back, x, 15)] !== 0).length).toBe(7);
  expect(back.mainEnd[idx(back, 9, 15)]).toBe(1);
  S().cancelStroke();
  expect(mains()).toBe(7);
});

test("a flood's normal level comes back with it after a reload", () => {
  const g = S().grid, dry = new Uint8Array(g.w * g.h).fill(1);
  dry.fill(0, 0, 45); dry.fill(0, 100, 130);
  keepFloodBase(g, { water: new Map([[1, 0], [2, 3]]), dry }, "sandbags");
  const saved = JSON.parse(JSON.stringify(savedFloodBase(g)));
  const next = createGrid(g.w, g.h);
  restoreFloodBase(next, saved);
  const k = keptFloodBase(next)!;
  expect([...k.base.dry]).toEqual([...dry]);
  expect(k.base.water).toEqual(new Map([[1, 0], [2, 3]]));
  expect(k.shield).toBe("sandbags");
  expect(keptFloodBase(g)).toBeNull();
  restoreFloodBase(createGrid(10, 10), saved);   // (another size of map: not its)
  expect(keptFloodBase(next)).toBeNull();
});

describe("what the pointer says", () => {
  test("a building the AI took is its own, before the click", () => {
    useWorldStore.setState({ tool: "placeStructure", structureDefId: "office-intern" });
    S().commitStructure({ x: 14, y: 11 });
    const o = [...S().grid.structures.values()].find((s) => s.def === "office-intern")!;
    useSessionStore.setState({ aiTaken: [{ x: o.x, y: o.y }] });
    const t = demolishTakes(S().grid, { tool: "demolish", brush: "line", anchor: { x: o.x, y: o.y }, head: { x: o.x, y: o.y } })!;
    expect(t.kind).toBe("ai");
    expect(demolishLine(t).text).toBe("It is the AI's");
  });

  test("a row of lots by its count and whole price, and how many the money is enough for", () => {
    const lot = structureDef("kit:intern.t0")!;
    useMoneyStore.setState({ money: new Decimal(1000) });
    expect(rowLine(lot, 6)).toMatchObject({ tone: "ok" });
    expect(rowLine(lot, 6).text).toContain("· 6");
    useMoneyStore.setState({ money: new Decimal(50) });
    expect(rowLine(lot, 6)).toMatchObject({ tone: "bad" });
    expect(rowLine(lot, 6).text).toContain("money for 3");
  });

  test("a planting and a dredging by their tiles and price", () => {
    expect(plantLine("woods", 0).tone).toBe("bad");
    expect(plantLine("woods", 12)).toMatchObject({ text: "Woods · 12 tiles", tone: "ok" });
    expect(dredgeLine(1, true)).toMatchObject({ text: "Dredge · 1 tile", tone: "ok" });
    useMoneyStore.setState({ money: new Decimal(0) });
    expect(dredgeLine(8, false).tone).toBe("bad");
  });

  test("every reason it cannot go there, in plain words, with how near a river must be", () => {
    expect(refusalText({ reasons: ["no road access", "occupied"] })).toBe("Needs a road beside it · Something stands here");
    expect(refusalText({ reasons: ["too far from a river"] }, "harbour")).toBe("Must be within 3 tiles of a river");
    expect(refusalText({ reason: null })).toBe("Can't build here");
  });
});

describe("the camera", () => {
  const g = { w: 96, h: 96 }, screen = { w: 1200, h: 800 };
  test("is left alone over the map, and brought back from off it to a quarter of a screen", () => {
    const over = { x: 0, y: 3000 };
    expect(keepOnMap(g, over, screen)).toEqual(over);
    const far = keepOnMap(g, { x: 0, y: -5000 }, screen);
    expect(far.y).toBeCloseTo(-200);
    expect(keepOnMap(g, { x: 90_000, y: 3000 }, screen).x).toBeLessThan(10_000);
  });
});

describe("the pointer's label", () => {
  const map = { w: 800, h: 600 }, size = { w: 200, h: 100 };
  test("is over its building, and whole on the map at every edge", () => {
    expect(labelAt({ x: 400, y: 300 }, size, map)).toEqual({ x: 300, y: 196 });
    for (const p of [{ x: 0, y: 0 }, { x: 800, y: 10 }, { x: 790, y: 600 }, { x: 400, y: -80 }]) {
      const at = labelAt(p, size, map);
      expect(at.x).toBeGreaterThanOrEqual(0); expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.x + size.w).toBeLessThanOrEqual(map.w); expect(at.y + size.h).toBeLessThanOrEqual(map.h);
    }
  });
  test("is not left behind by a building panned off the map", () => {
    expect(offMap({ x: 400, y: -80 }, map)).toBe(false);
    expect(offMap({ x: 1200, y: 300 }, map)).toBe(true);
  });
});

test("a pipe that is a sewer connection is lifted by the same card", () => {
  for (const x of MAINS) S().grid.main[idx(S().grid, x, 15)] |= MAIN_SEWER;
  S().deleteMainAt({ x: 5, y: 15 });
  expect(mains()).toBe(0);
  S().undoLastBuild();
  expect(mains()).toBe(7);
});
