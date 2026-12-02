/**
 * THE WIKI'S PAGES: water — the mains that cool the AI, the sewers that take
 * the vibe coders' slop away, pumps, storm drains, spills, pollution and
 * dredging. Every figure is read from the rules the pipes and the water run
 * by. @see game/mains, game/cooling, game/slop, world/water, world/sewers
 */
import { MAIN_LENGTH, MAIN_MAX, MAIN_REF_FLOW, MAIN_REF_HEAD, PUMP_MOST, agentsCooled, mainFlow, sewerFlow } from "../../game/mains";
import {
  DRINKERS, DRY_AGENTS, LATTICE_WATER, PUMP_HEAD, PUMP_UPKEEP_FLOOR, PUMP_UPKEEP_INCOME, RIVER_COOLING, SHARE_SECONDS, SPIRE_WATER,
  TANK_SECONDS as COOL_TANK, WATER_PER_AGENT, pumpUpkeep,
} from "../../game/cooling";
import { SLOP_FROM, SLOP_PER_CODER, SPILL_DEPTH, TANK_LEAST, TANK_SECONDS as SLOP_TANK, slopMaking, slopRate, slopSpilling } from "../../game/slop";
import { SATISFACTION_MAX, SATISFACTION_MIN, vibeSlopMultiplier } from "../../game/satisfaction";
import { FULL, POLLUTED, POLLUTION_WET, coolingKept } from "../../game/pollution";
import { COMPOST_MOST, PROCESSORS, PROCESSOR_KINDS, PROCESS_RATE, processorUse } from "../../game/processors";
import { CARDS } from "../../game/culture";
import { BORE_PER_PIPE, PIPE_PER_ROAD, boreCost, buildCost, dredgeCost, pipeCost, safeIncome } from "../../game/build-cost";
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
import { DREDGE_DEEPEST } from "../../world/boats/quay";
import { SHIP_CLASSES } from "../../world/boats/classes";
import { DRY_RATE, DRY_REACH, SLUDGED } from "../../world/events/sludge";
import { CLEANERS_PER_TILE, CLEAN_RATE, MAX_WALKERS } from "../../world/events/cleanup";
import { MOOD } from "../../world/agents/mood-rules";
import { SHADE_COOLS } from "../../world/projects/cooling";
import { sewersOpen } from "../../state/world.store";
import type { Page } from "../model";
import { money, pct, round, safe, secs, times } from "../fmt";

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

export const WATER_PAGES: Page[] = [
  {
    id: "water", title: "Water", section: "water",
    summary: "Rivers, lakes, rain and floods, all simulated, and piped where you need it.",
    aliases: ["river", "lake", "flood", "simulation", "rain"],
    see: ["pipes", "water-mains", "sewers", "pollution", "dredging", "ice"],
    body: () => [
      { p: "The water is simulated. Rivers run downhill, lakes fill, rain drains away and floods spread. Every puddle is real." },
      { p: "Water matters in four ways:" },
      { list: [
        "**Cooling.** The [[project-datacentre|Data Centre]] and the AI's buildings drink. Lay [[water-mains]] to them: see [[cooling]] and [[pumps]].",
        `**Slop.** Past **${SLOP_FROM}** vibe coders, workplaces fill with [[slop]]. Drain it through [[sewers]]; let it out and it [[pollution|pollutes]], let it overflow and it [[spills]].`,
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
      { p: "There are two kinds of pipe, and they **never join**:" },
      { list: [
        "[[water-mains|Water mains]] ([[tool-pipe|Pipe]] tool): above ground, from water to buildings that drink.",
        "[[sewers|Sewers]] ([[tool-sewer|Sewer]] tool): underground, from vibe coders' workplaces to water or a processor.",
      ] },
      { p: "Click any pipe to see what it's doing and why. The [[view-pipes|Pipes view]] lists them all." },
      { h: "What it costs" },
      { stats: [
        ["Pipe", `**${times(PIPE_PER_ROAD)}** road: **${live(() => pipeCost(1))}** a tile`],
        ["Widening", `**${times(BORE_PER_PIPE)}** laying: **${live(() => boreCost(1))}** a tile`],
        ["Pump", `**${live(() => buildCost("pump"))}**`],
      ] },
      { p: `Widening doubles what a pipe carries. Sewers cost more the deeper they go; a span costs **${times(SPAN_PRICE)}** a buried tile.` },
      { h: "Water main states" },
      { table: { head: ["State", "Meaning"], rows: sayRows(SAYS) } },
      { h: "Sewer connection states" },
      { table: { head: ["State", "Meaning"], rows: [...sayRows(SEWER_SAYS), ...sayRows(LATERAL_SAYS)] } },
      { h: "Sewer trunk states" },
      { table: { head: ["State", "Meaning"], rows: sayRows(TRUNK) } },
      { h: "Faults" },
      { p: `A dry, burst, backed-up, unpaid, overfull, frozen or too-low pipe is a **fault** and shows up in the comms dock. You're also warned when a tank will run dry within **${secs(DRY_WITHIN)}**, or a sewer passes **${pct(NEARLY_FULL)}** of capacity.` },
      { p: "Two [[events]] break pipes: a [[event-burst-main|burst main]] floods the street until mended, and a [[event-sewer-backup|sewer backup]] blocks the busiest manhole." },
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
        { p: "Drag a main with the [[tool-pipe|Pipe]] tool from water to a building's inlet. Its ends are:" },
        { list: [
          `An **intake** in or beside water. It runs dry below **${round(INTAKE_WET)}** half steps.`,
          "An **outlet** at a building's inlet, filling its tank.",
          "A **pump** intake, to lift water higher: see [[pumps]].",
          "A **cap** on a dead end.",
        ] },
        { p: "Join a main to another to feed several buildings from one trunk. Mains go round buildings, not through them." },
        { h: "What drives it" },
        { p: "Hills in between don't matter. What counts is **head**: how far the water at the intake stands above the building's floor. No head, no flow." },
        { p: `A main ${MAIN_LENGTH} tiles long carries half what a short one does, and no main carries more than **${round(MAIN_MAX)}** a second per bore. One run to one outlet carries:` },
        { p: `flow = ${round(MAIN_REF_FLOW)} × bore × √(head ÷ ${round(MAIN_REF_HEAD)}) ÷ (1 + length ÷ ${MAIN_LENGTH}), at most ${round(MAIN_MAX)} × bore` },
        { table: {
          head: ["Head (half steps)", ...lengths.map((l) => `${l} tiles`)],
          rows: heads.map((h) => [String(h), ...lengths.map((l) => `${round(mainFlow(h, l), 2)} (${agentsCooled(mainFlow(h, l))} agents)`)]),
        } },
        { p: `Each agent drinks **${round(WATER_PER_AGENT)}** a second; brackets show how many [[agents]] that cools.` },
        { h: "Sharing and filling" },
        { list: [
          "Outlets share a trunk's water; nearer ones get more.",
          `Each tile holds **${round(PIPE_HOLDS)}** per bore, so a new main takes a moment to fill.`,
          "When every tank is full, the main says **Tanks full**.",
        ] },
        { h: "Widening" },
        { p: `Widen a main from its card to double what it carries, for **${times(BORE_PER_PIPE)}** the cost of laying it.` },
        { h: "Dirty water" },
        { p: `[[pollution|Fouled]] water cools less, down to **${pct(coolingKept(1))}** at worst.` },
        { h: "Ice" },
        { p: `Still water in a main freezes in the cold; flowing water barely does. Mains feeding full tanks, or wide ones, ice up sooner. At **${pct(PIPE_SHUT)}** of its bore a main is **Frozen** until it thaws. An intake frozen to the bed is **Iced**. See [[ice]].` },
      ];
    },
  },
  {
    id: "pumps", title: "Pumps", section: "water",
    summary: "A pump lifts a main's water up to a building; it costs money to run.",
    aliases: ["pump", "pump house", "lift", "lift station", "upkeep"],
    see: ["water-mains", "cooling", "sewers"],
    body: () => [
      { p: "If the water is too low to reach a building, the main needs a **pump** at its intake. The Pipe tool adds one when needed; you can say no." },
      { stats: [
        ["Lifts", `**${PUMP_HEAD}** half steps`],
        ["Moves", `**${round(PUMP_MOST)}** a second per bore (**${agentsCooled(PUMP_MOST)}** agents)`],
        ["Price", `**${live(() => buildCost("pump"))}**`],
        ["Upkeep", `**${pct(PUMP_UPKEEP_INCOME)}** of income, min **${money(PUMP_UPKEEP_FLOOR)}**: **${money(safe(() => pumpUpkeep(safeIncome()), PUMP_UPKEEP_FLOOR))}**/s now`],
      ] },
      { p: "A pump only runs, and costs, while a tank it feeds has room. If you can't pay, it says **Pump stopped**." },
      { h: "Lift stations" },
      { p: `A sewer that would go deeper than **${DEEPEST}** gets a **lift station**, pumping slop up at **${round(LIFT_RATE)}** a second per bore. Same price and upkeep as a pump; unpaid, the slop backs up. See [[sewers]].` },
      { note: "You can add a pump to an intake later from the main's card.", tone: "tip" },
    ],
  },
  {
    id: "cooling", title: "Cooling", section: "water",
    summary: "AI buildings drink water; agents left thirsty run at half power.",
    aliases: ["cool", "tank", "thirst", "drink", "agents power"],
    see: ["water-mains", "pumps", "agents", "racks", "project-datacentre", "event-heatwave", "event-drought"],
    body: () => [
      { p: `Each thirsty building has a **tank** holding **${secs(COOL_TANK)}** of demand. The share of demand met is the share of agents at **full power**; the rest run at half. It catches up over about **${secs(SHARE_SECONDS)}**.` },
      { table: { head: ["Building", "Drinks"], rows: DRINKERS.map((d) => [DRINKER_NAMES[d], thirst(d)]) } },
      { p: `The [[project-datacentre|Data Centre]] cools **${DRY_AGENTS}** agents for free, plus the [[racks]] in its reach. AI nodes and GPU farms cool their own.` },
      { h: "What changes the thirst" },
      { list: [
        `Training on the river: **${times(RIVER_COOLING)}** demand.`,
        `A [[event-heatwave|heatwave]] raises it. Full tree shade takes off **${pct(SHADE_COOLS)}** of the extra.`,
        "A [[event-drought|drought]] or trucked-in water can keep tanks full regardless.",
        `[[pollution|Fouled]] water cools less, down to **${pct(coolingKept(1))}**.`,
      ] },
      { h: "Sizing a main" },
      { p: `A main carrying **q** a second cools **q ÷ ${round(WATER_PER_AGENT)}** agents. **${round(MAIN_REF_HEAD)}** half steps of head over **20** tiles carries **${round(mainFlow(MAIN_REF_HEAD, 20), 2)}**: **${agentsCooled(mainFlow(MAIN_REF_HEAD, 20))}** agents. See [[water-mains]].` },
    ],
  },
  {
    id: "slop", title: "Slop", section: "water",
    summary: "What vibe coders ship that nobody asked for. It must be drained.",
    aliases: ["slop", "tank", "slop tank", "vibe waste"],
    see: ["kind-vibe_coder", "sewers", "spills", "processors", "pollution"],
    kind: "vibe",
    body: () => {
      const open = safe(() => sewersOpen(), false);
      return [
        { p: `From **${SLOP_FROM}** vibe coders on, each one **at a desk** makes slop. A hundred make about what one sewer carries.` },
        { stats: [
          ["Starts at", `**${SLOP_FROM}** vibe coders`],
          ["Each", `**${round(SLOP_PER_CODER)}** a second`],
          ["Top morale", `**${times(vibeSlopMultiplier(SATISFACTION_MAX))}**`],
          ["Low morale", `**${times(vibeSlopMultiplier(SATISFACTION_MIN))}**`],
          ["Tank", `**${secs(SLOP_TANK)}** of output, min **${round(TANK_LEAST)}**`],
        ] },
        { p: `Happier coders make less: see [[morale]]. ${cardLink("hackathon")} and ${cardLink("vibesonly")} make more; ${cardLink("movefast")} halves every tank.` },
        { h: "Where it goes" },
        { p: "Each workplace has a slop **tank**. A [[sewers|sewer]] drains it to:" },
        { list: [
          `a **processor** first (${PROCESSOR_KINDS.map((k) => PROCESSORS[k].name).join(", ")}), up to **${round(PROCESS_RATE)}** a second each. See [[processors]].`,
          `a **farm's** compost heap, raising its harvest up to **${times(1 + COMPOST_MOST)}**. See [[harvest]].`,
          `a port's [[fitting-slop|slop loader]], at **${round(LOADER_RATE)}** a second per berth, for a barge to take away at a charge.`,
          "an **outfall** into the water, which [[pollution|pollutes]] it.",
        ] },
        { p: "A full tank [[spills]]." },
        { h: "In your company now" },
        { stats: [
          ["Sewers", open ? "**Open**" : `At ${SLOP_FROM} vibe coders`],
          ["Per coder", `**${round(safe(() => slopRate(), 0))}** a second`],
          ["Total", `**${round(safe(() => slopMaking(), 0))}** a second`],
          ["Spilling", safe(() => slopSpilling(), false) ? "**Yes**" : "No"],
          ...PROCESSOR_KINDS.map((k) => [`${PROCESSORS[k].name}`, `**${round(safe(() => processorUse(k), 0), 2)}**`] as const),
        ] },
      ];
    },
  },
  {
    id: "sewers", title: "Sewers", section: "water",
    summary: "Underground pipes carrying slop downhill to water or a processor.",
    aliases: ["sewer", "trunk", "manhole", "lateral", "outfall", "inlet", "span", "lift station", "surcharge"],
    see: ["slop", "tool-sewer", "storm-drains", "spills", "pumps", "pipes"],
    kind: "vibe",
    body: () => {
      const falls = [GRADE, 2 * GRADE, 4 * GRADE, 9 * GRADE];
      return [
        { p: `The [[tool-sewer|Sewer]] tool opens at **${SLOP_FROM}** vibe coders. A sewer has two parts:` },
        { list: [
          `A **trunk**, underground, from **manholes** down to an **outfall** into water or an **inlet** at a processor. Manholes go at ends, bends, junctions and every **${NODE_EVERY}** tiles.`,
          `**Connections**: short pipes from a workplace to a manhole, up to **${LATERAL_REACH}** tiles, never on a road.`,
        ] },
        { h: "How the ground shapes it" },
        { p: `Slop runs downhill, so each tile of trunk falls at least **${round(GRADE)}** and lies at least **${round(COVER)}** underground.` },
        { list: [
          `Where the ground drops away, it crosses on a **span** of up to **${SPAN_MOST}** tiles.`,
          `Where it would go deeper than **${DEEPEST}**, a **lift station** pumps it up at **${round(LIFT_RATE)}** a second per bore. See [[pumps]].`,
        ] },
        { h: "What it carries" },
        { p: `A trunk carries **${round(TRUNK_RATE)}** a second per bore at the minimum fall, up to **${times(STEEP_MOST)}** on steep ground: rate × √(fall ÷ ${round(GRADE)}). A run is only as good as its narrowest tile. A connection carries **${round(sewerFlow(1))}** per bore. Widening doubles either.` },
        { table: { head: ["Fall per tile", "Flow per bore"], rows: falls.map((f) => [round(f), round(TRUNK_RATE * Math.min(STEEP_MOST, Math.sqrt(f / GRADE)), 2)]) } },
        { h: "Blockages" },
        { p: `A tile of trunk holds **${round(SEWER_HOLDS)}** per bore, a manhole **${round(SHAFT_HOLDS)}** more. A blockage backs up the pipe until a manhole **surcharges** and spills into the street. See [[spills]].` },
        { p: "Processors take slop first; the rest goes out of the outfalls. A sewer with only processors backs up when they're full." },
        { h: "Drowned outfalls" },
        { p: `An outfall sits **${OUTFALL_CLEAR}** half step above its bank. Higher water slows it, and **${DROWNED}** half steps more stops it. Watch out in a [[event-river-flood|flood]].` },
        { h: "What it costs" },
        { p: `Each tile costs a tile of pipe (**${live(() => pipeCost(1))}**) × **1 + depth ÷ 2**. Spans cost **${times(SPAN_PRICE)}** a buried tile; lift stations **${live(() => buildCost("pump"))}**.` },
        { h: "Ice" },
        { p: `Buried sewers never freeze. Exposed spans and lift stations can, slowly: at three below, about **${secs(SEWER_SHUT / (SEWER_FREEZE * 3))}** for a near-still run to reach **${pct(SEWER_SHUT)}** blocked, and far longer above **${pct(SEWER_STILL)}** of capacity.` },
      ];
    },
  },
  {
    id: "storm-drains", title: "Storm drains", section: "water",
    summary: "A grate on a manhole that drains standing water from the street.",
    aliases: ["storm drain", "grate", "drain", "puddle", "rain"],
    see: ["sewers", "weather", "event-river-flood", "flood-walls"],
    body: () => [
      { p: "Add a grate to a manhole from the sewer's card to make a **storm drain**. Street water goes down it, if the sewer has room." },
      { stats: [
        ["Takes", `up to **${round(STORM_RATE)}** a second`],
        ["Leaves", `a **${round(STORM_LEAST)}** half-step puddle`],
      ] },
      { h: "Where one can go" },
      { list: [
        "On solid ground, not a span or lift station.",
        "Only on a sewer that **ends in water**, not at a processor.",
      ] },
      { p: "Rainwater takes up room the slop needs, but doesn't [[pollution|pollute]]." },
    ],
  },
  {
    id: "spills", title: "Spills", section: "water",
    summary: "Slop where it shouldn't be, and mopping it up.",
    aliases: ["spill", "sludge", "overflow", "mop", "cleanup", "surcharge"],
    see: ["slop", "sewers", "pollution", "event-sewer-backup", "home-mood"],
    kind: "vibe",
    body: () => [
      { p: "Slop **spills** when:" },
      { list: [
        "a workplace's **tank** is full;",
        "a manhole **surcharges** because of a blockage below;",
        "a [[event-sewer-backup|sewer backup]] blocks a manhole;",
        "you remove a slop loader with slop in it.",
      ] },
      { p: `A unit of slop stands **${round(SPILL_DEPTH)}** half steps deep. In water it [[pollution|pollutes]]. On land it becomes **sludge**, oozing downhill and drying at **${round(DRY_RATE)}** a second. Over **${round(SLUDGED)}** half steps counts as sludged.` },
      { h: "What it does" },
      { list: [
        `Sludge by a home: **${round(MOOD.sludge)}** [[home-mood|mood]].`,
        `${cardLink("hackathon")} pays only while nothing spills; ${cardLink("vibesonly")} only while something does.`,
      ] },
      { h: "Mopping up" },
      { p: `Vibe coders mop up sludge within **${DRY_REACH}** tiles of their workplace: **${CLEANERS_PER_TILE}** per tile, earning nothing meanwhile, each clearing **${round(CLEAN_RATE)}** a second. Up to **${MAX_WALKERS}** are shown.` },
      { note: "The cure is a big enough sewer with somewhere to go: see [[sewers]].", tone: "tip" },
    ],
  },
  {
    id: "pollution", title: "Pollution", section: "water",
    summary: "Slop fouls water: a pond turns brown, a river barely notices.",
    aliases: ["polluted", "fouled", "foul", "dirty water"],
    see: ["slop", "spills", "cooling", "home-mood", "vegetation"],
    body: () => [
      { p: `How fouled water is depends on **how much of it is slop**, so the same slop browns a pond and barely tints a river. It's fully fouled at **${round(FULL)}** slop to water. Under **${round(POLLUTION_WET)}** half steps, ground counts as dry.` },
      { p: "Pollution flows with the water and settles slowly, so a still lake stays dirty for a long time." },
      { h: "What it does" },
      { list: [
        `Homes overlooking water past **${pct(POLLUTED)}** fouled: **${round(MOOD.polluted)}** [[home-mood|mood]] instead of a view bonus.`,
        `Mains drawing it cool less: **${pct(coolingKept(0.5))}** at half fouled, **${pct(coolingKept(1))}** at worst. See [[cooling]].`,
        "Plants beside it suffer. See [[vegetation]].",
      ] },
      { note: "A fast river carries it away. A lake keeps it.", tone: "tip" },
    ],
  },
  {
    id: "dredging", title: "Dredging", section: "water",
    summary: "Deepening a river so bigger ships can reach your ports.",
    aliases: ["dredge", "channel", "deepen", "river bed"],
    see: ["tool-dredge", "boats", "seaports", "ship-coaster", "ship-ship"],
    body: () => [
      { p: `The [[tool-dredge|Dredge]] tool deepens the river bed by a **half step** per tile, down to **${DREDGE_DEEPEST}** half steps of water. Only open water, with nothing built over it.` },
      { stats: [["Per tile", `**${live(() => dredgeCost(1))}**`]] },
      { h: "Why" },
      { p: "Bigger ships need deep water all the way in and out, and room to turn at the quay:" },
      { table: { head: ["Class", "Needs depth over", "Draught"], rows: SHIP_CLASSES.map((c) => [
        `[[ship-${c.id}|${c.name}]]`, `${round(c.depth)} half step${c.depth === 1 ? "" : "s"}`, `${round(c.draft)} half step${c.draft === 1 ? "" : "s"}`,
      ]) } },
      { p: "A port's card says if the river is too shallow." },
    ],
  },
];
