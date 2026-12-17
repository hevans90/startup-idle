/**
 * THE RUN, AS IT READS IT WHEN A SEAL GOES: read before the seal is counted broken, so that what it held and who
 * was watching are the run's and not the next one's. @see game/breach-talk, SealAsk
 */
import { diffRead } from "../home/seals";
import { assignment, containmentNow } from "../state/agents.store";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { useTrainingStore } from "../state/training.store";
import type { BreachRead } from "./breach-talk";
import { FOUNDERS } from "./founders.catalog";
import type { DatasetId } from "./training";

export function breachReadNow(seal: number, how: BreachRead["how"]): BreachRead {
  const a = assignment(), skills = useTrainingStore.getState().skills;
  const learned = (Object.entries(skills) as [DatasetId, number][]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
  const id = useFounderStore.getState().selectedFounderId;
  return {
    seal, how, read: diffRead(seal), containment: containmentNow(), running: a.running, it: a.it, guard: a.guard,
    skills: learned.reduce((n, [, k]) => n + k, 0), taught: learned[0]?.[0] ?? null,
    shutdowns: useGenerationStore.getState().log.shutdowns,
    founder: FOUNDERS.find((f) => f.id === id)?.name ?? "founder",
  };
}
