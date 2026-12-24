/**
 * World v2 — where the projects on the map meet the game's economy: whose
 * hands there are to build with, the money a load is paid from, and the news
 * when a project opens. Kept apart from `works` so that stays testable with a
 * wallet of its own. @see stepWorks
 */

import { foundingRemoteBeds } from "../../game/housing";
import { projectDef, type ProjectId } from "../../game/projects";
import { report } from "../../state/comms.store";
import { useFounderStore } from "../../state/founder.store";
import { syncUnlockedGenerators, useGeneratorStore, type GeneratorId } from "../../state/generators.store";
import { useInnovationStore } from "../../state/innovation.store";
import { useMoneyStore } from "../../state/money.store";
import { useSessionStore } from "../../state/session.store";

/** Employees of each kind the company has. */
export function ownedNow(): Partial<Record<GeneratorId, number>> {
  const out: Partial<Record<GeneratorId, number>> = {};
  for (const g of useGeneratorStore.getState().generators) out[g.id as GeneratorId] = g.amount;
  return out;
}

/**
 * The company's income a second, as the economy reports it: what a project
 * chosen now is priced off. @see projectCost
 */
export const incomeNow = (): number => useGeneratorStore.getState().getMoneyPerSecond();

/** Pay for a load out of the company's money, if it has it. */
export function payForLoad(amount: number): boolean {
  const m = useMoneyStore.getState();
  if (m.money.lt(amount)) return false;
  m.spendMoney(amount);
  return true;
}

/** Who the owed interns come as: interns, or the one kind the founder hires. @see FounderModifiers.onlyGenerator */
const owedKind = (): GeneratorId => useFounderStore.getState().onlyGenerator ?? "intern";
const OWED_NAME: Record<GeneratorId, string> = { intern: "interns", vibe_coder: "vibe coders", "10x_dev": "10x devs" };

/**
 * THE INTERNS THE COMPANY IS OWED, started: once there is a garage for them to
 * work in, each with a bed off the map, as the starter crew has. Hired at the
 * founding they had the garage stood up for them, on a spot nobody chose. How
 * many. @see useSessionStore.internsOwed, foundEarnedProjects
 *
 * As the founder's own kind, for one who hires no other. @see owedKind
 */
export function startOwedInterns(): number {
  const s = useSessionStore.getState(), n = s.internsOwed ?? 0;
  const who = owedKind();
  if (n <= 0 || !useGeneratorStore.getState().generators.some((g) => g.id === who)) return 0;
  const beds = s.remoteBeds ?? foundingRemoteBeds(ownedNow());
  useSessionStore.setState({ internsOwed: 0, remoteBeds: { ...beds, [who]: (beds[who] ?? 0) + n } });
  // (Past the housing gate, which answers for the map as it last was: the beds are their own.)
  useGeneratorStore.setState((g) => ({ generators: g.generators.map((k) => (k.id === who ? { ...k, amount: k.amount + n } : k)) }));
  return n;
}

/** Tell the player what opened, and let the economy see it at once. */
export function announceOpened(ids: readonly ProjectId[]): void {
  syncUnlockedGenerators();
  for (const id of ids) {
    const p = projectDef(id);
    if (!p) continue;
    const started = p.unlocks === "intern" ? startOwedInterns() : 0;
    // What it grants the Innovation tab, opened. @see grantFeatures
    useInnovationStore.getState().grantFeatures(p.grants);
    const news = p.unlocks ? " New hires are available."
      : p.grants === "managers" ? " Managers and employee management are open on the Innovation tab."
          : p.grants === "ports" ? " You can now build seaports."
            : p.grants === "farms" ? " You can now build farms."
              : p.grants === "floodwalls" ? " You can now build flood walls." : "";
    report(`${p.name} has opened.${news}${started > 0 ? ` ${started} ${OWED_NAME[owedKind()]} have started.` : ""}`, { title: "Opened" });
  }
}
