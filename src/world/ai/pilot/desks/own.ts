/**
 * World v2 — THE PILOT'S OWN DESK: the company's AI's own work, in the one
 * queue while AI mode drives — its takeovers announced, each with its warning,
 * and its drones out. The AI's builder still does them (`stepAi`); this desk
 * only puts them where the player steers it: a takeover cancelled here is a
 * takeover refused, and it counters. Switched off, the AI keeps its hands off.
 * Not on The Model's runs, which have no builder but the pilot.
 * @see refuseTakeover, ownCancel, plans/ai-meter-takeover-ascension.md
 */
import { useFounderStore } from "../../../../state/founder.store";
import { stageNow } from "../../../../state/ai-singularity.store";
import { useGenerationStore } from "../../../../state/generation.store";
import { useWorldStore } from "../../../../state/world.store";
import { structureAt } from "../../../grid";
import { structureDef } from "../../../structures/def";
import { getAiRunner, refuseTakeover, vetoAt } from "../../ai-runner";
import { VETO_REPLIES } from "../../memos";
import { natureLevel } from "../../../../game/natures";
import { clock, type Job } from "../job";
import type { Desk } from "../pilot";

/** A building's name inside a sentence: lower case, but for what is written in capitals — "GPU farm", "AI node". */
const name = (def: string) => (structureDef(def)?.name ?? def).split(" ").map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase())).join(" ");
const takeId = (at: { x: number; y: number }) => `take:${at.x},${at.y}`;
/** The building on a tile of the map now, if any. */
const structureAtTile = (at: { x: number; y: number }) => {
  const g = useWorldStore.getState().grid;
  return g.structures.get(structureAt(g, at.x, at.y));
};

export function ownDesk(): Desk {
  const propose = (): Job[] => {
    if (useFounderStore.getState().selectedFounderId === "model") return [];
    const r = getAiRunner(), now = Date.now(), jobs: Job[] = [];
    // THE ROGUE is not refused: its takeover is not said to be. @see vetoAt
    const refuse = natureLevel("rogue") ? "" : " Cancel to refuse.";
    // ITS TAKEOVERS, ANNOUNCED: each waiting out its warning. Cancelled, refused.
    for (const p of r.pending) {
      const id = takeId(p.action.at);
      jobs.push({
        id, desk: "own", says: `Take the ${name(p.def)}`, why: `It becomes ${/^[aeiou]/i.test(name(p.action.into)) ? "an" : "a"} ${name(p.action.into)}.${refuse}`,
        at: p.action.at, puts: p.action.into, cost: 0, gain: 0,
        needs: [{ id: "own:warning", says: `its warning, ${clock((p.until - now) / 1000)}` }],
        run: () => ({ ok: false, because: "its warning is still running", retry: 5 }),
        done: () => !getAiRunner().pending.some((q) => takeId(q.action.at) === id),
      });
    }
    // ITS DRONES OUT: what each is doing. Cancelled, called off.
    for (const j of r.jobs) {
      const a = j.action;
      if (a.kind === "deferred") continue;
      const id = `own:${a.kind}@${Math.round(j.to.x)},${Math.round(j.to.y)}`;
      // A TAKEOVER is named by the building taken, which stands till its drone has scanned; what it becomes only if that is gone.
      const taken = a.kind === "convert" ? structureAtTile(a.at)?.def ?? a.into : "";
      jobs.push({
        id, desk: "own", says: a.kind === "convert" ? `Taking the ${name(taken)}` : a.kind === "place" ? `Building ${name(a.def)}` : `Its drone: ${a.kind}`,
        why: a.why, at: { x: Math.round(j.to.x), y: Math.round(j.to.y) }, puts: a.kind === "place" ? a.def : a.kind === "convert" ? a.into : undefined,
        cost: 0, gain: 0, needs: [{ id: "own:drone", says: "its drone" }],
        run: () => ({ ok: false, because: "its drone is on it", retry: 5 }),
        done: () => !getAiRunner().jobs.includes(j),
      });
    }
    return jobs;
  };
  return { id: "own", propose };
}

/**
 * A JOB OF ITS OWN CANCELLED from the AI's view or its pin: a takeover refused, and
 * countered; a drone called off, noted. What the AI says, or null if it was
 * not one of its own. @see vetoAt, refuseTakeover
 */
export function ownCancel(id: string): string | null {
  const m = /^(take|own):(?:[a-z]+@)?(-?\d+),(-?\d+)$/.exec(id);
  if (!m) return null;
  const st = useWorldStore.getState(), r = getAiRunner();
  const refused = vetoAt(r, st.grid, Number(m[2]), Number(m[3]));
  if (!refused) return null;
  if (refused.kind === "convert") { refuseTakeover(r, st.grid, refused, stageNow().stage); return null; }
  useGenerationStore.getState().recordVeto();
  return VETO_REPLIES[Math.floor(Math.random() * VETO_REPLIES.length)];
}

/**
 * Whether a job is one of the AI's own that a cancel does nothing to: the
 * Rogue's takeover, which goes ahead. Not to be shown as cancelled. @see vetoAt
 */
export function ownHeld(id: string): boolean {
  const m = /^(take|own):(?:[a-z]+@)?(-?\d+),(-?\d+)$/.exec(id);
  if (!m) return false;
  const r = getAiRunner(), x = Number(m[2]), y = Number(m[3]);
  const its = r.pending.some((p) => p.action.at.x === x && p.action.at.y === y) || r.jobs.some((j) => j.action.kind !== "deferred" && Math.round(j.to.x) === x && Math.round(j.to.y) === y);
  return its && !vetoAt(r, useWorldStore.getState().grid, x, y, true);
}
