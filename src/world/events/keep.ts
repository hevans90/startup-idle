/**
 * World v2 — THE TOWN'S TROUBLES, KEPT WITH THE COMPANY: the event under way and how it was answered, what is damaged
 * or shut, the homes on strike. A reload is no cure for a flood, and what was paid for an answer is not lost by one.
 *
 * AN EVENT'S CLOCKS are kept as the time they had left, so one waits for the player, as the rest of the map does while
 * the page is shut. The repair crew goes on with its round meanwhile, and a strike runs out by the day it was given.
 * @see SessionState.town
 */
import { onFixture } from "../../fixture-sandbox";
import { mapClocksBehind } from "../../game/pause-clocks";
import { heldNow } from "../../state/pause.store";
import { useSessionStore } from "../../state/session.store";
import { useWorldStore } from "../../state/world.store";
import type { Grid } from "../grid";
import { restoreStrikes, savedStrikes, type SavedStrike } from "./closures";
import { restoreDamage, savedDamage, stepRepairs, type SavedDamage } from "./damage";
import type { GameEvent } from "./events";
import { restoreFloodBase, savedFloodBase, type SavedFloodBase } from "./flood";
import { restoreWildfire, savedWildfire, type SavedWildfire } from "../vegetation/wildfire";

export type SavedTown = {
  /** Whose: the company's founding. Another company's is not this one's. */
  of: number;
  /** When it was kept: what the events' clocks are read against. */
  at: number;
  events: GameEvent[];
  damaged: SavedDamage[];
  strikes: SavedStrike[];
  /** A flood on: the water as it stood before it. @see keepFloodBase */
  flood?: SavedFloodBase | null;
  /** A wildfire on: where it burns. @see keepWildfire */
  wildfire?: SavedWildfire | null;
};

/** The map it has been put back on: once a map, and nothing is kept of a map before that. */
let on: Grid | null = null;
/** Events that had struck already when they were put back. @see hadStruck */
let struck = new Set<number>();
/** Whether what is kept is empty already, so that a quiet town writes nothing. */
let empty = false;

/** Whether an event had struck before the page was loaded: what it does once, it has done. */
export const hadStruck = (id: number): boolean => struck.has(id);

/** Keep it as it stands: at the time its events' clocks are true for, which in a hidden tab is when it was hidden. @see mapClocksBehind */
export function keepTown(now: number = heldNow()): void {
  const st = useWorldStore.getState(), g = st.grid;
  if (!st.playing || on !== g) return;
  const events = st.events.filter((e) => e.phase !== "over"), damaged = savedDamage(g), strikes = savedStrikes(now), flood = savedFloodBase(g), wildfire = events.some((e) => e.kind === "wildfire") ? savedWildfire(g) : null;
  const none = !events.length && !damaged.length && !strikes.length && !flood;
  if (none && empty) return;
  empty = none;
  useSessionStore.setState({ town: none ? null : { of: useSessionStore.getState().incorporatedAt, at: now - mapClocksBehind(now), events, damaged, strikes, ...(flood ? { flood } : {}), ...(wildfire ? { wildfire } : {}) } });
}

/** An event with its clocks moved on by `ms`. */
const later = (e: GameEvent, ms: number): GameEvent => ({
  ...e,
  strikesAt: e.strikesAt === null || e.strikesAt === undefined ? null : e.strikesAt + ms,
  ...(e.endsAt !== undefined ? { endsAt: e.endsAt + ms } : {}),
  ...(e.runsTo !== undefined ? { runsTo: e.runsTo + ms } : {}),
});

/** Put back on the map just loaded, once; time away is credited first, or an event's hour would cost a night's work. @see foundPlayedProjects, awayWorks */
export function restoreTown(now: number = heldNow()): void {
  const g = useWorldStore.getState().grid;
  if (on === g) return;
  on = g;
  struck = new Set();
  empty = false;
  if (onFixture()) return;
  const kept = useSessionStore.getState().town;
  if (!kept || kept.of !== useSessionStore.getState().incorporatedAt) {
    // (A new company's map: an event under way in the last one's town is not this one's.)
    if (useWorldStore.getState().events.length) useWorldStore.getState().setEvents([]);
    return;
  }
  restoreFloodBase(g, kept.flood);
  restoreWildfire(g, kept.wildfire);
  const gone = Math.max(0, now - (Number.isFinite(kept.at) ? kept.at : now));
  const events = (Array.isArray(kept.events) ? kept.events : []).map((e) => later(e, gone));
  for (const e of events) if (e.phase === "active") struck.add(e.id);
  restoreDamage(g, Array.isArray(kept.damaged) ? kept.damaged : []);
  stepRepairs(g, gone / 1000, events.some((e) => e.phase === "active" && (e.kind === "river-flood" || e.kind === "fire" || e.kind === "wildfire")));
  restoreStrikes(g, Array.isArray(kept.strikes) ? kept.strikes : []);
  if (events.length || useWorldStore.getState().events.length) useWorldStore.getState().setEvents(events);
}

/** Kept the moment an event comes, is answered or is over: what was paid is saved at once, and what it was paid for with it. */
useWorldStore.subscribe((s, was) => { if (s.events !== was.events) keepTown(); });
