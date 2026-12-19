/**
 * THE AI AGENTS: how many are spun up, how many of those run, and what the
 * ones running are put to — work, training, oversight — with what It holds
 * taken off the top. And THE PILOT, which opens agents before any Data Centre
 * stands; and CONTAINMENT, built by the agents on oversight.
 *
 * The agents are a company's: a sale starts the next with none. The pilot and
 * the split are the model's, and come along to the next company; an Ascension
 * ends the pilot. @see game/agents, game/compute
 */
import { create } from "zustand";
import { questAgentCap } from "../game/quests/effects";
import { createJSONStorage, persist } from "zustand/middleware";

import { agentBonus, agentCost, agentsOpen, rackRoom } from "../game/agents";
import { PILOT_COST, assign, containTarget, guardNeed, itAgents, stepContainment, stepWatch, testOf, type Assignment } from "../game/compute";
import { cultureNow } from "../game/culture-now";
import { projectReading } from "../game/projects";
import { breachCount, horrorOff } from "../home/breaches";
import { aftermathNow } from "../home/seals";
import { sponsorAgents } from "../game/sponsors";
import { useFounderStore } from "./founder.store";
import { useInnovationStore } from "./innovation.store";

/**
 * WHAT THE NEXT AGENT IS WORTH, as factors on income: what it adds, and what
 * spending its price in innovation takes off — innovation is itself a
 * multiplier on everything, `1 + log10(innovation + 1)`, so an agent bought
 * with the last of it can cost more than it gives. Their product is the
 * trade: above one, the agent is worth it. @see getMultiplier
 */
export function agentTrade(agents: number): { gain: number; loss: number; net: number } {
  const gain = agentBonus(agents + 1) / agentBonus(agents);  // `agents` is the running count. @see runningAgents
  const have = useInnovationStore.getState().innovation.toNumber();
  const logMult = useFounderStore.getState().innovationLogMult;
  const mult = (x: number) => 1 + logMult * Math.log10(Math.max(0, x) + 1);
  const loss = mult(have - agentCost(agents)) / mult(have);
  return { gain, loss, net: gain * loss };
}

type AgentsState = {
  agents: number;
  /**
   * THE POWER: how many of them are running, or null for all of them. An
   * agent not running earns nothing and pushes the singularity not at all.
   * @see runningAgents
   */
  running: number | null;
  setRunning: (n: number | null) => void;
  /** THE PILOT, bought: agents may be spun up before the Data Centre stands. @see PILOT_AGENTS */
  pilot: boolean;
  /** Why the pilot cannot be started now, or null if it can. */
  pilotBlocked: () => "started" | "innovation" | null;
  startPilot: () => boolean;
  /** THE SPLIT: the shares of the agents left to you that train, and that watch. The rest work. @see assign */
  train: number;
  guard: number;
  setSplit: (patch: Partial<{ train: number; guard: number }>) => void;
  /** CONTAINMENT, nought to one: what the agents on oversight have built. @see stepContainment */
  containment: number;
  /** THE WATCH KEPT: containment as it has averaged over the agents' running, lately. What a seal fight goes by. @see stepWatch */
  watch: number;
  /** Seconds agents have run with It in the machine: what its tests of the watch are timed by. @see testOf */
  testClock: number;
  /** Containment moved on by so many seconds. */
  step: (seconds: number) => void;
  /** Until when the racks are dark, after the AI was shut down: none can be spun up. @see shutDown */
  darkUntil: number;
  /** Why another cannot be spun up now, or null if it can. */
  blocked: () => "closed" | "dark" | "no-room" | "innovation" | null;
  /** Spin up one more, for its price in innovation. Whether it happened. */
  spinUp: () => boolean;
  /** A sale: no agents, nothing contained. The pilot and the split stay. */
  reset: () => void;
  /** An Ascension, or a new game: the pilot gone with the model. */
  newGeneration: () => void;
};

const share = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

export const useAgentsStore = create<AgentsState>()(
  persist(
    (set, get) => ({
      agents: 0,
      blocked: () => {
        if (!agentsOpen()) return "closed";
        if (Date.now() < get().darkUntil) return "dark";
        if (get().agents >= rackRoom()) return "no-room";
        if (useInnovationStore.getState().innovation.lt(agentCost(get().agents))) return "innovation";
        return null;
      },
      spinUp: () => {
        if (get().blocked()) return false;
        useInnovationStore.getState().spendInnovation(agentCost(get().agents));
        set((s) => ({ agents: s.agents + 1 }));
        return true;
      },
      running: null,
      darkUntil: 0,
      setRunning: (n) => set((s) => ({ running: n === null || n >= s.agents ? null : Math.max(0, Math.floor(n)) })),
      pilot: false,
      pilotBlocked: () => (get().pilot ? "started" : useInnovationStore.getState().innovation.lt(PILOT_COST) ? "innovation" : null),
      startPilot: () => {
        if (get().pilotBlocked()) return false;
        useInnovationStore.getState().spendInnovation(PILOT_COST);
        set({ pilot: true });
        return true;
      },
      train: 0,
      guard: 0,
      // Never more than all of them between the two: the one moved wins, the other gives way.
      setSplit: (patch) => set((s) => {
        let train = share(patch.train ?? s.train), guard = share(patch.guard ?? s.guard);
        if (train + guard > 1) { if (patch.guard !== undefined && patch.train === undefined) train = 1 - guard; else guard = 1 - train; }
        return { train, guard };
      }),
      containment: 0,
      step: (seconds) => {
        const a = assignment();
        const next = Math.max(aftermathNow().floor, stepContainment(get().containment, containTarget(a.guard, a.running, testingNow().on), seconds));
        if (next !== get().containment) set({ containment: next });
        // (The watch kept, and its tests' clock: only while agents run where it is.)
        if (a.running > 0 && itIsIn()) set((s) => ({ watch: stepWatch(s.watch, next, seconds), testClock: s.testClock + seconds }));
      },
      watch: 0,
      testClock: 0,
      // (Containment starts from nothing — or from the floor won under it as the last seal went. @see aftermathNow)
      reset: () => set({ agents: 0, running: null, darkUntil: 0, containment: aftermathNow().floor }),
      newGeneration: () => set({ agents: 0, running: null, darkUntil: 0, containment: aftermathNow().floor, pilot: false, train: 0, guard: 0, watch: aftermathNow().floor, testClock: 0 }),
    }),
    {
      name: "agents",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ agents: s.agents, running: s.running, darkUntil: s.darkUntil, pilot: s.pilot, train: s.train, guard: s.guard, containment: s.containment, watch: s.watch, testClock: s.testClock }),
    },
  ),
);

/** Every agent stopped for a while: a heatwave's throttle, the scene's to set. @see HEATWAVE */
let throttled = false;
export const setThrottled = (on: boolean) => { throttled = on; };

/** The agents running now: all of them, unless some are powered down — or a heatwave all. */
export function runningAgents(): number {
  if (throttled) return 0;
  const { agents, running } = useAgentsStore.getState();
  // Held to a share by the arc, unless that is lifted. @see questAgentCap
  const most = Math.floor(agents * questAgentCap());
  return Math.min(running === null ? agents : Math.min(running, agents), most);
}

/** Whether It is in the machine to hold anything: only where the Data Centre stands. With no map to ask, it is. */
const itIsIn = (): boolean => { const r = projectReading(); return !r || r.built.has("datacentre"); };

/** The seals It is through, as the game counts them: none with the horror off, as with everything the seals do. @see sealsNow */
export const sealsBroken = (): number => (horrorOff() ? 0 : breachCount());

/** Who is doing what, now. @see assign */
export function assignment(): Assignment {
  const s = useAgentsStore.getState(), running = runningAgents();
  // (As a founder It holds none: they are its own. As a sponsor it is paid in them. @see IT_FOUNDER, itSponsor)
  const its = useFounderStore.getState().selectedFounderId === "it";
  // (Nobody watches before the Data Centre stands: there is nothing in the machine to watch.)
  return assign(running, { train: s.train, guard: itIsIn() ? s.guard : 0 }, itIsIn() && !its ? itAgents(running, sealsBroken(), s.containment, aftermathNow().it + (horrorOff() ? 0 : sponsorAgents())) : 0);
}

/** The agents earning now: those at work — and, under Autonomous Agents' rule, those training too. @see game/culture */
export function workingAgents(): number {
  const a = assignment();
  return a.work + (cultureNow().trainWhileWorking ? a.train : 0);
}

/** Whether It is testing the watch now, and for how long yet — or until when it next does. Never with the horror off. @see testOf */
export const testingNow = (): { on: boolean; left: number } => testOf(useAgentsStore.getState().testClock ?? 0, itIsIn() ? sealsBroken() : 0);
/** The agents on oversight that hold containment now. */
export const guardNeedNow = (): number => guardNeed(runningAgents(), testingNow().on);
/** The watch kept: containment as it has averaged, lately, nought to one. */
export const watchNow = (): number => Math.min(1, Math.max(0, useAgentsStore.getState().watch ?? 0));

/** How far it is contained now, nought to one. */
export const containmentNow = (): number => useAgentsStore.getState().containment;
