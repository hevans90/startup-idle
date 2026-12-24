/**
 * WHETHER ANYBODY IS THERE. A tab hidden is time away, whatever the browser makes of its timers; and a game left open
 * with nobody at it for `IDLE_AFTER_MS` is UNATTENDED: it goes on earning, but nothing is decided for the player —
 * a chapter waits for them with the meter held at it, and no event comes. @see tickGenerators, useQuestStore.step
 */
import { playNow, usePauseStore } from "./pause.store";
import { useSessionStore } from "./session.store";

/** No key, click, touch or move of the pointer for so long, ms: nobody is there. */
export const IDLE_AFTER_MS = 10 * 60 * 1000;

let watching = false;
let last = Date.now();

/** Somebody did something, now. */
export const seenNow = (now: number = Date.now()): void => { last = now; };

const HANDS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"];
const onHand = () => seenNow();

/** Watch for a hand on the game, till what is returned is called. Without it — a simulation, a test — somebody is always there. */
export function installPresence(): () => void {
  if (typeof window === "undefined") return () => {};
  const w = window;
  seenNow();
  watching = true;
  for (const kind of HANDS) w.addEventListener(kind, onHand, { passive: true, capture: true });
  return () => { watching = false; for (const kind of HANDS) w.removeEventListener(kind, onHand, { capture: true }); };
}

/** Whether the tab is hidden. */
export const pageHidden = (): boolean => typeof document !== "undefined" && document.visibilityState === "hidden";

/** Whether the game is left to itself — not while the AI plays it, which answers for the player. */
export const unattended = (now: number = Date.now()): boolean =>
  watching && now - last >= IDLE_AFTER_MS && !useSessionStore.getState().aiMode;

/** Whether nobody can be reading what is up: the tab hidden, or no hand on the game for so long, whoever plays it. */
export const nobodyReads = (now: number = Date.now()): boolean => pageHidden() || (watching && now - last >= IDLE_AFTER_MS);

/**
 * THE GAME HELD WHILE SOMETHING IS READ — Welcome back, a card, a film — and only while somebody is there to read it:
 * let go as the tab is hidden or the game left, so the company earns, and taken up again when they are back. Returns
 * how to let it go for good. @see usePauseStore
 */
export function pauseToRead(who: string): () => void {
  const look = () => {
    // (Woken, it is held again at the next look: the tick between pays for the sleep.)
    if (sleptReading()) return;
    const p = usePauseStore.getState();
    readers.set(who, Date.now());
    if (nobodyReads()) p.release(who);
    // (Back, with time not yet paid for: the tick between pays it, and it is held at the next look.)
    else if (!owing()) p.hold(who);
  };
  readers.set(who, Date.now());
  look();
  const id = setInterval(look, 1000);
  const doc = typeof window === "undefined" ? null : document;
  doc?.addEventListener("visibilitychange", look);
  return () => { clearInterval(id); doc?.removeEventListener("visibilitychange", look); readers.delete(who); usePauseStore.getState().release(who); };
}

/** When the game last ticked, paid or paused; null with none running. */
let ticked: number | null = null;
export const noteTick = (now: number | null = Date.now()): void => { ticked = now; };
/** Time gone by that no tick has paid for yet: a hidden tab's, between its throttled ticks. A hold taken over it would lose it. */
const owing = (now: number = Date.now()): boolean => ticked !== null && now - ticked > 2000;

/** What is being read, and when each was last looked at. */
const readers = new Map<string, number>();
/** Not looked at for so long, ms: the machine was asleep. More than the minute a browser leaves between a hidden tab's looks. */
const SLEPT_MS = 5 * 60 * 1000;
/** THE MACHINE ASLEEP over something being read: that pause was over as it slept, and the sleep is time away like any other. Asked before a tick, paused or not; whether it was. @see creditOpenGap */
export function sleptReading(now: number = Date.now()): boolean {
  let slept = false;
  for (const [who, seen] of readers) if (now - seen >= SLEPT_MS) { slept = true; readers.set(who, now); usePauseStore.getState().release(who, seen); }
  return slept;
}

/**
 * THE TAB'S TIME HIDDEN: since when, by the wall clock and by the game's own; and since when nothing has been built in
 * it, which is later once a sleep in the middle of it has been credited, building and all. @see seenAgain, creditOpenGap
 */
type Hidden = { at: number; play: number; workAt: number; workPlay: number };
let hid: Hidden | null = null;
export const noteHidden = (now: number = Date.now()): void => { hid ??= { at: now, play: playNow(now), workAt: now, workPlay: playNow(now) }; };
/** How long it has been hidden, by the game's own clock, ms; nought in view. */
export const hiddenFor = (now: number = Date.now()): number => (hid ? Math.max(0, playNow(now) - hid.play) : 0);
/** Seen again: the time it was hidden, which is over. Null if it was not. */
export function takeHidden(): Hidden | null { const h = hid; hid = null; return h; }
/** All of it up to now has been built in. */
export const hiddenWorked = (now: number = Date.now()): void => { if (hid) hid = { ...hid, workAt: now, workPlay: playNow(now) }; };
