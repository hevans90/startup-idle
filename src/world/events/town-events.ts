/**
 * World v2 — the scene's side of the events: what the town looks like to
 * them. Plain functions and a little live state. @see TownView
 */
import { housedBy, residentsIn } from "../../game/housing";
import type { Grid } from "../grid";
import type { MoodParts } from "../agents/mood";
import type { GameEvent } from "./events";

/** The town's mood: every house's, weighted by who lives there. Nought with nobody home. */
export function townMood(g: Grid, moods: ReadonlyMap<number, MoodParts>): number {
  let sum = 0, n = 0;
  for (const s of g.structures.values()) {
    if (!housedBy(s.def)) continue;
    const r = residentsIn(s), m = moods.get(s.id);
    if (!r || !m) continue;
    sum += m.total * r;
    n += r;
  }
  return n ? sum / n : 0;
}

/** THE CONVOY'S TAKE: a call made while it was in, and what it paid, counted on the event itself, and so kept with it. */
export function tallyCall(convoy: Pick<GameEvent, "calls" | "earned">, fee: number): void {
  convoy.calls = (convoy.calls ?? 0) + 1;
  convoy.earned = (convoy.earned ?? 0) + fee;
}
