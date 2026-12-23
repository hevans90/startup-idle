/**
 * A project's building: the model, the schedule it goes up on, and that every
 * building draws at every stage without anything coming out of the plot or
 * out of the arithmetic.
 */
import { describe, expect, test } from "bun:test";
// THE BOOKS FIRST, as the game loads them: chapters → finale → quest.store →
// books → chapters is a cycle, and entered at the chapters it reads CHAPTERS
// before they exist. Alone in its own process this file would enter there.
import "../../../game/quests/books";
import type { Graphics } from "pixi.js";

import { HW } from "../../iso";

import { MAX_DRAWN, crewAt, insideBuilt } from "./crew";
import { LOOKS, lookOf } from "./looks";
import { bays, drawRoof, floorsOf, wholeFloors, type Building, type Footprint, type Mass } from "./model";
import type { Pen } from "./pen";
import { makePen } from "./pen";
import { GROUND, GROUND_SHARE, PIT, groundShare, siteAt, topOf } from "./schedule";
import { RIG_HEADING, RIG_REACH, groundPlan, pilesDriven, pourCover, rigAt } from "./groundworks";
import {
  LIFT_CYCLE, OPENING, mastOf, craneHeight, cranePose, craneRest, drawConfetti, drawFinished, drawSite, drawSky,
  jibLength,
} from "./site";
import { OFFICES, PROJECT_BUILDINGS, SERVICES, LAB, LEVEE, DERELICT, RACK } from "../def";

const FOOTPRINTS: [string, Footprint][] = [...PROJECT_BUILDINGS, ...OFFICES, ...SERVICES, LAB, LEVEE, DERELICT, RACK]
  .map((d) => [d.id, { w: d.footprint.w, h: d.footprint.h }]);

/** Every tile of a footprint, as a pen's cell. */
const tilesOf = (f: Footprint) =>
  Array.from({ length: f.w * f.h }, (_, k) => ({ c: k % f.w, r: Math.floor(k / f.w) }));

/** A Graphics that only counts what it was asked to fill, and checks it is finite. */
function recorder() {
  let polys = 0, bad = 0;
  const g = {
    poly: (pts: number[]) => { polys++; if (pts.some((n) => !Number.isFinite(n))) bad++; return g; },
    circle: (x: number, y: number, r: number) => { polys++; if (![x, y, r].every(Number.isFinite)) bad++; return g; },
    fill: () => g,
  };
  return { g: g as unknown as Graphics, polys: () => polys, bad: () => bad };
}

describe("every building is a model that fits its plot", () => {
  test.each(FOOTPRINTS)("%s", (id, f) => {
    const b = lookOf(id, f);
    for (const m of b.masses) {
      expect(m.u0).toBeGreaterThanOrEqual(0);
      expect(m.v0).toBeGreaterThanOrEqual(0);
      expect(m.u1).toBeLessThanOrEqual(f.w);
      expect(m.v1).toBeLessThanOrEqual(f.h);
      expect(m.u1).toBeGreaterThan(m.u0);
      expect(m.v1).toBeGreaterThan(m.v0);
      expect(m.z1).toBeGreaterThan(m.z0);
      expect(floorsOf(m).n).toBeGreaterThanOrEqual(1);
    }
  });

  test("and everything that draws a project has a look", () => {
    for (const [id] of FOOTPRINTS) expect(LOOKS[id]).toBeDefined();
  });
});

describe("a site goes up trade after trade", () => {
  const b: Building = lookOf("hq", { w: 3, h: 3 });

  test("nothing stands on a plot nobody has worked", () => {
    const s = siteAt(b, 0);
    expect(s.pit).toBe(0);
    expect(s.plinth).toBe(0);
    expect(s.framing).toBe(false);
  });

  test("the pit is dug, then filled, then the plinth cast on it", () => {
    const g = GROUND_SHARE;
    expect(siteAt(b, g * GROUND.dig[1]).pit).toBeCloseTo(PIT);
    expect(siteAt(b, g * GROUND.pour[1]).fill).toBeCloseTo(1);
    expect(siteAt(b, g * 0.97).pit).toBeCloseTo(0);
    expect(siteAt(b, g).plinth).toBeCloseTo(b.plinth.h);
  });

  test("the groundworks are a site's first loads' worth of its work, each step after the one before", () => {
    // Two loads of twelve; the garage's one; and never more than a third, however few loads there are.
    expect(groundShare(12)).toBeCloseTo(2 / 12);
    expect(groundShare(8, "garage")).toBeCloseTo(1 / 8);
    expect(groundShare(1, "garage")).toBeCloseTo(0.34);
    expect(groundShare(2)).toBeCloseTo(0.34);
    for (const g of [0.1, 2 / 12, 0.34]) {
      let last = siteAt(b, 0, g);
      for (let p = 0; p <= g + 1e-9; p += g / 200) {
        const s = siteAt(b, p, g);
        // Nothing of the building while the ground is worked; and no step goes back.
        if (p < g - 1e-6) { expect(s.framing).toBe(false); expect(s.frame).toBeCloseTo(b.plinth.h); }
        for (const k of ["set", "dig", "piles", "bar", "fill", "plinth"] as const) expect(s[k]).toBeGreaterThanOrEqual(last[k] - 1e-9);
        // Piles only into a pit that is dug; bar only over piles all driven; concrete only over the bar.
        if (s.piles > 0) expect(s.dig).toBe(1);
        if (s.bar > 0) expect(s.piles).toBe(1);
        if (s.fill > 0) expect(s.bar).toBe(1);
        if (s.plinth > 0) expect(s.fill).toBe(1);
        last = s;
      }
      expect(siteAt(b, g, g).plinth).toBeCloseTo(b.plinth.h);
      expect(siteAt(b, 0.999, g).frame).toBeCloseTo(topOf(b));
    }
  });

  test("the cladding never gets ahead of the frame, and both only go up", () => {
    let last = siteAt(b, 0);
    for (let p = 0; p <= 1.0001; p += 0.01) {
      const s = siteAt(b, Math.min(1, p));
      expect(s.clad).toBeLessThanOrEqual(s.frame + 1e-9);
      expect(s.frame).toBeGreaterThanOrEqual(last.frame - 1e-9);
      expect(s.clad).toBeGreaterThanOrEqual(last.clad - 1e-9);
      last = s;
    }
  });

  test("by the end the building is whole and the scaffold struck", () => {
    const s = siteAt(b, 0.999);
    expect(s.frame).toBeCloseTo(topOf(b));
    expect(s.clad).toBeCloseTo(topOf(b));
    expect(s.strike).toBe(1);
  });

  test("whole floors are counted off the mass's own foot", () => {
    const m = b.masses[1];
    const { h } = floorsOf(m);
    expect(wholeFloors(m, m.z0 + h * 2.5)).toBeCloseTo(m.z0 + h * 2);
    expect(wholeFloors(m, m.z1 + 1)).toBe(m.z1);
    expect(wholeFloors(m, m.z0 - 1)).toBe(m.z0);
  });
});

describe("windows are laid out inside their face", () => {
  test("spans sit inside the edges, in order, apart", () => {
    const s = bays(2.4, 0.2, 0.15, 0.12);
    expect(s.length).toBeGreaterThan(0);
    expect(s[0][0]).toBeGreaterThanOrEqual(0.12 - 1e-9);
    expect(s[s.length - 1][1]).toBeLessThanOrEqual(2.4 - 0.12 + 1e-9);
    for (let k = 1; k < s.length; k++) expect(s[k][0]).toBeGreaterThan(s[k - 1][1]);
  });

  test("a face too short for one has none", () => {
    expect(bays(0.2, 0.3, 0.1)).toEqual([]);
  });
});

describe("every building draws at every stage", () => {
  test.each(FOOTPRINTS)("%s", (id, f) => {
    const b = lookOf(id, f);
    for (const p of [0, 0.04, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 0.999]) {
      const site = siteAt(b, p);
      let polys = 0;
      for (const cell of tilesOf(f)) {
        const r = recorder();
        drawSite(makePen(r.g, 10, 10, 2, 1, cell), b, f, site, 2);
        expect(r.bad()).toBe(0);
        polys += r.polys();
      }
      expect(polys).toBeGreaterThan(0);
      if (b.crane === "tower" && site.framing) {
        const r = recorder();
        drawSky(makePen(r.g, 10, 10, 2, 1, null), f, craneHeight(site.top), {
          heading: craneRest(f), reach: jibLength(f) * 0.7, hook: site.frame + 1, load: true,
        });
        expect(r.bad()).toBe(0);
        expect(r.polys()).toBeGreaterThan(0);
      }
    }
    let polys = 0;
    for (const cell of tilesOf(f)) {
      const r = recorder();
      drawFinished(makePen(r.g, 10, 10, 2, 1, cell), b, f);
      expect(r.bad()).toBe(0);
      polys += r.polys();
    }
    expect(polys).toBeGreaterThan(0);
  });
});

describe("a building is drawn a tile at a time", () => {
  /**
   * WHAT MAKES THAT RIGHT: everything a tile draws stays inside its own strip
   * of the screen, so drawing the tiles band by band draws them back to front
   * — and a house beside the back of a deep building is drawn over the part
   * it stands in front of, not under it. Within a stroke's width.
   */
  test.each(FOOTPRINTS)("%s: nothing a tile draws strays out of its strip", (id, f) => {
    const b = lookOf(id, f);
    for (const p of [0.05, 0.15, 0.5, 0.86, 0.95, 1]) {
      const site = p < 1 ? siteAt(b, p) : null;
      for (const cell of tilesOf(f)) {
        const xs: number[] = [];
        const g = {
          poly: (pts: number[]) => { for (let k = 0; k < pts.length; k += 2) xs.push(pts[k]); return g; },
          circle: (x: number, _y: number, rad: number) => { xs.push(x - rad, x + rad); return g; },
          fill: () => g,
        } as unknown as Graphics;
        const pen = makePen(g, 0, 0, 0, 1, cell);
        if (site) drawSite(pen, b, f, site, 3);
        else drawFinished(pen, b, f);
        const mid = (cell.c + 0.5 - (cell.r + 0.5)) * HW;
        for (const x of xs) expect(Math.abs(x - mid)).toBeLessThanOrEqual(HW + 6);
      }
    }
  });
});

describe("the crane lifts from the yard to the work and back", () => {
  const f = { w: 3, h: 3 };
  const b = lookOf("hq", f);
  const site = siteAt(b, 0.5);
  const hookAt = (t: number) => {
    const q = cranePose(f, b, site, t);
    const m = mastOf(f);
    return { u: m.u + Math.cos(q.heading) * q.reach, v: m.v + Math.sin(q.heading) * q.reach, ...q };
  };

  test("it picks up at the gate, down on the ground", () => {
    const q = hookAt(2);
    expect(q.u).toBeCloseTo(f.w / 2, 1);
    expect(q.v).toBeCloseTo(f.h - 0.35, 1);
    expect(q.hook).toBeLessThan(1);
    expect(hookAt(2.6).load).toBe(true);
  });

  test("and sets down on the floor being built, then lets go", () => {
    const q = hookAt(10.5);
    expect(q.hook).toBeCloseTo(site.frame + 0.55, 5);
    expect(q.load).toBe(true);
    expect(hookAt(11.2).load).toBe(false);
    // Over the building, not over the yard.
    expect(q.v).toBeLessThan(f.h - 0.6);
  });

  test("it moves smoothly and goes round for ever", () => {
    let last = hookAt(0);
    for (let t = 0.01; t <= LIFT_CYCLE; t += 0.01) {
      const q = hookAt(t);
      expect(Math.abs(q.hook - last.hook)).toBeLessThan(0.2);
      expect(Math.hypot(q.u - last.u, q.v - last.v)).toBeLessThan(0.05);
      last = q;
    }
    const a = hookAt(0.3), z = hookAt(LIFT_CYCLE + 0.3);
    expect(z.hook).toBeCloseTo(a.hook, 6);
    expect(z.heading).toBeCloseTo(a.heading, 6);
  });

  test("its hook never leaves the jib", () => {
    for (let t = 0; t < LIFT_CYCLE; t += 0.25) {
      const q = cranePose(f, b, site, t);
      expect(q.reach).toBeLessThanOrEqual(jibLength(f));
      expect(q.hook).toBeLessThan(craneHeight(site.top));
    }
  });
});

describe("the crew work where the work is", () => {
  test.each(FOOTPRINTS.filter(([id]) => PROJECT_BUILDINGS.some((d) => d.id === id)))("%s: nobody inside a wall", (id, f) => {
    const b = lookOf(id, f);
    for (const p of [0.05, 0.15, 0.3, 0.45, 0.6, 0.75, 0.86, 0.95]) {
      const site = siteAt(b, p);
      for (const w of crewAt(b, f, site, 40, 3.3)) {
        expect(insideBuilt(b, site, w.u, w.v, w.z)).toBe(false);
        expect(w.u).toBeGreaterThanOrEqual(0);
        expect(w.u).toBeLessThanOrEqual(f.w);
        expect(w.v).toBeGreaterThanOrEqual(0);
        expect(w.v).toBeLessThanOrEqual(f.h);
      }
    }
  });

  test("a lone builder works rather than supervises", () => {
    const f = { w: 2, h: 1 }, b = lookOf("garage", f), site = siteAt(b, 0.5);
    expect(crewAt(b, f, site, 1, 0).map((w) => w.role)).toEqual(["fixer"]);
  });

  test("no more drawn than a site's worth, and none with nobody there", () => {
    const f = { w: 3, h: 3 }, b = lookOf("hq", f), site = siteAt(b, 0.5);
    expect(crewAt(b, f, site, 200, 0)).toHaveLength(MAX_DRAWN);
    expect(crewAt(b, f, site, 0, 0)).toHaveLength(0);
  });

  test("each keeps their job from one moment to the next", () => {
    const f = { w: 3, h: 3 }, b = lookOf("hq", f), site = siteAt(b, 0.5);
    const a = crewAt(b, f, site, 10, 1).map((w) => w.role);
    const z = crewAt(b, f, site, 10, 7.5).map((w) => w.role);
    expect(z).toEqual(a);
    expect(a[0]).toBe("foreman");
    expect(a).toContain("cladder");
    expect(a).toContain("carrier");
  });

  test("the cladders stand on the boards at the floor being clad", () => {
    const f = { w: 3, h: 3 }, b = lookOf("hq", f), site = siteAt(b, 0.5);
    const tower = b.masses[1];
    for (const w of crewAt(b, f, site, 14, 0).filter((x) => x.role === "cladder")) {
      expect(w.z).toBeCloseTo(wholeFloors(tower, site.clad), 6);
      expect(w.u > tower.u1 || w.v > tower.v1).toBe(true);
    }
  });
});

describe("a site waiting for materials stands about", () => {
  test("nobody at work, nobody carrying, and everyone where they were", () => {
    const f = { w: 3, h: 3 }, b = lookOf("hq", f), site = siteAt(b, 0.5);
    const busy = crewAt(b, f, site, 10, 2);
    const idle = crewAt(b, f, site, 10, 2, true);
    expect(idle.map((w) => w.role)).toEqual(busy.map((w) => w.role));
    for (const w of idle) {
      expect(w.working).toBe(false);
      expect(w.carrying).toBe(false);
    }
  });
});

describe("it opens with confetti, and then stops", () => {
  test("pieces fall while it lasts, and none after", () => {
    const count = (t: number) => {
      const r = recorder();
      drawConfetti(makePen(r.g, 0, 0, 0, 1, null), { w: 3, h: 3 }, 10, t);
      expect(r.bad()).toBe(0);
      return r.polys();
    };
    expect(count(0.5)).toBeGreaterThan(0);
    expect(count(OPENING + 0.1)).toBe(0);
  });
});

describe("the crane's jib", () => {
  test("never points down the camera's line, on any building with a tower crane", () => {
    // The camera looks down +u +v: a jib along it, either way, is a stick over its own mast.
    const offLine = (h: number) => {
      const d = Math.abs(Math.atan2(Math.sin(h - Math.PI / 4), Math.cos(h - Math.PI / 4)));
      return Math.min(d, Math.PI - d);
    };
    for (const def of PROJECT_BUILDINGS) {
      const f = { w: def.footprint.w, h: def.footprint.h };
      const b = lookOf(def.id, f);
      if (b.crane !== "tower") continue;
      expect(offLine(craneRest(f))).toBeGreaterThan(Math.PI / 6);
      for (const k of [0.3, 0.6, 0.9]) {
        const site = siteAt(b, k);
        for (let t = 0; t < LIFT_CYCLE; t += 0.25) expect(offLine(cranePose(f, b, site, t).heading)).toBeGreaterThan(Math.PI / 9);
      }
    }
  });
});

describe("a parapet", () => {
  test("draws its front length, which owns the near corner, after the right one, so nothing is drawn over the corner", () => {
    const boxes: number[][] = [];
    const pen = { box: (...a: number[]) => { boxes.push(a.slice(0, 6)); } } as unknown as Pen;
    const m = {
      u0: 0, v0: 0, u1: 2, v1: 3, z0: 0, z1: 4, wall: 0, storey: 1,
      facade: { kind: "plain" }, roof: { kind: "parapet", deck: 0, rim: 0, t: 0.1, h: 0.2 },
    } as unknown as Mass;
    drawRoof(pen, m);
    const last = boxes[boxes.length - 1];
    // The last box is the front length: the full width, at the front edge.
    expect([last[0], last[2], last[3]]).toEqual([0, 2, 3]);
    // Every other rim box stops short of the near corner.
    for (const b of boxes.slice(0, -1)) expect(b[2] < 2 - 1e-9 || b[3] < 3 - 1e-9).toBe(true);
  });
});

describe("a site's ground is worked by machines that stand on it", () => {
  test("on every plot: the piles in the pit, the machines on the plot, the lorry only where there is room", () => {
    for (const [id, f] of FOOTPRINTS) {
      const b = lookOf(id, f), G = groundPlan(b, f), { u0, v0, u1, v1, s } = G.pit;
      expect(G.piles.length).toBeGreaterThan(0);
      for (const q of G.piles) { expect(q.u).toBeGreaterThan(u0 + s); expect(q.u).toBeLessThan(u1); expect(q.v).toBeGreaterThan(v0 + s); expect(q.v).toBeLessThan(v1); }
      for (const q of [G.digger, G.pour, ...(G.lorry ? [G.lorry] : [])]) { expect(q.u).toBeGreaterThan(0); expect(q.u).toBeLessThan(f.w); expect(q.v).toBeGreaterThan(0); expect(q.v).toBeLessThan(f.h); }
      expect(!!G.lorry).toBe(f.w >= 2 && f.h >= 2);
    }
  });

  test("the rig goes to each pile in turn, stands at it while it drives it, and never jumps", () => {
    const f = { w: 3, h: 3 }, b = lookOf("hq", f), G = groundPlan(b, f), n = G.piles.length;
    expect(rigAt(G, { dig: 0.5, piles: 0 })).toBeNull();
    expect(rigAt(G, { dig: 1, piles: 1 })).toBeNull();
    let last = rigAt(G, { dig: 1, piles: 1e-6 })!;
    const drove = new Set<number>();
    for (let x = 1e-6; x < 1; x += 1 / (n * 400)) {
      const r = rigAt(G, { dig: 1, piles: x })!;
      expect(Math.hypot(r.u - last.u, r.v - last.v)).toBeLessThan(0.04);
      if (r.driving) {
        drove.add(r.pile);
        // Its leader over the pile it is driving; and that pile not yet counted as in.
        expect(r.u + Math.cos(RIG_HEADING) * RIG_REACH).toBeCloseTo(G.piles[r.pile].u, 6);
        expect(r.v + Math.sin(RIG_HEADING) * RIG_REACH).toBeCloseTo(G.piles[r.pile].v, 6);
        expect(pilesDriven(G, x)).toBe(r.pile);
      }
      last = r;
    }
    expect(drove.size).toBe(n);
    expect(pilesDriven(G, 1)).toBe(n);
  });

  test("the concrete spreads from where it lands till the floor is covered", () => {
    const f = { w: 3, h: 3 }, G = groundPlan(lookOf("hq", f), f), { u0, v0, u1, v1, s } = G.pit;
    expect(pourCover(G, 0)).toBeNull();
    let area = 0;
    for (let k = 1; k <= 20; k++) { const c = pourCover(G, k / 20)!, a = (c.u1 - c.u0) * (c.v1 - c.v0); expect(a).toBeGreaterThan(area); area = a; expect(c.u0).toBeLessThanOrEqual(G.pour.u); expect(c.u1).toBeGreaterThanOrEqual(G.pour.u); }
    expect(pourCover(G, 1)).toEqual({ u0: u0 + s, v0: v0 + s, u1, v1 });
  });
});
