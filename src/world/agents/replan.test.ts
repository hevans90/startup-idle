/**
 * AFTER THE ROADS CHANGE, with the lanes built a part a frame as the game builds them: everyone driving plans their
 * way again on the new lanes, when those are taken up; and somebody who walks to a stop waits there for the bus.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { applyFixture } from "../debug/fixtures";
import { createGrid, edited, idx } from "../grid";
import { createNetwork } from "../roads/network";
import { kerbAt } from "./buses";
import { stopTo } from "./bus-routes";
import { deferLanes, pumpLanes } from "./lanes/graph";
import { createTown, setOff, setTownCaps, stepTown, townCaps, trafficOf } from "./town";

const caps = { ...townCaps };
afterEach(() => { deferLanes(false); setTownCaps(caps); });

function town() {
  setTownCaps({ cars: 40, people: 80, every: 1 });
  const g = createGrid(48, 48, 1);
  applyFixture(g, "traffic", 1);
  return { g, net: createNetwork(g), t: createTown() };
}
const dt = 1 / 20;

describe("the roads changed under the traffic", () => {
  test("with the lanes built over some frames, nobody is left driving on the old ones", () => {
    const { g, net, t } = town();
    for (let k = 0; k < 60 / dt; k++) stepTown(t, g, net, 0, dt);
    expect(t.movers.filter((m) => m.drive).length).toBeGreaterThan(5);
    deferLanes(true);
    // A stub laid off a road: a paved cell beside one already paved.
    let laid = false;
    for (let y = 1; y < g.h - 1 && !laid; y++) for (let x = 1; x < g.w - 1 && !laid; x++) {
      if (g.paved[idx(g, x, y)] || !g.paved[idx(g, x - 1, y)] || g.structureAt[idx(g, x, y)] >= 0) continue;
      g.paved[idx(g, x, y)] = 1; laid = true;
    }
    expect(laid).toBe(true);
    edited(g);
    const old = t.traffic;
    for (let k = 0; k < 200; k++) { pumpLanes(g, 50); stepTown(t, g, net, g.rev, dt); }
    const T = trafficOf(t, g);
    expect(T).not.toBe(old);
    expect(t.movers.filter((m) => m.drive && m.drive.graph !== T.G).length).toBe(0);
  });
});

describe("going by bus", () => {
  test("somebody who walks to their stop is still there the frame after, waiting", () => {
    const { g, net, t } = town();
    for (let k = 0; k < 30 / dt && !(t.buses && t.buses.routes.length); k++) stepTown(t, g, net, 0, dt);
    const r = t.buses!.routes[0], G = trafficOf(t, g).G;
    const a = G.stops[r.stops[0]], b = G.stops[r.stops[r.stops.length - 1]];
    const doors = t.places.filter((p) => p.kind === "door" && !p.building);
    const to = doors.sort((p, q) => stopTo(b, p) - stopTo(b, q))[0];
    const w = setOff(t, g, "person", kerbAt(g, a), to)!;
    expect(w).toBeTruthy();
    // At the end of the walk to the stop, as one who has just got there.
    w.ride = { route: r.id, on: 0, off: r.stops.length - 1, to, waited: 0 };
    w.s = w.at[w.at.length - 1];
    t.movers.push(w);
    stepTown(t, g, net, 0, dt);
    expect(w.atStop).toBe(true);
    for (let k = 0; k < 5; k++) stepTown(t, g, net, 0, dt);
    const boarded = t.movers.some((m) => m.bus?.riders.length);
    expect(t.movers.includes(w) || boarded).toBe(true);
  });
});
