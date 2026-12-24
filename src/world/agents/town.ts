/**
 * World v2 — the town's traffic: cars and people going about the roads.
 *
 * Nobody wanders aimlessly. Everyone is on a TRIP, from one place to another
 * on the same road network — a door of a building, or a gateway where a road
 * leaves the map — along the cheapest route there. A car drives it in the
 * nearside lane; a person walks it along the kerb. On arrival they go in,
 * or off the map, and somebody else sets out. @see placesOf, routeBetween
 *
 * HOW MANY is the town's size: more buildings, more trips. A road with
 * buildings on it has people on its pavements; a road with gateways at both
 * ends has through traffic even with nothing built on it.
 *
 * DRIVING, as a driver does it:
 *  - up to a cruising speed of its own, and slower into a bend the sharper
 *    the bend is, and to a stop at the end of the trip;
 *  - behind the car in front, never into it: anything in its lane ahead closer
 *    than a car's length and a gap brings it down, to a standstill if need be;
 *  - at a crossing, two cars each waiting on the other is settled by the one
 *    that has been on the road longest going first — the lower id;
 *  - and a car that has sat still a long while with nothing moving creeps on,
 *    so a knot the rules above did not foresee cannot stop the town for good.
 * People keep to the kerb, a pace of their own, and out of the cars' lanes.
 *
 * Nothing here touches the grid. It is live state like the boats, made fresh
 * for every map, and not saved. @see world/boats
 */
import { residentsIn } from "../../game/housing";
import type { Grid } from "../grid";
import { liveCommutes } from "./commute";
import { AI_TRUCK_COLOUR, BUS_COLOUR, halfLength, SHUTTLE_COLOUR, VAN_COLOUR } from "./cars/fleet";
import { HEIGHT_UNIT, HH, HW } from "../iso";
import { BREEDS, CHILD_STEP_M, DOGS, JOGGERS, KIDS, PARENTS, PEDAL_TURN_M, RUN_STEP_M, STEP_TILES } from "./people/people-format";
import { dogFor, HAND_GAP, KEEP, stepDogs, stepWalkers, type Dog } from "./walker-life";
import { KEEP as HAND } from "./lanes/geometry";
import { BUS_TAKE, busArrives, busesOf, warmRoutes, busTrip, kerbAt, queueAt, stepBuses, type BusLeg, type Buses, type Ride } from "./buses";
import { TILES_PER_M } from "./cars/models";
import { groundMode } from "../render/ground-mode";
import { isPaved } from "../roads/mask";
import type { Network } from "../roads/network";
import {
  outward, placesOf, roadHeightAt, routeBetween, walkLine, type Cell, type Place,
} from "./roads";
import {
  buildTraffic, CHANGE_LEN, groupOf, inside, isChange, lightOf, roomToChange, costOf, CHANGE_COST, lineOf, LANE_CLEAR, PATIENT, roadKey, roundTo, routeLanes, spotsAt, spotsUnderWay, stepSignals, walkOn, yieldsTo, zoneOn,
  type Spot, type Traffic,
} from "./lanes/drive";
import { FAR_TURN, pointAt } from "./lanes/geometry";
import { walkBetween, type Kerbside, type Walk } from "./lanes/walk";
import { riderId, shirtOf, SHIRTS } from "./people/cast";
import { aboard, bayNear, carNear, heldBays, kerbOf, PARK_CAP, refile, RESIDENT_SHARE, STAY } from "./parking";
import { BAYS_A_CELL, RING_OF, SETTLE_BUSES, SETTLE_TRAFFIC, buildLaneGraph, lanesSettle, type LaneGraph } from "./lanes/graph";
import { NEIGHBOUR } from "../../iso/dir";
import { structureAt } from "../grid";
import type { Emergency } from "./emergency";

export type Mover = {
  id: number;
  kind: "car" | "person" | "truck" | "bus" | "limo" | "bike";
  /** One of the company's own lorries, out of its yard. @see fleet */
  fleet?: boolean;
  /**
   * WORK, if it is on some: a builder walking to a site or home from it, a
   * builder at work on one, or a load of materials on its way. Movers on a
   * job are not the town's trips: they are counted apart, reported when they
   * arrive, and a builder at work stands where it is. @see world/projects
   */
  job?: { site: number; role: "road-load" | "line-load" | "plant" | "road-plant" | "line-plant" | "site-plant" | "builder" | "home" | "working" | "truck" | "arrive" | "leave" | "moving-in" | "haul" | "haul-back" | "clean-go" | "clean" | "cleaning" | "clean-back" | "leader" | "emergency" | "emergency-back" | "freight" | "oat-milk" | "gritter" | "gritter-back" };
  /**
   * Seconds to stand where it is before going on: a bus at a stop, letting
   * its passengers off. @see world/agents/arrivals
   */
  wait?: number;
  /** The cells of its route, and the line it follows through them. */
  path: Cell[];
  line: Cell[];
  /** Distance along the line at each point of it. */
  at: Float32Array;
  /** How far along it is, and how fast it is going, tiles and tiles a second. */
  s: number;
  speed: number;
  /** The speed it likes to go at. */
  cruise: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Seconds it has stood still. A car stood still this long is gone. @see STALLED */
  stuck: number;
  colour: number;
  /** A phase of its own, for a walker's step. */
  phase: number;
  /**
   * How steeply a vehicle is tilted along its heading, half steps a tile: the
   * road's rise from its tail to its nose. A lorry drawn level on a ramp put
   * one end into the road. @see town-render
   */
  pitch?: number;
  /**
   * SAT ON A BENCH, a walker for a while: where and facing which way, the
   * seat's key, and seconds left. Their place on their line waits for them.
   * @see Seat
   */
  sit?: { x: number; y: number; heading: number; seat: string; left: number };
  /** The bench they last sat on, so they don't sit straight back down on it. */
  sat?: string;
  /** ON THE LANES, a vehicle: its route and where it is on it. @see Drive */
  drive?: Drive;
  /** Taken off the roads without arriving: its way there is gone. */
  gone?: boolean;
  /** NOT ON THE ROAD YET: set off where something stands, it waits out of sight till there is room. @see putOn */
  held?: boolean;
  /** Seconds it has stood rather than drive into another. @see KNOT */
  blocked?: number;
  /** The fastest it may take each point of its line for the bend there, tiles a second. @see bendsOf */
  bends?: Float32Array;
  /** AN EMERGENCY VEHICLE, which; and whether it is on a call, its blue lights on. @see agents/emergency */
  siren?: "police" | "ambulance" | "fire";
  blues?: boolean;
  /**
   * SIDEWAYS off its line, tiles to the right (to the kerb), now and where it
   * is going: pulled in for an emergency vehicle, or one out past them.
   */
  side?: number;
  sideTo?: number;
  /** Pulled in: where along its line it stops. */
  pullAt?: number;
  /**
   * ON FOOT over the pavements: the graph its way was planned on, the
   * crossings on it, the next of them, whether it has stepped out onto that
   * one, and how long it has stood at its kerb. @see walkBetween, mayCross
   */
  walk?: { graph: LaneGraph; crossings: Walk["crossings"]; k: number; on: boolean; waited: number };
  /**
   * PARKED in a bay: which, on which lanes, seconds till it goes (Infinity, a
   * resident's), the door it came to; and, going, where to and how many are
   * still to get in. @see agents/parking
   */
  park?: { bay: number; graph: LaneGraph; stay: number; door?: Place; trip?: Place; boarding: number };
  /**
   * On its way to park: the bay held for it, and the door it is visiting; and once it is turning in, how far short of
   * the bay it began to, `from`. @see PARK_RUN
   */
  bayTo?: { bay: number; door: Place; from?: number };
  /** Walking out to a parked car to go in it: the car. */
  toCar?: number;
  /** WHO THEY ARE for how they look, where it is not themselves: one of a car's people, seen in it and seen on foot the same. @see cast whoOf */
  as?: number;
  /** Just out of a bay, or a stop, still pulling out from the kerb. */
  leaving?: boolean;
  /**
   * HOW FAR IT IS DRAWN TURNED off the way it faces, radians: steering across its lane — out from the kerb, in to a
   * stop, out to get by. Drawn only: turned for real, its box swept whatever was beside it, and the traffic went
   * otherwise (a town's landmarks came a tenth later). @see town-render
   */
  yaw?: number;
  /** A ROUTE BUS on a leg of its route; somebody going by bus; and waiting at the stop for it. @see buses */
  bus?: BusLeg;
  ride?: Ride;
  atStop?: boolean;
  /**
   * ON THE PAVEMENTS, walking with others: whose company they are in and
   * their place in it; how many keep theirs; whose hand they hold; running;
   * a dog on a lead; stood a while, facing which way; and whether they have
   * stopped to talk, or looked in a window, this walk. @see walker-life
   */
  group?: { lead: number; k: number };
  crew?: number;
  hand?: number;
  jog?: boolean;
  dog?: Dog;
  pause?: { left: number; face: number };
  chatted?: boolean;
  browsed?: boolean;
  /** Which figure, when not by a hash of it: a parent, a child, a jogger. @see figureFor */
  look?: string;
  /** The fastest the pavement lets it go this step, and whether someone is coming the other way. */
  cap?: number;
  busy?: boolean;
};

/**
 * A vehicle's way along the lanes: the graph it was planned on, its lanes,
 * where along its line each begins and where it comes onto each, which it is on, the last junction lane
 * it has been let onto, the conflict zones it holds, how long it has waited
 * at a line, and where it is going — to plan again when the roads change.
 */
export type Drive = {
  graph: LaneGraph;
  lanes: number[];
  start: number[];
  /** Where along its line it comes onto each lane: for a change of lane, where it starts across. */
  enter: number[];
  /** Waiting to change onto this lane, for a gap in it. @see mayChange */
  wants?: number;
  k: number;
  let: number;
  claims: { zone: number; lane: number }[];
  waited: number;
  to: Place;
  end: Spot;
  /** When its driver last looked for a better way, and the lane it was on. @see thinkAgain */
  looked?: number;
  lookedOn?: number;
};

/** A place on a bench: which bench and which place on it, where, facing which way. Set by the scene. @see street-props */
export type Seat = { key: string; bench: string; x: number; y: number; heading: number };

export type Town = {
  /**
   * How busy the streets are at this hour, against an ordinary one, and the
   * share of trips that are to work and home. Set by the scene. @see busyness
   */
  busy?: { traffic: number; commute: number };
  /**
   * The culture deck, on the streets: the share working from home, off the
   * roads; Shuttle Bus's buses among the cars; Hire to Fire's moving vans.
   * Set by the scene. @see game/culture
   */
  culture?: { remote: number; shuttle: boolean; vans: boolean };
  /** People out for a stroll, over the town's own: one a home on the finest streets. Set by the scene. @see liveBeauty */
  strollers?: number;
  /** How well the roads grip, 1 dry down to about a half in snow: everything on them goes that much slower. @see world/weather roadGrip */
  grip?: number;
  /** The roads a gritting depot keeps clear, 1 a cell, and how well those grip. Set by the scene. @see world/winter */
  plough?: { w: number; cells: Uint8Array; grip: number };
  /** What each road cell wears, a zebra in bit 4: where walkers have the right of way. Set by the scene. @see roadDressOf */
  dress?: Uint8Array;
  /** The benches' seats, by the cell they are on. Set by the scene. @see seatsByCell */
  seats?: Map<number, Seat[]>;
  /** The lanes, and who holds which junction's zones. Built as the roads change. @see trafficOf */
  traffic?: Traffic;
  /** When anybody last looked for a better way. @see thinkAgain */
  lookedAt?: number;
  /** The grid's revision the lanes were last checked against: unchanged, they stand. @see trafficOf */
  trafficRev?: number;
  /** The traffic everyone driving last planned their way on: another, and they plan again. */
  plannedOn?: Traffic;
  trafficGrid?: Grid;
  /** How many the town wants, and when it was worked out: once a second, not a step. @see wanted */
  want?: { cars: number; people: number; at: number; places: number };
  /** The emergency services: who has been called out to what. @see stepEmergency */
  emergency?: Emergency;
  movers: Mover[];
  /** The cars parked in the bays, each with `park`: off the roads, and drawn with the rest. @see agents/parking */
  parked: Mover[];
  /** The bus routes. @see buses busesOf */
  buses?: Buses;
  /** The frame of the lanes' settling its routes were last worked on in: once a frame. @see warmRoutes */
  warmedAt?: number;
  /** The lanes the residents' cars were last parked for. */
  residentsFor?: LaneGraph;
  /** Movers on a job that arrived since the last look. @see stepWorks */
  arrived: Mover[];
  /** Loads being put on the company's lorries in its yards. @see fleet */
  yard: import("../fleet/fleet").YardLoad[];
  /** The company's lorries, each one always somewhere; and the vehicles driving off the road. @see fleet, legs */
  fleet: import("../fleet/fleet").FleetLorry[];
  legs: import("../fleet/legs").Leg[];
  next: number;
  t: number;
  places: Place[];
  /** The grid revision the places were found at. */
  placesAt: number;
  untilCar: number;
  untilPerson: number;
  /** A small random sequence of its own, so a town is the same every time. */
  seed: number;
};

export const createTown = (): Town => ({
  movers: [], parked: [], arrived: [], yard: [], fleet: [], legs: [], next: 1, t: 0, places: [], placesAt: -1, untilCar: 0, untilPerson: 0, seed: 0x2f6e2b1,
});

/** A person's leg, half steps long, and how far it swings either side of straight down. */
export const LEG = 0.5;
/** A tile along the ground in half steps' height, on the screen: so a swing can be put in either. */
export const HALF_STEP_IN_TILES = HEIGHT_UNIT / Math.hypot(HW, HH);
/**
 * Tiles a person covers in one step: a real one. Their phase goes on by π a
 * step, so the feet keep pace with the ground and do not skate; the drawn
 * person's legs swing just far enough to reach it. @see town-render, STEP_M
 */
export const STRIDE = STEP_TILES;
export const SWING = Math.asin(STRIDE / (2 * LEG * HALF_STEP_IN_TILES));

/**
 * COMPANY ON FOOT: the shares of walkers out for a run, with a dog, with a
 * child by the hand, and with one or two others; and how much faster a
 * jogger goes. @see companyFor, walker-life
 */
const JOG_SHARE = 0.06, DOG_SHARE = 0.08, KID_SHARE = 0.07, PAIR_SHARE = 0.16, THREE_SHARE = 0.05;
const JOG_PACE = 2.2;
const RUN_STEP_TILES = RUN_STEP_M * TILES_PER_M, CHILD_STEP_TILES = CHILD_STEP_M * TILES_PER_M;
/**
 * PULLING OUT from the kerb: no faster than this, tiles a second, while still
 * further than `KERB_CLEAR` to the right of its lane — so its nose does not clip the car
 * parked in front of it.
 */
const PULL_OUT_SPEED = 0.25, KERB_CLEAR = 0.1;
/**
 * PARKING AS A DRIVER DOES: in nose first along an S, facing along it, over `PARK_RUN` tiles where the bay behind is
 * empty. Where it is taken — a gap not much longer than the car — in across once its tail is past the car behind, as
 * before, but turned in as it rolls; and stood alongside, eased in stern first, its nose out by up to `TUCK_TURN`
 * radians and straightened as it settles. (Swung in on an S there, its tail swept the car behind; backed in from further
 * on, it held up a town's traffic.) And out, turned out as it goes. @see STEER_MAX
 */
const PARK_RUN = 0.9, TUCK_TURN = 0.26;
/** The S: how far across, of the way, `u` of the way along; and how fast it goes across, there. */
const ease = (u: number) => u * u * (3 - 2 * u), easeSlope = (u: number) => 6 * u * (1 - u);
/** How far a car turns to the side as it moves across its lane, at most: the slope of its line. */
const STEER_MAX = 0.35;
/** How far short of its stop a bus starts to pull in, tiles. */
const STOP_IN = 1.1;
/** How fast a walker steps to the side, tiles a second. */
const WALK_SIDE_RATE = 0.15;

/** At most this many cars and people. */
export const MAX_CARS = 80;
export const MAX_PEOPLE = 120;
/**
 * People living on the map to a car on its roads: cars follow the headcount,
 * not how many buildings it is spread over. People a building brings, and
 * cars a road out of the map does.
 */
export const RESIDENTS_PER_CAR = 4;
const PEOPLE_PER_BUILDING = 2;
const CARS_FOR_GATEWAYS = 3;
/** Seconds between setting one more off, while there are fewer than there should be. */
const CAR_EVERY = 0.4;
const PERSON_EVERY = 0.3;

/**
 * THE CAPS IN FORCE: the game's, unless a stress scene raises them — the
 * `bigtown` fixture with `?crowd=N`, to measure a town far busier than any
 * the game fields. `every` divides the time between setting off, so a crowd
 * arrives in seconds rather than minutes. @see seedFixtureCompany
 */
export const townCaps = { cars: MAX_CARS, people: MAX_PEOPLE, every: 1 };
export function setTownCaps(c: Partial<typeof townCaps>) { Object.assign(townCaps, c); }

/** Cruising speeds, tiles a second, and how much they vary one to the next. */
const CAR_CRUISE = 1.6;
const TRUCK_CRUISE = 1.15;
const TRUCK_COLOUR = 0xd98c2b;
export const BUS_CRUISE = 1.2;
const LIMO_CRUISE = 1.45;
const LIMO_COLOUR = 0x17181c;
export { AI_TRUCK_COLOUR, VAN_COLOUR };
/** The share of the town's car trips Shuttle Bus's buses take. */
const SHUTTLE_SHARE = 0.12;
/** The share of the town's car trips Hire to Fire's moving vans take. */
const VAN_SHARE = 0.12;
const PERSON_CRUISE = 0.45;
/**
 * CYCLISTS: the share of the town's car trips taken on a bike, how fast they
 * ride against a car's cruise, and how far toward the kerb from the lane's
 * middle. Cars queue behind them; nobody overtakes.
 */
const BIKE_SHARE = 0.1;
const BIKE_CRUISE = CAR_CRUISE * 0.65;
const BIKE_SIDE = 0.07;
const SPREAD = 0.2;
/** Tiles a second squared: a walker's, and a driver's sums of whether it can stop. */
const ACCEL = 2.5;
const BRAKE = 4;
/**
 * HOW A DRIVER FOLLOWS (the Intelligent Driver Model): the time it keeps
 * behind the car in front, s; how hard it pulls away and how hard it likes to
 * brake, tiles a second squared; and the hardest it ever brakes — the cap
 * that makes sure nobody runs into anybody. @see follow
 */
const HEADWAY = 0.7;
const IDM_A = 2.2;
const IDM_B = 3;
const HARD = 6;
/**
 * The gap a car keeps to the one in front, nose to tail, tiles, on top of
 * half of each one's length: by their models, so a bus keeps a bus's room.
 * Two cars of the old box's length, 0.38 tiles, kept 0.5 middle to middle.
 * @see cars/fleet.ts
 */
const GAP = 0.12;
const spacing = (m: Mover, o: Mover) => halfLength(m) + halfLength(o) + GAP;
/**
 * Seconds a vehicle stands still before it is taken off the road: a knot the
 * junction rules did not foresee comes undone, and nobody drives through
 * anybody to undo it.
 */
const STALLED = 45;
/** Seconds a vehicle stands rather than drive into another before it is taken to be in a knot, and edges by. */
const KNOT = 3;
/** How far into each other two outlines may come before it counts — a share of their size: a hair, past what can be seen. */
const OVERLAP_PAD = -0.08;
/** Longer than this, half a length, tiles, a vehicle swings wide turning into a street a cell wide; and how far back, in its half lengths, it swings. */
const LONG = 0.3;
const TURN_SWING = 2.2;

/**
 * HELD BACK FROM THE END of a street a cell wide while a long vehicle turns
 * into the other way of it, or just in: it swings over the end of this one.
 * Where along lane `L` to stop, or null.
 */
function swingOf(T: Traffic, now: ReturnType<typeof trafficNow>, L: number): number | null {
  const G = T.G, opp = G.lanes[L].opposite;
  if (opp === undefined) return null;
  let back = 0;
  for (const P of T.into.get(opp) ?? []) {
    if (!inside(G.lanes[P])) continue;
    for (const o of now.on.get(P) ?? []) back = Math.max(back, halfLength(o.m) > LONG ? TURN_SWING * halfLength(o.m) : 0);
  }
  for (const o of now.on.get(opp) ?? []) if (halfLength(o.m) > LONG && o.s < 2 * halfLength(o.m) && o.m.speed > 0.1) back = Math.max(back, TURN_SWING * halfLength(o.m));
  return back ? G.lanes[L].len - back : null;
}

/** How far short of a junction's edge a car waiting there stops, nose to edge, tiles. */
const STOP_BACK = 0.12;
/** How far along its way a driver looks for the car in front, tiles. */
const FOLLOW = 2.5;
/**
 * GETTING OUT OF THE WAY: how far ahead of an emergency vehicle the cars in
 * its lane pull in, how far to the kerb, and how far out it goes to pass,
 * tiles; how fast anyone moves sideways, tiles a second. Only on a road two
 * cells wide or more, one lane each way: a narrow one has no room to pass.
 */
const PULL_AHEAD = 4;
const PULL_IN = 0.26;
const PASS_OUT = -0.2;
const SIDE_RATE = 0.5;
/** How fast a vehicle moves back in from toward the middle once done getting by, tiles a second. */
const BACK_IN_RATE = 1.2;
/** Pulled in this far, a car is out of an emergency vehicle's way. */
const PULLED = 0.12;
const pulled = (m: Mover) => (m.side ?? 0) > PULLED;
/** Which way a mover's `side` is measured: toward the kerb for what drives — the side traffic keeps to — and to a walker's own right. */
export const handOf = (m: { kind: string }) => (m.kind === "person" ? 1 : HAND);
/** Standing where it stopped a while: an emergency vehicle at the scene, a bus at a stop. */
const standing = (m: Mover) => (m.wait ?? 0) > 0;
/**
 * Whether a vehicle goes by another pulled in at the kerb rather than stop
 * behind it: one on a call by anybody pulled in for it, anybody by one
 * standing there — from out in the lane, not at the kerb itself; and not one
 * on a call by another of its own call at the scene.
 */
const passes = (m: Mover, o: Mover) =>
  ((pulled(o) && !pulled(m) && (m.blues || standing(o))) || (!!m.blues && o.pullAt !== undefined && o.speed < 0.05 && (m.side ?? 0) < PASS_OUT / 2))
  && !(m.blues && o.siren && standing(o) && o.job?.site === m.job?.site);
/** How near a junction an emergency vehicle has every other car there wait for it, tiles. */
const BLUES_NEAR = 4;

/** A trip's ends at least this far apart, tiles along the axes. */
const MIN_TRIP = 3;
/**
 * Nearer than this to where it would start, a car already there holds the
 * next back: a car's stopping distance from a cruise and its gap, so one
 * pulling out of a door cannot appear under the nose of one coming down the
 * lane too fast to stop for it.
 */
const START_CLEAR = 1;
const ON_FOOT_CLEAR = 0.6;
/** The least of their pace anybody keeps up out on a crossing. */
const KEEP_ON = 0.6;
/** How far short of a street lane's end a trip to there stops, tiles: clear of the junction. */
const GOAL_BACK = 0.5;
/** How far beyond the rim a car going off the map drives before it is gone. */
const OFF_MAP = 0.7;

/** Car paint, as often as it is on real roads: mostly white, black, grey and silver. */
const CAR_COLOURS = ([
  [0xf2f0ea, 14], [0xe4e6e3, 6], [0x26282b, 12], [0x3b3e42, 5], [0x7c8691, 9], [0x5a6068, 5], [0xb8bec4, 10],
  [0x2e6fb5, 5], [0x1f3a66, 4], [0x7fa6c9, 1], [0xc0392b, 6], [0x7a1f24, 2], [0x3f8f4f, 1], [0x24452f, 1],
  [0xcdbb98, 2], [0x6b4a32, 1], [0xe8b931, 1], [0xe0702a, 1],
] as const).flatMap(([c, n]) => Array<number>(n).fill(c));

/** A number in [0, 1), the next in the town's own sequence. */
function rand(t: Town): number {
  t.seed = (t.seed + 0x6d2b79f5) | 0;
  let r = Math.imul(t.seed ^ (t.seed >>> 15), 1 | t.seed);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(t: Town, list: readonly T[]) => list[Math.floor(rand(t) * list.length)];

/** Where along a line a distance is, and which way the line goes there. */
export function along(m: Mover, s: number) {
  const { line, at } = m;
  if (line.length === 1) return { x: line[0].x, y: line[0].y, dx: 1, dy: 0 };
  let k = 1;
  while (k < line.length - 1 && at[k] < s) k++;
  const a = line[k - 1], b = line[k];
  const len = at[k] - at[k - 1] || 1;
  const f = Math.max(0, Math.min(1, (s - at[k - 1]) / len));
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len };
}

/** Set off on a trip, or null if there is no way there. */
/** Cars and trucks: they drive, keep right and keep their distance. */
const drives = (m: { kind: Mover["kind"] }) => m.kind !== "person";

export function setOff(t: Town, g: Grid, kind: Mover["kind"], from: Place | Kerbside, to: Place | Kerbside, colour?: number, after?: Mover, spots?: { start?: Spot; goal?: Spot }): Mover | null {
  let path: Cell[], line: Cell[], drive: Drive | undefined, walk: Mover["walk"];
  if (kind !== "person") {
    if (from.kind === "kerb" || to.kind === "kerb") return null;
    const way = driveWay(t, g, from, to, after, undefined, spots, undefined, kind);
    if (!way) return null;
    ({ path, line, drive } = way);
  } else {
    // OVER THE PAVEMENTS, crossing where they are crossed — or, where they
    // do not join, along the kerb lines as before.
    const T = trafficOf(t, g);
    const w = walkBetween(T.G, g, from, to);
    let shift = 0;
    if (w) {
      line = w.pts.slice();
      path = cellsOf(g, line);
      walk = { graph: T.G, crossings: w.crossings, k: 0, on: false, waited: 0 };
    } else {
      if (from.kind === "kerb" || to.kind === "kerb") return null;
      const p = routeBetween(g, from, to, false);
      if (!p || p.length < 2) return null;
      path = p;
      line = walkLine(g, path, (rand(t) - 0.5) * 0.08);
    }
    // OFF THE MAP AND ON AGAIN: a trip from a gateway comes in from beyond the
    // rim, and one to a gateway walks on past it.
    if (from.kind === "gateway") {
      const o = outward(g, from);
      line.unshift({ x: line[0].x + o.x * OFF_MAP, y: line[0].y + o.y * OFF_MAP });
      shift = OFF_MAP;
    }
    if (to.kind === "gateway") {
      const o = outward(g, to), end = line[line.length - 1];
      line.push({ x: end.x + o.x * OFF_MAP, y: end.y + o.y * OFF_MAP });
    }
    if (walk && shift) walk.crossings = walk.crossings.map((x) => ({ ...x, s0: x.s0 + shift, s1: x.s1 + shift }));
  }
  // (No step of no length: a way has a heading at every point.)
  line = line.filter((p, k) => k === 0 || Math.hypot(p.x - line[k - 1].x, p.y - line[k - 1].y) > 1e-6);
  if (line.length < 2) return null;
  const at = new Float32Array(line.length);
  for (let k = 1; k < line.length; k++) at[k] = at[k - 1] + Math.hypot(line[k].x - line[k - 1].x, line[k].y - line[k - 1].y);
  const base = kind === "car" ? CAR_CRUISE : kind === "truck" ? TRUCK_CRUISE : kind === "bus" ? BUS_CRUISE
    : kind === "limo" ? LIMO_CRUISE : kind === "bike" ? BIKE_CRUISE : PERSON_CRUISE;
  const m: Mover = {
    id: t.next++, kind, path, line, at, s: 0, speed: 0,
    cruise: base * (1 + (rand(t) - 0.5) * 2 * SPREAD),
    x: line[0].x, y: line[0].y, z: roadHeightAt(g, line[0].x, line[0].y), heading: 0,
    stuck: 0,
    colour: colour ?? (kind === "truck" ? TRUCK_COLOUR : kind === "bus" ? BUS_COLOUR : kind === "limo" ? LIMO_COLOUR
      : pick(t, kind === "car" ? CAR_COLOURS : SHIRTS)),
    ...(kind === "bike" ? { side: BIKE_SIDE, sideTo: BIKE_SIDE } : {}),
    phase: rand(t) * Math.PI * 2,
    ...(drive ? { drive } : {}),
  };
  if (walk) {
    m.walk = walk;
    // Not single file: each a little in or out of the pavement's middle.
    m.side = m.sideTo = (rand(t) - 0.5) * 0.06;
  }
  const p = along(m, 0);
  m.heading = after ? after.heading : Math.atan2(p.dy, p.dx);
  return m;
}

/** How long a frame spends on the bus routes along a map's new lanes, ms. @see warmRoutes */
const ROUTES_MS = 1.5;
let keyed: { g: Grid | null; rev: number; key: string } = { g: null, rev: -1, key: "" };
/** The lanes, built for the roads as they are now. */
export function trafficOf(t: Town, g: Grid): Traffic {
  // Nothing edited, nothing to hash: a step asks a few times. @see Grid.rev
  if (t.traffic && t.trafficRev === g.rev && t.trafficGrid === g) return t.traffic;
  // (The roads' key once for each state of the map: held, the traffic is asked for several times a frame.)
  if (keyed.g !== g || keyed.rev !== g.rev) keyed = { g, rev: g.rev, key: roadKey(g) };
  const key = keyed.key;
  // (While the map's new lanes are still being built, and a frame or two after, the traffic it had: asked again
  // each time till they are. The frame before it takes them up, the bus routes along them. @see lanesSettle)
  if (t.traffic && t.traffic.key !== key) {
    const settle = lanesSettle(g);
    if (settle <= SETTLE_BUSES && settle > SETTLE_TRAFFIC && t.warmedAt !== settle) { t.warmedAt = settle; warmRoutes(buildLaneGraph(g), t.places, ROUTES_MS); }
    if (settle > SETTLE_TRAFFIC) return t.traffic;
  }
  if (!t.traffic || t.traffic.key !== key) t.traffic = buildTraffic(g, key);
  t.trafficRev = g.rev;
  t.trafficGrid = g;
  return t.traffic;
}

/**
 * A VEHICLE'S WAY from one place to another along the lanes: its line, the
 * cells it crosses, and its route — or null if there is none. From beyond the
 * rim it comes on along the lane in, and to beyond it drives on off it. One
 * going on from where another stopped — a bus from stop to stop — starts
 * where that one ended. Planned from where it is, `at`, when the roads change.
 */
function driveWay(t: Town, g: Grid, from: Place, to: Place, after?: Mover, at?: { x: number; y: number; heading: number }, spots?: { start?: Spot; goal?: Spot }, under?: { than: number; over: number; load: (lane: number, to?: number) => number; stay?: boolean }, kind?: Mover["kind"]) {
  const T = trafficOf(t, g);
  const prior = spots?.start ? [spots.start] : after?.drive && after.drive.graph === T.G ? [after.drive.end] : null;
  const near = at && !prior ? spotsUnderWay(T, at) : [];
  let starts = prior ?? (near.length ? near : spotsAt(T, g, at ?? from, !at && from.kind === "gateway" ? "start" : null));
  if (at && !near.length) {
    // Planned again under way: the lanes going the way it is facing.
    const ahead = starts.filter((sp) => {
      const l = T.G.lanes[sp.lane], k = Math.min(l.pts.length - 1, 1);
      const h = { x: l.pts[k].x - l.pts[0].x, y: l.pts[k].y - l.pts[0].y };
      return h.x * Math.cos(at.heading) + h.y * Math.sin(at.heading) > 0;
    });
    if (ahead.length) starts = ahead;
  }
  // Not from the very end of a lane: already at a junction's line, with no room to stop at it.
  const all = starts, roomy = starts.filter((sp) => T.G.lanes[sp.lane].len - sp.s > 0.6);
  if (roomy.length) starts = roomy;
  // (Not to the very end of a street's lane either: stopped there, its nose would be out in the junction.)
  const goals = spots?.goal ? [spots.goal] : spotsAt(T, g, to, to.kind === "gateway" ? "end" : null).map((sp) => {
    const l = T.G.lanes[sp.lane];
    return l.kind === "street" && !l.sink ? { lane: sp.lane, s: Math.min(sp.s, Math.max(l.len / 2, l.len - GOAL_BACK)) } : sp;
  });
  // (Unless that is the only way there: from a gate beside a junction, the lane with room may only lead away.)
  // ROUND THE TRAFFIC as it stands, and in the emptier of the lanes there is a choice of. @see loadOf
  // (Not a bus: it keeps to the lane it ever had. Across to an inner lane and back, it was slow onto roundabouts.)
  const load = under?.load ?? (kind === "bus" ? undefined : loadOf(t, T)), cost = { c: Infinity };
  const r = routeLanes(T.G, starts, goals, undefined, load, cost, under?.stay) ?? (starts.length < all.length ? routeLanes(T.G, all, goals, undefined, load, cost) : null);
  if (!r) return null;
  // (Under way: only if it is worth it.)
  if (under && cost.c >= under.than) return null;
  const { pts, start, enter } = lineOf(T.G, r, under?.over);
  if (pts.length < 2) return null;
  const line: Cell[] = pts.slice();
  let shift = 0;
  if (!at && !prior && from.kind === "gateway") {
    const h = norm2(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    line.unshift({ x: pts[0].x - h.x * OFF_MAP, y: pts[0].y - h.y * OFF_MAP });
    shift = OFF_MAP;
  }
  // UNDER WAY: from where it is, eased onto the lane it goes on along — not
  // put down on it, wherever it is.
  if (at) {
    const d = Math.hypot(pts[0].x - at.x, pts[0].y - at.y);
    if (d > 0.02) {
      // An S across: out along the way it faces, in along the lane.
      const h1 = norm2(pts[1].x - pts[0].x, pts[1].y - pts[0].y), k = d / 3;
      const c0 = { x: at.x + Math.cos(at.heading) * k, y: at.y + Math.sin(at.heading) * k }, c1 = { x: pts[0].x - h1.x * k, y: pts[0].y - h1.y * k };
      const join: Cell[] = [];
      for (let i = 0; i < 6; i++) {
        const f = i / 6, u = 1 - f;
        join.push({ x: u * u * u * at.x + 3 * u * u * f * c0.x + 3 * u * f * f * c1.x + f * f * f * pts[0].x, y: u * u * u * at.y + 3 * u * u * f * c0.y + 3 * u * f * f * c1.y + f * f * f * pts[0].y });
      }
      line.unshift(...join);
      for (let i = 0; i < join.length; i++) { const b = join[i + 1] ?? pts[0]; shift += Math.hypot(b.x - join[i].x, b.y - join[i].y); }
    }
  }
  if (to.kind === "gateway") {
    const n = pts.length, h = norm2(pts[n - 1].x - pts[n - 2].x, pts[n - 1].y - pts[n - 2].y);
    line.push({ x: pts[n - 1].x + h.x * OFF_MAP, y: pts[n - 1].y + h.y * OFF_MAP });
  }
  const path = cellsOf(g, line);
  const drive: Drive = {
    graph: T.G, lanes: r.lanes, start: start.map((s) => s + shift), enter: enter.map((s) => s + shift), k: 0, let: 0, claims: [], waited: 0, to,
    end: { lane: r.lanes[r.lanes.length - 1], s: r.s1 },
  };
  return { path, line, drive };
}

/** The cells a line crosses, for the road going from under it. */
function cellsOf(g: Grid, line: readonly Cell[]): Cell[] {
  const path: Cell[] = [];
  for (const p of line) {
    const c = { x: Math.min(g.w - 1, Math.max(0, Math.round(p.x))), y: Math.min(g.h - 1, Math.max(0, Math.round(p.y))) };
    const last = path[path.length - 1];
    if (!last || last.x !== c.x || last.y !== c.y) path.push(c);
  }
  if (path.length < 2) path.push(path[0]);
  return path;
}

const norm2 = (x: number, y: number) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };

/** A trip's two ends: on one network, far enough apart, and with a door at one end at least for a person. */
function tripFor(t: Town, kind: Mover["kind"]): [Place, Place] | null {
  const places = t.places;
  if (places.length < 2) return null;
  for (let tries = 0; tries < 8; tries++) {
    const open = places.filter((p) => !p.building);
    const from = pick(t, kind === "person" ? open.filter((p) => p.kind === "door") : open);
    if (!from) return null;
    const ends = places.filter((p) => p !== from && p.net === from.net && !p.building
      && Math.abs(p.x - from.x) + Math.abs(p.y - from.y) >= MIN_TRIP);
    if (ends.length) return [from, pick(t, ends)];
  }
  return null;
}

/**
 * A COMMUTE, as a trip: someone from a house with people in it to the
 * workplace they go to, or home again — on foot if it is near, in a car if it
 * is not. Null when there is no such trip to make, or the kind does not suit:
 * a long way is not walked, nor a short one driven. @see liveCommutes
 */
function commuteTrip(t: Town, g: Grid, net: Network, kind: Mover["kind"]): [Place, Place] | null {
  const commutes = liveCommutes(g, net);
  const doors = new Map<number, Place>();
  for (const p of t.places) if (p.kind === "door" && p.structure !== undefined && !p.building) doors.set(p.structure, p);
  const trips: [Place, Place][] = [];
  for (const [house, c] of commutes) {
    if (c.to === null || c.tiles === null || c.tiles < MIN_TRIP) continue;
    if ((kind === "person") !== (c.tiles <= WALK_TO_WORK)) continue;
    const s = g.structures.get(house);
    if (!s || !residentsIn(s)) continue;
    const home = doors.get(house), work = doors.get(c.to);
    if (home && work) trips.push([home, work]);
  }
  if (!trips.length) return null;
  const [home, work] = pick(t, trips);
  return rand(t) < 0.5 ? [home, work] : [work, home];
}
/** Of the town's trips, the share that are people going to work or home; and the farthest anyone walks there, tiles. */
const COMMUTE_SHARE = 0.6;
/** Seconds between counting how many the town wants. */
const WANT_EVERY = 1;
const WALK_TO_WORK = 12;

/** How many cars and people a town this size has: cars by who lives at its doors. @see RESIDENTS_PER_CAR */
export function wanted(places: readonly Place[], g: Grid): { cars: number; people: number } {
  const doors = places.filter((p) => p.kind === "door").length;
  const gateways = places.length - doors;
  if (places.length < 2) return { cars: 0, people: 0 };
  let residents = 0;
  for (const p of places) {
    const s = p.kind === "door" && p.structure !== undefined ? g.structures.get(p.structure) : undefined;
    if (s) residents += residentsIn(s);
  }
  return {
    cars: Math.min(townCaps.cars, Math.round(residents / RESIDENTS_PER_CAR + (gateways >= 2 ? CARS_FOR_GATEWAYS : 0))),
    people: doors ? Math.min(townCaps.people, Math.round(doors * PEOPLE_PER_BUILDING)) : 0,
  };
}

/**
 * THE TRAFFIC, a step: who is on which lane and how far along, who is about
 * to be let onto which junction lane, and the zones let go by those past them.
 */
type Onto = { m: Mover; s: number };
function trafficNow(T: Traffic, cars: readonly Mover[], walkers: readonly Mover[] = [], parkedCars: readonly Mover[] = []) {
  // PARKED, in the bays: each lane's, in order along it.
  const parked = new Map<number, { m: Mover; s: number }[]>(), taken = new Set<number>();
  for (const c of parkedCars) {
    const b = c.park && c.park.graph === T.G ? T.G.bays[c.park.bay] : undefined;
    if (!b) continue;
    taken.add(b.id);
    const list = parked.get(b.lane), e = { m: c, s: b.s };
    if (list) list.push(e); else parked.set(b.lane, [e]);
  }
  for (const list of parked.values()) list.sort((a, b) => a.s - b.s);
  // ON FOOT AT THE CROSSINGS: who is out on one, who waits at its kerb.
  const foot = { on: new Map<number, Mover[]>(), waiting: new Set<number>(), patient: new Set<number>() };
  for (const m of walkers) {
    const w = m.walk;
    // (One at work, or at a bus stop, is not crossing anything, though the last of the way there was over a crossing: a builder
    // put to work at its kerb was out on it for as long as the job took, and the road stood shut.)
    if (!w || w.graph !== T.G || m.sit || m.atStop || atWork(m)) continue;
    const x = w.crossings[w.k];
    // (Nor one stood talking at the kerb: the traffic waited for the end of it.)
    if (!x || (m.pause && m.s < x.s0)) continue;
    // (Out on it from when they make up their mind to go: the last steps to the kerb too.)
    if (w.on) { const l = foot.on.get(x.c); if (l) l.push(m); else foot.on.set(x.c, [m]); }
    else if (!((m.wait ?? 0) > 0) && x.s0 - m.s < KERB_LOOK) { foot.waiting.add(x.c); if (w.waited > WALK_PATIENT && !T.signals.has(T.G.crossings[x.c].junction)) foot.patient.add(x.c); }
  }
  const on = new Map<number, Onto[]>();
  const coming = new Map<number, { m: Mover; d: number }[]>();
  const blues: Mover[] = [];
  for (const m of cars) {
    const d = m.drive;
    if (!d || d.graph !== T.G) continue;
    if (m.blues) blues.push(m);
    // On to the next lane past where it begins — into a junction only once let in.
    while (d.k + 1 < d.lanes.length && m.s >= d.enter[d.k + 1] && (d.let > d.k || !inside(T.G.lanes[d.lanes[d.k + 1]]) || inside(T.G.lanes[d.lanes[d.k]]))) d.k++;
    // LET IN AND STILL WAITING at its line — held up by something on the far
    // side the rules did not see coming: it gives its place back.
    if (d.let > d.k && m.stuck > 3) { letGo(T, m, true); d.let = d.k; }
    const lane = d.lanes[d.k];
    const list = on.get(lane);
    // (One to back into its bay is, to whoever comes behind, where it is going: they stop short of it, not under it.)
    const o = { m, s: m.s - d.start[d.k] };
    if (list) list.push(o); else on.set(lane, [o]);
    // GOING ACROSS: on both lanes, till it is clear of the one it left.
    if (d.k > 0 && m.s < d.enter[d.k] + CHANGE_LEN + halfLength(m) && isChange(T.G, d.lanes[d.k - 1], lane)) {
      const was = d.lanes[d.k - 1], o2 = { m, s: m.s - d.start[d.k - 1] }, l2 = on.get(was);
      if (l2) l2.push(o2); else on.set(was, [o2]);
    }
    const q = d.k + 1;
    if (q < d.lanes.length && d.let < q && inside(T.G.lanes[d.lanes[q]])) {
      const c = coming.get(d.lanes[q]);
      const e = { m, d: d.start[q] - m.s };
      if (c) c.push(e); else coming.set(d.lanes[q], [e]);
    }
    letGo(T, m, false);
  }
  return { on, coming, blues, foot, parked, taken };
}

/** What each car on a lane costs a way along it, tiles of road: one moving, and as much again the slower it goes; one stood in a queue is a car's wait at the line. */
const LOAD_MOVING = 0.35, LOAD_STOOD = 2.2;
/** How much better another way must be to change to it under way, tiles; seconds between a vehicle's looks, and between anybody's. */
const WORTH = 2, LOOK_EVERY = 2.5, LOOKS_GAP = 0.1;
/** Seconds a vehicle stands waiting for a gap to change lane before it goes on without. */
const CHANGE_PATIENCE = 4;
/** The traffic on each lane, as of a moment ago: where along it each is, and what it costs whoever comes after. @see loadOf */
type Loads = { at: number; G: LaneGraph; on: Map<number, { id: number; s: number; w: number }[]> };
const loadsKept = new WeakMap<Town, Loads>();
function loadsNow(t: Town, T: Traffic): Loads {
  const was = loadsKept.get(t);
  if (was && was.G === T.G && t.t - was.at < 0.5 && t.t >= was.at) return was;
  const on: Loads["on"] = new Map();
  for (const m of t.movers) {
    const d = m.drive;
    if (!d || d.graph !== T.G) continue;
    // (One stood at a stop, or at work, is not in a queue: it is got round or waited for as it ever was.)
    const slow = 1 - Math.min(1, m.speed / (m.cruise * 0.6)), e = { id: m.id, s: m.s - d.start[d.k], w: LOAD_MOVING + LOAD_STOOD * slow };
    const list = on.get(d.lanes[d.k]);
    if (list) list.push(e); else on.set(d.lanes[d.k], [e]);
  }
  const now = { at: t.t, G: T.G, on };
  loadsKept.set(t, now);
  return now;
}
/** What the traffic adds to a way along a lane, or as far along it as a point. `me`, one already on it, or on one beside it: only what is ahead of it counts. @see routeLanes */
function loadOf(t: Town, T: Traffic, me?: { id: number; lanes: ReadonlySet<number>; s: number }): (lane: number, to?: number) => number {
  const { on } = loadsNow(t, T);
  return (lane, to = Infinity) => {
    const list = on.get(lane);
    if (!list) return 0;
    const from = me?.lanes.has(lane) ? me.s : -Infinity;
    let c = 0;
    for (const o of list) if (o.id !== me?.id && o.s > from && o.s <= to) c += o.w;
    return c;
  };
}

/** What a way costs from `s0` along its first lane to `s1` along its last, as {@link routeLanes} counts it. */
function wayCost(G: LaneGraph, lanes: readonly number[], s0: number, s1: number, load: (lane: number, to?: number) => number): number {
  let c = 0;
  lanes.forEach((id, k) => {
    const l = G.lanes[id], last = k === lanes.length - 1, next = lanes[k + 1];
    // (A change of lane: the road is the one road, counted on the lane changed out of.)
    const across = k > 0 && isChange(G, lanes[k - 1], id);
    if (k > 0 && !across) c += costOf(l);
    if (across) c += CHANGE_COST;
    if (next !== undefined && isChange(G, id, next)) { c += l.len - (k ? 0 : s0); return; }
    c += (across ? 0 : (last ? s1 : l.len) - (k ? 0 : s0)) + load(id, last ? s1 : undefined);
  });
  return c;
}

/**
 * THINKING AGAIN, UNDER WAY: on a street of more than one lane each way, behind a slower car or a queue — and, on
 * any, held up — a driver looks whether the lane beside, or another way altogether, is now so much the better as to be
 * worth changing to. The lane was chosen when it set off, by the map alone, and kept: on a road of two lanes
 * the whole town drove in one. One driver looks at a time, a few times a second in all.
 *
 * ITS WAY IS LAID AGAIN from just where it is on its lane, so it neither jumps nor turns; and not while it is part way
 * across, in or let into a junction, at its stop or its bay, or on a call.
 */
function thinkAgain(t: Town, g: Grid, T: Traffic, cars: readonly Mover[], now: ReturnType<typeof trafficNow>): void {
  if (t.t - (t.lookedAt ?? 0) < LOOKS_GAP) return;
  let who: Mover | null = null, giveUp = false;
  for (const m of cars) {
    const d = m.drive;
    // WAITED LONG ENOUGH TO CHANGE LANE, stood in its own in front of everybody: it goes on in the one it is in, and
    // round by another way. (Two waiting each for the other's lane stood there for good, and the road behind them.)
    if (d && d.graph === T.G && !m.bus && !m.siren && !d.claims.length && d.wants !== undefined && m.stuck > CHANGE_PATIENCE && d.let <= d.k && !m.wait && !m.leaving && m.pullAt === undefined && !m.gone && T.G.lanes[d.lanes[d.k]].kind === "street" && !(d.k > 0 && m.s < d.enter[d.k] + (isChange(T.G, d.lanes[d.k - 1], d.lanes[d.k]) ? CHANGE_LEN : halfLength(m))) && t.t - (d.looked ?? -Infinity) >= LOOK_EVERY) { who = m; giveUp = true; break; }
    if (!d || d.graph !== T.G || m.bus || m.siren || m.bayTo || m.leaving || m.wait || m.pullAt !== undefined || m.gone || d.claims.length || d.let > d.k) continue;
    const l = T.G.lanes[d.lanes[d.k]], s = m.s - d.start[d.k];
    if (l.kind !== "street" || s < 0.3 || d.k === 0 && m.s < 0.5 || t.t - (d.looked ?? -Infinity) < LOOK_EVERY) continue;
    // (Part way across from the lane beside, its tail in it still.)
    if (d.k > 0 && isChange(T.G, d.lanes[d.k - 1], d.lanes[d.k]) && m.s < d.enter[d.k] + CHANGE_LEN + 2 * halfLength(m)) continue;
    // (Out of the junction behind altogether; and with road enough to change.)
    if (d.k > 0 && m.s < d.enter[d.k] + halfLength(m) + 0.2) continue;
    if (!roomToChange(l, s) || m.at[m.at.length - 1] - m.s < 4) continue;
    // Held up, or come onto a road with a choice of lanes, or with a change of lane to make.
    const due = d.k + 1 < d.lanes.length && isChange(T.G, d.lanes[d.k], d.lanes[d.k + 1]);
    if (!due && m.speed > 0.75 * m.cruise && (!l.beside || d.looked !== undefined && d.lookedOn === d.lanes[d.k])) continue;
    if (!who || (d.looked ?? -1) < (who.drive!.looked ?? -1)) who = m;
  }
  if (!who) return;
  t.lookedAt = t.t;
  const m = who, d = m.drive!, lane = d.lanes[d.k], s = m.s - d.start[d.k], G = T.G;
  d.looked = t.t; d.lookedOn = lane;
  if (giveUp) {
    const load = loadOf(t, T), way = driveWay(t, g, d.to, d.to, undefined, undefined, { start: { lane, s }, ...(m.bayTo ? { goal: d.end } : {}) }, { than: Infinity, over: 0, load, stay: true });
    if (way) takeWay(m, way);
    return;
  }
  const mine = new Set<number>([lane]);
  for (const id of mine) for (const b of G.lanes[id].beside ?? []) mine.add(b);
  const load = loadOf(t, T, { id: m.id, lanes: mine, s });
  // WHAT ITS OWN WAY COSTS IT from here, as a new one would be counted. (With a change still to make, made now while
  // there is a gap, not at the end of the road in front of the queue, it is as good.)
  const due = d.k + 1 < d.lanes.length && isChange(G, lane, d.lanes[d.k + 1]);
  const had = wayCost(G, d.lanes.slice(d.k), s, d.end.s, load);
  const way = driveWay(t, g, d.to, d.to, undefined, undefined, { start: { lane, s } }, { than: due ? had + 0.5 : had - WORTH, over: s + 0.3 + m.speed * 0.5, load });
  if (!way) return;
  const over = way.drive.lanes.length > 1 && isChange(G, lane, way.drive.lanes[1]);
  if (way.drive.lanes.join() === d.lanes.slice(d.k).join() && !(due && over && d.enter[d.k + 1] - m.s > way.drive.enter[1] + 1)) return;
  // (Across at once if it is to be across at all: no gap, and it stays where it is — never stood in its own lane waiting for one.)
  if (over && !mayChange({ ...m, s: 0, drive: way.drive }, 1, now, m)) return;
  takeWay(m, way);
}

/** A vehicle onto another way, laid from just where it is on its lane. */
function takeWay(m: Mover, way: NonNullable<ReturnType<typeof driveWay>>): void {
  const d = m.drive!;
  m.path = way.path; m.line = way.line; m.bends = undefined;
  m.drive = { ...way.drive, waited: d.waited, looked: d.looked, lookedOn: d.lookedOn };
  m.at = new Float32Array(m.line.length);
  for (let k = 1; k < m.line.length; k++) m.at[k] = m.at[k - 1] + Math.hypot(m.line[k].x - m.line[k - 1].x, m.line[k].y - m.line[k - 1].y);
  m.s = 0;
}

/**
 * OUT OF THE WAY of an emergency vehicle: the cars ahead of it in its lane,
 * on a road with room, pull in to the kerb and stop till it is by; it goes
 * out toward the middle to pass them.
 */
function giveWayToBlues(T: Traffic, cars: readonly Mover[], now: ReturnType<typeof trafficNow>) {
  const G = T.G;
  const wide = (lane: number) => {
    const l = G.lanes[lane];
    return l.kind === "street" && l.lanes === 1 && G.streets[l.street!].width >= 2;
  };
  const pull = new Set<Mover>();
  for (const B of now.blues) {
    const d = B.drive!, lane = d.lanes[d.k];
    B.sideTo = wide(lane) ? PASS_OUT : restSide(T, now, B);
    if (!wide(lane)) continue;
    // Stood short of the scene, where it is going: nobody need wait in at the kerb for it.
    if (B.speed < 0.05 && B.at[B.at.length - 1] - B.s < 2) continue;
    const at = B.s - d.start[d.k];
    for (const o of now.on.get(lane) ?? []) if (!o.m.blues && o.s > at - 0.2 && o.s < at + PULL_AHEAD) pull.add(o.m);
  }
  // (In at the kerb only where nobody is parked: otherwise stopped out in the lane.)
  const kerbFree = (m: Mover) => {
    const d = m.drive;
    if (!d || d.graph !== G || !wide(d.lanes[d.k])) return false;
    const at = m.s - d.start[d.k];
    return !(now.parked.get(d.lanes[d.k]) ?? []).some((p) => Math.abs(p.s - at) < halfLength(p.m) + halfLength(m) + 0.1);
  };
  for (const m of cars) {
    if (m.blues) continue;
    // AT THE SCENE: in at the kerb, where there is one to be in at.
    if (m.siren && standing(m)) { m.sideTo = kerbFree(m) ? PULL_IN : 0; continue; }
    if (pull.has(m)) { m.sideTo = m.pullAt === undefined || pulled(m) ? (kerbFree(m) ? PULL_IN : 0) : m.sideTo; m.pullAt ??= m.s + 0.5 + m.speed * m.speed / (2 * IDM_B); }
    else {
      // Through a junction, on the curve, as the zones have it.
      m.sideTo = restSide(T, now, m);
      m.pullAt = undefined;
    }
  }
}

/** Let go the zones a vehicle is past — or all of them. */
function letGo(T: Traffic, m: Mover, all: boolean) {
  const d = m.drive;
  if (!d || !d.claims.length) return;
  const half = halfLength(m);
  d.claims = d.claims.filter(({ zone, lane }) => {
    if (!all) {
      const j = d.lanes.indexOf(lane, Math.max(0, d.k - 1));
      const past = j < 0 || d.k > j || (d.k === j && m.s - d.start[j] > zoneOn(T, zone, lane).e + LANE_CLEAR + 2 * half);
      if (!past) return true;
    }
    const c = T.claims.get(zone);
    if (c) { c.cars.delete(m.id); if (!c.cars.size) T.claims.delete(zone); }
    return false;
  });
}

/**
 * The fastest a vehicle on the lanes may go: behind whatever is ahead on its
 * way, and short of a junction it has not been let into. @see mayEnter
 */
type Ahead = { cap: number; idm: number };
/**
 * SOMETHING AHEAD, `free` tiles of clear road from its nose, going at `lead`:
 * the most a driver may go to stop short of it braking its hardest, and how
 * much it wants to brake for it (IDM's interaction term, the largest kept).
 * `s0` is the room it keeps when stopped behind it.
 */
function follow(A: Ahead, v: number, free: number, lead: number, s0: number) {
  const room = Math.max(0, free - s0);
  A.cap = Math.min(A.cap, Math.sqrt(lead * lead + 2 * HARD * room));
  const want = Math.max(0, s0 + v * HEADWAY + (v * (v - lead)) / (2 * Math.sqrt(IDM_A * IDM_B)));
  A.idm = Math.max(A.idm, (want / Math.max(free, 0.01)) ** 2);
}

/**
 * HOW FAR A VEHICLE MAY GO ON, straight, before it would touch one driving off the road (a leg) — where that one is,
 * or anywhere on the next `reach` tiles of its way, turned as it would be there: null if never within `most`.
 * (Not if it touches it already: it is getting clear.) With room to spare, {@link SWEPT_PAD}: that one turns as it
 * goes, not at each place, and swings the wider for it.
 */
const SWEPT_PAD = 0.08;
function sweptClear(m: Mover, l: Town["legs"][number], reach: number, most: number): number | null {
  const o = l.m, c = Math.cos(m.heading), sn = Math.sin(m.heading);
  const places: { x: number; y: number; heading: number }[] = [{ x: o.x, y: o.y, heading: o.heading }];
  let ax = o.x, ay = o.y, gone = 0;
  for (let k = l.k; k < l.pts.length && gone < reach; k++) {
    const p = l.pts[k], d = Math.hypot(p.x - ax, p.y - ay);
    if (d < 1e-4) continue;
    const heading = Math.atan2(p.y - ay, p.x - ax) + (p.rev ? Math.PI : 0), n = Math.ceil(d / 0.15);
    for (let i = 1; i <= n && gone + (d * i) / n <= reach + 0.15; i++) places.push({ x: ax + ((p.x - ax) * i) / n, y: ay + ((p.y - ay) * i) / n, heading });
    gone += d; ax = p.x; ay = p.y;
  }
  // (Only those it could come to, near enough its line ahead.)
  const R = halfLength(m) + halfLength(o) + 0.16 + 2 * SWEPT_PAD;
  const near = places.filter((q) => {
    const x = q.x - m.x, y = q.y - m.y, a = x * c + y * sn;
    return Math.abs(x * sn - y * c) < R && a > -R && a < most + R;
  });
  // (Only if it is truly in the way already is it getting clear; near enough to it, it stops where it is.)
  if (!near.length || near.some((q) => touches(m, { ...o, ...q }, 0))) return null;
  const inIt = (a: number) => { const me = { ...m, x: m.x + c * a, y: m.y + sn * a }; return near.some((q) => touches(me, { ...o, ...q }, SWEPT_PAD)); };
  // (Near it already, but going on takes it away: across in front of it, or past.)
  if (inIt(0)) {
    for (let a = 0.05; a <= 0.6; a += 0.05) if (!inIt(a)) return null;
    return 0;
  }
  for (let a = 0.05; a <= most; a += 0.05) if (inIt(a)) return a - 0.05;
  return null;
}

/** Half of two vehicles' widths, tiles: what one end on takes of a lane. */
const LEG_WIDE = 0.19;
function driveLimit(t: Town, T: Traffic, m: Mover, now: ReturnType<typeof trafficNow>, h: number, A: Ahead): void {
  const d = m.drive!;
  const G = T.G;
  const v = m.speed, half = halfLength(m);
  // OFF THE LANES BUT IN THE WAY: one turning off the road into a yard or a site, or pulling out onto it (a leg; @see
  // fleet/legs), on its line ahead — behind it as behind anything.
  if (t.legs.length) {
    const cx = Math.cos(m.heading), cy = Math.sin(m.heading);
    for (const l of t.legs) {
      const o = l.m;
      if (o.id === m.id) continue;
      const dx = o.x - m.x, dy = o.y - m.y, along = dx * cx + dy * cy;
      // (By how far across it reaches: end on it is narrow, and one stood in the lane beside, to turn in over this one, is
      // not in the way — each stopped for the other. Side on, it is as wide as it is long.)
      const turn = Math.abs(Math.sin(o.heading - m.heading)), wide = halfLength(o) * turn + LEG_WIDE;
      if (along > 0 && along < FOLLOW + 1 && Math.abs(dx * cy - dy * cx) < (o.speed > 0 ? Math.max(0.3, wide) : wide)) follow(A, v, along - spacing(m, o) + GAP, 0, GAP);
      // (And one that has pulled out of its gate has the road, all the way to its lane: let out, not run up to — kept
      // clear of the whole of it, as it swings, at every place on its way. So too one on its way off a site onto the
      // road, while it comes: not one stood at a gate waiting for this one to go by.)
      if ((l.out || (l.join && o.speed > 0)) && Math.abs(o.x - m.x) < FOLLOW + 2 && Math.abs(o.y - m.y) < FOLLOW + 2) {
        const clear = sweptClear(m, l, Infinity, FOLLOW + 1);
        if (clear !== null) follow(A, v, clear, 0, 0.02);
      }
    }
  }
  // PULLED IN for an emergency vehicle: to a stop at the kerb.
  if (m.pullAt !== undefined) follow(A, v, m.pullAt - m.s, 0, 0);
  // GOING ACROSS to the lane beside: still behind whoever is ahead in the one it is leaving, till clear of it.
  if (d.k > 0 && isChange(G, d.lanes[d.k - 1], d.lanes[d.k]) && m.s < d.enter[d.k] + CHANGE_LEN + half) {
    for (const o of now.on.get(d.lanes[d.k - 1]) ?? []) {
      if (o.m === m || passes(m, o.m)) continue;
      const gap = d.start[d.k - 1] + o.s - m.s;
      if (gap > 0 && gap < FOLLOW + 1) follow(A, v, gap - spacing(m, o.m) + GAP, o.m.speed, GAP);
    }
  }
  // FOLLOWING: the nearest thing ahead on its own lanes, or one just gone
  // off the same lane onto another curve, still in the way.
  // (Held short of a crossing on its own lane: not let into the junction past it, to hold that too.)
  let afoot = false;
  for (let j = d.k; j < d.lanes.length && d.start[j] - m.s < FOLLOW; j++) {
    const yet = j > d.k && d.let < j && isChange(G, d.lanes[j - 1], d.lanes[j]);
    for (const o of now.on.get(d.lanes[j]) ?? []) {
      if (o.m === m || passes(m, o.m)) continue;
      const gap = d.start[j] + o.s - m.s;
      // (Two set off from the same spot: the later waits for the earlier. One beside it in a lane it has yet to change to is
      // not ahead: each of two abreast, due to change past the other, measured the other a hair in front and stood for it.)
      const ahead = yet ? gap > 0.3 : Math.abs(gap) < 1e-3 ? o.m.id < m.id : gap > 0;
      if (ahead && gap < FOLLOW + 1) follow(A, v, Math.max(0, gap) - spacing(m, o.m) + GAP, o.m.speed, GAP);
    }
    if (j > 0) {
      for (const sib of G.lanes[d.lanes[j - 1]].next) {
        if (sib === d.lanes[j]) continue;
        for (const o of now.on.get(sib) ?? []) {
          if (o.m === m || o.s > (T.split.get(`${sib},${d.lanes[j]}`) ?? 0.8) + halfLength(o.m) + halfLength(m)) continue;
          const gap = d.start[j] + o.s - m.s;
          if (gap > 0) follow(A, v, gap - spacing(m, o.m) + GAP, o.m.speed, GAP);
        }
      }
    }
    // A CROSSING ahead with somebody out on it — or at its kerb, on a zebra
    // or waited a while: stopped short of it. (Not one it is already over.)
    for (const x of T.over.get(d.lanes[j]) ?? []) {
      const front = d.start[j] + x.s - m.s - half;
      if (front < CROSS_STOP || front > FOLLOW) continue;
      // (One who has waited, only if it can stop for them gently: too near, it goes on, and they after it.)
      const patient = now.foot.patient.has(x.c) && front - CROSS_STOP > (v * v) / (2 * IDM_B) + 0.05;
      // THE CARS' TURN, the crossing's: once one has stood at its line a while for those on foot, nobody more steps
      // out, and everyone coming goes once those out on it are over — not one car a wait, but the queue, for a time.
      // (Just out of a junction, its tail still in it and the junction stopped behind it: their turn comes sooner.)
      const turn = !T.signals.has(G.crossings[x.c].junction) && carsTurn(t, T, x.c, front, v, G.lanes[d.lanes[j]].kind === "street" && x.s < G.lanes[d.lanes[j]].len / 2, () => clearPast(now, d, j, m, x.s));
      // FOR THOSE AT ITS KERB only if they would go: not at lights while they are held, nor from inside the junction, where
      // they let it out first — it stood there for people who were waiting for it. FOR THOSE OUT ON IT till they are past its lane.
      const J = G.crossings[x.c].junction, arm = T.signals.has(J) ? armOver(T, x.c) : -1;
      const let_ = !turn && !inside(G.lanes[d.lanes[d.k]]) && (arm < 0 || walkOn(T, J, arm, t.t)) && (patient || (now.foot.waiting.has(x.c) && zebraAt(t, T, x.c)));
      if (let_ || inWay(G, now.foot.on.get(x.c), x.c, d.lanes[j], x.s)) { if (j === d.k) afoot = true; follow(A, v, front - CROSS_STOP, 0, 0.02); }
    }
    // NOT ABREAST OF A LONG ONE THROUGH A JOG: a bus swings as it turns, into the lane beside. Whichever of the
    // two is behind keeps behind till the one ahead is through.
    for (const b of G.lanes[d.lanes[j]].beside ?? []) {
      const kinks = G.lanes[b].kinks;
      if (!kinks) continue;
      for (const o of now.on.get(b) ?? []) {
        if (o.m === m || (halfLength(o.m) <= LONG && half <= LONG)) continue;
        const gap = d.start[j] + o.s - m.s, reach = halfLength(o.m) + half + 0.3;
        if (gap > 0 && gap < FOLLOW && kinks.some((s) => o.s > s - 1.4 && o.s < s + reach)) follow(A, v, gap - spacing(m, o.m) + GAP, o.m.speed, GAP);
      }
    }
    // LETTING IN one waiting beside to change onto this lane, a little ahead.
    for (const b of G.lanes[d.lanes[j]].beside ?? []) {
      for (const o of now.on.get(b) ?? []) {
        if (o.m === m || o.m.drive?.wants !== d.lanes[j]) continue;
        const gap = d.start[j] + o.s - m.s;
        if (gap > 0.3) follow(A, v, gap - spacing(m, o.m) + GAP, 0, GAP + 0.25);
      }
    }
    // MERGING: one coming onto this lane from another, nearer the join than
    // this one is, goes first; the farther of the two waits for it.
    // (Not for a lane it will change onto further along: two abreast, each to change to the other's, stood for each other in the junction.)
    if (j > d.k && !isChange(G, d.lanes[j - 1], d.lanes[j])) {
      const mine = d.start[j] - m.s;
      for (const p of T.into.get(d.lanes[j]) ?? []) {
        if (p === d.lanes[j - 1]) continue;
        const pl = G.lanes[p];
        for (const o of now.on.get(p) ?? []) {
          const left = pl.len - o.s;
          if (o.m === m || left > 1 || left >= mine) continue;
          follow(A, v, mine - left - spacing(m, o.m) + GAP, 0, GAP);
        }
      }
    }
  }
  // CHANGING LANE: across when there is a gap, and waiting short of the move for one.
  const c = d.k + 1;
  if (c < d.lanes.length && d.let < c && isChange(G, d.lanes[d.k], d.lanes[c])) {
    const toMove = d.enter[c] - m.s;
    if (toMove < (v * v) / (2 * IDM_B) + 1.5) {
      if (mayChange(m, c, now)) {
        if (toMove < 0.5) { d.let = c; d.wants = undefined; }
      } else {
        d.wants = d.lanes[c];
        follow(A, v, toMove, 0, 0.02);
      }
    }
  }
  // CLEAR OF A LONG ONE swinging in: back from the end of a street a cell wide. (Only if it can stop gently.)
  {
    const at = swingOf(T, now, d.lanes[d.k]);
    if (at !== null) {
      const free = d.start[d.k] + at - m.s - half;
      if (free > -0.02 && free > (v * v) / (2 * IDM_B) - 0.1) follow(A, v, free, 0, 0.02);
    }
  }
  // AT A JUNCTION: wait at the line until let in. Round a roundabout,
  // nobody stops for anybody but the car in front.
  const q = d.k + 1;
  const ringing = G.lanes[d.lanes[d.k]].kind === "ring" || G.lanes[d.lanes[d.k]].kind === "entry";
  if (q < d.lanes.length && d.let < q && inside(G.lanes[d.lanes[q]]) && !ringing) {
    const toLine = d.start[q] - m.s;
    const stopping = (m.speed * m.speed) / (2 * BRAKE);
    if (toLine <= stopping + half + (G.lanes[d.lanes[d.k]].hold ?? STOP_BACK) + 1.2) {
      if (!afoot && mayEnter(t, T, m, q, toLine, stopping, now)) {
        const y = G.lanes[d.lanes[q]];
        for (const z of y.zones) {
          const c = T.claims.get(z);
          if (c && c.cars.size) c.cars.add(m.id);
          else T.claims.set(z, { lane: y.id, cars: new Set([m.id]) });
          d.claims.push({ zone: z, lane: y.id });
        }
        d.let = q;
        d.waited = 0;
      } else {
        // Its nose at the lane's hold point, short of the line, clear of the junction's curves.
        const back = G.lanes[d.lanes[d.k]].hold ?? STOP_BACK;
        follow(A, v, toLine - half - back, 0, 0.02);
        if (m.speed < 0.1) d.waited += h;
      }
    }
  }
}

/** How far round a roundabout's ring from a port to another, tiles: none for the same one. */
function portTo(T: Traffic, J: { id: number; centre: { x: number; y: number } }, from: { x: number; y: number }, port: number): number {
  const d = roundTo(T, J.id, from, port);
  return d > 2 * Math.PI * Math.hypot(from.x - J.centre.x, from.y - J.centre.y) - 0.1 ? 0 : d;
}

/**
 * Where across its lane a vehicle would be: in at its bay's kerb at the end of
 * the way to it, a cyclist toward the kerb along a street; otherwise on the
 * lane's line.
 */
function restSide(T: Traffic, now: ReturnType<typeof trafficNow>, m: Mover): number {
  const d = m.drive, l = d && d.graph === T.G ? T.G.lanes[d.lanes[d.k]] : undefined;
  // (Into its bay along an S, once turning in.) @see PARK_RUN
  if (m.bayTo?.from !== undefined) return m.side ?? 0;
  if (m.bayTo) {
    // In along the kerb from behind, or — the bay behind taken — from alongside it.
    // (Only once its tail is past the car parked behind the bay: in sooner, it would be in over it.)
    const b = T.G.bays[m.bayTo.bay], left = m.at[m.at.length - 1] - m.s;
    if (b && left < 0.9) {
      const half = halfLength(m);
      const clear = (now.parked.get(b.lane) ?? []).every((p) => p.m === m || p.s >= b.s || b.s - left - half > p.s + halfLength(p.m) + 0.02);
      if (clear || left < 0.05) return b.side;
    }
  }
  // A BUS in at its stop, standing there; and pulling in as it comes to the next.
  if (m.bus) {
    if (m.bus.from !== undefined && standing(m)) return m.bus.from;
    if (m.at[m.at.length - 1] - m.s < STOP_IN) return m.bus.to;
  }
  // A CYCLIST at the kerb, out in the lane to get by one pulled in there — a bus at its stop — just ahead or alongside.
  if (m.kind === "bike" && l?.kind === "street") {
    const mine = m.s - d!.start[d!.k], half = halfLength(m);
    // (Through a jog, in the middle of the lane: the lanes are at their closest there.)
    if (l.kinks?.some((s) => Math.abs(mine - s) < 1.5)) return 0;
    for (const o of now.on.get(d!.lanes[d!.k]) ?? []) {
      if (o.m === m || (o.m.side ?? 0) < BIKE_SIDE + 0.05) continue;
      const gap = o.s - mine, ho = halfLength(o.m);
      if (gap > -(ho + half + 0.1) && gap < ho + half + BIKE_OUT_LOOK) return 0;
    }
    return BIKE_SIDE;
  }
  return 0;
}

/** Whether there is a gap for a vehicle to change onto lane `c` of its way: room ahead, and behind for whoever is coming. */
function mayChange(m: Mover, c: number, now: ReturnType<typeof trafficNow>, self = m): boolean {
  const d = m.drive!, me = Math.max(m.s, d.enter[c]);
  for (const o of now.on.get(d.lanes[c]) ?? []) {
    // (Not one at the kerb: it is out of the lane.)
    if (o.m === self || pulled(o.m)) continue;
    // (One stood behind, to let it in, leaves what it leaves.)
    const at = d.start[c] + o.s, room = spacing(m, o.m) + 0.1;
    if (at >= me ? at - me < room + Math.max(0, m.speed - o.m.speed) * 0.5 : me - at < (o.m.speed < 0.02 ? room - 0.1 : room) + o.m.speed * 0.8) return false;
  }
  return true;
}

/** Whether a vehicle at the line may take the junction lane `q` of its way. @see Traffic */
function mayEnter(t: Town, T: Traffic, m: Mover, q: number, toLine: number, stopping: number, now: ReturnType<typeof trafficNow>): boolean {
  const d = m.drive!, G = T.G;
  const y = G.lanes[d.lanes[q]];
  // Only the car at the front of the queue.
  const mine = m.s - d.start[d.k];
  for (const o of now.on.get(d.lanes[d.k]) ?? []) if (o.m !== m && o.s > mine && !passes(m, o.m)) return false;
  // Its zones free, or held by cars on the same curve — and none long waited
  // for by someone else: a stream never shuts out a side road for good.
  // (Not one too near the line to stop for it.)
  const hungry = (z: number) => { const w = T.hungry.get(z); return !!w && w.lane !== y.id && t.t - w.at < 0.5 && toLine > stopping + 0.1; };
  let held = false;
  for (const z of y.zones) {
    if (hungry(z)) return false;
    const c = T.claims.get(z);
    if (c && c.cars.size && c.lane !== y.id) held = true;
  }
  if (held) {
    // Waited long enough, it asks for all of them: no more go in across it till it has.
    // (At the lights, only on its green, and not soon: the stream of every lane would stop for one turning across it,
    // which has the amber to go on — then it asks, and what is left of the stream waits. Off a road one lane each way it
    // holds up everyone behind it, so it asks as soon as anybody.)
    const J = G.junctions[y.junction!];
    const light = J.kind === "signals" && y.arm !== undefined ? lightOf(T, J.id, y.arm, t.t) : null;
    const long = light === null ? PATIENT : y.turn !== FAR_TURN ? LIT_PATIENT : light === "amber" ? PATIENT / 2 : G.lanes[d.lanes[d.k]].lanes === 1 ? PATIENT : TURN_PATIENT;
    if (d.waited >= long && (light === null || light === "green" || (light === "amber" && y.turn === FAR_TURN))) for (const z of y.zones) T.hungry.set(z, { lane: y.id, at: t.t });
    return false;
  }
  // AN EMERGENCY VEHICLE coming: everyone else waits — unless it is behind them, and they are in its way.
  if (!m.blues) {
    for (const B of now.blues) {
      const e = B.drive!;
      if (e.graph !== G || e.lanes.indexOf(d.lanes[d.k], e.k) >= 0) continue;
      for (let j = e.k; j < e.lanes.length && e.start[j] - B.s < BLUES_NEAR; j++) if (G.lanes[e.lanes[j]].junction === y.junction) return false;
    }
  }
  const fromStreet = G.lanes[d.lanes[q - 1]]?.kind === "street";
  if (!fromStreet) return true;
  // ROOM on the far side, past the junction.
  let r = q;
  while (r < d.lanes.length && G.lanes[d.lanes[r]].kind !== "street") r++;
  if (r < d.lanes.length) {
    // (On a short street between two junctions, anybody there at all: about to stop at the next one's line.)
    const need = 2 * halfLength(m) + GAP, short = G.lanes[d.lanes[r]].len < SHORT_BLOCK;
    // (But not one already let on through the next junction and moving: it will be gone.)
    const going = (o: Onto) => { const e = o.m.drive; return !!e && e.let > e.k && o.m.speed > 0.4; };
    for (const o of now.on.get(d.lanes[r]) ?? []) if (o.m !== m && o.s - halfLength(o.m) < need && (short ? !going(o) : o.m.speed < 0.5)) return false;
    // (Nor onto a short one while another, let in from elsewhere, is still on its way through the junction into it.)
    if (short) for (const P of T.into.get(d.lanes[r]) ?? []) for (const o of now.on.get(P) ?? []) if (o.m !== m && o.m.drive?.lanes[o.m.drive.k + 1] === d.lanes[r]) return false;
    // (Nor ahead of one long waiting at another way into it, first at its line: its turn.)
    if (short) {
      for (const P of T.into.get(d.lanes[r]) ?? []) {
        if (P === d.lanes[q]) continue;
        for (const F of T.into.get(P) ?? []) {
          let o: Onto | undefined;
          for (const p of now.on.get(F) ?? []) if (!o || p.s > o.s) o = p;
          const e = o?.m.drive;
          if (!o || o.m === m || !e || e.lanes[e.k + 1] !== P || e.let > e.k) continue;
          if (e.waited >= PATIENT && e.waited > d.waited) return false;
        }
      }
    }
  }
  const J = G.junctions[y.junction!];
  // ONTO A ROUNDABOUT: nobody on the ring near its port, nor coming round to it soon.
  // (Not the outer lane, turning off at the next arm: it does not go round.)
  if (J.kind === "roundabout") {
    if (y.kind === "connector") return true;
    const port = Math.atan2(y.pts[y.pts.length - 1].y - J.centre.y, y.pts[y.pts.length - 1].x - J.centre.x), long = 2 * halfLength(m) > CAR_LONG;
    // (How much of the ring those on it take up: full, it would be nose to tail all the way round, nobody getting to their way off.)
    let taken = 2 * halfLength(m) + GAP;
    for (const [lane, list] of now.on) {
      const l = G.lanes[lane];
      if (l.junction !== J.id || (l.kind !== "ring" && l.kind !== "entry")) continue;
      for (const o of list) {
        if (o.m === m) continue;
        taken += 2 * halfLength(o.m) + GAP;
        if (lane === y.id) continue;
        // (One coming onto it at another port: as far round as that port is, past the rest of its way in —
        // though a bus, slow to be in, waits for anybody coming onto it anywhere.)
        const dist = l.kind === "entry" ? l.len - o.s + (long ? 0 : portTo(T, J, l.pts[l.pts.length - 1], port)) : roundTo(T, J.id, o.m, port);
        const back = 2 * Math.PI * Math.hypot(o.m.x - J.centre.x, o.m.y - J.centre.y) - dist;
        // (A long one — a bus — takes longer to be in: as much more room as it is longer than a car.)
        if (back < spacing(m, o.m) + 0.15 || dist < Math.max(1.4, o.m.speed * 2.5) + Math.max(0, 2 * halfLength(m) - CAR_LONG)) return false;
      }
    }
    // (And those let on, still on their way up to it.)
    for (const A of J.arms) for (const id of A.inLanes) for (const o of now.on.get(id) ?? []) {
      const e = o.m.drive!;
      if (o.m !== m && e.let > e.k && G.lanes[e.lanes[e.k + 1]]?.kind === "entry") taken += 2 * halfLength(o.m) + GAP;
    }
    if (taken > RING_FULL * Math.PI * Math.sqrt(J.cells.length) * RING_OF) return false;
    return true;
  }
  // ON A CALL: through the lights, and giving way to nobody.
  if (m.blues) return true;
  // THE LIGHTS.
  let green = false;
  if (J.kind === "signals" && y.arm !== undefined) {
    const light = lightOf(T, J.id, y.arm, t.t);
    if (light === "red") return false;
    // (On the amber, only one too near to stop — or one waiting to turn across the stream, now that it stops.)
    if (light === "amber" && toLine > stopping + 0.1 && y.turn !== FAR_TURN) return false;
    green = light === "green";
  }
  // GIVING WAY to whoever has the right of it, coming on. (On a green for as long as it lasts: the amber is its turn.)
  if (d.waited < PATIENT || green) {
    for (const z of y.zones) {
      const b = G.lanes[zoneOn(T, z, y.id).other];
      if (!yieldsTo(T, y, b)) continue;
      for (const c of now.coming.get(b.id) ?? []) {
        if (c.m !== m && c.m.speed > 0.25 && c.d < Math.max(1.2, c.m.speed * 2.5)) return false;
      }
    }
  }
  return true;
}

/** How far in toward the middle of a curve a long vehicle's body sits, as a share of the way from its way to the line from its tail to its nose. */
const CHORD_IN = 0.5;

/** How far ahead of one pulled in at the kerb a cyclist moves out to get by it, tiles. */
const BIKE_OUT_LOOK = 0.8;

/** About as long as a car, tiles: longer, a vehicle wants more room to get onto a roundabout. */
const CAR_LONG = 0.6;

/** How much of the way round a ring those on it may take up, as a share of it. */
const RING_FULL = 0.7;

/** Seconds at the lights before one asks for its way on a green; and one turning across the stream, which has every amber. @see mayEnter */
const LIT_PATIENT = 16, TURN_PATIENT = 26;

/** A street shorter than this between junctions, tiles, is a short block: no room on it, whoever is there. */
const SHORT_BLOCK = 5;

/** Traffic this near a lights junction, tiles, wants its green. */
const WANTS_GREEN = 4;
/** THE LIGHTS, a step on: green where traffic is coming, and the other way where people wait to cross. @see stepSignals */
function lights(t: Town, T: Traffic, now: ReturnType<typeof trafficNow>) {
  if (!T.signals.size) return;
  const G = T.G, wants = new Set<number>();
  for (const [lane, list] of now.coming) {
    const y = G.lanes[lane];
    if (y.junction === undefined || y.arm === undefined || !T.signals.has(y.junction)) continue;
    if (list.some((c) => c.d < WANTS_GREEN)) wants.add(y.junction * 2 + groupOf(T, y.junction, y.arm));
  }
  for (const c of now.foot.waiting) {
    const j = G.crossings[c].junction, arm = j >= 0 && T.signals.has(j) ? armOver(T, c) : -1;
    if (arm >= 0) wants.add(j * 2 + 1 - groupOf(T, j, arm));
  }
  stepSignals(T, t.t, (j, group) => wants.has(j * 2 + group));
}

/** The arm of its junction a crossing is over, or −1. */
const armOver = (T: Traffic, c: number) => { const j = T.G.crossings[c].junction; return j < 0 ? -1 : T.G.junctions[j].arms.findIndex((a) => a.crossing === c); };

/** How far short of a crossing's kerb a walker looks to cross, tiles. */
const KERB_LOOK = 0.35;
/** How far a car's nose stops short of a crossing's middle, tiles: half its width and a little. */
const CROSS_STOP = 0.2;
/** A gap a walker crosses a plain road in, seconds; and how long they wait before the cars stop for them. */
const CROSS_GAP = 2.5;
const WALK_PATIENT = 4;
/** Half a crossing's width, tiles. */
const CROSS_HALF = 0.3;
/** How long the traffic stands at a crossing for those on foot before it is the cars' turn, seconds. */
export const CARS_TURN = 4;
/** And at the crossing on its way out of a junction, where it stands across the junction's mouth. */
const CARS_TURN_OUT = 2;
/** The cars' turn at the longest, seconds: then those waiting on foot have theirs, at least `CARS_TURN` before the next. */
export const CARS_FOR = 8;
/** The cars' turn ends sooner when nothing more comes to it for this long, seconds. */
const CARS_GAP = 1.2;

/**
 * EACH CROSSING'S TURNS, cars' and walkers': since when a vehicle has stood at its line (`ask`, and when last seen
 * there), and the cars' turn if it is theirs — since when, and when a vehicle last came to it.
 */
type Turns = { ask: number; asked: number; from: number; came: number };
const turnsOf = new WeakMap<Traffic, Map<number, Turns>>();
const turnsAt = (T: Traffic, c: number) => {
  let m = turnsOf.get(T);
  if (!m) turnsOf.set(T, (m = new Map()));
  let s = m.get(c);
  if (!s) m.set(c, (s = { ask: -1, asked: -Infinity, from: -Infinity, came: -Infinity }));
  return s;
};
const turnOn = (s: Turns, now: number) => now - s.from < CARS_FOR && now - s.came < CARS_GAP;
/** Whether it is the cars' turn at a crossing now: nobody more steps out on it. */
const heldNow = (t: Town, T: Traffic, c: number) => { const s = turnsOf.get(T)?.get(c); return !!s && turnOn(s, t.t); };

/**
 * A vehicle `front` short of a crossing's stop, going `v`: whether it is the cars' turn there — asking for it when
 * it has stood at the line long enough, with room past the crossing (`clear`) not to stop on it.
 */
function carsTurn(t: Town, T: Traffic, c: number, front: number, v: number, leaving: boolean, clear: () => boolean): boolean {
  const s = turnsAt(T, c), now = t.t;
  if (turnOn(s, now)) {
    // Coming on to it, near enough to count: the turn goes on for it.
    if (front - CROSS_STOP < 1.5) s.came = now;
    return true;
  }
  if (front - CROSS_STOP >= 0.3 || v > 0.05) return false;
  // Standing at the line: since when, while somebody does without a break.
  if (now - s.asked > 0.3) s.ask = now;
  s.asked = now;
  // (Their turn just over: the walkers have theirs before the next.)
  if (now - s.ask < (leaving ? CARS_TURN_OUT : CARS_TURN) || now - Math.min(s.came, s.from + CARS_FOR) < CARS_TURN || !clear()) return false;
  s.from = s.came = now;
  return true;
}

/** Whether nothing stands on a vehicle's way within its length past a crossing at `s` along lane `j` of it: over it, it would not stop on it. */
function clearPast(now: ReturnType<typeof trafficNow>, d: Drive, j: number, m: Mover, s: number): boolean {
  const end = d.start[j] + s + CROSS_HALF + 2 * halfLength(m) + GAP;
  for (let k = d.k; k < d.lanes.length && d.start[k] < end; k++) {
    for (const o of now.on.get(d.lanes[k]) ?? []) {
      if (o.m === m || o.m.speed > 0.3) continue;
      const at = d.start[k] + o.s;
      if (at > m.s && at - halfLength(o.m) < end) return false;
    }
  }
  return true;
}

/** Whether any of those out on a crossing are in the way along a lane over it at `s`, or yet to be: not once past it. */
function inWay(G: LaneGraph, on: readonly Mover[] | undefined, c: number, lane: number, s: number): boolean {
  if (!on) return false;
  const C = G.crossings[c], a = G.walk.nodes[C.a], b = G.walk.nodes[C.b], l = G.lanes[lane];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, { p } = pointAt(l.pts, l.at, s);
  return on.some((m) => {
    const w = along(m, m.s), way = Math.sign(w.dx * ux + w.dy * uy);
    // (Yet to step out, or turning at the kerb: coming.)
    const x = m.walk!.crossings[m.walk!.k];
    // (Over it, this moment.)
    if (x?.c !== c) return false;
    return m.s < x.s0 || ((m.x - p.x) * ux + (m.y - p.y) * uy) * way < PAST_LANE;
  });
}
/** How far past the middle of a lane a walker is out of the way of those in it, tiles. */
const PAST_LANE = 0.45;

/** Whether a crossing is a zebra, as the road is painted. */
const zebraAt = (t: Town, T: Traffic, c: number) => !!t.dress && (t.dress[T.G.crossings[c].cells[0]] & 4) !== 0;

/** The vehicles coming to a crossing, or on it: each with the gap from its nose to the crossing's middle. */
function comingTo(T: Traffic, now: ReturnType<typeof trafficNow>, c: number): { m: Mover; f: number; inJ: boolean }[] {
  const out: { m: Mover; f: number; inJ: boolean }[] = [];
  for (const L of T.lanesOver.get(c) ?? []) {
    const s = T.over.get(L)!.find((x) => x.c === c)!.s, inL = inside(T.G.lanes[L]);
    for (const o of now.on.get(L) ?? []) out.push({ m: o.m, f: s - o.s - halfLength(o.m), inJ: inL });
    for (const P of T.into.get(L) ?? []) {
      const len = T.G.lanes[P].len, inP = inside(T.G.lanes[P]);
      for (const o of now.on.get(P) ?? []) if (len - o.s + s < 4) out.push({ m: o.m, f: len - o.s + s - halfLength(o.m), inJ: inP });
    }
  }
  return out;
}

/**
 * WHETHER A WALKER MAY STEP OUT over a crossing now. At lights, on the walk
 * (those turning in wait for them). On a zebra, unless a car is too near to
 * stop for them; elsewhere, in a gap in the traffic — or, waited a few
 * seconds, as on a zebra: the cars stop for them. Never with a car over it.
 */
function mayCross(t: Town, T: Traffic, now: ReturnType<typeof trafficNow>, m: Mover, x: Walk["crossings"][number]): boolean {
  const C = T.G.crossings[x.c];
  const lit = C.junction >= 0 && T.G.junctions[C.junction].kind === "signals";
  // (In company: over with whoever leads, once they are out on it.)
  const lead = m.group && t.movers.find((o) => o.id === m.group!.lead);
  const led = !!lead?.walk?.on && lead.walk.crossings[lead.walk.k]?.c === x.c;
  if (lit && !led) { const arm = armOver(T, x.c); if (arm >= 0 && !walkOn(T, C.junction, arm, t.t)) return false; }
  // (A vehicle has stood its turn at it: they wait for it to go.)
  if (!led && heldNow(t, T, x.c)) return false;
  const yielded = led || lit || zebraAt(t, T, x.c) || m.walk!.waited > WALK_PATIENT;
  for (const { m: o, f, inJ } of comingTo(T, now, x.c)) {
    if (f < -2 * halfLength(o) - CROSS_STOP) continue;
    if (f < CROSS_STOP) return false;
    // (One in the junction already, on its way out over this crossing: they let it out first.)
    if (inJ && !led) return false;
    if (o.speed < 0.1) continue;
    const room = f - CROSS_STOP;
    if (yielded ? room < (o.speed * o.speed) / (2 * IDM_B) + 0.15 : room / o.speed < CROSS_GAP) return false;
  }
  return true;
}

/** The fastest a walker may take its line where it is: to a stop at the end. */
function lineLimit(m: Mover): number {
  const left = m.at[m.at.length - 1] - m.s;
  return Math.min(m.cruise, Math.sqrt(2 * BRAKE * Math.max(0, left)) + 0.05);
}

/** How far ahead a driver slows for a bend, tiles. */
const BEND_LOOK = 1.5;

/**
 * THE BENDS of a vehicle's line: at each of its points, the fastest it may go
 * for how far the way turns in the next 0.6 tiles — a right angle at four
 * tenths of its cruise. Worked out once a trip.
 */
function bendsOf(m: Mover): Float32Array {
  const n = m.line.length, total = m.at[n - 1], out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const a = along(m, m.at[k]), b = along(m, Math.min(total, m.at[k] + 0.6));
    const turn = Math.abs(Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy));
    out[k] = m.cruise * (1 - 0.6 * Math.min(1, turn / (Math.PI / 2)));
  }
  return out;
}

/** The speed a driver would like where it is: its cruise, or slower for a bend coming up, braking gently into it. */
function wishOf(m: Mover): number {
  const B = (m.bends ??= bendsOf(m));
  let lo = 0, hi = m.at.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (m.at[mid] < m.s) lo = mid + 1; else hi = mid; }
  let v = m.cruise;
  for (let k = Math.max(0, lo - 1); k < m.at.length && m.at[k] < m.s + BEND_LOOK; k++) {
    v = Math.min(v, Math.sqrt(B[k] * B[k] + 2 * IDM_B * Math.max(0, m.at[k] - m.s)));
  }
  return Math.max(0.2, v);
}

/** How well the road under a mover grips: cleared where a depot's lorries go. @see Town.plough */
function gripUnder(t: Town, m: Mover): number {
  const p = t.plough;
  return p && p.cells[Math.round(m.y) * p.w + Math.round(m.x)] ? p.grip : t.grip ?? 1;
}

/** A driver's speed after a step: IDM toward what it would like, never past what it can stop short of. */
function drive(m: Mover, A: Ahead, h: number, grip = 1) {
  const v = m.speed, v0 = wishOf(m) * grip;
  const free = Math.max(-IDM_B, IDM_A * (1 - (v / v0) ** 4));
  const a = Math.max(-HARD, free - IDM_A * A.idm);
  m.speed = Math.max(0, Math.min(v + a * h, A.cap));
}

/** A vehicle on the lanes plans its way again from where it is. False: there is none. */
export function planAgain(t: Town, g: Grid, m: Mover): boolean {
  const way = driveWay(t, g, m.drive!.to, m.drive!.to, undefined, { x: m.x, y: m.y, heading: m.heading }, undefined, undefined, m.kind);
  if (!way) return false;
  m.path = way.path; m.line = way.line; m.drive = way.drive; m.bends = undefined;
  m.at = new Float32Array(m.line.length);
  for (let k = 1; k < m.line.length; k++) m.at[k] = m.at[k - 1] + Math.hypot(m.line[k].x - m.line[k - 1].x, m.line[k].y - m.line[k - 1].y);
  m.s = 0;
  return true;
}

/**
 * A WALKER'S CROSSINGS ON NEW PAVEMENTS, their line kept: each one still ahead found again by where its two kerbs
 * are, under the number it has now; one that is no longer there is walked as pavement.
 */
export function walkAgain(G: LaneGraph, m: Mover): void {
  const w = m.walk!, near = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y) < 0.02;
  const ahead: Walk["crossings"] = [];
  // (The one they are at, still there: out on it or waiting at its kerb as they were.)
  let same = false;
  for (let k = w.k; k < w.crossings.length; k++) {
    const x = w.crossings[k], p = along(m, x.s0), q = along(m, x.s1);
    const c = G.crossings.find((C) => { const a = G.walk.nodes[C.a], b = G.walk.nodes[C.b]; return (near(a, p) && near(b, q)) || (near(a, q) && near(b, p)); });
    if (!c) continue;
    if (k === w.k) same = true;
    ahead.push({ ...x, c: c.id });
  }
  m.walk = { graph: G, crossings: ahead, k: 0, on: same && w.on, waited: same ? w.waited : 0 };
}

/**
 * Re-find the places when the map has changed, set off whoever is missing,
 * move everybody on, and take in whoever has arrived — or whose road is gone.
 */
export function stepTown(t: Town, g: Grid, net: Network, revision: number, dt: number): void {
  if (dt <= 0) return;
  const h = Math.min(dt, 1 / 20);
  t.t += h;
  if (t.placesAt !== revision) {
    t.places = placesOf(g, net);
    t.placesAt = revision;
  }
  // THE ROADS CHANGED: everyone on them plans their way again from where they are. WHEN THE NEW LANES ARE TAKEN
  // UP, which is some frames after the map changed where they are built a part a frame: asked every frame, and
  // not only in the frame the map changed, where the traffic is still the old one. @see lanesSettle
  const lanes = trafficOf(t, g);
  if (t.plannedOn !== lanes) {
    // (A bay held on the old lanes is a number among the old bays: it drives to the door instead, parked cars
    // to be filed again or not. @see refile)
    if (t.plannedOn && t.plannedOn.G !== lanes.G) for (const m of t.movers) m.bayTo = undefined;
    if (t.plannedOn) for (const m of t.movers) if (m.drive && !planAgain(t, g, m)) m.gone = true;
    // (And those on foot keep their line, with its crossings as the new pavements have them: left on the old ones,
    // they looked at none of them, and no car stopped for them.)
    for (const m of t.movers) if (m.walk && m.walk.graph !== lanes.G) walkAgain(lanes.G, m);
    t.plannedOn = lanes;
  }

  // SETTING OFF, one at a time, while the town is short.
  // (Who lives where changes as they move in, at the pace of the economy:
  // a second behind is soon enough, and it adds up every house.)
  if (!t.want || t.want.places !== t.placesAt || t.t - t.want.at >= WANT_EVERY) t.want = { ...wanted(t.places.filter((p) => !p.building), g), at: t.t, places: t.placesAt };
  const base = t.want;
  const busy = t.busy ?? { traffic: 1, commute: COMMUTE_SHARE };
  const culture = t.culture ?? { remote: 0, shuttle: false, vans: false };
  // Those at home are off the roads: fewer cars, the same people on foot.
  // The cap holds at the rush too; and no more than the streets have room for. @see Traffic.room
  const want = { cars: Math.min(townCaps.cars, trafficOf(t, g).room, Math.round(base.cars * busy.traffic * (1 - culture.remote))), people: Math.min(townCaps.people, Math.round((base.people + (t.strollers ?? 0)) * busy.traffic)) };
  // Everything that drives keeps its distance from everything else that does;
  // only the town's own trips count towards how many trips it has.
  const cars = t.movers.filter((m) => drives(m) && !m.held);
  const tripCars = cars.filter((m) => !m.job && !m.bus).length + t.parked.filter((c) => c.park!.trip).length;
  // Shuttle Bus's share, on the routes where the town has them. @see stepBuses
  const routed = culture.shuttle && !!t.buses?.routes.length;
  const people = t.movers.filter((m) => m.kind === "person" && !m.job).length;
  t.untilCar -= h;
  if (t.untilCar <= 0 && tripCars < want.cars) {
    t.untilCar = CAR_EVERY / townCaps.every;
    const trip = (rand(t) < busy.commute ? commuteTrip(t, g, net, "car") : null) ?? tripFor(t, "car");
    // A car's trip taken by a shuttle bus, or a moving van, as the cards say.
    // Rolled only with one of them in force: the town's sequence as it was without.
    const r = culture.shuttle || culture.vans ? rand(t) : 0.5;
    const [kind, colour] = culture.shuttle && r < SHUTTLE_SHARE ? (routed ? [null, undefined] as const : ["bus", SHUTTLE_COLOUR] as const)
      : culture.vans && r > 1 - VAN_SHARE ? ["truck", VAN_COLOUR] as const
      : rand(t) < BIKE_SHARE ? ["bike", undefined] as const : ["car", undefined] as const;
    // From a door, in a car parked near it if there is one: its people walk out to it first.
    if (!kind) { /* a shuttle bus's trip, on the routes */ }
    else if (trip && kind === "car" && trip[0].kind === "door" && fromBay(t, g, trip[0], trip[1])) { /* on its way */ }
    else {
      const m = trip && setOff(t, g, kind, ...trip, colour);
      // To a door: to park near it, if there is a bay free. (Its way, and where it sets off, as it will be: then room there.)
      if (m && kind === "car" && trip![1].kind === "door") toBay(t, g, m, trip![0], trip![1]);
      // (Nor put down on somebody out on a crossing.)
      if (m && !cars.some((o) => Math.hypot(o.x - m.x, o.y - m.y) < START_CLEAR) && roomToStart(t, m) && !t.movers.some((o) => o.walk?.on && Math.hypot(o.x - m.x, o.y - m.y) < ON_FOOT_CLEAR) && !amongParked(t, m)) t.movers.push(m);
    }
  }
  t.untilPerson -= h;
  if (t.untilPerson <= 0 && people < want.people) {
    t.untilPerson = PERSON_EVERY / townCaps.every;
    const trip = (rand(t) < busy.commute ? commuteTrip(t, g, net, "person") : null) ?? tripFor(t, "person");
    // A LONG WAY: by bus, now and then, where a route goes near both ends.
    const T0 = trafficOf(t, g);
    const by = trip && busTrip(t, T0.G, trip[0], trip[1]);
    const stop = by && rand(t) < BUS_TAKE ? T0.G.stops[t.buses!.routes[by.route].stops[by.on]] : undefined;
    const m = trip && (stop ? setOff(t, g, "person", trip[0], kerbAt(g, stop)) : setOff(t, g, "person", ...trip));
    if (m && stop) { m.ride = { ...by!, waited: 0 }; m.side = m.sideTo = KEEP; t.movers.push(m); }
    else if (m) t.movers.push(m, ...companyFor(t, m, want.people - people - 1));
  }

  // MOVING, each vehicle minding the lanes it is on. @see driveLimit
  const T = trafficOf(t, g);
  if (t.parked.some((c) => c.park!.graph !== T.G)) refile(t, T.G);
  if (t.residentsFor !== T.G) residents(t, g, T);
  const now = trafficNow(T, cars, t.movers.filter((m) => m.walk), t.parked);
  lights(t, T, now);
  stepParked(t, g, T, now, h);
  // THE BUSES: onto their routes, and people on at the stops. @see buses
  busesOf(t, T.G);
  const gotOn = stepBuses(t, g, T.G, h, culture.shuttle ? { n: 1, colour: SHUTTLE_COLOUR } : null);
  if (gotOn.size) t.movers = t.movers.filter((m) => !gotOn.has(m));
  stepWalkers(t, g, h);
  giveWayToBlues(T, cars, now);
  thinkAgain(t, g, T, cars, now);
  const taken = new Set<string>();
  for (const m of t.movers) if (m.sit) taken.add(m.sit.seat);
  // (Where everything is, a frame old: near enough to find what is within reach. @see indexVehicles)
  const index = indexVehicles(t);
  for (const m of t.movers) {
    // WAITING TO SET OFF, out of sight: on the road once there is room.
    if (m.held) {
      if (!roomToStart(t, m)) continue;
      m.held = undefined;
    }
    // SAT DOWN, until they've had their rest.
    if (m.sit) {
      m.sit.left -= h;
      if (m.sit.left > 0) continue;
      m.sat = m.sit.seat.slice(0, m.sit.seat.lastIndexOf(":"));
      m.sit = undefined;
      m.speed = 0;
    }
    // AT WORK on a site: standing, swinging a hammer. @see town-render
    if (atWork(m)) { m.phase += h * WORK_RATE; continue; }
    // AT A BUS STOP, waiting. @see buses
    if (m.atStop) continue;
    // AT A STOP: standing, then on its way — out from the kerb when the lane is clear behind.
    if (m.wait && m.wait > 0) {
      m.wait -= h;
      m.speed = 0;
      if (m.wait <= 0 && pulled(m) && m.drive && m.drive.graph === T.G && !mayChange(m, m.drive.k, now)) m.wait = 0.1;
      const to = m.sideTo ?? 0, side = m.side ?? 0;
      if (side !== to) {
        m.side = side < to ? Math.min(to, side + SIDE_RATE * h) : Math.max(to, side - SIDE_RATE * h);
        const p = along(m, m.s);
        m.x = p.x - p.dy * m.side * handOf(m); m.y = p.y + p.dx * m.side * handOf(m);
      }
      continue;
    }
    if (drives(m)) {
      // Behind whatever is ahead, and to a stop at the end of the way.
      const A: Ahead = { cap: Infinity, idm: 0 };
      // Its end a little past the line's, so it rolls on up to it rather than creeping.
      follow(A, m.speed, m.at[m.at.length - 1] - m.s, 0, -0.05);
      if (m.drive && m.drive.graph === T.G) driveLimit(t, T, m, now, h, A);
      // PARKING: turning in, as it comes up to its bay — from further back where the bay behind is empty. @see PARK_RUN
      const B = m.bayTo, bay = B && m.drive?.graph === T.G ? T.G.bays[B.bay] : undefined, left = m.at[m.at.length - 1] - m.s;
      if (B && bay && B.from === undefined && left <= PARK_RUN && (m.side ?? 0) === 0) {
        const behind = (now.parked.get(bay.lane) ?? []).some((p) => p.m !== m && p.s < bay.s && p.s > bay.s - 1.5 / BAYS_A_CELL);
        if (!behind) B.from = Math.max(0.05, left);
      }
      // Out of a bay: slowly, till it is clear of the car parked in front.
      if (m.leaving) {
        if ((m.side ?? 0) > KERB_CLEAR) A.cap = Math.min(A.cap, PULL_OUT_SPEED);
        else m.leaving = undefined;
      }
      drive(m, A, h, gripUnder(t, m));
    } else {
      // (On foot the weather slows less.)
      let limit = lineLimit(m) * (0.7 + 0.3 * (t.grip ?? 1));
      // AT A CROSSING'S KERB: over when it is safe to be, and stood till then.
      const w = m.walk;
      if (w && w.graph === T.G) {
        while (w.k < w.crossings.length && m.s > w.crossings[w.k].s1) { w.k++; w.on = false; w.waited = 0; }
        const x = w.crossings[w.k];
        // (Made up their mind to go, but held at the kerb all the same — behind somebody: not out on it after all.)
        if (x && w.on && m.s < x.s0 - 0.02 && (m.cap ?? 1) < 1e-6) w.on = false;
        if (x && !w.on) {
          const to = x.s0 - m.s;
          // (Set off from right at one, they look first like anybody: they stepped out under a car stood on it.)
          if (to < -0.02 || (to < KERB_LOOK && !m.pause && (m.cap ?? 1) > 1e-6 && mayCross(t, T, now, m, x))) w.on = true;
          else if (to < KERB_LOOK) {
            w.waited += h;
            limit = Math.min(limit, Math.sqrt(2 * BRAKE * Math.max(0, to - 0.04)));
          }
        }
      }
      // (Out on it, nobody stops for anybody: two crowds meeting on one stood there for good, each behind somebody in the other.)
      const x = w && w.graph === T.G && w.on ? w.crossings[w.k] : undefined;
      if (m.cap !== undefined) limit = Math.min(limit, x && m.s > x.s0 + 0.02 ? Math.max(m.cap, m.cruise * KEEP_ON) : m.cap);
      if (m.speed < limit) m.speed = Math.min(limit, m.speed + ACCEL * h);
      else m.speed = Math.max(limit, m.speed - BRAKE * h);
    }
    if (drives(m)) {
      if (m.speed < 0.05) m.stuck += h; else m.stuck = 0;
      if (m.stuck > STALLED) m.gone = true;
    }
    const was = drives(m) ? { s: m.s, side: m.side, x: m.x, y: m.y, heading: m.heading, z: m.z, pitch: m.pitch } : null;
    m.s += m.speed * h;
    let p = along(m, m.s);
    // A LONG VEHICLE ON A CURVE — a bus — faces from its tail to its nose, both on its way, and sits a little in toward the line between
    // them: its nose not swung out along the curve's tangent at its middle, over the oncoming lane.
    if (drives(m) && !m.pause && 2 * halfLength(m) > CAR_LONG && m.s - halfLength(m) > 0 && m.s + halfLength(m) < m.at[m.at.length - 1]) {
      const half = halfLength(m), f = along(m, m.s + half), b = along(m, m.s - half);
      const cx = f.x - b.x, cy = f.y - b.y, c = Math.hypot(cx, cy);
      if (c > half) p = { x: p.x + ((f.x + b.x) / 2 - p.x) * CHORD_IN, y: p.y + ((f.y + b.y) / 2 - p.y) * CHORD_IN, dx: cx / c, dy: cy / c };
    }
    // Sideways, toward where it is going, off its line to its right.
    const to = m.sideTo ?? 0, side = m.side ?? 0;
    // (Out toward the middle and done getting by: back in briskly, out of the way of what comes.)
    const rate = m.kind === "person" ? WALK_SIDE_RATE : side < 0 && to > side ? BACK_IN_RATE : SIDE_RATE;
    if (side !== to) m.side = side < to ? Math.min(to, side + rate * h) : Math.max(to, side - rate * h);
    // IN TO A BAY AND OUT OF ONE ALONG AN S: how far across, from how far along it is; and how it is turned, `steer`, the
    // slope of its line. Otherwise turned by as much as it is moving across as it goes on.
    let steer: number | undefined, exact = false, yaw = 0;
    {
      const B = m.bayTo, bay = B && m.drive?.graph === T.G ? T.G.bays[B.bay] : undefined;
      if (B && bay && B.from !== undefined) {
        const run = B.from, u = Math.min(1, Math.max(0, 1 - (m.at[m.at.length - 1] - m.s) / run));
        m.side = bay.side * ease(u); steer = (bay.side * easeSlope(u)) / run; exact = true;
      } else if (B && bay && m.side !== side) {
        // (In across: nose first as it rolls, stern first stood alongside; straight again as it is in.)
        const u = bay.side !== 0 ? Math.min(1, Math.max(0, (m.side ?? 0) / bay.side)) : 1;
        yaw = (m.speed * h < 1e-3 ? -1 : 1) * handOf(m) * TUCK_TURN * Math.sin(Math.PI * u);
        m.yaw = yaw;
      } else if (drives(m) && m.side !== side) {
        // (Out of a bay, nose first: turned out as it creeps off, however slowly.)
        const on = Math.max(m.speed * h, m.leaving ? 1e-3 : 0);
        if (on > 1e-4) yaw = Math.atan(handOf(m) * Math.max(-STEER_MAX, Math.min(STEER_MAX, ((m.side ?? 0) - side) / on)));
      }
    }
    const off = (m.side ?? 0) * handOf(m);
    m.x = p.x - p.dy * off;
    m.y = p.y + p.dx * off;
    // (On the continuous surface a road can fall across as well as along: the height where it is, out in its lane,
    // not on the line it follows. Elsewhere a road is level across, and its line keeps it off the edge of a deck.)
    const ax = groundMode() === "smooth" ? m.x : p.x, ay = groundMode() === "smooth" ? m.y : p.y;
    m.z = roadHeightAt(g, ax, ay);
    if (drives(m)) {
      // Nose and tail, half a vehicle either way along the way it goes.
      const half = halfLength(m);
      const zf = roadHeightAt(g, ax + p.dx * half, ay + p.dy * half);
      const zb = roadHeightAt(g, ax - p.dx * half, ay - p.dy * half);
      m.pitch = (zf - zb) / (2 * half);
      m.z = (zf + zb) / 2;
    }
    // Facing the way it goes, turned in over a moment, not snapped round.
    const H = handOf(m), want2 = m.pause ? m.pause.face : steer !== undefined ? Math.atan2(p.dy + p.dx * H * steer, p.dx - p.dy * H * steer) : Math.atan2(p.dy, p.dx);
    let d = want2 - m.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    m.heading += exact ? d : d * Math.min(1, h * (drives(m) ? 10 : 14));
    // (Its drawn turn eased toward the steer, and back.)
    if (drives(m) && (yaw !== 0 || m.yaw)) { const y = (m.yaw ?? 0) + (yaw - (m.yaw ?? 0)) * Math.min(1, h * 8); m.yaw = Math.abs(y) < 1e-3 && yaw === 0 ? undefined : y; }
    // NEVER INTO ANOTHER: whatever the lanes let it do — on, out from the kerb, round — not a step that puts it against
    // a vehicle it was not against: one stood in a junction it did not see, a lorry off the road, a car parked. It
    // stands where it was. @see vehicleInWay
    // (Held so a while, it is in a knot — a corner too tight beside a bay, two each in the other's way — and edges by.)
    if (was && (m.blocked ?? 0) < KNOT && (m.x !== was.x || m.y !== was.y || m.heading !== was.heading) && vehicleInWay(t, m, m, OVERLAP_PAD, was, index)) {
      Object.assign(m, was);
      m.speed = 0;
      m.blocked = (m.blocked ?? 0) + h;
    } else if (was && m.blocked) m.blocked = m.x === was.x && m.y === was.y ? m.blocked : undefined;
    // Pedalling: a turn of the pedals, 2π, a gear's distance.
    if (m.kind === "bike") m.phase += (h * m.speed * 2 * Math.PI) / (PEDAL_TURN_M * TILES_PER_M);
    if (m.kind === "person") {
      // A runner's longer step, a child's shorter one.
      m.phase += (h * m.speed * Math.PI) / (m.jog ? RUN_STEP_TILES : m.look && KIDS.includes(m.look as never) ? CHILD_STEP_TILES : STRIDE);
      // (Alone: not with others, a dog, or out for a run.)
      if (!m.job && t.seats && !m.group && !m.crew && !m.dog && !m.jog) sitDown(m, t.seats, taken, g);
    }
  }
  stepDogs(t, h, (b) => DOGS[b].step * TILES_PER_M, (x, y) => roadHeightAt(g, x, y));

  // ARRIVING, and the road going from under somebody. (Whoever sets off as
  // somebody arrives — people out of a parked car, off a bus — is kept too.)
  const all = t.movers, n0 = all.length;
  const kept = all.filter((m) => {
    if (atWork(m)) return true;     // the site lets them go. @see stepWorks, stepCleanup
    // (Lifted off, or the road gone from under it, one on a job counts as
    // there: a load is paid for, and a site waits on it. @see stepWorks)
    if (m.gone) { letGo(T, m, true); if (m.job) t.arrived.push(m); return false; }
    // WAITING AT A STOP: kept till the bus takes them or their patience goes. @see stepBuses
    if (m.atStop) return true;
    // (Into a bay: once in at the kerb.)
    const inBay = !m.bayTo || Math.abs((m.side ?? 0) - (T.G.bays[m.bayTo.bay]?.side ?? 0)) < 0.02;
    // (At it: one backing in, back to it; one going in otherwise, up to it; anything else, at the end of its way.)
    if (m.s >= m.at[m.at.length - 1] - 0.01 && inBay) {
      letGo(T, m, true);
      if (m.job) t.arrived.push(m);
      // INTO ITS BAY, and its people out and off to the door.
      if (m.bayTo) parkIn(t, g, T, m);
      // A BUS AT A STOP: people off, and on to the next.
      if (m.bus) { const on = busArrives(t, g, T.G, m); if (on) t.movers.push(on); }
      // AT THE STOP, to wait for the bus.
      if (m.ride && !m.atStop) { queueAt(t, g, T.G, m); return true; }
      // AT THE CAR, and in.
      if (m.toCar !== undefined) boarded(t, m.toCar);
      return false;
    }
    const k = Math.min(m.path.length - 1, Math.max(0, Math.round((m.s / m.at[m.at.length - 1]) * (m.path.length - 1))));
    const c = m.path[k];
    if (isPaved(g, c.x, c.y)) return true;
    letGo(T, m, true);
    // OFF THE ROAD, and on a job: counted as there, as one whose road was lifted is. Dropped unsaid, a truck that set off
    // from a tile with no road under it was a load paid for and never delivered — and the site, seeing none on its way,
    // paid for another every frame till the company had nothing. @see stepWorks
    if (m.job) t.arrived.push(m);
    if (m.toCar !== undefined) boarded(t, m.toCar);
    return false;
  });
  t.movers = [...kept, ...all.slice(n0)];
}

/** Whether a vehicle setting off would start among parked cars: near one. */
function amongParked(t: Town, m: Mover): boolean {
  return t.parked.some((o) => Math.hypot(o.x - m.x, o.y - m.y) < START_CLEAR);
}

/** A walker reached their car, or will not: one fewer to wait for. */
function boarded(t: Town, car: number) {
  const c = t.parked.find((p) => p.id === car);
  if (c?.park) c.park.boarding = Math.max(0, c.park.boarding - 1);
}

/** Its people, walking from a car in a bay to a door, or from a door out to it. */
function walkers(t: Town, g: Grid, T: Traffic, c: Mover, door: Place, out: boolean): number {
  const kerb = kerbOf(g, T.G.bays[c.park?.bay ?? c.bayTo!.bay]);
  let n = 0;
  for (let k = 0; k < aboard(c); k++) {
    const w = out ? setOff(t, g, "person", door, kerb) : setOff(t, g, "person", kerb, door);
    if (!w) continue;
    if (out) w.toCar = c.id;
    // THE ONE OF ITS PEOPLE THEY ARE: as they are seen sat in it, so they are seen on foot.
    w.as = riderId(c.id, k); w.colour = shirtOf(w.as);
    // (Not all at once: one after the other, out of the car or the door.)
    w.wait = k * 0.6;
    t.movers.push(w);
    n++;
  }
  return n;
}

/** A CAR TO A DOOR: a bay near it held for it, and its way there instead. */
function toBay(t: Town, g: Grid, m: Mover, from: Place, door: Place) {
  const T = trafficOf(t, g);
  if (t.parked.length + t.movers.filter((o) => o.bayTo).length >= PARK_CAP * townCaps.cars) return;
  const b = bayNear(T.G, heldBays(t), door);
  if (!b) return;
  const way = driveWay(t, g, from, door, undefined, undefined, { goal: { lane: b.lane, s: b.s } });
  if (!way) return;
  m.path = way.path; m.line = way.line; m.drive = way.drive; m.bends = undefined;
  m.at = new Float32Array(m.line.length);
  for (let k = 1; k < m.line.length; k++) m.at[k] = m.at[k - 1] + Math.hypot(m.line[k].x - m.line[k - 1].x, m.line[k].y - m.line[k - 1].y);
  m.x = m.line[0].x; m.y = m.line[0].y;
  m.bayTo = { bay: b.id, door };
}

/** A CAR FROM A DOOR, parked near it: its people walk out to it, and it goes when they are in. False if there is none. */
function fromBay(t: Town, g: Grid, door: Place, to: Place): boolean {
  const T = trafficOf(t, g);
  const c = carNear(t, T.G, door);
  if (!c) return false;
  c.park!.trip = to;
  c.park!.boarding = walkers(t, g, T, c, door, true);
  return true;
}

/** ARRIVED AT ITS BAY: parked, for a while, and its people out. */
function parkIn(t: Town, g: Grid, T: Traffic, m: Mover) {
  const b = T.G.bays[m.bayTo!.bay], door = m.bayTo!.door;
  m.bayTo = undefined;
  if (!b || m.drive?.graph !== T.G) return;
  m.park = { bay: b.id, graph: T.G, stay: STAY[0] + rand(t) * (STAY[1] - STAY[0]), door, boarding: 0 };
  m.x = b.x; m.y = b.y; m.heading = b.heading; m.speed = 0; m.side = m.sideTo = b.side; m.yaw = undefined;
  t.parked.push(m);
  walkers(t, g, T, m, door, false);
}

/** THE RESIDENTS' CARS, in a share of the bays outside homes: by a hash of the bay, not the town's own sequence. */
function residents(t: Town, g: Grid, T: Traffic) {
  t.residentsFor = T.G;
  const held = heldBays(t), doors = new Map<number, Place>();
  for (const p of t.places) if (p.kind === "door" && p.structure !== undefined) doors.set(p.structure, p);
  for (const b of T.G.bays) {
    if (held.has(b.id) || t.parked.length >= PARK_CAP * townCaps.cars) continue;
    const [dx, dy] = NEIGHBOUR[b.kerb];
    const s = g.structures.get(structureAt(g, (b.cell % g.w) + dx, ((b.cell / g.w) | 0) + dy));
    if (!s || !residentsIn(s) || roll(b.id, `${b.x},${b.y}`, 0x9a) >= RESIDENT_SHARE) continue;
    const c: Mover = {
      id: t.next++, kind: "car", path: [], line: [{ x: b.x, y: b.y }, { x: b.x, y: b.y }], at: new Float32Array(2), s: 0, speed: 0,
      cruise: CAR_CRUISE * (1 + (roll(b.id, "c", 0x3c) - 0.5) * 2 * SPREAD),
      x: b.x, y: b.y, z: roadHeightAt(g, b.x, b.y), heading: b.heading, stuck: 0,
      colour: CAR_COLOURS[Math.floor(roll(b.id, "k", 0x5d) * CAR_COLOURS.length)], phase: 0,
      side: b.side, sideTo: b.side,
      park: { bay: b.id, graph: T.G, stay: Infinity, door: doors.get(s.id), boarding: 0 },
    };
    t.parked.push(c);
  }
}

/**
 * THE PARKED CARS, a step: a visitor's stay running out, its people coming
 * out to it; and one with everybody in, out of its bay when nothing is coming
 * along the lane behind — and back on the roads.
 */
function stepParked(t: Town, g: Grid, T: Traffic, now: ReturnType<typeof trafficNow>, h: number) {
  for (const c of [...t.parked]) {
    const P = c.park!;
    if (P.graph !== T.G) continue;
    if (!P.trip) {
      P.stay -= h;
      if (P.stay > 0 || !P.door) continue;
      // Time to go: somewhere else on its roads.
      const ends = t.places.filter((p) => p !== P.door && p.net === P.door!.net && !p.building);
      if (!ends.length) { P.stay = STAY[0]; continue; }
      P.trip = pick(t, ends);
      P.boarding = walkers(t, g, T, c, P.door, true);
      continue;
    }
    if (P.boarding > 0) continue;
    const b = T.G.bays[P.bay];
    if (!clearBehind(T, now, c, b)) continue;
    const way = driveWay(t, g, P.trip, P.trip, undefined, undefined, { start: { lane: b.lane, s: b.s } });
    if (!way) { t.parked.splice(t.parked.indexOf(c), 1); continue; }
    t.parked.splice(t.parked.indexOf(c), 1);
    // Off: on its way, out from the kerb.
    c.path = way.path; c.line = way.line; c.drive = way.drive; c.bends = undefined;
    c.at = new Float32Array(c.line.length);
    for (let k = 1; k < c.line.length; k++) c.at[k] = c.at[k - 1] + Math.hypot(c.line[k].x - c.line[k - 1].x, c.line[k].y - c.line[k - 1].y);
    c.s = 0; c.speed = 0; c.stuck = 0; c.park = undefined; c.leaving = true;
    t.movers.push(c);
  }
}

/** Whether a car in a bay may pull out: nothing on its lane, or coming onto it, near behind it or beside it. */
function clearBehind(T: Traffic, now: ReturnType<typeof trafficNow>, c: Mover, b: { lane: number; s: number }): boolean {
  const half = halfLength(c);
  // (Past one ahead of it, as long as that one is: a bus's tail reached back to it.)
  const ok = (o: Mover, back: number) => back < -Math.max(2 * half, half + halfLength(o)) - 0.1 || back > Math.max(0.9, o.speed * 1.8) + 2 * half;
  for (const o of now.on.get(b.lane) ?? []) if (!ok(o.m, b.s - o.s)) return false;
  for (const P of T.into.get(b.lane) ?? []) for (const o of now.on.get(P) ?? []) if (!ok(o.m, b.s + T.G.lanes[P].len - o.s)) return false;
  return true;
}

/** How near a seat a walker must pass to take it, tiles; and how many of them do. */
const SEAT_REACH = 0.1;
const SITS = 0.3;

/** The cell key a seat is filed under. */
export const seatCell = (g: Pick<Grid, "w">, x: number, y: number) => Math.round(y) * g.w + Math.round(x);

/** File seats under their cells. */
export function seatsByCell(g: Pick<Grid, "w">, seats: readonly Seat[]): Map<number, Seat[]> {
  const by = new Map<number, Seat[]>();
  for (const s of seats) { const k = seatCell(g, s.x, s.y); const l = by.get(k); if (l) l.push(s); else by.set(k, [s]); }
  return by;
}

/** A small hash of a walker and a seat, 0–1: whether they sit, and for how long. */
const roll = (id: number, key: string, salt: number) => {
  let h = Math.imul(id ^ salt, 0x9e3779b1);
  for (let k = 0; k < key.length; k++) h = Math.imul(h ^ key.charCodeAt(k), 0x85ebca6b);
  return ((h >>> 8) & 0xffff) / 0x10000;
};

/**
 * A WALKER PASSING A FREE SEAT may sit on it: about one in three, for ten to
 * thirty seconds, then on their way. Not the one they've just got up from.
 */
export function sitDown(m: Mover, seats: Map<number, Seat[]>, taken: Set<string>, g: Grid): void {
  for (const s of seats.get(seatCell(g, m.x, m.y)) ?? []) {
    if (taken.has(s.key) || m.sat === s.bench || Math.hypot(s.x - m.x, s.y - m.y) > SEAT_REACH) continue;
    if (roll(m.id, s.key, 0x51) >= SITS) continue;
    m.sit = { x: s.x, y: s.y, heading: s.heading, seat: s.key, left: 10 + 20 * roll(m.id, s.key, 0x7e) };
    m.x = s.x; m.y = s.y; m.heading = s.heading; m.speed = 0;
    taken.add(s.key);
    return;
  }
}

/** A mover's way cut short where it is: it arrives there. */
export function stopHere(m: Mover): void {
  let k = 1;
  while (k < m.line.length - 1 && m.at[k] < m.s) k++;
  const p = along(m, m.s);
  m.line = [...m.line.slice(0, k), { x: p.x, y: p.y }];
  m.at = new Float32Array(m.line.length);
  for (let i = 1; i < m.line.length; i++) m.at[i] = m.at[i - 1] + Math.hypot(m.line[i].x - m.line[i - 1].x, m.line[i].y - m.line[i - 1].y);
  m.s = m.at[m.at.length - 1];
  m.bends = undefined;
  // Its way on, if it has one, from here.
  const d = m.drive;
  if (d) d.end = { lane: d.lanes[d.k], s: m.s - d.start[d.k] };
}

/** Standing at work, a builder on a site or a vibe coder mopping up sludge: not going anywhere. */
export const atWork = (m: Mover) => m.job?.role === "working" || m.job?.role === "cleaning";

/** Swings of a hammer a second, in phase, for a builder at work. */
const WORK_RATE = 9;

/**
 * SOMEBODY WALKING IN: off a bus or out of a car at a door, and the few steps
 * from the road into the house, after `wait` seconds standing. Not a trip on
 * the roads: a line of its own, from the stop to the middle of the house.
 * @see stepArrivals
 */
export function walkInto(t: Town, g: Grid, from: Cell, to: Cell, structure: number, wait = 0): Mover {
  const side = (rand(t) - 0.5) * 0.3;
  // (To the SIDE of the walk: across it, (−dy, dx), whichever way it runs.)
  const start = { x: from.x - side * (to.y - from.y), y: from.y + side * (to.x - from.x) };
  const line = [start, { x: to.x, y: to.y }];
  const at = new Float32Array([0, Math.hypot(to.x - start.x, to.y - start.y)]);
  const m: Mover = {
    id: t.next++, kind: "person",
    // Its PATH is the stop alone, which is paved: the walk itself crosses the
    // verge, and a mover whose path leaves the road is taken off it.
    path: [from, from], line, at, s: 0, speed: 0,
    cruise: PERSON_CRUISE * (1 + (rand(t) - 0.5) * 2 * SPREAD),
    x: start.x, y: start.y, z: roadHeightAt(g, start.x, start.y),
    heading: Math.atan2(to.y - start.y, to.x - start.x),
    stuck: 0, colour: pick(t, SHIRTS), phase: rand(t) * Math.PI * 2,
    job: { site: structure, role: "moving-in" },
    wait,
  };
  t.movers.push(m);
  return m;
}

/**
 * WHO WALKS WITH A WALKER just set off: nobody, mostly; or they go for a run,
 * or walk a dog; or a child walks with them, hand in hand; or one or two
 * others, keeping their pace. At most `room` more. @see walker-life
 */
function companyFor(t: Town, m: Mover, room: number): Mover[] {
  m.side = m.sideTo = KEEP;
  const r = rand(t);
  if (r < JOG_SHARE) { m.jog = true; m.cruise *= JOG_PACE; m.look = pick(t, JOGGERS); return []; }
  if (r < JOG_SHARE + DOG_SHARE) { m.dog = dogFor(m, BREEDS, 3); return []; }
  const n = r < JOG_SHARE + DOG_SHARE + KID_SHARE + PAIR_SHARE ? 1 : r < JOG_SHARE + DOG_SHARE + KID_SHARE + PAIR_SHARE + THREE_SHARE ? 2 : 0;
  const kid = r < JOG_SHARE + DOG_SHARE + KID_SHARE;
  const out: Mover[] = [];
  for (let k = 1; k <= Math.min(n, room); k++) {
    const f: Mover = {
      id: t.next++, kind: "person", path: m.path, line: m.line, at: m.at, s: m.s, speed: 0,
      // Quick enough to catch up; the leader's pace keeps them to it.
      cruise: m.cruise * 1.4,
      x: m.x, y: m.y, z: m.z, heading: m.heading, stuck: 0, colour: pick(t, SHIRTS), phase: rand(t) * Math.PI * 2,
      // Their leader's way over the roads, where it has one: spread from none it was a walk with no crossings, and the first
      // look at whether they were on one threw. @see walker-life crossing
      walk: m.walk ? { ...m.walk, k: 0, on: false, waited: 0 } : undefined,
      side: KEEP - (kid ? HAND_GAP : 0.065), sideTo: KEEP - (kid ? HAND_GAP : 0.065),
      group: { lead: m.id, k },
    };
    if (kid) { f.look = pick(t, KIDS); f.hand = m.id; m.hand = f.id; m.look = pick(t, PARENTS); }
    out.push(f);
  }
  if (out.length) m.crew = out.length;
  return out;
}

/**
 * Send somebody, or a truck, on a job from one place to another. Null if there
 * is no way there. @see stepWorks
 */
export function sendOnJob(
  t: Town, g: Grid, kind: Mover["kind"], from: Place, to: Place, job: NonNullable<Mover["job"]>, after?: Mover,
): Mover | null {
  const m = setOff(t, g, kind, from, to, undefined, after);
  if (!m) return null;
  m.job = job;
  // (One going on from where it stood too: its way on may start in the lane beside, over whatever is there.)
  putOn(t, m);
  return m;
}

/**
 * ONTO THE ROAD, a vehicle just set off: there now if nothing stands where it starts, else held out of sight till
 * there is room — never put down on top of another. Whoever counts it as sent still finds it. @see Mover.held
 */
export function putOn(t: Town, m: Mover): void {
  if (drives(m) && !roomToStart(t, m)) m.held = true;
  t.movers.push(m);
}

/** Whether two vehicles' outlines come within `pad` of each other, tiles; or, `pad` below nought, overlap by more than that share of their size. */
export function touches(a: Pick<Mover, "x" | "y" | "heading" | "kind" | "id" | "colour" | "siren" | "bus">, b: Pick<Mover, "x" | "y" | "heading" | "kind" | "id" | "colour" | "siren" | "bus">, pad: number): boolean {
  // (Below nought, a share of their size: a car's sides are not let into another any more than its ends are.)
  const k = pad < 0 ? 1 + pad : 1, p = pad < 0 ? 0 : pad;
  const ha = halfLength(a) * k + p, hb = halfLength(b) * k + p, wa = (a.kind === "bike" ? 0.03 : 0.08) * k + p, wb = (b.kind === "bike" ? 0.03 : 0.08) * k + p;
  const ca = Math.cos(a.heading), sa = Math.sin(a.heading), cb = Math.cos(b.heading), sb = Math.sin(b.heading);
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [ux, uy] of [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]]) {
    const ra = ha * Math.abs(ca * ux + sa * uy) + wa * Math.abs(-sa * ux + ca * uy);
    const rb = hb * Math.abs(cb * ux + sb * uy) + wb * Math.abs(-sb * ux + cb * uy);
    if (Math.abs(dx * ux + dy * uy) > ra + rb) return false;
  }
  return true;
}

/**
 * THE FIRST OF THE VEHICLES SHOWN — on the road, parked, or off it — that `m` would touch, standing at `at`, within
 * `pad` tiles: and not one it touches where it stands already (it is getting clear of that). @see touches
 */
export function vehicleInWay(
  t: Town, m: Mover, at: { x: number; y: number; heading: number }, pad: number,
  already: boolean | { x: number; y: number; heading: number } = true, among?: VehicleIndex, skip?: (o: Mover) => boolean,
): Mover | null {
  const me = { ...m, x: at.x, y: at.y, heading: at.heading };
  const before = already === true ? m : already ? { ...m, ...already } : null;
  const hit = (o: Mover) => o !== m && o.id !== m.id && shown(o) && !skip?.(o)
    && Math.abs(o.x - at.x) < 1.5 && Math.abs(o.y - at.y) < 1.5 && touches(me, o, pad) && !(before && touches(before, o, pad));
  if (among) {
    const cx = Math.floor(at.x / INDEX_CELL), cy = Math.floor(at.y / INDEX_CELL);
    for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) for (const o of among.get(i * 4096 + j) ?? []) if (hit(o)) return o;
    return null;
  }
  for (const o of t.movers) if (hit(o)) return o;
  for (const o of t.parked) if (hit(o)) return o;
  for (const l of t.legs) if (hit(l.m)) return l.m;
  for (const f of t.fleet) if (fleetShown(f) && hit(f.m)) return f.m;
  return null;
}
/** A vehicle that is drawn, and so that others must not drive into: not waiting out of sight, nor on foot, nor at work. */
const shown = (o: Mover) => drives(o) && !o.held && o.job?.role !== "working" && o.job?.role !== "cleaning";
/** (Not a lorry stood out of sight, behind another in the shed.) */
const fleetShown = (f: Town["fleet"][number]) => !f.away && !((f.home || f.waits) && f.deep);
/** The vehicles shown, by where they were when it was made: a cell of {@link INDEX_CELL} tiles each. @see vehicleInWay */
export type VehicleIndex = Map<number, Mover[]>;
/** Wider than two vehicles' reach together, so the cells round one hold all it could touch. */
const INDEX_CELL = 2;
export function indexVehicles(t: Town): VehicleIndex {
  const out: VehicleIndex = new Map(), seen = new Set<Mover>();
  const add = (o: Mover) => {
    if (!shown(o) || seen.has(o)) return;
    seen.add(o);
    const k = Math.floor(o.x / INDEX_CELL) * 4096 + Math.floor(o.y / INDEX_CELL), l = out.get(k);
    if (l) l.push(o); else out.set(k, [o]);
  };
  for (const o of t.movers) add(o);
  for (const o of t.parked) add(o);
  for (const l of t.legs) add(l.m);
  for (const f of t.fleet) if (fleetShown(f)) add(f.m);
  return out;
}

/** Room where a vehicle starts: nothing on the road, parked, or off it in the way. */
const roomToStart = (t: Town, m: Mover) => !vehicleInWay(t, m, m, 0.04, false);
