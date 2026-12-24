import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { useFounderStore } from "../state/founder.store";
import { useGeneratorStore } from "../state/generators.store";
import { useAgentsStore } from "../state/agents.store";
import { LATTICE_AT, RATE_PER_AGENT, meterCap, nextQuestStep, useAiSingularityStore } from "../state/ai-singularity.store";
import { useGenerationStore } from "../state/generation.store";
import { useInnovationStore } from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { useQuestStore } from "../state/quest.store";
import { useSessionStore } from "../state/session.store";
import { useTrainingStore } from "../state/training.store";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { DAY_SECONDS } from "../world/daylight";
import { emptyDeck } from "./culture";
import {
  chapterWaiting,
  computeOfflineProgress,
  creditOpenGap,
  MIN_OFFLINE_MS,
  OFFLINE_CAP_MS,
} from "./offline-progress";
import { BOOKS } from "./quests/books";

const HOUR = 60 * 60 * 1000;

/** Put the game in a running state: a founder + some earning interns. */
function startRunningGame(interns: number) {
  resetAllGameStores();
  useFounderStore.getState().chooseFounder("bootstrapper");
  useGeneratorStore.setState({
    generators: useGeneratorStore
      .getState()
      .generators.map((g) =>
        g.id === "intern" ? { ...g, amount: interns } : g,
      ),
  });
}

/** The first `n` chapters of the first book answered: none waits under the next step. */
const answered = (n: number) => useQuestStore.setState({ chapters: Object.fromEntries(BOOKS[0].chapters.slice(0, n).map((c) => [c.id, 0])), offer: null });

describe("computeOfflineProgress", () => {
  beforeEach(() => {
    localStorage.clear();
    resetAllGameStores();
  });

  test("no founder chosen → null (game not started)", () => {
    useFounderStore.getState().reset();
    const seen = Date.now() - 5 * HOUR;
    useSessionStore.setState({ lastSeenAt: seen });
    expect(computeOfflineProgress()).toBeNull();
  });

  test("absence below the minimum → null", () => {
    startRunningGame(50);
    const now = Date.now();
    useSessionStore.setState({ lastSeenAt: now - (MIN_OFFLINE_MS - 1000) });
    expect(computeOfflineProgress(now)).toBeNull();
  });

  test("clock skew (lastSeen in the future) → null", () => {
    startRunningGame(50);
    const now = Date.now();
    useSessionStore.setState({ lastSeenAt: now + HOUR });
    expect(computeOfflineProgress(now)).toBeNull();
  });

  test("credits positive money over a real absence with earners", () => {
    startRunningGame(50);
    const now = Date.now();
    useSessionStore.setState({ lastSeenAt: now - 2 * HOUR });
    const summary = computeOfflineProgress(now);
    expect(summary).not.toBeNull();
    expect(summary!.money.gt(0)).toBe(true);
    expect(summary!.wasCapped).toBe(false);
    // Real elapsed is reported (uncapped), in ms.
    expect(summary!.elapsedMs).toBe(2 * HOUR);
  });

  test("credits the seaports at the rate they were earning when the map last ran", () => {
    startRunningGame(50);
    const now = Date.now();
    useSessionStore.setState({ lastSeenAt: now - 2 * HOUR, portIncomePerSecond: 0 });
    const without = computeOfflineProgress(now)!.money.toNumber();
    startRunningGame(50);
    useSessionStore.setState({ lastSeenAt: now - 2 * HOUR, portIncomePerSecond: 10 });
    const withPorts = computeOfflineProgress(now)!.money.toNumber();
    // Ten a second for two hours, on top of the same employees' earnings.
    expect(withPorts - without).toBeCloseTo(10 * 2 * 3600, -1);
  });

  test("caps credited time at OFFLINE_CAP_MS and flags it", () => {
    startRunningGame(50);
    const now = Date.now();
    useSessionStore.setState({ lastSeenAt: now - 30 * 24 * HOUR }); // 30 days
    const summary = computeOfflineProgress(now);
    expect(summary).not.toBeNull();
    expect(summary!.wasCapped).toBe(true);
    // elapsedMs is the REAL time away (for display); crediting was capped.
    expect(summary!.elapsedMs).toBe(30 * 24 * HOUR);
  });

  test("resets globalLastTick to ~now so the live loop won't double-count", () => {
    startRunningGame(50);
    const now = Date.now();
    useSessionStore.setState({ lastSeenAt: now - 2 * HOUR });
    computeOfflineProgress(now);
    const gap = Date.now() - useGeneratorStore.getState().globalLastTick;
    expect(gap).toBeLessThan(1000);
  });

  test("the time on the founding screens is not paid: a company's clocks start when it is founded", () => {
    resetAllGameStores();
    // Sold five minutes ago; the founder, term sheet and map chosen since.
    const sold = Date.now() - 5 * 60 * 1000;
    useGeneratorStore.setState({
      globalLastTick: sold,
      generators: useGeneratorStore.getState().generators.map((g) => (g.id === "intern" ? { ...g, amount: 25 } : g)),
    });
    useInnovationStore.setState({ globalLastTick: sold });
    useFounderStore.getState().chooseFounder("bootstrapper");
    expect(Date.now() - useGeneratorStore.getState().globalLastTick).toBeLessThan(1000);
    expect(Date.now() - useInnovationStore.getState().globalLastTick).toBeLessThan(1000);
    const money = useMoneyStore.getState().money.toNumber();
    useGeneratorStore.getState().tickGenerators();
    expect(useMoneyStore.getState().money.toNumber()).toBe(money);
  });

  test("OFFLINE_CAP_MS is 2 days", () => {
    expect(OFFLINE_CAP_MS).toBe(2 * 24 * 60 * 60 * 1000);
  });

  describe("the AI, while you were away", () => {
    test("gets as far as the next quest step and waits there", () => {
      startRunningGame(50);
      answered(1);
      useAgentsStore.setState({ agents: 40, running: null });
      useAiSingularityStore.setState({ value: 25 });
      const now = Date.now();
      // Two days of forty agents would carry it from the Assistant to the end.
      useSessionStore.setState({ lastSeenAt: now - 48 * HOUR });
      computeOfflineProgress(now);
      expect(useAiSingularityStore.getState().value).toBe(40);
    });

    test("at a chapter unanswered it stays, however many sleeps and loads come after", () => {
      startRunningGame(50);
      useGenerationStore.setState({ generation: 1, book: 1 });
      useQuestStore.setState({ chapters: { ledger: 0 }, offer: null });
      useAgentsStore.setState({ agents: 40, running: null });
      useAiSingularityStore.setState({ value: 25 });
      const now = Date.now(), away = () => { useSessionStore.setState({ lastSeenAt: now - 48 * HOUR }); computeOfflineProgress(now); return useAiSingularityStore.getState().value; };
      expect(away()).toBe(40);
      expect(away()).toBe(40);
      // The machine asleep, and one long live tick, the same.
      useGeneratorStore.setState({ globalLastTick: now - 48 * HOUR });
      creditOpenGap(now);
      useGeneratorStore.setState({ globalLastTick: now - 48 * HOUR });
      useGeneratorStore.getState().tickGenerators();
      expect(useAiSingularityStore.getState().value).toBe(40);
      // Answered, it goes on to the next. (Back in play first, a tick of a second.)
      useGeneratorStore.setState({ globalLastTick: Date.now() - 1000 });
      useGeneratorStore.getState().tickGenerators();
      answered(2);
      expect(away()).toBe(60);
    });

    test("short of the next step, it goes as far as it would have", () => {
      startRunningGame(50);
      answered(2);
      useAgentsStore.setState({ agents: 4, running: null });
      useAiSingularityStore.setState({ value: 41 });
      const now = Date.now();
      useSessionStore.setState({ lastSeenAt: now - HOUR });
      computeOfflineProgress(now);
      expect(useAiSingularityStore.getState().value).toBeCloseTo(41 + 4 * RATE_PER_AGENT * 3600, 1);
    });

    test("training done meanwhile is held to the step too", () => {
      startRunningGame(50);
      answered(2);
      // Every agent training: nothing pushes the meter but the levels learned.
      useAgentsStore.setState({ agents: 4, running: null, train: 1 });
      useAiSingularityStore.setState({ value: 59.5 });
      const now = Date.now();
      // A jump of two from 59.5 would carry it past the Manager (60).
      useTrainingStore.getState().start("town");
      useSessionStore.setState({ lastSeenAt: now - 2 * HOUR });
      computeOfflineProgress(now);
      expect(useAiSingularityStore.getState().value).toBe(60);
      expect(useTrainingStore.getState().skills.town).toBeGreaterThanOrEqual(1);
    });

    test("and the summary says which chapter it is waiting at", () => {
      startRunningGame(50);
      useGenerationStore.setState({ generation: 1, book: 1 });
      // The first chapter answered before you left; the second is where it stops.
      useQuestStore.setState({ chapters: { ledger: 0 }, offer: null });
      useAgentsStore.setState({ agents: 40, running: null });
      useAiSingularityStore.setState({ value: 25 });
      const now = Date.now();
      useSessionStore.setState({ lastSeenAt: now - 48 * HOUR });
      expect(computeOfflineProgress(now)!.chapter).toEqual({ number: 2, title: "The Commute Problem" });
    });

    test("no chapter waiting, short of one, or in endless play", () => {
      startRunningGame(50);
      useGenerationStore.setState({ generation: 1, book: 1 });
      useQuestStore.setState({ chapters: { ledger: 0 }, offer: null });
      useAgentsStore.setState({ agents: 4, running: null });
      useAiSingularityStore.setState({ value: 25 });
      const now = Date.now();
      useSessionStore.setState({ lastSeenAt: now - HOUR });
      expect(computeOfflineProgress(now)!.chapter).toBeNull();
      useGenerationStore.setState({ generation: 6, book: "endless" });
      useQuestStore.setState({ chapters: {}, offer: null });
      expect(chapterWaiting(40)).toBeNull();
    });

    test("the hold is let go once you are back", () => {
      startRunningGame(50);
      useSessionStore.setState({ lastSeenAt: Date.now() - HOUR });
      computeOfflineProgress();
      expect(meterCap(10)).toBe(100);
    });

    test("a long gap with the page open stops at the next quest step too, and the hold is let go after", () => {
      startRunningGame(50);
      useAgentsStore.setState({ agents: 20, running: null });
      useAiSingularityStore.setState({ value: 5 });
      // The lid shut for eight hours, the tab still open: one live tick takes the whole gap.
      useGeneratorStore.setState({ globalLastTick: Date.now() - 8 * HOUR });
      useGeneratorStore.getState().tickGenerators();
      expect(useAiSingularityStore.getState().value).toBe(20);
      expect(meterCap(10)).toBe(100);
    });

    test("the steps: each stage's start, the Lattice's hold, the end", () => {
      expect([0, 19, 20, 59, 80, 94, 95, 99].map(nextQuestStep)).toEqual([20, 20, 40, 60, 95, 95, 100, 100]);
      expect(LATTICE_AT).toBe(95);
    });
  });
});

describe("time away, by the hours it was away", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

  test("Crunch Week pays the days and the nights of the absence, whenever the game is opened", () => {
    /** An hour away (six days and nights), the game opened at `at`: the money it paid. */
    const paid = (at: number) => {
      setSystemTime(at);
      try {
        startRunningGame(50);
        useGeneratorStore.setState((s) => ({
          employeeManagement: { ...s.employeeManagement, deck: { ...emptyDeck(), slots: 9, ranks: { crunch: 3 }, slotted: ["crunch"] } },
        }));
        useSessionStore.setState({ lastSeenAt: at - HOUR });
        return computeOfflineProgress()!.money.toNumber();
      } finally { setSystemTime(); }
    };
    const day = DAY_SECONDS * 1000, noon = paid(day * 1000.5), midnight = paid(day * 1000);
    expect(midnight).toBeGreaterThan(0);
    // (Opened at noon it was all paid double, and at midnight none of it.)
    expect(noon / midnight).toBeCloseTo(1, 1);
  });
});
