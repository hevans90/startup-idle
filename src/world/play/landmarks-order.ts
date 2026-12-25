/**
 * WHICH LANDMARK IS NEXT, of those that wait. What opens a new kind of hire comes first — the company goes no further
 * without it, and its locked row on the Employees tab points here — and then the one nearest to opening, the game's
 * order between equals. (By nearness alone, the first intern hired put the Conference Centre, 1 of 250, before the
 * studio, whose one upgrade was still to buy.) @see LandmarksPanel
 */
import { LANDMARKS, PROJECTS, gateParts, notForFounder, projectDef, type ProjectDef } from "../../game/projects";

/** How near a tier's gate is to open, nought to one: each part met, or for a headcount, how much of it is hired. */
export function nearness(p: ProjectDef, owned: Record<string, number>, unlocked: ReadonlySet<string>): number {
  const parts = gateParts(p.gate, owned, unlocked);
  if (!parts.length) return 1;
  return parts.reduce((n, g) => n + (g.met ? 1 : g.kind === "staff" ? Math.min(1, g.have / g.need) : 0), 0) / parts.length;
}

/** The one to show of those waiting, if any. */
export function nextWaiting(waiting: readonly ProjectDef[], owned: Record<string, number>, unlocked: ReadonlySet<string>): ProjectDef | null {
  return [...waiting].sort((a, b) =>
    Number(!!b.unlocks) - Number(!!a.unlocks)
    || nearness(b, owned, unlocked) - nearness(a, owned, unlocked)
    || PROJECTS.indexOf(a) - PROJECTS.indexOf(b))[0] ?? null;
}

/**
 * Each landmark's next tier, and each wing not built: what this company could build, now or later. A tier for people this
 * founder never hires is stepped over, and the one above it is a first building. @see notForFounder
 */
export function nextUp(built: ReadonlySet<string>, offered: (p: ProjectDef) => boolean): ProjectDef[] {
  const out: ProjectDef[] = [];
  for (const l of LANDMARKS) {
    const tier = l.tiers.map((id) => projectDef(id)!).find((p) => !built.has(p.id) && !notForFounder(p));
    if (tier && offered(tier)) out.push(tier);
    for (const id of l.wings ?? []) {
      const w = projectDef(id)!;
      if (!built.has(id) && offered(w)) out.push(w);
    }
  }
  return out;
}
