/**
 * THE RUN, AS IT READS IT WHEN A SEAL GOES: read before the seal is counted broken, so that what it held and who
 * was watching are the run's and not the next one's. @see game/breach-talk, SealAsk
 */
import { horrorOff } from "../home/breaches";
import { TALK_KEY, diffRead } from "../home/seals";
import { assignment, watchNow } from "../state/agents.store";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { useTrainingStore } from "../state/training.store";
import type { BreachRead } from "./breach-talk";
import { founderOf } from "./founders.catalog";
import type { DatasetId } from "./training";

export function breachReadNow(seal: number, how: BreachRead["how"]): BreachRead {
  const a = assignment(), skills = useTrainingStore.getState().skills;
  const learned = (Object.entries(skills) as [DatasetId, number][]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
  const id = useFounderStore.getState().selectedFounderId;
  return {
    seal, how, read: diffRead(seal), containment: watchNow(), running: a.running, it: a.it, guard: a.guard,
    skills: learned.reduce((n, [, k]) => n + k, 0), taught: learned[0]?.[0] ?? null,
    shutdowns: useGenerationStore.getState().log.shutdowns,
    founder: founderOf(id)?.name ?? "founder",
  };
}

/**
 * WHAT IT HAS YET TO SAY of the seal broken this run: kept as the seal goes, and said where the run is argued
 * anyway - it cuts into the negotiation. Over once it is answered, or the run is. @see ItCutsIn, runOver
 */
export function oweTalk(read: BreachRead): void {
  try { window.localStorage.setItem(TALK_KEY, JSON.stringify(read)); } catch { /* nothing kept: nothing said */ }
}
export function talkOwed(): BreachRead | null {
  if (horrorOff()) return null;
  try {
    const v = JSON.parse(window.localStorage.getItem(TALK_KEY) ?? "null") as BreachRead | null;
    return v && typeof v === "object" && typeof v.seal === "number" && (v.how === "approved" || v.how === "lost") ? v : null;
  } catch { return null; }
}
export function talkSettled(): void {
  try { window.localStorage.removeItem(TALK_KEY); } catch { /* nothing kept */ }
}
