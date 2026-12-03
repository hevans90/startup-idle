/**
 * SELLING AND THE DEAL: what a sale pays and why — the Equity formula, the
 * town's bonus, an acquirer's premium, the fire sale, what Equity buys — and the
 * term sheet signed at founding: its clauses, its investors and how they negotiate.
 * Read from game/acquisition, game/term-*, and the counter's store.
 * @see game/acquisition, game/term-deal, game/term-sheets, game/term-investors
 */
import Decimal from "break_infinity.js";

import {
  ACQUISITION_THRESHOLD, EQUITY_BASE, EQUITY_EXP, FIRE_SALE, OFFER_PREMIUM, TOWN_BONUS_CAP,
  accruedForEquity, canAcquire, offerPremium, offerPremiumNow, pendingEquity, townBonusNow,
} from "../../game/acquisition";
import { CLAUSES, SWEETENER, clauseAppetite, dealLines, demandOf, termSaleMult, type ClauseId } from "../../game/term-deal";
import { INVESTORS } from "../../game/term-investors";
import { QUICK_SALE, TERM_SHEETS, termBonusNow, termStatus } from "../../game/term-sheets";
import { COST_BASE, COST_GROWTH, nodeCost, NEUTRAL_PRESTIGE_MODIFIERS } from "../../game/skill-tree";
import { ROGUE_FROM } from "../../game/natures";
import { COUNTER_SHARE, COUNTER_SHARE_MOST, COUNTER_WAIT } from "../../state/counter.store";
import { RESPECS_PER_EXIT, usePrestigeStore } from "../../state/prestige.store";
import { useSessionStore } from "../../state/session.store";
import { MANDATES, useValuationStore } from "../../state/valuation.store";
import { useExitsStore } from "../../state/exits.store";
import { PER_GROWN, PER_SERVICE, PER_WONDER } from "../../world/projects/town-worth";
import { OFFER_MS } from "../../world/events/defs/offer";
import { DILIGENCE_MULT } from "../../world/events/defs/diligence";
import { formatCurrency } from "../../utils/money-utils";
import { merged, type Block, type Page } from "../model";
import { and, pct, round, safe, secs, times } from "../fmt";

/** A valuation as the counters show it: no dollar sign. */
const worth = (n: number | Decimal) => formatCurrency(n, { showDollarSign: false });
/** Equity before any multiplier, for so much valuation accrued. */
const rawEquity = (accrued: number) => (accrued < ACQUISITION_THRESHOLD ? 0 : Math.floor(EQUITY_BASE * Math.pow(accrued / ACQUISITION_THRESHOLD, EQUITY_EXP)));
/** A count with its sign: +2, −1, 0. */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const clauseOf = (id: ClauseId) => CLAUSES.find((c) => c.id === id)!;
const optionLabel = (id: ClauseId, opt: string) => clauseOf(id).options.find((o) => o.id === opt)?.label ?? opt;
const acquihire = MANDATES.find((m) => m.id === "acquihire_premium");
const diligenceNow = () => safe(() => useSessionStore.getState().diligence ?? 1, 1);

/** Where the company stands, if there is one: a sale's figures now. */
function saleNow(): Block[] {
  const accrued = safe(() => useValuationStore.getState().accruedThisRun, null);
  if (!accrued) return [];
  const pending = safe(() => pendingEquity().toNumber(), 0);
  const next = safe(() => Decimal.max(ACQUISITION_THRESHOLD, accruedForEquity(Math.max(1, pending + 1))), null);
  const st = safe(() => usePrestigeStore.getState(), null);
  return [
    { h: "Your company now" },
    { stats: [
      ["Valuation", `**${worth(accrued)}** of ${worth(ACQUISITION_THRESHOLD)} needed`],
      ["Sale pays now", `**${round(pending)}** Equity${safe(() => canAcquire(), false) ? "" : " (not yet for sale)"}`],
      ...(next ? [["Next point at", `**${worth(next)}**`] as const] : []),
      ["Town bonus", `**+${pct(safe(() => townBonusNow(), 0))}**`],
      ["Kicker", `**+${pct(safe(() => termBonusNow(), 0))}**`],
      ["Your share", `**${pct(safe(() => termSaleMult(), 1))}**`],
      ["Due diligence", `**${times(diligenceNow())}**`],
      ["Acquirer's premium", safe(() => offerPremiumNow(), 1) > 1 ? `**${times(offerPremiumNow())}** while the offer stands` : "none"],
      ...(st ? [
        ["Equity held", `**${round(st.equity.toNumber())}**`] as const,
        ["Exits", `**${st.exits}**`] as const,
        ["Next node", `**${safe(() => st.getNextCost(), 0)}** Equity`] as const,
      ] : []),
    ] },
  ];
}

/** Pages folded into the selling page: their ids, hints and titles still find it. */
const FOLDED: Page[] = [
  { id: "equity", title: "Equity", section: "exit", summary: "", aliases: ["prestige currency", "equity points", "node cost"], body: () => [] },
  { id: "fire-sale", title: "Fire sale", section: "exit", summary: "", aliases: ["failed shutdown", "sold out", "rogue sale"], hints: ["fire-sale"], body: () => [] },
  { id: "town-worth", title: "What a town is worth", section: "exit", summary: "", aliases: ["town bonus", "town value", "sale bonus"], body: () => [] },
];

const SELLING: Page = {
  id: "selling", title: "Selling the company", section: "exit",
  summary: "Sell for Equity, keep the skill tree, start again. Every founder's dream, every employee's surprise.",
  aliases: ["sell", "acquisition", "acquire", "exit", "prestige", "reset", "acquirer", "offer premium"],
  hints: ["sell", "tab-acquisition"],
  see: ["term-sheets", "skill-tree", "founders", "valuation", "shutdown", "ascension"],
  body: () => [
    { p: `Selling is the game's prestige. Once you've accrued **${worth(ACQUISITION_THRESHOLD)}** of [[valuation]] this run, the Acquisition tab lets you sell. A sale banks **Equity** and an **Exit**, wipes the company, and sends you back to [[founding]] with a new [[founders|founder]], land and [[term-sheets|term sheet]].` },
    { stats: [
      ["Needs", `**${worth(ACQUISITION_THRESHOLD)}** valuation this run`],
      ["At the threshold", `**${EQUITY_BASE}** Equity, before multipliers`],
      ["Town bonus", `up to **+${pct(TOWN_BONUS_CAP)}**`],
      ["Acquirer's premium", `**${times(OFFER_PREMIUM)}**, for ${secs(OFFER_MS / 1000)}`],
      ["Fire sale", `**${pct(FIRE_SALE)}** of the price`],
    ] },
    { h: "What a sale pays" },
    { p: `Equity = ⌊ **${EQUITY_BASE}** × (valuation accrued ÷ **${worth(ACQUISITION_THRESHOLD)}**)^**${round(EQUITY_EXP)}** × tree × (1 + vape juice) × mandates × (1 + town) × (1 + kicker) × your share × diligence ⌋. Nothing below the threshold.` },
    { list: [
      "**Tree**: the [[skill-tree]]'s Equity nodes (Exit Strategy, and Incorporation at the root). The Permanent Acqui-hire keystone halves it.",
      "**Vape juice**: the [[juice-shop|juice shop]]'s Equity branch.",
      `**Mandates**: the [[mandates|board mandate]]${acquihire ? ` [[mandate-${acquihire.id}|${acquihire.name}]], +${pct(acquihire.equityBoostPerLevel ?? 0)} a level` : " that boosts Equity"}.`,
      "**Town**: see below.",
      "**Kicker**: your [[term-sheets|term sheet]]'s bonus, if you've met its goal.",
      "**Your share**: one minus the [[investors|investor's]] stake, times the board and option pool cuts.",
      `**Diligence**: ${and(DILIGENCE_MULT.map((k) => times(k)))} by how many checks the last [[event-diligence|due diligence]] passed; ×1 before any.`,
    ] },
    { p: `Returns diminish: each time valuation quadruples, Equity grows only **${times(Math.pow(4, EQUITY_EXP))}**. Selling more often for less can beat holding out.` },
    { table: { head: ["Valuation", "Equity before multipliers"], rows: [1, 2, 4, 9, 16, 25, 100, 1000, 10000].map((k) => [worth(ACQUISITION_THRESHOLD * k), `**${rawEquity(ACQUISITION_THRESHOLD * k)}**`]) } },
    ...saleNow(),
    { h: "The town bonus" },
    { p: `A town that's good to live in, not just big, adds up to **+${pct(TOWN_BONUS_CAP)}**. Unfinished buildings don't count.` },
    { table: { head: ["For each", "Adds", "Cap alone"], rows: [
      ["house tier [[house-growth|grown]]", `**+${pct(PER_GROWN)}**`, String(Math.ceil(TOWN_BONUS_CAP / PER_GROWN))],
      ["[[services|service]] open (building or ground floor)", `**+${pct(PER_SERVICE)}**`, String(Math.ceil(TOWN_BONUS_CAP / PER_SERVICE))],
      ["[[wonders|wonder]] standing", `**+${pct(PER_WONDER)}**`, String(Math.ceil(TOWN_BONUS_CAP / PER_WONDER))],
    ] } },
    { h: "An acquirer at the door" },
    { p: `Once the company can be sold, an [[event-offer|acquirer may come knocking]]: accept within **${secs(OFFER_MS / 1000)}** to sell with a **${times(OFFER_PREMIUM)}** premium. A term sheet's **first refusal** halves the premium (to ${times(1 + (OFFER_PREMIUM - 1) / 2)}); a **no-shop** means no acquirers at all. Your next offer's premium: **${times(safe(() => offerPremium(), OFFER_PREMIUM))}**.` },
    { h: "Fire sale" },
    { p: `Fail to [[shutdown|shut the AI down]] and it sells the company itself, for **${pct(FIRE_SALE)}** of a sale's Equity, with no premium, even if the company wasn't yet for sale. It counts as a sale (an Exit, and one for the founder). The AI meter is set to **${ROGUE_FROM}%** and the next company's AI is the [[nature-rogue|Rogue]].` },
    { h: "Spending Equity" },
    { p: `Equity is never lost. Spend it on the [[skill-tree]], one node at a time: with *n* owned, the next costs round(${round(COST_BASE)} × ${round(COST_GROWTH)}ⁿ) + n. A respec refunds the latest node's cost.` },
    { table: { head: ["Nodes owned", "Next costs"], rows: [0, 1, 2, 4, 9, 19, 29, 49, 74, 99].map((n) => [String(n), `**${nodeCost(n)}**`]) } },
    { h: "What a sale keeps" },
    { list: [
      "**Kept**: Equity and Exits, the [[skill-tree]], [[mandates|board mandate]] levels, the [[vape-shop|vape shop]] (achievements and juice), each founder's exits, the [[machine|Machine]] and its Weights, the [[generations|generation]], and your [[leaders]] as [[linkedout|LinkedOut]] connections.",
      "**Wiped**: money, staff, [[upgrades]], [[innovation]], [[valuation]], the founder, the term sheet and the map. The [[ai-meter|AI meter]] restarts at the floor set by the generation's sales.",
      "**Given back**: the [[module-seed-round|Seed Round]] module's money, and the Permanent Acqui-hire keystone's interns.",
    ] },
    { h: "Exits" },
    { p: `Exits unlock [[founders]] and can be spent: one buys **${RESPECS_PER_EXIT}** [[skill-tree]] respec points, or rerolls the investors at founding. Each founder's own exits grow their perks.` },
    { note: "An [[ascension|Ascension]] pays the same Equity as a sale but isn't one: no Exit, and nothing for the founder.", tone: "tip" },
  ],
};

export const EXIT_PAGES: Page[] = [
  merged(SELLING, FOLDED),
  {
    id: "term-sheets", title: "Term sheets", section: "exit",
    summary: "The deal signed at founding: an investor's money, a goal for the run, and the clauses.",
    aliases: ["term sheet", "investor goal", "kicker", "milestone", "deal", "clauses", "reroll"],
    see: ["investors", "counter-offers", "selling", "founding"],
    body: () => {
      const t = safe(() => termStatus(), null);
      const lines = safe(() => dealLines(useSessionStore.getState().termClauses as never), []);
      return [
        { p: `The last step of [[founding]] is signing a term sheet. **${NEUTRAL_PRESTIGE_MODIFIERS.termSheets}** [[investors]] send drafts (five with the [[skill-tree]]'s Founder Worship node), drawn from **${TERM_SHEETS.length}** for your land. An Exit rerolls them.` },
        { p: "Each investor sets a **goal**: something to have or avoid when you sell, or a deadline. Meet it and its **kicker** adds to the sale's Equity; miss it and you only lose the kicker. The five **clauses** apply either way." },
        { h: "The clauses" },
        ...CLAUSES.map((c): Block => ({ table: { head: [`${c.number}. ${c.title}`, "Does", "Appetite"], rows: c.options.map((o) => [
          `**${o.label}**`, o.says, c.id === "investment" ? "theirs to judge: see [[counter-offers]]" : signed(o.appetite),
        ]) } })),
        { list: [
          "**Investment**: money at founding for a stake, their share of the sale's Equity.",
          "**Board**: an investor board makes [[mandates]] cheaper and the sale smaller.",
          "**Option pool**: cheaper hires, a smaller sale.",
          "**Milestone**: a harder goal for a bigger kicker. Counts never go below one; the AI meter and morale never above 99; leaders never above three.",
          "**Exclusivity**: first refusal halves an [[event-offer|acquirer's premium]]; a no-shop means no acquirers.",
        ] },
        { p: `Your share of a sale is (1 − stake) × the board's cut × the pool's cut. The tightest deadline is ${secs(QUICK_SALE)}.` },
        ...(t ? [{ h: "This company's deal" } as Block, { stats: [
          ["Investor", `**${t.sheet.investor}**`],
          ["Goal", t.goal],
          ["Kicker", `**+${pct(t.bonus)}** Equity`],
          ["Progress", `${t.progress.text}${t.progress.met ? " · **met**" : ""}`],
          ...lines.map((l) => [l.title, `${l.label}: ${l.says}`] as const),
        ] as const } as Block] : []),
      ];
    },
  },
  {
    id: "counter-offers", title: "Counter-offers", section: "exit",
    summary: "Redlining a term sheet: anything you take back, you pay for with something else.",
    aliases: ["redline", "negotiate", "appetite", "demand", "counter offer", "sweetener", "negotiation"],
    see: ["term-sheets", "investors", "takeover"],
    body: () => {
      const sample = INVESTORS[0];
      return [
        { p: "Change any clause of a draft and send it back. Each option adds or costs **appetite** (▲ ▼); a deal's appetite is the sum of its five clauses, with the one the investor **cares** about counted twice. They sign if it reaches their **demand**: well above, they're keen; below, they refuse." },
        { list: [
          "Founder-friendly options (a founder board, no pool, an easy milestone, an open market) cost appetite; investor-friendly ones earn it. See [[term-sheets]] for each option's figure.",
          `**Investment** is theirs to judge: their planned cheque pleases them, other sizes cost, none costs most. For ${sample.investor} (cheque: ${optionLabel("investment", sample.cheque)}): ${and(clauseOf("investment").options.map((o) => `${o.label} ${signed(clauseAppetite(sample.id, "investment", o.id))}`))}.`,
          "Their opening draft starts from their cheque and plain terms, then pushes the clause they care about their way, then the others, until it meets their demand.",
          `A [[event-diligence|due diligence]] that passes every check makes the next company's investors ask **${SWEETENER}** less.`,
        ] },
        { table: { head: ["Investor", "Demand", "Cares about"], rows: INVESTORS.map((i) => [`**${i.investor}**`, String(safe(() => demandOf(i.id), i.demand)), clauseOf(i.cares).title]) } },
        { h: "The AI's counter" },
        { p: `Refuse an [[takeover|AI takeover]] and the AI counters: another building, a bigger allowance, or neither. It waits **${secs(COUNTER_WAIT)}**, then takes neither. Each allowance it wins takes **${pct(COUNTER_SHARE)}** more of income, up to **${pct(COUNTER_SHARE_MOST)}**.` },
      ];
    },
  },
  {
    id: "investors", title: "Investors", section: "exit",
    summary: "Who might back a company: a goal for the run, a kicker for meeting it, a bargaining style.",
    aliases: ["investor", "vc", "backer", "fund"],
    see: ["term-sheets", "counter-offers", "selling"],
    body: () => {
      const sheet = (id: string) => TERM_SHEETS.find((t) => t.id === id);
      const current = safe(() => useSessionStore.getState().termSheet, null);
      const sweet = safe(() => useExitsStore.getState().sweetener, false);
      return [
        { p: `**${INVESTORS.length}** investors; ${NEUTRAL_PRESTIGE_MODIFIERS.termSheets} are drawn for each land (the same ones for the same land), and an Exit rerolls them. Their goals push different play: quick or patient, a big town or a small one, many hires or few, the AI or none of it.` },
        ...(sweet ? [{ note: `Your last due diligence passed every check: investors ask ${SWEETENER} less this time.`, tone: "tip" } as Block] : []),
        { table: { head: ["Investor", "Goal", "Kicker", "Cheque", "Cares about"], rows: INVESTORS.map((i) => [
          `**${i.investor}**${i.id === current ? " ✓" : ""}`, sheet(i.id)?.goal ?? "", `+${pct(i.bonus)}`, optionLabel("investment", i.cheque), clauseOf(i.cares).title,
        ]) } },
        { p: "Kickers are at plan: an easier milestone lowers it, a stretch or moonshot raises it." },
      ];
    },
  },
];
