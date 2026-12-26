/**
 * WHAT IS LIT IS WHAT TAKES IT: the buildings the map lights for a pipe are those a run could end at, and a press on
 * one — not only on its port's tile — starts or ends a run there, with either tool. @see targetAt, sewerPoint
 */
import { describe, expect, test } from "bun:test";

import type { Stroke } from "../edit/tools";
import { applyFixture } from "../debug/fixtures";
import { createGrid, idx, type Grid } from "../grid";
import { laysConnection, sewerPoint } from "../sewers/tool";
import { targetBox } from "../render/building-targets";
import { connectPoints } from "./connect-points";
import { strokeRoute } from "./stroke-route";
import { pointBuildings, strokeSource, targetAt } from "./targets";

const ports = (): Grid => { const g = createGrid(80, 48); applyFixture(g, "ports", 1); return g; };
const dry = () => false;
const stroke = (tool: "pipe" | "sewer", at: { x: number; y: number }, more: Partial<Stroke> = {}): Stroke => ({ tool, brush: "point", anchor: at, head: at, ...more });

describe("the buildings lit for a pipe", () => {
  test("a press on any one of them, or at its port, is a press on it, and a main from there starts at its inlet", () => {
    const g = ports(), points = connectPoints(g, "main", dry), ids = pointBuildings(points);
    expect(ids.length).toBeGreaterThan(3);
    for (const id of ids) {
      const s = g.structures.get(id)!, own = points.filter((p) => p.building === id);
      expect(targetAt(g, { x: s.x, y: s.y }, points)).toBe(id);
      expect(targetAt(g, { x: own[0].cell % g.w, y: Math.floor(own[0].cell / g.w) }, points)).toBe(id);
      const from = { x: s.x, y: s.y }, start = strokeRoute(g, stroke("pipe", from, { head: { x: 0, y: 24 } }), dry, "main")![0];
      expect(own.map((p) => p.cell)).toContain(idx(g, start.x, start.y));
      expect(strokeSource(g, stroke("pipe", from))).toBe(id);
      expect(strokeSource(g, stroke("pipe", start))).toBe(id);
    }
    // From one of them, no other's inlet finishes a main: water or another main does.
    const s = g.structures.get(ids[0])!;
    expect(pointBuildings(connectPoints(g, "main", dry, { x: s.x, y: s.y }))).toEqual([]);
    expect(targetAt(g, { x: 0, y: 0 }, points)).toBeNull();
    expect(targetAt(g, null, points)).toBeNull();
  });

  test("the Sewer tool on a workplace is at its slop port, and starts a connection", () => {
    const g = ports(), points = connectPoints(g, "connection", dry), ids = pointBuildings(points);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const s = g.structures.get(id)!, c = sewerPoint(g, { x: s.x, y: s.y });
      expect(points.some((p) => p.building === id && p.cell === idx(g, c.x, c.y))).toBe(true);
      expect(laysConnection(g, c, c)).toBe(true);
      expect(strokeSource(g, stroke("sewer", c, { lateral: true }))).toBe(id);
    }
    expect(sewerPoint(g, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    // One that makes no slop is no port of any kind.
    const node = [...g.structures.values()].find((s) => s.def === "ai-node")!;
    expect(sewerPoint(g, { x: node.x, y: node.y })).toEqual({ x: node.x, y: node.y });
  });

  test("the box is as wide as the plot, and stands as high as what is drawn over it", () => {
    const g = ports(), s = [...g.structures.values()][0];
    const flat = targetBox(g, s, 1, null), tall = targetBox(g, s, 1, 400);
    expect(tall.foot).toEqual(flat.foot);
    expect(tall.up).toBeGreaterThan(flat.up);
    expect(flat.up).toBeGreaterThan(0);
  });
});
