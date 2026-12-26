/**
 * THE ARC, SAID: an option's effects as signed rows for its card — green for
 * what is good for the company, red for what costs it — in the skill tree's
 * `EffectRow` form. Echoes say nothing here: they are the AI's to remember.
 * @see quest-ui DecisionCard
 */
import type { EffectRow } from "../skill-tree";
import { useFounderStore } from "../../state/founder.store";
import { TRAITS } from "../traits";
import { AUTONOMY_TILES, autonomyShift, autonomyWallet } from "./effects";
import type { Charter, Disposition, Effect, Objective } from "./types";

const pct = (mult: number) => `${mult >= 1 ? "+" : "−"}${Math.round(Math.abs(mult - 1) * 100)}%`;
/** The same change, said of how often or how fast: "25% less", "50% more". */
const than = (mult: number, less = "less", more = "more") => `${Math.round(Math.abs(mult - 1) * 100)}% ${mult >= 1 ? more : less}`;
const CHARTER: Record<Charter, string> = { oversight: "The Oversight Board", partnership: "The Partnership", mandate: "The Mandate" };

/** One effect, as a row; null for one that says nothing on a card. */
export function effectRow(e: Effect): EffectRow | null {
  switch (e.kind) {
    case "incomeMult": return { label: `${pct(e.mult)} income`, tone: e.mult >= 1 ? "good" : "bad" };
    case "walletMax": return { label: `Its wallet holds ${pct(e.mult)}`, tone: e.mult >= 1 ? "bad" : "good" };
    case "walletDraws": return { label: `It may draw up to ${Math.round(e.share * 100)}% of your money`, tone: "bad" };
    case "noDraws": return { label: "It never draws on your money", tone: "good" };
    case "warnLonger": return { label: `Takeovers announced ${e.seconds} s further ahead`, tone: "good" };
    case "latticeTime": return { label: `The Lattice charges in ${than(e.mult)} time`, tone: e.mult > 1 ? "good" : "bad" };
    case "districtRadius": {
      const tiles = e.tiles ?? 0, mult = e.mult ?? 1, wider = tiles > 0 || mult > 1;
      return { label: `Its district ${mult !== 1 ? `${pct(mult)} wider` : `${tiles >= 0 ? "+" : "−"}${Math.abs(tiles)} tiles`}`, tone: wider ? "bad" : "good" };
    }
    case "districtCentre": return { label: "Its district moves to the block", tone: "bad" };
    case "takeoverStage": return { label: `It takes what is yours a stage ${e.shift < 0 ? "sooner" : "later"}`, tone: e.shift < 0 ? "bad" : "good" };
    case "meterMult": return { label: `The meter rises ${than(e.mult, "slower", "faster")}`, tone: e.mult >= 1 ? "good" : "bad" };
    // (By its name, as everywhere else: a trait's own, a family's its id with a capital.)
    case "leanTrait": return { label: `Leans it toward ${TRAITS.find((t) => t.id === e.to)?.name ?? e.to.charAt(0).toUpperCase() + e.to.slice(1)}`, tone: "good" };
    case "revealMachineNode": return { label: `A Machine node revealed early${e.discount > 0 ? `, ${Math.round(e.discount * 100)}% off` : ""}`, tone: "good" };
    case "floodMult": return { label: `Floods ${than(e.mult)} often`, tone: e.mult > 1 ? "bad" : "good" };
    case "agentCap": return { label: `Agents run at ${Math.round(e.share * 100)}% at most${e.unlessCooled ? " unless the Data Centre is cooled" : ""}`, tone: "bad" };
    case "charter": return { label: CHARTER[e.charter], tone: "good" };
    case "standingWater": return { label: "Its buildings never short of water", tone: "good" };
    case "rebuildBlock": return { label: "The block's starter houses cleared, and built again taller", tone: "good" };
    case "fillWallet": return { label: "Its wallet filled again", tone: "good" };
    case "weightsMult": return { label: `Its Ascension banks ${than(e.mult, "fewer")} Weights`, tone: e.mult >= 1 ? "good" : "bad" };
    case "morale": return { label: `Everyone's morale ${e.n > 0 ? "+" : "−"}${Math.abs(e.n)}`, tone: e.n > 0 ? "good" : "bad" };
    case "pay": {
      const n = e.seconds >= 60 ? Math.round(e.seconds / 60) : e.seconds, unit = e.seconds >= 60 ? "minute" : "second";
      return { label: `Costs ${n} ${unit}${n === 1 ? "" : "s"} of income`, tone: "bad" };
    }
    case "flag": return null;
  }
}

/** How long a lasting effect lasts, said. */
const forHowLong = (s: number) => (s >= 60 ? ` for ${Math.round(s / 60)} min` : ` for ${s} s`);

/** What only an AI that builds on the map has: a district, a wallet, takeovers. @see aiBuildsHere */
const BUILDS: ReadonlySet<Effect["kind"]> = new Set(["walletMax", "walletDraws", "noDraws", "fillWallet", "warnLonger", "takeoverStage", "districtRadius", "districtCentre"]);

/** All of an option's effects, as rows; a lasting one says for how long. With no AI building, nothing is said of what only it would do. */
export const effectRows = (effects: readonly Effect[], builds = true): EffectRow[] =>
  effects.flatMap((e) => { if (!builds && BUILDS.has(e.kind)) return []; const r = effectRow(e); return r ? [e.lasts ? { ...r, label: r.label + forHowLong(e.lasts) } : r] : []; });

/** Minutes and seconds, `m:ss`. */
export const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** An objective's window, said: "within 10 min". */
export const within = (o: Objective) => `within ${o.window >= 60 ? `${Math.round(o.window / 60)} min` : `${o.window} s`}`;

/**
 * WHAT A MOVE OF THE DISPOSITION DOES, as rows: its district, its wallet, when
 * it takes what is yours, and what its jobs lean to — the same numbers the
 * game reads. @see effects questDistrictTiles, questWalletMult, questTakeoverShift, questJobLean
 */
export function axisRows(at: Disposition, to: Disposition, builds = true): EffectRow[] {
  const rows: EffectRow[] = [];
  // ON A MODEL RUN no AI builds on the map: no district, wallet or takeover to move.
  if (!builds) return rows;
  const da = to.autonomy - at.autonomy;
  if (da) {
    rows.push({ label: `Its district ${da > 0 ? "+" : "−"}${Math.abs(da) * AUTONOMY_TILES} tiles`, tone: da > 0 ? "bad" : "good" });
    rows.push({ label: `Its wallet holds ${pct(autonomyWallet(to.autonomy) / autonomyWallet(at.autonomy))}`, tone: da > 0 ? "bad" : "good" });
  }
  const ds = autonomyShift(to.autonomy) - autonomyShift(at.autonomy);
  if (ds) rows.push({ label: `It takes what is yours a stage ${ds < 0 ? "sooner" : "later"}`, tone: ds < 0 ? "bad" : "good" });
  const dm = to.machine - at.machine;
  if (dm) rows.push({ label: `Its jobs lean to ${dm > 0 ? "compute" : "homes"}`, tone: "good" });
  return rows;
}

/** Whether an AI builds on this run's map — not when you play the Model. @see axisRows */
export const aiBuildsHere = (): boolean => useFounderStore.getState().selectedFounderId !== "model";
