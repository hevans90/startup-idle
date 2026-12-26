import { create } from "zustand";
import { persist } from "zustand/middleware";

import { YEAR_SECONDS } from "../world/calendar";
import { isPaused } from "./pause.store";

/**
 * THE CALENDAR: how many years have gone by on the map, as a float. Kept as where it stood (`t0`) and when, by the
 * wall clock (`at`), so it runs without being written every frame; `at` null while Seasons is off, the year held
 * where it was. Time away is credited as the economy's is, up to its cap. @see world/calendar, catchUp
 */
type CalendarState = {
  t0: number;
  at: number | null;
  /** The year, now: the one looked at while the editor's slider holds one. @see held */
  now: (wall?: number) => number;
  /** The year by the calendar itself, whatever is looked at: what grows and what is cut go by this. */
  real: (wall?: number) => number;
  /** THE EDITOR'S SLIDERS: a year and an hour of the day looked at, not run, not saved; null for the clock's. @see TimeSlider */
  held: number | null;
  hour: number | null;
  look: (held: number | null, hour: number | null) => void;
  /** Seasons on or off: off holds the year where it is. */
  setRunning: (on: boolean, wall?: number) => void;
  /**
   * STOPPED FOR A PAUSE, not by the player: saved with it, so a page closed while paused does not come back with
   * Seasons off — a load is never paused, and the calendar runs again from it. @see installPauseClocks
   */
  paused: boolean;
  /** Where the clock stood as a pause stopped it (`at`), and when (`wall`): not saved. @see catchUp */
  pausedFrom: { at: number; wall: number } | null;
  /**
   * TIME AWAY: the calendar as it stood when the player was last seen, moved on by the time credited for being
   * away (the economy's, capped), and running from now — not by the whole of a long absence.
   */
  catchUp: (lastSeen: number, creditedMs: number, wall?: number) => void;
  /** Set the year outright: a fixture, a screenshot. */
  setYear: (t: number, wall?: number) => void;
  /** A NEW GAME: the first year, from its start, and running — unless a year is asked for in the address. */
  reset: (wall?: number) => void;
  /**
   * A NEW COMPANY: the first of spring again, as the first one had, and held there while it is founded and its map
   * loads — Seasons off stays off, on its new first day. @see begin
   */
  newCompany: () => void;
  /** Held for a company whose map has not been seen yet; not saved: a load begins it. */
  waiting: boolean;
  /** Its map is up: the year starts, if it was held for that. */
  begin: (wall?: number) => void;
};

/** Whether Seasons is on: the player's setting, which a pause's stop of the clock leaves as it was. @see CalendarState.paused */
export const seasonsOn = (s: Pick<CalendarState, "at" | "paused">): boolean => s.at !== null || s.paused;

/** `?year=0.6` holds the calendar there, for a look at a season. */
const ASKED = typeof location !== "undefined" ? new URLSearchParams(location.search).get("year") : null;

export const useCalendarStore = create<CalendarState>()(
  persist(
    (set, get) => ({
      t0: 0,
      at: Date.now(),
      held: null,
      hour: null,
      look: (held, hour) => set({ held, hour }),
      now: (wall = Date.now()) => get().held ?? get().real(wall),
      real: (wall = Date.now()) => {
        const { t0, at } = get();
        return at === null ? t0 : t0 + Math.max(0, wall - at) / (YEAR_SECONDS * 1000);
      },
      setRunning: (on, wall = Date.now()) => {
        const t = get().real(wall);
        // (Switched on in a pause: it starts as the pause ends, like everything else. @see installPauseClocks)
        if (on && isPaused()) { set({ t0: t, at: null, paused: true, pausedFrom: null, waiting: false }); return; }
        set({ t0: t, at: on ? wall : null, paused: false, pausedFrom: null, waiting: false });
      },
      waiting: false,
      newCompany: () => {
        if (ASKED !== null && Number.isFinite(+ASKED)) return;
        // (Kept as a pause's stop is, so that the setting reads as it was and a page closed now does not load with Seasons off.)
        const on = seasonsOn(get());
        set({ t0: 0, at: null, paused: on, pausedFrom: null, waiting: on });
      },
      begin: (wall = Date.now()) => { if (get().waiting) get().setRunning(true, wall); },
      paused: false,
      pausedFrom: null,
      catchUp: (lastSeen, creditedMs, wall = Date.now()) => {
        const { t0, at, paused, pausedFrom } = get();
        // STOPPED FOR A PAUSE, not switched off (a tip up before the time away is worked out): credited all the
        // same, and still stopped. What the pause counted of the absence, by the wall clock, is taken back for it.
        if (at === null && paused) {
          const counted = pausedFrom ? Math.max(0, pausedFrom.wall - pausedFrom.at) : 0;
          const ran = pausedFrom ? Math.max(0, Math.min(lastSeen, pausedFrom.wall) - pausedFrom.at) : 0;
          set({ t0: t0 + (ran + Math.max(0, creditedMs) - counted) / (YEAR_SECONDS * 1000), pausedFrom: null });
          return;
        }
        if (at === null) return;
        set({ t0: t0 + (Math.max(0, lastSeen - at) + Math.max(0, creditedMs)) / (YEAR_SECONDS * 1000), at: wall });
      },
      setYear: (t, wall = Date.now()) => set((s) => ({ t0: t, at: s.at === null ? null : wall })),
      reset: (wall = Date.now()) => set(ASKED !== null && Number.isFinite(+ASKED) ? { t0: +ASKED, at: null, paused: false, pausedFrom: null, waiting: false } : { t0: 0, at: wall, paused: false, pausedFrom: null, waiting: false }),
    }),
    {
      name: "calendar",
      partialize: (s) => ({ t0: s.t0, at: s.at, paused: s.paused }),
      // (Stopped for a pause when the page went: running again from the load, the year where it stood.)
      // (Asked for in the address: held there, whatever was saved.)
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<CalendarState, "t0" | "at" | "paused">>;
        return {
          ...current, ...p, paused: false,
          ...(p.paused && p.at === null ? { at: Date.now() } : {}),
          ...(ASKED !== null && Number.isFinite(+ASKED) ? { t0: +ASKED, at: null } : {}),
        };
      },
    },
  ),
);
