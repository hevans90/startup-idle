/**
 * THE TUTORIALS: a few, each a run of STAGES through one part of the game,
 * starting the moment it is unlocked — the first company, the studio, slop,
 * the HQ, the campus, the AI — once, for good. A stage is READ (the game
 * stops, the thing lit, Next) or DONE (the game runs, the thing glows, a card
 * beside it says what to do, and the tutorial moves on once it is). Begun
 * again, or for a company ahead of it, a tutorial starts after the last stage
 * already done.
 *
 * Pure: each is a question or two about a snapshot. @see TutorialTip, tutorialSnapshot
 */
import { EVENT_DEFS } from "../../world/events/defs";
import type { EventKind } from "../../world/events/events";
import type { Season } from "../../world/calendar";
import type { WeatherKind } from "../../world/weather";
import { COLD_WORK, HEAT_REACH } from "../../world/winter";
import type { Stage } from "../../state/ai-singularity.store";
import { PROJECTS } from "../projects";
import { clickOn, type Step } from "./demo";
import type { AiView } from "../../state/ai-tab.store";
import type { SidebarTab } from "../../state/global-settings.store";

/** What the tips can see. */
export type TipState = {
  /** Every handle on screen now: `data-hint`s, and each dock tool as `tool-<id>`. */
  on: ReadonlySet<string>;
  /** In a company (a founder chosen); and its map up and in play. */
  run: boolean;
  map: boolean;
  /** The company's map loaded — or put away as a picture, which nothing is waited on for. @see mapReading */
  loaded: boolean;
  /** The tool in hand. */
  tool: string;
  owned: { intern: number; vibe_coder: number; "10x_dev": number };
  /** The managers open and the innovation held for one more; how many are assigned. */
  canManage: boolean;
  managed: number;
  /** The AI tab open and the innovation held for the pilot; and the pilot begun. */
  canPilot: boolean;
  piloted: boolean;
  /** A mandate the board would pass now; and how many it has, in any company. */
  canMandate: boolean;
  mandates: number;
  /** Upgrades on offer now, not bought; and the ones bought. */
  upgrades: number;
  bought: ReadonlySet<string>;
  /** A founder held to one kind: no studio, no campus, nobody else to hire. */
  oneKind: boolean;
  /** Ordered and not finished: buildings going up, by what they are, and lines being laid — `main`, `drain` (a sewer's connection), `sewer` (a trunk). What a card asked for is done once it is ordered. */
  works: ReadonlySet<string>;
  /** Projects standing, with a site going up, and ready to start NOW — none while another goes up. @see tutorialSnapshot */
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
  /** Beds for vibe coders, laid out on the map and off it. */
  vibeBeds: number;
  /** Agents running hot for want of cooling; water main tiles laid — a sewer connection's are not counted; and whether a main has water to a drinker. */
  hot: number;
  pipes: number;
  piped: boolean;
  /** Freezing now or minutes off it, on a map the winter comes to; homes and workplaces in a boiler house's reach; a winter over. */
  frostNear: boolean;
  heated: number;
  wintered: boolean;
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
  /** Sewer trunk tiles laid; workplaces connected to one. */
  trunks: number;
  sewered: number;
};

/** ONE STAGE of a tutorial: what it says, what it points at, and for one to do, when it is done. */
export type Card = {
  title: string;
  lines: readonly string[];
  /** What it points at: a `data-hint` handle, or a dock tool as `tool-<id>`; several, the most particular first, the first that can be seen. */
  target?: string | readonly string[];
  /** The sidebar tab its target is on, opened for it (and put back after). */
  tab?: SidebarTab;
  /** The AI tab's view its target is in, opened (and put back) with it. */
  view?: AiView;
  /** What it opens while it is up, and closes after if it was shut: the landmarks log, its row lit. */
  opens?: "landmarks";
  /** What a read stage shows, played on a loop while it is up. @see Step */
  demo?: readonly Step[];
  /** Its page in the wiki, if not the page for what it points at. @see WikiOverlay */
  wiki?: string;
  /** Part of the tutorial only if so when it starts. */
  only?: (s: TipState) => boolean;
  /** Up only while this holds: a landmark's site is asked for while it can be chosen. Till then the tutorial stands by, and others may come. */
  when?: (s: TipState) => boolean;
  /** Nothing to do but wait: it is put away with "Got it", and the tutorial goes on once it is over. */
  wait?: true;
  /** A stage TO DO: done when this holds. Without, a stage to read. */
  until?: (s: TipState) => boolean;
};

/** A TUTORIAL: its stages, played in order from the moment it is unlocked. */
export type Tip = {
  id: string;
  /** Older tips it stands for: seen any of them, it is seen. */
  was?: readonly string[];
  /** Whether its moment has come: the unlock. */
  when: (s: TipState) => boolean;
  /** Everything it would teach, done already: put away unseen. */
  done?: (s: TipState) => boolean;
  /** About the map: only while it is up and in play. */
  map?: boolean;
  /** About the kinds a company grows into: not for a founder held to one. */
  kinds?: boolean;
  /** About a screen between companies (or over the game, its own): shown with no company running. */
  menu?: boolean;
  /**
   * WARNS OF A LOSS, and how soon: it does not wait its turn behind a card to do, which may be up for minutes. That
   * one steps back for it, and for a more urgent one yet, and comes back after where it stood. @see urgentOver
   */
  urgent?: number;
  /** Its moment gone with nothing done: its card to do goes with it, unseen, and comes again with the next. */
  gone?: (s: TipState) => boolean;
  cards: readonly Card[];
};

/** Whether a tutorial at `card` is to be put away unseen: its moment is gone, and what it asks was not done. @see Tip.gone */
export const isGone = (t: Pick<Tip, "gone">, card: Pick<Card, "until">, s: TipState): boolean => !!t.gone?.(s) && !card.until?.(s);

const has = (h: string) => (s: TipState) => s.on.has(h);
/** The upgrade the studio waits on. */
const STUDIO_GATE = PROJECTS.find((p) => p.id === "studio")!.gate.upgrade!;

/** A stage's handles, the most particular first. */
export const targetsOf = (t: Pick<Card, "target">): readonly string[] => (t.target === undefined ? [] : typeof t.target === "string" ? [t.target] : t.target);
/** Handles on the map's side of a phone's screen: its dock, its landmarks, its events. */
const ON_MAP = /^(map|build|event|projects|ai-mode|season|tool-.+|landmark-.+)$/;
/** WHICH OF A PHONE'S TWO SIDES a stage is done or read on: the company's for a tab, the map's for what is on it; null for either. */
export function sideOf(c: Pick<Card, "tab" | "opens" | "target" | "until">): "company" | "map" | null {
  if (c.tab) return "company";
  const at = targetsOf(c);
  if (c.opens || at.some((h) => ON_MAP.test(h)) || (c.until && !at.length)) return "map";
  return at.some((h) => h.startsWith("tab-")) ? "company" : null;
}
const wonder = (id: string) => ["conference", "hackerspace", "ipo"].includes(id);
const pitch = (id: string) => PROJECTS.find((p) => p.id === id)!.pitch;

/** The landmarks that bring a new kind of employee, introduced as one. */
export const NEW_KIND: Partial<Record<string, string>> = {
  studio: "Meet a new kind of employee: the vibe coder. They don't read the code, they feel it. Your interns build the studio; then you can hire them.",
  campus: "Meet a new kind of employee: the 10x dev. Ten times the output, a hundred times the ego. Build them a campus and you can hire them.",
};

/** A landmark's two stages to do: its site chosen from Landmarks — or, for one that rises where another stands, begun there — and it built. */
const landmark = (id: string, name: string, line: string, builders: string, ask = "Choose its site in Landmarks, beside a road."): Card[] => [
  {
    title: name, target: [`landmark-${id}`, "projects"], opens: "landmarks", lines: [line, ask],
    when: (s) => s.ready.has(id), until: (s) => s.sites.has(id) || s.built.has(id),
  },
  { title: "Building it", lines: [`${builders} build it, away from their desks. Raise its priority in Landmarks to go faster.`], target: [`landmark-${id}`, "projects"], opens: "landmarks", wait: true, until: (s) => s.built.has(id) },
];

/** The map: dragged, the wheel in and out, the arrows, and with a tool in hand the right button. */
const MAP_DEMO: readonly Step[] = [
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
];

/** One card to read, alone. */
const note = (id: string, title: string, line: string, when: (s: TipState) => boolean, more: Partial<Tip> & Partial<Card> = {}): Tip => {
  const { was, map, menu, urgent, done, ...card } = more;
  return { id, when, was, map, menu, urgent, done, cards: [{ title, lines: [line], ...card }] };
};

const BASE: readonly Tip[] = [
  // ——— BETWEEN COMPANIES (none on the founding screens: each says what to do) ———
  note("skill-tree", "The skill tree", "Spend Equity from your sales on permanent bonuses. They carry into every company.", has("skill-tree"), { menu: true, target: "skill-tree" }),
  note("machine", "The Machine", "Weights, banked at each Ascension, buy nodes here. They carry into every generation.", has("machine"), { menu: true, target: "machine" }),

  // ——— YOUR FIRST COMPANY: from the map to people at work in it ———
  {
    id: "map", map: true, kinds: true, when: (s) => s.map,
    was: ["garage-site", "garage-wait", "first-hire", "zone-lots", "money", "arrivals", "morale", "tool-paintRoad", "tool-placeStructure"],
    done: (s) => s.built.has("garage") && s.owned.intern > 0 && s.residents > 0,
    cards: [
      { title: "The map", target: "map", demo: MAP_DEMO, lines: ["Drag to pan; scroll or pinch to zoom; arrow keys pan too. With a tool in hand, pan with the right button."] },
      {
        title: "Your first project", target: ["landmark-garage", "projects"], opens: "landmarks",
        lines: ["Every company starts in a garage. Choose a site for the Founder's Garage in Landmarks, beside the road."],
        until: (s) => s.sites.has("garage") || s.built.has("garage"),
      },
      { title: "Building it", target: ["landmark-garage", "projects"], opens: "landmarks", wait: true, lines: ["You drive in and build the garage yourself. Landmarks shows how far along it is."], until: (s) => s.built.has("garage") },
      { title: "Hiring", target: "hire-intern", tab: "employees", lines: ["The garage is open. Hire your first intern: each one earns you money every second."], until: (s) => s.owned.intern > 0 },
      { title: "Money", target: "counter-money", lines: ["Your people earn every second. Each hire costs more than the last; Max buys as many as you can afford."] },
      {
        title: "Homes", target: "build", lines: ["Every hire needs a bed. Open Build, pick a Lot and drag it along a road for a row."],
        until: (s) => s.lots > 0,
      },
      {
        // (The garage sleeps the first two: with no more hired, nobody would ever move in to the Lot. @see foundingRemoteBeds)
        title: "Filling the Lot", target: "hire-intern", tab: "employees", lines: ["The garage sleeps your first interns. The Lot has beds for more: hire another."],
        until: (s) => s.lots > 0 && (s.awaiting > 0 || s.residents > 0),
      },
      { title: "Moving in", lines: ["New hires come in from the map's edge, and start work once they have moved in."], wait: true, until: (s) => s.residents > 0 },
      {
        title: "Morale", target: "morale", tab: "employees", demo: [...clickOn("morale-view"), { do: "view", view: "mood" }, { do: "wait", ms: 2200 }],
        lines: ["Each kind's morale runs from −40 to +40: at the bottom they earn half, at the top double. The Morale view shows who is unhappy at home."],
      },
    ],
  },

  // ——— A NEW KIND: the first upgrade, the studio, vibe coders ———
  {
    id: "upgrades", was: ["gates", "project-studio", "vibe-coders", "innovation"], kinds: true, when: (s) => s.upgrades > 0,
    done: (s) => s.built.has("studio") && s.owned.vibe_coder > 0,
    cards: [
      { title: "Upgrades", target: "upgrades", tab: "employees", lines: ["One-off buys that multiply a kind's output or cut its costs. A new one comes as you hire."] },
      {
        title: "Micromanagement", target: [`upgrade-${STUDIO_GATE}`, "upgrades"], tab: "employees",
        lines: ["The Vibe Coder Studio waits on this upgrade. Buy it to choose a site."],
        // (Bought, not `ready`: that waits on whatever else is going up, and this would go on asking for what was bought.)
        until: (s) => s.bought.has(STUDIO_GATE) || s.sites.has("studio") || s.built.has("studio"),
      },
      ...landmark("studio", "The Vibe Coder Studio", NEW_KIND.studio!, "Your interns"),
      // (Their beds first: the studio opens with none, and the button beside the next card would read "No beds".)
      {
        title: "Beds for them", target: "build", lines: ["Vibe coders need homes of their own. Lay a Lot from their row of Build, along a road."],
        until: (s) => s.owned.vibe_coder > 0 || (s.built.has("studio") && s.vibeBeds > 0),
      },
      { title: "Vibe coders", target: "hire-vibe_coder", tab: "employees", lines: ["Five interns' output and ten interns' confidence. Hire one."], until: (s) => s.owned.vibe_coder > 0 },
    ],
  },
  {
    id: "desks", map: true, urgent: 1, when: (s) => s.deskless > 0, done: (s) => s.offices > 0,
    cards: [{
      title: "Desks", target: "build", until: (s) => s.offices > 0,
      lines: ["Your people have outgrown their desks: without one they work at a third of the pace. Build an Office from their row of Build, near their homes."],
    }],
  },

  // ——— SLOP: past 50 vibe coders ———
  {
    id: "tool-sewer", was: ["spill"], map: true, urgent: 1, when: has("tool-sewer"), done: (s) => s.sewered > 0,
    cards: [
      { title: "Slop", target: "slop", lines: ["Past 50 vibe coders, workplaces fill tanks with slop. A full tank spills into the street and the water downstream."] },
      {
        title: "A sewer trunk", target: "tool-sewer", lines: ["Pick Sewer and drag a trunk from a river towards your offices. It runs under roads."],
        until: (s) => s.trunks > 0 || s.works.has("sewer"),
      },
      {
        title: "Connections", target: "tool-sewer", lines: ["Drag from a workplace's slop port to a manhole on the trunk. Boxed in by roads? Drag to a manhole in the road."],
        // (Once there is a trunk to join, and not while a connection drawn is being laid.)
        when: (s) => s.trunks > 0 && !s.works.has("drain"), until: (s) => s.sewered > 0,
      },
    ],
  },

  // ——— THE HQ: valuation ———
  {
    id: "project-hq", was: ["valuation"], map: true, when: (s) => s.ready.has("hq"), done: (s) => s.built.has("hq"),
    cards: [
      ...landmark("hq", "Company HQ", pitch("hq"), "Your people", "Press Build in Landmarks: it rises where the garage stands."),
      { title: "Valuation", target: ["counter-valuation", "tab-valuation"], lines: ["Valuation grows with your revenue. The more a company builds up, the more a sale pays."] },
    ],
  },
  // (Once the board would pass one: it meets in its Boardroom, long after the HQ.)
  note("board-mandates", "Board mandates", "Spend valuation on small permanent bonuses. Mandates outlast a sale.", (s) => s.canMandate,
    { was: ["mandates"], done: (s) => s.mandates > 0, target: ["mandates", "tab-valuation"], tab: "valuation" }),

  // ——— WHAT INNOVATION BUYS, each once there is enough of it: the HQ stands long before the first whole point does ———
  {
    id: "managers", was: ["tab-innovation", "culture"], when: (s) => s.canManage, done: (s) => s.managed > 0,
    cards: [{
      title: "Managers", target: ["managers", "tab-innovation"], tab: "innovation", until: (s) => s.managed > 0,
      lines: ["Assign innovation to a manager: Agile for innovation, Corpo for money, Sales for valuation. Their tiers buy culture cards."],
    }],
  },
  {
    id: "pilot", when: (s) => s.canPilot, done: (s) => s.piloted || s.built.has("datacentre"),
    cards: [{
      title: "The AI's pilot", target: ["datacentre", "tab-ai"], tab: "ai", view: "datacentre", until: (s) => s.piloted || s.built.has("datacentre"),
      lines: ["You have the innovation for the pilot: two AI agents on the office's own machines, each adding to all income. The Data Centre does not wait for it."],
    }],
  },

  // ——— THE CAMPUS: 10x devs ———
  {
    id: "project-campus", was: ["hire-10x", "labs"], map: true, kinds: true, when: (s) => s.ready.has("campus"), done: (s) => s.built.has("campus") && s.labs > 0,
    cards: [
      ...landmark("campus", "The Campus", NEW_KIND.campus!, "Your interns and vibe coders"),
      { title: "10x devs", target: "hire-10x_dev", tab: "employees", lines: ["A hundred interns' worth of output in one hoodie. Hire one."], until: (s) => s.owned["10x_dev"] > 0 },
      { title: "Innovation", target: "counter-innovation", lines: ["10x devs make nearly all of a company's innovation. It pays for managers, AI agents and leaders, and raises all income while you hold it."] },
      { title: "Labs", target: "build", lines: ["A Lab, in the 10x devs' row of Build, raises innovation, twice as much beside the campus."], until: (s) => s.labs > 0 || s.works.has("lab") },
    ],
  },

  // ——— THE AI: the Data Centre and its agents ———
  {
    id: "project-datacentre", was: ["tab-ai", "agents", "datacentre", "ai-meter", "training"], map: true,
    // (The AI tab, where it is commissioned, comes with the HQ.)
    when: (s) => s.ready.has("datacentre") && s.built.has("hq"), done: (s) => s.built.has("datacentre") && s.racks > 0,
    cards: [
      {
        title: "The Data Centre", target: ["site-datacentre", "datacentre", "tab-ai"], tab: "ai", view: "datacentre", lines: [pitch("datacentre"), "It is commissioned in the AI tab: choose a site beside a road."],
        when: (s) => s.ready.has("datacentre") && s.built.has("hq"), until: (s) => s.sites.has("datacentre") || s.built.has("datacentre"),
      },
      { title: "Building it", target: ["datacentre", "tab-ai"], tab: "ai", view: "datacentre", wait: true, lines: ["Your vibe coders and 10x devs build it, away from their desks. Raise its priority in the AI tab to go faster."], until: (s) => s.built.has("datacentre") },
      { title: "The AI", target: ["ai-meter", "tab-ai"], lines: ["The Data Centre woke the company's AI. Agents at work and training fill its meter; at 100% it asks to go."] },
      { title: "A rack", target: ["add-rack", "racks", "tab-ai"], tab: "ai", view: "datacentre", lines: ["Past the pilot's two, agents run in racks. Add one from the AI tab, within 10 tiles of the Data Centre."], until: (s) => s.racks > 0 || s.works.has("rack") },
      { title: "What the agents do", target: ["split", "tab-ai"], tab: "ai", view: "model", lines: ["In The Model, split the agents: at work for income, training for skills, on oversight to contain it. Each agent costs innovation."] },
      { title: "Training", target: ["training", "tab-ai"], tab: "ai", view: "model", lines: ["Choose a dataset. The agents on training work through its levels: each teaches the model a skill it keeps through a sale, and jumps the meter."] },
    ],
  },
  {
    id: "cooling", map: true, urgent: 1, when: (s) => s.hot > 0, done: (s) => s.pipes > 0 && s.hot === 0,
    cards: [{
      // (Not `hot === 0` alone: that holds from the start of every game, and the tutorial would be put away before any agent ran hot. @see cardsFor)
      // (And the first water delivered will do: a main laid as asked in a winter can freeze shut before every agent is cool. @see onMains)
      title: "Cooling", target: "tool-pipe", when: (s) => !s.works.has("main"), until: (s) => s.pipes > 0 && (s.piped || s.hot === 0),
      lines: ["Past two agents, the Data Centre needs cooling water, or the rest run at half. Lay a Pipe to it from a river or lake."],
    }],
  },

  // ——— WINTER: before the first frost ———
  {
    id: "first-frost", map: true, urgent: 2, when: (s) => s.frostNear && (s.lots > 0 || s.offices > 0), done: (s) => s.heated > 0 || s.wintered,
    cards: [{
      title: "The first frost", target: "build", wiki: "heating", when: (s) => !s.works.has("boiler"), until: (s) => s.heated > 0 || s.wintered,
      lines: [`In a frost, unheated homes are unhappier and unheated workplaces lose ${COLD_WORK * 100}% of their people. Build a Boiler house, under Winter in Build: it heats ${HEAT_REACH} tiles round.`],
    }],
  },

  // ——— LATER, ONE CARD EACH ———
  {
    id: "wonders", map: true, when: (s) => [...s.ready].some(wonder), done: (s) => [...s.sites, ...s.built].some(wonder),
    cards: [{
      title: "Wonders", target: ["landmark-conference", "landmark-hackerspace", "landmark-ipo", "projects"], opens: "landmarks",
      lines: ["A wonder can be built: a bonus for good while it stands. Begin one in Landmarks."],
      when: (s) => [...s.ready].some(wonder), until: (s) => [...s.sites, ...s.built].some(wonder),
    }],
  },
  note("leaders", "Leaders", "Post a job on LinkedOut and applicants arrive over minutes. Hire with innovation, then place the leader where their kind works.", has("leaders"), { was: ["linkedout"], target: "leaders", tab: "employees" }),
  note("tool-dredge", "Dredging", "Drag along a river to deepen it, so bigger ships reach your ports. Click a seaport with Build to upgrade it.", has("tool-dredge"), { was: ["ports", "project-harbour"], map: true, target: "tool-dredge" }),
  note("achievements", "The vape shop", "Achievements pay juice. Pour it into the still for bonuses that outlast a sale.", has("tab-achievements"), { target: "tab-achievements" }),
  note("sell", "Ready to sell", "You can sell for Equity and start again on new land. Money, staff and the map reset; Equity, the tree and mandates stay.",
    (s) => s.canSell && s.on.has("tab-acquisition"), { was: ["tab-acquisition"], target: ["sell", "tab-acquisition"], tab: "acquisition" }),
  note("stage-colleague", "Colleague", "The AI spends an allowance of your income on builds of its own now, and asks things of you. Ignore a request and it picks for itself.",
    (s) => s.stage === "colleague", { was: ["chapter", "request", "objective"], target: ["ai-meter", "tab-ai"] }),
  note("stage-manager", "Manager", "It may take idle buildings now: each marked in red a minute before, click it to refuse. At 95% it waits on its Lattice.",
    (s) => s.stage === "manager", { was: ["takeover", "stage-overseer"], target: ["ai-meter", "tab-ai"] }),
  note("ascension", "The Ascension", "It has reached 100%. Talk it through and it ascends, banking Weights; shut it down at a risk; or make it wait.", has("ascension"), { target: "ascension" }),
  note("negotiation", "The talk", "Answer with arguments from your hand, standing by or regretting each. Where its stance and trust land picks the ending.", has("negotiation-hand"), { target: ["negotiation-hand", "negotiation"] }),
  note("shutdown", "Shut it down", "Its packets come down the lanes toward your line. Pick a sentry, a firewall or a purge, and click a cell to place it. Hold until the clock runs out, or it sells the company.", has("shutdown"), {
    target: ["shutdown-tools", "shutdown"],
    demo: [
      { do: "move", to: { sel: '[data-tool="sentry"]' } }, { do: "click" },
      { do: "move", to: { sel: "[data-board]" } }, { do: "click" },
      { do: "move", to: { sel: '[data-tool="wall"]' } }, { do: "click" },
    ],
  }),
  note("ai-mode", "AI mode", "Hand the company to the AI: it hires, builds and plays. Turn it off to take back over.", has("ai-mode"), { map: true, target: "ai-mode" }),
  note("events", "Events", "Events come with a warning and a countdown. Pick an answer before it strikes, or it takes the default.", (s) => s.events.size > 0, {
    urgent: 3, was: (Object.keys(EVENT_DEFS) as EventKind[]).map((k) => `event-${k}`), target: "event", demo: [{ do: "fly", to: "event" }, { do: "wait", ms: 2000 }],
  }),
  {
    // (Only with something in the flood's way; and it goes when the flood does, or when nothing is in its way any more.)
    id: "flood-walls", map: true, urgent: 3, when: (s) => s.events.has("river-flood") && s.wallsOpen && s.atRisk > 0,
    gone: (s) => !s.events.has("river-flood") || s.atRisk === 0, done: (s) => s.levees > 0 && s.atRisk === 0,
    cards: [{ title: "Flood walls", target: "build", lines: ["A flood is coming. Flood walls, under Defences in Build, hold the water back."], until: (s) => s.levees > 0 && s.atRisk === 0 }],
  },
];

export const TIPS: readonly Tip[] = BASE;

/**
 * WHETHER THE MAP IS UP, for the tips. Not that its component has mounted (`playing`), which is before there is a
 * renderer, a camera or a scene: the screen over it while it loads has `lifted`, and its `camera` is there.
 * `map` is that, in play and in sight: what a tip about the map, and a demo that moves the camera, wait for.
 * `loaded` is what any tip in a company waits for — it stops the game — the map up, or put away as a `still`.
 */
export function mapReading(m: { run: boolean; playing: boolean; hidden: boolean; lifted: boolean; camera: boolean; still: boolean }): Pick<TipState, "map" | "loaded"> {
  const up = m.run && m.playing && m.lifted && m.camera;
  return { map: up && !m.hidden, loaded: up || (m.run && m.playing && m.still) };
}

/** Whether a tip must wait for the map: one about it, till it is up and in sight; any other in a company, till it has loaded. Only a menu's is for no company. */
export const waitsForMap = (t: Pick<Tip, "map" | "menu">, s: Pick<TipState, "run" | "map" | "loaded">): boolean => (!!t.map && !s.map) || (s.run ? !s.loaded : !t.menu);

/** Whether a tutorial has been seen: it, or any older tip it stands for. */
export const seenTip = (t: Pick<Tip, "id" | "was">, seen: ReadonlySet<string>): boolean => seen.has(t.id) || !!t.was?.some((id) => seen.has(id));

/** A tutorial's stages for now: those for this company, from after the last one already done. */
export function cardsFor(t: Tip, s: TipState): readonly Card[] {
  const cards = t.cards.filter((c) => !c.only || c.only(s));
  let from = 0;
  cards.forEach((c, k) => { if (c.until?.(s)) from = k + 1; });
  return cards.slice(from);
}

/** Whether a stage may come up now: its own moment has come. @see Card.when */
export const stageOpen = (c: Pick<Card, "when">, s: TipState): boolean => !c.when || c.when(s);

/** Whether a stage to do, up now, is to stand by: what it asks can no longer be done, and was not. Another landmark begun first, say. */
export const standsBy = (c: Pick<Card, "when" | "until">, s: TipState): boolean => !stageOpen(c, s) && !c.until?.(s);

/** A stage skipped, as it is remembered: its tutorial and itself. */
export const skipKey = (t: Pick<Tip, "id">, c: Pick<Card, "title">): string => `${t.id}/${c.title}`;

/**
 * WHETHER A TUTORIAL WAITS on a stage that was skipped: the card is not shown again, and the stages after it — which
 * take it as done — come once it is. The rest of the tutorial is never lost with it.
 */
export const waitsOnSkipped = (t: Tip, s: TipState, skipped: ReadonlySet<string>): boolean =>
  skipped.size > 0 && cardsFor(t, s).some((c) => skipped.has(skipKey(t, c)));

/** Tutorials broken off: the stages skipped, and which tutorials they (or turning tutorials off) left unfinished. */
export type Unfinished = { skipped: ReadonlySet<string>; left: ReadonlySet<string> };
const NONE: Unfinished = { skipped: new Set(), left: new Set() };
/**
 * The tutorial to start now, if any — the first whose moment has come and that can
 * be shown — and the ones that can be put away unseen, all they teach done already.
 * One broken off goes on past its moment, once a stage of it is done: a landmark is no longer `ready` when it stands.
 */
export function nextTip(
  s: TipState, seen: ReadonlySet<string>, can: (t: Tip) => boolean = () => true, { skipped, left }: Unfinished = NONE,
): { show: Tip | null; settled: string[] } {
  const settled = TIPS.filter((t) => !seenTip(t, seen) && ((!left.has(t.id) && t.done?.(s)) || !cardsFor(t, s).length)).map((t) => t.id);
  const goesOn = (t: Tip) => s.run && left.has(t.id) && cardsFor(t, s).length < t.cards.length;
  const show = TIPS.find((t) => !seenTip(t, seen) && !settled.includes(t.id) && !(t.kinds && s.oneKind) && !waitsOnSkipped(t, s, skipped) && (t.when(s) || goesOn(t)) && can(t)) ?? null;
  return { show, settled };
}

/**
 * THE LESSON THAT CANNOT WAIT: one more urgent than the tutorial `up`, whose card is one to do, if one's moment has
 * come. Nothing over a card being read: that one is a press from its end, and the game stands still for it.
 */
export function urgentOver(
  up: Pick<Tip, "id" | "urgent">, s: TipState, seen: ReadonlySet<string>, can: (t: Tip) => boolean = () => true, unfinished: Unfinished = NONE,
): Tip | null {
  return TIPS.filter((t) => t.id !== up.id && (t.urgent ?? 0) > (up.urgent ?? 0))
    .sort((a, b) => b.urgent! - a.urgent!)
    .find((t) => nextTip(s, seen, (x) => x === t && can(x), unfinished).show === t) ?? null;
}

/** A tutorial that stepped back at `card`, taken up again: from that stage, or the next left if it was done meanwhile. */
export function takenUp(t: Tip, card: Pick<Card, "title">, s: TipState): readonly Card[] {
  const cards = cardsFor(t, s), at = cards.findIndex((c) => c.title === card.title);
  return at > 0 ? cards.slice(at) : cards;
}
