/**
 * WHAT IS IN HAND WHEN SOMETHING ELSE IS PICKED UP, what a price goes by, a road drawn twice, and takeovers asked again.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { buildCost } from "../game/build-cost";
import { setProjectReader } from "../game/projects";
import { DIR } from "../iso/dir";
import { announce, createAiRunner, stepAi, type AiNow } from "../world/ai/ai-runner";
import { siteFor } from "../world/ai/reservoir";
import { commit, createHistory } from "../world/edit/commands";
import { createGrid, fillTerrain, idx, type Structure } from "../world/grid";
import { liftRoad } from "../world/play/build-actions";
import { projectReader } from "../world/play-wiring";
import { structureDef } from "../world/structures/def";
import { placeCommand } from "../world/structures/place";
import { useMoneyStore } from "./money.store";
import { useSessionStore } from "./session.store";
import { useWorldStore } from "./world.store";

const S = () => useWorldStore.getState();
const structures = () => [...S().grid.structures.values()];
const put = (def: string, x: number, y: number) => commit(S().grid, createHistory(), placeCommand(S().grid, structureDef(def)!, x, y)!);

beforeEach(() => {
  const g = createGrid(40, 24);
  fillTerrain(g, 1);
  for (let x = 0; x < 40; x++) g.paved[idx(g, x, 10)] = 1;
  S().loadGrid(g, S().palette);
  S().forgetHistory();
  useMoneyStore.setState({ money: new Decimal(1e9) });
  useWorldStore.setState({ playing: true, roadWorks: true, tool: "inspect", brush: "point", stroke: null, notice: null, placingProject: null });
});

describe("a stretch of pipe taken up to be moved", () => {
  const count = () => { let n = 0; for (let x = 3; x <= 9; x++) if (S().grid.main[idx(S().grid, x, 20)]) n++; return n; };
  beforeEach(() => {
    const g = S().grid;
    for (let x = 3; x <= 9; x++) g.main[idx(g, x, 20)] = (x < 9 ? DIR.S : 0) | (x > 3 ? DIR.N : 0);
    g.mainEnd[idx(g, 3, 20)] = 1; g.mainEnd[idx(g, 9, 20)] = 1;
    S().moveStretchAt({ x: 9, y: 20 });
    expect(count()).toBeLessThan(7);
  });
  test("goes back when another brush is chosen", () => { S().setBrush("point"); expect(count()).toBe(7); });
  test("goes back when a landmark is", () => { S().placeProject("garage"); expect(count()).toBe(7); expect(S().stroke).toBeNull(); });
  test("goes back when a suggestion is refused", () => {
    useMoneyStore.setState({ money: new Decimal(0) });
    useWorldStore.setState({ roadWorks: false });
    S().laySuggestion({ tool: "pipe", brush: "line", anchor: { x: 3, y: 20 }, head: { x: 3, y: 22 }, path: [{ x: 3, y: 20 }, { x: 3, y: 21 }, { x: 3, y: 22 }] });
    expect(count()).toBe(7);
  });
});

test("a building grown while it is ordered down is kept", () => {
  put("garage", 10, 7);
  S().setTool("demolish");
  S().commitStructure({ x: 10, y: 7 });
  expect(S().grid.razeJobs).toHaveLength(1);
  S().placeProject("hq");
  if (structures()[0].build) expect(S().grid.razeJobs).toHaveLength(0);
  else expect(S().grid.razeJobs).toHaveLength(1);
});

test("each one ordered puts up the next one's price, before it is finished", () => {
  const off = setProjectReader(projectReader());
  for (const [def, y] of [["lab", 7], ["refinery", 7]] as const) {
    S().setTool("placeStructure");
    S().setStructureDef(def);
    const first = buildCost(def)!.toNumber();
    S().commitStructure({ x: def === "lab" ? 4 : 14, y });
    if (!structures().some((s) => s.def === def)) S().commitStructure({ x: def === "lab" ? 4 : 14, y: 11 - structureDef(def)!.footprint.h - 1 });
    expect(structures().find((s) => s.def === def)?.build).toBeDefined();
    expect(buildCost(def)!.toNumber()).toBeGreaterThan(first);
  }
  if (typeof off === "function") (off as () => void)();
});

test("a road drawn again over one being built is nothing to build", () => {
  const drag = () => { S().setTool("paintRoad"); S().setBrush("line"); S().beginStroke({ x: 4, y: 9 }); S().updateStroke({ x: 4, y: 1 }); S().endStroke(); };
  drag();
  expect(S().grid.roadJobs).toHaveLength(1);
  drag();
  expect(S().grid.roadJobs).toHaveLength(1);
});

describe("a takeover, its warning over", () => {
  const now = 1_000_000, at: AiNow = { stage: "manager", running: 5, agents: 5 } as AiNow;
  const run = (r: ReturnType<typeof createAiRunner>) => { for (let t = 0; t < 400; t++) stepAi(r, S().grid, at, 0.25, now + t * 250); };
  const def = (s: Structure | undefined) => s?.def;
  beforeEach(() => {
    put("datacentre", 10, 7);
    useSessionStore.setState({ aiWallet: 1e9, aiFocus: "machine" });
  });
  test("leaves standing what nothing would go up in place of", () => {
    put("office-intern", 20, 8);
    const r = createAiRunner();
    announce(r, S().grid, { kind: "convert", at: { x: 20, y: 8 }, into: "gpu-farm", why: "" }, now);
    liftRoad({ x: 18, y: 10 }, { x: 23, y: 10 });
    run(r);
    expect(structures().some((s) => s.def === "office-intern")).toBe(true);
    expect(r.said).toContain("I have put that one aside.");
  });
  test("leaves a house people have moved into", () => {
    put("kit:intern.t0", 26, 9);
    const r = createAiRunner(), house = structures().find((s) => s.x === 26)!;
    announce(r, S().grid, { kind: "convert", at: { x: 26, y: 9 }, into: "ai-node", why: "" }, now);
    house.residents = 4;
    run(r);
    expect(def(structures().find((s) => s.x === 26 && s.y === 9))).toBe("kit:intern.t0");
  });
  test("and a reservoir can be dug anywhere, given no district", () => {
    expect(siteFor(S().grid, structures()[0], null)).not.toBeNull();
  });
});
