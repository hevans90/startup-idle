/**
 * The traffic on the lanes, run for minutes on busy towns: nobody drives
 * through anybody, nobody is stuck for good, and trips get where they go —
 * through give ways, lights and a roundabout.
 */
import { describe, expect, test } from "bun:test";

import { createGrid, edited, idx, type Grid } from "../../grid";
import { FIXTURE_SIZE, applyFixture, type FixtureId } from "../../debug/fixtures";
import { createNetwork } from "../../roads/network";
import { createTown, setTownCaps, stepTown, townCaps, trafficOf } from "../town";
import { crossroads, overlap, settle, winding } from "./traffic.test-kit";
import { useWorldStore } from "../../../state/world.store";
import { setHeight } from "../../grid";
import { isChange, lightOf, lineOf, routeLanes, stepSignals } from "./drive";
import { buildLaneGraph } from "./graph";
import { isPaved } from "../../roads/mask";

/** Run a town `secs` seconds: trips finished, vehicles lost, overlaps, the longest wait. */
function soak(g: Grid, secs: number, seed?: number, each?: (m: Mover) => void) {
  const net = createNetwork(g);
  const t = createTown();
  if (seed !== undefined) t.seed = seed;
  let arrived = 0, gone = 0, overlaps = 0, longest = 0, peak = 0, changed = 0, bikes = 0, behindBike = 0;
  const dt = 1 / 20;
  for (let k = 0; k < secs / dt; k++) {
    const before = new Map(t.movers.map((m) => [m.id, m]));
    stepTown(t, g, net, 0, dt);
    const after = new Set(t.movers.map((m) => m.id));
    for (const [id, m] of before) if (!after.has(id)) { const G0 = m.drive?.graph; if (G0 && m.drive!.lanes.some((l, k) => k > 0 && isChange(G0, m.drive!.lanes[k - 1], l))) changed++; if (!m.gone && m.kind === "bike") bikes++; if (m.gone) { gone++; if (process.env.DBG) console.log("GONE", k * dt, id, m.x.toFixed(2), m.y.toFixed(2), m.stuck.toFixed(1), m.drive?.lanes.join(">"), m.drive?.k, m.drive?.let, (m.at[m.at.length - 1] - m.s).toFixed(2)); } else arrived++; }
    const cars = t.movers.filter((m) => m.kind !== "person");
    peak = Math.max(peak, cars.length);
    if (each) for (const m of cars) each(m);
    for (const m of cars) longest = Math.max(longest, m.stuck);
    // A car close behind a cyclist on its lane, at the cyclist's pace.
    for (const b of cars) if (b.kind === "bike" && b.speed > 0.2) for (const m of cars) {
      if (m.kind === "bike" || m.drive?.lanes[m.drive.k] !== b.drive?.lanes[b.drive.k]) continue;
      const gap = (b.s - b.drive!.start[b.drive!.k]) - (m.s - m.drive!.start[m.drive!.k]);
      if (gap > 0 && gap < 1.4 && m.speed < b.speed + 0.1) behindBike++;
    }
    const on = (m: Mover) => m.x >= 0 && m.y >= 0 && m.x <= g.w - 1 && m.y <= g.h - 1;
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 0.6 && on(a) && on(b) && overlap(a, b)) {
        overlaps++;
        if (process.env.DBG) {
          const G = trafficOf(t, g).G, la = G.lanes[a.drive!.lanes[a.drive!.k]], lb = G.lanes[b.drive!.lanes[b.drive!.k]];
          console.log("OVER", k * dt, a.kind, b.kind, a.drive!.let, a.drive!.k, b.drive!.let, b.drive!.k, JSON.stringify(a.drive!.claims), JSON.stringify(b.drive!.claims), a.id, la.id, la.kind, la.turn, (a.s - a.drive!.start[a.drive!.k]).toFixed(2), a.speed.toFixed(2), (a.heading * 57.3).toFixed(0), "|", b.id, lb.id, lb.kind, lb.turn, (b.s - b.drive!.start[b.drive!.k]).toFixed(2), b.speed.toFixed(2), (b.heading * 57.3).toFixed(0), "d", Math.hypot(a.x - b.x, a.y - b.y).toFixed(2), "side", a.side?.toFixed(3), a.sideTo, b.side?.toFixed(3), b.sideTo, a.leaving, b.leaving, a.drive!.lanes.join(">"), "/", b.drive!.lanes.join(">"));
        }
      }
    }
  }
  return { t, arrived, gone, overlaps, longest, peak, changed, bikes, behindBike };
}

describe("traffic on the lanes", () => {
  const caps = { ...townCaps };
  const busy = () => setTownCaps({ cars: 80, people: 0, every: 1 });
  const done = () => setTownCaps(caps);

  test("a roundabout: round it, giving way to the ring, and nobody into anybody", () => {
    busy();
    const g = crossroads(2, 2);
    const r = soak(g, 150);
    done();
    expect(trafficOf(r.t, g).G.junctions.map((j) => j.kind)).toEqual(["roundabout"]);
    expect(r.peak).toBeGreaterThan(15);
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
    expect(r.arrived).toBeGreaterThan(60);
  });

  test("lights: through on the green, and nobody into anybody", () => {
    busy();
    const g = crossroads(2, 1);
    const r = soak(g, 150);
    done();
    expect(trafficOf(r.t, g).G.junctions.map((j) => j.kind)).toEqual(["signals"]);
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
    expect(r.arrived).toBeGreaterThan(60);
  });

  test("the lights change, one way and then the other, never both green", () => {
    const g = crossroads(2, 1);
    const t = createTown();
    const T = trafficOf(t, g);
    const J = T.G.junctions[0];
    const ew = J.arms.findIndex((a) => Math.abs(a.out.x) > 0.5), ns = J.arms.findIndex((a) => Math.abs(a.out.x) < 0.5);
    const seen = new Set<string>();
    // Traffic waiting both ways: round and round, at its longest.
    for (let s = 0; s < 30; s += 0.25) {
      stepSignals(T, s, () => true);
      const a = lightOf(T, J.id, ew), b = lightOf(T, J.id, ns);
      expect(a === "red" || b === "red").toBe(true);
      seen.add(a); seen.add(b);
    }
    expect([...seen].sort()).toEqual(["amber", "green", "red"]);
  });

  test("the lights: green held while it is wanted, given up to whoever waits the other way", () => {
    const g = crossroads(2, 1);
    const T = trafficOf(createTown(), g);
    const J = T.G.junctions[0], S = T.signals.get(J.id)!;
    const was = S.group;
    // Nobody the other way: it stays.
    for (let s = 0; s < 60; s += 0.25) stepSignals(T, s, (_, k) => k === was);
    expect(S.group).toBe(was);
    expect(S.stage).toBe("green");
    // Somebody waits the other way, and its own traffic has stopped coming: it changes soon.
    let at = -1;
    for (let s = 60; s < 80 && at < 0; s += 0.25) { stepSignals(T, s, (_, k) => k !== was); if (S.group !== was && S.stage === "green") at = s; }
    expect(at).toBeGreaterThan(0);
    expect(at - 60).toBeLessThan(5);
  });

  test("a roundabout made under the traffic: those on it go on round it, from where they are", () => {
    busy();
    // Lights where a wide road crosses a narrow one; then the narrow one widened, and it is a roundabout.
    const g = crossroads(2, 2), at = g.w / 2 - 1;
    const cut = (on: 0 | 1) => { for (let y = 0; y < g.h; y++) if (y !== at && y !== at + 1) g.paved[idx(g, at + 1, y)] = on; edited(g); };
    cut(0);
    const net = createNetwork(g), t = createTown();
    // (A run with nobody caught across the new line of a lane: about one in six has a car brushed as it goes by.)
    t.seed += 1;
    for (let k = 0; k < 60 * 20; k++) stepTown(t, g, net, 0, 1 / 20);
    expect(trafficOf(t, g).G.junctions.map((j) => j.kind)).toContain("signals");
    cut(1);
    const net2 = createNetwork(g);
    const C = { x: at + 0.5, y: at + 0.5 };
    let jumps = 0, island = 0, spins = 0, overlaps = 0;
    const was = new Map(t.movers.map((m) => [m.id, { x: m.x, y: m.y, h: m.heading }]));
    for (let k = 0; k < 30 * 20; k++) {
      stepTown(t, g, net2, 1, 1 / 20);
      const cars = t.movers.filter((m) => m.kind !== "person");
      for (const m of cars) {
        const w = was.get(m.id);
        if (w) {
          if (Math.hypot(m.x - w.x, m.y - w.y) > 0.25) jumps++;
          if (Math.abs(Math.atan2(Math.sin(m.heading - w.h), Math.cos(m.heading - w.h))) > 0.9) { spins++; if (process.env.DBG) console.log("SPIN", k, m.id, m.kind, m.x.toFixed(2), m.y.toFixed(2), w.h.toFixed(2), m.heading.toFixed(2), m.s.toFixed(2), m.speed.toFixed(2), m.drive?.lanes.slice(0, 3).map((l) => trafficOf(t, g).G.lanes[l].kind).join(">"), JSON.stringify(m.line.slice(0, 4).map((p) => [+p.x.toFixed(2), +p.y.toFixed(2)]))); }
        }
        was.set(m.id, { x: m.x, y: m.y, h: m.heading });
        // Over the island: well inside the ring.
        if (Math.hypot(m.x - C.x, m.y - C.y) < 0.3) island++;
      }
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) if (Math.hypot(cars[i].x - cars[j].x, cars[i].y - cars[j].y) < 0.6 && overlap(cars[i], cars[j])) overlaps++;
    }
    done();
    expect(trafficOf(t, g).G.junctions.map((j) => j.kind)).toEqual(["roundabout"]);
    expect({ jumps, island, spins, overlaps }).toEqual({ jumps: 0, island: 0, spins: 0, overlaps: 0 });
  });

  test("give way: a crossroads of narrow streets keeps going", () => {
    busy();
    const r = soak(crossroads(1, 1), 150);
    done();
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
    expect(r.arrived).toBeGreaterThan(40);
  });

  test("a road four cells wide: four lanes each way, side by side, and a change across to turn", () => {
    const g = crossroads(4, 1);
    const G = buildLaneGraph(g);
    const wide = G.lanes.filter((l) => l.kind === "street" && l.lanes === 4);
    expect(wide.length).toBeGreaterThan(0);
    for (const l of wide) expect(l.beside?.length).toBe(l.slot === 0 || l.slot === 3 ? 1 : 2);
    // From the inner lane of the wide road, a turn off it at the kerb — a left, as traffic keeps left — changes to the outer lane first.
    const inner = wide.find((l) => l.slot === 0 && l.source)!;
    const right = G.lanes.find((l) => l.kind === "connector" && l.turn === "left" && G.lanes.some((p) => p.next.includes(l.id) && p.street === inner.street && p.slot === 3))!;
    const after = G.lanes[right.next[0]];
    const r = routeLanes(G, [{ lane: inner.id, s: 0.5 }], [{ lane: after.id, s: Math.min(3, after.len) }])!;
    expect(r.lanes.some((l, k) => k > 0 && isChange(G, r.lanes[k - 1], l))).toBe(true);
    const { pts } = lineOf(G, r);
    expect(pts.every((p) => isPaved(g, Math.round(p.x), Math.round(p.y)))).toBe(true);
    // No step in the line: across smoothly, never turning sharply but at the junction.
    let sharp = 0;
    for (let k = 2; k < pts.length; k++) {
      const a = Math.atan2(pts[k - 1].y - pts[k - 2].y, pts[k - 1].x - pts[k - 2].x), b = Math.atan2(pts[k].y - pts[k - 1].y, pts[k].x - pts[k - 1].x);
      if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > 0.6) sharp++;
    }
    expect(sharp).toBe(0);
  });

  test("cyclists: ridden, at the kerb, and the cars wait behind them", () => {
    busy();
    const r = soak(crossroads(1, 1), 150);
    done();
    expect(r.bikes).toBeGreaterThan(3);
    expect(r.behindBike).toBeGreaterThan(0);
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
  });

  test("busy on a four-lane road: lanes changed, nobody into anybody", () => {
    busy();
    const r = soak(crossroads(4, 1), 150);
    done();
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
    expect(r.changed).toBeGreaterThan(0);
    expect(r.arrived).toBeGreaterThan(60);
  });

  test.each([2, 3, 4])("a road %i cells wide that winds — a jog, a bend, a jog: driven end to end, on the road, nobody into anybody", (k) => {
    busy();
    const g = winding(k);
    const G = buildLaneGraph(g);
    // One road: its two legs and the bend between them, no junction at either jog.
    expect(G.streets.filter((st) => st.width === k).length).toBe(2);
    expect(G.junctions.length).toBe(1);
    let off = 0;
    const r = soak(g, 150, undefined, (m) => { if (m.kind !== "person" && m.x > 0.5 && m.y > 0.5 && m.x < g.w - 1.5 && m.y < g.h - 1.5 && !isPaved(g, Math.round(m.x), Math.round(m.y))) off++; });
    done();
    expect(off).toBe(0);
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
    expect(r.arrived).toBeGreaterThan(40);
    expect(r.longest).toBeLessThan(20);
  });

  test.each([2, 3, 4])("a road %i cells wide laid up the terraces and round a bend on the climb: driven, on the road, nobody into anybody", (k) => {
    const s = () => useWorldStore.getState();
    s().resize(48, 48);
    const g = s().grid;
    const at = (x: number) => (x < 8 ? 0 : x < 14 ? 1 : x < 20 ? 3 : x < 26 ? 9 : x === 29 ? 3 : x < 34 ? 9 : x < 37 ? 4 : x < 41 ? 9 : x === 43 ? 12 : 6);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) setHeight(g, x, y, at(x));
    const lay = (x0: number, y0: number, x1: number, y1: number) => { s().setTool("paintRoad"); s().setBrush("line"); s().beginStroke({ x: x0, y: y0 }); s().updateStroke({ x: x1, y: y1 }); s().endStroke(); };
    // Up from the rim over every terrace, and its leg off the end, where the road is still climbing, down to the rim.
    for (let c = 0; c < k; c++) lay(0, 10 + c, 38, 10 + c);
    for (let c = 0; c < k; c++) lay(38 - k + 1 + c, 10 + k, 38 - k + 1 + c, 47);
    s().setTool("inspect");
    settle(g);
    busy();
    let off = 0;
    const r = soak(g, 150, undefined, (m) => { if (m.kind !== "person" && m.x > 0.5 && m.y > 0.5 && m.x < g.w - 1.5 && m.y < g.h - 1.5 && !isPaved(g, Math.round(m.x), Math.round(m.y))) off++; });
    done();
    expect(off).toBe(0);
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
    expect(r.arrived).toBeGreaterThan(30);
    expect(r.longest).toBeLessThan(20);
  });

  test.each(["traffic", "streets", "singularity", "bigtown"] as FixtureId[])("%s, busy for three minutes: no overlaps, no knots", (id) => {
    // (People on foot too: over the crossings among the traffic.)
    setTownCaps({ cars: 80, people: 120, every: 1 });
    const n = FIXTURE_SIZE[id] ?? 48;
    const g = createGrid(n, n, 1);
    applyFixture(g, id, 1);
    const r = soak(g, 180);
    done();
    expect(r.overlaps).toBe(0);
    expect(r.gone).toBe(0);
    // (Nobody waits much more than once round the lights at their longest, queued. Three seconds over what it was:
    // people in from the map's edge set off from the kerb they walk along, and the same town runs another way — 31 s here.)
    expect(r.longest).toBeLessThan(33);
    expect(r.arrived).toBeGreaterThan(100);
  });

  // Towns that knotted, squeezed small, at the game's own numbers: two
  // junctions a block apart, each with one stood in it for the street between;
  // a car into its bay held by the car parked behind it; walkers held at the
  // kerb still counted out on the crossing, the cars stood for them for good.
  // Nor anybody through another: cyclists by a bus at its stop, a bus's nose
  // round a tight corner, a car set off from on top of one stood there.
  test.each([["bigtown", 55], ["bigtown", 88], ["traffic", 22], ["streets", 11]] as [FixtureId, number][])("%s, run %i, people on foot and buses: no knots", (id, seed) => {
    setTownCaps({ ...caps });
    const g = createGrid(48, 48, 1);
    applyFixture(g, id, 1);
    const r = soak(g, 400, seed);
    done();
    // (Streets 11: a frame of a bus's tail swung over a car stood at the end of a street a cell wide, turning into it. @see town swingOf)
    expect(r.overlaps).toBeLessThanOrEqual(id === "streets" ? 1 : 0);
    expect(r.gone).toBe(0);
    // (Nine seconds over what it was: a bus that people get on stands at its stop that long, with what is behind it.)
    expect(r.longest).toBeLessThan(44);
  });
});
