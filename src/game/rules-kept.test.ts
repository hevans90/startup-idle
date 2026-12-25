/** WHAT THE RULES SAY, THEY DO: a clock put back, Bootstrapped and the deck, a book's reveals, leaders' figures. */
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useCalendarStore } from "../state/calendar.store";
import { deckNow, useGeneratorStore } from "../state/generators.store";
import { useGenerationStore } from "../state/generation.store";
import { useInnovationStore } from "../state/innovation.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useQuestStore } from "../state/quest.store";
import { useSessionStore } from "../state/session.store";
import { useTeamLeadersEmployeesStore } from "../state/team-leaders.store";
import "../world/ai/quest-world";
import { gamePilot } from "../world/ai/pilot/game";
import { emptyDeck } from "./culture";
import { cultureNow } from "./culture-now";
import { INHERITANCE, machineBlocked } from "./machine";
import { getModifierBreakdown } from "./modifier-explanations";
import { talkContextNow } from "./negotiation-now";
import { wakeMapClocks } from "./pause-clocks";
import { questMachineReveal } from "./quests/effects";

const T = 10_000_000;
beforeEach(() => { setSystemTime(T); resetAllGameStores(); });
afterEach(() => { setSystemTime(); resetAllGameStores(); });

test("the computer's clock put back two hours stops nothing", () => {
  useCalendarStore.getState().setRunning(true, T);
  const year = useCalendarStore.getState().real(T);
  const g = useGeneratorStore.getState();
  useGeneratorStore.setState({ employeeManagement: { ...g.employeeManagement, deck: { ...emptyDeck(), surgeUntil: T + 30_000 } } });
  const back = T - 7_200_000;
  setSystemTime(back);
  wakeMapClocks();
  expect(useCalendarStore.getState().real(back)).toBeCloseTo(year, 6);
  expect(useGeneratorStore.getState().globalLastTick).toBe(back);
  expect(useGeneratorStore.getState().employeeManagement.deck.surgeUntil).toBe(back + 30_000);
  useInnovationStore.getState().tickManagers();
  expect(useInnovationStore.getState().globalLastTick).toBeLessThanOrEqual(back);
});

test("Bootstrapped puts the deck away, and keeps it", () => {
  const g = useGeneratorStore.getState();
  useGeneratorStore.setState({ employeeManagement: { ...g.employeeManagement, deck: { ...emptyDeck(), ranks: { crunch: 2 }, slotted: ["crunch"] } } });
  const on = cultureNow("intern").output;
  const m = usePrestigeStore.getState().modifiers;
  usePrestigeStore.setState({ modifiers: { ...m, disableManagers: true } });
  expect(deckNow().slotted).toHaveLength(0);
  expect(cultureNow("intern").output).toBe(1);
  expect(useGeneratorStore.getState().dealPolicy()).toBe(false);
  usePrestigeStore.setState({ modifiers: m });
  expect(cultureNow("intern").output).toBe(on);
  expect(on).not.toBe(1);
});

test("a Machine node a book reveals stays revealed after its Ascension", () => {
  useQuestStore.setState({ effects: [{ kind: "revealMachineNode", id: "machine_n_concierge", discount: 0.5 }] as never });
  useQuestStore.getState().closeArc();
  useGenerationStore.setState({ generation: 2, machine: [INHERITANCE], weights: 1e6 });
  expect(questMachineReveal("machine_n_concierge")).toMatchObject({ revealed: true });
  expect(["fog", "unreached"].includes(machineBlocked("machine_n_concierge") ?? "")).toBe(false);
  useQuestStore.getState().reset();
  expect(questMachineReveal("machine_n_concierge").revealed).toBe(false);
});

test("the talk's morale is that of the kinds employed", () => {
  useGeneratorStore.setState((s) => ({ generators: s.generators.map((x) => ({ ...x, amount: x.id === "intern" ? 5 : 0 })), satisfactionScores: { intern: 30, vibe_coder: -90, "10x_dev": -90 } }));
  expect(talkContextNow().facts.happy).toBe(true);
});

describe("leaders' figures", () => {
  test("say what those let go left behind, money and innovation apart", () => {
    useTeamLeadersEmployeesStore.setState({ legacies: [{ role: "intern", revenueMult: 0.1, ipsMult: 0.2 }] as never });
    const money = getModifierBreakdown("leader.intern")!, innovation = getModifierBreakdown("leader.innovation.intern")!;
    expect(money.total).toContain("1.1");
    expect(innovation.total).toContain("1.2");
    expect(money.rows.some((r) => r.source === "Left by leaders let go")).toBe(true);
  });
});

test("a paused AI mode is paused in the session, and so over a reload", () => {
  useSessionStore.getState().steerAi({ aiPaused: true });
  const kept = JSON.parse(localStorage.getItem("session")!).state;
  expect(kept.aiPaused).toBe(true);
  expect(gamePilot()).toBeDefined();
});
