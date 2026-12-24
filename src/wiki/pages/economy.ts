/**
 * THE WIKI'S PAGES: money and growth — money and its multipliers,
 * innovation, managers, the culture deck (every card on one page), valuation,
 * the board's mandates and morale. Read from the game's own
 * tables and functions, never copied. @see wiki/model, game/culture,
 * valuation.store, innovation.store, game/satisfaction, generator-income
 */
import Decimal from "break_infinity.js";

import {
  AI_SET_AT, AI_TAGS, CARDS, FREEZE_HALVES, FREEZE_LEAST, HACKATHON_TRACK, HAPPY_AT, MAX_RANK, OFFER_SIZE, PIVOT_SECONDS,
  RANK_PRICE, SET_AT, SURGE_SECONDS, TAG_SETS, TRACK_AI, TRACK_TAGS, cardAt, cardSeconds, cultureEffects, emptyDeck,
  inForce, says, setAt, tagCounts, type Card, type Tag, type Track,
} from "../../game/culture";
import { HANDBOOK_POINTS } from "../../game/skill-tree";
import {
  INTERN_INNOVATION_SWING, SATISFACTION_MAX, SATISFACTION_MIN, SATISFACTION_REVENUE_MULT_AT_MAX, SATISFACTION_REVENUE_MULT_AT_MIN,
  dev10xSatisfactionExponentDelta, internSatisfactionIpsMultiplier, satisfactionRevenueMultiplier, stepSatisfactionScores, vibeSlopMultiplier,
} from "../../game/satisfaction";
import { MORALE_PARTS, moralePartsNow, moraleTarget, type MoralePart } from "../../game/morale-parts";
import { MORALE_SECONDS } from "../../game/morale";
import { ACQUISITION_THRESHOLD } from "../../game/acquisition";
import { PROJECTS, type FeatureId } from "../../game/projects";
import { FOUNDERS } from "../../game/founders.catalog";
import { GENERATOR_TYPES, useGeneratorStore, VALUATION_EXP, VALUATION_SCALE, type GeneratorId } from "../../state/generators.store";
import {
  ManagerKeyValues, MANGER_TICK_INTERVAL, PROGRESS_THRESHOLD, baseManagerCost, initialManagerState, managerCostGrowth, nextManagerCost,
  boostAfter, useInnovationStore, type ManagerKeys,
} from "../../state/innovation.store";
import { percent } from "../../game/wording";
import { MANDATES, useValuationStore, type MandateDef } from "../../state/valuation.store";
import { useMoneyStore } from "../../state/money.store";
import { workMorale } from "../../game/culture";
import { merged, type Block, type Page } from "../model";
import { and, cap, delta, money, pct, round, safe, secs, times } from "../fmt";
import { kindLink } from "./people";

const KINDS: readonly GeneratorId[] = ["intern", "vibe_coder", "10x_dev"];
/** The project that grants a feature: the building that opens it. */
const grantedBy = (f: FeatureId) => PROJECTS.find((p) => p.grants === f);
const projectLink = (f: FeatureId) => { const p = grantedBy(f); return p ? `[[project-${p.id}|${p.name}]]` : "its project"; };
const num = (d: Decimal | number) => (typeof d === "number" ? d : d.toNumber());

// ─── Managers ────────────────────────────────────────────────────────────────

const TRACK_NAME: Record<Track, string> = { agile: "Agile", corpo: "Corpo", sales: "Sales" };
/** What each track's tiers multiply, as the modifiers read it. @see computeModifiers */
const TRACK_BOOSTS: Record<ManagerKeys, string> = {
  agile: "[[innovation]]",
  corpo: "[[money]]",
  sales: "[[valuation]] growth",
};
/** Seconds of one manager's work for a tier, from tier `t`: 100 progress at a tick each `MANGER_TICK_INTERVAL`. */
const tierSecondsAt = (k: ManagerKeys, t: number) => {
  const m = initialManagerState[k];
  const perTick = m.growthRate.toNumber() / m.tierScalingExponent.toNumber() ** t;
  return (PROGRESS_THRESHOLD.toNumber() / perTick) * (MANGER_TICK_INTERVAL / 1000);
};
/** Innovation to assign the first `n` managers to a track. */
const managersCost = (n: number) => baseManagerCost.mul(managerCostGrowth.pow(n).sub(1)).div(managerCostGrowth.sub(1)).toNumber();

// ─── Culture deck ────────────────────────────────────────────────────────────

const TAG_WORDS: Record<Tag, string> = {
  hustle: "more output from tired people",
  wellness: "a happier town, at some cost",
  growth: "more beds, cheaper and faster hiring",
  chaos: "innovation, and a mess",
  agentic: "harder-working agents and a faster AI meter",
  hallucination: "money and innovation rolled each minute",
  safety: "a slower, safer AI",
};
const tagName = (t: Tag) => cap(t);
const isAi = (t: Tag) => AI_TAGS.includes(t);
const cardLink = (c: Card) => `[[card-${c.id}|${c.name}]]`;
const whoFor = (c: Card) => (c.only ? kindLink(c.only, true) : "everyone");
/** The slot's price: the n-th slot (the first free) costs n. @see slotPrice */
const slotPriceFor = (slots: number) => slots + 1;
const liveDeck = () => safe(() => useGeneratorStore.getState().employeeManagement.deck, emptyDeck());
const deckPoints = () => safe(() => useGeneratorStore.getState().getDeckPoints(), 0);
/** The most of a kind who can ever be home, cards or no cards, but under Sabbaticals. @see cultureEffects */
const REMOTE_MOST = safe(() => cultureEffects(emptyDeck(), undefined, [{ remote: 99 }]).remote, 0.9);

/** What a card's keystone rule does, explained: its numbers from the rule itself. */
function ruleNote(c: Card): string {
  const r = c.rule;
  switch (c.id) {
    case "hotdesk": return "Anyone sits at any kind's workplace: nobody is [[desks|deskless]] while a desk is spare.";
    case "crunch": return `Output **${times(r.dayOutput ?? 1)}** in daylight, not at [[night]].`;
    case "stack": return "[[leaders|Leaders]] rank up without limit.";
    case "hiretofire": return `A free vibe coder for every **${round(1 / (r.vibePerIntern || 1))}** interns hired, bed permitting.`;
    case "shipit": return "[[building-sites|Crews]] never wait for deliveries.";
    case "lunch": return "Lunches meet every [[town-needs|need]] of nearby houses, not just food and coffee.";
    case "remote": return "Home workers join their leader's team and get the full bonus.";
    case "fourday": return `Kinds with morale above **+${HAPPY_AT}** get **${times(r.happyAttendance ?? 1)}** money and innovation.`;
    case "therapy": return "Nobody moves out over a house's [[home-mood|mood]].";
    case "sabbatical": return "Every 10x dev works from home at full output, off their leader's team unless Remote Fridays' rule is in force.";
    case "housing": return "Houses next to a workplace of their kind need no desks.";
    case "pipeline": return `Auto-buy gains **+${round((r.autoBuyPer ?? 0) * 1000)}** hire a second for every 1,000 employed.`;
    case "freeze": return `Hire prices halve every **${secs(FREEZE_HALVES)}** in force, down to **${pct(FREEZE_LEAST)}**; removing it resets the clock.`;
    case "shuttle": return "Houses with no road to work still get their people there. See [[commute]].";
    case "mentorship": return "Interns earn at the vibe coders' base rate.";
    case "hackathon": return `Vibe coders' innovation is **${times(r.cleanInnovation ?? 1)}** while no [[slop]] tank is spilling.`;
    case "movefast": return "Offices seat people while still being built.";
    case "vibesonly": return `Vibe coders' innovation is **${times(r.messInnovation ?? 1)}** while any slop tank is spilling.`;
    case "pivot": return "Pivots no longer swap a card out; each brings in another of your cards, in a slot of its own.";
    case "openplan": return "Each leader leads every kind.";
    case "autonomous": return "Agents keep working during a [[training]] run.";
    case "swarm": return "Every rack runs at full power, wherever it is. See [[racks]].";
    case "selfimprove": return `Each finished [[training]] run ranks every card up for **${secs(SURGE_SECONDS)}**.`;
    case "guess": return "Rolls below ×1 are rerolled once.";
    case "phantom": return `When a minute's money vanishes, innovation is **${times(r.vanishPays ?? 1)}** instead.`;
    case "benchmark": return "The innovation die multiplies money too.";
    case "redteam": return "A [[shutdown]] no longer deletes the agents.";
    case "constitution": return "The [[traits|trait]] the AI passes on at [[ascension]] never mutates.";
    case "killswitch": return `A [[shutdown]] banks **${pct(r.shutdownPays ?? 0)}** of the [[ascension|Weights]] an Ascension would have paid.`;
  }
  return c.keystone;
}

/** What the cards' trade words mean in the game, beyond their numbers. */
const TERMS = (): string[] => [
  "**Deskless work**: how much someone without a [[desks|desk]] gets done. **Desks**: how many the same offices seat.",
  `**Working from home**: no desk or commute, but on no leader's team. At most **${pct(REMOTE_MOST)}** of a kind (Sabbaticals aside).`,
  "**Attendance** below 100% cuts money and innovation by that share.",
  "**Spill upset**: how much mood houses lose to sludge, foul water and floods. See [[home-mood]].",
  "**Beds per house**: the beds in every [[housing|house]] of the kind.",
  "**Auto-buy**: hires a second while you can pay and house them. **No auto-buy** stops all automatic hiring of the kind, leaders' included.",
  "**Price curve**: adds to hire price growth; below zero it flattens it. See [[hiring]].",
  "**Free commute**: tiles of travel before a [[commute]] costs output.",
  "**Lunch for homes**: meets food and coffee for houses that close to the kind's workplaces. **Build prices**: the price of every building.",
  "**Build speed**: how fast crews build [[building-sites|sites]]. **Slop**: how much [[slop]] each vibe coder makes.",
  "**Leader ranks**: each rank's output. **Leaders lead everyone**: a leader's full bonus to the whole kind. See [[leaders]].",
  "**Agent boost**: each agent's boost to income. **AI meter**: how fast the [[ai-meter]] rises. **Agents a rack**: how many each rack runs. See [[agents]].",
  "**Die**: rolls evenly between its limits once a minute. **Vanish**: the chance each minute that the minute's money is lost.",
  "**Dark after a shutdown**: how long racks stay dark after a [[shutdown]]. **Weights at Ascension**: the Weights an [[ascension]] banks, by the share of the generation's time, time away included, the card (or its set) was in force: ×2 held for half of it is ×1.5. **Training**: how fast a [[training]] run goes.",
];

/** One stub a card, folded into the culture page so its id still opens there. */
const cardStub = (c: Card): Page => ({
  id: `card-${c.id}`, title: c.name, section: "economy", summary: `${says(c, 1)}.`,
  aliases: [c.tag, c.keystone], body: () => [],
});

// ─── Mandates ────────────────────────────────────────────────────────────────

const mandateCostAt = (m: MandateDef, level: number) => m.baseCost * m.costGrowth ** level;
const mandateTotalTo = (m: MandateDef, levels: number) => Array.from({ length: levels }, (_, k) => mandateCostAt(m, k)).reduce((a, b) => a + b, 0);
const SYNERGY = MANDATES.find((m) => m.synergyMultPerLevel);

function mandateEffect(m: MandateDef, level: number): string {
  if (m.synergyMultPerLevel) return `other mandates' money and innovation bonuses ${delta(m.synergyMultPerLevel * level)}`;
  if (m.equityBoostPerLevel) return `[[equity]] at a sale ${times(1 + m.equityBoostPerLevel * level)}`;
  if (m.satisfactionGainPerLevel) return `morale moves ${times(1 + m.satisfactionGainPerLevel * level)} as fast`;
  const parts: string[] = [];
  if (m.moneyMultPerLevel) parts.push(`money ${delta(m.moneyMultPerLevel * level)}`);
  if (m.innovationMultPerLevel) parts.push(`innovation ${delta(m.innovationMultPerLevel * level)}`);
  return and(parts);
}

/** One stub a mandate, folded into the mandates page so its id and in-game handle still open there. */
const mandateStub = (m: MandateDef): Page => ({
  id: `mandate-${m.id}`, title: m.name, section: "economy", summary: m.description,
  aliases: [m.id.replace("_", " ")], hints: [`mandate-${m.id}`], body: () => [],
});

// ─── Morale ──────────────────────────────────────────────────────────────────

/** How much of the gap to its target morale closes a second. @see stepSatisfactionScores */
const DRIFT = safe(() => stepSatisfactionScores({ intern: 0, vibe_coder: 0, "10x_dev": 0 }, { intern: SATISFACTION_MAX }, 1).intern / SATISFACTION_MAX, 0.05);
/** Seconds for half the gap to close. */
const HALF_LIFE = Math.log(0.5) / Math.log(1 - DRIFT);
const PART_WORDS: Record<MoralePart, string> = {
  home: "the mood of the houses they live in. See [[home-mood]]",
  work: `the [[culture]] cards in force. ${and(CARDS.filter((c) => c.ranks.some((r) => (r.morale ?? 0) < 0)).map((c) => c.name))} cost morale; the Wellness set adds it`,
  leaders: "their [[leaders|leader]]'s personality and [[leader-perks|perks]]: in full for the team, half for the rest",
  events: `[[events]] such as a hackathon, a flood or the AI's memos, each felt for **${secs(MORALE_SECONDS)}** (a day), plus the AI's story (see [[chapters]])`,
  founder: "[[traits]] fused into your [[founders|founder]]",
};

// ─── Pages ───────────────────────────────────────────────────────────────────

/** The multipliers page, folded into money: its id and links still open there. */
const MULTIPLIERS_STUB: Page = {
  id: "multipliers", title: "Multipliers", section: "economy",
  summary: "Everything that multiplies money, innovation and valuation.",
  aliases: ["modifiers", "bonuses", "breakdown", "popover", "boost", "where money comes from"], body: () => [],
};

export const ECONOMY_PAGES: Page[] = [
  merged({
    id: "money", title: "Money", section: "economy",
    summary: "What your staff earn and you spend on hires, upgrades and building, and what multiplies it.",
    aliases: ["cash", "income", "dollars", "per second", "$"], hints: ["counter-money"],
    see: ["hiring", "upgrades", "build-costs", "innovation", "valuation"],
    body: (): Block[] => {
      const have = safe(() => useMoneyStore.getState().money.toNumber(), 0);
      const rate = safe(() => useGeneratorStore.getState().getMoneyPerSecond(), 0);
      const mb = safe(() => useGeneratorStore.getState().getMoneyBreakdown(), null);
      // (Of a kind's own parts, a column for each that does something for one of them.)
      const acting = (mb?.perGenerator[0]?.factors ?? []).map((_, k) => k).filter((k) => mb!.perGenerator.some((g) => g.factors[k].mult !== 1));
      return [
        { stats: [["Now", `**${money(have)}**`], ["Earning", `**${money(rate)}**/s`]] },
        { h: "Income" },
        { list: [
          `**Employees**: ${and(GENERATOR_TYPES.map((g) => `${kindLink(g.id as GeneratorId, true)} ${money(g.baseProduction / (g.interval / 1000))}`))} a second each, before multipliers.`,
          "**Seaports**: every ship pays a fee. See [[seaports]] and [[trade]].",
          "**Timber**, [[farms|farm]] harvests and convoys. See [[vegetation]] and [[harvest]].",
          "**Events** that pay out. See [[events]].",
        ] },
        { h: "Spending" },
        { list: [
          "[[hiring|Hiring]] and [[upgrades]].",
          "[[build-costs|Buildings]], [[tool-paintRoad|roads]], [[tool-pipe|pipes]], [[tool-sewer|sewers]] and [[tool-dredge|dredging]], priced off your income.",
          "[[building-sites|Landmark deliveries]].",
          "[[pumps|Pump]] running costs, [[events|event]] fines and clearing derelicts.",
        ] },
        { h: "Multipliers" },
        { p: "Hover any counter at the top to see its multipliers now. Each kind earns its base rate × headcount, then:" },
        { list: [
          "**Innovation boost**. See [[innovation]].",
          "**Corpo [[managers]]** and **money [[mandates]]**.",
          "**[[upgrades|Upgrades]]** for that kind.",
          "**Culture and events**: [[culture]] cards and what an [[events|event]] does while it lasts. Your **sponsor**'s rule is its own part.",
          "**The map**: [[desks]] and [[building-sites]], leaders' teams, cafés, [[town-needs|needs met]] and [[wonders]].",
          "**[[agents|AI agents]]** at work, and fused [[traits]], quests and seals (see [[chapters]]).",
          `**Morale**: ${times(SATISFACTION_REVENUE_MULT_AT_MIN)} to ${times(SATISFACTION_REVENUE_MULT_AT_MAX)}. See [[morale]].`,
          "**Leader** of that kind and past leaders' legacy, and the **founder** bonus for it. See [[leaders]] and [[founders]].",
          "Then for everyone: [[vape-shop]] juice, headcount bonuses, the founder's money bonus and the [[skill-tree]].",
        ] },
        ...(mb ? [{ table: { head: ["Company-wide", "Now"], rows: mb.globals.map((g) => [g.label, times(g.mult)]) } } as Block,
          ...(mb.perGenerator.length ? [{ table: { head: ["Kind", "Each", "All", ...acting.map((k) => cap(mb.perGenerator[0].factors[k].label))], rows: mb.perGenerator.map((g) => [
            kindLink(g.id as GeneratorId, true), `${money(g.perUnit)}/s`, `${money(g.total)}/s`, ...acting.map((k) => times(g.factors[k].mult)),
          ]) } } as Block] : [])] : []),
        { p: "Innovation's multipliers are on [[innovation]], valuation's on [[valuation]], hire prices' on [[hiring]]." },
        { h: "Starting cash" },
        { table: { head: ["Founder", "Starting cash"], rows: FOUNDERS.map((f) => [`[[founder-${f.id}|${f.name}]]`, money(f.startingCash)]) } },
        { note: "A sale pays on [[valuation]], not money, so spending never lowers it.", tone: "tip" },
      ];
    },
  }, [MULTIPLIERS_STUB]),
  {
    id: "innovation", title: "Innovation", section: "economy",
    summary: "The second currency: holding it boosts all output, spending it buys managers and more.",
    aliases: ["ideas", "research", "I", "innovation boost", "log"], hints: ["counter-innovation", "tab-innovation"],
    see: ["managers", "culture", "agents", "labs"],
    body: (): Block[] => {
      const inv = safe(() => useInnovationStore.getState().innovation.toNumber(), 0);
      const boost = safe(() => useInnovationStore.getState().getMultiplier().toNumber(), 1);
      const rate = safe(() => useGeneratorStore.getState().getInnovationPerSecond(), 0);
      const ib = safe(() => useGeneratorStore.getState().getInnovationBreakdown(), null);
      return [
        { stats: [["Held", `**${round(inv)}**`], ["Making", `**${round(rate)}**/s`], ["Boost", `**${times(boost)}**`]] },
        { p: `Each employee makes innovation: ${and(GENERATOR_TYPES.map((g) => `${kindLink(g.id as GeneratorId, true)} **${round(g.innovationProduction / (g.interval / 1000))}**/s`))}, before multipliers.` },
        { h: "The boost" },
        { p: "Innovation you hold multiplies **both** money and innovation by 1 + log₁₀(innovation + 1). The Hacker [[founders|founder]] steepens the curve." },
        { table: { head: ["Held", "Boost"], rows: [0, 9, 99, 999, 1e4, 1e6, 1e9, 1e12].map((n) => [round(n), times(1 + Math.log10(n + 1))]) } },
        { p: `Spending innovation lowers the boost, and all income with it: slight from a full purse, heavy from a small one. The buttons that spend it show the change. ${inv >= 1 ? `Spending half of yours now would be **${percent((safe(() => boostAfter(-inv / 2), 1) - 1) * 100)}** income.` : ""}`.trim() },
        { table: { head: ["Held", "Spend a tenth", "Spend half", "Spend it all"], rows: [15, 100, 1e4, 1e8].map((n) => [
          round(n), ...[0.1, 0.5, 1].map((s) => percent(((1 + Math.log10(n * (1 - s) + 1)) / (1 + Math.log10(n + 1)) - 1) * 100)),
        ]) } },
        { note: "Unassigning managers refunds them in full, and the boost with it.", tone: "tip" },
        { h: "Spend it on" },
        { list: [
          "[[managers|Managers]], once the [[project-hq|Company HQ]] stands.",
          "Rerolling [[culture]] card offers.",
          "[[agents|AI agents]], once the [[project-datacentre|Data Centre]] stands.",
          "Background checks and posts on [[linkedout|LinkedOut]].",
        ] },
        { h: "Multipliers" },
        { p: `As for [[money]], but Agile [[managers]] instead of Corpo, plus the [[project-datacentre|Data Centre]] (a [[wonders|wonder]]), R&D [[labs]], slop [[processors|refineries]] and **interns' [[morale]]** (${times(1 - INTERN_INNOVATION_SWING)} to ${times(1 + INTERN_INNOVATION_SWING)}) in place of morale's money multiplier.` },
        ...(ib ? [{ table: { head: ["Company-wide", "Now"], rows: ib.globals.map((g) => [g.label, times(g.mult)]) } } as Block] : []),
      ];
    },
  },
  {
    id: "managers", title: "Managers", section: "economy",
    summary: "Three tracks, paid in innovation, that tier up to boost money, innovation and valuation.",
    aliases: ["agile", "corpo", "sales", "tiers", "management"], hints: ["managers"],
    see: ["innovation", "culture", "project-hq"],
    body: (): Block[] => {
      const st = safe(() => useInnovationStore.getState(), null);
      const hq = grantedBy("managers");
      return [
        { p: `Managers open with the ${projectLink("managers")}, on the Innovation tab. Assign them to a track with [[innovation]]; they fill its bar, and each time it fills the track gains a **tier**, which multiplies its boost and earns a [[culture|culture deck]] point.` },
        { table: { head: ["Track", "Boosts", "A tier", "Work growth", "Speed"], rows: ManagerKeyValues.map((k) => {
          const m = initialManagerState[k];
          return [`**${TRACK_NAME[k]}**`, TRACK_BOOSTS[k], times(m.bonusMultiplierGrowthPerTier.toNumber()), times(m.tierScalingExponent.toNumber()), round(m.growthRate.toNumber())];
        }) } },
        { p: `Tiers compound: 50 Corpo tiers give ${times(initialManagerState.corpo.bonusMultiplierGrowthPerTier.toNumber() ** 50)}.` },
        { h: "Tier times" },
        { p: `${round(1000 / MANGER_TICK_INTERVAL)} times a second, a track gains managers × speed ÷ work growth^tier; a tier takes **${round(PROGRESS_THRESHOLD.toNumber())}**. The Operator [[founders|founder]] and the [[skill-tree]] speed it up; the Bootstrapped keystone turns managers off.` },
        { table: { head: ["Tier", ...ManagerKeyValues.map((k) => `${TRACK_NAME[k]}, 1 manager`), ...ManagerKeyValues.map((k) => `${TRACK_NAME[k]}, 10`)], rows: [0, 5, 10, 20, 30].map((t) => [
          `${t} → ${t + 1}`, ...ManagerKeyValues.map((k) => secs(tierSecondsAt(k, t))), ...ManagerKeyValues.map((k) => secs(tierSecondsAt(k, t) / 10)),
        ]) } },
        { h: "Cost" },
        { p: `Manager *n* on a track costs ${round(baseManagerCost.toNumber())} × ${round(managerCostGrowth.toNumber())}ⁿ⁻¹ innovation. **Unassigning refunds** them in full, and you keep the tiers.` },
        { table: { head: ["Managers", "Total innovation"], rows: [1, 5, 10, 20, 30, 50].map((n) => [String(n), round(managersCost(n))]) } },
        ...(st && st.unlocks.managers?.unlocked ? [{ h: "Yours" } as Block, { table: { head: ["Track", "Managers", "Tier", "Multiplier", "Next"], rows: ManagerKeyValues.map((k) => [
          TRACK_NAME[k], round(num(st.managers[k].assignment)), round(st.managers[k].tier.floor().toNumber()), times(num(st.managers[k].bonusMultiplier)), round(safe(() => nextManagerCost(k).toNumber(), 0)),
        ]) } } as Block] : [{ note: `Build the ${hq ? `[[project-${hq.id}|${hq.name}]]` : "HQ"} first.` } as Block]),
      ];
    },
  },
  merged({
    id: "culture", title: "Culture deck", section: "economy",
    summary: "How the company is run, as cards bought with manager tiers.",
    aliases: ["cards", "deck", "policies", "employee management", "slots", "offers", "card", "policy"], hints: ["culture"],
    see: ["managers", "morale"],
    body: (): Block[] => {
      const d = liveDeck();
      const counts = tagCounts(d);
      const tags = Object.keys(TAG_SETS) as Tag[];
      const live = inForce(d);
      return [
        { p: `Opens with the ${projectLink("managers")}, on the Innovation tab. Each card is a trade: your people do something better and put up with something worse. Cards in your **slots** are in force.` },
        { stats: [
          ["Points", `**${deckPoints()}**`],
          ["Slots", `**${d.slots}**, ${d.slotted.length} filled`],
          ["Cards", `**${Object.keys(d.ranks).length}** of ${CARDS.length}`],
          ["Offers", `**${d.offers.length}**`],
        ] },
        { h: "Points" },
        { p: `Each [[managers|manager]] tier is a **point** (the Company Handbook adds ${HANDBOOK_POINTS}), spent on a slot or a card's next rank, with no refunds. The first slot is free. Swap cards freely; they keep their rank, and [[morale]] follows. Only Weights at Ascension are earned by the time a card is held.` },
        { table: { head: ["Buy", "Points"], rows: [
          ...[1, 2, 3, 4, 5].map((s) => [`Slot ${s + 1}`, String(slotPriceFor(s))]),
          ["Rank 2", String(RANK_PRICE[2])], ["Rank 3", String(RANK_PRICE[3])],
        ] } },
        { h: "Offers" },
        { p: `Cards come as **offers** of ${OFFER_SIZE}; take one. Each track deals its own families; AI families come after a first Ascension, and from the agents.` },
        { table: { head: ["Track", "Deals", "After Ascension"], rows: (Object.keys(TRACK_TAGS) as Track[]).map((t) => [TRACK_NAME[t], and(TRACK_TAGS[t].map(tagName)), tagName(TRACK_AI[t])]) } },
        { p: `Card *n* needs the tiers one manager reaches in ${round(cardSeconds(0) / 60)} min × *n*^1.75 (${and([0, 1, 2, 3, 4].map((n) => secs(cardSeconds(n))))}…); more managers get there sooner. Cards for one kind wait until you employ it.` },
        { table: { head: ["Card", ...(Object.keys(TRACK_TAGS) as Track[]).map((t) => `${TRACK_NAME[t]} tiers`)], rows: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [`${n + 1}`, ...(Object.keys(TRACK_TAGS) as Track[]).map((t) => String(cardAt(t, n)))]) } },
        { p: `**Reroll** an offer for a minute of innovation income, doubling each time. A [[event-hackathon|hackathon]] can deal an extra ${tagName(TRACK_TAGS[HACKATHON_TRACK][0])}/${tagName(TRACK_TAGS[HACKATHON_TRACK][1])} offer, or rank up a slotted card for free.` },
        { h: "Every card" },
        { p: `Rank 2 strengthens the trade; rank ${MAX_RANK} keeps it and adds a **keystone rule**.` },
        { table: { head: ["Card", "Family", "For", "Rank 1", "Rank 2", `Rank ${MAX_RANK} rule`], rows: CARDS.map((c) => {
          const rank = d.ranks[c.id] ?? 0;
          return [
            `${cardLink(c)}${rank ? ` (rank ${rank}${live.includes(c.id) ? ", in force" : ""})` : ""}`,
            tagName(c.tag), whoFor(c), says(c, 1), says(c, 2), ruleNote(c),
          ];
        }) } },
        { h: "Terms" },
        { list: TERMS() },
        { h: "Sets" },
        { p: `Enough cards of one family in force bring its **set**, which helps everyone, even when the cards are for one kind. AI families have three cards and sets at ${and(AI_SET_AT.map(String))}; the rest at ${and(SET_AT.map(String))}.` },
        { table: { head: ["Family", ...SET_AT.map((n) => `${n} in force`)], rows: tags.map((t) => [
          `**${tagName(t)}**${isAi(t) ? " (AI)" : ""}: ${TAG_WORDS[t]}${counts[t] ? ` · ${counts[t]} now` : ""}`,
          ...SET_AT.map((n) => { const k = setAt(t).indexOf(n); return k >= 0 ? TAG_SETS[t][k].text : "—"; }),
        ]) } },
        { h: "Stacking" },
        { p: `Morale, price curve, auto-buy, working from home, free commute, house mood and agents a rack **add up**. Deskless work, lunch reach, vanish chance and shutdown pay take the **largest**. Everything else **multiplies**.` },
        { note: `Pivot Weekly swaps a random slotted card every ${secs(PIVOT_SECONDS)}: fun, until it pulls your best one.`, tone: "warn" },
      ];
    },
  }, CARDS.map(cardStub)),
  {
    id: "valuation", title: "Valuation", section: "economy",
    summary: "What the company is worth. It buys mandates and sets what a sale pays.",
    aliases: ["worth", "value", "accrued", "sale price"], hints: ["counter-valuation", "tab-valuation"],
    see: ["mandates", "selling", "equity", "wonders"],
    body: (): Block[] => {
      const st = safe(() => useValuationStore.getState(), null);
      const vb = safe(() => useGeneratorStore.getState().getValuationBreakdown(), null);
      return [
        ...(st ? [{ stats: [
          ["Valuation", `**${money(st.valuation)}**`],
          ["This run", `**${money(st.accruedThisRun)}**`],
          ["Growing", vb ? `**${money(vb.total)}**/s` : "—"],
        ] } as Block] : []),
        { p: `Valuation grows at **(income a second)^${round(VALUATION_EXP)} × ${round(VALUATION_SCALE)}**, so doubling [[money|income]] multiplies it by only **${times(2 ** VALUATION_EXP)}**. Sales [[managers]], your [[founders|founder]], the [[skill-tree]], the [[vape-shop]], [[wonders]] (the [[project-conference|Conference Centre]] above all), busy [[processors|content farms]] and yachts in port boost it.` },
        ...(vb ? [{ table: { head: ["Part", "Now"], rows: [["Base", `${money(vb.base)}/s from ${money(vb.mps)}/s`], ...vb.factors.map((f) => [f.label, times(f.mult)])] } } as Block] : []),
        { h: "Two numbers" },
        { list: [
          "**Valuation** is spent on [[mandates|board mandates]].",
          `**This run** only goes up, and sets the [[equity]] a [[selling|sale]] pays (nothing below **${money(ACQUISITION_THRESHOLD)}**). Spending on mandates costs no Equity.`,
        ] },
        { p: `The tab opens with the ${projectLink("managers")} on a first run, or from the start once you've earned Equity. Mandates need the ${projectLink("mandates")}. A sale resets valuation; mandate levels stay.` },
      ];
    },
  },
  merged({
    id: "mandates", title: "Board mandates", section: "economy",
    summary: "Permanent boosts bought with valuation, kept through every sale.",
    aliases: ["mandate", "board", "boardroom"], hints: ["mandates"],
    see: ["valuation", "project-boardroom"],
    body: (): Block[] => {
      const levels = safe(() => useValuationStore.getState().mandateLevels, null);
      const econ = safe(() => useValuationStore.getState().getEconomyMultipliers(), null);
      return [
        { p: `Mandates open with the ${projectLink("mandates")}. Buy them a level at a time with [[valuation]]. **Levels are kept when you sell**, until a full reset.` },
        { table: { head: ["Mandate", "A level", "First", "Growth", ...(levels ? ["Yours"] : [])], rows: MANDATES.map((m) => [
          `**${m.name}**`, m.description, money(m.baseCost), times(m.costGrowth),
          ...(levels ? [levels[m.id] ? `level ${levels[m.id]}: ${mandateEffect(m, levels[m.id] ?? 0)}` : "—"] : []),
        ]) } },
        { h: "Stacking" },
        { list: [
          `Money and innovation mandates add up, never compound: 1 + the sum of level × bonus, one board multiplier.${SYNERGY ? ` **${SYNERGY.name}** does nothing alone; it multiplies that bonus by 1 + ${round(SYNERGY.synergyMultPerLevel ?? 0)} × its level.` : ""}`,
          "The [[equity]] mandate adds its share a level to what a sale pays, and does nothing until you [[selling|sell]].",
          "The [[morale]] mandate makes morale move that much faster towards its target, for better or worse.",
        ] },
        ...(econ ? [{ stats: [
          ["Money", times(econ.money)], ["Innovation", times(econ.innovation)], ["Equity", times(econ.equityBoost)], ["Morale speed", times(econ.satisfactionGain)],
        ] } as Block] : []),
        { h: "Cost" },
        { p: `Level *n* costs the first × growthⁿ⁻¹ of valuation. Some [[founders]] flatten the growth, and a [[term-sheets|term sheet]] with a board seat can make them cheaper.` },
        { table: { head: ["Total to level", ...MANDATES.map((m) => m.name)], rows: [1, 5, 10, 20, 30].map((l) => [String(l), ...MANDATES.map((m) => money(mandateTotalTo(m, l)))]) } },
      ];
    },
  }, MANDATES.map(mandateStub)),
  {
    id: "morale", title: "Morale", section: "economy",
    summary: `How each kind feels, from ${SATISFACTION_MIN} to +${SATISFACTION_MAX}. It scales their output.`,
    aliases: ["satisfaction", "happiness", "mood", "unhappy", "happy"], hints: ["morale"],
    see: ["home-mood", "culture", "leaders", "events", "mandates", "view-mood"],
    body: (): Block[] => {
      const scores = safe(() => useGeneratorStore.getState().satisfactionScores, null);
      const parts = safe(() => moralePartsNow(workMorale(useGeneratorStore.getState().employeeManagement.deck)), null);
      return [
        { p: `Each kind has a score from **${SATISFACTION_MIN}** to **+${SATISFACTION_MAX}**, on the Employees tab and, once the HQ stands, in full on the Innovation tab.` },
        ...(scores ? [{ table: { head: ["Kind", "Morale", "Money ×", ...(parts ? MORALE_PARTS.map(cap) : []), ...(parts ? ["Target"] : [])], rows: KINDS.map((k) => [
          kindLink(k, true), round(scores[k], 1), times(satisfactionRevenueMultiplier(scores[k])),
          ...(parts ? MORALE_PARTS.map((p) => round(parts[k][p], 1)) : []), ...(parts ? [round(moraleTarget(parts[k]), 1)] : []),
        ]) } } as Block] : []),
        { h: "What makes it" },
        { p: "Morale drifts towards a **target**, the sum of five parts:" },
        { list: MORALE_PARTS.map((p) => `**${cap(p)}**: ${PART_WORDS[p]}.`) },
        { p: `Each second it closes **${pct(DRIFT)}** of the gap: half a change is felt in about **${secs(HALF_LIFE)}**, nearly all within a minute. The [[mandates|Culture capital]] mandate and the [[skill-tree]]'s 996 node speed it up.` },
        { h: "What it does" },
        { p: `Morale scales what a kind earns: **${times(SATISFACTION_REVENUE_MULT_AT_MIN)}** at ${SATISFACTION_MIN}, **×1** at 0, **${times(SATISFACTION_REVENUE_MULT_AT_MAX)}** at +${SATISFACTION_MAX}. Each kind's also does one more thing:` },
        { list: [
          `${kindLink("intern", true)}' morale moves the whole company's [[innovation]], by up to ${pct(INTERN_INNOVATION_SWING)} either way.`,
          `${kindLink("vibe_coder", true)}' morale moves their [[slop]]: half as much at +${SATISFACTION_MAX}, twice as much at ${SATISFACTION_MIN}.`,
          `${kindLink("10x_dev", true)}' morale bends their price growth once the culture deck opens, by up to ${round(Math.abs(dev10xSatisfactionExponentDelta(SATISFACTION_MAX)))} either way.`,
        ] },
        { table: { head: ["Morale", "Money ×", "Innovation ×", "Slop ×", "10x price growth"], rows: [-40, -30, -20, -10, 0, 10, 20, 30, 40].map((s) => [
          s > 0 ? `+${s}` : String(s), times(satisfactionRevenueMultiplier(s)), times(internSatisfactionIpsMultiplier(s)), times(vibeSlopMultiplier(s)),
          dev10xSatisfactionExponentDelta(s) === 0 ? "±0" : `${dev10xSatisfactionExponentDelta(s) > 0 ? "+" : "−"}${round(Math.abs(dev10xSatisfactionExponentDelta(s)))}`,
        ]) } },
        { h: "Elsewhere" },
        { list: [
          `[[card-fourday|Four-Day Week]]'s rule pays extra above +${HAPPY_AT}.`,
          "[[linkedout|LinkedOut]] remembers your average morale.",
          "[[leaders|Leaders]]' output depends on their kind's mood.",
          "Two [[skill-tree]] keystones change it: one makes morale count for nothing, another shrinks every positive score.",
        ] },
        { note: "A house's [[home-mood|mood]], shown in the [[view-mood|Morale view]], is not morale: it feeds the Home part.", tone: "tip" },
      ];
    },
  },
];
