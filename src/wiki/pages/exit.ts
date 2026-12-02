/**
 * SELLING AND THE DEAL: what a sale pays and why — the Equity formula, the
 * town's bonus, an acquirer's premium, the fire sale — and the term sheet
 * signed at founding: its clauses, its investors and how they negotiate.
 * Read from game/acquisition, game/term-*, and the counter's store.
 * @see game/acquisition, game/term-deal, game/term-sheets, game/term-investors
 */
import Decimal from "break_infinity.js";

import {
  ACQUISITION_THRESHOLD, EQUITY_BASE, EQUITY_EXP, FIRE_SALE, OFFER_PREMIUM, TOWN_BONUS_CAP,
  accruedForEquity, canAcquire, fireSaleNow, offerPremium, offerPremiumNow, pendingEquity, townBonusNow,
} from "../../game/acquisition";
import { computeEquityMultipliers } from "../../game/modifiers";
import { CLAUSES, NEGOTIATORS, SWEETENER, clauseAppetite, dealLines, demandOf, termSaleMult, type ClauseId } from "../../game/term-deal";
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
import type { Block, Page } from "../model";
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
  return [
    { h: "Your company now" },
    { stats: [
      ["Valuation", `**${worth(accrued)}** of ${worth(ACQUISITION_THRESHOLD)} needed`],
      ["Sale pays now", `**${round(pending)}** Equity${safe(() => canAcquire(), false) ? "" : " (not yet for sale)"}`],
      ...(next ? [["Next point at", `**${worth(next)}**`] as const] : []),
      ["Town bonus", `**+${pct(safe(() => townBonusNow(), 0))}** (max ${pct(TOWN_BONUS_CAP)})`],
      ["Kicker", `**+${pct(safe(() => termBonusNow(), 0))}**`],
      ["Your share", `**${pct(safe(() => termSaleMult(), 1))}**`],
      ["Due diligence", `**${times(diligenceNow())}**`],
      ["Acquirer's premium", safe(() => offerPremiumNow(), 1) > 1 ? `**${times(offerPremiumNow())}** while the offer stands` : "none"],
    ] },
  ];
}

export const EXIT_PAGES: Page[] = [
  {
    id: "selling", title: "Selling the company", section: "exit",
    summary: "Sell for Equity, keep the skill tree, start again. Every founder's dream, every employee's surprise.",
    aliases: ["sell", "acquisition", "acquire", "exit", "prestige", "reset", "acquirer", "offer premium"],
    hints: ["sell", "tab-acquisition"],
    see: ["equity", "town-worth", "term-sheets", "fire-sale", "skill-tree", "founders", "valuation", "ascension"],
    body: () => [
      { p: `Selling is the game's prestige. Once you've accrued **${worth(ACQUISITION_THRESHOLD)}** of [[valuation]] this run, the Acquisition tab lets you sell. A sale banks [[equity|Equity]] and an **Exit**, wipes the company, and sends you back to [[founding]] with a new [[founders|founder]], new land and a new [[term-sheets|term sheet]].` },
      { stats: [
        ["Needs", `**${worth(ACQUISITION_THRESHOLD)}** valuation this run`],
        ["At the threshold", `**${EQUITY_BASE}** Equity, before multipliers`],
        ["Grows as", `(valuation ÷ ${worth(ACQUISITION_THRESHOLD)})^**${round(EQUITY_EXP)}**`],
        ["Town bonus", `up to **+${pct(TOWN_BONUS_CAP)}**`],
        ["Acquirer's premium", `**${times(OFFER_PREMIUM)}**, for ${secs(OFFER_MS / 1000)}`],
        ["Fire sale", `**${pct(FIRE_SALE)}** of the price`],
      ] },
      { h: "What a sale pays" },
      { p: `Equity = ⌊ **${EQUITY_BASE}** × (valuation accrued ÷ **${worth(ACQUISITION_THRESHOLD)}**)^**${round(EQUITY_EXP)}** × tree × (1 + vape juice) × mandates × (1 + town) × (1 + kicker) × your share × diligence ⌋. Nothing below the threshold.` },
      { list: [
        "**Tree**: the [[skill-tree]]'s Equity nodes (Exit Strategy, and Incorporation at the root).",
        "**Vape juice**: the [[juice-shop|juice shop]]'s Equity branch.",
        `**Mandates**: the [[mandates|board mandate]]${acquihire ? ` [[mandate-${acquihire.id}|${acquihire.name}]], +${pct(acquihire.equityBoostPerLevel ?? 0)} a level` : " that boosts Equity"}.`,
        `**Town**: up to +${pct(TOWN_BONUS_CAP)} for a good town: see [[town-worth]].`,
        "**Kicker**: your [[term-sheets|term sheet]]'s bonus, if you've met its goal.",
        "**Your share**: what the [[investors|investor]] leaves you: one minus their stake, times the board and option pool cuts.",
        `**Diligence**: ${and(DILIGENCE_MULT.map((k) => times(k)))} by how many checks the last [[event-diligence|due diligence]] passed; ×1 before any.`,
      ] },
      { p: `Returns diminish: each time valuation quadruples, Equity grows only **${times(Math.pow(4, EQUITY_EXP))}**. Selling more often for less can beat holding out.` },
      { table: { head: ["Valuation", "Equity before multipliers"], rows: [1, 2, 4, 9, 16, 25, 100, 1000, 10000].map((k) => [worth(ACQUISITION_THRESHOLD * k), `**${rawEquity(ACQUISITION_THRESHOLD * k)}**`]) } },
      ...saleNow(),
      { h: "An acquirer at the door" },
      { p: `Once the company can be sold, an [[event-offer|acquirer may come knocking]]. Accepting sells with a **${times(OFFER_PREMIUM)}** premium on the Equity; the offer stands for **${secs(OFFER_MS / 1000)}**. A term sheet's **first refusal** halves the premium (to ${times(1 + (OFFER_PREMIUM - 1) / 2)}); a **no-shop** means no acquirers at all. Your next offer's premium: **${times(safe(() => offerPremium(), OFFER_PREMIUM))}**.` },
      { h: "What a sale keeps" },
      { list: [
        "**Kept**: Equity and Exits, the [[skill-tree]], [[mandates|board mandate]] levels, the [[vape-shop|vape shop]] (achievements and juice), each founder's exits, the [[machine|Machine]] and its Weights, the [[generations|generation]], and your [[leaders]] as [[linkedout|LinkedOut]] connections.",
        "**Wiped**: money, staff, [[upgrades]], [[innovation]], [[valuation]], the founder, the term sheet and the map. The [[ai-meter|AI meter]] restarts at the floor set by the generation's sales.",
        "**Given back**: the [[module-seed-round|Seed Round]] module's money, and the Permanent Acqui-hire keystone's interns.",
      ] },
      { h: "Exits" },
      { p: `Each sale banks an Exit. Exits unlock [[founders]] and can be spent: one buys **${RESPECS_PER_EXIT}** respec points for the [[skill-tree]], or rerolls the investors at founding. Each founder's own exits grow their perks.` },
      { note: "An [[ascension|Ascension]] pays the same Equity as a sale but isn't one: no Exit, and nothing for the founder.", tone: "tip" },
    ],
  },
  {
    id: "equity", title: "Equity", section: "exit",
    summary: "The prestige currency: earned by selling, spent on the skill tree, kept for good.",
    aliases: ["prestige currency", "equity points", "node cost"],
    see: ["selling", "skill-tree", "fire-sale", "town-worth", "juice-shop"],
    body: () => {
      const st = safe(() => usePrestigeStore.getState(), null);
      const eq = safe(() => computeEquityMultipliers(), { prestige: 1, juice: 0 });
      return [
        { p: "A [[selling|sale]] pays Equity, as does an [[ascension|Ascension]] (the same amount); a [[fire-sale]] pays a fraction. You never lose it." },
        { p: `Spend it on the [[skill-tree]], one node at a time. With *n* nodes owned, the next costs round(${round(COST_BASE)} × ${round(COST_GROWTH)}ⁿ) + n, so the first is **${nodeCost(0)}**. A respec refunds the latest node's cost.` },
        { table: { head: ["Nodes owned", "Next costs"], rows: [0, 1, 2, 4, 9, 19, 29, 49, 74, 99].map((n) => [String(n), `**${nodeCost(n)}**`]) } },
        { h: "Raising a sale's Equity" },
        { list: [
          "More valuation this run, with diminishing returns: see [[selling]].",
          "The [[skill-tree]]'s Equity nodes.",
          "The [[juice-shop|juice shop]]'s Equity branch.",
          "The Acquihire Premium [[mandates|mandate]].",
          "A good town: [[town-worth]].",
          "A met [[term-sheets|term sheet]] goal, a good [[event-diligence|due diligence]] or an [[event-offer|acquirer's premium]].",
        ] },
        { h: "Lowering it" },
        { list: [
          "The investor's stake and the deal's other cuts: see [[counter-offers]].",
          "A bad due diligence.",
          "The Permanent Acqui-hire keystone, which halves it.",
        ] },
        ...(st ? [{ h: "Yours now" } as Block, { stats: [
          ["Equity", `**${round(st.equity.toNumber())}**`],
          ["Exits", `**${st.exits}**`],
          ["Nodes owned", `**${st.allocated.length}**`],
          ["Next node", `**${safe(() => st.getNextCost(), 0)}** Equity`],
          ["Tree multiplier", `**${times(eq.prestige)}**`],
          ["Juice bonus", `**+${pct(eq.juice)}**`],
        ] as const } as Block] : []),
      ];
    },
  },
  {
    id: "fire-sale", title: "Fire sale", section: "exit",
    summary: "A failed shutdown: the AI sells the company cheap, and the next one's AI is the Rogue.",
    aliases: ["failed shutdown", "sold out", "rogue sale"],
    hints: ["fire-sale"],
    see: ["shutdown", "nature-rogue", "selling", "equity"],
    body: () => {
      const f = safe(() => fireSaleNow(), null);
      return [
        { p: `Fail to [[shutdown|shut the AI down]] and it sells the company itself. You get **${pct(FIRE_SALE)}** of a sale's Equity, with no acquirer's premium, even if the company wasn't yet for sale.` },
        { list: [
          "It counts as a [[selling|sale]]: you bank an Exit and the founder's exits go up.",
          `The AI meter is set to **${ROGUE_FROM}%** and the next company's AI is the [[nature-rogue|Rogue]], for that company only.`,
        ] },
        ...(f ? [{ h: "If it happened now" } as Block, { stats: [
          ["Sale would pay", `**${round(f.worth.toNumber())}** Equity`],
          ["Fire sale pays", `**${round(f.equity.toNumber())}** Equity`],
          ["AI meter", `**${round(f.meter)}%**`],
        ] as const } as Block] : []),
      ];
    },
  },
  {
    id: "town-worth", title: "What a town is worth", section: "exit",
    summary: "Grown houses, open services and wonders add to a sale's Equity.",
    aliases: ["town bonus", "town value", "sale bonus"],
    see: ["selling", "house-growth", "services", "wonders"],
    body: () => [
      { p: `A sale pays a bonus for a town that's good to live in, not just big, up to **+${pct(TOWN_BONUS_CAP)}**.` },
      { table: { head: ["For each", "Adds"], rows: [
        ["house tier [[house-growth|grown]]", `**+${pct(PER_GROWN)}**`],
        ["[[services|service]] open (building or ground floor)", `**+${pct(PER_SERVICE)}**`],
        ["[[wonders|wonder]] standing", `**+${pct(PER_WONDER)}**`],
      ] } },
      { p: `You reach the cap with, say, ${Math.ceil(TOWN_BONUS_CAP / PER_GROWN)} house tiers, ${Math.ceil(TOWN_BONUS_CAP / PER_SERVICE)} services, ${Math.ceil(TOWN_BONUS_CAP / PER_WONDER)} wonders, or a mix. Unfinished buildings don't count.` },
      { stats: [["Your town", `**+${pct(safe(() => townBonusNow(), 0))}**`]] },
    ],
  },
  {
    id: "term-sheets", title: "Term sheets", section: "exit",
    summary: "The deal signed at founding: an investor's money, a goal for the run, and the clauses.",
    aliases: ["term sheet", "investor goal", "kicker", "milestone", "deal", "clauses", "reroll"],
    see: ["investors", "counter-offers", "selling", "founding"],
    body: () => {
      const t = safe(() => termStatus(), null);
      const lines = safe(() => dealLines(useSessionStore.getState().termClauses as never), []);
      return [
        { p: `The last step of [[founding]] is signing a term sheet. **${NEUTRAL_PRESTIGE_MODIFIERS.termSheets}** [[investors]] send opening drafts (five with the [[skill-tree]]'s Founder Worship node), drawn from **${TERM_SHEETS.length}** for your land. Spend an Exit to reroll them.` },
        { p: "Each investor sets a **goal**: something to have or avoid when you sell, or a deadline. Meet it and its **kicker** adds to the sale's Equity; miss it and you only lose the kicker. The five **clauses** apply either way." },
        { h: "The clauses" },
        ...CLAUSES.map((c): Block => ({ table: { head: [`${c.number}. ${c.title}`, "Does", "Appetite"], rows: c.options.map((o) => [
          `**${o.label}**`, o.says, c.id === "investment" ? "theirs to judge: see [[counter-offers]]" : signed(o.appetite),
        ]) } })),
        { h: "How the clauses work" },
        { list: [
          "**Investment**: money at founding in exchange for a stake, their share of the sale's Equity.",
          "**Board**: an investor board makes [[mandates]] cheaper and the sale smaller.",
          "**Option pool**: cheaper hires, a smaller sale.",
          "**Milestone**: a harder goal for a bigger kicker. Counts never go below one; the AI meter and morale never above 99; leaders never above three.",
          "**Exclusivity**: first refusal halves an [[event-offer|acquirer's premium]]; a no-shop means no acquirers at all.",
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
        { p: "Each investor opens with a draft they'd sign. Change any clause and send it back; they'll only sign one that meets their **demand**." },
        { h: "Appetite" },
        { p: "Each option adds or costs **appetite** (▲ and ▼). A deal's appetite is the sum over its five clauses, counting the one they **care** about twice. They sign if it reaches their demand." },
        { list: [
          "Founder-friendly options (a founder board, no pool, an easy milestone, an open market) cost appetite; investor-friendly ones earn it. The clause tables are on [[term-sheets]].",
          `The **investment** is theirs to judge: the cheque they planned pleases them, other sizes cost, and none costs most. For ${sample.investor} (cheque: ${optionLabel("investment", sample.cheque)}): ${and(clauseOf("investment").options.map((o) => `${o.label} ${signed(clauseAppetite(sample.id, "investment", o.id))}`))}.`,
          "Their opening draft starts from their cheque and plain terms, then pushes the clause they care about their way, then the others, until it meets their demand.",
          "Well above their demand they're keen; at it, they'll sign; below it, they refuse.",
          `A [[event-diligence|due diligence]] that passes every check makes the next company's investors ask **${SWEETENER}** less.`,
        ] },
        { h: "Each investor's demand" },
        { table: { head: ["Investor", "Demand", "Cares about", "Opening draft"], rows: INVESTORS.map((i) => {
          const o = NEGOTIATORS[i.id].opening;
          return [`**${i.investor}**`, String(safe(() => demandOf(i.id), i.demand)), clauseOf(i.cares).title, CLAUSES.map((c) => optionLabel(c.id, o[c.id])).join(" · ")];
        }) } },
        { h: "Not the AI's counter" },
        { p: `Refuse an [[takeover|AI takeover]] and the AI counters: another building, a bigger allowance, or neither. It waits **${secs(COUNTER_WAIT)}** for your answer, then takes neither. Each allowance it wins takes **${pct(COUNTER_SHARE)}** more of income, up to **${pct(COUNTER_SHARE_MOST)}**.` },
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
        { p: `There are **${INVESTORS.length}** investors. ${NEUTRAL_PRESTIGE_MODIFIERS.termSheets} are drawn for each land (always the same ones for the same land); an Exit rerolls them. Their goals push different play: a quick sale or a patient one, a big town or a small one, lots of hires or a skeleton crew, the AI or none of it.` },
        ...(sweet ? [{ note: `Your last due diligence passed every check: investors ask ${SWEETENER} less this time.`, tone: "tip" } as Block] : []),
        { table: { head: ["Investor", "Goal", "Kicker", "Cheque", "Cares about"], rows: INVESTORS.map((i) => [
          `**${i.investor}**${i.id === current ? " ✓" : ""}`, sheet(i.id)?.goal ?? "", `+${pct(i.bonus)}`, optionLabel("investment", i.cheque), clauseOf(i.cares).title,
        ]) } },
        { p: "Kickers are shown at their plan: an easier milestone lowers it, a stretch or moonshot raises it. See [[term-sheets]] for the clauses and [[counter-offers]] for bargaining." },
      ];
    },
  },
];
