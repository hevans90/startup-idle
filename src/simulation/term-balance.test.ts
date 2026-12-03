/**
 * TERM SHEETS, MEASURED: each investor's opening deal played through the map
 * sim, and the Equity its sale pays an hour of run, against the same run with
 * no term sheet. For a handful across the goal kinds, also the deal with no
 * money taken and their plain milestone (Bootstrap + Plan), and with a Series
 * A. `BALANCE=1` runs and prints them all (`-t "every investor"` for the
 * table alone, `TERM_OPENINGS=1` for the openings without the variants);
 * without it, only the plumbing is checked.
 *
 * WHAT THE SIM CANNOT SEE: acquirers' offers (no "offer" event in its model:
 * exclusivity costs nothing here, and the "offer" column is the sale's Equity
 * times the premium the deal leaves, as if sold on an offer); ports and routes
 * (never met); placed leaders and board mandates (the sim buys neither); and
 * the town's bonus on a sale (no reader registered, so 0 for every run alike).
 * @see simulateMapRun's term and sales options
 */
import { describe, expect, jest, test } from "bun:test";

import { OFFER_PREMIUM } from "../game/acquisition";
import { dealEffects, openingDeal, option, willSign, type Clauses } from "../game/term-deal";
import { INVESTORS } from "../game/term-investors";
import { TERM_SHEETS, termNow, type TermNow } from "../game/term-sheets";
import { getGeneratorCost } from "../utils/generator-utils";
import { useMoneyStore } from "../state/money.store";
import { useSessionStore } from "../state/session.store";
import { simulateMapRun, type MapRunReport, type SalePoint } from "./simulate-map-run";

const tick = () => jest.advanceTimersByTime.bind(jest);
const AFTER = [0, 30 * 60, 60 * 60];
/** How long after the first possible sale a goal is waited for. */
const UNTIL = 3 * 3600;
const run = (term?: { investor: string; clauses: Clauses }) =>
  simulateMapRun(tick(), { maxSimulatedSeconds: 86400, sales: { after: AFTER, until: UNTIL }, term });

/** Across the goal kinds: a deadline, a hold, a window, a count of the map, of staff, a ceiling, a promise, a figure. */
const SUBSET = ["quick", "patient", "clockwork", "town", "headcount", "lean", "noAgents", "unicorn"];

const h = (s: number | null | undefined) => (s == null ? "—" : `${(s / 3600).toFixed(2)}h`);
const perHour = (p: SalePoint) => p.exact / (p.at / 3600);
const premium = (c: Clauses) => {
  const o = dealEffects(c).offers;
  return o === "none" ? 1 : o === "halved" ? 1 + (OFFER_PREMIUM - 1) / 2 : OFFER_PREMIUM;
};
const short = (c: Clauses) => `${c.investment}/${c.board}/${c.pool}/${c.milestone}/${c.exclusivity}`;

describe("term sheets in the map sim", () => {
  test("signing pays the investment in and sets the session's deal", () => {
    const clauses: Clauses = { ...openingDeal("patient"), investment: "seriesA" };
    // No time at all: what the company starts with.
    const r = simulateMapRun(tick(), { maxSimulatedSeconds: 0, term: { investor: "patient", clauses } });
    const cash = dealEffects(clauses).cash;
    expect(cash).toBeGreaterThan(0);
    expect(r.termCash).toBe(cash);
    expect(useMoneyStore.getState().money.toNumber()).toBe((getGeneratorCost("intern", 1).toNumber() || 5) + cash);
    expect(useSessionStore.getState().termSheet).toBe("patient");
    expect(useSessionStore.getState().termClauses).toEqual(clauses);
  });

  test("a deal that changes nothing plays the baseline's run, and the goal is read", () => {
    const opts = { maxSimulatedSeconds: 20 * 60, events: false };
    const base = simulateMapRun(tick(), opts);
    const nothing: Clauses = { investment: "none", board: "founder", pool: "none", milestone: "standard", exclusivity: "open" };
    const deal = simulateMapRun(tick(), { ...opts, term: { investor: "smallTown", clauses: nothing } });
    expect(deal.firstHire).toEqual(base.firstHire);
    expect(deal.spentOnHires).toBe(base.spentOnHires);
    expect(deal.lots).toBe(base.lots);
    // Fifteen lived-in houses at most: met at the first reading, a minute in, and lost as the town grows.
    expect(deal.goal!.firstMet).toBe(60);
    expect(deal.goal!.lastMet!).toBeLessThan(20 * 60);
    expect(base.goal).toBeNull();
  });

  test.skipIf(!process.env.BALANCE)("every investor's deal, valued against no deal", () => {
    const base = run();
    const at = (r: MapRunReport, label: string) => r.sales.find((s) => s.label === label);
    // The game's floor and the figure before it agree. @see equityExact
    for (const s of base.sales) expect(Math.floor(s.exact)).toBe(s.equity);
    const baseBest = Math.max(...base.sales.map(perHour));
    console.log(`baseline: sale ${h(base.saleAt)} · ${base.sales.map((s) => `${s.label} ${s.exact.toFixed(1)} Eq @ ${h(s.at)} = ${perHour(s).toFixed(2)}/h`).join(" · ")}`);

    const rows: Record<string, unknown>[] = [];
    const row = (id: string, variant: string, clauses: Clauses) => {
      const r = run({ investor: id, clauses });
      const sheet = TERM_SHEETS.find((t) => t.id === id)!;
      const fx = dealEffects(clauses);
      const vs = (label: string) => {
        const s = at(r, label), b = at(base, label);
        if (!s || !b) return "—";
        return `${(((perHour(s) / perHour(b)) - 1) * 100).toFixed(0)}%${s.met ? "✓" : ""}`;
      };
      // The best sale a player could pick of those priced, and with an offer on it.
      const best = r.sales.reduce((a, s) => (perHour(s) > perHour(a) ? s : a));
      rows.push({
        investor: id, goal: sheet.goalAt(fx.goalScale), variant, deal: short(clauses), signs: willSign(id, clauses) ? "y" : "NO",
        kicker: `${Math.round(sheet.bonus * fx.bonusMult * 100)}%`, keep: `${Math.round((1 - fx.dilution) * fx.saleMult * 100)}%`,
        sale: h(r.saleAt), "Δsale min": r.saleAt !== null && base.saleAt !== null ? Math.round((r.saleAt - base.saleAt) / 60) : "—",
        "+0": vs("+0m"), "+30": vs("+30m"), "+60": vs("+60m"),
        "met": r.goal!.firstMet === null ? "never" : `${h(r.goal!.firstMet)}–${h(r.goal!.lastMet)}`,
        "goal sale": at(r, "goal") ? `${h(at(r, "goal")!.at)} ${(((perHour(at(r, "goal")!) / baseBest) - 1) * 100).toFixed(0)}%` : "—",
        "best/base": `${(((perHour(best) / baseBest) - 1) * 100).toFixed(0)}% @${best.label}`,
        "offer/base": `${(((perHour(best) * premium(clauses) / (baseBest * OFFER_PREMIUM)) - 1) * 100).toFixed(0)}%`,
        "at +0": at(r, "+0m")?.progress ?? "—",
      });
    };
    for (const i of INVESTORS) {
      const opening = openingDeal(i.id);
      row(i.id, "opening", opening);
      if (SUBSET.includes(i.id) && !process.env.TERM_OPENINGS) {
        row(i.id, "bootstrap+plan", { ...opening, investment: "none", milestone: "standard" });
        if (opening.investment !== "seriesA") row(i.id, "series A", { ...opening, investment: "seriesA" });
      }
    }
    console.table(rows);
  }, 1_800_000);
  test.skipIf(!process.env.BALANCE)("what every goal reads in the run with no deal", () => {
    const METRICS: (keyof TermNow)[] = [
      "houses", "wonders", "projects", "agents", "interns", "vibe", "tenx", "employees", "minKind",
      "mps", "money", "valuation", "innovation", "ips", "upgrades", "morale", "singularity",
    ];
    // An hour in, read from the tick: one call a simulated second.
    let seconds = 0, atHour: TermNow | null = null;
    const probe = (ms: number) => { jest.advanceTimersByTime(ms); if (++seconds === 3600) atHour = termNow(); };
    const r = simulateMapRun(probe, { maxSimulatedSeconds: 86400, sales: { after: [0, 3600] } });
    const fmt = (v: number) => (Math.abs(v) >= 1e5 ? v.toExponential(2) : Number(v.toPrecision(4)));
    const cols: Record<string, TermNow> = { "1.0h": atHour!, [`sale ${h(r.saleAt)}`]: r.sales[0].reading, [`sale+60m ${h(r.sales[1].at)}`]: r.sales[1].reading };
    console.table(Object.fromEntries(METRICS.map((m) => [m, Object.fromEntries(Object.entries(cols).map(([k, n]) => [k, fmt(n[m])]))])));
  }, 120_000);

  test.skipIf(!process.env.BALANCE)("the investment's cash, scaled: how much sooner the sale", () => {
    const toSale = (term?: { investor: string; clauses: Clauses }) =>
      simulateMapRun(tick(), { maxSimulatedSeconds: 86400, sales: { after: [0] }, term }).saleAt!;
    const base = toSale();
    // Only the cash: every other clause the one that changes nothing.
    const only = (investment: string): Clauses => ({ investment, board: "founder", pool: "none", milestone: "standard", exclusivity: "open" });
    const cheques = ["angel", "seed", "seriesA"] as const;
    const was = Object.fromEntries(cheques.map((c) => [c, option("investment", c)!.effects.cash!]));
    const rows: Record<string, Record<string, string>> = {};
    try {
      for (const k of [1, 4, 20]) {
        rows[`x${k}`] = {};
        for (const c of cheques) {
          // Patched here only, and put back. @see CLAUSES
          option("investment", c)!.effects.cash = was[c] * k;
          const at = toSale({ investor: "smallTown", clauses: only(c) });
          rows[`x${k}`][c] = `$${was[c] * k}: ${((base - at) / 60).toFixed(0)} min sooner`;
          option("investment", c)!.effects.cash = was[c];
        }
      }
    } finally {
      for (const c of cheques) option("investment", c)!.effects.cash = was[c];
    }
    console.log(`baseline sale ${h(base)} (to the minute: saleAt is read every 60 s)`);
    console.table(rows);
  }, 300_000);
});
