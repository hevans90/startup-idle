/**
 * BETWEEN COMPANIES: what lasts past a sale or an Ascension — the skill
 * tree, the founders and their lineage, the Machine and its modules, the
 * imprints, the vape shop — and the leaders found on LinkedOut. Read from
 * the game's own catalogues and the stores, never copied.
 * @see game/skill-tree, game/founders.catalog, game/machine, game/modules,
 * game/imprints, game/achievements.*, game/leaders, game/linkedout
 */
import { RESPECS_PER_EXIT, usePrestigeStore } from "../../state/prestige.store";
import {
  ACQUIHIRE_FREE_LEVELS, AGI_INTERN_OUTPUT_MULT, COST_BASE, COST_GROWTH, ENSHITTIFY_SATISFACTION_MULT, HANDBOOK_POINTS,
  SKILL_TREE, STAT_META, aggregateGrants, grantRow, nodeById, nodeCost, pathEquityCost,
  type BonusStat, type SkillNode, type SkillNodeKind,
} from "../../game/skill-tree";
import { EXIT_HALF, FOUNDERS, BOOTSTRAP_BUILD, HACKER_LABS, HUSTLER_EVENTS, VISIONARY_DATACENTRE, byExits, type FounderDef } from "../../game/founders.catalog";
import { MIRROR_EXITS, useFounderStore } from "../../state/founder.store";
import { useExitsStore } from "../../state/exits.store";
import { useGenerationStore } from "../../state/generation.store";
import { useQuestStore } from "../../state/quest.store";
import { FUSIONS, fusedInto, imprintsOf } from "../../game/fusion";
import { TRAITS, trait as traitOf, type TraitId } from "../../game/traits";
import { IMPRINT, MARK_NAMES, imprintRows, marksOf, type MarkKind } from "../../game/imprints";
import {
  HEAD_STARTS, KEYSTONES, KEYSTONE_COST, KEYSTONE_RING, MACHINE_RINGS, NOTABLES, NOTABLE_COST, NOTABLE_STEP, RING_COST,
  HEAD_RING, machineGraph, revealedRing,
} from "../../game/machine";
import {
  BLUEPRINT_CACHE, DRONE_SWARM, MEMO_FILTER, MODULES, PRE_TRAINED, QUIET_MODEL, SEED_ROUND, moduleLevel, type ModuleId,
} from "../../game/modules";
import { CONTAIN_WEIGHTS, RELEASE_WEIGHTS, endingOf } from "../../game/quests/endings";
import { book as bookOf } from "../../game/quests/books";
import { WEIGHTS_A_RUN, WEIGHTS_SHRINK, ascensionWeights, weightsNow } from "../../game/ascension";
import { ACHIEVEMENT_CATALOG } from "../../game/achievements.catalog";
import { JUICE_BRANCHES, JUICE_SHOP_UPGRADES, JUICE_TREE, isFull, type JuiceBranch } from "../../game/achievements.juice-shop";
import { useVapeAchievementsStore } from "../../state/vape-achievements.store";
import {
  LEADER_PERKS, MAX_LEADER_RANK, PERSONALITIES, RANK_OUTPUT, REST_SHARE, XP_AT, XP_PAST,
  type LeaderPerkId, type PersonalityId,
} from "../../game/leaders";
import { AT_HOME, AT_WORK } from "../../world/agents/leaders";
import { useTeamLeadersEmployeesStore } from "../../state/team-leaders.store";
import {
  APPLICANTS_AT, ARRIVES_EVERY, CHECK_COST, POST_OPEN, RED_FLAGS, REHIRE_COST, REPUTATION_MEMORY, WAITS,
  badChance, hireCost, postCost, reputation, rollFlag, startRank,
} from "../../game/linkedout";
import { useLinkedOutStore } from "../../state/linkedout.store";
import type { GeneratorId } from "../../state/generators.store";
import type { Block, Page } from "../model";
import { and, cap, money, pct, round, safe, secs, times } from "../fmt";
import { kindLink } from "./people";

// ─── The skill tree ──────────────────────────────────────────────────────────

const NODES = nodeById(SKILL_TREE);
const KIND_WORDS: Record<SkillNodeKind, string> = {
  root: "Incorporation: everyone's first node, a little of everything.",
  travel: "Junctions and paths: small bonuses on the way.",
  minor: "A cluster's small bonus.",
  notable: "Big bonuses at a cluster's end, some with a rule of their own.",
  keystone: "A huge bonus at a real cost, or a rule that changes the game.",
};
/** A cluster's name: what its minors are called. */
const clusterName = (c: string) => SKILL_TREE.nodes.find((n) => n.cluster === c && n.kind === "minor")?.title ?? cap(c);
const CLUSTER_IDS = [...new Set(SKILL_TREE.nodes.map((n) => n.cluster))].filter((c) => c !== "core" && c !== "path");
const ofKind = (k: SkillNodeKind, c?: string) => SKILL_TREE.nodes.filter((n) => n.kind === k && (c === undefined || n.cluster === c));
const effectOf = (n: SkillNode) => n.effect ?? "";
const allocated = () => safe(() => usePrestigeStore.getState().allocated, [] as string[]);
const owned = (id: string) => allocated().includes(id);

// ─── Founders ────────────────────────────────────────────────────────────────

const RULE_DETAIL: Record<string, string> = {
  bootstrapper: `Everything the Bootstrapper builds, [[landmarks|projects]] included, costs **${pct(BOOTSTRAP_BUILD)}** of the price.`,
  hacker: `The Hacker's [[labs|R&D labs]] count **${times(HACKER_LABS)}** for innovation.`,
  visionary: `The Visionary's [[project-datacentre|Data Centre]] needs only **${pct(VISIONARY_DATACENTRE)}** of its headcounts.`,
  hustler: `The Hustler draws lucky [[events]] **${times(HUSTLER_EVENTS)}** as often.`,
  model: "The Model founds with [[ai-mode|AI mode]] building the town for you.",
};
const EXIT_SAMPLES = [0, 1, 2, 3, 5, 10, 25];
const founderExits = (id: string) => safe(() => useExitsStore.getState().getExitsForFounder(id).count, 0);
const exitsHeld = () => safe(() => usePrestigeStore.getState().exits, 0);
const unlocked = (f: FounderDef) => safe(() => !f.unlockCondition || f.unlockCondition.check(exitsHeld(), useExitsStore.getState().bestExitValuation)
  || fusedInto(f.id).length > 0 || (f.id === "model" && useGenerationStore.getState().generation > 1), false);
const traitName = (t: TraitId) => safe(() => traitOf(t).name, t);

function founderPage(f: FounderDef): Page {
  return {
    id: `founder-${f.id}`, title: f.name, section: "meta",
    summary: `${f.tagline}. ${f.scalingModifier.label}: ${f.scalingModifier.perExitDescription}.`,
    aliases: [f.name.replace(/^The /, ""), f.scalingModifier.label, "founder"],
    see: ["founders", "selling", "lineage", "imprints"],
    body: () => {
      const exits = founderExits(f.id);
      const fused = safe(() => fusedInto(f.id), [] as TraitId[]);
      const marks = safe(() => imprintRows(imprintsOf(f.id)), [] as string[]);
      return [
        { p: `**${f.tagline}.** ${f.unlockCondition ? `Unlocked by ${f.unlockCondition.label}.` : "Always available."}` },
        { stats: [
          ["Starts with", `**${money(f.startingCash)}**`],
          ["Unlock", f.unlockCondition?.label ?? "always"],
          ["Grows by", `**${f.scalingModifier.label}**: ${f.scalingModifier.perExitDescription}`],
          ...(f.rule ? [["Rule", `**${f.rule}**`] as const] : []),
          ["Status", unlocked(f) ? "**Unlocked**" : "Locked"],
        ] },
        ...(f.rule ? [{ h: "Rule" } as Block, { p: RULE_DETAIL[f.id] ?? f.rule }] : []),
        { h: "Perks by exits" },
        { p: f.id === "model"
          ? "The Model's bonus doesn't grow with exits: it carries every trait the past generations ended with. See [[lineage]]."
          : `Each exit adds less than the last; half the maximum comes at **${EXIT_HALF}** exits.` },
        { table: { head: ["Exits", "Perks"], rows: (f.id === "model" ? [0] : EXIT_SAMPLES).map((n) => [`${n}${n === exits ? " (you)" : ""}`, and(f.perks(n))]) } },
        { h: "Yours" },
        { stats: [
          ["Exits", `**${exits}**`],
          ["Perks now", and(f.perks(exits)) || "none"],
          ["Fused traits", fused.length ? and(fused.map(traitName)) : "none"],
          ["Imprints", marks.length ? and(marks) : "none"],
        ] },
      ];
    },
  };
}

// ─── Modules ─────────────────────────────────────────────────────────────────

const MODULE_NUMBERS: Partial<Record<ModuleId, readonly number[]>> = {
  "quiet-model": QUIET_MODEL, "blueprint-cache": BLUEPRINT_CACHE, "pre-trained": PRE_TRAINED,
  "seed-round": SEED_ROUND, "drone-swarm": DRONE_SWARM, "memo-filter": MEMO_FILTER,
};
const MODULE_WHERE: Record<ModuleId, string> = {
  "quiet-model": "the [[ai-meter|AI meter]]'s rise",
  "rack-density": "agents a [[racks|rack]] runs",
  "blueprint-cache": "the [[project-datacentre|Data Centre]]'s headcounts",
  "pre-trained": "[[training]] run length",
  "seed-round": "every company's starting money",
  "drone-swarm": "the AI's drone speed",
  "memo-filter": "the AI's [[memos]]",
};
const levelOf = (id: ModuleId) => safe(() => moduleLevel(id), 0);

// ─── Leaders and LinkedOut ───────────────────────────────────────────────────

const perkName = (p: LeaderPerkId) => LEADER_PERKS[p].name;
const KINDS: GeneratorId[] = ["intern", "vibe_coder", "10x_dev"];
/** A chance, from the game's own roll, measured over the whole range of the die. */
const chance = (hit: (x: number) => boolean) => {
  let n = 0;
  const N = 1000;
  for (let i = 0; i < N; i++) if (hit((i + 0.5) / N)) n++;
  return n / N;
};
const STARS = [1, 2, 3, 4, 5];

export const META_PAGES: Page[] = [
  {
    id: "skill-tree", title: "The skill tree", section: "meta",
    summary: "Where Equity goes: passive bonuses, notables and game-changing keystones, kept for good.",
    aliases: ["acquisition tree", "passive tree", "nodes", "keystone", "notable", "respec", "prestige tree"],
    hints: ["skill-tree"],
    see: ["equity", "selling", "machine", "founders"],
    body: () => {
      const kinds: SkillNodeKind[] = ["root", "travel", "minor", "notable", "keystone"];
      const mine = allocated();
      const totals = aggregateGrants(mine.flatMap((id) => NODES.get(id)?.grants ?? []));
      const byStat = (s: BonusStat) => SKILL_TREE.nodes.filter((n) => n.grants?.some((g) => g.stat === s)).length;
      return [
        { p: `Spend [[equity|Equity]] here from the Acquisition tab or founder screen: **${SKILL_TREE.nodes.length}** nodes in **${CLUSTER_IDS.length}** clusters round a shared root. Buy any node next to one you own, or click a far one to buy the cheapest route. It's never reset.` },
        { h: "Kinds of node" },
        { table: { head: ["Kind", "Count", "What"], rows: kinds.map((k) => [`**${cap(k)}**`, String(ofKind(k).length), KIND_WORDS[k]]) } },
        { h: "What nodes cost" },
        { p: `Every node costs more than the last, whichever it is: round(${round(COST_BASE)} × ${round(COST_GROWTH)}ⁿ) + n, with *n* owned. Ten from none cost **${pathEquityCost(0, 10)}**; the next ten **${pathEquityCost(10, 10)}**.` },
        { table: { head: ["Owned", "Next costs"], rows: [0, 4, 9, 19, 29, 49, 74, 99, 149].map((n) => [String(n), `**${nodeCost(n)}**`]) } },
        { h: "Respecs" },
        { p: `Each Exit buys **${RESPECS_PER_EXIT}** respec points. Each refunds a node in full, if nothing else hangs off it. If an update reshapes the tree, everything is refunded.` },
        { h: "What nodes move" },
        { p: "Percentages on a stat add up, multipliers multiply, and then the two multiply. Hire cost never falls below a twentieth." },
        { table: { head: ["Stat", "Better", "Nodes"], rows: (Object.keys(STAT_META) as BonusStat[]).map((s) => [STAT_META[s].label, STAT_META[s].good === "up" ? "higher" : "lower", String(byStat(s))]) } },
        { h: "The clusters" },
        { table: { head: ["Cluster", "Nodes", "Minor", "Notables", "Keystone"], rows: CLUSTER_IDS.map((c) => [
          `**${clusterName(c)}**`, String(SKILL_TREE.nodes.filter((n) => n.cluster === c).length), effectOf(ofKind("minor", c)[0] ?? ({} as SkillNode)),
          and(ofKind("notable", c).map((n) => n.title)), ofKind("keystone", c).map((n) => n.title).join("") || "—",
        ]) } },
        { h: "Notables" },
        { table: { head: ["Notable", "Cluster", "Does"], rows: ofKind("notable").map((n) => [`**${n.title}**${owned(n.id) ? " ✓" : ""}`, n.cluster === "core" ? "Core" : clusterName(n.cluster), effectOf(n)]) } },
        { h: "Keystones" },
        { p: `Keystones hang alone at the end of long links. Bootstrapped turns off [[managers]] and the culture deck; Crunch Mode turns off [[morale]]; Enshittify counts good morale at ${times(ENSHITTIFY_SATISFACTION_MULT)}; AGI-Pilled leaves interns at ${times(AGI_INTERN_OUTPUT_MULT)} output; Permanent Acqui-hire gives every company **${ACQUIHIRE_FREE_LEVELS}** interns. Company Handbook, a notable, adds **${HANDBOOK_POINTS}** [[culture]] points.` },
        { table: { head: ["Keystone", "Cluster", "Does"], rows: ofKind("keystone").map((n) => [`**${n.title}**${owned(n.id) ? " ✓" : ""}`, clusterName(n.cluster), effectOf(n)]) } },
        { p: `The root, **${NODES.get("core")?.title ?? "Incorporation"}**: ${effectOf(NODES.get("core") ?? ({} as SkillNode))}. Below the tree sits [[machine|the Machine]], bought with Weights.` },
        ...(mine.length ? [{ h: "Yours now" } as Block, { stats: [
          ["Nodes", `**${mine.length}**`],
          ["Next node", `**${nodeCost(mine.length)}** Equity`],
          ["Respecs", `**${safe(() => usePrestigeStore.getState().respecPoints, 0)}**`],
          ...totals.map((t) => [STAT_META[t.stat].label, grantRow({ stat: t.stat, kind: "mult", value: (1 + t.pct / 100) * t.mult }).label] as const),
        ] as const } as Block] : []),
      ];
    },
  },
  {
    id: "founders", title: "Founders", section: "meta",
    summary: "Who starts the company: each with a bonus that grows with exits, some with a rule.",
    aliases: ["founder", "character", "class", "founder select"],
    see: [...FOUNDERS.map((f) => `founder-${f.id}`), "lineage", "selling"],
    body: () => [
      { p: `Each company has one of **${FOUNDERS.length}** founders, chosen at [[founding]], with starting cash, a bonus that grows with their sales, and sometimes a **rule**.` },
      { table: { head: ["Founder", "Unlock", "Starts with", "Grows by", "Rule"], rows: FOUNDERS.map((f) => [
        `[[founder-${f.id}|${f.name}]]${unlocked(f) ? "" : " (locked)"}`, f.unlockCondition?.label ?? "always", money(f.startingCash), f.scalingModifier.label, f.rule ?? "—",
      ]) } },
      { h: "Unlocking" },
      { p: "Founders unlock with enough Exits held (spent ones don't count), some also needing one big sale. A fused AI trait makes a founder playable; the Model unlocks at your first [[ascension|Ascension]]." },
      { h: "How exits grow a founder" },
      { p: `A founder's bonus grows with **their** sales: max × exits ÷ (exits + ${EXIT_HALF}). A fused [[lineage|Mirror trait]] adds **${MIRROR_EXITS}** exit.` },
      { table: { head: ["Exits", "Share of max"], rows: [1, 2, 3, 5, 10, 25, 100].map((n) => [String(n), pct(byExits(n, 1))]) } },
      { p: "The big lasting bonuses are [[imprints]] and fused [[lineage|traits]], bound at each Ascension." },
      { stats: [
        ["Exits held", `**${exitsHeld()}**`],
        ["Best exit", `**${round(safe(() => useExitsStore.getState().bestExitValuation, 0))}** valuation`],
        ["Selected", safe(() => FOUNDERS.find((f) => f.id === useFounderStore.getState().selectedFounderId)?.name, undefined) ?? "nobody"],
      ] },
    ],
  },
  ...FOUNDERS.map(founderPage),
  {
    id: "generations", title: "Generations", section: "meta",
    summary: "From one Ascension to the next: the companies sold, the AI's upbringing, and Weights.",
    aliases: ["generation", "weights", "book", "recap", "ascension recap"],
    hints: ["recap"],
    see: ["ascension", "lineage", "machine", "imprints", "books"],
    body: () => {
      const g = safe(() => useGenerationStore.getState(), null);
      return [
        { p: "A **generation** runs from one [[ascension|Ascension]] to the next and is one [[books|book]] of the story. The game logs how the AI was raised ([[training]], agents, founders, shutdowns, refusals) and draws its **trait** from that." },
        { h: "Weights" },
        { p: `An Ascension banks **Weights** for [[machine|the Machine]]: round(${round(WEIGHTS_SHRINK)} × (${round(WEIGHTS_A_RUN)} × training runs + 3 × √Equity sold this generation + most agents at once ÷ 2)), at least 1. A Release banks **${times(RELEASE_WEIGHTS)}**, the one after a Contain **${times(CONTAIN_WEIGHTS)}**; culture cards and the story change it too.` },
        { h: "What an Ascension keeps" },
        { list: [
          "Kept: Equity, the [[skill-tree]], the Machine and Weights, the [[vape-shop|vape shop]], founders' exits, mandate levels and every past generation.",
          "Bound: the AI's trait to your founder, and the book's [[imprints]] to the founders who made each choice. See [[lineage]].",
          "Banked: the Equity a sale would pay, without counting as a sale.",
          "Begun: the next generation and book; the Machine reveals another ring.",
        ] },
        ...(g ? [{ h: "This generation" } as Block, { stats: [
          ["Generation", `**${g.generation}**`],
          ["Book", safe(() => `**${bookOf(g.book).id}**: ${bookOf(g.book).title}`, String(g.book))],
          ["Companies sold", `**${g.sales}**`],
          ["Equity sold", `**${round(g.equity)}**`],
          ["Peak agents", `**${g.peakAgents}**`],
          ["Weights", `**${round(g.weights)}**`],
          ["Ascend now for", `**${safe(() => ascensionWeights(), safe(() => weightsNow(), 0))}** Weights`],
        ] as const } as Block] : []),
      ];
    },
  },
  {
    id: "lineage", title: "The lineage", section: "meta",
    summary: "Each generation's AI, its trait, and the founder it fused into.",
    aliases: ["traits", "fusion", "fused", "lineage", "past generations", "mirror"],
    hints: ["lineage"],
    see: ["generations", "imprints", "founders", "traits", "ascension"],
    body: () => {
      const past = safe(() => useGenerationStore.getState().past, []);
      const fused = safe(() => useGenerationStore.getState().fused, {} as Record<string, TraitId[]>);
      const fname = (id: string) => FOUNDERS.find((f) => f.id === id)?.name ?? id;
      return [
        { p: "At each [[ascension|Ascension]] the AI's trait **fuses** into your founder, who can carry several. [[founder-model|The Model]] carries them all. Open it from the founder screen or the recap." },
        { h: "Traits, fused" },
        { table: { head: ["Trait", "Family", "Fused"], rows: TRAITS.map((t) => [`**${t.name}**`, cap(t.family), FUSIONS[t.id]?.text ?? ""]) } },
        { p: `A Merge ending fuses two traits. A Mirror adds ${MIRROR_EXITS} exit to its founder's bonus.` },
        ...(past.length ? [{ h: "Your lineage" } as Block, { table: { head: ["Generation", "Book", "Trait", "Ending", "Founder", "Weights"], rows: past.map((p) => [
          String(p.generation), String(p.book ?? 1), `${traitName(p.trait)}${p.also ? ` + ${traitName(p.also)}` : ""}${p.mutated ? " (mutated)" : ""}`,
          safe(() => endingOf(p.ending)?.name, undefined) ?? "—", fname(p.founder), `+${p.weights}`,
        ]) } } as Block] : [{ note: "No generation has ascended yet.", tone: "tip" } as Block]),
        ...(Object.keys(fused).length ? [{ h: "Fused into your founders" } as Block, { list: Object.entries(fused).map(([id, ts]) => `[[founder-${id}|${fname(id)}]]: ${and(ts.map(traitName))}`) } as Block] : []),
      ];
    },
  },
  {
    id: "imprints", title: "Imprints", section: "meta",
    summary: "Marks the AI's story leaves on the founders who shaped it: big, permanent bonuses.",
    aliases: ["marks", "imprint", "free", "held", "wired", "human", "steady", "lean"],
    see: ["lineage", "founders", "chapters", "requests", "generations"],
    body: () => {
      const pending = safe(() => useQuestStore.getState().marks, {} as Record<string, never>);
      const bound = safe(() => useGenerationStore.getState().imprints, {} as Record<string, never>);
      const fname = (id: string) => FOUNDERS.find((f) => f.id === id)?.name ?? id;
      const rowsOf = (m: Record<string, Parameters<typeof imprintRows>[0]>) => Object.entries(m).map(([id, mk]) => `[[founder-${id}|${fname(id)}]]: ${and(imprintRows(mk)) || "nothing yet"}`);
      const eg = marksOf({ autonomy: 1 });
      return [
        { p: "Each [[chapters|chapter]] or [[requests|request]] choice **marks** the founder you're playing. Marks bind at the [[ascension|Ascension]] and apply to every company that founder starts." },
        { table: { head: ["Mark", "From a choice that", "Each point"], rows: (Object.keys(IMPRINT) as MarkKind[]).map((k) => [
          `**${MARK_NAMES[k]}**`,
          { free: "gives more autonomy", held: "gives less autonomy", wired: "leans machine", human: "leans people", steady: "leans neither way" }[k],
          k === "human" ? `hiring ÷ (1 + ${round(IMPRINT.human)}) a point` : k === "free" ? `each agent +${pct(IMPRINT.free)}` : k === "wired" ? `valuation +${pct(IMPRINT.wired)}` : `income +${pct(IMPRINT[k])}`,
        ]) } },
        { p: `A choice marks as far as it moves the AI: a step towards autonomy is Free +${eg.free}. Points stack without a cap, since an Ascension takes hours.` },
        ...(Object.keys(pending).length ? [{ h: "This generation's marks" } as Block, { list: rowsOf(pending) } as Block] : []),
        ...(Object.keys(bound).length ? [{ h: "Bound to your founders" } as Block, { list: rowsOf(bound) } as Block] : []),
      ];
    },
  },
  {
    id: "machine", title: "The Machine", section: "meta",
    summary: "The skill tree's AI constellation, bought with Weights: modules, notables, keystones and head starts.",
    aliases: ["machine", "weights", "inheritance", "ai tree", "head start", "model shop"],
    hints: ["machine"],
    see: ["modules", "generations", "skill-tree", "ascension", "ai"],
    body: () => {
      const graph = machineGraph();
      const have = safe(() => useGenerationStore.getState().machine, [] as string[]);
      const ring = safe(() => revealedRing(), 0);
      const notablesOwned = NOTABLES.filter((n) => have.includes(`machine_n_${n.id}`)).length;
      return [
        { p: `The Machine sits below the [[skill-tree]], out of Equity's reach. It's bought with **Weights** from [[generations|Ascensions]] and kept until a new game. It has **${graph.nodes.length}** nodes.` },
        { h: "Inheritance, and the fog" },
        { p: `Your first [[ascension|Ascension]] grants its root, **Inheritance**. ${graph.nodes[0].detail ?? graph.nodes[0].effect} Each Ascension reveals a ring: **${MACHINE_RINGS}** of modules, then keystones (ring ${KEYSTONE_RING}), then head starts (ring ${HEAD_RING}). The story can reveal a node early.` },
        { h: "Rings of modules" },
        { p: `Seven spokes run from the root, one a [[modules|module]], a node a level. A node costs ${and(RING_COST.slice(1).map((c, k) => `**${c}** Weights on ring ${k + 1}`))}.` },
        { h: "Notables" },
        { p: `Each changes how something on the map works. They sit between spokes. The first costs **${NOTABLE_COST}** Weights, and each after **${NOTABLE_STEP}** more.` },
        { table: { head: ["Notable", "Ring", "Does"], rows: NOTABLES.map((n) => [`**${n.title}**${have.includes(`machine_n_${n.id}`) ? " ✓" : ""}`, String(n.ring ?? 2), n.detail]) } },
        { h: "Keystones" },
        { p: `Three keystones, each **${KEYSTONE_COST}** Weights at the end of a spoke, decide what the takeover is. Buying one closes the others for good.` },
        { table: { head: ["Keystone", "Does"], rows: KEYSTONES.map((k) => [`**${k.title}**${have.includes(`machine_k_${k.id}`) ? " ✓" : ""}`, k.detail]) } },
        { note: "Air Gap switches off every notable that works on the map; Self-Funding still works.", tone: "warn" },
        { h: "Head starts" },
        { p: "A ready-built, fully staffed district for each new company: roads, full houses, offices, and sometimes a café, gym or park." },
        { table: { head: ["Head start", "Weights", "Gives"], rows: HEAD_STARTS.map((h) => [`**${h.title}**${have.includes(`machine_h_${h.id}`) ? " ✓" : ""}`, String(h.cost), h.effect]) } },
        { h: "Yours" },
        { stats: [
          ["Weights", `**${round(safe(() => useGenerationStore.getState().weights, 0))}**`],
          ["Rings revealed", `**${Math.max(0, ring)}**`],
          ["Nodes bought", `**${have.length}**`],
          ["Next notable", `**${NOTABLE_COST + NOTABLE_STEP * notablesOwned}** Weights`],
        ] },
      ];
    },
  },
  {
    id: "modules", title: "Modules", section: "meta",
    summary: "The Machine's minors: seven spokes of three levels, bought with Weights.",
    aliases: ["module", "quiet model", "rack density", "seed round", "pre-trained"],
    see: [...MODULES.map((m) => `module-${m.id}`), "machine"],
    body: () => [
      { p: `Each module is a spoke of [[machine|the Machine]], a node a level; its level is how many you own. Costs: ${and(RING_COST.slice(1).map((c, k) => `level ${k + 1} **${c}** Weights`))}.` },
      { table: { head: ["Module", "Level 1", "Level 2", "Level 3", "Yours"], rows: MODULES.map((m) => [
        `[[module-${m.id}|${m.name}]]`, ...m.levels, String(levelOf(m.id)),
      ]) } },
      { note: "Modules used to be slotted from the Model's shop; saves that did so got their Weights back.", tone: "tip" },
    ],
  },
  ...MODULES.map((m): Page => ({
    id: `module-${m.id}`, title: m.name, section: "meta",
    summary: `A Machine module: ${m.levels[0].charAt(0).toLowerCase()}${m.levels[0].slice(1)}, and more at each level.`,
    aliases: [m.id.replace("-", " "), "module"],
    see: ["modules", "machine"],
    body: () => {
      const nums = MODULE_NUMBERS[m.id];
      const lv = levelOf(m.id);
      return [
        { p: `Works on ${MODULE_WHERE[m.id]}. Buy its levels in order along its spoke of [[machine|the Machine]].` },
        { table: { head: ["Level", "Does", "Weights", ...(nums ? ["Value"] : [])], rows: m.levels.map((l, k) => [
          `${k + 1}${lv > k ? " ✓" : ""}`, l, String(RING_COST[k + 1]), ...(nums ? [m.id === "seed-round" ? money(nums[k + 1]) : times(nums[k + 1])] : []),
        ]) } },
        { stats: [["Your level", `**${lv}** of ${MACHINE_RINGS}`]] },
      ];
    },
  })),
  {
    id: "vape-shop", title: "The vape shop", section: "meta",
    summary: "Achievements pay vape juice; pour it into the still for permanent bonuses.",
    aliases: ["vape", "juice", "vape juice", "achievements tab"],
    hints: ["tab-achievements"],
    see: ["achievements", "juice-shop", "equity"],
    body: () => {
      const v = safe(() => useVapeAchievementsStore.getState(), null);
      return [
        { p: `The Achievements tab. Each of the ${ACHIEVEMENT_CATALOG.length} [[achievements]] pays **vape juice** once; pour it into the [[juice-shop|juice shop]]'s still for permanent bonuses. Nothing here resets.` },
        ...(v ? [{ stats: [
          ["In the flask", `**${round(v.vapeJuice.toNumber())}**`],
          ["Earned", `**${round(v.lifetimeJuiceFromAchievements.toNumber())}**`],
          ["Achievements", `**${v.unlockedAchievementIds.length}** of ${ACHIEVEMENT_CATALOG.length}`],
          ["Upgrades full", `**${v.purchasedJuiceUpgradeIds.length}** of ${JUICE_SHOP_UPGRADES.length}`],
        ] as const } as Block] : []),
      ];
    },
  },
  {
    id: "achievements", title: "Achievements", section: "meta",
    summary: "Milestones that pay vape juice, once each, for good.",
    aliases: ["achievement", "trophy", "milestone"],
    hints: ["achievements"],
    see: ["vape-shop", "juice-shop"],
    body: () => {
      const got = safe(() => useVapeAchievementsStore.getState().unlockedAchievementIds, [] as string[]);
      const hidden = ACHIEVEMENT_CATALOG.filter((a) => a.isHidden).length;
      return [
        { p: `There are **${ACHIEVEMENT_CATALOG.length}** achievements, **${hidden}** hidden until earned. Each pays its juice once: see [[vape-shop]].` },
        { table: { head: ["Achievement", "Description"], rows: ACHIEVEMENT_CATALOG.map((a) => {
          const has = got.includes(a.id);
          return a.isHidden && !has ? ["**???**", "Hidden until earned"] : [`**${a.name}**${has ? " ✓" : ""}`, a.description];
        }) } },
      ];
    },
  },
  {
    id: "juice-shop", title: "The juice shop", section: "meta",
    summary: "The still: five branches of vessels; fill one with juice for a permanent bonus.",
    aliases: ["still", "juice", "vessel", "pour", "drain", "vape upgrades"],
    hints: ["still"],
    see: ["vape-shop", "achievements", "equity"],
    body: () => {
      const fills = safe(() => useVapeAchievementsStore.getState().juiceFills, {} as Record<string, number>);
      const total = JUICE_SHOP_UPGRADES.reduce((n, u) => n + u.cost, 0);
      const paid = ACHIEVEMENT_CATALOG.reduce((n, a) => n + a.juiceReward, 0);
      const branch = (b: JuiceBranch): Block => ({ table: { head: [`${cap(b)} branch`, "Juice", "Gives", "Filled"], rows: JUICE_TREE[b].map((u) => [
        `**${u.name}**${isFull(fills, u) ? " ✓" : ""}`, String(u.cost), u.description, `${round(fills[u.id] ?? 0)}/${u.cost}`,
      ]) } });
      return [
        { p: `The still has **${JUICE_BRANCHES.length}** branches of vessels. Fill a vessel and its bonus works for good. Fill from the top down; drain from the bottom up.` },
        { p: `The vessels hold **${round(total)}** juice; achievements pay **${round(paid)}**, so choose.` },
        ...JUICE_BRANCHES.map(branch),
        { note: "The hires discount never reaches free, however much you pour.", tone: "tip" },
      ];
    },
  },
  {
    id: "leaders", title: "Leaders", section: "people",
    summary: "One leader a kind, placed in a building: full effect on their team, half on the rest.",
    aliases: ["team leader", "leader", "rank", "xp", "personality", "team share"],
    hints: ["leaders"],
    see: ["leader-perks", "linkedout", "morale", "project-agency", "desks"],
    body: () => {
      const team = safe(() => useTeamLeadersEmployeesStore.getState().employees, []);
      return [
        { p: `Once the [[project-agency|Talent Agency]] stands, each kind can have one **leader**, hired on [[linkedout|LinkedOut]]. Once **placed** in a building of their kind, its people are their **team** and feel them in full; the rest of the kind feel **${pct(REST_SHARE)}**.` },
        { h: "Team share" },
        { p: `Effect scales with (team + ${round(REST_SHARE)} × the rest) ÷ the whole kind: 20 of 100 gives ${pct((20 + REST_SHARE * 80) / 100)}. Open Door raises the rest's share; [[card-openplan|Open Plan]] puts everyone on the team. Discounts, auto-buy and company-wide morale apply in full.` },
        { h: "Ranks and XP" },
        { p: `Leaders earn XP from their team's work, faster with more people and better morale. Each rank adds **+${pct(RANK_OUTPUT)}** team output and offers three perks. The top rank is **${MAX_LEADER_RANK}**; [[card-stack|Stack Ranking]] lifts the cap, a rank every **${XP_PAST}** XP.` },
        { table: { head: ["Rank", "XP", "Team output"], rows: XP_AT.map((xp, r) => [String(r), String(xp), `+${pct(RANK_OUTPUT * r)}`]) } },
        { h: "Personalities" },
        { table: { head: ["Personality", "Does", "Perk pool"], rows: (Object.keys(PERSONALITIES) as PersonalityId[]).map((id) => [
          `**${PERSONALITIES[id].name}**`, PERSONALITIES[id].says, and(PERSONALITIES[id].pool.map(perkName)),
        ]) } },
        { h: "On the map" },
        { p: `A leader lives in their kind's best home and spends **${secs(AT_WORK)}** at work, **${secs(AT_HOME)}** at home, in a gold shirt and name tag. Demolish their building and they leave the map until placed again.` },
        { h: "Letting go" },
        { p: "Letting one go leaves a small permanent bonus for their kind but costs reputation. They become a LinkedOut connection, as does every leader at a sale." },
        ...(team.length ? [{ h: "Your leaders" } as Block, { table: { head: ["Leader", "Kind", "Personality", "Rank", "Placed", "Perks"], rows: team.map((l) => [
          `**${l.name}**`, kindLink(l.role), PERSONALITIES[l.personality]?.name ?? l.personality, `${l.rank} (${round(l.xp)} XP)`, l.placedAt === null ? "no" : "yes", and(l.perks.map(perkName)) || "—",
        ]) } } as Block] : []),
      ];
    },
  },
  {
    id: "leader-perks", title: "Leader perks", section: "people",
    summary: "What a leader picks at each rank, from three on offer.",
    aliases: ["perk", "leader perk", "open door", "mentor", "crunch captain"],
    see: ["leaders", "linkedout"],
    body: () => [
      { p: "Each rank offers three untaken perks from the leader's personality pool, until one is picked. Team effects are full for the team and half for the rest of the kind." },
      { table: { head: ["Perk", "Does", "Personalities"], rows: (Object.keys(LEADER_PERKS) as LeaderPerkId[]).map((p) => [
        `**${LEADER_PERKS[p].name}**`, LEADER_PERKS[p].says,
        and((Object.keys(PERSONALITIES) as PersonalityId[]).filter((id) => PERSONALITIES[id].pool.includes(p)).map((id) => PERSONALITIES[id].name)),
      ]) } },
    ],
  },
  {
    id: "linkedout", title: "LinkedOut", section: "people",
    summary: "Where leaders are found: post a job, vet the applicants, and hope.",
    aliases: ["linkedin", "job post", "applicant", "red flag", "background check", "reputation", "stars", "connections"],
    hints: ["linkedout"],
    see: ["leaders", "leader-perks", "morale", "project-contentfarm"],
    body: () => {
      const lo = safe(() => useLinkedOutStore.getState(), null);
      const stars = safe(() => lo?.stars() ?? 3, 3);
      return [
        { p: "[[leaders|Leaders]] come from LinkedOut. Post a job and applicants arrive over a few minutes, each with a personality, a rank and perhaps a hidden **red flag**. Everything costs innovation." },
        { h: "Prices and timers" },
        { stats: [
          ["A post", `**${postCost(0)}** innovation, doubling each post this run (${and([0, 1, 2, 3, 4].map((n) => String(postCost(n))))})`],
          ["Hiring", `${and([0, 1, 2].map((r) => `**${hireCost(r)}** at rank ${r}`))}`],
          ["Background check", `**${CHECK_COST}** innovation`],
          ["Rehire", `**${REHIRE_COST}** innovation, at rank 1`],
          ["Post open", `**${secs(POST_OPEN)}**`],
          ["New applicant", `every **${secs(ARRIVES_EVERY[0])}** to **${secs(ARRIVES_EVERY[1])}**`],
          ["Applicants wait", `**${secs(WAITS)}**`],
        ] },
        { p: "One post a kind at a time. Hiring for a kind that already has a leader replaces them, which counts as letting them go." },
        { h: "Reputation" },
        { p: `**1 to 5 stars**: three at even morale, one more per 10 morale, half off per leader let go this run. Morale is averaged over about **${secs(REPUTATION_MEMORY)}**; a sale takes it halfway back to even, and a running [[project-contentfarm|Content Farm]] adds a star. Morale +20, nobody let go: **${reputation(20, 0)}** stars. Morale 0, two let go: **${reputation(0, 2)}**.` },
        { table: { head: ["Stars", "Applicants", "Bad flag", "Brilliant", "Rank 1+", "Rank 2"], rows: STARS.map((s) => [
          `${s}★`, String(APPLICANTS_AT[s]), pct(badChance(s)),
          pct(chance((x) => rollFlag(s, () => x) === "brilliant")),
          pct(chance((x) => startRank(s, () => x) >= 1)), pct(chance((x) => startRank(s, () => x) >= 2)),
        ]) } },
        { h: "Red flags" },
        { p: "A flag stays hidden until a background check, or until they start." },
        { table: { head: ["Flag", "Does", "Bad?"], rows: Object.values(RED_FLAGS).map((f) => [`**${f.name}**`, f.says, f.bad ? "yes" : "no"]) } },
        { h: "Connections" },
        { p: `Leaders you let go, replace or have at a sale become **connections**. Rehire one later for ${REHIRE_COST} innovation, at rank 1.` },
        ...(lo ? [{ h: "Your LinkedOut" } as Block, { stats: [
          ["Reputation", `**${stars}★**`],
          ["Posts this run", `**${lo.postsThisRun}** (next ${postCost(lo.postsThisRun)})`],
          ["Let go", `**${lo.letGoThisRun}**`],
          ["Open posts", lo.posts.length ? and(lo.posts.map((p) => kindLink(p.role))) : "none"],
          ["Applicants", `**${lo.applicants.length}**`],
          ["Connections", `**${lo.connections.length}**${lo.connections.length ? `: ${and(KINDS.map((k) => `${lo.connections.filter((c) => c.role === k).length} ${kindLink(k, true)}`))}` : ""}`],
        ] as const } as Block] : []),
      ];
    },
  },
];
