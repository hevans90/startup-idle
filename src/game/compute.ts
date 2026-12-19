/**
 * WHAT THE AGENTS ARE PUT TO, at the Data Centre: every agent running is
 * either AT WORK (income), TRAINING (the model learns a skill, and the meter
 * jumps), or on OVERSIGHT (watching the others). And, once seals are broken,
 * some are neither: IT holds them, and they work for it.
 *
 *  - THE PILOT comes first, bought in the AI tab before any Data Centre: a
 *    couple of agents on the office's own machines.
 *  - OVERSIGHT builds CONTAINMENT, nought to one: enough agents watching
 *    (`GUARD_SHARE` of those running) holds it at one. Containment slows the
 *    meter and takes back what It holds. What it has AVERAGED, lately, is
 *    what you carry into the fight for a seal: sentries that hit harder, and a firewall.
 *    From three seals broken It TESTS THE WATCH: for a while it takes twice
 *    the oversight to hold.
 *  - IT holds `IT_SHARE` of the agents running for every seal broken past the
 *    first, less by the containment; each of those pushes the meter twice over.
 *
 * The rules, pure: numbers in, numbers out. @see state/agents.store, state/training.store
 */

/** Agents the pilot runs, with no rack and no water; and what it costs, in innovation. */
export const PILOT_AGENTS = 2;
export const PILOT_COST = 5;

/** The share of the agents running that must be on oversight for containment to hold at one. */
export const GUARD_SHARE = 0.2;
/** Seconds containment takes to come all the way up, or fall all the way. */
export const CONTAIN_SECONDS = 90;
/** How much slower the meter rises at full containment. */
export const METER_GUARD = 0.5;

/** The share of the agents running It holds for each seal broken past the first; the most it holds; and how hard each of its pushes the meter. */
export const IT_SHARE = 0.04;
export const IT_MOST = 0.4;
export const IT_PUSH = 2;

/** What containment makes of a sentry's shot in a seal fight — what it does — from none to full; and from where it adds a firewall. */
export const FIGHT_PUSH = { least: 0.9, most: 1.2 } as const;
export const FIREWALL_AT = 0.75;

/** Agent-seconds of training each level of a dataset's skill takes; past the last level, each further pass takes the last's. */
export const TRAIN_WORK = [480, 960, 1920] as const;

/** The steps the assignment sliders move in. */
export const SHARE_STEP = 0.05;

export type Assignment = {
  /** Every agent running. */
  running: number;
  /** Held by It: no use to you. */
  it: number;
  /** On oversight. */
  guard: number;
  /** Training. */
  train: number;
  /** At work, for income. */
  work: number;
};

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/**
 * The share of the agents running It would hold with nothing containing it. `more` is what the last seal broken
 * left behind, by what was said to it as it went: a share added, or taken off. @see game/breach-talk
 */
export const itShare = (broken: number, more = 0): number =>
  Math.floor(broken) < 1 ? 0 : Math.max(0, Math.min(IT_MOST, IT_SHARE * Math.max(0, Math.floor(broken) - 1) + more));

/** The agents It holds, of those running, at this containment. */
export const itAgents = (running: number, broken: number, containment: number, more = 0): number =>
  Math.min(running, Math.round(running * itShare(broken, more) * (1 - clamp01(containment))));

/**
 * IT TESTS THE WATCH: from so many seals broken, now and then and for a while, holding it takes `need` times the
 * oversight. Timed by the seconds agents have run under it, so that it comes the same whoever is looking: every
 * `every` seconds, sooner by `perSeal` for each seal past the first that brings it, never under `least`.
 */
export const TEST = { from: 3, every: 300, perSeal: 15, least: 150, lasts: 45, need: 2 } as const;
export const testPeriod = (broken: number): number => Math.max(TEST.least, TEST.every - TEST.perSeal * Math.max(0, Math.floor(broken) - TEST.from));
/** Whether it is testing the watch, `clock` seconds in; and the seconds left of the test, or until the next. */
export function testOf(clock: number, broken: number): { on: boolean; left: number } {
  if (Math.floor(broken) < TEST.from) return { on: false, left: Infinity };
  const period = testPeriod(broken), phase = ((Math.max(0, clock) % period) + period) % period, starts = period - TEST.lasts;
  return phase >= starts ? { on: true, left: period - phase } : { on: false, left: starts - phase };
}

/** Agents on oversight that hold containment at one, for so many running: more while it tests the watch, and never more than there are. */
export const guardNeed = (running: number, testing = false): number =>
  (running > 0 ? Math.min(Math.floor(running), Math.max(1, Math.round(running * GUARD_SHARE * (testing ? TEST.need : 1)))) : 0);

/**
 * THE WATCH KEPT: containment as it has averaged, lately — what a fight for a seal and what is said to it go by, so
 * that a watch set in the last minute counts for little. It follows containment over `WATCH_SECONDS` of agents running.
 */
export const WATCH_SECONDS = 900;
export function stepWatch(watch: number, containment: number, dt: number): number {
  const w = clamp01(watch), c = clamp01(containment);
  return w + (c - w) * (1 - Math.exp(-Math.max(0, dt) / WATCH_SECONDS));
}

/** Who does what: It first, then oversight, then training, and the rest at work. Shares are of the agents left to you. */
export function assign(running: number, wants: { train: number; guard: number }, it = 0): Assignment {
  const all = Math.max(0, Math.floor(running));
  const held = Math.min(all, Math.max(0, Math.floor(it)));
  const free = all - held;
  const guard = Math.min(free, Math.round(free * clamp01(wants.guard)));
  const train = Math.min(free - guard, Math.round(free * clamp01(wants.train)));
  return { running: all, it: held, guard, train, work: free - guard - train };
}

/** Where containment is heading: the share of the oversight it needs that it has. */
export const containTarget = (guard: number, running: number, testing = false): number => {
  const need = guardNeed(running, testing);
  return need > 0 ? clamp01(guard / need) : 0;
};

/** Containment after `dt` seconds, moving toward its target at an even pace. */
export function stepContainment(now: number, target: number, dt: number): number {
  const step = Math.max(0, dt) / CONTAIN_SECONDS, c = clamp01(now), t = clamp01(target);
  return c < t ? Math.min(t, c + step) : Math.max(t, c - step);
}

/** How many agents' worth of push the meter gets: those at work and training, and It's, harder. */
export const meterPush = (a: Assignment): number => a.work + a.train + IT_PUSH * a.it;

/** What containment multiplies the meter's rise by. */
export const meterGuard = (containment: number): number => 1 - METER_GUARD * clamp01(containment);

/** What containment makes of a seal fight: what a sentry's shot does, and firewalls added. */
export const fightPush = (containment: number): number => FIGHT_PUSH.least + (FIGHT_PUSH.most - FIGHT_PUSH.least) * clamp01(containment);
export const fightFirewalls = (containment: number): number => (clamp01(containment) >= FIREWALL_AT ? 1 : 0);

/** Agent-seconds the next level takes, with `level` learned already. */
export const trainNeed = (level: number): number => TRAIN_WORK[Math.min(TRAIN_WORK.length - 1, Math.max(0, Math.floor(level)))];
