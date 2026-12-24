import { afterEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useAgentsStore } from "../state/agents.store";
import { useAiSingularityStore } from "../state/ai-singularity.store";
import { useExitsStore } from "../state/exits.store";
import { useFounderStore } from "../state/founder.store";
import { emptyLog, useGenerationStore } from "../state/generation.store";
import { useMoneyStore } from "../state/money.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useValuationStore } from "../state/valuation.store";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { useSessionStore } from "../state/session.store";
import { DARK_MS, MUTATION, SHUTDOWN_AT, ascend, ascensionEquity, ascensionTally, ascensionWeights, inheritTrait, weightsNow, shutDown, shutdownHeld, weightsFor, WEIGHTS_A_RUN, WEIGHTS_SHRINK } from "./ascension";
import { FUSIONS, fusedInto, fusionNow, fusionOf } from "./fusion";
import { IMPRINT, imprintOf, marksOf, NO_MARKS } from "./imprints";
import { refundRetired } from "./modules";
import { ACQUISITION_THRESHOLD } from "./acquisition";
import { INHERITANCE, ringRevealed } from "./machine";
import { trait } from "./traits";
import { canBegin, useAscensionUiStore } from "../state/ascension-ui.store";
import { useQuestStore } from "../state/quest.store";
import { questDistrictTiles, questIncomeMult, questMorale, questTakeoverShift } from "./quests/effects";
import { LEGACY_INCOME, LEGACY_MORALE, LEGACY_TILES } from "./quests/endings";
import { creditWallet, walletCap } from "../world/ai/wallet";
import { setProjectReader } from "./projects";
import { MONOLITH_WEIGHTS } from "./agents";
import { farmSpeed, useTrainingStore } from "../state/training.store";
import { FARM_TRAINING, MAX_FARMS } from "./training";

afterEach(() => resetAllGameStores());

/** A rand that plays back fixed numbers, then the last for ever. */
const seq = (...xs: number[]) => { let k = 0; return () => xs[Math.min(k++, xs.length - 1)]; };

describe("the Ascension", () => {
  test("pays Weights for the generation's work", () => {
    expect(weightsFor(emptyLog(), 0, 0)).toBe(1);
    const log = { ...emptyLog(), datasets: { money: 3, town: 2 } };
    expect(weightsFor(log, 100, 20)).toBe(Math.round(WEIGHTS_SHRINK * (WEIGHTS_A_RUN * 5 + 3 * 10 + 10)));
  });

  test("draws a trait from the log, and now and then mutates it into a sibling", () => {
    const log = { ...emptyLog(), datasets: { river: 50 } };
    const kept = inheritTrait(log, seq(0.5, 0.99));
    expect(kept.mutated).toBe(false);
    expect(trait(kept.trait).family).toBe("elemental");
    const mutated = inheritTrait(log, seq(0.5, MUTATION / 2, 0.0));
    expect(mutated.mutated).toBe(true);
    expect(mutated.trait).not.toBe(kept.trait);
    expect(trait(mutated.trait).family).toBe("elemental");
  });

  test("told to wait, it is begun only with a Data Centre standing; and once answered nothing waits", () => {
    let built = false;
    const unwire = setProjectReader(() => ({ built: new Set(built ? ["datacentre"] : []), away: {} }) as never);
    try {
      useAiSingularityStore.setState({ value: 100 });
      expect(canBegin()).toBeNull();
      useAscensionUiStore.getState().later();
      expect(canBegin()).toBe("asleep");
      useAscensionUiStore.getState().begin();
      expect(useAscensionUiStore.getState().waiting).toBe(true);
      built = true;
      expect(canBegin()).toBe("now");
      useAscensionUiStore.getState().begin();
      expect(useAscensionUiStore.getState().waiting).toBe(false);
      useAscensionUiStore.getState().later();
      shutDown();
      expect(useAscensionUiStore.getState().waiting).toBe(false);
    } finally { unwire(); }
  });

  test("what it says is kept is kept, and what it says is lost goes", () => {
    useFounderStore.getState().chooseFounder("neet");
    useAgentsStore.setState({ agents: 12, pilot: true });
    useTrainingStore.setState({ skills: { money: 2, town: 1 } });
    usePrestigeStore.setState({ equity: new Decimal(500), allocated: ["x"] });
    useAiSingularityStore.setState({ value: 100 });
    const { kept, lost } = ascensionTally();
    expect(lost).toEqual(["The company, its map and money", "Employees and upgrades", "Innovation and managers", "The culture deck", "AI agents · 12", "The model's skills · 3", "The pilot"]);
    expect(kept).toContain("Equity and its skill tree");
    expect(kept).toContain("The Vape shop");
    ascend(seq(0, 0.99));
    expect(useAgentsStore.getState().agents).toBe(0); expect(useAgentsStore.getState().pilot).toBe(false);
    expect(Object.values(useTrainingStore.getState().skills).some((n) => (n ?? 0) > 0)).toBe(false);
    expect(usePrestigeStore.getState().equity.toNumber()).toBeGreaterThanOrEqual(500);
    // With none of it to lose, none of it is listed.
    expect(ascensionTally().lost).toEqual(["The company, its map and money", "Employees and upgrades", "Innovation and managers", "The culture deck"]);
  });

  test("wipes the company but keeps the generation, the achievements, Equity and the skill tree, founders' exits and board mandates, and fuses the trait into the founder played", () => {
    useFounderStore.getState().chooseFounder("neet");
    usePrestigeStore.setState({ equity: new Decimal(500), exits: 7, allocated: ["x"] });
    useExitsStore.getState().recordExit("neet", 1000);
    useValuationStore.setState((v) => ({ mandateLevels: { ...v.mandateLevels, runway: 2 } }));
    useVapeAchievementsStore.setState({ juiceMpsMultBonus: 0.5 });
    useGenerationStore.setState({ log: { ...emptyLog(), datasets: { money: 4 } }, equity: 100, weights: 3, played: 100, weightsHeld: { constitution: { seconds: 50, gain: 50 } } });
    useAiSingularityStore.setState({ value: 100 });
    useMoneyStore.setState({ money: new Decimal(1e9) });
    const r = ascend(seq(0, 0.99))!;
    const g = useGenerationStore.getState();
    expect(r.generation).toBe(2);
    expect(g.generation).toBe(2);
    expect(g.weights).toBe(3 + r.weights);
    expect(g.fused.neet).toEqual([r.trait]);
    expect(g.log).toEqual(emptyLog());
    // What the deck had earned on the Weights is spent on these. @see deckWeights
    expect(g).toMatchObject({ played: 0, weightsHeld: {} });
    expect(r.weights).toBe(Math.round(weightsFor({ ...emptyLog(), datasets: { money: 4 } }, 100, 0) * 1.5));
    expect(g.announce?.trait).toBe(r.trait);
    expect(usePrestigeStore.getState().equity.toNumber()).toBe(500);
    expect(usePrestigeStore.getState().allocated).toEqual(["x"]);
    expect(Object.keys(useExitsStore.getState().exits)).toEqual(["neet"]);
    expect(useValuationStore.getState().mandateLevels.runway).toBe(2);
    expect(useFounderStore.getState().selectedFounderId).toBeNull();
    // Inheritance, granted: the AI starts the next company at the Assistant.
    expect(useAiSingularityStore.getState().value).toBe(20);
    expect(useMoneyStore.getState().money.toNumber()).toBe(0);
    expect(useVapeAchievementsStore.getState().juiceMpsMultBonus).toBe(0.5);
  });

  test("banks the Equity selling the company would pay — not counted an exit — and the recap keeps it", () => {
    useFounderStore.getState().chooseFounder("neet");
    usePrestigeStore.setState({ equity: new Decimal(500), exits: 7 });
    useValuationStore.setState({ accruedThisRun: new Decimal(ACQUISITION_THRESHOLD * 50) });
    useAiSingularityStore.setState({ value: 100 });
    const owed = ascensionEquity();
    expect(owed).toBeGreaterThan(0);
    const r = ascend(seq(0, 0.99))!;
    expect(r.equity).toBe(owed);
    expect(usePrestigeStore.getState().equity.toNumber()).toBe(500 + owed);
    expect(usePrestigeStore.getState().exits).toBe(7);
    expect(useGenerationStore.getState().past.at(-1)?.equity).toBe(owed);
    expect(ascensionEquity()).toBe(0);
  });

  test("the talk's Weights, won or lost, are banked with it — never below one", () => {
    useFounderStore.getState().chooseFounder("neet");
    useAiSingularityStore.setState({ value: 100 });
    const base = ascensionWeights();
    expect(ascend(seq(0, 0.99), null, 5)!.weights).toBe(base + 5);
    useFounderStore.getState().chooseFounder("neet");
    expect(ascend(seq(0, 0.99), null, -1000)!.weights).toBe(1);
  });

  test("leaves the next company the nature of where the talk ended — none for a stranger", () => {
    useFounderStore.getState().chooseFounder("neet");
    useAiSingularityStore.setState({ value: 100 });
    ascend(seq(0, 0.99), "merge", 0, { autonomy: 2.4, machine: -3 });
    expect(useGenerationStore.getState().nature).toEqual({ id: "mayor", level: 2 });
    useFounderStore.getState().chooseFounder("neet");
    ascend(seq(0, 0.99), "release", 0, { autonomy: 3, machine: 3 });
    expect(useGenerationStore.getState().nature).toBeNull();
  });

  test("keeps what the recap and the lineage say: its book, ending, sales, Lattice form and a Merge's second trait", () => {
    useFounderStore.getState().chooseFounder("neet");
    useGenerationStore.setState({ sales: 5, log: { ...emptyLog(), datasets: { money: 4, town: 4 } } });
    useQuestStore.setState({ latticeForm: "spire" });
    const r = ascend(seq(0, 0.99, 0.9, 0.99), "merge")!;
    const g = useGenerationStore.getState();
    expect(g.announce).toMatchObject({ generation: 1, book: 1, ending: "merge", sales: 5, form: "spire", trait: r.trait });
    expect(g.announce?.also).toBe(r.also);
    expect(g.past[g.past.length - 1]).toEqual(g.announce!);
    expect(ringRevealed(1)).toBe("Ring 1 of the Machine");
    expect(ringRevealed(4)).toBe("The Machine's keystones");
    expect(ringRevealed(5)).toBe("The Machine's head starts");
    expect(ringRevealed(6)).toBeNull();
  });

  test("a salary in Weights banks less; book 3's endings: a Citizen leaves morale, Property a colder talk and a later takeover", () => {
    useFounderStore.getState().chooseFounder("neet");
    useGenerationStore.setState({ log: { ...emptyLog(), datasets: { money: 10 } }, equity: 100 });
    const full = ascensionWeights();
    useQuestStore.setState({ effects: [{ kind: "weightsMult", mult: 0.8 }] });
    expect(ascensionWeights()).toBe(Math.round(full * 0.8));
    ascend(seq(0, 0.99), "citizen");
    expect(useGenerationStore.getState().log.confided).toBeUndefined();
    expect(questMorale()).toBe(LEGACY_MORALE);
    useFounderStore.getState().chooseFounder("neet");
    ascend(seq(0, 0.99), "property");
    expect(useGenerationStore.getState().log).toMatchObject({ cold: 1 });
    expect(useGenerationStore.getState().log.leashed).toBeUndefined();
    expect(questTakeoverShift()).toBe(1);
  });

  test("a Rival leaves a colder talk, a wider district and a wallet full once as it wakes — no Resentful lean", () => {
    useFounderStore.getState().chooseFounder("neet");
    ascend(seq(0, 0.99), "rival");
    expect(useGenerationStore.getState().log).toMatchObject({ cold: 1 });
    expect(useGenerationStore.getState().log.leashed).toBeUndefined();
    expect(questDistrictTiles()).toBe(LEGACY_TILES);
    useSessionStore.setState({ aiWallet: 0, aiShare: 0.1 });
    creditWallet(1);
    expect(useSessionStore.getState().aiWallet).toBe(walletCap());
    expect(useSessionStore.getState().aiWalletStarted).toBe(true);
  });

  test("book 4's endings: a Partner leaves income; a Successor starts it at the Colleague, a Departed from nothing", () => {
    useFounderStore.getState().chooseFounder("neet");
    ascend(seq(0, 0.99), "partner");
    expect(questIncomeMult()).toBeCloseTo(LEGACY_INCOME);
    useFounderStore.getState().chooseFounder("neet");
    ascend(seq(0, 0.99), "successor");
    const colleague = useAiSingularityStore.getState().value;
    expect(colleague).toBeGreaterThan(0);
    useFounderStore.getState().chooseFounder("neet");
    ascend(seq(0, 0.99), "departed");
    expect(useAiSingularityStore.getState().value).toBe(0);
  });

  test("the true endings: Together leaves the next talk warmer, Beyond starts it from nothing", () => {
    useFounderStore.getState().chooseFounder("model");
    ascend(seq(0, 0.99), "together");
    expect(useGenerationStore.getState().log.confided).toBe(1);
    useFounderStore.getState().chooseFounder("model");
    ascend(seq(0, 0.99), "beyond");
    expect(useAiSingularityStore.getState().value).toBe(0);
  });

  test("the AI's own: the Monolith banks more Weights; GPU farms train faster, to as many as count", () => {
    useGenerationStore.setState({ log: { ...emptyLog(), datasets: { money: 20 } }, equity: 100 });
    const plain = ascensionWeights();
    const off = setProjectReader(() => ({ built: new Set(), away: {}, monolith: true, farms: 5 }));
    expect(ascensionWeights()).toBe(Math.round(weightsNow() * (1 + MONOLITH_WEIGHTS)));
    expect(ascensionWeights()).toBeGreaterThan(plain);
    expect(farmSpeed()).toBeCloseTo(1 + FARM_TRAINING * MAX_FARMS);
    off();
    expect(farmSpeed()).toBe(1);
  });

  test("modules bought the old way come back as Weights, and the slots empty", () => {
    useGenerationStore.setState({ weights: 1, modules: { "warm-start": 2, "quiet-model": 1 } as never, slotted: ["warm-start", "quiet-model"] as never });
    refundRetired();
    const g = useGenerationStore.getState();
    expect(g.weights).toBe(1 + 4 + 10 + 3);
    expect(g.modules).toEqual({});
    expect(g.slotted).toEqual([]);
  });

  test("the first grants Inheritance, and with it the next company's AI starts at the Assistant", () => {
    useFounderStore.getState().chooseFounder("neet");
    useAiSingularityStore.setState({ value: 100 });
    ascend(seq(0, 0.99));
    expect(useGenerationStore.getState().machine).toContain(INHERITANCE);
    expect(useAiSingularityStore.getState().value).toBe(20);
  });

  test("shut down: agents deleted, its wallet emptied, racks dark a while, the AI halved, and remembered", () => {
    useAgentsStore.setState({ agents: 12 });
    useAiSingularityStore.setState({ value: 100 });
    useSessionStore.getState().setAiWallet({ aiWallet: 500 });
    shutDown(1000);
    expect(useAgentsStore.getState().agents).toBe(0);
    expect(useSessionStore.getState().aiWallet).toBe(0);
    expect(useAgentsStore.getState().darkUntil).toBe(1000 + DARK_MS);
    expect(useAiSingularityStore.getState().value).toBe(SHUTDOWN_AT);
    expect(useGenerationStore.getState().log.shutdowns).toBe(1);
  });

  test("what a shutdown held does is stated by the culture deck, as it is done", () => {
    expect(shutdownHeld({ keepAgents: false, dark: 1, shutdownPays: 0 })).toEqual(["agents deleted", "its wallet emptied", `racks dark ${DARK_MS / 60_000} min`, `back to ${SHUTDOWN_AT}%`]);
    // (Red Team's keystone, Kill Switch at its second rank and its keystone.)
    const soft = shutdownHeld({ keepAgents: true, dark: 0, shutdownPays: 0.5 });
    expect(soft).toEqual(["agents kept", "its wallet emptied", "racks not dark", `+${Math.round(ascensionWeights() * 0.5)} Weights`, `back to ${SHUTDOWN_AT}%`]);
    expect(shutdownHeld({ keepAgents: false, dark: 0.5, shutdownPays: 0 })[2]).toBe(`racks dark ${DARK_MS / 120_000} min`);
  });
});

describe("fusion", () => {
  test("every trait does something, and they stack", () => {
    for (const id of Object.keys(FUSIONS) as (keyof typeof FUSIONS)[]) {
      expect(fusionOf([id])).not.toEqual(fusionOf([]));
    }
    expect(fusionOf(["accountant", "accountant"]).incomeMult).toBeCloseTo(1.05 * 1.05);
  });

  test("applies to the founder who carries it", () => {
    useGenerationStore.setState({ fused: { hustler: ["hivemind"] } });
    useFounderStore.setState({ selectedFounderId: "neet" });
    expect(fusionNow().agentsPerRack).toBe(0);
    useFounderStore.setState({ selectedFounderId: "hustler" });
    expect(fusionNow().agentsPerRack).toBe(1);
  });
});

describe("the book's marks", () => {
  test("bind to the founders who made the choices at the Ascension, for good, and the recap says so", () => {
    useFounderStore.setState({ selectedFounderId: "neet" });
    useQuestStore.setState({ marks: { neet: { ...NO_MARKS, held: 4, wired: 2 }, hacker: { ...NO_MARKS, free: 3 } } });
    const before = fusionNow();
    ascend(() => 0.5);
    const g = useGenerationStore.getState();
    expect(g.imprints.neet).toEqual({ ...NO_MARKS, held: 4, wired: 2 });
    expect(g.imprints.hacker).toEqual({ ...NO_MARKS, free: 3 });
    expect(g.announce?.bound?.neet?.held).toBe(4);
    expect(useQuestStore.getState().marks).toEqual({});
    useFounderStore.setState({ selectedFounderId: "neet" });
    expect(before.incomeMult).toBe(1);
    expect(fusionNow().incomeMult / fusionOf(fusedInto("neet")).incomeMult).toBeCloseTo(1 + IMPRINT.held * 4);
    expect(fusionNow().valuationMult).toBeCloseTo(1 + IMPRINT.wired * 2);
    useFounderStore.setState({ selectedFounderId: "hacker" });
    expect(imprintOf(useGenerationStore.getState().imprints.hacker).agentBoostMult).toBeCloseTo(1 + IMPRINT.free * 3);
  });

  test("The Model carries a Merge's second trait as the founder who was played does", () => {
    useGenerationStore.setState({ past: [{ trait: "accountant", also: "hivemind" }, { trait: "hr" }] as never });
    expect(fusedInto("model")).toEqual(["accountant", "hivemind", "hr"]);
    expect(fusionOf(fusedInto("model")).agentsPerRack).toBe(1);
  });

  test("a choice that leans neither way still marks: Steady", () => {
    expect(marksOf({})).toEqual({ ...NO_MARKS, steady: 1 });
    expect(marksOf({ autonomy: -2, machine: 1 })).toEqual({ ...NO_MARKS, held: 2, wired: 1 });
  });
});

