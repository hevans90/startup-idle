/**
 * THE WIKI'S PAGES: controls and views — each tool in the dock, the map's
 * views, the sidebar's tabs, comms, the tutorial, settings, and time away.
 * The tools from the editor's toolbox and what the play dock does with them;
 * prices from the game's own price functions. @see wiki/model, build-bar,
 * toolbox, comms.store, offline-progress
 */
import { TOOLS as TOOLBOX } from "../../world/edit/toolbox";
import type { ToolId } from "../../world/edit/tools";
import {
  BORE_PER_PIPE, DREDGE_FLOOR, DREDGE_INCOME_SECONDS, PIPE_PER_ROAD, ROAD_FLOOR, ROAD_INCOME_SECONDS, dredgeCost, pipeCost, roadCost,
} from "../../game/build-cost";
import { fellCost, plantCost, timberValue } from "../../game/vegetation-cost";
import { PLANTINGS } from "../../world/vegetation/tend";
import { SPAN_PRICE } from "../../world/sewers/lay";
import { SLOP_FROM } from "../../game/slop";
import { UNDO_WINDOW_MS, clearingPrice } from "../../state/world.store";
import { LOG_MOST, NOTICE_MS, REPORT_MS } from "../../state/comms.store";
import { DOCK_MOST } from "../../ui/comms/comms-dock";
import { MIN_OFFLINE_MS, OFFLINE_CAP_MS, WELCOME_BACK_MS } from "../../game/offline-progress";
import { TIPS } from "../../game/tutorial/tips";
import { useTutorialStore } from "../../state/tutorial.store";
import { MOOD_LIMIT, MOVE_OUT_AT } from "../../world/agents/mood-rules";
import { moodWord } from "../../world/agents/mood";
import { PROJECTS, type FeatureId } from "../../game/projects";
import { DOCK_TOOLS, PLANT_NAMES } from "../../world/play/dock-tools";
import type { Block, Page } from "../model";
import { and, money, safe, time } from "../fmt";

/** What the dock calls each tool, and its hover. @see DOCK_TOOLS */
const DOCK_NAME: Partial<Record<ToolId, string>> = Object.fromEntries(DOCK_TOOLS.map((t) => [t.id, t.label]));
const DOCK_HINT: Partial<Record<ToolId, string>> = Object.fromEntries(DOCK_TOOLS.map((t) => [t.id, t.hint]));
const PLANT_NAME = PLANT_NAMES;
const builtBy = (f: FeatureId) => { const p = PROJECTS.find((q) => q.grants === f); return p ? `[[project-${p.id}|${p.name}]]` : "its landmark"; };

/** A tool's page: its dock name, its place, the editor's name and key, and what it does. */
function toolPage(id: ToolId, p: { summary: string; aliases: string[]; see: string[]; opens: string; hints?: string[]; body: () => Block[] }): Page {
  const t = TOOLBOX[id];
  return {
    id: `tool-${id}`, title: `${DOCK_NAME[id]} tool`, section: "interface",
    summary: p.summary, aliases: [DOCK_NAME[id] ?? id, t?.name ?? "", "tool", ...p.aliases],
    hints: [`tool-${id}`, ...(p.hints ?? [])], see: ["map", ...p.see],
    body: () => [
      { stats: [
        ["Use", `${DOCK_HINT[id]}.`],
        ["Available", p.opens],
      ] },
      ...p.body(),
    ],
  };
}

/** The mood words, by the range of house mood each covers. @see moodWord */
function moodBands(): { word: string; from: number; to: number }[] {
  const out: { word: string; from: number; to: number }[] = [];
  for (let n = -MOOD_LIMIT; n <= MOOD_LIMIT; n++) {
    const w = moodWord(n), last = out[out.length - 1];
    if (last && last.word === w) last.to = n; else out.push({ word: w, from: n, to: n });
  }
  return out.reverse();
}
const TINT: Record<string, string> = { Happy: "green", Content: "pale green", Unhappy: "amber", Miserable: "red" };
const signed = (n: number) => (n > 0 ? `+${n}` : String(n).replace("-", "−"));

export const INTERFACE_PAGES: Page[] = [
  toolPage("inspect", {
    summary: "The pointer: pan round the town and click a building to open it.",
    aliases: ["pointer", "select", "inspect", "click"], see: ["views", "wiki"],
    opens: "From the start",
    body: () => [
      { p: "Look is what you hold when you're not building. Drag to pan, scroll or pinch to zoom, and click a building to open its card. Clicking a finished landmark opens its tab." },
      { p: "**Esc** puts any other tool down and goes back to Look." },
      { note: "Alt-click (Option-click) a building with any tool to open its wiki page.", tone: "tip" },
    ],
  }),
  toolPage("paintRoad", {
    summary: "Lay road. Everything you build needs one beside it.",
    aliases: ["road", "pave", "street", "paving"], see: ["traffic", "commute", "tool-demolish"],
    opens: "From the start",
    body: () => [
      { p: "Drag to lay road. People use it to get to work and builders to reach sites; every building but a park needs one beside it. Road is cheap, so plan the town freely." },
      { stats: [
        ["A tile", `**${money(ROAD_FLOOR)}** or **${ROAD_INCOME_SECONDS}** s of income, whichever is more`],
        ["Ten tiles now", `**${safe(() => money(roadCost(10)), "—")}**`],
      ] },
      { p: "Delete road by dragging along it with [[tool-demolish|Demolish]]." },
      { note: "From the Overseer stage, the AI owns the streets in its district. See [[ai-stages]].", tone: "warn" },
    ],
  }),
  toolPage("pipe", {
    summary: "Lay a water main to cool the Data Centre or an AI building.",
    aliases: ["main", "water main", "pipe", "cooling pipe"], see: ["water-mains", "pipes", "cooling", "pumps", "view-pipes"],
    opens: "When the [[project-datacentre|Data Centre]] stands",
    body: () => [
      { p: "Mains carry water from a river or lake to where it's needed: the [[agents|AI agents]] need it for [[cooling]]." },
      { stats: [
        ["A tile", `**${PIPE_PER_ROAD}×** a road tile`],
        ["Ten tiles now", `**${safe(() => money(pipeCost(10)), "—")}**`],
        ["Widening", `**${BORE_PER_PIPE}×** laying, a tile`],
      ] },
      { p: "Holding the Pipe tool turns on the [[view-pipes|Pipes view]]. Click a main to open it. Dry or broken mains show up in [[comms]]." },
      { p: "Delete a main by dragging along it with [[tool-demolish|Demolish]]." },
    ],
  }),
  toolPage("sewer", {
    summary: "Lay sewers to drain slop to processors or the river.",
    aliases: ["sewer", "drain", "manhole", "slop port", "connection"], see: ["sewers", "slop", "processors", "storm-drains", "view-pipes"],
    opens: `When you employ ${SLOP_FROM} vibe coders and their [[slop]] needs draining`,
    body: () => [
      { p: "Sewers run underground, from a workplace's slop port to a [[processors|processor]] or the river." },
      { stats: [
        ["A tile", "a buried tile's price, more the deeper it goes"],
        ["A span", `**${SPAN_PRICE}** buried tiles, over a dip`],
      ] },
      { p: "Sewers run downhill; where they can't, a lift station pumps the slop up. Holding the Sewer tool turns on the [[view-pipes|Pipes view]]. A backed-up sewer shows in [[comms]]." },
      { note: "Slop in the river [[pollution|pollutes]] it. A processor puts it to use instead.", tone: "warn" },
    ],
  }),
  toolPage("placeStructure", {
    summary: "Build lots, offices, labs, racks, ports and more, each beside a road.",
    aliases: ["build", "place", "lot", "zone", "building", "picker", "undo"], hints: ["build"],
    see: ["buildings", "build-costs", "housing", "desks", "seaports", "building-sites"],
    opens: "From the start",
    body: () => [
      { p: "Build opens a picker above the dock. Prices in red are out of reach; the bar shows how close you are. Pick something, then click the map. **Esc** shuts the picker." },
      { h: "What's on offer" },
      { list: [
        "**For each kind you can hire**: a housing [[housing|lot]], an office (see [[desks]]), and for 10x devs an R&D [[labs|lab]].",
        `**AI agents**: [[racks]], once the Data Centre stands and you employ 10x devs.`,
        `**Ports**, once the ${builtBy("ports")} stands. See [[seaports]].`,
        "**Slop**: each [[processors|processor]], once its landmark opens it.",
        `**Land**: [[farms]], once the ${builtBy("farms")} stands.`,
        `**Defences**: [[flood-walls]], once the ${builtBy("floodwalls")} stands, on a map with a river.`,
      ] },
      { h: "Placing" },
      { list: [
        "**Drag along a street** to lay a row of lots.",
        "Prices follow your income. See [[build-costs]].",
      ] },
      { h: "Undo" },
      { p: `For **${time(UNDO_WINDOW_MS)}** after a build, Undo in the dock takes it back with a full refund, so long as nothing else has changed.` },
    ],
  }),
  toolPage("dredge", {
    summary: "Deepen a river so bigger ships can reach your ports.",
    aliases: ["dredge", "deepen", "river bed"], see: ["dredging", "seaports", "boats"],
    opens: "When your first port with two or more berths is finished",
    body: () => [
      { p: "Each pass lowers the bed half a step, so bigger ships can reach your [[seaports]]. Bigger ships pay more. See [[dredging]] and [[boats]]." },
      { stats: [
        ["A tile", `**${money(DREDGE_FLOOR)}** or **${DREDGE_INCOME_SECONDS}** s of income, whichever is more`],
        ["Ten tiles now", `**${safe(() => money(dredgeCost(10)), "—")}**`],
      ] },
    ],
  }),
  toolPage("plant", {
    summary: "Plant woods, trees, hedges or flowers.",
    aliases: ["plant", "trees", "woods", "hedge", "flowers", "garden"], see: ["vegetation", "beauty", "tool-demolish"],
    opens: "On maps drawn as one continuous surface",
    body: () => [
      { p: `Choose ${and(PLANTINGS.map((p) => `**${PLANT_NAME[p]}**`))} from the row above the dock, then drag over open ground. See [[vegetation]] and [[beauty]].` },
      { table: { head: ["Planting", "Ten tiles now"], rows: PLANTINGS.map((p) => [PLANT_NAME[p], safe(() => money(plantCost(p, 10)), "—")]) } },
    ],
  }),
  toolPage("demolish", {
    summary: "Pull down buildings, delete roads and pipes, fell trees.",
    aliases: ["demolish", "delete", "bulldoze", "remove", "fell", "clear"], see: ["tool-paintRoad", "vegetation", "building-derelict"],
    opens: "From the start",
    body: () => [
      { list: [
        "**Buildings** keep working until the demolition gang is done. Unbuilt sites are called off at once.",
        `**Trees**: felling ten costs **${safe(() => money(fellCost(10)), "—")}** now, and their timber is worth **${safe(() => money(timberValue(10)), "—")}**. See [[vegetation]].`,
        `**Derelicts** cost **${safe(() => money(clearingPrice()), "—")}** to clear now.`,
      ] },
      { note: "You can't pull down buildings the AI has taken over, unless you own [[machine|the Machine]]'s Alignment keystone. See [[takeover]].", tone: "warn" },
    ],
  }),
  {
    id: "views", title: "Views", section: "interface",
    summary: "Map overlays for morale, earnings and pipes, plus AI mode and labels.",
    aliases: ["overlay", "overlays", "view", "tint"], hints: ["views"],
    see: ["view-mood", "view-earnings", "view-pipes", "view-labels", "ai-mode"],
    body: () => [
      { p: "The buttons on the right of the dock switch what the map shows. Click to turn one on or off." },
      { table: { head: ["View", "Shows", "Available"], rows: [
        ["[[view-mood|Morale]]", "houses by mood", "always"],
        ["[[view-earnings|Earnings]]", "streets by earnings, and the best ones", "always"],
        ["[[view-pipes|Pipes]]", "mains and sewers by state", "once you can lay pipes"],
        ["[[ai-mode|AI mode]]", "not a view: the AI runs the company", "from the second generation"],
        ["[[view-labels|Labels]]", "what each building is and how it's doing", "always"],
      ] } },
    ],
  },
  {
    id: "view-mood", title: "Morale view", section: "interface",
    summary: "Houses coloured by mood: green is happy, red is about to lose people.",
    aliases: ["mood view", "mood overlay", "happiness map"], hints: ["mood"],
    see: ["home-mood", "morale", "views", "town-problems"],
    body: () => [
      { p: "Colours each house by its [[home-mood|mood]], which feeds the **Home** part of [[morale]]." },
      { table: { head: ["Mood", "Word", "Colour"], rows: moodBands().map((b) => [`${signed(b.from)} to ${signed(b.to)}`, b.word, TINT[b.word] ?? "—"]) } },
      { p: `At **${signed(MOVE_OUT_AT)}** or below, people start moving out and nobody moves in. Turn on labels to see why.` },
    ],
  },
  {
    id: "view-earnings", title: "Earnings view", section: "interface",
    summary: "Streets coloured by what their people earn, with a list of the best.",
    aliases: ["earnings view", "heat map", "best streets", "income map"], hints: ["earnings"],
    see: ["money", "commute", "views"],
    body: () => [
      { p: "Colours each street by its earnings a second. Click a street in the list to fly there." },
      { p: "Short [[commute|commutes]], needs met and happy houses earn most." },
    ],
  },
  {
    id: "view-labels", title: "Labels", section: "interface",
    summary: "Show or hide each building's name and status.",
    aliases: ["labels", "badges", "names", "tags"], hints: ["labels"],
    see: ["views", "tool-inspect"],
    body: () => [
      { p: "Puts a name and badge over each building. The badges match what you're doing: water with the [[view-pipes|Pipes view]], mood with the [[view-mood|Morale view]], construction with Build." },
    ],
  },
  {
    id: "view-pipes", title: "Pipes view", section: "interface",
    summary: "Water mains or sewers by state, with a list.",
    aliases: ["pipes view", "water view", "sewer view", "pipe list"], hints: ["pipes-view"],
    see: ["water-mains", "sewers", "tool-pipe", "tool-sewer", "views"],
    body: () => [
      { p: "Shows each pipe as flowing, dry or backed up. It shows water mains once the Data Centre opens them, sewers before that. It turns on by itself with the [[tool-pipe|Pipe]] or [[tool-sewer|Sewer]] tool." },
      { p: "A faulty pipe also gets a card in [[comms]]; Show flies you to it. See [[water-mains]] and [[sewers]]." },
    ],
  },
  {
    id: "sidebar", title: "The company's tabs", section: "interface",
    summary: "The sidebar's tabs, each appearing as you reach it.",
    aliases: ["tabs", "sidebar", "panel", "employees tab"], hints: ["tab"],
    see: ["hiring", "innovation", "valuation", "selling", "vape-shop", "ai"],
    body: () => [
      { table: { head: ["Tab", "Holds", "Appears"], rows: [
        ["Employees", "[[hiring|Hiring]], [[morale]], [[upgrades]] and [[leaders]]", "from the start"],
        ["Innovation", "[[innovation]], [[morale]] in full, [[managers]] and the [[culture|culture deck]]", `with the ${builtBy("managers")}`],
        ["Valuation", "[[valuation]] and board [[mandates]]", `with the ${builtBy("managers")} on a first run; from the start once you've earned Equity`],
        ["Acquisition", "[[selling|Selling]] and the [[skill-tree]]", "once there's something to sell; from the start once you've earned Equity"],
        ["Vape shop", "[[achievements]] and the [[vape-shop|juice shop]]", "after your first achievement"],
        ["AI", "[[ai|The AI]], [[agents]], [[racks]] and [[training]]", "with the Data Centre, or after an Ascension"],
      ] } },
      { p: "In [[ai-mode|AI mode]] the tabs give way to a single view of the AI at work." },
    ],
  },
  {
    id: "comms", title: "Comms", section: "interface",
    summary: "Cards at the top right, and a log of the session.",
    aliases: ["messages", "notifications", "cards", "log", "reports", "alerts", "toasts"], hints: ["comms-log", "report"],
    see: ["events", "objectives", "requests", "town-problems", "memos"],
    body: () => [
      { p: `Cards stack at the top right, most urgent first, **${DOCK_MOST}** at most (one on a phone). The rest fold into a "+n" button that opens the log.` },
      { h: "The cards" },
      { list: [
        "**Objectives** and the AI's [[requests]]. See [[objectives]].",
        "**Events**: choose before the countdown ends, or the default is taken. See [[events]].",
        `**Reports**: news, such as a landmark opening or a sale. Each stays **${time(REPORT_MS)}**. The AI's are violet. See [[memos]].`,
        "**Town troubles**, such as a dry main or a backed-up sewer, with what to do. See [[town-problems]].",
      ] },
      { p: `If you can't do something, the reason appears by the pointer for **${time(NOTICE_MS)}**.` },
      { h: "The log" },
      { p: `Every message this session, newest first, up to **${LOG_MOST}**. Filter by Alerts, AI or Reports. It clears when you reload.` },
    ],
  },
  {
    id: "tutorial", title: "Tutorial", section: "interface",
    summary: "The first time you meet each system, the game pauses to show you it.",
    aliases: ["tips", "hints", "help", "ghost hand", "skip tutorial"],
    see: ["start", "settings", "wiki"],
    body: () => {
      const seen = safe(() => useTutorialStore.getState().seen.length, 0);
      const off = safe(() => useTutorialStore.getState().off, false);
      return [
        { p: "When you first meet a screen, tab, tool, landmark, event or AI stage, the game pauses and spotlights it until you press **Got it** (or Enter)." },
        { list: [
          "Each tip shows **once, ever**. Only a full reset brings them back.",
          "A tip that asks you to do something keeps its target glowing until you do.",
          "Most tips show you how, with a ghost hand pressing the real buttons.",
          "**Wiki** opens the tip's page. **Skip tutorial** turns tips off; [[settings|Settings]] turns them back on.",
        ] },
        { stats: [["Tips", `**${TIPS.length}**`], ["Seen", `**${seen}**`], ["Tips", off ? "**off**" : "**on**"]] },
        { h: "Every tip" },
        { table: { head: ["Tip", "Says"], rows: TIPS.map((t) => [t.title, t.lines[0] ?? ""]) } },
      ];
    },
  },
  {
    id: "settings", title: "Settings", section: "interface",
    summary: "Theme, motion, day and night, seasons, events, sound, tutorial and reset.",
    aliases: ["options", "preferences", "theme", "dark mode", "sound", "reset", "fps"],
    see: ["tutorial", "seasons", "night", "events"],
    body: () => [
      { p: "The cog at the top left." },
      { table: { head: ["Setting", "Does"], rows: [
        ["Theme", "Light or dark."],
        ["Motion", "Full, or Calm."],
        ["Day and night", "[[night|Night]] falls, or it's always day."],
        ["Seasons", "Off holds the year still. See [[seasons]]."],
        ["Map events", "Off stops floods, overflows and the like. See [[events]]."],
        ["Show FPS", "Frame rate, bottom right."],
        ["Sound", "Volume."],
        ["Tutorial", "Tips on or off. See [[tutorial]]."],
        ["Reset game", "Wipes everything and starts again. Press twice."],
      ] } },
      { note: "Reset can't be undone.", tone: "warn" },
    ],
  },
  {
    id: "offline", title: "Time away", section: "interface",
    summary: `The company keeps working while you're away, for up to ${time(OFFLINE_CAP_MS)}.`,
    aliases: ["offline", "away", "afk", "welcome back", "idle"], hints: ["welcome-back"],
    see: ["money", "managers", "ai-meter", "chapters"],
    body: () => [
      { p: `When you come back, earnings, auto-buy, [[managers]], [[morale]] and [[valuation]] catch up as if you'd been playing, for up to **${time(OFFLINE_CAP_MS)}**.` },
      { list: [
        `Under **${time(MIN_OFFLINE_MS)}**: nothing.`,
        `Under **${time(WELCOME_BACK_MS)}**: credited quietly.`,
        "Longer: **Welcome back** shows what you earned and who was hired.",
      ] },
      { h: "What runs, and what waits" },
      { list: [
        "**Seaports** keep paying at their last rate.",
        "**The year** moves on. See [[calendar]].",
        "**The AI** stops at the next step of its story, which greets you on your return. See [[ai-meter]] and [[chapters]].",
        "**Training** finishes if its time is up. See [[training]].",
        "**The map** stands still: no building, boats, events or weather.",
      ] },
    ],
  },
];
