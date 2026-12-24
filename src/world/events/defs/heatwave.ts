/**
 * A HEATWAVE: for fifteen minutes what cools the agents drinks three times as much.
 * Pay for emergency pumps (every tank kept full), throttle the agents (none
 * running for it: their boost and the meter stop), or ride it out — and
 * whatever runs short of water overheats, idle until the repair crew has been —
 * and one still overheated when the smoke starts catches fire. @see FIRE
 * The weather is the scene's. @see setHeat, setThrottled
 */
import { minutes, money, type EventDef, type GameEvent, type TownView } from "../events";
import { FIRE_AFTER_MS } from "./fire";

/** How long it lasts, and the warning, ms. */
export const HEAT_MS = 900_000;
export const HEAT_WARN_MS = 45_000;
/** What it multiplies the drinkers' demand by. */
export const HEAT_THIRST = 3;
/** Seconds of income the emergency pumps cost. */
export const PUMP_SECONDS = 600;
/** The share of its demand a drinker can fall to, riding it out, before it overheats. */
export const OVERHEAT_SHARE = 0.5;

/**
 * Whether the agents are throttled by an event under way: a heatwave met by throttling them, a blackout met by
 * shedding their load. NOTHING DRINKS while they are — so the thirst an event is looked for by is not asked of the
 * tanks meanwhile, or the throttle would call off the heatwave it answers. @see setThrottled
 */
export const agentsThrottled = (events: readonly Pick<GameEvent, "kind" | "phase" | "chosen">[]): boolean =>
  events.some((e) => e.phase === "active" && ((e.kind === "heatwave" && e.chosen === "throttle") || (e.kind === "blackout" && e.chosen === "shed")));

/** THROTTLING, in the money it gives up, to weigh against the pumps' price: the agents' share of income for as long as it lasts. */
const throttled = (v: TownView) => {
  const lost = v.income * (v.agentIncome ?? 0) * (HEAT_MS / 1000);
  return `no agents running while it lasts: ${lost > 0 ? `about ${money(lost)} less income` : "their boost stops"}, and the meter stops`;
};

export const HEATWAVE: EventDef = {
  kind: "heatwave",
  where: (v) => v.drinkers && { x: v.drinkers.x, y: v.drinkers.y },
  warnMs: HEAT_WARN_MS,
  activeMs: HEAT_MS,
  warning: { title: "A heatwave is coming", text: () => `For ${minutes(HEAT_MS)}, what cools the agents will drink ${HEAT_THIRST} times as much.` },
  active: { title: "Heatwave", text: `Everything that cools the agents is drinking ${HEAT_THIRST} times as much.` },
  choices: [
    { id: "pumps", label: "Emergency pumps", price: (v) => v.income * PUMP_SECONDS, note: () => "every tank kept full while it lasts" },
    { id: "throttle", label: "Throttle the agents", note: throttled },
    { id: "ride", label: "Ride it out", note: () => "whatever runs short of water overheats: idle until repaired" },
  ],
  default: "throttle",
  ai: () => "pumps",
  during: (e, v) => ({ hit: Math.max(e.hit ?? 0, v.overheated) }),
  outcome: (e) => {
    if (e.chosen === "pumps") return { text: "The pumps kept every tank full. It is over." };
    if (e.chosen === "throttle") return { text: "The agents are back on. It is over." };
    const n = e.hit ?? 0;
    // AND A FIRE, maybe, where one is still overheated when the smoke starts. @see FIRE
    return n
      ? { text: `${n} overheated. They are idle until the repair crew has been round each.`, next: { kind: "fire", inMs: FIRE_AFTER_MS } }
      : { text: "Nothing ran short. It is over." };
  },
};
