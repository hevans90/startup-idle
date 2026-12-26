/**
 * World v2 — EVENTS: things that happen to the town, announced ahead, with
 * something to be done about them.
 *
 * Every event has a WARNING — a countdown and a place on the map — and
 * CHOICES, each with its price, and then it strikes, runs its course, and is
 * over. Nothing here is a punishment from nowhere: the point is the decision.
 * @see EventCard
 *
 * This file is the ENGINE: what an event is (`EventDef`, one file each in
 * `defs/`), what it is shown of the town (`TownView`), and `stepEvents`,
 * which moves every event along. Which event comes, and when, is the
 * director's. @see director
 */
import type { CardId, HackathonGain } from "../../game/culture";
import { MORALE_SECONDS } from "../../game/morale";
import type { GeneratorId } from "../../state/generators.store";
import { formatCurrency } from "../../utils/money-utils";

export type EventKind =
  | "river-flood" | "convoy" | "diligence" | "hackathon" | "offer" | "heatwave" | "drought" | "inspector" | "strike"
  | "road-works" | "poaching" | "viral" | "tenants" | "agents" | "fire"
  | "burst-main" | "sewer-backup" | "blackout" | "earthquake" | "wildfire"
  // The sponsors' own. @see sponsor-events
  | "demo-day" | "agm" | "job-fair" | "model-drop" | "wellness-day" | "tall-ship" | "grant-deadline" | "street-fair";

type Spot = { x: number; y: number };

/**
 * PEOPLE A CHOICE TAKES OFF WORK: a share of a kind, while the event is
 * coming, while it is on, or both — people, not money, so the price grows
 * with the company and never becomes a rounding error. @see eventCrew
 */
export type Crew = { who: GeneratorId; share: number; during: "warning" | "active" | "both" };

export type EventChoice = {
  id: string;
  label: string;
  /** What it costs and does, said plainly: the engine's, from its price, crew and note. */
  cost?: string;
  /** Why it cannot be chosen just now, if it cannot. */
  unavailable?: string;
  /** Money paid on choosing it. @see respondToEvent */
  price?: number;
  /** How long the price is for, ms: what was left of the event when it was taken. Without, all of it. @see forTheRest */
  forMs?: number;
  /** Who it takes off work, and when. */
  crew?: Crew;
};

export type GameEvent = {
  id: number;
  kind: EventKind;
  title: string;
  text: string;
  /** The tile it is about, for the marker and "Show me". */
  where: Spot;
  /** Coming, happening, or done. */
  phase: "warning" | "active" | "over";
  /** When it strikes, ms since the epoch, while it is coming. */
  strikesAt: number | null;
  choices: EventChoice[];
  /** What the player chose, if anything yet — or, unanswered, the event's default once it strikes. */
  chosen?: string;
  /** Whose choice that is: the player's, the AI's in AI mode, or nobody's, the default taken. @see answerLine */
  by?: "you" | "ai" | "default";
  /** The choice `endsAt` was worked out for, and when it would be over with nothing done to shorten it. @see stepEvents */
  timed?: string;
  runsTo?: number;
  /** What the choice cost, once it is over: what was given back taken off. */
  paid?: number;
  /** When it ended, so it can be shown as over for a moment and then put away. */
  overAt?: number;
  /** What happened, once it is over. */
  outcome?: string;
  /** When it will be over, while it is happening, if that is known. */
  endsAt?: number;
  /** The most buildings it has reached at once, so far. */
  hit?: number;
  /** A convoy's: the calls made while it was in, and what they paid. @see tallyCall */
  calls?: number;
  earned?: number;
  /** The choice whose act has been done, so it is done once. @see ChoiceDef.act */
  acted?: string;
  /** Come back as a follow-up of one before it. @see Outcome.next */
  chained?: boolean;
  /** Where on the map each thing it is about to hit stands, ringed beside its own place. @see EventMarkers */
  marks?: Spot[];
};

/**
 * WHAT EVERY EVENT IS SHOWN OF THE TOWN, twice a second: built by the scene,
 * read by the events and the director. Nothing here is an event's own state.
 */
export type TownView = {
  now: number;
  /** Money a second. */
  income: number;
  /** Money in hand: what a default with a price is paid from. None without. @see defaultOf */
  money?: number;
  /** Everyone hired, by kind. */
  owned: Partial<Record<GeneratorId, number>>;
  /** Where the river comes on, on a map with one. */
  river: Spot | null;
  /** How much likelier the river is to flood for the wet the weather has left, about 1. @see world/weather floodOdds */
  soaked?: number;
  /** Buildings under a flood's water now. */
  flooded: number;
  /** What a heatwave has overheated so far. @see HEATWAVE */
  overheated: number;
  /**
   * A BUILDING SMOKING: the one a heatwave left overheated, where a fire
   * starts — or, while a fire is on, the one burning. Whether the mains reach
   * it (hydrants), how many next to it it has spread to, turning the mains
   * onto it, and burning it out. Null with nothing overheated. @see FIRE
   */
  smoking: (Spot & { id: number; hydrant: boolean; spread: number; hose: () => void; burnOut: () => void }) | null;
  /**
   * A WILDFIRE: before it, the driest wood that would catch, and how dry (0–1); while it burns, where it started,
   * the cells burning and burnt, and the buildings it has burnt out. Null with nothing dry enough to catch.
   * @see WILDFIRE, vegetation/wildfire
   */
  wildfire: (Spot & { dryness: number; burning: number; burnt: number; buildings: number }) | null;
  /** The levee a flood could be met with: the walls it would be, their price, and raising it. @see leveeCells */
  levee: { walls: number; price: number; build: () => void; walled: boolean } | null;
  /** The kinds a flood's evacuation has put out of their homes. */
  evacuated: readonly GeneratorId[];
  /** A port, on a map with any. */
  port: Spot | null;
  /** The calls made, and what they paid, while the convoy under way is in. */
  convoy: { calls: number; earned: number };
  /** Regular routes won so far. @see ROUTE_BONUS */
  routes: number;
  /** The company's grandest door: the garage, up to the IPO. */
  door: Spot | null;
  /**
   * WHAT DUE DILIGENCE INSPECTS: the town's mood (every house's, weighted by
   * who lives there), the spills on the map (sludged houses and tanks
   * spilling), the share of what drinks that is watered (null with nothing
   * that drinks), and mopping every spill up. @see townMood, DILIGENCE
   */
  diligence: { mood: number; spills: number; watered: number | null; mop: () => void };
  /**
   * The vibe coders' studio, with enough of them for a hackathon: where it
   * is, filling its slop tank by a share, and dealing their ideas onto the
   * culture deck. @see HACKATHON_CODERS, hackathonDeal
   */
  studio: (Spot & { spike: (share: number) => void; ideas: () => HackathonGain }) | null;
  /**
   * WHAT DRINKS: the Data Centre, or the thirstiest of the AI's buildings —
   * and digging a reservoir by it, where one would go (null where none would).
   * Null with nothing drinking. @see HEATWAVE, DROUGHT, digReservoir
   */
  drinkers: (Spot & { dig: (() => void) | null }) | null;
  /**
   * THE OFFICES, for the health inspector: the vibe coders' workplace with the
   * most spilled round it (or any, with none spilled), whether any has spilled,
   * and shutting one for a while. Null with none. @see INSPECTOR
   */
  offices: (Spot & { id: number; dirty: boolean; close: (id: number, seconds: number, cause?: "closed" | "dayoff") => void }) | null;
  /** A building site still waiting on loads, and what they have left to cost. Null with none. @see STRIKE */
  site: (Spot & { left: number }) | null;
  /** The busiest junction, for road works: the one the most people live near. @see busiestJunction */
  junction: Spot | null;
  /** A joint of the longest water main that feeds anything, by cell, to burst. Null with none. @see BURST_MAIN */
  joint: (Spot & { cell: number }) | null;
  /** A manhole on the longest sewer that drains anything, by cell, to back up. Null with none. @see SEWER_BACKUP */
  manhole: (Spot & { cell: number }) | null;
  /** A DISTRICT to lose its power: the buildings round the busiest junction, by id. Null with none. @see BLACKOUT */
  district: (Spot & { ids: number[] }) | null;
  /** THE HQ, once it stands (or what came after it), for an earthquake. @see EARTHQUAKE */
  hq: Spot | null;
  /**
   * WHAT AN EARTHQUAKE WOULD DAMAGE: the buildings nearest the HQ, in words and where they stand; the same with the
   * racks strapped down; and whether any of the first are the AI's. None without. @see quakeHits
   */
  quake?: { hits: string; strapped: string; ai: boolean; marks: Spot[] } | null;
  /** The share of the income the agents at work bring: what throttling them gives up. None without. */
  agentIncome?: number;
  /**
   * A RIVAL AFTER THE 10X DEVS: where they work, how many would go, their
   * satisfaction, what matching costs, and letting them go. Null with too few to poach. @see POACHING
   */
  poach: (Spot & { n: number; score: number; price: number; lose: () => void }) | null;
  /** A slotted card short of its rule, to go viral, and how many are slotted. Null with none. @see VIRAL */
  viral: { card: CardId; name: string; slotted: number } | null;
  /**
   * A STREET OF UNHAPPY HOMES: the unhappiest, the homes round it as unhappy,
   * whose they are, the shop they go without and what opening it costs, whether one of them has room for it, and putting it down by them. Null with none. @see TENANTS
   */
  unhappy: (Spot & { homes: number[]; who: GeneratorId; shop?: string; cafe: number; room: boolean; gift: () => boolean }) | null;
  /** The Data Centre, once agents run in it; and whether the deck can deal the AI's cards. @see AGENT_INCIDENT */
  datacentre: (Spot & { policy: boolean }) | null;
  /** A sale, once the company can be sold: its Equity, with an acquirer's premium, and the street that would catch their eye. */
  sale: { equity: number; withPremium: number; street: () => string | undefined } | null;
};

/** A choice, as an event defines it. */
export type ChoiceDef = {
  id: string;
  label: string;
  /** Money, paid on choosing. */
  price?: (v: TownView) => number;
  crew?: Crew;
  /** What else it costs or does, said plainly. */
  note?: (v: TownView) => string;
  /** Why it cannot be chosen just now, if it cannot. */
  unavailable?: (v: TownView) => string | undefined;
  /** What it does on the map the moment it is taken, once. @see stepEvents */
  act?: (v: TownView) => void;
  /** Its act waits for the event to strike: for one that lasts as long as the event is on. */
  atStrike?: boolean;
  /** GETTING READY: only while it is warned of. Once it has struck there is nothing it could do. @see lateFor */
  before?: boolean;
};

/**
 * What an event came to: a line for the card, money, and anything else it
 * leaves — and, maybe, a FOLLOW-UP: an event of a kind to come back in so
 * long, ahead of the director's own. @see Director.next
 */
export type Outcome = { text: string; money?: number; then?: () => void; next?: { kind: EventKind; inMs: number }; /** A second follow-up, besides `next`. */ again?: { kind: EventKind; inMs: number } };

/**
 * AN EVENT: where it can come, how likely, its warning, its choices, what it
 * does if nobody answers, and what it leaves. @see stepEvents, director
 */
export type EventDef = {
  kind: EventKind;
  /** Where it would be — or null, and it cannot come, and one under way (`e`) is called off. */
  where: (v: TownView, e?: GameEvent) => Spot | null;
  /** How likely it is drawn, against the others that can come; 1 without. @see pickEvent */
  weight?: (v: TownView) => number;
  /** Only ever another's follow-up: never drawn by the director on its own. @see Outcome.next */
  followUp?: boolean;
  warnMs: number;
  activeMs: number;
  /** How long it runs once struck, given what was chosen, if not always `activeMs`. */
  activeFor?: (e: GameEvent) => number;
  warning: { title: string; text: (v: TownView) => string };
  active: { title: string; text: string };
  choices: ChoiceDef[];
  /** Taken for the player when the warning runs out unanswered. Never the worst of them. */
  default: string;
  /** What is taken instead where that cannot be, or cannot be paid for: each in turn, the last always possible. @see defaultOf */
  orElse?: readonly string[];
  /**
   * OPEN TO ITS END: struck, it can still be answered as before, so it goes on asking, and its default is taken only
   * when it is over. @see eventAsks
   */
  open?: boolean;
  /** What it is about to hit, by place. @see GameEvent.marks */
  marks?: (v: TownView) => Spot[] | undefined;
  /** Whether it goes ahead when it strikes, given what was chosen. */
  goesAhead?: (e: GameEvent) => boolean;
  /** What it keeps of the town while it is on. */
  during?: (e: GameEvent, v: TownView) => Partial<GameEvent>;
  outcome: (e: GameEvent, v: TownView) => Outcome;
  /** Said when it is called off; "Called off." without. */
  calledOff?: string;
  /** IN AI MODE, what the AI chooses the moment it comes; its default without. @see answerFor */
  ai?: (v: TownView) => string;
};

/** How long an ended event stays up, ms. */
export const OVER_SHOWN_MS = 10_000;

/** WHO A CHOICE TAKES OFF WORK, as a share of the kind: every event's prices in one place. @see Crew */
export const CREW_SHARE = { sandbags: 0.5, hands: 0.75, tidy: 1, mop: 0.5, hackathon: 1, sprint: 1, mend: 1, rod: 0.5, strap: 1 } as const;

export const money = (n: number) => formatCurrency(Math.round(n));
/** What it is for so many buildings to be damaged, said. */
export const idleTill = (n: number) => (n === 1 ? "It is idle until the repair crew has been." : "They are idle until the repair crew has been round each.");
/** A line's first letter in capitals. */
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "a minute", "4 minutes", "2½ minutes": how long, for a card. */
export function minutes(ms: number): string {
  const m = ms / 60_000;
  if (m === 1) return "a minute";
  if (Number.isInteger(m)) return `${m} minutes`;
  if (Number.isInteger(m * 2)) return `${Math.floor(m) || ""}½ minutes`;
  return `${Math.round(m)} minutes`;
}
/** HOW LONG MORALE LASTS, said as a time: "a day" is ten minutes, and nothing on a card said so. @see addMorale */
export const FELT = `for ${minutes(MORALE_SECONDS * 1000)}`;
const NAMES: Partial<Record<GeneratorId, string>> = { intern: "intern", vibe_coder: "vibe coder", "10x_dev": "10x dev" };
/** "12 interns", "1 intern". */
export const people = (n: number, who: GeneratorId) => `${n} ${NAMES[who] ?? who}${n === 1 ? "" : "s"}`;
const DURING: Record<Crew["during"], string> = { warning: "until it strikes", active: "while it is on", both: "until it is over" };
/** How many a crew takes, of those hired. */
export const crewOf = (c: Crew, owned: Partial<Record<GeneratorId, number>>) => Math.floor((owned[c.who] ?? 0) * c.share);

/** A choice as the card shows it: its price, its crew and its note, said in that order. */
export function choiceOf(c: ChoiceDef, v: TownView, rest?: { share: number; ms: number }): EventChoice {
  const whole = c.price?.(v), price = whole && rest ? whole * rest.share : whole;
  const parts = [
    price ? money(price) : null,
    c.crew ? `${people(crewOf(c.crew, v.owned), c.crew.who)} off work ${DURING[c.crew.during]}` : null,
    c.note?.(v) || null,
  ].filter(Boolean);
  // A CREW OF NOBODY is no choice: off work with nobody to send, it would cost nothing. @see crewOf
  const unavailable = c.unavailable?.(v) || (c.crew && crewOf(c.crew, v.owned) === 0 ? "Nobody to send" : undefined);
  return {
    id: c.id, label: c.label, cost: parts.length ? parts.join(" · ") : "free",
    ...(price ? { price } : {}), ...(price && rest ? { forMs: rest.ms } : {}), ...(c.crew ? { crew: c.crew } : {}), ...(unavailable ? { unavailable } : {}),
  };
}

/** Who every event under way has taken off work, by kind: its chosen choice's crew, in its phase. */
export function eventCrew(events: readonly GameEvent[], owned: Partial<Record<GeneratorId, number>>): Partial<Record<GeneratorId, number>> {
  const out: Partial<Record<GeneratorId, number>> = {};
  for (const e of events) {
    if (e.phase === "over") continue;
    const c = e.choices.find((x) => x.id === e.chosen)?.crew;
    if (!c || (c.during !== "both" && c.during !== e.phase)) continue;
    out[c.who] = Math.min(owned[c.who] ?? 0, (out[c.who] ?? 0) + crewOf(c, owned));
  }
  return out;
}

/**
 * THE TOWN AS THE EVENTS LAST SAW IT, kept for whoever answers them from
 * outside the scene: the pilot's Events desk. Null with no scene. @see TownView
 */
let lastView: TownView | null = null;
export const setTownView = (v: TownView | null) => { lastView = v; };
export const townView = () => lastView;

/** Whether a choice is on the card, can be taken, and can be paid for with `money`. */
const canTake = (e: Pick<GameEvent, "choices">, id: string, money: number) => {
  const c = e.choices.find((x) => x.id === id);
  return !!c && !c.unavailable && (c.price ?? 0) <= money;
};
/** An event's defaults, the first that can be taken the one that is. */
export const defaultsOf = (d: Pick<EventDef, "default" | "orElse">): readonly string[] => [d.default, ...(d.orElse ?? [])];
/** WHAT AN EVENT COMES TO UNANSWERED, as things stand: its default, or the next where that cannot be taken or paid for. */
export function defaultOf(d: Pick<EventDef, "default" | "orElse">, e: Pick<GameEvent, "choices">, money: number): string {
  const all = defaultsOf(d);
  return all.find((id) => canTake(e, id, money)) ?? all[all.length - 1];
}

/**
 * WHAT THE AI ANSWERS, in AI mode: its pick if it is on the card and can be
 * taken and paid for, else the default. @see EventDef.ai
 */
export function answerFor(d: EventDef, e: GameEvent, v: TownView, money: number): string {
  const pick = d.ai?.(v);
  return pick !== undefined && canTake(e, pick, money) ? pick : defaultOf(d, e, money);
}

/** WHY AN ANSWER IS KEPT, if it is: paid for, done on the map already, or a crew out on it. No other is taken after. @see respondToEvent */
export function keptAs(e: Pick<GameEvent, "choices" | "chosen" | "acted" | "phase">): string | undefined {
  if (e.chosen === undefined) return undefined;
  if (e.choices.find((c) => c.id === e.chosen)?.price) return "Another is paid for";
  if (e.acted === e.chosen) return "Another is done";
  // (A CREW OUT ON IT, with it on, stays out: what it earns is for the time off work. @see Crew)
  const crew = e.choices.find((c) => c.id === e.chosen)?.crew;
  return crew && crew.during !== "warning" && e.phase === "active" ? "A crew is out on another" : undefined;
}

/** WHAT WAS CHOSEN, AND BY WHOM, for the card and the log. Null with nothing chosen. */
export function answerLine(e: Pick<GameEvent, "choices" | "chosen" | "by">): string | null {
  const c = e.choices.find((x) => x.id === e.chosen);
  if (!c) return null;
  const label = c.label.toLowerCase();
  return e.by === "default" ? `Unanswered, default taken: ${label}` : `${e.by === "ai" ? "The AI" : "You"} chose: ${label}`;
}

/** The least a choice taken with the event on must shorten it by, to be worth offering, ms. */
export const LEAST_SAVED = 10_000;
/** How much of an event may be gone when a crew is first sent for it. */
export const LATE_SHARE = 0.2;
/**
 * TOO LATE FOR A CHOICE, the event already on: one that only gets ready for it, or one that would have it over no
 * sooner than it will be anyway. Nobody pays, or sends anyone, for nothing. @see ChoiceDef.before, EventDef.activeFor
 */
function lateFor(d: EventDef, c: ChoiceDef, e: GameEvent, now: number): string | undefined {
  if (e.phase !== "active") return undefined;
  if (c.before) return "Too late";
  // (A CREW for all of it, sent for the last of it: what it brings is for the work. One that ends the event sooner is asked below.)
  if (c.crew && !d.activeFor && !d.open && e.endsAt !== undefined && e.chosen !== c.id && now > e.endsAt - d.activeMs * (1 - LATE_SHARE)) return "Too late";
  if (!d.activeFor || e.endsAt === undefined) return undefined;
  const takes = d.activeFor({ ...e, chosen: c.id });
  return takes < d.activeMs && now + takes > e.endsAt - LEAST_SAVED ? "Too late to be quicker" : undefined;
}

/**
 * PAID FOR BY THE TIME LEFT: what lasts as long as the event does — pumps hired, water trucked: a price and no act of
 * its own — costs its share of the price once the event is on. By the half-minute, so that it is not a new price at
 * every look. Null for what costs the same whenever it is taken. @see stepEvents, which gives it back the same way
 */
const REST_STEP_MS = 30_000;
function forTheRest(d: EventDef, c: ChoiceDef, e: GameEvent, now: number): { share: number; ms: number } | undefined {
  if (e.phase !== "active" || e.endsAt === undefined || !c.price || c.act || d.activeFor || d.open || d.activeMs <= 0) return undefined;
  const ms = Math.min(d.activeMs, Math.ceil(Math.max(0, e.endsAt - now) / REST_STEP_MS) * REST_STEP_MS);
  return { share: ms / d.activeMs, ms };
}

/** An event the director has just drawn, warned of. */
export function startEvent(d: EventDef, v: TownView, id: number): GameEvent | null {
  const at = d.where(v);
  if (!at) return null;
  return {
    id, kind: d.kind, phase: "warning", title: d.warning.title, text: d.warning.text(v),
    where: at, strikesAt: v.now + d.warnMs, choices: d.choices.map((c) => choiceOf(c, v)),
  };
}

/**
 * One look at the town: every event moved on, and those long over put away.
 * Returns the list as it should now be, what each that ended came to — for
 * the scene to pay out — the acts of choices just taken, for it to do — and
 * the money to give back for choices paid for in events called off, and to
 * charge for defaults taken that have a price.
 *
 * `off` is "Map events" switched off in settings: nothing new comes (the
 * scene's part), and what is live is wound up here as the game would wind it
 * up — one still warned of called off, its paid choice given back; one under
 * way ended now, with its own outcome.
 * @see Outcome, ChoiceDef.act
 */
export function stepEvents(
  events: readonly GameEvent[], v: TownView, defs: Readonly<Partial<Record<EventKind, EventDef>>>, off = false,
): { events: GameEvent[]; ended: { event: GameEvent; outcome: Outcome }[]; acts: (() => void)[]; refund: number; charge: number } {
  let refund = 0, charge = 0;
  const ended: { event: GameEvent; outcome: Outcome }[] = [];
  const acts: (() => void)[] = [];
  const out: GameEvent[] = [];
  for (const ev of events) {
    const d = defs[ev.kind];
    // And the slop pit's overflow, from a save made before the pit went. @see world/slop/tanks
    if (!d) continue;
    if (ev.phase === "over") {
      if (ev.overAt === undefined || v.now - ev.overAt <= OVER_SHOWN_MS) out.push(ev);
      continue;
    }
    const at = d.where(v, ev);
    // Each choice priced as the town is now — but the one taken kept as it was taken.
    // (And, once it is on, not offered if it would come to nothing. @see lateFor)
    const offered = (c: ChoiceDef): EventChoice => {
      const shown = choiceOf(c, v, forTheRest(d, c, ev, v.now)), late = shown.unavailable ? undefined : lateFor(d, c, ev, v.now);
      return late ? { ...shown, unavailable: late } : shown;
    };
    const e: GameEvent = {
      ...ev,
      choices: at ? d.choices.map((c) => (c.id === ev.chosen ? ev.choices.find((x) => x.id === c.id) ?? choiceOf(c, v) : offered(c))) : ev.choices,
    };
    if (d.marks && e.phase === "warning") e.marks = d.marks(v);
    const price = () => e.choices.find((c) => c.id === e.chosen)?.price ?? 0;
    const byDefault = () => {
      Object.assign(e, { chosen: defaultOf(d, e, (v.money ?? 0) - charge), by: "default" });
      charge += price();
    };
    const end = () => {
      if (d.open && e.chosen === undefined) byDefault();
      const o = d.outcome(e, v);
      Object.assign(e, { phase: "over", overAt: v.now, outcome: o.text });
      // (Not said where it comes with money of its own: that is in the outcome.)
      if (price() && !o.money) e.paid = price();
      ended.push({ event: e, outcome: o });
    };
    if (!at || (off && e.phase === "warning")) {
      Object.assign(e, { phase: "over", overAt: v.now, outcome: (at ? undefined : d.calledOff) ?? "Called off." });
      // PAID FOR, AND CALLED OFF with nothing to show for it: the money back — unless what was paid for is done already.
      // (And one whose doing is the event's own time — water trucked, pumps hired, with no act of its own — is given
      // back for the time not had: all of it before the event struck, none of it at its end.)
      if (e.chosen !== undefined && e.acted !== e.chosen) {
        const span = e.choices.find((c) => c.id === e.chosen)?.forMs ?? d.activeFor?.(ev) ?? d.activeMs;
        const used = ev.phase === "active" && !d.choices.find((c) => c.id === e.chosen)?.act;
        const back = used ? (ev.endsAt === undefined || span <= 0 ? 0 : price() * Math.max(0, Math.min(1, (ev.endsAt - v.now) / span))) : price();
        refund += back;
        if (price() > back) e.paid = price() - back;
      } else if (price()) e.paid = price();
    } else if (off) {
      end();
    } else if (e.phase === "warning" && e.strikesAt !== null && v.now >= e.strikesAt) {
      // UNANSWERED: the event's default, taken for the player — and paid for, if it has a price. @see defaultOf
      // (Or, open to its end, not yet: it is asked until then. @see EventDef.open)
      if (e.chosen === undefined && !d.open) byDefault();
      if (d.goesAhead && !d.goesAhead(e)) end();
      else Object.assign(e, { phase: "active", strikesAt: null, endsAt: v.now + (d.activeFor?.(e) ?? d.activeMs), runsTo: v.now + d.activeMs, timed: e.chosen, title: d.active.title, text: d.active.text });
    } else if (e.phase === "active") {
      // ANSWERED, OR ANSWERED AGAIN, WITH IT ON: over so long from now, if that is what the choice does — or left to
      // run its course, if it is not. @see EventDef.activeFor
      if (d.activeFor && e.timed !== undefined && e.timed !== e.chosen && e.runsTo !== undefined) {
        const takes = d.activeFor(e);
        Object.assign(e, { timed: e.chosen, endsAt: takes < d.activeMs ? Math.min(e.runsTo, v.now + takes) : e.runsTo });
      }
      Object.assign(e, d.during?.(e, v));
      if (e.endsAt !== undefined && v.now >= e.endsAt) end();
    }
    // A CHOICE TAKEN does what it does on the map, once — answered or taken by default.
    // (One timed with the event, not before it strikes. @see ChoiceDef.atStrike)
    const taken = e.chosen !== undefined && e.acted !== e.chosen && e.phase !== "over" ? d.choices.find((c) => c.id === e.chosen) : undefined;
    const act = taken?.atStrike && e.phase !== "active" ? undefined : taken?.act;
    if (act) { e.acted = e.chosen; acts.push(() => act(v)); }
    out.push(e);
  }
  return { events: out, ended, acts, refund, charge };
}
