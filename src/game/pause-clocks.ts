/**
 * WHAT A PAUSE MUST HOLD that runs by the wall clock: the calendar stopped
 * while it stands; and, once it runs again, every deadline moved on by the time
 * it stood still — an event's warning and its end, a training run, a takeover's
 * minute, an acquirer's premium. Installed once. @see usePauseStore
 */
import { useAgentsStore } from "../state/agents.store";
import { useCalendarStore } from "../state/calendar.store";
import { AWAY_GAP_MS, useGeneratorStore } from "../state/generators.store";
import { useLinkedOutStore } from "../state/linkedout.store";
import { isPaused, onPause, onResume, playNow } from "../state/pause.store";
import { hiddenFor, noteHidden, pageHidden, takeHidden } from "../state/presence";
import { useSessionStore } from "../state/session.store";
import { useWorldStore } from "../state/world.store";
import { getAiRunner } from "../world/ai/ai-runner";
import { shiftStrikes } from "../world/events/closures";
import { shiftConditions } from "./conditions";
import { MIN_OFFLINE_MS, OPEN_GAP_MS } from "./offline-progress";
import { awayBuilder } from "./world-ready";

let installed = false;

export function installPauseClocks(): void {
  if (installed) return;
  installed = true;
  // The calendar, stopped — unless it was held already (a season asked for in the address). @see useCalendarStore
  onPause((now) => {
    const c = useCalendarStore.getState(), stopped = c.at !== null;
    // (Marked as the pause's doing, and saved so: a page closed now must not load with Seasons off. @see CalendarState.paused)
    // (And where its clock stood, for time away worked out while it is held. @see catchUp)
    if (stopped) { const at = c.at!; c.setRunning(false, now); useCalendarStore.setState({ paused: true, pausedFrom: { at, wall: now } }); }
  });
  onResume((ms, now) => {
    // (Whatever stopped it in the pause, or was to start it: Seasons switched off meanwhile, in Settings, stays off;
    // and a company whose map is not up yet waits for that. @see CalendarState.begin)
    const c = useCalendarStore.getState();
    if (c.paused && !c.waiting) c.setRunning(true, now);
    movedTo = now;
    shiftClocks(ms);
  });
  // THE TAB HIDDEN, and seen again: by the game's own clock, so a pause in it is not counted twice. @see seenAgain
  if (typeof window === "undefined") return;
  if (pageHidden()) noteHidden();
  document.addEventListener("visibilitychange", () => {
    if (pageHidden()) { noteHidden(); return; }
    const h = takeHidden(), now = Date.now();
    if (h) seenAgain(h.at, playNow(now) - h.play, now, { at: h.workAt, ms: playNow(now) - h.workPlay });
  });
}

/** Up to when the map's clocks have been moved on for time it stood still. @see wakeMapClocks */
let movedTo = -Infinity;

/** The events' clocks moved on by `ms`: the warning, and the end. */
function shiftEvents(ms: number): void {
  for (const e of useWorldStore.getState().events) {
    if (e.strikesAt !== null) e.strikesAt += ms;
    if (e.endsAt !== undefined) e.endsAt += ms;
    if (e.runsTo !== undefined) e.runsTo += ms;
  }
}

/** What runs by the wall clock but only with the map in view moved on by `ms`: an event's warning and its end, a takeover's minute. */
function shiftMapClocks(ms: number): void {
  shiftEvents(ms);
  for (const p of getAiRunner().pending) p.until += ms;
}

/**
 * THE MAP PUT AWAY for the Ascension, its events stand as they are till it is back: their clocks moved on by the time
 * it was down, less what a pause, a hidden tab or a sleep has moved them by already. SETTLED as they are saved, too,
 * so a page loaded again under it finds them with the time they had. (A takeover's minute is put back by its runner,
 * with what it had left. @see restorePending) @see useMapDown, keepTown
 */
let settledAt: number | null = null;
/** How far the map's clocks have been moved on for a tab hidden or a machine asleep, in all, ms. (A pause is off `playNow` already.) */
let movedMs = 0;
export function mapPutAway(now: number = Date.now()): void { settledAt ??= playNow(now) - movedMs; }
export function settleMapAway(now: number = Date.now()): void {
  // (Hidden, it waits: that time is counted when the tab is seen. @see seenAgain)
  if (settledAt === null || pageHidden()) return;
  const at = playNow(now) - movedMs;
  // (Behind it, a sleep was settled before it was counted: what comes next makes it up.)
  if (at <= settledAt) return;
  shiftEvents(at - settledAt);
  settledAt = at;
}
/**
 * HOW FAR THE EVENTS' CLOCKS ARE BEHIND, ms: the time a tab has been hidden, or the map put away, that they are still to
 * be moved on by. One and the same time, if both. What is saved now is as it stood that long ago. @see keepTown
 */
export const mapClocksBehind = (now: number = Date.now()): number =>
  settledAt === null ? hiddenFor(now) : Math.max(0, playNow(now) - movedMs - settledAt);
export function mapPutBack(now: number = Date.now()): void { settleMapAway(now); settledAt = null; }

/**
 * THE MACHINE WOKEN with the tab in view, no pause and no hiding having said so: the gap since the last tick moved on
 * past the map's clocks, as it is paid as time away. Asked before a tick and before the map's frame, whichever is first
 * after the wake, and done once. (Hidden, it waits: that time is counted when the tab is seen.) @see creditOpenGap, seenAgain
 */
export function wakeMapClocks(now: number = Date.now()): void {
  if (isPaused() || pageHidden()) return;
  const gap = now - Math.max(movedTo, useGeneratorStore.getState().globalLastTick);
  if (gap < -CLOCK_SLACK) { clockPutBack(-gap, now); return; }
  if (gap < AWAY_GAP_MS) return;
  movedTo = now;
  movedMs += gap;
  shiftMapClocks(gap);
}

/**
 * THE TAB SEEN AGAIN, after `ms` of the game's own time hidden: its map stood still while the company earned, so no
 * event has struck behind the player's back — each has the time left it had — and what was being built is built now,
 * out of what was earned. (The last of it, if the browser had put the page to sleep, is left to the catch-up that
 * pays for that; and `work` is what is still to be built in, less than the whole once a sleep in it has been credited.)
 * Under `MIN_OFFLINE_MS` the clocks move and nothing else. @see creditOpenGap, awayWorks
 */
export function seenAgain(hidAt: number, ms: number, now: number = Date.now(), work = { at: hidAt, ms }): void {
  if (ms <= 0) return;
  movedTo = now;
  movedMs += ms;
  shiftMapClocks(ms);
  const ticked = useGeneratorStore.getState().globalLastTick;
  const until = now - ticked >= OPEN_GAP_MS ? ticked : now;
  const seconds = Math.min(work.ms, until - work.at) / 1000;
  if (seconds * 1000 < MIN_OFFLINE_MS) return;
  const works = awayBuilder(work.at);
  works?.step(until, seconds);
  works?.done();
}

/** The least the computer's clock is put back by, ms, that is not a tick's own unevenness. */
const CLOCK_SLACK = 1000;
/**
 * THE COMPUTER'S CLOCK PUT BACK by `ms`, corrected or set by hand: every deadline and the calendar go back with it, or
 * nothing would be earned, struck or grown till it had caught up.
 */
function clockPutBack(ms: number, now: number): void {
  movedTo = now;
  useGeneratorStore.setState({ globalLastTick: now });
  const c = useCalendarStore.getState();
  if (c.at !== null) c.setYear(c.real(now + ms), now);
  moveClocks(-ms);
}

/** Every wall-clock deadline moved on by `ms`. */
export function shiftClocks(ms: number): void {
  if (ms > 0) moveClocks(ms);
}
function moveClocks(ms: number): void {
  shiftMapClocks(ms);
  // What an event left on the company, a boost or a penalty, and the homes on strike. @see game/conditions, events/closures
  shiftConditions(ms);
  shiftStrikes(ms);
  // LinkedOut's posts and who answered them; the racks' dark time after a shutdown; the deck's surge and Hire Freeze's fall.
  useLinkedOutStore.getState().shiftClocks(ms);
  const { darkUntil } = useAgentsStore.getState();
  if (darkUntil > 0) useAgentsStore.setState({ darkUntil: darkUntil + ms });
  useGeneratorStore.getState().shiftClocks(ms);
  // What a sponsor counts from the founding ("Sell within …"), and the while in which a build can be taken back.
  useSessionStore.setState((s) => ({ pausedMs: (s.pausedMs ?? 0) + ms, pausedSince: null }));
  const { lastBuild } = useWorldStore.getState();
  if (lastBuild) useWorldStore.setState({ lastBuild: { ...lastBuild, at: lastBuild.at + ms } });
}
