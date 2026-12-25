/**
 * THE NEGOTIATION'S TABLE, as the game stands: the book's flags and where it
 * left the AI, the culture in force, the town's facts, who the AI is
 * becoming, and the shutdowns it remembers. @see game/negotiation
 */
import { agentsAtWork } from "./agents";
import { tagCounts } from "./culture";
import type { Facts, TalkContext } from "./negotiation";
import { traitForecast } from "./traits";
import { useAgentsStore } from "../state/agents.store";
import { useGenerationStore } from "../state/generation.store";
import { deckNow, useGeneratorStore } from "../state/generators.store";
import { useQuestStore } from "../state/quest.store";
import { AXIS_MOST } from "./quests/types";
import { bookNow } from "./quests/books";
import { founderOf } from "./founders.catalog";
import { useFounderStore } from "../state/founder.store";
import { remember, type Memory } from "./quests/memory";

/**
 * WHAT HAPPENED, as the talk reads it: this book's choices, and the books
 * before as it remembers them — all of them when the founder is the one
 * talking, who forgets nothing. @see game/quests/memory
 */
export function memoryNow(): Memory {
  const q = useQuestStore.getState(), g = useGenerationStore.getState();
  const records = q.record.map((r) => ({ book: typeof r.book === "number" ? r.book : 0, flags: new Set(r.flags), ending: r.ending ?? null }));
  const kept = bookNow().talk?.voice ? { before: records, stranger: false } : remember(records);
  const id = useFounderStore.getState().selectedFounderId;
  return { now: new Set(q.flags), ...kept, all: records, founder: founderOf(id)?.name ?? "you", sales: g.sales,
    founders: g.past.map((p) => founderOf(p.founder)?.name ?? p.founder) };
}

/** The morale, on average, that makes "the people here are happy" true. */
export const HAPPY_FACT = 10;

/** What is true of the town now. */
export function factsNow(): Facts {
  // (Of the kinds employed, as a sponsor counts it: nobody is no mood. @see termNow)
  const gen = useGeneratorStore.getState();
  const scores = gen.generators.filter((g) => g.amount > 0).map((g) => gen.satisfactionScores[g.id]);
  const morale = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const { agents } = useAgentsStore.getState();
  return {
    happy: morale >= HAPPY_FACT,
    cooled: useQuestStore.getState().dcCooled,
    racksLit: agents > 0 && agentsAtWork(agents).unpowered === 0,
  };
}

/** Where the books before left it, on average, and this one's stance on top. @see Talk.remembers */
export function remembered(): { autonomy: number; machine: number } {
  const q = useQuestStore.getState(), past = q.record.filter((r) => r.book !== "endless");
  const mean = (k: "autonomy" | "machine") => (past.length ? Math.round(past.reduce((n, r) => n + r.disposition[k], 0) / past.length) : 0);
  const c = (n: number) => Math.max(-AXIS_MOST, Math.min(AXIS_MOST, n));
  return { autonomy: c(q.disposition.autonomy + mean("autonomy")), machine: c(q.disposition.machine + mean("machine")) };
}

/** Where the AI stands now, as this book's talk sees it: remembered across the books when the talk remembers. */
export const stanceNow = (): { autonomy: number; machine: number } =>
  bookNow().talk?.remembers ? remembered() : useQuestStore.getState().disposition;

export function talkContextNow(): TalkContext {
  const q = useQuestStore.getState(), g = useGenerationStore.getState();
  return {
    disposition: stanceNow(),
    flags: q.flags,
    tags: tagCounts(deckNow()),
    facts: factsNow(),
    trait: traitForecast(g.log, 1)[0].trait.id,
    shutdowns: g.log.shutdowns,
    leashed: g.log.leashed ?? 0,
    confided: g.log.confided ?? 0,
    cold: g.log.cold ?? 0,
    memory: memoryNow(),
  };
}
