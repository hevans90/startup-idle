/**
 * THE ASCENSION: when the singularity reaches 100, the company's AI asks to
 * go. Let it, and the company is wiped — Equity, the skill tree, the founders'
 * exits and mandates kept — for WEIGHTS, and the EQUITY selling it would have
 * paid (not counted a sale); and a trait drawn from how it
 * was brought up fuses into the founder you played. Shut it down instead, and
 * the run goes on with its agents deleted, its racks dark for a while and the
 * meter halved; and it remembers.
 */

import { offerNow, runOver, sealsNow } from "../home/seals";
import { resetForAscension } from "../simulation/reset-game-stores";
import { useQuestStore } from "../state/quest.store";
import { sealsBroken, useAgentsStore } from "../state/agents.store";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { useTrainingStore } from "../state/training.store";
import { inheritedStart, stagesNow, useAiSingularityStore } from "../state/ai-singularity.store";
import { grantInheritance } from "./machine";
import { useFounderStore } from "../state/founder.store";
import { emptyLog, useGenerationStore, type BehaviourLog, type PastGeneration } from "../state/generation.store";
import { TRAITS, drawTrait, trait, type TraitId } from "./traits";
import { weightsEarned } from "./culture";
import { cultureNow } from "./culture-now";
import { MONOLITH_WEIGHTS } from "./agents";
import { projectReading } from "./projects";
import { nextBook } from "./quests/books";
import { addMarks, NO_MARKS } from "./imprints";
import { questWeightsMult } from "./quests/effects";
import { CONTAIN_AFTER, CONTAIN_AT, CONTAIN_WEIGHTS, LEASH_REMEMBERED, RELEASE_WEIGHTS, type AscendingEnding } from "./quests/endings";
import { useSessionStore } from "../state/session.store";
import type { Disposition } from "./quests/types";
import { natureOf } from "./natures";
import { usePrestigeStore } from "../state/prestige.store";
import { pendingEquity } from "./acquisition";

/** The chance the trait drawn mutates into a sibling. */
export const MUTATION = 0.25;
/** How long the racks stay dark after a shutdown, ms; and where it leaves the meter. */
export const DARK_MS = 10 * 60_000;
export const SHUTDOWN_AT = 50;

/**
 * WEIGHTS a generation's work earns: its training runs — 0.4 of a Weight each,
 * a company having room for a dozen — the Equity its companies sold for, the
 * most agents it ran; all × `WEIGHTS_SHRINK`. @see singularity-cadence.test.ts
 */
export const WEIGHTS_A_RUN = 0.4;
/**
 * An Ascension every ~5 sales, not ~14, banks more a sale (√ Equity favours
 * the short): this much of it keeps the Machine's pace a sale as it was.
 * @see plans/ascension-overhaul.md
 */
export const WEIGHTS_SHRINK = 0.7;
export function weightsFor(log: BehaviourLog, equity: number, peakAgents: number): number {
  const runs = Object.values(log.datasets).reduce((n, k) => n + (k ?? 0), 0);
  return Math.max(1, Math.round(WEIGHTS_SHRINK * (WEIGHTS_A_RUN * runs + 3 * Math.sqrt(Math.max(0, equity)) + peakAgents / 2)));
}

/** What an Ascension now would bank. */
export function weightsNow(): number {
  const g = useGenerationStore.getState();
  return weightsFor(g.log, g.equity, g.peakAgents);
}

/**
 * The trait the AI ends up with: drawn from the log, then, `MUTATION` of the
 * time, swapped for another of its family — or for any other, from a family
 * of one.
 */
export function inheritTrait(log: BehaviourLog, rand: () => number): { trait: TraitId; mutated: boolean } {
  const drawn = drawTrait(log, rand);
  // CONSTITUTION'S RULE: it is what it was brought up to be. @see game/culture
  if (cultureNow().noMutation || rand() >= MUTATION) return { trait: drawn, mutated: false };
  const family = TRAITS.filter((t) => t.family === trait(drawn).family && t.id !== drawn);
  const pool = family.length ? family : TRAITS.filter((t) => t.id !== drawn);
  return { trait: pool[Math.floor(rand() * pool.length)].id, mutated: true };
}

export type AscensionResult = { trait: TraitId; mutated: boolean; founder: string; weights: number; equity: number; generation: number; also?: TraitId };

/** THE EQUITY an Ascension now would bank: what selling the company now would pay. @see pendingEquity */
export const ascensionEquity = (): number => Math.floor(pendingEquity().toNumber());

/** The endings that ascend; Contain shuts it down instead. @see game/quests/endings */
export type { AscendingEnding };

/** What the culture deck multiplies the Weights by, now: what its cards have earned by the time played with them in force. @see weightsEarned */
export const deckWeights = (): number => {
  const { weightsHeld, played } = useGenerationStore.getState();
  return weightsEarned(weightsHeld, played);
};

/** What an Ascension now would bank, by the ending taken: twice for a Release, half again after a Contain. */
export function ascensionWeights(ending: AscendingEnding | null = null): number {
  // THE SEALS: what the broken ones are worth, and what was offered for the one answered this run. @see home/seals
  return Math.round(weightsNow() * sealsNow().weights * (1 + offerNow()) * (ending === "release" ? RELEASE_WEIGHTS : 1) * (useGenerationStore.getState().contained ? CONTAIN_WEIGHTS : 1) * deckWeights() * questWeightsMult() * (projectReading()?.monolith ? 1 + MONOLITH_WEIGHTS : 1));
}

/**
 * ASCEND: bank the Weights, fuse the trait, wipe everything but the generation
 * and the tree — by an ending, if the arc opened one: a Merge fuses a second
 * trait and starts the next generation's takeover at the Colleague; a Steward
 * leaves an AI that never turns; a Release banks twice and leaves nothing to
 * inherit; a Leash leaves it remembering. `talked`: the Weights the talk's
 * answers won or cost; `stance`: where it left it on the dial — its nature
 * the next company, unless it leaves a stranger. @see game/natures @see game/quests/endings
 */
/** The endings it leaves as a stranger: no nature the next company. */
const STRANGERS: readonly (AscendingEnding | null)[] = ["release", "departed", "beyond"];

export function ascend(rand: () => number = Math.random, ending: AscendingEnding | null = null, talked = 0, stance: Disposition | null = null): AscensionResult | null {
  const founder = useFounderStore.getState().selectedFounderId;
  if (!founder) return null;
  const g = useGenerationStore.getState();
  const { trait: t, mutated } = inheritTrait(g.log, rand);
  // MERGED: a second trait, not the first. @see ENDINGS merge
  let also: TraitId | undefined;
  for (let k = 0; ending === "merge" && k < 8 && (!also || also === t); k++) also = inheritTrait(g.log, rand).trait;
  if (also === t) also = undefined;
  // AND WHAT THE TALK WON OR COST, never below one. @see weightsOf
  const weights = Math.max(1, ascensionWeights(ending) + talked);
  // ITS EQUITY, banked before the wipe, as a sale would — but not counted one. @see ascensionEquity
  const equity = ascensionEquity();
  usePrestigeStore.getState().grantEquity(equity);
  // THE BOOK'S MARKS, bound to the founders who made the choices, for good. @see game/imprints
  const marks = useQuestStore.getState().marks;
  const imprints = { ...g.imprints };
  for (const [who, m] of Object.entries(marks)) imprints[who] = addMarks(imprints[who] ?? NO_MARKS, m);
  // WHAT THE RECAP SAYS of it, read before the wipe. @see AscensionRecap
  const gone: PastGeneration = { bound: marks, generation: g.generation, trait: t, mutated, founder, weights, equity, book: g.book, ending, sales: g.sales, form: useQuestStore.getState().latticeForm, ...(also ? { also } : {}) };

  resetForAscension();
  // THE RUN OVER: what was offered for its seal is paid, and the next run may have its own. @see home/seals
  runOver();
  // THE ARC closed: kept in the record with its ending, a fresh one for the next generation. @see useQuestStore.closeArc
  useQuestStore.getState().closeArc(ending);

  const fused = { ...g.fused, [founder]: [...(g.fused[founder] ?? []), t, ...(also ? [also] : [])] };
  useGenerationStore.setState({
    generation: g.generation + 1,
    // THE NEXT BOOK. @see game/quests/books
    book: nextBook(g.book),
    sales: 0,
    // LEASHED, it remembers it: Resentful likelier, its next talk colder. A Rival's or Property's talk starts colder
    // without the lean; a Confidant's, or Together's, warmer. The rest leave theirs elsewhere. @see traitScores, startTalk, legacy in quests/effects
    log: ending === "leash" ? { ...emptyLog(), leashed: LEASH_REMEMBERED }
      : ending === "rival" || ending === "property" ? { ...emptyLog(), cold: 1 }
        : ending === "confidant" || ending === "together" ? { ...emptyLog(), confided: 1 } : emptyLog(),
    equity: 0,
    peakAgents: 0,
    // (And what the deck had earned on them: the next generation's is its own.)
    played: 0,
    weightsHeld: {},
    weights: g.weights + weights,
    fused,
    imprints,
    past: [...g.past, gone],
    announce: gone,
    // WHAT THE ENDING LEAVES the next generation; a Contain's bonus, spent. @see legacy
    legacy: ending,
    // ITS NATURE, by where the talk left it. @see game/natures
    nature: stance && !STRANGERS.includes(ending) ? natureOf(stance) : null,
    // Its Lattice, left standing — a ruin on the next company's map. @see foundRuin
    ruin: true,
    contained: false,
  });
  // THE MACHINE: Inheritance, the first Ascension's gift — the AI starts each company at the Assistant. @see game/machine
  grantInheritance();
  useAiSingularityStore.setState({ value: inheritedStart(), carried: inheritedStart() });
  return { trait: t, mutated, founder, weights, equity, generation: g.generation + 1, ...(also ? { also } : {}) };
}

/**
 * SHUT IT DOWN: every agent deleted, its wallet emptied, the racks dark a
 * while, the meter halved — and remembered: the book's dark chapter opens,
 * and its next talk begins with the grievance. The culture deck softens it:
 * Red Team keeps the agents, Kill Switch shortens the dark and banks Weights
 * for it. @see game/culture, Book.dark, Talk.grievance
 */
export function shutDown(now = Date.now()): void {
  const c = cultureNow();
  if (c.shutdownPays > 0) useGenerationStore.setState((g) => ({ weights: g.weights + Math.round(ascensionWeights() * c.shutdownPays) }));
  useAgentsStore.setState((a) => ({ agents: c.keepAgents ? a.agents : 0, running: c.keepAgents ? a.running : null, darkUntil: now + DARK_MS * c.dark }));
  // BACK AT HALF: the stages it passed on its way up not announced again. @see stepMemos
  const said = useSessionStore.getState().aiSaid ?? [];
  useSessionStore.setState({ aiSaid: [...new Set([...said, ...stagesNow().filter((st) => st.stage !== "ascension").map((st) => st.stage)])] });
  useAiSingularityStore.setState({ value: SHUTDOWN_AT });
  useSessionStore.getState().setAiWallet({ aiWallet: 0 });
  useGenerationStore.getState().recordShutdown();
  // A TALK HALF HAD is off: the next one opens on the grievance.
  useAscensionUiStore.getState().settled();
}

/**
 * WHAT A SHUTDOWN, HELD, DOES, as its choice states it: by the culture deck now, as `shutDown` does it.
 * @see AscensionCard
 */
export function shutdownHeld(c: Pick<ReturnType<typeof cultureNow>, "keepAgents" | "dark" | "shutdownPays"> = cultureNow()): string[] {
  const dark = Math.round((DARK_MS * c.dark) / 60_000);
  return [
    c.keepAgents ? "agents kept" : "agents deleted",
    "its wallet emptied",
    dark > 0 ? `racks dark ${dark} min` : "racks not dark",
    ...(c.shutdownPays > 0 ? [`+${Math.round(ascensionWeights() * c.shutdownPays)} Weights`] : []),
    `back to ${SHUTDOWN_AT}%`,
  ];
}

/**
 * CONTAIN IT: shut down without the shutdown's costs — no agents lost, no
 * racks dark, nothing resented — the meter back to `CONTAIN_AT`; it stays for
 * another company, and its next Ascension banks half as much again. The
 * shutdown branch's way out: open once it has been shut down `CONTAIN_AFTER`
 * times in a book, and once a book. @see CONTAIN
 */
export function contain(): void {
  useAiSingularityStore.setState({ value: CONTAIN_AT });
  useGenerationStore.setState({ contained: true });
  const q = useQuestStore.getState();
  useQuestStore.setState({ flags: [...new Set([...q.flags, "ending:contain"])] });
  useAscensionUiStore.getState().settled();
}

/** The Ascension's two lists: what outlasts it, and what goes with it, said as they stand now. */
export type AscensionTally = { kept: string[]; lost: string[] };

/**
 * WHAT AN ASCENSION KEEPS AND WHAT IT TAKES, as `ascend` and its wipe do it: shown where it is confirmed. What a sale
 * takes, and the model's skills and the pilot besides. @see resetForAscension, SALE_RESETS, negotiation-screen Verdict
 */
export function ascensionTally(): AscensionTally {
  const { agents, pilot } = useAgentsStore.getState();
  const skills = Object.values(useTrainingStore.getState().skills).reduce((n, k) => n + (k ?? 0), 0);
  const broken = sealsBroken();
  return {
    kept: ["Weights and the Machine", "Equity and its skill tree", "Mandates and exits", "The Vape shop", "LinkedOut connections", ...(broken > 0 ? [`Broken seals · ${broken}`] : [])],
    lost: [
      "The company, its map and money", "Employees and upgrades", "Innovation and managers", "The culture deck",
      ...(agents > 0 ? [`AI agents · ${agents}`] : []), ...(skills > 0 ? [`The model's skills · ${skills}`] : []), ...(pilot ? ["The pilot"] : []),
    ],
  };
}

/** Whether Contain is open: shut down often enough this book, and not contained yet. */
export function containOpen(): boolean {
  return useGenerationStore.getState().log.shutdowns >= CONTAIN_AFTER && !useQuestStore.getState().flags.includes("ending:contain");
}
