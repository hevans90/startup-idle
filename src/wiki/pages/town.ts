/**
 * THE WIKI'S PAGES: the town — beds, desks, the walk to work, what each kind
 * needs near home and the services that meet it, a house's mood and how a
 * house grows, the arrivals, the traffic, the town's shared problems and its
 * finer streets. Read from the town's own rules in world/agents and
 * game/housing; the live parts from the map, where there is one.
 * @see world/agents/services, world/agents/mood, world/agents/commute
 */
import { GENERATOR_TYPES, type GeneratorId } from "../../state/generators.store";
import { getNetwork, useWorldStore } from "../../state/world.store";
import type { Grid } from "../../world/grid";
import type { Network } from "../../world/roads/network";
import {
  bedsOf, CAMPUS_BEDS, hasLots, housedBy, residentsIn, SLOTS_BY_TIER, STARTER_REMOTE_BEDS,
} from "../../game/housing";
import { CARDS } from "../../game/culture";
import { NEEDS_SPEED, PROJECTS } from "../../game/projects";
import { fusionNow } from "../../game/fusion";
import { MAYOR_TOWN } from "../../game/natures";
import { NEED_KIND, NEEDS, NEEDS_FOR, SERVICE_DEFS, SERVICES_FOR, type NeedId, type ServiceId } from "../../world/agents/needs";
import { UNLOCK_AT, UNLOCK_GAP, unlockedOf } from "../../world/agents/unlocks";
import { CONCIERGE_REACH, DECLINE_AFTER, GROW_AFTER, RANGE, serviceIn, TIERS, type Tier } from "../../world/agents/services";
import {
  DECLINE_MARGIN, DERELICT_REACH, FRESH_AT, FRESH_REACH, GREEN_AT, GREEN_REACH, GROW_AT, MOOD, MOOD_LIMIT, MOVE_OUT_AT,
  MOVE_OUT_EVERY, NEED_MOOD, NEED_WHY, WATER_REACH, WATER_VIEW, WHY, WONDER_REACH,
} from "../../world/agents/mood-rules";
import { liveMoods, moodOffsets, moodWord } from "../../world/agents/mood";
import { CHECK_EVERY, CLOSE_AFTER, MIN_DEMAND, NEIGHBOURHOOD_HOMES, OPEN_EVERY, OPEN_GAP } from "../../world/agents/town-services";
import { BEAUTY_AT, BEAUTY_MOOD } from "../../world/agents/beauty";
import {
  CLIMB, DESKLESS, DESKS, FREE, liveSeating, NEXT_DOOR, NIGHT_SHIFT, PER_TILE, STRANDED, WORKPLACES, WORST,
} from "../../world/agents/commute";
import { CAFE_BOOST, CAFE_REACH } from "../../world/agents/desk-perks";
import { OAT_BOOST, OAT_REACH } from "../../world/farms/oat-milk";
import { BUS_SEATS, BUS_WAIT, CAR_GAP, LIMO_GAP, VEHICLE } from "../../world/agents/arrivals";
import { FERRY_TILES } from "../../world/boats/ferry-links";
import { FERRY_SPEED } from "../../world/boats/trade";
import { MAX_CARS, MAX_PEOPLE, RESIDENTS_PER_CAR, CARS_FOR, CARS_TURN } from "../../world/agents/town";
import { BUS_TAKE, BUS_TRIP, WALK_TO_STOP } from "../../world/agents/buses";
import { DOORS_A_ROUTE, MAX_ROUTES, MIN_DOORS } from "../../world/agents/bus-routes";
import { PARK_REACH, RESIDENT_SHARE } from "../../world/agents/parking";
import { AT_SCENE, CALLS } from "../../world/agents/emergency";
import { MOST, TOWN_FROM, WORSE_BY } from "../../world/play/town-problems";
import { PER_GROWN, PER_SERVICE } from "../../world/projects/town-worth";
import { HOUSE_FLOORS } from "../../world/houses/kits";
import { structureDef } from "../../world/structures/def";
import { kindLink, kindName } from "./people";
import type { Block, Page } from "../model";
import { and, cap, pct, round, safe, secs, times } from "../fmt";

const KINDS = GENERATOR_TYPES.map((g) => g.id as GeneratorId);

/** What each tier is called. */
export const TIER_NAME: Record<Tier, string> = { t0: "I", t1: "II", t2: "III", landmark: "tower" };
/** Each need, in a word. */
export const NEED_NAME: Record<NeedId, string> = {
  food: "Food", nightlife: "Nightlife", coffee: "Coffee", scene: "A scene", health: "Health", fitness: "Fitness", quiet: "Quiet",
};
const serviceName = (id: ServiceId) => SERVICE_DEFS.find((d) => d.id === id)!.name;
export const serviceLink = (id: ServiceId) => `[[service-${id}|${serviceName(id)}]]`;
const needServices = (n: NeedId) => and(SERVICES_FOR[n].map(serviceLink));

/** The culture cards that move something, by the name of what they move: in a rank, or in their rule. */
const cardsWith = (...keys: string[]) =>
  and(CARDS.filter((c) => keys.some((k) => c.ranks.some((r) => k in r) || k in c.rule)).map((c) => `[[card-${c.id}|${c.name}]]`));

/** The cards whose keystone (rank 3) rewrites a rule, by the rule's name. */
const keystoneWith = (key: string) =>
  and(CARDS.filter((c) => key in c.rule).map((c) => `[[card-${c.id}|${c.name}]]'s keystone`));
/** "a" or "an", before a word. */
const an = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);

/** A mood's points, signed. */
const pts = (n: number) => (n > 0 ? `+${round(n)}` : round(n));

/** The map in play now, and its roads: nothing when there is none. */
function live<T>(f: (g: Grid, net: Network) => T): T | undefined {
  return safe(() => {
    const st = useWorldStore.getState();
    const net = getNetwork();
    if (!st.playing || !net || !st.grid) return undefined;
    return f(st.grid, net);
  }, undefined);
}

/** The share of a day's work a commute leaves, as the rule has it before any card. @see commuteEfficiency */
const effAt = (tiles: number) => Math.max(WORST, Math.min(1, 1 - (tiles - FREE) * PER_TILE));
/** What a commute's work lost does to a home's mood. @see moodsOf */
const commuteMood = (eff: number) => Math.round((1 - eff) * 10) * MOOD.perTenthLost;

/** A mood's bands, read off the game's own words for it. */
function moodBands(): { word: string; from: number; to: number }[] {
  const out: { word: string; from: number; to: number }[] = [];
  for (let n = -MOOD_LIMIT; n <= MOOD_LIMIT; n++) {
    const w = moodWord(n), last = out[out.length - 1];
    if (last && last.word === w) last.to = n;
    else out.push({ word: w, from: n, to: n });
  }
  return out;
}

/** The workplaces of a kind, as links to their buildings. */
const workLinks = (who: GeneratorId) => and(WORKPLACES[who].map((d) => `[[building-${d}|${structureDef(d)?.name ?? d}]]`));

function serviceTable(): Block {
  return { table: {
    head: ["Service", "Need", "For", "Unlocks at", "Opens in"],
    rows: SERVICE_DEFS.map((d) => {
      const who = NEED_KIND[d.need], def = structureDef(d.id);
      return [
        serviceLink(d.id), NEED_NAME[d.need], kindLink(who, true), `${UNLOCK_AT[d.id]} ${kindName(who, UNLOCK_AT[d.id] !== 1)}`,
        d.shop ? "a house's ground floor" : `its own [[building-${d.id}|building]]${def ? `, ${def.footprint.w}×${def.footprint.h}` : ""}`,
      ];
    }),
  } };
}

/** The services the map in play has unlocked, if there is one. */
const openNow = () => live((g) => unlockedOf(g));

function servicePage(id: ServiceId): Page {
  const d = SERVICE_DEFS.find((s) => s.id === id)!;
  const who = NEED_KIND[d.need];
  const def = structureDef(id);
  const others = SERVICES_FOR[d.need].filter((s) => s !== id);
  return {
    id: `service-${id}`, title: d.name, section: "town",
    summary: `A ${d.shop ? "shop" : "building"} the town opens for ${kindName(who, true)} who want ${NEED_NAME[d.need].toLowerCase()} near home.`,
    aliases: [d.name, id, d.need, "service", d.shop ? "shop" : "amenity"],
    see: ["services", "town-needs", `kind-${who}`, "home-mood", ...(d.shop ? [] : [`building-${id}`])],
    body: () => {
      const reach = RANGE + safe(() => fusionNow().serviceReach, 0);
      const open = openNow();
      const standing = live((g) => [...g.structures.values()].filter((s) => !s.build && serviceIn(s) === id).length);
      const out: Block[] = [
        { stats: [
          ["Meets", `**${NEED_NAME[d.need]}** for ${kindLink(who, true)}`],
          ["Unlocks at", `**${UNLOCK_AT[id]}** ${kindName(who, UNLOCK_AT[id] !== 1)} hired`],
          ["Reach", `**${reach}** road tiles${id === "park" ? `, or ${reach} tiles over grass with no road` : ""}`],
          ["Opens in", d.shop ? "a house's ground floor" : `its own building${def ? `, **${def.footprint.w}×${def.footprint.h}**` : ""}`],
          ["Mood", `**${pts(NEED_MOOD[who])}** a home`],
          ...(open ? [["Unlocked", open.includes(id) ? "**Yes**" : "Not yet"] as const] : []),
          ...(standing !== undefined ? [["In your town", `**${standing}**`] as const] : []),
        ] },
        { h: "How it works" },
        { p: `The [[services|town opens it]] once it is unlocked and at least **${MIN_DEMAND}** ${kindName(who, true)} in one neighbourhood lack ${NEED_NAME[d.need].toLowerCase()}. ${d.shop ? "It takes the ground floor of the [[housing|lot]] that reaches most of them." : "It goes up on a free plot near the homes that need it."}` },
        { p: `It meets the [[town-needs|need]] of every ${kindName(who)} home within **${reach}** road tiles: **${pts(NEED_MOOD[who])}** [[home-mood|mood]], a step towards [[house-growth|growing]], and towards **${pct(NEEDS_SPEED)}** faster work once all their needs are met.` },
        { p: `It closes if no lived-in ${kindName(who)} home is within ${RANGE} tiles for **${secs(CLOSE_AFTER)}**.` },
      ];
      if (others.length) out.push({ p: `Also met by ${and(others.map(serviceLink))}. One is enough.` });
      if (d.need === "coffee") out.push({ note: `Coffee helps work too: a workplace within **${CAFE_REACH}** tiles of a café or kombucha bar gets **+${pct(CAFE_BOOST)}** at its [[desks]], or **+${pct(OAT_BOOST)}** within ${OAT_REACH} tiles of one with [[oat-milk|oat milk]].`, tone: "tip" });
      if (id === "park") out.push({ note: `A park also stops tall houses feeling [[home-mood|crowded]] (**${pts(MOOD.crowded)}**). Woods nearby do the same: see [[vegetation]].`, tone: "tip" });
      return out;
    },
  };
}

export const TOWN_PAGES: Page[] = [
  {
    id: "housing", title: "Housing", section: "town",
    summary: "Every hire needs a bed. Buy lots for each kind; they grow as people move in.",
    aliases: ["beds", "lot", "lots", "houses", "homes", "zoning", "capacity"],
    see: ["house-growth", "arrivals", "home-mood", "commute", "desks", "build-costs"],
    body: () => {
      const out: Block[] = [
        { p: "Every employee needs a bed, so beds cap hiring: when they run out, so does Max. Buy **lots** from [[tool-placeStructure|Build]], one kind to a lot." },
        { h: "Beds by tier" },
        { p: "Lots are bought at tier I and [[house-growth|grow]] in place, for free, when enough of their kind's needs are met nearby." },
        { table: { head: ["Tier", "Beds", "Floors (intern / vibe)", "For sale"], rows: TIERS.map((t) => [
          `[[building-kit:intern.${t}|${cap(TIER_NAME[t])}]]`,
          `**${safe(() => bedsOf(`kit:intern.${t}`), SLOTS_BY_TIER[t])}**`,
          `${HOUSE_FLOORS[`intern.${t}`] ?? "?"} / ${HOUSE_FLOORS[`vibe_coder.${t}`] ?? "?"}`,
          t === "t0" ? "Yes" : "Grown only",
        ]) } },
        { p: `The [[culture|culture deck]] changes beds per house with ${cardsWith("beds")}.` },
        { h: "Who lives where" },
        { list: KINDS.map((k) => hasLots(k)
          ? `${kindLink(k, true)}: their own lots.${STARTER_REMOTE_BEDS[k] ? ` A new company starts with **${STARTER_REMOTE_BEDS[k]}** beds for them off the map.` : ""}`
          : `${kindLink(k, true)}: the [[project-campus|Campus]] (later the [[project-agency|Talent Agency]]) houses ${CAMPUS_BEDS === Infinity ? "**every one hired**" : `**${CAMPUS_BEDS}**`}. No lots are sold for them.`) },
        { p: "Staff hired before you founded the map live off it and work remotely, with no commute." },
        { h: "Moving in and out" },
        { p: `New hires must [[arrivals|arrive]] at a lot of their kind with a free bed, and earn nothing until they do. A house at or below **${round(MOVE_OUT_AT)}** [[home-mood|mood]] loses a resident every **${secs(MOVE_OUT_EVERY)}** and takes nobody new. They stay hired.` },
        { p: "Demolish below your headcount and nobody is fired, but you can't hire until there are beds again." },
        { note: "Put lots near workplaces with free [[desks]] for a short [[commute]], and near [[services]] so they grow.", tone: "tip" },
      ];
      const now = live((g) => {
        const rows = KINDS.map((k) => {
          let houses = 0, beds = 0, people = 0;
          for (const s of g.structures.values()) {
            const h = housedBy(s.def);
            if (!h || h.id !== k || s.build) continue;
            houses++; beds += h.slots; people += residentsIn(s);
          }
          return [kindLink(k, true), String(houses), Number.isFinite(beds) ? String(beds) : "all", String(people)];
        });
        return rows;
      });
      if (now) out.push({ h: "In your town now" }, { table: { head: ["Kind", "Homes", "Beds", "Residents"], rows: now } });
      return out;
    },
  },
  {
    id: "house-growth", title: "House growth", section: "town",
    summary: "A full, happy lot with its needs met grows a tier in place: more beds, free.",
    aliases: ["grow", "growth", "tier", "evolve", "decline", "desirability", "upgrade house"],
    see: ["housing", "town-needs", "home-mood", "services", "town-worth"],
    body: () => {
      const rows = TIERS.slice(1).map((t, k) => {
        const from = TIERS[k];
        return [
          `${cap(TIER_NAME[from])} → **${TIER_NAME[t]}**`,
          `**${round(GROW_AT[t])}**`,
          KINDS.filter(hasLots).map((w) => `${kindName(w, true)}: ${Math.min(NEEDS[w].length, NEEDS_FOR[t])} of ${NEEDS[w].length}`).join("; "),
          `${safe(() => bedsOf(`kit:intern.${from}`), SLOTS_BY_TIER[from])} → **${safe(() => bedsOf(`kit:intern.${t}`), SLOTS_BY_TIER[t])}**`,
          `**${round(GROW_AT[t] - DECLINE_MARGIN)}**`,
        ];
      });
      return [
        { p: "A lot grows into the next tier where it stands, for free. Its **desirability** is its [[home-mood|mood]]." },
        { h: "What it takes" },
        { list: [
          "**Full**: every bed taken.",
          "**Needs met**: enough of its kind's [[town-needs|needs]] served nearby; a tower needs them all.",
          "**Desirable**: mood at or above the next tier's threshold.",
          `All three for **${secs(GROW_AFTER)}** in a row.`,
        ] },
        { table: { head: ["Growth", "Mood", "Needs met", "Beds", "Declines below"], rows } },
        { p: `Kinds that need quiet are judged with the **${pts(MOOD.crowded)}** crowding they would face at the next tier, so they don't grow only to shrink.` },
        { h: "Declining" },
        { p: `A grown house drops a tier if, for **${secs(DECLINE_AFTER)}** in a row, its mood is more than **${DECLINE_MARGIN}** below the threshold it passed, or it loses the needs that tier wants. Anyone left without a bed moves out but stays hired. A lot never drops below the tier it was bought at.` },
        { h: "Why it matters" },
        { list: [
          "More beds without more land or roads.",
          `Each tier grown adds **+${pct(PER_GROWN)}** to your [[town-worth|town's worth]] at a sale; each open service, **+${pct(PER_SERVICE)}**.`,
          `Towers rise to **${Math.max(...Object.values(HOUSE_FLOORS))}** floors.`,
        ] },
        { note: "Click a house that won't grow to see what it lacks. The [[view-mood|mood view]] shades every house by mood.", tone: "tip" },
      ];
    },
  },
  {
    id: "desks", title: "Desks", section: "town",
    summary: "Each workplace has a set number of desks. Anyone without one works at a fraction of their output.",
    aliases: ["desk", "office", "workplace", "deskless", "seating", "work"],
    see: ["commute", "housing", "building-office-intern", "leaders", "culture"],
    body: () => {
      const out: Block[] = [
        { p: "People work at a desk in a workplace of their kind: the building that unlocked them, or an **office** bought from [[tool-placeStructure|Build]]. A growing company needs desks as well as beds." },
        { table: { head: ["Workplace", "For", "Desks"], rows: KINDS.flatMap((k) => WORKPLACES[k].map((d) => [
          `[[building-${d}|${structureDef(d)?.name ?? d}]]`, kindLink(k, true), `**${DESKS[d] ?? 0}**`,
        ])) } },
        { h: "Who sits where" },
        { p: "People take the nearest free desk by road. When the nearest workplace is full, the rest go on to the next, and a house's [[commute]] counts each trip." },
        { p: `When every desk is taken, the rest work **deskless** at **${pct(DESKLESS)}** of their output, or **${pct(NIGHT_SHIFT)}** with the Machine's Night Shift ([[machine]]). A workplace under construction seats nobody.` },
        { h: "Desk perks" },
        { list: [
          `**Coffee**: a café or kombucha bar within **${CAFE_REACH}** tiles gives **+${pct(CAFE_BOOST)}** to everyone working there. Only one counts.`,
          `**Oat flat whites**: **+${pct(OAT_BOOST)}** instead if the café is within **${OAT_REACH}** tiles and has [[oat-milk|oat milk]].`,
          "**A leader**: a team [[leaders|leader]] working there leads everyone at its desks.",
        ] },
        { p: "Perks are averaged across each kind and multiply its output." },
        { h: "Cards that change desks" },
        { list: [
          `Desks per workplace: ${cardsWith("desks")}.`,
          `Deskless output: ${cardsWith("deskless")}.`,
          `Working from home: ${cardsWith("remote")}.`,
          `Any kind at any desk: ${keystoneWith("anyDesk")}. Seating in unfinished workplaces: ${keystoneWith("openSites")}.`,
          `Homes within **${NEXT_DOOR}** road tiles of their workplace need no desks: ${keystoneWith("nextDoor")}.`,
        ] },
      ];
      const now = live((g, net) => {
        const s = liveSeating(g, net);
        const by: Partial<Record<GeneratorId, { used: number; of: number }>> = {};
        for (const [id, d] of s.desks) {
          const st = g.structures.get(id), who = st && KINDS.find((k) => WORKPLACES[k].includes(st.def));
          if (!who) continue;
          const t = (by[who] ??= { used: 0, of: 0 });
          t.used += d.used; t.of += d.of;
        }
        return KINDS.filter((k) => by[k]).map((k) => [kindLink(k, true), `${by[k]!.used} of ${by[k]!.of}`]);
      });
      if (now?.length) out.push({ h: "In your town now" }, { table: { head: ["Kind", "Desks taken"], rows: now } });
      return out;
    },
  },
  {
    id: "commute", title: "Commute", section: "town",
    summary: "The walk from home to desk by road. Past a few tiles, each tile costs output.",
    aliases: ["commuting", "walk to work", "distance", "stranded", "efficiency", "attendance"],
    see: ["desks", "housing", "home-mood", "ferries", "traffic"],
    body: () => {
      const worstAt = FREE + (1 - WORST) / PER_TILE;
      const samples = [...new Set([0, FREE, FREE + 8, FREE + 16, Math.round((FREE + worstAt) / 2), worstAt, worstAt + 20].map(Math.round))].sort((a, b) => a - b);
      return [
        { p: "A house's commute is the road distance from its door to its people's workplace." },
        { list: KINDS.map((k) => `${kindLink(k, true)} work at ${workLinks(k)}.`) },
        { h: "The formula" },
        { p: `Work done = **1 − (tiles − ${FREE}) × ${round(PER_TILE, 5)}**, between **${pct(WORST)}** and **${pct(1)}**. The first **${FREE}** tiles are free, each tile after costs **${pct(PER_TILE)}**, and it bottoms out at **${round(worstAt)}** tiles. A house with **no road** to a workplace is **stranded**: **${pct(STRANDED)}**.` },
        { table: { head: ["Tiles", "Work done", "Mood"], rows: [
          ...samples.map((t) => [String(t), pct(effAt(t)), pts(commuteMood(effAt(t)))]),
          ["no road", pct(STRANDED), pts(MOOD.stranded)],
          ["no desk", pct(DESKLESS), pts(commuteMood(DESKLESS))],
        ] } },
        { list: [
          `A ramp step counts as **${CLIMB}** tiles, so hill towns walk further.`,
          `A [[ferries|ferry]] crossing counts as **${FERRY_TILES}** tiles.`,
          "Road works block a junction; the walk goes round.",
        ] },
        { h: "What it costs" },
        { p: `Each kind's **attendance** is the share of its people at a desk (not [[building-sites|building]] or [[arrivals|arriving]]) times the average work their commutes leave. It multiplies everything they make. Commutes also cost [[home-mood|mood]]: **${round(MOOD.perTenthLost)}** per tenth of the day lost, **${round(MOOD.stranded)}** if stranded.` },
        { p: `Extra free tiles come from ${cardsWith("freeCommute")};${keystoneWith("noStranded")} gets stranded houses to work anyway.` },
        { note: "Build offices where the houses are, not houses where the office is: a sprawling town with one office works at half speed.", tone: "tip" },
      ];
    },
  },
  {
    id: "town-needs", title: "Town needs", section: "town",
    summary: "What each kind wants near home: food, nightlife, coffee, a scene, health, fitness and quiet.",
    aliases: ["needs", "need", "amenities", "wants"],
    hints: [],
    see: ["services", "home-mood", "house-growth", "beauty"],
    body: () => [
      { p: "A need is **met** when a service for it reaches the house by road. Met needs make houses happier, let them grow and speed up work." },
      { table: { head: ["Kind", "Needs", "Each met", "Met by"], rows: KINDS.map((k) => [
        kindLink(k, true), and(NEEDS[k].map((n) => NEED_NAME[n])), `**${pts(NEED_MOOD[k])}** mood`,
        NEEDS[k].map((n) => `${NEED_NAME[n]}: ${needServices(n)}`).join("; "),
      ]) } },
      { h: "What met needs do" },
      { list: [
        `**Mood**: each met need adds the points above. With **none** met, once any service for the kind is unlocked, a house gets **${pts(MOOD.unmet)}** for "${WHY.unmet}".`,
        `**Growth**: a house needs ${NEEDS_FOR.t1} met to reach II, ${NEEDS_FOR.t2} for III, and all of them for a tower. See [[house-growth]].`,
        `**Work**: output × **1 + ${round(NEEDS_SPEED)} × the share of people with every need met**, up to **${times(1 + NEEDS_SPEED)}**.`,
        "**Fine streets**: streets where most homes have every need met get trees, lamps and café tables, and a little more mood. See [[beauty]].",
      ] },
      { p: `A workplace lunch from ${cardsWith("lunch")} meets food and coffee for nearby homes; ${keystoneWith("lunchAll")} makes it meet every need.` },
      { p: "You don't build services: the [[services|town opens them]] where enough people lack a need, once your headcount unlocks them." },
    ],
  },
  {
    id: "services", title: "Services", section: "town",
    summary: "Shops and amenities the town opens itself where needed, unlocked by headcount.",
    aliases: ["service", "shops", "amenities", "unlock ladder", "neighbourhood"],
    see: ["town-needs", "home-mood", "house-growth", ...SERVICE_DEFS.map((d) => `service-${d.id}`)],
    body: () => {
      const open = openNow();
      const ladder = [...SERVICE_DEFS].sort((a, b) => Object.keys(UNLOCK_AT).indexOf(a.id) - Object.keys(UNLOCK_AT).indexOf(b.id));
      return [
        { p: "Nobody places a bakery. The town opens its own services: small ones in a house's ground floor, big ones on a free plot. Each meets one [[town-needs|need]] for the homes it reaches." },
        serviceTable(),
        { h: "Unlocking" },
        { p: `Each service unlocks when its kind's headcount reaches the number above, one at a time and at least **${secs(UNLOCK_GAP)}** apart. A new company starts with none. In order: ${and(ladder.map((d) => serviceLink(d.id)))}.` },
        ...(open ? [{ note: `Unlocked here: ${open.length ? and(open.map(serviceLink)) : "none yet"}.` } as Block] : []),
        { h: "Where they open" },
        { list: [
          `Homes are grouped into **neighbourhoods** of up to **${NEIGHBOURHOOD_HOMES}** homes on connected streets.`,
          `Every **${secs(CHECK_EVERY)}** the town opens a service where at least **${MIN_DEMAND}** people in a neighbourhood lack the same need, neediest first.`,
          "A **shop** takes the ground floor of the lot that reaches most of them; a **building** goes up on the free plot nearest their middle.",
          `Then that neighbourhood waits **${secs(OPEN_GAP)}**, and the whole town **${secs(OPEN_EVERY)}**.`,
          "It prefers a service the neighbourhood doesn't have yet.",
        ] },
        { h: "Reach and closing" },
        { p: `A service reaches every home within **${RANGE}** road tiles of its door. A [[service-park|park]] with no road beside it reaches ${RANGE} tiles in a straight line. A service with no lived-in home of its kind in reach for **${secs(CLOSE_AFTER)}** closes.` },
        { list: [
          `An Aesthete fused into your [[founders|founder]] adds reach to every service (now **+${safe(() => fusionNow().serviceReach, 0)}**).`,
          `The Machine's Holo-Concierge: **${CONCIERGE_REACH}** more tiles of reach in the AI's district ([[machine]]).`,
          `[[nature-mayor|The Mayor]]: every service open from the start, opened ${and(MAYOR_TOWN.slice(1).map((m) => times(m)))} as fast by level.`,
        ] },
        { p: "You can't place a service, but you can demolish one. The town may open it again." },
      ];
    },
  },
  ...SERVICE_DEFS.map((d) => servicePage(d.id)),
  {
    id: "home-mood", title: "Home mood", section: "town",
    summary: "How happy each house is: the sum of everything around it. It drives home morale.",
    aliases: ["mood", "happiness", "house mood", "desirability", "unhappy", "move out", "miserable"],
    hints: [],
    see: ["morale", "town-needs", "commute", "house-growth", "beauty", "view-mood", "town-problems"],
    body: () => {
      const hazards = and(["polluted water", "sludge", "flooded", "floods here"].map((w) => `"${w}"`));
      const wonders = PROJECTS.filter((p) => p.bonus).map((p) => `[[project-${p.id}|${p.name}]]`);
      const waterView = safe(() => fusionNow().waterView, WATER_VIEW);
      const deskless = commuteMood(DESKLESS);
      const out: Block[] = [
        { p: `Every house has a **mood** within **±${MOOD_LIMIT}**: the sum of everything it lives with. Click a house to see the breakdown; the [[view-mood|mood view]] shades the town by it.` },
        { h: "Causes" },
        { table: { head: ["Shown as", "Points", "When"], rows: [
          [WHY.stranded, pts(MOOD.stranded), "No road to any workplace of its kind."],
          [WHY.commute, `${round(MOOD.perTenthLost)} per tenth`, `Per tenth of the day lost to the [[commute]], down to ${pts(commuteMood(WORST))}.`],
          [WHY.deskless, `${round(MOOD.perTenthLost)} per tenth`, `Replaces the commute when residents lack a [[desks|desk]]: ${pts(deskless)} with none.`],
          [WHY.unmet, pts(MOOD.unmet), "No needs met, once any service for its kind is unlocked."],
          ...KINDS.map((k) => [and(NEEDS[k].map((n) => NEED_WHY[n])), pts(NEED_MOOD[k]), `Each need met for ${an(kindName(k))} home. See [[town-needs]].`]),
          [WHY.crowded, pts(MOOD.crowded), "A tier III or tower house of a kind that needs quiet, with no park or greenery near."],
          [WHY.green, pts(MOOD.green), `At least **${GREEN_AT}** tree cells within **${GREEN_REACH}** tiles. Counts as quiet, like a park. See [[vegetation]].`],
          [WHY.waterView, pts(waterView), `Water within **${WATER_REACH}** tiles.`],
          [WHY.polluted, pts(MOOD.polluted), "Replaces the water view when [[slop]] has fouled the water."],
          [WHY.wonder, pts(MOOD.wonder), `Within **${WONDER_REACH}** tiles of a [[wonders|wonder]]: ${and(wonders)}.`],
          [WHY.derelict, pts(MOOD.derelict), `Within **${DERELICT_REACH}** tiles of a [[building-derelict|derelict building]].`],
          [WHY.street, and(BEAUTY_MOOD.slice(1).map(pts)), "On a finer street, by level. See [[beauty]]."],
          [WHY.sludge, pts(MOOD.sludge), "Sludge from a full slop tank on its doorstep. See [[spills]]."],
          [WHY.flooded, pts(MOOD.flooded), "Flooded, with nothing to keep it dry. See [[event-river-flood]]."],
          [WHY.floodRisk, pts(MOOD.floodRisk), "Inside the flood line with no wall to the river. See [[flood-walls]]."],
          [WHY.fresh, pts(MOOD.fresh), `At least **${FRESH_AT}** cells of farm fields within **${FRESH_REACH}** tiles. See [[farms]].`],
          [WHY.grimWeather, pts(MOOD.grimWeather), "A storm, or days of rain. See [[weather]]."],
          [WHY.fairWeather, pts(MOOD.fairWeather), "A dry, mild day."],
          [WHY.firstSnow, pts(MOOD.firstSnow), "The first snow of the winter."],
          [WHY.culture, "by card", `From the [[culture|culture deck]]: ${cardsWith("houseMood")}.`],
          [WHY.planned, pts(safe(() => fusionNow().houseDesire, 0)) + " now", "From a Zoner fused into your [[founders|founder]]."],
        ] } },
        { p: `Cards that scale ${hazards}: ${cardsWith("hazards")}.` },
        { h: "Mood words" },
        { table: { head: ["Mood", "Word"], rows: moodBands().map((b) => [`${round(b.from)} to ${round(b.to)}`, `**${b.word}**`]) } },
        { h: "What it does" },
        { list: [
          "**Morale**: each kind's *home* [[morale]] is the average mood of its houses, by residents; hires waiting for a bed count as nought.",
          "**Growth**: mood is desirability, which decides whether a house [[house-growth|grows or declines]].",
          `**Leaving**: at or below **${round(MOVE_OUT_AT)}**, a resident leaves every **${secs(MOVE_OUT_EVERY)}** (still hired) and nobody moves in. ${cap(keystoneWith("noMoveOut"))} stops this.`,
          "**Town problems**: when most of a kind's houses share a trouble, comms tells you once. See [[town-problems]].",
        ] },
      ];
      const now = live((g, net) => {
        const m = moodOffsets(g, liveMoods(g, net));
        return KINDS.filter((k) => m[k] !== undefined).map((k) => [kindLink(k, true), `**${round(m[k]!, 1)}**`, moodWord(m[k]!)]);
      });
      if (now?.length) out.push({ h: "In your town now" }, { table: { head: ["Kind", "Home mood", ""], rows: now } });
      return out;
    },
  },
  {
    id: "arrivals", title: "Arrivals", section: "town",
    summary: "Hires have to get here: interns by bus, vibe coders by car, 10x devs by limousine.",
    aliases: ["arrive", "bus", "moving in", "waiting", "new hires", "limo", "limousine"],
    see: ["housing", "hiring", "traffic", "ferries"],
    body: () => [
      { p: "A new hire must **get here**, from the map's edge to a free bed of their kind. Until then they earn nothing." },
      { table: { head: ["Kind", "Comes by", "How"], rows: KINDS.map((k) => [kindLink(k, true), VEHICLE[k], VEHICLE[k] === "bus"
        ? `A bus waits at the map's edge for **${BUS_SEATS}** passengers or **${secs(BUS_WAIT)}**, drops them at part-full lots first, then leaves.`
        : `One ${VEHICLE[k] === "car" ? "car" : "limousine"} each, **${round(VEHICLE[k] === "car" ? CAR_GAP : LIMO_GAP)} s** apart.`]) } },
      { h: "Why they wait" },
      { p: "The beds bar shows the reason:" },
      { list: [
        "**No lot**: no free bed of their kind, counting those already on the way.",
        "**Unhappy**: every free lot is at or below the move-out mood. See [[home-mood]].",
        "**No road**: no road from the map's edge to a lot with room.",
      ] },
      { p: `Running [[ferries|ferries]] bring them up to **${times(FERRY_SPEED)}** as fast.` },
      { p: "Anyone still on the road when you quit moves straight in on the next load." },
    ],
  },
  {
    id: "traffic", title: "Traffic", section: "town",
    summary: "Cars, buses, walkers and blue lights: the town going about its day.",
    aliases: ["cars", "buses", "bus routes", "parking", "walkers", "pedestrians", "emergency", "ambulance", "fire engine"],
    see: ["commute", "arrivals", "map"],
    body: () => [
      { p: "Everyone on the road is on a trip, door to door or off the map, by the cheapest route. Cars keep to their lane, queue and take turns at junctions; walkers keep to the pavement." },
      { note: "Traffic is scenery: jams don't lengthen a [[commute]].", tone: "tip" },
      { h: "How busy" },
      { list: [
        `About one car per **${RESIDENTS_PER_CAR}** residents, plus through traffic where two roads leave the map; at most **${MAX_CARS}** cars and **${MAX_PEOPLE}** people at once.`,
        `Residents take **${pct(RESIDENT_SHARE)}** of the kerbside bays; visitors park within **${PARK_REACH}** tiles and walk.`,
        `At crossings, cars wait **${secs(CARS_TURN)}** for walkers and get at most **${secs(CARS_FOR)}** of their own.`,
      ] },
      { h: "Buses" },
      { p: `A town with **${MIN_DOORS}** or more doors gets bus routes on its busiest streets, about one per **${DOORS_A_ROUTE}** buildings, up to **${MAX_ROUTES}**. Trips of **${BUS_TRIP}** tiles or more go by bus **${pct(BUS_TAKE)}** of the time when a route serves them, walking up to **${WALK_TO_STOP}** tiles to and from stops.` },
      { h: "Emergency services" },
      { p: `When [[damage|disasters]] strike, emergency vehicles come from the map's edge, traffic pulls over, and they stay **${secs(AT_SCENE)}** at the scene: ${and(Object.entries(CALLS).map(([cause, who]) => `${and(who!)} to ${cause === "fire" ? "a fire" : `a building ${cause === "heat" ? "the heat" : `a ${cause}`} has hit`}`))}. They're for show; [[damage]] covers repairs.` },
    ],
  },
  {
    id: "town-problems", title: "Town problems", section: "town",
    summary: "When most of a kind's houses are unhappy for the same reason, comms tells you once.",
    aliases: ["problem", "problems", "badges", "unhappy houses"],
    hints: ["problem"],
    see: ["home-mood", "comms", "view-mood"],
    body: () => [
      { p: "An unhappy house (mood below nought) has a **chief trouble**: its worst part. When most of a kind's houses share one, comms says so once — \"Interns unhappy at home: 214 houses, no services\" — and their roof badges go quiet, except on the worst off." },
      { stats: [
        ["From", `**${TOWN_FROM}** lived-in houses of a kind`],
        ["Shared by", `**${pct(MOST)}** or more of them`],
        ["Badge kept", `**${WORSE_BY}** mood below its street's average`],
      ] },
      { p: "Fix the trouble and the card goes. Causes and points are on [[home-mood]]." },
    ],
  },
  {
    id: "beauty", title: "Fine streets", section: "town",
    summary: "Streets with every need met get trees, lamps and café tables, and happier homes.",
    aliases: ["beauty", "street", "streets", "lamps", "trees", "bunting", "fine street"],
    see: ["town-needs", "home-mood", "services"],
    body: () => [
      { p: "Each street has a level from 0 to 3, set by the share of its lived-in homes with **every** need met." },
      { table: { head: ["Level", "Fully served", "Mood", "Looks"], rows: BEAUTY_MOOD.map((m, k) => [
        String(k), k === 0 ? `under ${pct(BEAUTY_AT[0])}` : `${pct(BEAUTY_AT[k - 1])} or more`, pts(m),
        ["plain", "trees", "lamps and benches", "café tables and bunting"][k] ?? "",
      ]) } },
      { p: `Shown on a house as "${WHY.street}". It needs every need met, so it comes after the [[services]].` },
    ],
  },
];
