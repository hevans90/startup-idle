/**
 * THE WIKI'S PAGES: buildings — a page for every structure a player can put
 * down or meet on the map, from the registry itself, with its footprint, the
 * rules for where it stands, its price as the game charges it now, its beds or
 * desks, and what it does; and how every price is made.
 * @see world/structures/def, game/build-cost
 */
import Decimal from "break_infinity.js";

import { GENERATOR_TYPES, type GeneratorId } from "../../state/generators.store";
import { clearingPrice, UNDO_WINDOW_MS } from "../../state/world.store";
import {
  BED_SHARE, BORE_PER_PIPE, buildCost, callsAMinute, CALL_FLOOR, CALL_SECONDS, DREDGE_FLOOR, DREDGE_INCOME_SECONDS, dredgeCost,
  FARM_FLOOR, FARM_SECONDS, FARM_STEP, LAB_FLOOR, LAB_SECONDS, LAB_STEP, LEVEE_FLOOR, LEVEE_SECONDS, LOT_FLOOR, OFFICE_FOR,
  OFFICE_HIRES, PIPE_PER_ROAD, PORT_INCOME_SECONDS_PER_CALL, PORT_PER_CALL_A_MINUTE, portCallFee, PROCESSOR_PRICE, PROCESSOR_STEP,
  PUMP_FLOOR, PUMP_SECONDS, RACK_FLOOR, RACK_SECONDS, RACK_STEP, ROAD_FLOOR, ROAD_INCOME_SECONDS, roadCost, safeIncome, upgradeCost,
} from "../../game/build-cost";
import { bedsOf, CAMPUS_BEDS, hasLots, housedBy } from "../../game/housing";
import { projectCost, projectForStructure, PROJECTS, type FeatureId, type ProjectDef } from "../../game/projects";
import { BOOTSTRAP_BUILD } from "../../game/founders.catalog";
import { CARDS } from "../../game/culture";
import { FUSIONS } from "../../game/fusion";
import {
  AGENTS_A_RACK, HANGAR_SPEED, MAX_HANGARS, MAX_NODES, MAX_SPIRES, MONOLITH_WEIGHTS, RACK_RANGE, SPIRE_BOOST, UNPOWERED_SHARE, AGENT_BOOST,
} from "../../game/agents";
import { DRINKERS, PUMP_HEAD } from "../../game/cooling";
import { PROCESS_RATE, PROCESSORS, processorKind, COMPOST_MOST } from "../../game/processors";
import { SLOP_FROM } from "../../game/slop";
import { LATTICE_AGENTS, LATTICE_SECONDS } from "../../world/ai/lattice";
import { LATTICE_AT } from "../../state/ai-singularity.store";
import { LAB_REACH, LAB_SHARE } from "../../world/projects/labs";
import { FARM_REACH } from "../../world/vegetation/fields";
import { ALONGSIDE } from "../../world/boats/classes";
import { YARD_DEFS, YARD_WIDTH } from "../../world/landmarks/yard";
import { STRAIGHTEN_MOST } from "../../world/structures/place";
import { razeSeconds } from "../../world/lines/jobs";
import {
  allStructureDefs, DERELICT, isAiBuilding, LATTICE_RUIN, LEVEE, OFFICES, placementOf, PROCESSOR_DEFS,
  RACK, PUMP, SEAPORTS, SERVICES, type StructureDef,
} from "../../world/structures/def";
import { HOUSE_FLOORS } from "../../world/houses/kits";
import { DERELICT_REACH, MOOD, WONDER_REACH } from "../../world/agents/mood-rules";
import { DESKS, WORKPLACES, workplaceKind } from "../../world/agents/commute";
import { serviceDef, NEED_KIND } from "../../world/agents/needs";
import { UNLOCK_AT } from "../../world/agents/unlocks";
import { RANGE, tierOf, TIERS } from "../../world/agents/services";
import { CAFE_BOOST, CAFE_REACH } from "../../world/agents/desk-perks";
import { kindLink, kindName } from "./people";
import { TIER_NAME } from "./town";
import type { Block, Page } from "../model";
import { and, cap, money, pct, round, safe, secs, time, times } from "../fmt";

const KINDS = GENERATOR_TYPES.map((g) => g.id as GeneratorId);

/** What a structure is, for the wiki: which way to describe it. */
type Family = "lot" | "office" | "project" | "lab" | "processor" | "service" | "seaport" | "levee" | "farm" | "derelict" | "rack" | "pump" | "ai" | "ruin" | "other";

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
  if (def.id === DERELICT.id) return "derelict";
  if (def.id === RACK.id) return "rack";
  if (def.id === PUMP.id) return "pump";
  if (isAiBuilding(def.id)) return "ai";
  if (def.id === LATTICE_RUIN.id) return "ruin";
  return "other";
}

const FAMILY_NAME: Record<Family, string> = {
  lot: "Housing", office: "Offices", project: "Landmarks", lab: "Labs", processor: "Slop processors", service: "Services",
  seaport: "Seaports", levee: "Defences", farm: "Land", derelict: "Derelict", rack: "AI racks", pump: "Water", ai: "The AI's own",
  ruin: "Ruins", other: "From before",
};

/** A def's display name. */
export function buildingName(def: StructureDef): string {
  const lot = /^kit:(intern|vibe_coder|10x_dev)\.(t0|t1|t2|landmark)$/.exec(def.id);
  if (lot) return `${cap(kindName(lot[1] as GeneratorId))} lot, ${TIER_NAME[lot[2] as keyof typeof TIER_NAME]}`;
  return cap(def.name);
}
export const buildingLink = (def: StructureDef) => `[[building-${def.id}|${buildingName(def)}]]`;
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

/** Where a building may stand, line by line. */
function placementLines(def: StructureDef): string[] {
  const p = placementOf(def);
  const out: string[] = [];
  if (p.riverside) {
    out.push(`On a river **bank**, facing the water. A slanted bank is straightened for it, up to **${STRAIGHTEN_MOST(def.footprint.w)}** tile${STRAIGHTEN_MOST(def.footprint.w) === 1 ? "" : "s"}.`);
  } else if (p.noFrontage) out.push("Needs **no road**.");
  else out.push("Must **touch a road** along one side; corners don't count.");
  out.push(`${p.allowOnPaved ? "Can stand on a road, but not" : "Not on a road,"} over a sewer, road works or another building.`);
  if (p.nearRiver !== undefined) out.push(`Within **${p.nearRiver}** tiles of a river.`);
  if (p.waterside) out.push("Beside **standing water**: a river, lake or pond.");
  if (p.dry) out.push("Never in standing water.");
  out.push(p.autoFlatten ? "The ground is **levelled** when you place it." : "Needs level ground.");
  if (YARD_DEFS.includes(def.id) && def.footprint.w >= YARD_WIDTH) out.push("Its **yard gate** must open onto a road, front or back, for its lorries.");
  if (def.ports?.some((q) => q.fluid === "slop" && q.dir === "out")) out.push(`Makes [[slop]]: once you employ **${SLOP_FROM}** vibe coders, it needs a live [[sewers|sewer]] manhole in reach of its outlet.`);
  if (def.ports?.some((q) => q.dir === "in")) out.push(`Has ${def.ports.some((q) => q.fluid === "slop") ? "slop" : "water"} inlets on its visible faces: pipe to them.`);
  return out;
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
        next ? `Grows into ${linkTo(`kit:${h.id}.${next}`)} when full, with its needs met and mood high enough: see [[house-growth]].` : "The top tier.",
        ...(prev ? [`Declines into ${linkTo(`kit:${h.id}.${prev}`)} if its mood falls well below what it grew on.`] : []),
        `Its people take the nearest free [[desks]] at ${and(WORKPLACES[h.id].map(linkTo))}; the walk is their [[commute]].`,
        "Its [[home-mood|mood]] feeds their [[morale]].",
      ] });
      break;
    }
    case "office": {
      const who = workplaceKind(def.id)!, o = OFFICE_FOR[def.id];
      out.push({ p: `**${desks}** more desks for ${kindLink(who, true)}, wherever you put it, and a shorter [[commute]] for nearby homes.` });
      if (o) out.push({ p: `Costs **${OFFICE_HIRES}** times the next ${kindName(who)}'s hire price, at least **${money(o.floor)}**.` });
      out.push({ p: `A café or kombucha bar within **${CAFE_REACH}** tiles gives its desks **+${pct(CAFE_BOOST)}**: see [[desks]].` });
      break;
    }
    case "project": {
      const p = projectForStructure(def.id)!;
      out.push({ p: `${p.pitch} Built by your own people as the [[project-${p.id}|${p.name}]] project, not bought. See [[building-sites]].` });
      out.push({ stats: [
        ["Work", `**${round(p.work)}** builder-seconds`],
        ["Materials", `**${money(safe(() => projectCost(p, income()), p.floor))}** now (**${p.incomeSeconds} s** of income, at least **${money(p.floor)}**), in **${p.deliveries}** deliver${p.deliveries === 1 ? "y" : "ies"}`],
        ["Built by", p.founderBuilds ? "the founder alone" : and(p.builders.map((b) => kindLink(b, true)))],
        ...(p.unlocks ? [["Opens", `hiring ${kindLink(p.unlocks, true)}`] as const] : []),
        ...(p.bonus ? [["Wonder", and(Object.entries(p.bonus).map(([k, v]) => `${k} ${times(v!)}`))] as const] : []),
      ] });
      const extra: string[] = [];
      if (desks) extra.push(`**${desks}** desks for ${kindLink(workplaceKind(def.id)!, true)}.`);
      const beds = housedBy(def.id);
      if (beds) extra.push(`Houses ${beds.slots === Infinity || CAMPUS_BEDS === Infinity ? "**every**" : `**${beds.slots}**`} ${kindLink(beds.id)} hired.`);
      if (p.bonus) extra.push(`Homes within **${WONDER_REACH}** tiles get **+${MOOD.wonder}** mood.`);
      if (["campus", "agency", "datacentre"].includes(def.id)) extra.push(`[[labs|R&D labs]] within **${LAB_REACH}** tiles count double.`);
      if (def.id === "datacentre") extra.push(`[[racks|AI racks]] within **${RACK_RANGE}** tiles run at full power. Needs [[cooling]] water.`);
      if (extra.length) out.push({ list: extra });
      break;
    }
    case "lab": {
      out.push({ p: `Adds **+${pct(LAB_SHARE)}** to every kind's [[innovation]], or **+${pct(2 * LAB_SHARE)}** within **${LAB_REACH}** tiles of the [[project-campus|Campus]], Talent Agency or [[project-datacentre|Data Centre]]. Each one makes the next **${times(LAB_STEP)}** dearer. See [[labs]].` });
      break;
    }
    case "processor": {
      const k = processorKind(def.id)!, p = PROCESSOR_PRICE[def.id], g = granter(k);
      out.push({ p: `Takes up to **${PROCESS_RATE}** [[slop]] a second from [[sewers]] at its inlets: ${PROCESSORS[k].says}. Output scales with how busy it is. The first comes from the ${projectLink(g)} project; later ones are in Build's Slop row. See [[processors]].` });
      if (p) out.push({ p: `Costs **${p.seconds} s** of income, at least **${money(p.floor)}**, and **${times(PROCESSOR_STEP)}** dearer for each of its kind standing.` });
      break;
    }
    case "service": {
      const sv = serviceDef(def.id)!, who = NEED_KIND[sv.need];
      out.push({ p: `Opened by the town, not you. Meets the need for ${sv.need} of ${kindLink(who)} homes within **${RANGE}** road tiles, once you employ ${UNLOCK_AT[sv.id]} ${kindName(who, true)}. See [[service-${sv.id}|${sv.name}]] and [[services]].` });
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
      out.push({ p: `Boats come down the river to call. Priced at **${PORT_INCOME_SECONDS_PER_CALL} s** of income per boat a minute it handles, at least **${money(PORT_PER_CALL_A_MINUTE)}** per boat a minute. Opened by the ${projectLink(granter("ports"))}. See [[seaports]], [[boats]] and [[trade]].` });
      if (def.upgradesTo) {
        const to = allStructureDefs().find((d) => d.id === def.upgradesTo);
        if (to) out.push({ p: `Click it with Build to upgrade to ${buildingLink(to)}, on a longer quay, for the difference: **${money(safe(() => upgradeCost(def.id, to.id) ?? 0, 0))}** now.` });
      }
      break;
    }
    case "levee": {
      out.push({ p: `A tile of concrete wall, dragged along a bank to keep a [[event-river-flood|flood]] out. Homes behind it lose their **${round(MOOD.floodRisk)}** "floods here" mood. Costs **${LEVEE_SECONDS} s** of income a tile, at least **${money(LEVEE_FLOOR)}**. Opened by the ${projectLink(granter("floodwalls"))}, on maps with a river. See [[flood-walls]].` });
      break;
    }
    case "farm": {
      out.push({ p: `A farmhouse, barn and silo. Open ground within **${FARM_REACH}** tiles is its fields, cut each summer for a [[harvest]] that pays and makes [[oat-milk|oat milk]] for cafés. Homes beside the fields get fresh food. Pipe a sewer to its yard and it takes slop as compost: up to **+${pct(COMPOST_MOST)}** on harvests and oat milk. Opened by the ${projectLink(granter("farms"))}, on maps with smooth ground. See [[farms]] and [[crops]].` });
      out.push({ p: `Costs **${FARM_SECONDS} s** of income, at least **${money(FARM_FLOOR)}**, and **${times(FARM_STEP)}** dearer for each farm standing.` });
      break;
    }
    case "derelict": {
      out.push({ p: `Somebody's old building. Homes within **${DERELICT_REACH}** tiles get **${round(MOOD.derelict)}** mood. Clearing it with [[tool-demolish|Demolish]] costs **${money(safe(() => clearingPrice(), 0))}** now, rising with your income. Only maps made in the editor have them now.` });
      break;
    }
    case "rack": {
      out.push({ p: `Runs **${AGENTS_A_RACK}** AI [[agents]] (more with cards, modules and training): full power within **${RACK_RANGE}** tiles of the [[project-datacentre|Data Centre]], **${pct(UNPOWERED_SHARE)}** further away. Each agent at full power adds **+${pct(AGENT_BOOST)}** to income. Costs **${RACK_SECONDS} s** of income, at least **${money(RACK_FLOOR)}**, and **${times(RACK_STEP)}** dearer for each standing. See [[racks]].` });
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
    ...(f === "lab" ? ["labs"] : []),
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
      case "service": return `A ${svc?.name.toLowerCase()} the town opens itself.`;
      case "seaport": return `A quay with ${def.port!.berths} berth${def.port!.berths > 1 ? "s" : ""}: boats call, and pay.`;
      case "lab": return "Innovation, doubled near the Campus.";
      case "levee": return "A tile of flood wall, dragged along a bank.";
      case "farm": return "Fields, a summer harvest and oat milk.";
      case "derelict": return "An old building that sours nearby homes and costs to clear.";
      case "rack": return "Where AI agents run, a few to a rack.";
      case "pump": return "An old pump house, from before mains had their own.";
      case "ai": return "One of the AI's own buildings. Never for sale.";
      case "ruin": return "The last generation's Lattice, ruined.";
      default: return "A building from an older version of the game.";
    }
  };
  return {
    // A landmark's building is told from the landmark itself, in search and the contents.
    id: `building-${def.id}`, title: p ? `${name} (building)` : name, section: "buildings",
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
          ["Type", FAMILY_NAME[f]],
          ["Demolition", `**${secs(razeSeconds(def.footprint.w * def.footprint.h))}**`],
        ] },
        { h: "What it does" },
        ...doesBlocks(def),
      ];
      const gate = gateText(def);
      if (f !== "service" && f !== "ai" && f !== "ruin" && f !== "derelict" && f !== "other") {
        out.push({ h: "Where it can go" }, { list: placementLines(def) });
      }
      if (gate) out.push({ note: gate });
      return out;
    },
  };
}

/** Every structure with a page. */
const DEFS = allStructureDefs();
/** Lots by kind, then tier; anything else as registered. */
const lotOrder = (a: StructureDef, b: StructureDef) => {
  const ha = housedBy(a.id), hb = housedBy(b.id), ta = tierOf(a.id), tb = tierOf(b.id);
  if (!ha || !hb || !ta || !tb) return 0;
  return KINDS.indexOf(ha.id) - KINDS.indexOf(hb.id) || TIERS.indexOf(ta) - TIERS.indexOf(tb);
};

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
    incomeRow("levee", LEVEE_SECONDS, LEVEE_FLOOR),
    incomeRow("pump", PUMP_SECONDS, PUMP_FLOOR),
    ...SEAPORTS.map((d) => [buildingLink(d), `**${PORT_INCOME_SECONDS_PER_CALL} s** of income × ${round(callsAMinute(d.port!), 1)} boats a minute, at least **${money(Math.round(PORT_PER_CALL_A_MINUTE * callsAMinute(d.port!)))}**`, money(priceNow(d.id) ?? 0)]),
  ];
}

export const BUILDING_PAGES: Page[] = [
  {
    id: "buildings", title: "Buildings", section: "buildings",
    summary: "Everything on the map: what you buy, what you build, and what the town and AI put up.",
    aliases: ["building", "structures", "build", "construct"],
    hints: [],
    see: ["build-costs", "tool-placeStructure", "housing", "landmarks", "services"],
    body: () => {
      const fams: Family[] = ["lot", "office", "lab", "rack", "seaport", "processor", "farm", "levee", "project", "service", "ai", "derelict", "ruin", "pump", "other"];
      const out: Block[] = [
        { p: "Buy buildings with [[tool-placeStructure|Build]] (**B**); new rows open as you go. Your people raise landmarks as [[landmarks|projects]], the town opens its own [[services]], and the [[ai]] builds its own. Click a building with Build to upgrade it; [[tool-demolish|Demolish]] removes it." },
        { p: `Placed something by mistake? Undo within **${time(UNDO_WINDOW_MS)}** for a full refund.` },
      ];
      for (const fam of fams) {
        const defs = DEFS.filter((d) => familyOf(d) === fam).sort(lotOrder);
        if (!defs.length) continue;
        out.push({ h: FAMILY_NAME[fam] });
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
      { p: "Prices follow the economy, so they are never a wall early on or trivial later. Most are the higher of a **floor** and a share of the economy: of hire prices for homes and offices, and of your **income a second** for everything else." },
      { stats: [["Your income", `**${money(income())}** a second`]] },
      { h: "Buildings" },
      { table: { head: ["Building", "Price", "Now"], rows: formulaRows() } },
      { p: "Landmarks are paid in materials, a delivery at a time: seconds of income with a floor, fixed when you choose the site. See [[building-sites]]. Upgrading a seaport costs the difference, so building up a tier at a time costs the same as the top tier outright." },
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
      { note: "Prices that follow income are cheapest early: buy the lots and offices you'll need before a big jump in earnings.", tone: "tip" },
    ],
  },
  ...DEFS.map(buildingPage),
];
