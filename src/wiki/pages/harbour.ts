/**
 * THE WIKI'S PAGES: harbours and farms — seaports and the ships that call at
 * them, what each berth is fitted for and the trade it keeps up, ferries;
 * and farms, their crops, their harvest and their oat milk. Every figure is
 * read from the classes, fittings and rules the river and the fields run by.
 * @see world/boats, world/farms, world/vegetation
 */
import { ALONGSIDE, SHIP_CLASSES, type ShipClass } from "../../world/boats/classes";
import { FITTINGS, type Fitting } from "../../world/boats/fittings";
import {
  FERRY_SPEED, HARDWARE_OFF, MATERIALS_OFF, TRADE_A_CALL, TRADE_LASTS, YACHT_VALUATION,
  ferrySpeed, hardwareMult, materialsMult, tradeLevel, yachtValuation, type TradeKind,
} from "../../world/boats/trade";
import { LANDS, LORRY_GAP, LORRY_LOAD, NO_ROAD, YARD_A_BERTH, YARD_SLOWS } from "../../world/boats/yard";
import { FERRY_BANK, FERRY_REACH, FERRY_TILES } from "../../world/boats/ferry-links";
import { PORT_DEPTH, QUAY_MAX_DROP } from "../../world/boats/quay";
import { BARGE_COST, BARGE_HOLDS, LOADER_HOLDS, LOADER_RATE } from "../../world/boats/slop-loader";
import { MIX, PATIENCE, SWING_SECONDS, TURNED_CLASS, callSeconds } from "../../world/boats/traffic";
import { SEAPORTS, type StructureDef } from "../../world/structures/def";
import { CONTRACTS } from "../../world/projects/contracts";
import { CONVOY_PAYS, NEAR_CONFERENCE_PAYS } from "../../world/events/convoy";
import { CROPS, HARVEST_AT, SEASON_NAMES, seasonOf } from "../../world/vegetation/crops";
import { FARM_REACH } from "../../world/vegetation/fields";
import { CAFE_HOLDS, OAT_BOOST, OAT_REACH, SILO_CAP, UNIT_SECONDS, VANS_A_FARM, dairy } from "../../world/farms/oat-milk";
import { CAFE_BOOST, CAFE_REACH } from "../../world/agents/desk-perks";
import { FRESH_AT, FRESH_REACH, MOOD } from "../../world/agents/mood-rules";
import { DAYS_PER_SEASON, YEAR_SECONDS } from "../../world/calendar";
import { COMPOST_MOST, PROCESS_RATE } from "../../game/processors";
import { AGRITECH_PAY, DRONE_HARVEST, harvestPay } from "../../game/vegetation-cost";
import { FARM_STEP, buildCost, callsAMinute, portCallFee, safeIncome, upgradeCost } from "../../game/build-cost";
import { featureGateOpen, landFarmsBuilt, projectReading } from "../../game/projects";
import { NOTABLES } from "../../game/machine";
import { useWorldStore } from "../../state/world.store";
import type { Block, Page } from "../model";
import { and, money, pct, round, safe, secs, times } from "../fmt";

const notableName = (id: string) => NOTABLES.find((n) => n.id === id)?.title ?? id;
const shipLink = (c: ShipClass) => `[[ship-${c.id}|${c.name}]]`;
const fitLink = (f: Fitting) => `[[fitting-${f.id}|${f.name}]]`;
const portName = (p: StructureDef) => p.name.charAt(0).toUpperCase() + p.name.slice(1);
/** The smallest port of so many berths. */
const portOfTier = (tier: number) => SEAPORTS.find((p) => (p.port?.berths ?? 0) >= tier) ?? SEAPORTS[SEAPORTS.length - 1];
/** A port's call fee in seconds of income, read off the fee itself at a huge income; and its floor, at none. */
const feeSeconds = (id: string) => safe(() => (portCallFee(id, 1e12) ?? 0) / 1e12, 0);
const feeFloor = (id: string) => safe(() => portCallFee(id, 0) ?? 0, 0);
const live = (f: () => { toNumber(): number } | null) => money(safe(() => f()?.toNumber() ?? 0, 0));

/** The ports on the map now, and their berths' fittings. */
function portsNow(): { def: string; fit: string[]; berths: number }[] {
  if (!safe(() => projectReading(), null)) return [];
  const g = safe(() => useWorldStore.getState().grid, null);
  if (!g) return [];
  return [...g.structures.values()].filter((s) => !s.build && SEAPORTS.some((p) => p.id === s.def)).map((s) => {
    const berths = SEAPORTS.find((p) => p.id === s.def)?.port?.berths ?? 0;
    return { def: s.def, berths, fit: Array.from({ length: berths }, (_, k) => s.fit?.[k] ?? "trade") };
  });
}

/** What a fitting's trade does at full, in words. */
const KEEPS: Record<TradeKind, { meter: string; full: string; now: () => string }> = {
  materials: { meter: "Materials landed", full: `site loads **${pct(MATERIALS_OFF)}** cheaper`, now: () => `loads ${times(materialsMult())}` },
  hardware: { meter: "Hardware landed", full: `racks and AI buildings **${pct(HARDWARE_OFF)}** cheaper`, now: () => `racks ${times(hardwareMult())}` },
  ferries: { meter: "Ferries run", full: `new hires arrive **${times(FERRY_SPEED)}** as often`, now: () => `hires ${times(ferrySpeed())}` },
  yachts: { meter: "Yachts in", full: `valuation grows **${pct(YACHT_VALUATION)}** faster`, now: () => `valuation ${times(yachtValuation())}` },
};

/** A ship class's page. */
function shipPage(c: ShipClass, k: number): Page {
  return {
    id: `ship-${c.id}`, title: `${c.name}s`, section: "harbour",
    summary: `${k === 0 ? "Small boats any port takes" : `Bigger hulls for a ${portName(portOfTier(c.tier))} or larger`}; a call pays ${times(c.pay)} a boat's.`,
    aliases: [c.id, c.name, "ship", "vessel", "class"],
    see: ["boats", "seaports", "dredging", "fittings"],
    body: () => {
      const ports = SEAPORTS.filter((p) => (p.port?.berths ?? 0) >= c.tier);
      const fits = FITTINGS.filter((f) => f.classes.includes(k));
      const sent = MIX.filter((m) => m === k).length;
      return [
        { stats: [
          ["Size", `**${round(c.length)}** × ${round(c.beam)} tiles`],
          ["Draught", `**${round(c.draft)}** half steps`],
          ["Channel", `over **${round(c.depth)}** half steps`],
          ["Smallest port", `**${portName(portOfTier(c.tier))}** (${c.tier} berth${c.tier === 1 ? "" : "s"})`],
          ["Berths used", `**${c.span}**`],
          ["Turning room", c.basin ? `**${c.basin}** of 9 tiles round the berth` : "None"],
          ["Call length", `**${times(c.dock)}** a boat's`],
          ["Pays", `**${times(c.pay)}** a boat's fee`],
          ...(c.tall ? [["Bridges", "Too tall"] as const] : []),
        ] },
        { h: "Calls by port" },
        { table: { head: ["Port", "Call length", "Fee now"], rows: ports.map((p) => [
          portName(p), secs(callSeconds({ dock: p.port!.dockSeconds }, k)),
          money(safe(() => portCallFee(p.id, safeIncome(), k) ?? 0, 0)),
        ]) } },
        { p: `A call takes the port's time × **${round(c.dock)}**, plus **${secs(ALONGSIDE)}** to come in and leave${k >= TURNED_CLASS ? `, plus **${secs(2 * SWING_SECONDS)}** for the tug to turn her` : ""}.` },
        { h: "Where it calls" },
        { p: `Only at ${and(fits.map(fitLink))} berths. ${sent ? `**${sent}** in every ${MIX.length} ships sent is a ${c.name.toLowerCase()}, if a port can take one.` : "None in the usual run."}` },
        ...(k > 0 ? [{ note: `${c.name}s earn more a minute than boats. [[dredging|Dredge]] the river to bring them.`, tone: "tip" } as Block] : []),
      ];
    },
  };
}

/** A fitting's page. */
function fittingPage(f: Fitting): Page {
  return {
    id: `fitting-${f.id}`, title: f.name, section: "harbour",
    summary: `A berth fitted as a ${f.name.toLowerCase()}: ${f.does.charAt(0).toLowerCase()}${f.does.slice(1)}.`,
    aliases: [f.id, f.name, "berth", "fitting"],
    see: ["fittings", "seaports", "trade", ...(f.keeps === "ferries" ? ["ferries"] : []), ...(f.id === "slop" ? ["slop", "sewers"] : [])],
    body: () => {
      const n = portsNow().reduce((m, p) => m + p.fit.filter((x) => x === f.id).length, 0);
      const k = f.keeps ? KEEPS[f.keeps] : null;
      const blocks: Block[] = [
        { p: f.does + "." },
        { stats: [
          ["Smallest port", `**${portName(portOfTier(f.tier))}**`],
          ["Ships", and(f.classes.map((c) => shipLink(SHIP_CLASSES[c])))],
          ["Pays", f.pay ? `**${pct(f.pay)}** of the fee` : "Nothing"],
          ...(k ? [["Meter", `**${k.meter}**: at full, ${k.full}`] as const] : []),
          ...(f.needs ? [["Needs", f.needs === "datacentre" ? "The [[project-datacentre|Data Centre]]" : "[[sewers|Sewers]] open"] as const] : []),
          ...(LANDS.includes(f.id) ? [["Cargo", "Landed in the yard"] as const] : []),
          ["On your map", `**${n}** berth${n === 1 ? "" : "s"}`],
        ] },
      ];
      if (k) blocks.push({ p: `Each call adds **${pct(TRADE_A_CALL)}** to the **${k.meter}** meter (more for bigger ships), and it drains in **${secs(TRADE_LASTS)}** without trade. Now: **${pct(safe(() => tradeLevel(f.keeps!), 0))}**, so ${k.now()}. See [[trade]].` });
      if (f.id === "trade") blocks.push({ p: "An unfitted port is all trading quays. Any ship calls and pays the full fee." });
      if (f.id === "gantry") blocks.push({ p: `Only [[ship-ship|ships]] call here, paying **${times(f.pay)}** the fee: the best money on the river, if it's deep enough.` });
      if (f.id === "ferry") blocks.push({ p: "It also links the roads on both banks to the port: see [[ferries]]." });
      if (f.id === "slop") blocks.push({ p: `Lets a [[sewers|sewer]] end at the port. It takes **${round(LOADER_RATE)}** slop a second per berth into a **${round(LOADER_HOLDS)}** tank per berth. Barges take up to **${round(BARGE_HOLDS)}**, charging **${pct(BARGE_COST)}** of the fee for a full hold. It earns nothing, but it's one more way to get rid of [[slop]].` });
      return blocks;
    },
  };
}

export const HARBOUR_PAGES: Page[] = [
  {
    id: "seaports", title: "Seaports", section: "harbour",
    summary: "Quays on a riverbank where boats call and pay.",
    aliases: ["port", "seaport", "harbour", "quay", "berth", "dock"],
    see: ["project-harbour", "boats", "fittings", "trade", "dredging"],
    body: () => {
      const ports = portsNow();
      return [
        { p: `The [[project-harbour|Harbour Office]] lets you buy seaports from [[tool-placeStructure|Build]]. Each needs a riverbank no more than **${QUAY_MAX_DROP}** half steps above the water, and **${PORT_DEPTH}** tiles of yard behind it. Contractors build it (${CONTRACTS.seaport.gang} in the gang, ${CONTRACTS.seaport.loads} loads).` },
        { table: { head: ["Port", "Berths", "Call length", "Calls/min", "Price", "Fee", "Biggest ship"], rows: SEAPORTS.map((p) => [
          `**${portName(p)}**`, String(p.port!.berths), secs(p.port!.dockSeconds), round(callsAMinute(p.port!), 1),
          live(() => buildCost(p.id)), `${round(feeSeconds(p.id))} s of income, ≥ ${money(feeFloor(p.id))}`,
          shipLink([...SHIP_CLASSES].reverse().find((c) => c.tier <= p.port!.berths) ?? SHIP_CLASSES[0]),
        ]) } },
        { p: "Bigger ports cost more but earn proportionally more, so choose by the space on the bank. Upgrading costs only the difference:" },
        { list: SEAPORTS.filter((p) => p.upgradesTo).map((p) => `${portName(p)} → ${portName(SEAPORTS.find((q) => q.id === p.upgradesTo)!)}: **${live(() => upgradeCost(p.id, p.upgradesTo!))}**`) },
        { h: "The fee" },
        { p: "Each call pays a few seconds of income, more at bigger ports. A port pays for itself in ten to twenty minutes. Bigger ships pay more; fitted berths pay less but help the town: see [[fittings]]." },
        { p: `During a [[event-convoy|convoy]], landed cargo pays **${times(CONVOY_PAYS)}**, or **${times(NEAR_CONFERENCE_PAYS)}** near the [[project-conference|Conference Centre]].` },
        { h: "The yard" },
        { p: `${and(FITTINGS.filter((f) => LANDS.includes(f.id)).map(fitLink))} berths land cargo in the yard, which holds **${YARD_A_BERTH}** calls per berth. Lorries take **${LORRY_LOAD}** away every **${secs(LORRY_GAP)}**. A full yard makes calls up to **${times(1 + YARD_SLOWS)}** longer. Without a road it empties at **${pct(NO_ROAD)}** of the speed, so give your port a road.` },
        { h: "In your company now" },
        { p: ports.length ? and(ports.map((p) => `a ${structureName(p.def)} (${and(p.fit.map((x) => FITTINGS.find((f) => f.id === x)?.name ?? x))})`)) : "No seaports yet." },
      ];
    },
  },
  {
    id: "boats", title: "Boats", section: "harbour",
    summary: "River traffic that calls at your ports.",
    aliases: ["boat", "ship", "traffic", "river traffic", "calls"],
    see: ["seaports", "fittings", "dredging", "ice", "ship-boat", "ship-coaster", "ship-ship"],
    body: () => [
      { p: "Boats only come up rivers with a seaport. Lakes stay empty." },
      { list: [
        "Each boat calls at **one** port, whichever will serve it soonest.",
        "It queues until a berth is free, ties up, then heads downriver and out.",
        `A ship kept waiting **${secs(PATIENCE)}** past a call's length gives up.`,
        "Bigger ports bring more boats, not longer queues.",
        "Frozen stretches close the river until the thaw. See [[ice]].",
      ] },
      { h: "Three classes" },
      { table: { head: ["Class", "Channel over", "Smallest port", "Call length", "Pays"], rows: SHIP_CLASSES.map((c) => [
        shipLink(c), `${round(c.depth)} half step${c.depth === 1 ? "" : "s"}`, portName(portOfTier(c.tier)), times(c.dock), times(c.pay),
      ]) } },
      { p: `Ships come in this order, round and round: ${MIX.map((k) => SHIP_CLASSES[k].name.toLowerCase()).join(", ")}. Bigger ships need deep water all the way, and room to turn: [[dredging|dredge]] for them.` },
    ],
  },
  ...SHIP_CLASSES.map(shipPage),
  {
    id: "fittings", title: "Berth fittings", section: "harbour",
    summary: "What each berth is for, chosen on the port's card.",
    aliases: ["fitting", "berth", "fit out"],
    see: ["seaports", "trade", "ferries"],
    body: () => [
      { p: "Each berth has a **fitting**, which you can change at any time on the port's card. Fitted berths pay less than a trading quay but help the town, so choose by what the town lacks." },
      { table: { head: ["Fitting", "Smallest port", "Ships", "Pays", "Does"], rows: FITTINGS.map((f) => [
        fitLink(f), portName(portOfTier(f.tier)), and(f.classes.map((c) => SHIP_CLASSES[c].name)), f.pay ? pct(f.pay) : "Nothing", f.does,
      ]) } },
    ],
  },
  ...FITTINGS.map(fittingPage),
  {
    id: "trade", title: "Trade", section: "harbour",
    summary: "Cheaper materials and hardware, faster hires and valuation, from busy berths.",
    aliases: ["meters", "materials", "hardware", "yachts", "ferries"],
    see: ["fittings", "seaports", "building-sites", "racks"],
    body: () => [
      { p: `Each fitted berth fills a **meter**. A call adds **${pct(TRADE_A_CALL)}** (more for bigger ships), and a full meter drains in **${secs(TRADE_LASTS)}** without trade. One busy berth fills its meter in a few minutes.` },
      { table: { head: ["Meter", "From", "At full", "Now"], rows: (Object.keys(KEEPS) as TradeKind[]).map((k) => [
        `**${KEEPS[k].meter}**`, and(FITTINGS.filter((f) => f.keeps === k).map(fitLink)), KEEPS[k].full,
        `${pct(safe(() => tradeLevel(k), 0))}: ${safe(() => KEEPS[k].now(), "")}`,
      ]) } },
      { note: "Meters reset to zero when you reload.", tone: "tip" },
    ],
  },
  {
    id: "ferries", title: "Ferries", section: "harbour",
    summary: "A ferry ramp links the far bank's roads to the port and speeds up hiring.",
    aliases: ["ferry", "ferry ramp", "crossing", "far bank"],
    see: ["fitting-ferry", "commute", "arrivals", "trade"],
    body: () => [
      { p: `A [[fitting-ferry|ferry ramp]] links every road within **${FERRY_REACH}** tiles along the river, and **${FERRY_BANK}** of the water, to the port.` },
      { p: `A crossing counts as **${FERRY_TILES}** tiles of road, so the far bank isn't cut off without a bridge. See [[commute]].` },
      { p: `It also fills the **Ferries run** meter: at full, new hires arrive **${times(FERRY_SPEED)}** as often. Now: **${times(safe(() => ferrySpeed(), 1))}**. See [[arrivals]].` },
    ],
  },
  {
    id: "farms", title: "Farms", section: "harbour",
    summary: "Fields that pay at harvest and supply oat milk to cafés.",
    aliases: ["farm", "fields", "barn", "silo", "agriculture"],
    see: ["project-agritech", "crops", "harvest", "oat-milk"],
    body: () => {
      const open = safe(() => (projectReading() ? featureGateOpen("farms") : null), null);
      return [
        { p: `The [[project-agritech|Agritech Lab]] lets you buy farms from [[tool-placeStructure|Build]]. A farm turns open ground within **${FARM_REACH}** tiles into fields; woods, water and buildings are left alone.` },
        { stats: [
          ["Next", `**${live(() => buildCost("farm"))}**`],
          ["Each", `**${times(FARM_STEP)}** the last`],
          ["Reach", `**${FARM_REACH}** tiles, +1 with ${notableName("drones")}`],
          ["Open", open === null ? "No map open" : open ? "**Yes**" : "Build the Agritech Lab"],
          ["On your map", `**${safe(() => landFarmsBuilt(), 0)}**`],
        ] },
        { h: "What a farm does" },
        { list: [
          "Each field is harvested once a year, in its crop's season: see [[crops]] and [[harvest]].",
          "Each harvested field makes a unit of [[oat-milk]] for the cafés.",
          `Homes with **${FRESH_AT}** fields within **${FRESH_REACH}** tiles get fresh food: **+${MOOD.fresh}** mood.`,
          `Run a [[sewers|sewer]] to its compost heap (up to **${round(PROCESS_RATE)}** slop a second) for up to **${times(1 + COMPOST_MOST)}** harvest and oat milk.`,
        ] },
      ];
    },
  },
  {
    id: "crops", title: "Crops", section: "harbour",
    summary: "What each field grows and when it's harvested.",
    aliases: ["crop", "wheat", "barley", "rape", "maize", "kale", "hay"],
    see: ["farms", "harvest", "seasons"],
    body: () => [
      { p: "Each field grows the crop you see on it, harvested once a year in its season." },
      { table: { head: ["Season", "Crops", "Harvest"], rows: SEASON_NAMES.map((name, s) => [
        `**${name}**`, and(CROPS.filter((c) => seasonOf(c) === s).map((c) => c.charAt(0).toUpperCase() + c.slice(1))),
        `day ${Math.round(HARVEST_AT[s] * 4 * DAYS_PER_SEASON)} (${secs(HARVEST_AT[s] * YEAR_SECONDS)} in)`,
      ]) } },
      { p: `A year is **${secs(YEAR_SECONDS)}**. With [[seasons]] off, harvests still come every quarter.` },
    ],
  },
  {
    id: "harvest", title: "Harvest", section: "harbour",
    summary: "What a farm earns per field, boosted by compost, the Agritech Lab and drones.",
    aliases: ["harvest", "pay", "fields cut"],
    see: ["farms", "crops", "oat-milk", "project-agritech"],
    body: () => [
      { p: "Each harvested field pays a couple of seconds of income. Only tended, dry fields count." },
      { stats: [
        ["Per field", `**${money(safe(() => harvestPay(1), 0))}**`],
        ["Compost", `up to **${times(1 + COMPOST_MOST)}**`],
        ["Agritech Lab", `**${times(AGRITECH_PAY)}**`],
        [notableName("drones"), `**${times(DRONE_HARVEST)}**, plus training data`],
      ] },
      { p: "The bonuses multiply. A farm pays for itself in a year or two." },
    ],
  },
  {
    id: "oat-milk", title: "Oat milk", section: "harbour",
    summary: "Farms supply cafés, whose oat flat whites boost nearby desks.",
    aliases: ["oat", "milk", "flat white", "café", "coffee", "dairy"],
    see: ["farms", "harvest", "service-cafe", "desks"],
    body: () => {
      const silo = safe(() => [...dairy.silo.values()].reduce((n, v) => n + v, 0), 0);
      const cafes = safe(() => [...dairy.stock.values()].filter((v) => v > 0).length, 0);
      return [
        { list: [
          `Each harvested field puts a unit in the farm's **silo** (up to **${SILO_CAP}**).`,
          `Vans, up to **${VANS_A_FARM}** per farm, deliver to the nearest café or kombucha bar that's lowest on stock.`,
          `A café holds **${CAFE_HOLDS}** units and uses one every **${secs(UNIT_SECONDS)}**.`,
        ] },
        { p: `While stocked, it serves **oat flat whites**: desks within **${OAT_REACH}** tiles get **+${pct(OAT_BOOST)}**, against plain coffee's **+${pct(CAFE_BOOST)}** within ${CAFE_REACH}. See [[desks]].` },
        { h: "In your company now" },
        { stats: [["In silos", `**${round(silo, 1)}** units`], ["Cafés stocked", `**${cafes}**`]] },
        { note: "Silos and cafés start empty when you reload.", tone: "tip" },
      ];
    },
  },
];

/** A structure's name, by its id. */
function structureName(def: string): string {
  const p = SEAPORTS.find((x) => x.id === def);
  return p ? p.name : def;
}
