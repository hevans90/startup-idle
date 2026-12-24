/**
 * THE WIKI'S PAGES: getting started — how a run plays, founding a company,
 * the map's controls, and the wiki itself. Read from the game's own lists:
 * the projects, the founders, the term sheet's clauses. @see wiki/model
 */
import { PROJECTS, type ProjectDef } from "../../game/projects";
import { FOUNDERS } from "../../game/founders.catalog";
import { SPONSORS } from "../../game/sponsors";
import { WATER_VIEW } from "../../world/agents/mood-rules";
import { GENERATOR_TYPES, type GeneratorId } from "../../state/generators.store";
import { UPGRADES } from "../../state/upgrades.store";
import type { Block, Page } from "../model";
import { and, money, safe } from "../fmt";
import { kindLink } from "./people";

const projectLink = (p: ProjectDef) => `[[project-${p.id}|${p.name}]]`;
const upgradeName = (id: string) => UPGRADES.find((u) => u.id === id)?.name ?? id;
/** What a project waits on, in words. */
function gateWords(p: ProjectDef): string {
  const parts: string[] = [];
  if (p.gate.upgrade) parts.push(`[[upgrade-${p.gate.upgrade}|${upgradeName(p.gate.upgrade)}]] bought`);
  for (const [k, n] of Object.entries(p.gate.staff ?? {})) if (n) parts.push(`${n} ${kindLink(k as GeneratorId, n !== 1)}`);
  if (p.gate.after) parts.push(`${PROJECTS.find((q) => q.id === p.gate.after)?.name ?? p.gate.after} built`);
  return parts.length ? and(parts) : "nothing: it comes first";
}
/** What a project opens, in words. */
function opensWords(p: ProjectDef): string {
  const parts: string[] = [];
  if (p.unlocks) parts.push(`hiring ${kindLink(p.unlocks, true)}`);
  const grants: Record<string, string> = {
    managers: "[[managers]] and the [[culture|culture deck]]", mandates: "[[mandates|board mandates]]", ports: "[[seaports]]", leaders: "[[leaders]]",
    refinery: "Slop Refineries", dataplant: "Training Data Plants", contentfarm: "Content Farms", farms: "[[farms]]", floodwalls: "[[flood-walls]]",
  };
  if (p.grants) parts.push(grants[p.grants] ?? p.grants);
  if (p.bonus) parts.push("a bonus while it stands (a [[wonders|wonder]])");
  if (p.id === "datacentre") parts.push("[[ai|the AI]]");
  return parts.length ? and(parts) : "—";
}
const garage = PROJECTS.find((p) => p.founderBuilds) ?? PROJECTS[0];
const firstKind = GENERATOR_TYPES[0];

export const START_PAGES: Page[] = [
  {
    id: "start", title: "How to play", section: "start",
    summary: "A satirical idle game about a tech company and the town it eats.",
    aliases: ["help", "guide", "tutorial", "how", "basics", "loop", "beginner"],
    see: ["founding", "map", "hiring", "housing", "landmarks", "selling", "ai"],
    body: (): Block[] => [
      { p: "You run a startup. Your staff make [[money]] and [[innovation]]; you spend both on more staff and the town they live in. When it's worth enough, [[selling|sell it]] and start again, a little stronger. Meanwhile its [[ai|AI]] plots a takeover." },
      { h: "The first few minutes" },
      { list: [
        "**[[founding|Found a company]]**: pick a founder, the land and a term sheet.",
        `**Build the ${projectLink(garage)}**, alone, to hire ${kindLink(firstKind.id as GeneratorId, true)}.`,
        `**Zone [[housing|lots]]** along a [[tool-paintRoad|road]] with the [[tool-placeStructure|Build]] tool. Nobody is hired without a bed.`,
        "**[[hiring|Hire]]** from the Employees tab.",
        "**Buy [[upgrades]]** as they appear. Some open the next [[landmarks|landmark]].",
      ] },
      { h: "The loop" },
      { list: [
        "**Hire and house** them: beds cap hiring ([[housing]], [[arrivals]]).",
        "**Seat** them: offices give [[desks]], and a short [[commute]] keeps output up.",
        "**Keep them happy**: [[services]] meet the town's [[town-needs|needs]], and [[home-mood|mood at home]] feeds [[morale]], which scales output from ×0.5 to ×2.",
        "**Build [[landmarks]]** to open new kinds of employee, managers, the board and more.",
        "**Clear up the mess**: vibe coders make [[slop]] that needs [[sewers]], the Data Centre needs [[cooling]], rivers [[water|flood]] and [[ice|freeze]], and [[events]] make you choose.",
        "**Grow [[valuation]]** and spend it on [[mandates|board mandates]], which last for good.",
        "**[[selling|Sell]]** for [[equity]], spend it in the [[skill-tree]], and found again.",
      ] },
      { h: "The landmarks, in order" },
      { table: { head: ["Landmark", "Needs", "Opens"], rows: PROJECTS.map((p) => [projectLink(p), gateWords(p), opensWords(p)]) } },
      { h: "Later" },
      { list: [
        "Once the [[project-datacentre|Data Centre]] stands, the [[ai-meter|AI meter]] climbs through the [[ai-stages|stages]] to [[ascension|Ascension]].",
        "Between companies you pick a [[founders|founder]], spend Equity in the [[skill-tree]] and Weights in [[machine|the Machine]].",
        "From the second generation, [[ai-mode|AI mode]] lets the AI run the company.",
      ] },
      { note: "Stuck? Press **F1** over anything, or **Alt-click** it (Option-click on a Mac), for its page. See [[wiki]].", tone: "tip" },
    ],
  },
  {
    id: "founding", title: "Founding a company", section: "start",
    summary: "Pick a founder, pick the land, sign with a sponsor.",
    aliases: ["new game", "found", "founder select", "land", "terms", "seed", "map setup", "new company"],
    hints: ["found-founder", "found-land", "found-terms"],
    see: ["founders", "term-sheets", "map", "start"],
    body: (): Block[] => [
      { h: "1. Founder" },
      { p: "Each [[founders|founder]] has their own starting cash and a bonus that grows with every company they sell; some have a rule of their own." },
      { table: { head: ["Founder", "Starting cash", "Unlocked"], rows: FOUNDERS.map((f) => [`[[founder-${f.id}|${f.name}]]`, money(f.startingCash), f.unlockCondition?.label ?? "from the start"]) } },
      { h: "2. Land" },
      { p: "Set the size, hills, rivers, lakes and woods, or roll the die for a new seed; the same seed and settings always give the same land. All settings holds the rest." },
      { list: [
        "**Rivers** bring [[seaports]] and [[trade]], but also [[water|floods]] and [[ice]].",
        `**Water** in view of a house adds **+${WATER_VIEW}** to its desirability. See [[home-mood]].`,
        "**Hills**: each ramp on the way to work counts double towards a [[commute]].",
        "**Woods** can be felled to build, or kept for [[beauty]] at the risk of [[vegetation|wildfire]].",
      ] },
      { h: "3. Terms" },
      { p: "Pick a [[term-sheets|sponsor]]. Each brings a cheque, a house rule for the run, an event of their own and a **goal**; meet it and a sale pays extra [[equity]]. They take a stake of the sale. An Exit rerolls them." },
      { table: { head: ["Sponsor", "House rule"], rows: SPONSORS.map((s) => [s.name, `▲ ${s.rule.up}; ▼ ${s.rule.down}`]) } },
      { p: "Sign, and your founder drives in to build the [[project-garage|garage]]." },
    ],
  },
  {
    id: "map", title: "The map", section: "start",
    summary: "Your company's town: panning, zooming, looking and building.",
    aliases: ["camera", "pan", "zoom", "controls", "keys", "keyboard", "mouse", "town", "world"],
    hints: ["map"],
    see: ["tool-inspect", "views", "comms", "landmarks", "wiki"],
    body: (): Block[] => [
      { p: "A building needs a road beside it, and levels its own ground; a [[flood-walls|flood wall]] needs no road." },
      { h: "Getting about" },
      { table: { head: ["Do", "How"], rows: [
        ["Pan", "Drag with the mouse (the **right** or middle button with a tool in hand, two fingers on a touch screen), or hold the **arrow keys**."],
        ["Zoom", "Mouse wheel, pinch, or **+** and **−**. **Home** shows the whole town."],
        ["Put a tool down", "**Right-click** the map, or press **Esc**. Halfway through a drag, either calls it off."],
        ["Open a building", "Click it with [[tool-inspect|Look]]."],
        ["Look it up", "**F1** over it, or **Alt-click** (Option-click)."],
      ] } },
      { h: "The dock" },
      { p: "The bar along the bottom: a figure for each kind of employee (staff against beds, the deskless, arrivals; hover for details), then the tools and the views." },
      { table: { head: ["Key", "Does"], rows: [
        ["**1** to **8**", "Picks a tool, by the number in the dock: always the same one, though some open later."],
        ["**Esc**", "Puts one thing away at a time: the drag, the build picker, the tool, the open card, then the landmarks."],
        ["**Ctrl+Z**", "Undoes what you last built or demolished, while the dock shows Undo."],
        ["**F1**", "Opens the wiki on whatever is under the pointer."],
      ] } },
      { list: [
        "[[tool-inspect|Look]], [[tool-paintRoad|Road]], [[tool-pipe|Pipe]], [[tool-sewer|Sewer]], [[tool-placeStructure|Build]], [[tool-dredge|Dredge]], [[tool-plant|Plant]] and [[tool-demolish|Demolish]].",
        "[[views|Views]]: [[view-mood|Morale]], [[view-earnings|Earnings]], [[view-pipes|Pipes]], [[ai-mode|AI mode]] and [[view-labels|Labels]].",
        "**Undo** takes back a build, with a refund, for a short while afterwards.",
      ] },
      { h: "Round the edges" },
      { list: [
        "**Top right**: the [[seasons|season]], and under it [[comms]], the cards that need you.",
        "**Top left**: the [[landmarks]] panel.",
        "**Sidebar**: the company's tabs. See [[sidebar]].",
      ] },
      { note: "On a phone the views sit behind one Views button.", tone: "tip" },
    ],
  },
  {
    id: "wiki", title: "This wiki", section: "start",
    summary: "Every system in the game, with live figures. Press F1 or Alt-click to open it.",
    aliases: ["help", "manual", "encyclopedia", "f1", "alt click", "search", "book"],
    hints: ["wiki"],
    see: ["start", "map", "tutorial"],
    body: (): Block[] => [
      { p: "Every figure here is the one the game is using now. The game pauses while you read; left for ten minutes, or its tab hidden, it goes on earning." },
      { h: "Opening it" },
      { table: { head: ["Do", "Opens"], rows: [
        ["**F1**", "The page for whatever is under the pointer, or the contents."],
        ["**Alt-click** (Option-click on a Mac)", "That thing's page, and does nothing else."],
        ["The **book** in a panel's header", "That panel's page."],
        ["The **book** in the top bar", "The contents."],
        ["**Wiki** on a tutorial tip", "The tip's page."],
      ] } },
      { h: "Inside it" },
      { table: { head: ["Key", "Does"], rows: [
        ["**/** or **Ctrl-K** (⌘K)", "Search titles and summaries."],
        ["**Alt-←**", "Back."],
        ["**Esc**", "Clears the search; press again to close."],
      ] } },
      { p: "Tables marked *yours* or *now* show your company as it stands." },
      { note: safe(() => `There are pages for all ${GENERATOR_TYPES.length} kinds of employee, every upgrade, landmark, card, event and more.`, "Every system has a page."), tone: "tip" },
    ],
  },
];
