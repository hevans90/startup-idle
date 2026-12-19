import {
  IconBriefcase,
  IconCode,
  IconCpu,
  IconEye,
  IconGhost,
  IconRobot,
  IconSeedling,
  IconTelescope,
  type Icon,
} from "@tabler/icons-react";
import type { GeneratorId } from "../state/generators.store";
import { costExponent, describe } from "./wording";

export type FounderModifiers = {
  /** Subtract from every generator's cost-growth exponent. */
  costExponentReduction?: number;
  /** Scales the log term of the global innovation multiplier. */
  innovationLogMult?: number;
  /** Multiplies manager tier-progress gain. */
  managerProgressMult?: number;
  /** Multiplies valuation/sec accrual. */
  valuationAccrualMult?: number;
  /** Subtract from board-mandate cost growth. */
  mandateCostGrowthReduction?: number;
  /** +k × total employees to money output. */
  headcountMoneyPerEmployee?: number;
  /** Multiplies the auto-buy rate. */
  autoBuyMult?: number;
  /** Restrict the buildable roster to ONLY this generator. */
  onlyGenerator?: GeneratorId | null;
  /** Per-generator money-output multiplier. */
  generatorMoneyMult?: Partial<Record<GeneratorId, number>>;
  /** Per-generator innovation-output multiplier. */
  generatorInnovationMult?: Partial<Record<GeneratorId, number>>;
  /** Multiplies ALL money output globally (stacks on top of everything else). */
  globalMoneyMult?: number;
};

export type ScalingModifier = {
  /** Short name shown on the founder card. */
  label: string;
  /** One-line description of what increases per exit. */
  perExitDescription: string;
  /**
   * Returns the COMPLETE effective FounderModifiers for this founder given how
   * many exits they have accumulated (and the total valuation banked).
   * At exits=0 this must equal the "base" state.
   */
  compute: (exits: number, totalValuation: number) => FounderModifiers;
};

export type UnlockCondition = {
  /** Human-readable label shown on locked cards. */
  label: string;
  /** Returns true when the founder is available to play. */
  check: (totalExits: number, bestExitValuation: number) => boolean;
};

export type FounderDef = {
  id: string;
  name: string;
  tagline: string;
  icon: Icon;
  /** Starting cash granted once when the founder is chosen. */
  startingCash: number;
  scalingModifier: ScalingModifier;
  /** Dynamic perk bullets shown in the founder-select UI. */
  perks: (exits: number) => string[];
  /**
   * ONE RULE OF THE GAME this founder plays by, on the map — a change to how
   * the town is played, not another number. @see game/founder-rules
   */
  rule?: string;
  /**
   * If absent the founder is always unlocked. Otherwise the player must
   * satisfy this condition before they can pick this founder.
   */
  unlockCondition?: UnlockCondition;
};

// ─── the founders' rules ──────────────────────────────────────────────────────

/** The Bootstrapper builds for this share of the price. */
export const BOOTSTRAP_BUILD = 0.65;
/** The share of the Data Centre's headcounts the Visionary needs. */
export const VISIONARY_DATACENTRE = 0.5;
/** How much likelier the Hustler draws a map event that is a stroke of luck: a convoy, a hackathon, an offer, a viral post. @see OPPORTUNITIES */
export const HUSTLER_EVENTS = 2;
/** How many times over the Hacker's R&D labs count. */
export const HACKER_LABS = 2;
/** What It earns as a founder, before its exits; and its innovation's boost. */
export const IT_MONEY = 2;
export const IT_INNOVATION = 1.5;

// ─── helpers ──────────────────────────────────────────────────────────────────

/**
 * WHAT EXITS ADD, BOUNDED: each exit adds less than the one before, and the
 * sum never passes `most` — half of it at `half` exits. The big, lasting
 * bonuses are the AI's books, bound to the founder at the Ascension.
 * @see game/imprints
 */
export const EXIT_HALF = 3;
export const byExits = (exits: number, most: number, half = EXIT_HALF) => (exits <= 0 ? 0 : (most * exits) / (exits + half));
const round = (n: number, places = 3) => Number(n.toFixed(places));

/** A cut to a hire's or a mandate's cost exponent. @see costExponent */
const slower = (what: string | undefined, by: number) => costExponent(-by, what);

// ─── founders ─────────────────────────────────────────────────────────────────

export const FOUNDERS: FounderDef[] = [
  // ── NEET (always unlocked) ───────────────────────────────────────────────────
  {
    id: "neet",
    name: "NEET",
    tagline: "Not in employment, education, or training",
    icon: IconGhost,
    startingCash: 5,
    scalingModifier: {
      label: "Compounding Grind",
      perExitDescription: "Money, more with each exit, up to ×3",
      compute: (exits) => ({
        globalMoneyMult: 1 + byExits(exits, 2),
      }),
    },
    perks: (exits) => [exits === 0 ? "No perks" : describe({ money: round(1 + byExits(exits, 2)) })],
  },

  // ── The Bootstrapper (1 exit) ────────────────────────────────────────────────
  {
    id: "bootstrapper",
    rule: `${describe({ builds: BOOTSTRAP_BUILD })}, projects too`,
    name: "The Bootstrapper",
    tagline: "Ramen profitable",
    unlockCondition: {
      label: "1 exit",
      check: (exits) => exits >= 1,
    },
    icon: IconSeedling,
    startingCash: 30,
    scalingModifier: {
      label: "Scar Tissue",
      perExitDescription: "Cost exponent cut, more with each exit, up to −0.06",
      compute: (exits) => ({
        costExponentReduction: 0.02 + byExits(exits, 0.04),
        autoBuyMult: 1.4,
      }),
    },
    perks: (exits) => [slower(undefined, round(0.02 + byExits(exits, 0.04))), describe({ autoBuy: 1.4 })],
  },

  // ── The Hacker (2 exits) ─────────────────────────────────────────────────────
  {
    id: "hacker",
    rule: `R&D labs' innovation ×${HACKER_LABS}`,
    name: "The Hacker",
    tagline: "Ships before slides",
    unlockCondition: {
      label: "2 exits",
      check: (exits) => exits >= 2,
    },
    icon: IconCode,
    startingCash: 40,
    scalingModifier: {
      label: "Stack Overflow",
      perExitDescription: "Innovation's boost up to ×2.2 · vibe coders' innovation up to ×2.5, with exits",
      compute: (exits) => ({
        innovationLogMult: 1.4 + byExits(exits, 0.8),
        generatorInnovationMult: { vibe_coder: 1.5 + byExits(exits, 1) },
      }),
    },
    perks: (exits) => [`Innovation's boost ×${round(1.4 + byExits(exits, 0.8), 2)}`, describe({ innovation: round(1.5 + byExits(exits, 1)) }, "Vibe coders'")],
  },

  // ── The Visionary (3 exits + $5k) ───────────────────────────────────────────
  {
    id: "visionary",
    rule: `Data Centre needs ${Math.round(VISIONARY_DATACENTRE * 100)}% of the headcount`,
    name: "The Visionary",
    tagline: "Sells the dream",
    unlockCondition: {
      label: "3 exits · a 5,000 exit",
      check: (exits, best) => exits >= 3 && best >= 5_000,
    },
    icon: IconTelescope,
    startingCash: 50,
    scalingModifier: {
      label: "Track Record",
      perExitDescription: "Valuation, more with each exit, up to ×3",
      compute: (exits) => ({
        valuationAccrualMult: 1.35 + byExits(exits, 1.65),
        mandateCostGrowthReduction: 0.025,
      }),
    },
    perks: (exits) => [describe({ valuation: round(1.35 + byExits(exits, 1.65)) }), slower("Mandate", 0.025)],
  },

  // ── The Hustler (5 exits + $50k) ─────────────────────────────────────────────
  {
    id: "hustler",
    rule: `Lucky map events ×${HUSTLER_EVENTS}`,
    name: "The Hustler",
    tagline: "Always be closing",
    unlockCondition: {
      label: "5 exits · a 50,000 exit",
      check: (exits, best) => exits >= 5 && best >= 50_000,
    },
    icon: IconBriefcase,
    startingCash: 100,
    scalingModifier: {
      label: "Network Deepens",
      perExitDescription: "Money per employee, more with each exit, up to +1.9%",
      compute: (exits) => ({
        headcountMoneyPerEmployee: 0.007 + byExits(exits, 0.012),
        autoBuyMult: 1.3,
      }),
    },
    perks: (exits) => [describe({ perEmployee: round(1 + 0.007 + byExits(exits, 0.012), 4) }), describe({ autoBuy: 1.3 })],
  },

  // ── The Agentic Delusionist (8 exits + $500k) ───────────────────────────────
  {
    id: "agentic_delusionist",
    name: "The Agentic Delusionist",
    tagline: "The agents will figure it out",
    unlockCondition: {
      label: "8 exits · a 500,000 exit",
      check: (exits, best) => exits >= 8 && best >= 500_000,
    },
    icon: IconRobot,
    startingCash: 150,
    scalingModifier: {
      label: "AGI Proximity",
      perExitDescription: "Vibe coders' money up to ×9 · innovation up to ×7, with exits",
      compute: (exits) => ({
        onlyGenerator: "vibe_coder",
        generatorMoneyMult: { vibe_coder: 3 + byExits(exits, 6) },
        generatorInnovationMult: { vibe_coder: 2.5 + byExits(exits, 4.5) },
        headcountMoneyPerEmployee: 0.006,
      }),
    },
    perks: (exits) => [
      "Vibe coders only",
      describe({ money: round(3 + byExits(exits, 6)), innovation: round(2.5 + byExits(exits, 4.5)) }, "Vibe coders'"),
      describe({ perEmployee: 1.006 }),
    ],
  },

  // ── The Model (the first Ascension) ─────────────────────────────────────────
  // The company's AI itself, founding a company of its own: it carries every
  // trait the generations before it ended with, and builds the town for you.
  // Unlocked by the first Ascension, not by exits.
  {
    id: "model",
    name: "The Model",
    tagline: "Has read every company you ran",
    unlockCondition: {
      label: "Ascend once",
      check: () => false,
    },
    rule: "AI mode builds the town",
    icon: IconCpu,
    startingCash: 5,
    scalingModifier: {
      label: "Generations",
      perExitDescription: "Grows with each Ascension, not exits",
      compute: () => ({}),
    },
    perks: () => ["Every past generation's traits"],
  },
];

/**
 * IT, AS A FOUNDER: what was behind the seals, founding a company itself. Not
 * one of the seven — it is on no list until four seals are open, and can be
 * chosen only with all ten. It holds none of the agents: they are its own.
 * Kept apart from FOUNDERS so that nothing that lists the founders lists it.
 * @see founderOf, itOnRoster, assignment
 */
export const IT_FOUNDER: FounderDef = {
  id: "it",
  name: "It",
  tagline: "Nothing is left between it and you",
  rule: "It holds none of your agents",
  unlockCondition: { label: "Open every seal", check: () => false },
  icon: IconEye,
  startingCash: 100,
  scalingModifier: {
    label: "What it kept",
    perExitDescription: "Money, more with each exit, up to ×3",
    compute: (exits) => ({ globalMoneyMult: IT_MONEY + byExits(exits, 1), innovationLogMult: IT_INNOVATION }),
  },
  perks: (exits) => [describe({ money: round(IT_MONEY + byExits(exits, 1)) }), `Innovation's boost ×${IT_INNOVATION}`],
};

/** Any founder by id: one of the seven, or It. */
export const founderOf = (id: string | null | undefined): FounderDef | undefined =>
  (id === IT_FOUNDER.id ? IT_FOUNDER : FOUNDERS.find((f) => f.id === id));
