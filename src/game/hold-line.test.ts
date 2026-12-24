import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { seeded } from "../home/breach-art";
import { sealEffects } from "../home/seals";
import {
  CHARGE, COLS, COST, FIREWALLS, FOES, GRACE_S, INTEGRITY, SENTRY, SHUTDOWN, WALL_HP, cannotPlace, chargeRate, crossing, flowOf, inFog, place, reaches, startLine, stepLine, unitAt,
  type Fight,
} from "./hold-line";
import { playLine } from "./hold-line-bot";
import { BUDGET, MANY_LANES, RULES, againstUsual, fightFigures, fightOf } from "./seal-fight";

const real = globalThis.window;
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, location: { search: "" }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
});
afterEach(() => { (globalThis as { window?: unknown }).window = real; });

const DT = 0.05;
const SEEDS = Array.from({ length: 24 }, (_, k) => 1009 + k * 37);
const wins = (f: Fight, react: number | null) => SEEDS.filter((seed) => playLine(f, seeded(seed), react).over === "held").length;
const run = (s: ReturnType<typeof startLine>, f: Fight, seconds: number, rand = () => 0.99) => { for (let k = 0; k < Math.round(seconds / DT) && !s.over; k++) stepLine(s, f, DT, rand); };
/** A fight in which nothing comes of itself: what is in the lanes is what a test put there. */
const QUIET: Fight = { ...SHUTDOWN, pace: 1, seconds: 1000 };
const foe = (s: ReturnType<typeof startLine>, kind: keyof typeof FOES, lane: number, x: number) => { s.foes.push({ id: ++s.ids, kind, lane, x, hp: FOES[kind].hp, of: FOES[kind].hp, blocked: false }); };

describe("hold the line", () => {
  test("nothing comes in the grace, and charge does", () => {
    const s = startLine(SHUTDOWN);
    expect(s.charge).toBe(CHARGE.start); expect(s.integrity).toBe(INTEGRITY); expect(s.firewalls).toBe(FIREWALLS);
    run(s, SHUTDOWN, GRACE_S - 0.2, seeded(2));
    expect(s.foes.length + s.marks.length).toBe(0);
    expect(s.charge).toBeGreaterThan(CHARGE.start);
    run(s, SHUTDOWN, 6, seeded(2));
    expect(s.foes.length + s.marks.length + s.hits).toBeGreaterThan(0);
  });

  test("a sentry costs charge, takes its cell, and stops a packet in its lane and no other", () => {
    const s = startLine(QUIET);
    s.t = 1;
    expect(place(s, QUIET, "sentry", 2, 0)).toBe(true);
    expect(s.charge).toBe(CHARGE.start - COST.sentry);
    expect(cannotPlace(s, QUIET, "sentry", 2, 0)).toBe("taken");
    foe(s, "packet", 2, COLS); foe(s, "packet", 3, COLS);
    s.threat = -1e9;
    run(s, QUIET, 12);
    expect(s.foes.some((x) => x.lane === 2)).toBe(false);
    expect(s.stopped).toBe(1);
    // (The lane with nothing in it took the hit.)
    run(s, QUIET, 14);
    expect(s.hits).toBe(1); expect(s.integrity).toBe(INTEGRITY - 1);
  });

  test("with no charge nothing is placed; a firewall is free, and counted", () => {
    const s = startLine(QUIET);
    s.charge = COST.sentry - 1;
    expect(place(s, QUIET, "sentry", 0, 0)).toBe(false); expect(cannotPlace(s, QUIET, "purge", 0, 0)).toBe("charge");
    for (let k = 0; k < FIREWALLS; k++) expect(place(s, QUIET, "wall", k, 3)).toBe(true);
    expect(s.firewalls).toBe(0); expect(place(s, QUIET, "wall", 4, 3)).toBe(false);
    expect(unitAt(s, 0, 3)?.hp).toBe(WALL_HP);
  });

  test("a firewall holds a packet where it is until it is chewed through", () => {
    const s = startLine(QUIET);
    s.threat = -1e9;
    place(s, QUIET, "wall", 1, 4); foe(s, "packet", 1, 6);
    run(s, QUIET, 8);
    expect(s.foes[0].blocked).toBe(true); expect(s.foes[0].x).toBeGreaterThan(4);
    run(s, QUIET, WALL_HP / FOES.packet.chew);
    expect(unitAt(s, 1, 4)).toBeUndefined();
  });

  test("a purge clears its lane, and only that one", () => {
    const s = startLine(QUIET);
    s.threat = -1e9; s.charge = COST.purge;
    foe(s, "worm", 0, 3); foe(s, "packet", 0, 6); foe(s, "packet", 1, 6);
    expect(place(s, QUIET, "purge", 0, 5)).toBe(true);
    expect(s.foes.map((x) => x.lane)).toEqual([1]); expect(s.stopped).toBe(2); expect(s.charge).toBe(0);
  });

  test("the last hit loses; the clock run out wins", () => {
    const lost = startLine(SHUTDOWN);
    run(lost, SHUTDOWN, SHUTDOWN.seconds + 1, seeded(5));
    expect(lost.over).toBe("through"); expect(lost.integrity).toBe(0);
    const s = startLine(QUIET);
    s.threat = -1e9; s.t = QUIET.seconds - 0.1;
    run(s, QUIET, 1);
    expect(s.over).toBe("held");
  });

  test("more comes as the clock runs; asleep, less at first and more at the end", () => {
    expect(flowOf(SHUTDOWN, 1)).toBeGreaterThan(flowOf(SHUTDOWN, 0) * 2);
    const asleep = fightOf(2);
    expect(flowOf(asleep, 0)).toBeLessThan(flowOf(SHUTDOWN, 0)); expect(flowOf(asleep, 1)).toBeGreaterThan(flowOf(SHUTDOWN, 1));
  });

  test("each seal's rule is its own", () => {
    for (let n = 1; n <= 10; n++) expect(fightOf(n).rule).toBe(RULES[n]);
    expect(fightOf(3).reads).toBe(true);
    const billed = fightOf(4);
    expect(billed.budget).toBe(BUDGET.first); expect(chargeRate(billed)).toBe(0); expect(startLine(billed).charge).toBe(BUDGET.first);
    expect(fightOf(4, 99).budget).toBe(BUDGET.least);
    expect(fightOf(5).wall).toBe(0.5);
    expect(inFog(fightOf(6), 0, COLS - 1)).toBe(true); expect(inFog(fightOf(6), 0, 1)).toBe(false); expect(inFog(SHUTDOWN, 0.9, COLS - 1)).toBe(false);
    expect(fightOf(9).lanes).toBe(MANY_LANES);
    expect(fightOf(1, 2).pace).toBeGreaterThan(fightOf(1, 0).pace);
  });

  test("what the broken seals cost, and what containment gives, are in the fight", () => {
    const e = sealEffects(9, false);
    const f = fightOf(10, 0, e, 0), g = fightOf(10, 0, e, 1);
    expect(f.pace).toBe(e.boardSpeed); expect(f.firewalls).toBe(FIREWALLS + e.firewalls);
    expect(g.push).toBeGreaterThan(f.push); expect(g.firewalls).toBe(f.firewalls + 1);
    expect(SENTRY.damage * f.push).toBeGreaterThan(0);
  });

  test("a sentry's damage is told as the fight has it: the broken seals' cost in it, and no +0%", () => {
    // (Seal 6 broken, and containment full: 1.2 of containment, less what the seal costs — not the +20% of containment alone.)
    const e = sealEffects(6, false), f = fightOf(7, 0, e, 1);
    expect(e.fightPush).toBeLessThan(1);
    const says = (push: number) => againstUsual(push, "damage");
    expect(says(f.push)).toBe(`+${Math.round((f.push - 1) * 100)}% damage`);
    expect(says(f.push)).not.toBe(says(fightOf(7, 0, undefined, 1).push));
    expect(says(0.85)).toBe("−15% damage"); expect(says(1.2)).toBe("+20% damage");
    expect(says(1)).toBe("Usual"); expect(says(1.004)).toBe("Usual");
  });

  test("a fight offered shows its speed: more each time the seal was held, and more for the seals broken", () => {
    const signal = (f: ReturnType<typeof fightOf>) => fightFigures(f).find((x) => x.label === "Its signal")!.value;
    expect(signal(fightOf(3))).toBe("Usual");
    expect(signal(fightOf(3, 2))).toBe("+12% speed");
    expect(signal(fightOf(5, 1, sealEffects(4, false)))).toBe(`+${Math.round((1.15 * 1.06 - 1) * 100)}% speed`);
  });

  test("a sentry hits what is in its own cell, chewing it", () => {
    const s = startLine(QUIET);
    s.charge = 100;
    place(s, QUIET, "sentry", 2, 3);
    const f = foe(s, "worm", 2, 3.5);
    run(s, { ...QUIET, pace: 0 }, 3);
    expect((f?.hp ?? s.foes[0]?.hp ?? 0)).toBeLessThan(FOES.worm.hp);
  });

  test("a purge of a lane with nothing in it is not taken, and costs nothing", () => {
    const s = startLine(QUIET);
    s.charge = 100;
    expect(cannotPlace(s, QUIET, "purge", 1, 0)).toBe("empty");
    expect(place(s, QUIET, "purge", 1, 0)).toBe(false);
    expect(s.charge).toBe(100);
  });

  test("what it sends is of every kind, whatever the frame rate — and nothing that could not reach the line", () => {
    for (const dt of [0.016, 0.05, 0.1]) {
      const kinds = new Set<string>(), seen = new Set<number>();
      for (const seed of SEEDS.slice(0, 6)) {
        const s = startLine(SHUTDOWN), rand = seeded(seed);
        while (!s.over) {
          stepLine(s, SHUTDOWN, dt, rand);
          s.integrity = INTEGRITY;
          for (const m of s.marks) expect(m.at - 1.6 + crossing(SHUTDOWN, m.kind)).toBeLessThan(SHUTDOWN.seconds + dt * 2);
          for (const x of s.foes) if (!seen.has(x.id + seed * 1e6)) { seen.add(x.id + seed * 1e6); kinds.add(x.kind); }
        }
      }
      expect([...kinds].sort()).toEqual(["packet", "runner", "worm"]);
    }
    expect(reaches(SHUTDOWN, SHUTDOWN.seconds - 5, "runner")).toBe(false);
    expect(reaches(SHUTDOWN, 10, "worm")).toBe(true);
  });

  test("left alone it always gets through", () => {
    expect(wins(SHUTDOWN, null)).toBe(0);
    for (let n = 1; n <= 10; n++) expect(wins(fightOf(n, 0, sealEffects(n - 1, false), 0), null)).toBe(0);
  });

  test("the shutdown and every seal can be held by somebody unhurried, with every earlier seal broken and nothing contained", () => {
    expect(wins(SHUTDOWN, 1.6)).toBeGreaterThanOrEqual(22);
    for (let n = 1; n <= 10; n++) expect(wins(fightOf(n, 0, sealEffects(n - 1, false), 0), 1.6)).toBeGreaterThanOrEqual(15);
  });
});
