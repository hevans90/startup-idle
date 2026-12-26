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
import { SEWER_FROM, SLOP_FROM } from "../../game/slop";
import { UNDO_WINDOW_MS, clearingPrice } from "../../state/world.store";
import { LOG_MOST, NOTICE_MS, REPORT_MS } from "../../state/comms.store";
import { DOCK_MOST } from "../../ui/comms/comms-dock";
import { MIN_OFFLINE_MS, OFFLINE_CAP_MS, WELCOME_BACK_MS } from "../../game/offline-progress";
import { IDLE_AFTER_MS } from "../../state/presence";
import { TIPS, seenTip } from "../../game/tutorial/tips";
import { useTutorialStore } from "../../state/tutorial.store";
import { MOOD_LIMIT, MOVE_OUT_AT } from "../../world/agents/mood-rules";
import { moodWord } from "../../world/agents/mood";
import { PROJECTS, type FeatureId } from "../../game/projects";
import { DOCK_TOOLS, PLANT_NAMES } from "../../world/play/dock-tools";
import { merged, type Block, type Page } from "../model";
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
      { p: "What you hold when not building. Drag to pan, scroll or pinch to zoom, click a building to open its card (a finished landmark opens its tab). Click any other building and its label stays up. **Esc** or a right-click puts any other tool down and goes back to Look." },
      { note: "Alt-click (Option-click) a building with any tool to open its wiki page.", tone: "tip" },
    ],
  }),
  toolPage("paintRoad", {
    summary: "Lay road. Every building but a flood wall needs one beside it.",
    aliases: ["road", "pave", "street", "paving"], see: ["traffic", "commute", "tool-demolish"],
    opens: "From the start",
    body: () => [
      { p: "Drag to lay road. People use it to get to work and builders to reach sites; every building you place needs one beside it, except a [[flood-walls|flood wall]]. The parks the town opens need none either." },
      { stats: [
        ["A tile", `**${money(ROAD_FLOOR)}** or **${ROAD_INCOME_SECONDS}** s of income, whichever is more`],
        ["Ten tiles now", `**${safe(() => money(roadCost(10)), "—")}**`],
      ] },
      { p: "Delete road by dragging along it with [[tool-demolish|Demolish]]. From the Overseer stage, the AI owns the streets in its district while it can lay them. See [[ai-stages]]." },
    ],
  }),
  toolPage("pipe", {
    summary: "Lay a water main to cool the Data Centre or an AI building.",
    aliases: ["main", "water main", "pipe", "cooling pipe"], see: ["water-mains", "pipes", "cooling", "pumps", "views"],
    opens: "When the [[project-datacentre|Data Centre]] stands",
    body: () => [
      { p: "Mains carry water from a river or lake to the [[agents|AI agents]] for [[cooling]]." },
      { stats: [
        ["A tile", `**${PIPE_PER_ROAD}×** a road tile`],
        ["Ten tiles now", `**${safe(() => money(pipeCost(10)), "—")}**`],
        ["Widening", `**${BORE_PER_PIPE}×** laying, a tile`],
      ] },
      { p: "Holding the tool turns on the [[view-pipes|Pipes view]]. Click a main to open it; dry or broken mains show in [[comms]]. Delete one by dragging along it with [[tool-demolish|Demolish]]." },
    ],
  }),
  toolPage("sewer", {
    summary: "Lay sewers to drain slop to processors or the river.",
    aliases: ["sewer", "drain", "manhole", "slop port", "connection"], see: ["sewers", "slop", "processors", "storm-drains", "views"],
    opens: `When you employ ${SEWER_FROM} vibe coders, before their [[slop]] starts at ${SLOP_FROM}`,
    body: () => [
      { p: "Sewers run underground, from a workplace's slop port to a [[processors|processor]] or the river." },
      { stats: [
        ["A tile", "a buried tile's price, more the deeper it goes"],
        ["A span", `**${SPAN_PRICE}** buried tiles, over a dip`],
      ] },
      { p: "Sewers run downhill; where they can't, a lift station pumps the slop up. Holding the tool turns on the [[view-pipes|Pipes view]]; a backed-up sewer shows in [[comms]]." },
      { note: "Slop in the river [[pollution|pollutes]] it. A processor puts it to use instead.", tone: "warn" },
    ],
  }),
  toolPage("placeStructure", {
    summary: "Build lots, offices, labs, ports and more, all but flood walls beside a road.",
    aliases: ["build", "place", "lot", "zone", "building", "picker", "undo"], hints: ["build"],
    see: ["buildings", "build-costs", "housing", "desks", "seaports", "building-sites"],
    opens: "From the start",
    body: () => [
      { p: "Opens a picker above the dock: pick something, then click the map, or **drag along a street** for a row of lots. Offices, labs, processors, flood walls and new seaports are paid **a load at a time** as they go up, so you can start one with less than its price. Everything else is paid at the click: a red price is out of reach, and the bar shows how close you are. Prices follow your income: see [[build-costs]]. [[racks|AI racks]] are added from the **AI** tab. **Esc** shuts the picker." },
      { h: "What's on offer" },
      { list: [
        "**For each kind you can hire**: an office (see [[desks]]) and a housing [[housing|lot]]; for 10x devs an R&D [[labs|lab]] and no lot, as the [[project-campus|Campus]] houses them.",
        `**Ports**, once the ${builtBy("ports")} stands. See [[seaports]].`,
        "**Slop**: each [[processors|processor]], once its landmark opens it.",
        `**Land**: [[farms]], once the ${builtBy("farms")} stands.`,
        `**Defences**: [[flood-walls]], once the ${builtBy("floodwalls")} stands, on a map with a river.`,
        "**Winter**: the [[building-boiler|Boiler house]] and the [[building-depot|Gritting depot]], as the first winter nears.",
      ] },
      { p: `**Undo**: for **${time(UNDO_WINDOW_MS)}** after a build, the dock's Undo takes it back and returns what it has cost so far; trees felled for it stand again. It goes sooner if a road or pipe is already being laid, or something else is built on the same tiles.` },
    ],
  }),
  toolPage("dredge", {
    summary: "Deepen a river so bigger ships can reach your ports.",
    aliases: ["dredge", "deepen", "river bed"], see: ["dredging", "seaports", "boats"],
    opens: "When your first port with two or more berths is finished",
    body: () => [
      { p: "Each pass lowers the bed half a step, so bigger, better-paying [[boats|ships]] can reach your [[seaports]]. See [[dredging]]." },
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
      { p: `Choose ${and(PLANTINGS.map((p) => `**${PLANT_NAME[p]}**`))} from the row above the dock, then drag over open ground.` },
      { table: { head: ["Planting", "Ten tiles now"], rows: PLANTINGS.map((p) => [PLANT_NAME[p], safe(() => money(plantCost(p, 10)), "—")]) } },
    ],
  }),
  toolPage("demolish", {
    summary: "Pull down buildings, delete roads and pipes, fell trees.",
    aliases: ["demolish", "delete", "bulldoze", "remove", "fell", "clear"], see: ["tool-paintRoad", "vegetation", "building-derelict"],
    opens: "From the start",
    body: () => [
      { list: [
        "**Buildings** keep working until the demolition gang is done; click one again before then to call it off. Unbuilt sites are called off at once; a landmark's next tier called off leaves the landmark as it was.",
        `**Roads and pipes** go at once, for free. For **${time(UNDO_WINDOW_MS)}** the dock's Undo puts them back, so long as nothing has been built there since.`,
        `**Trees**: felling ten costs **${safe(() => money(fellCost(10)), "—")}** now, and their timber is worth **${safe(() => money(timberValue(10)), "—")}**. See [[vegetation]].`,
        `**Derelicts** cost **${safe(() => money(clearingPrice()), "—")}** to clear now.`,
      ] },
      { note: "You can't pull down buildings the AI has taken over, unless you own [[machine|the Machine]]'s Alignment keystone. See [[takeover]].", tone: "warn" },
    ],
  }),
  merged({
    id: "views", title: "Views", section: "interface",
    summary: "Map overlays for morale, earnings and pipes, plus AI mode and labels.",
    aliases: ["overlay", "overlays", "view", "tint"], hints: ["views"],
    see: ["ai-mode", "home-mood", "water-mains", "sewers"],
    body: () => [
      { p: "The buttons on the right of the dock switch what the map shows. Click to turn one on or off." },
      { table: { head: ["View", "Shows", "Available"], rows: [
        ["**Morale**", "houses by [[home-mood|mood]], which feeds the Home part of [[morale]]", "always"],
        ["**Earnings**", "streets by earnings a second, with a list of the best: click one to fly there", "always"],
        ["**Pipes**", "water mains (once the Data Centre opens them) or sewers, as flowing, dry or backed up; on by itself with the [[tool-pipe|Pipe]] or [[tool-sewer|Sewer]] tool", "once you can lay pipes"],
        ["**Labels**", "a name and badge over each building, matching what you're doing: water with Pipes, mood with Morale, construction with Build", "always"],
        ["[[ai-mode|AI mode]]", "not a view: the AI runs the company", "from the second generation"],
      ] } },
      { h: "Morale colours" },
      { table: { head: ["Mood", "Word", "Colour"], rows: moodBands().map((b) => [`${signed(b.from)} to ${signed(b.to)}`, b.word, TINT[b.word] ?? "—"]) } },
      { p: `At **${signed(MOVE_OUT_AT)}** or below, people move out and nobody moves in. Short [[commute|commutes]], needs met and happy houses earn most. A faulty pipe also gets a card in [[comms]].` },
    ],
  }, [
    { id: "view-mood", title: "Morale view", section: "interface", summary: "Houses coloured by mood.", aliases: ["mood view", "mood overlay", "happiness map"], hints: ["mood"], body: () => [] },
    { id: "view-earnings", title: "Earnings view", section: "interface", summary: "Streets coloured by earnings.", aliases: ["earnings view", "heat map", "best streets", "income map"], hints: ["earnings"], body: () => [] },
    { id: "view-labels", title: "Labels", section: "interface", summary: "Each building's name and status.", aliases: ["labels", "badges", "names", "tags"], hints: ["labels"], body: () => [] },
    { id: "view-pipes", title: "Pipes view", section: "interface", summary: "Water mains or sewers by state.", aliases: ["pipes view", "water view", "sewer view", "pipe list"], hints: ["pipes-view"], body: () => [] },
  ]),
  {
    id: "sidebar", title: "The company's tabs", section: "interface",
    summary: "The sidebar's tabs, each appearing as you reach it.",
    aliases: ["tabs", "sidebar", "panel", "employees tab"], hints: ["tab"],
    see: ["hiring", "innovation", "valuation", "selling", "vape-shop", "ai"],
    body: () => [
      { table: { head: ["Tab", "Holds", "Appears"], rows: [
        ["Employees", "[[hiring|Hiring]], [[morale]], [[upgrades]] and [[leaders]]", "from the start"],
        ["Innovation", "[[innovation]], [[managers]] and the [[culture|culture deck]]", `with the ${builtBy("managers")}`],
        ["Valuation", "[[valuation]] and [[mandates|board mandates]]", `with the ${builtBy("managers")} on a first run; from the start once you've earned Equity`],
        ["Acquisition", "[[selling|Selling]] and the [[skill-tree]]", "once there's something to sell; from the start once you've earned Equity"],
        ["Vape shop", "[[achievements]] and the [[vape-shop|juice shop]]", "after your first achievement"],
        ["AI", "[[ai|The AI]], [[agents]], [[racks]] and [[training]]", `with the ${builtBy("managers")}, or after an Ascension`],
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
      { p: `Cards stack at the top right, most urgent first, **${DOCK_MOST}** at most (one on a phone); the rest fold into a "+n" button that opens the log. One that waits for your answer is never folded. On a phone it is under the **Company** tab too.` },
      { list: [
        "**Objectives** and the AI's [[requests]].",
        "**Events**: choose before the countdown ends, or the default is taken.",
        `**Reports**: news such as a landmark opening, for **${time(REPORT_MS)}**. The AI's [[memos]] are violet.`,
        "**Town troubles**, such as a dry main, with what to do. See [[town-problems]].",
      ] },
      { p: `If you can't do something, the reason shows by the pointer for **${time(NOTICE_MS)}**. **The log** keeps this session's messages, newest first, up to **${LOG_MOST}**, filtered by Alerts, AI or Reports; it clears when you reload.` },
    ],
  },
  {
    id: "tutorial", title: "Tutorial", section: "interface",
    summary: "When you unlock a system, the game pauses to show you it.",
    aliases: ["tips", "hints", "help", "ghost hand", "skip tutorial", "tutorials off"],
    see: ["start", "settings", "wiki"],
    body: () => {
      const seen = safe(() => { const ids = new Set(useTutorialStore.getState().seen); return TIPS.filter((t) => seenTip(t, ids)).length; }, 0);
      const off = safe(() => useTutorialStore.getState().off, false);
      return [
        { p: "When you unlock part of the game, its tutorial starts: a few stages in order. A stage to read pauses the game; press **Next** (or Enter). A stage to do leaves the game running, its target glowing, and moves on once you have done it." },
        { list: [
          "Each tutorial you finish shows **once**; only a full reset brings it back. The first frost's comes again, until you have been through a winter.",
          "**Skip** puts away one stage; the tutorial goes on once you have done what it asked. **Tutorials off** stops them all; [[settings|Settings]] turns them back on, and brings back the stages you skipped.",
        ] },
        { stats: [["Tutorials", `**${seen}** of **${TIPS.length}** seen`], ["Tutorial", off ? "**off**" : "**on**"]] },
        { h: "Every stage" },
        { p: TIPS.flatMap((t) => t.cards.map((c) => c.title)).join(" · ") },
      ];
    },
  },
  {
    id: "settings", title: "Settings", section: "interface",
    summary: "Theme, UI scale, motion, day and night, seasons, events, sound and music, tutorial, menu horror, the main menu and reset.",
    aliases: ["options", "preferences", "theme", "dark mode", "scale", "text size", "zoom", "sound", "music", "volume", "mute", "horror", "main menu", "home", "reset", "fps"],
    see: ["tutorial", "seasons", "night", "events"],
    body: () => [
      { p: "Click the cog, top left." },
      { table: { head: ["Setting", "Does"], rows: [
        ["Theme", "Light or dark."],
        ["UI scale", "Everything but the map, larger or smaller. It goes no larger than your window has room for."],
        ["Motion", "Full, or Calm. It is held at Calm while your system asks for less motion."],
        ["Day and night", "[[night|Night]] falls, or it's always day."],
        ["Seasons", "Off holds the year still. See [[seasons]]."],
        ["Map events", "Off stops all of them: disasters, visitors, rivals, offers and sponsors' events. See [[events]]."],
        ["Show FPS", "Frame rate, bottom right."],
        ["Sound", "The volume of everything, and a switch that mutes it."],
        ["Effects, Interface, Ambience", "The level of each part of the sound."],
        ["Music", "The music's level, and a switch that stops it."],
        ["Tick on hover", "A tick when the pointer reaches something you can click."],
        ["Tutorial", "Tips on or off. See [[tutorial]]."],
        ["Menu horror", "Off: nothing disturbing happens at the home menu, and in the game no [[it|seal]] is asked for, gives anything or costs anything. It is in the home menu's own settings too. What has happened there is kept, and is back when it is turned on again."],
        ["Main menu", "Back to the home menu. The game stays loaded behind it, paused."],
        ["Reset game", "Wipes everything and starts again: the company, Equity, Weights and the seals. Press once, then again after a moment; it can't be undone."],
      ] } },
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
      { list: [
        "**Seaports** keep paying at their last rate; the [[calendar|year]] moves on; [[training]] finishes if its time is up.",
        "**The AI** stops at the next step of its story, which greets you on your return.",
        `**Building** carries on: [[building-sites|sites]], roads and pipes on order are built for up to **${time(OFFLINE_CAP_MS)}**, each load paid for as it is sent, out of what the company earns meanwhile. A job stops where the money runs out.`,
        "**New hires** who were on their way have moved in.",
        "**The AI's builder**, where it builds for itself, catches up on a few jobs. It takes over no building while you are away.",
        "**A [[term-sheets|sponsor's]] clock** counts none of it. A card's Weights at [[ascension]] count all that is credited, by the cards you left slotted.",
        "**The rest of the map** waits for you: no boats sail and no [[events]] strike.",
        `**A hidden tab** is time away too. With the page open and nobody at it for **${time(IDLE_AFTER_MS)}**, no event comes and the AI waits at its next chapter.`,
        "**An event under way** is there when you come back, with your answer to it and the time it had left. Repairs go on meanwhile.",
        "**One tab** has the game. Opened in a second, it offers **Play here**, which saves the first and stops it.",
        "**A save too old** for a new version of the game is wiped. A copy is kept in the browser; the main menu says which version it is from.",
      ] },
    ],
  },
];
