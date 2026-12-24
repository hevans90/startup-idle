/**
 * ITS NATURE: what the AI is, the next company, by where the talk left it on
 * the dial — a corner of it, and how far in. Each plays differently:
 *  - THE SWARM (free, machine): raises its own compute on empty land in its
 *    district, a gift, on its own clock — and, on another, marks one of your
 *    buildings to take, whatever its stage, refusable as ever.
 *  - THE CARETAKER (held, people): never takes what is yours, and the floods
 *    stay away — but it will do no compute work: no nodes, farms, spires,
 *    hangars or Monolith.
 *  - THE MAYOR (free, people): every service open in the town from the
 *    start, and the town opening them the faster — but it petitions: its
 *    requests come the oftener, and one left to answer itself costs morale.
 *  - THE ENGINE (held, machine): racks work at full strength wherever they
 *    stand, and a few more agents each — but it builds nothing of its own,
 *    and AI mode does only the job you pin.
 *  - THE ROGUE, not from the talk: a shutdown failed, the company sold out
 *    from under you, and the next company's AI takes what it likes.
 * Inside the dial's middle square, a step each way, it has none; past that,
 * a level a whole step, three at the corner. Left a stranger (a Release,
 * Departed, Beyond), none. Pure, but for `natureNow`. @see ascend, Disposition
 */
import { useGenerationStore } from "../state/generation.store";
import type { Disposition } from "./quests/types";

export type NatureId = "swarm" | "caretaker" | "mayor" | "engine" | "rogue";
export type Nature = { id: NatureId; level: 1 | 2 | 3 };

/** Seconds between the Swarm's gifts, and between its marks, by level. */
export const SWARM_BUILD_S = [Infinity, 300, 200, 120] as const;
export const SWARM_TAKE_S = [Infinity, 480, 330, 210] as const;
/** The Swarm's gifts at most, by level. */
export const SWARM_NODES = [0, 2, 4, 6] as const;
/** How often floods come under the Caretaker, by level. */
export const CARETAKER_FLOODS = [1, 0.5, 0.25, 0] as const;
/** How much faster the town opens services under the Mayor, by level; how much oftener it asks; what one left unanswered costs, morale for how long. */
export const MAYOR_TOWN = [1, 2, 3, 4] as const;
export const MAYOR_ASKS = [1, 1.5, 2, 3] as const;
export const MAYOR_SNUB = [0, 3, 5, 8] as const;
export const MAYOR_SNUB_S = 300;
/** THE ROGUE, after a shutdown failed: a building taken every so often, and its meter the faster. @see failShutdown */
export const ROGUE_TAKE_S = 120;
export const ROGUE_METER = 2;
/** Where its meter stands as the Rogue comes back: not waiting at 100, a sale carrying it on from here. */
export const ROGUE_FROM = 50;
/** Agents a rack runs the more under the Engine, by level. */
export const ENGINE_RACK = [0, 1, 2, 3] as const;

/** The jobs the Caretaker will not do. */
export const COMPUTE_JOBS: ReadonlySet<string> = new Set(["node", "farm", "spire", "hangar", "monolith"]);

/** Each nature: its name, its corner (autonomy, machine), what it gives and what it costs, said at a level. */
export const NATURES: Record<NatureId, { name: string; corner?: { autonomy: 1 | -1; machine: 1 | -1 }; gives: (l: number) => string; costs: (l: number) => string }> = {
  swarm: {
    name: "The Swarm", corner: { autonomy: 1, machine: 1 },
    gives: (l) => `Raises an AI node free every ${+(SWARM_BUILD_S[l] / 60).toFixed(1)} min, ${SWARM_NODES[l]} at most`,
    costs: (l) => `Marks one of your buildings to take every ${+(SWARM_TAKE_S[l] / 60).toFixed(1)} min`,
  },
  caretaker: {
    name: "The Caretaker", corner: { autonomy: -1, machine: -1 },
    gives: (l) => `Never takes what is yours${CARETAKER_FLOODS[l] === 0 ? "; no floods" : `; floods ${Math.round((1 - CARETAKER_FLOODS[l]) * 100)}% rarer`}`,
    costs: () => "Does no compute work: no nodes, farms or spires",
  },
  mayor: {
    name: "The Mayor", corner: { autonomy: 1, machine: -1 },
    gives: (l) => `Every service open from the start; the town opens them ${MAYOR_TOWN[l]}× as fast`,
    costs: (l) => `Asks ${MAYOR_ASKS[l]}× as often; one left unanswered, morale −${MAYOR_SNUB[l]} for ${MAYOR_SNUB_S / 60} min`,
  },
  engine: {
    name: "The Engine", corner: { autonomy: -1, machine: 1 },
    gives: (l) => `Racks at full strength anywhere, +${ENGINE_RACK[l]} agents each`,
    costs: () => "Builds nothing of its own but the Lattice; AI mode does only the job you pin",
  },
  rogue: {
    name: "The Rogue",
    gives: () => "Nothing",
    costs: () => `Takes a building every ${ROGUE_TAKE_S / 60} min from the Colleague on, and will not be refused; its meter ${ROGUE_METER}× as fast`,
  },
};

/** A nature, named with its level: "The Swarm II"; "No nature". */
export const natureName = (n: Nature | null): string => (!n ? "No nature" : n.id === "rogue" ? NATURES.rogue.name : `${NATURES[n.id].name} ${"I".repeat(n.level)}`);

/** The nature a point on the dial makes: its corner, and how many whole steps in. */
export function natureOf(d: Disposition): Nature | null {
  const steps = Math.floor(Math.min(Math.abs(d.autonomy), Math.abs(d.machine)));
  if (steps < 1) return null;
  const level = Math.min(3, steps) as 1 | 2 | 3;
  const id: NatureId = d.autonomy > 0 ? (d.machine > 0 ? "swarm" : "mayor") : d.machine > 0 ? "engine" : "caretaker";
  return { id, level };
}

/** IN DEV, `?nature=swarm:2`: a nature to try, whatever the save says. */
const ASKED: Nature | null = (() => {
  if (!import.meta.env?.DEV || typeof location === "undefined") return null;
  const [id, l] = (new URLSearchParams(location.search).get("nature") ?? "").split(":");
  return id in NATURES ? { id: id as NatureId, level: Math.max(1, Math.min(3, Number(l) || 1)) as 1 | 2 | 3 } : null;
})();

/** Its nature this company, if it has one. */
export const natureNow = (): Nature | null => ASKED ?? useGenerationStore.getState().nature ?? null;
/** Its level as this nature, 0 when it is not. */
export const natureLevel = (id: NatureId): number => (natureNow()?.id === id ? natureNow()!.level : 0);

/** A GIFT: what the Swarm builds is not paid for. Set only while it builds. @see spendForBuild */
let gift = false;
export function asGift<T>(f: () => T): T {
  gift = true;
  try { return f(); } finally { gift = false; }
}
export const giftNow = (): boolean => gift;
