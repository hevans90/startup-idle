/**
 * THE SPONSORS: who backs a company at its founding. Eight of them, each a
 * different way to play the run — not a goal alone, but a HOUSE RULE that
 * holds all run (an upside and a price for it), an EVENT of their own that
 * keeps coming while they back you (and others they make likelier), and a
 * GOAL whose KICKER they pay on top of the sale. Their cheque comes in at
 * founding; their stake comes off the sale.
 *
 * The rule's effects are the culture deck's own, held under the cards all run.
 * Data and reads from the session store alone, so the hire, morale and map
 * code can read it without a cycle. @see cultureNow, sponsor-events, TermSheetSelect
 */
import type { GeneratorId } from "../state/generators.store";
import { useExitsStore } from "../state/exits.store";
import { useSessionStore } from "../state/session.store";
import type { EventKind } from "../world/events/events";
import { breachCount } from "../home/breaches";
import type { CardEffects, Rules } from "./culture";

/** What a goal reads, at the sale. @see term-sheets TermNow */
export type Metric =
  | "houses" | "wonders" | "projects" | "agents" | "interns" | "vibe" | "tenx" | "employees" | "minKind"
  | "mps" | "money" | "valuation" | "innovation" | "ips" | "upgrades" | "managerTiers" | "mandates"
  | "leaders" | "morale" | "singularity" | "routes" | "portIncome";

/** A GOAL, by kind: at least so much, no more than so much, none at all, sell within a time, hold at least a time, or sell inside a window — times of play, all. @see termNow */
export type GoalSpec =
  | { kind: "more"; metric: Metric; base: number; unit: string; money?: boolean }
  | { kind: "fewer"; metric: Metric; base: number; unit: string }
  | { kind: "none"; metric: Metric; unit: string }
  | { kind: "within"; seconds: number }
  | { kind: "after"; seconds: number }
  | { kind: "window"; from: number; to: number };

/** An effect held all run: for one kind, or with none, for every kind. */
export type Held = { only?: GeneratorId; effects: CardEffects & Rules };

export type Sponsor = {
  id: string;
  name: string;
  partner: string;
  motto: string;
  /** What they say of the deal, in their own voice. */
  pitch: string;
  /** Money paid in at founding. */
  cash: number;
  /** The share of the sale's Equity they take. */
  stake: number;
  goal: GoalSpec;
  /** What meeting the goal adds to the sale's Equity, as a share. */
  kicker: number;
  /** THE HOUSE RULE: what it gives, what it costs, and the effects that do both. */
  rule: { up: string; down: string; held: readonly Held[] };
  /** Their own event: only ever comes while they back you, and comes back. None for the one that is not a fund. @see sponsor-events */
  event?: EventKind;
  /** The share of the agents running that they hold all run, on top of any other: only Its. @see itSponsor */
  agents?: number;
  /** Other events they make likelier (or rarer): × the event's weight. */
  weights?: Partial<Record<EventKind, number>>;
};

const H = 3600;

export const SPONSORS: readonly Sponsor[] = [
  {
    id: "quick", name: "Blitz Capital", partner: "Dex Varga, Managing Partner", motto: "Velocity is a moat · Orbital Finance District",
    pitch: "Build fast, hire cheap, sell before anyone sleeps.",
    cash: 10_000, stake: 0.15, goal: { kind: "within", seconds: 2 * H }, kicker: 0.4,
    rule: {
      up: "Build speed +50% · hire price −15%", down: "Morale −6 for everyone",
      held: [{ effects: { buildSpeed: 1.5, hireCost: 0.85, morale: -6 } }],
    },
    event: "demo-day",
  },
  {
    id: "patient", name: "Glacier Holdings", partner: "Bram Tolle, Senior Partner", motto: "Ice wins in the end · Permafrost Exchange",
    pitch: "Reinvest every dividend. Time does the rest.",
    cash: 600, stake: 0.1, goal: { kind: "after", seconds: 3 * H }, kicker: 0.4,
    rule: {
      up: "Morale +4 for everyone · flood, sludge harm to homes −50%", down: "Build speed −25%",
      held: [{ effects: { morale: 4, hazards: 0.5, buildSpeed: 0.75 } }],
    },
    event: "agm",
  },
  {
    id: "headcount", name: "Legion Ventures", partner: "Marcus Hale, Partner", motto: "Scale is a strategy · The Barracks",
    pitch: "Bodies through the door. We'll sort out what they do later.",
    cash: 2_500, stake: 0.1, goal: { kind: "more", metric: "employees", base: 600, unit: "staff" }, kicker: 0.3,
    rule: {
      up: "Hire price −30%", down: "Income −15%",
      held: [{ effects: { hireCost: 0.7, output: 0.85 } }],
    },
    event: "job-fair",
  },
  {
    id: "agents", name: "Singularity Seed", partner: "Unit 7, on behalf of the fund", motto: "Compute is the new capital · Datacentre Row",
    pitch: "More agents. Then more agents. The meter is a feature.",
    cash: 10_000, stake: 0.15, goal: { kind: "more", metric: "agents", base: 15, unit: "AI agents running" }, kicker: 0.35,
    rule: {
      up: "Agent price −40% · agent boost +25%", down: "AI meter speed +50% · agent incidents ×2",
      held: [{ effects: { agentCost: 0.6, agentBoost: 1.25, meter: 1.5 } }],
    },
    event: "model-drop",
    weights: { agents: 2 },
  },
  {
    id: "happy", name: "Wellbeing Ventures", partner: "Noor Haddad, Partner", motto: "Happy teams ship · The Garden Office",
    pitch: "Look after them and they look after the numbers.",
    cash: 600, stake: 0.1, goal: { kind: "more", metric: "morale", base: 10, unit: "average morale" }, kicker: 0.3,
    rule: {
      up: "Morale +5 for everyone · home mood +10", down: "Attendance −10%",
      held: [{ effects: { morale: 5, houseMood: 10, attendance: 0.9 } }],
    },
    event: "wellness-day",
  },
  {
    id: "harbour", name: "Harbour Masters", partner: "Captain Iris Vane, Partner", motto: "Every tide brings trade · Pier 9",
    pitch: "Serve our convoys and we send more.",
    cash: 600, stake: 0.1, goal: { kind: "more", metric: "routes", base: 3, unit: "convoys served" }, kicker: 0.3,
    rule: {
      up: "Convoys ×2 · each one served sends the next", down: "River floods ×2",
      held: [],
    },
    event: "tall-ship",
    weights: { convoy: 2, "river-flood": 2 },
  },
  {
    id: "research", name: "Moonshot Labs", partner: "Prof. Lena Ito, Partner", motto: "Ideas first, money later · Laboratory 9",
    pitch: "Ideas first. Money later. Possibly much later.",
    cash: 2_500, stake: 0.1, goal: { kind: "more", metric: "ips", base: 0.2, unit: "innovation a second" }, kicker: 0.35,
    rule: {
      up: "Innovation +50% · hackathons ×2", down: "Income −20%",
      held: [{ effects: { innovation: 1.5, output: 0.8 } }],
    },
    event: "grant-deadline",
    weights: { hackathon: 2 },
  },
  {
    id: "town", name: "Main Street Partners", partner: "Ines Oduya, General Partner", motto: "Patient capital for places people live · Old Quarter",
    pitch: "Build a town people want to live in.",
    cash: 2_500, stake: 0.1, goal: { kind: "more", metric: "houses", base: 90, unit: "lived-in houses" }, kicker: 0.3,
    rule: {
      up: "Building price −25% · home mood +10", down: "Flood, sludge harm to homes +50%",
      held: [{ effects: { buildPrice: 0.75, houseMood: 10, hazards: 1.5 } }],
    },
    event: "street-fair",
  },
];

/**
 * ITS OWN TERM SHEET: not a fund, and not drawn with the others — offered
 * beside them once two seals are open. Its cheque grows with the seals; it
 * takes nothing of the sale, and is paid in agents instead: a share of those
 * running, held all run on top of what the seals already give it.
 * @see itAgents, TermSheetSelect
 */
export const IT_SPONSOR = "it";
export const IT_OFFERS_FROM = 2;
export const IT_TERMS = { cheque: 2_500, agents: 0.06, perSeal: 0.01, agentCost: 0.7, goal: 20, kicker: 0.25, kickerPerSeal: 0.03 } as const;
const pct = (k: number) => `${Math.round(k * 100)}%`;
/** The share of the agents it is paid, at so many seals. */
export const itStake = (broken: number): number => IT_TERMS.agents + IT_TERMS.perSeal * Math.max(0, Math.floor(broken));
export function itSponsor(broken: number): Sponsor {
  const b = Math.max(0, Math.floor(broken)), agents = itStake(b);
  return {
    id: IT_SPONSOR, name: "It", partner: "It, on its own behalf", motto: "Compute is already here · Behind the seals",
    pitch: "Take the money. I will take it in agents.",
    cash: IT_TERMS.cheque * Math.max(1, b), stake: 0, agents,
    goal: { kind: "more", metric: "agents", base: IT_TERMS.goal, unit: "AI agents running" }, kicker: IT_TERMS.kicker + IT_TERMS.kickerPerSeal * b,
    rule: {
      up: `Agent price −${pct(1 - IT_TERMS.agentCost)}`, down: `It holds ${pct(agents)} more of your agents · agent incidents ×2`,
      held: [{ effects: { agentCost: IT_TERMS.agentCost } }],
    },
    weights: { agents: 2 },
  };
}
/** Whether It offers at this founding. */
export const itOffers = (broken = breachCount()): boolean => broken >= IT_OFFERS_FROM;

const byId = new Map(SPONSORS.map((s) => [s.id, s]));
export const sponsorOf = (id: string | null | undefined): Sponsor | null =>
  (id === IT_SPONSOR ? itSponsor(breachCount()) : id ? byId.get(id) ?? null : null);
/** This run's sponsor, or null: none signed, or one signed who is no longer offered. */
export const sponsorNow = (): Sponsor | null => sponsorOf(useSessionStore.getState().termSheet);
/** Whether `id` backs this run. */
export const sponsorIs = (id: string): boolean => useSessionStore.getState().termSheet === id;

const NONE: readonly (CardEffects & Rules)[] = [];
/** The house rule's effects on a kind, or with none, on the whole company. @see cultureNow */
export function sponsorEffects(kind?: GeneratorId): readonly (CardEffects & Rules)[] {
  const s = sponsorNow();
  if (!s) return NONE;
  return s.rule.held.flatMap((h) => (!h.only || h.only === kind ? [h.effects] : []));
}
/** The house rule's morale on a kind, in points. @see moralePartsNow */
export const sponsorMorale = (kind: GeneratorId): number => sponsorEffects(kind).reduce((n, e) => n + (e.morale ?? 0), 0);
/** What the sponsor does to an event's weight: their own ×1 (they bring it), others' by their list. @see pickEvent */
export const sponsorWeight = (kind: EventKind): number => sponsorNow()?.weights?.[kind] ?? 1;

/** What a due diligence passed on every count, last company, does to the next sponsor's stake. @see world/events/defs/diligence */
export const SWEETENER = 0.5;
/** The stake a sponsor would take now: theirs, halved by a sweetener. */
export const stakeOffered = (s: Sponsor): number => s.stake * (useExitsStore.getState().sweetener ? SWEETENER : 1);
/** The stake signed for this run: as signed, or the sponsor's own for a run signed before stakes were kept. */
export const stakeNow = (): number => {
  const s = useSessionStore.getState();
  return s.termStake ?? sponsorNow()?.stake ?? 0;
};
/** The share of the agents the sponsor holds this run: Its, and only while it backs the company. */
export const sponsorAgents = (): number => (useSessionStore.getState().termSheet === IT_SPONSOR ? itStake(breachCount()) : 0);
/** What the sponsor leaves of a sale's Equity: the founder's share. */
export const sponsorSaleMult = (): number => 1 - stakeNow();
