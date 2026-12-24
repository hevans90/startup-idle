import Decimal from "break_infinity.js";
import { FOUNDERS, founderOf } from "./founders.catalog";
import { useMoneyStore } from "../state/money.store";
import { useAgentsStore } from "../state/agents.store";
import { ROGUE_FROM } from "./natures";
import { useAiSingularityStore } from "../state/ai-singularity.store";
import { resetRunStores } from "../simulation/reset-game-stores";
import { exitsMade, useExitsStore } from "../state/exits.store";
import { useGenerationStore } from "../state/generation.store";
import { useFounderStore } from "../state/founder.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useSessionStore } from "../state/session.store";
import { useValuationStore } from "../state/valuation.store";
import { computeEquityMultipliers } from "./modifiers";
import { sponsorSaleMult } from "./sponsors";
import { termBonusNow } from "./term-sheets";

/** WHAT THE LAST DUE DILIGENCE MADE OF THE COMPANY, on a sale's Equity: 1 before any. @see world/events/defs/diligence */
const diligenceNow = () => useSessionStore.getState().diligence ?? 1;

/**
 * Company Acquisition (prestige) economics. You "sell" the company once you've
 * built enough total accrued valuation, banking permanent Equity scaled with
 * diminishing returns, then start a fresh company keeping only your Equity +
 * skill tree. Constants are tunable; the UI previews the exact payout.
 */

/** Minimum accrued valuation before an acquisition offer is available. */
export const ACQUISITION_THRESHOLD = 1000;
/** Equity granted exactly at the threshold — enough for ~5 starter nodes
 * (the first five nodes cost 1+2+3+4+5 = 15). */
export const EQUITY_BASE = 15;
/** Diminishing-returns exponent on (accrued / threshold). */
export const EQUITY_EXP = 0.5;

/**
 * THE TOWN'S BONUS on a sale: a company that built a good town sells for
 * more. The map says how much through a registered reader — houses grown,
 * services, wonders — and with no map registered there is none.
 * @see setTownBonusReader, townBonusOf
 */
let townBonus: (() => number) | null = null;

/** Tell the acquisition how to ask the map for its bonus; returns a function that stops it. */
export function setTownBonusReader(read: () => number): () => void {
  townBonus = read;
  return () => { if (townBonus === read) townBonus = null; };
}

/** The town's bonus as a share, 0 to `TOWN_BONUS_CAP`. */
export const townBonusNow = (): number => Math.max(0, Math.min(TOWN_BONUS_CAP, townBonus?.() ?? 0));

/** The most a town adds to a sale. */
export const TOWN_BONUS_CAP = 0.5;

/**
 * Equity an acquisition would pay for a given total accrued valuation.
 * `floor(BASE · (accrued / THRESHOLD)^EXP)`, zero below the threshold.
 */
export function equityForAccrued(accrued: Decimal): Decimal {
  if (accrued.lt(ACQUISITION_THRESHOLD)) return new Decimal(0);
  // Clamp before toNumber() — break_infinity Decimals beyond ~1.8e308 would
  // produce Infinity, which propagates through Math.pow and Math.floor,
  // yielding Infinity equity and making all skill-tree nodes appear free.
  const ratio = Math.min(accrued.div(ACQUISITION_THRESHOLD).toNumber(), 1e200);
  const eq = computeEquityMultipliers();
  const mandateEquityBoost = useValuationStore.getState().getEconomyMultipliers().equityBoost;
  return new Decimal(
    // The sponsor's stake comes off the top. @see sponsorSaleMult
    Math.floor(EQUITY_BASE * Math.pow(ratio, EQUITY_EXP) * eq.prestige * (1 + eq.juice) * mandateEquityBoost * (1 + townBonusNow()) * (1 + termBonusNow()) * sponsorSaleMult() * diligenceNow()),
  );
}

/**
 * Inverse of {@link equityForAccrued}: the total accrued valuation needed for an
 * acquisition offer of `targetEquity` (accounting for the equity multiplier).
 * Used to show progress toward the next Equity point.
 */
export function accruedForEquity(targetEquity: number): Decimal {
  if (targetEquity <= 0) return new Decimal(0);
  const eq = computeEquityMultipliers();
  const mandateEquityBoost = useValuationStore.getState().getEconomyMultipliers().equityBoost;
  const ratio = Math.pow(
    targetEquity / (EQUITY_BASE * eq.prestige * (1 + eq.juice) * mandateEquityBoost * (1 + townBonusNow()) * (1 + termBonusNow()) * sponsorSaleMult() * diligenceNow()),
    1 / EQUITY_EXP,
  );
  return new Decimal(ACQUISITION_THRESHOLD * ratio);
}

/** Equity the player would earn if they acquired right now. */
export function pendingEquity(): Decimal {
  return equityForAccrued(useValuationStore.getState().accruedThisRun);
}

/** Whether an acquisition offer is currently available (worth ≥ 1 Equity). */
export function canAcquire(): boolean {
  return pendingEquity().gt(0);
}

/** The founders that sales have opened so far, by id. @see UnlockCondition */
const foundersOpen = (): string[] => {
  const made = exitsMade(usePrestigeStore.getState().exits), best = useExitsStore.getState().bestExitValuation;
  return FOUNDERS.filter((f) => f.unlockCondition?.check(made, best)).map((f) => f.id);
};

/**
 * Accept the acquisition offer: bank the Equity, then soft-reset the run
 * (founder cleared → the app drops back to founder-select for the next
 * company; prestige + skill tree are preserved). No-op if not eligible.
 * Returns the Equity banked (0 if it didn't fire).
 */
function executeAcquisition(equityMultiplier = 1, forced = false): Decimal {
  const gain = pendingEquity();
  if (gain.lte(0) && !forced) return new Decimal(0);

  const founderId = useFounderStore.getState().selectedFounderId;
  if (!founderId) return new Decimal(0);

  const accrued = useValuationStore.getState().accruedThisRun;
  const equityGain = equityMultiplier !== 1 ? gain.mul(equityMultiplier).floor() : gain;
  const before = foundersOpen();
  useExitsStore.getState().recordExit(founderId, accrued.toNumber());
  usePrestigeStore.getState().bankAcquisition(equityGain);
  // Told once, as the next company is founded. (A fire sale has had its own screen. @see FireSaleScreen)
  useExitsStore.getState().setSale(forced ? null : {
    founder: founderId, valuation: accrued.toNumber(), equity: equityGain.toNumber(),
    opened: foundersOpen().filter((id) => !before.includes(id)),
  });

  // One more company this generation: the singularity keeps more of itself. @see afterSale
  useGenerationStore.getState().recordSale(founderId, equityGain.toNumber());
  resetRunStores();
  // A ROGUE lasts its one company. @see failShutdown
  if (useGenerationStore.getState().nature?.id === "rogue") useGenerationStore.setState({ nature: null });
  return equityGain;
}

/** What a fire sale pays: this share of the Equity the company would sell for. @see failShutdown */
export const FIRE_SALE = 0.25;

/** WHAT A FIRE SALE NOW WOULD TAKE: the company as it stands, read before anything is reset. @see FireSaleScreen */
export type FireSale = { founder: string; valuation: Decimal; money: Decimal; agents: number; equity: Decimal; worth: Decimal; meter: number };
export function fireSaleNow(): FireSale {
  const worth = pendingEquity();
  const id = useFounderStore.getState().selectedFounderId;
  return {
    founder: founderOf(id)?.name ?? "",
    valuation: useValuationStore.getState().accruedThisRun,
    money: useMoneyStore.getState().money,
    agents: useAgentsStore.getState().agents,
    equity: worth.mul(FIRE_SALE).floor(),
    worth,
    meter: useAiSingularityStore.getState().value,
  };
}

/**
 * A SHUTDOWN FAILED: the AI sells the company out from under you, for a
 * quarter of what it would fetch, whatever it would fetch — and the next
 * company's AI is the Rogue. @see HoldLine, game/natures
 */
export function failShutdown(): Decimal {
  useAiSingularityStore.setState({ value: ROGUE_FROM });
  const gain = executeAcquisition(FIRE_SALE, true);
  useGenerationStore.setState({ nature: { id: "rogue", level: 3 } });
  return gain;
}

/**
 * AN ACQUIRER AT THE DOOR: a premium on top of the offer for a sale agreed
 * while the offer is on the table — the run's climax as a decision, take it
 * now or hold out for a bigger company. Live state, set by the offer event and
 * gone when it lapses. @see world/events "offer"
 */
export const OFFER_PREMIUM = 1.25;
/** The premium the next acquirer offers. */
export const offerPremium = () => OFFER_PREMIUM;
let premium: { mult: number; until: number } | null = null;
export function setOfferPremium(mult: number, until: number): void { premium = { mult, until }; }
export function clearOfferPremium(): void { premium = null; }
/** The premium's deadline moved on by a pause. @see shiftClocks */
export function shiftOfferPremium(ms: number): void { if (premium) premium = { ...premium, until: premium.until + ms }; }
/** The premium a sale agreed now would carry: 1 for none. */
export function offerPremiumNow(now = Date.now()): number {
  return premium && now < premium.until ? premium.mult : 1;
}
/** When the premium on the table lapses, ms since the epoch, or null for none. */
export const offerPremiumUntil = (now = Date.now()) => (premium && now < premium.until ? premium.until : null);

/**
 * THE SALE'S CONFIRMATION ASKED FOR from the map, kept a moment for an
 * Acquisition tab not yet shown: it takes it as it is put up, once. Left
 * longer than `SALE_ASK_MS` it is dropped, so a tab opened later asks nothing.
 * @see answerOffer, AcquisitionTab
 */
export const SALE_ASK_MS = 5000;
let saleAsked: number | null = null;
export function askSaleConfirm(now = Date.now()): void { saleAsked = now; }
/** Whether it was asked for just now; and no longer, having been taken. */
export function takeSaleAsk(now = Date.now()): boolean {
  const asked = saleAsked !== null && now - saleAsked <= SALE_ASK_MS;
  saleAsked = null;
  return asked;
}

/**
 * Accept the acquisition offer: bank the Equity, then soft-reset the run —
 * with an acquirer's premium, if one is on the table. No-op if not eligible.
 * Returns the Equity banked (0 if it didn't fire).
 */
export function performAcquisition(): Decimal {
  const mult = offerPremiumNow();
  premium = null;
  return executeAcquisition(mult);
}

