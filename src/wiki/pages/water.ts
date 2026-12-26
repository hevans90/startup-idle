/**
 * THE WIKI'S PAGES: water — the mains that cool the AI, the sewers that take
 * the vibe coders' slop away, pumps, storm drains, spills and pollution.
 * Every figure is read from the rules the pipes and the water run by. @see game/mains, game/cooling, game/slop, world/water, world/sewers
 */
import { MAIN_LENGTH, MAIN_MAX, MAIN_REF_FLOW, MAIN_REF_HEAD, PUMP_MOST, agentsCooled, mainFlow, sewerFlow } from "../../game/mains";
import {
  DRINKERS, DRY_AGENTS, LATTICE_WATER, PUMP_HEAD, PUMP_UPKEEP_FLOOR, PUMP_UPKEEP_INCOME, RIVER_COOLING, SHARE_SECONDS, SPIRE_WATER,
  TANK_SECONDS as COOL_TANK, WATER_PER_AGENT, pumpUpkeep,
} from "../../game/cooling";
import { SEWER_FROM, SLOP_FROM, SLOP_PER_CODER, SPILL_DEPTH, TANK_LEAST, TANK_SECONDS as SLOP_TANK, slopMaking, slopRate, slopSpilling } from "../../game/slop";
import { SATISFACTION_MAX, SATISFACTION_MIN, vibeSlopMultiplier } from "../../game/satisfaction";
import { FULL, POLLUTED, POLLUTION_WET, coolingKept } from "../../game/pollution";
import { COMPOST_MOST, PROCESSORS, PROCESSOR_KINDS, PROCESS_RATE, processorUse } from "../../game/processors";
import { CARDS } from "../../game/culture";
import { BORE_PER_PIPE, PIPE_PER_ROAD, boreCost, buildCost, pipeCost, safeIncome } from "../../game/build-cost";
import { LATERAL_SAYS, SAYS, SEWER_SAYS } from "../../world/water/main-says";
import { INTAKE_WET, PIPE_SHUT } from "../../world/water/mains";
import { PIPE_HOLDS } from "../../world/pipes/hydraulics";
import { DRY_WITHIN, NEARLY_FULL, TRUNK } from "../../world/pipes/overview";
import {
  COVER, DEEPEST, GRADE, LATERAL_REACH, LIFT_RATE, NODE_EVERY, SEWER_RATE as TRUNK_RATE, SPAN_MOST, STEEP_MOST,
} from "../../world/sewers/solve";
import {
  DROWNED, OUTFALL_CLEAR, SEWER_FREEZE, SEWER_HOLDS, SEWER_SHUT, SEWER_STILL, SHAFT_HOLDS, STORM_LEAST, STORM_RATE,
} from "../../world/sewers/flow";
import { SPAN_PRICE } from "../../world/sewers/lay";
import { LOADER_RATE } from "../../world/boats/slop-loader";
import { DRY_RATE, DRY_REACH, SLUDGED } from "../../world/events/sludge";
import { CLEANERS_PER_TILE, CLEAN_RATE, MAX_WALKERS } from "../../world/events/cleanup";
import { MOOD } from "../../world/agents/mood-rules";
import { SHADE_COOLS } from "../../world/projects/cooling";
import { HEAT_REACH } from "../../world/winter";
import { sewersOpen } from "../../state/world.store";
import { merged, type Page } from "../model";
import { money, pct, round, safe, secs, slabs, times } from "../fmt";

const cardLink = (id: string) => `[[card-${id}|${CARDS.find((c) => c.id === id)?.name ?? id}]]`;
const live = (f: () => { toNumber(): number } | null) => money(safe(() => f()?.toNumber() ?? 0, 0));
const DRINKER_NAMES: Record<(typeof DRINKERS)[number], string> = {
  datacentre: "Data Centre", "ai-node": "AI node", "gpu-farm": "GPU farm", "compute-spire": "Compute spire", lattice: "The Lattice",
};
/** A drinker's thirst, as words. */
const thirst = (d: (typeof DRINKERS)[number]) =>
  d === "compute-spire" ? `**${round(SPIRE_WATER)}** a second, flat`
    : d === "lattice" ? `**${round(LATTICE_WATER)}** a second, flat`
      : `**${round(WATER_PER_AGENT)}** an agent a second${d === "datacentre" ? `, after the first **${DRY_AGENTS}**` : ""}`;
/** A list of a say-table's states. */
const sayRows = (t: Partial<Record<string, { title: string; text: string }>>) =>
  Object.values(t).filter((s): s is { title: string; text: string } => !!s).map((s) => [`**${s.title}**`, s.text]);
/**
 * The one state of the shared table that only a pipe of slop is ever given (@see runMains): a sewer's and a
 * connection's, which fall back to that table for it (@see sayOf), and never a water main's.
 */
const SLOP_ONLY = "backed-up";
const MAIN_ONLY = Object.fromEntries(Object.entries(SAYS).filter(([k]) => k !== SLOP_ONLY));

/** A page folded into another: only its id, title and search words live on. */
const folded = (id: string, title: string, aliases: string[]): Page => ({ id, title, section: "water", summary: "", aliases, body: () => [] });

export const WATER_PAGES: Page[] = [
  {
    id: "water", title: "Water", section: "water",
    summary: "Rivers, lakes, rain and floods, all simulated, and piped where you need it.",
    aliases: ["river", "lake", "flood", "simulation", "rain"],
    see: ["pipes", "water-mains", "sewers", "slop", "ice"],
    body: () => [
      { p: "The water is simulated: rivers run downhill, lakes fill, rain drains away and floods spread. Every puddle is real. It matters in four ways:" },
      { list: [
        "**Cooling.** The [[project-datacentre|Data Centre]] and the AI's buildings drink. Lay [[water-mains]] to them: see [[cooling]] and [[pumps]].",
        `**Slop.** Past **${SLOP_FROM}** vibe coders, workplaces make [[slop]]. Drain it through [[sewers]], or it [[spills]] and [[pollution|pollutes]].`,
        "**Rain.** [[storm-drains|Storm drains]] clear the streets; [[flood-walls]] hold back floods.",
        "**Boats.** Rivers bring [[boats]] to your [[seaports]]; [[dredging]] lets bigger ships in.",
      ] },
      { p: "Water and exposed pipes freeze in winter: see [[ice]]." },
    ],
  },
  {
    id: "pipes", title: "Pipes", section: "water",
    summary: "Water mains carry cooling water; sewers carry slop.",
    aliases: ["pipe", "main", "sewer", "network", "pipe fault", "fault"],
    hints: ["pipe-fault"],
    see: ["water-mains", "sewers", "tool-pipe", "tool-sewer", "view-pipes"],
    body: () => [
      { p: "Two kinds of pipe, which **never join**:" },
      { list: [
        "[[water-mains|Water mains]] ([[tool-pipe|Pipe]] tool): above ground, from water to buildings that drink.",
        "[[sewers|Sewers]] ([[tool-sewer|Sewer]] tool): underground, from vibe coders' workplaces to water or a processor.",
      ] },
      { p: "Click a pipe to see what it's doing and why; the [[view-pipes|Pipes view]] lists them all." },
      { stats: [
        ["Pipe", `**${times(PIPE_PER_ROAD)}** road: **${live(() => pipeCost(1))}** a tile`],
        ["Widening", `**${times(BORE_PER_PIPE)}** laying: **${live(() => boreCost(1))}** a tile, doubles what it carries; kept when moved`],
        ["Pump", `**${live(() => buildCost("pump"))}**`],
      ] },
      { h: "Water main states" },
      { table: { head: ["State", "Meaning"], rows: sayRows(MAIN_ONLY) } },
      { h: "Sewer states" },
      { table: { head: ["State", "Meaning"], rows: sayRows({ ...SEWER_SAYS, [SLOP_ONLY]: SAYS[SLOP_ONLY] }) } },
      { h: "Sewer connection states" },
      { table: { head: ["State", "Meaning"], rows: sayRows({ ...LATERAL_SAYS, [SLOP_ONLY]: SAYS[SLOP_ONLY] }) } },
      { h: "Underground sewer states" },
      { table: { head: ["State", "Meaning"], rows: sayRows(TRUNK) } },
      { h: "Faults" },
      { p: `A dry, burst, backed-up, unpaid, overfull, frozen, iced or too-low pipe is a **fault** and shows in the comms dock. You're also warned when a tank will run dry within **${secs(DRY_WITHIN)}**, or a sewer passes **${pct(NEARLY_FULL)}** full.` },
      { p: "A [[event-burst-main|burst main]] floods the street until mended; a [[event-sewer-backup|sewer backup]] blocks the busiest manhole." },
    ],
  },
  {
    id: "water-mains", title: "Water mains", section: "water",
    summary: "Pipes to buildings that drink: more head, more flow; longer runs, less.",
    aliases: ["main", "mains", "intake", "outlet", "head", "bore", "hydraulics", "flow"],
    see: ["cooling", "pumps", "pipes", "tool-pipe"],
    body: () => {
      const heads = [2, MAIN_REF_HEAD, PUMP_HEAD, 2 * PUMP_HEAD];
      const lengths = [5, 20, MAIN_LENGTH, 2 * MAIN_LENGTH];
      return [
        { p: "Lay a main with the [[tool-pipe|Pipe]] tool between water and a building: drag, or click each corner. Its ends:" },
        { list: [
          `An **intake** in or beside water. It runs dry below **${slabs(INTAKE_WET)}** slabs of water.`,
          "An **outlet** at a building's inlet, filling its tank.",
          "A [[pumps|pump]] intake, to lift water higher.",
          "A **cap** on a dead end.",
        ] },
        { p: "Join mains to feed several buildings from one run. Mains go round buildings, not through them." },
        { h: "Flow" },
        { p: `Hills in between don't matter: what counts is **head**, how far the water at the intake stands above the building's floor. No head, no flow. A main ${MAIN_LENGTH} tiles long carries half what a short one does. One run to one outlet carries:` },
        { p: `flow = ${round(MAIN_REF_FLOW)} × bore × √(head ÷ ${slabs(MAIN_REF_HEAD)}) ÷ (1 + length ÷ ${MAIN_LENGTH}), at most ${round(MAIN_MAX)} × bore` },
        { table: {
          head: ["Head (slabs)", ...lengths.map((l) => `${l} tiles`)],
          rows: heads.map((h) => [slabs(h),...lengths.map((l) => `${round(mainFlow(h, l), 2)} (${agentsCooled(mainFlow(h, l))} agents)`)]),
        } },
        { p: `Brackets: [[agents]] cooled, at **${round(WATER_PER_AGENT)}** a second each.` },
        { list: [
          "Outlets share a main's water; nearer ones get more.",
          `Each tile holds **${round(PIPE_HOLDS)}** per bore, so a new main takes a moment to fill. When every tank is full it says **Tanks full**.`,
          `Widen a main from its card to double what it carries, for **${times(BORE_PER_PIPE)}** the laying cost.`,
        ] },
        { h: "Ice" },
        { p: `Still water in a main freezes; flowing water barely does, so mains feeding full tanks, and wide ones, ice up sooner. At **${pct(PIPE_SHUT)}** of its bore a main is **Frozen** until the thaw. A run wholly within **${HEAT_REACH}** tiles of a lit [[heating|boiler house]] doesn't freeze, and thaws if it had. An intake frozen to the bed is **Iced**. See [[ice]].` },
      ];
    },
  },
  {
    id: "pumps", title: "Pumps", section: "water",
    summary: "A pump lifts a main's water up to a building; it costs money to run.",
    aliases: ["pump", "pump house", "lift", "lift station", "upkeep"],
    see: ["water-mains", "cooling", "sewers"],
    body: () => [
      { p: "Where the water is too low to reach a building, the main needs a **pump** at its intake. The Pipe tool offers one; you can add one later from the main's card." },
      { stats: [
        ["Lifts", `**${slabs(PUMP_HEAD)}** slabs`],
        ["Moves", `**${round(PUMP_MOST)}** a second per bore (**${agentsCooled(PUMP_MOST)}** agents)`],
        ["Price", `**${live(() => buildCost("pump"))}**`],
        ["Upkeep", `**${pct(PUMP_UPKEEP_INCOME)}** of income, min **${money(PUMP_UPKEEP_FLOOR)}**: **${money(safe(() => pumpUpkeep(safeIncome()), PUMP_UPKEEP_FLOOR))}**/s now`],
      ] },
      { p: "A pump only runs, and costs, while a tank it feeds has room. Unpaid, it says **Pump stopped**." },
      { h: "Lift stations" },
      { p: `A sewer that would go deeper than **${slabs(DEEPEST)}** slabs gets a **lift station**, pumping slop up at **${round(LIFT_RATE)}** a second per bore. Same price and upkeep as a pump; unpaid, the slop backs up.` },
    ],
  },
  {
    id: "cooling", title: "Cooling", section: "water",
    summary: "AI buildings drink water; agents left thirsty run at half power.",
    aliases: ["cool", "tank", "thirst", "drink", "agents power"],
    see: ["water-mains", "pumps", "agents", "racks", "project-datacentre"],
    body: () => [
      { p: `Each thirsty building has a **tank** holding **${secs(COOL_TANK)}** of demand. The share of demand met is the share of agents at **full power**; the rest run at half. It catches up over about **${secs(SHARE_SECONDS)}**.` },
      { table: { head: ["Building", "Drinks"], rows: DRINKERS.map((d) => [DRINKER_NAMES[d], thirst(d)]) } },
      { p: `The [[project-datacentre|Data Centre]] cools **${DRY_AGENTS}** agents free, plus the [[racks]] in its reach. AI nodes and GPU farms cool their own.` },
      { h: "What changes the thirst" },
      { list: [
        `Training on the river: **${times(RIVER_COOLING)}** demand.`,
        `A [[event-heatwave|heatwave]] raises it; full tree shade takes off **${pct(SHADE_COOLS)}** of the extra.`,
        "A [[event-drought|drought]] or trucked-in water can keep tanks full regardless.",
        `[[pollution|Fouled]] water cools less, down to **${pct(coolingKept(1))}**.`,
      ] },
      { p: `A main carrying **q** a second cools **q ÷ ${round(WATER_PER_AGENT)}** agents: see [[water-mains]].` },
    ],
  },
  merged({
    id: "slop", title: "Slop", section: "water",
    summary: "What vibe coders ship that nobody asked for: drain it, or it spills and pollutes.",
    aliases: ["slop", "tank", "slop tank", "vibe waste"],
    see: ["kind-vibe_coder", "sewers", "processors", "home-mood", "event-sewer-backup"],
    kind: "vibe",
    body: () => {
      const open = safe(() => sewersOpen(), false);
      return [
        { p: `From **${SLOP_FROM}** vibe coders on, each one **at a desk** makes slop into its workplace's **tank**. A hundred make about what one sewer carries.` },
        { stats: [
          ["Each", `**${round(SLOP_PER_CODER)}** a second`],
          ["Top morale", `**${times(vibeSlopMultiplier(SATISFACTION_MAX))}**`],
          ["Low morale", `**${times(vibeSlopMultiplier(SATISFACTION_MIN))}**`],
          ["Tank", `**${secs(SLOP_TANK)}** of output, min **${round(TANK_LEAST)}**`],
        ] },
        { p: `Happier coders make less: see [[morale]]. ${cardLink("hackathon")} and ${cardLink("vibesonly")} make more; ${cardLink("movefast")} halves every tank.` },
        { h: "Where it goes" },
        { p: "A [[sewers|sewer]] drains the tank to:" },
        { list: [
          `a **processor** first (${PROCESSOR_KINDS.map((k) => PROCESSORS[k].name).join(", ")}), up to **${round(PROCESS_RATE)}** a second each. See [[processors]].`,
          `a [[farms|farm's]] compost heap, raising its harvest up to **${times(1 + COMPOST_MOST)}**.`,
          `a port's [[fitting-slop|slop loader]], **${round(LOADER_RATE)}** a second per berth, for a barge to take away at a charge.`,
          "an **outfall** into the water, which pollutes it.",
        ] },
        { h: "Spills" },
        { p: "Slop **spills** when a workplace's tank is full, a manhole **surcharges** from a blockage below, a [[event-sewer-backup|sewer backup]] blocks a manhole, or you remove a slop loader with slop in it." },
        { list: [
          `A unit of slop stands **${slabs(SPILL_DEPTH)}** slabs deep over a tile. In water it pollutes; on land it becomes **sludge**, oozing downhill and drying at **${slabs(DRY_RATE)}** a second. Over **${slabs(SLUDGED)}** slabs counts as sludged.`,
          `Sludge by a home: **${round(MOOD.sludge)}** [[home-mood|mood]].`,
          `${cardLink("hackathon")} pays only while nothing spills; ${cardLink("vibesonly")} pays only while something does.`,
          `Vibe coders mop up sludge within **${DRY_REACH}** tiles of their workplace: **${CLEANERS_PER_TILE}** per tile, earning nothing meanwhile, each clearing **${round(CLEAN_RATE)}** a second. Up to **${MAX_WALKERS}** are shown.`,
        ] },
        { h: "Pollution" },
        { p: `How fouled water is depends on **how much of it is slop**, so the same slop browns a pond and barely tints a river. It's fully fouled at **${round(FULL)}** slop to water; under **${slabs(POLLUTION_WET)}** slabs of water, ground counts as dry. Pollution flows with the water and settles slowly, so a still lake stays dirty for a long time.` },
        { list: [
          `Homes overlooking water past **${pct(POLLUTED)}** fouled: **${round(MOOD.polluted)}** [[home-mood|mood]] instead of a view bonus.`,
          `Mains drawing it cool less: **${pct(coolingKept(0.5))}** at half fouled, **${pct(coolingKept(1))}** at worst. See [[cooling]].`,
          "Plants beside it suffer. See [[vegetation]].",
        ] },
        { h: "Now" },
        { stats: [
          ["Sewers", open ? "**Open**" : `At ${SEWER_FROM} vibe coders`],
          ["Per coder", `**${round(safe(() => slopRate(), 0))}** a second`],
          ["Total", `**${round(safe(() => slopMaking(), 0))}** a second`],
          ["Spilling", safe(() => slopSpilling(), false) ? "**Yes**" : "No"],
          ...PROCESSOR_KINDS.map((k) => [`${PROCESSORS[k].name}`, `**${round(safe(() => processorUse(k), 0), 2)}**`] as const),
        ] },
        { note: "The cure for spills is a big enough sewer with somewhere to go. A fast river carries pollution away; a lake keeps it.", tone: "tip" },
      ];
    },
  }, [
    folded("spills", "Spills", ["spill", "sludge", "overflow", "mop", "cleanup", "surcharge"]),
    folded("pollution", "Pollution", ["polluted", "fouled", "foul", "dirty water"]),
  ]),
  merged({
    id: "sewers", title: "Sewers", section: "water",
    summary: "Underground pipes carrying slop downhill to water or a processor.",
    aliases: ["sewer", "trunk", "manhole", "lateral", "outfall", "inlet", "span", "lift station", "surcharge"],
    see: ["slop", "tool-sewer", "pumps", "pipes"],
    kind: "vibe",
    body: () => {
      const falls = [GRADE, 2 * GRADE, 4 * GRADE, 9 * GRADE];
      return [
        { p: `The [[tool-sewer|Sewer]] tool opens at **${SEWER_FROM}** vibe coders, ahead of the slop. A sewer has:` },
        { list: [
          `A **sewer**, underground, from **manholes** down to an **outfall** into water or an **inlet** at a processor. Manholes go at ends, bends, junctions and every **${NODE_EVERY}** tiles.`,
          `**Connections**: short pipes above ground from a workplace to a manhole, up to **${LATERAL_REACH}** tiles, never on a road.`,
        ] },
        { h: "How the ground shapes it" },
        { p: `Each tile underground falls at least **${slabs(GRADE)}** slabs and lies at least **${slabs(COVER)}** underground. Where the ground drops away it crosses on a **span** of up to **${SPAN_MOST}** tiles; where it would go deeper than **${slabs(DEEPEST)}**, a [[pumps|lift station]] pumps it up.` },
        { h: "What it carries" },
        { p: `A sewer underground carries **${round(TRUNK_RATE)}** a second per bore at the minimum fall, up to **${times(STEEP_MOST)}** on steep ground: rate × √(fall ÷ ${slabs(GRADE)}). A run is only as good as its narrowest tile. A connection carries **${round(sewerFlow(1))}** per bore. Widening doubles either.` },
        { table: { head: ["Fall per tile (slabs)", "Flow per bore"], rows: falls.map((f) => [slabs(f), round(TRUNK_RATE * Math.min(STEEP_MOST, Math.sqrt(f / GRADE)), 2)]) } },
        { p: "Processors take slop first; the rest goes out of the outfalls. A sewer with only processors backs up when they're full." },
        { h: "Blockages and outfalls" },
        { p: `A tile underground holds **${round(SEWER_HOLDS)}** per bore, a manhole **${round(SHAFT_HOLDS)}** more. A blockage backs up the pipe until a manhole **surcharges** and [[spills]] into the street.` },
        { p: `An outfall sits **${slabs(OUTFALL_CLEAR)}** slabs above its bank. Higher water slows it, and **${slabs(DROWNED)}** slabs more stops it: watch out in a [[event-river-flood|flood]].` },
        { h: "Storm drains" },
        { p: `A grate on a manhole, added from the sewer's card, drains street water if the sewer has room: up to **${round(STORM_RATE)}** a second, leaving a puddle **${slabs(STORM_LEAST)}** slabs deep. Only on solid ground (not a span or lift station), on a sewer that **ends in water**. Rainwater takes room the slop needs but doesn't pollute.` },
        { h: "Cost and ice" },
        { p: `Each tile costs a tile of pipe (**${live(() => pipeCost(1))}**) × **1 + its depth in slabs**. Spans cost **${times(SPAN_PRICE)}** a buried tile; lift stations **${live(() => buildCost("pump"))}**.` },
        { p: `Buried sewers never freeze. Exposed spans and lift stations can, slowly: at three below, about **${secs(SEWER_SHUT / (SEWER_FREEZE * 3))}** for a near-still run to reach **${pct(SEWER_SHUT)}** blocked, and far longer above **${pct(SEWER_STILL)}** of capacity.` },
      ];
    },
  }, [folded("storm-drains", "Storm drains", ["storm drain", "grate", "drain", "puddle", "rain"])]),
];
