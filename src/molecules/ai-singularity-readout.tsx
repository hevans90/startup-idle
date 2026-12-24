import { useEffect, useRef } from "react";
import { ClassNameValue, twMerge } from "tailwind-merge";

import { useTicking } from "../hooks/use-ticking";
import { useAgentsStore } from "../state/agents.store";
import { meterRate, stageOf, useAiSingularityStore } from "../state/ai-singularity.store";
import { meterStatus } from "../game/ai-stages";
import { canBegin, useAscensionUiStore } from "../state/ascension-ui.store";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { FOCUS, Meter, useTakeoverGlitch } from "../ui/console";

/**
 * THE SINGULARITY, in the HUD: its stage and how far through, which way it is
 * going, in the AI's violet; a click opens the AI tab. Shown once there is
 * anything to show — an agent spun up, or the meter carried over from the
 * last company. COMPACT on a narrow bar: the percentage and the arrow alone.
 * @see useAiSingularityStore
 */
export const AiSingularityReadout = ({ className, compact = false }: { className?: ClassNameValue; compact?: boolean }) => {
  useTicking(1000);
  const value = useAiSingularityStore((s) => s.value);
  const agents = useAgentsStore((s) => s.agents);
  const setTab = useGlobalSettingsStore((s) => s.setSidebarTab);
  // Full and waiting, a click begins. @see useAscensionUiStore
  useAscensionUiStore((s) => s.waiting);
  // (Asleep, with no Data Centre, there is nothing to begin: a click opens the AI tab, which says so.)
  const begins = canBegin(), waiting = begins === "now";
  const open = () => (waiting ? useAscensionUiStore.getState().begin() : setTab("ai"));
  // TORN as the takeover goes on, and hard as it crosses into a new stage. @see useTakeoverGlitch
  const box = useRef<HTMLButtonElement>(null);
  const kick = useTakeoverGlitch(box);
  const now = stageOf(Math.min(100, Math.max(0, value))).stage;
  const was = useRef(now);
  useEffect(() => {
    if (was.current !== now) kick({ strength: 1.4, burst: 0.6 });
    was.current = now;
  }, [now, kick]);
  const pct = Math.min(100, Math.max(0, value));
  if (pct <= 0 && agents <= 0) return null;
  // What it is moving by now, as the tick moves it: still is still. @see meterRate
  const rate = meterRate();
  const stage = stageOf(pct);
  const detail = waiting
    ? <span className="text-ai">Begin ›</span>
    : begins === "asleep" ? <span className="text-fg-muted">100% · asleep</span>
    : <>{pct.toFixed(1)}% <span className={rate > 0 ? "text-ai" : "text-fg-faint"}>{rate > 0 ? "▲" : rate < 0 ? "▼" : ""}</span></>;
  if (compact) {
    return (
      <button ref={box} type="button" data-hint="ai-meter" onClick={open} title={waiting ? "The AI is waiting: begin" : `The AI · ${stage.name} · ${meterStatus().text}`}
        className={twMerge("shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap font-display text-xs tabular-nums text-ai hover:bg-surface-2", FOCUS, className)}>
        AI <span className="text-fg">{detail}</span>
      </button>
    );
  }
  return (
    <button ref={box} type="button" data-hint="ai-meter" onClick={open} title={waiting ? "The AI is waiting: begin" : `The AI · ${stage.name} · ${meterStatus().text}`} className={twMerge("w-44 shrink-0 cursor-pointer flex-col justify-center text-left hover:bg-surface-2", FOCUS, className)}>
      <Meter tone="ai" value={pct / 100} label={`AI · ${stage.name}`} detail={detail} />
    </button>
  );
};
