/**
 * World v2 — THE AI'S WALLET: what the company's AI may spend. A share of the
 * company's income, set by the player in the Data Centre panel, comes into it
 * every second, up to `WALLET_MINUTES` of it; every job it does is paid for
 * out of it, and a job it cannot pay for it does not do — it waits, rather
 * than spending the company's money as it likes. The money is still the
 * company's; the wallet is how much of it the AI may use. @see planner, ai-runner
 */
import { buildCost, pipeCost, roadCost } from "../../game/build-cost";
import { questWalletDraws, questWalletMult } from "../../game/quests/effects";
import { useGeneratorStore } from "../../state/generators.store";
import { useMoneyStore } from "../../state/money.store";
import { useGenerationStore } from "../../state/generation.store";
import { aiAwake } from "../../state/ai-singularity.store";
import { useSessionStore } from "../../state/session.store";
import { useUpgradeStore } from "../../state/upgrades.store";
import { skillOf } from "../../state/training.store";
import { keystone, notable } from "../../game/machine";
import { agentBonus } from "../../game/agents";
import { runningAgents } from "../../state/agents.store";
import { WALLET_DEEPER, WALLET_FASTER } from "../../game/training";
import { getGeneratorCost } from "../../utils/generator-utils";
import { idx, inBounds, type Grid } from "../grid";
import { plannedGrid } from "../roads/jobs";
import type { AiAction } from "./planner";

/** The most of income it may be given, the step the slider moves in, and what a company starts with. */
export const SHARE_MAX = 0.5;
export const SHARE_STEP = 0.05;
export const SHARE_DEFAULT = 0.2;
/** Minutes of its share the wallet holds at most. */
export const WALLET_MINUTES = 10;

const income = () => {
  const n = useGeneratorStore.getState().getMoneyPerSecond();
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** The share of what the agents add to income that Self-Funding pays into the wallet. */
export const SELF_FUNDING = 0.1;

/** What it may hold at most, now. */
export const walletCap = (): number =>
  income() * useSessionStore.getState().aiShare * WALLET_MINUTES * 60 * (skillOf("money") >= 3 ? WALLET_DEEPER : 1)
  // And deeper or shallower by the arc. @see questWalletMult
  * questWalletMult();

/**
 * Its share of `seconds` of income, into the wallet, up to the cap. Kept up
 * between calls and written to the store at most every `FLUSH` seconds: the
 * store is saved on every write, and this is called every frame.
 */
let owed = 0;
const FLUSH = 1;
export function accrueWallet(seconds: number): void {
  if (seconds <= 0) return;
  owed += seconds;
  if (owed < FLUSH) return;
  creditWallet(owed);
  owed = 0;
}
/** Credit `seconds` of its share at once: time away, or a flush. */
export function creditWallet(seconds: number): void {
  const s = useSessionStore.getState();
  // Faster for an AI trained on the money. @see WALLET_FASTER
  const faster = skillOf("money") >= 1 ? WALLET_FASTER : 1;
  // SELF-FUNDING: a tenth of what the agents add to income, on top. @see game/machine "selffund"
  const own = notable("selffund") ? income() * (1 - 1 / agentBonus(runningAgents())) * SELF_FUNDING : 0;
  // A RIVAL, the book after, starts each company with its wallet full — once, as it wakes. @see BOOK2_ENDINGS rival
  if (useGenerationStore.getState().legacy === "rival" && !s.aiWalletStarted && aiAwake()) {
    useSessionStore.setState({ aiWalletStarted: true });
    s.setAiWallet({ aiWallet: walletCap() });
    return;
  }
  const next = Math.min(walletCap(), s.aiWallet + (income() * s.aiShare * faster + own) * seconds);
  if (next !== s.aiWallet) s.setAiWallet({ aiWallet: Math.max(0, next) });
}

/** Tiles of a straight run of road not yet paved, nor on order: what laying it costs. A street being built is paid for already. @see plannedGrid */
function freshRoad(g: Grid, from: { x: number; y: number }, to: { x: number; y: number }): number {
  let n = 0;
  const P = plannedGrid(g);
  for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++)
    for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) if (inBounds(g, x, y) && !P.paved[idx(g, x, y)] && !g.pool[idx(g, x, y)]) n++;
  return n;
}

/** The jobs that build: free with Hard Takeoff, paid in compute. @see freeBuilds */
const BUILDS = new Set<AiAction["kind"]>(["place", "convert", "road", "pipe", "widen", "reservoir", "refill", "flatten", "lift", "deferred"]);

/** What a job costs now, in money: nought for what costs a player nothing. */
export function priceOfAi(g: Grid, a: AiAction): number {
  if (keystone("takeoff") && BUILDS.has(a.kind)) return 0;
  switch (a.kind) {
    case "place": return buildCost(a.def)?.toNumber() ?? Infinity;
    case "convert": return buildCost(a.into)?.toNumber() ?? 0;
    case "road": return roadCost(freshRoad(g, a.from, a.to)).toNumber();
    case "pipe": return pipeCost(a.route.pipe.length).toNumber() + (a.route.pump ? buildCost("pump")?.toNumber() ?? Infinity : 0);
    case "widen": return a.price;
    case "hire": return getGeneratorCost(a.who, 1).toNumber();
    case "upgrade": return useUpgradeStore.getState().availableUpgrades.find((u) => u.id === a.id)?.cost ?? Infinity;
    default: return 0;
  }
}

/** Whether the wallet, and the company, can pay for a job now — its wallet topped up, if the arc allows, from the company's money. @see questWalletDraws */
export function walletCovers(g: Grid, a: AiAction): boolean {
  const price = priceOfAi(g, a);
  const money = useMoneyStore.getState().money;
  return price <= useSessionStore.getState().aiWallet + questWalletDraws() * money.toNumber() && money.gte(price);
}

/**
 * ITS LEDGER: what it has spent, newest first, the last `LEDGER_KEPT` — shown
 * in the Data Centre panel once the arc has it logged. Not saved: a ledger of
 * this session's spending. @see questFlag "ledger:logged"
 */
export type LedgerLine = { what: string; price: number; at: number };
export const LEDGER_KEPT = 8;
const ledger: LedgerLine[] = [];
export const walletLedger = (): readonly LedgerLine[] => ledger;

/** Take a job's price out of the wallet, and write it down: its line, and what there was to take. */
export function spendWallet(price: number, what = "Half of a build of yours"): { line: LedgerLine; taken: number } | null {
  if (price <= 0) return null;
  const line = { what, price, at: Date.now() };
  ledger.unshift(line);
  if (ledger.length > LEDGER_KEPT) ledger.pop();
  const s = useSessionStore.getState(), left = Math.max(0, s.aiWallet - price);
  s.setAiWallet({ aiWallet: left });
  return { line, taken: s.aiWallet - left };
}

/** PUT BACK what was taken for a build undone, and its line struck out. @see undoLastBuild */
export function repayWallet(was: NonNullable<ReturnType<typeof spendWallet>>): void {
  const k = ledger.indexOf(was.line);
  if (k >= 0) ledger.splice(k, 1);
  const s = useSessionStore.getState();
  s.setAiWallet({ aiWallet: s.aiWallet + was.taken });
}
