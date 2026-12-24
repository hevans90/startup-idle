/**
 * WHAT A PAUSE MUST HOLD that runs by the wall clock: the calendar stopped
 * while it stands; and, once it runs again, every deadline moved on by the time
 * it stood still — an event's warning and its end, a training run, a takeover's
 * minute, an acquirer's premium. Installed once. @see usePauseStore
 */
import { useAgentsStore } from "../state/agents.store";
import { useCalendarStore } from "../state/calendar.store";
import { useGeneratorStore } from "../state/generators.store";
import { useLinkedOutStore } from "../state/linkedout.store";
import { onPause, onResume } from "../state/pause.store";
import { useSessionStore } from "../state/session.store";
import { useWorldStore } from "../state/world.store";
import { getAiRunner } from "../world/ai/ai-runner";
import { shiftOfferPremium } from "./acquisition";

let installed = false;

export function installPauseClocks(): void {
  if (installed) return;
  installed = true;
  // The calendar, stopped — unless it was held already (a season asked for in the address). @see useCalendarStore
  let stopped = false;
  onPause((now) => {
    const c = useCalendarStore.getState();
    stopped = c.at !== null;
    // (Marked as the pause's doing, and saved so: a page closed now must not load with Seasons off. @see CalendarState.paused)
    // (And where its clock stood, for time away worked out while it is held. @see catchUp)
    if (stopped) { const at = c.at!; c.setRunning(false, now); useCalendarStore.setState({ paused: true, pausedFrom: { at, wall: now } }); }
  });
  onResume((ms, now) => {
    // (Unless Seasons was switched off meanwhile, in Settings: the player's off is not undone.)
    if (stopped && useCalendarStore.getState().paused) useCalendarStore.getState().setRunning(true, now);
    stopped = false;
    shiftClocks(ms);
  });
}

/** Every wall-clock deadline moved on by `ms`. */
export function shiftClocks(ms: number): void {
  if (ms <= 0) return;
  for (const e of useWorldStore.getState().events) {
    if (e.strikesAt !== null) e.strikesAt += ms;
    if (e.endsAt !== undefined) e.endsAt += ms;
    if (e.runsTo !== undefined) e.runsTo += ms;
  }
  for (const p of getAiRunner().pending) p.until += ms;
  shiftOfferPremium(ms);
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
