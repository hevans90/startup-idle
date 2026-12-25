/**
 * World v2 — projects going up: who is building, what has been delivered, and
 * how far it has got. @see game/projects for what projects there are.
 *
 * A SITE is a structure with a `build` record. Each frame, for each site:
 *
 *  - ITS CREW is set by its priority — a share of the employees who can build
 *    it, as many as the site has room for — and they are AWAY from their desks
 *    from the moment they are called. They walk there from their homes along
 *    the roads, as people, and work only once they arrive: a site far from
 *    where its builders live is a slow site. @see buildersFor
 *  - ITS MATERIALS come a truckload at a time, from the Founder's Garage —
 *    or, before it stands or off its roads, from where a road leaves the
 *    map — and each load is PAID FOR WHEN IT IS SENT. @see depotFor Work can run only as far
 *    as the materials on site allow, so a company that cannot pay for the next
 *    load STALLS — and a crew stood idle for a while walks home, which at least
 *    puts them back at their desks. @see STALL_GRACE
 *  - WORK is the builders on site, a builder-second each a second.
 *  - When the work is done and every load delivered, IT OPENS: the record
 *    comes off, the building stands finished, and the crew walks home.
 *
 * Time away is caught up all at once on load, as if the whole crew had been
 * there throughout. @see catchUpWorks
 */
import { DRONE_SITE_SECONDS } from "../drones/build-drones";
import { contractFor } from "./contracts";
import { housedBy } from "../../game/housing";
import {
  BUILDERS_PER_TILE, buildersFor, notForFounder, projectCost, projectDef, projectForStructure, tierBelow, tiersIn, type ProjectDef, type ProjectId,
} from "../../game/projects";
import type { GeneratorId } from "../../state/generators.store";
import { footprintCells, idx, inBounds, type Build, type Grid, type Structure } from "../grid";
import { yardPlot } from "../landmarks/yard";
import { placeCommand, upgradeCommand, validatePlacement, type PlaceRules } from "../structures/place";
import { structureDef, type StructureDef } from "../structures/def";
import { PatchBuilder, type Command } from "../edit/commands";
import type { Network } from "../roads/network";
import { placesOf, type Place } from "../agents/roads";
import { AI_TRUCK_COLOUR, sendOnJob, setOff, type Mover, type Town } from "../agents/town";
import { yardFor } from "../lines/line-loads";
import { stepPlant } from "../fleet/plant";
import { sitePlantOf } from "../structures/projects/groundworks";
import { GROUND, groundShare } from "../structures/projects/schedule";
import { fleetFree, isYard, lorryLost, queueYardLoad, stepYard, unloadAt, yardQueued } from "../fleet/fleet";
import { notable } from "../../game/machine";
import { cultureNow } from "../../game/culture-now";
import { siteTrucks } from "../../game/site-trucks";
import { convoyIsIn, loadPriceMult, strikeNow } from "../events/convoy";

/** The Garage and what it grows into: the yard materials come from. @see depotFor */
const HQ_LINE = ["garage", "hq", "boardroom", "ipo"];

/** Seconds a crew stands idle for want of materials before it walks home. */
export const STALL_GRACE = 6;
/** Loads a site keeps on hand ahead of its work. */
export const STOCK = 2;
/** Seconds between one builder setting off and the next, per site. */
const DISPATCH_EVERY = 0.35;
/**
 * THE MACHINE'S NOTABLES, on site: lorries a convoy with Autonomous Freight;
 * the size of site Drone Airlift serves, how fast its drones fly, tiles a
 * second, and what a load by air costs more; the work Prefab Printing leaves.
 * @see game/machine
 */
export const CONVOY = 3;
export const AIRLIFT_TILES = 4;
export const AIRLIFT_SPEED = 6;
export const AIRLIFT_PRICE = 1.25;
export const PREFAB_WORK = 0.6;

/** A load in the air, from the Data Centre to a small site. @see AIRLIFT_TILES */
export type Airlift = { site: number; from: { x: number; y: number }; to: { x: number; y: number }; t: number; fly: number };

export type Crew = {
  /** On their way there. */
  walking: number;
  /** On site, working. */
  working: number;
  untilNext: number;
};

export type Works = {
  crews: Map<number, Crew>;
  /** Loads on their way, per site: counted afresh each frame from the trucks out. */
  trucks: Map<number, number>;
  /** Seconds each site has stood waiting for materials it cannot afford. */
  stalled: Map<number, number>;
  /** Employees away building, per kind, as the economy reads them. */
  away: Partial<Record<GeneratorId, number>>;
  /** Projects that opened since the last look, for whoever announces them. */
  opened: ProjectId[];
  /** Bumped on a delivery, a stall, an opening: anything worth saving. */
  rev: number;
  /** This frame's crews, site by site. @see crewPlan */
  plan: CrewPlan;
  /** Loads flying in by drone. @see Airlift */
  airlifts: Airlift[];
  /**
   * WHERE A SITE'S BUILDERS STEP ON AND OFF IT, for whoever draws them: the last few places one stopped at the road
   * as they came — from there they walk to their work — and the last few places one's way home begins, with the
   * seconds they are given to walk to it. Each numbered, so that one is taken once. @see CREW_WALK
   */
  walks?: Map<number, { came: { x: number; y: number; n: number }[]; goes: { x: number; y: number; n: number; T: number }[] }>;
  /** Builders walking off their site to where their way home begins: each the town's once it is there. */
  leavers?: { m: Mover; left: number; site: number }[];
};
/** Tiles a second a builder walks across a site, to their work and from it. */
export const CREW_WALK = 0.7;
let walkN = 1;
const walksOf = (w: Works, site: number) => {
  const all = (w.walks ??= new Map());
  let it = all.get(site);
  if (!it) { it = { came: [], goes: [] }; all.set(site, it); }
  return it;
};

/** How many each site's crew is, and how many of each kind. */
export type CrewPlan = Map<number, { want: number; split: Partial<Record<GeneratorId, number>> }>;

/**
 * THE CREWS, SITE BY SITE, each a share of WHOEVER IS STILL AT A DESK: a
 * second site at Normal takes half of the half the first one left, not half
 * of everyone. Shares of everyone, two sites at Normal took the whole company
 * and left nobody earning the money their next loads needed. Oldest site
 * first; a site whose crew has gone home stalled takes nobody. @see buildersFor
 */
export function crewPlan(
  sites: readonly Structure[], owned: Partial<Record<GeneratorId, number>>, idle: (s: Structure) => boolean,
): CrewPlan {
  const free: Partial<Record<GeneratorId, number>> = { ...owned };
  const plan: CrewPlan = new Map();
  for (const s of [...sites].sort((a, b) => a.id - b.id)) {
    const p = projectForStructure(s.def);
    if (!p || !s.build) continue;
    const want = idle(s) ? 0 : buildersFor(p, s.build.priority, free, s.w * s.h);
    const split = p.founderBuilds ? {} : splitCrew(p, want, free);
    for (const [id, n] of Object.entries(split)) free[id as GeneratorId] = Math.max(0, (free[id as GeneratorId] ?? 0) - (n ?? 0));
    plan.set(s.id, { want, split });
  }
  return plan;
}

export const createWorks = (): Works => ({
  crews: new Map(), trucks: new Map(), stalled: new Map(), away: {}, opened: [], rev: 0, plan: new Map(), airlifts: [],
});

/** Every site still going up. */
export const sitesOf = (g: Grid): Structure[] => [...g.structures.values()].filter((s) => s.build);

/** The projects whose buildings stand finished. */
export function builtProjects(g: Grid): Set<ProjectId> {
  const out = new Set<ProjectId>();
  for (const s of g.structures.values()) {
    // A LANDMARK is every tier it has risen through; going up, all but its own. @see tiersIn
    const tiers = tiersIn(s.def);
    for (const id of s.build ? tiers.slice(0, -1) : tiers) out.add(id);
  }
  return out;
}

/**
 * THE BUILDING A TIER RISES FROM: its landmark's standing building of the
 * tier just under it. Null for a first tier, a wing, or with that tier not
 * standing. @see tierBelow
 */
export function upgradeFrom(g: Grid, p: ProjectDef): Structure | null {
  const below = tierBelow(p.id);
  if (!below) return null;
  for (const s of g.structures.values()) if (!s.build && s.def === below.structure) return s;
  return null;
}

/**
 * The command that starts a tier where its landmark stands: the building
 * becomes the next tier's site, under the same id, residents and all.
 * @see upgradeCommand, startSiteCommand
 */
export function startUpgradeCommand(g: Grid, p: ProjectDef, rules: PlaceRules, now: number, income = 0): Command | null {
  const from = upgradeFrom(g, p), def = structureDef(p.structure);
  const cmd = from && def ? upgradeCommand(g, from.id, rules, def) : null;
  if (!cmd?.structures?.added.length) return null;
  const { def: was, x, y, w, h, facing } = from!;
  cmd.structures.added[0].build = { ...newBuild(p, now, income), from: { def: was, x, y, w, h, ...(facing ? { facing } : {}) } };
  return cmd;
}

/**
 * A LANDMARK'S NEXT TIER CALLED OFF: the building it was rising from stands again, finished, where it stood, under the
 * same id and with whoever is in it; the ground it had not stood on is open. Null for any other site: that one is
 * simply gone. @see startUpgradeCommand, demolishCommand
 */
export function stepDownCommand(g: Grid, id: number): Command | null {
  const s = g.structures.get(id), p = s?.build ? projectForStructure(s.def) : null, below = p && tierBelow(p.id);
  if (!s?.build || !below) return null;
  let was = s.build.from;
  // (A first building, for a founder who never builds the tier under it: there is nothing to go back to. @see notForFounder)
  if (!was && notForFounder(below)) return null;
  if (!was) {
    // (A site from before what it rose from was kept: the tier under it, on whichever part of the plot has a road beside it.)
    const plot = yardPlot(structureDef(below.structure)!.footprint, s.facing), w = Math.min(plot.w, s.w), h = Math.min(plot.h, s.h);
    const at: { x: number; y: number }[] = [];
    for (let y = s.y; y + h <= s.y + s.h; y++) for (let x = s.x; x + w <= s.x + s.w; x++) at.push({ x, y });
    const spot = at.find((c) => footprintCells(c.x - 1, c.y - 1, w + 2, h + 2).some((r) => inBounds(g, r.x, r.y) && g.paved[idx(g, r.x, r.y)] !== 0)) ?? at[0];
    was = { def: below.structure, ...spot, w, h, ...(s.facing ? { facing: s.facing } : {}) };
  }
  const { build: _site, facing: _faces, ...rest } = s, next: Structure = { ...rest, ...was }, b = new PatchBuilder(g);
  for (const c of footprintCells(s.x, s.y, s.w, s.h)) b.set("structureAt", c.x, c.y, -1);
  for (const c of footprintCells(next.x, next.y, next.w, next.h)) b.set("structureAt", c.x, c.y, id);
  b.removeStructure(s);
  b.addStructure(next);
  return b.build(`call off ${s.def}`);
}

/** The site of a project, if it has been started and is not finished. */
export function siteOf(g: Grid, p: ProjectDef): Structure | null {
  // (Looked for among them as they are, not in a list made of them all: a town is thousands, asked of every project.)
  for (const s of g.structures.values()) if (s.build && s.def === p.structure) return s;
  return null;
}
/** The defs going up now, each a site: all of {@link siteOf} in one look over the map. */
export function sitesNow(g: Grid): Set<string> {
  const out = new Set<string>();
  for (const s of g.structures.values()) if (s.build) out.add(s.def);
  return out;
}

/**
 * Whether a project is RULED OUT by its fork: its rival stands, or is being
 * built. @see ProjectDef.rival
 */
export function ruledOut(g: Grid, p: ProjectDef): ProjectDef | null {
  const r = p.rival ? projectDef(p.rival) : null;
  if (!r) return null;
  for (const s of g.structures.values()) if (s.def === r.structure) return r;
  return null;
}

/**
 * THE PROJECT UNDER WAY, if any: ONE AT A TIME, so the company's builders
 * all go to the one site and the next is chosen once it stands. A wonder is a
 * project too. Null with none. @see placeProject
 */
export function projectUnderWay(g: Grid): ProjectDef | null {
  for (const s of g.structures.values()) {
    if (!s.build) continue;
    const p = projectForStructure(s.def);
    if (p) return p;
  }
  return null;
}

/** A fresh build record for a project, priced off the company's income now. @see projectCost */
export const newBuild = (p: ProjectDef, now: number, income = 0): Build => ({
  // Less to do with Prefab Printing: segments printed off-site. @see PREFAB_WORK
  done: 0, need: p.work * (notable("prefab") ? PREFAB_WORK : 1), delivered: 0, deliveries: p.deliveries, cost: projectCost(p, income), priority: 2, updatedAt: now,
});

/**
 * The command that lays out a project's site, or null if it may not go there:
 * placed as its building is, with the build record on it. Nothing is paid
 * here — materials are paid for as they are sent.
 */
export function startSiteCommand(
  g: Grid, p: ProjectDef, x: number, y: number, rules: PlaceRules, now: number, income = 0,
): Command | null {
  const def = structureDef(p.structure);
  const cmd = def && placeCommand(g, def, x, y, rules);
  if (!cmd?.structures?.added.length) return null;
  cmd.structures.added[0].build = newBuild(p, now, income);
  return cmd;
}

/** The share of a site's crew that is each kind of builder, by how many of each the company has. */
function splitCrew(p: ProjectDef, crew: number, owned: Partial<Record<GeneratorId, number>>) {
  const total = p.builders.reduce((n, id) => n + (owned[id] ?? 0), 0);
  const out: Partial<Record<GeneratorId, number>> = {};
  if (!total) return out;
  let left = crew;
  p.builders.forEach((id, k) => {
    const n = k === p.builders.length - 1 ? left : Math.round((crew * (owned[id] ?? 0)) / total);
    out[id] = (out[id] ?? 0) + n;
    left -= n;
  });
  return out;
}

/** The crew a site wants now: none while it has stood idle too long for want of materials. */
function wantedCrew(w: Works, s: Structure, p: ProjectDef, owned: Partial<Record<GeneratorId, number>>) {
  if ((w.stalled.get(s.id) ?? 0) > STALL_GRACE) return 0;
  return w.plan.get(s.id)?.want ?? buildersFor(p, s.build!.priority, owned, s.w * s.h);
}

/** Where a site's builders come from: the doors of their housing, else any door, else the rim. */
function homesFor(places: readonly Place[], g: Grid, p: ProjectDef, net: number): Place[] {
  const inNet = places.filter((pl) => pl.net === net && !pl.building);
  const housing = inNet.filter((pl) => {
    const s = pl.structure !== undefined ? g.structures.get(pl.structure) : undefined;
    const h = s && housedBy(s.def);
    return h && p.builders.includes(h.id);
  });
  if (housing.length) return housing;
  const doors = inNet.filter((pl) => pl.kind === "door");
  return doors.length ? doors : inNet;
}

/** How far through the work the materials on site allow. */
export const materialCap = (b: Build) => (b.need * b.delivered) / b.deliveries;

/**
 * One frame of every site. `spend` pays for a load if the money is there and
 * says whether it was. Returns nothing; what happened is on `w`.
 */
export function stepWorks(
  w: Works, g: Grid, net: Network, town: Town, owned: Partial<Record<GeneratorId, number>>,
  spend: (amount: number) => boolean, dt: number, now: number,
): void {
  const sites = sitesOf(g);
  const places = placesOf(g, net);
  w.away = {};
  w.plan = crewPlan(sites, owned, (s) => (w.stalled.get(s.id) ?? 0) > STALL_GRACE);
  const live = new Set(sites.map((s) => s.id));
  for (const id of w.crews.keys()) if (!live.has(id)) w.crews.delete(id);

  // LOADS ON THE WAY, counted from the trucks on the road and in the air,
  // not kept: one that never got there would hold its site's next load back
  // for good. @see Works.trucks
  // THE YARDS: the company's lorries loaded under their cranes, and off. @see fleet
  stepYard(town, g, dt);
  // BUILDERS WALKED OFF THEIR SITE: at the road, and the town's from there.
  if (w.leavers?.length) {
    for (const l of w.leavers) { l.left -= dt; if (l.left <= 0) { l.m.job = { site: l.site, role: "home" }; town.movers.push(l.m); } }
    w.leavers = w.leavers.filter((l) => l.left > 0);
  }
  if (w.walks) for (const id of w.walks.keys()) if (!live.has(id) && !w.leavers?.some((l) => l.site === id)) w.walks.delete(id);
  // EACH SITE'S MACHINES: from the yard before its ground is broken, and home when its ground is done — the building
  // going up meanwhile. (Before the arrivals below are gone through: those of them that are machines are taken here.)
  const plantAt = new Map<number, ReturnType<typeof stepPlant>>();
  for (const s of sites) {
    const b = s.build!, door = places.find((pl) => pl.structure === s.id);
    if (b.drone) continue;
    // (Nothing a gang carries in on its own van wants a digger: a rack, a wall, a lot.)
    if (!door || (!projectForStructure(s.def) && (!contractFor(s.def) || contractFor(s.def)!.carried))) continue;
    const ground = b.need * groundShare(b.deliveries, s.def), inGround = b.done < ground - 1e-9;
    // (Loaded with its ground done already: there are none on it.)
    if (b.plant === undefined && !inGround) b.plant = false;
    const at = stepPlant(g, { net, town }, b, { id: s.id, role: "site-plant" }, door, sitePlantOf(s), b.done > ground * GROUND.set[1] + 1e-6, dt, false, 2.5 + (s.w + s.h) / 1.8);
    if (at === "work" && !inGround && b.plant) { b.plant.leaving ??= 0; b.plant.t = 0; }
    plantAt.set(s.id, at);
  }
  const onWay = new Map<number, number>();
  for (const m of town.movers) if (m.job?.role === "truck" && !town.arrived.includes(m)) onWay.set(m.job.site, (onWay.get(m.job.site) ?? 0) + 1);
  // (And those being loaded in the yard. @see fleet)
  for (const [site, n] of yardQueued(town, "truck")) onWay.set(site, (onWay.get(site) ?? 0) + n);
  // THE FLEET: a load from the yard is a lorry of the company's, and with none standing free it waits for one.
  let lorries = fleetFree(g, town);
  for (const a of w.airlifts) onWay.set(a.site, (onWay.get(a.site) ?? 0) + 1);
  w.trucks = onWay;

  // WHO HAS ARRIVED, since the last frame: builders, and loads.
  for (const m of town.arrived) {
    const job = m.job;
    if (!job) continue;
    const s = g.structures.get(job.site);
    const crew = w.crews.get(job.site);
    if (job.role === "truck") {
      if (s?.build) { s.build.delivered = Math.min(s.build.deliveries, s.build.delivered + 1); w.rev++; }
      // IT PULLS IN, IS UNLOADED AND GOES HOME: its nose in at the site's edge, stood while it is emptied, backed out
      // and away — to its yard, or, not the fleet's, out of the map. Never taken off the road at the gate. @see fleet unloadAt
      const all = placesOf(g, net), here = s && !m.gone ? all.find((pl) => pl.structure === s.id) : undefined;
      if (here && s) {
        // (In towards the nearest of the site from the road it stands on.)
        const cx = Math.max(s.x, Math.min(s.x + s.w - 1, here.x)), cy = Math.max(s.y, Math.min(s.y + s.h - 1, here.y)), dl = Math.hypot(cx - here.x, cy - here.y) || 1;
        const home = m.fleet ? yardFor(g, all, here) : all.find((pl) => pl.kind === "gateway" && pl.net === here.net) ?? yardFor(g, all, here);
        unloadAt(g, town, m, here, { x: here.x + ((cx - here.x) / dl) * 0.62, y: here.y + ((cy - here.y) / dl) * 0.62 }, home, s.id);
      } else if (m.fleet) lorryLost(g, town, m.id);
    } else if (job.role === "builder" && crew) {
      crew.walking = Math.max(0, crew.walking - 1);
      // (Where they stopped is where they walk onto the site from. A founder's car is not walked across it.)
      if (s?.build && !m.gone && m.kind === "person") { const c = walksOf(w, job.site).came; c.push({ x: m.x, y: m.y, n: walkN++ }); if (c.length > 8) c.shift(); }
      // Arrived to a site that wants fewer now — paused, or lowered — and
      // straight back home again.
      const p = s?.build && projectForStructure(s.def);
      if (s?.build && p && crew.working < wantedCrew(w, s, p, owned)) { crew.working++; putToWork(town, g, s, m); }
      else if (s && p) sendHome(w, town, g, placesOf(g, net), s, p, placesOf(g, net).find((pl) => pl.structure === s.id), false);
    }
  }
  // (THE ROADS' AND LINES' LOADS ARE KEPT for them: the yard counts one it found no way for as come, after they have
  // looked this frame — lost here, the same load was sent for, loaded and put back for ever. One whose job is gone is
  // nobody's, and its lorry simply home.)
  const kept = town.arrived.filter((m) => (m.job?.role === "road-load" && g.roadJobs.some((j) => j.id === m.job!.site)) || (m.job?.role === "line-load" && g.lineJobs.some((j) => j.id === m.job!.site)));
  for (const m of town.arrived) if (m.fleet && (m.job?.role === "road-load" || m.job?.role === "line-load") && !kept.includes(m)) lorryLost(g, town, m.id);
  town.arrived.length = 0;
  town.arrived.push(...kept);

  // LOADS BY AIR, landing. @see Airlift
  for (const a of [...w.airlifts]) {
    a.t += dt;
    if (a.t < a.fly) continue;
    w.airlifts = w.airlifts.filter((x) => x !== a);
    w.trucks.set(a.site, Math.max(0, (w.trucks.get(a.site) ?? 0) - 1));
    const s = g.structures.get(a.site);
    if (s?.build) { s.build.delivered = Math.min(s.build.deliveries, s.build.delivered + 1); w.rev++; }
  }
  const dc = [...g.structures.values()].find((st) => st.def === "datacentre" && !st.build);

  for (const s of sites) {
    // A PROJECT, built by the company's own; or a CONTRACT — an office, a rack, a wall — built by a gang that is
    // the contractor's: there when the site is, and nobody's desk empty for it. @see contracts
    const b = s.build!, p = projectForStructure(s.def), contract = p ? null : contractFor(s.def);
    if (!p && !contract) continue;
    // UNDER A DRONE: nothing till it lands — no crew, no lorries — then up in `DRONE_SITE_SECONDS`. @see build-drones
    if (b.drone) {
      if (b.drone.t < b.drone.fly) continue;
      b.done = Math.min(b.need, b.done + (b.need / DRONE_SITE_SECONDS) * dt);
      b.updatedAt = now;
      if (b.done >= b.need - 1e-6 && b.delivered >= b.deliveries) {
        delete s.build;
        w.crews.delete(s.id); w.trucks.delete(s.id); w.stalled.delete(s.id);
        if (p) w.opened.push(p.id);
        w.rev++;
        town.placesAt = -1;
      } else w.rev++;
      continue;
    }
    const door = places.find((pl) => pl.structure === s.id);
    let crew = w.crews.get(s.id);
    if (!crew) {
      crew = { walking: 0, working: 0, untilNext: 0 };
      w.crews.set(s.id, crew);
      // A SITE ALREADY UNDER WAY when the map was loaded has its crew on it
      // still: they were there when you left. Walking them all back from home
      // made every reload cost a minute of work. Only a new site sends for them.
      if (p && b.done > 0 && door) {
        for (let k = wantedCrew(w, s, p, owned); k > 0; k--) {
          crew.working++;
          putToWork(town, g, s, { ...placeholder, id: town.next, colour: SHIRTS[town.next % SHIRTS.length] } as Mover);
        }
      }
    }

    // MATERIALS: kept a little ahead of the work — the next load sent while
    // fewer than `STOCK` loads are on hand unused — because a truck from the
    // garage or the map's edge takes longer than a crew takes to use a load, and
    // ordering only once half of one was left stood every crew idle for most
    // of every journey. Sent, it is paid; unpaid, the site waits.
    const inFlight = w.trucks.get(s.id) ?? 0;
    const caughtUp = b.done >= materialCap(b) - 1e-6;
    const onHand = (materialCap(b) - b.done) / (b.need / b.deliveries);
    // BY AIR, a small site with Drone Airlift and a Data Centre to fly from:
    // straight over the town, dearer a load. @see AIRLIFT_TILES
    const airlift = notable("airlift") && !!dc && s.w * s.h <= AIRLIFT_TILES;
    const haul = siteTrucks(), perLoad = (b.cost / b.deliveries) * haul.price * loadPriceMult();
    if (onHand < STOCK && inFlight === 0 && b.delivered < b.deliveries && airlift) {
      if (spend(perLoad * AIRLIFT_PRICE)) {
        b.paid = (b.paid ?? 0) + perLoad * AIRLIFT_PRICE;
        const from = { x: dc!.x + dc!.w / 2, y: dc!.y + dc!.h / 2 }, to = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
        w.airlifts.push({ site: s.id, from, to, t: 0, fly: Math.hypot(to.x - from.x, to.y - from.y) / AIRLIFT_SPEED });
        w.trucks.set(s.id, 1);
        w.stalled.delete(s.id);
        w.rev++;
      } else if (caughtUp) {
        if (!w.stalled.has(s.id)) w.rev++;
        w.stalled.set(s.id, (w.stalled.get(s.id) ?? 0) + dt);
      }
    } else if (onHand < STOCK && inFlight === 0 && b.delivered < b.deliveries && strikeNow() === "held") {
      // STRUCK: no loads at all until it is over. @see STRIKE
      if (caughtUp) {
        if (!w.stalled.has(s.id)) w.rev++;
        w.stalled.set(s.id, (w.stalled.get(s.id) ?? 0) + dt);
      }
    } else if (onHand < STOCK && inFlight === 0 && b.delivered < b.deliveries) {
      // THE TRUCKS: one, or as many as the tree adds (Refactoring, Monorepo),
      // and a convoy of three more with Autonomous Freight — each a load paid
      // for as it is sent, as many as the money runs to. @see CONVOY @see siteTrucks
      const freight = notable("freight");
      // WITH A CONVOY IN, off the boats at the port. @see CONVOY_LOADS
      // PAST A STRIKE, from where a road leaves the map. @see STRIKE
      const from = door && ((convoyIsIn() && portDepot(g, places, s, door.net))
        || (strikeNow() === "edge" && pickGateway(places, door.net, door)) || depotFor(g, places, s, door.net, freight));
      let sent = 0, paid = 0;
      // (From the yard, by the fleet: loaded under its crane, then sent. From anywhere else, sent as it was.)
      const byFleet = !!door && isYard(g, from) && !contract?.carried && (from.x !== door.x || from.y !== door.y);
      let waits = false;
      for (let k = Math.min(haul.trucks + (freight ? CONVOY - 1 : 0), b.deliveries - b.delivered); k > 0; k--) {
        if (byFleet && lorries <= 0) { waits = true; break; }
        if (!spend(perLoad)) break;
        b.paid = (b.paid ?? 0) + perLoad;
        paid++;
        // With no garage or road out of the map in its network, a load comes
        // by means unseen — it still has to be paid for.
        // (Nor does what a gang carries with it come by lorry. @see Contract.carried)
        if (byFleet) { queueYardLoad(g, town, from as Place, door!, { site: s.id, role: "truck" }, "pallets"); lorries--; sent++; continue; }
        // (Nor the founder's salvage, in the back of their own car: a lorry for it was slower than they are, and held
        // them behind it on the one road in — the first build of a company stood at nothing till it came. @see ProjectDef.founderBuilds)
        const m = door && from && !contract?.carried && !p?.founderBuilds ? sendOnJob(town, g, "truck", from, door, { site: s.id, role: "truck" }) : null;
        if (m) { if (freight) m.colour = AI_TRUCK_COLOUR; sent++; }
        else b.delivered++;
      }
      if (paid) { w.trucks.set(s.id, sent); w.stalled.delete(s.id); w.rev++; }
      // (Waiting on a lorry is not being short of money: nobody is told, and the gang is not stood down.)
      else if (waits) w.stalled.delete(s.id);
      else if (caughtUp) {
        // STALLED only once the work has run out: short of money for the
        // next load with some of this one left is not yet a stall.
        if (!w.stalled.has(s.id)) w.rev++;
        w.stalled.set(s.id, (w.stalled.get(s.id) ?? 0) + dt);
      }
    }

    // THE CREW: called up to what the priority asks for, sent home past it. (A contractor's gang is simply there,
    // all of it, while there is anything to do — and stood down while the site waits for a load it cannot pay for.)
    const want = !p ? ((w.stalled.get(s.id) ?? 0) > STALL_GRACE ? 0 : contract!.gang) : door ? wantedCrew(w, s, p, owned) : 0;
    crew.untilNext -= dt;
    if (!p) crew.working = want;
    else if (crew.walking + crew.working < want && crew.untilNext <= 0) {
      // THE FOUNDER DRIVES IN, from where the road leaves the map — a walk
      // across it before there is a single employee was a minute of nothing.
      // (By the nearest way in: the far one was most of the map to cross before anything could be done. @see pickGateway)
      const homes = p.founderBuilds ? [] : homesFor(places, g, p, door!.net);
      const home = p.founderBuilds ? pickGateway(places, door!.net, door) : homes[(s.id * 7 + crew.working + crew.walking) % Math.max(1, homes.length)];
      const kind = p.founderBuilds ? "car" : "person";
      if (home && sendOnJob(town, g, kind, home, door!, { site: s.id, role: "builder" })) crew.walking++;
      else crew.working++;    // nowhere to walk from: they are simply there
      crew.untilNext = DISPATCH_EVERY;
    }
    while (p && crew.working > 0 && crew.walking + crew.working > want) {
      crew.working--;
      sendHome(w, town, g, places, s, p, door);
    }

    // WORK, by those on site, as far as the materials go.
    // Crews as fast as the culture deck drives them — and under Ship It
    // Fridays' rule, ahead of the loads, which still have to come. @see CARDS
    const deck = cultureNow();
    // (Till its machines have come, only the setting out: pegs and tape want no digger.)
    const noPlant = plantAt.get(s.id) === "wait" ? Math.max(b.done, b.need * groundShare(b.deliveries, s.def) * GROUND.set[1]) : Infinity;
    b.done = Math.min(deck.noMaterialWait ? b.need : materialCap(b), noPlant, b.done + crew.working * dt * deck.buildSpeed);
    b.updatedAt = now;
    // AWAY FROM THEIR DESKS: everyone the site has called, from the moment it
    // calls them. Paused or lowered, they are back on the books at once —
    // anyone still walking there turns round when they arrive.
    const split = p && want ? (w.plan.get(s.id)?.split ?? splitCrew(p, want, owned)) : {};
    for (const [id, n] of Object.entries(split)) w.away[id as GeneratorId] = (w.away[id as GeneratorId] ?? 0) + (n ?? 0);

    // OPENING.
    if (b.done >= b.need - 1e-6 && b.delivered >= b.deliveries) {
      delete s.build;
      if (p) for (let k = crew.working; k > 0; k--) sendHome(w, town, g, places, s, p, door);
      w.crews.delete(s.id);
      w.trucks.delete(s.id);
      w.stalled.delete(s.id);
      if (p) w.opened.push(p.id);
      w.rev++;
      // Its door is a door now, not a site's: the town looks again.
      town.placesAt = -1;
    }
  }
}

/** A road out of the map on a network, for a load to come in by: the nearest to where it is going, of several. */
function pickGateway(places: readonly Place[], net: number, to?: { x: number; y: number }): Place | null {
  let best: Place | null = null, bestD = Infinity;
  for (const pl of places) {
    if (pl.kind !== "gateway" || pl.net !== net) continue;
    const d = to ? Math.abs(pl.x - to.x) + Math.abs(pl.y - to.y) : 0;
    if (d < bestD) { best = pl; bestD = d; }
  }
  return best;
}

/**
 * WHERE A SITE'S LOADS COME FROM: the Founder's Garage, finished and on the
 * site's roads — the company's yard — or, failing that (the garage's own
 * build, or a site its roads do not reach), where a road leaves the map.
 * With Autonomous Freight (`freight`), the Data Centre is a yard too, and
 * the nearer of the two sends. @see CONVOY
 */
export function depotFor(g: Grid, places: readonly Place[], site: Structure, net: number, freight = false): Place | null {
  const yards: { pl: Place; d: number }[] = [];
  for (const st of g.structures.values()) {
    if ((!HQ_LINE.includes(st.def) && !(freight && st.def === "datacentre")) || st.build || st.id === site.id) continue;
    const yard = places.find((pl) => pl.structure === st.id && pl.net === net);
    if (yard) yards.push({ pl: yard, d: Math.abs(st.x - site.x) + Math.abs(st.y - site.y) });
  }
  if (yards.length) return yards.sort((a, b) => a.d - b.d)[0].pl;
  return pickGateway(places, net, site);
}

/** The nearest port standing on a network, for loads come in on a convoy; null with none. */
export function portDepot(g: Grid, places: readonly Place[], site: Structure, net: number): Place | null {
  let best: Place | null = null, bestD = Infinity;
  for (const st of g.structures.values()) {
    if (st.build || !structureDef(st.def)?.port) continue;
    const pl = places.find((p) => p.structure === st.id && p.net === net);
    const d = Math.abs(st.x - site.x) + Math.abs(st.y - site.y);
    if (pl && d < bestD) { best = pl; bestD = d; }
  }
  return best;
}

/** Shirts for a crew found already on site. */
const SHIRTS = [0xd35454, 0x4a7fc1, 0xe6c35c, 0x5aa36b, 0x9b6bc2, 0xe08a3c];

/** The person a builder already on site is drawn as: a passer-by with a job. */
const placeholder: Partial<Mover> = {
  kind: "person", cruise: 0.45, stuck: 0, colour: 0xe08a3c, phase: 0,
};

/** Stand an arrived builder somewhere on the site, at work. */
function putToWork(town: Town, g: Grid, s: Structure, m: Mover): void {
  const k = town.next;
  const x = s.x - 0.35 + ((k * 0.618) % 1) * (s.w - 0.3);
  const y = s.y - 0.35 + ((k * 0.382) % 1) * (s.h - 0.3);
  const z = g.height[idx(g, s.x, s.y)];
  town.movers.push({
    // On foot at work, whatever they came in. A founder drives in.
    ...m, kind: "person", pitch: 0, id: town.next++, path: [{ x: Math.round(x), y: Math.round(y) }], line: [{ x, y }],
    at: new Float32Array(1), s: 0, speed: 0, x, y, z, heading: (k * 2.4) % (Math.PI * 2),
    job: { site: s.id, role: "working" },
  });
}

/** Take one worker off a site and walk them home. */
function sendHome(
  w: Works, town: Town, g: Grid, places: readonly Place[], s: Structure, p: ProjectDef, door: Place | undefined, across = true,
): void {
  const k = town.movers.findIndex((m) => m.job?.role === "working" && m.job.site === s.id);
  if (k >= 0) town.movers.splice(k, 1);
  if (!door) return;
  const homes = homesFor(places, g, p, door.net);
  const home = homes[(town.next * 5) % Math.max(1, homes.length)];
  if (!home) return;
  // (One turned round at the road, never on the site, goes straight back.)
  if (!across) { sendOnJob(town, g, "person", door, home, { site: s.id, role: "home" }); return; }
  // OFF THE SITE ON FOOT FIRST: their way home is found now, and they walk from their work to where it begins —
  // drawn by the site (@see project-renderer) — before they are the town's again.
  const m = setOff(town, g, "person", door, home);
  if (!m) return;
  const T = (Math.hypot(m.x - (s.x + (s.w - 1) / 2), m.y - (s.y + (s.h - 1) / 2)) + (s.w + s.h) / 4) / CREW_WALK;
  (w.leavers ??= []).push({ m, left: T, site: s.id });
  const goes = walksOf(w, s.id).goes;
  goes.push({ x: m.x, y: m.y, n: walkN++, T });
  if (goes.length > 8) goes.shift();
}

/**
 * The time away, caught up: every site worked by its whole crew throughout,
 * a load bought whenever the work reached the materials on hand, until the
 * time ran out, the money did, or it opened. Returns the projects that opened.
 */
export function catchUpWorks(
  g: Grid, owned: Partial<Record<GeneratorId, number>>, spend: (amount: number) => boolean, now: number,
  maxSeconds = 2 * 24 * 3600,
): ProjectId[] {
  const opened: ProjectId[] = [];
  // The crews as they would have been, a share of whoever was free. @see crewPlan
  const plan = crewPlan(sitesOf(g), owned, () => false);
  for (const s of sitesOf(g)) {
    const b = s.build!, p = projectForStructure(s.def), contract = p ? null : contractFor(s.def);
    if (!p && !contract) continue;
    // UNDER A DRONE: no gang's and no lorry's, away as when played — it is the drone's when it lands, its
    // materials paid then. @see stepWorks @see build-drones
    if (b.drone) continue;
    let left = Math.min(maxSeconds, Math.max(0, (now - b.updatedAt) / 1000));
    const crew = (p ? plan.get(s.id)?.want ?? 0 : contract!.gang) * cultureNow().buildSpeed;
    while (left > 0 && crew > 0) {
      // (Never back from work done ahead of the loads, under Ship It Fridays' rule. @see stepWorks)
      const cap = Math.max(materialCap(b), b.done);
      const toCap = (cap - b.done) / crew;
      if (toCap > left) { b.done += crew * left; left = 0; break; }
      b.done = cap;
      left -= Math.max(0, toCap);
      if (b.delivered >= b.deliveries || !spend((b.cost / b.deliveries) * siteTrucks().price * loadPriceMult())) break;
      b.delivered++;
    }
    // And the trucks kept coming: the stock on hand as it would have been, so
    // a crew back on site is not left waiting for a load from the map's edge.
    while (crew > 0 && b.delivered < b.deliveries
      && (materialCap(b) - b.done) / (b.need / b.deliveries) < STOCK && spend((b.cost / b.deliveries) * siteTrucks().price * loadPriceMult())) {
      b.delivered++;
    }
    b.updatedAt = now;
    if (b.done >= b.need - 1e-6 && b.delivered >= b.deliveries) {
      delete s.build;
      if (p) opened.push(p.id);
    }
  }
  return opened;
}

/**
 * The placeable spot for a building nearest the middle of the map — or `near`
 * a point, if given — or null. For a building the company is given, not built.
 */
export function nearestSpot(
  g: Grid, def: StructureDef, rules: PlaceRules, near?: { x: number; y: number },
): { x: number; y: number } | null {
  const cx = near?.x ?? g.w / 2, cy = near?.y ?? g.h / 2;
  let best: { x: number; y: number } | null = null, bestD = Infinity;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d >= bestD || !validatePlacement(g, def, x, y, rules).ok) continue;
      best = { x, y };
      bestD = d;
    }
  }
  return best;
}

export { BUILDERS_PER_TILE };
