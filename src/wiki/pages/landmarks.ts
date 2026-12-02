/**
 * THE WIKI'S PAGES: landmarks — the projects a company builds to grow into
 * new things, the wonders among them, how a building site works, and the R&D
 * labs. Every figure is read from PROJECTS, LANDMARKS and the site rules, and
 * every status from the map as it stands. @see game/projects, world/projects
 */
import { NEW_KIND } from "../../game/tutorial/tips";
import {
  BUILDERS_PER_TILE, LANDMARKS, PRIORITY_NAMES, PRIORITY_SHARE, PROJECTS,
  gateParts, labBonus, landmarkOf, projectCost, projectDef, projectReading, tierBelow, wonderBonus,
  type Bonus, type FeatureId, type Gate, type ProjectDef,
} from "../../game/projects";
import { describe } from "../../game/wording";
import { safeIncome, buildCost } from "../../game/build-cost";
import { BOOTSTRAP_BUILD, HACKER_LABS, VISIONARY_DATACENTRE } from "../../game/founders.catalog";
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
import { HUBS, LAB_REACH, LAB_SHARE } from "../../world/projects/labs";
import { PER_WONDER } from "../../world/projects/town-worth";
import { DRONE_SITE_SECONDS } from "../../world/drones/build-drones";
import { CONFERENCE_REACH, CONVOY_PAYS, NEAR_CONFERENCE_PAYS } from "../../world/events/convoy";
import { STARTER_WALLS } from "../../world/landmarks/late-land";
import { MOOD, WONDER_REACH } from "../../world/agents/mood-rules";
import type { Structure } from "../../world/grid";
import type { Block, Page } from "../model";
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
  mandates: "board [[mandates]]",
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
  const out: Block[] = [{ h: "In your company now" }];
  if (st.kind === "nomap") {
    out.push({ p: "Open a company to see its status." });
    return out;
  }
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
  out.push({ stats: [
    ["Status", st.kind === "ready" ? "**Ready**: pick a site in Landmarks" : "**Waiting** on its gate"],
    ["Price now", `**${money(safe(() => projectCost(p, safeIncome()), p.floor))}**`],
  ] });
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

/** Extra paragraphs for each project, by id. */
const EXTRA: Partial<Record<string, () => Block[]>> = {
  garage: () => [
    { h: "The first build" },
    { p: "Every company starts here. The founder builds it alone, from salvage, so it is free. When it opens you can hire [[kind-intern|interns]]." },
    { p: `It is also the company's yard: every later site's materials come from it and the tiers above it (${and(landmarkOf("garage").tiers.slice(1).map(projLink))}). Until then, loads come in from the edge of the map.` },
  ],
  studio: () => [
    { h: "A NEW kind of employee" },
    { p: "Interns are fine. They are cheap and keen and they mostly fetch coffee. But the future does not read the code. It **feels** it. Enter the vibe coder, who ships at the speed of a prompt and has never once opened a diff." },
    { p: "Your interns build it. Then you can hire [[kind-vibe_coder|vibe coders]]: they earn far more than interns, but enough of them make [[slop]], which you must drain." },
    { p: "Nothing is built on top of the studio." },
  ],
  harbour: () => [
    { h: "The river" },
    { p: `Needs a river within **${structureDef("harbour")?.placement?.nearRiver ?? 0}** tiles. It lets you buy [[seaports]] on the banks; boats only come once a port stands. See [[boats]] and [[fittings]].` },
  ],
  hq: () => [
    { h: "What it opens" },
    { p: "Built on top of the Founder's Garage. It lets you hire [[managers]], and clicking it opens the Innovation tab." },
  ],
  boardroom: () => [
    { h: "What it opens" },
    { p: `The HQ's third tier. The board starts passing [[mandates]], clicking it opens the Valuation tab, and it leads to the ${projLink("contentfarm")}.` },
  ],
  campus: () => [
    { h: "A NEW kind of employee" },
    { p: "Vibe coders were the future, last quarter. The Campus is for the 10x dev. Ten times the output. A hundred times the ego. Needs a hammock, a kombucha tap and a room with nobody in it to think." },
    { p: `Interns and vibe coders build it. Then you can hire [[kind-10x_dev|10x devs]], who live on the Campus rather than in [[housing|lots]]. Their price rises faster than anyone's.` },
    { p: `It is a hub for [[labs|R&D labs]]: labs within **${LAB_REACH}** tiles count double. The ${projLink("agency")} is built on top of it.` },
  ],
  agency: () => [
    { h: "What it opens" },
    { p: "Built on top of the Campus. Each kind of employee can have one of the [[leaders]], who boosts everyone working in the same building." },
  ],
  datacentre: () => {
    const share = safe(() => BLUEPRINT_CACHE.map((m) => pct(1 - m)).slice(1), [] as string[]);
    return [
      { h: "The AI's home" },
      { p: `A wonder, and the start of [[ai|the AI]]; clicking it opens the AI tab. It cools **${DRY_AGENTS}** [[agents]] for free; more need [[cooling]] from a [[water-mains|water main]]. Agents run in [[racks]] within its reach. It leads to the ${projLink("dataplant")}.` },
      { p: `It is a hub for [[labs|R&D labs]] (double within **${LAB_REACH}** tiles), and drone airlifts fly from it once the Machine has ${notableName("airlift")}.` },
      { h: "Cheaper gates" },
      { list: [
        `The [[founder-visionary|Visionary]] needs only **${pct(VISIONARY_DATACENTRE)}** of the headcount.`,
        `The [[module-blueprint-cache|${moduleName("blueprint-cache")}]] module cuts it by ${and(share)}.`,
      ] },
    ];
  },
  conference: () => [
    { h: "Convoys" },
    { p: `A [[event-convoy|convoy]] landing at a seaport within **${CONFERENCE_REACH}** tiles pays **${times(NEAR_CONFERENCE_PAYS)}** instead of ${times(CONVOY_PAYS)}.` },
  ],
  hackerspace: () => [
    { h: "The fork" },
    { p: `Rival to the ${projLink("conference")}: money now, or valuation and a better exit.` },
  ],
  ipo: () => [
    { h: "The top of the tower" },
    { p: "The HQ's last tier and the biggest wonder. Buyers start calling, which is rather the point: see [[selling]]." },
  ],
  refinery: () => processorExtra("refinery"),
  dataplant: () => processorExtra("dataplant"),
  contentfarm: () => processorExtra("contentfarm"),
  agritech: () => [
    { h: "The farms" },
    { p: `It lets you buy [[farms]] and farms the ground around it. While it stands, every [[harvest]] pays **${times(AGRITECH_PAY)}**.` },
  ],
  climatelab: () => [
    { h: "The flood walls" },
    { p: `Needs a river within **${structureDef("climatelab")?.placement?.nearRiver ?? 0}** tiles. It lets you buy [[flood-walls]] and walls the worst **${STARTER_WALLS}** tiles of bank for free. Repair crews work **${times(CLIMATE_REPAIRS)}** as fast: see [[damage]].` },
  ],
};

function processorExtra(kind: "refinery" | "dataplant" | "contentfarm"): Block[] {
  return [
    { h: "A slop processor" },
    { p: `This builds your first ${PROCESSORS[kind].name}; buy more from [[tool-placeStructure|Build]]. A sewer feeds it up to **${round(PROCESS_RATE)}** slop a second. At full use: ${PROCESSORS[kind].says}. See [[processors]], [[slop]] and [[sewers]].` },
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
      return [
        { p: p.pitch },
        { stats: [
          ["Gate", gate.length ? cap(and(gate)) : "None"],
          ["Builders", p.founderBuilds ? "The founder" : and(p.builders.map((b) => kindLink(b, true)))],
          ["Work", `**${round(p.work)}** builder-seconds`],
          ["Price", p.incomeSeconds ? `**${round(p.incomeSeconds)} s** of income, min **${money(p.floor)}**` : "Free"],
          ["Loads", `**${p.deliveries}** ${p.deliveries === 1 ? "load" : "loads"}`],
          ["Price now", `**${money(now)}**${p.deliveries > 1 ? `, ${money(now / p.deliveries)} a load` : ""}`],
          ["Site", `${size.w}×${size.h}, ${p.founderBuilds ? "**1** builder" : `**${size.crew}** builders`}`],
          ["Opens", opens.length ? cap(and(opens)) : "Nothing"],
          ...(p.opens ? [["Click", `${TAB[p.opens]} tab`] as const] : []),
          ...(p.bonus ? [["Bonus", `**${bonusWords(p.bonus)}**`] as const] : []),
          ...(p.rival ? [["Rival", projLink(p.rival)] as const] : []),
          ...(p.needsMap === "river" ? [["Needs", "A river"] as const] : []),
        ] },
        ...nowBlocks(p),
        { h: "Its landmark" },
        { p: l.tiers.length > 1
          ? `${l.tiers.indexOf(p.id) >= 0 ? `Tier **${l.tiers.indexOf(p.id) + 1}** of ${l.tiers.length}` : "A wing"} of the **${l.name}**: ${line}.${below ? ` It is built on top of the ${projLink(below.id)}, so there's no new site to pick.` : " Later tiers are built on top of it."}`
          : l.tiers.includes(p.id)
            ? `The **${l.name}** stands alone.${l.wings?.length ? ` Its wings: ${and(l.wings.map(projLink))}.` : ""}`
            : `A wing of the **${l.name}** (${and(l.tiers.map(projLink))}), built beside it.` },
        { h: "What it costs" },
        { p: p.incomeSeconds
          ? `The price is fixed when you pick the site. You pay per load; run out of money and the site [[building-sites|stalls]]. The [[founder-bootstrapper|Bootstrapper]] pays **${pct(BOOTSTRAP_BUILD)}**.`
          : "Nothing: it is built from salvage." },
        { h: "How long it takes" },
        { p: p.founderBuilds
          ? `**${round(p.work)}** seconds once the founder arrives.`
          : `Each builder does one builder-second a second. With a full crew of **${size.crew}** (${BUILDERS_PER_TILE} a tile on ${size.tiles} tiles) it takes at least **${secs(p.work / size.crew)}**, plus the walk and waiting for loads. The Machine's ${notableName("prefab")} cuts the work to **${pct(PREFAB_WORK)}**.` },
        ...(EXTRA[p.id]?.() ?? []),
      ];
    },
  };
}

export const LANDMARK_PAGES: Page[] = [
  {
    id: "landmarks", title: "Landmarks", section: "landmarks",
    summary: "The company grows by building things, not by a number going up.",
    aliases: ["projects", "project", "landmark", "tiers", "unlock"],
    hints: ["landmarks", "projects"],
    see: ["building-sites", "wonders", "labs", "upgrades"],
    body: () => [
      { p: `There are **${PROJECTS.length}** projects. When one is ready, pick a site in the Landmarks panel; your employees walk over and lorries bring materials, paid for as they arrive. When it opens, so does whatever it was for. Caesar's way, not a skill tree's.` },
      { p: "Only **one project** is built at a time." },
      { h: "Gates" },
      { p: "After the garage, each project waits on a **gate**: an [[upgrades|upgrade]], a headcount or another project. Buying the gating upgrade means fewer hires." },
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
      { h: "Forks" },
      { p: `Building one of a pair rules out the other for the run: ${and(PROJECTS.filter((p) => p.rival && p.id < p.rival).map((p) => `${projLink(p.id)} or ${projLink(p.rival!)}`))}.` },
      { note: "If you've already earned what a project opens, say after a prestige, its building comes ready-built.", tone: "tip" },
    ],
  },
  {
    id: "wonders", title: "Wonders", section: "landmarks",
    summary: "Late, costly landmarks that multiply money, innovation or valuation.",
    aliases: ["wonder", "bonus", "data centre", "ipo", "hackerspace", "conference"],
    see: ["landmarks", "multipliers", "valuation", "home-mood"],
    body: () => {
      const wonders = PROJECTS.filter((p) => p.bonus);
      const now = (k: keyof Bonus) => safe(() => wonderBonus(k), 1);
      return [
        { p: "A wonder gives a permanent multiplier while it stands. Several multiply together." },
        { table: { head: ["Wonder", "Bonus", "Gate", "Price", "Rival", "Status"], rows: wonders.map((p) => [
          projLink(p.id), bonusWords(p.bonus!), and(gateWords(p.gate)), `${round(p.incomeSeconds)} s of income, ≥ ${money(p.floor)}`,
          p.rival ? projLink(p.rival) : "—", statusWord(p),
        ]) } },
        { h: "In your company now" },
        { stats: [
          ["Money", `**${times(now("money"))}**`],
          ["Innovation", `**${times(now("innovation"))}**`],
          ["Valuation", `**${times(now("valuation"))}**`],
        ] },
        { h: "Beyond the bonus" },
        { list: [
          `Homes within **${WONDER_REACH}** tiles get **+${round(MOOD.wonder)}** [[home-mood|mood]].`,
          `Each wonder adds **${pct(PER_WONDER)}** to [[town-worth]] when you sell.`,
          `The ${projLink("conference")} and ${projLink("hackerspace")} are rivals.`,
        ] },
      ];
    },
  },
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
        { p: "Builders earn nothing while **away**, including the walk from home, so a distant site is slow and costly. Lower the priority and the extras go straight back to work." },
        { p: `Each builder does one builder-second a second, boosted by your [[culture]] deck. They cross the site at **${round(CREW_WALK)}** tiles a second.` },
        { h: "Materials" },
        { p: `The price comes in equal loads, each **paid for when it is sent**. The site keeps **${STOCK}** loads ahead of the work. Lorries bring them from the [[project-garage|garage]] or the map's edge; during a [[event-convoy|convoy]] they come cheaper off the boats.` },
        { p: "A port's [[fitting-crane|cargo crane]] makes loads cheaper: see [[trade]]." },
        { h: "Stalls" },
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
        { h: "In your company now" },
        { p: sites.length
          ? and(sites.map((s) => `${projLink(projectDef(s.def)!.id)}: ${pct(s.build!.need > 0 ? s.build!.done / s.build!.need : 0)} done, ${s.build!.delivered} of ${s.build!.deliveries} loads, ${PRIORITY_NAMES[s.build!.priority]}`))
          : "Nothing is being built." },
      ];
    },
  },
  {
    id: "labs", title: "R&D labs", section: "landmarks",
    summary: "Each lab adds innovation, twice as much near the Campus or Data Centre.",
    aliases: ["lab", "r&d", "research"],
    see: ["innovation", "project-campus", "project-datacentre", "founder-hacker"],
    body: () => {
      const r = safe(() => projectReading()?.labs ?? null, null);
      const hubs = [...HUBS].map((id) => projectDef(id) ? projLink(id) : id);
      return [
        { p: `Buy labs from [[tool-placeStructure|Build]]. Each adds **${pct(LAB_SHARE)}** to [[innovation]], or **${pct(2 * LAB_SHARE)}** within **${LAB_REACH}** tiles of ${and(hubs)}. **${Math.ceil(1 / (2 * LAB_SHARE))}** labs by a hub double it.` },
        { stats: [
          ["Each", `**+${pct(LAB_SHARE)}**, **+${pct(2 * LAB_SHARE)}** by a hub`],
          ["Hub reach", `**${LAB_REACH}** tiles`],
          ["Next", `**${money(safe(() => buildCost("lab") ?? 0, 0))}**`],
        ] },
        { p: "Each lab costs more than the last." },
        { note: `The [[founder-hacker|Hacker]]'s labs count **${times(HACKER_LABS)}**.`, tone: "tip" },
        { h: "In your company now" },
        { stats: r ? [
          ["Labs", `**${r.count}**`],
          ["Innovation", `**${times(safe(() => labBonus(), 1))}**`],
        ] : [["Labs", "No map open"]] },
      ];
    },
  },
];
