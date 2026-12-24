/**
 * THE UPGRADES ON OFFER: within a generator's set only the next — the
 * cheapest available — is shown, so a set reveals one at a time. What the
 * Employees tab offers, and so all AI mode may buy. @see Upgrades, peopleDesk
 */
import type { GeneratorId } from "../state/generators.store";
import type { Upgrade } from "../state/upgrades.store";

/** Which progression set an upgrade belongs to, by its id's prefix. */
export const upgradeSet = (u: Pick<Upgrade, "id">): string => {
  if (u.id.startsWith("10x_dev")) return "10x_dev";
  if (u.id.startsWith("vibe_coder")) return "vibe_coder";
  if (u.id.startsWith("cross")) return "cross";
  if (u.id.startsWith("intern")) return "intern";
  return u.id;
};

/** The cheapest available upgrade of each set. `available` comes cost-sorted ascending. */
export const nextPerSet = (available: readonly Upgrade[]): Upgrade[] => {
  const seen = new Set<string>();
  const out: Upgrade[] = [];
  for (const u of available) {
    const set = upgradeSet(u);
    if (seen.has(set)) continue;
    seen.add(set);
    out.push(u);
  }
  return out;
};

/** A headcount an upgrade waits on: "vibe coders 14/20". */
export type Awaited = { who: GeneratorId; have: number; need: number };

/**
 * WHAT IS NEXT in each set with nothing on offer: its nearest card by
 * headcount, as the counts it still waits on. A set that waits on a kind not
 * on the books says nothing: that kind comes first. @see Upgrades
 */
export function awaitedPerSet(all: readonly Upgrade[], available: readonly Upgrade[], bought: ReadonlySet<string>, owned: Partial<Record<GeneratorId, number>>): { set: string; waits: Awaited[] }[] {
  const showing = new Set(available.map(upgradeSet)), near = new Map<string, { off: number; waits: Awaited[] }>();
  for (const u of all) {
    const set = upgradeSet(u);
    if (bought.has(u.id) || showing.has(set) || u.unlockConditions.some((c) => owned[c.requiredId] === undefined)) continue;
    const waits = u.unlockConditions
      .map((c) => ({ who: c.requiredId, have: owned[c.requiredId]!, need: c.requiredAmount }))
      .filter((w) => w.have < w.need);
    const off = Math.max(0, ...waits.map((w) => 1 - w.have / w.need));
    if (waits.length && off < (near.get(set)?.off ?? Infinity)) near.set(set, { off, waits });
  }
  return [...near].map(([set, { waits }]) => ({ set, waits }));
}
