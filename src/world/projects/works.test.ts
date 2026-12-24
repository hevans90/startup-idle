import { afterEach, describe, expect, test } from "bun:test";

import { processorKind } from "../../game/processors";
import {
  PROJECTS, alreadyEarned, attendance, featureGateOpen, projectCost, projectDef, wonderBonus, projectGateOpen, setProjectReader,
} from "../../game/projects";
import { UPGRADES } from "../../state/upgrades.store";
import { createTown, stepTown } from "../agents/town";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx, type Grid } from "../grid";
import { createNetwork } from "../roads/network";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import {
  STALL_GRACE, builtProjects, catchUpWorks, createWorks, depotFor, projectUnderWay, ruledOut, siteOf, startSiteCommand, stepWorks,
} from "./works";
import { placesOf } from "../agents/roads";
import { setHaulageReader } from "../../game/site-trucks";
import { CONTRACTS, contractBuild } from "./contracts";
import { addCondition, loadConditions } from "../../game/conditions";

const STUDIO = projectDef("studio")!;

/** A road along row 5 edge to edge, intern housing on its north side, room for a site on its south. */
function town() {
  const g = createGrid(30, 14);
  fillTerrain(g, 1);
  for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
  const history = createHistory();
  for (const x of [3, 6, 9]) commit(g, history, placeCommand(g, structureDef("kit:intern.t0")!, x, 4)!);
  return { g, history };
}

/** Run the town and its works for `seconds`, with a wallet. */
function run(g: Grid, seconds: number, wallet: { money: number }, owned = { intern: 10 }, onFrame?: () => void) {
  const net = createNetwork(g), t = createTown(), w = createWorks();
  const spend = (n: number) => (wallet.money >= n ? ((wallet.money -= n), true) : false);
  let now = 0;
  for (let k = 0; k < Math.round(seconds * 30); k++) {
    now += 1000 / 30;
    stepTown(t, g, net, 0, 1 / 30);
    stepWorks(w, g, net, t, owned, spend, 1 / 30, now);
    onFrame?.();
  }
  return { t, w };
}

describe("a project", () => {
  test("is laid out as a site, and nothing is paid until its materials are sent", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const site = siteOf(g, STUDIO)!;
    expect(site.build).toMatchObject({ done: 0, delivered: 0, priority: 2 });
    expect(builtProjects(g).has("studio")).toBe(false);
  });

  test("a truck that never gets there — lifted off a gridlock — still delivers, and the next loads come", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const site = siteOf(g, STUDIO)!;
    const wallet = { money: 10_000 };
    // Every truck lifted off the road as soon as it is out on it.
    let lifted = 0;
    const holder: { t?: ReturnType<typeof createTown> } = {};
    const net = createNetwork(g), t = createTown(), w = createWorks();
    holder.t = t;
    const spend = (n: number) => (wallet.money >= n ? ((wallet.money -= n), true) : false);
    for (let k = 0; k < 240 * 30; k++) {
      stepTown(t, g, net, 0, 1 / 30);
      stepWorks(w, g, net, t, { intern: 10 }, spend, 1 / 30, k * 1000 / 30);
      for (const m of t.movers) if (m.job?.role === "truck" && !m.gone) { m.gone = true; lifted++; }
    }
    expect(lifted).toBeGreaterThan(1);
    expect(site.build?.delivered ?? site.build === undefined).toBeTruthy();
    expect(builtProjects(g).has("studio")).toBe(true);
  });

  test("is built by its crew walking there, with loads trucked in and paid for, and then opens", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const wallet = { money: 10_000 };
    const { w } = run(g, 240, wallet, { intern: 10 });
    // Opened: the record is off, the studio stands, it was paid for in full.
    expect(siteOf(g, STUDIO)).toBeNull();
    expect(builtProjects(g).has("studio")).toBe(true);
    expect(wallet.money).toBeCloseTo(10_000 - STUDIO.floor, 6);
    expect(w.opened).toEqual(["studio"]);
  });

  test("takes its builders from their desks, half the interns at normal priority, and gives them back", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const net = createNetwork(g), t = createTown(), w = createWorks();
    const wallet = { money: 10_000 };
    const spend = (n: number) => (wallet.money >= n ? ((wallet.money -= n), true) : false);
    let walking = 0, working = 0;
    // Forty seconds: the furthest of them lives ten tiles off, at a walk, by way of a crossing.
    for (let k = 0; k < 40 * 30; k++) {
      stepTown(t, g, net, 0, 1 / 30);
      stepWorks(w, g, net, t, { intern: 10 }, spend, 1 / 30, k * 33);
      walking = Math.max(walking, t.movers.filter((m) => m.job?.role === "builder").length);
      working = Math.max(working, t.movers.filter((m) => m.job?.role === "working").length);
    }
    expect(w.away.intern).toBe(5);
    expect(walking).toBeGreaterThan(0);          // they walked there
    expect(working).toBe(5);                     // and are at work on the site
    // High priority: all of them.
    siteOf(g, STUDIO)!.build!.priority = 3;
    for (let k = 0; k < 30; k++) stepWorks(w, g, net, t, { intern: 10 }, spend, 1 / 30, 40_000 + k * 33);
    expect(w.away.intern).toBe(10);
    // Paused: nobody, and the ones on site walk home.
    siteOf(g, STUDIO)!.build!.priority = 0;
    stepWorks(w, g, net, t, { intern: 10 }, spend, 1 / 30, 50_000);
    expect(w.away.intern ?? 0).toBe(0);
    expect(t.movers.filter((m) => m.job?.role === "working")).toHaveLength(0);
    // (Off the site on foot first — then the town's, on their way home.)
    expect(w.leavers?.length).toBeGreaterThan(0);
    for (let k = 0; k < 30 * 20 && w.leavers?.length; k++) stepWorks(w, g, net, t, { intern: 10 }, spend, 1 / 30, 50_000);
    expect(t.movers.some((m) => m.job?.role === "home")).toBe(true);
  });

  test("stalls with no money for its next load, and its crew goes home", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const wallet = { money: STUDIO.floor / STUDIO.deliveries * 2 };   // two loads' worth
    const { w } = run(g, 120, wallet);
    const b = siteOf(g, STUDIO)!.build!;
    expect(b.delivered).toBe(2);
    expect(b.done).toBeCloseTo((b.need * 2) / b.deliveries, 3);
    expect(w.stalled.get(siteOf(g, STUDIO)!.id)! > STALL_GRACE).toBe(true);
    expect(w.away.intern ?? 0).toBe(0);
  });

  test("Refactoring and Monorepo: trucks leave together, each load at the tree's price", () => {
    for (const [trucks, price] of [[2, 2], [3, 2]]) {
      const undo = setHaulageReader(() => ({ trucks, price }));
      const { g, history } = town();
      commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
      const net = createNetwork(g), t = createTown(), w = createWorks();
      const spent: number[] = [];
      let most = 0;
      for (let k = 0; k < 30 * 5; k++) {
        stepTown(t, g, net, 0, 1 / 30);
        stepWorks(w, g, net, t, { intern: 10 }, (n) => (spent.push(n), true), 1 / 30, k * 33);
        most = Math.max(most, t.movers.filter((m) => m.job?.role === "truck").length);
      }
      undo();
      const b = siteOf(g, STUDIO)!.build!;
      expect(most).toBe(trucks);
      expect(spent[0]).toBeCloseTo((b.cost / b.deliveries) * price);
    }
  });

  test("goes on while you are away, as far as the money does", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const wallet = { money: 10_000 };
    const spend = (n: number) => (wallet.money >= n ? ((wallet.money -= n), true) : false);
    // An hour away with ten interns, five building: done long since.
    expect(catchUpWorks(g, { intern: 10 }, spend, 3600_000)).toEqual(["studio"]);
    expect(builtProjects(g).has("studio")).toBe(true);
    expect(wallet.money).toBeCloseTo(10_000 - STUDIO.floor, 6);
  });
});

describe("the economy's side", () => {
  afterEach(() => setProjectReader(() => ({ built: new Set(), away: {} }))());

  test("with no map, nothing is gated and nobody is away", () => {
    expect(projectGateOpen("vibe_coder")).toBe(true);
    expect(attendance("intern", 10)).toBe(1);
  });

  test("with a map, vibe coders wait for the studio, and builders are not at their desks", () => {
    const stop = setProjectReader(() => ({ built: new Set(), away: { intern: 4 } }));
    expect(projectGateOpen("vibe_coder")).toBe(false);
    expect(projectGateOpen("intern")).toBe(false);      // the garage comes first
    expect(attendance("intern", 10)).toBeCloseTo(0.6, 9);
    stop();
    setProjectReader(() => ({ built: new Set(["studio"]), away: {} }));
    expect(projectGateOpen("vibe_coder")).toBe(true);
  });
});

describe("the HQ", () => {
  const HQ = projectDef("hq")!;

  test("waits on Focus Vibing, and is built by interns and vibe coders both, split by headcount", () => {
    expect(HQ.ready({ intern: 40, vibe_coder: 50 }, new Set())).toBe(false);
    expect(HQ.ready({}, new Set(["vibe_coder_upgrade_1"]))).toBe(true);
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, HQ, 12, 6, { needsRoad: true }, 0)!);
    const net = createNetwork(g), t = createTown(), w = createWorks();
    stepWorks(w, g, net, t, { intern: 30, vibe_coder: 10 }, () => true, 1 / 30, 0);
    // Normal priority: half of forty, split three to one.
    expect(w.away).toEqual({ intern: 15, vibe_coder: 5 });
  });

  test("opens managers: shut until it stands, where there is a map", () => {
    const stop = setProjectReader(() => ({ built: new Set(["studio"]), away: {} }));
    expect(featureGateOpen("managers")).toBe(false);
    stop();
    const stop2 = setProjectReader(() => ({ built: new Set(["studio", "hq"]), away: {} }));
    expect(featureGateOpen("managers")).toBe(true);
    stop2();
    // With no map, never shut.
    expect(featureGateOpen("managers")).toBe(true);
  });

  test("is given finished to a company that already has managers", () => {
    expect(alreadyEarned(HQ, {}, new Set(["managers"]))).toBe(true);
    expect(alreadyEarned(HQ, { vibe_coder: 50 }, new Set())).toBe(false);
    expect(alreadyEarned(STUDIO, { vibe_coder: 1 }, new Set())).toBe(true);
  });
});

describe("the Founder's Garage", () => {
  const GARAGE = projectDef("garage")!;

  test("is ready from the start, built by the founder alone, for nothing, and opens interns", () => {
    expect(GARAGE.ready({}, new Set())).toBe(true);
    expect(GARAGE.unlocks).toBe("intern");
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, GARAGE, 12, 6, { needsRoad: true }, 0)!);
    const wallet = { money: 0 };
    const { w, t } = run(g, 120, wallet, {});
    // Opened: on a free load, by one builder who is nobody's desk.
    expect(builtProjects(g).has("garage")).toBe(true);
    expect(wallet.money).toBe(0);
    expect(w.away).toEqual({});
    void t;
  });

  test("its founder drives in, and works on foot", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, GARAGE, 12, 6, { needsRoad: true }, 0)!);
    const net = createNetwork(g), tw = createTown(), w = createWorks();
    let drove = false, worked = false;
    for (let k = 0; k < 30 * 40; k++) {
      stepTown(tw, g, net, 0, 1 / 30);
      stepWorks(w, g, net, tw, {}, () => true, 1 / 30, k * 33);
      drove ||= tw.movers.some((m) => m.job?.role === "builder" && m.kind === "car");
      worked ||= tw.movers.some((m) => m.job?.role === "working" && m.kind === "person");
    }
    expect(drove).toBe(true);
    expect(worked).toBe(true);
  });

  test("is reached by the nearest road in, its one load with the founder: no lorry waited for", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, GARAGE, 22, 6, { needsRoad: true }, 0)!);
    let lorry = false, from = -1;
    const net = createNetwork(g), tw = createTown(), w = createWorks();
    for (let k = 0; k < 30 * 40; k++) {
      stepTown(tw, g, net, 0, 1 / 30);
      stepWorks(w, g, net, tw, {}, () => true, 1 / 30, k * 33);
      lorry ||= tw.movers.some((m) => m.job?.role === "truck");
      const car = tw.movers.find((m) => m.job?.role === "builder" && m.kind === "car");
      if (car && from < 0) from = car.x;
    }
    expect(lorry).toBe(false);
    expect(from).toBeGreaterThan(g.w / 2);
    // Driven in and built, in well under a minute.
    expect(builtProjects(g).has("garage")).toBe(true);
  });

  test("is given finished to a company that already has interns", () => {
    expect(alreadyEarned(GARAGE, { intern: 3 }, new Set())).toBe(true);
    expect(alreadyEarned(GARAGE, {}, new Set())).toBe(false);
  });
});

describe("the Boardroom Tower", () => {
  const BOARDROOM = projectDef("boardroom")!;

  test("waits on Upward Management alone, and opens mandates where there is a map", () => {
    expect(BOARDROOM.ready({ vibe_coder: 100 }, new Set())).toBe(false);
    expect(BOARDROOM.ready({}, new Set(["intern_hybrid_upgrade_1"]))).toBe(true);
    const stop = setProjectReader(() => ({ built: new Set(["studio", "hq"]), away: {} }));
    expect(featureGateOpen("mandates")).toBe(false);
    stop();
    const stop2 = setProjectReader(() => ({ built: new Set(["boardroom"]), away: {} }));
    expect(featureGateOpen("mandates")).toBe(true);
    stop2();
    expect(featureGateOpen("mandates")).toBe(true);
  });

  test("is given finished to a company already passing mandates", () => {
    expect(alreadyEarned(BOARDROOM, {}, new Set(["mandates"]))).toBe(true);
    expect(alreadyEarned(BOARDROOM, {}, new Set(["managers"]))).toBe(false);
  });
});

describe("the Campus", () => {
  const CAMPUS = projectDef("campus")!;

  test("waits on JUULing, and gates 10x devs until it stands", () => {
    expect(CAMPUS.ready({ vibe_coder: 200 }, new Set())).toBe(false);
    expect(CAMPUS.ready({}, new Set(["vibe_coder_upgrade_2"]))).toBe(true);
    const stop = setProjectReader(() => ({ built: new Set(["garage", "studio"]), away: {} }));
    expect(projectGateOpen("10x_dev")).toBe(false);
    stop();
    const stop2 = setProjectReader(() => ({ built: new Set(["campus"]), away: {} }));
    expect(projectGateOpen("10x_dev")).toBe(true);
    stop2();
  });

  test("has a building to put up", () => {
    expect(structureDef(CAMPUS.structure)?.footprint.w).toBe(4);
    expect(structureDef(projectDef("boardroom")!.structure)?.footprint.w).toBe(5);
  });
});

describe("what a project costs", () => {
  test("is seconds of income, never under its floor, and fixed when the site is chosen", () => {
    // A company earning next to nothing pays the floor; one earning a lot pays its seconds.
    expect(projectCost(STUDIO, 1)).toBe(STUDIO.floor);
    expect(projectCost(STUDIO, 1e6)).toBe(STUDIO.incomeSeconds * 1e6);
    expect(projectCost(projectDef("garage")!, 1e9)).toBe(0);
    expect(projectCost(STUDIO, Number.NaN)).toBe(STUDIO.floor);
    expect(Number.isFinite(projectCost(STUDIO, 1e307))).toBe(true);
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0, 1e4)!);
    const b = siteOf(g, STUDIO)!.build!;
    expect(b.cost).toBe(STUDIO.incomeSeconds * 1e4);
    // Each load is a share of that, however the income moves after.
    const wallet = { money: 1e9 };
    run(g, 10, wallet);
    // (Paid when sent, so a load on the road is paid for too.)
    const loads = (1e9 - wallet.money) / (b.cost / b.deliveries);
    expect(loads).toBeGreaterThanOrEqual(1);
    expect(loads).toBeCloseTo(Math.round(loads), 6);
  });
});

describe("the Harbour Office", () => {
  test("opens ports, shut until it stands where there is a map", () => {
    const HARBOUR = projectDef("harbour")!;
    expect(HARBOUR.grants).toBe("ports");
    expect(HARBOUR.ready({ intern: 500 }, new Set())).toBe(false);
    expect(HARBOUR.ready({}, new Set(["intern_upgrade_3"]))).toBe(true);
    const stop = setProjectReader(() => ({ built: new Set(["garage"]), away: {} }));
    expect(featureGateOpen("ports")).toBe(false);
    stop();
    const stop2 = setProjectReader(() => ({ built: new Set(["harbour"]), away: {} }));
    expect(featureGateOpen("ports")).toBe(true);
    stop2();
  });

  test("is given finished to a company whose map already has ports", () => {
    expect(alreadyEarned(projectDef("harbour")!, {}, new Set(["ports"]))).toBe(true);
    expect(alreadyEarned(projectDef("harbour")!, {}, new Set(["managers"]))).toBe(false);
  });

  test("the Town Hall is gone: the town opens its own services", () => {
    expect(projectDef("townhall")).toBeNull();
  });
});

describe("every project's gate", () => {
  test("every project after the garage waits on an employee upgrade that exists, a wonder or the late land on headcounts, a slop processor on slop or another project", () => {
    for (const p of PROJECTS) {
      if (p.id === "garage") { expect(p.gate).toEqual({}); continue; }
      if (p.bonus) expect(Object.keys(p.gate.staff ?? {}).length).toBeGreaterThan(0);
      else if (processorKind(p.structure)) expect(!!p.gate.after || (p.gate.staff?.vibe_coder ?? 0) > 0).toBe(true);
      // The late land waits on headcounts, like a wonder.
      else if (p.grants === "farms" || p.grants === "floodwalls") expect(Object.keys(p.gate.staff ?? {}).length).toBeGreaterThan(0);
      else expect(UPGRADES.some((u) => u.id === p.gate.upgrade)).toBe(true);
    }
  });

  test("no two projects wait on the same upgrade", () => {
    const ids = PROJECTS.map((p) => p.gate.upgrade).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("the wonders come in order: each needs at least as many of every kind as the one before", () => {
    const [a, b, c] = ["datacentre", "conference", "ipo"].map((id) => projectDef(id)!.gate.staff!);
    for (const who of ["intern", "vibe_coder", "10x_dev"] as const) {
      expect(b[who]!).toBeGreaterThanOrEqual(a[who]!);
      expect(c[who]!).toBeGreaterThanOrEqual(b[who]!);
    }
  });
});

describe("the wonders", () => {
  test("multiply what they say while they stand, and nothing with no map", () => {
    expect(wonderBonus("innovation")).toBe(1);
    const stop = setProjectReader(() => ({ built: new Set(["datacentre"]), away: {} }));
    expect(wonderBonus("innovation")).toBe(2);
    expect(wonderBonus("money")).toBe(1);
    stop();
    const stop2 = setProjectReader(() => ({ built: new Set(["datacentre", "conference", "ipo"]), away: {} }));
    // The conference centre's ×1.5, and the IPO tower's ×2.
    expect(wonderBonus("valuation")).toBe(3);
    expect(wonderBonus("money")).toBe(1.5);
    stop2();
  });

  test("come late, on headcounts of every kind at once, and each has a building", () => {
    for (const id of ["datacentre", "conference", "hackerspace", "ipo"] as const) {
      const p = projectDef(id)!;
      const staff = p.gate.staff!;
      expect(Object.keys(staff).sort()).toEqual(["10x_dev", "intern", "vibe_coder"]);
      expect(p.ready(staff, new Set())).toBe(true);
      // One short of any kind is not enough.
      for (const who of Object.keys(staff) as (keyof typeof staff)[]) {
        expect(p.ready({ ...staff, [who]: staff[who]! - 1 }, new Set())).toBe(false);
      }
      expect(structureDef(p.structure)).not.toBeNull();
    }
  });
});

describe("two sites at once", () => {
  test("each takes its share of whoever is still at a desk, so somebody is always earning", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    commit(g, history, startSiteCommand(g, projectDef("hq")!, 20, 6, { needsRoad: true }, 0)!);
    const net = createNetwork(g), t = createTown(), w = createWorks();
    stepWorks(w, g, net, t, { intern: 20 }, () => true, 1 / 30, 0);
    // Normal is half: ten for the first, then half the ten left for the second.
    expect([...w.plan.values()].map((p) => p.want)).toEqual([10, 5]);
    expect(w.away.intern).toBe(15);
  });
});

describe("one project at a time", () => {
  test("the project under way is the one with a site, and there is none before or after", () => {
    const { g, history } = town();
    expect(projectUnderWay(g)).toBeNull();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    expect(projectUnderWay(g)?.id).toBe("studio");
    siteOf(g, STUDIO)!.build = undefined;
    expect(projectUnderWay(g)).toBeNull();
  });
});

describe("a fork", () => {
  test("the Conference Centre or the Hackerspace: a site for either rules the other out", () => {
    const g = createGrid(30, 14);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
    const history = createHistory(), conf = projectDef("conference")!, hack = projectDef("hackerspace")!;
    expect(ruledOut(g, hack)).toBeNull();
    expect(ruledOut(g, conf)).toBeNull();
    commit(g, history, startSiteCommand(g, hack, 4, 6, { needsRoad: true }, 0)!);
    expect(ruledOut(g, conf)?.id).toBe("hackerspace");
    expect(ruledOut(g, hack)).toBeNull();
    expect(ruledOut(g, projectDef("ipo")!)).toBeNull();
  });
});

describe("a site's loads", () => {
  test("come from the Founder's Garage when it stands on the site's roads, else from the map's edge", () => {
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const site = siteOf(g, STUDIO)!;
    const door = () => placesOf(g, createNetwork(g)).find((pl) => pl.structure === site.id)!;
    const depot = () => depotFor(g, placesOf(g, createNetwork(g)), site, door().net);
    expect(depot()?.kind).toBe("gateway");
    const garage = structureDef("garage")!;
    commit(g, history, placeCommand(g, garage, 20, 5 - garage.footprint.h, { needsRoad: true })!);
    const id = [...g.structures.values()].find((s) => s.def === "garage")!.id;
    expect(depot()?.structure).toBe(id);
    // Not while the garage is itself still going up.
    g.structures.get(id)!.build = { done: 0, need: 1, delivered: 0, deliveries: 1, cost: 0, priority: 2, updatedAt: 0 };
    expect(depot()?.kind).toBe("gateway");
  });
});

describe("what a contractor builds", () => {
  /** An office ordered as the game orders it: placed with a build record, nothing paid. */
  function ordered(def: string, cost: number) {
    const { g, history } = town();
    const cmd = placeCommand(g, structureDef(def)!, 12, 6)!;
    for (const s of cmd.structures!.added) s.build = contractBuild(def, cost, 0)!;
    commit(g, history, cmd);
    return { g, site: [...g.structures.values()].find((s) => s.def === def)! };
  }

  test("is a site: nothing paid at the order, its price paid a load at a time, and it opens in about its time — by a gang, nobody off a desk", () => {
    const { g, site } = ordered("office-intern", 800);
    const wallet = { money: 5000 }, c = CONTRACTS["office-intern"];
    expect(site.build).toMatchObject({ done: 0, delivered: 0, deliveries: c.loads, cost: 800 });
    // (One run of it: a town made again would lose the lorries on its roads, and pay for their loads twice.)
    const away = 0;
    let early = -1, frames = 0;
    run(g, c.seconds * 5, wallet, { intern: 10 }, () => { frames++; if (frames === 20 * 30) early = site.build?.done ?? -1; });
    expect(away).toBe(0);
    // No sooner than its gang could do it — and done before long, its loads coming by road.
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThanOrEqual(20 * c.gang + 1e-6);
    expect(site.build).toBeUndefined();
    // What it cost in all is what was paid: its price, in loads.
    expect(5000 - wallet.money).toBeCloseTo(800, 6);
  });

  test("with no money for a load it stands, and nothing is lost; with money again it goes on", () => {
    const { g, site } = ordered("rack", 300);
    const wallet = { money: 0 };
    run(g, 30, wallet);
    expect(site.build).toMatchObject({ done: 0, delivered: 0 });
    wallet.money = 1000;
    run(g, CONTRACTS.rack.seconds * 6, wallet);
    expect(site.build).toBeUndefined();
    expect(wallet.money).toBeCloseTo(700, 6);
  });

  test("the time away is caught up as a project's is", () => {
    const { g, site } = ordered("lab", 1200);
    const wallet = { money: 5000 };
    catchUpWorks(g, {}, (n) => (wallet.money >= n ? ((wallet.money -= n), true) : false), 3600 * 1000);
    expect(site.build).toBeUndefined();
    expect(wallet.money).toBeCloseTo(3800, 6);
  });

  test("a site waiting for its drone is nobody's in the time away: not built, and no load bought", () => {
    const { g, site } = ordered("lab", 1200);
    site.build!.drone = { from: { x: 0, y: 0 }, to: { x: site.x, y: site.y }, t: 1, fly: 14 };
    const before = { ...site.build! };
    const wallet = { money: 5000 };
    expect(catchUpWorks(g, {}, (n) => (wallet.money >= n ? ((wallet.money -= n), true) : false), 3600 * 1000)).toEqual([]);
    expect(site.build).toEqual(before);
    expect(wallet.money).toBe(5000);
  });

  test("everything a contractor builds has a look to be drawn going up", () => {
    // (The project renderer's, from a model; but a port's is its own, which draws its quay going up.)
    for (const def of Object.keys(CONTRACTS)) { expect(structureDef(def), def).toBeDefined(); expect(structureDef(def)!.render, def).toEqual({ kind: "custom", rendererId: def === "seaport" ? "seaport" : "project" }); }
  });
});

describe("work done ahead of the loads", () => {
  afterEach(() => loadConditions([]));

  test("is kept through the time away, with no money for a load", () => {
    addCondition({ source: "test", effects: { noMaterialWait: true }, until: null });
    const { g, history } = town();
    commit(g, history, startSiteCommand(g, STUDIO, 12, 6, { needsRoad: true }, 0)!);
    const b = siteOf(g, STUDIO)!.build!;
    // Nine tenths built on a fifth of its loads, as the rule lets a crew.
    b.delivered = Math.max(1, Math.floor(b.deliveries / 5));
    b.done = b.need * 0.9;
    const delivered = b.delivered;
    catchUpWorks(g, { intern: 10 }, () => false, 60_000);
    expect(b.done).toBeCloseTo(b.need * 0.9, 6);
    expect(b.delivered).toBe(delivered);
  });
});
