/**
 * THE WIKI'S PAGES: landmarks — the projects a company builds to grow into
 * new things, the wonders among them, and how a building site works. Every figure is read from PROJECTS, LANDMARKS and the site rules, and
 * every status from the map as it stands. @see game/projects, world/projects
 */
import { NEW_KIND } from "../../game/tutorial/tips";
import {
  BUILDERS_PER_TILE, LANDMARKS, PRIORITY_NAMES, PRIORITY_SHARE, PROJECTS,
  gateParts, isAiProject, landmarkOf, projectCost, projectDef, projectReading, tierBelow, wonderBonus,
  type Bonus, type FeatureId, type Gate, type ProjectDef,
} from "../../game/projects";
import { describe } from "../../game/wording";
import { safeIncome } from "../../game/build-cost";
import { BOOTSTRAP_BUILD, VISIONARY_DATACENTRE } from "../../game/founders.catalog";
import { BLUEPRINT_CACHE, MODULES } from "../../game/modules";
import { NOTABLES } from "../../game/machine";
import { CARDS } from "../../game/culture";
import { DRY_AGENTS } from "../../game/cooling";
import { PROCESSORS, PROCESS_RATE } from "../../game/processors";
import { AGRITECH_PAY, CLIMATE_REPAIRS } from "../../game/vegetation-cost";
import { useGeneratorStore, type GeneratorId } from "../../state/generators.store";
import { UPGRADES, useUpgradeStore } from "../../state/upgrades.store";
import { getWorks, useWorldStore } from "../../state/world.store";
import { structureDef } from "../../world/structures/def";
import {
  AIRLIFT_PRICE, AIRLIFT_SPEED, AIRLIFT_TILES, CONVOY, CREW_WALK, PREFAB_WORK, STALL_GRACE, STOCK, ruledOut,
} from "../../world/projects/works";
import { CONTRACTS, MACHINES, TOWNS } from "../../world/projects/contracts";
import { LAB_REACH } from "../../world/projects/labs";
import { PER_WONDER } from "../../world/projects/town-worth";
import { DRONE_SITE_SECONDS } from "../../world/drones/build-drones";
import { CONFERENCE_REACH, CONVOY_PAYS, NEAR_CONFERENCE_PAYS } from "../../world/events/convoy";
import { STARTER_WALLS } from "../../world/landmarks/late-land";
import { MOOD, WONDER_REACH } from "../../world/agents/mood-rules";
import type { Structure } from "../../world/grid";
import { merged, type Block, type Page } from "../model";
import { and, cap, money, pct, round, safe, secs, times } from "../fmt";
import { kindLink } from "./people";

/** A project's link. */
const projLink = (id: string) => `[[project-${id}|${projectDef(id)?.name ?? id}]]`;
/** An upgrade's link, by its name. */
const upgradeLink = (id: string) => `[[upgrade-${id}|${UPGRADES.find((u) => u.id === id)?.name ?? id}]]`;
/** A culture card's link, by its name. */
const cardLink = (id: string) => `[[card-${id}|${CARDS.find((c) => c.id === id)?.name ?? id}]]`;
/** A Machine notable's title. */
const notableName = (id: string) => NOTABLES.find((n) => n.id === id)?.title ?? id;
/** A module's name. */
const moduleName = (id: string) => MODULES.find((m) => m.id === id)?.name ?? id;

/** What a feature a project grants is, as a link. */
const FEATURE: Record<FeatureId, string> = {
  managers: "[[managers]]",
  mandates: "[[mandates|board mandates]]",
  ports: "[[seaports]] on the riverbanks",
  leaders: "[[leaders]], one per kind",
  refinery: "more [[processors|Slop Refineries]]",
  dataplant: "more [[processors|Training Data Plants]]",
  contentfarm: "more [[processors|Content Farms]]",
  farms: "[[farms]]",
  floodwalls: "[[flood-walls]]",
};
const TAB: Record<NonNullable<ProjectDef["opens"]>, string> = {
  employees: "Employees", innovation: "Innovation", valuation: "Valuation", ai: "AI",
};

/** Headcount and upgrades bought, as the stores have them now. */
const owned = (): Partial<Record<GeneratorId, number>> =>
  safe(() => Object.fromEntries(useGeneratorStore.getState().generators.map((g) => [g.id, g.amount])), {});
const unlocked = (): ReadonlySet<string> => safe(() => new Set(useUpgradeStore.getState().unlockedUpgradeIds ?? []), new Set<string>());

/** A gate, as words: each part of it. */
function gateWords(g: Gate): string[] {
  const out: string[] = [];
  if (g.upgrade) out.push(`${upgradeLink(g.upgrade)} bought`);
  for (const [who, n] of Object.entries(g.staff ?? {}) as [GeneratorId, number][]) out.push(`**${n}** ${kindLink(who, n !== 1)} employed`);
  if (g.after) out.push(`${projLink(g.after)} built`);
  return out;
}

/** A wonder's bonus, in words. */
const bonusWords = (b: Bonus) => describe(b);

/** Its footprint in tiles, and the crew that fits on it. */
function siteSize(p: ProjectDef): { w: number; h: number; tiles: number; crew: number } {
  const f = structureDef(p.structure)?.footprint ?? { w: 1, h: 1 };
  return { w: f.w, h: f.h, tiles: f.w * f.h, crew: f.w * f.h * BUILDERS_PER_TILE };
}

type Status =
  | { kind: "nomap" }
  | { kind: "built" }
  | { kind: "building"; site: Structure }
  | { kind: "ruled"; by: ProjectDef }
  | { kind: "ready" }
  | { kind: "waiting" };

/** Where a project stands in this company: read off the map, and the stores. */
function statusOf(p: ProjectDef): Status {
  const r = safe(() => projectReading(), null);
  if (!r) return { kind: "nomap" };
  if (r.built.has(p.id)) return { kind: "built" };
  const g = safe(() => useWorldStore.getState().grid, null);
  const site = g ? [...g.structures.values()].find((s) => s.def === p.structure && s.build) : undefined;
  if (site) return { kind: "building", site };
  const by = g ? safe(() => ruledOut(g, p), null) : null;
  if (by) return { kind: "ruled", by };
  return safe(() => p.ready(owned(), unlocked()), false) ? { kind: "ready" } : { kind: "waiting" };
}

const STATUS_WORD: Record<Status["kind"], string> = {
  nomap: "No map open", built: "Built", building: "Being built", ruled: "Ruled out", ready: "Ready to build", waiting: "Waiting",
};

/** The project's status, as a short word for a table. */
const statusWord = (p: ProjectDef) => STATUS_WORD[statusOf(p).kind];

/** The "In your company now" blocks for a project. */
function nowBlocks(p: ProjectDef): Block[] {
  const st = statusOf(p);
  if (st.kind === "nomap") return [];
  const out: Block[] = [{ h: "In your company now" }];
  if (st.kind === "built") {
    out.push({ note: `**Built.**${p.bonus ? ` Bonus: ${bonusWords(p.bonus)}.` : ""}`, tone: "tip" });
    return out;
  }
  if (st.kind === "ruled") {
    out.push({ note: `**Ruled out** by your ${projLink(st.by.id)} for this run.`, tone: "warn" });
    return out;
  }
  if (st.kind === "building") {
    const b = st.site.build!;
    const works = safe(() => getWorks(), null);
    const crew = works ? works.crews.get(st.site.id) : undefined;
    const stalled = works ? works.stalled.get(st.site.id) ?? 0 : 0;
    out.push({ stats: [
      ["Status", "**Being built**"],
      ["Done", `**${pct(b.need > 0 ? b.done / b.need : 0)}** of ${round(b.need)} builder-seconds`],
      ["Loads", `**${b.delivered}** of ${b.deliveries}`],
      ["Price", `**${money(b.cost)}**, ${money(b.cost / b.deliveries)} a load`],
      ["Priority", `**${PRIORITY_NAMES[b.priority]}**`],
      ...(crew ? [["Crew", `**${crew.working}** working, ${crew.walking} walking`] as const] : []),
    ] });
    if (stalled > 0) out.push({ note: `Stalled: you can't pay for the next load.${stalled > STALL_GRACE ? " The crew has gone home." : ""}`, tone: "warn" });
    return out;
  }
  const parts = safe(() => gateParts(p.gate, owned(), unlocked()), []);
  out.push({ p: st.kind === "ready" ? (isAiProject(p.id) ? "**Ready**: commission it in the AI tab." : "**Ready**: pick a site in Landmarks.") : "**Waiting** on its gate:" });
  if (parts.length) {
    out.push({ list: parts.map((g) => {
      const tick = g.met ? "✓" : "✗";
      if (g.kind === "upgrade") return `${tick} ${upgradeLink(g.id)} bought`;
      if (g.kind === "staff") return `${tick} ${kindLink(g.who, true)}: **${g.have}** of ${g.need}`;
      return `${tick} ${projLink(g.project)} built`;
    }) });
  }
  return out;
}

/** What else a project needs saying, by id. */
const EXTRA: Partial<Record<string, () => Block[]>> = {
  garage: () => [
    { p: `It is the company's yard: every later site's materials come from it and the tiers above it (${and(landmarkOf("garage").tiers.slice(1).map(projLink))}). Until it stands, loads come in from the map's edge, by the nearest road; its own comes in the founder's car.` },
  ],
  studio: () => [
    { p: "[[kind-vibe_coder|Vibe coders]] earn far more than interns, but enough of them make [[slop]], which you must drain. Nothing is built on top of the studio." },
  ],
  harbour: () => [
    { p: `Needs a river within **${structureDef("harbour")?.placement?.nearRiver ?? 0}** tiles. Boats only come once a port stands: see [[boats]] and [[fittings]].` },
  ],
  campus: () => [
    { p: `[[kind-10x_dev|10x devs]] live on the Campus rather than in [[housing|lots]], and their price rises faster than anyone's. [[building-lab|R&D labs]] within **${LAB_REACH}** tiles count double.` },
  ],
  agency: () => [
    { p: "A [[leaders|leader]] boosts everyone working in the same building." },
  ],
  datacentre: () => {
    const share = safe(() => BLUEPRINT_CACHE.map((m) => pct(1 - m)).slice(1), [] as string[]);
    return [
      { p: `The start of [[ai|the AI]]. It cools **${DRY_AGENTS}** [[agents]] for free; more need [[cooling]] from a [[water-mains|water main]]. Agents run in [[racks]] within its reach, [[building-lab|R&D labs]] within **${LAB_REACH}** tiles count double, and drone airlifts fly from it once the Machine has ${notableName("airlift")}.` },
      { list: [
        `The [[founder-visionary|Visionary]] needs only **${pct(VISIONARY_DATACENTRE)}** of the headcount.`,
        `The [[module-blueprint-cache|${moduleName("blueprint-cache")}]] module cuts it by ${and(share)}.`,
      ] },
    ];
  },
  conference: () => [
    { p: `A [[event-convoy|convoy]] landing at a seaport within **${CONFERENCE_REACH}** tiles pays **${times(NEAR_CONFERENCE_PAYS)}** instead of ${times(CONVOY_PAYS)}.` },
  ],
  hackerspace: () => [
    { p: `The fork with the ${projLink("conference")}: money now, or valuation and a better exit.` },
  ],
  ipo: () => [
    { p: "The biggest wonder. Buyers start calling, which is rather the point: see [[selling]]." },
  ],
  refinery: () => processorExtra("refinery"),
  dataplant: () => processorExtra("dataplant"),
  contentfarm: () => processorExtra("contentfarm"),
  agritech: () => [
    { p: `While it stands, every [[harvest]] pays **${times(AGRITECH_PAY)}**, and it farms the ground around it.` },
  ],
  climatelab: () => [
    { p: `Needs a river within **${structureDef("climatelab")?.placement?.nearRiver ?? 0}** tiles. It walls the worst **${STARTER_WALLS}** tiles of bank for free, and repair crews work **${times(CLIMATE_REPAIRS)}** as fast: see [[damage]].` },
  ],
};

function processorExtra(kind: "refinery" | "dataplant" | "contentfarm"): Block[] {
  return [
    { p: `Builds your first ${PROCESSORS[kind].name}, fed up to **${round(PROCESS_RATE)}** slop a second by a [[sewers|sewer]]. At full use: ${PROCESSORS[kind].says}. See [[processors]].` },
  ];
}

/** A project's page. */
function projectPage(p: ProjectDef): Page {
  const l = landmarkOf(p.id);
  const below = tierBelow(p.id);
  const kind = p.id === "studio" ? "vibe" : p.id === "campus" ? "10x" : undefined;
  return {
    id: `project-${p.id}`, title: p.name, section: "landmarks", kind,
    // The landmarks that bring a new kind of employee say so, as the tutorial does. @see NEW_KIND
    summary: NEW_KIND[p.id] ?? p.pitch,
    aliases: [p.id, p.structure, "project", "landmark", ...(p.bonus ? ["wonder"] : []), ...(p.unlocks ? [p.unlocks.replace("_", " ")] : [])],
    hints: [`landmark-${p.id}`, `site-${p.id}`, `project-${p.id}`],
    see: ["landmarks", "building-sites", ...(p.bonus ? ["wonders"] : []), ...(p.unlocks ? [`kind-${p.unlocks}`] : []), ...(p.rival ? [`project-${p.rival}`] : [])],
    body: () => {
      const size = siteSize(p);
      const gate = gateWords(p.gate);
      const now = safe(() => projectCost(p, safeIncome()), p.floor);
      const opens: string[] = [];
      if (p.unlocks) opens.push(`hiring ${kindLink(p.unlocks, true)}`);
      if (p.grants) opens.push(FEATURE[p.grants]);
      const line = l.tiers.map((id) => (id === p.id ? `**${projectDef(id)!.name}**` : projLink(id))).join(" → ");
      const leads = PROJECTS.filter((q) => q.gate.after === p.id);
      return [
        { p: p.pitch },
        { stats: [
          ["Gate", gate.length ? cap(and(gate)) : "None"],
          ["Builders", p.founderBuilds ? "The founder" : and(p.builders.map((b) => kindLink(b, true)))],
          ["Site", `${size.w}×${size.h}, ${p.founderBuilds ? "**1** builder" : `**${size.crew}** builders`}`],
          ["Work", p.founderBuilds
            ? `**${round(p.work)}** seconds once the founder arrives`
            : `**${round(p.work)}** builder-seconds: at least **${secs(p.work / size.crew)}** with a full crew`],
          ["Price", p.incomeSeconds
            ? `**${round(p.incomeSeconds)} s** of income, min **${money(p.floor)}**; now **${money(now)}**${p.deliveries > 1 ? ` in ${p.deliveries} loads` : ""}`
            : "Free, from salvage"],
          ...(opens.length ? [["Opens", cap(and(opens))] as const] : []),
          ...(p.opens ? [["Click", `${TAB[p.opens]} tab`] as const] : []),
          ...(leads.length ? [["Leads to", and(leads.map((q) => projLink(q.id)))] as const] : []),
          ...(p.bonus ? [["Bonus", `**${bonusWords(p.bonus)}**`] as const] : []),
          ...(p.rival ? [["Rival", projLink(p.rival)] as const] : []),
          ...(p.needsMap === "river" ? [["Needs", "A river"] as const] : []),
        ] },
        ...(EXTRA[p.id]?.() ?? []),
        { h: "Its landmark" },
        { p: l.tiers.length > 1
          ? `${l.tiers.indexOf(p.id) >= 0 ? `Tier **${l.tiers.indexOf(p.id) + 1}** of ${l.tiers.length}` : "A wing"} of the **${l.name}**: ${line}.${below ? ` Built on top of the ${projLink(below.id)}, so there's no new site to pick.` : " Later tiers are built on top of it."}`
          : l.tiers.includes(p.id)
            ? `The **${l.name}** stands alone.${l.wings?.length ? ` Its wings: ${and(l.wings.map(projLink))}.` : ""}`
            : `A wing of the **${l.name}** (${and(l.tiers.map(projLink))}): listed with it, on a site of its own.` },
        ...nowBlocks(p),
      ];
    },
  };
}

/** The wonders' old page, folded into [[landmarks]]. */
const WONDERS: Page = {
  id: "wonders", title: "Wonders", section: "landmarks", summary: "",
  aliases: ["wonder", "bonus", "data centre", "ipo", "hackerspace", "conference"], body: () => [],
};

export const LANDMARK_PAGES: Page[] = [
  merged({
    id: "landmarks", title: "Landmarks", section: "landmarks",
    summary: "The company grows by building things, not by a number going up.",
    aliases: ["projects", "project", "landmark", "tiers", "unlock"],
    hints: ["landmarks", "projects"],
    see: ["building-sites", "building-lab", "upgrades", "multipliers"],
    body: () => {
      const now = (k: keyof Bonus) => safe(() => wonderBonus(k), 1);
      return [
        { p: `There are **${PROJECTS.length}** projects. When one is ready, pick a site in the Landmarks panel (the Data Centre and the Training Data Plant are in the AI tab); your employees walk over and lorries bring materials, paid for as they arrive (see [[building-sites]]). Only **one** is built at a time. When it opens, so does whatever it was for.` },
        { p: "After the garage, each waits on a **gate**: an [[upgrades|upgrade]], a headcount or another project. Buying the gating upgrade means fewer hires." },
        { h: "Landmarks and tiers" },
        { p: `The projects make **${LANDMARKS.length}** landmarks. Some grow in tiers, each built on top of the last: the HQ is the garage grown up.` },
        { table: { head: ["Landmark", "Tiers", "Wings"], rows: LANDMARKS.map((l) => [
          `**${l.name}**`, l.tiers.map(projLink).join(" → "), l.wings?.length ? and(l.wings.map(projLink)) : "—",
        ]) } },
        { h: "Every project" },
        { table: { head: ["Project", "Gate", "Builders", "Price", "Opens", "Status"], rows: PROJECTS.map((p) => [
          projLink(p.id),
          gateWords(p.gate).length ? and(gateWords(p.gate)) : "—",
          p.founderBuilds ? "The founder" : and(p.builders.map((b) => kindLink(b, true))),
          p.incomeSeconds ? `${round(p.incomeSeconds)} s of income, ≥ ${money(p.floor)}` : "Free",
          p.unlocks ? kindLink(p.unlocks, true) : p.grants ? FEATURE[p.grants] : p.bonus ? `Wonder: ${bonusWords(p.bonus)}` : "—",
          statusWord(p),
        ]) } },
        { p: `Building one of a pair rules out the other for the run: ${and(PROJECTS.filter((p) => p.rival && p.id < p.rival).map((p) => `${projLink(p.id)} or ${projLink(p.rival!)}`))}.` },
        { note: "If you've already earned what a project opens, say after a prestige, its building comes ready-built.", tone: "tip" },
        { h: "Wonders" },
        { p: "A **wonder** multiplies money, innovation or valuation while it stands; several multiply together." },
        { list: [
          `Homes within **${WONDER_REACH}** tiles get **+${round(MOOD.wonder)}** [[home-mood|mood]].`,
          `Each adds **${pct(PER_WONDER)}** to [[town-worth]] when you sell.`,
        ] },
        { stats: [
          ["Money now", `**${times(now("money"))}**`],
          ["Innovation now", `**${times(now("innovation"))}**`],
          ["Valuation now", `**${times(now("valuation"))}**`],
        ] },
      ];
    },
  }, [WONDERS]),
  ...PROJECTS.map(projectPage),
  {
    id: "building-sites", title: "Building sites", section: "landmarks",
    summary: "How a project goes up: builders, loads of materials, and stalls.",
    aliases: ["site", "builders", "crew", "priority", "deliveries", "stall", "airlift", "loads", "construction", "contractor"],
    see: ["landmarks", "commute", "money", "trade"],
    body: () => {
      const g = safe(() => useWorldStore.getState().grid, null);
      const sites = g ? [...g.structures.values()].filter((s) => s.build && projectDef(s.def)) : [];
      return [
        { p: "A site opens once its work is done and every load delivered." },
        { h: "The crew" },
        { p: `**Priority** sets what share of the eligible staff leave their desks to build: ${and(PRIORITY_NAMES.map((n, k) => `**${n}** ${pct(PRIORITY_SHARE[k])}`))}. At most **${BUILDERS_PER_TILE}** a tile, and always at least one.` },
        { p: `Builders earn nothing while **away**, the walk from home included, so a distant site is slow and costly; lower the priority and the extras go straight back to work. Each does one builder-second a second, boosted by your [[culture|culture deck]], and crosses the site at **${round(CREW_WALK)}** tiles a second.` },
        { h: "Materials" },
        { p: `The price comes in equal loads, each **paid for when it is sent**; the site keeps **${STOCK}** loads ahead of the work. Lorries bring them from the [[project-garage|garage]] or the map's edge; during a [[event-convoy|convoy]] they come cheaper off the boats, and a port's [[fitting-crane|cargo crane]] makes them cheaper too (see [[trade]]). The [[founder-bootstrapper|Bootstrapper]] pays **${pct(BOOTSTRAP_BUILD)}** of the price.` },
        { p: `If you can't pay for the next load, the site **stalls**. After **${STALL_GRACE}** seconds the crew goes back to their desks, and returns once you can pay.` },
        { h: "Ways to build faster" },
        { list: [
          `${cardLink("shipit")}: faster crews, who build ahead of deliveries.`,
          `${cardLink("movefast")}: faster crews.`,
          `The Machine's ${notableName("freight")}: convoys of **${CONVOY}** self-driving lorries.`,
          `The Machine's ${notableName("airlift")}: sites of **${AIRLIFT_TILES}** tiles or fewer get drone deliveries at **${AIRLIFT_SPEED}** tiles a second, for **${times(AIRLIFT_PRICE)}** the price.`,
          `The Machine's ${notableName("prefab")}: projects need **${pct(PREFAB_WORK)}** of the work.`,
          `In [[ai-mode|AI mode]], build drones finish a site in **${DRONE_SITE_SECONDS}** seconds.`,
        ] },
        { h: "Contractors" },
        { p: "Everything else (offices, labs, racks, processors, flood walls, seaports) is built by contractors, so nobody leaves their desk." },
        { table: { head: ["What", "Gang", "Loads", "Work (s)"], rows: [
          ...Object.entries(CONTRACTS).map(([id, c]) => [cap(structureDef(id)?.name ?? id), String(c.gang), String(c.loads), String(c.seconds)]),
          ["A town service", String(TOWNS.gang), String(TOWNS.loads), String(TOWNS.seconds)],
          ["The AI's buildings", String(MACHINES.gang), String(MACHINES.loads), String(MACHINES.seconds)],
        ] } },
        { note: "Building carries on while you're away.", tone: "tip" },
        ...(sites.length ? [{ h: "In your company now" }, { list: sites.map((s) => `${projLink(projectDef(s.def)!.id)}: ${pct(s.build!.need > 0 ? s.build!.done / s.build!.need : 0)} done, ${s.build!.delivered} of ${s.build!.deliveries} loads, ${PRIORITY_NAMES[s.build!.priority]}`) }] as Block[] : []),
      ];
    },
  },
];
