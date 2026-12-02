/**
 * WHAT A PAUSE MUST HOLD that runs by the wall clock: the calendar stopped
 * while it stands; and, once it runs again, every deadline moved on by the time
 * it stood still — an event's warning and its end, a training run, a takeover's
 * minute, an acquirer's premium. Installed once. @see usePauseStore
 */
import { useCalendarStore } from "../state/calendar.store";
import { onPause, onResume } from "../state/pause.store";
import { useTrainingStore } from "../state/training.store";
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
    if (stopped) c.setRunning(false, now);
  });
  onResume((ms, now) => {
    if (stopped) useCalendarStore.getState().setRunning(true, now);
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
  }
  const t = useTrainingStore.getState().current;
  if (t) useTrainingStore.setState({ current: { ...t, endsAt: t.endsAt + ms } });
  for (const p of getAiRunner().pending) p.until += ms;
  shiftOfferPremium(ms);
}
