import { emptyLog, useGenerationStore } from "../state/generation.store";
import { DEV_WEIGHTS } from "../state/dev-bank";
import { useLinkedOutStore } from "../state/linkedout.store";
import { useQuestStore } from "../state/quest.store";
import { SEED_ROUND, moduleLevel } from "../game/modules";
import { useTrainingStore } from "../state/training.store";
import { clearMorale } from "../game/morale";
import { setSlopMaking, setSlopRate } from "../game/slop";
import { setProcessorUse } from "../game/processors";
import { resetGamePilot } from "../world/ai/pilot/game";
import { resetCooling } from "../world/projects/cooling";
import { resetPlanner } from "../world/ai/planner";
import { resetAiRunner } from "../world/ai/ai-runner";
import { useAgentsStore } from "../state/agents.store";
import { useAiSingularityStore } from "../state/ai-singularity.store";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { useCalendarStore } from "../state/calendar.store";
import { useCommsStore } from "../state/comms.store";
import { useCounterStore } from "../state/counter.store";
import { useExitsStore } from "../state/exits.store";
import { useFounderStore } from "../state/founder.store";
import { useGeneratorStore } from "../state/generators.store";
import { useInnovationStore } from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useSessionStore } from "../state/session.store";
import { useUpgradeStore } from "../state/upgrades.store";
import { useValuationStore } from "../state/valuation.store";
import { useTutorialStore } from "../state/tutorial.store";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { yearOf } from "../world/calendar";
import { retireRunSave } from "../world/io/world-save";
import { forgetSeals } from "../home/seals";
import { forgetRerolls } from "../game/term-sheets";

/**
 * Resets a single RUN — everything that should start fresh when you get
 * acquired (money, employees, upgrades, innovation, valuation, AI singularity,
 * founder, offline clock, the company's map) — while PRESERVING prestige (Equity + skill tree),
 * board mandates, and vape achievements/upgrades. The founder is cleared so a
 * new one is chosen.
 */
export function resetRunStores(): void {
  // What was said and not yet dismissed was about the last company. (Its log stays, for a sale.)
  useCommsStore.setState({ live: [] });
  // The leaders become connections before they go. @see useLinkedOutStore.newCompany
  useLinkedOutStore.getState().newCompany();
  useMoneyStore.getState().reset();
  useUpgradeStore.getState().reset();
  useValuationStore.getState().reset();
  useInnovationStore.getState().reset();
  useGeneratorStore.getState().reset();
  useAiSingularityStore.getState().reset();
  useFounderStore.getState().reset();
  useSessionStore.getState().reset();
  useAgentsStore.getState().reset();
  // The skills come along with the model; a new game and an Ascension forget them. @see resetForAscension
  useTrainingStore.getState().newCompany();
  clearMorale();
  // No vibe coders, no slop, and nothing for a processor to take.
  setSlopMaking(0);
  setSlopRate(0);
  setProcessorUse({ refinery: 0, dataplant: 0, contentfarm: 0 });
  resetGamePilot();
  resetCooling();
  resetPlanner();
  // And its runner: the drones out, the takeovers announced, its clocks and its log were the last company's. @see resetAiRunner
  resetAiRunner();
  // And its counter, if one was up: the buildings it names were the last map's. @see useCounterStore
  useCounterStore.getState().close();
  // A new company, a new map: the arc's block and site were the last one's. @see newCompany
  useQuestStore.getState().newCompany();
  // And the company's map: a new company founds on new ground. @see retireRunSave
  retireRunSave();
  // And the first of spring again, held until its map is seen: how a company opens is not a matter of when the last one
  // was sold. The frost is told of again to whoever has not been through one. @see useCalendarStore.newCompany
  useTutorialStore.getState().newCompany(yearOf(useCalendarStore.getState().real()) > 1);
  useCalendarStore.getState().newCompany();

  const now = Date.now();
  useInnovationStore.setState({ globalLastTick: now });
  useGeneratorStore.setState({ globalLastTick: now });

  // THE SEED ROUND module: money to start with. @see SEED_ROUND
  const seed = SEED_ROUND[moduleLevel("seed-round")];
  if (seed > 0) useMoneyStore.getState().increaseMoney(seed);

  // Skill-tree "Permanent Acqui-hire": the new company is owed free interns, who start when its
  // garage opens (reads prestige, which is preserved across a run reset). @see startOwedInterns
  useSessionStore.setState({ internsOwed: usePrestigeStore.getState().modifiers.freeStartingLevels });
}

/**
 * Full wipe — a run reset PLUS prestige. Used by the reset button and the
 * version-change wipe (and simulations). Call after `localStorage.clear()`
 * (handled in `src/test/setup.ts`).
 */
export function resetAllGameStores(): void {
  useCommsStore.getState().reset();
  // Prestige FIRST, so the run reset below sees neutral modifiers (no free
  // Acqui-hire levels granted on a total wipe).
  usePrestigeStore.getState().reset();
  // The generations FIRST too: a true new game begins at the first, and the run reset below
  // must not read the old one's sales, Machine or legacy. @see useGenerationStore, afterSale
  useGenerationStore.setState({
    generation: 1, book: 1, sales: 0, log: emptyLog(), equity: 0, peakAgents: 0, played: 0, weightsHeld: {}, weights: DEV_WEIGHTS, modules: {}, slotted: [], machine: [], fused: {}, imprints: {}, past: [], announce: null, legacy: null, nature: null, ruin: false, contained: false,
    // And the journal: no card has been seen in a game not yet begun. (An Ascension keeps it.) @see discovered
    discovered: [],
  });
  resetRunStores();
  // The tutorial from the start, after the run (which notes the winters it lived through): a true new game explains
  // itself again. @see useTutorialStore
  useTutorialStore.getState().reset();
  // And what the last game's AI was given and told, and the events switched off in it: a sale keeps these, a new game
  // begins with its own. @see useSessionStore.reset
  useSessionStore.setState({ aiShare: 0.2, aiShareAgreed: 0, aiFocus: "grow", mapEventsOff: false });
  // The model itself: no pilot, no skills, nothing assigned. @see useAgentsStore.newGeneration
  useAgentsStore.getState().newGeneration();
  useTrainingStore.getState().reset();
  // The meter at nought: no sale carried it, nothing was ever completed. @see afterSale
  useAiSingularityStore.setState({ value: 0, carried: 0, everCompleted: false });
  // Board mandates and founders' exits outlast runs and Ascensions: cleared only here.
  useValuationStore.getState().clearMandates();
  useExitsStore.getState().clearAll();
  useVapeAchievementsStore.getState().clearAll();
  // And the arc, its record with it. @see useQuestStore
  useQuestStore.getState().reset();
  // And an AI told to wait, and a talk half had. @see useAscensionUiStore
  useAscensionUiStore.getState().settled();
  // And LinkedOut, connections and all.
  useLinkedOutStore.getState().reset();
  // And the calendar: a new game begins in the first year, its seasons running. @see useCalendarStore
  useCalendarStore.getState().reset();
  // And the seals, all ten intact again: the count, what was held, what the last one left behind, what was owed and
  // asked this run, and what the wall's achievements (cleared above) are read from. A sale and an Ascension keep
  // them. @see forgetSeals
  forgetSeals();
  // And the sponsor rerolls paid for in a founding that this game replaces. @see forgetRerolls
  forgetRerolls();
}

/**
 * AN ASCENSION'S WIPE: the run, as a sale resets it — keeping Equity and the
 * skill tree, the founders' exits and board mandates, the generation's own
 * store and the achievements. @see game/ascension, plans/ascension-overhaul.md
 */
export function resetForAscension(): void {
  resetRunStores();
  // IT WENT, and what it had learned with it: the next model starts from nothing, its pilot unbought. @see useAgentsStore.newGeneration
  useAgentsStore.getState().newGeneration();
  useTrainingStore.getState().reset();
  // And nothing waits, nor a talk half had. @see useAscensionUiStore
  useAscensionUiStore.getState().settled();
}
