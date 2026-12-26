/**
 * World v2 — THE AI AT WORK: its clock, its drones and what it has done.
 *
 * The clock runs at the share of agents running — throttled to none, it stops
 * — and faster for every drone hangar it has put up. When it comes round the
 * AI picks a job; one on the map goes to a DRONE, which flies out from the
 * Data Centre, hovers over the spot scanning, and only then does the job: the
 * player watches it happen and cannot stop it. At most `MAX_DRONES` aloft.
 *
 * WHILE YOU WERE AWAY it kept working: on the first look after time away it
 * does what it would have, up to `CATCH_UP` jobs, at once, and says what.
 * @see planner
 */
import { DRONE_SWARM, moduleLevel } from "../../game/modules";
import { becauseOf } from "../../game/morale";
import { aiTraitNow } from "../../game/ai-trait";
import { TAKEOVER_VOICES } from "../../game/quests/takeover-voices";
import { ROGUE_TAKE_S, SWARM_BUILD_S, SWARM_NODES, SWARM_TAKE_S, asGift, natureLevel } from "../../game/natures";
import { placeStructure } from "../play/build-actions";
import { questCharter, questWarnSeconds } from "../../game/quests/effects";
import type { Stage } from "../../state/ai-singularity.store";
import { structureAt, type Grid, type Structure } from "../grid";
import { housedBy } from "../../game/housing";
import { structureDef } from "../structures/def";
import { HANGAR_SPEED, MAX_HANGARS } from "../../game/agents";
import { aiBuildingSite, INTERVAL, chooseAction, coolingFirst, coolingState, houseMemo, latticeJob, latticeWanted, mainReserve, makesDrinker, mayTake, perform, takeoverCandidate, takesLivedIn, targetOf, type AiAction } from "./planner";
import { useSessionStore } from "../../state/session.store";
import { ARRIVALS, VETO_REPLIES, nextMemoIn, pickMemo } from "./memos";
import { COUNTER_SHARE, COUNTER_SHARE_MOST, useCounterStore } from "../../state/counter.store";
import { useGenerationStore } from "../../state/generation.store";
import { accrueWallet, creditWallet, priceOfAi, spendWallet, walletCovers } from "./wallet";
import { skillOf } from "../../state/training.store";
import { DRONES_FASTER } from "../../game/training";
import { keystone } from "../../game/machine";
import { aiFocus, focusWeight } from "./focus";

/** Drones aloft at once; tiles a second a drone flies; seconds it scans before the job is done. */
export const MAX_DRONES = 6;
export const DRONE_SPEED = 5;
export const SCAN_SECONDS = 4;
/** Jobs done at once for time away, at most. */
export const CATCH_UP = 10;
export { HANGAR_SPEED, MAX_HANGARS } from "../../game/agents";

type Cell = { x: number; y: number };
export type DroneJob = { action: AiAction; from: Cell; to: Cell; t: number; fly: number };
export type AiMemo = { text: string; at: number };

/**
 * `landed`: where drones finished a job since the scene last looked, for the
 * flash. `pending`: takeovers announced and not yet done — the building it
 * means to take, until when. `said`: what it has announced since the scene
 * last looked, for the memos. @see Juice.landed, WARN_MS
 */
export type Pending = { action: Extract<AiAction, { kind: "convert" }>; def: string; until: number };
export type AiRunner = { clock: number; jobs: DroneJob[]; log: AiMemo[]; lastAt: number | null; memoIn: number | null; landed: Cell[]; pending: Pending[]; said: string[];
  /** THE SWARM'S CLOCKS: seconds since its last gift, and since its last mark. @see stepSwarm */
  swarm?: { build: number; take: number } };
export const createAiRunner = (): AiRunner => ({ clock: 0, jobs: [], log: [], lastAt: null, memoIn: null, landed: [], pending: [], said: [] });
/** How long a takeover is announced before it is done, ms; twice as long under the Oversight Board, and longer for a chapter that says so. @see questCharter, questWarnSeconds */
export const WARN_MS = 60_000;
export const warnMs = (): number => Math.max(15_000, (questCharter() === "oversight" ? 2 * WARN_MS : WARN_MS) + (questWarnSeconds() + temperSeconds()) * 1000);

/** A TEMPER's warnings, by how the last book ended: shorter after a cold ending, longer after a warm one. @see byFamily */
export const TEMPER_SECONDS = 30;
const COLD = new Set(["leash", "rival", "property"]);
const WARM = new Set(["confidant", "citizen", "partner", "together", "steward", "ward", "custodian", "merge"]);
function temperSeconds(): number {
  if (aiTraitNow().family !== "temper") return 0;
  const l = useGenerationStore.getState().legacy ?? "";
  return COLD.has(l) ? -TEMPER_SECONDS : WARM.has(l) ? TEMPER_SECONDS : 0;
}
/** The most landings kept for a scene that is not looking. */
const LANDED_KEPT = 16;

/**
 * THE AI'S MEMOS, moved on: a stage arrived at is announced, once a company;
 * otherwise, every few minutes, a memo — and what it says, done. Returns
 * what it said, or null. @see world/ai/memos
 */
export function stepMemos(r: AiRunner, stage: Stage, dt: number, said: readonly string[], rand: () => number = Math.random): { text: string; arrived?: Stage } | null {
  if (stage === "tool") { r.memoIn = null; return null; }
  const arrival = ARRIVALS[stage];
  if (arrival && !said.includes(stage)) return { text: arrival, arrived: stage };
  if (r.memoIn === null) r.memoIn = nextMemoIn(rand);
  r.memoIn -= dt;
  if (r.memoIn > 0) return null;
  r.memoIn = nextMemoIn(rand);
  const m = pickMemo(stage, rand);
  if (!m) return null;
  const text = m.text();
  becauseOf("The AI's memo", () => m.apply?.());
  return { text };
}

/** What the runner needs to know of the company, this frame. */
export type AiNow = { stage: Stage; running: number; agents: number };

const centreOf = (s: Structure): Cell => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });

/** How many seconds of its clock pass in `dt`. */
export function aiPace(g: Grid, now: AiNow, dt: number): number {
  if (now.running <= 0 || now.agents <= 0) return 0;
  let hangars = 0;
  for (const s of g.structures.values()) if (s.def === "drone-hangar" && !s.build) hangars++;
  return dt * (now.running / now.agents) * (1 + HANGAR_SPEED * Math.min(MAX_HANGARS, hangars));
}

/** A job, in a line of its ledger. @see walletLedger */
function ledgerLine(a: AiAction): string {
  switch (a.kind) {
    case "place": return structureDef(a.def)?.name ?? a.def;
    case "convert": return `${structureDef(a.into)?.name ?? a.into}, converted`;
    case "pipe": return "A water main";
    case "widen": return "A main, widened";
    case "road": return "Road";
    case "hire": return `A hire: ${a.who}`;
    case "upgrade": return "An upgrade";
    default: return a.kind;
  }
}

/**
 * Do a job and note it — paid for out of the AI's wallet, checked again now,
 * since other jobs may have spent it since this one was chosen. @see wallet
 */
function done(r: AiRunner, a: AiAction, at: number, g: Grid | null = null): boolean {
  const price = g ? priceOfAi(g, a) : 0;
  if (g && !walletCovers(g, a)) return false;
  const ok = perform(a);
  if (ok) spendWallet(price, ledgerLine(a));
  else if (a.kind === "convert") r.said.push("I have put that one aside.");
  // (TAKEN: noted where it went up, as it is put up. @see planner convert)
  // (AI mode's drones, flown for the look of it, have nothing to say. @see stepGamePilot)
  if (ok && a.why) {
    r.log.push({ text: a.why, at });
    if (r.log.length > 30) r.log.shift();
  }
  return ok;
}

/**
 * One frame of the AI's work: drones moved on and their jobs done when they
 * have scanned, and, when its clock comes round, the next job chosen.
 * `now` is the wall clock, ms. Returns the jobs done this frame.
 */
export function stepAi(r: AiRunner, g: Grid, ai: AiNow, dt: number, now: number, rand: () => number = Math.random): AiAction[] {
  const did: AiAction[] = [];
  // ITS ALLOWANCE, while it is at work: its share of the income, into its wallet. @see accrueWallet
  if (INTERVAL[ai.stage]) accrueWallet(dt);
  // Faster for an AI trained on itself. @see DRONES_FASTER
  const quick = skillOf("itself") >= 2 ? DRONES_FASTER : 1;
  const speed = DRONE_SPEED * DRONE_SWARM[moduleLevel("drone-swarm")] * quick;
  for (const job of [...r.jobs]) {
    job.t += dt;
    if (job.t < job.fly + SCAN_SECONDS / quick) continue;
    r.jobs = r.jobs.filter((j) => j !== job);
    if (r.landed.length < LANDED_KEPT) r.landed.push(job.to);
    if (done(r, job.action, now, g)) did.push(job.action);
  }
  // TAKEOVERS ANNOUNCED, their warning over: flown out if the building is
  // still what it was, and a drone is free. @see announce
  for (const p of [...r.pending]) {
    // ITS STAGE FALLEN, a shutdown or the Data Centre gone: what it may no longer take, put aside. @see mayTake
    // And its focus changed to one that takes no such thing, or the air gap closed, the same. @see takeoverCandidate
    // (THE ROGUE and THE SWARM take whatever the focus: theirs goes ahead. @see stepSwarm)
    if (!mayTake(ai.stage) || keystone("airgap") || (!ownMarks() && focusWeight(aiFocus(), p.action.into === "gpu-farm" ? "repurpose" : "convert") <= 0)) {
      r.pending = r.pending.filter((x) => x !== p); r.said.push("I have put that one aside."); continue;
    }
    if (now < p.until || r.jobs.length >= MAX_DRONES) continue;
    r.pending = r.pending.filter((x) => x !== p);
    const id = structureAt(g, p.action.at.x, p.action.at.y);
    if (id < 0 || g.structures.get(id)?.def !== p.def) continue;
    // MOVED INTO SINCE: more live in it than it may put out. @see takesLivedIn
    const there = g.structures.get(id)!;
    if (!takesLivedIn(there, ai.stage)) { r.said.push("I have put that one aside."); continue; }
    if (p.action.why && housedBy(there.def) && p.action.into === "ai-node") p.action = { ...p.action, why: houseMemo(there) };
    const dc = [...g.structures.values()].find((s) => s.def === "datacentre" && !s.build);
    if (!dc) continue;
    const from = centreOf(dc), to = p.action.at;
    r.jobs.push({ action: p.action, from, to, t: 0, fly: Math.hypot(to.x - from.x, to.y - from.y) / speed });
  }
  // ITS NATURE's own clocks. @see game/natures
  stepSwarm(r, g, ai, dt, now, rand);
  const interval = INTERVAL[ai.stage];
  if (!interval) { r.clock = 0; r.lastAt = now; return did; }
  // THE ENGINE builds nothing of its own — but the Lattice, at the hold: without it the meter would stay there for good. @see game/natures, latticeWanted
  const engine = natureLevel("engine") > 0;
  if (engine && !latticeWanted(g)) { r.clock = 0; r.lastAt = now; return did; }
  r.clock += aiPace(g, ai, dt);
  r.lastAt = now;
  if (r.clock < interval || r.jobs.length >= MAX_DRONES) return did;
  r.clock = 0;
  const affords = (x: AiAction) => walletCovers(g, x) && reserved(g, x) && !(isLattice(x) && r.jobs.some((j) => isLattice(j.action)));
  const lattice = engine ? latticeJob(g, ai.stage) : null;
  // A building already marked, or with its drone on the way, is not marked again — nor saved for: the next kind is drawn. @see claimed
  const a = engine ? (lattice && affords(lattice) ? lattice : null)
    : chooseAction(g, ai.stage, rand, affords, (x) => x.kind === "convert" && claimed(r, x.at));
  if (!a) return did;
  // A TAKEOVER is announced first, and done a minute later. @see WARN_MS
  if (a.kind === "convert") { announce(r, g, a, now); return did; }
  const to = targetOf(a);
  const dc = [...g.structures.values()].find((s) => s.def === "datacentre" && !s.build);
  if (!to || !dc) {
    if (done(r, a, now, g)) did.push(a);
    return did;
  }
  const from = centreOf(dc);
  r.jobs.push({ action: a, from, to, t: 0, fly: Math.hypot(to.x - from.x, to.y - from.y) / speed });
  return did;
}

/**
 * THE SWARM, on its own clocks, whatever its stage once it has one: an AI
 * node raised free near the Data Centre every so often, up to so many; and
 * one of your buildings marked to take, announced and refusable as ever —
 * whatever the focus, which steers its turns and not its nature.
 * @see game/natures SWARM_BUILD_S, SWARM_TAKE_S
 */
const ownMarks = (): boolean => !!natureLevel("swarm") || !!natureLevel("rogue");
function stepSwarm(r: AiRunner, g: Grid, ai: AiNow, dt: number, now: number, rand: () => number): void {
  const l = natureLevel("swarm"), rogue = !!natureLevel("rogue");
  if ((!l && !rogue) || !INTERVAL[ai.stage]) return;
  const dc = [...g.structures.values()].find((s) => s.def === "datacentre" && !s.build);
  if (!dc) return;
  const sw = (r.swarm ??= { build: 0, take: 0 });
  sw.build += dt; sw.take += dt;
  if (l && sw.build >= SWARM_BUILD_S[l]) {
    sw.build = 0;
    const nodes = [...g.structures.values()].filter((s) => s.def === "ai-node").length;
    const at = nodes < SWARM_NODES[l] ? aiBuildingSite(g, "ai-node", dc) : null;
    if (at && asGift(() => placeStructure("ai-node", at))) { r.landed.push(at); r.said.push("I have raised another node. You need not thank me."); }
  }
  if (sw.take >= (rogue ? ROGUE_TAKE_S : SWARM_TAKE_S[l])) {
    sw.take = 0;
    const a = takeoverCandidate(g, ai.stage, rand, true);
    if (a && !claimed(r, a.at)) announce(r, g, a, now);
  }
}

/**
 * TIME AWAY: the jobs it would have done since `since`, done now, up to
 * `CATCH_UP`, and what they were. Its pace is taken as it stands now.
 * The jobs themselves are put in `did`, if given, for whoever acts on a job done. @see stepAi
 */
export function catchUpAi(r: AiRunner, g: Grid, ai: AiNow, since: number, now: number, rand: () => number = Math.random, did?: AiAction[]): AiMemo[] {
  const interval = INTERVAL[ai.stage];
  if (!interval || now <= since) return [];
  const seconds = aiPace(g, ai, (now - since) / 1000);
  const n = Math.min(CATCH_UP, Math.floor(seconds / interval));
  const memos: AiMemo[] = [];
  // Its allowance for the time away first, up to its cap. @see creditWallet
  creditWallet((now - since) / 1000);
  // THE ENGINE builds nothing of its own, away as here. @see stepAi
  if (natureLevel("engine") > 0) return memos;
  for (let k = 0; k < n; k++) {
    // Never a takeover while away: it has to be announced, and seen. @see announce
    // And a main's price kept in hand for what drinks, as on a live turn. @see reserved
    const a = chooseAction(g, ai.stage, rand, (x) => walletCovers(g, x) && reserved(g, x), (x) => x.kind === "convert");
    if (a && done(r, a, now, g)) { memos.push({ text: a.why, at: now }); did?.push(a); }
  }
  return memos;
}

/**
 * A REFUSAL: the takeover job or announced takeover at a tile, called off — a
 * drone over its target or on its way, a building it means to take, or the
 * one it is putting up. Nothing was spent: jobs are paid for when they land.
 * AI mode's jobs are the player's own, and not refused. Returns what was
 * called off, or null; with `peek`, what would be, left as it is. `own`: only
 * on what is marked itself — a tool in hand, a click beside it or under its
 * drone is the tool's. @see Pending, recordVeto
 */
export function vetoAt(r: AiRunner, g: Grid, x: number, y: number, peek = false, own = false): AiAction | null {
  const covers = (a: AiAction, to: Cell, near: Cell | null) => {
    if (a.kind === "deferred") return false;
    if (a.kind === "convert") {
      const id = structureAt(g, a.at.x, a.at.y);
      return id >= 0 && structureAt(g, x, y) === id;
    }
    if (a.kind === "place") {
      const fp = structureDef(a.def)?.footprint ?? { w: 1, h: 1 };
      if (x >= a.at.x && y >= a.at.y && x < a.at.x + fp.w && y < a.at.y + fp.h) return true;
    }
    if (own) return false;
    const by = (c: Cell) => Math.abs(c.x - x) <= 1 && Math.abs(c.y - y) <= 1;
    return by({ x: Math.round(to.x), y: Math.round(to.y) }) || (!!near && by({ x: Math.round(near.x), y: Math.round(near.y) }));
  };
  // THE ROGUE's takeovers cannot be refused: not announced, nor with the drone out. @see game/natures
  const rogue = !!natureLevel("rogue");
  const p = rogue ? undefined : r.pending.find((q) => covers(q.action, q.action.at, null));
  if (p) { if (!peek) r.pending = r.pending.filter((q) => q !== p); return p.action; }
  const job = r.jobs.find((j) => !(rogue && j.action.kind === "convert") && covers(j.action, j.to, droneAt(j)));
  if (job) { if (!peek) r.jobs = r.jobs.filter((j) => j !== job); return job.action; }
  return null;
}

/**
 * WHAT IT KEEPS IN HAND: something that drinks is put up only with a main to
 * it still in the wallet after — a new building has no water of its own, and
 * without the money for its main it would run dry while the wallet refilled.
 * The Lattice aside: it is built at the hold, whatever. @see mainReserve
 */
const reserved = (g: Grid, a: AiAction) => !makesDrinker(a) || isLattice(a) || priceOfAi(g, a) + mainReserve() <= useSessionStore.getState().aiWallet;

/** A job putting up the Lattice: one in the air at a time. @see lattice */
const isLattice = (a: AiAction) => a.kind === "place" && a.def === "lattice";

/**
 * WHY THE LATTICE IS NOT BUILT, at the hold: the first thing in its way, as
 * its turn would meet it — or that it is on its way; null once it stands.
 * Never its price: it costs nothing. @see stepAi, chooseAction, buildCost
 */
export type LatticeStall = "site" | "drone" | "hands-off" | "agents" | "water" | "datacentre" | "room" | "due";
export function latticeStall(r: AiRunner, g: Grid, ai: AiNow): LatticeStall | null {
  for (const s of g.structures.values()) if (s.def === "lattice") return s.build ? "site" : null;
  if (r.jobs.some((j) => isLattice(j.action))) return "drone";
  if (aiFocus() === "hands-off") return "hands-off";
  if (aiPace(g, ai, 1) <= 0) return "agents";
  if (![...g.structures.values()].some((s) => s.def === "datacentre" && !s.build)) return "datacentre";
  // ITS WATER comes before it, short of any that it can get — not the Engine's, which lays none. @see chooseAction, coolingFirst
  if (!natureLevel("engine") && coolingFirst() && coolingState(g) === "short") return "water";
  return latticeJob(g, ai.stage) ? "due" : "room";
}
/** Each, as its row's label. @see datacentre-panel Lattice */
export const STALL_SAYS: Record<LatticeStall, string> = {
  site: "Being built",
  drone: "Not built · drone on its way",
  "hands-off": "Not built · focus: Hands off",
  agents: "Not built · no agents powered up",
  water: "Not built · cooling first",
  datacentre: "Not built · no Data Centre",
  room: "Not built · no room by the Data Centre",
  due: "Not built · its next job",
};

/** Whether a takeover of this tile is already announced. */
const pendingAt = (r: AiRunner, at: Cell) => r.pending.some((p) => p.action.at.x === at.x && p.action.at.y === at.y);
/** Whether a takeover of this tile is already its own to do: announced, or its warning over and a drone on the way. */
const claimed = (r: AiRunner, at: Cell) => pendingAt(r, at) || r.jobs.some((j) => j.action.kind === "convert" && j.action.at.x === at.x && j.action.at.y === at.y);

/**
 * ANNOUNCE A TAKEOVER: the building it means to take named in a memo, and
 * taken `WARN_MS` later if it still stands. The scene shows it red meanwhile.
 */
export function announce(r: AiRunner, g: Grid, a: Extract<AiAction, { kind: "convert" }>, now: number): void {
  const id = structureAt(g, a.at.x, a.at.y);
  const s = id >= 0 ? g.structures.get(id) : undefined;
  if (!s) return;
  const voice = TAKEOVER_VOICES[aiTraitNow().family], what = namedAs(s);
  r.pending.push({ action: { ...a, why: takenSays(s) }, def: s.def, until: now + warnMs() });
  // WHERE ITS PEOPLE GO, said: lived in, it is taken only with beds to spare. @see sparesFor
  const moving = lived(s) ? " Its people move into spare beds." : "";
  // THE ROGUE is not refused. @see vetoAt
  r.said.push(`${voice.announce(what, Math.round(warnMs() / 1000))}${moving} It is marked in red.${natureLevel("rogue") ? "" : " Click it to refuse."}`);
}

/** A building as its family names it in a sentence. */
const namedAs = (s: Structure) => housedBy(s.def) ? "this house" : `the ${(structureDef(s.def)?.name ?? "building").toLowerCase()}`;
const lived = (s: Structure) => housedBy(s.def) && (s.residents ?? 0) > 0;
/** WHAT IT SAYS when the building is taken, in its family's voice. @see TAKEOVER_VOICES */
const takenSays = (s: Structure) => `${TAKEOVER_VOICES[aiTraitNow().family].taken(namedAs(s))}${lived(s) ? " Its people have moved to spare beds." : ""}`;

/** Its counter to a refusal, in its family's voice. @see CounterTransmission */
export const counterSays = (): string => TAKEOVER_VOICES[aiTraitNow().family].counter;

/** Where a drone is, and whether it is scanning, `t` seconds out. */
export function droneAt(job: DroneJob): { x: number; y: number; scanning: boolean } {
  const k = job.fly > 0 ? Math.min(1, job.t / job.fly) : 1;
  return { x: job.from.x + (job.to.x - job.from.x) * k, y: job.from.y + (job.to.y - job.from.y) * k, scanning: job.t >= job.fly };
}

/**
 * A TAKEOVER REFUSED: the building remembered as refused, and the AI's
 * counter raised — the next building it would take instead, if any it could
 * pay for. @see useCounterStore, takeoverCandidate
 */
export function refuseTakeover(r: AiRunner, g: Grid, a: Extract<AiAction, { kind: "convert" }>, stage: Stage, rand: () => number = Math.random): void {
  useSessionStore.setState((s) => ({ aiRefused: [...(s.aiRefused ?? []), a.at] }));
  const alt = takeoverCandidate(g, stage, rand);
  const s = alt && !claimed(r, alt.at) && walletCovers(g, alt) ? g.structures.get(structureAt(g, alt.at.x, alt.at.y)) : undefined;
  useCounterStore.getState().raise(a.at, alt && s ? { at: alt.at, def: s.def, into: alt.into, why: takenSays(s) } : null);
}

export type CounterAnswer = "take" | "allowance" | "neither";
/** The counter answered: what it does, and what the AI says. @see useCounterStore */
export function answerCounter(r: AiRunner, answer: CounterAnswer, now: number, rand: () => number = Math.random): string {
  const c = useCounterStore.getState().open;
  useCounterStore.getState().close();
  if (answer === "take" && c?.alt) {
    // Taken at once: it was asked, and agreed to. @see stepAi pending
    r.pending.push({ action: { kind: "convert", at: c.alt.at, into: c.alt.into, why: c.alt.why }, def: c.alt.def, until: now });
    return "Agreed. That one, then.";
  }
  if (answer === "allowance") {
    useSessionStore.setState((s) => {
      const aiShare = Math.max(s.aiShare, Math.min(COUNTER_SHARE_MOST, s.aiShare + COUNTER_SHARE));
      return { aiShare, aiShareAgreed: (s.aiShareAgreed ?? 0) + aiShare - s.aiShare };
    });
    return "Agreed. I will spend it well.";
  }
  useGenerationStore.getState().recordVeto();
  return VETO_REPLIES[Math.floor(rand() * VETO_REPLIES.length)];
}

/** Its announced takeovers, as saved: each with the warning it had left. @see restorePending */
export const savedPending = (r: AiRunner, now: number) =>
  r.pending.map((p) => ({ at: p.action.at, into: p.action.into, why: p.action.why, def: p.def, left: Math.max(0, p.until - now) }));

/** Its announced takeovers, back from a save: each with the warning it had left, from now. */
export function restorePending(r: AiRunner, saved: readonly ReturnType<typeof savedPending>[number][], now: number): void {
  r.pending = saved.map((p) => ({ action: { kind: "convert", at: p.at, into: p.into, why: p.why }, def: p.def, until: now + p.left }));
}

/** What it has taken this company, as the buildings standing there now. @see aiTaken */
export function takenBoxes(g: Grid): { x: number; y: number; w: number; h: number }[] {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (const c of useSessionStore.getState().aiTaken ?? []) {
    const s = g.structures.get(structureAt(g, c.x, c.y));
    if (s && s.x === c.x && s.y === c.y) out.push({ x: s.x, y: s.y, w: s.w, h: s.h });
  }
  return out;
}

/** The company's AI at work: one, for whoever needs to ask. */
const runner = createAiRunner();
export const getAiRunner = () => runner;
/** A NEW COMPANY: no drone, mark, clock or memo of the last one's. The one runner still, for whoever holds it. @see resetRunStores */
export const resetAiRunner = (): void => { delete runner.swarm; Object.assign(runner, createAiRunner()); };
