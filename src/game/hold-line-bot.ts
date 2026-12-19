/** Somebody playing the line defence, plainly: for the tests. */
import { COLS, COST, inFog, place, startLine, stepLine, unitAt, type Fight, type Line } from "./hold-line";

export function playLine(f: Fight, rand: () => number, react: number | null): Line {
  const s = startLine(f);
  let look = 1;
  while (!s.over) {
    stepLine(s, f, 0.05, rand);
    if (react == null || s.over || s.t < look) continue;
    look = s.t + react;
    const share = s.t / f.seconds;
    const seen = s.foes.filter((x) => !inFog(f, share, x.x));
    const lanes = Array.from({ length: f.lanes }, (_, lane) => {
      const foes = seen.filter((x) => x.lane === lane);
      return { lane, hp: foes.reduce((n, x) => n + x.hp, 0), near: Math.min(COLS, ...foes.map((x) => x.x)), sentries: s.units.filter((u) => u.lane === lane && u.kind === "sentry").length, marks: s.marks.filter((m) => m.lane === lane).length };
    });
    // A lane about to be lost: purged, if it can be paid for.
    const dire = lanes.filter((l) => l.near < 1.3).sort((a, b) => a.near - b.near)[0];
    if (dire && place(s, f, "purge", dire.lane, 0)) continue;
    // A firewall in front of what is coming hardest.
    const hard = lanes.filter((l) => l.near < 5 && l.hp > 4 * (l.sentries + 0.5) && !unitAt(s, l.lane, 3) && l.near > 3.2).sort((a, b) => b.hp - a.hp)[0];
    if (hard && s.firewalls > 0 && place(s, f, "wall", hard.lane, 3)) continue;
    // A sentry where it is needed most; before anything comes, one a lane.
    if (s.charge < COST.sentry) continue;
    const need = (l: (typeof lanes)[number]) => l.hp + l.marks * 4 - l.sentries * 5 + (l.sentries === 0 ? 3 : 0);
    const want = lanes.filter((l) => l.sentries < 3).sort((a, b) => need(b) - need(a))[0];
    // (Where it is billed, charge is kept for what has shown itself.)
    if (!want || (f.budget != null && want.sentries > 0 && need(want) <= 0)) continue;
    if (want.sentries > 0 && need(want) < -2 && s.charge < COST.sentry + COST.purge) continue;
    const col = [0, 1, 2].find((c) => !unitAt(s, want.lane, c));
    if (col != null) place(s, f, "sentry", want.lane, col);
  }
  return s;
}
