import { describe, expect, test } from "bun:test";
import { Container, type Graphics, Sprite } from "pixi.js";

import type { Mover } from "./town";
import { HEADINGS, drawMover, lookOf, misordered, outfitOf } from "./town-render";

/** A stand-in for a Graphics that remembers every circle and arc drawn. */
function recorder() {
  const circles: { x: number; y: number; r: number }[] = [], arcs: { x: number; y: number; r: number }[] = [];
  const g: Record<string, unknown> = {};
  const self = () => g;
  for (const k of ["moveTo", "lineTo", "closePath", "poly", "fill", "stroke", "rect", "clear"]) g[k] = self;
  g.circle = (x: number, y: number, r: number) => { circles.push({ x, y, r }); return g; };
  g.arc = (x: number, y: number, r: number) => { arcs.push({ x, y, r }); return g; };
  return { g: g as unknown as Graphics, circles, arcs };
}

const person = (heading: number, job?: Mover["job"]) => ({
  id: 7, kind: "person", path: [], line: [], at: new Float32Array(), s: 0, speed: 0, cruise: 1,
  x: 10, y: 10, z: 0, heading, stuck: 0, phase: 0.4, colour: 0x3366cc, ...(job ? { job } : {}),
}) as unknown as Mover;

describe("a person", () => {
  test("wears their hair, or a hard hat, centred on their head whichever way they face", () => {
    for (const job of [undefined, { site: 1, role: "builder" as const }]) {
      for (let k = 0; k < 8; k++) {
        const { g, circles, arcs } = recorder();
        drawMover(g, person((k * Math.PI) / 4, job), 2, 1);
        // The head is the biggest circle; the hair the one arc.
        const head = [...circles].sort((a, b) => b.r - a.r)[0];
        expect(arcs.length).toBe(1);
        expect(arcs[0].x).toBeCloseTo(head.x, 6);
        expect(arcs[0].r).toBeCloseTo(head.r, 6);
        // On top of the head, not beside or below it.
        expect(arcs[0].y).toBeLessThanOrEqual(head.y);
        expect(head.y - arcs[0].y).toBeLessThan(head.r);
      }
    }
  });
});

describe("a mover's look, drawn once", () => {
  const car = (heading: number, colour = 0xc0392b) => ({ ...person(heading), kind: "car", colour }) as unknown as Mover;
  test("two movers that look alike share it; a turn or another colour does not", () => {
    expect(lookOf(car(0.01)).key).toBe(lookOf(car(-0.01)).key);
    expect(lookOf(car(0)).key).not.toBe(lookOf(car(Math.PI / 2)).key);
    expect(lookOf(car(0)).key).not.toBe(lookOf(car(0, 0x2e6fb5)).key);
    // A whole turn round is the same heading.
    expect(lookOf(car(0)).key).toBe(lookOf(car(Math.PI * 2)).key);
  });

  test("a person's frames follow their stride; their outfit, a builder's hat too, is a tint on the same frames", () => {
    const a = person(0), b = { ...person(0), phase: 0.4 + Math.PI } as Mover;
    expect(lookOf(a).key).not.toBe(lookOf(b).key);
    const builder = person(0, { site: 1, role: "builder" });
    expect(lookOf(a).key).toBe(lookOf(builder).key);
    expect(outfitOf(builder).hair).not.toBe(outfitOf(a).hair);
    expect(lookOf({ ...a, colour: 0x123456 } as Mover).key).toBe(lookOf(a).key);
  });

  test("is drawn at the origin, its heading snapped to one of the set", () => {
    const { canon } = lookOf(car(0.3));
    expect([canon.x, canon.y, canon.z]).toEqual([0, 0, 0]);
    const step = (Math.PI * 2) / HEADINGS.vehicle;
    expect(canon.heading / step).toBeCloseTo(Math.round(canon.heading / step), 9);
  });
});

describe("a band's movers are sorted again only where it would show", () => {
  const at = (x: number, sorted: number, z: number, reach = 8) => { const c = new Container(); c.x = x; c.zIndex = sorted; return { c, z, reach }; };
  test("one the wrong side of another it is by; not one a street away, nor one in order", () => {
    expect(misordered([at(0, 0.1, 0.3), at(5, 0.2, 0.2)], [], 1)).toBe(true);
    expect(misordered([at(0, 0.1, 0.3), at(500, 0.2, 0.2)], [], 1)).toBe(false);
    expect(misordered([at(0, 0.1, 0.15), at(5, 0.2, 0.2)], [], 1)).toBe(false);
  });
  test("one past what stands in the band: a sprite near it, or anything that is not a sprite", () => {
    const post = new Sprite(); post.x = 10; post.zIndex = 0.2;
    expect(misordered([at(0, 0.1, 0.3)], [post], 1)).toBe(true);
    post.x = 900;
    expect(misordered([at(0, 0.1, 0.3)], [post], 1)).toBe(false);
    const other = new Container(); other.x = 900; other.zIndex = 0.2;
    expect(misordered([at(0, 0.1, 0.3)], [other], 1)).toBe(true);
  });
  test("asked of children in the order of their depths, it answers as it does asked of each in turn", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    let yes = 0;
    for (let n = 0; n < 400; n++) {
      const movers = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => { const z = rnd(); return at(rnd() * 300, rnd() < 0.5 ? z : z + (rnd() - 0.5) * 0.1, z); });
      const others = Array.from({ length: Math.floor(rnd() * 30) }, () => { const o = rnd() < 0.8 ? new Sprite() : new Container(); o.x = rnd() * 300; o.zIndex = rnd() < 0.1 ? movers[0].z : rnd(); return o; });
      const children = [...others, ...movers.map((m) => m.c)].sort((a, b) => a.zIndex - b.zIndex);
      const want = misordered(movers, children, 1);
      expect(misordered(movers, children, 1, true)).toBe(want);
      if (want) yes++;
    }
    expect(yes).toBeGreaterThan(40);
    expect(yes).toBeLessThan(360);
  });
});
