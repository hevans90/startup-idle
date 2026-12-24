/** A GAME LEFT OPEN, OR ITS TAB HIDDEN, IS NO WORSE THAN ONE SHUT: it earns, the AI's meter is held, and nothing is decided for the player. */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Chapter } from "../game/quests/types";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useAiSingularityStore } from "./ai-singularity.store";
import { useGeneratorStore } from "./generators.store";
import Decimal from "break_infinity.js";
import { creditOpenGap, togetherAway } from "../game/offline-progress";
import { useFounderStore } from "./founder.store";
import { useMoneyStore } from "./money.store";
import { isPaused, onResume, usePauseStore } from "./pause.store";
import { IDLE_AFTER_MS, installPresence, noteTick, pageHidden, pauseToRead, seenNow, sleptReading, unattended } from "./presence";
import { CHAPTER_WAIT, filmClock, holdForFilm, useQuestStore } from "./quest.store";
import { useSessionStore } from "./session.store";

const g = globalThis as { window?: unknown; document?: unknown };
const was = { window: g.window, document: g.document };
let stop = () => {};
let visibility = "visible";

beforeEach(() => {
  localStorage.clear(); resetAllGameStores();
  visibility = "visible";
  g.window = new EventTarget();
  g.document = Object.defineProperty(new EventTarget(), "visibilityState", { get: () => visibility });
  stop = installPresence();
});
afterEach(() => { stop(); g.window = was.window; g.document = was.document; resetAllGameStores(); });

const CHAPTER: Chapter = {
  id: "ledger", title: "", stage: "assistant", preferred: 0, transmission: () => [""],
  options: [{ label: "Yes", says: "", effects: [], axis: {} }],
};
const wait = (seconds: number) => {
  for (let k = 0; k < seconds; k++) {
    useQuestStore.getState().step({ meter: 0, stageFrom: { tool: 0, assistant: 20, colleague: 40, manager: 60, overseer: 80, ascension: 100 }, agents: 1, running: 1, dcCooled: 1, covered: 1, counts: {}, block: false, site: false }, 1, () => 0.5, [CHAPTER], []);
  }
};

describe("back at something to read", () => {
  test("what has gone by unpaid is paid before the game is held again", () => {
    noteTick(Date.now() - 60_000);
    const done = pauseToRead("card");
    expect(isPaused()).toBe(false);
    done();
    noteTick();
    const again = pauseToRead("card");
    expect(isPaused()).toBe(true);
    again(); noteTick(null);
  });
});

describe("nobody at the game", () => {
  test("after ten minutes with no key and no pointer; back at the first of either, and never while the AI plays", () => {
    expect(unattended()).toBe(false);
    seenNow(Date.now() - IDLE_AFTER_MS);
    expect(unattended()).toBe(true);
    useSessionStore.setState({ aiMode: true });
    expect(unattended()).toBe(false);
    useSessionStore.setState({ aiMode: false });
    (g.window as EventTarget).dispatchEvent(new Event("keydown"));
    expect(unattended()).toBe(false);
  });

  test("a chapter waits for the player; with them there, it answers itself as before", () => {
    useQuestStore.setState({ offer: { kind: "chapter", id: "ledger", waited: 0 } });
    seenNow(Date.now() - IDLE_AFTER_MS);
    wait(CHAPTER_WAIT + 10);
    expect(useQuestStore.getState().offer).toMatchObject({ id: "ledger", waited: 0 });
    seenNow();
    wait(CHAPTER_WAIT + 1);
    expect(useQuestStore.getState().chapters).toEqual({ ledger: 0 });
  });
});

describe("a tab hidden", () => {
  test("is time away, however often it ticks: it earns, and none of it counts as played", () => {
    useGeneratorStore.setState((s) => ({ generators: s.generators.map((x) => (x.id === "intern" ? { ...x, amount: 10 } : x)) }));
    const meter = useAiSingularityStore.getState().value;
    const tick = () => { useGeneratorStore.setState({ globalLastTick: Date.now() - 1000 }); useGeneratorStore.getState().tickGenerators(); };
    tick();
    expect(useSessionStore.getState().pausedMs ?? 0).toBe(0);
    visibility = "hidden";
    expect(pageHidden()).toBe(true);
    const had = useMoneyStore.getState().money.toNumber();
    for (let k = 0; k < 5; k++) tick();
    expect(useMoneyStore.getState().money.toNumber()).toBeGreaterThan(had);
    expect(useSessionStore.getState().pausedMs / 1000).toBeCloseTo(5, 1);
    expect(useAiSingularityStore.getState().value).toBeLessThanOrEqual(meter);
  });

  test("the ports are paid at their last rate, once, asleep in it or not; in view, by their boats alone", () => {
    useSessionStore.setState({ portIncomePerSecond: 100 });
    const money = () => useMoneyStore.getState().money.toNumber(), had = money();
    const tick = () => { useGeneratorStore.setState({ globalLastTick: Date.now() - 2000 }); useGeneratorStore.getState().tickGenerators(); };
    tick();
    expect(money()).toBe(had);
    visibility = "hidden";
    tick();
    expect(money() - had).toBeCloseTo(200, 6);
    useFounderStore.setState({ selectedFounderId: "neet" });
    useGeneratorStore.setState({ globalLastTick: Date.now() - 3600_000 });
    creditOpenGap();
    useGeneratorStore.getState().tickGenerators();
    expect(money() - had).toBeCloseTo(200 + 360_000, 0);
  });
});

describe("a pause to read something", () => {
  const paused = () => usePauseStore.getState().since !== null;
  let done = () => {};
  afterEach(() => done());
  const show = () => { document.dispatchEvent(new Event("visibilitychange")); };

  test("holds only with somebody there: not in a hidden tab, nor with the game left; and again when they are back", () => {
    visibility = "hidden";
    done = pauseToRead("welcome-back");
    expect(paused()).toBe(false);
    visibility = "visible"; show();
    expect(paused()).toBe(true);
    visibility = "hidden"; show();
    expect(paused()).toBe(false);
    visibility = "visible"; seenNow(Date.now() - IDLE_AFTER_MS); show();
    expect(paused()).toBe(false);
    seenNow(); show();
    expect(paused()).toBe(true);
    done();
    expect(paused()).toBe(false);
  });

  test("a chapter's film over an empty chair lets the game earn, and neither it nor its clock runs on till they are back", () => {
    const show = () => { document.dispatchEvent(new Event("visibilitychange")); };
    const waited = () => useQuestStore.getState().offer?.waited;
    useQuestStore.setState({ offer: { kind: "chapter", id: "ledger", waited: 0 } });
    // It comes up with nobody there: nothing is held.
    seenNow(Date.now() - IDLE_AFTER_MS);
    done = holdForFilm();
    expect(paused()).toBe(false);
    filmClock(1);
    expect(waited()).toBe(0);
    // They come back: held, its clock running.
    seenNow(); show();
    expect(paused()).toBe(true);
    filmClock(1);
    expect(waited()).toBe(1);
    // Not under the wiki, which holds the game itself.
    usePauseStore.getState().hold("wiki"); filmClock(1); usePauseStore.getState().release("wiki");
    expect(waited()).toBe(1);
    // And they leave with it up: let go, the chapter waiting.
    seenNow(Date.now() - IDLE_AFTER_MS); show();
    expect(paused()).toBe(false);
    filmClock(1);
    expect(useQuestStore.getState().offer).toMatchObject({ id: "ledger", waited: 1 });
  });

  test("the machine asleep over it: the pause ended as it slept, and the sleep is there to be paid", () => {
    const slept = Date.now();
    let told = -1;
    const off = onResume((ms) => { told = ms; });
    done = pauseToRead("welcome-back");
    useGeneratorStore.setState({ globalLastTick: slept });
    sleptReading(slept + 1000);
    expect(paused()).toBe(true);
    sleptReading(slept + 8 * 3600_000);
    off();
    expect(paused()).toBe(false);
    expect(told).toBe(0);
  });

  test("two absences before either is read are told as one", () => {
    const one = { elapsedMs: 5, wasCapped: false, money: new Decimal(2), building: new Decimal(1), innovation: new Decimal(0), valuation: new Decimal(0), aiSingularity: 1, hires: { intern: 1, vibe_coder: 0, "10x_dev": 0 }, chapter: null, built: { opened: ["Lab"], under: [{ name: "Gym", delivered: 1, deliveries: 3 }], others: 1 } };
    const two = { ...one, chapter: { number: 2, title: "x" }, built: { opened: ["Gym"], under: [], others: 0 } };
    expect(togetherAway(null, one)).toBe(one);
    expect(togetherAway(one, two)).toMatchObject({ elapsedMs: 10, aiSingularity: 2, hires: { intern: 2 }, chapter: { number: 2 }, built: { opened: ["Lab", "Gym"], under: [], others: 1 } });
    expect(togetherAway(one, two).money.toNumber()).toBe(4);
  });
});
