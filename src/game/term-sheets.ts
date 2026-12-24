/**
 * TERM SHEETS — the sponsor's goal for this company, chosen at founding,
 * paying a kicker on top of the Equity the sale pays if it is met when the
 * company is sold. Four sponsors are offered, a different four for different
 * land, rerolled for an Exit. The goals are measured here; who the sponsors
 * are and what they do to the run, in sponsors. @see termBonusNow, TermSheetSelect
 */
import { runningAgents } from "../state/agents.store";
import { useAiSingularityStore } from "../state/ai-singularity.store";
import { useGeneratorStore } from "../state/generators.store";
import { useInnovationStore } from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { playedMs, useSessionStore } from "../state/session.store";
import { useTeamLeadersEmployeesStore } from "../state/team-leaders.store";
import { useUpgradeStore } from "../state/upgrades.store";
import { useValuationStore } from "../state/valuation.store";
import { formatCurrency } from "../utils/money-utils";
import { IT_SPONSOR, SPONSORS, sponsorNow, sponsorOf, type GoalSpec, type Metric, type Sponsor } from "./sponsors";

/** What the map says, for the goals that are about it. @see setTermReader */
export type TermReading = { houses: number; wonders: number; projects?: number };

/** Where a goal stands: how far along, of how much, and whether it is met. */
export type TermProgress = { have: number; need: number; met: boolean; text: string };

export type TermSheet = {
  id: string;
  /** Who is offering it. */
  investor: string;
  /** The goal, as the sponsor puts it. */
  goal: string;
  /** What meeting it adds to the sale's Equity, as a share. */
  bonus: number;
  progress: (now: TermNow) => TermProgress;
};

/** Everything a goal is read from, at the sale. */
export type TermNow = Required<TermReading> & Record<Exclude<Metric, keyof TermReading>, number> & { secondsIn: number };

/** The first investor's deadline for the quick sale, seconds. */
export const QUICK_SALE = 2.5 * 3600;

const clock = (s: number) => {
  const m = Math.max(0, Math.round(s / 60));
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
};
const amount = (n: number, money?: boolean) => (money ? formatCurrency(n) : n.toLocaleString("en-GB"));

/** How far a figure is towards what is asked, as finely as that is said: two figures under one, a tenth under a
 * hundred, whole from there. Rounded down, so it never reads as met before it is. */
const asFar = (have: number, need: number) => {
  if (have >= need) return need;
  const fine = need < 1 ? 10 ** (1 - Math.floor(Math.log10(need))) : need < 100 ? 10 : 1;
  return Math.floor(have * fine + 1e-9) / fine;
};

/** A count asked for at a scale: harder asks more (never under one, a meter never over 99, leaders never over the three there can be). */
const more = (base: number, k: number, metric: Metric) => {
  // (A rate under one — innovation a second — kept to two figures, not rounded up to one.)
  const n = base < 1 ? Number((base * k).toPrecision(2)) : Math.max(1, Math.round(base * k));
  if (metric === "leaders") return Math.min(3, n);
  return metric === "singularity" || metric === "morale" ? Math.min(99, n) : n;
};
/** A ceiling at a scale: harder allows less — for a negative one, further below nought. */
const fewer = (base: number, k: number) => (base >= 0 ? Math.floor(base / k) : Math.round(base * k));

/** A GOAL, from its spec: what it says at a scale, and where the company stands against it. */
function goalOf(g: GoalSpec): { goalAt: (k: number) => string; progress: (n: TermNow, k?: number) => TermProgress } {
  switch (g.kind) {
    case "more": return {
      goalAt: (k) => `${amount(more(g.base, k, g.metric), g.money)} ${g.unit} when you sell`,
      progress: (n, k = 1) => {
        const need = more(g.base, k, g.metric), have = n[g.metric];
        return { have, need, met: have >= need, text: `${amount(asFar(have, need), g.money)}/${amount(need, g.money)} ${g.unit}` };
      },
    };
    case "fewer": return {
      goalAt: (k) => `No more than ${fewer(g.base, k).toLocaleString("en-GB")} ${g.unit} when you sell`,
      progress: (n, k = 1) => {
        const need = fewer(g.base, k), have = Math.round(n[g.metric]);
        return { have, need, met: have <= need, text: `${have} now, ${need} at most` };
      },
    };
    case "none": return {
      goalAt: () => `No ${g.unit} when you sell`,
      progress: (n) => {
        const have = Math.round(n[g.metric]);
        return { have, need: 0, met: have === 0, text: have === 0 ? `None so far` : `${have} now: none allowed` };
      },
    };
    case "within": return {
      goalAt: (k) => `Sell within ${clock(g.seconds / k)} of play`,
      progress: (n, k = 1) => {
        const by = g.seconds / k;
        return { have: n.secondsIn, need: by, met: n.secondsIn <= by, text: n.secondsIn <= by ? `${clock(by - n.secondsIn)} left` : "Too late" };
      },
    };
    case "after": return {
      goalAt: (k) => `Play the company for ${clock(g.seconds * k)} before selling`,
      progress: (n, k = 1) => {
        const from = g.seconds * k;
        return { have: n.secondsIn, need: from, met: n.secondsIn >= from, text: n.secondsIn >= from ? "Free to sell" : `${clock(from - n.secondsIn)} to play` };
      },
    };
    case "window": return {
      goalAt: (k) => `Sell between ${clock(g.from)} and ${clock(g.from + (g.to - g.from) / k)} of play`,
      progress: (n, k = 1) => {
        const to = g.from + (g.to - g.from) / k, t = n.secondsIn;
        return {
          have: t, need: to, met: t >= g.from && t <= to,
          text: t < g.from ? `Opens in ${clock(g.from - t)}` : t <= to ? `Open: ${clock(to - t)} left` : "The window has closed",
        };
      },
    };
  }
}

const sheetOf = (s: Sponsor): TermSheet => {
  const g = goalOf(s.goal);
  return { id: s.id, investor: s.name, goal: g.goalAt(1), bonus: s.kicker, progress: (n) => g.progress(n) };
};

export const TERM_SHEETS: readonly TermSheet[] = SPONSORS.map(sheetOf);

/** A sheet by its sponsor: one of the funds', or Its, which is not among them. @see itSponsor */
export const termSheet = (id: string | null | undefined): TermSheet | null =>
  (id === IT_SPONSOR ? sheetOf(sponsorOf(id)!) : TERM_SHEETS.find((t) => t.id === id) ?? null);

/** One draw of `n`: the eight shuffled by a seed, and the first of them taken. */
function draw(seed: number, n: number): TermSheet[] {
  const all = [...TERM_SHEETS];
  // mulberry32: a neighbouring seed, or the next reroll, is a different draw.
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, n);
}

/**
 * The `n` offered for a seed and a reroll: the same land and the same reroll,
 * the same ones; another reroll, another draw — and never the sponsors just
 * turned down in another order: a reroll is paid for. @see TermSheetSelect
 */
export function termSheetsFor(seed: number, n = 4, reroll = 0): TermSheet[] {
  const of = (again: number) => draw(seed + Math.imul(reroll, 0x9e3779b1) + Math.imul(again, 0x85ebca6b), n);
  if (reroll <= 0 || n >= TERM_SHEETS.length) return of(0);
  const before = new Set(termSheetsFor(seed, n, reroll - 1).map((t) => t.id));
  // (Drawn again, a few times at most, while it is the same ones as were on offer.)
  for (let again = 0; ; again++) {
    const sheets = of(again);
    if (again >= 16 || sheets.some((t) => !before.has(t.id))) return sheets;
  }
}

/**
 * THE REROLLS PAID FOR, by the land's seed, for one founding: the Exit is spent for good, so the draw it bought is
 * still the one on offer when the step is gone back from and come to again. Forgotten when the company is founded,
 * and when a founding begins: the same land, the same sponsors.
 */
const REROLLED = new Map<number, number>();
export const rerollsPaid = (seed: number): number => REROLLED.get(seed) ?? 0;
export const noteReroll = (seed: number): void => { REROLLED.set(seed, rerollsPaid(seed) + 1); };
export const forgetRerolls = (): void => REROLLED.clear();

let reader: (() => TermReading) | null = null;

/** Tell the term sheet how to ask the map; returns a function that stops it. */
export function setTermReader(read: () => TermReading): () => void {
  reader = read;
  return () => { if (reader === read) reader = null; };
}

/** What every goal is read from, now. */
export function termNow(): TermNow {
  const s = useSessionStore.getState();
  const gen = useGeneratorStore.getState();
  const count = (id: string) => gen.generators.find((g) => g.id === id)?.amount ?? 0;
  const inn = useInnovationStore.getState();
  const val = useValuationStore.getState();
  const map = reader?.() ?? { houses: 0, wonders: 0 };
  // Morale: the average over the kinds employed (none employed, nought).
  const kinds = gen.generators.filter((g) => g.amount > 0);
  const morale = kinds.length ? kinds.reduce((sum, g) => sum + (gen.satisfactionScores[g.id as keyof typeof gen.satisfactionScores] ?? 0), 0) / kinds.length : 0;
  return {
    houses: map.houses, wonders: map.wonders, projects: map.projects ?? 0,
    // (By the time played: what it has stood paused, the pause it stands in now, and time away are not counted. @see shiftClocks, noteAway)
    secondsIn: playedMs() / 1000,
    agents: runningAgents(),
    interns: count("intern"), vibe: count("vibe_coder"), tenx: count("10x_dev"),
    employees: gen.generators.reduce((n, g) => n + g.amount, 0),
    minKind: Math.min(count("intern"), count("vibe_coder")),
    mps: gen.getMoneyPerSecond(), ips: gen.getInnovationPerSecond(),
    money: useMoneyStore.getState().money.toNumber(),
    valuation: val.accruedThisRun.toNumber(),
    mandates: Object.values(val.mandateLevels).reduce((n, l) => n + l, 0),
    innovation: inn.innovation.toNumber(),
    managerTiers: Object.values(inn.managers).reduce((n, m) => n + m.tier.floor().toNumber(), 0),
    upgrades: useUpgradeStore.getState().unlockedUpgradeIds.length,
    // LEADERS PLACED: hired and put in a building, one a kind. @see game/leaders
    leaders: useTeamLeadersEmployeesStore.getState().employees.filter((l) => l.placedAt !== null).length,
    morale,
    singularity: useAiSingularityStore.getState().value,
    routes: s.routes,
    portIncome: s.portIncomePerSecond,
  };
}

/**
 * This run's term sheet and where it stands, or null with none: its goal and
 * its kicker. A run signed with a sponsor who is no longer offered has none.
 */
export function termStatus(): { sheet: TermSheet; progress: TermProgress; goal: string; bonus: number } | null {
  const sheet = termSheet(sponsorNow()?.id);
  if (!sheet) return null;
  return { sheet, progress: sheet.progress(termNow()), goal: sheet.goal, bonus: sheet.bonus };
}

/** What the term sheet adds to a sale now: its bonus if met, else nothing. */
export function termBonusNow(): number {
  const t = termStatus();
  return t?.progress.met ? t.bonus : 0;
}
