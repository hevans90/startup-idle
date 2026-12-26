/**
 * QUEST UI — A DECISION: one option of what the AI asks, in a corner frame
 * that lights under the pointer. Its name, what it costs, its effects as
 * signed rows, its objective and window, and where it would move the AI.
 * Chosen with a second click — the first arms it — and its frame closes in.
 */
import { twMerge } from "tailwind-merge";

import { aiBuildsHere, axisRows, effectRows, within } from "../game/quests/describe";
import { AXIS_MOST, type Disposition, type Option } from "../game/quests/types";
import { DispositionChart } from "./disposition-chart";
import { markRows, marksOf } from "../game/imprints";
import { founderOf } from "../game/founders.catalog";
import { useFounderStore } from "../state/founder.store";
import { Frame } from "../ui/console";

const TONE = { good: "text-good", bad: "text-bad" };
const clamp = (n: number) => Math.max(-AXIS_MOST, Math.min(AXIS_MOST, n));

export function DecisionCard({ option, at, armed, chosen, preferred, onPick, big }: {
  option: Option;
  /** Where the AI stands now. */
  at: Disposition;
  /** Clicked once: the next click chooses it. */
  armed: boolean;
  chosen: boolean;
  /** The one it would pick for itself. */
  preferred: boolean;
  onPick: () => void;
  /** Full size, for the chapter film. */
  big?: boolean;
}) {
  const sm = big ? "text-sm" : "text-[0.6875rem]";
  const to = { autonomy: clamp(at.autonomy + (option.axis.autonomy ?? 0)), machine: clamp(at.machine + (option.axis.machine ?? 0)) };
  const rows = [...effectRows(option.effects, aiBuildsHere()), ...axisRows(at, to, aiBuildsHere())];
  // WHAT IT BINDS TO YOUR FOUNDER at the Ascension. @see game/imprints
  const founderId = useFounderStore((s) => s.selectedFounderId);
  const founder = founderOf(founderId)?.name ?? "Your founder";
  const marks = markRows(marksOf(option.axis));
  return (
    <button type="button" onClick={onPick} aria-pressed={armed}
      className={twMerge("block w-full cursor-pointer text-left transition-transform duration-200", big && "h-full", chosen && "scale-95 opacity-80")}>
      <Frame kind="corners" tone="ai" assemble="always" illuminate lit={armed} className={big ? "h-full p-4" : "p-2"}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className={twMerge("font-bold", big && "font-display text-lg uppercase tracking-[0.08em]")}>{option.label}{preferred && <span className="ml-1 text-[0.625rem] font-normal text-ai">(its choice)</span>}</p>
            {option.cost && <p className={twMerge(sm, "text-warn")}>Cost: {option.cost}</p>}
          </div>
          <DispositionChart at={at} to={to} size={big ? 64 : 38} />
        </div>
        <p className={twMerge("mt-1 text-fg-muted", sm)}>{option.says}</p>
        {rows.map((r, i) => <p key={i} className={twMerge(sm, TONE[r.tone])}>{r.label}</p>)}
        <p className={twMerge("mt-1 text-ai", sm)} title={`Bound to ${founder} for good at the Ascension, for every company they found after`}>
          {founder}: {marks.join(" · ")}
        </p>
        {option.objective && (
          <p className={twMerge("mt-1 text-ai", sm)}>Objective: {option.objective.says}, {within(option.objective)}</p>
        )}
        {armed && !chosen && <p className={twMerge("mt-1 font-bold text-ai", sm)}>Click again to choose</p>}
      </Frame>
    </button>
  );
}
