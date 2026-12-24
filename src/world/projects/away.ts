/**
 * World v2 — WHAT IS BUILT WHILE NOBODY LOOKS, the page shut or its tab hidden: every site, road and line on the map,
 * worked on through the time away a stretch at a time, beside the income of the same stretch — so each load is bought
 * with what the company had by then, the night's money as well as what was in the bank at the door. Told to the
 * economy by the map. @see computeOfflineProgress, catchUpWorks
 */
import type { AwayBuilder, BuiltAway } from "../../game/world-ready";
import { projectForStructure } from "../../game/projects";
import { getTown, getWorks, useWorldStore } from "../../state/world.store";
import { restoreTown } from "../events/keep";
import { lorryLost } from "../fleet/fleet";
import type { Grid } from "../grid";
import { landOpened } from "../landmarks/late-land";
import { announceOpened, ownedNow, payForLoad } from "./economy";
import { catchUpWorks, sitesOf } from "./works";

/** The most of one absence that is built in, seconds: as much as is paid. @see OFFLINE_CAP_MS */
const MOST = 2 * 24 * 3600;

/** The works brought up to `until`, by no more than `seconds` of work. */
export function buildUntil(until: number, seconds = MOST): void {
  const st = useWorldStore.getState(), g = st.grid;
  const sites = sitesOf(g);
  const opened = catchUpWorks(g, ownedNow(), payForLoad, until, seconds);
  const finished = new Set(sites.filter((s) => !s.build).map((s) => s.id));
  if (finished.size) crewsOff(finished);
  if (opened.length) {
    landOpened(g, st.palette, opened, st.raiseLevee);
    announceOpened(opened);
  }
  // And the roads and the lines being built. @see roads/jobs, lines/jobs
  st.catchUpRoadWorks(until, seconds);
  st.catchUpLineWorks(until, seconds);
  // (Told as soon as one is up: its beds, its desks and what it gives are the next stretch's. @see held)
  if (finished.size) useWorldStore.setState({ projectRev: useWorldStore.getState().projectRev + 1 });
}

/** WITH THE MAP STILL UP: whoever was drawn at work on a site now finished is gone from it. (A map just loaded has nobody on it.) */
function crewsOff(sites: ReadonlySet<number>): void {
  const town = getTown();
  town.movers = town.movers.filter((m) => !(m.job?.role === "working" && sites.has(m.job.site)));
  // (And its door is a door now: the town looks again.)
  town.placesAt = -1;
}

/** WITH THE MAP STILL UP: the loads on their way as it was left have come, so that none is bought again. */
function landLoads(g: Grid): void {
  const town = getTown(), works = getWorks();
  const land = (site: number) => {
    const b = g.structures.get(site)?.build;
    if (b) b.delivered = Math.min(b.deliveries, b.delivered + 1);
  };
  const lorries = town.movers.filter((m) => m.job?.role === "truck" && g.structures.get(m.job.site)?.build);
  if (lorries.length) {
    town.movers = town.movers.filter((m) => !lorries.includes(m));
    for (const m of lorries) { land(m.job!.site); if (m.fleet) lorryLost(g, town, m.id); }
  }
  for (const a of works.airlifts) land(a.site);
  works.airlifts = [];
}

/** The builder for one absence, begun at `since`. @see setAwayBuilder */
export function awayWorks(since: number): AwayBuilder {
  const g = useWorldStore.getState().grid;
  landLoads(g);
  // (From when it was left: a map still up may have stamped them again as it woke.)
  for (const s of sitesOf(g)) s.build!.updatedAt = Math.min(s.build!.updatedAt, since);
  for (const j of [...g.roadJobs, ...g.lineJobs, ...g.razeJobs]) j.at = Math.min(j.at, since);
  const names = new Map(sitesOf(g).map((s) => [s.id, projectForStructure(s.def)?.name ?? null]));
  return {
    step: buildUntil,
    done: (): BuiltAway => {
      const out: BuiltAway = { opened: [], under: [], others: 0 };
      for (const [id, name] of names) {
        const s = g.structures.get(id);
        if (!s) continue;
        if (!s.build) { if (name) out.opened.push(name); else out.others++; }
        else if (name) out.under.push({ name, delivered: s.build.delivered, deliveries: s.build.deliveries });
      }
      // (Kept: the money the loads took is saved already.)
      if (names.size) useWorldStore.setState({ projectRev: useWorldStore.getState().projectRev + 1 });
      // The time is paid: what was happening to the town goes on from where it was. @see restoreTown
      restoreTown();
      return out;
    },
  };
}
