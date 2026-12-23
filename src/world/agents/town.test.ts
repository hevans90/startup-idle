import { describe, expect, test } from "bun:test";

import { commit, createHistory } from "../edit/commands";
import { createGrid, edited, fillTerrain, idx, setHeight, type Grid } from "../grid";
import { applyFixture } from "../debug/fixtures";
import { createNetwork } from "../roads/network";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { placesOf, routeBetween, walkLine } from "./roads";
import { createTown, setTownCaps, stepTown, townCaps, trafficOf, walkInto, wanted } from "./town";

const pave = (g: Grid, x: number, y: number) => { g.paved[idx(g, x, y)] = 1; };

/** A two-lane road along rows 4 and 5, edge to edge. */
function avenue(w = 20, h = 12) {
  const g = createGrid(w, h);
  fillTerrain(g, 1);
  for (let x = 0; x < w; x++) { pave(g, x, 4); pave(g, x, 5); }
  return g;
}

/** Houses along both sides of a road. */
function street(g: Grid, xs: number[]) {
  const history = createHistory();
  const kit = structureDef("kit:intern.t0")!;
  for (const x of xs) {
    for (const y of [3, 6]) {
      const cmd = placeCommand(g, kit, x, y);
      if (cmd) commit(g, history, cmd);
    }
  }
}

describe("routes", () => {
  test("keep to the right-hand lane of a wide road, both ways", () => {
    const g = avenue();
    // East, the right is +y: row 5. West, it is row 4.
    const east = routeBetween(g, { x: 1, y: 4 }, { x: 18, y: 4 })!;
    expect(east.slice(2, -2).every((c) => c.y === 5)).toBe(true);
    const west = routeBetween(g, { x: 18, y: 5 }, { x: 1, y: 5 })!;
    expect(west.slice(2, -2).every((c) => c.y === 4)).toBe(true);
  });

  test("do not climb a step the road cannot", () => {
    const g = createGrid(12, 6);
    fillTerrain(g, 1);
    for (let x = 0; x < 12; x++) pave(g, x, 2);
    for (let x = 6; x < 12; x++) setHeight(g, x, 2, 4);
    expect(routeBetween(g, { x: 1, y: 2 }, { x: 10, y: 2 })).toBeNull();
  });

  test("a person walks its kerb", () => {
    const g = createGrid(12, 6);
    fillTerrain(g, 1);
    for (let x = 0; x < 12; x++) pave(g, x, 2);
    const walk = walkLine(g, routeBetween(g, { x: 1, y: 2 }, { x: 10, y: 2 })!);
    expect(Math.abs(walk[4].y - 2)).toBeCloseTo(0.38, 6);
  });
});

describe("the town", () => {
  test("has a door for each building and a gateway for each road off the map", () => {
    const g = avenue();
    street(g, [4, 8, 12]);
    const places = placesOf(g, createNetwork(g));
    expect(places.filter((p) => p.kind === "door")).toHaveLength(6);
    expect(places.filter((p) => p.kind === "gateway")).toHaveLength(4);
    // Six houses of two: twelve people, three cars, and three more for the roads off the map.
    expect(wanted(places, g)).toEqual({ cars: 6, people: 12 });
    // CARS FOLLOW THE HEADCOUNT, not the buildings: the same six houses with nine in them, two cars and the three.
    const homes = [...g.structures.values()];
    homes.forEach((s, k) => { s.residents = k < 3 ? 2 : 1; });
    expect(wanted(placesOf(g, createNetwork(g)), g).cars).toBe(5);
    // An empty map, or a road with nowhere to go, has nobody on it.
    expect(wanted([], g)).toEqual({ cars: 0, people: 0 });
  });

  test("goes about its business: on the road, never into each other, and getting where it is going", () => {
    const g = avenue(24, 12);
    // And a side street, so there is a junction to get through.
    for (let y = 6; y < 12; y++) { pave(g, 11, y); pave(g, 12, y); }
    street(g, [4, 8, 16, 20]);
    const net = createNetwork(g);
    const t = createTown();
    let arrived = 0, closest = Infinity, offRoad = 0, seenCars = 0;
    for (let k = 0; k < 120 * 30; k++) {
      const before = new Set(t.movers.map((m) => m.id));
      stepTown(t, g, net, 0, 1 / 30);
      const after = new Set(t.movers.map((m) => m.id));
      for (const id of before) if (!after.has(id)) arrived++;
      const cars = t.movers.filter((m) => m.kind === "car");
      seenCars = Math.max(seenCars, cars.length);
      for (const m of t.movers) {
        const cx = Math.round(m.x), cy = Math.round(m.y);
        const onMap = cx >= 0 && cy >= 0 && cx < g.w && cy < g.h;
        if (onMap && g.paved[idx(g, cx, cy)] === 0) offRoad++;
      }
      // Two cars in one lane, one behind the other, never closer than nose to tail.
      for (const a of cars) {
        for (const b of cars) {
          if (a === b) continue;
          // (In one lane: not two side by side in a wide road's lanes going the same way.)
          const across = Math.abs(-Math.sin(a.heading) * (b.x - a.x) + Math.cos(a.heading) * (b.y - a.y));
          const same = Math.cos(a.heading - b.heading) > 0.9 && across < 0.1;
          if (same) closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y));
        }
      }
    }
    expect(seenCars).toBeGreaterThan(5);
    expect(offRoad).toBe(0);
    expect(closest).toBeGreaterThan(0.3);
    // Two minutes of trips, finishing all the way through: no gridlock.
    expect(arrived).toBeGreaterThan(40);
  });

  test("lets go of people and cars whose road is taken up", () => {
    const g = avenue();
    street(g, [4, 8, 12]);
    const t = createTown();
    const net = createNetwork(g);
    for (let k = 0; k < 90; k++) stepTown(t, g, net, 0, 1 / 30);
    expect(t.movers.length).toBeGreaterThan(0);
    g.paved.fill(0);
    stepTown(t, g, net, 1, 1 / 30);
    expect(t.movers.length).toBe(0);
  });
});

describe("the culture deck on the streets", () => {
  /** The town after a minute and a half with these cards: the most of each kind of vehicle seen at once. */
  function run(culture?: { remote: number; shuttle: boolean; vans: boolean }) {
    const g = avenue(24, 12);
    street(g, [4, 8, 16, 20]);
    const net = createNetwork(g);
    const t = createTown();
    t.culture = culture;
    const most = { car: 0, bus: 0, truck: 0 };
    for (let k = 0; k < 90 * 30; k++) {
      stepTown(t, g, net, 0, 1 / 30);
      for (const kind of ["car", "bus", "truck"] as const) most[kind] = Math.max(most[kind], t.movers.filter((m) => m.kind === kind).length);
    }
    return most;
  }

  test("Remote Fridays: those at home are off the roads", () => {
    expect(run({ remote: 0.5, shuttle: false, vans: false }).car).toBeLessThan(run().car);
  });

  test("Shuttle Bus's buses and Hire to Fire's moving vans among the cars", () => {
    expect(run()).toMatchObject({ bus: 0, truck: 0 });
    const seen = run({ remote: 0, shuttle: true, vans: true });
    expect(seen.bus).toBeGreaterThan(0);
    expect(seen.truck).toBeGreaterThan(0);
  });
});


describe("somebody walking in from a stop", () => {
  test("starts to the side of their walk, whichever way it runs: not along it", () => {
    const g = createGrid(12, 12);
    fillTerrain(g, 1);
    const t = createTown();
    for (const to of [{ x: 6, y: 6 }, { x: 6, y: 2 }, { x: 2, y: 6 }, { x: 4, y: 7 }]) for (let k = 0; k < 8; k++) {
      const from = { x: 4, y: 4 }, m = walkInto(t, g, from, to, 1);
      const off = { x: m.line[0].x - from.x, y: m.line[0].y - from.y };
      expect(Math.abs(off.x * (to.x - from.x) + off.y * (to.y - from.y))).toBeLessThan(1e-9);
    }
  });
});

describe("a car on its way to a bay when the roads change", () => {
  test("with nothing parked, lets its bay go: a number among the old bays is none among the new", () => {
    const caps = { ...townCaps };
    setTownCaps({ cars: 40, people: 0, every: 1 });
    try {
      const g = createGrid(48, 48, 1);
      applyFixture(g, "traffic", 1);
      const net = createNetwork(g), t = createTown();
      for (let k = 0; k < 120 * 20 && !t.movers.some((m) => m.bayTo && m.bayTo.from === undefined); k++) stepTown(t, g, net, 0, 1 / 20);
      const bound = t.movers.filter((m) => m.bayTo);
      expect(bound.length).toBeGreaterThan(0);
      t.parked = [];
      // A stub laid off a road: new lanes, and the bays numbered again.
      let laid = false;
      for (let y = 1; y < g.h - 1 && !laid; y++) for (let x = 1; x < g.w - 1 && !laid; x++) {
        if (g.paved[idx(g, x, y)] || !g.paved[idx(g, x - 1, y)] || g.structureAt[idx(g, x, y)] >= 0) continue;
        g.paved[idx(g, x, y)] = 1; laid = true;
      }
      expect(laid).toBe(true);
      edited(g);
      const old = t.traffic;
      stepTown(t, g, net, g.rev, 1 / 20);
      expect(trafficOf(t, g)).not.toBe(old);
      for (const m of bound) expect(m.bayTo).toBeUndefined();
    } finally { setTownCaps(caps); }
  });
});
