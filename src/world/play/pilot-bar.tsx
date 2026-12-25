/**
 * World v2 — THE PILOT BAR: what the build bar's tools give way to while AI
 * mode drives. Its mark and a pause: what it is doing is the sidebar's,
 * one view. @see AiAtWork, useAiDriving
 */
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from "@tabler/icons-react";
import { twMerge } from "tailwind-merge";

import { usePilotView } from "../../state/pilot-view.store";
import { DockButton, toned } from "./dock";

/** The goals, as they are named everywhere. @see Goal */
export const GOALS = [
  { value: "grow", label: "Grow", title: "Whatever pays back soonest" },
  { value: "landmark", label: "Next landmark", title: "Leans to the landmarks, and what they wait on" },
] as const;

export function PilotBar({ className }: { className?: string }) {
  const paused = usePilotView((s) => s.kind) === "paused";
  const act = usePilotView((s) => s.act);
  return (
    <div style={toned("var(--ui-ai)")} className={twMerge("flex h-11 items-center gap-2 pl-2 text-xs", className)}>
      <span className="relative flex h-7 shrink-0 items-center gap-1.5 bg-tone-soft px-2 font-display text-[0.625rem] tracking-[0.2em] text-ai uppercase">
        <span aria-hidden className={twMerge("size-1.5 rounded-full bg-ai", !paused && "animate-pulse")} />AI
      </span>
      <DockButton name={paused ? "Resume" : "Pause"} hint={paused ? "Let the AI carry on" : "Stop the AI where it is"} tone="var(--ui-ai)" on={paused} onClick={() => act({ pause: !paused })}>
        {paused ? <IconPlayerPlayFilled size="0.9375rem" /> : <IconPlayerPauseFilled size="0.9375rem" />}
      </DockButton>
    </div>
  );
}
