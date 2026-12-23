/**
 * The buses: stops at the kerb of the wider streets, routes round the
 * busiest; buses round them, standing at each stop, people getting on and
 * off — and nobody driving through anybody.
 */
import { describe, expect, test } from "bun:test";

import { createGrid } from "../grid";
import { applyFixture } from "../debug/fixtures";
import { createNetwork } from "../roads/network";
import { createTown, setOff, setTownCaps, stepTown, townCaps, trafficOf, type Mover } from "./town";
import { WALK_TO_STOP, busesOf, kerbAt, queueAt, stepBuses } from "./buses";

import { stopTo } from "./bus-routes";
import { overlap } from "./lanes/traffic.test-kit";

function town(secs: number) {
  const caps = { ...townCaps };
  setTownCaps({ cars: 40, people: 80, every: 1 });
  const g = createGrid(48, 48, 1);
  applyFixture(g, "traffic", 1);
  const net = createNetwork(g), t = createTown();
  const out = { buses: new Set<number>(), calls: 0, boarded: 0, alighted: 0, overlaps: 0, gone: 0 };
  const riders = new Map<number, { n: number; at?: number }>();
  const dt = 1 / 20;
  for (let k = 0; k < secs / dt; k++) {
    const before = new Map(t.movers.map((m) => [m.id, m]));
    stepTown(t, g, net, 0, dt);
    // A few going by bus, waiting at the first stop of each route, to its last.
    if (k % 400 === 200) for (const r of t.buses!.routes) {
      const G = trafficOf(t, g).G, a = G.stops[r.stops[0]], b = G.stops[r.stops[r.stops.length - 1]];
      const doors = t.places.filter((p) => p.kind === "door" && !p.building);
      const to = doors.sort((p, q) => stopTo(b, p) - stopTo(b, q))[0];
      const w = setOff(t, g, "person", kerbAt(g, a), to);
      if (w) { w.ride = { route: r.id, on: 0, off: r.stops.length - 1, to, waited: 0 }; queueAt(t, g, G, w); t.movers.push(w); }
    }
    const now = new Map(t.movers.map((m) => [m.id, m]));
    for (const [id, m] of before) if (!now.has(id) && m.gone && m.kind !== "person") out.gone++;
    for (const m of t.movers) {
      if (!m.bus) continue;
      out.buses.add(m.id);
      const was = riders.get(m.id), n = m.bus.riders.length;
      if (was && m.bus.at !== was.at) { out.calls++; }
      riders.set(m.id, { n, at: m.bus.at });
      if (was && n > was.n) out.boarded += n - was.n;
      if (was && n < was.n) out.alighted += was.n - n;
    }
    const cars: Mover[] = t.movers.filter((m) => m.kind !== "person");
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 0.8 && overlap(a, b)) out.overlaps++;
    }
  }
  setTownCaps(caps);
  return { ...out, buses: out.buses.size };
}

describe("the buses", () => {
  test("stops at the kerb, routes round the busiest of them", () => {
    const g = createGrid(48, 48, 1);
    applyFixture(g, "traffic", 1);
    const net = createNetwork(g), t = createTown();
    stepTown(t, g, net, 0, 1 / 20);
    const G = trafficOf(t, g).G;
    expect(G.stops.length).toBeGreaterThan(4);
    for (const s of G.stops) {
      // In toward the kerb — on a street a cell wide, only a little — on a street lane.
      expect(s.side).toBeGreaterThan(-0.01);
      expect(G.lanes[s.lane].kind).toBe("street");
    }
    const routes = t.buses!.routes;
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) {
      expect(r.stops.length).toBeGreaterThanOrEqual(2);
      expect(new Set(r.stops).size).toBe(r.stops.length);
    }
  });

  test("round the routes: in at the stops, people on and off, nobody into anybody", () => {
    const r = town(300);
    expect(r.buses).toBeGreaterThan(1);
    expect(r.calls).toBeGreaterThan(5);
    expect(r.boarded).toBeGreaterThan(2);
    expect(r.alighted).toBeGreaterThan(0);
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
  });
});

describe("getting on", () => {
  test("one at a time, a gap between each: no quicker for a longer queue", () => {
    const g = createGrid(48, 48, 1);
    applyFixture(g, "traffic", 1);
    const net = createNetwork(g), t = createTown();
    for (let k = 0; k < 30 * 20 && !(t.buses && t.buses.routes.length); k++) stepTown(t, g, net, 0, 1 / 20);
    const G = trafficOf(t, g).G, r = t.buses!.routes[0];
    const to = t.places.find((p) => p.kind === "door")!;
    // A bus stood at the route's first stop, and ten waiting there; no other bus sent.
    const bus = { id: 9000, kind: "bus", x: 0, y: 0, wait: 100, bus: { route: r.id, k: 1, at: 0, riders: [], board: 0, dwell: 0 } } as unknown as Mover;
    const queue = Array.from({ length: 10 }, (_, k) => ({ id: 9001 + k, kind: "person", x: 0, y: 0, atStop: true, ride: { route: r.id, on: 0, off: 1, to, waited: 0 } }) as unknown as Mover);
    t.movers = [bus, ...queue];
    t.buses!.until = 1e9;
    // A second of it: the first at once, and one more each 0.45 s.
    for (let k = 0; k < 20; k++) { const on = stepBuses(t, g, G, 1 / 20, null); t.movers = t.movers.filter((m) => !on.has(m)); }
    expect(bus.bus!.riders.length).toBeGreaterThanOrEqual(2);
    expect(bus.bus!.riders.length).toBeLessThanOrEqual(3);
  });
});

describe("the routes worked out again", () => {
  test("whoever is going by bus keeps the kerb they wait at, under its new numbers — or, with no bus calling there, gives up", () => {
    const g = createGrid(48, 48, 1);
    applyFixture(g, "traffic", 1);
    const net = createNetwork(g), t = createTown();
    for (let k = 0; k < 30 * 20 && !(t.buses && t.buses.routes.length); k++) stepTown(t, g, net, 0, 1 / 20);
    const G = trafficOf(t, g).G, real = t.buses!.routes, r = real[0];
    const last = G.stops[r.stops[r.stops.length - 1]];
    const to = t.places.filter((p) => p.kind === "door" && !p.building).sort((p, q) => stopTo(last, p) - stopTo(last, q))[0];
    expect(stopTo(last, to)).toBeLessThanOrEqual(WALK_TO_STOP);
    // A stop no route calls at.
    const called = new Set(real.flatMap((x) => x.stops)), lone = G.stops.find((s) => !called.has(s.id) && !G.stops.some((o) => called.has(o.id) && o.cell === s.cell && o.kerb === s.kerb))!;
    expect(lone).toBeTruthy();
    // THE ROUTES AS THEY WERE: the first one's stops in another order, and one more that called at the lone stop.
    const old = [{ ...r, stops: [r.stops[1], r.stops[0], ...r.stops.slice(2)] }, ...real.slice(1), { id: real.length, stops: [lone.id, r.stops[0]], colour: 0, loop: false }];
    t.buses = { G, doors: -1, routes: old, until: 1e9 };
    const person = (id: number, ride: object, atStop: boolean) => ({ id, kind: "person", x: 0, y: 0, atStop, ride: { to, waited: 0, ...ride } }) as unknown as Mover;
    const waiting = person(9001, { route: r.id, on: 0, off: r.stops.length - 1 }, true), walking = person(9002, { route: r.id, on: 0, off: r.stops.length - 1 }, false);
    const stranded = person(9003, { route: real.length, on: 0, off: 1 }, true), turned = person(9004, { route: real.length, on: 0, off: 1 }, false);
    t.movers = [waiting, walking, stranded, turned];
    const B = busesOf(t, G);
    expect(B.routes).not.toBe(old);
    for (const w of [waiting, walking]) {
      const ride = w.ride!, route = B.routes[ride.route];
      expect(G.stops[route.stops[ride.on]].cell).toBe(G.stops[r.stops[1]].cell);
      expect(stopTo(G.stops[route.stops[ride.off]], to)).toBeLessThanOrEqual(WALK_TO_STOP);
      expect(route.loop || ride.off > ride.on).toBe(true);
    }
    // No bus calls at the lone stop now: one on the way there only walks, and one waiting is gone with the buses' next step.
    expect(turned.ride).toBeUndefined();
    B.until = 1e9;
    const gone = stepBuses(t, g, G, 1 / 20, null);
    expect([...gone]).toEqual([stranded]);
  });
});
