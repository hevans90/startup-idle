/** CLOCKS AND SUMS THAT DISAGREED: a premium in a pause, Seasons switched on in one, the board's synergy, the AI's agreed share. */
import { beforeEach, expect, test } from "bun:test";

import { installPauseClocks } from "../game/pause-clocks";
import { mirrored } from "../game/fusion";
import { offerPremiumUntil } from "../game/acquisition";
import { setOfferReader } from "../game/offer-reader";
import { mandateEntry } from "../game/modifier-explanations/factories";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { MIN_OFFLINE_MS, computeOfflineProgress } from "../game/offline-progress";
import { answerCounter, getAiRunner } from "../world/ai/ai-runner";
import { useCalendarStore } from "./calendar.store";
import { useFounderStore } from "./founder.store";
import { useGeneratorStore } from "./generators.store";
import { usePauseStore } from "./pause.store";
import { useSessionStore } from "./session.store";
import { MANDATES, useValuationStore, type MandateId } from "./valuation.store";

beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

test("Seasons switched on in a pause starts when the pause ends, and off stays off", () => {
  installPauseClocks();
  const cal = () => useCalendarStore.getState();
  cal().setRunning(false);
  usePauseStore.getState().hold("test");
  try {
    cal().setRunning(true);
    expect(cal().at).toBeNull();
    usePauseStore.getState().release("test");
    expect(cal().at).not.toBeNull();
    usePauseStore.getState().hold("test");
    cal().setRunning(false);
  } finally { usePauseStore.getState().release("test"); }
  expect(cal().at).toBeNull();
});

test("an acquirer's premium does not lapse in a pause", () => {
  const was = usePauseStore.getState();
  try {
    usePauseStore.setState({ holds: ["test"], since: Date.now() - 60_000 });
    setOfferReader(() => Date.now() - 30_000);
    expect(offerPremiumUntil()).not.toBeNull();
    usePauseStore.setState({ holds: [], since: null });
    expect(offerPremiumUntil()).toBeNull();
  } finally { usePauseStore.setState({ holds: was.holds, since: was.since }); setOfferReader(() => null); }
});

test("a reload's few seconds are left for the first tick to pay", () => {
  const now = Date.now(), last = now - MIN_OFFLINE_MS / 2;
  useFounderStore.setState({ selectedFounderId: "model" as never });
  useSessionStore.setState({ lastSeenAt: last, pausedSince: null });
  useGeneratorStore.setState({ globalLastTick: now });
  expect(computeOfflineProgress(now)).toBeNull();
  expect(useGeneratorStore.getState().globalLastTick).toBe(last);
});

test("board synergy works on all four mandates, and is named in the sum", () => {
  const synergy = MANDATES.find((m) => m.synergyMultPerLevel)!, equity = MANDATES.find((m) => m.equityBoostPerLevel)!, morale = MANDATES.find((m) => m.satisfactionGainPerLevel)!;
  const at = (n: number) => {
    const levels = Object.fromEntries(MANDATES.map((m) => [m.id, m.id === synergy.id ? n : 10])) as Record<MandateId, number>;
    useValuationStore.setState({ mandateLevels: levels });
    return useValuationStore.getState().getEconomyMultipliers();
  };
  const none = at(0), some = at(10), k = 1 + 10 * synergy.synergyMultPerLevel!;
  expect(some.equityBoost - 1).toBeCloseTo((none.equityBoost - 1) * k, 8);
  expect(some.satisfactionGain - 1).toBeCloseTo((none.satisfactionGain - 1) * k, 8);
  expect(none.equityBoost).toBeCloseTo(1 + 10 * equity.equityBoostPerLevel!, 8);
  expect(none.satisfactionGain).toBeCloseTo(1 + 10 * morale.satisfactionGainPerLevel!, 8);
  expect(mandateEntry("Money", "money", "moneyMultPerLevel")().rows.map((r) => r.source)).toContain(`${synergy.name}, level 10`);
});

test("the share agreed to in a counter goes with the company", () => {
  useSessionStore.setState({ aiShare: 0.3, aiShareAgreed: 0 });
  answerCounter(getAiRunner(), "allowance", Date.now());
  answerCounter(getAiRunner(), "allowance", Date.now());
  expect(useSessionStore.getState().aiShare).toBeCloseTo(0.4, 8);
  useSessionStore.getState().reset();
  expect(useSessionStore.getState().aiShare).toBeCloseTo(0.3, 8);
  expect(useSessionStore.getState().aiShareAgreed).toBe(0);
});

test("a Mirror carried by The Model is the trait before it again", () => {
  expect(mirrored(["zoner", "mirror"] as never)).toEqual(["zoner", "mirror", "zoner"] as never);
  expect(mirrored(["mirror", "zoner"] as never)).toEqual(["mirror", "zoner"] as never);
});
