// Returns how many generators you can afford
import { roomFor } from "../game/housing";
import { projectGateOpen } from "../game/projects";
import Decimal from "break_infinity.js";
import { dev10xSatisfactionExponentDelta } from "../game/satisfaction";
import {
  GENERATOR_TYPES,
  GeneratorId,
  MIN_GENERATOR_COST_EXPONENT,
  OwnedGenerator,
  useGeneratorStore,
} from "../state/generators.store";
import { useFounderStore } from "../state/founder.store";
import { useInnovationStore } from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { computeHireCostMultipliers } from "../game/modifiers";
import { card, cultureEffects, inForce, type CardId } from "../game/culture";
import { cultureNow } from "../game/culture-now";
import type { Upgrade } from "../state/upgrades.store";
import { formatCurrency } from "./money-utils";

/** A CHANGE TO A KIND'S HIRE PRICE not made yet, to be priced before it is: an upgrade's, or a culture card's. */
type HireChange = {
  /** A factor on the price. */
  multiplier?: number;
  /** An upgrade's points on the cost exponent, held to its floor as the upgrade is. @see applyUpgradeEffect */
  exponent?: number;
  /** A card's points on the price curve, on top of it. */
  curve?: number;
};

function effectiveCostExponent(generator: OwnedGenerator, id: string, change: HireChange = {}): number {
  let raw = generator.costExponent;
  if (change.exponent) raw = Math.max(MIN_GENERATOR_COST_EXPONENT, raw + change.exponent);
  if (
    id === "10x_dev" &&
    useInnovationStore.getState().unlocks.employeeManagement?.unlocked
  ) {
    const score = useGeneratorStore.getState().getEffectiveSatisfaction("10x_dev");
    raw += dev10xSatisfactionExponentDelta(score);
  }
  // Founder "Bootstrapper": leaner cost scaling (compounds at high counts).
  raw -= useFounderStore.getState().costExponentReduction;
  // And the culture deck: Hire to Fire flattens it, Always Be Hiring steepens it. @see CARDS
  raw += cultureNow(id as GeneratorId).costCurve + (change.curve ?? 0);
  return Math.max(MIN_GENERATOR_COST_EXPONENT, raw);
}

/**
 * HOW MUCH MORE EACH HIRE COSTS than the one before, as charged now and after an upgrade's points on it: morale, the
 * founder and the deck counted in. For a kind not on the books yet, as it would come. @see priceRise
 */
export function hireRise(id: GeneratorId, points = 0): { now: number; after: number } {
  const gen = useGeneratorStore.getState().generators.find((g) => g.id === id)
    ?? { ...GENERATOR_TYPES.find((g) => g.id === id)!, amount: 0, multiplier: 1, costMultiplier: 1, innovationMultiplier: 1, lastTick: 0 };
  return { now: effectiveCostExponent(gen, id), after: effectiveCostExponent(gen, id, { exponent: points }) };
}

/** What the next hire's price is made of, past its first price and its rise: the kind's upgrades, and everything else together. */
export function hireFactors(gen: OwnedGenerator): { upgrades: number; others: number } {
  const bare = new Decimal(hireRise(gen.id).now).pow(gen.amount).times(gen.cost).times(gen.costMultiplier);
  return { upgrades: gen.costMultiplier, others: getGeneratorCost(gen.id).div(bare).toNumber() };
}

export const getGeneratorCost = (id: string, amount: number = 1, change: HireChange = {}): Decimal => {
  const { generators } = useGeneratorStore.getState();
  const generator = generators.find((g) => g.id === id);
  if (!generator) return new Decimal(0);

  const baseCost = new Decimal(generator.cost);
  const exponent = new Decimal(effectiveCostExponent(generator, id, change));
  const costMultiplier = new Decimal(generator.costMultiplier).times(change.multiplier ?? 1);
  const currentAmount = new Decimal(generator.amount);

  const totalCost = baseCost
    .times(costMultiplier)
    .times(exponent.pow(currentAmount))
    .times(exponent.pow(amount).minus(1))
    .div(exponent.minus(1));

  const genState = useGeneratorStore.getState();
  const m = genState._buildModifiers();
  const employeeCostMult = genState.getEmployeeCostMult(id as GeneratorId);
  const { prestige: hireCostMult, juiceReduction, tlMult } = computeHireCostMultipliers(
    m.teamLeaderEmpGlobalHireCostMult,
    m.teamLeaderEmpRoleHireCostMult[id] ?? 1,
  );

  return totalCost.times(employeeCostMult).times(hireCostMult).times(1 - juiceReduction).times(tlMult);
};

/** A kind's next hire's price: as it is, and as it would be. */
export type NextHire = { id: GeneratorId; now: Decimal; after: Decimal };

/** The next hire's price before and after a change, for a kind on the books — or null, if it does not move it. */
function nextHire(id: GeneratorId, change: HireChange): NextHire | null {
  if (!useGeneratorStore.getState().generators.some((g) => g.id === id)) return null;
  const now = getGeneratorCost(id), after = getGeneratorCost(id, 1, change);
  // (Off by a rounding is not a change.)
  return after.div(now).minus(1).abs().lt(1e-6) ? null : { id, now, after };
}

/**
 * WHAT AN UPGRADE DOES TO THE NEXT HIRE'S PRICE, each kind it moves, at the
 * headcount there is: the cost exponent is raised to the whole of it, so
 * "+0.1" at a hundred and fifty interns is their price a million times over —
 * which the points alone do not say.
 */
export function hiresAfterUpgrade(upgrade: Pick<Upgrade, "effects">): NextHire[] {
  const changes = new Map<GeneratorId, Required<Pick<HireChange, "multiplier" | "exponent">>>();
  for (const { genId, changes: list } of upgrade.effects) {
    const c = changes.get(genId) ?? { multiplier: 1, exponent: 0 };
    for (const e of list) {
      if (e.type === "costMultiplier") c.multiplier *= e.value;
      else if (e.type === "costExponent") c.exponent += e.delta;
    }
    changes.set(genId, c);
  }
  return [...changes].flatMap(([id, c]) => nextHire(id, c) ?? []);
}

/**
 * WHAT A CULTURE CARD NOT IN FORCE WOULD DO to the next hire's price, slotted
 * at a rank, with any set it completes: the kind it moves the most, or null.
 */
export function hireAfterCard(id: CardId, rank: number): NextHire | null {
  const { generators, employeeManagement: { deck } } = useGeneratorStore.getState();
  if (inForce(deck).includes(id)) return null;
  const e = card(id).ranks[Math.min(rank, 2) - 1];
  if (e.costCurve === undefined && e.hireCost === undefined) return null;
  const slotted = { ...deck, slotted: [...deck.slotted, id], ranks: { ...deck.ranks, [id]: rank } };
  const moved = generators.flatMap((g) => {
    const was = cultureEffects(deck, g.id), will = cultureEffects(slotted, g.id);
    return nextHire(g.id, { multiplier: will.hireCost / was.hireCost, curve: will.costCurve - was.costCurve }) ?? [];
  });
  const by = (h: NextHire) => Math.abs(Decimal.log10(h.after.div(h.now)));
  return moved.reduce<NextHire | null>((most, h) => (!most || by(h) > by(most) ? h : most), null);
}

/** A next hire's prices as a row says them: "$179 → $1.72e+8". */
export const priceMove = (h: NextHire): string => `${formatCurrency(h.now)} → ${formatCurrency(h.after)}`;

/** What the last `amount` hired would cost to hire again, once gone: their own prices, not the next hire's. @see POACHING */
export const getRehireCost = (id: string, amount: number): Decimal => {
  const generator = useGeneratorStore.getState().generators.find((g) => g.id === id);
  if (!generator) return new Decimal(0);
  const n = Math.min(amount, generator.amount);
  return getGeneratorCost(id, n).div(new Decimal(effectiveCostExponent(generator, id)).pow(n));
};

/**
 * As many as can be hired NOW: as many as the money pays for, and never more
 * than there are beds for — the housing gate would take only that many, and
 * charging for the rest, or offering them, is the max button lying.
 * @see roomFor, increaseGenerator
 */
export const getMaxAffordableAmountAndCost = (
  id: string
): { amount: number; cost: Decimal } => {
  const best = maxForMoney(id);
  const owned = useGeneratorStore.getState().generators.find((g) => g.id === id)?.amount ?? 0;
  const room = roomFor(id as GeneratorId, owned);
  if (best.amount <= room) return best;
  const amount = Math.max(0, Math.floor(room));
  return { amount, cost: amount > 0 ? getGeneratorCost(id, amount) : new Decimal(0) };
};

/** As many as the money pays for, beds aside. */
const maxForMoney = (
  id: string
): { amount: number; cost: Decimal } => {
  const genState = useGeneratorStore.getState();
  const { generators } = genState;
  const m = genState._buildModifiers();
  const employeeCostMult = genState.getEmployeeCostMult(id as GeneratorId);
  const { prestige: hireCostMult, juiceReduction, tlMult } = computeHireCostMultipliers(
    m.teamLeaderEmpGlobalHireCostMult,
    m.teamLeaderEmpRoleHireCostMult[id] ?? 1,
  );
  const juiceHireMult = 1 - juiceReduction;
  const money = useMoneyStore
    .getState()
    .money.div(employeeCostMult)
    .div(hireCostMult)
    .div(juiceHireMult)
    .div(tlMult);
  const generator = generators.find((g) => g.id === id);
  if (!generator)
    return {
      amount: 0,
      cost: new Decimal(0),
    };

  const baseCost = new Decimal(generator.cost);
  const exponent = new Decimal(effectiveCostExponent(generator, generator.id));
  const costMultiplier = new Decimal(generator.costMultiplier);
  const currentAmount = new Decimal(generator.amount);

  if (exponent.eq(1)) {
    // Linear cost: total = baseCost * n
    const amount = money.div(baseCost).floor().toNumber();
    const cost = baseCost.times(amount).times(employeeCostMult).times(hireCostMult).times(juiceHireMult).times(tlMult);
    return { amount, cost };
  }

  // General case
  const affordableExponent = money
    .times(exponent.minus(1))
    .div(baseCost.times(costMultiplier).times(exponent.pow(currentAmount)))
    .plus(1);

  if (affordableExponent.lte(1)) {
    return {
      amount: 0,
      cost: new Decimal(0),
    };
  }

  const amount = Math.floor(
    Decimal.log(affordableExponent, exponent.toNumber())
  );

  // Total cost formula for geometric progression:
  // total = baseCost * multiplier * (e^current * (e^n - 1)) / (e - 1)
  const totalCost = baseCost
    .times(costMultiplier)
    .times(
      exponent
        .pow(currentAmount)
        .times(exponent.pow(amount).minus(1))
        .div(exponent.minus(1))
    )
    .times(employeeCostMult)
    .times(hireCostMult)
    .times(juiceHireMult)
    .times(tlMult);

  return { amount, cost: totalCost };
};

export const getUnlockedGeneratorIds = (
  generators: OwnedGenerator[]
): GeneratorId[] => {
  // Founder "Agentic Delusionist": only one generator is buildable at all.
  const only = useFounderStore.getState().onlyGenerator;
  if (only) return [only];

  const ownedMap = Object.fromEntries(generators.map((g) => [g.id, g.amount]));
  const unlocked: GeneratorId[] = [];

  for (const gen of GENERATOR_TYPES) {
    const conditions = gen.unlockConditions ?? [];
    const satisfied = conditions.every((cond) => {
      const owned = ownedMap[cond.requiredId] ?? 0;
      return owned >= cond.requiredAmount;
    });

    // AND ITS PROJECT BUILT, where one opens it — but never taken from a
    // company that already employs some: the roster drops anything locked,
    // and nobody's vibe coders should vanish for want of a studio. @see projectGateOpen
    const owned = ownedMap[gen.id] ?? 0;
    if (owned > 0 || ((conditions.length === 0 || satisfied) && projectGateOpen(gen.id))) {
      unlocked.push(gen.id);
    }
  }

  return unlocked;
};
