import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { useMoneyStore } from "../../state/money.store";
import { useWorldStore } from "../../state/world.store";
import { createTown, stepTown } from "../agents/town";
import { asAi } from "../ai/district";
import { cursorSignature, validatePaint, CURSOR_TAKES } from "../edit/cursor";
import { commit, createHistory } from "../edit/commands";
import type { Stroke } from "../edit/tools";
import { stepYard } from "../fleet/fleet";
import { createGrid, fillTerrain, idx } from "../grid";
import type { Cell } from "../iso";
import { createNetwork } from "../roads/network";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { demolishTakes } from "./demolish";
import { demolishLine, shortAtClick } from "./readout-lines";

const S = () => useWorldStore.getState();
const money = () => useMoneyStore.getState().money.toNumber();
const drag = (a: Cell, b: Cell = a): Stroke => ({ tool: "demolish", brush: "line", anchor: a, head: b });
/** Demolish pressed at one tile and let go at another, as the pointer does it. */
const pull = (a: Cell, b: Cell = a) => { S().setTool("demolish"); S().setBrush("line"); S().beginStroke(a); S().updateStroke(b); S().endStroke(); };
const paved = () => { const g = S().grid; return g.paved.reduce((n, v) => n + (v ? 1 : 0), 0); };

/** A road along row 10, an office south of it, the game's rules on. */
beforeEach(() => {
  const g = createGrid(40, 24);
  fillTerrain(g, 1);
  for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 10)] = 1;
  S().loadGrid(g);
  S().forgetHistory();
  useMoneyStore.setState({ money: new Decimal(1e9) });
  useWorldStore.setState({ playing: true, roadWorks: false, tool: "placeStructure", structureDefId: "office-intern", notice: null });
  S().commitStructure({ x: 14, y: 11 });
  useWorldStore.setState({ roadWorks: true, lastBuild: null });
});
afterEach(() => useWorldStore.setState({ playing: false, roadWorks: false, lastBuild: null, notice: null }));
const office = () => [...S().grid.structures.values()].find((s) => s.def === "office-intern")!;

describe("what Demolish marks is what it takes", () => {
  test("a building whole, from any tile of it; nothing on bare ground", () => {
    const o = office(), t = demolishTakes(S().grid, drag({ x: o.x, y: o.y }))!;
    expect(t.kind).toBe("raze");
    expect(t.cells.length).toBe(o.w * o.h);
    expect(demolishLine(t).tone).toBe("bad");
    expect(demolishTakes(S().grid, drag({ x: 30, y: 20 }))).toBeNull();
  });

  test("a drag from a road: the road along it, round its corner, and no bare tile", () => {
    const from = { x: 3, y: 10 }, to = { x: 8, y: 12 };
    const t = demolishTakes(S().grid, drag(from, to))!;
    expect(t.kind).toBe("road");
    const before = paved();
    pull(from, to);
    expect(before - paved()).toBe(t.cells.length);
    expect(t.cells.every((c) => S().grid.paved[idx(S().grid, c.x, c.y)] === 0)).toBe(true);
  });

  test("its colour is part of the cursor's signature: ordered down, the same tiles are drawn again", () => {
    const input = { cells: [{ x: 2, y: 2 }], tool: "demolish" as const, scale: 1 };
    expect(cursorSignature(S().grid, { ...input, colour: CURSOR_TAKES }, validatePaint)).not.toBe(cursorSignature(S().grid, input, validatePaint));
  });
});

describe("a demolition is called off", () => {
  test("by a second click: the building stands, and can be ordered down again", () => {
    const at = { x: 14, y: 11 };
    pull(at);
    expect(S().grid.razeJobs.length).toBe(1);
    expect(demolishTakes(S().grid, drag(at))!.kind).toBe("keep");
    pull(at);
    expect(S().grid.razeJobs.length).toBe(0);
    for (let t = 0; t < 40; t++) S().stepLineWorks(1);
    expect(office()).toBeDefined();
    pull(at);
    expect(S().grid.razeJobs.length).toBe(1);
  });

  test("what it cost to order is given back", () => {
    S().grid.structures.get(office().id)!.def = "derelict";
    const before = money(), at = { x: 14, y: 11 };
    pull(at);
    expect(money()).toBeLessThan(before);
    pull(at);
    expect(money()).toBe(before);
  });

  test("its machines on the road get there and go home, and the building is left", () => {
    commit(S().grid, createHistory(), placeCommand(S().grid, structureDef("garage")!, 2, 7)!);
    const g = S().grid, net = createNetwork(g), town = createTown(), haul = { net, town };
    const step = () => { stepYard(town, g, 1 / 30); S().stepLineWorks(1 / 30, Date.now(), haul); town.arrived.length = 0; stepTown(town, g, net, 0, 1 / 30); };
    pull({ x: 14, y: 11 });
    const job = g.razeJobs[0];
    for (let t = 0; t < 300 && !(job.plant && job.plant.queue.length < 2); t++) step();
    expect(job.plant && job.plant.queue.length < 2 && !job.plant.here).toBe(true);
    pull({ x: 14, y: 11 });
    expect(g.razeJobs[0].down).toBe(true);
    let n = 0;
    for (; n < 30 * 400 && g.razeJobs.length; n++) step();
    expect(g.razeJobs.length).toBe(0);
    expect(office()).toBeDefined();
  });
});

describe("a road deleted by a drag", () => {
  test("goes back with Undo, for nothing", () => {
    const before = paved(), had = money();
    pull({ x: 3, y: 10 }, { x: 8, y: 10 });
    expect(paved()).toBe(before - 6);
    expect(S().lastBuild?.refund).toBe(0);
    S().undoLastBuild();
    expect(paved()).toBe(before);
    expect(money()).toBe(had);
  });

  test("not under something the town has since put there", () => {
    const before = paved();
    pull({ x: 3, y: 10 }, { x: 8, y: 10 });
    S().grid.structureAt[idx(S().grid, 5, 10)] = office().id;
    S().undoLastBuild();
    expect(paved()).toBe(before - 6);
    expect(S().notice?.text).toBe("Something stands where the road was");
  });

  test("the AI's own work is never the player's to undo", () => {
    pull({ x: 3, y: 10 }, { x: 8, y: 10 });
    const mine = S().lastBuild;
    useWorldStore.setState({ tool: "placeStructure", structureDefId: "kit:intern.t0" });
    asAi(() => S().commitStructure({ x: 25, y: 11 }));
    const n = S().grid.structures.size;
    expect(S().lastBuild).toBe(mine);
    S().undoLastBuild();
    expect(S().grid.structures.size).toBe(n);
  });
});

describe("not enough money", () => {
  test("is said of what is paid at the click, never of a site paid by the load — which can be started with nothing", () => {
    useMoneyStore.setState({ money: new Decimal(0) });
    expect(shortAtClick(new Decimal(500), true, 0)).toBeNull();
    expect(shortAtClick(new Decimal(500), false, 0)?.text).toBe("not enough money");
    // (Trees in the way are felled and paid for there and then.)
    expect(shortAtClick(new Decimal(500), true, 3)?.text).toBe("not enough money to clear 3 trees");
    useWorldStore.setState({ tool: "placeStructure", structureDefId: "office-intern" });
    S().commitStructure({ x: 24, y: 11 });
    expect([...S().grid.structures.values()].filter((s) => s.build).length).toBe(1);
  });
});
