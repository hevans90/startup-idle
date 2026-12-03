/**
 * THE WIKI'S PAGES: harbours and farms — seaports, the ships that call at them
 * and dredging the river for them, what each berth is fitted for and the trade
 * it keeps up; and farms, their crops, their harvest and their oat milk. Every
 * figure is read from the classes, fittings and rules the river and the fields
 * run by. @see world/boats, world/farms, world/vegetation
 */
import { ALONGSIDE, SHIP_CLASSES, type ShipClass } from "../../world/boats/classes";
import { FITTINGS, type FitId } from "../../world/boats/fittings";
import {
  FERRY_SPEED, HARDWARE_OFF, MATERIALS_OFF, TRADE_A_CALL, TRADE_LASTS, YACHT_VALUATION,
  ferrySpeed, hardwareMult, materialsMult, tradeLevel, yachtValuation, type TradeKind,
} from "../../world/boats/trade";
import { LANDS, LORRY_GAP, LORRY_LOAD, NO_ROAD, YARD_A_BERTH, YARD_SLOWS } from "../../world/boats/yard";
import { FERRY_BANK, FERRY_REACH, FERRY_TILES } from "../../world/boats/ferry-links";
import { DREDGE_DEEPEST, PORT_DEPTH, QUAY_MAX_DROP } from "../../world/boats/quay";
import { BARGE_COST, BARGE_HOLDS, LOADER_HOLDS, LOADER_RATE } from "../../world/boats/slop-loader";
import { MIX, PATIENCE, SWING_SECONDS, TURNED_CLASS } from "../../world/boats/traffic";
import { SEAPORTS, type StructureDef } from "../../world/structures/def";
import { CONTRACTS } from "../../world/projects/contracts";
import { CONVOY_PAYS, NEAR_CONFERENCE_PAYS } from "../../world/events/convoy";
import { CROPS, HARVEST_AT, SEASON_NAMES, seasonOf } from "../../world/vegetation/crops";
import { FARM_REACH } from "../../world/vegetation/fields";
import { CAFE_HOLDS, OAT_BOOST, OAT_REACH, SILO_CAP, UNIT_SECONDS, VANS_A_FARM } from "../../world/farms/oat-milk";
import { CAFE_BOOST, CAFE_REACH } from "../../world/agents/desk-perks";
import { FRESH_AT, FRESH_REACH, MOOD } from "../../world/agents/mood-rules";
import { DAYS_PER_SEASON, YEAR_SECONDS } from "../../world/calendar";
import { COMPOST_MOST, PROCESS_RATE } from "../../game/processors";
import { AGRITECH_PAY, DRONE_HARVEST, harvestPay } from "../../game/vegetation-cost";
import { FARM_STEP, buildCost, callsAMinute, dredgeCost, portCallFee, upgradeCost } from "../../game/build-cost";
import { featureGateOpen, landFarmsBuilt, projectReading } from "../../game/projects";
import { NOTABLES } from "../../game/machine";
import { useWorldStore } from "../../state/world.store";
import { merged, type Page, type SectionId } from "../model";
import { and, money, pct, round, safe, secs, times } from "../fmt";

const notableName = (id: string) => NOTABLES.find((n) => n.id === id)?.title ?? id;
const shipLink = (c: ShipClass) => `[[ship-${c.id}|${c.name}]]`;
const portName = (p: StructureDef) => p.name.charAt(0).toUpperCase() + p.name.slice(1);
const fit = (id: FitId) => FITTINGS.find((f) => f.id === id)!;
/** The smallest port of so many berths. */
const portOfTier = (tier: number) => SEAPORTS.find((p) => (p.port?.berths ?? 0) >= tier) ?? SEAPORTS[SEAPORTS.length - 1];
/** A port's call fee in seconds of income, read off the fee itself at a huge income; and its floor, at none. */
const feeSeconds = (id: string) => safe(() => (portCallFee(id, 1e12) ?? 0) / 1e12, 0);
const feeFloor = (id: string) => safe(() => portCallFee(id, 0) ?? 0, 0);
const live = (f: () => { toNumber(): number } | null) => money(safe(() => f()?.toNumber() ?? 0, 0));
const halfSteps = (n: number) => `${round(n)} half step${n === 1 ? "" : "s"}`;

/** A page folded into another: only its id, title and search words live on. */
const folded = (id: string, title: string, section: SectionId, aliases: string[] = []): Page =>
  ({ id, title, section, summary: "", aliases, body: () => [] });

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

const SHIPS = SHIP_CLASSES.map((c) => folded(`ship-${c.id}`, `${c.name}s`, "harbour", [c.id, c.name, "ship", "vessel", "class"]));
const DREDGING = folded("dredging", "Dredging", "water", ["dredge", "channel", "deepen", "river bed"]);
const FITS = FITTINGS.map((f) => folded(`fitting-${f.id}`, f.name, "harbour", [f.id, f.name, "berth", "fitting"]));
const TRADE = folded("trade", "Trade", "harbour", ["meters", "materials", "hardware", "yachts"]);
const FERRIES = folded("ferries", "Ferries", "harbour", ["ferry", "ferry ramp", "crossing", "far bank"]);
const CROPS_PAGE = folded("crops", "Crops", "harbour", ["crop", "wheat", "barley", "rape", "maize", "kale", "hay"]);
const HARVEST = folded("harvest", "Harvest", "harbour", ["fields cut"]);
const OAT_MILK = folded("oat-milk", "Oat milk", "harbour", ["oat", "milk", "flat white", "café", "coffee", "dairy"]);

export const HARBOUR_PAGES: Page[] = [
  {
    id: "seaports", title: "Seaports", section: "harbour",
    summary: "Quays on a riverbank where boats call and pay.",
    aliases: ["port", "seaport", "harbour", "quay", "berth", "dock"],
    see: ["project-harbour", "boats", "fittings"],
    body: () => {
      const ports = portsNow();
      return [
        { p: `The [[project-harbour|Harbour Office]] unlocks seaports in [[tool-placeStructure|Build]]. Each needs a bank no more than **${QUAY_MAX_DROP}** half steps above the water and **${PORT_DEPTH}** tiles of yard behind. Contractors build it (${CONTRACTS.seaport.gang} in the gang, ${CONTRACTS.seaport.loads} loads).` },
        { table: { head: ["Port", "Berths", "Call length", "Calls/min", "Price", "Fee", "Biggest ship"], rows: SEAPORTS.map((p) => [
          `**${portName(p)}**`, String(p.port!.berths), secs(p.port!.dockSeconds), round(callsAMinute(p.port!), 1),
          live(() => buildCost(p.id)), `${round(feeSeconds(p.id))} s of income, ≥ ${money(feeFloor(p.id))}`,
          shipLink([...SHIP_CLASSES].reverse().find((c) => c.tier <= p.port!.berths) ?? SHIP_CLASSES[0]),
        ]) } },
        { p: "Bigger ports earn in proportion to their price, so choose by the space on the bank. A port pays for itself in ten to twenty minutes. Upgrading costs the difference:" },
        { list: SEAPORTS.filter((p) => p.upgradesTo).map((p) => `${portName(p)} → ${portName(SEAPORTS.find((q) => q.id === p.upgradesTo)!)}: **${live(() => upgradeCost(p.id, p.upgradesTo!))}**`) },
        { p: `In a [[event-convoy|convoy]], landed cargo pays **${times(CONVOY_PAYS)}**, or **${times(NEAR_CONFERENCE_PAYS)}** near the [[project-conference|Conference Centre]].` },
        { h: "The yard" },
        { p: `${and(FITTINGS.filter((f) => LANDS.includes(f.id)).map((f) => f.name))} berths land cargo in the yard, which holds **${YARD_A_BERTH}** calls a berth. Lorries take **${LORRY_LOAD}** every **${secs(LORRY_GAP)}**. A full yard makes calls up to **${times(1 + YARD_SLOWS)}** longer; with no road it empties at **${pct(NO_ROAD)}** speed.` },
        { h: "Now" },
        { p: ports.length ? and(ports.map((p) => `a ${structureName(p.def)} (${and(p.fit.map((x) => FITTINGS.find((f) => f.id === x)?.name ?? x))})`)) : "No seaports yet." },
      ];
    },
  },
  merged({
    id: "boats", title: "Boats", section: "harbour",
    summary: "River traffic that calls at your ports, and dredging for bigger ships.",
    aliases: ["boat", "ship", "traffic", "river traffic", "calls"],
    see: ["seaports", "fittings", "tool-dredge", "ice"],
    body: () => [
      { list: [
        "Boats only come up rivers with a seaport. Lakes stay empty.",
        "Each calls at the **one** port that will serve it soonest, queues for a berth, ties up, then leaves downriver.",
        `A ship kept waiting **${secs(PATIENCE)}** past a call's length gives up.`,
        "Bigger ports bring more boats, not longer queues. Ice closes the river until the thaw: see [[ice]].",
      ] },
      { table: { head: ["Class", "Channel over", "Draught", "Smallest port", "Berths used", "Call length", "Pays", "Calls at"], rows: SHIP_CLASSES.map((c, k) => [
        `**${c.name}**`, halfSteps(c.depth), halfSteps(c.draft), portName(portOfTier(c.tier)), String(c.span), times(c.dock), times(c.pay),
        and(FITTINGS.filter((f) => f.classes.includes(k)).map((f) => `[[fitting-${f.id}|${f.name}]]`)),
      ]) } },
      { list: [
        `A call takes the port's time × the class's, plus **${secs(ALONGSIDE)}** to come in and leave${TURNED_CLASS < SHIP_CLASSES.length ? `; ${and(SHIP_CLASSES.slice(TURNED_CLASS).map((c) => c.name.toLowerCase() + "s"))} add **${secs(2 * SWING_SECONDS)}** for the tug to turn them` : ""}.`,
        ...SHIP_CLASSES.filter((c) => c.basin).map((c) => `${c.name}s need **${c.basin}** of the 9 tiles round the berth clear to turn${c.tall ? ", and are too tall for bridges" : ""}.`),
        `Ships come in this order, round and round: ${MIX.map((k) => SHIP_CLASSES[k].name.toLowerCase()).join(", ")}.`,
      ] },
      { h: "Dredging" },
      { p: `Bigger ships need deep water all the way in and out. The [[tool-dredge|Dredge]] tool deepens open water with nothing over it by a **half step** a tile, down to **${DREDGE_DEEPEST}** half steps, for **${live(() => dredgeCost(1))}** a tile. A port's card says if the river is too shallow.` },
      { note: "Coasters and ships earn more a minute than boats: dredge to bring them.", tone: "tip" },
    ],
  }, [...SHIPS, DREDGING]),
  merged({
    id: "fittings", title: "Berth fittings", section: "harbour",
    summary: "What each berth is for, and the trade and ferries it brings.",
    aliases: ["fitting", "berth", "fit out"],
    see: ["seaports", "boats", "commute", "arrivals"],
    body: () => [
      { p: "Each berth has a **fitting**, changed at any time on the port's card. Fitted berths pay less than a trading quay but help the town." },
      { table: { head: ["Fitting", "Smallest port", "Ships", "Pays", "Does"], rows: FITTINGS.map((f) => [
        `**${f.name}**`, portName(portOfTier(f.tier)), and(f.classes.map((c) => SHIP_CLASSES[c].name)), f.pay ? pct(f.pay) : "Nothing", f.does,
      ]) } },
      { list: [
        `**${fit("trade").name}**: an unfitted port is all trading quays. Any ship, the full fee.`,
        `**${fit("gantry").name}**: only ships call, paying **${times(fit("gantry").pay)}** the fee, the best money on the river.`,
        `**${fit("ferry").name}**: links every road within **${FERRY_REACH}** tiles along the river and **${FERRY_BANK}** of the water to the port. A crossing counts as **${FERRY_TILES}** tiles of road, so the far bank needs no bridge: see [[commute]].`,
        `**${fit("slop").name}**: lets a [[sewers|sewer]] end at the port, taking **${round(LOADER_RATE)}** slop a second into a **${round(LOADER_HOLDS)}** tank per berth. Barges take up to **${round(BARGE_HOLDS)}** and charge **${pct(BARGE_COST)}** of the fee for a full hold.`,
        ...FITTINGS.filter((f) => f.needs).map((f) => `**${f.name}** needs ${f.needs === "datacentre" ? "the [[project-datacentre|Data Centre]]" : "[[sewers]] open"}.`),
      ] },
      { h: "Trade" },
      { p: `Each fitted berth fills a **meter**: **${pct(TRADE_A_CALL)}** a call (more for bigger ships). A full meter drains in **${secs(TRADE_LASTS)}** without trade; one busy berth fills it in a few minutes.` },
      { table: { head: ["Meter", "From", "At full", "Now"], rows: (Object.keys(KEEPS) as TradeKind[]).map((k) => [
        `**${KEEPS[k].meter}**`, and(FITTINGS.filter((f) => f.keeps === k).map((f) => f.name)), KEEPS[k].full,
        `${pct(safe(() => tradeLevel(k), 0))}: ${safe(() => KEEPS[k].now(), "")}`,
      ]) } },
      { note: "Meters reset to zero when you reload.", tone: "tip" },
    ],
  }, [...FITS, TRADE, FERRIES]),
  merged({
    id: "farms", title: "Farms", section: "harbour",
    summary: "Fields that pay at harvest and supply oat milk to cafés.",
    aliases: ["farm", "fields", "barn", "silo", "agriculture"],
    see: ["project-agritech", "seasons", "service-cafe", "desks"],
    body: () => {
      const open = safe(() => (projectReading() ? featureGateOpen("farms") : null), null);
      return [
        { p: `The [[project-agritech|Agritech Lab]] unlocks farms in [[tool-placeStructure|Build]]. A farm turns open ground within **${FARM_REACH}** tiles into fields; woods, water and buildings are left alone.` },
        { stats: [
          ["Next", `**${live(() => buildCost("farm"))}**`],
          ["Each", `**${times(FARM_STEP)}** the last`],
          ["Reach", `**${FARM_REACH}** tiles, +1 with ${notableName("drones")}`],
          ["Open", open === null ? "No map open" : open ? "**Yes**" : "Build the Agritech Lab"],
          ["On your map", `**${safe(() => landFarmsBuilt(), 0)}**`],
        ] },
        { list: [
          `Homes with **${FRESH_AT}** fields within **${FRESH_REACH}** tiles get fresh food: **+${MOOD.fresh}** mood.`,
          `A [[sewers|sewer]] to its compost heap (up to **${round(PROCESS_RATE)}** slop a second) gives up to **${times(1 + COMPOST_MOST)}** harvest and oat milk.`,
        ] },
        { h: "Crops" },
        { p: `Each field is harvested once a year in its crop's season. A year is **${secs(YEAR_SECONDS)}**; with [[seasons]] off, harvests still come every quarter.` },
        { table: { head: ["Season", "Crops", "Harvest"], rows: SEASON_NAMES.map((name, s) => [
          `**${name}**`, and(CROPS.filter((c) => seasonOf(c) === s).map((c) => c.charAt(0).toUpperCase() + c.slice(1))),
          `day ${Math.round(HARVEST_AT[s] * 4 * DAYS_PER_SEASON)} (${secs(HARVEST_AT[s] * YEAR_SECONDS)} in)`,
        ]) } },
        { h: "Harvest" },
        { p: "Each tended, dry field pays a couple of seconds of income. The bonuses multiply; a farm pays for itself in a year or two." },
        { stats: [
          ["Per field", `**${money(safe(() => harvestPay(1), 0))}**`],
          ["Compost", `up to **${times(1 + COMPOST_MOST)}**`],
          ["Agritech Lab", `**${times(AGRITECH_PAY)}**`],
          [notableName("drones"), `**${times(DRONE_HARVEST)}**, plus training data`],
        ] },
        { h: "Oat milk" },
        { list: [
          `Each harvested field puts a unit in the farm's **silo** (up to **${SILO_CAP}**).`,
          `Up to **${VANS_A_FARM}** vans a farm deliver to the nearest café or kombucha bar lowest on stock.`,
          `A café holds **${CAFE_HOLDS}** units and uses one every **${secs(UNIT_SECONDS)}**. Silos and cafés start empty when you reload.`,
          `While stocked it serves oat flat whites: desks within **${OAT_REACH}** tiles get **+${pct(OAT_BOOST)}**, against plain coffee's **+${pct(CAFE_BOOST)}** within ${CAFE_REACH}. See [[desks]].`,
        ] },
      ];
    },
  }, [CROPS_PAGE, HARVEST, OAT_MILK]),
];

/** A structure's name, by its id. */
function structureName(def: string): string {
  const p = SEAPORTS.find((x) => x.id === def);
  return p ? p.name : def;
}
