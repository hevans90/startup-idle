/**
 * SELLING AND THE DEAL: what a sale pays and why — the Equity formula, the
 * town's bonus, an acquirer's premium, the fire sale, what Equity buys — and the
 * sponsor signed at founding: their rule, their event, their goal.
 * Read from game/acquisition, game/sponsors, game/term-sheets, and the counter's store.
 * @see game/acquisition, game/sponsors, game/term-sheets
 */
import Decimal from "break_infinity.js";

import {
  ACQUISITION_THRESHOLD, EQUITY_BASE, EQUITY_EXP, FIRE_SALE, OFFER_PREMIUM, TOWN_BONUS_CAP,
  accruedForEquity, canAcquire, offerPremium, offerPremiumNow, pendingEquity, townBonusNow,
} from "../../game/acquisition";
import { SPONSORS, SWEETENER, sponsorNow, sponsorSaleMult } from "../../game/sponsors";
import { TERM_SHEETS, termBonusNow, termStatus } from "../../game/term-sheets";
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
      ["Your share", `**${pct(safe(() => sponsorSaleMult(), 1))}**`],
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
    { p: `Once the company can be sold, an [[event-offer|acquirer may come knocking]]: accept within **${secs(OFFER_MS / 1000)}** to sell with a **${times(OFFER_PREMIUM)}** premium. Your next offer's premium: **${times(safe(() => offerPremium(), OFFER_PREMIUM))}**.` },
    { h: "Fire sale" },
    { p: `Fail to [[shutdown|shut the AI down]] and it sells the company itself, for **${pct(FIRE_SALE)}** of a sale's Equity, with no premium, even if the company wasn't yet for sale. It counts as a sale (an Exit, and one for the founder). The AI meter is set to **${ROGUE_FROM}%** before the sale, which keeps of it [[ai-meter|what any sale keeps]], and the next company's AI is the [[nature-rogue|Rogue]].` },
    { h: "Spending Equity" },
    { p: `Equity is never lost. Spend it on the [[skill-tree]], one node at a time: with *n* owned, the next costs round(${round(COST_BASE)} × ${round(COST_GROWTH)}ⁿ) + n. A respec refunds the latest node's cost.` },
    { table: { head: ["Nodes owned", "Next costs"], rows: [0, 1, 2, 4, 9, 19, 29, 49, 74, 99].map((n) => [String(n), `**${nodeCost(n)}**`]) } },
    { h: "What a sale keeps" },
    { list: [
      "**Kept**: Equity and Exits, the [[skill-tree]], [[mandates|board mandate]] levels, the [[vape-shop|vape shop]] (achievements and juice), each founder's exits, the [[machine|Machine]] and its Weights, the [[generations|generation]], what the AI learned in [[training]], and your [[leaders]] as [[linkedout|LinkedOut]] connections.",
      "**Halved**: the [[ai-meter|AI meter]], never under the floor set by the generation's sales; full, it stays full.",
      "**Reset**: money, staff, agents, [[upgrades]], [[innovation]], managers and the culture deck, [[valuation]] left unspent, the founder, the sponsor and the map.",
      "**Given back**: the [[module-seed-round|Seed Round]] module's money, and the Permanent Acqui-hire keystone's interns, who start when the garage opens.",
    ] },
    { h: "Exits" },
    { p: `Exits unlock [[founders]] and can be spent: one buys **${RESPECS_PER_EXIT}** [[skill-tree]] respec points, or rerolls the sponsors at founding. Each founder's own exits grow their perks.` },
    { note: "An [[ascension|Ascension]] pays the same Equity as a sale but isn't one: no Exit, and nothing for the founder.", tone: "tip" },
  ],
};

export const EXIT_PAGES: Page[] = [
  merged(SELLING, FOLDED),
  merged({
    id: "term-sheets", title: "Sponsors", section: "exit",
    summary: "Who backs the company at founding: a house rule for the run, an event of their own, and a goal with a kicker.",
    aliases: ["sponsor", "term sheet", "investor", "investors", "vc", "backer", "fund", "kicker", "goal", "stake", "reroll", "house rule"],
    see: ["founding", "selling", "event-diligence"],
    body: () => {
      const t = safe(() => termStatus(), null);
      const now = safe(() => sponsorNow(), null);
      const sweet = safe(() => useExitsStore.getState().sweetener, false);
      const goal = (id: string) => TERM_SHEETS.find((x) => x.id === id)?.goal ?? "";
      return [
        { p: `The last step of [[founding]] is signing with a sponsor. **${NEUTRAL_PRESTIGE_MODIFIERS.termSheets}** of the **${SPONSORS.length}** offer (five with the [[skill-tree]]'s Founder Worship node), the same ones for the same land. An Exit rerolls them.` },
        { list: [
          "**Cheque**: money at founding.",
          "**Stake**: their share of the sale's Equity.",
          "**House rule**: an upside and a downside, all run.",
          "**Their event**: comes only while they back you, and comes back 15 minutes after each one ends.",
          "**Goal**: meet it when you sell and the **kicker** adds to the sale's Equity. A goal with a clock counts time played: not paused, and not away.",
        ] },
        ...(sweet ? [{ note: `Your last [[event-diligence|due diligence]] passed every check: this time sponsors take ${pct(SWEETENER)} of their usual stake.`, tone: "tip" } as Block] : []),
        { table: { head: ["Sponsor", "House rule", "Event", "Goal", "Kicker", "Cheque · stake"], rows: SPONSORS.map((sp) => [
          `**${sp.name}**${sp.id === now?.id ? " ✓" : ""}`, `▲ ${sp.rule.up}; ▼ ${sp.rule.down}`, `[[event-${sp.event}]]`, goal(sp.id),
          `+${pct(sp.kicker)}`, `${formatCurrency(sp.cash)} · ${pct(sp.stake)}`,
        ]) } },
        ...(t ? [{ h: "This company's sponsor" } as Block, { stats: [
          ["Sponsor", `**${t.sheet.investor}**`],
          ["Goal", t.goal],
          ["Kicker", `**+${pct(t.bonus)}** Equity`],
          ["Progress", `${t.progress.text}${t.progress.met ? " · **met**" : ""}`],
          ["Your share", `**${pct(safe(() => sponsorSaleMult(), 1))}**`],
        ] as const } as Block] : []),
      ];
    },
  }, [
    { id: "investors", title: "Investors", section: "exit", summary: "", aliases: [], body: () => [] },
  ]),
  {
    id: "counter-offers", title: "The AI's counter", section: "exit",
    summary: "Refuse an AI takeover and it counters: another building, a bigger allowance, or neither.",
    aliases: ["counter offer", "counter"],
    see: ["takeover"],
    body: () => [
      { p: `Refuse an [[takeover|AI takeover]] and the AI counters: another building, a bigger allowance, or neither. It waits **${secs(COUNTER_WAIT)}**, then takes neither. Each allowance it wins takes **${pct(COUNTER_SHARE)}** more of income, up to **${pct(COUNTER_SHARE_MOST)}**.` },
    ],
  },
];
