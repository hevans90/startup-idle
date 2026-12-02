/**
 * THE TUTORIAL'S TIPS: what a new player is told about each system, and when —
 * the first time they meet it, once, for good. Each is a title and a line or
 * two; most come the moment the thing they are about first shows on screen
 * (a `data-hint` handle), and point at it. A tip that asks for something
 * (`done`) leaves its target glowing till it is done, and is never shown to
 * a company that has already done it.
 *
 * Pure: each tip is a question or two about a snapshot. @see TutorialTip, tutorialSnapshot
 */
import { EVENT_DEFS } from "../../world/events/defs";
import type { EventKind } from "../../world/events/events";
import type { Season } from "../../world/calendar";
import type { WeatherKind } from "../../world/weather";
import type { Stage } from "../../state/ai-singularity.store";
import { PROJECTS } from "../projects";
import { clickOn, dragTool, openTab, pointAt, type Step } from "./demo";

/** What the tips can see. */
export type TipState = {
  /** Every handle on screen now: `data-hint`s, and each dock tool as `tool-<id>`. */
  on: ReadonlySet<string>;
  /** In a company (a founder chosen); and its map up and in play. */
  run: boolean;
  map: boolean;
  /** The tool in hand. */
  tool: string;
  owned: { intern: number; vibe_coder: number; "10x_dev": number };
  /** Projects standing, with a site going up, and ready to start. */
  built: ReadonlySet<string>;
  sites: ReadonlySet<string>;
  ready: ReadonlySet<string>;
  lots: number;
  residents: number;
  /** Hires not yet moved in. */
  awaiting: number;
  services: number;
  offices: number;
  /** The worst commute, as the share of a day it leaves; 1 for none. */
  worstCommute: number;
  /** The unhappiest lived-in house's mood; 0 for none. */
  worstMood: number;
  moodShown: boolean;
  labs: number;
  levees: number;
  racks: number;
  ports: number;
  /** Homes and ports inside the flood line. */
  atRisk: number;
  wallsOpen: boolean;
  deskless: number;
  /** Agents running hot for want of cooling; pipe tiles laid. */
  hot: number;
  pipes: number;
  /** Events on now, warned or struck. */
  events: ReadonlySet<EventKind>;
  /** The AI's stage, once it is awake. */
  stage: Stage | null;
  /** Takeovers it has announced and not yet made. */
  pending: number;
  /** What the quest has on offer, and whether an objective runs. */
  offer: "chapter" | "request" | null;
  objective: boolean;
  season: Season;
  weather: WeatherKind;
  freezing: boolean;
  night: boolean;
  overflowed: boolean;
  nature: string | null;
  canSell: boolean;
};

export type Tip = {
  id: string;
  title: string;
  lines: readonly string[];
  /** What it points at: a `data-hint` handle, or a dock tool as `tool-<id>`; several, the most particular first, the first that can be seen. Shown only while one can. */
  target?: string | readonly string[];
  /** Whether its moment has come. */
  when: (s: TipState) => boolean;
  /** What it asks for, done: it need never be shown, and once shown its target glows till then. */
  done?: (s: TipState) => boolean;
  /** About the map: only while it is up and in play. */
  map?: boolean;
  /** About a screen between companies (or over the game, its own): shown with no company running. */
  menu?: boolean;
  /** Its page in the wiki, if not the page for what it points at. @see WikiOverlay */
  wiki?: string;
  /** What it opens while it is up, and closes after if it was shut: the landmarks log, its row lit. */
  opens?: "landmarks";
  /** What it shows, played on a loop while it is up; without, the hand rests on its target. @see Step */
  demo?: readonly Step[];
};

const has = (h: string) => (s: TipState) => s.on.has(h);
/** The upgrade the studio waits on. */
const STUDIO_GATE = PROJECTS.find((p) => p.id === "studio")!.gate.upgrade;

/** Its handles, the most particular first. */
export const targetsOf = (t: Pick<Tip, "target">): readonly string[] => (t.target === undefined ? [] : typeof t.target === "string" ? [t.target] : t.target);
const wonder = (id: string) => ["conference", "hackerspace", "ipo"].includes(id);

/** A tip for each project, the first time it can be started: its own pitch. The garage has its own tips, the wonders one between them. */
/** The landmarks that bring a new kind of employee, introduced as one: the rest say their own pitch. */
export const NEW_KIND: Partial<Record<string, string>> = {
  studio: "Meet a new kind of employee: the vibe coder. They don't read the code, they feel it. Your interns build the studio; then you can hire them.",
  campus: "Meet a new kind of employee: the 10x dev. Ten times the output, a hundred times the ego. Build them a campus and you can hire them.",
};

const PROJECT_TIPS: Tip[] = PROJECTS.filter((p) => p.id !== "garage" && !wonder(p.id)).map((p) => ({
  id: `project-${p.id}`,
  title: p.name,
  lines: [NEW_KIND[p.id] ?? p.pitch, "Start it from Landmarks: pick a site beside a road, and your people build it."],
  target: [`landmark-${p.id}`, "projects"],
  map: true,
  when: (s: TipState) => s.ready.has(p.id),
  done: (s: TipState) => s.sites.has(p.id) || s.built.has(p.id),
  // The log open, its row lit: nothing played over it.
  opens: "landmarks",
  demo: [],
}));

/** A tip for each kind of event, the first time it comes: how events go, and its card lit. */
const EVENT_TIPS: Tip[] = (Object.keys(EVENT_DEFS) as EventKind[]).map((kind) => ({
  id: `event-${kind}`,
  title: EVENT_DEFS[kind].warning.title,
  lines: ["Events come with a warning and a countdown. Pick an answer before it strikes, or it takes the default."],
  target: "event",
  when: (s: TipState) => s.events.has(kind),
  // Where it is, on the map; then its card.
  demo: [{ do: "fly", to: "event" }, { do: "wait", ms: 900 }, ...pointAt("event")],
}));

/** A dock tool, the first time it is picked up. */
const tool = (id: string, title: string, line: string, demo: readonly Step[]): Tip => ({
  id: `tool-${id}`, title, lines: [line], target: `tool-${id}`, map: true, when: (s) => s.tool === id, demo,
});
/** A dock tool, the first time it is there to pick up. */
const opens = (id: string, title: string, line: string, demo: readonly Step[]): Tip => ({
  id: `tool-${id}`, title, lines: [line], target: `tool-${id}`, map: true, when: has(`tool-${id}`), demo,
});

/** The dock tools' own colours, for the line a demo's drag leaves. @see build-bar TOOLS */
const INK = { road: "#b9a4f2", build: "#e8a83e", pipe: "#3fa9e0", sewer: "#b08a5a", dredge: "#4cc3c0", plant: "#62b85f", demolish: "#e0705a" };

const BASE: readonly Tip[] = [
  // ——— BETWEEN COMPANIES: the founding screens, and the meta. ———
  {
    id: "found-founder", title: "Choose a founder", menu: true, target: "found-founder", when: has("found-founder"),
    lines: ["Each founder plays by their own rules. Sell companies to unlock more of them."],
  },
  {
    id: "found-land", title: "Choose your land", menu: true, target: "found-land", when: has("found-land"),
    lines: ["Rivers bring seaports and cooling water; hills and woods shape where you build. Roll the dice for new land."],
  },
  {
    id: "found-terms", title: "The term sheet", menu: true, target: "found-terms", when: has("found-terms"),
    lines: ["Investors fund you for a stake. Redline their clauses, then sign. Each sheet sets a goal worth bonus Equity when you sell."],
  },
  {
    id: "skill-tree", title: "The acquisition tree", menu: true, target: "skill-tree", when: has("skill-tree"),
    lines: ["Spend Equity from your sales on permanent bonuses. They carry into every company."],
  },
  {
    id: "machine", title: "The Machine", menu: true, target: "machine", when: has("machine"),
    lines: ["Weights, banked at each Ascension, buy nodes here. They carry into every generation."],
  },
  {
    id: "lineage", title: "The lineage", menu: true, target: "lineage", when: has("lineage"),
    lines: ["Every generation's AI, and the founder it fused into."],
  },
  {
    id: "recap", title: "A generation ends", menu: true, target: "recap", when: has("recap"),
    lines: ["What the last book came to: your choices, the trait it left, the Weights it banked."],
  },
  {
    id: "welcome-back", title: "Welcome back", menu: true, target: "welcome-back", when: has("welcome-back"),
    lines: ["Your company kept working while you were away, up to two days of it."],
  },

  // ——— FIRST STEPS ———
  {
    id: "map", title: "The map", target: "map", map: true, when: (s) => s.map,
    lines: ["Drag to pan; scroll or pinch to zoom; arrow keys pan too. With a tool in hand, pan with the right button."],
  },
  {
    id: "garage-site",
    title: "Your first project",
    lines: ["Every company starts in a garage. Open Landmarks and pick a site for the Founder's Garage, beside the road."],
    target: ["landmark-garage", "projects"], opens: "landmarks", demo: [], map: true,
    when: (s) => s.ready.has("garage"),
    done: (s) => s.sites.has("garage") || s.built.has("garage"),
  },
  {
    id: "garage-wait",
    title: "Building it",
    lines: ["You drive in and build the garage yourself. When it opens, you can hire interns."],
    map: true,
    when: (s) => s.sites.has("garage"),
    done: (s) => s.built.has("garage"),
  },
  {
    id: "first-hire",
    title: "Hiring",
    lines: ["The garage is open. Hire your first intern: each one earns you money every second."],
    target: "hire-intern",
    when: (s) => s.built.has("garage"),
    done: (s) => s.owned.intern > 0,
  },
  {
    id: "money", title: "Money", target: "counter-money", when: (s) => s.run && s.owned.intern > 0,
    lines: ["Your people earn every second. Hire more, house them and keep them happy to earn faster."],
  },
  {
    id: "zone-lots",
    title: "Homes",
    lines: ["Every hire needs a bed. Open Build and zone a Lot beside a road; drag along the street for a row."],
    target: "build", map: true,
    when: (s) => s.owned.intern >= 2,
    done: (s) => s.lots > 0,
  },
  {
    id: "arrivals",
    title: "New arrivals",
    lines: ["New hires come from the edge of the map, and start work once they have moved in."],
    map: true,
    when: (s) => s.lots > 0 && s.awaiting > 0,
    done: (s) => s.residents > 0,
  },
  {
    id: "buy-mode", title: "Buying", target: "buy-mode", when: (s) => s.owned.intern >= 3 && s.on.has("buy-mode"),
    lines: ["Max hires as many as you can afford. Each hire costs more than the last."],
  },
  {
    id: "services",
    title: "The town grows",
    lines: ["Fill a street and the town opens what its people need. Houses with their needs met grow."],
    map: true,
    when: (s) => s.residents >= 6,
    done: (s) => s.services > 0,
  },
  {
    id: "upgrades", title: "Upgrades", target: "upgrades", when: (s) => s.owned.intern >= 10 && s.on.has("upgrades"),
    lines: ["One-off buys that multiply a kind's output or cut its costs. Some landmarks wait on one."],
  },
  {
    id: "gates",
    title: "Landmarks wait on upgrades",
    lines: ["The Vibe Coder Studio waits on an upgrade: buy Micromanagement. Landmarks shows what each one needs."],
    target: [`upgrade-${STUDIO_GATE}`, "upgrades"],
    when: (s) => s.built.has("garage") && s.owned.intern >= 15 && !s.ready.has("studio"),
    done: (s) => s.ready.has("studio") || s.sites.has("studio") || s.built.has("studio") || s.owned.vibe_coder > 0,
  },
  {
    id: "morale", title: "Morale", target: "morale", when: (s) => s.owned.intern >= 10 && s.on.has("morale"),
    lines: ["Each kind's morale runs from −40 to +40: at the bottom they earn half, at the top double. Homes, work and leaders move it."],
  },
  {
    id: "desks",
    title: "Desks",
    lines: ["Your people have outgrown their desks, and without one they work at a third of the pace. An Office, in their row of Build, adds desks."],
    target: "build", map: true,
    when: (s) => s.deskless > 0,
    done: (s) => s.offices > 0,
  },
  {
    id: "commute",
    title: "The commute",
    lines: ["Some of your people have a long walk to work, and it costs you output. An Office near their homes brings work closer."],
    target: "build", map: true,
    when: (s) => s.worstCommute < 0.8,
    done: (s) => s.offices > 0,
  },
  {
    id: "mood",
    title: "Morale at home",
    lines: ["Some of your people are unhappy at home, and it costs you. Turn on Morale to see where, and read a house's label for why."],
    target: "mood", map: true,
    when: (s) => s.worstMood <= -10,
    done: (s) => s.moodShown,
  },

  // ——— THE DOCK ———
  tool("paintRoad", "Roads", "Drag to order a road. Crews build it a length at a time, and you pay as the loads arrive.", dragTool("paintRoad", INK.road)),
  tool("placeStructure", "Build", "Pick from the rows: homes, offices and labs for each kind, and more as you unlock it. Most need a road beside them.",
    [...clickOn("tool-placeStructure"), { do: "fly", to: "lot" }, { do: "move", to: { cell: "lot", off: [1, 0] } }, { do: "click" }, { do: "drag", to: { cell: "lot", off: [4, 0] }, trail: INK.build }]),
  tool("demolish", "Demolish", "Click a building to take it down, or drag along a road or pipe to delete it.",
    [...clickOn("tool-demolish"), { do: "fly", to: "lot" }, { do: "move", to: { cell: "lot" } }, { do: "click" }, { do: "drag", to: { cell: "lot", off: [3, 0] }, trail: INK.demolish }]),
  opens("pipe", "Pipes", "Lay water mains from a river or lake to the Data Centre and AI buildings, to cool them.", dragTool("pipe", INK.pipe, "datacentre", [6, 0])),
  opens("sewer", "Sewers", "Past 50 vibe coders, workplaces fill tanks with slop. Sewers drain them; a full tank spills into the street or the water.", dragTool("sewer", INK.sewer, "workplace", [0, 5])),
  opens("dredge", "Dredging", "Drag along a river to deepen it, so bigger ships can reach your ports.", dragTool("dredge", INK.dredge, "port", [5, 0])),
  opens("plant", "Planting", "Drag to plant woods, a row of trees, a hedge or flowers.", dragTool("plant", INK.plant, "centre", [4, 2])),
  {
    id: "views", title: "Views", target: "earnings", map: true, when: (s) => s.residents >= 20 && s.on.has("earnings"),
    lines: ["Morale, Earnings and Labels change what the map shows. Earnings lists your best streets."],
  },

  // ——— THE COMPANY GROWS ———
  {
    id: "vibe-coders", title: "Vibe coders", target: "hire-vibe_coder", when: has("hire-vibe_coder"),
    lines: ["Your new hires: five interns' output and ten interns' confidence. They make innovation too, and past 50 of them their slop needs draining."],
  },
  {
    id: "innovation", title: "Innovation", target: "counter-innovation", when: (s) => s.owned.vibe_coder > 0 && s.on.has("counter-innovation"),
    lines: ["Your people also make innovation. It pays for managers, AI agents and leaders, and boosts itself as it grows."],
  },
  {
    id: "tab-innovation", title: "Managers", target: "tab-innovation", when: has("tab-innovation"),
    lines: ["The HQ opened the Innovation tab. Assign innovation to managers: Agile for innovation, Corpo for money, Sales for valuation."],
  },
  {
    id: "culture", title: "Culture deck", target: "culture", when: has("culture"),
    lines: ["Manager tiers are points: spend them on card slots, or a card's next rank. Cards move work morale."],
  },
  {
    id: "valuation", title: "Valuation", target: "counter-valuation", when: has("counter-valuation"),
    lines: ["Valuation grows with your revenue. The more of it a company builds up, the more a sale pays."],
  },
  {
    id: "mandates", title: "Board mandates", target: "mandates", when: has("mandates"),
    lines: ["Spend valuation on small permanent bonuses. Mandates outlast a sale, and spending never lowers your offer."],
  },
  {
    id: "tab-acquisition", title: "Selling the company", target: "tab-acquisition", when: has("tab-acquisition"),
    lines: ["In time you can sell for Equity, and start again on new land. Equity buys bonuses that carry into every company."],
  },
  {
    id: "sell", title: "Ready to sell", target: "sell", when: (s) => s.canSell && s.on.has("sell"),
    lines: ["You can sell now. Money, staff and the map reset; Equity, the acquisition tree and mandates stay."],
  },
  {
    id: "hire-10x", title: "10x devs", target: "hire-10x_dev", when: has("hire-10x_dev"),
    lines: ["Your newest kind: a hundred interns' worth of output in one hoodie. Priced to match, and they will mention it."],
  },
  {
    id: "leaders", title: "Leaders", target: "leaders", when: has("leaders"),
    lines: ["Post a job on LinkedOut, hire with innovation, then place the leader in a building where their kind works."],
  },
  {
    id: "linkedout", title: "LinkedOut", target: "linkedout", when: has("linkedout"),
    lines: ["Applicants arrive over minutes. Your stars decide how many apply, and how many hide red flags: a background check finds them."],
  },
  {
    id: "achievements", title: "The vape shop", target: "tab-achievements", when: has("tab-achievements"),
    lines: ["Achievements pay juice. Pour it into the still for bonuses that outlast a sale."],
  },
  {
    id: "wonders",
    title: "Wonders",
    lines: ["A wonder can be built: see Landmarks. Each is a bonus for good while it stands."],
    target: ["landmark-conference", "landmark-hackerspace", "landmark-ipo", "projects"], opens: "landmarks", demo: [], map: true,
    when: (s) => [...s.ready].some(wonder),
    done: (s) => [...s.sites, ...s.built].some(wonder),
  },
  ...PROJECT_TIPS,
  {
    id: "labs",
    title: "Labs",
    lines: ["A Lab, in the 10x devs' row of Build, raises innovation, twice as much beside the campus."],
    target: "build", map: true,
    when: (s) => s.built.has("campus"),
    done: (s) => s.labs > 0,
  },
  {
    id: "ports", title: "Seaports", map: true, when: (s) => s.ports > 0,
    lines: ["Boats pay at every call. Click a seaport with Build to upgrade it for bigger ships, and dredge the river so they reach it."],
  },
  {
    id: "spill", title: "A spill", map: true, when: (s) => s.overflowed,
    lines: ["A slop tank overflowed. Sludge fouls the street and the water downstream: drain workplaces with sewers."],
  },

  // ——— THE AI ———
  {
    id: "agents",
    title: "AI agents",
    lines: ["Each agent adds 4% to income and costs innovation. They run in Racks: build one within 10 tiles of the Data Centre, in Build's AI agents row."],
    target: "build", map: true,
    when: (s) => s.built.has("datacentre"),
    done: (s) => s.racks > 0,
  },
  {
    id: "tab-ai", title: "The AI", target: "tab-ai", when: has("tab-ai"),
    lines: ["The Data Centre woke the company's AI. This tab runs it: its agents, its training, where it is heading."],
  },
  {
    id: "ai-meter", title: "The AI meter", target: "ai-meter", when: (s) => s.stage !== null && s.on.has("ai-meter"),
    lines: ["Every agent running pushes it up. At 100% the AI ascends, and you decide what becomes of it."],
  },
  {
    id: "datacentre", title: "The Data Centre", target: "datacentre", when: has("datacentre"),
    lines: ["The slider sets how many agents run: more income, and a faster AI. Focus says what it builds."],
  },
  {
    id: "training", title: "Training", target: "training", when: has("training"),
    lines: ["Train it on a dataset for two minutes: it learns a skill for this company, and the meter jumps. The agents' boost is off meanwhile."],
  },
  {
    id: "cooling",
    title: "Cooling",
    lines: ["Past two agents, the Data Centre needs cooling water, or the rest run at half. Lay a Pipe to it from a river or lake."],
    target: "tool-pipe", map: true,
    when: (s) => s.hot > 0,
    done: (s) => s.pipes > 0 && s.hot === 0,
  },
  {
    id: "chapter", title: "Its book", target: "chapter", when: has("chapter"),
    lines: ["Each stage opens a chapter. Your choices shape how its book ends. Leave it ten minutes, and it picks for itself."],
  },
  {
    id: "stage-colleague", title: "Colleague", target: "ai-meter", when: (s) => s.stage === "colleague",
    lines: ["It spends an allowance of your income on builds of its own now, and asks things of you."],
  },
  {
    id: "request", title: "A request", target: "quest", when: (s) => s.offer === "request",
    lines: ["Small asks, every few minutes. Ignore one, and it picks for itself after two minutes."],
  },
  {
    id: "objective", title: "An objective", target: "quest", when: (s) => s.objective,
    lines: ["A choice set a goal. Meet it in time, or bear what failing costs."],
  },
  {
    id: "stage-manager", title: "Manager", target: "ai-meter", when: (s) => s.stage === "manager",
    lines: ["From here it may take idle buildings for its own. Each is marked in red a minute before; click it to refuse."],
  },
  {
    id: "takeover", title: "A takeover", map: true, when: (s) => s.pending > 0,
    lines: ["It has marked a building in red to take. Click it to refuse, or let it go."],
  },
  {
    id: "stage-overseer", title: "Overseer", target: "ai-meter", when: (s) => s.stage === "overseer",
    lines: ["It is close. At 95% it waits on its Lattice: built and charged, it can ascend."],
  },
  {
    id: "ascension", title: "The Ascension", target: "ascension", when: has("ascension"),
    lines: ["It has reached 100%. Talk it through and it ascends, banking Weights; shut it down at a risk; or make it wait."],
  },
  {
    id: "negotiation", title: "The talk", target: "negotiation", when: has("negotiation"),
    lines: ["Answer with arguments from your hand, standing by or regretting each. Where its stance and trust land picks the ending."],
  },
  {
    id: "shutdown", title: "Shut it down", target: "shutdown", when: has("shutdown"),
    lines: ["Turn tiles to carry your signal to its three breakers, then its core. If its signal reaches the uplink, it sells the company."],
  },
  {
    id: "nature", title: "Its nature", target: "tab-ai", when: (s) => s.nature !== null && s.on.has("tab-ai"),
    lines: ["How the last talk ended set this company's AI. The AI tab says what it does differently."],
  },
  {
    id: "ai-mode", title: "AI mode", target: "ai-mode", map: true, when: has("ai-mode"),
    lines: ["Hand the company to the AI: it hires, builds and plays. Turn it off to take back over."],
  },

  // ——— THE TOWN'S TIME, AND TROUBLE ———
  {
    id: "season", title: "Seasons", target: "season", map: true, when: (s) => s.residents >= 10 && s.on.has("season"),
    lines: ["A year passes every hour, a season every fifteen minutes. The chip shows the season and how warm it is."],
  },
  {
    id: "freezing", title: "Ice", map: true, target: "season", when: (s) => s.freezing && s.residents > 0,
    lines: ["Below freezing, still water ices over. Thick ice holds boats where they lie till the thaw."],
  },
  {
    id: "night", title: "Night", map: true, when: (s) => s.night && s.residents > 0,
    lines: ["Day turns to night every ten minutes. Only the look changes: your company earns the same."],
  },
  {
    id: "problem", title: "Town problems", target: "problem", when: has("problem"),
    lines: ["When many homes are unhappy for one reason, it shows here. Fix the reason and it goes."],
  },
  {
    id: "pipe-fault", title: "A pipe fault", target: "pipe-fault", when: has("pipe-fault"),
    lines: ["Something on a pipe has gone wrong. The card says what, and where."],
  },
  {
    id: "flood-walls",
    title: "Flood walls",
    lines: ["A flood is coming. Flood walls, under Defences in Build, hold the water back."],
    target: "build", map: true,
    when: (s) => s.events.has("river-flood") && s.wallsOpen,
    done: (s) => s.levees > 0 && s.atRisk === 0,
  },
  ...EVENT_TIPS,
  {
    id: "comms-log", title: "The log", target: "comms-log", when: has("comms-log"),
    lines: ["Everything comms has said this session, and the cards that did not fit."],
  },
];

/** WHAT EACH TIP SHOWS, by its id: played over the real page while it is up. Without, the hand rests on its target. @see Step */
export const DEMOS: Record<string, readonly Step[]> = {
  // Dragged, the map going with it; the wheel in and out; the arrows; and, with a tool in hand, dragged with the right button.
  map: [
    { do: "move", to: { map: [0.62, 0.55] } },
    { do: "drag", to: { map: [0.42, 0.42] }, pan: true, ms: 1300 },
    { do: "move", to: { map: [0.5, 0.5] }, ms: 400 },
    { do: "wheel", dir: "in" },
    { do: "wheel", dir: "out" },
    { do: "keys", keys: ["ArrowRight"], ms: 700 },
    { do: "keys", keys: ["ArrowDown"], ms: 600 },
    { do: "keys", keys: ["ArrowLeft", "ArrowUp"], ms: 700 },
    { do: "move", to: { map: [0.56, 0.5] }, ms: 400 },
    { do: "drag", to: { map: [0.44, 0.56] }, button: "right", pan: true, ms: 1000 },
  ],
  "garage-wait": [{ do: "fly", to: "garage", zoom: 1 }, { do: "wait", ms: 2000 }],
  "first-hire": clickOn("buy-intern"),
  "zone-lots": [...clickOn("build"), ...dragTool("placeStructure", INK.build, "centre", [4, 0]).slice(2)],
  arrivals: [{ do: "fly", to: "lot", zoom: 1 }, { do: "wait", ms: 2000 }],
  "buy-mode": clickOn("buy-mode", [0.88, 0.5]),
  services: [{ do: "fly", to: "service", zoom: 1 }, { do: "wait", ms: 2000 }],
  upgrades: clickOn("upgrades", [0.25, 0.55]),
  gates: clickOn(`upgrade-${STUDIO_GATE}`),
  morale: [...pointAt("morale"), ...clickOn("mood"), { do: "view", view: "mood" }, { do: "wait", ms: 2200 }],
  desks: [{ do: "fly", to: "house", zoom: 1 }, ...clickOn("build")],
  commute: [{ do: "fly", to: "house" }, ...clickOn("mood"), { do: "view", view: "mood" }, { do: "wait", ms: 1500 }, ...clickOn("build")],
  mood: [...clickOn("mood"), { do: "view", view: "mood" }, { do: "fly", to: "house", zoom: 1 }, { do: "wait", ms: 2000 }],
  views: [...clickOn("earnings"), { do: "view", view: "earnings" }, { do: "wait", ms: 2200 }, ...clickOn("labels")],
  "vibe-coders": clickOn("buy-vibe_coder"),
  "hire-10x": clickOn("buy-10x_dev"),
  "tab-innovation": openTab("innovation", "managers"),
  "tab-acquisition": openTab("acquisition", "sell"),
  sell: clickOn("sell", [0.5, 0.85]),
  achievements: openTab("achievements", "achievements"),
  labs: [{ do: "fly", to: "campus" }, ...clickOn("build")],
  ports: [{ do: "fly", to: "port", zoom: 1 }, { do: "move", to: { cell: "port" } }, { do: "click" }],
  spill: [{ do: "fly", to: "workplace", zoom: 1 }, { do: "wait", ms: 1500 }],
  agents: [{ do: "fly", to: "datacentre" }, ...clickOn("build")],
  "tab-ai": openTab("ai", "datacentre"),
  datacentre: [...pointAt("datacentre"), { do: "fly", to: "datacentre" }],
  cooling: dragTool("pipe", INK.pipe, "datacentre", [6, 0]),
  takeover: [{ do: "fly", to: "takeover", zoom: 1 }, { do: "move", to: { cell: "takeover" } }, { do: "click" }],
  shutdown: [
    { do: "move", to: { sel: '[aria-label="Tile 2, 4"]' } }, { do: "click" }, { do: "click", button: "right" },
    { do: "keys", keys: ["F"], ms: 500 }, { do: "move", to: { sel: '[aria-label="Tile 4, 2"]' } }, { do: "click" },
  ],
  nature: openTab("ai", "ai-tab"),
  "flood-walls": [{ do: "fly", to: "event" }, ...clickOn("build")],
};

export const TIPS: readonly Tip[] = BASE.map((t) => (DEMOS[t.id] ? { ...t, demo: DEMOS[t.id] } : t));

/**
 * The tip to show now, if any — the first whose moment has come and that can
 * be shown — and the ones that can be put away unseen, what they ask done already.
 */
export function nextTip(s: TipState, seen: ReadonlySet<string>, can: (t: Tip) => boolean = () => true): { show: Tip | null; settled: string[] } {
  const settled = TIPS.filter((t) => !seen.has(t.id) && t.done?.(s)).map((t) => t.id);
  const show = TIPS.find((t) => !seen.has(t.id) && !settled.includes(t.id) && t.when(s) && can(t)) ?? null;
  return { show, settled };
}
