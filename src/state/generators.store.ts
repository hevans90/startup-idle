import { yachtValuation } from "../world/boats/trade";
import { create } from "zustand";
import { questIncomeMult } from "../game/quests/effects";
import { agentBonus } from "../game/agents";
import { workingAgents } from "./agents.store";
import { skillOf } from "./training.store";
import { ITSELF_BOOST } from "../game/training";

import {
  createJSONStorage,
  persist,
  type StateStorage,
} from "zustand/middleware";
import { roomFor } from "../game/housing";
import { attendance, deskBonus, labBonus, needsBonus, wonderBonus } from "../game/projects";
import { moralePartsNow } from "../game/morale-parts";
import * as culture from "../game/culture";
import { setDeckReader } from "../game/culture-now";
import { cultureEffects, emptyDeck, readDeck, workMorale, type CardId, type CultureEffects, type Deck, type Track } from "../game/culture";
import { conditionEffects } from "../game/conditions";
import { sponsorEffects } from "../game/sponsors";
import { useGenerationStore } from "./generation.store";
import { fusionNow } from "../game/fusion";
import { sealsNow } from "../home/seals";
import {
  calcGeneratorIncome,
  calcGeneratorPerSecond,
} from "../game/generator-income";
import {
  applyEffectiveSatisfaction,
  computeModifiers,
  type GameModifiers,
} from "../game/modifiers";
import {
  defaultSatisfactionScores,
  SATISFACTION_MAX,
  SATISFACTION_MIN,
  stepSatisfactionScores,
  TO_MORALE,
  satisfactionRevenueMultiplier,
  type SatisfactionScores,
} from "../game/satisfaction";
import { leadersNow } from "../game/leader-economy";
import {
  getGeneratorCost,
  getUnlockedGeneratorIds,
} from "../utils/generator-utils";
import { awayHeld, awayStopFrom, holdWhileAway, useAiSingularityStore } from "./ai-singularity.store";
import { useFounderStore } from "./founder.store";
import { getManagementTierTotal, useInnovationStore } from "./innovation.store";
import { useMoneyStore } from "./money.store";
import { usePrestigeStore } from "./prestige.store";
import { useSessionStore } from "./session.store";
import { pageHidden, unattended } from "./presence";
import { useLinkedOutStore } from "./linkedout.store";
import { useTeamLeadersEmployeesStore } from "./team-leaders.store";
import { syncAvailableUpgrades } from "./upgrades.store";
import { setSlopRate, slopPerCoder, slopSpilling } from "../game/slop";
import { isDaytime } from "../world/daylight";
import { contentFarmBonus, refineryBonus } from "../game/processors";
import { useValuationStore } from "./valuation.store";

/**
 * What the agents add to income: those AT WORK only — not the ones training,
 * on oversight, or held by It — and more for an AI that has studied itself.
 * @see workingAgents, game/compute, ITSELF_BOOST
 */
export const trainedAgentBonus = () => 1 + (agentBonus(workingAgents()) - 1) * (skillOf("itself") >= 3 ? ITSELF_BOOST : 1);

export type UnlockCondition = {
  requiredId: GeneratorId;
  requiredAmount: number;
};

export type Generator = {
  id: GeneratorId;
  name: string;
  cost: number;
  costExponent: number;
  baseProduction: number;
  interval: number;
  unlockConditions?: UnlockCondition[];
  innovationProduction: number;
};

export type OwnedGenerator = Generator & {
  amount: number; // amount owned
  lastTick: number; // when it was hired or loaded: kept for old saves, not stamped by the tick
  multiplier: number; // persistent multiplier from upgrades
  costMultiplier: number; // persistent multiplier from upgrades
  innovationMultiplier: number; // persistent multiplier from upgrades
};


/** VALUATION's base rate: income a second to this power, times `VALUATION_SCALE`. @see getValuationBreakdown */
export const VALUATION_EXP = 0.38;
export const VALUATION_SCALE = 1e-4;

export type GeneratorId = "intern" | "vibe_coder" | "10x_dev";

/** Per-hire ratio must stay above 1 or costs tend to 0 at high counts; upgrades clamp to this floor. */
export const MIN_GENERATOR_COST_EXPONENT = 1.02;

type EmployeeManagementData = {
  /** The culture deck: how the company is run, as cards. @see game/culture */
  deck: Deck;
  autoBuyAcc: Partial<Record<GeneratorId, number>>;
};

/** A full, human-readable breakdown of a per-second resource (money / innovation). */
export type ResourceBreakdown = {
  total: number;
  /** Multipliers applied to every employee's output. */
  globals: { label: string; mult: number; modKey?: string }[];
  /** Per-employee-type contribution + its own multipliers. */
  perGenerator: {
    id: GeneratorId;
    name: string;
    amount: number;
    perUnit: number;
    total: number;
    factors: { label: string; mult: number; modKey?: string }[];
  }[];
};

/**
 * Where valuation/sec comes from: a revenue "engine" (a sub-linear function of
 * $/sec) scaled by board/satisfaction/founder multipliers. Not per-generator, so it
 * has its own shape rather than reusing {@link ResourceBreakdown}.
 */
export type ValuationBreakdown = {
  /** Valuation accrued per second (the engine after all multipliers). */
  total: number;
  /** Engine output before the multiplier factors. */
  base: number;
  /** The $/sec feeding the engine. */
  mps: number;
  /** Multipliers applied to the engine (managers / satisfaction / founder). */
  factors: { label: string; mult: number; modKey?: string }[];
};

type GeneratorState = {
  generators: OwnedGenerator[];
  globalLastTick: number;
  purchaseMode: "single" | "max";
  setPurchaseMode: (mode: "single" | "max") => void;

  employeeManagement: EmployeeManagementData;
  satisfactionScores: SatisfactionScores;
  /** A role's satisfaction score after skill-tree keystones (Crunch Mode → 0,
   * Enshittify → positive side scaled). All satisfaction multipliers read this. */
  getEffectiveSatisfaction: (id: GeneratorId) => number;

  _buildModifiers: () => GameModifiers;

  addGenerator: (gen: OwnedGenerator) => void;
  increaseGenerator: (id: string, count?: number) => void;
  tickGenerators: () => void;
  purchaseGenerator: (id: string, amount: number) => void;

  getMoneyPerSecond: () => number;
  /** $/sec for `units` of one generator, with the full multiplier chain. */
  getGeneratorMoneyPerSecond: (id: GeneratorId, units: number) => number;
  /** Full per-employee + global breakdown of $/sec (for the money popover). */
  getMoneyBreakdown: (/** This kind alone, hired yet or not. */ kind?: GeneratorId) => ResourceBreakdown;
  getInnovationPerSecond: () => number;
  /** Innovation/sec for `units` of one generator, with the full multiplier chain. */
  getGeneratorInnovationPerSecond: (id: GeneratorId, units: number) => number;
  /** Full per-employee + global breakdown of innovation/sec. */
  getInnovationBreakdown: (kind?: GeneratorId) => ResourceBreakdown;
  /** Valuation accrued per second (drives the board/mandate economy). */
  getValuationPerSecond: () => number;
  /** Full breakdown of valuation/sec (for the valuation popover). */
  getValuationBreakdown: () => ValuationBreakdown;

  /** What the slotted cards do to a kind, together. @see game/culture */
  getCultureEffects: (id: GeneratorId) => CultureEffects;
  /** Points to spend on slots and ranks: manager tiers not yet spent, once employee management is open. */
  getDeckPoints: () => number;
  /** Take a card from an offer. */
  takeCard: (offer: number, id: CardId) => void;
  /** A hackathon's ideas dealt onto the deck: null with the deck not open, or nothing to give. @see hackathonDeal */
  dealHackathon: () => culture.HackathonGain;
  /** An agent's doings made policy: an offer of the AI's cards; whether one was dealt. @see policyDeal */
  dealPolicy: () => boolean;
  /** A culture point, banked: one more to spend on the deck. @see VIRAL */
  bankPoint: () => void;
  /** People gone: poached, say — never below none. @see POACHING */
  loseGenerator: (id: GeneratorId, n: number) => void;
  /** Deal an offer again, for innovation. @see rerollSeconds */
  rerollOffer: (offer: number) => void;
  /** Whether a reroll would deal anything: the offer's track has a card not on it. */
  canRerollOffer: (offer: number) => boolean;
  /** Self-Improving's rule: every card a rank up, from now for `SURGE_SECONDS`. */
  surgeDeck: (now?: number) => void;
  /** A pause, over: the surge's end and Hire Freeze's start moved on by the time it stood still. @see shiftClocks */
  shiftClocks: (ms: number) => void;
  /** Buy a slot, or a card's next rank, with points. */
  buySlot: () => void;
  rankUpCard: (id: CardId) => void;
  /** Put an owned card in a free slot, or take it out. */
  toggleCard: (id: CardId) => void;
  /** Put an owned card in a slot, what was there taken out. */
  placeCard: (id: CardId, at: number) => void;
  getEmployeeOutputMults: (id: GeneratorId) => {
    money: number;
    innovation: number;
  };
  /** The same in its parts, as a breakdown lists them: the cards and what events and the sponsor do, the map, the AI's agents, and its story (traits, quests, seals). */
  getOutputParts: (id: GeneratorId) => Record<"cards" | "map" | "agents" | "story", { money: number; innovation: number }>;
  getEmployeeCostMult: (id: GeneratorId) => number;
  getAutoBuyRate: (id: GeneratorId) => number;

  reset: () => void;
};

export const GENERATOR_TYPES: Generator[] = [
  {
    id: "intern",
    name: "intern",
    baseProduction: 1,
    interval: 1000,
    cost: 5,
    costExponent: 1.1,
    innovationProduction: 1e-7,
  },
  {
    id: "vibe_coder",
    name: "vibe coder",
    baseProduction: 5,
    interval: 1000,
    cost: 100,
    costExponent: 1.2,
    unlockConditions: [{ requiredId: "intern", requiredAmount: 10 }],
    innovationProduction: 1e-6,
  },
  {
    id: "10x_dev",
    name: "10x dev",
    baseProduction: 100,
    interval: 1000,
    cost: 1000,
    costExponent: 10,
    unlockConditions: [{ requiredId: "vibe_coder", requiredAmount: 10 }],
    innovationProduction: 1e-3,
  },
];

const GENERATOR_PERSIST_KEY = "generators";
/** Legacy split save; read once for migration into the persist blob. */
const EMPLOYEE_MGMT_STORAGE_KEY = "employeeManagement";
/** The most a gap in the clock is made up for, with the game open: as much as with it closed. @see OFFLINE_CAP_MS */
const MAX_CATCH_UP_MS = 2 * 24 * 60 * 60 * 1000;
/** A gap in the clock this long, with the game open, is time away: the least that is credited as it with it closed. @see MIN_OFFLINE_MS */
export const AWAY_GAP_MS = 10 * 1000;

/** The scale saved scores are on, saved beside them: before it was saved, ±100. @see TO_MORALE */
const MORALE_SCALE = SATISFACTION_MAX;

function clampPersistedScore(n: unknown, scale = 1): number {
  if (typeof n !== "number" || Number.isNaN(n)) return 0;
  return Math.min(SATISFACTION_MAX, Math.max(SATISFACTION_MIN, n * scale));
}

const defaultEmployeeManagement = (): EmployeeManagementData => ({
  deck: emptyDeck(),
  autoBuyAcc: {},
});

const parseEmployeeManagementJson = (
  raw: string | null,
): EmployeeManagementData => {
  if (!raw) return defaultEmployeeManagement();
  try {
    // A save from before the culture deck: its work policies become cards,
    // the tiers that earned their slots points to spend. @see readDeck
    const parsed = JSON.parse(raw) as {
      deck?: unknown;
      policies?: Partial<Record<GeneratorId, unknown[]>>;
      autoBuyAcc?: Partial<Record<GeneratorId, number>>;
    };
    return { deck: readDeck(parsed.deck, parsed.policies), autoBuyAcc: parsed.autoBuyAcc ?? {} };
  } catch {
    return defaultEmployeeManagement();
  }
};

const normalizeEmployeeManagement = (
  value: unknown,
): EmployeeManagementData => {
  if (!value || typeof value !== "object") return defaultEmployeeManagement();
  return parseEmployeeManagementJson(JSON.stringify(value));
};

const reconcileGeneratorsFromSavedArray = (
  savedData: OwnedGenerator[],
): OwnedGenerator[] => {
  const ownedMap = Object.fromEntries(savedData.map((g) => [g.id, g]));
  const unlockedIds = getUnlockedGeneratorIds(savedData);

  return GENERATOR_TYPES.filter((gen) => unlockedIds.includes(gen.id)).map(
    (gen) => {
      const saved = ownedMap[gen.id];
      return {
        ...gen,
        amount: saved?.amount ?? 0,
        multiplier: saved?.multiplier ?? 1,
        costExponent: Math.max(
          MIN_GENERATOR_COST_EXPONENT,
          saved?.costExponent ?? gen.costExponent,
        ),
        costMultiplier: saved?.costMultiplier ?? 1,
        lastTick: saved?.lastTick ?? Date.now(),
        innovationMultiplier: saved?.innovationMultiplier ?? 1,
      } satisfies OwnedGenerator;
    },
  );
};

const readLegacyEmployeeManagementFromStorage = (): EmployeeManagementData => {
  return parseEmployeeManagementJson(
    localStorage.getItem(EMPLOYEE_MGMT_STORAGE_KEY),
  );
};

const generatorStateStorage: StateStorage = {
  getItem: (name) => {
    const raw = localStorage.getItem(name);
    if (!raw) {
      const emOnly = localStorage.getItem(EMPLOYEE_MGMT_STORAGE_KEY);
      if (!emOnly) return null;
      return JSON.stringify({
        state: {
          generators: reconcileGeneratorsFromSavedArray([]),
          employeeManagement: parseEmployeeManagementJson(emOnly),
        },
        version: 0,
      });
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === "object" &&
        "state" in (parsed as object)
      ) {
        return raw;
      }
      if (Array.isArray(parsed)) {
        const em = readLegacyEmployeeManagementFromStorage();
        return JSON.stringify({
          state: {
            generators: reconcileGeneratorsFromSavedArray(
              parsed as OwnedGenerator[],
            ),
            employeeManagement: em,
          },
          version: 0,
        });
      }
    } catch {
      return null;
    }
    return raw;
  },
  setItem: (name, value) => localStorage.setItem(name, value),
  removeItem: (name) => localStorage.removeItem(name),
};

export const syncUnlockedGenerators = (): void => {
  const state = useGeneratorStore.getState();
  const unlockedIds = getUnlockedGeneratorIds(state.generators);
  const byId = new Map(state.generators.map((g) => [g.id, g]));

  // Reconcile the roster to exactly the unlocked set: keep existing entries,
  // add newly-unlocked ones, and DROP any that are no longer buildable (e.g. a
  // founder restriction like the Agentic Delusionist's vibe-coders-only). In
  // normal play unlocks are monotonic so nothing is ever dropped.
  const next: OwnedGenerator[] = unlockedIds.map((id) => {
    const existing = byId.get(id);
    if (existing) return existing;
    const base = GENERATOR_TYPES.find((g) => g.id === id)!;
    return {
      ...base,
      amount: 0,
      multiplier: 1,
      costMultiplier: 1,
      innovationMultiplier: 1,
      lastTick: Date.now(),
    } satisfies OwnedGenerator;
  });

  const unchanged =
    next.length === state.generators.length &&
    next.every((g, i) => g.id === state.generators[i].id);
  if (!unchanged) useGeneratorStore.setState({ generators: next });
};

// ─── tickGenerators helpers ───────────────────────────────────────────────────

function buildAmountsMap(generators: OwnedGenerator[]): Record<GeneratorId, number> {
  const amounts: Record<GeneratorId, number> = { intern: 0, vibe_coder: 0, "10x_dev": 0 };
  for (const g of generators) amounts[g.id] = g.amount;
  return amounts;
}

const NO_DECK = emptyDeck();
/** THE DECK IN FORCE: the player's, or none at all under Bootstrapped, which keeps it to come back to. @see disableManagers */
export const deckNow = (): Deck =>
  (usePrestigeStore.getState().modifiers.disableManagers ? NO_DECK : useGeneratorStore.getState().employeeManagement.deck);

/** Manager tiers for the deck, points to spend: none until employee management is open. */
function deckTiers(): number {
  // (None with the managers gone, and the deck with them. @see deckNow)
  if (usePrestigeStore.getState().modifiers.disableManagers) return 0;
  // And Company Handbook's points, on top of the managers'. @see HANDBOOK_POINTS
  return useInnovationStore.getState().unlocks.employeeManagement?.unlocked ? getManagementTierTotal() + usePrestigeStore.getState().modifiers.culturePoints : 0;
}
/** Each track's tiers, which pace its offers. @see cardAt */
function trackTiers(): Record<Track, number> {
  const { managers } = useInnovationStore.getState();
  return { agile: managers.agile.tier.floor().toNumber(), corpo: managers.corpo.tier.floor().toNumber(), sales: managers.sales.tier.floor().toNumber() };
}

function tickSatisfaction(
  scores: SatisfactionScores,
  work: Record<GeneratorId, number>,
  seconds: number,
  prestige: { satisfactionGainMult: number },
  led: ReturnType<typeof leadersNow>,
): SatisfactionScores {
  // EVERY PART BUT WORK, which the step adds itself: home, leaders, events,
  // the founder's fused lean. @see moralePartsNow
  const parts = moralePartsNow(work, led);
  const satOffsets = Object.fromEntries(
    Object.entries(parts).map(([id, p]) => [id, p.home + p.leaders + p.events + p.founder]),
  ) as Partial<Record<GeneratorId, number>>;
  const driftMult = 1;
  // Culture Capital mandate: multiplies satisfaction recovery speed.
  const mandateSatGain = useValuationStore.getState().getEconomyMultipliers().satisfactionGain;
  return stepSatisfactionScores(
    scores,
    work,
    seconds * prestige.satisfactionGainMult * driftMult * mandateSatGain,
    satOffsets,
  );
}

function accrueGeneratorIncome(
  gen: OwnedGenerator,
  m: GameModifiers,
  out: { money: number; innovation: number },
  ticks: number,
): void {
  const { money, innovation } = calcGeneratorIncome(gen, m, out, ticks);
  useMoneyStore.getState().increaseMoney(money);
  useInnovationStore.getState().increaseInnovation(innovation);
}

/**
 * THE MINUTE AND THE TIME OF DAY the output is worked out for: the wall clock's, but for time away, which is
 * played a chunk at a time at the hours it was away — the dice of those minutes, its days and its nights, not
 * all of it at the minute the game is opened. @see computeOfflineProgress, getEmployeeOutputMults
 */
let outputClock: number | null = null;
export const setOutputClock = (at: number | null): void => { outputClock = at; };
const outputNow = () => outputClock ?? Date.now();

export const useGeneratorStore = create<GeneratorState>()(
  persist(
    (set, get) => {
      const runAutoBuy = (
        em: EmployeeManagementData,
        seconds: number,
      ): EmployeeManagementData => {
        const acc = { ...em.autoBuyAcc };

        for (const gen of get().generators) {
          const rate = get().getAutoBuyRate(gen.id);
          if (rate <= 0 || gen.amount === 0) continue;

          let frac = (acc[gen.id] ?? 0) + rate * seconds;
          const maxIter = 500;
          let iter = 0;
          while (frac >= 1 && iter < maxIter) {
            const cost = getGeneratorCost(gen.id, 1);
            const money = useMoneyStore.getState().money;
            if (money.lt(cost)) break;
            // Nobody is hired without a bed, and nothing is paid for a hire that is not made. @see roomFor
            if (roomFor(gen.id as GeneratorId, get().generators.find((g) => g.id === gen.id)?.amount ?? 0) < 1) break;
            useMoneyStore.getState().spendMoney(cost.toNumber());
            get().increaseGenerator(gen.id, 1);
            frac -= 1;
            iter += 1;
          }
          // What could not be bought is not owed for later: one hire waits, no more — or a stretch short of money
          // or beds would end in all of them at once, whatever the rate.
          acc[gen.id] = iter < maxIter ? Math.min(frac, 1) : frac;
        }

        return { ...em, autoBuyAcc: acc };
      };

      /** Where the AI's meter stood as the player went, while a hidden or unattended game holds it. Not saved. @see holdWhileAway */
      let heldFrom: number | null = null;
      /** Seconds Pivot Weekly has been slotted since its last swap. Not saved. */
      let pivotFor = 0;
      /** Hire to Fire's rule: the share of a free vibe coder owed. Not saved. */
      let vibeOwed = 0;
      /** What a kind's hire price is down to under Hire Freeze's rule: halved each so long it holds. */
      const thaw = (on: boolean) => {
        const since = get().employeeManagement.deck.freezeSince;
        return on && since ? Math.max(culture.FREEZE_LEAST, 0.5 ** (Math.max(0, Date.now() - since) / 1000 / culture.FREEZE_HALVES)) : 1;
      };
      /** Mentorship's rule: what a vibe coder earns a second, before anything, over what an intern does. */
      const payAsVibe = () => {
        const per = (id: GeneratorId) => { const g = GENERATOR_TYPES.find((x) => x.id === id); return g ? g.baseProduction / g.interval : 0; };
        return per("intern") > 0 ? Math.max(1, per("vibe_coder") / per("intern")) : 1;
      };
      const setDeck = (next: Deck) => {
        const deck = culture.freezeClock(next, Date.now());
        if (deck !== get().employeeManagement.deck) set((state) => ({ employeeManagement: { ...state.employeeManagement, deck } }));
      };
      /** Whether a first Ascension is made: the AI families are dealt from then. */
      const ascended = () => useGenerationStore.getState().generation > 1;
      /** A kind's output parts as a breakdown's rows, the sponsor's house rule apart from the cards. @see getOutputParts */
      const partFactors = (id: GeneratorId, coin: "money" | "innovation") => {
        const { cards, map, agents, story } = get().getOutputParts(id);
        const of = coin === "money" ? "output" : "innovation";
        const without = sponsorEffects(id).length ? cultureEffects(deckNow(), id, conditionEffects(id))[of] : 0;
        const sponsor = without > 0 ? get().getCultureEffects(id)[of] / without : 1;
        return [
          { label: "culture and events", mult: sponsor > 0 ? cards[coin] / sponsor : cards[coin] },
          { label: "sponsor", mult: sponsor > 0 ? sponsor : 1 },
          { label: "the map", mult: map[coin] },
          { label: "AI agents", mult: agents[coin] },
          { label: "traits, quests, seals", mult: story[coin] },
        ];
      };
      /** The kinds employed: their own cards are dealt from then. */
      const employs = () => new Set(get().generators.filter((g) => g.amount > 0).map((g) => g.id as GeneratorId));

      return {
        purchaseMode: "single",
        generators: reconcileGeneratorsFromSavedArray([]),
        globalLastTick: Date.now(),
        employeeManagement: defaultEmployeeManagement(),
        satisfactionScores: defaultSatisfactionScores(),

        // The cards, and under them what events left and the sponsor's house rule. @see conditionEffects, sponsorEffects
        getCultureEffects: (id) => cultureEffects(deckNow(), id, [...conditionEffects(id), ...sponsorEffects(id)]),

        getDeckPoints: () => culture.pointsLeft(deckNow(), deckTiers()),

        takeCard: (offer, id) => setDeck(culture.take(get().employeeManagement.deck, offer, id)),
        dealHackathon: () => {
          if (usePrestigeStore.getState().modifiers.disableManagers) return null;
          if (!useInnovationStore.getState().unlocks.employeeManagement?.unlocked) return null;
          const { deck, gain } = culture.hackathonDeal(get().employeeManagement.deck, employs());
          setDeck(deck);
          return gain;
        },

        dealPolicy: () => {
          if (usePrestigeStore.getState().modifiers.disableManagers) return false;
          if (!useInnovationStore.getState().unlocks.employeeManagement?.unlocked) return false;
          const deck = culture.policyDeal(get().employeeManagement.deck, employs());
          if (deck) setDeck(deck);
          return !!deck;
        },
        bankPoint: () => {
          const d = get().employeeManagement.deck;
          setDeck({ ...d, spent: d.spent - 1 });
        },
        loseGenerator: (id, n) => set((state) => ({
          generators: state.generators.map((gen) => (gen.id === id ? { ...gen, amount: Math.max(0, gen.amount - Math.max(0, Math.floor(n))) } : gen)),
        })),

        rerollOffer: (offer) => {
          const d = get().employeeManagement.deck, o = d.offers[offer];
          if (!o) return;
          // A MINUTE'S INNOVATION, doubling each reroll of the offer. @see rerollSeconds
          const price = culture.rerollSeconds(o) * get().getInnovationPerSecond();
          const inv = useInnovationStore.getState();
          if (inv.innovation.lt(price)) return;
          // With no other card to deal, nothing is dealt and nothing charged. @see reroll
          const next = culture.reroll(d, offer, employs(), Math.random, ascended());
          if (next === d) return;
          inv.spendInnovation(price);
          setDeck(next);
        },

        canRerollOffer: (offer) => {
          const d = get().employeeManagement.deck;
          return culture.reroll(d, offer, employs(), Math.random, ascended()) !== d;
        },

        surgeDeck: (now = Date.now()) => setDeck({ ...get().employeeManagement.deck, surgeUntil: now + culture.SURGE_SECONDS * 1000 }),

        shiftClocks: (ms) => {
          const d = get().employeeManagement.deck;
          if (d.surgeUntil || d.freezeSince) setDeck({ ...d, ...(d.surgeUntil ? { surgeUntil: d.surgeUntil + ms } : {}), ...(d.freezeSince ? { freezeSince: d.freezeSince + ms } : {}) });
        },

        buySlot: () => setDeck(culture.buySlot(get().employeeManagement.deck, deckTiers())),

        rankUpCard: (id) => setDeck(culture.rankUp(get().employeeManagement.deck, id, deckTiers())),

        toggleCard: (id) => setDeck(culture.toggleSlot(get().employeeManagement.deck, id)),

        placeCard: (id, at) => setDeck(culture.place(get().employeeManagement.deck, id, at)),

        getOutputParts: (id) => {
          const e = get().getCultureEffects(id);
          // AWAY BUILDING: a desk with nobody at it makes nothing. One here,
          // so the live tick and every readout agree. @see attendance
          const here = attendance(id, get().generators.find((g) => g.id === id)?.amount ?? 0);
          // AT THEIR DESKS: led by a team leader, a café next door. @see deskShare
          const atDesks = deskBonus(id);
          // AT HOME: every need met near it, up to a quarter faster. @see needsBonus
          const atHome = needsBonus(id);
          // THE CARDS' RULES: Crunch Week's days, the Four-Day Week's happy
          // kinds, Mentorship's pay, and the slop's — clean or spilling. @see Rules
          const rules = {
            money: (e.dayOutput !== 1 && isDaytime(outputNow()) ? e.dayOutput : 1) * (e.earnAsVibe ? payAsVibe() : 1)
              * (get().satisfactionScores[id] > culture.HAPPY_AT ? e.happyAttendance : 1),
            innovation: (get().satisfactionScores[id] > culture.HAPPY_AT ? e.happyAttendance : 1) * (slopSpilling() ? e.messInnovation : e.cleanInnovation),
          };
          // THE DICE: Hallucination's cards, rolled this minute. @see hallucination
          const dice = culture.hallucination(get().employeeManagement.deck, outputNow(), e);
          // AND THE WONDERS standing on the map, its R&D labs, and the AI
          // agents running in its racks; and what the broken seals give. @see wonderBonus, labBonus, agentBonus, home/seals
          const map = here * atDesks * atHome;
          return {
            cards: { money: e.output * rules.money * dice.money, innovation: e.innovation * rules.innovation * dice.innovation },
            // And the slop refineries, by how busy they are. @see game/processors
            map: { money: map * wonderBonus("money"), innovation: map * wonderBonus("innovation") * labBonus() * refineryBonus() },
            agents: { money: trainedAgentBonus(), innovation: 1 },
            story: { money: fusionNow().incomeMult * questIncomeMult() * sealsNow().money, innovation: sealsNow().innovation },
          };
        },
        getEmployeeOutputMults: (id) => {
          const { cards, map, agents, story } = get().getOutputParts(id);
          return {
            money: cards.money * map.money * agents.money * story.money,
            innovation: cards.innovation * map.innovation * agents.innovation * story.innovation,
          };
        },

        getEmployeeCostMult: (id) => { const e = get().getCultureEffects(id); return e.hireCost * thaw(e.freezeFalls); },

        getEffectiveSatisfaction: (id) => {
          const m = usePrestigeStore.getState().modifiers;
          return applyEffectiveSatisfaction(get().satisfactionScores[id], m);
        },

        getAutoBuyRate: (id) => {
          // Always Be Hiring, and a leader who is Always Recruiting. @see CARDS, LEADER_PERKS
          const leaders = useInnovationStore.getState().unlocks.leaders?.unlocked ? leadersNow(buildAmountsMap(get().generators)).of[id]?.autoBuy ?? 0 : 0;
          const e = get().getCultureEffects(id);
          // Hire Freeze: nobody hired but by hand.
          if (e.noAutoBuy) return 0;
          // And Always Be Hiring's rule: faster the more there are. @see Rules.autoBuyPer
          const rate = e.autoBuy + leaders + e.autoBuyPer * (get().generators.find((g) => g.id === id)?.amount ?? 0);
          if (rate <= 0) return 0;
          // Founder "Operator" + skill-tree automation modifiers.
          return rate * useFounderStore.getState().autoBuyMult * usePrestigeStore.getState().modifiers.autoBuyMult;
        },

        addGenerator: (gen) =>
          set((state) => {
            const exists = state.generators.find((g) => g.id === gen.id);
            if (exists) return {};
            return { generators: [...state.generators, gen] };
          }),

        /**
         * THE HOUSING GATE LIVES HERE, because this is the one door.
         *
         * Both hiring paths end at this function — `purchaseGenerator` for a
         * manual hire, and `runAutoBuy` (through `tickGenerators`) for an
         * automatic one, which is also what offline progress replays. Gating
         * here covers all three at once; gating in `purchaseGenerator` alone
         * would let auto-buy and every absence walk straight past it.
         *
         * IT CLAMPS RATHER THAN REFUSING. Asked for five when there are beds
         * for two, it hires two. A refusal would make auto-buy stall
         * permanently the moment a player asked for more than they had room
         * for, and the honest answer to "hire as many as you can" is "as many
         * as you can". @see roomFor
         */
        increaseGenerator: (id, count = 1) => {
          const gid = id as GeneratorId;
          const owned = get().generators.find((g) => g.id === id)?.amount ?? 0;
          const take = Math.min(count, roomFor(gid, owned));
          if (take <= 0) return;
          set((state) => ({
            generators: state.generators.map((gen) =>
              gen.id === id ? { ...gen, amount: gen.amount + take } : gen,
            ),
          }));
          // HIRE TO FIRE'S RULE: a vibe coder free with every so many interns, a bed allowing. @see Rules.vibePerIntern
          const free = gid === "intern" ? get().getCultureEffects("intern").vibePerIntern : 0;
          if (free > 0) {
            vibeOwed += take * free;
            const n = Math.floor(vibeOwed);
            vibeOwed -= n;
            if (n > 0) get().increaseGenerator("vibe_coder", n);
          }
        },

        _buildModifiers: (): GameModifiers => {
          const generators = get().generators;
          const totalEmployees = generators.reduce((n, g) => n + g.amount, 0);
          const emUnlocked =
            useInnovationStore.getState().unlocks.employeeManagement
              ?.unlocked ?? false;
          return computeModifiers({
            totalEmployees,
            emUnlocked,
            rawScores: get().satisfactionScores,
            owned: buildAmountsMap(generators),
          });
        },

        tickGenerators: () => {
          const now = Date.now();
          const rawInterval = now - get().globalLastTick;
          // (The computer's clock put back: counted from now, or nothing would be earned till it caught up. @see wakeMapClocks)
          if (rawInterval < 0) { set({ globalLastTick: now }); return; }
          const globalTickInterval = Math.min(rawInterval, MAX_CATCH_UP_MS);
          if (globalTickInterval < 1000) return;

          const seconds = globalTickInterval / 1000;
          const prestige = usePrestigeStore.getState().modifiers;
          // Raw satisfaction evolves normally; Crunch Mode / Enshittify keystones
          // are applied at read time via getEffectiveSatisfaction.
          const emUnlocked =
            useInnovationStore.getState().unlocks.employeeManagement?.unlocked ?? false;
          const amounts = buildAmountsMap(get().generators);

          // ── 1. Team leaders + satisfaction ───────────────────────────────────
          // Compute the new satisfaction scores as a local variable; we pass
          // them directly to computeModifiers below so the modifier snapshot
          // already reflects the updated scores without an intermediate set().
          // LEADERS work once the Talent Agency has opened them, ranking up
          // from their teams' work; morale is felt from the start. @see game/leaders
          const tlStore = useTeamLeadersEmployeesStore.getState();
          const leadersOpen = useInnovationStore.getState().unlocks.leaders?.unlocked ?? false;
          const outputAt = (id: GeneratorId) => satisfactionRevenueMultiplier(applyEffectiveSatisfaction(get().satisfactionScores[id], prestige));
          const led = leadersOpen ? leadersNow(amounts, outputAt) : { of: {}, everyone: 0 };
          if (leadersOpen) {
            tlStore.tickTeamLeaders(seconds, (l) => led.of[l.role]?.xpPerSecond ?? 0);
            // LINKEDOUT: applicants coming and going, and the company's
            // morale remembered for its reputation. @see useLinkedOutStore
            const kinds = get().generators.filter((g) => g.amount > 0);
            const avg = kinds.length ? kinds.reduce((n, g) => n + get().satisfactionScores[g.id], 0) / kinds.length : 0;
            useLinkedOutStore.getState().tick(now, seconds, avg);
          }
          const satisfactionScores = tickSatisfaction(
            get().satisfactionScores,
            workMorale(deckNow()),
            seconds,
            prestige,
            led,
          );

          // ── 2. Build full modifier snapshot ──────────────────────────────────
          // Use the freshly computed satisfaction scores so the snapshot is
          // consistent even though we haven't committed them to state yet.
          const totalEmployees = get().generators.reduce((n, g) => n + g.amount, 0);
          const m = computeModifiers({ totalEmployees, emUnlocked, rawScores: satisfactionScores, owned: amounts });

          // ── 3. AI singularity: the agents running push it. @see singularityRate
          // A LONG GAP WITH THE PAGE OPEN — the machine asleep, the tab frozen — is time away, paid in this one
          // tick: the meter stops at the next quest step, as it does for time away with the page shut. @see holdWhileAway
          // SO IS A HIDDEN TAB, however often the browser lets it tick. And with nobody at it the meter is held the
          // same: at the one step above where it stood as they left, through every tick till they are back. @see presence
          const replayed = awayHeld();
          const away = !replayed && (rawInterval >= AWAY_GAP_MS || pageHidden());
          const held = away || (!replayed && unattended());
          if (held) heldFrom ??= useAiSingularityStore.getState().value;
          else if (!replayed) heldFrom = null;
          if (held) holdWhileAway(awayStopFrom(heldFrom!));
          // (And off the sponsor's clock, which counts play. @see termNow)
          if (away) useSessionStore.getState().noteAway(rawInterval);
          // AND THE SEAPORTS, whose boats move only with the map in view: their last rate, as with the page shut. (Time
          // away replayed pays its own.) @see portIncomePerSecond, computeOfflineProgress
          const portRate = away ? useSessionStore.getState().portIncomePerSecond : 0;
          if (Number.isFinite(portRate) && portRate > 0) useMoneyStore.getState().increaseMoney(portRate * seconds);
          // THE DECK'S WEIGHTS ARE EARNED by the time paid with them in force, played or away: it is all paid by the
          // deck that is slotted, so it all counts for the share, whichever cards were left in. @see weightsEarned
          useGenerationStore.getState().recordPlayed(seconds, culture.weightSources(get().employeeManagement.deck));
          try {
            useAiSingularityStore.getState().tick(seconds);
          } finally {
            if (held) holdWhileAway(null);
          }

          // ── 4. Income accrual (side effects only) ────────────────────────────
          // SLOP, made by each vibe coder at a desk, for the map's tanks to fill by.
          // Happy vibe coders ship cleaner; miserable ones rage-ship. @see vibeSlopMultiplier
          // And their cards: Hackathon Culture ships faster, and dirtier. @see CARDS
          setSlopRate(slopPerCoder(amounts.vibe_coder, m.effectiveScores.vibe_coder ?? 0, get().getCultureEffects("vibe_coder").slop));

          for (const gen of get().generators) {
            if (gen.amount === 0) continue;
            // THE WHOLE of the time, parts of a second with it: the clock is stamped at now, so a part left out
            // was lost for good — a third or a half of a long time away, paid in chunks of a second and a bit.
            const ticks = globalTickInterval / gen.interval;
            accrueGeneratorIncome(gen, m, get().getEmployeeOutputMults(gen.id), ticks);
          }

          // ── 5. Auto-buy ───────────────────────────────────────────────────────
          // runAutoBuy calls increaseGenerator (its own set() calls) — must run
          // before we read generators for the lastTick stamp below.
          const em = runAutoBuy(get().employeeManagement, seconds);
          // ── 6. Offers: each track whose tiers have reached its next card deals one. @see deal
          let employeeManagement = emUnlocked && !prestige.disableManagers ? { ...em, deck: culture.deal(em.deck, trackTiers(), employs(), Math.random, ascended()) } : em;
          // Self-Improving's surge, over. @see surgeDeck
          if (employeeManagement.deck.surgeUntil && now >= employeeManagement.deck.surgeUntil) {
            employeeManagement = { ...employeeManagement, deck: { ...employeeManagement.deck, surgeUntil: null } };
          }
          // ── 7. Pivot Weekly: another slotted card swapped for one out. @see PIVOT_SECONDS
          if (get().getCultureEffects("intern").pivot) {
            pivotFor += seconds;
            if (pivotFor >= culture.PIVOT_SECONDS) {
              pivotFor = 0;
              employeeManagement = { ...employeeManagement, deck: culture.pivot(employeeManagement.deck) };
            }
          } else pivotFor = 0;
          // Hire Freeze's clock, started and stopped as its card comes and goes. @see freezeClock
          const clocked = culture.freezeClock(employeeManagement.deck, now);
          if (clocked !== employeeManagement.deck) employeeManagement = { ...employeeManagement, deck: clocked };

          // ── Commit all four mutations in a single set() call ─────────────────
          // Read generators NOW (after auto-buy) so purchased units are preserved.
          // (THE LIST LEFT AS IT IS: each kind was stamped with the second here, a stamp nothing reads, and for it
          // the list was a new one every second — every panel that shows the staff drawn again in the one frame.
          // Morale too, where no score has moved.)
          const before = get().satisfactionScores;
          const moved = (Object.keys(satisfactionScores) as GeneratorId[]).some((id) => satisfactionScores[id] !== before[id]);
          set({ globalLastTick: now, satisfactionScores: moved ? satisfactionScores : before, employeeManagement });

          syncUnlockedGenerators();
          syncAvailableUpgrades();

          // ── 6. Valuation accrual ──────────────────────────────────────────────
          // getValuationPerSecond() is the single source of truth — includes all
          // active multipliers so the toolbar always matches actual accrual.
          const valuationGain = get().getValuationPerSecond() * seconds;
          if (valuationGain > 0) useValuationStore.getState().increaseValuation(valuationGain);

        },

        purchaseGenerator: (id: string, amount = 1) => {
          // BEDS BEFORE MONEY, and this order is the whole point. The clamp in
          // `increaseGenerator` keeps the count honest, but this function
          // charges FIRST and increases after — so without this check a player
          // at capacity would pay full price for employees who never arrive.
          // @see increaseGenerator
          const owned = get().generators.find((g) => g.id === id)?.amount ?? 0;
          if (roomFor(id as GeneratorId, owned) < amount) return;

          const cost = getGeneratorCost(id, amount);
          const moneyState = useMoneyStore.getState();

          if (moneyState.money.gte(cost)) {
            moneyState.spendMoney(cost.toNumber());
            get().increaseGenerator(id, amount);
            syncUnlockedGenerators();
            syncAvailableUpgrades();
          }
        },

        getGeneratorMoneyPerSecond: (id, units) => {
          const gen = get().generators.find((g) => g.id === id);
          if (!gen || units <= 0) return 0;
          const m = get()._buildModifiers();
          const out = get().getEmployeeOutputMults(id);
          return calcGeneratorPerSecond(gen, m, out, units).money;
        },
        // Sum each generator's full-chain output (single source of truth: the
        // employee-tab popovers and this getter stay in lockstep).
        getMoneyPerSecond: () =>
          get().generators.reduce(
            (sum, gen) =>
              sum + get().getGeneratorMoneyPerSecond(gen.id, gen.amount),
            0,
          ),

        getMoneyBreakdown: (kind) => {
          const m = get()._buildModifiers();

          const globals = [
            {
              label: "Innovation's boost",
              mult: m.innovationCurve,
              modKey: "innovationCurve",
            },
            { label: "Managers", mult: m.managerMoney, modKey: "managerMoney" },
            {
              label: "Board mandates",
              mult: m.mandateMoney,
              modKey: "mandateMoney",
            },
            { label: "Vape juice", mult: m.juiceMoney, modKey: "juiceMoney" },
            {
              label: "Per employee",
              mult: m.headcountMoney,
              modKey: "headcountMoney",
            },
            {
              label: "Skill tree",
              mult: m.prestigeMoney * m.prestigeEmployeeOutput,
              modKey: "skillTreeMoney",
            },
            { label: "Founder", mult: m.founderGlobalMoney, modKey: "founderGlobalMoney" },
          ];

          const perGenerator = get()
            .generators.filter((g) => (kind ? g.id === kind : g.amount > 0))
            .map((gen) => {
              return {
                id: gen.id,
                name: gen.name,
                amount: gen.amount,
                perUnit: get().getGeneratorMoneyPerSecond(gen.id, 1),
                total: get().getGeneratorMoneyPerSecond(gen.id, gen.amount),
                factors: [
                  { label: "upgrades", mult: gen.multiplier },
                  ...partFactors(gen.id, "money"),
                  {
                    label: "morale",
                    mult: m.satisfactionRevenue[gen.id] ?? 1,
                    modKey: `satisfactionRevenue.${gen.id}`,
                  },
                  { label: "leader", mult: (m.teamLeaderEmpRoleRevenue[gen.id] ?? 1) * (m.teamLeaderLegacyRevenue[gen.id] ?? 1), modKey: `leader.${gen.id}` },
                  { label: "founder", mult: m.founderMoney[gen.id] ?? 1 },
                  { label: "AGI-Pilled", mult: gen.id === "intern" ? m.prestigeInternOutput : 1 },
                ],
              };
            });

          return { total: get().getMoneyPerSecond(), globals, perGenerator };
        },

        getGeneratorInnovationPerSecond: (id, units) => {
          const gen = get().generators.find((g) => g.id === id);
          if (!gen || units <= 0) return 0;
          const m = get()._buildModifiers();
          const out = get().getEmployeeOutputMults(id);
          return calcGeneratorPerSecond(gen, m, out, units).innovation;
        },
        getInnovationPerSecond: () =>
          get().generators.reduce(
            (sum, gen) =>
              sum + get().getGeneratorInnovationPerSecond(gen.id, gen.amount),
            0,
          ),

        getInnovationBreakdown: (kind) => {
          const m = get()._buildModifiers();

          const globals = [
            {
              label: "Innovation's boost",
              mult: m.innovationCurve,
              modKey: "innovationCurve",
            },
            {
              label: "Managers",
              mult: m.managerInnovation,
              modKey: "managerInnovation",
            },
            {
              label: "Board mandates",
              mult: m.mandateInnovation,
              modKey: "mandateInnovation",
            },
            {
              label: "Vape juice",
              mult: m.juiceInnovation,
              modKey: "juiceInnovation",
            },
            {
              label: "Intern morale",
              mult: m.internIpsMult,
              modKey: "internIpsMult",
            },
            {
              label: "Skill tree",
              mult: m.prestigeInnovation * m.prestigeEmployeeOutput,
              modKey: "skillTreeInnovation",
            },
          ];

          const perGenerator = get()
            .generators.filter((g) => (kind ? g.id === kind : g.amount > 0))
            .map((gen) => {
              return {
                id: gen.id,
                name: gen.name,
                amount: gen.amount,
                perUnit: get().getGeneratorInnovationPerSecond(gen.id, 1),
                total: get().getGeneratorInnovationPerSecond(
                  gen.id,
                  gen.amount,
                ),
                factors: [
                  { label: "upgrades", mult: gen.innovationMultiplier },
                  ...partFactors(gen.id, "innovation"),
                  { label: "leader", mult: (m.teamLeaderEmpRoleIps[gen.id] ?? 1) * (m.teamLeaderLegacyIps[gen.id] ?? 1), modKey: `leader.innovation.${gen.id}` },
                  {
                    label: "founder",
                    mult: m.founderInnovation[gen.id] ?? 1,
                  },
                  { label: "AGI-Pilled", mult: gen.id === "intern" ? m.prestigeInternOutput : 1 },
                ],
              };
            });

          return {
            total: get().getInnovationPerSecond(),
            globals,
            perGenerator,
          };
        },

        getValuationBreakdown: () => {
          const mps = get().getMoneyPerSecond();
          const m = get()._buildModifiers();

          // Mirror of the accrual in tickGenerators: a sub-linear function of $/sec,
          // scaled by board (sales), intern satisfaction, founder, and skill-tree modifiers.
          const base = Math.pow(Math.max(1, mps), VALUATION_EXP) * VALUATION_SCALE;
          const factors = [
            {
              label: "Sales managers",
              mult: m.managerSalesValuation,
              modKey: "managerSalesValuation",
            },
            {
              label: "Founder",
              mult: m.founderValuation,
              modKey: "founderValuation",
            },
            {
              label: "Skill tree",
              mult: m.prestigeValuation,
              modKey: "prestigeValuation",
            },
            {
              label: "Vape shop",
              mult: m.juiceValuation,
              modKey: "juiceValuation",
            },
            // The wonders on the map. @see wonderBonus
            { label: "Wonders", mult: wonderBonus("valuation") },
            // The content farms, by how busy they are. @see game/processors
            { label: "Content farms", mult: contentFarmBonus() },
            // Yachts at a port's pontoon. @see world/boats/trade
            { label: "Yachts in port", mult: yachtValuation() },
          ];
          const total = factors.reduce((acc, f) => acc * f.mult, base);
          return { total, base, mps, factors };
        },
        getValuationPerSecond: () => get().getValuationBreakdown().total,

        setPurchaseMode: (purchaseMode) => set({ purchaseMode }),

        reset: () => {
          localStorage.removeItem(EMPLOYEE_MGMT_STORAGE_KEY);
          useGeneratorStore.persist.clearStorage();
          useTeamLeadersEmployeesStore.getState().reset();
          set({
            generators: reconcileGeneratorsFromSavedArray([]),
            globalLastTick: Date.now(),
            employeeManagement: defaultEmployeeManagement(),
            satisfactionScores: defaultSatisfactionScores(),
          });
        },
      };
    },
    {
      name: GENERATOR_PERSIST_KEY,
      storage: createJSONStorage(() => generatorStateStorage),
      partialize: (state) => ({
        generators: state.generators,
        employeeManagement: state.employeeManagement,
        satisfactionScores: state.satisfactionScores,
        purchaseMode: state.purchaseMode,
        moraleScale: MORALE_SCALE,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<{
          generators: OwnedGenerator[];
          employeeManagement: EmployeeManagementData;
          satisfactionScores: SatisfactionScores;
          purchaseMode: "single" | "max";
          moraleScale: number;
        }> | null;
        if (!p) return current;
        // A save from before Morale: its scores on ±100, brought to ±40.
        const scale = p.moraleScale === MORALE_SCALE ? 1 : TO_MORALE;
        const mergedScores = p.satisfactionScores
          ? {
              intern: clampPersistedScore(p.satisfactionScores.intern, scale),
              vibe_coder: clampPersistedScore(p.satisfactionScores.vibe_coder, scale),
              "10x_dev": clampPersistedScore(p.satisfactionScores["10x_dev"], scale),
            }
          : current.satisfactionScores;
        return {
          ...current,
          generators: p.generators
            ? reconcileGeneratorsFromSavedArray(p.generators)
            : current.generators,
          employeeManagement: p.employeeManagement
            ? normalizeEmployeeManagement(p.employeeManagement)
            : current.employeeManagement,
          satisfactionScores: mergedScores,
          purchaseMode: p.purchaseMode === "max" ? "max" : "single",
        };
      },
    },
  ),
);

// Re-sync the buildable roster whenever the chosen founder changes (e.g. the
// Agentic Delusionist restricting it to vibe coders, or a reset clearing it).
// One-directional dependency (generators → founder) avoids an import cycle.
useFounderStore.subscribe((s, prev) => {
  // A COMPANY FOUNDED: its clocks start now. They were last stamped at the sale, and the time on the founding
  // screens since was paid as income to the interns a new company starts with. @see resetRunStores
  if (s.selectedFounderId && !prev.selectedFounderId) {
    const now = Date.now();
    useGeneratorStore.setState({ globalLastTick: now });
    useInnovationStore.setState({ globalLastTick: now });
  }
  syncUnlockedGenerators();
});

// The map's systems read the deck from here. @see cultureNow
setDeckReader(deckNow);

// THE JOURNAL: every card offered or owned, the moment it is. @see GenerationState.discovered
const discoverFrom = (d: Deck) => useGenerationStore.getState().discover([...(Object.keys(d.ranks) as CardId[]), ...d.offers.flatMap((o) => o.cards)]);
discoverFrom(useGeneratorStore.getState().employeeManagement.deck);
useGeneratorStore.subscribe((s, prev) => {
  if (s.employeeManagement.deck !== prev.employeeManagement.deck) discoverFrom(s.employeeManagement.deck);
});
