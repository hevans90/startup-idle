/**
 * THE WIKI'S PAGES: buildings — a page for every structure a player can put
 * down or meet on the map, from the registry itself, with its footprint, its
 * price as the game charges it now, its beds or desks, and what it does; one
 * page for each set of the same kind (a kind's homes, the seaport's tiers, the
 * offices), each filed under its category; and how every price is made.
 * @see world/structures/def, game/build-cost
 */
import Decimal from "break_infinity.js";

import { GENERATOR_TYPES, type GeneratorId } from "../../state/generators.store";
import { clearingPrice, UNDO_WINDOW_MS } from "../../state/world.store";
import {
  BED_SHARE, BORE_PER_PIPE, buildCost, callsAMinute, CALL_FLOOR, CALL_SECONDS, DREDGE_FLOOR, DREDGE_INCOME_SECONDS, dredgeCost,
  FARM_FLOOR, FARM_SECONDS, FARM_STEP, LAB_FLOOR, LAB_SECONDS, LAB_STEP, LEVEE_FLOOR, LEVEE_SECONDS, LOT_FLOOR, OFFICE_FOR,
  OFFICE_HIRES, PIPE_PER_ROAD, PORT_INCOME_SECONDS_PER_CALL, PORT_PER_CALL_A_MINUTE, portCallFee, PROCESSOR_PRICE, PROCESSOR_STEP,
  PUMP_FLOOR, PUMP_SECONDS, RACK_FLOOR, RACK_SECONDS, RACK_STEP, ROAD_FLOOR, ROAD_INCOME_SECONDS, roadCost, safeIncome, upgradeCost, WINTER_PRICE,
} from "../../game/build-cost";
import { bedsOf, CAMPUS_BEDS, hasLots, housedBy } from "../../game/housing";
import { labBonus, projectCost, projectDef, projectForStructure, projectReading, PROJECTS, type FeatureId, type ProjectDef } from "../../game/projects";
import { BOOTSTRAP_BUILD, HACKER_LABS } from "../../game/founders.catalog";
import { CARDS } from "../../game/culture";
import { FUSIONS } from "../../game/fusion";
import {
  AGENTS_A_RACK, HANGAR_SPEED, MAX_HANGARS, MAX_NODES, MAX_SPIRES, MONOLITH_WEIGHTS, RACK_RANGE, SPIRE_BOOST, UNPOWERED_SHARE, AGENT_BOOST,
} from "../../game/agents";
import { DRINKERS, PUMP_HEAD } from "../../game/cooling";
import { PROCESS_RATE, PROCESSORS, processorKind, COMPOST_MOST } from "../../game/processors";
import { LATTICE_AGENTS, LATTICE_SECONDS } from "../../world/ai/lattice";
import { LATTICE_AT } from "../../state/ai-singularity.store";
import { HUBS, LAB_REACH, LAB_SHARE } from "../../world/projects/labs";
import { FARM_REACH } from "../../world/vegetation/fields";
import { ALONGSIDE } from "../../world/boats/classes";
import { razeSeconds } from "../../world/lines/jobs";
import {
  allStructureDefs, DERELICT, isAiBuilding, LATTICE_RUIN, LEVEE, OFFICES, PROCESSOR_DEFS,
  RACK, PUMP, SEAPORTS, SERVICES, type StructureDef,
} from "../../world/structures/def";
import { BOILER, DEPOT, HEAT_REACH, PLOUGH_REACH } from "../../world/winter";
import { HOUSE_FLOORS } from "../../world/houses/kits";
import { DERELICT_REACH, MOOD, WONDER_REACH } from "../../world/agents/mood-rules";
import { DESKS, WORKPLACES, workplaceKind } from "../../world/agents/commute";
import { serviceDef, NEED_KIND } from "../../world/agents/needs";
import { UNLOCK_AT } from "../../world/agents/unlocks";
import { RANGE, tierOf, TIERS } from "../../world/agents/services";
import { CAFE_BOOST, CAFE_REACH } from "../../world/agents/desk-perks";
import { kindLink, kindName } from "./people";
import { NEED_NAME, TIER_NAME } from "./town";
import { merged, type Block, type Page } from "../model";
import { and, cap, money, pct, round, safe, secs, time, times } from "../fmt";

const KINDS = GENERATOR_TYPES.map((g) => g.id as GeneratorId);

/** What a structure is, for the wiki: which way to describe it. */
type Family = "lot" | "office" | "project" | "lab" | "processor" | "service" | "seaport" | "levee" | "farm" | "winter" | "derelict" | "rack" | "pump" | "ai" | "ruin" | "other";

function familyOf(def: StructureDef): Family {
  if (housedBy(def.id) && def.id.startsWith("kit:")) return "lot";
  if (OFFICES.some((d) => d.id === def.id)) return "office";
  if (PROCESSOR_DEFS.some((d) => d.id === def.id)) return "processor";
  if (projectForStructure(def.id)) return "project";
  if (def.id === "lab") return "lab";
  if (SERVICES.some((d) => d.id === def.id)) return "service";
  if (def.port) return "seaport";
  if (def.id === LEVEE.id) return "levee";
  if (def.id === "farm") return "farm";
  if (def.id === BOILER || def.id === DEPOT) return "winter";
  if (def.id === DERELICT.id) return "derelict";
  if (def.id === RACK.id) return "rack";
  if (def.id === PUMP.id) return "pump";
  if (isAiBuilding(def.id)) return "ai";
  if (def.id === LATTICE_RUIN.id) return "ruin";
  return "other";
}

/** THE CATEGORIES buildings are filed under, in order: what kind of thing each is to the player. */
export const CATEGORIES = ["Housing", "Workplaces", "Projects", "Services", "Infrastructure", "The AI", "Other"] as const;
type Category = (typeof CATEGORIES)[number];
const CATEGORY: Record<Family, Category> = {
  lot: "Housing", office: "Workplaces", lab: "Workplaces", project: "Projects", service: "Services",
  seaport: "Infrastructure", processor: "Infrastructure", farm: "Infrastructure", winter: "Infrastructure", levee: "Infrastructure", pump: "Infrastructure",
  rack: "The AI", ai: "The AI", ruin: "The AI", derelict: "Other", other: "Other",
};
const categoryOf = (def: StructureDef): Category => CATEGORY[familyOf(def)];

/** A def's display name. */
export function buildingName(def: StructureDef): string {
  const lot = /^kit:(intern|vibe_coder|10x_dev)\.(t0|t1|t2|landmark)$/.exec(def.id);
  if (lot) return `${cap(kindName(lot[1] as GeneratorId))} lot, ${TIER_NAME[lot[2] as keyof typeof TIER_NAME]}`;
  return cap(def.name);
}
export const buildingLink = (def: StructureDef) => `[[${buildingPageOf(def.id)}|${buildingName(def)}]]`;
const linkTo = (id: string) => {
  const d = allStructureDefs().find((x) => x.id === id);
  return d ? buildingLink(d) : id;
};

const size = (def: StructureDef) => `${def.footprint.w}×${def.footprint.h}`;
const priceNow = (id: string): Decimal | null => safe(() => buildCost(id), null);
const income = () => safe(() => safeIncome(), 0);
const granter = (f: FeatureId) => PROJECTS.find((p) => p.grants === f);
const projectLink = (p: ProjectDef | undefined) => (p ? `[[project-${p.id}|${p.name}]]` : "");
const opener = (who: GeneratorId) => PROJECTS.find((p) => p.unlocks === who);
const cardsWith = (...keys: string[]) =>
  and(CARDS.filter((c) => keys.some((k) => c.ranks.some((r) => k in r) || k in c.rule)).map((c) => `[[card-${c.id}|${c.name}]]`));

/** What a building costs, in a few words: now, or why it is not sold. */
function priceText(def: StructureDef): string {
  const f = familyOf(def);
  if (f === "project" || f === "processor") {
    const p = projectForStructure(def.id);
    if (f === "processor" && priceNow(def.id)) return money(priceNow(def.id)!);
    return p ? `${money(safe(() => projectCost(p, income()), p.floor))} in materials` : "—";
  }
  if (f === "service") return "the town's";
  if (f === "ai") return "free";
  if (f === "derelict") return `${money(safe(() => clearingPrice(), 0))} to clear`;
  if (f === "ruin" || f === "other") return "not sold";
  if (f === "pump") return "part of a main";
  const price = priceNow(def.id);
  if (price) return money(price);
  if (f === "lot") return hasLots(housedBy(def.id)!.id) ? "grown only" : "not sold";
  return "not sold";
}

/** What it does, by family. */
function doesBlocks(def: StructureDef): Block[] {
  const f = familyOf(def);
  const desks = DESKS[def.id];
  const out: Block[] = [];
  switch (f) {
    case "lot": {
      const h = housedBy(def.id)!, t = tierOf(def.id)!, k = TIERS.indexOf(t);
      const next = TIERS[k + 1], prev = k > 0 ? TIERS[k - 1] : null;
      out.push({ p: `Home to **${safe(() => bedsOf(def.id), h.slots)}** ${kindLink(h.id, true)}, ${HOUSE_FLOORS[def.id.slice(4)] ?? "?"} floors tall.${hasLots(h.id) ? "" : ` Lots for ${kindName(h.id, true)} are no longer sold: they live on the [[project-campus|Campus]].`}` });
      if (t === "t0" && hasLots(h.id)) out.push({ p: `The only tier for sale. Costs **${pct(BED_SHARE)}** of the next ${kindName(h.id)}'s hire price per bed, at least **${money(LOT_FLOOR)}**. See [[build-costs]].` });
      out.push({ list: [
        next ? `[[house-growth|Grows]] into ${linkTo(`kit:${h.id}.${next}`)}.` : "The top tier.",
        ...(prev ? [`Declines into ${linkTo(`kit:${h.id}.${prev}`)} if its mood falls well below what it grew on.`] : []),
        `Its people work at ${and(WORKPLACES[h.id].map(linkTo))}; its [[home-mood|mood]] feeds their [[morale]].`,
      ] });
      break;
    }
    case "office": {
      const who = workplaceKind(def.id)!, o = OFFICE_FOR[def.id];
      out.push({ p: `**${desks}** more desks for ${kindLink(who, true)}, and a shorter [[commute]] for nearby homes.${o ? ` Costs **${OFFICE_HIRES}** times the next ${kindName(who)}'s hire price, at least **${money(o.floor)}**.` : ""} A café or kombucha bar within **${CAFE_REACH}** tiles gives its desks **+${pct(CAFE_BOOST)}**.` });
      break;
    }
    case "project": {
      const p = projectForStructure(def.id)!;
      out.push({ p: `${p.pitch} Raised by your people as the [[project-${p.id}|${p.name}]] project, not bought: its page has the gate, price and build.` });
      const extra: string[] = [];
      // (Its desks are in the figures above.)
      const beds = housedBy(def.id);
      if (beds) extra.push(`Houses ${beds.slots === Infinity || CAMPUS_BEDS === Infinity ? "**every**" : `**${beds.slots}**`} ${kindLink(beds.id)} hired.`);
      if (p.bonus) extra.push(`A wonder: ${and(Object.entries(p.bonus).map(([k, v]) => `${k} ${times(v!)}`))}. Homes within **${WONDER_REACH}** tiles get **+${MOOD.wonder}** mood.`);
      if (HUBS.has(def.id)) extra.push(`[[building-lab|R&D labs]] within **${LAB_REACH}** tiles count double.`);
      if (def.id === "datacentre") extra.push(`[[racks|AI racks]] within **${RACK_RANGE}** tiles run at full power. Needs [[cooling]] water.`);
      if (extra.length) out.push({ list: extra });
      break;
    }
    case "lab": {
      const hubs = [...HUBS].map((id) => { const q = projectDef(id); return q ? `[[project-${id}|${q.name}]]` : id; });
      out.push({ list: [
        `Adds **+${pct(LAB_SHARE)}** to [[innovation]], or **+${pct(2 * LAB_SHARE)}** within **${LAB_REACH}** tiles of ${and(hubs).replace(/ and ([^,]*)$/, " or $1")}: **${Math.ceil(1 / (2 * LAB_SHARE))}** labs by a hub double it.`,
        `Each one makes the next **${times(LAB_STEP)}** dearer.`,
        `The [[founder-hacker|Hacker]]'s labs count **${times(HACKER_LABS)}**.`,
      ] });
      const r = safe(() => projectReading()?.labs ?? null, null);
      if (r) out.push({ h: "In your company now" }, { stats: [["Labs", `**${r.count}**`], ["Innovation", `**${times(safe(() => labBonus(), 1))}**`]] });
      break;
    }
    case "processor": {
      const k = processorKind(def.id)!, p = PROCESSOR_PRICE[def.id], g = granter(k);
      out.push({ p: `Takes up to **${PROCESS_RATE}** [[slop]] a second from [[sewers]] at its inlets: ${PROCESSORS[k].says}. Output scales with how busy it is. The first comes from the ${projectLink(g)} project; more are in Build's Slop row. See [[processors]].` });
      if (p) out.push({ p: `Costs **${p.seconds} s** of income, at least **${money(p.floor)}**, and **${times(PROCESSOR_STEP)}** dearer for each of its kind standing.` });
      break;
    }
    case "service": {
      const sv = serviceDef(def.id)!, who = NEED_KIND[sv.need];
      out.push({ p: `Opened by the [[services|town]], not you, once you employ ${UNLOCK_AT[sv.id]} ${kindName(who, true)}. Meets the need for ${NEED_NAME[sv.need].toLowerCase()} of ${kindLink(who)} homes within **${RANGE}** road tiles.` });
      break;
    }
    case "seaport": {
      const port = def.port!;
      const tier = Math.min(3, Math.max(1, port.berths));
      out.push({ stats: [
        ["Berths", `**${port.berths}** at once`],
        ["A call", `**${secs(port.dockSeconds)}** alongside, plus ${secs(ALONGSIDE)} to dock and leave`],
        ["Turnover", `about **${round(callsAMinute(port), 1)}** boats a minute`],
        ["Fee", `**${CALL_SECONDS[tier]} s** of income, at least **${money(CALL_FLOOR[tier])}**; now **${money(safe(() => portCallFee(def.id) ?? 0, 0))}**`],
      ] });
      out.push({ p: `Boats come down the river to call. Priced at **${PORT_INCOME_SECONDS_PER_CALL} s** of income per boat a minute it handles, at least **${money(PORT_PER_CALL_A_MINUTE)}** per boat a minute. See [[seaports]] and [[trade]].` });
      if (def.upgradesTo) {
        const to = allStructureDefs().find((d) => d.id === def.upgradesTo);
        if (to) out.push({ p: `Click it with Build to upgrade to ${buildingLink(to)}, on a longer quay, for the difference: **${money(safe(() => upgradeCost(def.id, to.id) ?? 0, 0))}** now.` });
      }
      break;
    }
    case "levee": {
      out.push({ p: `A tile of concrete wall, dragged along a bank to keep a [[event-river-flood|flood]] out. Homes behind it lose their **${round(MOOD.floodRisk)}** "floods here" mood. Costs **${LEVEE_SECONDS} s** of income a tile, at least **${money(LEVEE_FLOOR)}**. See [[flood-walls]].` });
      break;
    }
    case "farm": {
      out.push({ p: `A farmhouse, barn and silo. Open ground within **${FARM_REACH}** tiles is its fields, each crop cut in its own season, four times a year, for a [[harvest]] that pays and makes [[oat-milk|oat milk]] for cafés. Homes beside the fields get fresh food. Pipe a sewer to its yard and it takes slop as compost: up to **+${pct(COMPOST_MOST)}** on harvests and oat milk. Needs smooth ground. See [[farms]].` });
      out.push({ p: `Costs **${FARM_SECONDS} s** of income, at least **${money(FARM_FLOOR)}**, and **${times(FARM_STEP)}** dearer for each farm standing.` });
      break;
    }
    case "derelict": {
      out.push({ p: `Somebody's old building. Homes within **${DERELICT_REACH}** tiles get **${round(MOOD.derelict)}** mood. Clearing it with [[tool-demolish|Demolish]] costs **${money(safe(() => clearingPrice(), 0))}** now, rising with your income. Only maps made in the editor have them now.` });
      break;
    }
    case "rack": {
      out.push({ p: `Runs **${AGENTS_A_RACK}** AI [[agents]] (more with cards, modules and training): full power within **${RACK_RANGE}** tiles of the [[project-datacentre|Data Centre]], **${pct(UNPOWERED_SHARE)}** further away. Each agent at full power adds **+${pct(AGENT_BOOST)}** to income. Each costs **${times(RACK_STEP)}** the last. See [[racks]].` });
      break;
    }
    case "pump": {
      out.push({ p: `A pump house lifting water **${PUMP_HEAD / 2}** slabs up a main. No longer in Build: a [[pumps|pump]] now comes with a [[water-mains|main]]'s intake, though older maps may still have one. Listed at **${PUMP_SECONDS} s** of income, at least **${money(PUMP_FLOOR)}**.` });
      break;
    }
    case "ai": {
      const notes: Record<string, string> = {
        "ai-node": `A house the AI took: no people, and **${AGENTS_A_RACK}** [[agents]] at full power wherever it stands. AI mode builds **${MAX_NODES}** at most.`,
        "gpu-farm": `Runs **${2 * AGENTS_A_RACK}** [[agents]], twice a rack, at full power near the Data Centre.`,
        "compute-spire": `Each spire adds **+${pct(SPIRE_BOOST)}** to every agent's boost, up to **${MAX_SPIRES}** spires.`,
        "drone-hangar": `Each cuts **${pct(HANGAR_SPEED)}** off the AI's drone interval, up to **${MAX_HANGARS}**.`,
        monolith: `One per map, where the [[ascension]] looks: **+${pct(MONOLITH_WEIGHTS)}** to the Weights it banks.`,
        lattice: `The last thing it builds. At **${LATTICE_AT}%** the [[ai-meter|AI meter]] waits until the Lattice charges: **${secs(LATTICE_SECONDS)}** with it and the Data Centre cooled and **${LATTICE_AGENTS}** agents running. See [[lattice]].`,
      };
      out.push({ p: `${notes[def.id] ?? ""} Never for sale: the AI builds it free as it [[takeover|takes over the town]]. See [[ai-buildings]].` });
      if ((DRINKERS as readonly string[]).includes(def.id)) out.push({ p: "Needs water to keep cool: pipe a [[water-mains|main]] to its inlets. See [[cooling]]." });
      break;
    }
    case "winter": {
      out.push({ p: def.id === BOILER
        ? `In the cold it heats every home and workplace within **${HEAT_REACH}** tiles, for money a second while it burns. See [[heating|heating and gritting]].`
        : `Its lorries keep the roads clear of snow and ice within **${PLOUGH_REACH}** tiles. See [[heating|heating and gritting]].` });
      break;
    }
    case "ruin": {
      out.push({ p: "What's left of the last generation's [[lattice|Lattice]] after an [[ascension]]. It stands in a field off the map's middle, with no road, and does nothing." });
      break;
    }
    default:
      out.push({ p: def.id === "townhall"
        ? "Left over from before services opened themselves. It does nothing now: the town opens its own [[services]]."
        : "Part of the map; not for sale." });
  }
  return out;
}

/** What a building opens behind, in Build: its gate, in words. */
function gateText(def: StructureDef): string | null {
  const f = familyOf(def);
  const who = housedBy(def.id)?.id ?? workplaceKind(def.id);
  if (f === "lot" && who && !hasLots(who)) return null;
  if ((f === "lot" || f === "office") && who) {
    const p = opener(who);
    return p ? `For sale once the ${projectLink(p)} is built and you can hire ${kindName(who, true)}.` : `For sale from the start, in the ${kindName(who, true)}' row.`;
  }
  if (f === "lab") return `For sale in the 10x devs' row once the ${projectLink(opener("10x_dev"))} is built.`;
  if (f === "rack") return `For sale once the ${projectLink(PROJECTS.find((p) => p.id === "datacentre"))} stands.`;
  if (f === "seaport") return `For sale once the ${projectLink(granter("ports"))} is built.`;
  if (f === "processor") return `For sale once the ${projectLink(granter(processorKind(def.id)!))} is built.`;
  if (f === "farm") return `For sale once the ${projectLink(granter("farms"))} is built.`;
  if (f === "levee") return `For sale once the ${projectLink(granter("floodwalls"))} is built, on maps with a river.`;
  return null;
}

/** A page for one structure. */
function buildingPage(def: StructureDef): Page {
  const f = familyOf(def);
  const name = buildingName(def);
  const h = housedBy(def.id);
  const p = projectForStructure(def.id);
  const svc = f === "service" ? serviceDef(def.id) : undefined;
  const see = [
    "buildings",
    ...(f === "lot" ? ["housing", "house-growth", `kind-${h!.id}`] : []),
    ...(f === "office" ? ["desks", "commute", `kind-${workplaceKind(def.id)}`] : []),
    ...(p ? [`project-${p.id}`, "landmarks"] : []),
    ...(f === "service" && svc ? [`service-${svc.id}`, "services"] : []),
    ...(f === "seaport" ? ["seaports", "boats"] : []),
    ...(f === "processor" ? ["processors", "slop"] : []),
    ...(f === "ai" ? ["ai-buildings", "takeover"] : []),
    ...(f === "rack" ? ["racks", "agents"] : []),
    ...(f === "lab" ? ["innovation", "project-campus", "project-datacentre"] : []),
    ...(f === "farm" ? ["farms", "harvest"] : []),
    ...(f === "levee" ? ["flood-walls"] : []),
    ...(f === "pump" ? ["pumps", "water-mains"] : []),
    "build-costs",
  ];
  const summaryOf = (): string => {
    switch (f) {
      case "lot": return `${safe(() => bedsOf(def.id), h!.slots)} beds for ${kindName(h!.id, true)}, on a 1×1 lot.`;
      case "office": return `${DESKS[def.id] ?? 0} desks for ${kindName(workplaceKind(def.id)!, true)}.`;
      case "project": return `${p!.name}, built by your people as a project.`;
      case "processor": return "Turns sewer slop into something useful.";
      case "service": return `A ${svc?.id === "coworking" ? "co-working space" : svc?.name.toLowerCase()} the town opens itself.`;
      case "seaport": return `A quay with ${def.port!.berths} berth${def.port!.berths > 1 ? "s" : ""}: boats call, and pay.`;
      case "lab": return "Each lab adds innovation, twice as much near the Campus or Data Centre.";
      case "levee": return "A tile of flood wall, dragged along a bank.";
      case "farm": return "Fields, a harvest each season and oat milk.";
      case "winter": return def.id === BOILER ? `Heats what is within ${HEAT_REACH} tiles through the winter.` : `Keeps the roads clear of snow within ${PLOUGH_REACH} tiles.`;
      case "derelict": return "An old building that sours nearby homes and costs to clear.";
      case "rack": return "Where AI agents run, a few to a rack.";
      case "pump": return "An old pump house, from before mains had their own.";
      case "ai": return "One of the AI's own buildings. Never for sale.";
      case "ruin": return "The last generation's Lattice, ruined.";
      default: return "A building from an older version of the game.";
    }
  };
  return {
    id: `building-${def.id}`, title: name, section: "buildings", group: categoryOf(def),
    summary: summaryOf(),
    aliases: [def.name, def.id, ...(f === "lot" ? ["lot", "house", "home", `tier ${TIER_NAME[tierOf(def.id)!]}`] : []), ...(f === "office" ? ["office", "workplace"] : [])],
    hints: [`building-${def.id}`],
    see: [...new Set(see)],
    kind: h?.id === "vibe_coder" || workplaceKind(def.id) === "vibe_coder" ? "vibe" : h?.id === "10x_dev" || workplaceKind(def.id) === "10x_dev" ? "10x" : undefined,
    body: () => {
      const beds = h ? safe(() => bedsOf(def.id), h.slots) : null;
      const out: Block[] = [
        { stats: [
          ["Footprint", `**${size(def)}** tiles`],
          ["Price", `**${priceText(def)}**`],
          ...(beds !== null && h ? [["Beds", `**${Number.isFinite(beds) ? beds : "every one hired"}** for ${kindLink(h.id, true)}`] as const] : []),
          ...(DESKS[def.id] ? [["Desks", `**${DESKS[def.id]}** for ${kindLink(workplaceKind(def.id)!, true)}`] as const] : []),
          ["Demolition", `**${secs(razeSeconds(def.footprint.w * def.footprint.h))}**`],
        ] },
        { h: "What it does" },
        ...doesBlocks(def),
      ];
      const gate = gateText(def);
      if (gate) out.push({ note: gate });
      return out;
    },
  };
}

/** Every structure with a page: not a café standing on its own, kept only for old saves (a café is a shop now). */
const DEFS = allStructureDefs().filter((d) => !serviceDef(d.id)?.shop);
/** Lots by kind, then tier; anything else as registered. */
const lotOrder = (a: StructureDef, b: StructureDef) => {
  const ha = housedBy(a.id), hb = housedBy(b.id), ta = tierOf(a.id), tb = tierOf(b.id);
  if (!ha || !hb || !ta || !tb) return 0;
  return KINDS.indexOf(ha.id) - KINDS.indexOf(hb.id) || TIERS.indexOf(ta) - TIERS.indexOf(tb);
};

/* ── SETS OF THE SAME KIND, ONE PAGE EACH ─────────────────────────────────── */

type Group = { id: string; members: StructureDef[] };
/** A kind's homes, tier by tier; the seaport's tiers; the offices. */
const GROUPS: Group[] = [
  ...KINDS.map((k) => ({ id: `building-homes-${k}`, members: TIERS.map((t) => structureDefOf(`kit:${k}.${t}`)).filter((d): d is StructureDef => !!d) })),
  { id: "building-seaport", members: [...SEAPORTS] },
  { id: "building-offices", members: [...OFFICES] },
].filter((g) => g.members.length > 1);
function structureDefOf(id: string): StructureDef | undefined { return DEFS.find((d) => d.id === id); }
const GROUP_OF = new Map(GROUPS.flatMap((g) => g.members.map((d) => [d.id, g] as const)));

/** The page a structure is told on: its own, or its set's. */
export const buildingPageOf = (defId: string): string => GROUP_OF.get(defId)?.id ?? `building-${defId}`;
/** The structures a building page tells of, in order. */
export const buildingsOn = (page: string): string[] => GROUPS.find((g) => g.id === page)?.members.map((d) => d.id) ?? (page.startsWith("building-") ? [page.slice(9)] : []);
/** One of a set, named short beside the others: a home by its tier. */
export const shortName = (def: StructureDef): string => {
  const t = def.id.startsWith("kit:") ? tierOf(def.id) : null;
  return t ? (t === "landmark" ? "Tower" : `Tier ${TIER_NAME[t]}`) : buildingName(def);
};

/** What each of a set holds and costs, a row each; and what they share. */
function groupBody(g: Group): Block[] {
  const first = g.members[0], f = familyOf(first);
  const out: Block[] = [{ stats: [
    ["Footprint", and([...new Set(g.members.map((d) => `**${size(d)}**`))]) + " tiles"],
    ["Demolition", and([...new Set(g.members.map((d) => `**${secs(razeSeconds(d.footprint.w * d.footprint.h))}**`))])],
  ] }];
  if (f === "lot") {
    const h = housedBy(first.id)!;
    out.push({ table: { head: ["Tier", "Beds", "Floors", "Price"], rows: g.members.map((d) => [
      `**${shortName(d)}**`, `**${safe(() => bedsOf(d.id), h.slots)}**`, `${HOUSE_FLOORS[d.id.slice(4)] ?? "?"}`, priceText(d),
    ]) } });
    if (hasLots(h.id)) out.push({ p: `Only tier I is sold, at **${pct(BED_SHARE)}** of the next ${kindName(h.id)}'s hire price per bed, at least **${money(LOT_FLOOR)}**. See [[build-costs]].` });
    else out.push({ p: `No longer sold: ${kindName(h.id, true)} live on the [[project-campus|Campus]].` });
    out.push({ list: [
      "A full home with its needs met and mood high enough [[house-growth|grows]] a tier, and declines if its mood falls well below that.",
      `Its people work at ${and(WORKPLACES[h.id].map(linkTo))}; its [[home-mood|mood]] feeds their [[morale]].`,
    ] });
  } else if (f === "seaport") {
    out.push({ table: { head: ["Tier", "Size", "Berths", "A call", "Boats a minute", "Fee now", "Price now"], rows: g.members.map((d) => {
      const port = d.port!;
      return [`**${shortName(d)}**`, size(d), `**${port.berths}**`, secs(port.dockSeconds), round(callsAMinute(port), 1), money(safe(() => portCallFee(d.id) ?? 0, 0)), priceText(d)];
    }) } });
    out.push({ p: `Boats call and pay a fee each. Click a seaport with Build to upgrade it a tier, on a longer quay, for the difference. See [[seaports]] and [[trade]].` });
  } else if (f === "office") {
    out.push({ table: { head: ["Office", "For", "Desks", "Price now"], rows: g.members.map((d) => [
      `**${buildingName(d)}**`, kindLink(workplaceKind(d.id)!, true), `**${DESKS[d.id] ?? 0}**`, priceText(d),
    ]) } });
    out.push({ p: `More desks wherever you put them, and a shorter [[commute]] for nearby homes. Each costs **${OFFICE_HIRES}** times the next hire's price, with a floor. A café or kombucha bar within **${CAFE_REACH}** tiles gives its desks **+${pct(CAFE_BOOST)}**.` });
  }
  const gates = [...new Set(g.members.map(gateText).filter((x): x is string => !!x))];
  for (const gate of gates) out.push({ note: gate });
  return out;
}

function groupPage(g: Group): Page {
  const first = g.members[0], f = familyOf(first), h = f === "lot" ? housedBy(first.id)! : null;
  const title = h ? `${cap(kindName(h.id))} homes` : f === "seaport" ? "Seaport" : "Offices";
  const summary = h
    ? (hasLots(h.id) ? `Beds for ${kindName(h.id, true)}: bought at tier I, grown in place.` : `Homes for ${kindName(h.id, true)}, no longer sold.`)
    : f === "seaport" ? `A quay where boats call and pay, in ${g.members.length} tiers.` : "More desks, one office for each kind.";
  return {
    id: g.id, title, section: "buildings", group: categoryOf(first), summary,
    also: g.members.map((d) => `building-${d.id}`),
    aliases: [...g.members.map((d) => d.name), ...(h ? ["lot", "lots", "house", "home", "tier"] : []), ...(f === "office" ? ["office", "workplace"] : []), ...(f === "seaport" ? ["port", "quay", "harbour"] : [])],
    hints: g.members.map((d) => `building-${d.id}`),
    see: [...new Set(["buildings", ...(h ? ["housing", "house-growth", `kind-${h.id}`] : []), ...(f === "office" ? ["desks", "commute"] : []), ...(f === "seaport" ? ["seaports", "boats"] : []), "build-costs"])],
    kind: h?.id === "vibe_coder" ? "vibe" : h?.id === "10x_dev" ? "10x" : undefined,
    body: () => groupBody(g),
  };
}

/** The rows of the price formulas, with what each costs now. */
function formulaRows(): string[][] {
  const lotRows = KINDS.filter(hasLots).map((k) => [
    linkTo(`kit:${k}.t0`), `next ${kindName(k)}'s price × beds × **${BED_SHARE}**, at least **${money(LOT_FLOOR)}**`, money(priceNow(`kit:${k}.t0`) ?? 0),
  ]);
  const officeRows = OFFICES.map((d) => [buildingLink(d), `next hire's price × **${OFFICE_HIRES}**, at least **${money(OFFICE_FOR[d.id]?.floor ?? 0)}**`, money(priceNow(d.id) ?? 0)]);
  const incomeRow = (id: string, seconds: number, floor: number, step?: number, stepWhat?: string) =>
    [linkTo(id), `**${seconds} s** of income, at least **${money(floor)}**${step ? `, ×${round(step)} for each ${stepWhat ?? "standing"}` : ""}`, money(priceNow(id) ?? 0)];
  return [
    ...lotRows, ...officeRows,
    incomeRow("lab", LAB_SECONDS, LAB_FLOOR, LAB_STEP, "built"),
    incomeRow("rack", RACK_SECONDS, RACK_FLOOR, RACK_STEP),
    ...PROCESSOR_DEFS.map((d) => incomeRow(d.id, PROCESSOR_PRICE[d.id].seconds, PROCESSOR_PRICE[d.id].floor, PROCESSOR_STEP, "of its kind")),
    incomeRow("farm", FARM_SECONDS, FARM_FLOOR, FARM_STEP),
    ...[BOILER, DEPOT].map((id) => incomeRow(id, WINTER_PRICE[id].seconds, WINTER_PRICE[id].floor)),
    incomeRow("levee", LEVEE_SECONDS, LEVEE_FLOOR),
    incomeRow("pump", PUMP_SECONDS, PUMP_FLOOR),
    ...SEAPORTS.map((d) => [buildingLink(d), `**${PORT_INCOME_SECONDS_PER_CALL} s** of income × ${round(callsAMinute(d.port!), 1)} boats a minute, at least **${money(Math.round(PORT_PER_CALL_A_MINUTE * callsAMinute(d.port!)))}**`, money(priceNow(d.id) ?? 0)]),
  ];
}

/** The R&D labs' old page, folded into the lab's own. */
const LABS: Page = { id: "labs", title: "R&D labs", section: "buildings", summary: "", aliases: ["lab", "r&d", "research"], body: () => [] };

export const BUILDING_PAGES: Page[] = [
  {
    id: "buildings", title: "Buildings", section: "buildings",
    summary: "Everything on the map: what you buy, what you build, and what the town and AI put up.",
    aliases: ["building", "structures", "build", "construct"],
    hints: [],
    see: ["build-costs", "tool-placeStructure", "housing", "landmarks", "services"],
    body: () => {
      const out: Block[] = [
        { p: `Buy buildings with [[tool-placeStructure|Build]]; new rows open as you go. Your people raise [[landmarks]], the town opens its own [[services]], and the [[ai]] builds its own. Click a building with Build to upgrade it; [[tool-demolish|Demolish]] removes it. Undo within **${time(UNDO_WINDOW_MS)}** to get back what it has cost.` },
      ];
      for (const c of CATEGORIES) {
        const defs = DEFS.filter((d) => categoryOf(d) === c).sort(lotOrder);
        if (!defs.length) continue;
        out.push({ h: c });
        out.push({ table: { head: ["Building", "Size", "Price now", "Holds"], rows: defs.map((d) => {
          const h = housedBy(d.id);
          const holds = h ? `${Number.isFinite(h.slots) ? h.slots : "all"} beds` : DESKS[d.id] ? `${DESKS[d.id]} desks` : d.port ? `${d.port.berths} berth${d.port.berths === 1 ? "" : "s"}` : "";
          return [buildingLink(d), size(d), priceText(d), holds];
        }) } });
      }
      return out;
    },
  },
  {
    id: "build-costs", title: "Build costs", section: "buildings",
    summary: "How prices are set: a floor or a share of the economy, whichever is higher.",
    aliases: ["price", "prices", "cost", "costs", "road cost", "how much"],
    see: ["buildings", "money", "founders", "culture", "tool-paintRoad", "tool-pipe", "tool-dredge"],
    body: () => [
      { p: "Most prices are the higher of a **floor** and a share of the economy: of hire prices for homes and offices, of your **income a second** for everything else." },
      { stats: [["Your income", `**${money(income())}** a second`]] },
      { h: "Buildings" },
      { table: { head: ["Building", "Price", "Now"], rows: formulaRows() } },
      { p: "Landmarks are paid in materials, a load at a time: seconds of income with a floor, fixed when you pick the site (see [[building-sites]]). Upgrading a seaport costs the difference, so tier by tier costs the same as the top tier outright." },
      { h: "Ground work" },
      { table: { head: ["Work", "Price a tile", "Now"], rows: [
        ["[[tool-paintRoad|Road]]", `the higher of **${money(ROAD_FLOOR)}** and **${ROAD_INCOME_SECONDS} s** of income`, money(safe(() => roadCost(1), new Decimal(0)))],
        ["[[tool-pipe|Pipe]]", `**${PIPE_PER_ROAD}×** road`, money(safe(() => roadCost(1).times(PIPE_PER_ROAD), new Decimal(0)))],
        ["Widening a main", `**${BORE_PER_PIPE}×** pipe`, money(safe(() => roadCost(1).times(PIPE_PER_ROAD * BORE_PER_PIPE), new Decimal(0)))],
        ["[[tool-dredge|Dredging]]", `the higher of **${money(DREDGE_FLOOR)}** and **${DREDGE_INCOME_SECONDS} s** of income`, money(safe(() => dredgeCost(1), new Decimal(0)))],
        ["Clearing a [[building-derelict|derelict]]", "seconds of income, with a floor", money(safe(() => clearingPrice(), 0))],
      ] } },
      { h: "What changes prices" },
      { list: [
        `[[founder-bootstrapper|The Bootstrapper]] builds everything, landmarks included, for **${pct(BOOTSTRAP_BUILD)}** of the price.`,
        `Cards in the [[culture|culture deck]] change every build price: ${cardsWith("buildPrice")}.`,
        `Traits fused into your [[founders|founder]] change lots, offices or racks: ${(["aesthete", "zoner", "paranoid"] as const).map((t) => `${cap(t)}, "${FUSIONS[t].text}"`).join("; ")}.`,
        "What the [[ai]] builds for itself is free. With the Machine's Hard Takeoff, so is everything it builds for you ([[machine]]).",
        "Lots and offices follow hire prices, so [[upgrades]] that cut hire prices cut these too.",
      ] },
      { note: "Prices that follow the economy are cheapest early: buy what you'll need before a big jump in earnings.", tone: "tip" },
    ],
  },
  // Filed by category; a set of the same kind on one page, where its first would be.
  ...CATEGORIES.flatMap((c) => DEFS.filter((d) => categoryOf(d) === c).sort(lotOrder).flatMap((d) => {
    const g = GROUP_OF.get(d.id);
    if (g) return g.members[0] === d ? [groupPage(g)] : [];
    const p = buildingPage(d);
    return [d.id === "lab" ? merged(p, [LABS]) : p];
  })),
];
