/**
 * THE WIKI'S PAGES: events — the director that draws them, each kind's own page (its warning, its timings, its
 * choices and their prices, its default, the AI's pick and what it comes to), the damage they leave and the flood
 * walls raised against the river. Read from EVENT_DEFS and each def's exported constants; a choice's price and note
 * from the def's own functions, given a town that is only the company's income and headcount now.
 * @see world/events/events, director, defs/
 */
import { HUSTLER_EVENTS } from "../../game/founders.catalog";
import { IT_SPONSOR, SPONSORS, itSponsor } from "../../game/sponsors";
import { CARETAKER_FLOODS } from "../../game/natures";
import { MORALE_SECONDS } from "../../game/morale";
import { buildCost } from "../../game/build-cost";
import { CLIMATE_REPAIRS } from "../../game/vegetation-cost";
import { useGeneratorStore, type GeneratorId } from "../../state/generators.store";
import { useSessionStore } from "../../state/session.store";
import { useWorldStore } from "../../state/world.store";
import { MOOD } from "../../world/agents/mood-rules";
import { CONVOY_PAYS, NEAR_CONFERENCE_PAYS, CONFERENCE_REACH, CONVOY_LOADS, ROUTE_LOADS } from "../../world/events/convoy";
import { DAMAGE_NAME, FIRE_REPAIR_SECONDS, REPAIR_SECONDS, type DamageCause } from "../../world/events/damage";
import { AGAIN, EVENT_HEADCOUNT, FIRST_GAP, GAP, OPPORTUNITIES } from "../../world/events/director";
import { CREW_SHARE, OVER_SHOWN_MS, defaultsOf, type ChoiceDef, type EventDef, type EventKind, type TownView } from "../../world/events/events";
import { FLOOD_DOWN, FLOOD_HOLD, FLOOD_OVER, FLOOD_UP, FLOODED } from "../../world/events/flood";
import { REACH_DECAY, REACH_MOST, REACH_SLACK } from "../../world/events/flood-reach";
import { LEVEE_MAX, LEVEE_RUSH } from "../../world/events/levee";
import { EVENT_DEFS } from "../../world/events/defs";
import { INCIDENT_METER, ROLLBACK_SECONDS, RUN_SECONDS } from "../../world/events/defs/agents";
import { BLACKOUT_RADIUS } from "../../world/events/defs/blackout";
import { CONTRACT_MS, MEND_MS, BURST_MS } from "../../world/events/defs/burst-main";
import { CONVOY_MS, HARBOUR_NEXT_MS, MAX_ROUTES, ROUTE_BONUS } from "../../world/events/defs/convoy";
import {
  AGM_MAX, AGM_OUTPUT, AGM_PAYOUT_SECONDS, CHARTER_CONVOY_MS, DEMO_DAY_OUTPUT, DEMO_DAY_SECONDS, DROP_METER, DROP_METER_SECONDS, DROP_OUTPUT,
  DROP_SECONDS, FAIR_MOOD, FAIR_SECONDS, GRANT_SECONDS, GRANT_SLOP, JOB_FAIR_MIN, JOB_FAIR_SHARE, SPONSOR_DRAW, SPONSOR_EVERY_MS, WELLNESS_MORALE,
  WELLNESS_MS, WELLNESS_SNUB,
} from "../../world/events/defs/sponsor-events";
import { CHECKS, DILIGENCE_MOOD, DILIGENCE_MULT, DILIGENCE_WATERED, TIDY_MOOD } from "../../world/events/defs/diligence";
import { DIG_SECONDS, DROUGHT_MS, RATION_MORALE, TRUCK_SECONDS } from "../../world/events/defs/drought";
import { QUAKE_DAMAGED, QUAKE_WEIGHT } from "../../world/events/defs/earthquake";
import { BRIGADE_OUT_MS, FIRE_AFTER_MS, FIRE_MS, FIRE_SPREAD, HOSE_OUT_MS } from "../../world/events/defs/fire";
import { EVACUEE_MORALE, FLOOD_MS } from "../../world/events/defs/flood";
import { HACKATHON_CODERS, HACKATHON_MORALE, HACKATHON_MS, HACKATHON_SLOP, HACKATHON_SNUB } from "../../world/events/defs/hackathon";
import { HEAT_MS, HEAT_THIRST, OVERHEAT_SHARE } from "../../world/events/defs/heatwave";
import { CLEAN_MOOD, CLOSED_SECONDS, REINSPECT_MS } from "../../world/events/defs/inspector";
import { OFFER_MS } from "../../world/events/defs/offer";
import { COUNTER_VALUE, MATCH_SHARE, POACH_LEAST, POACH_SHARE } from "../../world/events/defs/poaching";
import { OVERTIME_MS, WORKS_MS } from "../../world/events/defs/road-works";
import { BACKUP_MS, PUMP_OUT_MS, ROD_MS } from "../../world/events/defs/sewer-backup";
import { EDGE_LOADS, STRIKE_MS, STRIKE_PAY } from "../../world/events/defs/strike";
import { FREEZE_MORALE, FREEZE_WORK, IGNORE_MORALE, IGNORE_WORK, STRIKE_HOMES, STRIKE_MOOD, TENANTS_SECONDS } from "../../world/events/defs/tenants";
import { VIRAL_MORALE, VIRAL_MS } from "../../world/events/defs/viral";
import { WILDFIRE_AFTER, WILDFIRE_AFTER_MS, WILDFIRE_BRIGADE_MS, WILDFIRE_MS } from "../../world/events/defs/wildfire";
import { CATCHES } from "../../world/vegetation/wildfire";
import { floodOdds } from "../../world/weather";
import { kindLink } from "./people";
import type { Block, Page } from "../model";
import { and, money, pct, round, safe, secs, slabs, time, times } from "../fmt";

// ─── A town to ask the defs with ───────────────────────────────────────────

const ownedNow = (): Partial<Record<GeneratorId, number>> =>
  safe(() => Object.fromEntries(useGeneratorStore.getState().generators.map((g) => [g.id, g.amount])) as Partial<Record<GeneratorId, number>>, {});
const incomeNow = () => safe(() => useGeneratorStore.getState().getMoneyPerSecond(), 0);
/** What a sponsor does to an event's weight, as the director applies it. @see sponsorWeight */
const backedBy = (id: string, kind: EventKind) => times((id === IT_SPONSOR ? itSponsor(0) : SPONSORS.find((s) => s.id === id))?.weights?.[kind] ?? 1);

/**
 * A TOWN WITH NOTHING ON THE MAP: only an income and a headcount. Enough to price what goes by income and to say
 * what goes by nobody; what needs a place on the map is said by the page instead. @see TownView
 */
function stubView(income: number, owned: Partial<Record<GeneratorId, number>> = {}): TownView {
  return {
    now: 0, income, owned, river: null, soaked: 1, flooded: 0, overheated: 0, smoking: null, wildfire: null, levee: null, evacuated: [],
    port: null, convoy: { calls: 0, earned: 0 }, routes: 0, door: null,
    diligence: { mood: 0, spills: 0, watered: null, mop: () => {} },
    studio: null, drinkers: null, offices: null, site: null, junction: null, joint: null, manhole: null, district: null, hq: null,
    poach: null, viral: null, unhappy: null, datacentre: null, sale: null,
  };
}

/** A choice's price, as seconds of income where it goes by income; null where it goes by something on the map. */
function priceSeconds(c: ChoiceDef): number | null {
  if (!c.price) return null;
  const one = safe(() => c.price!(stubView(1)), 0), two = safe(() => c.price!(stubView(2)), 0);
  return one > 0 && Math.abs(two - 2 * one) < 1e-9 ? one : null;
}

const DURING = { warning: "until it strikes", active: "while it lasts", both: "from warning to end" } as const;

/** WHAT EACH KIND OF EVENT SAYS of itself that its def cannot: where it comes, how likely, and what each way comes to. */
type Extra = {
  title: string;
  summary: string;
  aliases: readonly string[];
  see: readonly string[];
  /** Where and when it can come. */
  needs: string;
  /** Its weight, against the others. */
  weight: string;
  /** The same, in a few words, for the table of every event; `weight` up to its first stop without. The sponsors' are added. @see weightCell */
  short?: string;
  /** A price that is not income's: by choice. */
  prices?: Record<string, string>;
  /** A note the def says from the map: by choice. */
  notes?: Record<string, string>;
  /** When a choice is not offered. */
  unavailable?: Record<string, string>;
  /** The warning, where it says something of the map. */
  warning?: string;
  /** The AI's pick, where it goes by the map. */
  ai?: string;
  /** What it comes to, choice by choice. */
  outcome: readonly string[];
  /** Anything else. */
  more?: () => Block[];
};

/**
 * An event's weight in the table of every event: its few words — or its line up to the first stop, a decimal point
 * being none — and every sponsor who changes it, read from the sponsors themselves. @see sponsorWeight
 */
const weightCell = (k: EventKind): string => [
  EXTRA[k].short ?? EXTRA[k].weight.split(/[:;(]|\.(?!\d)/)[0],
  ...[...SPONSORS, itSponsor(0)].filter((sp) => sp.weights?.[k] !== undefined).map((sp) => `${times(sp.weights![k]!)} with ${sp.name}`),
].join("; ");

const lean = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
const day = secs(MORALE_SECONDS);

const EXTRA: Record<EventKind, Extra> = {
  "river-flood": {
    title: "River flood", summary: "Heavy rain upstream: the river bursts its banks and floods low ground.",
    aliases: ["flood", "river", "sandbags", "levee", "evacuate"], see: ["flood-walls", "damage", "water", "weather", "home-mood"],
    needs: "A river.",
    short: "1 × flood odds × Caretaker",
    weight: `1 × the [[weather|flood odds]] (×0.5 dry to ×2 wet) × the [[nature-caretaker|Caretaker's]] rarity (${and(CARETAKER_FLOODS.map((k) => times(k)))} by level; none at the top) × any [[objectives|objective]] that makes floods likelier; ${backedBy("harbour", "river-flood")} with the Harbour Masters as [[term-sheets|sponsor]].`,
    prices: { levee: `${times(LEVEE_RUSH)} the [[flood-walls|flood walls]]' price, a rush job: ${safe(() => money(buildCost("levee")!.toNumber() * LEVEE_RUSH), "—")} a wall now` },
    notes: { levee: "permanent walls wherever the water would reach a home or port · anything beyond them is damaged" },
    unavailable: { levee: "the bank is already walled, or nothing would flood" },
    outcome: [
      `The river stays up for **${time(FLOOD_MS)}**.`,
      "**Sandbag the riverside**: every building the water reaches stays dry and working.",
      `**Evacuate** (default): flooded homes stop work until the water goes, but nothing is damaged. Evacuees get **${lean(-EVACUEE_MORALE)}** morale for a day.`,
      "**Brace for it**: everything the water reaches is [[damage|flood damaged]] until the repair crew comes.",
    ],
    more: () => [
      { p: `The flood is real water: it rises over **${secs(FLOOD_UP)}**, holds **${secs(FLOOD_HOLD)}** and falls over **${secs(FLOOD_DOWN)}**, reaching ${slabs(FLOOD_OVER)} slab above the lowest bank near the river's head. A building floods once water stands ${slabs(FLOODED)} of a slab above normal; the repair crew waits until it falls.` },
    ],
  },
  convoy: {
    title: "Supply convoy", summary: "A convoy comes down the river: port calls pay double and building loads come cheap.",
    aliases: ["convoy", "route", "regular route", "quays"], see: ["seaports", "boats", "trade", "building-sites"],
    needs: "A port.",
    short: "1; ×2 with Market Maker",
    weight: `1, or 2 with the [[machine|Machine's]] Market Maker; twice that with the Harbour Masters as [[term-sheets|sponsor]], where each convoy served also sends the next ${time(HARBOUR_NEXT_MS)} after it leaves.`,
    outcome: [
      `For **${time(CONVOY_MS)}** port calls pay ${times(CONVOY_PAYS)} (${times(NEAR_CONFERENCE_PAYS)} within ${CONFERENCE_REACH} tiles of the [[project-conference|Conference Centre]]), and [[building-sites|building site]] loads cost ${times(CONVOY_LOADS)}.`,
      `**Extra hands at the quays**: boats turn round twice as fast. If any boat called, the convoy becomes a **regular route**: **+${pct(ROUTE_BONUS)}** on every port call and **${pct(ROUTE_LOADS)}** off building loads, for good (up to ${MAX_ROUTES} routes, stacking).`,
      "**Business as usual** (default): the same, but no route.",
    ],
    more: () => [
      ...safe(() => { const r = useSessionStore.getState().routes ?? 0; return r ? [{ note: `You have **${r}** regular route${r === 1 ? "" : "s"}: +${pct(ROUTE_BONUS * r)} on calls, −${pct(ROUTE_LOADS * r)} on loads.`, tone: "tip" } as Block] : []; }, [] as Block[]),
    ],
  },
  diligence: {
    title: "Due diligence", summary: "Investors inspect the town. The company's value depends on how many checks pass.",
    aliases: ["diligence", "investors", "inspection", "tidy", "mop"], see: ["valuation", "home-mood", "spills", "cooling", "term-sheets", "selling"],
    needs: "The company's front door (the garage or whatever replaced it), before the IPO.",
    weight: "1.",
    notes: {
      tidy: `homes count ${lean(TIDY_MOOD)} mood to the investors (${DILIGENCE_MOOD} passes)`,
      "as-is": "the card shows which checks would pass",
    },
    unavailable: { mop: "nothing has spilled" },
    outcome: [
      `They check ${CHECKS.length} things: **homes** (average mood, weighted by residents, at least ${DILIGENCE_MOOD}), **spills** (no sludged homes or overflowing tanks) and **water** (at least ${pct(DILIGENCE_WATERED)} of what drinks is watered).`,
      `Until the next one, a sale's Equity is multiplied by the passes: ${and(DILIGENCE_MULT.map((k, i) => `${i} passed ${times(k)}`))}. Pass all three and the next company's investors ask less on its [[term-sheets|term sheet]].`,
      "**Mop up every spill**: every spill and full tank cleared at once.",
    ],
  },
  hackathon: {
    title: "Hackathon", summary: "The vibe coders want a hackathon. Let them off and they return with culture ideas.",
    aliases: ["hackathon", "ideas"], see: ["kind-vibe_coder", "culture", "slop", "project-studio"],
    needs: `The [[project-studio|vibe coders' studio]] and at least **${HACKATHON_CODERS}** vibe coders.`,
    weight: `1; ${backedBy("research", "hackathon")} with Moonshot Labs as [[term-sheets|sponsor]].`,
    outcome: [
      `**Host it** (default): every vibe coder off for ${time(HACKATHON_MS)}; the studio's slop tank fills ${pct(HACKATHON_SLOP)} after. They bring a [[culture]] card offer (one of three hustle or chaos cards); with none left, a rank up on one in play; before the deck opens, **${lean(HACKATHON_MORALE)}** vibe coder morale for a day.`,
      `**Not now**: **${lean(-HACKATHON_SNUB)}** vibe coder morale for a day.`,
    ],
  },
  offer: {
    title: "Acquirer's offer", summary: "Someone wants to buy the company: sell with their premium, or hold out.",
    aliases: ["offer", "acquirer", "buyout", "premium"], see: ["selling", "equity", "valuation", "term-sheets", "counter-offers"],
    needs: "A company that can be sold, with a front door and no no-shop clause in its [[term-sheets|term sheet]].",
    weight: "1.",
    warning: "Someone wants to buy the company; the card names the street that caught their eye.",
    notes: { accept: "Equity with their premium against without (half the premium with a right of first refusal) · sells the company" },
    outcome: [
      `The offer stands for **${time(OFFER_MS)}**. **Look at the offer** to [[selling|sell]] with their premium on your [[equity|Equity]].`,
      "**Hold out** (default): they walk away; another may come. Unanswered, the offer can still be taken until its time is up.",
    ],
  },
  heatwave: {
    title: "Heatwave", summary: "For a quarter of an hour, the agents' cooling drinks three times the water.",
    aliases: ["heat", "heatwave", "overheat", "pumps", "throttle"], see: ["cooling", "agents", "ai-meter", "event-fire", "event-wildfire", "damage"],
    needs: "Something that drinks: the [[project-datacentre|Data Centre]] or an AI building.",
    weight: "1.",
    outcome: [
      `For **${time(HEAT_MS)}** all [[cooling]] drinks **${times(HEAT_THIRST)}** its water.`,
      "**Emergency pumps**: every tank kept full throughout.",
      "**Throttle the agents** (default): no [[agents]] run while it lasts, so their boost and the [[ai-meter|meter]] pause.",
      `**Ride it out**: anything down to ${pct(OVERHEAT_SHARE)} of its water overheats, idle until the [[damage|repair crew]] comes. Anything still overheated at the end brings a [[event-fire|fire]] ${time(FIRE_AFTER_MS)} later.`,
      `A [[event-wildfire|wildfire]] follows ${pct(WILDFIRE_AFTER)} of the time if something is dry enough to catch.`,
    ],
  },
  drought: {
    title: "Drought", summary: "The river stops flowing onto the map, and whatever drinks from it goes short.",
    aliases: ["drought", "dry", "reservoir", "ration", "truck"], see: ["cooling", "water", "pumps", "event-wildfire", "vegetation"],
    needs: "A river, and something that drinks.",
    weight: "1.",
    unavailable: { dig: "there's no level ground near what drinks" },
    outcome: [
      `For **${time(DROUGHT_MS)}** no river water comes onto the map.`,
      `**Dig a reservoir**: a permanent 3×3 basin beside what drinks, filled once, to pipe from (${secs(DIG_SECONDS)} of income). The main and its pump are yours to lay; no tank is kept full.`,
      `**Ration the homes** (default): tanks stay full; everyone gets **${lean(-RATION_MORALE)}** morale for a day afterwards.`,
      `**Truck water in**: tanks stay full (${secs(TRUCK_SECONDS)} of income per minute of drought).`,
      `A [[event-wildfire|wildfire]] follows ${pct(WILDFIRE_AFTER)} of the time if something is dry enough to catch.`,
    ],
  },
  inspector: {
    title: "Health inspector", summary: "An office has spilled and someone told the health inspector.",
    aliases: ["inspector", "health", "fine", "clean record", "closed"], see: ["spills", "slop", "sewers", "kind-vibe_coder", "damage", "morale"],
    needs: "A vibe coders' office that has spilled.",
    short: "1 once an office has spilled",
    weight: "1 if an office has spilled; otherwise it can't come.",
    outcome: [
      `**Found clean** (no spills anywhere when they arrive): a **clean record**, ${lean(CLEAN_MOOD)} [[morale]] for everyone until the next spill.`,
      "**Clean-up sprint**: every spill mopped at once.",
      `**Let them close it** (default): the worst office closes for **${secs(CLOSED_SECONDS)}**, and they return in ${time(REINSPECT_MS)}. A second closure comes with a fine.`,
    ],
  },
  strike: {
    title: "Supplier strike", summary: "The builders' yard downs tools while a site waits on loads.",
    aliases: ["strike", "suppliers", "loads", "yard"], see: ["building-sites", "landmarks"],
    needs: "A [[building-sites|building site]] still waiting on loads.",
    weight: "1.",
    prices: { pay: `${pct(STRIKE_PAY)} of the site's remaining load costs` },
    outcome: [
      `For **${time(STRIKE_MS)}** the yard sends nothing.`,
      "**Pay the strikers**: no strike, or the end of one already on. **Wait it out**: no loads; the site stalls when it runs out.",
      `**Truck from the map's edge** (default): loads cost ${times(EDGE_LOADS)} and take the long way.`,
    ],
  },
  "road-works": {
    title: "Road works", summary: "The council closes your busiest junction, and nobody gets through.",
    aliases: ["road works", "roadworks", "junction", "bypass", "overtime"], see: ["commute", "traffic", "tool-paintRoad"],
    needs: "A junction; the busiest is the one most people live near.",
    weight: "1.",
    outcome: [
      `The junction is closed for **${time(WORKS_MS)}**: commuters go round or can't reach work.`,
      `**Pay for overtime**: closed for only ${time(OVERTIME_MS)}.`,
      "**Build a bypass** (default): roads are free while the works last, and they stay.",
    ],
  },
  poaching: {
    title: "Poaching", summary: "A rival offers your 10x devs more to leave, likelier when they're unhappy.",
    aliases: ["poach", "poaching", "rival", "match", "counter-poach"], see: ["kind-10x_dev", "morale", "valuation"],
    needs: `At least **${POACH_LEAST}** 10x devs with somewhere to work.`,
    short: "0.3, more when 10x devs are unhappy",
    weight: "0.3 when 10x devs are content; 1 + their unhappiness ÷ 20 when they're not.",
    warning: `A rival has offered ${pct(POACH_SHARE)} of your 10x devs (rounded up) more to leave.`,
    prices: { match: `${pct(MATCH_SHARE)} of what hiring them again would cost` },
    notes: {
      "let-go": `${pct(POACH_SHARE)} of your 10x devs leave`,
      counter: `the rival's people replace them · valuation ${times(COUNTER_VALUE)} until the next diligence`,
    },
    outcome: [
      "**Match the offer** (default): they stay. **Let them go** (default if you can't pay to match): they leave, freeing their beds.",
      `**Counter-poach** (never taken for you): the rival's people take their place, but your [[valuation]] is ${times(COUNTER_VALUE)} until the next [[event-diligence|due diligence]].`,
    ],
  },
  viral: {
    title: "Viral post", summary: "Something from your culture deck has gone viral: lean in or bank it.",
    aliases: ["viral", "post", "lean in", "culture point"], see: ["culture", "morale"],
    needs: "A slotted [[culture]] card below rank 3, and a front door.",
    short: "1 + slotted cards ÷ 2",
    weight: "1 + half the number of cards slotted.",
    notes: { lean: `the card's rank-3 rule for ${time(VIRAL_MS)} · then ${lean(-VIRAL_MORALE)} morale for a day` },
    outcome: [
      `**Lean in**: the card's rank-3 rule applies until ${time(VIRAL_MS)} after the warning; then **${lean(-VIRAL_MORALE)}** morale for a day.`,
      "**Bank it** (default): a culture point for the deck.",
    ],
  },
  tenants: {
    title: "Tenants' strike", summary: "A street of unhappy homes stops paying until you answer them.",
    aliases: ["tenants", "rent", "strike", "cafe"], see: ["home-mood", "services", "housing"],
    needs: `At least **${STRIKE_HOMES}** homes of one kind on a street at mood ${STRIKE_MOOD} or worse.`,
    weight: "1.",
    warning: "The unhappy homes on this street have stopped paying.",
    notes: {
      cafe: "the shop they go without, on their street at once",
      freeze: `the street's work ${times(FREEZE_WORK)} for ${secs(TENANTS_SECONDS)} · everyone of their kind ${lean(FREEZE_MORALE)} morale for ${day}`,
      ignore: `the street's work ${times(IGNORE_WORK)} for ${secs(TENANTS_SECONDS)} · everyone of their kind ${lean(-IGNORE_MORALE)} morale for ${day}`,
    },
    unavailable: { cafe: "no home on the street has a ground floor free" },
    outcome: [
      "**Open them a shop**: of what their kind [[services|needs]], the one most of them have none of near, in a ground floor on their street, and they're back. With no ground floor left by then, the money comes back and they work to rule.",
      `**Freeze the rent** (default): the street's work drops to ${times(FREEZE_WORK)} for ${secs(TENANTS_SECONDS)}, but all of their kind, all over town, are pleased: **${lean(FREEZE_MORALE)}** morale for ${day}.`,
      `**Ignore it**: the street works to rule (${times(IGNORE_WORK)}) for ${secs(TENANTS_SECONDS)}, and all of their kind get **${lean(-IGNORE_MORALE)}** morale for ${day}.`,
    ],
  },
  agents: {
    title: "Agent incident", summary: "One of the agents has done something nobody asked it to. It seems to have worked.",
    aliases: ["agent", "incident", "rollback", "policy"], see: ["agents", "ai-meter", "culture", "project-datacentre"],
    needs: "The [[project-datacentre|Data Centre]] with [[agents]] running.",
    weight: `1; ${backedBy("agents", "agents")} with Singularity Seed as [[term-sheets|sponsor]], and ${backedBy(IT_SPONSOR, "agents")} with It as sponsor.`,
    unavailable: { policy: "the deck has no AI cards left" },
    outcome: [
      `**Roll it back**: ${secs(ROLLBACK_SECONDS)} of income, and the [[ai-meter|meter]] **−${INCIDENT_METER}**.`,
      `**Let it run** (default): the meter **+${INCIDENT_METER}**, and it earns ${secs(RUN_SECONDS)} of income.`,
      "**Make it policy**: a [[culture]] card offer from the AI's own cards.",
    ],
  },
  fire: {
    title: "Fire", summary: "A building left overheated by a heatwave catches fire.",
    aliases: ["fire", "smoke", "hydrant", "brigade", "burn"], see: ["event-heatwave", "damage", "water-mains", "event-wildfire"],
    needs: `Only follows a [[event-heatwave|heatwave]] that was ridden out, ${time(FIRE_AFTER_MS)} later, if a building is still overheated.`,
    weight: "— (follow-up only).",
    unavailable: { hose: "no water main reaches it" },
    ai: "Hose it if a main reaches it; otherwise the fire brigade",
    outcome: [
      `**Hose it from the hydrants** (default): out in ${time(HOSE_OUT_MS)}, but every tank is emptied and none refilled until it's out.`,
      `**Call the fire brigade**: out in ${time(BRIGADE_OUT_MS)}.`,
      `**Let it burn**: it burns for ${time(FIRE_MS)}, is burnt out (${secs(FIRE_REPAIR_SECONDS)} for the [[damage|repair crew]]), and spreads to up to ${FIRE_SPREAD} neighbours without water.`,
      "Once out, it stays overheated until the crew has been.",
    ],
  },
  "burst-main": {
    title: "Burst main", summary: "A joint gives on your longest main: it floods the street and nothing downstream gets water.",
    aliases: ["burst", "main", "leak", "contractor"], see: ["water-mains", "pipes", "cooling"],
    needs: "A [[water-mains|water main]] that feeds something; the longest one bursts.",
    weight: "1.",
    outcome: [
      "Nothing beyond the burst gets water until it's mended.",
      `**Dig it up** (default): mended in ${time(MEND_MS)}.`,
      `**Pay a contractor**: mended in ${secs(CONTRACT_MS / 1000)}.`,
      `**Let it pour**: the water company comes in ${time(BURST_MS)}.`,
    ],
    more: () => [{ note: "Only that main breaks. A second main or a loop keeps buildings watered.", tone: "tip" }],
  },
  "sewer-backup": {
    title: "Sewer backup", summary: "Your busiest manhole chokes and slop comes up in the street.",
    aliases: ["sewer", "backup", "manhole", "rod", "slop"], see: ["sewers", "slop", "spills", "home-mood"],
    needs: "A [[sewers|sewer]] that drains something; its busiest manhole chokes.",
    weight: "1.",
    outcome: [
      "Everything draining to the manhole comes up there, beside nearby homes.",
      `**Rod it out** (default): clear in ${time(ROD_MS)}.`,
      `**Have it pumped**: clear in ${secs(PUMP_OUT_MS / 1000)}.`,
      `**Leave it**: slop in the street for ${time(BACKUP_MS)}.`,
      "The slop still needs [[spills|mopping]] afterwards.",
    ],
    more: () => [{ note: "Only that sewer chokes: a second sewer keeps the drains running.", tone: "tip" }],
  },
  blackout: {
    title: "Blackout", summary: "The grid fails round your busiest junction, and every building there shuts.",
    aliases: ["blackout", "power", "generators", "grid"], see: ["damage", "agents", "commute"],
    needs: `Buildings within ${BLACKOUT_RADIUS} tiles (across plus along) of the busiest junction.`,
    weight: "1.",
    warning: `Buildings within ${BLACKOUT_RADIUS} tiles of the busiest junction will lose power.`,
    unavailable: { shed: "no agents are running" },
    outcome: [
      `Every building in the area shuts and its people stop work for ${time(EVENT_DEFS.blackout.activeMs)}.`,
      "**Hire generators**: nothing shuts, and what has shut opens. **Shed the agents' load** (default): no [[agents]] run while it lasts, and the area keeps power.",
      "**Sit it out**: the buildings shut until the power returns.",
    ],
  },
  earthquake: {
    title: "Earthquake", summary: "Rare: tremors near the HQ, then a few seconds of shaking.",
    aliases: ["earthquake", "quake", "tremors", "brace"], see: ["damage", "project-hq", "racks"],
    needs: "The [[project-hq|HQ]] (or what replaced it).",
    weight: `${round(QUAKE_WEIGHT)}: rare.`,
    unavailable: { strap: "no agents are running, or no rack or AI building is among those in danger" },
    outcome: [
      "The buildings it would damage are named on the card, and ringed on the map, while it is warned of.",
      "**Brace the buildings** (default if the racks can't be strapped down, and you can pay): nothing damaged.",
      `**Strap down the racks** (default): the racks and the AI's buildings are spared; the ${QUAKE_DAMAGED} nearest others are damaged instead.`,
      `**Carry on**: the ${QUAKE_DAMAGED} buildings nearest the HQ (not the HQ itself) are [[damage|quake damaged]].`,
    ],
  },
  wildfire: {
    title: "Wildfire", summary: "A dry wood catches and burns with the wind, taking buildings beside it.",
    aliases: ["wildfire", "forest fire", "bushfire", "brigade"], see: ["vegetation", "damage", "weather", "event-drought", "event-heatwave"],
    needs: `Something on open ground dry enough to catch (fuel × dryness of ${round(CATCHES)} or more): see [[vegetation]]. Rain calls it off.`,
    short: "0.3 + 2 × dryness",
    weight: "0.3 + 2 × dryness.",
    outcome: [
      `**Call the fire brigade** (default): it spreads no further and is out in ${time(WILDFIRE_BRIGADE_MS)}.`,
      `**Let it burn**: it runs through the woods for up to ${time(WILDFIRE_MS)}, until fuel or rain ends it. Buildings beside it burn out (${secs(FIRE_REPAIR_SECONDS)} each for the [[damage|repair crew]]). Burnt ground grasses over in about a year.`,
      `It also follows a [[event-drought|drought]] or [[event-heatwave|heatwave]] ${pct(WILDFIRE_AFTER)} of the time, ${time(WILDFIRE_AFTER_MS)} later, if something can catch.`,
    ],
  },
  "demo-day": {
    title: "Demo day", summary: "Blitz Capital books you a slot on stage: pitch, and income rises for a while.",
    aliases: ["demo day", "pitch", "stage", "blitz"], see: ["term-sheets", "kind-vibe_coder"],
    needs: "Only while [[term-sheets|Blitz Capital]] sponsor you.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Pitch on stage**: then income **${times(DEMO_DAY_OUTPUT)}** for ${time(DEMO_DAY_SECONDS * 1000)}.`,
      "**Send a video** (default): nothing.",
    ],
  },
  agm: {
    title: "Annual general meeting", summary: "Glacier Holdings asks what to do with the dividend: reinvest it for good, or take it now.",
    aliases: ["agm", "dividend", "reinvest", "glacier"], see: ["term-sheets"],
    needs: "Only while [[term-sheets|Glacier Holdings]] sponsor you.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Reinvest it**: income **${times(AGM_OUTPUT)}** for the rest of the run, stacking, up to ${AGM_MAX} times.`,
      `**Pay it out** (default): ${secs(AGM_PAYOUT_SECONDS)} of income now.`,
    ],
  },
  "job-fair": {
    title: "Job fair", summary: "Legion Ventures has a stand for you: staff it and interns sign up on the spot.",
    aliases: ["job fair", "recruit", "stand", "legion"], see: ["term-sheets", "kind-intern"],
    needs: "Only while [[term-sheets|Legion Ventures]] sponsor you.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Staff the stand**: then ${pct(JOB_FAIR_SHARE)} more interns join free (at least ${JOB_FAIR_MIN}), if there are beds.`,
      "**Skip it** (default): nothing.",
    ],
  },
  "model-drop": {
    title: "Model drop", summary: "Singularity Seed wants a model shipped tonight: money now, the meter faster.",
    aliases: ["model drop", "ship", "red team", "singularity seed"], see: ["term-sheets", "ai-meter", "agents"],
    needs: "Only while [[term-sheets|Singularity Seed]] sponsor you, with the [[project-datacentre|Data Centre]] built.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Ship it tonight**: income **${times(DROP_OUTPUT)}** for ${time(DROP_SECONDS * 1000)}, and the [[ai-meter|AI meter]] rises ${times(DROP_METER)} as fast for ${time(DROP_METER_SECONDS * 1000)}.`,
      "**Red-team it first** (default): nothing ships, nothing breaks.",
    ],
  },
  "wellness-day": {
    title: "Wellness day", summary: "Wellbeing Ventures suggests a day off: shut an office, and everyone is happier for a day.",
    aliases: ["wellness", "day off", "wellbeing"], see: ["term-sheets", "morale"],
    needs: "Only while [[term-sheets|Wellbeing Ventures]] sponsor you, with an office.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Close the office** (default): shut for ${time(WELLNESS_MS)}, then **${lean(WELLNESS_MORALE)}** morale for everyone for a day.`,
      `**Business as usual**: **${lean(-WELLNESS_SNUB)}** morale for everyone for a day.`,
    ],
  },
  "tall-ship": {
    title: "Tall ship", summary: "The Harbour Masters will charter you a tall ship as a convoy.",
    aliases: ["tall ship", "charter", "harbour masters"], see: ["term-sheets", "event-convoy", "seaports"],
    needs: "Only while [[term-sheets|the Harbour Masters]] sponsor you, with a port.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Charter it**: a [[event-convoy|convoy]] comes ${time(CHARTER_CONVOY_MS)} later.`,
      "**Wave it past** (default): nothing.",
    ],
  },
  "grant-deadline": {
    title: "Grant deadline", summary: "Moonshot Labs found a grant: every vibe coder on it overnight, and innovation in a lump.",
    aliases: ["grant", "all-nighter", "moonshot"], see: ["term-sheets", "innovation", "slop"],
    needs: "Only while [[term-sheets|Moonshot Labs]] sponsor you, with a vibe coders' studio.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Pull an all-nighter**: then ${secs(GRANT_SECONDS)} of [[innovation]] at once; the studio's slop tank fills by ${pct(GRANT_SLOP)}.`,
      "**Let it pass** (default): nothing.",
    ],
  },
  "street-fair": {
    title: "Street fair", summary: "Main Street Partners want a fair on your busiest street: every home happier for a while.",
    aliases: ["fair", "street fair", "main street"], see: ["term-sheets", "home-mood"],
    needs: "Only while [[term-sheets|Main Street Partners]] sponsor you.", short: "the sponsor's own", weight: `${SPONSOR_DRAW}; then each comes back ${time(SPONSOR_EVERY_MS)} after the last ends.`,
    outcome: [
      `**Close the street**: then homes **+${FAIR_MOOD}** [[home-mood|mood]] for ${time(FAIR_SECONDS * 1000)}.`,
      "**Not this year** (default): nothing.",
    ],
  },
};

/** The kinds, in the order the wiki lists them. */
const KINDS = Object.keys(EVENT_DEFS) as EventKind[];
const link = (k: EventKind) => `[[event-${k}|${EXTRA[k].title}]]`;
const labelOf = (d: EventDef, id: string) => d.choices.find((c) => c.id === id)?.label ?? id;
/** An event's default, and what is taken where that cannot be. @see defaultOf */
const defaultSaid = (d: EventDef) => defaultsOf(d).map((id) => labelOf(d, id)).join("; else ");
const aiPick = (d: EventDef, x: Extra) => x.ai ?? (d.ai ? labelOf(d, safe(() => d.ai!(stubView(1)), d.default)) : `${labelOf(d, d.default)} (default)`);

/** A choice's line on its page: what it costs, who it takes off work, and what else. */
function choiceRow(d: EventDef, c: ChoiceDef, x: Extra, income: number): string[] {
  const s = priceSeconds(c);
  const price = x.prices?.[c.id] ?? (s !== null ? `${secs(s)} of income: **${money(s * income)}** now` : c.price ? "varies" : "free");
  const crew = c.crew ? `${pct(c.crew.share)} of your ${kindLink(c.crew.who, true)} ${DURING[c.crew.during]}` : "—";
  const note = x.notes?.[c.id] ?? (c.note ? safe(() => c.note!(stubView(income, ownedNow())), "") : "");
  const not = x.unavailable?.[c.id];
  return [
    `**${c.label}**${c.id === d.default ? " (default)" : ""}`, price, crew,
    [note, not ? `*Not offered when ${not}.*` : ""].filter(Boolean).join(" "),
  ];
}

function eventPage(kind: EventKind): Page {
  const d = EVENT_DEFS[kind], x = EXTRA[kind];
  return {
    id: `event-${kind}`, title: x.title, section: "events",
    summary: x.summary,
    aliases: [...x.aliases, "event", d.warning.title, d.active.title],
    see: ["events", ...x.see],
    body: () => {
      const income = incomeNow();
      const warning = x.warning ?? safe(() => d.warning.text(stubView(income, ownedNow())), "");
      return [
        { stats: [
          ["Warning", `"**${d.warning.title}**"`],
          ["Strikes as", `"**${d.active.title}**"`],
          ["Warning time", `**${time(d.warnMs)}**`],
          ["Lasts", `**${time(d.activeMs)}**${d.activeFor ? ", less with some choices" : ""}`],
          ["Default", `**${defaultSaid(d)}**`],
          ["AI picks", `**${aiPick(d, x)}**`],
          ["Needs", x.needs],
          ["Weight", OPPORTUNITIES.includes(kind) ? `${x.weight.replace(/\.$/, "")}; ${times(HUSTLER_EVENTS)} with the [[founder-hustler|Hustler]].` : x.weight],
        ] },
        { p: warning ? `Warning: *${warning}* Then: *${d.active.text}*` : `When it strikes: *${d.active.text}*` },
        { h: "Choices" },
        { table: { head: ["Choice", "Price", "Off work", "Also"], rows: d.choices.map((c) => choiceRow(d, c, x, income)) } },
        { list: x.outcome },
        ...(x.more?.() ?? []),
      ];
    },
  };
}

// ─── The pages ────────────────────────────────────────────────────────────

const DAMAGE_WHY: Record<DamageCause, string> = {
  flood: "A [[event-river-flood|flood]] reached it (braced, or beyond the levee)",
  heat: "It ran dry in a [[event-heatwave|heatwave]] that was ridden out",
  closed: "The [[event-inspector|health inspector]] closed it",
  fire: "It burnt in a [[event-fire|fire]] or [[event-wildfire|wildfire]]",
  power: "A [[event-blackout|blackout]]",
  quake: "An [[event-earthquake|earthquake]] near the HQ",
  dayoff: "A [[event-wellness-day|wellness day]] with the office closed",
};

export const EVENT_PAGES: Page[] = [
  {
    id: "events", title: "Events", section: "events",
    summary: "Things that happen to the town, each warned of in advance, with choices and prices.",
    aliases: ["event", "disaster", "director", "warning", "choices", "default", "map events"],
    hints: ["event"],
    see: ["damage", "flood-walls", "ai-mode", "settings", ...KINDS.map((k) => `event-${k}`)],
    body: () => {
      const owned = ownedNow();
      const headcount = Object.values(owned).reduce<number>((a, n) => a + (n ?? 0), 0);
      const live = safe(() => useWorldStore.getState().events.filter((e) => e.phase !== "over"), []);
      const off = safe(() => useSessionStore.getState().mapEventsOff, false);
      return [
        { p: "Once the company is big enough, things happen to the town. Each event is **warned of** with a countdown and a place on the map, and offers **choices**, each with a price. Disruption, but the bad kind." },
        { stats: [
          ["Starts at", `**${EVENT_HEADCOUNT}** staff`],
          ["First event", `**${secs(FIRST_GAP)}** later`],
          ["Then", `every **${secs(GAP[0])}** to **${secs(GAP[1])}**`],
          ["Your headcount", headcount >= EVENT_HEADCOUNT ? `**${headcount}**: events on` : `**${headcount}** of ${EVENT_HEADCOUNT}`],
          ["Map events", off ? "**Off** in Settings" : "**On**"],
          ...(live.length ? [["Under way", and(live.map((e) => `${link(e.kind)} (${e.phase === "warning" ? "warned" : "on"})`))] as const] : []),
        ] },
        { h: "The director" },
        { list: [
          `When one starts, the next is due in **${secs(GAP[0])}–${secs(GAP[1])}** of play (the clock runs only while you play, and is saved).`,
          "**One at a time**: one that comes due while another is on waits.",
          `Drawn by **weight** from those possible now; most weigh 1. The last event weighs **${times(AGAIN)}** next time, so repeats are rare.`,
          `Strokes of luck (${and(OPPORTUNITIES.map(link))}) weigh ${times(HUSTLER_EVENTS)} with the [[founder-hustler|Hustler]] as founder.`,
          "Each needs something to happen to: no river, no flood. If that goes, the event is called off.",
        ] },
        { h: "Follow-ups" },
        { p: `Some events bring another, outside the director's clock: a [[event-fire|fire]] ${time(FIRE_AFTER_MS)} after a [[event-heatwave|heatwave]] ridden out with something still overheated; the [[event-inspector|health inspector]] back ${time(REINSPECT_MS)} after closing an office; and a [[event-wildfire|wildfire]] ${pct(WILDFIRE_AFTER)} of the time, ${time(WILDFIRE_AFTER_MS)} after a drought or heatwave, if a wood is dry enough.` },
        { h: "Warning, on, over" },
        { list: [
          "**Warning**: a countdown and choices. You pay as you choose; some choices act at once (a levee goes up, spills are mopped).",
          "**Unanswered**: the **default** is taken: never the worst choice, rarely the best. One with a price is paid for, if you can afford it; if not, or if it can't be done, the next is taken. In [[ai-mode|AI mode]] the AI answers at once with its own pick if it can afford it, otherwise the default.",
          "**On**: it strikes and runs its course, unless a choice stopped it (a hackathon not hosted, a strike paid off, a viral post banked). You can still answer: a quicker cure shortens it from then. What could only be done beforehand is locked.",
          `**Over**: the result stays on the card for ${time(OVER_SHOWN_MS)}, and is kept in the comms log with what was chosen, by whom and what it cost.`,
        ] },
        { h: "People off work" },
        { list: [
          "Many choices cost people rather than money, so the price keeps pace with the company. People off work earn nothing; a choice isn't offered if you have none of that kind.",
          `Morale "for a day" lasts **${day}**, one [[night|day and night]].`,
        ] },
        { table: { head: ["Choice", "Share off"], rows: (Object.entries(CREW_SHARE) as [string, number][]).map(([k, v]) => [k, pct(v)]) } },
        { h: "Every event" },
        { table: { head: ["Event", "Warning", "Lasts", "Weight", "Default", "AI picks"], rows: KINDS.map((k) => {
          const d = EVENT_DEFS[k];
          return [link(k), time(d.warnMs), time(d.activeMs), d.followUp ? "follow-up" : weightCell(k), defaultSaid(d), aiPick(d, EXTRA[k])];
        }) } },
        { note: "The **Map events** switch in Settings stops new events and halts any under way.", tone: "tip" },
      ];
    },
  },
  ...KINDS.map(eventPage),
  {
    id: "damage", title: "Damage and repairs", section: "events",
    summary: "Damaged buildings sit idle until the repair crew mends them, one at a time.",
    aliases: ["damaged", "repair", "repair crew", "burnt out", "overheated", "flood damaged", "closed"],
    see: ["events", "event-river-flood", "event-fire", "event-wildfire", "event-earthquake", "event-blackout", "event-inspector", "skill-tree", "project-climatelab"],
    body: () => [
      { p: "A damaged building produces nothing until the repair crew has been. There is **one crew**: it mends one building at a time, in order, and waits while the cause lasts (a flood still up, a fire still burning)." },
      { stats: [
        ["Repair", `**${secs(REPAIR_SECONDS)}** a building`],
        ["Rebuild (burnt out)", `**${secs(FIRE_REPAIR_SECONDS)}**`],
        ["Climate Lab", `**${times(CLIMATE_REPAIRS)}** crew speed`],
      ] },
      { h: "Causes" },
      { table: { head: ["Badge", "Cause", "Fixed by"], rows: (Object.keys(DAMAGE_NAME) as DamageCause[]).map((c) => [
        `**${DAMAGE_NAME[c]}**`, DAMAGE_WHY[c],
        c === "closed" ? `its own timer (${secs(CLOSED_SECONDS)}), no crew` : c === "dayoff" ? `its own timer (${secs(WELLNESS_MS / 1000)}), no crew` : c === "fire" ? `the crew, ${secs(FIRE_REPAIR_SECONDS)}` : c === "power" ? "the power returning" : `the crew, ${secs(REPAIR_SECONDS)}`,
      ]) } },
      { p: "A [[skill-tree|skill tree]] node doubles the crew's pace. Better still, prevent it: [[flood-walls]] by the river, water for cooling in a heatwave, the brigade for a fire." },
      { note: "Hover over a damaged building to see how long it has left, queue included.", tone: "tip" },
    ],
  },
  {
    id: "flood-walls", title: "Flood walls", section: "events",
    summary: "Walls on the river bank that keep floods out: built by hand, or raised as a levee.",
    aliases: ["levee", "flood wall", "wall", "flood line", "flood risk"],
    see: ["event-river-flood", "damage", "home-mood", "building-levee", "water"],
    body: () => {
      const wall = safe(() => buildCost("levee")?.toNumber() ?? 0, 0);
      const walls = safe(() => [...useWorldStore.getState().grid.structures.values()].filter((s) => s.def === "levee").length, 0);
      return [
        { p: "A flood wall is one tile of wall on dry ground beside the river (in the river it's a dam). Walls stop a [[event-river-flood|flood]] where they stand, for good." },
        { stats: [
          ["Wall", `**${money(wall)}** at your income now`],
          ["Levee", `**${times(LEVEE_RUSH)}** a wall's price`],
          ["Levee size", `up to **${LEVEE_MAX}** walls on a small map; ¾ of width plus height on a big one`],
          ["Your walls", `**${walls}**`],
        ] },
        { h: "The flood line" },
        { p: `Where a flood would reach, judged from the ground alone: water spreads from the river losing ${slabs(REACH_DECAY)} slabs a tile, rising up to ${slabs(REACH_SLACK)} slab above the flood along valleys, never more than ${REACH_MOST} tiles out.` },
        { list: [
          `A home inside it with no wall between it and the river is **at risk**: **${lean(MOOD.floodRisk)}** [[home-mood|mood]], all the time.`,
          `A home under water in a flood: **${lean(MOOD.flooded)}** while it lasts.`,
          "Ports at risk close while a flood surrounds them.",
        ] },
        { h: "Building them" },
        { list: [
          "**By hand**: drag along a bank with the Build tool. Look at one to see the whole run and what it protects.",
          `**Raise a levee**, an answer to a coming flood: walls go up on every stretch of bank the water would cross to reach a home or port, nearest the river's head first, up to the limit, at ${times(LEVEE_RUSH)} the price. Not offered once the bank is walled.`,
        ] },
        { note: `Floods are up to ${times(floodOdds({ snow: 0, wet: 1, melt: 0, frost: 0 }))} likelier after wet weather: wall up before a wet autumn. See [[weather]].`, tone: "tip" },
      ];
    },
  },
];
