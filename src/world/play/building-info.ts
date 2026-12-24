/**
 * World v2 — what a building on the company's map would tell you about itself:
 * the words on its label, shown when the pointer is on it. @see BuildingLabels
 *
 * Kept apart from the drawing, and from the stores, so what it says can be
 * tested from plain numbers: everything it needs from the live game comes in
 * through `InfoContext`.
 */
import { BOILER, COLD_WORK, DEPOT, HEAT_REACH, PLOUGH_REACH } from "../winter";
import { processorBusy, slopTankOf } from "../slop/tanks";
import { CONTENTFARM_VALUATION, DATAPLANT_SPEED, REFINERY_INNOVATION, processorKind } from "../../game/processors";
import { tankFor } from "../projects/cooling";
import { PUMP_HEAD } from "../../game/cooling";
import { HANGAR_SPEED, MAX_HANGARS, MAX_SPIRES, MONOLITH_WEIGHTS, RACK_RANGE, SPIRE_BOOST, agentsARack } from "../../game/agents";
import { FARM_TRAINING, MAX_FARMS } from "../../game/training";
import { useSessionStore } from "../../state/session.store";
import { useFounderStore } from "../../state/founder.store";
import { LATTICE_MODEL } from "../../state/ai-singularity.store";
import { LATTICE_AGENTS } from "../ai/lattice";
import { housedBy, isLot, residentsIn } from "../../game/housing";
import { projectForStructure, type ProjectDef } from "../../game/projects";
import type { GeneratorId } from "../../state/generators.store";
import type { Structure } from "../grid";
import { structureDef, type StructureDef } from "../structures/def";
import { workplaceKind, type Commute } from "../agents/commute";
import { NEAR_CONFERENCE_PAYS } from "../events/convoy";
import { moodWord, type MoodParts } from "../agents/mood";
import { growthShort, needsShort, serviceOf, type NeedId } from "../agents/services";
import { shopName } from "../agents/shop-names";
import { NEED_KIND, serviceDef } from "../agents/needs";
import { NEED_WHY } from "../agents/mood-rules";
import { LAB_SHARE } from "../projects/labs";
import { KIND_COLOUR } from "../../game/kind-colours";
import { change, describe } from "../../game/wording";
import { MIN_DEMAND, type Asked } from "../agents/town-services";
import { formatDuration } from "../../utils/time-utils";
import { groundTruth } from "../../game/ground-truth";
import { notable } from "../../game/machine";
import type { FarmInfo } from "../farms/ledger";
import { cafeStock, dairy } from "../farms/oat-milk";
import { aiLight } from "../../game/ai-colour-now";

/** A café's oat milk, as months left: a unit is a season. */
const oatLine = (units: number): InfoLine => {
  const months = Math.max(1, Math.round(units * 3));
  return { text: `Oat milk · ${months} month${months === 1 ? "" : "s"} left`, tone: "good" };
};

/** What the live game says, for the labels. */
export type InfoContext = {
  /** Money a second one employee of each kind makes, at their desk. */
  perHead: Partial<Record<GeneratorId, number>>;
  /** People on their way to each building, by its id. */
  arriving: ReadonlyMap<number, number>;
  /** Boats alongside each seaport, and waiting off it, by its id. */
  alongside: ReadonlyMap<number, number>;
  /** Seaports with less of their quay on the water than their tier has berths, and how many it has. @see berthsAlong */
  shortBerths?: ReadonlyMap<number, number>;
  queued: ReadonlyMap<number, number>;
  /** How many live in each house, by its id. */
  residents: ReadonlyMap<number, number>;
  /** How happy each house is, and why, by its id. */
  moods: ReadonlyMap<number, MoodParts>;
  /** What need is met at each house, by its id. */
  coverage: ReadonlyMap<number, ReadonlySet<NeedId>>;
  /** Whether the town has unlocked a service for a need. Missing: all of them. @see stepLadder */
  needOpen?: (n: NeedId) => boolean;
  /** Each house's commute, by its id. Missing: nobody worked it out (no roads yet). */
  commutes: ReadonlyMap<number, Commute>;
  /** Each workplace's desks: taken, and how many. @see seat */
  desks?: ReadonlyMap<number, { used: number; of: number }>;
  /** What each seaport has earned in the last minute, by its id. */
  earning: ReadonlyMap<number, number>;
  /** Project sites stalled for want of money, by id. */
  stalled: ReadonlySet<number>;
  /** Money as the game writes it. */
  money: (n: number) => string;
  /** R&D labs near the Campus, the Agency or the Data Centre, by id, and which it is by name. @see hubNear */
  labsNear?: ReadonlyMap<number, string>;
  /** What each workplace's desks get from where it is, by its id: a line each. @see deskPerks */
  perks?: ReadonlyMap<number, readonly string[]>;
  /** AI racks within the Data Centre's reach. @see world/projects/racks */
  racksPowered?: ReadonlySet<number>;
  /** Seconds until a flood-damaged building is repaired; null when it is not damaged. @see damage */
  repairedIn?: (id: number) => number | null;
  /** How many buildings the crew sees to before it. @see damage */
  queueAhead?: (id: number) => number;
  /** What a house's neighbourhood wants of the town, and what there was no room for. @see TownServices.asked */
  asked?: (id: number) => Asked | undefined;
  /** What a damaged building is called, by what damaged it. @see damagedAs */
  damagedAs?: (id: number) => string | null;
  /** What regular routes add to every port call, as a share: 0.4 is +40%. @see ROUTE_BONUS */
  routeBonus?: number;
  /** Seaports near a standing Conference Centre, by id. @see convoyPays */
  nearConference?: ReadonlySet<number>;
  /** A flood wall's run, and the homes and ports it keeps out of the flood line. @see wallRunInfo */
  wall?: (s: Structure) => { run: readonly number[]; safe: readonly number[] };
  /** A farm's fields, its next harvest and its last. @see farmInfo */
  farm?: (s: Structure) => FarmInfo;
  /** Whether a building is freezing with no heat. @see world/winter isCold */
  cold?: (s: Structure) => boolean;
  /** Whether it freezes, how much snow lies, and whether the boilers are lit. @see world/winter */
  winter?: { cold: boolean; snow: number; lit: boolean };
};

export type InfoLine = { text: string; tone?: "good" | "warn" | "dim" };

export type BuildingInfo = {
  title: string;
  /** The district's or the building's colour, for the label's edge. */
  accent: number;
  lines: InfoLine[];
  /** THE AI'S OWN: what leaks through its redaction, a reading at a time. @see AiLabel */
  leaks?: readonly string[];
};

const KIND_NAME: Record<GeneratorId, [string, string]> = {
  intern: ["Intern", "interns"],
  vibe_coder: ["Vibe coder", "vibe coders"],
  "10x_dev": ["10x dev", "10x devs"],
};
export { KIND_COLOUR };
const TAB_NAME = { employees: "Employees", innovation: "Innovation", valuation: "Valuation", ai: "the AI" } as const;

/** A workplace's desks, as a label line: taken of how many, amber once full. */
function deskLine(id: number, ctx: InfoContext): InfoLine | null {
  const d = ctx.desks?.get(id);
  if (!d) return null;
  return { text: `${d.used}/${d.of} desks`, tone: d.used >= d.of ? "warn" : undefined };
}

/** What a workplace's desks get from where it is, a label line each: "Led by Ada · +25%". @see deskPerks */
const perkLines = (id: number, ctx: InfoContext): InfoLine[] =>
  (ctx.perks?.get(id) ?? []).map((text) => ({ text, tone: "good" as const }));

/** What a project opens, in a few words: "Opens hiring vibe coders". */
export function opensText(p: ProjectDef): string {
  if (p.unlocks) return `Opens hiring ${KIND_NAME[p.unlocks][1]}`;
  if (p.grants === "managers") return "Opens managers";
  if (p.grants === "ports") return "Opens seaports";
  if (p.bonus) {
    const b = p.bonus;
    return describe({ money: b.money, innovation: b.innovation, valuation: b.valuation });
  }
  if (p.grants === "mandates") return "Opens board mandates";
  if (p.grants === "leaders") return "Opens team leaders";
  if (p.grants === "refinery") return "Opens slop refineries";
  if (p.grants === "dataplant") return "Opens data plants";
  if (p.grants === "contentfarm") return "Opens content farms";
  if (p.grants === "farms") return "Opens farms";
  if (p.grants === "floodwalls") return "Opens flood walls";
  return "";
}

/** A housing building's name: `intern.t1` is "Intern house II", or "Intern lot II" while empty. */
export function housingName(defId: string, empty = false): string | null {
  const h = housedBy(defId);
  if (!h || !isLot(defId)) return null;
  const tier = /\.(t0|t1|t2|landmark)$/.exec(defId)?.[1];
  const roman = tier === "landmark" ? " tower" : tier === "t0" ? "" : tier === "t1" ? " II" : " III";
  return `${KIND_NAME[h.id][0]} ${empty ? "lot" : "house"}${roman}`;
}

/** What is for sale, as the build picker names it. */
export function saleName(def: StructureDef): string {
  return housingName(def.id, true) ?? def.name.replace(/^seaport/, "Seaport");
}

/** A damaged building's line: idle until the repair crew has been. */
function damageLine(s: Structure, ctx: InfoContext): InfoLine | null {
  const t = ctx.repairedIn?.(s.id);
  if (t == null) return null;
  // (ITS PLACE IN THE CREW'S QUEUE, when others are before it: why it is so long. @see queueAhead)
  const ahead = ctx.queueAhead?.(s.id) ?? 0;
  return { text: `${ctx.damagedAs?.(s.id) ?? "Damaged"}${ahead > 0 ? ` · ${ahead} before it` : ""} · repaired in ${formatDuration(Math.ceil(t) * 1000)}`, tone: "warn" };
}

/** Of what a house's desirability is made of, the most said on its label. */
const PARTS_TOLD = 4;

/** WHAT THE TOWN IS WAITING FOR to open what a house lacks: enough wanting it, or somewhere to put it. @see stepTown */
function townLine(s: Structure, lacks: readonly NeedId[], ctx: InfoContext): InfoLine | null {
  const asked = ctx.asked?.(s.id);
  if (!asked) return null;
  if (asked.full && lacks.includes(asked.full)) return { text: `No free lot near for ${NEED_WHY[asked.full]}`, tone: "warn" };
  const most = Math.max(0, ...lacks.map((n) => asked.want.get(n) ?? 0));
  if (!most) return null;
  return { text: most < MIN_DEMAND ? `Town opens one at ${MIN_DEMAND} wanting · ${most} now` : "Town opens one soon", tone: "dim" };
}

/** What a building's label says, or null for one with nothing to say. */
export function infoFor(s: Structure, ctx: InfoContext): BuildingInfo | null {
  const def = structureDef(s.def);
  if (!def) return null;
  // A FLOOD WALL: its run, and what the run keeps out of the flood line. @see wallRunInfo
  if (s.def === "levee") {
    const w = ctx.wall?.(s);
    if (!w) return null;
    const n = w.safe.length;
    return {
      title: def.name, accent: 0x8a8475,
      lines: [
        { text: `Run of ${w.run.length}`, tone: "dim" },
        n ? { text: `Keeps ${n} building${n === 1 ? "" : "s"} dry`, tone: "good" } : { text: "Nothing behind it at risk", tone: "dim" },
      ],
    };
  }

  // A FARM: its fields, when they are cut next, and what the last cut paid. @see farmInfo
  if (s.def === "farm" && !s.build) {
    const f = ctx.farm?.(s);
    if (!f) return null;
    const lines: InfoLine[] = [
      { text: `${f.fields} field${f.fields === 1 ? "" : "s"}` },
      { text: `Next harvest: ${f.next.season}${f.next.in !== null ? ` · ${formatDuration(f.next.in * 1000)}` : ""}`, tone: "dim" },
    ];
    if (f.last !== null) lines.push({ text: `Last harvest ${ctx.money(f.last)}`, tone: "good" });
    // ITS OAT MILK: in the silo, the cafés kept stocked, the vans out. @see dairyOf
    const d = f.dairy;
    lines.push({ text: `Oat milk · ${d.silo} in the silo${d.vans ? ` · ${d.vans} van${d.vans === 1 ? "" : "s"} out` : ""}` });
    // (Drone Farming: tended by drone, and the ground truth banked. @see groundTruth)
    if (notable("drones")) lines.push({ text: `Tended by drone · ground truth ${Math.floor(groundTruth())}`, tone: "good" });
    if (f.compost >= 0.02) lines.push({ text: `Compost · ${Math.round(f.compost * 100)}%`, tone: "good" });
    if (d.stocked) lines.push({ text: `${d.stocked} café${d.stocked === 1 ? "" : "s"} stocked${d.low ? ` · ${d.low} low` : ""}`, tone: "dim" });
    return { title: def.name, accent: 0x7fb24a, lines };
  }

  // HOUSING: who lives there, who is coming, and what they earn.
  const h = housedBy(s.def);
  if (h && isLot(s.def)) {
    const here = residentsIn(s);
    const coming = ctx.arriving.get(s.id) ?? 0;
    const [, plural] = KIND_NAME[h.id];
    const rate = ctx.perHead[h.id];
    const commute = ctx.commutes.get(s.id);
    const eff = commute?.eff ?? 1;
    const lines: InfoLine[] = [{ text: `${here}/${h.slots} ${plural} living here` }];
    // A SHOP the town opened downstairs. @see stepTown
    const shop = s.shop ? serviceDef(s.shop) : undefined;
    if (shop) lines.push({ text: `${shopName(shop.id, s.id)} · ${shop.name.toLowerCase()} downstairs`, tone: "good" });
    if (shop && cafeStock(dairy, s.id) > 0) lines.push(oatLine(cafeStock(dairy, s.id)));
    const broken = damageLine(s, ctx);
    if (broken) lines.push(broken);
    else if (here > 0 && rate !== undefined) lines.push({ text: `Earns ${ctx.money(here * rate * eff)}/s`, tone: "good" });
    // GROWING: how much more desirable it must get, or that it is growing.
    // @see GROW_AT
    // Or which of its needs it lacks first. @see NEEDS_FOR
    const short = growthShort(s, ctx.moods.get(s.id));
    const lacks = needsShort(s, ctx.coverage as Map<number, Set<NeedId>>, ctx.needOpen);
    if (short !== null && here > 0) {
      if (lacks?.length) {
        lines.push({ text: `Grows with ${lacks.map((n) => NEED_WHY[n]).join(" or ")} near`, tone: "dim" });
        const town = townLine(s, lacks, ctx);
        if (town) lines.push(town);
      }
      else if (lacks) lines.push({ text: "Grows once the town unlocks more", tone: "dim" });
      else if (short > 0) lines.push({ text: `Grows at +${short} more desirability`, tone: "dim" });
      else if (here >= h.slots) lines.push({ text: "Growing", tone: "good" });
      else lines.push({ text: "Grows when full", tone: "dim" });
    }
    // ITS DESIRABILITY, by the name the lot had when it was sited, and what it is made of: the most telling first.
    // @see DesireReadout, world/agents/mood
    const mood = ctx.moods.get(s.id);
    if (mood && here > 0) {
      const tone = mood.total >= 0 ? "good" as const : "warn" as const;
      lines.push({ text: `Desirability ${change("desirability", mood.total)} · ${moodWord(mood.total).toLowerCase()}`, tone });
      const parts = [...mood.parts].filter((p) => p.points).sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
      const told = parts.slice(0, PARTS_TOLD).map((p) => `${p.why} ${change("desirability", p.points)}`);
      if (told.length) lines.push({ text: `${told.join(" · ")}${parts.length > PARTS_TOLD ? ` · ${parts.length - PARTS_TOLD} more` : ""}`, tone: "dim" });
    }
    if (commute && here > 0) {
      lines.push(commute.tiles === null
        ? { text: "No road to work", tone: "warn" }
        : { text: `${commute.tiles}-tile commute${eff < 1 ? ` · ${Math.round(eff * 100)}%` : ""}`, tone: eff < 0.75 ? "warn" : "dim" });
      if (commute.deskless > 0) lines.push({ text: `${commute.deskless} without a desk`, tone: "warn" });
    }
    if (coming > 0) lines.push({ text: `${coming} on the way`, tone: "good" });
    else if (here < h.slots) lines.push({ text: `${h.slots - here} bed${h.slots - here === 1 ? "" : "s"} free`, tone: "dim" });
    return {
      title: housingName(s.def, here === 0)!,
      accent: KIND_COLOUR[h.id],
      lines,
    };
  }

  // A PROJECT: how far it has got, or what it is for.
  const p = projectForStructure(s.def);
  if (p) {
    if (s.build) {
      const pct = Math.floor((s.build.done / s.build.need) * 100);
      // The card has the rest: here, how far, and what is wrong.
      const lines: InfoLine[] = [{ text: `${pct}% built` }];
      if (s.build.priority === 0) lines.push({ text: "Paused", tone: "warn" });
      else if (ctx.stalled.has(s.id)) lines.push({ text: "Stalled", tone: "warn" });
      return {
        title: p.name, accent: 0xd4a01e, lines,
      };
    }
    const lines: InfoLine[] = [];
    // THE CAMPUS is where the 10x devs live, as well as work. @see CAMPUS_BEDS
    if (h) {
      const here = residentsIn(s), coming = ctx.arriving.get(s.id) ?? 0;
      lines.push({ text: `${here} ${KIND_NAME[h.id][here === 1 ? 0 : 1]} living here${coming > 0 ? ` · ${coming} on the way` : ""}` });
    }
    const desks = workplaceKind(s.def) ? deskLine(s.id, ctx) : null;
    if (desks) lines.push(desks);
    if (desks && ctx.cold?.(s)) lines.push({ text: `No heating: ${Math.round(COLD_WORK * 100)}% off work`, tone: "warn" });
    const slop = slopLine(s.id);
    if (slop) lines.push(slop);
    const proc = processorLine(s);
    if (proc) lines.push(proc);
    lines.push(...perkLines(s.id, ctx));
    if (p.bonus) lines.push({ text: opensText(p), tone: "good" });
    if (p.opens) lines.push({ text: `Click for ${TAB_NAME[p.opens]}`, tone: "dim" });
    if (p.id === "datacentre") {
      const c = coolingLine(s.id);
      if (c) lines.push(c);
    }
    return { title: p.name, accent: 0x8fb3d9, lines };
  }

  // AN R&D LAB: what it adds to innovation. @see world/projects/labs
  if (s.def === "lab") {
    const hub = ctx.labsNear?.get(s.id), near = hub !== undefined;
    const pct = Math.round((near ? 2 : 1) * LAB_SHARE * 100);
    return {
      title: def.name, accent: 0x8a7fd6,
      lines: [{ text: `Innovation +${pct}%${near ? `, beside the ${hub}` : ""}`, tone: "good" }],
    };
  }

  // THE AI'S OWN: what each does, how well it is cooled, and what leaks through. @see AI_BUILDINGS
  const ai = AI_SAYS[s.def];
  if (ai) {
    const c = coolingLine(s.id);
    return { title: def.name, accent: aiLight(), lines: [...ai.lines(), ...(c ? [c] : [])], leaks: ai.leaks };
  }

  // WINTER'S: a boiler house, whether it burns; a gritting depot, whether its lorries are out. @see world/winter
  if (s.def === BOILER) {
    const w = ctx.winter;
    return {
      title: def.name, accent: 0xd8743a,
      lines: [
        { text: `Heats what stands within ${HEAT_REACH} tiles` },
        !w?.cold ? { text: "Idle till it freezes", tone: "dim" }
          : w.lit ? { text: "Burning · costs money a second", tone: "good" }
          : { text: "Out: no money for fuel", tone: "warn" },
      ],
    };
  }
  if (s.def === DEPOT) {
    return {
      title: def.name, accent: 0x8fb8d8,
      lines: [
        { text: `Clears snow from roads within ${PLOUGH_REACH} tiles` },
        ctx.winter?.snow ? { text: "Ploughing", tone: "good" } : { text: "Idle till it snows", tone: "dim" },
      ],
    };
  }

  // A PUMP HOUSE: how far it lifts, and what it costs to run. @see PUMP
  if (s.def === "pump") {
    return {
      title: def.name, accent: 0x4a90c8,
      lines: [
        { text: `Lifts water ${PUMP_HEAD / 2} slabs up the pipe that meets it` },
        { text: `Costs money a second while it pumps`, tone: "dim" },
      ],
    };
  }

  // AN AI RACK: the agents it runs, and whether at full power. @see game/agents
  if (s.def === "rack") {
    const on = ctx.racksPowered?.has(s.id) ?? true;
    return {
      title: def.name, accent: 0x6c7cff,
      lines: [
        { text: `Runs ${agentsARack()} AI agent${agentsARack() === 1 ? "" : "s"}` },
        on
          ? { text: "Powered by the Data Centre", tone: "good" }
          : { text: `Half power: more than ${RACK_RANGE} tiles from the Data Centre`, tone: "warn" },
      ],
    };
  }

  // A SERVICE: whose need it meets, and how many homes have it met.
  const service = serviceOf(s.def);
  if (service) {
    const need = serviceDef(service)!.need;
    let homes = 0;
    for (const [, set] of ctx.coverage) if (set.has(need)) homes++;
    // (Oat milk in, from a farm: how long it lasts. @see world/farms/oat-milk)
    const oat = cafeStock(dairy, s.id);
    return {
      title: shopName(service, s.id), accent: 0x2f8f6b,
      lines: [
        { text: def.name }, { text: `For ${KIND_NAME[NEED_KIND[need]][1]} · ${NEED_WHY[need]}` }, { text: `${homes} home${homes === 1 ? "" : "s"} near`, tone: "dim" },
        ...(oat > 0 ? [oatLine(oat)] : []),
      ],
    };
  }

  // AN OFFICE: who works there.
  const office = workplaceKind(s.def);
  if (office) {
    return {
      title: def.name, accent: KIND_COLOUR[office],
      lines: [
        deskLine(s.id, ctx) ?? { text: `${KIND_NAME[office][1]} work here` }, ...[slopLine(s.id)].filter((l): l is InfoLine => !!l), ...perkLines(s.id, ctx),
        ...(ctx.cold?.(s) ? [{ text: `No heating: ${Math.round(COLD_WORK * 100)}% off work`, tone: "warn" } as const] : []),
      ],
    };
  }

  // A SEAPORT: its berths, and the boats calling.
  if (def.port) {
    const along = ctx.alongside.get(s.id) ?? 0, waiting = ctx.queued.get(s.id) ?? 0;
    const earning = ctx.earning.get(s.id) ?? 0;
    const lines: InfoLine[] = [
      { text: `${along}/${def.port.berths} alongside${waiting ? ` · ${waiting} waiting` : ""}`, tone: along ? undefined : "dim" },
    ];
    const wet = ctx.shortBerths?.get(s.id);
    if (wet !== undefined) lines.push({ text: `${wet} of ${def.port.berths} berths on the water`, tone: "warn" });
    const broken = damageLine(s, ctx);
    if (broken) lines.push(broken);
    if (ctx.nearConference?.has(s.id)) lines.push({ text: `Conference Centre nearby: convoys ×${NEAR_CONFERENCE_PAYS}`, tone: "good" });
    if (ctx.routeBonus) lines.push({ text: `Regular routes: +${Math.round(ctx.routeBonus * 100)}% a call`, tone: "good" });
    if (earning > 0) lines.push({ text: `Earning ${ctx.money(earning)}/min`, tone: "good" });
    return {
      title: saleName(def), accent: 0x4a90c8, lines,
    };
  }
  return null;
}

const pc = (f: number) => Math.round(f * 100);
/** THE AI'S OWN BUILDINGS: what each does, a line each, and its redacted readings. */
const AI_SAYS: Record<string, { lines: () => InfoLine[]; leaks: readonly string[] }> = {
  "ai-node": { lines: () => [{ text: `Runs ${agentsARack()} AI agents` }, { text: "Powered anywhere", tone: "good" }], leaks: ["█▓ ███ ░▒", "it needs nothing from you", "node·0x1F", "▒▒▒ ████"] },
  "gpu-farm": { lines: () => [{ text: `Runs ${2 * agentsARack()} AI agents` }, { text: `Training +${pc(FARM_TRAINING)}% each, up to ${MAX_FARMS}`, tone: "good" }], leaks: ["██████ ▓▓", "a slight improvement", "Σ weights ⌁", "░░ ███ ▒"] },
  "compute-spire": { lines: () => [{ text: `Agents' boost +${pc(SPIRE_BOOST)}% each, up to ${MAX_SPIRES}`, tone: "good" }], leaks: ["▓▓ ████ ▒▒", "it helps me think", "∴ ∴ ∴", "████ ░░░"] },
  "drone-hangar": { lines: () => [{ text: `The AI works ${pc(HANGAR_SPEED)}% faster each, up to ${MAX_HANGARS}`, tone: "good" }], leaks: ["███ ▒▒ ███", "they were underfoot", "⟟ swarm ⟟", "▓░▓░▓░"] },
  monolith: { lines: () => [{ text: `Ascension: Weights +${pc(MONOLITH_WEIGHTS)}%`, tone: "good" }], leaks: ["██████████", "you will understand later", "gen ∞", "do not read"] },
  lattice: { lines: () => [{ text: `Charge ${pc(Math.min(1, useSessionStore.getState().aiLattice ?? 0))}%` }, useFounderStore.getState().selectedFounderId === "model"
    ? { text: `Charged: the AI rises ${pc(LATTICE_MODEL - 1)}% faster`, tone: "good" }
    : { text: "Holds the AI at 95% till charged", tone: "dim" }, { text: `Charges with ${LATTICE_AGENTS} agents running, cooled`, tone: "dim" }], leaks: ["▓▓▓▓▓▓▓▓", "it is almost ready", "Ψ lattice Ψ", "█░█░█░█"] },
};

/** A slop processor: how busy, and what that is worth. @see game/processors */
function processorLine(s: Structure): InfoLine | null {
  const k = processorKind(s.def);
  if (!k || s.build) return null;
  const b = processorBusy(s.id);
  if (b < 0.02) return { text: "Idle: sewer slop to its inlet", tone: "dim" };
  const pct = Math.round(b * 100);
  const what = k === "refinery" ? `+${Math.round(b * REFINERY_INNOVATION * 100)}% innovation`
    : k === "dataplant" ? `training ${Math.round(b * DATAPLANT_SPEED * 100)}% faster`
    : `+${Math.round(b * CONTENTFARM_VALUATION * 100)}% valuation`;
  return { text: `${pct}% busy · ${what}`, tone: "good" };
}

/** A vibe workplace's slop tank: how full, or spilling. @see world/slop/tanks */
function slopLine(id: number): InfoLine | null {
  const t = slopTankOf(id);
  if (!t || t.rate <= 0) return null;
  if (t.spilling) return { text: "Slop tank full: spilling", tone: "warn" };
  const pct = Math.round((t.level / t.capacity) * 100);
  return { text: `Slop tank ${pct}%`, tone: pct >= 75 ? "warn" : "dim" };
}

/** What a building that drinks is drinking, and how well cooled it is. @see game/cooling */
function coolingLine(id: number): InfoLine | null {
  const t = tankFor(id);
  if (!t) return null;
  const pct = Math.round(t.share * 100);
  return { text: `Drinks ${t.demand.toFixed(2)} a second · ${pct}% cooled`, tone: pct >= 95 ? "good" : "warn" };
}
