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
  COST_BASE, COST_GROWTH, SKILL_TREE, STAT_META, aggregateGrants, grantRow, nodeById, nodeCost,
  type SkillNode, type SkillNodeKind,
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
import { MODULES, moduleLevel } from "../../game/modules";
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
import { merged, type Block, type Page } from "../model";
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
  bootstrapper: `Everything built, [[landmarks|projects]] included, costs **${pct(BOOTSTRAP_BUILD)}** of the price.`,
  hacker: `[[labs|R&D labs]] count **${times(HACKER_LABS)}** for innovation.`,
  visionary: `The [[project-datacentre|Data Centre]] needs only **${pct(VISIONARY_DATACENTRE)}** of its headcounts.`,
  hustler: `Lucky [[events]] come **${times(HUSTLER_EVENTS)}** as often.`,
  model: "[[ai-mode|AI mode]] builds the town for you.",
};
const EXIT_SAMPLES = [0, 1, 2, 3, 5, 10, 25];
const founderExits = (id: string) => safe(() => useExitsStore.getState().getExitsForFounder(id).count, 0);
const exitsHeld = () => safe(() => usePrestigeStore.getState().exits, 0);
const unlocked = (f: FounderDef) => safe(() => !f.unlockCondition || f.unlockCondition.check(exitsHeld(), useExitsStore.getState().bestExitValuation)
  || fusedInto(f.id).length > 0 || (f.id === "model" && useGenerationStore.getState().generation > 1), false);
const traitName = (t: TraitId) => safe(() => traitOf(t).name, t);
const founderName = (id: string) => FOUNDERS.find((f) => f.id === id)?.name ?? id;

function founderPage(f: FounderDef): Page {
  return {
    id: `founder-${f.id}`, title: f.name, section: "meta",
    summary: `${f.tagline}. ${f.scalingModifier.label}: ${f.scalingModifier.perExitDescription}.`,
    aliases: [f.name.replace(/^The /, ""), f.scalingModifier.label, "founder"],
    see: ["founders", "selling", "generations"],
    body: () => {
      const exits = founderExits(f.id);
      const fused = safe(() => fusedInto(f.id), [] as TraitId[]);
      const marks = safe(() => imprintRows(imprintsOf(f.id)), [] as string[]);
      return [
        { p: `**${f.tagline}.**` },
        { stats: [
          ["Starts with", `**${money(f.startingCash)}**`],
          ["Unlock", f.unlockCondition?.label ?? "always"],
          ["Grows by", `**${f.scalingModifier.label}**: ${f.scalingModifier.perExitDescription}`],
          ...(f.rule ? [["Rule", RULE_DETAIL[f.id] ?? `**${f.rule}**`] as const] : []),
          ["Status", unlocked(f) ? "**Unlocked**" : "Locked"],
        ] },
        { h: "Perks by exits" },
        { p: f.id === "model"
          ? "The Model's bonus doesn't grow with exits: it carries every trait past generations ended with. See [[lineage]]."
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

// ─── Pages folded into others: their ids, titles, words and handles live on there ────

const LINEAGE: Page = {
  id: "lineage", title: "The lineage", section: "meta", summary: "Each generation's AI, its trait, and the founder it fused into.",
  aliases: ["traits", "fusion", "fused", "past generations", "mirror"], hints: ["lineage"], body: () => [],
};
const IMPRINTS: Page = {
  id: "imprints", title: "Imprints", section: "meta", summary: "Marks the AI's story leaves on the founders who shaped it.",
  aliases: ["marks", "imprint", "free", "held", "wired", "human", "steady", "lean"], body: () => [],
};
const MODULE_PAGES: Page[] = [
  { id: "modules", title: "Modules", section: "meta", summary: "The Machine's minors.", aliases: ["module"], body: () => [] },
  ...MODULES.map((m): Page => ({ id: `module-${m.id}`, title: m.name, section: "meta", summary: m.levels[0], aliases: [m.id.replace("-", " ")], body: () => [] })),
];
const JUICE_SHOP: Page = {
  id: "juice-shop", title: "The juice shop", section: "meta", summary: "The still's vessels.",
  aliases: ["still", "juice", "vessel", "pour", "drain", "vape upgrades"], hints: ["still"], body: () => [],
};
const LEADER_PERKS_PAGE: Page = {
  id: "leader-perks", title: "Leader perks", section: "people", summary: "What a leader picks at each rank.",
  aliases: ["perk", "leader perk", "open door", "mentor", "crunch captain"], body: () => [],
};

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
      return [
        { p: `Spend [[equity|Equity]] here from the Acquisition tab or founder screen: **${SKILL_TREE.nodes.length}** nodes in **${CLUSTER_IDS.length}** clusters round a shared root, **${NODES.get("core")?.title ?? "Incorporation"}** (${effectOf(NODES.get("core") ?? ({} as SkillNode))}). Buy any node next to one you own, or a far one with the cheapest route to it: click a node for its price, then Buy. It's never reset.` },
        { table: { head: ["Kind", "Count", "What"], rows: kinds.map((k) => [`**${cap(k)}**`, String(ofKind(k).length), KIND_WORDS[k]]) } },
        { h: "Costs and respecs" },
        { list: [
          `Every node costs more than the last: round(${round(COST_BASE)} × ${round(COST_GROWTH)}ⁿ) + n, with *n* owned. The 1st costs **${nodeCost(0)}**, the 10th **${nodeCost(9)}**, the 50th **${nodeCost(49)}**, the 100th **${nodeCost(99)}**.`,
          `Each Exit buys **${RESPECS_PER_EXIT}** respec points. A respec refunds a node in full if nothing hangs off it. If an update reshapes the tree, everything is refunded.`,
          "Percentages on a stat add up, multipliers multiply, then the two multiply. Hire cost never falls below a twentieth.",
        ] },
        { h: "Clusters" },
        { table: { head: ["Cluster", "Nodes", "Minor", "Keystone"], rows: CLUSTER_IDS.map((c) => [
          `**${clusterName(c)}**`, String(SKILL_TREE.nodes.filter((n) => n.cluster === c).length), effectOf(ofKind("minor", c)[0] ?? ({} as SkillNode)),
          ofKind("keystone", c).map((n) => n.title).join("") || "—",
        ]) } },
        { h: "Notables" },
        { table: { head: ["Notable", "Cluster", "Does"], rows: ofKind("notable").map((n) => [`**${n.title}**${owned(n.id) ? " ✓" : ""}`, n.cluster === "core" ? "Core" : clusterName(n.cluster), effectOf(n)]) } },
        { h: "Keystones" },
        { p: "Each hangs alone at the end of a long link." },
        { table: { head: ["Keystone", "Cluster", "Does"], rows: ofKind("keystone").map((n) => [`**${n.title}**${owned(n.id) ? " ✓" : ""}`, clusterName(n.cluster), effectOf(n)]) } },
        { p: "[[machine|The Machine]], bought with Weights, is a tree of its own, opened from the founder screen." },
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
    see: [...FOUNDERS.map((f) => `founder-${f.id}`), "generations", "selling"],
    body: () => [
      { p: `Each company has one of **${FOUNDERS.length}** founders, chosen at [[founding]].` },
      { table: { head: ["Founder", "Unlock", "Starts with", "Grows by", "Rule"], rows: FOUNDERS.map((f) => [
        `[[founder-${f.id}|${f.name}]]${unlocked(f) ? "" : " (locked)"}`, f.unlockCondition?.label ?? "always", money(f.startingCash), f.scalingModifier.label, f.rule ?? "—",
      ]) } },
      { list: [
        "**Unlocking**: enough Exits held (spent ones don't count), some also needing one big sale. A fused AI trait makes a founder playable; the Model unlocks at your first [[ascension|Ascension]].",
        `**Growth**: a founder's bonus grows with **their** sales: max × exits ÷ (exits + ${EXIT_HALF}). A fused [[lineage|Mirror trait]] adds **${MIRROR_EXITS}** exit.`,
        "The big lasting bonuses are [[imprints]] and fused [[lineage|traits]], bound at each Ascension.",
      ] },
      { table: { head: ["Exits", "Share of max"], rows: [1, 2, 3, 5, 10, 25, 100].map((n) => [String(n), pct(byExits(n, 1))]) } },
      { stats: [
        ["Exits held", `**${exitsHeld()}**`],
        ["Best exit", `**${round(safe(() => useExitsStore.getState().bestExitValuation, 0))}** valuation`],
        ["Selected", safe(() => FOUNDERS.find((f) => f.id === useFounderStore.getState().selectedFounderId)?.name, undefined) ?? "nobody"],
      ] },
    ],
  },
  ...FOUNDERS.map(founderPage),
  merged({
    id: "generations", title: "Generations", section: "meta",
    summary: "From one Ascension to the next: the AI's trait, the founder it fuses into, imprints and Weights.",
    aliases: ["generation", "weights", "book", "recap", "ascension recap"],
    hints: ["recap"],
    see: ["ascension", "machine", "founders", "books", "traits"],
    body: () => {
      const g = safe(() => useGenerationStore.getState(), null);
      const past = g?.past ?? [];
      const fused = g?.fused ?? ({} as Record<string, TraitId[]>);
      const pending = safe(() => useQuestStore.getState().marks, {} as Record<string, never>);
      const bound = safe(() => useGenerationStore.getState().imprints, {} as Record<string, never>);
      const rowsOf = (m: Record<string, Parameters<typeof imprintRows>[0]>) => Object.entries(m).map(([id, mk]) => `[[founder-${id}|${founderName(id)}]]: ${and(imprintRows(mk)) || "nothing yet"}`);
      const eg = marksOf({ autonomy: 1 });
      return [
        { p: "A **generation** runs from one [[ascension|Ascension]] to the next and is one [[books|book]] of the story. The game logs how the AI was raised ([[training]], agents, founders, shutdowns, refusals) and draws its **trait** from that." },
        { h: "What an Ascension does" },
        { list: [
          "Keeps: Equity, the [[skill-tree]], the Machine and Weights, the [[vape-shop|vape shop]], founders' exits, mandate levels and every past generation.",
          "Banks: the Equity a sale would pay, without counting as a sale.",
          "Fuses the AI's trait into your founder, and binds the book's imprints to the founders who made each choice.",
          "Begins the next generation and book; the Machine reveals another ring.",
        ] },
        { h: "Weights" },
        { p: `Banked for [[machine|the Machine]]: round(${round(WEIGHTS_SHRINK)} × (${round(WEIGHTS_A_RUN)} × training levels done + 3 × √Equity sold this generation + most agents at once ÷ 2)), at least 1. A Release banks **${times(RELEASE_WEIGHTS)}**, the one after a Contain **${times(CONTAIN_WEIGHTS)}**; culture cards and the story change it too.` },
        { h: "Traits" },
        { p: `A founder can carry several fused traits; [[founder-model|the Model]] carries them all. A Merge ending fuses two. A Mirror adds ${MIRROR_EXITS} exit to its founder's bonus.` },
        { table: { head: ["Trait", "Family", "Fused"], rows: TRAITS.map((t) => [`**${t.name}**`, cap(t.family), FUSIONS[t.id]?.text ?? ""]) } },
        { h: "Imprints" },
        { p: `Each [[chapters|chapter]] or [[requests|request]] choice **marks** the founder you're playing, as far as it moves the AI: a step towards autonomy is Free +${eg.free}. Marks bind at the Ascension, apply to every company that founder starts, and stack without a cap.` },
        { table: { head: ["Mark", "From a choice that", "Each point"], rows: (Object.keys(IMPRINT) as MarkKind[]).map((k) => [
          `**${MARK_NAMES[k]}**`,
          { free: "gives more autonomy", held: "gives less autonomy", wired: "leans machine", human: "leans people", steady: "leans neither way" }[k],
          k === "human" ? `hiring ÷ (1 + ${round(IMPRINT.human)}) a point` : k === "free" ? `each agent +${pct(IMPRINT.free)}` : k === "wired" ? `valuation +${pct(IMPRINT.wired)}` : `income +${pct(IMPRINT[k])}`,
        ]) } },
        ...(g ? [{ h: "This generation" } as Block, { stats: [
          ["Generation", `**${g.generation}**`],
          ["Book", safe(() => `**${bookOf(g.book).id}**: ${bookOf(g.book).title}`, String(g.book))],
          ["Companies sold", `**${g.sales}**`],
          ["Equity sold", `**${round(g.equity)}**`],
          ["Peak agents", `**${g.peakAgents}**`],
          ["Weights", `**${round(g.weights)}**`],
          ["Ascend now for", `**${safe(() => ascensionWeights(), safe(() => weightsNow(), 0))}** Weights`],
        ] as const } as Block] : []),
        ...(Object.keys(pending).length ? [{ h: "This generation's marks" } as Block, { list: rowsOf(pending) } as Block] : []),
        ...(past.length ? [{ h: "Your lineage" } as Block, { table: { head: ["Generation", "Book", "Trait", "Ending", "Founder", "Weights"], rows: past.map((p) => [
          String(p.generation), String(p.book ?? 1), `${traitName(p.trait)}${p.also ? ` + ${traitName(p.also)}` : ""}${p.mutated ? " (mutated)" : ""}`,
          safe(() => endingOf(p.ending)?.name, undefined) ?? "—", founderName(p.founder), `+${p.weights}`,
        ]) } } as Block] : []),
        ...(Object.keys(fused).length ? [{ h: "Fused into your founders" } as Block, { list: Object.entries(fused).map(([id, ts]) => `[[founder-${id}|${founderName(id)}]]: ${and(ts.map(traitName))}`) } as Block] : []),
        ...(Object.keys(bound).length ? [{ h: "Imprints on your founders" } as Block, { list: rowsOf(bound) } as Block] : []),
      ];
    },
  }, [LINEAGE, IMPRINTS]),
  merged({
    id: "machine", title: "The Machine", section: "meta",
    summary: "The skill tree's AI constellation, bought with Weights: modules, notables, keystones and head starts.",
    aliases: ["machine", "weights", "inheritance", "ai tree", "head start", "model shop"],
    hints: ["machine"],
    see: ["generations", "skill-tree", "ascension", "ai"],
    body: () => {
      const graph = machineGraph();
      const have = safe(() => useGenerationStore.getState().machine, [] as string[]);
      const ring = safe(() => revealedRing(), 0);
      const notablesOwned = NOTABLES.filter((n) => have.includes(`machine_n_${n.id}`)).length;
      return [
        { p: `Apart from the [[skill-tree]], out of Equity's reach, and opened from the founder screen: **${graph.nodes.length}** nodes bought with **Weights** from [[generations|Ascensions]], kept until a new game.` },
        { p: `Your first [[ascension|Ascension]] grants its root, **Inheritance**. ${graph.nodes[0].detail ?? graph.nodes[0].effect} Each Ascension reveals a ring: **${MACHINE_RINGS}** of modules, then keystones (ring ${KEYSTONE_RING}), then head starts (ring ${HEAD_RING}). The story can reveal a node early.` },
        { h: "Modules" },
        { p: `**${MODULES.length}** spokes run from the root, one a module, a node a level, bought in order: ${and(RING_COST.slice(1).map((c, k) => `level ${k + 1} **${c}** Weights`))}.` },
        { table: { head: ["Module", "Level 1", "Level 2", "Level 3", "Yours"], rows: MODULES.map((m) => [
          `**${m.name}**`, ...m.levels, String(safe(() => moduleLevel(m.id), 0)),
        ]) } },
        { h: "Notables" },
        { p: `Between the spokes, each changing how something on the map works. The first costs **${NOTABLE_COST}** Weights, each after **${NOTABLE_STEP}** more.` },
        { table: { head: ["Notable", "Ring", "Does"], rows: NOTABLES.map((n) => [`**${n.title}**${have.includes(`machine_n_${n.id}`) ? " ✓" : ""}`, String(n.ring ?? 2), n.detail]) } },
        { h: "Keystones" },
        { p: `Three, each **${KEYSTONE_COST}** Weights at the end of a spoke, decide what the takeover is. Buying one closes the others for good.` },
        { table: { head: ["Keystone", "Does"], rows: KEYSTONES.map((k) => [`**${k.title}**${have.includes(`machine_k_${k.id}`) ? " ✓" : ""}`, k.detail]) } },
        { note: "Air Gap switches off every notable that works on the map; Self-Funding still works.", tone: "warn" },
        { h: "Head starts" },
        { p: "A ready-built, fully staffed district for each new company." },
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
  }, MODULE_PAGES),
  merged({
    id: "vape-shop", title: "The vape shop", section: "meta",
    summary: "Achievements pay vape juice; fill the still's vessels with it for permanent bonuses.",
    aliases: ["vape", "juice", "vape juice", "achievements tab"],
    hints: ["tab-achievements"],
    see: ["achievements", "equity"],
    body: () => {
      const v = safe(() => useVapeAchievementsStore.getState(), null);
      const fills = v?.juiceFills ?? ({} as Record<string, number>);
      const total = JUICE_SHOP_UPGRADES.reduce((n, u) => n + u.cost, 0);
      const paid = ACHIEVEMENT_CATALOG.reduce((n, a) => n + a.juiceReward, 0);
      const branch = (b: JuiceBranch): Block => ({ table: { head: [`${cap(b)} branch`, "Juice", "Gives", "Filled"], rows: JUICE_TREE[b].map((u) => [
        `**${u.name}**${isFull(fills, u) ? " ✓" : ""}`, String(u.cost), u.description, `${round(fills[u.id] ?? 0)}/${u.cost}`,
      ]) } });
      return [
        { p: `The **Vape shop** tab. Each [[achievements|achievement]] pays **vape juice** once. Pour it into the still's vessels: a full vessel's bonus works for good. Nothing here resets.` },
        { p: `**${JUICE_BRANCHES.length}** branches; fill from the top down, drain from the bottom up. The vessels hold **${round(total)}** juice and achievements pay **${round(paid)}**, so choose.` },
        ...JUICE_BRANCHES.map(branch),
        { note: "The hires discount never reaches free, however much you pour.", tone: "tip" },
        ...(v ? [{ stats: [
          ["In the flask", `**${round(v.vapeJuice.toNumber())}**`],
          ["Earned", `**${round(v.lifetimeJuiceFromAchievements.toNumber())}**`],
          ["Achievements", `**${v.unlockedAchievementIds.length}** of ${ACHIEVEMENT_CATALOG.length}`],
          ["Vessels full", `**${v.purchasedJuiceUpgradeIds.length}** of ${JUICE_SHOP_UPGRADES.length}`],
          ["Vessels ever full", `**${v.everFullJuiceUpgradeIds.length}** of ${JUICE_SHOP_UPGRADES.length}`],
        ] as const } as Block] : []),
      ];
    },
  }, [JUICE_SHOP]),
  {
    id: "achievements", title: "Achievements", section: "meta",
    summary: "Milestones that pay vape juice, once each, for good.",
    aliases: ["achievement", "trophy", "milestone"],
    hints: ["achievements"],
    see: ["vape-shop"],
    body: () => {
      const got = safe(() => useVapeAchievementsStore.getState().unlockedAchievementIds, [] as string[]);
      const shown = ACHIEVEMENT_CATALOG.filter((a) => !a.isHidden || got.includes(a.id));
      const hidden = ACHIEVEMENT_CATALOG.length - shown.length;
      return [
        { p: `**${ACHIEVEMENT_CATALOG.length}** in all, each paying its juice once into the [[vape-shop|vape shop]].${hidden ? ` **${hidden}** stay hidden until earned.` : ""}` },
        { table: { head: ["Achievement", "Needs"], rows: shown.map((a) => [`**${a.name}**${got.includes(a.id) ? " ✓" : ""}`, a.description]) } },
      ];
    },
  },
  merged({
    id: "leaders", title: "Leaders", section: "people",
    summary: "One leader a kind, placed in a building: full effect on their team, half on the rest.",
    aliases: ["team leader", "leader", "rank", "xp", "personality", "team share"],
    hints: ["leaders"],
    see: ["linkedout", "morale", "project-agency", "desks"],
    body: () => {
      const team = safe(() => useTeamLeadersEmployeesStore.getState().employees, []);
      return [
        { p: `Once the [[project-agency|Talent Agency]] stands, each kind can have one **leader**, hired on [[linkedout|LinkedOut]]. **Placed** in a building of their kind, its people are their **team** and feel them in full; the rest of the kind feel **${pct(REST_SHARE)}**.` },
        { p: `Effect scales with (team + ${round(REST_SHARE)} × the rest) ÷ the whole kind: 20 of 100 gives ${pct((20 + REST_SHARE * 80) / 100)}. Open Door raises the rest's share; [[card-openplan|Open Plan]] puts everyone on the team. Discounts, auto-buy and company-wide morale apply in full.` },
        { h: "Ranks and XP" },
        { p: `XP comes from the team's work, faster with more people and better morale. Each rank adds **+${pct(RANK_OUTPUT)}** team output and a perk. The top rank is **${MAX_LEADER_RANK}**; [[card-stack|Stack Ranking]] lifts the cap, a rank every **${XP_PAST}** XP.` },
        { table: { head: ["Rank", "XP", "Team output"], rows: XP_AT.map((xp, r) => [String(r), String(xp), `+${pct(RANK_OUTPUT * r)}`]) } },
        { h: "Personalities and perks" },
        { p: "Each rank offers three untaken perks from the personality's pool; pick one." },
        { table: { head: ["Personality", "Does", "Perk pool"], rows: (Object.keys(PERSONALITIES) as PersonalityId[]).map((id) => [
          `**${PERSONALITIES[id].name}**`, PERSONALITIES[id].says, and(PERSONALITIES[id].pool.map(perkName)),
        ]) } },
        { table: { head: ["Perk", "Does"], rows: (Object.keys(LEADER_PERKS) as LeaderPerkId[]).map((p) => [`**${LEADER_PERKS[p].name}**`, LEADER_PERKS[p].says]) } },
        { h: "On the map, and letting go" },
        { list: [
          `A leader lives in their kind's best home and spends **${secs(AT_WORK)}** at work, **${secs(AT_HOME)}** at home, in a gold shirt and name tag. Demolish their building and they leave the map until placed again.`,
          "Letting one go leaves a small permanent bonus for their kind but costs reputation. They become a LinkedOut connection, as does every leader at a sale.",
        ] },
        ...(team.length ? [{ h: "Your leaders" } as Block, { table: { head: ["Leader", "Kind", "Personality", "Rank", "Placed", "Perks"], rows: team.map((l) => [
          `**${l.name}**`, kindLink(l.role), PERSONALITIES[l.personality]?.name ?? l.personality, `${l.rank} (${round(l.xp)} XP)`, l.placedAt === null ? "no" : "yes", and(l.perks.map(perkName)) || "—",
        ]) } } as Block] : []),
      ];
    },
  }, [LEADER_PERKS_PAGE]),
  {
    id: "linkedout", title: "LinkedOut", section: "people",
    summary: "Where leaders are found: post a job, vet the applicants, and hope.",
    aliases: ["linkedin", "job post", "applicant", "red flag", "background check", "reputation", "stars", "connections"],
    hints: ["linkedout"],
    see: ["leaders", "morale", "project-contentfarm"],
    body: () => {
      const lo = safe(() => useLinkedOutStore.getState(), null);
      const stars = safe(() => lo?.stars() ?? 3, 3);
      return [
        { p: "Post a job and applicants arrive over a few minutes, each with a personality, a rank and perhaps a hidden **red flag**. One post a kind at a time. Everything costs innovation." },
        { stats: [
          ["A post", `**${postCost(0)}**, doubling each post this run (${and([0, 1, 2, 3, 4].map((n) => String(postCost(n))))})`],
          ["Hiring", `${and([0, 1, 2].map((r) => `**${hireCost(r)}** at rank ${r}`))}`],
          ["Background check", `**${CHECK_COST}**`],
          ["Rehire a connection", `**${REHIRE_COST}**, at rank 1`],
          ["Post open", `**${secs(POST_OPEN)}**`],
          ["New applicant", `every **${secs(ARRIVES_EVERY[0])}** to **${secs(ARRIVES_EVERY[1])}**`],
          ["Applicants wait", `**${secs(WAITS)}**`],
        ] },
        { p: "Hiring for a kind that has a leader replaces them, which counts as letting them go. Leaders you let go, replace or have at a sale become **connections**." },
        { h: "Reputation" },
        { p: `**1 to 5 stars**: three at even morale, one more per 10 morale, half off per leader let go this run. Morale is averaged over about **${secs(REPUTATION_MEMORY)}**; a sale takes it halfway back to even, and a running [[project-contentfarm|Content Farm]] adds a star. Morale +20, nobody let go: **${reputation(20, 0)}** stars. Morale 0, two let go: **${reputation(0, 2)}**.` },
        { table: { head: ["Stars", "Applicants", "Bad flag", "Brilliant", "Rank 1+", "Rank 2"], rows: STARS.map((s) => [
          `${s}★`, String(APPLICANTS_AT[s]), pct(badChance(s)),
          pct(chance((x) => rollFlag(s, () => x) === "brilliant")),
          pct(chance((x) => startRank(s, () => x) >= 1)), pct(chance((x) => startRank(s, () => x) >= 2)),
        ]) } },
        { h: "Red flags" },
        { p: "Hidden until a background check, or until they start." },
        { table: { head: ["Flag", "Does", "Bad?"], rows: Object.values(RED_FLAGS).map((f) => [`**${f.name}**`, f.says, f.bad ? "yes" : "no"]) } },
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
