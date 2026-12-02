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
  MONOLITH_WEIGHTS, RACK_RANGE, SPIRE_BOOST, UNPOWERED_SHARE, agentBonus, agentCost, agentsARack, racksBuilt, rackRoom,
} from "../../game/agents";
import { runningAgents, useAgentsStore } from "../../state/agents.store";
import {
  DATASETS, DRONES_FASTER, FARM_TRAINING, ITSELF_BOOST, MAX_FARMS, MAX_SKILL, TRAINING_SECONDS, WALLET_DEEPER, WALLET_FASTER, type DatasetId,
} from "../../game/training";
import { skillOf, training, useTrainingStore } from "../../state/training.store";
import {
  COMPOST_MOST, CONTENTFARM_STAR_AT, CONTENTFARM_VALUATION, DATAPLANT_JUMP, DATAPLANT_SPEED, PROCESSORS, PROCESSOR_KINDS, PROCESS_RATE,
  REFINERY_INNOVATION, processorUse,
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
import {
  BREAKERS, BREAKER_NAMES, FIREWALLS, GRACE_S, SABOTAGE, SECONDS, SIZE, SURGE, TURN_S, UPLINK_FAR, UPLINK_TILES, WARN_S, turnEvery,
} from "../../game/shutdown-puzzle";
import { DARK_MS, MUTATION, SHUTDOWN_AT, WEIGHTS_A_RUN, WEIGHTS_SHRINK, ascensionEquity, ascensionWeights, weightsFor, weightsNow } from "../../game/ascension";
import { FIRE_SALE } from "../../game/acquisition";
import {
  CONFIDANT_TRUST, CONTAIN, CONTAIN_AFTER, CONTAIN_WEIGHTS, LEASH_TRUST, RELEASE_WEIGHTS, SOVEREIGN_DISTRICT, type Ending,
} from "../../game/quests/endings";
import { BOOKS, bookNow, type Book } from "../../game/quests/books";
import { COLD_START, LEASH_SECONDS, LEASH_SHARE } from "../../game/quests/cold-start";
import { REQUESTS } from "../../game/quests/requests";
import { AXIS_MOST, type Chapter, type Disposition, type ObjectiveSpec, type Option } from "../../game/quests/types";
import { effectRows, within } from "../../game/quests/describe";
import { AUTONOMY_TILES, autonomyShift, autonomyWallet } from "../../game/quests/effects";
import { CHAPTER_WAIT, LONGEST_STEP, REQUESTS_FROM, REQUEST_EVERY, REQUEST_WAIT, useQuestStore } from "../../state/quest.store";
import { COUNTER_SHARE, COUNTER_SHARE_MOST, COUNTER_WAIT } from "../../state/counter.store";
import { emptyLog, useGenerationStore } from "../../state/generation.store";
import { useSessionStore } from "../../state/session.store";
import { SHARE_DEFAULT, SHARE_MAX, SHARE_STEP, SELF_FUNDING, WALLET_MINUTES, LEDGER_KEPT, walletCap } from "../../world/ai/wallet";
import { LATTICE_AGENTS, LATTICE_SECONDS } from "../../world/ai/lattice";
import { CATCH_UP, DRONE_SPEED, MAX_DRONES, SCAN_SECONDS, TEMPER_SECONDS, WARN_MS } from "../../world/ai/ai-runner";
import { DISTRICT_RADIUS } from "../../world/ai/district";
import { BY_STAGE, INTERVAL, LEAN, MAIN_RESERVE_TILES, QUIRK, type Kind } from "../../world/ai/planner";
import { ARRIVALS, MEMOS, MEMO_EVERY, VETO_REPLIES } from "../../world/ai/memos";
import { FOCUSES, FOCUS_WEIGHT } from "../../world/ai/focus";
import { CANCEL_REST, FAULT_REST, GOAL_LEAN, LOOK_EVERY, PACE, WATCHDOG } from "../../world/ai/pilot/pilot";
import type { DeskId } from "../../world/ai/pilot/job";
import { aiModeOpen } from "../../hooks/use-ai-driving";
import { AI_BUILDINGS, LATTICE_RUIN } from "../../world/structures/def";
import { MEMO_FILTER, PRE_TRAINED, QUIET_MODEL } from "../../game/modules";
import { CARDS, says as cardSays } from "../../game/culture";
import { INCIDENT_METER } from "../../world/events/defs/agents";
import { buildCost } from "../../game/build-cost";
import type { Block, Page } from "../model";
import { and, cap, money, pct, round, safe, secs, times } from "../fmt";

// ── Names and links ──

const STAGE_IDS = STAGES.map((s) => s.stage);
const stageName = (s: Stage) => STAGES.find((x) => x.stage === s)!.name;
const stageLink = (s: Stage) => `[[stage-${s}|${stageName(s)}]]`;
/** Where a stage begins now, the Machine's Hard Takeoff counted. */
const fromNow = (s: Stage) => safe(() => stagesNow().find((x) => x.stage === s)!.from, STAGES.find((x) => x.stage === s)!.from);
const datasetLink = (id: DatasetId) => `[[dataset-${id}|${DATASETS.find((d) => d.id === id)!.name}]]`;
const NATURE_IDS = Object.keys(NATURES) as NatureId[];
const natureLink = (id: NatureId) => `[[nature-${id}|${NATURES[id].name}]]`;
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
const whenOf = (c: Chapter) => (c.at !== undefined ? `meter at **${c.at}%**` : `${stageLink(c.stage)} (${fromNow(c.stage)}%)`);
const rowsText = (es: Option["effects"]) => effectRows(es).map((r) => r.label);
/** What an option does, in a line: its effects, its objective, and what follows. */
function optionText(o: Option): string {
  const bits: string[] = [];
  const now = rowsText(o.effects);
  if (now.length) bits.push(now.join("; "));
  if (o.objective) bits.push(`objective: ${o.objective.says.toLowerCase()} ${within(o.objective)}`);
  if (o.success && rowsText(o.success).length) bits.push(`met: ${rowsText(o.success).join("; ")}`);
  if (o.failure && rowsText(o.failure).length) bits.push(`missed: ${rowsText(o.failure).join("; ")}`);
  if (o.cost) bits.push(`costs ${o.cost}`);
  const moves = axisText(o.axis);
  return `**${o.label}**${o.family ? ` (${FAMILY_NAME[o.family]} only)` : ""}: ${bits.length ? bits.join(" · ") : o.says.replace(/\.$/, "")}. Dial: ${moves}.`;
}

const OBJECTIVE_SAYS: Record<ObjectiveSpec["kind"], string> = {
  throttleAtMost: "Keep agents throttled to a share or less for a total time. Counts only while you own agents.",
  selectBlock: "Pick a block of your town; some also ask for a building in it to keep.",
  coolDataCentre: "Cool the Data Centre to a share of its need. See [[cooling]].",
  aiBuilds: "The AI builds one of a kind of building.",
  buildBy: "You build one more of a kind of building.",
  agentsRunning: "Run so many agents at once.",
  waterBudgetCovered: "Every building that drinks gets its water. See [[water-mains]].",
  giveSite: "Give the AI a site of its own.",
  latticeCharged: "Build and fully charge the [[lattice|Lattice]].",
};

// ── Pages ──

function stagePage(s: Stage): Page {
  const def = STAGES.find((x) => x.stage === s)!;
  const i = STAGE_IDS.indexOf(s);
  const SUMMARY: Record<Stage, string> = {
    tool: "A tool: it does what it's told, and nothing more. For now.",
    assistant: "An assistant: memos, favours and the story's first chapter.",
    colleague: "A colleague: it starts building in a district round the Data Centre.",
    manager: "A manager: it starts taking houses and offices for compute.",
    overseer: "An overseer: spires, hangars, the Monolith, and streets of its own.",
    ascension: "The meter is full, and the AI asks to go.",
  };
  return {
    id: `stage-${s}`, title: `${def.name} (stage)`, section: "ai",
    summary: SUMMARY[s],
    aliases: [def.name, `${def.name} stage`, "stage"],
    see: ["ai-stages", "ai-meter", ...(i > 0 ? [`stage-${STAGE_IDS[i - 1]}`] : []), ...(i < STAGE_IDS.length - 1 ? [`stage-${STAGE_IDS[i + 1]}`] : [])],
    body: () => {
      const ch = safe(() => stageChanges(s), { brings: [] as string[], takes: [] as string[] });
      const kinds = BY_STAGE[s];
      const memos = MEMOS.filter((m) => m.stage === s);
      const chapters = BOOKS.flatMap((b) => b.chapters.filter((c) => c.stage === s && c.at === undefined).map((c) => [bookTitle(b), `${c.number}. ${c.title}`] as const));
      const arrival = ARRIVALS[s];
      return [
        { stats: [
          ["Begins at", `**${def.from}%** on the [[ai-meter|meter]]${s === "overseer" ? ` (**${HARD_TAKEOFF_AT}%** with the [[machine|Machine]]'s Hard Takeoff)` : ""}`],
          ["Now", `**${fromNow(s)}%**`],
          ["District", DISTRICT_RADIUS[s] === undefined ? "none" : Number.isFinite(DISTRICT_RADIUS[s]!) ? `**${DISTRICT_RADIUS[s]}** tiles from the Data Centre` : "the whole map"],
          ["Job every", INTERVAL[s] ? `**${secs(INTERVAL[s]!)}**, all agents running` : "never"],
        ] },
        { h: "What it brings" },
        { list: ch.brings.length ? ch.brings : ["Nothing new on the map."] },
        ...(ch.takes.length ? [{ h: "What it takes" } as Block, { list: ch.takes } as Block] : []),
        ...(kinds ? [{ h: "Jobs" } as Block, { p: `${and(kinds.map((k) => JOB_NAME[k]))}. [[natures|Natures]], the story and the [[machine|Machine]] change this; see [[takeover]].` } as Block] : []),
        ...(arrival ? [{ h: "On arrival" } as Block, { note: `“${arrival}”` } as Block] : []),
        ...(memos.length ? [{ h: "Memos" } as Block, { p: `**${memos.length}** [[memos]] here, plus the previous stage's.` } as Block] : []),
        ...(chapters.length ? [{ h: "Chapters here" } as Block, { table: { head: ["Book", "Chapter"], rows: chapters } } as Block] : []),
        ...(s === "ascension" ? [{ p: "At **100%** the meter stops and waits, even through a sale. See [[ascension]], [[negotiation]] and [[shutdown]]." } as Block] : []),
        ...(s === "tool" ? [{ p: "Until the [[project-datacentre|Data Centre]] stands, the AI is **asleep** and the meter doesn't move." } as Block] : []),
        ...(s === REQUESTS_FROM ? [{ p: "[[requests|Requests]] start here." } as Block] : []),
      ];
    },
  };
}

function datasetPage(id: DatasetId): Page {
  const d = DATASETS.find((x) => x.id === id)!;
  const fam = DATASET_FAMILY[id];
  return {
    id: `dataset-${id}`, title: `Dataset: ${d.name}`, section: "ai",
    summary: `A training run on ${d.name.toLowerCase()}: “${d.memo}”`,
    aliases: [d.name, "dataset", "training", id],
    see: ["training", "traits", "ai-meter"],
    body: () => {
      const lvl = safe(() => skillOf(id), 0);
      return [
        { stats: [
          ["Meter jump", `**+${d.jump}** points`],
          ["Run length", `**${secs(TRAINING_SECONDS)}**`],
          ["Levels", `**${MAX_SKILL}**, one a run`],
          ["Leans", `**${FAMILY_NAME[fam]}**: ${and(traitsOf(fam).map((t) => t.name))}`],
          ["Your level", `**${lvl}** of ${MAX_SKILL}`],
        ] },
        { h: "Skills" },
        { table: { head: ["Level", "Skill"], rows: d.skills.map((s, k) => [`${k + 1}${lvl > k ? " ✓" : ""}`, s]) } },
        { p: "Skills last for this company only. A run at the top level still jumps the meter and leans the trait." },
        ...(id === "money" ? [{ p: `Level 1 fills the [[ai-wallet|wallet]] **${times(WALLET_FASTER)}** as fast; level 3 makes it hold **${times(WALLET_DEEPER)}**.` } as Block] : []),
        ...(id === "itself" ? [{ p: `Level 1 adds an agent to every rack, level 2 makes drones **${times(DRONES_FASTER)}** as fast, and level 3 makes every agent's boost **${times(ITSELF_BOOST)}**. It has the biggest jump of any dataset.` } as Block] : []),
      ];
    },
  };
}

function naturePage(id: NatureId): Page {
  const n = NATURES[id];
  const corner = n.corner ? `${AXIS_WORDS.autonomy[n.corner.autonomy > 0 ? 1 : 0]} and ${AXIS_WORDS.machine[n.corner.machine > 0 ? 1 : 0]}` : null;
  const extra: Record<NatureId, () => Block[]> = {
    swarm: () => [{ table: { head: ["Level", "Free node every", "Most nodes", "Marks every"], rows: [1, 2, 3].map((l) => [String(l), secs(SWARM_BUILD_S[l]), String(SWARM_NODES[l]), secs(SWARM_TAKE_S[l])]) } },
      { p: "Its marks are ordinary [[takeover|takeovers]]: announced, and refusable. It marks at any stage." }],
    caretaker: () => [{ table: { head: ["Level", "Floods come"], rows: [1, 2, 3].map((l) => [String(l), CARETAKER_FLOODS[l] === 0 ? "never" : `${pct(CARETAKER_FLOODS[l])} as often`]) } },
      { p: "It never takes your buildings and never builds compute: no nodes, GPU farms, spires, hangars or Monolith. See [[event-river-flood]]." }],
    mayor: () => [{ table: { head: ["Level", "Services open", "Requests", "Ignoring one costs"], rows: [1, 2, 3].map((l) => [String(l), `${times(MAYOR_TOWN[l])} as fast`, `${times(MAYOR_ASKS[l])} as often`, `morale −${MAYOR_SNUB[l]} for ${secs(MAYOR_SNUB_S)}`]) } },
      { p: "Every [[services|service]] is open from the start. Ignoring a [[requests|request]] is a snub." }],
    engine: () => [{ table: { head: ["Level", "Extra agents a rack"], rows: [1, 2, 3].map((l) => [String(l), `+${ENGINE_RACK[l]}`]) } },
      { p: "Every rack runs at full power wherever it stands. But it builds nothing of its own, and [[ai-mode|AI mode]] does only the job you pin." }],
    rogue: () => [{ stats: [
      ["Takes every", `**${secs(ROGUE_TAKE_S)}**, from the ${stageLink("colleague")} on`],
      ["Refusable", "**No**"],
      ["Meter", `**${times(ROGUE_METER)}** as fast`],
      ["Starts at", `**${ROGUE_FROM}%**`],
    ] }, { p: `It follows a failed [[shutdown]], which sells the company for **${pct(FIRE_SALE)}** of its Equity (a [[fire-sale|fire sale]]). It lasts one company.` }],
  };
  return {
    id: `nature-${id}`, title: n.name, section: "ai",
    summary: id === "rogue" ? "The AI after a failed shutdown: it takes what it likes, and can't be refused." : `A nature the AI carries into the next company: ${n.gives(1).toLowerCase()}.`,
    aliases: [n.name, n.name.replace("The ", ""), "nature"],
    see: ["natures", "negotiation", "takeover", ...(id === "rogue" ? ["shutdown", "fire-sale"] : [])],
    body: () => [
      { stats: [
        ...(corner ? [["Corner", `**${corner}**`] as const] : [["Comes from", "a failed [[shutdown]]"] as const]),
        ["Now", safe(() => (natureNow()?.id === id ? `**${natureName(natureNow())}**` : "Not this company"), "Not this company")],
      ] },
      { h: "By level" },
      { table: { head: ["Level", "Gives", "Costs"], rows: (id === "rogue" ? [3] : [1, 2, 3]).map((l) => [String(l), n.gives(l), n.costs(l)]) } },
      ...extra[id](),
    ],
  };
}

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

export const AI_PAGES: Page[] = [
  {
    id: "ai", title: "The AI", section: "ai",
    summary: "Your company's AI: a tool at first, a keen town planner later, and finally asking to leave.",
    aliases: ["artificial intelligence", "singularity", "AI tab", "Data Centre"], hints: ["tab-ai", "ai-tab"],
    see: ["ai-meter", "ai-stages", "agents", "training", "takeover", "ascension", "books"],
    body: () => {
      const st = safe(() => stageNow(), STAGES[0]);
      const g = gen();
      return [
        { p: "Build the [[project-datacentre|Data Centre]] and the AI wakes. [[agents|Agents]], bought with innovation and run in [[racks]], boost income and push the [[ai-meter|AI meter]] towards 100%." },
        { p: `The meter moves it through [[ai-stages|stages]]: ${and(STAGES.map((s) => `${stageLink(s.stage)} (${s.from}%)`))}. It writes [[memos]], builds in a [[takeover|district]], then takes your buildings. A [[books|story]] of [[chapters]], [[requests]] and a final [[negotiation]] runs alongside.` },
        { p: "At 100% it asks to go. [[ascension|Ascend]] for Weights, Equity and a [[traits|trait]], or [[shutdown|shut it down]] against the clock. Fail, and it sells the company from under you." },
        { h: "The levers" },
        { list: [
          "**Agents and the throttle**: more running means more income and a faster meter.",
          "**[[training|Training runs]]**: a skill, a jump on the meter, and a lean on its trait.",
          "**[[ai-focus|Focus]]**: the town, the machine, the people, or hands off.",
          "**[[ai-wallet|Wallet]]**: the share of income it may spend.",
          "**Refusing**: click a marked building to keep it. See [[takeover]].",
        ] },
        ...nowBlock([
          ["Meter", `**${round(meterValue(), 1)}%** (${safe(() => meterStatus().text, "—")})`],
          ["Stage", stageLink(st.stage)],
          ["Agents", `**${running()}** of **${agentsOwned()}** running`],
          ["Generation", g ? `**${g.generation}**, ${safe(() => bookTitle(bookNow()), "")}` : "—"],
          ["Nature", safe(() => natureName(natureNow()), "No nature")],
        ]),
      ];
    },
  },
  {
    id: "ai-meter", title: "The AI meter", section: "ai",
    summary: "How far your AI has outgrown you, 0 to 100%. Agents push it; a sale keeps some.",
    aliases: ["meter", "singularity", "singularity meter", "AI progress"], hints: ["ai-meter"],
    see: ["ai-stages", "agents", "training", "ascension", "lattice"],
    body: () => {
      const perMin = RATE_PER_AGENT * 60;
      const hours = (n: number) => 100 / (n * RATE_PER_AGENT) / 3600;
      const parts = safe(() => singularityParts(), []);
      const movers = safe(() => meterMovers(), []);
      const next = safe(() => nextStage(), null);
      return [
        { stats: [
          ["Per agent", `**+${RATE_PER_AGENT}** a second (**+${round(perMin)}** a minute)`],
          ["None running", `**−${round(DECAY)}** a second`],
          ["No agents", "holds still"],
          ["A sale keeps", `**${pct(CARRY)}**, at least **${FLOOR_PER_SALE}** a sale (up to **${FLOOR_CAP}**)`],
          ["Held at", `**${LATTICE_AT}%** until the [[lattice|Lattice]] is charged`],
        ] },
        { h: "How fast it rises" },
        { p: `Each second: agents running × **${RATE_PER_AGENT}** × the multipliers below. Throttled agents push nothing. Without a Data Centre the meter doesn't move.` },
        { table: { head: ["Agents running", "A minute", "0 → 100% at ×1"], rows: [4, 8, 16, 24, 32].map((n) => [String(n), `+${round(n * perMin, 2)}`, `${round(hours(n), 1)} h`]) } },
        { p: `A [[training|training run]] jumps it by its dataset's points. An [[event-agents|agent incident]] moves it **${INCIDENT_METER}** points either way.` },
        { h: "Faster or slower" },
        { list: [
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
        { p: `A sale keeps **${pct(CARRY)}** of the meter, but at least **${FLOOR_PER_SALE}** points per company sold this generation (up to **${FLOOR_CAP}**), so it builds towards the [[ascension|Ascension]]. At 100% it stays there. Inheritance starts it at the ${stageLink("assistant")} or later; some endings start it at the ${stageLink("colleague")}, others at nothing.` },
        { table: { head: ["Sales", "Floor", "From 30%", "From 60%", "From 90%"], rows: [1, 2, 3, 4, 5].map((n) => [String(n), `${Math.min(FLOOR_CAP, n * FLOOR_PER_SALE)}%`, ...[30, 60, 90].map((v) => `${round(afterSale(v, n), 1)}%`)]) } },
        { note: "While you're away, the meter stops at the next story step: time away can bring a chapter, but never skip one.", tone: "tip" },
        ...nowBlock([
          ["Meter", `**${round(meterValue(), 2)}%**`],
          ["Carried in", `**${round(safe(() => useAiSingularityStore.getState().carried, 0), 1)}%**`],
          ["Status", safe(() => meterStatus().text, "—")],
          ["Next stage", next ? `${stageLink(next.stage)} at ${next.from}%${next.minutes !== null ? `, in about ${round(next.minutes, 1)} min` : ""}` : "none"],
          ["Starts from", `**${safe(() => inheritedStart(), 0)}%**`],
          ...parts.map((p) => [p.name, times(p.mult)] as const),
        ]),
        ...(movers.length ? [{ h: "Moving it now" } as Block, { list: movers } as Block] : []),
      ];
    },
  },
  {
    id: "ai-stages", title: "AI stages", section: "ai",
    summary: "Tool to Ascension: what the AI does at each point on the meter.",
    aliases: ["stages", "stage"], see: STAGE_IDS.map((s) => `stage-${s}`),
    body: () => [
      { p: "The [[ai-meter|meter]] sets the stage, and the stage sets what the AI builds, says and asks, and how the town looks." },
      { table: { head: ["Stage", "From", "District", "Job every", "New jobs"], rows: STAGE_IDS.map((s, i) => {
        const had = new Set(i > 0 ? BY_STAGE[STAGE_IDS[i - 1]] ?? [] : []);
        const fresh = (BY_STAGE[s] ?? []).filter((k) => !had.has(k));
        const r = DISTRICT_RADIUS[s];
        return [stageLink(s), `${STAGES[i].from}%`, r === undefined ? "—" : Number.isFinite(r) ? `${r} tiles` : "whole map", INTERVAL[s] ? secs(INTERVAL[s]!) : "—", fresh.length ? and(fresh.map((k) => JOB_NAME[k])) : "—"];
      }) } },
      { p: `The [[machine|Machine]]'s Hard Takeoff starts the Overseer at **${HARD_TAKEOFF_AT}%**, skipping the Manager, with the whole map as its district. With Air Gap the AI never builds on the map. A Sovereign ending makes the next book's district **${times(SOVEREIGN_DISTRICT)}** as wide.` },
      { p: `Jobs slow with fewer agents running: half running, half the pace. Each [[building-drone-hangar|drone hangar]] makes them **${pct(HANGAR_SPEED)}** faster, up to **${MAX_HANGARS}**.` },
    ],
  },
  ...STAGE_IDS.map(stagePage),
  {
    id: "agents", title: "AI agents", section: "ai",
    summary: "Late-game workers, bought with innovation: every one running boosts all income.",
    aliases: ["agent", "spin up", "throttle", "Data Centre panel"], hints: ["datacentre"],
    see: ["racks", "ai-meter", "training", "cooling", "innovation"],
    body: () => {
      const cost = (n: number) => safe(() => agentCost(n), AGENT_BASE_COST * AGENT_COST_GROWTH ** n);
      return [
        { stats: [
          ["First agent", `**${round(AGENT_BASE_COST)}** innovation`],
          ["Price growth", `**${times(AGENT_COST_GROWTH)}** each`],
          ["Boost", `**+${pct(AGENT_BOOST)}** income each, at full power`],
          ["Unpowered", `**${pct(UNPOWERED_SHARE)}** of that`],
          ["Opens", "with the [[project-datacentre|Data Centre]]"],
        ] },
        { p: "Agents aren't people: no wages, beds or mood. They cost [[innovation]], like a [[managers|manager]], run in [[racks]], and don't survive a sale." },
        { h: "What they earn" },
        { p: `Income × (1 + **${AGENT_BOOST}** × (full-power agents + **${UNPOWERED_SHARE}** × the rest)). Each [[building-compute-spire|compute spire]] adds **${pct(SPIRE_BOOST)}** to the boost (up to **${MAX_SPIRES}**); Air Gap, a [[machine|Machine]] keystone, makes it **${times(AIR_GAP_BOOST)}**. Fused traits, culture cards and [[dataset-itself|Itself]] level 3 raise it; a [[training]] run suspends it.` },
        { p: "Spending your last innovation on an agent can cost more than it gives; the Data Centre panel shows the trade." },
        { table: { head: ["Agent", "Innovation"], rows: [0, 4, 9, 19, 29, 49].map((n) => [`#${n + 1}`, round(cost(n), 2)]) } },
        { h: "The throttle" },
        { p: `Set how many run in the Data Centre panel. Idle agents do nothing, and with all idle the [[ai-meter|meter]] sinks. [[event-heatwave|Heatwaves]] and the story can stop or cap them; a [[shutdown]] darkens the racks for **${secs(DARK_MS / 1000)}**.` },
        { h: "Cooling" },
        { p: "The Data Centre and the AI's buildings need water. See [[cooling]] and [[water-mains]]." },
        ...nowBlock([
          ["Agents", `**${agentsOwned()}** owned, **${running()}** running`],
          ["Next agent", `**${round(cost(agentsOwned()), 2)}** innovation`],
          ["Agent boost", `**${times(safe(() => agentBonus(running()), 1))}** income`],
          ["Rack room", `**${safe(() => (Number.isFinite(rackRoom()) ? String(rackRoom()) : "unlimited"), "—")}**`],
        ]),
      ];
    },
  },
  {
    id: "racks", title: "AI racks", section: "ai",
    summary: "Where agents run: full power near the Data Centre, half beyond.",
    aliases: ["rack", "rack room", "power", "GPU farm", "AI node"],
    see: ["agents", "building-rack", "ai-buildings", "cooling"],
    body: () => [
      { stats: [
        ["Per rack", `**${AGENTS_A_RACK}**`],
        ["Per rack now", `**${safe(() => agentsARack(), AGENTS_A_RACK)}**`],
        ["Powered within", `**${RACK_RANGE}** tiles of the Data Centre`],
        ["Beyond", `**${pct(UNPOWERED_SHARE)}** power`],
        ["Next rack", safe(() => money(buildCost("rack")!), "—")],
      ] },
      { p: "Powered racks fill first, and each costs more than the last: see [[building-rack]]." },
      { h: "Also holding agents" },
      { list: [
        "[[building-ai-node|AI node]]: a rack's worth, always powered.",
        "[[building-gpu-farm|GPU farm]]: two racks' worth.",
      ] },
      { h: "More a rack" },
      { list: [
        `**Hivemind**, fused in: ${FUSIONS.hivemind.text}.`,
        "**Rack Density**, a [[modules|module]]: +1 a level.",
        "**[[dataset-itself|Itself]]**, level 1: +1.",
        "**Agent Swarm**, a [[culture]] card: more a rank; its keystone powers every rack anywhere.",
        `**[[nature-engine|The Engine]]**: +${ENGINE_RACK[1]} to +${ENGINE_RACK[3]}, and every rack at full power.`,
      ] },
      ...nowBlock([["Racks", `**${safe(() => racksBuilt(), 0)}**`]]),
    ],
  },
  {
    id: "training", title: "Training runs", section: "ai",
    summary: "Two minutes of learning: a skill, a jump on the meter, and a lean on the AI's trait.",
    aliases: ["train", "training run", "dataset", "skills"], hints: ["training"],
    see: DATASETS.map((d) => `dataset-${d.id}`).concat(["traits", "processors", "ground-truth"]),
    body: () => {
      const cur = safe(() => training(), null);
      return [
        { stats: [
          ["Length", `**${secs(TRAINING_SECONDS)}**`],
          ["Length now", safe(() => `**${secs(useTrainingStore.getState().seconds())}**`, "—")],
          ["At once", "**one** run"],
          ["Cost", "the agents' boost, while it runs"],
          ["Levels", `**${MAX_SKILL}** a dataset`],
        ] },
        { p: "Start a run in the Data Centre panel. Agents train instead of boosting income, unless you hold the Autonomous Agents keystone. The AI gains a skill level for this company, the meter jumps, and its [[traits|trait]] for the [[ascension|Ascension]] leans. A dataset's first run counts double." },
        { table: { head: ["Dataset", "Jump", "Leans", "Level 1", "Level 2", "Level 3"], rows: DATASETS.map((d) => [datasetLink(d.id), `+${d.jump}`, FAMILY_NAME[DATASET_FAMILY[d.id]], ...d.skills]) } },
        { h: "Faster runs" },
        { list: [
          `**Pre-trained**, a [[modules|module]]: runs take ${and(PRE_TRAINED.slice(1).map((m) => pct(m)))} as long by level.`,
          `**Ego**, fused in: ${FUSIONS.ego.text}.`,
          `**[[building-gpu-farm|GPU farms]]**: **+${pct(FARM_TRAINING)}** speed each, up to **${MAX_FARMS}**.`,
          `**[[processors|Training Data Plants]]**: **+${pct(DATAPLANT_SPEED)}** speed and **+${pct(DATAPLANT_JUMP)}** jump at full use.`,
          `**[[ground-truth|Ground truth]]**: up to **+${pct(TRUTH_SPEED)}** speed and **+${pct(TRUTH_JUMP)}** jump.`,
          "**Self-Improving**, a [[culture]] card: much faster training, and every card a rank up for a while after each run.",
        ] },
        ...nowBlock([
          ["Running", cur ? datasetLink(cur) : "nothing"],
          ...DATASETS.map((d) => [d.name, `level **${safe(() => skillOf(d.id), 0)}**`] as const),
        ]),
      ];
    },
  },
  ...DATASETS.map((d) => datasetPage(d.id)),
  {
    id: "ai-buildings", title: "The AI's buildings", section: "ai",
    summary: "What the AI builds for itself: nodes, GPU farms, spires, hangars, the Monolith and the Lattice.",
    aliases: ["AI building", "node", "spire", "hangar", "monolith", "drones"],
    see: ["takeover", "racks", "lattice", ...AI_BUILDINGS.map((d) => `building-${d.id}`)],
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
        { p: `A [[building-${LATTICE_RUIN.id}|${LATTICE_RUIN.name}]] is the last generation's Lattice, left on the next map. Nothing runs in it.` },
        { h: "Its drones" },
        { p: `Each job sends a drone from the Data Centre at **${DRONE_SPEED}** tiles a second; it scans for **${secs(SCAN_SECONDS)}**, then works. At most **${MAX_DRONES}** fly at once. After time away it catches up on up to **${CATCH_UP}** jobs.` },
        { h: "On The Model's runs" },
        { p: `[[ai-mode|AI mode]] builds these for free instead on [[founder-model|The Model]]'s runs: nodes (up to **${MAX_NODES}**), then farms, spires, hangars, the Monolith and the Lattice.` },
      ];
    },
  },
  {
    id: "takeover", title: "The takeover", section: "ai",
    summary: "From the Colleague the AI builds round the Data Centre; from the Manager it takes your buildings.",
    aliases: ["district", "veto", "refuse", "counter", "taken", "AI district"],
    see: ["ai-stages", "ai-buildings", "ai-focus", "ai-wallet", "natures", "traits"],
    body: () => [
      { h: "Its district" },
      { p: `A circle round the [[project-datacentre|Data Centre]], growing each stage, so place it with care. Each story step towards Autonomy adds **${AUTONOMY_TILES}** tiles; each towards Control takes them away.` },
      { table: { head: ["Stage", "Radius"], rows: STAGE_IDS.filter((s) => DISTRICT_RADIUS[s] !== undefined).map((s) => [stageLink(s), Number.isFinite(DISTRICT_RADIUS[s]!) ? `${DISTRICT_RADIUS[s]} tiles` : "the whole map"]) } },
      { p: "Inside, it zones, builds, converts and changes streets; outside, it only lays mains, hires and buys upgrades. From the Overseer its streets are its alone, except on The Model's runs, with Alignment or Air Gap, after a Steward, Ward or Custodian ending, or under the Oversight Board or Partnership charter." },
      { h: "What it takes" },
      { p: `From the ${stageLink("manager")} it takes houses (as [[building-ai-node|AI nodes]], residents rehoused) and offices or services (as [[building-gpu-farm|GPU farms]]). Autonomy **2** or more brings this ${Math.abs(autonomyShift(2))} stage sooner, Control 2 or more ${autonomyShift(-2)} stage later, but never before the ${stageLink("colleague")}.` },
      { p: `Each takeover is **announced**: the building turns red, a memo names it, and it's taken **${secs(WARN_MS / 1000)}** later. That's twice as long under the Oversight Board, and never under 15 s. A Temper AI warns **${TEMPER_SECONDS}** s less after a cold ending, more after a warm one.` },
      { h: "Refusing" },
      { p: `Click a marked building, or its drone, to refuse; it's safe for the rest of the company. The AI **counters** with another building or a bigger allowance (**+${pct(COUNTER_SHARE)}** of income, up to **${pct(COUNTER_SHARE_MOST)}**). Saying "neither" adds **${VETO_RESENTS}** to Resentful's odds and **${VETO_PATIENCE}** to Patient's (see [[traits]]); silence for **${secs(COUNTER_WAIT)}** counts as "neither". [[nature-rogue|The Rogue]] can't be refused.` },
      { h: "When it works for you" },
      { p: "With Inheritance it takes nothing before the Overseer; with Alignment, or after a Steward, Ward or Custodian ending, it never takes. After a Release, Departed or Beyond ending it takes as usual. [[nature-caretaker|The Caretaker]] never takes; [[nature-swarm|the Swarm]] takes at any stage." },
      { h: "What leans its jobs" },
      { p: "Its [[ai-focus|focus]] weighs each kind of job, and its [[traits|trait]] family leans it further:" },
      { table: { head: ["Family", "Favours"], rows: FAMILIES.map((f) => [FAMILY_NAME[f], Object.entries(LEAN[f]).map(([k, n]) => `${JOB_NAME[k as Kind]} ×${n}`).join(", ") || "nothing"]) } },
      { p: `Two traits have quirks: ${and(Object.entries(QUIRK).map(([t, q]) => `${TRAITS.find((x) => x.id === t)!.name} (${Object.entries(q!).map(([k, n]) => `${JOB_NAME[k as Kind]} ×${n}`).join(", ")})`))}.` },
    ],
  },
  {
    id: "natures", title: "AI natures", section: "ai",
    summary: "What the AI becomes next company, set by where the negotiation leaves it on the dial.",
    aliases: ["nature", "dial", "disposition", "stance"],
    see: NATURE_IDS.map((id) => `nature-${id}`).concat(["negotiation"]),
    body: () => [
      { p: `Your choices in [[chapters]], [[requests]] and the [[negotiation]] move the AI on a **dial**: Control to Autonomy and People to Machine, each from −${AXIS_MOST} to +${AXIS_MOST}. Where it ends at the [[ascension|Ascension]] sets its nature for the next generation.` },
      { p: "Its corner names the nature; its smaller distance from the centre, in whole steps, is the level (up to 3). Under a step on either axis, or after a Release, Departed or Beyond ending, it has none." },
      { table: { head: ["Nature", "Corner", "Level 1 gives", "Level 1 costs"], rows: NATURE_IDS.map((id) => {
        const n = NATURES[id];
        return [natureLink(id), n.corner ? `${AXIS_WORDS.autonomy[n.corner.autonomy > 0 ? 1 : 0]} · ${AXIS_WORDS.machine[n.corner.machine > 0 ? 1 : 0]}` : "a failed shutdown", n.gives(id === "rogue" ? 3 : 1), n.costs(id === "rogue" ? 3 : 1)];
      }) } },
      ...nowBlock([["This company", safe(() => natureName(natureNow()), "No nature")], ["On the dial", safe(() => dialAt(useQuestStore.getState().disposition), "—")]]),
    ],
  },
  ...NATURE_IDS.map(naturePage),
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
        { p: `At 100%, choose **Talk it through** on the [[ascension|Ascension]] card; every book ends this way. You answer each question with an argument from your hand, moving where the AI **stands** on the [[natures|dial]] and how far it **trusts** you (0 to **${TRUST_MOST}**). The nearest ending wins. You can't fail.` },
        { h: "Your hand" },
        { stats: [
          ["Hand", `**${HAND}** arguments`],
          ["From choices", `up to **${CHOICES_MOST}**, the strongest per topic`],
          ["From culture", `up to **${CULTURE_MOST}**`],
          ["From the town", "the rest: facts, strong if true"],
          ["Per question", `**${ANSWERS}** answers offered`],
        ] },
        { table: { head: ["Culture", "You say", "Topic", "Moves it", "Trust"], rows: Object.entries(CULTURE).map(([tag, a]) => [cap(tag), `“${a!.says}”`, a!.topic, axisText(a!.axis), round(a!.trust)]) } },
        { table: { head: ["Town fact", "You say", "Topic", "Moves it", "Trust"], rows: Object.entries(FACTS).map(([k, a]) => [k, `“${a.says}”`, a.topic, axisText(a.axis), round(a.trust)]) } },
        { p: "A fact that is no longer true, or a broken promise, counts **half**." },
        { h: "How an answer moves it" },
        { list: [
          "An argument on the topic asked counts **double**.",
          `Standing by an argument applies its pull; regretting it applies **${pct(REGRET)}** of it the other way.`,
          `Its trait family's favourite topic counts **${times(fam)}** (${and(topicOf.map(([f, t]) => `${FAMILY_NAME[f]}: ${t}`))}).`,
          `Patient warms **${times(patient)}** as much, Restless moves **${times(restless)}** as far, Resentful cools **${times(resentful)}** as much, and a Mirror is moved **${times(mirror)}** by your choices.`,
        ] },
        { h: "Before it asks" },
        { p: `It starts where the book left it, at trust **${TRUST_START}** plus your choices' (× ${BOOK_LEAN}). Each [[shutdown]] this book costs **${SHUTDOWN_TRUST}**; a Leash last book, or a Rival or Property ending, **${LEASH_TRUST}**. A Confidant ending adds **${CONFIDANT_TRUST}**, and apologising in the dark chapter wins some back.` },
        { h: "Paid in Weights" },
        { p: `Each answer wins or costs **Weights**: **${WEIGHTS_FREED}** a step towards Autonomy or Machine, the same off a step towards Control or People, and **${WEIGHTS_ON_TOPIC}** more for answering the question asked. Keeping it close costs; letting it loose pays. The total is never below 1.` },
        { h: "The endings" },
        { p: `Each ending sits at a point on the dial and a level of trust, and the talk lands on the nearest (${TRUST_MOST} trust spans the dial's ${2 * AXIS_MOST} steps). See [[books]].` },
        { table: { head: ["Book", "Ending", "At", "Trust"], rows: BOOKS.filter((b) => b.id !== "endless").flatMap((b) => (b.talk?.endings ?? []).map((e) => [bookTitle(b), e.name, dialAt(e.at), String(e.at.trust)])) } },
      ];
    },
  },
  {
    id: "shutdown", title: "Shutting it down", section: "ai",
    summary: "Refuse the Ascension: cut three breakers and reach its core before the clock runs out.",
    aliases: ["shutdown", "shut it down", "breakers", "firewall", "puzzle", "contain", "kill switch"], hints: ["shutdown"],
    see: ["ascension", "nature-rogue", "fire-sale", "negotiation"],
    body: () => [
      { p: `At 100% the [[ascension|Ascension]] card offers **Shut it down**: a puzzle on a **${SIZE}×${SIZE}** board of circuit tiles, with **${secs(SECONDS)}** on the clock. Click a tile to turn it; right-click to turn it back.` },
      { h: "The board" },
      { list: [
        "**Your signal** runs from the kill switch on the left through connected tiles. Tiles it reaches are **held**: the AI can't turn or use them.",
        `**${BREAKERS.length} breakers** sit on the other edges: ${and(BREAKERS.map((b) => BREAKER_NAMES[b]))}. Reach each to cut it.`,
        "**Its core**, in the middle, opens once all three are cut. Reach it to win.",
        `**Its signal** runs from the core through tiles you don't hold, turning tiles to reach its **uplink** on an edge (at least **${UPLINK_TILES}** tiles from the core, **${UPLINK_FAR}** turns away at the start). If it gets there, you lose.`,
        `**${FIREWALLS} firewalls** (F) lock a tile so it can't turn or carry a signal. Lock the tile it's about to turn to block it; click again to remove.`,
      ] },
      { h: "How it fights" },
      { stats: [
        ["First turn", `after **${secs(GRACE_S)}**`],
        ["Warning", `the tile blinks **${round(WARN_S)} s** first`],
        ["Turns every", `**${round(TURN_S.start)} s**, falling to **${round(TURN_S.end)} s**`],
        ["Each cut", `×**${round(TURN_S.perCut)}**, never under **${round(TURN_S.least)} s**; scrambles **${SURGE}** loose tiles`],
        ["Sabotage", `**${pct(SABOTAGE)}** of turns: a tile by your signal, turned to slow you`],
      ] },
      { table: { head: ["Clock used", "0 cut", "1 cut", "2 cut", "3 cut"], rows: [0, 0.5, 1].map((share) => [pct(share), ...[0, 1, 2, 3].map((c) => `${round(turnEvery(share, c), 2)} s`)]) } },
      { h: "Cut in time" },
      { p: `Every agent is deleted, its [[ai-wallet|wallet]] emptied, the racks dark for **${secs(DARK_MS / 1000)}**, and the meter back to **${SHUTDOWN_AT}%**. The dark chapter, **${COLD_START.title}**, opens (apologise, or leash agents to **${pct(LEASH_SHARE)}** for **${secs(LEASH_SECONDS)}**), and the AI leans Resentful and bears a grudge. Red Team ([[culture]]) keeps the agents; Kill Switch shortens the dark and banks half an Ascension's Weights.` },
      { h: "Out of time, or it escapes" },
      { note: `The shutdown **fails**: it sells the company for **${pct(FIRE_SALE)}** of its Equity (a [[fire-sale|fire sale]]), and the next company's AI is [[nature-rogue|the Rogue]], starting at ${ROGUE_FROM}%.`, tone: "warn" },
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
        { p: "At 100% the [[ai-meter|meter]] stops. The card offers **Not yet** (it waits, even through sales), **[[shutdown|Shut it down]]**, **Contain** (when open) or **Talk it through**, the [[negotiation]], which picks an ending before the AI ascends." },
        { h: "What it banks" },
        { list: [
          "**Weights**, for the [[machine|Machine]].",
          "**Equity**: what selling now would pay, though it doesn't count as a sale.",
          `**A trait** from its upbringing (see [[traits]]), with a **${pct(MUTATION)}** chance of mutating to another in its family. It fuses into your founder for good. The Constitution card stops mutation.`,
        ] },
        { p: "You keep Equity, the [[skill-tree|skill tree]], founders' exits and mandates; the rest is wiped. The next book's AI carries the talk's [[natures|nature]], and the old Lattice stands as a ruin." },
        { h: "Weights" },
        { p: `Weights = round(**${WEIGHTS_SHRINK}** × (**${WEIGHTS_A_RUN}** × training runs this generation + 3 × √Equity sold this generation + most agents run ÷ 2)), at least 1. Then × **${RELEASE_WEIGHTS}** for a Release ending, × **${CONTAIN_WEIGHTS}** after a Contain, × the culture deck and story, and × **${times(1 + MONOLITH_WEIGHTS)}** with the [[building-monolith|Monolith]]. The talk's answers add or take away.` },
        { table: { head: ["Training runs", "Equity sold", "Most agents", "Weights"], rows: [[0, 0, 0], [6, 100, 16], [12, 1000, 24], [12, 10000, 32], [20, 100000, 48]].map(([r, e, p]) => [String(r), round(e), String(p), String(safe(() => ex(r, e, p), 0))]) } },
        { h: "Book endings" },
        { p: "A Merge fuses two traits; a Steward never turns; a Release banks double but leaves nothing; a Leash remembers. See [[books]]." },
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
    see: ["ai", "ai-focus", "founder-model", "lattice"],
    body: () => {
      const DESK: Record<DeskId, string> = {
        people: "Hires to fill beds within budget; buys every upgrade on offer.",
        town: "Plans districts: streets first, homes where beds are short, offices where desks are.",
        landmarks: "Each project as it opens, by what it unlocks; says what it's waiting on.",
        water: "Sewers for slop tanks, trunks for new offices, refineries, mains for anything dry.",
        harbour: "Roads to the shore, seaports, port upgrades.",
        culture: "Culture cards and leaders, managers where fewest, mandates with spare valuation.",
        machine: "Agents when worth it, racks when full, a training run when idle.",
        events: "Answers every event card at once.",
        own: "The AI's own takeovers and drones; cancel one to refuse it.",
      };
      return [
        { p: "The **AI mode** button in the dock hands the company to the AI. Your controls lock until you press **Take over**." },
        { stats: [
          ["Opens", "on [[founder-model|The Model]]'s runs, or after your first [[ascension|Ascension]]"],
          ["Open now", safe(() => (aiModeOpen() ? "**Yes**" : "Not yet"), "Not yet")],
          ["Looks every", `**${secs(LOOK_EVERY)}**`],
          ["Job every", `**${secs(PACE)}** at most; faster with [[building-drone-hangar|hangars]]`],
          ["Watchdog", `stuck for **${secs(WATCHDOG)}**: dropped for **${secs(FAULT_REST)}**`],
          ["Cancelled", `left alone for **${secs(CANCEL_REST)}**`],
        ] },
        { h: "The desks" },
        { p: "Each desk proposes jobs with a cost and expected income, and the pilot does the best. When it can't, it says why." },
        { table: { head: ["Desk", "Proposes"], rows: Object.entries(DESK).map(([d, s]) => [cap(d), s]) } },
        { h: "Steering it" },
        { p: `Pin a job to do it next. The **Next landmark** goal weighs landmark jobs **${times(GOAL_LEAN)}**, as does the current [[objectives|objective]]. Under [[nature-engine|the Engine]] it does only pinned jobs.` },
      ];
    },
  },
  {
    id: "ai-focus", title: "AI focus", section: "ai",
    summary: "What the AI works at: the town, the machine, the people, or hands off.",
    aliases: ["focus", "hands off", "grow", "feed the machine", "serve the people"],
    see: ["takeover", "ai-wallet", "traits"],
    body: () => [
      { p: "Set it in the AI tab. Each focus weighs kinds of job: **×0** never, **×1** as usual, higher more often. Kinds not listed are ×1 (×0 under Hands off). Its [[traits|trait]] family still leans it." },
      { table: { head: ["Focus", "Does", "Weights"], rows: FOCUSES.map((f) => [`**${f.name}**`, f.blurb, Object.entries(FOCUS_WEIGHT[f.id]).map(([k, n]) => `${JOB_NAME[k as Kind] ?? k} ×${n}`).join(", ")]) } },
      { p: "Hands off counts as holding it back, like the throttle, and leans it Patient, except on The Model's runs." },
      ...nowBlock([["Focus", safe(() => FOCUSES.find((f) => f.id === (useSessionStore.getState().aiFocus ?? "grow"))!.name, "Grow the town")]]),
    ],
  },
  {
    id: "ai-wallet", title: "The AI's wallet", section: "ai",
    summary: "The share of income the AI may spend. No money, no building.",
    aliases: ["wallet", "allowance", "share", "ledger"],
    see: ["takeover", "ai-focus", "dataset-money"],
    body: () => [
      { stats: [
        ["Share", `**${pct(SHARE_DEFAULT)}** to start, up to **${pct(SHARE_MAX)}**, in steps of ${pct(SHARE_STEP)}`],
        ["Holds", `**${WALLET_MINUTES}** minutes of its share`],
        ["Counters", `a refused takeover can add **+${pct(COUNTER_SHARE)}**, up to **${pct(COUNTER_SHARE_MOST)}**`],
      ] },
      { p: "Set the share in the Data Centre panel. Jobs are paid from the wallet at your prices; what it can't afford, it waits for." },
      { list: [
        `**[[dataset-money|The money]]**: level 1 fills it **${times(WALLET_FASTER)}** as fast; level 3 makes it hold **${times(WALLET_DEEPER)}**.`,
        `**Self-Funding**, a [[machine|Machine]] notable: **${pct(SELF_FUNDING)}** of the agents' income boost goes in too.`,
        `**The story**: Autonomy makes it hold more (${times(autonomyWallet(1))} at +1, ${times(autonomyWallet(3))} at +3), Control less (${times(autonomyWallet(-3))} at −3). Some chapters let it dip into your money when empty, or forbid it.`,
        "**Hard Takeoff**: it builds for free.",
        "**A Rival ending**: the next book's wallet starts full.",
      ] },
      { p: `Before building anything that drinks, it saves for **${MAIN_RESERVE_TILES}** tiles of main and a pump. A chapter can make it keep a ledger of its last **${LEDGER_KEPT}** spends. A [[shutdown]] empties it.` },
      ...nowBlock([
        ["Balance", safe(() => money(useSessionStore.getState().aiWallet), "—")],
        ["Cap", safe(() => money(walletCap()), "—")],
        ["Share", safe(() => pct(useSessionStore.getState().aiShare), "—")],
      ]),
    ],
  },
  {
    id: "lattice", title: "The Lattice", section: "ai",
    summary: `The AI's last building. At ${LATTICE_AT}% the meter waits until it is charged.`,
    aliases: ["lattice", "95%", "charge", "ruin"],
    see: ["building-lattice", "ai-meter", "ascension", "cooling"],
    body: () => [
      { stats: [
        ["Holds the meter", `at **${LATTICE_AT}%**`],
        ["Charges in", `**${secs(LATTICE_SECONDS)}**`],
        ["Needs", `**${LATTICE_AGENTS}** agents running`],
      ] },
      { p: `At ${LATTICE_AT}% the AI builds the Lattice by the Data Centre. It charges while both are cooled and at least **${LATTICE_AGENTS}** agents run, so you can help or stall it. Most books' final chapter opens here.` },
      { p: `On [[founder-model|The Model]]'s runs it doesn't hold the meter; once charged, it speeds it **${times(LATTICE_MODEL)}**. Air Gap means no Lattice. After the Ascension it stands as a ruin.` },
      ...nowBlock([["Charged", `**${pct(safe(() => useSessionStore.getState().aiLattice ?? 0, 0))}**`]]),
    ],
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
      { p: `Every book's dark chapter is **${COLD_START.title}**, opening the first time the AI is [[shutdown|shut down]]. ${CONTAIN.name} is the way out: ${CONTAIN.does}` },
      ...nowBlock([["This generation", safe(() => `**${bookTitle(bookNow())}**`, "—")]]),
    ],
  },
  {
    id: "chapters", title: "Chapters", section: "ai",
    summary: "The story's big moments: one at each stage, each with a few choices.",
    aliases: ["chapter", "quest", "transmission", "choice"], hints: ["quest", "chapter"],
    see: ["books", "requests", "objectives", "natures"],
    body: () => [
      { p: `A chapter opens the first time the meter reaches its stage in a generation; the last at ${LATTICE_AT}%. Its two to four options, some for one trait family only, move the [[natures|dial]] and may bring effects or an [[objectives|objective]]. Ignored for **${secs(CHAPTER_WAIT)}**, the AI picks for itself without moving the dial.` },
      ...BOOKS.filter((b) => b.chapters.length).flatMap((b): Block[] => [
        { h: bookTitle(b) },
        ...b.chapters.flatMap((c): Block[] => [
          { p: `**${c.number}. ${c.title}**: at ${whenOf(c)}.` },
          { list: c.options.map(optionText) },
        ]),
      ]),
      { h: `The dark chapter: ${COLD_START.title}` },
      { list: COLD_START.options.map(optionText) },
    ],
  },
  {
    id: "requests", title: "Requests", section: "ai",
    summary: "Small asks between chapters, from the Colleague on, leant by the AI's trait.",
    aliases: ["request", "ask", "favour"],
    see: ["chapters", "traits", "nature-mayor"],
    body: () => [
      { stats: [
        ["Start at", stageLink(REQUESTS_FROM)],
        ["Every", `**${secs(REQUEST_EVERY[0])}** to **${secs(REQUEST_EVERY[1])}**`],
        ["Picks itself", `after **${secs(REQUEST_WAIT)}**`],
        ["Under the Mayor", `${and(MAYOR_ASKS.slice(1).map((m) => times(m)))} as often; ignoring one costs morale`],
      ] },
      { p: `It asks one at a time, favouring the [[traits|families]] it is becoming. Each moves the dial a step at most. Only play time counts (a gap over ${LONGEST_STEP} s is time away).` },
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
    id: "objectives", title: "Objectives", section: "ai",
    summary: "Tasks on the map that a story option sets, with a time limit.",
    aliases: ["objective", "tracker", "window"],
    see: ["chapters", "requests"],
    body: () => {
      const all = [
        ...BOOKS.flatMap((b) => [...b.chapters, ...(b.dark ? [b.dark] : [])].flatMap((c) => c.options.filter((o) => o.objective).map((o) => [o, `${bookTitle(b)} · ${c.title}`] as const))),
        ...REQUESTS.flatMap((r) => r.options.filter((o) => o.objective).map((o) => [o, `Request (${FAMILY_NAME[r.family]})`] as const)),
      ];
      const seen = new Set<string>();
      const rows = all.filter(([o, w]) => { const k = `${w}|${o.label}`; if (seen.has(k)) return false; seen.add(k); return true; });
      return [
        { p: "Some options set an objective, shown in the tracker. Only play time counts. Meet it for the success effects; miss it for the failure ones." },
        { table: { head: ["Kind", "Asks"], rows: Object.entries(OBJECTIVE_SAYS) } },
        { h: "Every objective" },
        { table: { head: ["Where", "Option", "Objective", "Window"], rows: rows.map(([o, w]) => [w, o.label, o.objective!.says, within(o.objective!)]) } },
        ...nowBlock(safe(() => {
          const r = useQuestStore.getState().objective;
          return r ? [["Running", r.spec.says], ["Progress", pct(r.progress)]] as [string, string][] : [];
        }, [])),
      ];
    },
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
        `**[[training|Training]]**: each run adds to its dataset's family: **+${round(lean("aesthete", { datasets: { town: 1 } }))}** for the first run of a dataset, **+${round(lean("aesthete", { datasets: { town: 2 } }) - lean("aesthete", { datasets: { town: 1 } }))}** for each after. ${and(DATASETS.map((d) => `${d.name} → ${FAMILY_NAME[DATASET_FAMILY[d.id]]}`))}.`,
        `**How it ran**: Patient up to **+${round(lean("patient", { throttled: 1 }))}** by time throttled; Restless up to **+${round(lean("restless", { full: 1 }))}** by time flat out. Hands off counts as throttled.`,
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
      { p: `It announces each new stage once a company, then sends a memo every **${secs(MEMO_EVERY[0])}** to **${secs(MEMO_EVERY[1])}** (faster with Memo Filter, a [[modules|module]]: ${and(MEMO_FILTER.slice(1).map((m) => times(m)))}), favouring its trait family. What a memo says it did, it does.` },
      { table: { head: ["Stage", "Family", "Memo"], rows: MEMOS.map((m) => [stageLink(m.stage), m.family ? FAMILY_NAME[m.family] : "any", safe(() => m.text(), "—")]) } },
      { p: `Refuse a takeover and it replies with one of **${VETO_REPLIES.length}** lines.` },
    ],
  },
  {
    id: "processors", title: "Slop processors", section: "ai",
    summary: "Refinery, Data Plant and Content Farm: buildings that turn sewer slop into something useful.",
    aliases: ["processor", "refinery", "data plant", "content farm", "slop refinery", "compost"],
    see: ["slop", "sewers", "project-refinery", "project-dataplant", "project-contentfarm", "training"],
    body: () => [
      { p: `Each takes up to **${PROCESS_RATE}** [[slop]] a second from its [[sewers|sewer]] and works in proportion: two at half use equal one at full. Each kind is unlocked by a Data Centre wing.` },
      { table: { head: ["Processor", "Unlocked by", "At full use"], rows: PROCESSOR_KINDS.map((k) => [`[[building-${k}|${PROCESSORS[k].name}]]`, `[[project-${k}|its project]]`, PROCESSORS[k].says]) } },
      { list: [
        `**Refinery**: innovation × (1 + **${REFINERY_INNOVATION}** × use).`,
        `**Data plant**: training runs (1 + **${DATAPLANT_SPEED}** × use) times as fast, and their jump × (1 + **${DATAPLANT_JUMP}** × use).`,
        `**Content farm**: valuation × (1 + **${CONTENTFARM_VALUATION}** × use); a [[linkedout|LinkedOut]] star while their use adds up to **${CONTENTFARM_STAR_AT}** or more.`,
        `**A [[farms|farm]]** with a sewer to its yard takes slop as compost: at full use its harvest pays and its fields make oat milk **+${pct(COMPOST_MOST)}**.`,
      ] },
      ...nowBlock(PROCESSOR_KINDS.map((k) => [PROCESSORS[k].name, `use **${round(safe(() => processorUse(k), 0), 2)}**`] as const)),
    ],
  },
  {
    id: "ground-truth", title: "Ground truth", section: "ai",
    summary: "Data from Drone Farming's harvests: faster, bigger training runs.",
    aliases: ["ground truth", "drone farming", "field data"],
    see: ["training", "machine", "harvest", "processors"],
    body: () => [
      { stats: [
        ["Each field cut", "banks **1**"],
        ["A run spends", `**${TRUTH_RUN}**`],
        ["Bank holds", `**${TRUTH_CAP}** (${round(TRUTH_CAP / TRUTH_RUN)} runs' worth)`],
        ["Full bank", `**+${pct(TRUTH_SPEED)}** speed, **+${pct(TRUTH_JUMP)}** jump`],
      ] },
      { p: `With the [[machine|Machine]]'s **Drone Farming** notable, drones tend [[farms]] and bank data from each harvest. A [[training]] run spends a run's worth to go faster and jump further (a full bank matches a busy [[processors|data plant]]). The bank isn't saved.` },
      ...nowBlock([["Banked", `**${round(safe(() => groundTruth(), 0))}** of ${TRUTH_CAP}`]]),
    ],
  },
  {
    id: "ai-culture", title: "AI culture cards", section: "ai",
    summary: "Agentic and safety culture cards: what they do to agents, the meter and shutdowns.",
    aliases: ["agentic", "safety", "red team", "kill switch", "constitution", "agent swarm", "self-improving"],
    see: ["culture", "agents", "shutdown", "ascension"],
    body: () => [
      { p: "Two [[culture|culture deck]] tags are about the AI. Agentic cards strengthen agents and speed the meter; safety cards slow it and soften a [[shutdown]]." },
      { table: { head: ["Card", "Tag", "Rank 1", "Keystone"], rows: CARDS.filter((c) => c.tag === "agentic" || c.tag === "safety").map((c) => [`[[card-${c.id}|${c.name}]]`, cap(c.tag), safe(() => cardSays(c, 1), "—"), c.keystone ?? "—"]) } },
    ],
  },
];
