/**
 * HOLD THE LINE: the shutdown, and the fight for a seal, played — a line
 * defence. A few LANES of cells run from the line you hold, on the left, to
 * where it comes in, on the right. Its PACKETS come down the lanes; what you
 * place in the cells stops them. Hold until the clock runs out.
 *  - CHARGE comes in steadily, and pays for what you place.
 *  - A SENTRY fires down its lane at whatever is in front of it.
 *  - A FIREWALL blocks its lane until it is chewed through. A few, and free.
 *  - A PURGE clears its whole lane, once, and is gone.
 *  - A lane is MARKED a moment before something comes down it.
 *  - PACKETS are plain; RUNNERS are quick and slight; WORMS are slow, heavy,
 *    and chew twice as hard.
 *  - A packet at the line is a HIT. The line takes a few.
 * Few decisions, and each counts: where the next sentry goes, when a firewall
 * is spent. Nothing is dealt that cannot be held. A FIGHT is the numbers of
 * one: what a seal's own rule, the seals already broken and the run's
 * containment make of them. Pure: stepped with the seconds gone by and a
 * source of chance. @see fightOf, HoldLine
 */

/** The lanes, the cells in each, the seconds to hold for, the firewalls, and the hits the line takes. */
export const LANES = 5;
export const COLS = 9;
export const SECONDS = 75;
export const FIREWALLS = 3;
export const INTEGRITY = 3;

/** Seconds before anything comes: the lanes yours to set. */
export const GRACE_S = 5;

/** CHARGE: what you start with, and what comes in a second. */
export const CHARGE = { start: 10, rate: 0.55 } as const;

export type UnitKind = "sentry" | "wall" | "purge";
/** What each costs in charge; a firewall is free, and counted. */
export const COST: Record<UnitKind, number> = { sentry: 5, wall: 0, purge: 7 };
/** A sentry: its health, the seconds between shots, what a shot does, and how fast a shot flies, in cells a second. */
export const SENTRY = { hp: 5, every: 1, damage: 1, bolt: 9 } as const;
/** A firewall's health. */
export const WALL_HP = 16;

export type FoeKind = "packet" | "runner" | "worm";
/** Its packets: health, cells a second, and what each chews a second off whatever blocks it. */
export const FOES: Record<FoeKind, { hp: number; speed: number; chew: number; threat: number }> = {
  packet: { hp: 4, speed: 0.42, chew: 1, threat: 1 },
  runner: { hp: 2, speed: 0.85, chew: 0.5, threat: 0.8 },
  worm: { hp: 13, speed: 0.26, chew: 2, threat: 2.6 },
};
/** HOW MUCH COMES: threat a second at the start of the clock and at its end; how long a lane is marked first. */
export const FLOW = { start: 0.42, end: 1.1, mark: 1.6 } as const;
/** From what share of the clock runners come, and worms. */
export const FROM = { runner: 0.18, worm: 0.25 } as const;
/**
 * THE LAST OF THE CLOCK: nothing is sent that could not reach the line before it runs out — so what is on the lanes
 * at the end is all still a threat. The slow ones stop coming first; the last sent are runners, and fewer: this
 * share of what would come. @see reaches
 */
export const RUSH = 0.6;
/** Asleep, how much comes at the start of the clock and at the end, of what would. @see Fight.wakes */
export const WAKE = { asleep: 0.35, awake: 1.3 } as const;
/** The lanes where the dark begins: what is past it is not shown. @see Fight.fog */
export const FOG_FROM = 0.5;

/** A share of the clock from which a rule holds: from the start, or never. */
export const ON = 0, OFF = Infinity;

export type Fight = {
  /** The seal fought for; none, for a shutdown. */
  seal: number | null;
  /** The rule, said to whoever is about to play it. */
  rule: string;
  seconds: number;
  firewalls: number;
  integrity: number;
  lanes: number;
  /** How fast its packets come, of what they would: over one, faster. */
  pace: number;
  /** What a sentry's shot does, of what it would. */
  push: number;
  /** A firewall's health, of what it would be. */
  wall: number;
  /** IT IS ASLEEP: little comes at first, and more than usual by the end. */
  wakes: boolean;
  /** IT HAS READ YOU: it comes down the lane you have defended least. */
  reads: boolean;
  /** EVERYTHING IS BILLED: the charge you have, all of it at the start, and no more comes. None: it comes in steadily. */
  budget: number | null;
  /** IT IS WATCHING, NOT YOU: the far half of every lane is dark. From this share of the clock. */
  fog: number;
  /** THERE ARE MORE OF THEM: what comes, comes down two lanes at once. From this share of the clock. */
  pairs: number;
  /** IT SUBMITS CHANGES: the share of its marks that are feints — a lane marked, and nothing comes. */
  feints: number;
};

export type Unit = { kind: "sentry" | "wall"; lane: number; col: number; hp: number; of: number; cool: number };
export type Foe = { id: number; kind: FoeKind; lane: number; x: number; hp: number; of: number; blocked: boolean };
export type Bolt = { lane: number; x: number };
/** A lane marked: at `at` something comes down it — or, a feint, nothing does. */
export type Mark = { lane: number; at: number; kind: FoeKind; feint: boolean };

export type Line = {
  units: Unit[];
  foes: Foe[];
  bolts: Bolt[];
  marks: Mark[];
  /** Seconds of play. */
  t: number;
  charge: number;
  integrity: number;
  firewalls: number;
  /** Threat saved up to send, and what it is saved for: chosen once, and kept till it is sent. The ids given out; hits taken; packets stopped; lanes purged, and when. */
  threat: number;
  next: FoeKind | null;
  ids: number;
  hits: number;
  stopped: number;
  purged: { lane: number; at: number }[];
  over: "held" | "through" | null;
};

const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));

/** The game, dealt: every lane clear. */
export function startLine(f: Fight): Line {
  return {
    units: [], foes: [], bolts: [], marks: [], t: 0, charge: f.budget ?? CHARGE.start, integrity: f.integrity, firewalls: f.firewalls,
    threat: 0, next: null, ids: 0, hits: 0, stopped: 0, purged: [], over: null,
  };
}

/** Whether a rule holds, this far through the clock. */
export const holds = (from: number, share: number): boolean => share >= from;

/** Threat a second it sends now. */
export function flowOf(f: Fight, share: number): number {
  return (f.wakes ? FLOW.end * lerp(WAKE.asleep, WAKE.awake, share) : lerp(FLOW.start, FLOW.end, share)) * f.pace;
}
/** Charge a second that comes in: none where it is billed; a little more with more lanes to hold. */
export const chargeRate = (f: Fight): number => (f.budget != null ? 0 : CHARGE.rate * Math.sqrt(f.lanes / LANES));

export const unitAt = (s: Line, lane: number, col: number): Unit | undefined => s.units.find((u) => u.lane === lane && u.col === col);

/** Seconds from a lane's marking to a packet of a kind at the line, nothing in its way. */
export const crossing = (f: Fight, kind: FoeKind): number => FLOW.mark + COLS / (FOES[kind].speed * f.pace);
/** Whether one of a kind, sent now, could reach the line before the clock runs out. */
export const reaches = (f: Fight, t: number, kind: FoeKind): boolean => t + crossing(f, kind) < f.seconds;

/** What it sends next: plain at first, then runners, then worms among them — and nothing that could not reach the line. None: nothing could. */
function nextKind(f: Fight, t: number, rand: () => number): FoeKind | null {
  const share = t / f.seconds, r = rand();
  const want: FoeKind = share >= FROM.worm && r < 0.2 ? "worm" : share >= FROM.runner && r < 0.5 ? "runner" : "packet";
  if (reaches(f, t, want)) return want;
  if (want === "worm" && reaches(f, t, "packet")) return "packet";
  return reaches(f, t, "runner") ? "runner" : null;
}

/** The lanes it comes down next: the least defended, if it has read you; else any. Two, when there are more of them. */
function comeDown(s: Line, f: Fight, share: number, rand: () => number): number[] {
  const order = Array.from({ length: f.lanes }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  if (f.reads) {
    const held = (lane: number) => s.units.filter((u) => u.lane === lane).length;
    order.sort((a, b) => held(a) - held(b));
    // (Mostly: read, and not ruled by it.)
    if (rand() < 0.3) order.push(order.shift()!);
  }
  return order.slice(0, holds(f.pairs, share) ? 2 : 1);
}

/** The game, `dt` seconds on. The same game, changed. */
export function stepLine(s: Line, f: Fight, dt: number, rand: () => number = Math.random): Line {
  if (s.over) return s;
  dt = Math.max(0, dt);
  s.t += dt;
  if (s.t >= f.seconds) { s.t = f.seconds; s.over = "held"; return s; }
  s.charge += chargeRate(f) * dt;
  s.purged = s.purged.filter((p) => s.t - p.at < 0.6);
  const share = s.t / f.seconds;

  // WHAT IT SENDS: threat saved up, spent on a lane marked first.
  if (s.t >= GRACE_S) {
    // (What it saves for is chosen once and kept: chosen afresh each step, the rare and dear were never sent, and what came went by the frame rate.)
    if (s.next && !reaches(f, s.t, s.next)) s.next = null;
    s.next ??= nextKind(f, s.t, rand);
    // (The last it can send are runners alone: fewer of them.)
    if (s.next) s.threat += flowOf(f, share) * (reaches(f, s.t, "packet") ? 1 : RUSH) * dt;
    if (s.next && s.threat >= FOES[s.next].threat) {
      const feint = rand() < f.feints, lanes = comeDown(s, f, share, rand);
      // (Two at once are never worms, and each is lighter: what comes is the same, spread.)
      const kind: FoeKind = lanes.length > 1 && s.next === "worm" ? "packet" : s.next;
      s.threat -= FOES[kind].threat * (feint ? 0.25 : lanes.length > 1 ? 1.6 : 1);
      for (const lane of lanes) s.marks.push({ lane, at: s.t + FLOW.mark, kind, feint });
      s.next = null;
    }
  }
  s.marks = s.marks.filter((m) => {
    if (s.t < m.at) return true;
    if (!m.feint) { const d = FOES[m.kind]; s.foes.push({ id: ++s.ids, kind: m.kind, lane: m.lane, x: COLS, hp: d.hp, of: d.hp, blocked: false }); }
    return false;
  });

  // ITS PACKETS: down the lane, until something is in the way; then they chew it.
  for (const foe of s.foes) {
    const d = FOES[foe.kind];
    const block = s.units.find((u) => u.lane === foe.lane && foe.x >= u.col && foe.x <= u.col + 1);
    foe.blocked = !!block;
    if (block) block.hp -= d.chew * dt;
    else foe.x -= d.speed * f.pace * dt;
  }
  s.units = s.units.filter((u) => u.hp > 0);

  // THE SENTRIES: a shot down the lane, when there is something in front to shoot at.
  for (const u of s.units) {
    if (u.kind !== "sentry") continue;
    u.cool -= dt;
    if (u.cool > 0 || !s.foes.some((x) => x.lane === u.lane && x.x >= u.col)) continue;
    // (From its own cell: what is chewing it, in that cell, is hit too.)
    s.bolts.push({ lane: u.lane, x: u.col });
    u.cool = SENTRY.every;
  }
  s.bolts = s.bolts.filter((b) => {
    const from = b.x;
    b.x += SENTRY.bolt * dt;
    const hit = s.foes.filter((x) => x.lane === b.lane && x.hp > 0 && x.x >= from - 0.3 && x.x <= b.x + 0.2).sort((a, c) => a.x - c.x)[0];
    if (hit) { hit.hp -= SENTRY.damage * f.push; return false; }
    return b.x < COLS + 0.5;
  });

  s.foes = s.foes.filter((foe) => {
    if (foe.hp <= 0) { s.stopped++; return false; }
    if (foe.x > 0) return true;
    // AT THE LINE: it takes the hit.
    s.hits++; s.integrity--;
    return false;
  });
  if (s.integrity <= 0) { s.integrity = 0; s.over = "through"; }
  return s;
}

/** Why a thing cannot be placed in a cell now; none, if it can. */
export function cannotPlace(s: Line, f: Fight, kind: UnitKind, lane: number, col: number): "over" | "taken" | "charge" | "none-left" | "off" | "empty" | null {
  if (s.over) return "over";
  if (lane < 0 || lane >= f.lanes || col < 0 || col >= COLS) return "off";
  if (kind === "wall" ? s.firewalls <= 0 : s.charge < COST[kind]) return kind === "wall" ? "none-left" : "charge";
  if (kind !== "purge" && unitAt(s, lane, col)) return "taken";
  // (A purge of a lane with nothing in it is charge thrown away: not taken.)
  if (kind === "purge" && !s.foes.some((x) => x.lane === lane)) return "empty";
  return null;
}

/** A thing placed in a cell. Whether it was. A purge clears its lane and leaves nothing standing in the cell. */
export function place(s: Line, f: Fight, kind: UnitKind, lane: number, col: number): boolean {
  if (cannotPlace(s, f, kind, lane, col)) return false;
  if (kind === "wall") s.firewalls--; else s.charge -= COST[kind];
  if (kind === "purge") {
    for (const foe of s.foes) if (foe.lane === lane) foe.hp = 0;
    s.stopped += s.foes.filter((x) => x.lane === lane).length;
    s.foes = s.foes.filter((x) => x.lane !== lane);
    s.purged.push({ lane, at: s.t });
    return true;
  }
  const hp = kind === "wall" ? WALL_HP * f.wall : SENTRY.hp;
  s.units.push({ kind, lane, col, hp, of: hp, cool: 0 });
  return true;
}

/** Whether a lane is marked now; and whether a point of a lane is in the dark. */
export const marked = (s: Line, lane: number): boolean => s.marks.some((m) => m.lane === lane);
export const inFog = (f: Fight, share: number, x: number): boolean => holds(f.fog, share) && x > COLS * FOG_FROM;

/** THE SHUTDOWN: the game with no seal's rule on it. */
export const SHUTDOWN: Fight = {
  seal: null, rule: "", seconds: SECONDS, firewalls: FIREWALLS, integrity: INTEGRITY, lanes: LANES, pace: 1, push: 1, wall: 1,
  wakes: false, reads: false, budget: null, fog: OFF, pairs: OFF, feints: 0,
};
