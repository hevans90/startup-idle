/**
 * What a building costs to put down.
 *
 * The map is the other half of the loop: what stands on it earns, and changing
 * it costs. Without a price, placing housing is a click and the only question
 * is where — with one, it is a decision about when.
 *
 * HOUSING IS ONE LOT A KIND, priced off the beds it holds and what the people
 * in them cost to hire; it grows from there, by the needs met near it.
 * @see world/agents/services
 */
import { giftNow } from "./natures";
import { ALONGSIDE, classOf } from "../world/boats/classes";
import { hardwareMult } from "../world/boats/trade";
import Decimal from "break_infinity.js";

import { hasLots, housedBy } from "./housing";
import { isAiBuilding, structureDef } from "../world/structures/def";
import { useGeneratorStore, type GeneratorId } from "../state/generators.store";
import { useMoneyStore } from "../state/money.store";
import { getGeneratorCost } from "../utils/generator-utils";
import { labsBuilt, landFarmsBuilt, processorsBuilt } from "./projects";
import { racksBuilt } from "./agents";
import { founderIs } from "./founder-rules";
import { fusionNow } from "./fusion";
import { BOOTSTRAP_BUILD } from "./founders.catalog";
import { aiActing } from "../world/ai/district";
import { keystone } from "./machine";
import { cultureNow } from "./culture-now";

/** The least a lot costs, whatever the hire prices. */
export const LOT_FLOOR = 15;

/**
 * The price of one building, or null if it is not something the game sells.
 *
 * Null rather than zero: "free" and "not for sale" are different answers, and
 * the caller has to be able to tell them apart before it charges anybody.
 */
export function buildCost(defId: string): Decimal | null {
  const listed = listPrice(defId);
  // WHAT THE FOUNDER'S FUSED TRAITS DO TO PRICES. @see game/fusion
  const price = listed && listed.times(fusedPriceMult(defId)).round();
  // THE BOOTSTRAPPER builds for less. @see BOOTSTRAP_BUILD
  // And the culture deck's lunches and buses, paid for in every building. @see CARDS
  const carded = price && price.times(cultureNow().buildPrice).round();
  return carded && founderIs("bootstrapper") ? carded.times(BOOTSTRAP_BUILD).round() : carded;
}

/** What the founder's fused traits multiply a building's price by. */
function fusedPriceMult(defId: string): number {
  const f = fusionNow();
  if (OFFICE_FOR[defId]) return f.officeCostMult;
  if (defId === "rack") return f.rackCostMult;
  if (housedBy(defId)) return f.lotCostMult;
  return 1;
}

/** The price before any founder's rule. */
function listPrice(defId: string): Decimal | null {
  // THE AI'S OWN: put up for nothing, by itself. @see AI_BUILDINGS
  if (isAiBuilding(defId)) return new Decimal(0);
  // AN R&D LAB: a minute of income, half as much again for each one standing.
  if (defId === "lab") {
    return Decimal.max(new Decimal(LAB_FLOOR), new Decimal(safeIncome()).times(LAB_SECONDS)).times(LAB_STEP ** labsBuilt()).round();
  }
  // AN AI RACK: seconds of income, a little dearer for each standing. @see game/agents
  if (defId === "rack") {
    // HARDWARE LANDED at a port's hardware berth takes some off. @see hardwareMult
    return Decimal.max(new Decimal(RACK_FLOOR), new Decimal(safeIncome()).times(RACK_SECONDS)).times(RACK_STEP ** racksBuilt()).times(hardwareMult()).round();
  }
  // A SLOP PROCESSOR: seconds of income, never under a floor, dearer for each of its kind standing. @see game/processors
  const processor = PROCESSOR_PRICE[defId];
  if (processor) {
    return Decimal.max(new Decimal(processor.floor), new Decimal(safeIncome()).times(processor.seconds)).times(PROCESSOR_STEP ** processorsBuilt(defId)).round();
  }
  // A PUMP HOUSE: seconds of income, never under a floor. @see PUMP
  if (defId === "pump") return Decimal.max(new Decimal(PUMP_FLOOR), new Decimal(safeIncome()).times(PUMP_SECONDS)).round();
  // A FLOOD WALL: cheap, a tile at a time.
  // A FARM: a minute and a half of income, never under a floor, a fifth dearer for each standing; it pays back at
  // harvest. @see game/vegetation-cost
  if (defId === "farm") return Decimal.max(new Decimal(FARM_FLOOR), new Decimal(safeIncome()).times(FARM_SECONDS)).times(FARM_STEP ** landFarmsBuilt()).round();
  // WINTER'S: a boiler house, a gritting depot — seconds of income, never under a floor. @see world/winter
  const winter = WINTER_PRICE[defId];
  if (winter) return Decimal.max(new Decimal(winter.floor), new Decimal(safeIncome()).times(winter.seconds)).round();
  if (defId === "levee") return Decimal.max(new Decimal(LEVEE_FLOOR), new Decimal(safeIncome()).times(LEVEE_SECONDS)).round();
  // AN OFFICE: so many hires' worth of the people who will work there.
  const office = OFFICE_FOR[defId];
  if (office) {
    return Decimal.max(new Decimal(office.floor), getGeneratorCost(office.who, 1).times(OFFICE_HIRES));
  }
  const port = structureDef(defId)?.port;
  if (port) {
    const floor = new Decimal(PORT_PER_CALL_A_MINUTE * callsAMinute(port)).round();
    const live = new Decimal(safeIncome()).times(PORT_INCOME_SECONDS_PER_CALL * callsAMinute(port)).round();
    return Decimal.max(floor, live).round();
  }
  const h = housedBy(defId);
  if (!h || h.slots <= 0) return null;
  // ONE LOT A KIND IS FOR SALE: the smallest. The bigger ones are what a lot
  // GROWS into, by the needs met near it — not something to buy.
  // @see world/agents/services
  if (!/\.t0$/.test(defId)) return null;
  // NONE FOR 10X DEVS: they live on the Campus. @see hasLots
  if (!hasLots(h.id)) return null;
  const floor = new Decimal(LOT_FLOOR);
  // SCALED BY WHAT THE PEOPLE IT HOUSES COST TO HIRE: a share of the next
  // hire's price a bed.
  const live = getGeneratorCost(h.id, 1).times(h.slots * BED_SHARE);
  return Decimal.max(floor, live).round();
}

/**
 * PRICES FOLLOW THE ECONOMY. A fixed price is a wall early in a run and a
 * rounding error late in one — hire prices and income grow by orders of
 * magnitude — so each price is the larger of a FLOOR (the fixed price it
 * always had, so a new company still feels it) and a share of the economy:
 *  - housing, a share of the hire price of the people it is for: the beds are
 *    part of the cost of hiring them;
 *  - a seaport, seconds of income for each boat a minute it turns round.
 */
export const BED_SHARE = 0.25;
/** A slop processor: seconds of income, never under a floor, dearer by this for each of its kind standing. */
export const PROCESSOR_PRICE: Record<string, { seconds: number; floor: number }> = {
  refinery: { seconds: 30, floor: 2000 },
  dataplant: { seconds: 60, floor: 50_000 },
  contentfarm: { seconds: 45, floor: 15_000 },
};
export const PROCESSOR_STEP = 1.25;
/** Winter's buildings: seconds of income, never under a floor. @see world/winter */
export const WINTER_PRICE: Record<string, { seconds: number; floor: number }> = {
  boiler: { seconds: 30, floor: 120 },
  depot: { seconds: 45, floor: 250 },
};
/** A pump house: seconds of income, never under a floor. */
export const PUMP_SECONDS = 15;
export const PUMP_FLOOR = 25_000;
/** An AI rack: seconds of income, never under a floor, and dearer by this for each one standing. */
export const RACK_SECONDS = 20;
export const RACK_FLOOR = 100_000;
export const RACK_STEP = 1.15;
/** An R&D lab: seconds of income, never under a floor, and dearer by this for each one built. */
export const LAB_SECONDS = 60;
export const LAB_FLOOR = 100_000;
export const LAB_STEP = 1.5;
/** A tile of flood wall: half a second of income, never under a floor. */
export const LEVEE_SECONDS = 0.5;
export const FARM_SECONDS = 90;
export const FARM_FLOOR = 300;
/** A farm is dearer by this for each one standing. */
export const FARM_STEP = 1.2;
export const LEVEE_FLOOR = 20;
/** An office costs this many of the next hire's price, never under a floor. */
export const OFFICE_HIRES = 4;
export const OFFICE_FOR: Record<string, { who: GeneratorId; floor: number }> = {
  "office-intern": { who: "intern", floor: 150 },
  "office-vibe": { who: "vibe_coder", floor: 2500 },
  "office-10x": { who: "10x_dev", floor: 50_000 },
};

/** Seconds of income a seaport costs, per boat a minute: 25 s, 63 s, 129 s by tier. */
export const PORT_INCOME_SECONDS_PER_CALL = 10;

export const safeIncome = () => {
  const n = useGeneratorStore.getState().getMoneyPerSecond();
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * A SEAPORT IS PRICED OFF WHAT IT HANDLES: the boats a minute it can turn
 * round, every berth busy — the call, and the few seconds getting alongside
 * and away. So a tier that takes five times the traffic costs five times as
 * much — the same deal at every size, and the choice is about the ground on
 * the bank, not the price per boat. What the traffic really turns round,
 * measured (simulation/port-balance.test.ts), is within a boat a minute of it:
 *
 *   tier 1 — 1 berth, 20 s a call —  2.5 a minute —  200
 *   tier 2 — 2 berths, 15 s       —  6.3 a minute —  505
 *   tier 3 — 3 berths, 10 s       — 12.9 a minute — 1029
 */
export const PORT_PER_CALL_A_MINUTE = 80;
export const callsAMinute = (p: { berths: number; dockSeconds: number }) => (p.berths * 60) / (p.dockSeconds + ALONGSIDE);

/**
 * WHAT A PORT IS PAID FOR A CALL: a boat that lay its time alongside and cast
 * off. Seconds of the company's income, more at a bigger port, and never
 * under a floor — so a port earns its keep at any size of company, and pays
 * itself back in ten to twenty minutes of steady trade.
 *
 *   tier 1 — 0.5 s of income a call, at least 4 —  2.5 calls a minute — back in 20 minutes
 *   tier 2 — 0.75 s,                 at least 8 —  6.3 a minute      — in 13
 *   tier 3 — 1 s,                    at least 16 — 12.9 a minute     — in 10
 *
 * Null for anything that is not a port.
 */
export function portCallFee(defId: string, income = safeIncome(), cls = 0): number | null {
  const port = structureDef(defId)?.port;
  if (!port) return null;
  const tier = Math.min(3, Math.max(1, port.berths));
  const live = Number.isFinite(income) && income > 0 ? income * CALL_SECONDS[tier] : 0;
  // A BIGGER SHIP pays for the berth-time it takes, and a little over. @see SHIP_CLASSES
  return Math.max(CALL_FLOOR[tier], live) * classOf(cls).pay;
}
export const CALL_SECONDS: Record<number, number> = { 1: 0.5, 2: 0.75, 3: 1 };
export const CALL_FLOOR: Record<number, number> = { 1: 4, 2: 8, 3: 16 };

/**
 * WHAT ROAD COSTS: so many tiles, each the larger of a little money and a
 * quarter of a second of income — cheap, so a town is laid out for where
 * things should go and not for what the road costs, but not nothing, so it is
 * not painted everywhere.
 */
/** Road free for a while: a bypass round road works. The scene's to set. @see ROAD_WORKS */
let roadsFree = false;
export const setRoadsFree = (on: boolean) => { roadsFree = on; };

export function roadCost(tiles: number): Decimal {
  if (roadsFree) return new Decimal(0);
  return roadPrice(tiles);
}
/** What so many tiles of road are priced at, a bypass or none: what pipe is priced from. @see pipeCost */
function roadPrice(tiles: number): Decimal {
  const each = Math.max(ROAD_FLOOR, safeIncome() * ROAD_INCOME_SECONDS);
  return new Decimal(Math.round(each * tiles));
}
export const ROAD_FLOOR = 2;

/**
 * WHAT DREDGING COSTS: a tile of river bed taken down a half step. Dearer
 * than road — it is the way to bring bigger ships to a port. @see dredgeCells
 */
export function dredgeCost(tiles: number): Decimal {
  const each = Math.max(DREDGE_FLOOR, safeIncome() * DREDGE_INCOME_SECONDS);
  return new Decimal(Math.round(each * tiles));
}
export const DREDGE_FLOOR = 12;
export const DREDGE_INCOME_SECONDS = 1.5;
export const ROAD_INCOME_SECONDS = 0.25;

/**
 * WHAT PIPE COSTS: as road, a tile at a time, at twice the price — it is dug in. A bypass makes road free,
 * and pipe no cheaper. @see the Pipe tool, setRoadsFree
 */
export function pipeCost(tiles: number): Decimal {
  return roadPrice(tiles).times(PIPE_PER_ROAD);
}
export const PIPE_PER_ROAD = 2;
/** What widening a main's bore costs, for its tiles not yet widened: twice laying them. */
export function boreCost(tiles: number): Decimal {
  return pipeCost(tiles).times(BORE_PER_PIPE);
}
export const BORE_PER_PIPE = 2;

/**
 * What upgrading one building into another costs, or null if it is not sold:
 * the DIFFERENCE between the two prices, so a port built a tier at a time
 * costs exactly what building the top tier outright would have. Never less
 * than nothing.
 */
export function upgradeCost(fromId: string, toId: string): Decimal | null {
  const to = buildCost(toId);
  if (!to) return null;
  const from = buildCost(fromId) ?? new Decimal(0);
  return Decimal.max(to.minus(from), 0);
}

/** Whether the player could afford this, without charging them. */
export function canAfford(price: Decimal | null): boolean {
  if (!price) return false;
  return useMoneyStore.getState().money.gte(price);
}

/**
 * Charge for a building, and say whether it went through.
 *
 * CHECKS AND CHARGES TOGETHER so a caller cannot spend without placing or
 * place without spending — the same trap the hiring gate has, where the money
 * moves before the thing arrives. A false answer means nothing was taken.
 */
export function spendForBuild(price: Decimal | null): boolean {
  // HARD TAKEOFF: what the AI builds is paid in compute. @see game/machine KEYSTONES
  if (price && aiActing() && keystone("takeoff")) return true;
  // THE SWARM'S GIFT: what it raises on its own is not yours to pay for. @see stepSwarm
  if (price && giftNow()) return true;
  if (!canAfford(price) || !price) return false;
  useMoneyStore.getState().spendMoney(price.toNumber());
  return true;
}
