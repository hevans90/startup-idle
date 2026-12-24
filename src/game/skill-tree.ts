/**
 * Library-agnostic skill-tree model for the Company Acquisition prestige.
 *
 * The tree is a FIXED, hand-designed *graph* generated procedurally from cluster
 * data (PoE-style). From a central hub, spokes lead to themed clusters. Each
 * cluster is a TRUNK pod that FORKS into several branches (filling a 2D region),
 * and clusters are webbed together by ring-loops at two radii — so it reads as
 * an interconnected web you can path around, not isolated radial arms.
 *
 * Allocation rules are pure functions here; the renderer is a thin view. Node
 * EFFECTS are resolved by `resolvePrestigeModifiers` and applied at the economy
 * chokepoints (a few structural keystone side-effects remain).
 */

import { combineEffects, effectLines, type CardEffects } from "./culture";
import { describe, helps, part, STATS, type Stat } from "./wording";

export type SkillNodeKind = "root" | "travel" | "minor" | "notable" | "keystone";

export type SkillNode = {
  id: string;
  x: number;
  y: number;
  title: string;
  kind: SkillNodeKind;
  /** Cluster id this node belongs to ("core" for the hub). */
  cluster: string;
  /** Optional background icon (texture URL/key) — icon pack lands later. */
  icon?: string;
  /** Its effect line, made from its grants. Searched by the tree's finder. */
  effect?: string;
  /** Structured, aggregatable bonuses this node grants. Resolved into economy
   * modifiers by {@link resolvePrestigeModifiers} and applied at the founder-style
   * chokepoints; the preview panel sums the same data. */
  grants?: BonusGrant[];
  /** What it does to the TOWN — desks, beds, builds, commutes, leaders — as the culture deck's cards do, under them. @see cultureEffects */
  town?: CardEffects;
  /** A keystone's qualitative, structural side-effect (beyond its numeric grants). */
  special?: KeystoneSpecial;
};

/** Non-numeric keystone reshapes — toggled flags applied structurally, not as
 * multipliers (see {@link resolvePrestigeModifiers} + the chokepoints). */
export type KeystoneSpecial =
  | "disableManagers" // Bootstrapped — managers stop contributing/progressing
  | "neutralizeSatisfaction" // Crunch Mode — satisfaction effects fully off
  | "dampSatisfaction" // Enshittify — positive satisfaction bonuses halved
  | "internsCrippled" // AGI-Pilled — interns produce a fraction of normal
  | "freeStartingLevels" // Permanent Acqui-hire — free generator levels on a new run
  // THE TOWN, on notables: what a company's map starts with.
  | "foundingCafe" // Hometown Hero — a new company's map comes with a café
  | "lightCleanup" // Clean Sweep — mopping up sludge takes half the people
  | "foundingRoute" // Conglomerate — every company starts with a regular shipping route
  | "fastRepairs" // Open Core — flood damage is repaired twice as fast
  | "extraTermSheet" // Founder Worship — a fifth term sheet at founding
  | "culturePoints" // Company Handbook — culture points to spend, on top of the managers' tiers
  // THE TRUCKS a building site sends for at a time. @see siteTrucks
  | "doubleLoads" // Refactoring — a second truck to each send, every load at twice the price
  | "extraTruck"; // Monorepo — a truck more to each send

/** Free generator (intern) levels granted at the start of each run while the
 * "Permanent Acqui-hire" keystone is allocated — the upside offsetting its halved Equity. */
export const ACQUIHIRE_FREE_LEVELS = 25;
/** Culture points Company Handbook adds. @see deckTiers */
export const HANDBOOK_POINTS = 5;
/** Interns' output multiplier under "AGI-Pilled". */
export const AGI_INTERN_OUTPUT_MULT = 0.1;
/** How much "Enshittify" scales the POSITIVE side of satisfaction multipliers. */
export const ENSHITTIFY_SATISFACTION_MULT = 0.5;

// ─── Bonus model (resolved via resolvePrestigeModifiers, applied at chokepoints) ─
/** Economy levers a passive can move. `hireCost` is a reduction (lower better). */
export type BonusStat =
  | "money"
  | "innovation"
  | "valuation"
  | "autoBuy"
  | "hireCost"
  | "employeeOutput"
  | "headcount"
  | "managerSpeed"
  | "equity"
  | "singularity"
  | "satisfactionGain";

/** `pct` accumulates additively (percentage points); `mult` multiplies. */
export type BonusGrant = { stat: BonusStat; kind: "pct" | "mult"; value: number };

/** Each lever's stat in the game's glossary. @see game/wording */
const AS: Record<BonusStat, Stat> = {
  money: "money", innovation: "innovation", valuation: "valuation", employeeOutput: "output", headcount: "perEmployee",
  autoBuy: "autoBuy", managerSpeed: "managerSpeed", hireCost: "hires", singularity: "aiMeter", equity: "equity",
  satisfactionGain: "moraleRecovery",
};

/** Display order + label + which direction is beneficial (for colouring). */
export const STAT_META: Record<BonusStat, { label: string; good: "up" | "down" }> = Object.fromEntries(
  (["money", "innovation", "valuation", "employeeOutput", "headcount", "autoBuy", "managerSpeed", "hireCost", "singularity", "equity", "satisfactionGain"] as const)
    .map((k) => [k, { label: STATS[AS[k]].name, good: STATS[AS[k]].good }]),
) as Record<BonusStat, { label: string; good: "up" | "down" }>;

const STAT_ORDER = Object.keys(STAT_META) as BonusStat[];

export type StatTotal = { stat: BonusStat; pct: number; mult: number };

/** Fold a flat list of grants into one total per stat (additive % + product of
 * multipliers), returned in STAT_META display order; stats with no effect drop. */
export function aggregateGrants(grants: BonusGrant[]): StatTotal[] {
  const totals = new Map<BonusStat, StatTotal>();
  for (const g of grants) {
    const t = totals.get(g.stat) ?? { stat: g.stat, pct: 0, mult: 1 };
    if (g.kind === "pct") t.pct += g.value;
    else t.mult *= g.value;
    totals.set(g.stat, t);
  }
  return STAT_ORDER.map((s) => totals.get(s)).filter(
    (t): t is StatTotal => !!t && (t.pct !== 0 || t.mult !== 1),
  );
}

/** A single signed line for the overlays — green when it helps, red when it hurts. */
export type EffectRow = { label: string; tone: "good" | "bad" };

/** Render one grant as a coloured row in the game's words, e.g. "Output +40%"
 * (good) or "Money ×0.5" (bad). Tone follows the stat's beneficial direction. */
export function grantRow(g: BonusGrant): EffectRow {
  const factor = g.kind === "mult" ? g.value : 1 + g.value / 100;
  return { label: part(AS[g.stat], factor), tone: helps(AS[g.stat], factor) ? "good" : "bad" };
}

/** Structural keystone reshapes as signed rows (their non-numeric side). */
const SPECIAL_ROWS: Record<KeystoneSpecial, EffectRow | EffectRow[]> = {
  disableManagers: { label: "No managers: no culture deck", tone: "bad" },
  neutralizeSatisfaction: { label: "Morale does nothing", tone: "bad" },
  dampSatisfaction: { label: "Good morale counts half", tone: "bad" },
  internsCrippled: { label: `Interns ×${AGI_INTERN_OUTPUT_MULT}`, tone: "bad" },
  freeStartingLevels: { label: `Start with ${ACQUIHIRE_FREE_LEVELS} interns`, tone: "good" },
  foundingCafe: { label: "A café in every new town", tone: "good" },
  lightCleanup: { label: "Half the people mop up sludge", tone: "good" },
  foundingRoute: { label: "A shipping route from the start", tone: "good" },
  fastRepairs: { label: "Flood repairs twice as fast", tone: "good" },
  extraTermSheet: { label: "A fifth term sheet at founding", tone: "good" },
  culturePoints: { label: `Culture points +${HANDBOOK_POINTS}`, tone: "good" },
  doubleLoads: [{ label: "Trucks +1", tone: "good" }, { label: "Loads cost ×2", tone: "bad" }],
  extraTruck: { label: "Trucks +1", tone: "good" },
};

/** Full signed breakdown for a node: one row per grant, plus its structural
 * keystone reshape (if any). Drives the tooltip and the bonuses panel. */
export function nodeEffectRows(node: SkillNode): EffectRow[] {
  const rows = [...(node.grants ?? []).map(grantRow), ...(node.town ? townRows([node.town]) : [])];
  if (node.special) rows.push(...specialEffectRows(node.special));
  // Gains before costs, as every effect line. @see game/wording
  return [...rows.filter((r) => r.tone === "good"), ...rows.filter((r) => r.tone === "bad")];
}

/** What town effects come to together, as rows: one a lever, in the cards' words. @see combineEffects */
export const townRows = (list: readonly CardEffects[]): EffectRow[] =>
  list.length ? effectLines(combineEffects(list)).map((l) => ({ label: l.text, tone: l.good ? "good" : "bad" })) : [];

/** The signed rows for a structural keystone reshape (for route summaries). */
export const specialEffectRows = (s: KeystoneSpecial): EffectRow[] => [SPECIAL_ROWS[s]].flat();

/** Sugar for authoring cluster bonus data. */
const pct = (stat: BonusStat, value: number): BonusGrant => ({ stat, kind: "pct", value });
const mult = (stat: BonusStat, value: number): BonusGrant => ({ stat, kind: "mult", value });

const round1 = (n: number) => Number(n.toFixed(1));

/** Travel nodes carry a small but meaningful bonus. A hub junction grants half
 * of its cluster's minor; a generic path connector grants a tiny money bump. */
const halfBonus = (grants: BonusGrant[]): BonusGrant[] =>
  grants.map((g) => (g.kind === "pct" ? { ...g, value: round1(g.value / 2) } : g));
const PATH_TRAVEL_BONUS: BonusGrant[] = [pct("money", 1)];

/** Undirected connection between two node ids. */
export type SkillEdge = [string, string];

export type SkillTree = {
  nodes: SkillNode[];
  edges: SkillEdge[];
  roots: string[];
};

// ─── Escalating cost model (design doc §2) ──────────────────────────────────
export const COST_BASE = 1;
export const COST_GROWTH = 1.03;

/**
 * Equity cost of allocating your next node, given how many you already own.
 *
 * Strictly increasing per node: the linear `+ allocatedCount` term keeps the
 * first node cheap (1 Equity) yet guarantees every node costs more than the
 * last, while the geometric term compounds the deep-tree cost. (A pure geometric
 * at base 1 rounds flat to 1 Equity for the first ~24 nodes — looks unscaled.)
 */
export function nodeCost(allocatedCount: number): number {
  return Math.round(COST_BASE * COST_GROWTH ** allocatedCount) + allocatedCount;
}

// ─── Cluster definitions (design doc §4) ────────────────────────────────────
/** A branch fanning off the trunk: `pods` notables with `minors` each, angled
 * `offset` degrees from the cluster centre. */
type Branch = { offset: number; pods: number; minors: number };

type ClusterShape = {
  /** Minors ringing the trunk pod. */
  trunkMinors: number;
  branches: Branch[];
  /** Travel nodes between consecutive pods. */
  travelPerGap: number;
};

type Notable = { title: string; bonus: BonusGrant[]; town?: CardEffects; special?: KeystoneSpecial };

type ClusterDef = {
  id: string;
  name: string;
  /** Per-minor bonus (each minor node grants this), and what each does to the town. */
  minorBonus: BonusGrant[];
  minorTown?: CardEffects;
  /** What a generic ("… II") notable does to the town, past the signature ones. */
  greaterTown?: CardEffects;
  /** Signature notables — trunk first, then branch pods; extras get generic names. */
  notables: Notable[];
  keystone?: Notable;
  /** Constellations it spreads over (3 unless it has a fourth notable to place). */
  constellations?: number;
  shape: ClusterShape;
};

/**
 * THE CLUSTERS, a theme each: what a few nodes of it do, as much as a culture
 * card does — and the town's own levers as well as the economy's: build speed
 * and prices, desks, beds, leaders, the culture deck's points.
 */
const CLUSTERS: ClusterDef[] = [
  {
    id: "growth",
    name: "Growth Hacking",
    minorBonus: [pct("money", 4), pct("autoBuy", 5)],
    notables: [
      { title: "Blitzscaling", bonus: [pct("headcount", 0.5)] },
      { title: "Network Effects", bonus: [pct("money", 20), pct("innovation", 20)] },
    ],
    shape: { trunkMinors: 4, travelPerGap: 3, branches: [{ offset: -27, pods: 2, minors: 4 }, { offset: 27, pods: 1, minors: 5 }] },
  },
  {
    id: "vc",
    name: "Venture Capital",
    minorBonus: [pct("valuation", 6)],
    notables: [{ title: "Term Sheet", bonus: [pct("money", 15), pct("valuation", 15)] }],
    keystone: { title: "Down Round", bonus: [mult("money", 3), mult("valuation", 0.2)] },
    shape: { trunkMinors: 4, travelPerGap: 3, branches: [{ offset: -27, pods: 2, minors: 5 }, { offset: 27, pods: 1, minors: 4 }] },
  },
  {
    // BUILDING: crews faster.
    id: "movefast",
    name: "Move Fast",
    minorBonus: [pct("innovation", 4)],
    minorTown: { buildSpeed: 1.05 },
    greaterTown: { buildSpeed: 1.2 },
    notables: [{ title: "Ship It", bonus: [pct("innovation", 25)], town: { buildSpeed: 1.5 } }],
    keystone: { title: "Move Fast, Break Things", bonus: [mult("innovation", 2.5), mult("money", 0.5)], town: { buildSpeed: 2 } },
    shape: { trunkMinors: 4, travelPerGap: 2, branches: [{ offset: -27, pods: 2, minors: 4 }, { offset: 27, pods: 1, minors: 4 }] },
  },
  {
    // BUILDING: cheaper, and cheaper hires.
    id: "lean",
    name: "Lean Startup",
    minorBonus: [pct("hireCost", -2)],
    minorTown: { buildPrice: 0.97 },
    greaterTown: { buildPrice: 0.9 },
    notables: [
      { title: "Ramen Profitable", bonus: [pct("hireCost", -15)] },
      { title: "Cheap Real Estate", bonus: [], town: { buildPrice: 0.8 } },
    ],
    keystone: { title: "Bootstrapped", bonus: [mult("money", 4), pct("hireCost", -25)], town: { buildPrice: 0.7 }, special: "disableManagers" },
    shape: { trunkMinors: 4, travelPerGap: 3, branches: [{ offset: -27, pods: 2, minors: 5 }, { offset: 27, pods: 1, minors: 5 }] },
  },
  {
    // DESKS: more of them, and more done without one.
    id: "crunch",
    name: "Crunch Culture",
    minorBonus: [pct("employeeOutput", 3)],
    minorTown: { desks: 1.04 },
    greaterTown: { desks: 1.15 },
    notables: [
      { title: "996", bonus: [pct("employeeOutput", 40)], town: { deskless: 0.7, houseMood: -8 } },
      { title: "Clean Sweep", bonus: [pct("employeeOutput", 10)], special: "lightCleanup" },
    ],
    keystone: { title: "Crunch Mode", bonus: [mult("employeeOutput", 2.5)], town: { houseMood: -15 }, special: "neutralizeSatisfaction" },
    shape: { trunkMinors: 4, travelPerGap: 4, branches: [{ offset: -27, pods: 1, minors: 5 }, { offset: 27, pods: 1, minors: 5 }] },
  },
  {
    id: "aihype",
    name: "AI Hype",
    minorBonus: [pct("innovation", 4), pct("singularity", 3)],
    notables: [{ title: "Prompt Whisperer", bonus: [pct("money", 20), pct("innovation", 25)] }],
    keystone: { title: "AGI-Pilled", bonus: [mult("innovation", 3), mult("singularity", 2)], special: "internsCrippled" },
    shape: { trunkMinors: 4, travelPerGap: 3, branches: [{ offset: -27, pods: 2, minors: 4 }, { offset: 27, pods: 1, minors: 5 }] },
  },
  {
    // THE CULTURE DECK: its cards sooner, points to spend; and beds.
    id: "empire",
    name: "Empire Building",
    minorBonus: [pct("managerSpeed", 6)],
    notables: [
      { title: "Company Handbook", bonus: [pct("managerSpeed", 20)], special: "culturePoints" },
      { title: "Conglomerate", bonus: [pct("money", 8), pct("innovation", 8)], special: "foundingRoute" },
      { title: "Company Town", bonus: [], town: { beds: 1.25 } },
    ],
    shape: { trunkMinors: 4, travelPerGap: 3, branches: [{ offset: -27, pods: 2, minors: 5 }, { offset: 27, pods: 1, minors: 4 }] },
  },
  {
    // LEADERS, the floods mended, and the trucks to a site.
    id: "opensource",
    name: "Open Source",
    minorBonus: [pct("innovation", 4)],
    notables: [
      { title: "Open Core", bonus: [pct("money", 10)], special: "fastRepairs" },
      { title: "Foundation Grant", bonus: [pct("innovation", 25), pct("valuation", 15)] },
      { title: "Maintainers", bonus: [], town: { leaderXp: 1.5 } },
      // Last, so the constellation nearest the keystone.
      { title: "Monorepo", bonus: [], special: "extraTruck" },
    ],
    keystone: { title: "Refactoring", bonus: [], special: "doubleLoads" },
    constellations: 4,
    shape: { trunkMinors: 4, travelPerGap: 3, branches: [{ offset: -27, pods: 1, minors: 6 }, { offset: 27, pods: 1, minors: 5 }] },
  },
  {
    id: "exit",
    name: "Exit Strategy",
    minorBonus: [pct("equity", 3)],
    notables: [{ title: "Serial Founder", bonus: [pct("equity", 25)] }],
    keystone: { title: "Permanent Acqui-hire", bonus: [mult("equity", 0.5)], special: "freeStartingLevels" },
    shape: { trunkMinors: 4, travelPerGap: 4, branches: [{ offset: -27, pods: 2, minors: 4 }, { offset: 27, pods: 1, minors: 4 }] },
  },
  {
    // A STRONGER START: a café, a term sheet, and the walk to work.
    id: "founder",
    name: "Founder Cult",
    minorBonus: [pct("money", 3), pct("innovation", 3)],
    notables: [
      { title: "Founder Worship", bonus: [pct("money", 8), pct("innovation", 8)], special: "extraTermSheet" },
      { title: "Cult of Personality", bonus: [pct("valuation", 30)], town: { freeCommute: 4 } },
      { title: "Hometown Hero", bonus: [pct("money", 8), pct("innovation", 8)], special: "foundingCafe" },
    ],
    shape: { trunkMinors: 4, travelPerGap: 2, branches: [{ offset: -27, pods: 1, minors: 5 }, { offset: 27, pods: 1, minors: 5 }] },
  },
  {
    id: "enshit",
    name: "Enshittification",
    minorBonus: [pct("money", 6), pct("innovation", -2)],
    notables: [{ title: "Monetize Everything", bonus: [pct("money", 50), pct("innovation", -25)] }],
    keystone: { title: "Enshittify", bonus: [mult("money", 3), mult("innovation", 0.2)], special: "dampSatisfaction" },
    shape: { trunkMinors: 4, travelPerGap: 3, branches: [{ offset: -27, pods: 2, minors: 5 }, { offset: 27, pods: 1, minors: 4 }] },
  },
];

const FREE_NOTABLE = {
  title: "Hockey Stick",
  bonus: [pct("money", 20), pct("innovation", 20)],
};

/** Generic ("Greater …") notable past a cluster's signature list: a scaled-up
 * version of that cluster's minor bonus. */
const greaterNotableBonus = (minorBonus: BonusGrant[]): BonusGrant[] =>
  minorBonus.map((g) =>
    g.kind === "pct" ? { ...g, value: g.value * 4 } : g,
  );

// ─── Procedural layout (organic, PoE1-style) ─────────────────────────────────
// NOT a grid: clusters are scattered with seeded jitter and joined by WINDING
// travel paths in a mostly-tree structure (core → inner cluster → satellites),
// so there are no regular polygons / connected rings. Deterministic per `seed`.
const ROMAN = ["I", "II", "III", "IV", "V", "VI"];
const LAYOUT_SEED = 1569; // every notable placed, zero node/edge overlaps — verified by geometry check

type Pt = { x: number; y: number };
const unit = (a: number): Pt => ({ x: Math.cos(a), y: Math.sin(a) });
const addv = (p: Pt, d: Pt, s: number): Pt => ({ x: p.x + d.x * s, y: p.y + d.y * s });
const lerp = (a: Pt, b: Pt, f: number): Pt => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
const polar = (r: number, a: number): Pt => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

/** Deterministic PRNG so the "random" layout is fixed across reloads. */
const mulberry32 = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function buildTree(seed: number): SkillTree {
  const rng = mulberry32(seed);
  const jit = (amp: number) => (rng() * 2 - 1) * amp;
  const nodes: SkillNode[] = [];
  const edges: SkillEdge[] = [];
  // Its effect line, made from what it grants. @see nodeEffectRows
  const add = (n: SkillNode) =>
    nodes.push({ ...n, effect: n.effect ?? describe({}, undefined, nodeEffectRows(n).map((r) => ({ text: r.label, good: r.tone === "good" }))) });
  const link = (a: string, b: string) => edges.push([a, b]);

  const SPACING = 430; // min distance between cluster hubs
  const CORE_MIN = 380; // keep the first ring of clusters off the core
  const BANDS = [450, 780, 1110, 1440, 1770]; // radial bands clusters march out along
  const SP_RIN = 60; // spiral inner radius (first minor off the hub)
  const SP_ROUT = 112; // spiral outer radius (the gated notable at the tail)
  const SP_REACH = SP_ROUT + 38; // furthest a cluster's geometry extends from its hub
  const SP_WIND = 1.7 * Math.PI; // total turn of the spiral
  const HUB_CLEAR = SP_REACH; // links start/end outside a cluster's spiral

  // The root everyone takes first: a unique "founding charter" that puts a small
  // foundation under EVERY lever at once (no other node is an all-rounder).
  add({
    id: "core",
    x: 0,
    y: 0,
    title: "Incorporation",
    kind: "root",
    cluster: "core",
    grants: [
      pct("money", 10),
      pct("innovation", 10),
      pct("valuation", 10),
      pct("employeeOutput", 5),
      pct("hireCost", -5),
      pct("equity", 10),
    ],
  });
  const hp = polar(195, -Math.PI / 2 + Math.PI / CLUSTERS.length);
  add({ id: "hockey_stick", x: hp.x, y: hp.y, title: FREE_NOTABLE.title, kind: "notable", cluster: "core", grants: FREE_NOTABLE.bonus });
  link("core", "hockey_stick");

  // ── Scatter cluster hubs, one theme per angular sector, marching outward.
  // Spacing-rejection keeps hubs apart so no two spirals can overlap; per-hub
  // jitter keeps the field organic rather than a regular ring. Each hub is a bare
  // travel node where inter-cluster links meet; the cluster's minors + notable
  // are emitted later as a spiral once we know which way the parent link arrives.
  type Hub = {
    id: string;
    x: number;
    y: number;
    cluster: string;
    name: string;
    minorBonus: BonusGrant[];
    minorTown?: CardEffects;
    end: Notable;
  };
  type Keystone = Notable & { id: string; x: number; y: number; cluster: string };
  const hubs: Hub[] = [];
  const keystones: Keystone[] = [];
  const farEnough = (x: number, y: number) =>
    Math.hypot(x, y) >= CORE_MIN &&
    hubs.every((h) => Math.hypot(h.x - x, h.y - y) >= SPACING) &&
    keystones.every((kk) => Math.hypot(kk.x - x, kk.y - y) >= SPACING);

  CLUSTERS.forEach((cluster, i) => {
    const sector = (i / CLUSTERS.length) * Math.PI * 2 - Math.PI / 2;
    // Three constellations a cluster: fewer nodes, each worth more.
    const constellationCount = cluster.constellations ?? 3;
    const slots = constellationCount + (cluster.keystone ? 1 : 0);
    let cursor = 0;
    const nextNotable = () => {
      const sig = cluster.notables[cursor];
      const out: Notable = sig ?? {
        title: `${cluster.name} ${ROMAN[cursor] ?? cursor + 1}`,
        bonus: greaterNotableBonus(cluster.minorBonus),
        ...(cluster.greaterTown ? { town: cluster.greaterTown } : {}),
      };
      cursor++;
      return out;
    };

    for (let s = 0; s < slots; s++) {
      const band = BANDS[Math.min(s, BANDS.length - 1)];
      let placed: { x: number; y: number } | null = null;
      // CROWDED, it moves out a ring rather than being left out: every
      // signature notable on the tree.
      for (let tries = 0; tries < 64 && !placed; tries++) {
        const a = sector + jit(0.3);
        const r = band + jit(95) + Math.floor(tries / 16) * 160;
        const p = polar(r, a);
        if (farEnough(p.x, p.y)) placed = p;
      }
      if (!placed) continue; // crowded — skip this slot rather than overlap

      const isKey = !!cluster.keystone && s === slots - 1;
      if (isKey && cluster.keystone) {
        // Keystones are standalone — no spiral, no hub. Placed here for spacing;
        // attached later by a single long link from the nearest pathing node.
        keystones.push({ ...cluster.keystone, id: `${cluster.id}_keystone`, x: placed.x, y: placed.y, cluster: cluster.id });
        continue;
      }
      const id = `${cluster.id}_h${s}`;
      const hubBonus = halfBonus(cluster.minorBonus);
      add({ id, x: placed.x, y: placed.y, title: `${cluster.name} Junction`, kind: "travel", cluster: cluster.id, grants: hubBonus });
      hubs.push({ id, x: placed.x, y: placed.y, cluster: cluster.id, name: cluster.name, minorBonus: cluster.minorBonus, minorTown: cluster.minorTown, end: nextNotable() });
    }
  });

  // ── Connect hubs with a Euclidean minimum spanning tree. An EMST is planar
  // (no two edges cross) and acyclic (no cycles → no polygons) — exactly the
  // organic, branching feel of a real passive tree. Core is the MST root.
  const pts = [{ id: "core", x: 0, y: 0 }, ...hubs];
  const n = pts.length;
  const inTree = new Array(n).fill(false);
  const dist = pts.map((p) => Math.hypot(p.x, p.y));
  const parent = new Array(n).fill(0);
  inTree[0] = true;
  for (let k = 1; k < n; k++) {
    let u = -1;
    let bestD = Infinity;
    for (let v = 0; v < n; v++) {
      if (!inTree[v] && dist[v] < bestD) {
        bestD = dist[v];
        u = v;
      }
    }
    if (u < 0) break;
    inTree[u] = true;
    for (let v = 0; v < n; v++) {
      if (!inTree[v]) {
        const d = Math.hypot(pts[u].x - pts[v].x, pts[u].y - pts[v].y);
        if (d < dist[v]) {
          dist[v] = d;
          parent[v] = u;
        }
      }
    }
  }

  const clearOf = (idx: number) => (idx === 0 ? 30 : HUB_CLEAR);

  // Children of each pts node (the hubs it is the MST parent of).
  const childrenOf: number[][] = pts.map(() => []);
  for (let v = 1; v < n; v++) childrenOf[parent[v]].push(v);

  // ── Realise the spirals. Each cluster winds a chain of minors out from its hub
  // to a gated notable at the tail. Monotonic angle + radius ⇒ the spiral never
  // self-intersects; it's fitted into the LARGEST free angular gap between the
  // hub's incident links (parent + children), so it can't cross any of them.
  hubs.forEach((h, hi) => {
    const u = hi + 1; // pts index
    const incident: number[] = [];
    const par = pts[parent[u]];
    incident.push(Math.atan2(par.y - h.y, par.x - h.x));
    for (const c of childrenOf[u]) incident.push(Math.atan2(pts[c].y - h.y, pts[c].x - h.x));
    incident.sort((a, b) => a - b);
    // widest angular gap between consecutive incident directions. The wrap-around
    // gap runs from the LAST ray forward to the first (through 2π), so it starts
    // at incident[last] — not incident[0] (that bug let the spiral straddle a link).
    let gapStart = incident[incident.length - 1];
    let gapSize = 2 * Math.PI - (incident[incident.length - 1] - incident[0]);
    for (let j = 1; j < incident.length; j++) {
      const g = incident[j] - incident[j - 1];
      if (g > gapSize) {
        gapSize = g;
        gapStart = incident[j - 1];
      }
    }
    // Fit the spiral STRICTLY inside the free wedge: start `margin` past one edge
    // and stop `margin` before the other. Never floor the winding above the gap —
    // an overflowing spiral is exactly what crosses the hub's own incident links.
    const margin = 0.46;
    const a0 = gapStart + margin;
    const wind = Math.min(SP_WIND, Math.max(0, gapSize - 2 * margin));

    // Step minors along the spiral by arc-length so consecutive nodes keep a
    // fixed gap (≈ STEP) regardless of how tightly the spiral is wound — this is
    // what prevents radial bunching when a wedge is narrow.
    const STEP = 78;
    const at = (t: number) => addv(h, unit(a0 + t * wind), SP_RIN + (SP_ROUT - SP_RIN) * t);
    let prev = h.id;
    let last = { x: h.x, y: h.y };
    let k = 0;
    const samples = 200;
    for (let i = 1; i <= samples; i++) {
      const t = (i / samples) * 0.84; // leave the tail end clear for the notable
      const p = at(t);
      if (Math.hypot(p.x - last.x, p.y - last.y) < STEP) continue;
      k++;
      const mid = `${h.id}_m${k}`;
      add({ id: mid, x: p.x, y: p.y, title: h.name, kind: "minor", cluster: h.cluster, grants: h.minorBonus, ...(h.minorTown ? { town: h.minorTown } : {}) });
      link(prev, mid);
      prev = mid;
      last = p;
    }
    const tail = addv(h, unit(a0 + wind), SP_ROUT);
    const endId = `${h.id}_n`;
    add({ id: endId, x: tail.x, y: tail.y, title: h.end.title, kind: "notable", cluster: h.cluster, grants: h.end.bonus, ...(h.end.town ? { town: h.end.town } : {}), ...(h.end.special ? { special: h.end.special } : {}) });
    link(prev, endId);
  });

  // ── Realise the inter-cluster links as straight travel-chains hub→hub, trimmed
  // rim-to-rim so they start/end outside each spiral.
  for (let u = 1; u < n; u++) {
    const a = pts[u];
    const b = pts[parent[u]];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const start = { x: a.x + ux * clearOf(u), y: a.y + uy * clearOf(u) };
    const end = { x: b.x - ux * clearOf(parent[u]), y: b.y - uy * clearOf(parent[u]) };
    const span = Math.hypot(end.x - start.x, end.y - start.y);
    // Fewer stops on a long link: a pathway is a way through, not a reward.
    const travel = Math.max(1, Math.min(3, Math.round(span / 180)));
    let prev = b.id;
    for (let t = travel; t >= 1; t--) {
      const f = t / (travel + 1);
      const p = lerp(start, end, f);
      const id = `link_${u}_${t}`;
      add({ id, x: p.x, y: p.y, title: "Pathway", kind: "travel", cluster: "path", grants: PATH_TRAVEL_BONUS });
      link(prev, id);
      prev = id;
    }
    link(prev, a.id);
  }

  // ── Attach keystones as standalone pendants: a single long link from the
  // nearest PATHING node (a junction/travel node) whose connecting line is clear
  // of every other node and edge. No travel chain — just one reasonably long line.
  const radiusOf = (kind: SkillNodeKind) =>
    kind === "keystone" ? 48 : kind === "notable" ? 24 : kind === "root" ? 20 : 15;
  type Pt = { x: number; y: number };
  const segDist = (p: Pt, a: Pt, b: Pt) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  const ccw = (a: Pt, b: Pt, c: Pt) => (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
  const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) =>
    ccw(c, d, a) > 0 !== ccw(c, d, b) > 0 && ccw(a, b, c) > 0 !== ccw(a, b, d) > 0;
  const byId = () => new Map(nodes.map((nn) => [nn.id, nn]));
  const segClear = (A: Pt, B: Pt, excl: Set<string>) => {
    for (const m of nodes) {
      if (excl.has(m.id)) continue;
      if (segDist(m, A, B) < radiusOf(m.kind) + 6) return false;
    }
    const pm = byId();
    for (const [e1, e2] of edges) {
      if (excl.has(e1) || excl.has(e2)) continue;
      if (crosses(A, B, pm.get(e1)!, pm.get(e2)!)) return false;
    }
    return true;
  };

  for (const ks of keystones) {
    add({ id: ks.id, x: ks.x, y: ks.y, title: ks.title, kind: "keystone", cluster: ks.cluster, grants: ks.bonus, ...(ks.town ? { town: ks.town } : {}), special: ks.special });
    // pathing targets = junction/travel nodes, nearest first
    const targets = nodes
      .filter((m) => m.kind === "travel")
      .map((m) => ({ m, d: Math.hypot(m.x - ks.x, m.y - ks.y) }))
      .sort((p, q) => p.d - q.d);
    let connected = false;
    for (const { m } of targets) {
      const ux = (ks.x - m.x) / (Math.hypot(ks.x - m.x, ks.y - m.y) || 1);
      const uy = (ks.y - m.y) / (Math.hypot(ks.x - m.x, ks.y - m.y) || 1);
      const A = { x: m.x + ux * radiusOf(m.kind), y: m.y + uy * radiusOf(m.kind) };
      const B = { x: ks.x - ux * 48, y: ks.y - uy * 48 };
      if (!segClear(A, B, new Set([m.id, ks.id]))) continue;
      link(m.id, ks.id);
      connected = true;
      break;
    }
    if (!connected) link(targets[0].m.id, ks.id); // fallback (seed search rejects)
  }

  return { nodes, edges, roots: ["core"] };
}


export const SKILL_TREE: SkillTree = buildTree(LAYOUT_SEED);

/**
 * THE TREE'S SHAPE, numbered: a save allocated on another is refunded in full
 * and starts the tree again, its Equity back. @see prestige.store merge
 * 2 — rescaled and re-themed for the map and the culture deck (2026-11-04).
 */
export const TREE_VERSION = 3;

export const nodeById = (tree: SkillTree): Map<string, SkillNode> =>
  new Map(tree.nodes.map((n) => [n.id, n]));

// ─── Resolved prestige modifiers (allocated grants → ready economy factors) ──
/** One ready-to-multiply factor per economy lever. `headcountPerEmployee` is an
 * additive per-employee rate (not a multiplier); `hireCostMult` < 1 = cheaper. */
export type PrestigeModifiers = {
  moneyMult: number;
  innovationMult: number;
  valuationMult: number;
  employeeOutputMult: number;
  headcountPerEmployee: number;
  autoBuyMult: number;
  managerSpeedMult: number;
  hireCostMult: number;
  singularityMult: number;
  equityMult: number;
  /** 996: rate at which satisfaction scores move toward target (1 = normal). */
  satisfactionGainMult: number;
  // ── Structural keystone flags ──
  /** Bootstrapped: managers stop contributing and progressing. */
  disableManagers: boolean;
  /** Crunch Mode: all satisfaction effects are switched off. */
  satisfactionNeutralized: boolean;
  /** Enshittify: scales the POSITIVE side of satisfaction multipliers (1 = none). */
  satisfactionPositiveMult: number;
  /** AGI-Pilled: intern output multiplier (1 normal). */
  internOutputMult: number;
  /** Permanent Acqui-hire: free generator levels granted on each new run. */
  freeStartingLevels: number;
  // ── The town ──
  /** Hometown Hero: a new company's map comes with a café. */
  foundingCafe: boolean;
  /** Clean Sweep: the share of the usual mopping-up crew needed (1 normal). */
  cleanupMult: number;
  /** Conglomerate: regular shipping routes a new company starts with. @see ROUTE_BONUS */
  startingRoutes: number;
  /** Open Core: how fast flood damage is repaired (1 normal). @see stepRepairs */
  repairMult: number;
  /** Founder Worship: term sheets offered at founding. @see termSheetsFor */
  termSheets: number;
  /** Company Handbook: culture points on top of the managers' tiers. @see deckTiers */
  culturePoints: number;
  /** Refactoring and Monorepo: trucks more than one a building site sends for at a time. @see siteTrucks */
  extraTrucks: number;
  /** Refactoring: what a load costs, times its price (1 normal). */
  loadPrice: number;
  /** What the allocated nodes do to the town, each node's: read under the culture deck's cards. @see setTownReader */
  town: CardEffects[];
};

export const NEUTRAL_PRESTIGE_MODIFIERS: PrestigeModifiers = {
  moneyMult: 1,
  innovationMult: 1,
  valuationMult: 1,
  employeeOutputMult: 1,
  headcountPerEmployee: 0,
  autoBuyMult: 1,
  managerSpeedMult: 1,
  hireCostMult: 1,
  singularityMult: 1,
  equityMult: 1,
  satisfactionGainMult: 1,
  disableManagers: false,
  satisfactionNeutralized: false,
  satisfactionPositiveMult: 1,
  internOutputMult: 1,
  freeStartingLevels: 0,
  foundingCafe: false,
  cleanupMult: 1,
  startingRoutes: 0,
  repairMult: 1,
  termSheets: 4,
  culturePoints: 0,
  extraTrucks: 0,
  loadPrice: 1,
  town: [],
};

const NODE_INDEX = nodeById(SKILL_TREE);

/** Fold the allocated nodes' grants into the resolved modifiers above. Each stat
 * collapses to `(1 + pct/100) · ∏mult`; hire-cost is floored so stacked discounts
 * can't go free, and headcount stays an additive per-employee rate. */
export function resolvePrestigeModifiers(
  allocated: Iterable<string>,
): PrestigeModifiers {
  const grants: BonusGrant[] = [];
  const out: PrestigeModifiers = { ...NEUTRAL_PRESTIGE_MODIFIERS, town: [] };
  for (const id of allocated) {
    const node = NODE_INDEX.get(id);
    if (!node) continue;
    if (node.grants) grants.push(...node.grants);
    if (node.town) out.town.push(node.town);
    switch (node.special) {
      case "disableManagers":
        out.disableManagers = true;
        break;
      case "neutralizeSatisfaction":
        out.satisfactionNeutralized = true;
        break;
      case "dampSatisfaction":
        out.satisfactionPositiveMult = ENSHITTIFY_SATISFACTION_MULT;
        break;
      case "internsCrippled":
        out.internOutputMult = AGI_INTERN_OUTPUT_MULT;
        break;
      case "freeStartingLevels":
        out.freeStartingLevels = ACQUIHIRE_FREE_LEVELS;
        break;
      case "foundingCafe":
        out.foundingCafe = true;
        break;
      case "lightCleanup":
        out.cleanupMult = 0.5;
        break;
      case "foundingRoute":
        out.startingRoutes = 1;
        break;
      case "fastRepairs":
        out.repairMult = 2;
        break;
      case "extraTermSheet":
        out.termSheets = 5;
        break;
      case "culturePoints":
        out.culturePoints += HANDBOOK_POINTS;
        break;
      case "doubleLoads":
        out.extraTrucks += 1;
        out.loadPrice *= 2;
        break;
      case "extraTruck":
        out.extraTrucks += 1;
        break;
    }
  }
  for (const t of aggregateGrants(grants)) {
    const factor = (1 + t.pct / 100) * t.mult;
    switch (t.stat) {
      case "money":
        out.moneyMult = factor;
        break;
      case "innovation":
        out.innovationMult = factor;
        break;
      case "valuation":
        out.valuationMult = factor;
        break;
      case "employeeOutput":
        out.employeeOutputMult = factor;
        break;
      case "autoBuy":
        out.autoBuyMult = factor;
        break;
      case "managerSpeed":
        out.managerSpeedMult = factor;
        break;
      case "singularity":
        out.singularityMult = factor;
        break;
      case "equity":
        out.equityMult = factor;
        break;
      case "hireCost":
        out.hireCostMult = Math.max(0.05, factor);
        break;
      case "satisfactionGain":
        out.satisfactionGainMult = Math.max(0, factor);
        break;
      case "headcount":
        out.headcountPerEmployee = t.pct / 100;
        break;
    }
  }
  return out;
}

/** Undirected adjacency: id → set of connected ids. */
export function buildAdjacency(tree: SkillTree): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set());
    adj.get(a)!.add(b);
  };
  for (const [a, b] of tree.edges) {
    link(a, b);
    link(b, a);
  }
  return adj;
}

/**
 * Whether a node CAN be reached (ignoring cost): not already allocated, and
 * either a root or adjacent to an allocated node.
 */
export function isReachable(
  tree: SkillTree,
  allocated: ReadonlySet<string>,
  id: string,
  adjacency: Map<string, Set<string>> = buildAdjacency(tree),
): boolean {
  if (allocated.has(id)) return false;
  if (tree.roots.includes(id)) return true;
  const neighbours = adjacency.get(id);
  if (!neighbours) return false; // unknown / isolated node
  for (const n of neighbours) if (allocated.has(n)) return true;
  return false;
}

/**
 * Whether removing `id` keeps every *other* allocated node still connected to a
 * root (so refunding it doesn't orphan the rest). Roots can't be removed.
 */
export function canRemoveWithoutOrphan(
  tree: SkillTree,
  allocated: ReadonlySet<string>,
  id: string,
  adjacency: Map<string, Set<string>> = buildAdjacency(tree),
): boolean {
  if (!allocated.has(id) || tree.roots.includes(id)) return false;
  const remaining = new Set(allocated);
  remaining.delete(id);
  if (remaining.size === 0) return true;
  const startRoots = tree.roots.filter((r) => remaining.has(r));
  if (startRoots.length === 0) return false;
  const seen = new Set<string>(startRoots);
  const queue = [...startRoots];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const n of adjacency.get(cur) ?? []) {
      if (remaining.has(n) && !seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size === remaining.size;
}

/**
 * Fewest-node path of UNALLOCATED nodes from the allocated frontier to `target`
 * (inclusive of target, in allocate order). If nothing is allocated yet the path
 * starts from the roots (so it includes the root you'd buy first). Empty if the
 * target is already allocated or unreachable.
 */
export function frontierPath(
  tree: SkillTree,
  allocated: ReadonlySet<string>,
  target: string,
  adjacency: Map<string, Set<string>> = buildAdjacency(tree),
): string[] {
  if (allocated.has(target)) return [];
  const sources = allocated.size ? [...allocated] : tree.roots;
  const prev = new Map<string, string | null>();
  const queue: string[] = [];
  for (const s of sources) {
    prev.set(s, null);
    queue.push(s);
  }
  let head = 0;
  let found = false;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === target) {
      found = true;
      break;
    }
    for (const n of adjacency.get(cur) ?? []) {
      if (!prev.has(n)) {
        prev.set(n, cur);
        queue.push(n);
      }
    }
  }
  if (!found) return [];
  const path: string[] = [];
  let cur: string | null = target;
  while (cur != null && !allocated.has(cur)) {
    path.push(cur);
    cur = prev.get(cur) ?? null;
  }
  return path.reverse();
}

/** Total Equity to allocate `pathLen` more nodes, given how many are already
 * allocated (each successive node costs more — see {@link nodeCost}). */
export function pathEquityCost(allocatedCount: number, pathLen: number): number {
  let sum = 0;
  for (let i = 0; i < pathLen; i++) sum += nodeCost(allocatedCount + i);
  return sum;
}

/** How many more nodes `equity` buys, one after another, up to `most` — and what they cost together. */
export function nodesFor(allocatedCount: number, equity: number, most = Infinity): { count: number; cost: number } {
  let count = 0, cost = 0;
  while (count < most) {
    const next = nodeCost(allocatedCount + count);
    if (cost + next > equity) break;
    cost += next;
    count += 1;
  }
  return { count, cost };
}

/**
 * THE NODE UNDER A PRESS at a point on the tree: the nearest whose disc, or
 * `reach` round its middle if that is more, the point is in; none, null. A
 * finger's reach is wider than a small disc drawn far out. @see SkillTreeCanvas
 */
export function nodeAt(tree: SkillTree, x: number, y: number, radius: (n: SkillNode) => number, reach = 0): SkillNode | null {
  let best: SkillNode | null = null, near = Infinity;
  for (const n of tree.nodes) {
    const d = Math.hypot(n.x - x, n.y - y);
    if (d <= Math.max(radius(n), reach) && d < near) { best = n; near = d; }
  }
  return best;
}

/**
 * Every allocated node that must be refunded to remove `id` without orphaning
 * anything: `id` plus all allocated nodes that can only reach a root THROUGH
 * `id` (its dependents). `id` is first; the rest are its leaf-ward subtree.
 * Empty if `id` isn't allocated or is a root (roots are never removable).
 */
export function nodesToRemove(
  tree: SkillTree,
  allocated: ReadonlySet<string>,
  id: string,
  adjacency: Map<string, Set<string>> = buildAdjacency(tree),
): string[] {
  if (!allocated.has(id) || tree.roots.includes(id)) return [];
  const remaining = new Set(allocated);
  remaining.delete(id);
  const startRoots = tree.roots.filter((r) => remaining.has(r));
  const seen = new Set<string>(startRoots);
  const queue = [...startRoots];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const n of adjacency.get(cur) ?? []) {
      if (remaining.has(n) && !seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  const out = [id];
  for (const a of allocated) if (a !== id && !seen.has(a)) out.push(a);
  return out;
}

/** Bounding box of all node positions (for centering the viewport). */
export function treeBounds(tree: SkillTree): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const xs = tree.nodes.map((n) => n.x);
  const ys = tree.nodes.map((n) => n.y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}
