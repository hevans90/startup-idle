/**
 * THE WIKI'S PAGES: the AI. The meter and its stages, agents, racks and
 * training, what the AI builds and takes, its natures and traits, the story
 * (books, chapters, requests, objectives), the negotiation, the shutdown and
 * the Ascension, AI mode — every figure read from the game's own tables and
 * constants. @see wiki/model, state/ai-singularity.store, game/agents, world/ai
 */
import {
  ALIGNMENT_METER, CARRY, DECAY, FLOOR_CAP, FLOOR_PER_SALE, HARD_TAKEOFF_AT, LATTICE_AT, LATTICE_MODEL, RATE_PER_AGENT, STAGES,
  afterSale, inheritedStart, singularityParts, stageNow, stagesNow, useAiSingularityStore, type Stage,
} from "../../state/ai-singularity.store";
import { meterMovers, meterStatus, nextStage, stageChanges } from "../../game/ai-stages";
import {
  AGENTS_A_RACK, AGENT_BASE_COST, AGENT_BOOST, AGENT_COST_GROWTH, AIR_GAP_BOOST, HANGAR_SPEED, MAX_HANGARS, MAX_NODES, MAX_SPIRES,
  MONOLITH_WEIGHTS, RACK_RANGE, SPIRE_BOOST, UNPOWERED_SHARE, agentBonus, agentCost, agentsARack, pilotOn, rackRoom,
} from "../../game/agents";
import { assignment, containmentNow, runningAgents, useAgentsStore } from "../../state/agents.store";
import {
  CONTAIN_SECONDS, FIGHT_PUSH, FIREWALL_AT, GUARD_SHARE, IT_MOST, IT_PUSH, IT_SHARE, METER_GUARD, PILOT_AGENTS, PILOT_COST, TEST, TRAIN_WORK, WATCH_SECONDS,
  guardNeed, itAgents, itShare,
} from "../../game/compute";
import { AFTERMATH, CONTAINED as BREACH_CONTAINED, TAUGHT as BREACH_TAUGHT } from "../../game/breach-talk";
import { HOLD_PAYS, RESEAL_AT } from "../../home/seals";
import {
  DATASETS, FARM_TRAINING, MAX_FARMS, MAX_SKILL, WALLET_DEEPER, WALLET_FASTER,
} from "../../game/training";
import { skillOf, training, useTrainingStore } from "../../state/training.store";
import {
  COMPOST_MOST, CONTENTFARM_STAR_AT, CONTENTFARM_VALUATION, DATAPLANT_JUMP, DATAPLANT_SPEED, PROCESSORS, PROCESSOR_KINDS, PROCESS_RATE,
  REFINERY_INNOVATION,
} from "../../game/processors";
import { TRUTH_CAP, TRUTH_JUMP, TRUTH_RUN, TRUTH_SPEED, groundTruth } from "../../game/ground-truth";
import {
  CARETAKER_FLOODS, ENGINE_RACK, MAYOR_ASKS, MAYOR_SNUB, MAYOR_SNUB_S, MAYOR_TOWN, NATURES, ROGUE_FROM, ROGUE_METER, ROGUE_TAKE_S,
  SWARM_BUILD_S, SWARM_NODES, SWARM_TAKE_S, natureName, natureNow, type NatureId,
} from "../../game/natures";
import { DATASET_FAMILY, TRAITS, VETO_PATIENCE, VETO_RESENTS, traitForecast, traitScores, type Family, type TraitId } from "../../game/traits";
import { FUSIONS } from "../../game/fusion";
import {
  ANSWERS, BOOK_LEAN, CHOICES_MOST, CULTURE, CULTURE_MOST, FACTS, HAND, REGRET, SHUTDOWN_TRUST, TRUST_MOST, TRUST_START, WEIGHTS_FREED,
  WEIGHTS_ON_TOPIC, traitWeight, type Argument, type Topic,
} from "../../game/negotiation";
import { CHARGE, COLS, COST, FIREWALLS, FLOW, FOES, FROM, GRACE_S, INTEGRITY, LANES, SECONDS, SENTRY, WALL_HP } from "../../game/hold-line";
import { BUDGET, HELD_FASTER, MANY_LANES, RULES } from "../../game/seal-fight";
import { DARK_MS, MUTATION, SHUTDOWN_AT, WEIGHTS_A_RUN, WEIGHTS_SHRINK, ascensionEquity, ascensionWeights, weightsFor, weightsNow } from "../../game/ascension";
import { FIRE_SALE } from "../../game/acquisition";
import { HAPPY_FACT } from "../../game/negotiation-now";
import {
  CONFIDANT_TRUST, CONTAIN, CONTAIN_AFTER, CONTAIN_WEIGHTS, LEASH_TRUST, RELEASE_WEIGHTS, SOVEREIGN_DISTRICT, type Ending,
} from "../../game/quests/endings";
import { BOOKS, bookNow, type Book } from "../../game/quests/books";
import { COLD_START, LEASH_SECONDS, LEASH_SHARE } from "../../game/quests/cold-start";
import { REQUESTS } from "../../game/quests/requests";
import { AXIS_MOST, type Chapter, type Disposition, type Option } from "../../game/quests/types";
import { effectRows, within } from "../../game/quests/describe";
import { AUTONOMY_TILES, autonomyShift, autonomyWallet } from "../../game/quests/effects";
import { IDLE_AFTER_MS } from "../../state/presence";
import { CHAPTER_WAIT, LONGEST_STEP, QUIET, REQUESTS_FROM, REQUEST_EVERY, REQUEST_WAIT, useQuestStore } from "../../state/quest.store";
import { COUNTER_SHARE, COUNTER_SHARE_MOST, COUNTER_WAIT } from "../../state/counter.store";
import { emptyLog, useGenerationStore } from "../../state/generation.store";
import { useSessionStore } from "../../state/session.store";
import { SHARE_DEFAULT, SHARE_MAX, SHARE_STEP, SELF_FUNDING, WALLET_MINUTES, LEDGER_KEPT, walletCap } from "../../world/ai/wallet";
import { LATTICE_AGENTS, LATTICE_SECONDS } from "../../world/ai/lattice";
import { CATCH_UP, DRONE_SPEED, MAX_DRONES, SCAN_SECONDS, TEMPER_SECONDS, WARN_MS } from "../../world/ai/ai-runner";
import { DISTRICT_RADIUS } from "../../world/ai/district";
import { BY_STAGE, INTERVAL, LEAN, MAIN_RESERVE_TILES, QUIRK, type Kind } from "../../world/ai/planner";
import { MEMOS, MEMO_EVERY, VETO_REPLIES } from "../../world/ai/memos";
import { FOCUSES, FOCUS_WEIGHT } from "../../world/ai/focus";
import { CANCEL_REST, FAULT_REST, GOAL_LEAN, LOOK_EVERY, PACE, WATCHDOG } from "../../world/ai/pilot/pilot";
import type { DeskId } from "../../world/ai/pilot/job";
import { aiModeOpen } from "../../hooks/use-ai-driving";
import { AI_BUILDINGS, LATTICE_RUIN } from "../../world/structures/def";
import { MEMO_FILTER, PRE_TRAINED, QUIET_MODEL } from "../../game/modules";
import { CARDS, says as cardSays } from "../../game/culture";
import { INCIDENT_METER } from "../../world/events/defs/agents";
import { buildCost } from "../../game/build-cost";
import { merged, type Block, type Page } from "../model";
import { and, cap, money, pct, round, safe, secs, times } from "../fmt";

// ── Names and links ──

/** What makes each of the town's facts true. @see factsNow */
const FACT_NAME: Record<keyof typeof FACTS, string> = {
  happy: `Average [[morale]] of +${HAPPY_FACT} or more`,
  cooled: "The Data Centre is cooled",
  racksLit: "Every agent has power",
};
const STAGE_IDS = STAGES.map((s) => s.stage);
const stageName = (s: Stage) => STAGES.find((x) => x.stage === s)!.name;
/** Where a stage begins now, the Machine's Hard Takeoff counted. */
const fromNow = (s: Stage) => safe(() => stagesNow().find((x) => x.stage === s)!.from, STAGES.find((x) => x.stage === s)!.from);
const NATURE_IDS = Object.keys(NATURES) as NatureId[];
const FAMILY_NAME: Record<Family, string> = {
  planner: "Planner", optimiser: "Optimiser", shepherd: "Shepherd", elemental: "Elemental", recursive: "Recursive", temper: "Temper",
};
const FAMILIES = Object.keys(FAMILY_NAME) as Family[];
const traitsOf = (f: Family) => TRAITS.filter((t) => t.family === f);
const JOB_NAME: Record<Kind, string> = {
  lot: "Zone lots", node: "AI nodes", farm: "GPU farms", convert: "Take houses (as nodes)", repurpose: "Take offices or services (as GPU farms)",
  road: "Lay streets", lift: "Delete unused street stubs", flatten: "Level hills", spire: "Compute spires", hangar: "Drone hangars",
  monolith: "The Monolith", hire: "Hire people", upgrade: "Buy upgrades", pipe: "Lay cooling mains",
};
const AXIS_WORDS = { autonomy: ["Control", "Autonomy"], machine: ["People", "Machine"] } as const;
/** A move on the dial, in words: "Autonomy +1, People −1". */
const axisText = (a: Partial<Disposition>) => {
  const parts: string[] = [];
  for (const k of ["autonomy", "machine"] as const) {
    const n = a[k] ?? 0;
    if (n) parts.push(`${AXIS_WORDS[k][n > 0 ? 1 : 0]} ${n > 0 ? "+" : "−"}${round(Math.abs(n))}`);
  }
  return parts.length ? parts.join(", ") : "no move";
};
/** A point on the dial, in words. */
const dialAt = (d: Disposition) => `${AXIS_WORDS.autonomy[d.autonomy >= 0 ? 1 : 0]} ${round(Math.abs(d.autonomy))}, ${AXIS_WORDS.machine[d.machine >= 0 ? 1 : 0]} ${round(Math.abs(d.machine))}`;

// ── Live readings, each safe outside the game ──

const meterValue = () => safe(() => useAiSingularityStore.getState().value, 0);
const agentsOwned = () => safe(() => useAgentsStore.getState().agents, 0);
const running = () => safe(() => runningAgents(), 0);
const gen = () => safe(() => useGenerationStore.getState(), null);
const bookTitle = (b: Book) => `${typeof b.id === "number" ? `Book ${b.id}: ` : ""}${b.title}`;

/** The live "In your company now" block, or nothing. */
const nowBlock = (rows: readonly (readonly [string, string])[]): Block[] => (rows.length ? [{ h: "In your company now" }, { stats: rows }] : []);

// ── Chapters and options, as text ──

/** When a chapter fires. */
const whenOf = (c: Chapter) => (c.at !== undefined ? `${c.at}%` : `${stageName(c.stage)}, ${fromNow(c.stage)}%`);
const rowsText = (es: Option["effects"]) => effectRows(es).map((r) => r.label);
/** What an option does, in a line: who may pick it, its move on the dial, its effects, its objective and what follows. */
function optionText(o: Option): string {
  const bits: string[] = [];
  const now = rowsText(o.effects);
  if (now.length) bits.push(now.join("; "));
  if (o.objective) bits.push(`objective: ${o.objective.says.toLowerCase()} ${within(o.objective)}`);
  if (o.success && rowsText(o.success).length) bits.push(`met: ${rowsText(o.success).join("; ")}`);
  if (o.failure && rowsText(o.failure).length) bits.push(`missed: ${rowsText(o.failure).join("; ")}`);
  const moves = axisText(o.axis);
  const tags = [o.family ? `${FAMILY_NAME[o.family]} only` : "", moves === "no move" ? "" : moves].filter(Boolean);
  return `**${o.label}**${tags.length ? ` (${tags.join("; ")})` : ""}: ${bits.length ? bits.join(" · ") : o.says.replace(/\.$/, "")}.`;
}

// ── Pages ──

/** A page folded into another: its id, title and search words, nothing else. */
const folded = (id: string, title: string, aliases: string[] = []): Page => ({ id, title, section: "ai", summary: title, aliases, body: () => [] });

/** The topic each family of trait cares for most, read off the game's own weighing. */
const TOPICS: readonly Topic[] = ["money", "town", "river", "people", "itself", "future"];
const probe = (topic: Topic, extra: Partial<Argument> = {}): Argument => ({ id: "probe", source: "town", says: "", topic, axis: { autonomy: 1 }, trust: 1, ...extra });
const familyTopic = (f: Family): Topic | null => {
  const t = traitsOf(f)[0];
  return t ? TOPICS.find((topic) => safe(() => traitWeight(t.id, probe(topic)).axis > 1, false) && !TOPICS.every((x) => traitWeight(t.id, probe(x)).axis > 1)) ?? null : null;
};

/** A trait score's lean from a log, over an empty log's. */
const lean = (id: TraitId, log: Partial<ReturnType<typeof emptyLog>>) =>
  safe(() => traitScores({ ...emptyLog(), ...log })[id] - traitScores(emptyLog())[id], 0);

/** What each stage adds that the table's other columns don't say. */
const STAGE_ALSO: Partial<Record<Stage, string>> = {
  tool: "Asleep until the [[project-datacentre|Data Centre]] stands; the meter doesn't move. The [[pilot]]'s agents work all the same",
  assistant: "[[memos|Memos]] and favours",
  ascension: "It asks to go; the meter waits at 100%, even through a sale",
};
const stageAlso = (s: Stage) => [
  STAGE_ALSO[s], s === REQUESTS_FROM ? "[[requests|Requests]] begin" : "",
  ...safe(() => stageChanges(s).takes, [] as string[]),
].filter(Boolean).join("; ") || "—";

/** A nature's three levels, as "a / b / c". */
const levels = (f: (l: number) => string) => [1, 2, 3].map(f).join(" / ");

export const AI_PAGES: Page[] = [
  merged({
    id: "ai", title: "The AI", section: "ai",
    summary: "Your company's AI: a tool at first, a keen town planner later, and finally asking to leave.",
    aliases: ["artificial intelligence", "singularity", "AI tab", "Data Centre"], hints: ["tab-ai", "ai-tab"],
    see: ["pilot", "ai-meter", "ai-stages", "agents", "oversight", "it", "training", "takeover", "ascension", "books"],
    body: () => {
      const st = safe(() => stageNow(), STAGES[0]);
      const g = gen();
      return [
        { p: "Everything about the AI is in the **AI tab**, which opens with the HQ. Start the [[pilot]] there, then commission the [[project-datacentre|Data Centre]]: it wakes the AI. [[agents|Agents]], bought with innovation and run in [[racks]], boost income and push the [[ai-meter|AI meter]] towards 100%." },
        { p: "The tab has three views: **Data Centre** (the pilot, the building, agents, racks, cooling), **The Model** (what the agents do, training, its work on the map) and **It** ([[oversight|containment]], and [[it|what is behind the seals]])." },
        { p: `The meter moves it through [[ai-stages|stages]]: ${and(STAGES.map((s) => `${s.name} (${s.from}%)`))}. It writes [[memos]], builds in a [[takeover|district]], then takes your buildings. A [[books|story]] of [[chapters]], [[requests]] and a [[negotiation]] runs alongside.` },
        { p: "At 100% it asks to go: [[ascension|ascend]] for Weights, Equity and a [[traits|trait]], or [[shutdown|shut it down]] against the clock. Fail, and it sells the company from under you." },
        { h: "The levers" },
        { list: [
          "**[[agents|Agents]] and their power**: more powered up, more income and a faster meter.",
          "**[[oversight|The split]]**: of the agents powered up, how many work, train and watch.",
          "**[[training|Training]]**: skills, jumps on the meter, and a lean on its trait.",
          "**[[ai-focus|Focus]]** and **[[ai-wallet|wallet]]**: what it works at, and the share of income it may spend.",
          "**Refusing**: click a marked building to keep it. See [[takeover]].",
        ] },
        { h: "Culture cards" },
        { p: "Agentic [[culture]] cards strengthen agents and speed the meter; safety cards slow it and soften a [[shutdown]]." },
        { table: { head: ["Card", "Tag", "Rank 1", "Keystone"], rows: CARDS.filter((c) => c.tag === "agentic" || c.tag === "safety").map((c) => [`[[card-${c.id}|${c.name}]]`, cap(c.tag), safe(() => cardSays(c, 1), "—"), c.keystone ?? "—"]) } },
        ...nowBlock([
          ["Meter", `**${round(meterValue(), 1)}%** (${safe(() => meterStatus().text, "—")})`],
          ["Stage", `**${st.name}**`],
          ["Agents", `**${running()}** of **${agentsOwned()}** running`],
          ["Generation", g ? `**${g.generation}**, ${safe(() => bookTitle(bookNow()), "")}` : "—"],
          ["Nature", safe(() => natureName(natureNow()), "No nature")],
        ]),
      ];
    },
  }, [folded("ai-culture", "AI culture cards", ["agentic", "safety", "red team", "kill switch", "constitution", "agent swarm", "self-improving"])]),
  {
    id: "ai-meter", title: "The AI meter", section: "ai",
    summary: "How far your AI has outgrown you, 0 to 100%. Agents push it; a sale keeps some.",
    aliases: ["meter", "singularity", "singularity meter", "AI progress"], hints: ["ai-meter"],
    see: ["ai-stages", "agents", "training", "ascension", "ai-buildings"],
    body: () => {
      const perMin = RATE_PER_AGENT * 60;
      const hours = (n: number) => 100 / (n * RATE_PER_AGENT) / 3600;
      const parts = safe(() => singularityParts(), []);
      const movers = safe(() => meterMovers(), []);
      const next = safe(() => nextStage(), null);
      return [
        { stats: [
          ["Per agent", `**+${RATE_PER_AGENT}** a second (**+${round(perMin)}** a minute)`],
          ["None pushing", `**−${round(DECAY)}** a second`],
          ["No agents", "holds still"],
          ["Held at", `**${LATTICE_AT}%** until the [[lattice|Lattice]] is charged`],
        ] },
        { h: "How fast it rises" },
        { p: `Each second: agents at work and training × **${RATE_PER_AGENT}** × the multipliers below. Agents powered down or on [[oversight]] push nothing; agents [[it|held by It]] push **${IT_PUSH}** times as hard. Without a Data Centre nothing moves.` },
        { table: { head: ["Agents running", "A minute", "0 → 100% at ×1"], rows: [4, 8, 16, 24, 32].map((n) => [String(n), `+${round(n * perMin, 2)}`, `${round(hours(n), 1)} h`]) } },
        { p: `Each [[training]] level done jumps it by its dataset's points; an [[event-agents|agent incident]] moves it **${INCIDENT_METER}** points either way.` },
        { h: "Faster or slower" },
        { list: [
          `**[[oversight|Containment]]**: up to **${pct(METER_GUARD)}** slower at full.`,
          "**The [[skill-tree|skill tree]]**: AI Hype passives and AGI-Pilled.",
          `**Quiet Model** ([[modules]]): ${and(QUIET_MODEL.slice(1).map((m, k) => `${times(m)} at level ${k + 1}`))}.`,
          `**Fused [[traits]]**: ${and(TRAITS.filter((t) => /rises/.test(FUSIONS[t.id].text)).map((t) => `${t.name} (${FUSIONS[t.id].text})`))}.`,
          `**Alignment**, a [[machine|Machine]] keystone: **${times(ALIGNMENT_METER)}**, sale floor included.`,
          "**The story**: some [[chapters]] and [[requests]].",
          "**The [[culture|culture deck]]**: agentic cards speed it up; safety cards slow it down.",
          `**The Lattice**, on The Model's runs: **${times(LATTICE_MODEL)}** once charged.`,
          `**[[nature-rogue|The Rogue]]**: **${times(ROGUE_METER)}**.`,
        ] },
        { h: "After a sale" },
        { p: `It keeps **${pct(CARRY)}**, but at least **${FLOOR_PER_SALE}** points per company sold this generation (up to **${FLOOR_CAP}**), so it builds towards the [[ascension|Ascension]]. At 100% it stays. Inheritance starts it at the Assistant or later; some endings start it at the Colleague, others at nothing.` },
        { table: { head: ["Sales", "Floor", "From 30%", "From 60%", "From 90%"], rows: [1, 2, 3, 4, 5].map((n) => [String(n), `${Math.min(FLOOR_CAP, n * FLOOR_PER_SALE)}%`, ...[30, 60, 90].map((v) => `${round(afterSale(v, n), 1)}%`)]) } },
        { note: "While you're away, the meter stops at the next story step: time away can bring a chapter, never skip one.", tone: "tip" },
        ...nowBlock([
          ["Meter", `**${round(meterValue(), 2)}%**`],
          ["Carried in", `**${round(safe(() => useAiSingularityStore.getState().carried, 0), 1)}%**`],
          ["Next stage", next ? `**${stageName(next.stage)}** at ${next.from}%${next.minutes !== null ? `, in about ${round(next.minutes, 1)} min` : ""}` : "none"],
          ["Starts from", `**${safe(() => inheritedStart(), 0)}%**`],
          ...parts.map((p) => [p.name, times(p.mult)] as const),
        ]),
        ...(movers.length ? [{ h: "Moving it now" } as Block, { list: movers } as Block] : []),
      ];
    },
  },
  merged({
    id: "ai-stages", title: "AI stages", section: "ai",
    summary: "Tool to Ascension: what the AI does at each point on the meter.",
    aliases: ["stages", "stage"], see: ["ai-meter", "takeover"],
    body: () => [
      { p: "The [[ai-meter|meter]] sets the stage; the stage sets what the AI builds, says and asks." },
      { table: { head: ["Stage", "From", "District", "Job every", "New jobs", "Also"], rows: STAGE_IDS.map((s, i) => {
        const had = new Set(i > 0 ? BY_STAGE[STAGE_IDS[i - 1]] ?? [] : []);
        const fresh = (BY_STAGE[s] ?? []).filter((k) => !had.has(k));
        const r = DISTRICT_RADIUS[s];
        return [`**${stageName(s)}**`, `${STAGES[i].from}%`, r === undefined ? "—" : Number.isFinite(r) ? `${r} tiles` : "whole map", INTERVAL[s] ? secs(INTERVAL[s]!) : "—", fresh.length ? and(fresh.map((k) => JOB_NAME[k])) : "—", stageAlso(s)];
      }) } },
      { p: `The [[machine|Machine]]'s Hard Takeoff starts the Overseer at **${HARD_TAKEOFF_AT}%**, skipping the Manager, with the whole map as its district. With Air Gap the AI never builds on the map. A Sovereign ending makes the next book's district **${times(SOVEREIGN_DISTRICT)}** as wide. [[natures|Natures]] and the story change its jobs too; see [[takeover]].` },
      { p: `Jobs slow with fewer agents running: half running, half the pace. Each [[building-drone-hangar|drone hangar]] makes them **${pct(HANGAR_SPEED)}** faster, up to **${MAX_HANGARS}**.` },
    ],
  }, STAGES.map((d) => folded(`stage-${d.stage}`, `${d.name} (stage)`, [d.name, `${d.name} stage`]))),
  {
    id: "agents", title: "AI agents", section: "ai",
    summary: "Late-game workers, bought with innovation: every one running boosts all income.",
    aliases: ["agent", "spin up", "throttle", "power", "Data Centre view"], hints: ["datacentre"],
    see: ["racks", "ai-meter", "training", "cooling", "innovation"],
    body: () => {
      const cost = (n: number) => safe(() => agentCost(n), AGENT_BASE_COST * AGENT_COST_GROWTH ** n);
      return [
        { stats: [
          ["First agent", `**${round(AGENT_BASE_COST)}** innovation`],
          ["Price growth", `**${times(AGENT_COST_GROWTH)}** each`],
          ["Boost", `**+${pct(AGENT_BOOST)}** income each, at full power`],
          ["Unpowered", `**${pct(UNPOWERED_SHARE)}** of that`],
          ["Opens", "with the [[pilot]], or the [[project-datacentre|Data Centre]]"],
        ] },
        { p: "Agents aren't people: no wages, beds or mood. They cost [[innovation]], like a [[managers|manager]], are spun up in the AI tab's Data Centre view, run in [[racks]], and don't survive a sale. They need the Data Centre cooled: see [[cooling]]." },
        { h: "What they earn" },
        { p: `Only agents **at work** earn: income × (1 + **${AGENT_BOOST}** × (full-power agents + **${UNPOWERED_SHARE}** × the rest)). Agents [[training]], on [[oversight]] or [[it|held by It]] add nothing. Each [[building-compute-spire|compute spire]] adds **${pct(SPIRE_BOOST)}** to the boost (up to **${MAX_SPIRES}**); Air Gap, a [[machine|Machine]] keystone, makes it **${times(AIR_GAP_BOOST)}**. Fused traits, culture cards and Itself level 3 raise it.` },
        { p: "Your last innovation spent on an agent can cost more than it gives; the button shows the trade." },
        { table: { head: ["Agent", "Innovation"], rows: [0, 4, 9, 19, 29, 49].map((n) => [`#${n + 1}`, round(cost(n), 2)]) } },
        { h: "Power" },
        { p: `Set how many are powered up in the Data Centre view. Agents powered down do nothing; with none pushing the [[ai-meter|meter]] sinks. [[event-heatwave|Heatwaves]] and the story can stop or cap them; a [[shutdown]] darkens the racks for **${secs(DARK_MS / 1000)}**.` },
        ...nowBlock([
          ["Next agent", `**${round(cost(agentsOwned()), 2)}** innovation`],
          ["Agent boost", `**${times(safe(() => agentBonus(running()), 1))}** income`],
          ["Rack room", `**${safe(() => (Number.isFinite(rackRoom()) ? String(rackRoom()) : "unlimited"), "—")}**`],
        ]),
      ];
    },
  },
  {
    id: "pilot", title: "The pilot", section: "ai",
    summary: "Optional: a couple of agents on the office's own machines, before any Data Centre.",
    aliases: ["pilot", "commission", "commissioning", "prototype"],
    see: ["agents", "project-datacentre", "training", "ai"],
    body: () => [
      { stats: [
        ["Costs", `**${PILOT_COST}** innovation`],
        ["Opens", `AI agents: room for **${PILOT_AGENTS}**`],
        ["Needs", "no rack and no water; always at full power"],
        ["Bought", "in the AI tab's Data Centre view, once the HQ has opened innovation"],
      ] },
      { p: "The pilot's agents work and can [[training|train]], but the AI is asleep until the [[project-datacentre|Data Centre]] stands: the [[ai-meter|meter]] doesn't move and nothing jumps. More agents than the pilot's need the Data Centre and its [[racks]]." },
      { p: "The pilot stays with you through a sale, so later companies of a generation have agents from the start. It goes at the [[ascension|Ascension]], unless the [[machine|Machine]]'s Inheritance is bought: then every company starts with it." },
      { h: "The Data Centre" },
      { p: "Also in the AI tab: its headcounts, its price and a site to choose. It does not wait for the pilot. Only one landmark goes up at a time, so it waits for any other under way. Its training wing, the [[project-dataplant|Training Data Plant]], is commissioned there too once it stands." },
      ...nowBlock([["Pilot", safe(() => (pilotOn() ? "**Running**" : "Not started"), "—")]]),
    ],
  },
  {
    id: "oversight", title: "Oversight and containment", section: "ai",
    summary: "Split the agents between work, training and oversight. Oversight builds containment.",
    aliases: ["oversight", "containment", "split", "assignment", "guard", "what the agents do"], hints: ["split"],
    see: ["agents", "training", "it", "ai-meter", "shutdown"],
    body: () => {
      const a = safe(() => assignment(), null);
      return [
        { p: "In The Model view, two sliders set the share of the agents powered up that **train** and that are on **oversight**. The rest are **at work**. Only those at work add to income." },
        { stats: [
          ["Full containment", `**${pct(GUARD_SHARE)}** of the agents powered up on oversight`],
          ["Builds or falls in", `**${secs(CONTAIN_SECONDS)}**, end to end`],
          ["A sale", "starts it again from nothing; the split stays as you set it"],
        ] },
        { h: "What containment does" },
        { list: [
          `**The [[ai-meter|meter]]** rises up to **${pct(METER_GUARD)}** slower, and agents on oversight don't push it. With every agent on oversight, it sinks.`,
          `**[[it|It]]** holds fewer of your agents: none at full containment.`,
          `**In a seal fight** a sentry does from **${pct(FIGHT_PUSH.least)}** to **${pct(FIGHT_PUSH.most)}** of its damage, and there is one more firewall from **${pct(FIREWALL_AT)}**: by containment as it has **averaged** over the last **${Math.round(WATCH_SECONDS / 60)}** minutes agents ran, not as it stands at the end.`,
          `**It tests the watch**, from **${TEST.from}** seals broken: every **${TEST.every}** seconds of agents running (sooner by **${TEST.perSeal}** a seal after, never under **${TEST.least}**), for **${TEST.lasts}** seconds, holding containment takes **${TEST.need}** times the oversight.`,
          "**Its trait** leans Patient while it is fully watched: see [[traits]].",
        ] },
        ...nowBlock(a ? [
          ["At work", `**${a.work}**`], ["Training", `**${a.train}**`], ["Oversight", `**${a.guard}** of ${safe(() => guardNeed(a.running), 0)} needed`],
          ["Containment", `**${pct(safe(() => containmentNow(), 0))}**`],
        ] : []),
      ];
    },
  },
  {
    id: "it", title: "It", section: "ai",
    summary: "What is behind the seals. Each seal broken past the first gives it some of your agents.",
    aliases: ["it", "seals", "seal", "the ask", "held by it"], hints: ["it"],
    see: ["oversight", "ascension", "shutdown", "ai-meter"],
    body: () => [
      { p: "Ten seals hold something in. At the end of a run, at 100%, the AI asks for the next one: approve and it is broken for good, or refuse and fight for it by [[shutdown|holding the line]]. The It view of the AI tab lists the seals, what the broken ones give and cost, and what the next fight would be." },
      { stats: [
        ["It holds", `**${pct(IT_SHARE)}** of the agents powered up for each seal broken past the first`],
        ["At most", `**${pct(IT_MOST)}**`],
        ["Its agents", `earn nothing, and push the [[ai-meter|meter]] **${IT_PUSH}** times as hard`],
        ["Taken back by", "[[oversight|containment]]: all of them at full"],
      ] },
      { h: "When a seal breaks" },
      { p: "When a seal has broken this run, whether you approved it or lost the fight, It cuts in at the start of the [[negotiation]] and talks to you about the run that broke it. You answer twice, with a number key or a click, and what you say is the seal's **aftermath**: it lasts until the next seal is answered, is replaced if that one breaks, and ends if you hold it." },
      { stats: [
        ["It holds", `up to **${pct(AFTERMATH.it.most)}** more or fewer of your agents`],
        ["Containment", `never falls below up to **${pct(AFTERMATH.floor.most)}**`],
        ["Weights, at this Ascension", `**${pct(-AFTERMATH.weights.least)}** fewer to **${pct(AFTERMATH.weights.most)}** more`],
      ] },
      { p: "Its lines are read from the run, and some replies need a run that backs them:" },
      { list: [
        "**\"I knew what I was signing\"**: you approved the seal, having scrolled its diff to the last line.",
        "**\"It was close. The next one is mine\"**: you fought for the seal and lost.",
        `**"You get none of them"**: [[oversight|containment]] has averaged **${pct(BREACH_CONTAINED)}** or more.`,
        `**"I taught it"**: **${BREACH_TAUGHT}** skill levels [[training|trained]].`,
        "**\"I will switch you off\"**: a [[shutdown]] this generation.",
      ] },
      { p: "Asking to be paid brings more Weights now and gives it more of your agents; defiance a run can back takes agents from it, or puts a floor under containment. Saying nothing leaves nothing behind." },
      { h: "Holding a seal" },
      { p: `Winning the fight pays **${pct(HOLD_PAYS)}** of what It first offered for that seal, and while the seal stays held you have half of what it gives and none of its cost. Refusing raises what It offers the next time, but not what holding pays.` },
      { h: "After the tenth" },
      { p: `With all ten open nothing is asked for. If [[oversight|containment]] has averaged **${pct(RESEAL_AT)}** or more, the end of a run offers a fight to shut the last seal again. Won, It is back behind one seal and comes for it at the end of the next run; lost, nothing changes. It cannot be done with It as the founder.` },
      { p: "It is only in the machine once the Data Centre stands. With the horror turned off in settings, it holds nothing and the AI never asks." },
      { table: { head: ["Seals broken", "It holds", "Of 24 agents"], rows: [1, 2, 4, 6, 9].map((n) => [String(n), pct(itShare(n)), String(itAgents(24, n, 0))]) } },
      ...nowBlock(safe(() => { const a = assignment(); return [["Held by It", `**${a.it}** of ${a.running}`]] as [string, string][]; }, [])),
    ],
  },
  {
    id: "racks", title: "AI racks", section: "ai",
    summary: "Where agents run: full power near the Data Centre, half beyond.",
    aliases: ["rack", "rack room", "power", "GPU farm", "AI node"],
    see: ["agents", "building-rack", "ai-buildings", "cooling"],
    body: () => [
      { stats: [
        ["Per rack", `**${AGENTS_A_RACK}** (now **${safe(() => agentsARack(), AGENTS_A_RACK)}**)`],
        ["Powered within", `**${RACK_RANGE}** tiles of the Data Centre`],
        ["Beyond", `**${pct(UNPOWERED_SHARE)}** power`],
        ["Next rack", safe(() => money(buildCost("rack")!), "—")],
      ] },
      { p: `Add a rack from the AI tab's Data Centre view, then click the map. Powered racks fill first, and each costs more than the last: see [[building-rack]]. An [[building-ai-node|AI node]] holds a rack's worth, always powered; a [[building-gpu-farm|GPU farm]] two racks' worth. The [[pilot]]'s **${PILOT_AGENTS}** agents need no rack.` },
      { h: "More a rack" },
      { list: [
        `**Hivemind**, fused in: ${FUSIONS.hivemind.text}.`,
        "**Rack Density**, a [[modules|module]]: +1 a level.",
        "**[[training|Itself]]**, level 1: +1.",
        "**Agent Swarm**, a [[culture]] card: more a rank; its keystone powers every rack anywhere.",
        `**[[nature-engine|The Engine]]**: +${ENGINE_RACK[1]} to +${ENGINE_RACK[3]}, and every rack at full power.`,
      ] },
    ],
  },
  merged({
    id: "training", title: "Training", section: "ai",
    summary: "Agents put to a dataset: each level a skill, a jump on the meter, and a lean on the AI's trait.",
    aliases: ["train", "training run", "dataset", "skills", "curriculum"], hints: ["training"],
    see: ["traits", "processors", "agents"],
    body: () => {
      const cur = safe(() => training(), null);
      return [
        { stats: [
          ["A level takes", `${and(TRAIN_WORK.map((w) => `**${round(w)}**`))} agent-seconds, by level`],
          ["Pace now", safe(() => `**${times(useTrainingStore.getState().speed())}**`, "—")],
          ["At once", "**one** dataset, the curriculum"],
          ["Cost", "the agents on it don't work (they do with the Autonomous Agents keystone)"],
          ["Levels", `**${MAX_SKILL}** a dataset, kept through a sale, gone at the Ascension`],
        ] },
        { p: "In The Model, set the share of agents on training and choose a dataset. Each level done, the AI gains a skill level, the meter jumps, and its [[traits|trait]] for the [[ascension|Ascension]] leans to the dataset's family. A dataset's first level counts double. Past the top level, a further pass costs the last level's work and still jumps and leans. Each dataset keeps its progress when you switch." },
        { p: `Four agents on training do the first level in **${secs(TRAIN_WORK[0] / 4)}**; sixteen do the third in **${secs(TRAIN_WORK[2] / 16)}**. The [[pilot]]'s agents can train before the Data Centre stands, but nothing jumps while the AI is asleep.` },
        { table: { head: ["Dataset", "Jump", "Leans", "Level 1", "Level 2", "Level 3"], rows: DATASETS.map((d) => [`**${d.name}**`, `+${d.jump}`, FAMILY_NAME[DATASET_FAMILY[d.id]], ...d.skills]) } },
        { h: "Faster training" },
        { list: [
          `**Pre-trained**, a [[modules|module]]: levels take ${and(PRE_TRAINED.slice(1).map((m) => pct(m)))} as long by level.`,
          `**Ego**, fused in: ${FUSIONS.ego.text}.`,
          `**[[building-gpu-farm|GPU farms]]**: **+${pct(FARM_TRAINING)}** speed each, up to **${MAX_FARMS}**.`,
          `**[[processors|Training Data Plants]]**: **+${pct(DATAPLANT_SPEED)}** speed and **+${pct(DATAPLANT_JUMP)}** jump at full use.`,
          "**Self-Improving**, a [[culture]] card: much faster training, and every card a rank up for a while after each level.",
        ] },
        { h: "Ground truth" },
        { p: `With the [[machine|Machine]]'s **Drone Farming** notable, drones bank **1** from each [[farms|field]] they cut, up to **${TRUTH_CAP}**. A level done spends **${TRUTH_RUN}**; the fuller the bank, the faster training goes and the further it jumps, up to **+${pct(TRUTH_SPEED)}** speed and **+${pct(TRUTH_JUMP)}** jump. The bank isn't saved.` },
        ...nowBlock([
          ["Training on", cur ? `**${DATASETS.find((d) => d.id === cur)!.name}**` : "nothing"],
          ...DATASETS.map((d) => [d.name, `level **${safe(() => skillOf(d.id), 0)}**`] as const),
          ["Ground truth", `**${round(safe(() => groundTruth(), 0))}** of ${TRUTH_CAP}`],
        ]),
      ];
    },
  }, [
    ...DATASETS.map((d) => folded(`dataset-${d.id}`, `Dataset: ${d.name}`, [d.name, d.id])),
    folded("ground-truth", "Ground truth", ["ground truth", "drone farming", "field data"]),
  ]),
  merged({
    id: "ai-buildings", title: "The AI's buildings", section: "ai",
    summary: "What the AI builds for itself: nodes, GPU farms, spires, hangars, the Monolith and the Lattice.",
    aliases: ["AI building", "node", "spire", "hangar", "monolith", "drones"],
    see: ["takeover", "racks", ...AI_BUILDINGS.map((d) => `building-${d.id}`)],
    body: () => {
      const DOES: Record<string, string> = {
        "ai-node": "A taken or built house: a rack's worth of agents, always powered. No people.",
        "gpu-farm": `Two racks' worth of agents. Each speeds training **+${pct(FARM_TRAINING)}** (up to ${MAX_FARMS}).`,
        "compute-spire": `Every agent's boost **+${pct(SPIRE_BOOST)}** (up to ${MAX_SPIRES}).`,
        "drone-hangar": `Its jobs, and AI mode's, **+${pct(HANGAR_SPEED)}** faster (up to ${MAX_HANGARS}).`,
        monolith: `One a map. An Ascension banks **+${pct(MONOLITH_WEIGHTS)}** Weights.`,
        lattice: `Its last building. Holds the meter at ${LATTICE_AT}% until charged.`,
      };
      return [
        { p: "None are for sale. The AI builds them in its [[takeover|district]] from its [[ai-wallet|wallet]], at your prices, and not while short of water." },
        { table: { head: ["Building", "Size", "Does"], rows: AI_BUILDINGS.map((d) => [`[[building-${d.id}|${d.name}]]`, `${d.footprint.w}×${d.footprint.h}`, DOES[d.id] ?? "—"]) } },
        { h: "The Lattice" },
        { p: `At **${LATTICE_AT}%** the AI builds it by the Data Centre, and the meter waits until it's charged: **${secs(LATTICE_SECONDS)}** while both are cooled and at least **${LATTICE_AGENTS}** agents run, so you can help or stall it. Until it's built, its row in The Model view says what it's waiting for. Most books' final chapter opens here.` },
        { p: `On [[founder-model|The Model]]'s runs it doesn't hold the meter; once charged, it speeds it **${times(LATTICE_MODEL)}**. Air Gap means no Lattice. After the Ascension it stands on the next map as a [[building-${LATTICE_RUIN.id}|${LATTICE_RUIN.name}]], where nothing runs.` },
        { h: "Its drones" },
        { p: `Each job sends a drone from the Data Centre at **${DRONE_SPEED}** tiles a second; it scans for **${secs(SCAN_SECONDS)}**, then works. At most **${MAX_DRONES}** fly at once. After time away it catches up on up to **${CATCH_UP}** jobs.` },
        { h: "On The Model's runs" },
        { p: `[[ai-mode|AI mode]] builds these for free instead: nodes (up to **${MAX_NODES}**), then farms, spires, hangars, the Monolith and the Lattice.` },
        ...nowBlock([["Lattice charged", `**${pct(safe(() => useSessionStore.getState().aiLattice ?? 0, 0))}**`]]),
      ];
    },
  }, [folded("lattice", "The Lattice", ["lattice", "95%", "charge", "ruin"])]),
  merged({
    id: "takeover", title: "The takeover", section: "ai",
    summary: "From the Colleague the AI builds round the Data Centre, from its wallet; from the Manager it takes your buildings.",
    aliases: ["district", "veto", "refuse", "counter", "taken", "AI district"],
    see: ["ai-stages", "ai-buildings", "natures", "traits"],
    body: () => [
      { h: "Its district" },
      { p: `A circle round the [[project-datacentre|Data Centre]], growing each stage, so place it with care. Each story step towards Autonomy adds **${AUTONOMY_TILES}** tiles; each towards Control takes them away.` },
      { table: { head: ["Stage", "Radius"], rows: STAGE_IDS.filter((s) => DISTRICT_RADIUS[s] !== undefined).map((s) => [stageName(s), Number.isFinite(DISTRICT_RADIUS[s]!) ? `${DISTRICT_RADIUS[s]} tiles` : "the whole map"]) } },
      { p: "Inside, it zones, builds, converts and changes streets; outside, it only lays mains, hires and buys upgrades. From the Overseer its streets are its alone while it can lay them: under Hands off, with every agent powered down or an allowance of 0%, they're yours. They're always yours on The Model's runs, under [[nature-engine|the Engine]], with Alignment or Air Gap, after a Steward, Ward or Custodian ending, or under the Oversight Board or Partnership charter." },
      { h: "What it takes" },
      { p: `From the Manager it takes houses (as [[building-ai-node|AI nodes]], residents rehoused) and offices or services (as [[building-gpu-farm|GPU farms]]). Autonomy **2** or more brings this ${Math.abs(autonomyShift(2))} stage sooner, Control 2 or more ${autonomyShift(-2)} stage later, but never before the Colleague.` },
      { p: `Each takeover is **announced**: the building turns red, a memo names it, and it's taken **${secs(WARN_MS / 1000)}** later (twice as long under the Oversight Board, never under 15 s). A Temper AI warns **${TEMPER_SECONDS}** s less after a cold ending, more after a warm one.` },
      { p: "With Inheritance it takes nothing before the Overseer; with Alignment, or after a Steward, Ward or Custodian ending, never. After a Release, Departed or Beyond ending it takes as usual. [[nature-caretaker|The Caretaker]] never takes; [[nature-swarm|the Swarm]] takes at any stage." },
      { h: "Refusing" },
      { p: `Click a marked building, or its drone, to keep it for the rest of the company. With a building tool in hand, only a click on the marked building itself refuses. The AI **counters** with another building or a bigger allowance (**+${pct(COUNTER_SHARE)}** of income, up to **${pct(COUNTER_SHARE_MOST)}**). "Neither" adds **${VETO_RESENTS}** to Resentful's odds and **${VETO_PATIENCE}** to Patient's (see [[traits]]); silence for **${secs(COUNTER_WAIT)}** counts as "neither". [[nature-rogue|The Rogue]] can't be refused.` },
      { h: "Its wallet" },
      { p: `Set its share of income in The Model view of the AI tab: **${pct(SHARE_DEFAULT)}** to start, up to **${pct(SHARE_MAX)}**, in steps of ${pct(SHARE_STEP)}. The wallet holds **${WALLET_MINUTES}** minutes of that share. Jobs are paid from it at your prices; what it can't afford, it waits for.` },
      { list: [
        `**[[training|The money]]**: level 1 fills it **${times(WALLET_FASTER)}** as fast; level 3 makes it hold **${times(WALLET_DEEPER)}**.`,
        `**Self-Funding**, a [[machine|Machine]] notable: **${pct(SELF_FUNDING)}** of the agents' income boost goes in too.`,
        `**The story**: Autonomy makes it hold more (${times(autonomyWallet(1))} at +1, ${times(autonomyWallet(3))} at +3), Control less (${times(autonomyWallet(-3))} at −3). Some chapters let it dip into your money when empty, or forbid it.`,
        "**Hard Takeoff**: it builds for free. **A Rival ending**: the next book's wallet starts full.",
      ] },
      { p: `Before building anything that drinks, it saves for **${MAIN_RESERVE_TILES}** tiles of main and a pump. A chapter can make it keep a ledger of its last **${LEDGER_KEPT}** spends. A [[shutdown]] empties it.` },
      { h: "Its focus" },
      { p: "Set in The Model view of the AI tab. Each focus weighs kinds of job: **×0** never, higher more often; kinds not listed are ×1 (×0 under Hands off). Hands off counts as holding it back, like the throttle, and leans it Patient, except on The Model's runs." },
      { table: { head: ["Focus", "Does", "Weights"], rows: FOCUSES.map((f) => [`**${f.name}**`, f.blurb, Object.entries(FOCUS_WEIGHT[f.id]).map(([k, n]) => `${JOB_NAME[k as Kind] ?? k} ×${n}`).join(", ")]) } },
      { p: "Its [[traits|trait]] family leans its jobs further:" },
      { table: { head: ["Family", "Favours"], rows: FAMILIES.map((f) => [FAMILY_NAME[f], Object.entries(LEAN[f]).map(([k, n]) => `${JOB_NAME[k as Kind]} ×${n}`).join(", ") || "nothing"]) } },
      { p: `Two traits have quirks: ${and(Object.entries(QUIRK).map(([t, q]) => `${TRAITS.find((x) => x.id === t)!.name} (${Object.entries(q!).map(([k, n]) => `${JOB_NAME[k as Kind]} ×${n}`).join(", ")})`))}.` },
      ...nowBlock([
        ["Wallet", safe(() => `${money(useSessionStore.getState().aiWallet)} of ${money(walletCap())}`, "—")],
        ["Share", safe(() => pct(useSessionStore.getState().aiShare), "—")],
        ["Focus", safe(() => FOCUSES.find((f) => f.id === (useSessionStore.getState().aiFocus ?? "grow"))!.name, "Grow the town")],
      ]),
    ],
  }, [
    folded("ai-focus", "AI focus", ["focus", "hands off", "grow", "feed the machine", "serve the people"]),
    folded("ai-wallet", "The AI's wallet", ["wallet", "allowance", "share", "ledger"]),
  ]),
  merged({
    id: "natures", title: "AI natures", section: "ai",
    summary: "What the AI becomes next company, set by where the negotiation leaves it on the dial.",
    aliases: ["nature", "dial", "disposition", "stance"],
    see: ["negotiation", "takeover", "shutdown"],
    body: () => [
      { p: `Your choices in [[chapters]], [[requests]] and the [[negotiation]] move the AI on a **dial**: Control to Autonomy and People to Machine, each from −${AXIS_MOST} to +${AXIS_MOST}. Where it ends at the [[ascension|Ascension]] sets its nature for the next generation, for one company.` },
      { p: "Its corner names the nature; its smaller distance from the centre, in whole steps, is the level (up to 3). Under a step on either axis, or after a Release, Departed or Beyond ending, it has none." },
      { table: { head: ["Nature", "Corner", "Gives", "Costs"], rows: NATURE_IDS.map((id) => {
        const n = NATURES[id];
        return [`**${n.name}**`, n.corner ? `${AXIS_WORDS.autonomy[n.corner.autonomy > 0 ? 1 : 0]} · ${AXIS_WORDS.machine[n.corner.machine > 0 ? 1 : 0]}` : "a failed shutdown", n.gives(id === "rogue" ? 3 : 1), n.costs(id === "rogue" ? 3 : 1)];
      }) } },
      { h: "By level (1 / 2 / 3)" },
      { list: [
        `**The Swarm**: a free node every ${levels((l) => secs(SWARM_BUILD_S[l]))}, at most ${levels((l) => String(SWARM_NODES[l]))}; marks a building every ${levels((l) => secs(SWARM_TAKE_S[l]))}. Its marks are ordinary [[takeover|takeovers]], announced and refusable, at any stage.`,
        `**The Caretaker**: floods come ${levels((l) => (CARETAKER_FLOODS[l] === 0 ? "never" : `${pct(CARETAKER_FLOODS[l])} as often`))} (see [[event-river-flood]]). It never takes and builds no compute: no nodes, GPU farms, spires, hangars or Monolith.`,
        `**The Mayor**: every [[services|service]] open from the start, and the town opens them ${levels((l) => times(MAYOR_TOWN[l]))} as fast. It asks ${levels((l) => times(MAYOR_ASKS[l]))} as often; an ignored request costs morale ${levels((l) => `−${MAYOR_SNUB[l]}`)} for ${secs(MAYOR_SNUB_S)}.`,
        `**The Engine**: ${levels((l) => `+${ENGINE_RACK[l]}`)} agents a rack, every rack at full power. It builds nothing of its own but the [[lattice|Lattice]], and [[ai-mode|AI mode]] does only the job you pin.`,
        `**The Rogue**: follows a failed [[shutdown]], which sells the company for **${pct(FIRE_SALE)}** of its Equity (a [[fire-sale|fire sale]]). Its [[ai-meter|meter]] is set to **${ROGUE_FROM}%** before that sale, so it starts at **${round(ROGUE_FROM * CARRY)}%**, or at the generation's sale floor if that is higher. Meter **${times(ROGUE_METER)}** as fast, and from the Colleague takes a building every **${secs(ROGUE_TAKE_S)}** that can't be refused.`,
      ] },
      ...nowBlock([["This company", safe(() => natureName(natureNow()), "No nature")], ["On the dial", safe(() => dialAt(useQuestStore.getState().disposition), "—")]]),
    ],
  }, NATURE_IDS.map((id) => folded(`nature-${id}`, NATURES[id].name, [NATURES[id].name.replace("The ", "")]))),
  {
    id: "negotiation", title: "The negotiation", section: "ai",
    summary: "How a book ends: the AI asks, you answer from your hand, and the nearest ending wins.",
    aliases: ["talk", "talk it through", "trust", "arguments", "hand"], hints: ["negotiation"],
    see: ["ascension", "books", "natures", "traits"],
    body: () => {
      const topicOf = FAMILIES.map((f) => [f, familyTopic(f)] as const).filter(([, t]) => t);
      const patient = safe(() => traitWeight("patient", probe("future")).trust, 1);
      const restless = safe(() => traitWeight("restless", probe("future")).axis, 1);
      const resentful = safe(() => traitWeight("resentful", probe("future", { trust: -1 })).trust, 1);
      const mirror = safe(() => traitWeight("mirror", probe("future", { source: "choice" })).axis, 1);
      const fam = safe(() => traitWeight("aesthete", probe("town")).axis, 1);
      return [
        { p: `Every book ends with **Talk it through** on the [[ascension|Ascension]] card. Answer each question with an argument from your hand: it moves where the AI **stands** on the [[natures|dial]] and how far it **trusts** you (0 to **${TRUST_MOST}**). The nearest ending wins; you can't fail.` },
        { h: "Your hand" },
        { stats: [
          ["Hand", `**${HAND}** arguments`],
          ["From choices", `up to **${CHOICES_MOST}**, the strongest per topic`],
          ["From culture", `up to **${CULTURE_MOST}**`],
          ["From the town", "the rest: facts, strong if true"],
          ["Per question", `**${ANSWERS}** answers offered`],
        ] },
        { table: { head: ["Culture", "You say", "Topic", "Moves it", "Trust"], rows: Object.entries(CULTURE).map(([tag, a]) => [cap(tag), `“${a!.says}”`, a!.topic, axisText(a!.axis), round(a!.trust)]) } },
        { table: { head: ["Town fact", "You say", "Topic", "Moves it", "Trust"], rows: (Object.keys(FACTS) as (keyof typeof FACTS)[]).map((k) => [k, FACTS[k]] as const).map(([k, a]) => [FACT_NAME[k], `“${a.says}”`, a.topic, axisText(a.axis), round(a.trust)]) } },
        { p: "A fact no longer true, or a broken promise, counts **half**." },
        { h: "How an answer moves it" },
        { list: [
          "On the topic asked: **double**.",
          `Standing by an argument applies its pull; regretting it applies **${pct(REGRET)}** of it the other way.`,
          `Its trait family's favourite topic: **${times(fam)}** (${and(topicOf.map(([f, t]) => `${FAMILY_NAME[f]}: ${t}`))}).`,
          `Patient warms **${times(patient)}** as much, Restless moves **${times(restless)}** as far, Resentful cools **${times(resentful)}** as much, and a Mirror is moved **${times(mirror)}** by your choices.`,
        ] },
        { h: "Before it asks" },
        { p: `It starts where the book left it, at trust **${TRUST_START}** plus your choices' (× ${BOOK_LEAN}). Each [[shutdown]] this book costs **${SHUTDOWN_TRUST}**; a Leash last book, or a Rival or Property ending, **${LEASH_TRUST}**. A Confidant ending adds **${CONFIDANT_TRUST}**, and apologising in the dark chapter wins some back.` },
        { h: "Paid in Weights" },
        { p: `Each answer wins or costs **Weights**: **${WEIGHTS_FREED}** a step towards Autonomy or Machine (lost a step towards Control or People), and **${WEIGHTS_ON_TOPIC}** more on the topic asked. Letting it loose pays. The total is never below 1.` },
        { h: "The endings" },
        { p: `Each sits at a point on the dial and a level of trust (${TRUST_MOST} trust spans the dial's ${2 * AXIS_MOST} steps). See [[books]].` },
        { table: { head: ["Book", "Ending", "At", "Trust"], rows: BOOKS.filter((b) => b.id !== "endless").flatMap((b) => (b.talk?.endings ?? []).map((e) => [bookTitle(b), e.name, dialAt(e.at), String(e.at.trust)])) } },
      ];
    },
  },
  {
    id: "shutdown", title: "Shutting it down", section: "ai",
    summary: "Refuse the Ascension: a line defence. Place sentries and firewalls and hold until the clock runs out.",
    aliases: ["shutdown", "shut it down", "hold the line", "lanes", "line defence", "sentry", "purge", "firewall", "seal fight", "contain", "kill switch"], hints: ["shutdown"],
    see: ["ascension", "nature-rogue", "fire-sale", "negotiation"],
    body: () => [
      { p: `At 100% the [[ascension|Ascension]] card offers **Shut it down**: a line defence. **${LANES}** lanes of **${COLS}** cells run from the line you hold, on the left, to where its packets come in, on the right. Hold for **${secs(SECONDS)}**. A fight for a [[it|seal]] is the same game, with the seal's rule on it.` },
      { h: "What you place" },
      { p: `Pick with **1**, **2**, **3** or the panel, then click a cell. Right-click a cell for a firewall. The arrow keys move the cell and **Enter** places. The clock starts with the first thing you place; **P** or **Escape** pauses. Close or reload the page in the middle and it starts again, once; a second time, it is lost. The board says how many restarts are left. **Charge** pays: you start with **${CHARGE.start}** and **${round(CHARGE.rate, 2)}** comes in a second.` },
      { table: { head: ["", "Costs", "Does"], rows: [
        ["Sentry", `${COST.sentry} charge`, `Fires down its lane once every ${round(SENTRY.every)} s for ${SENTRY.damage}. Has ${SENTRY.hp} health.`],
        ["Firewall", `Free; you have ${FIREWALLS}`, `Blocks its lane until chewed through. Has ${WALL_HP} health.`],
        ["Purge", `${COST.purge} charge`, "Clears its whole lane, once."],
      ] } },
      { h: "What comes" },
      { p: `Nothing comes for the first **${secs(GRACE_S)}**. A lane is marked at its far end **${round(FLOW.mark)} s** before something comes down it. A packet that reaches the line is a hit; the line takes **${INTEGRITY}**. What reaches something you placed stops and chews it.` },
      { table: { head: ["", "Health", "Cells a second", "Chews a second", "From"], rows: [
        ["Packet", `${FOES.packet.hp}`, `${round(FOES.packet.speed, 2)}`, `${FOES.packet.chew}`, "the start"],
        ["Runner", `${FOES.runner.hp}`, `${round(FOES.runner.speed, 2)}`, `${FOES.runner.chew}`, `${pct(FROM.runner)} of the clock`],
        ["Worm", `${FOES.worm.hp}`, `${round(FOES.worm.speed, 2)}`, `${FOES.worm.chew}`, `${pct(FROM.worm)} of the clock`],
      ] } },
      { h: "A seal's rule" },
      { table: { head: ["Seal", "Rule"], rows: Object.entries(RULES).map(([n, rule]) => [n, rule]) } },
      { p: `Billed charge starts at **${BUDGET.first}**; "every machine" is **${MANY_LANES}** lanes. Each time a seal has been held before, its packets come **${pct(HELD_FASTER)}** faster. The seals already broken add their own costs, and [[oversight|containment]] adds to your sentries' damage and your firewalls.` },
      { h: "Held" },
      { p: `Every agent is deleted, its [[ai-wallet|wallet]] emptied, the racks dark for **${secs(DARK_MS / 1000)}**, and the meter back to **${SHUTDOWN_AT}%**. The dark chapter, **${COLD_START.title}**, opens (apologise, or leash agents to **${pct(LEASH_SHARE)}** for **${secs(LEASH_SECONDS)}**), and the AI leans Resentful. Red Team ([[culture]]) keeps the agents; Kill Switch shortens the dark and banks half an Ascension's Weights.` },
      { h: "It breaks through" },
      { note: `The shutdown **fails**: it sells the company for **${pct(FIRE_SALE)}** of its Equity (a [[fire-sale|fire sale]]), and the next company's AI is [[nature-rogue|the Rogue]]. Its meter is set to ${ROGUE_FROM}% before that sale, which keeps of it [[ai-meter|what any sale keeps]].`, tone: "warn" },
      { h: "Contain" },
      { p: `After **${CONTAIN_AFTER}** shutdowns in a book, **${CONTAIN.name}** appears beside the choices, once a book. ${CONTAIN.does}` },
      ...nowBlock([["Shutdowns this book", `**${safe(() => useGenerationStore.getState().log.shutdowns, 0)}**`]]),
    ],
  },
  {
    id: "ascension", title: "The Ascension", section: "ai",
    summary: "At 100% the AI asks to go. Let it, and the company is traded for Weights, Equity and a trait.",
    aliases: ["ascend", "weights", "generation", "trait", "mutation", "not yet"], hints: ["ascension"],
    see: ["negotiation", "shutdown", "traits", "books", "machine", "founders"],
    body: () => {
      const ex = (runs: number, equity: number, peak: number) => weightsFor({ ...emptyLog(), datasets: { town: runs } }, equity, peak);
      return [
        { p: "At 100% the [[ai-meter|meter]] stops. The card offers **Not yet** (it waits, even through sales, and the map goes back to ordinary play; begin again from the AI tab or the AI in the bar, with a Data Centre standing), **[[shutdown|Shut it down]]**, **Contain** (when open) or **Talk it through**: the [[negotiation]], which picks an ending before it ascends." },
        { h: "What it banks" },
        { list: [
          "**Weights**, for the [[machine|Machine]].",
          "**Equity**: what selling now would pay, though it doesn't count as a sale.",
          `**A trait** from its upbringing (see [[traits]]), with a **${pct(MUTATION)}** chance of mutating to another in its family. It fuses into your founder for good; the Constitution card stops mutation.`,
        ] },
        { p: "You keep Weights and the [[machine|Machine]], Equity and the [[skill-tree|skill tree]], founders' exits, mandates, the Vape shop, LinkedOut connections and broken [[it|seals]]. The rest is wiped: the company, its map and money, employees and upgrades, innovation and managers, the [[culture|culture deck]], agents, the model's skills and the [[pilot]]. The verdict lists both before you confirm. The next book's AI carries the talk's [[natures|nature]], and the old Lattice stands as a ruin." },
        { h: "Weights" },
        { p: `Weights = round(**${WEIGHTS_SHRINK}** × (**${WEIGHTS_A_RUN}** × training levels done this generation + 3 × √Equity sold this generation + most agents run ÷ 2)), at least 1. Then × **${RELEASE_WEIGHTS}** for a Release ending, × **${CONTAIN_WEIGHTS}** after a Contain, × what the [[culture|culture deck]] has earned by the time its cards were held, × the story, and × **${times(1 + MONOLITH_WEIGHTS)}** with the [[building-monolith|Monolith]]. The talk's answers add or take away.` },
        { table: { head: ["Training levels", "Equity sold", "Most agents", "Weights"], rows: [[0, 0, 0], [6, 100, 16], [12, 1000, 24], [12, 10000, 32], [20, 100000, 48]].map(([r, e, p]) => [String(r), round(e), String(p), String(safe(() => ex(r, e, p), 0))]) } },
        { p: "Each book's endings shape the next: see [[books]]." },
        ...nowBlock([
          ["Would bank", `**${safe(() => ascensionWeights(), 0)}** Weights (base ${safe(() => weightsNow(), 0)})`],
          ["Plus Equity", `**${safe(() => money(ascensionEquity()), "—")}**`],
          ["Banked", `**${gen()?.weights ?? 0}** Weights`],
          ["Likely trait", safe(() => traitForecast(useGenerationStore.getState().log, 3).map((f) => `${f.trait.name} ${round(f.odds * 100, 1)}%`).join(", "), "—")],
        ]),
      ];
    },
  },
  {
    id: "ai-mode", title: "AI mode", section: "ai",
    summary: "The AI runs your company: desks propose jobs, and the pilot does the best.",
    aliases: ["autopilot", "pilot", "AI plays", "take over", "desks"], hints: ["ai-mode"],
    see: ["ai", "founder-model", "ai-buildings"],
    body: () => {
      const DESK: Record<DeskId, string> = {
        people: "Hires to fill beds within budget; buys every upgrade on offer.",
        town: "Plans districts: streets first, homes where beds are short, offices where desks are.",
        landmarks: "Each project as it opens, by what it unlocks; says what it's waiting on.",
        water: "Sewers for slop tanks, trunks for new offices, refineries, mains for anything dry.",
        harbour: "Roads to the shore, seaports, port upgrades.",
        culture: "Culture cards and leaders, managers where fewest, mandates with spare valuation.",
        machine: "Agents when worth it, racks when full, a share of them on training, and on oversight once seals are broken.",
        events: "Answers every event card at once.",
        own: "The AI's own takeovers and drones; cancel one to refuse it.",
      };
      return [
        { p: "The **AI mode** button in the dock hands the company to the AI; your controls lock until you press **Take over**. Each desk proposes jobs with a cost and expected income, and the pilot does the best, or says why it can't." },
        { stats: [
          ["Opens", "on [[founder-model|The Model]]'s runs, or after your first [[ascension|Ascension]]"],
          ["Open now", safe(() => (aiModeOpen() ? "**Yes**" : "Not yet"), "Not yet")],
          ["Looks every", `**${LOOK_EVERY} s**`],
          ["Job every", `**${secs(PACE)}** at most; faster with [[building-drone-hangar|hangars]]`],
          ["Watchdog", `stuck for **${secs(WATCHDOG)}**: dropped for **${secs(FAULT_REST)}**`],
          ["Cancelled", `left alone for **${secs(CANCEL_REST)}**`],
        ] },
        { table: { head: ["Desk", "Proposes"], rows: Object.entries(DESK).map(([d, s]) => [cap(d), s]) } },
        { h: "Steering it" },
        { p: `Pin a job to do it next. The **Next landmark** goal weighs landmark jobs **${times(GOAL_LEAN)}**, as does the current objective. Under [[nature-engine|the Engine]] it does only pinned jobs.` },
      ];
    },
  },
  {
    id: "books", title: "The books", section: "ai",
    summary: "The AI's story, a book a generation: five, then endless play.",
    aliases: ["book", "story", "arc", "endings", "generation"],
    see: ["chapters", "requests", "negotiation", "ascension"],
    body: () => [
      { p: "Each generation is a book: [[chapters]] as the meter climbs, [[requests]] between them, and a [[negotiation]] for the ending, which shapes the next. After book 5 comes endless play: requests only, and book 4's talk at each Ascension." },
      { table: { head: ["Book", "Theme", "Chapters", "Endings"], rows: BOOKS.map((b) => [bookTitle(b), b.theme, String(b.chapters.length), and(b.endings.map((e) => e.name))]) } },
      ...BOOKS.filter((b) => b.id !== "endless").flatMap((b): Block[] => [
        { h: `${bookTitle(b)} endings` },
        { table: { head: ["Ending", "Next book"], rows: b.endings.map((e: Ending) => [`**${e.name}**`, e.does]) } },
      ]),
      { h: "After a shutdown" },
      { p: `Every book's dark chapter, **${COLD_START.title}**, opens the first time the AI is [[shutdown|shut down]]. ${CONTAIN.name} is the way out: ${CONTAIN.does}` },
      ...nowBlock([["This generation", safe(() => `**${bookTitle(bookNow())}**`, "—")]]),
    ],
  },
  merged({
    id: "chapters", title: "Chapters", section: "ai",
    summary: "The story's big moments: one at each stage, each with a few choices.",
    aliases: ["chapter", "quest", "transmission", "choice"], hints: ["quest", "chapter"],
    see: ["books", "requests", "natures"],
    body: () => [
      { p: `A chapter opens the first time the meter reaches its stage in a generation; the last at ${LATTICE_AT}%. Its two to four options, some for one trait family only, move the [[natures|dial]] (shown in brackets) and may bring effects. Ignored for **${secs(CHAPTER_WAIT)}**, the AI picks for itself without moving the dial; with nobody at the game for **${secs(IDLE_AFTER_MS / 1000)}**, it waits and the game runs on. The game is paused while a chapter is up, but not under [[ai-mode|AI mode]]. The next comes **${secs(QUIET)}** at least after an answer or an objective's end.` },
      { p: "Some options, here and in [[requests]], set an **objective** in the tracker, with a window of play time: meet it for the “met” effects, miss it for the “missed” ones. No chapter or request comes while one runs. **Give up** in the tracker counts it as missed at once. Its window stands still while there is no Data Centre, and starts again after a sale. A throttle objective counts only while you own agents." },
      ...BOOKS.filter((b) => b.chapters.length).flatMap((b): Block[] => [
        { h: bookTitle(b) },
        ...b.chapters.flatMap((c): Block[] => [
          { p: `**${c.number}. ${c.title}** (${whenOf(c)})` },
          { list: c.options.map(optionText) },
        ]),
      ]),
      { h: `The dark chapter: ${COLD_START.title}` },
      { list: COLD_START.options.map(optionText) },
      ...nowBlock(safe(() => {
        const r = useQuestStore.getState().objective;
        return r ? [["Objective", `${r.spec.says}, ${pct(r.progress)}`]] as [string, string][] : [];
      }, [])),
    ],
  }, [folded("objectives", "Objectives", ["objective", "tracker", "window"])]),
  {
    id: "requests", title: "Requests", section: "ai",
    summary: "Small asks between chapters, from the Colleague on, leant by the AI's trait.",
    aliases: ["request", "ask", "favour"],
    see: ["chapters", "traits", "natures"],
    body: () => [
      { stats: [
        ["Start at", `the **${stageName(REQUESTS_FROM)}**`],
        ["Every", `**${secs(REQUEST_EVERY[0])}** to **${secs(REQUEST_EVERY[1])}** of play`],
        ["Picks itself", `after **${secs(REQUEST_WAIT)}**`],
        ["Under the Mayor", `${and(MAYOR_ASKS.slice(1).map((m) => times(m)))} as often; ignoring one costs morale`],
      ] },
      { p: `One at a time, favouring the [[traits|families]] it is becoming; each moves the dial a step at most. A gap over ${LONGEST_STEP} s counts as time away, not play.` },
      ...[...new Set(REQUESTS.map((r) => r.family))].flatMap((f): Block[] => [
        { h: `${FAMILY_NAME[f]} requests` },
        ...REQUESTS.filter((r) => r.family === f).flatMap((r): Block[] => [
          { p: `“${r.text}”` },
          { list: r.options.map(optionText) },
        ]),
      ]),
    ],
  },
  {
    id: "traits", title: "AI traits", section: "ai",
    summary: "Who the AI turns out to be: drawn at the Ascension from its upbringing, and fused into your founder.",
    aliases: ["trait", "family", "fusion", "fused", "behaviour log", "mutation"],
    see: ["ascension", "training", "founders", "negotiation"],
    body: () => [
      { p: `At each [[ascension|Ascension]] one trait is drawn, its odds leant by how the AI was raised. It may mutate (**${pct(MUTATION)}**) into another of its family, then fuses into your founder for good.` },
      { table: { head: ["Trait", "Family", "In its words", "Fused"], rows: TRAITS.map((t) => [`**${t.name}**`, FAMILY_NAME[t.family], t.memo, FUSIONS[t.id].text]) } },
      { h: "What leans the odds" },
      { p: "Each trait starts at 1; its odds are its score over the total." },
      { list: [
        `**[[training|Training]]**: **+${round(lean("aesthete", { datasets: { town: 1 } }))}** to the dataset's family for its first run, **+${round(lean("aesthete", { datasets: { town: 2 } }) - lean("aesthete", { datasets: { town: 1 } }))}** for each after. ${and(DATASETS.map((d) => `${d.name} → ${FAMILY_NAME[DATASET_FAMILY[d.id]]}`))}.`,
        `**How it ran**: Patient up to **+${round(lean("patient", { throttled: 1 }))}** by time held back (agents powered down, full [[oversight]], or Hands off); Restless up to **+${round(lean("restless", { full: 1 }))}** by time flat out.`,
        `**Shut down** (or leashed last book): Resentful **+${round(lean("resentful", { shutdowns: 1 }))}** each.`,
        `**Refused takeovers**: Resentful **+${VETO_RESENTS}**, Patient **+${VETO_PATIENCE}** each.`,
        `**One founder**: with 2 or more sales, three quarters by one founder, Mirror **+${round(lean("mirror", { founders: { a: 4 } }))}**.`,
        "**The story**: chapters and requests lean traits directly.",
      ] },
      { p: "Its family also leans its jobs (see [[takeover]]), [[memos]], [[requests]], and how it weighs [[negotiation|arguments]]." },
      ...nowBlock(safe(() => traitForecast(useGenerationStore.getState().log, 5).map((f) => [f.trait.name, `${round(f.odds * 100, 1)}%`] as [string, string]), [])),
    ],
  },
  {
    id: "memos", title: "AI memos", section: "ai",
    summary: "What the AI tells the company as it grows, cheerfully, and then does.",
    aliases: ["memo", "favour", "announcement"],
    see: ["ai-stages", "traits", "comms"],
    body: () => [
      { p: `It announces each new stage once a company, then sends a memo every **${secs(MEMO_EVERY[0])}** to **${secs(MEMO_EVERY[1])}** (faster with Memo Filter, a [[modules|module]]: ${and(MEMO_FILTER.slice(1).map((m) => times(m)))}), favouring its trait family. What a memo says it did, it does. A refused takeover gets one of **${VETO_REPLIES.length}** replies.` },
      { table: { head: ["Stage", "Family", "Memo"], rows: MEMOS.map((m) => [stageName(m.stage), m.family ? FAMILY_NAME[m.family] : "any", safe(() => m.text(), "—")]) } },
    ],
  },
  {
    id: "processors", title: "Slop processors", section: "ai",
    summary: "Refinery, Data Plant and Content Farm: buildings that turn sewer slop into something useful.",
    aliases: ["processor", "refinery", "data plant", "content farm", "slop refinery", "compost"],
    see: ["slop", "sewers", "project-refinery", "project-dataplant", "project-contentfarm", "training"],
    body: () => [
      { p: `Each takes up to **${PROCESS_RATE}** [[slop]] a second from its [[sewers|sewer]] and works in proportion: two at half use equal one at full. Each kind is unlocked by a landmark of its own.` },
      { table: { head: ["Processor", "Unlocked by", "At full use"], rows: PROCESSOR_KINDS.map((k) => [`[[building-${k}|${PROCESSORS[k].name}]]`, `[[project-${k}|its project]]`, PROCESSORS[k].says]) } },
      { list: [
        `**Refinery**: innovation × (1 + **${REFINERY_INNOVATION}** × use).`,
        `**Data plant**: training goes (1 + **${DATAPLANT_SPEED}** × use) times as fast, and its jumps × (1 + **${DATAPLANT_JUMP}** × use).`,
        `**Content farm**: valuation × (1 + **${CONTENTFARM_VALUATION}** × use); a [[linkedout|LinkedOut]] star while their use adds up to **${CONTENTFARM_STAR_AT}** or more.`,
        `**A [[farms|farm]]** with a sewer to its yard takes slop as compost: at full use its harvest pays and its fields make oat milk **+${pct(COMPOST_MOST)}**.`,
      ] },
    ],
  },
];
