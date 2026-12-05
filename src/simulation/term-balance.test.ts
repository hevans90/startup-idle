/**
 * SPONSORS, MEASURED: each sponsor's deal played through the map sim — their
 * cheque in, their house rule held, their stake off the sale — and the Equity
 * its sale pays an hour of run, against the same run with no sponsor.
 * `BALANCE=1` runs and prints them all (`-t "every sponsor"` for the table
 * alone); without it, only the plumbing is checked.
 *
 * WHAT THE SIM CANNOT SEE: the sponsors' own events (the sim draws only the
 * events it models, each left to its default, and none of theirs), and so the
 * weights they put on others; acquirers' offers; ports and routes (never met);
 * placed leaders and board mandates; and the town's bonus on a sale.
 * @see simulateMapRun's term and sales options
 */
import { describe, expect, jest, test } from "bun:test";

import { SPONSORS, sponsorOf } from "../game/sponsors";
import { TERM_SHEETS, termNow, type TermNow } from "../game/term-sheets";
import { getGeneratorCost } from "../utils/generator-utils";
import { useMoneyStore } from "../state/money.store";
import { useSessionStore } from "../state/session.store";
import { simulateMapRun, type MapRunReport, type SalePoint } from "./simulate-map-run";

const tick = () => jest.advanceTimersByTime.bind(jest);
const AFTER = [0, 30 * 60, 60 * 60];
/** How long after the first possible sale a goal is waited for. */
const UNTIL = 3 * 3600;
const run = (sponsor?: string) =>
  simulateMapRun(tick(), { maxSimulatedSeconds: 86400, sales: { after: AFTER, until: UNTIL }, term: sponsor ? { sponsor } : undefined });

const h = (s: number | null | undefined) => (s == null ? "—" : `${(s / 3600).toFixed(2)}h`);
const perHour = (p: SalePoint) => p.exact / (p.at / 3600);

describe("sponsors in the map sim", () => {
  test("signing pays their cheque in and sets the session's sponsor and stake", () => {
    const s = sponsorOf("quick")!;
    // No time at all: what the company starts with.
    const r = simulateMapRun(tick(), { maxSimulatedSeconds: 0, term: { sponsor: s.id } });
    expect(r.termCash).toBe(s.cash);
    expect(useMoneyStore.getState().money.toNumber()).toBe((getGeneratorCost("intern", 1).toNumber() || 5) + s.cash);
    expect(useSessionStore.getState().termSheet).toBe(s.id);
    expect(useSessionStore.getState().termStake).toBe(s.stake);
  });

  test("the goal is read through the run, and only with a sponsor", () => {
    const opts = { maxSimulatedSeconds: 20 * 60, events: false };
    expect(simulateMapRun(tick(), opts).goal).toBeNull();
    // Three convoys served: the sim never serves one.
    expect(simulateMapRun(tick(), { ...opts, term: { sponsor: "harbour" } }).goal!.firstMet).toBeNull();
    // Hold three hours: not met twenty minutes in.
    expect(simulateMapRun(tick(), { ...opts, term: { sponsor: "patient" } }).goal!.firstMet).toBeNull();
  });

  test.skipIf(!process.env.BALANCE)("every sponsor's deal, valued against no sponsor", () => {
    const base = run();
    const at = (r: MapRunReport, label: string) => r.sales.find((s) => s.label === label);
    for (const s of base.sales) expect(Math.floor(s.exact)).toBe(s.equity);
    const baseBest = Math.max(...base.sales.map(perHour));
    console.log(`baseline: sale ${h(base.saleAt)} · ${base.sales.map((s) => `${s.label} ${s.exact.toFixed(1)} Eq @ ${h(s.at)} = ${perHour(s).toFixed(2)}/h`).join(" · ")}`);
    const rows = SPONSORS.map((sp) => {
      const r = run(sp.id);
      const vs = (label: string) => {
        const s = at(r, label), b = at(base, label);
        return !s || !b ? "—" : `${(((perHour(s) / perHour(b)) - 1) * 100).toFixed(0)}%${s.met ? "✓" : ""}`;
      };
      const best = r.sales.reduce((a, s) => (perHour(s) > perHour(a) ? s : a));
      return {
        sponsor: sp.id, goal: TERM_SHEETS.find((t) => t.id === sp.id)!.goal, kicker: `${Math.round(sp.kicker * 100)}%`, keep: `${Math.round((1 - sp.stake) * 100)}%`,
        sale: h(r.saleAt), "Δsale min": r.saleAt !== null && base.saleAt !== null ? Math.round((r.saleAt - base.saleAt) / 60) : "—",
        "+0": vs("+0m"), "+30": vs("+30m"), "+60": vs("+60m"),
        met: r.goal!.firstMet === null ? "never" : `${h(r.goal!.firstMet)}–${h(r.goal!.lastMet)}`,
        "best/base": `${(((perHour(best) / baseBest) - 1) * 100).toFixed(0)}% @${best.label}`,
        "at +0": at(r, "+0m")?.progress ?? "—",
      };
    });
    console.table(rows);
  }, 1_800_000);

  test.skipIf(!process.env.BALANCE)("what every goal reads in the run with no sponsor", () => {
    const METRICS: (keyof TermNow)[] = ["houses", "agents", "employees", "ips", "morale", "routes"];
    let seconds = 0, atHour: TermNow | null = null;
    const probe = (ms: number) => { jest.advanceTimersByTime(ms); if (++seconds === 3600) atHour = termNow(); };
    const r = simulateMapRun(probe, { maxSimulatedSeconds: 86400, sales: { after: [0, 3600] } });
    const fmt = (v: number) => (Math.abs(v) >= 1e5 ? v.toExponential(2) : Number(v.toPrecision(4)));
    const cols: Record<string, TermNow> = { "1.0h": atHour!, [`sale ${h(r.saleAt)}`]: r.sales[0].reading, [`sale+60m ${h(r.sales[1].at)}`]: r.sales[1].reading };
    console.table(Object.fromEntries(METRICS.map((m) => [m, Object.fromEntries(Object.entries(cols).map(([k, n]) => [k, fmt(n[m])]))])));
  }, 120_000);
});
