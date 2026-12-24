/**
 * QUEST UI — THE OBJECTIVE, TRACKED: a card on the map in the AI's violet —
 * what is asked in a line, how far it has come, and the time left of its
 * window, or why it stands still. Not to be had, it can be given up: missed
 * now, rather than waited out. @see Running, useQuestStore.giveUp
 */
import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { clock } from "../game/quests/describe";
import { Button, Tooltip } from "../ui/console";

export function Tracker({ says, progress, left, action, needs, waits, figure, onGiveUp, className }: {
  says: string;
  /** Why its time stands still, in place of the time left. */
  waits?: string;
  /** What brings it, as a figure: what it is, and how far. */
  figure?: { label: string; value: string; ok?: boolean; help?: ReactNode };
  /** Given up: missed now. */
  onGiveUp?: () => void;
  /** What it waits on, each met or not: the Lattice's agents and water. */
  needs?: readonly { label: string; ok: boolean }[];
  /** What the player does for it, on the map: a pick. While `busy`, clicking stops it. */
  action?: { label: string; onClick: () => void; busy?: boolean };
  /** 0–1. */
  progress: number;
  /** Seconds of play left. */
  left: number;
  className?: string;
}) {
  return (
    <div className={twMerge("w-fit border border-line border-l-2 border-l-ai bg-surface-2/95", className)}>
      <div className="flex w-64 flex-col gap-1 px-2.5 py-2 text-xs" role="status" aria-label={`Objective: ${says}`}>
        <p className="flex justify-between gap-2">
          <span className="text-[0.625rem] uppercase tracking-widest text-ai">Objective</span>
          <span className={waits ? "text-warn" : "tabular-nums text-fg-muted"}>{waits ?? clock(left)}</span>
        </p>
        <p>{says}</p>
        {figure && (
          <p className="flex justify-between gap-2 text-[0.6875rem]">
            {figure.help
              ? <Tooltip content={figure.help}><span className="text-fg-muted underline decoration-fg-faint decoration-dotted underline-offset-2">{figure.label}</span></Tooltip>
              : <span className="text-fg-muted">{figure.label}</span>}
            <span className={twMerge("tabular-nums", figure.ok ? "text-good" : "text-warn")}>{figure.value}</span>
          </p>
        )}
        {needs && (
          <p className="flex flex-wrap gap-x-2 text-[0.6875rem]">
            {needs.map((n) => <span key={n.label} className={n.ok ? "text-good" : "text-warn"}>{n.ok ? "✓" : "·"} {n.label}</span>)}
          </p>
        )}
        {(action || onGiveUp) && (
          <p className="flex items-center justify-between gap-2">
            {action && (
              <Button size="sm" variant={action.busy ? "primary" : "secondary"} tone="ai" onClick={action.onClick}
                title={action.busy ? "Stop picking" : undefined} className={twMerge("w-fit", action.busy && "animate-pulse")}>
                {action.label}
              </Button>
            )}
            {onGiveUp && <Button size="sm" variant="quiet" confirm="Press again: missed" onClick={onGiveUp} title="Give it up: it counts as missed, now" className="ml-auto w-fit">Give up</Button>}
          </p>
        )}
        <div className="h-1 w-full bg-surface-3">
          <div className="h-full bg-ai transition-[width] duration-500" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      </div>
    </div>
  );
}
