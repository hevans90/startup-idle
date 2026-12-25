/**
 * THE AI AT WORK: the whole sidebar while AI mode drives — no tabs, one view
 * of what it is doing, in its colour where it stands.
 *  - NOW: the job it is on, large, deciphered afresh as it changes; a bar
 *    filling toward its price while it saves, what it waits on, a click to
 *    fly there. Full, and waiting: the Ascension's Begin, in its place.
 *  - NEXT: the two or three after, a line each, your hand on one on hover.
 *  - JUST DID: what it last did, its price, the newest sliding in.
 *  - Its goal, its reserve behind a cog, a pause, and the wheel back.
 * @see usePilotView, useAiDriving, plans/ai-mode-rebuild.md
 */
import { IconPlayerPauseFilled, IconPlayerPlayFilled, IconSettings } from "@tabler/icons-react";
import { useState } from "react";
import { twMerge } from "tailwind-merge";

import { ascensionWeights } from "../game/ascension";
import { useTicking } from "../hooks/use-ticking";
import { stageOf, useAiSingularityStore } from "../state/ai-singularity.store";
import { canBegin, useAscensionUiStore } from "../state/ascension-ui.store";
import { usePilotView, type JobView, type PilotLine, type PilotState, type PilotView } from "../state/pilot-view.store";
import { useSessionStore } from "../state/session.store";
import { Button, IconButton, Num, Segmented, Text, Tooltip, toneVar } from "../ui/console";
import { formatCurrency } from "../utils/money-utils";
import { showMe } from "../world/play/map-focus";
import { GOALS } from "../world/play/pilot-bar";

/** A job's state, as a colour. */
const STATE_TONE: Record<PilotState, string> = {
  ready: "text-ai", saving: "text-warn", waiting: "text-fg-muted", blocked: "text-bad", cancelled: "text-fg-faint",
};
const NOW_TONE: Record<PilotView["kind"], string> = {
  did: "text-ai", next: "text-ai", saving: "text-warn", waiting: "text-fg-muted", idle: "text-fg-muted", paused: "text-fg-muted", blocked: "text-bad", stuck: "text-bad",
};

/** The reserve it may be told to keep: so much of its income, in seconds. */
const RESERVES = [{ value: "0", label: "None" }, { value: "60", label: "1 min" }, { value: "300", label: "5 min" }, { value: "900", label: "15 min" }];

/** A price, in its coin: "$1.2k", "40 innovation"; nothing when it is free. */
const price = (cost: number | undefined, costs: "money" | "innovation" = "money") =>
  !cost ? null : costs === "money" ? formatCurrency(cost) : `${formatCurrency(cost, { showDollarSign: false })} innovation`;

/** A length of time: "0:20", "3:05", "2h 10m"; nothing for never. */
const clock = (s?: number) => {
  if (s === undefined || !Number.isFinite(s)) return null;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

/** THE PLAYER'S HAND ON A JOB: have it done next, or call it off for ten minutes (or take that back); its own work, refused. @see Pilot.cancel */
export function JobHand({ job, className }: { job: JobView; className?: string }) {
  const act = usePilotView((s) => s.act);
  const pinned = usePilotView((s) => s.pinned) === job.id;
  const off = job.state === "cancelled";
  if (job.desk === "own") {
    return (
      <span className={twMerge("flex shrink-0 gap-1", className)}>
        <Button size="sm" variant="quiet" title="Refuse it: never asked for again" onClick={() => act({ cancel: job.id })}>Refuse</Button>
      </span>
    );
  }
  return (
    <span className={twMerge("flex shrink-0 gap-1", className)}>
      {!off && (
        <Button size="sm" variant={pinned ? "primary" : "quiet"} aria-pressed={pinned} title={pinned ? "It is next: press to let it choose again" : "Do this before anything else, saving for it if it must"}
          onClick={() => act({ doNext: pinned ? null : job.id })}>Do next</Button>
      )}
      <Button size="sm" variant="quiet" title={off ? "Let it propose this again" : "Not for ten minutes"}
        onClick={() => act(off ? { restore: job.id } : { cancel: job.id })}>{off ? "Restore" : "Cancel"}</Button>
    </span>
  );
}

/** Small capitals over a part of the view. */
const Head = ({ children }: { children: string }) => (
  <h3 className="flex items-center gap-2 text-[0.625rem] uppercase tracking-[0.25em] text-fg-faint">
    <span aria-hidden className="h-2.5 w-0.5 bg-ai" />{children}
  </h3>
);

/** Words that fly the camera to a place, when the job has one. */
function Where({ at, title, className, children }: { at?: { x: number; y: number }; title?: string; className?: string; children: React.ReactNode }) {
  if (!at) return <span title={title} className={className}>{children}</span>;
  return (
    <button type="button" title={title} onClick={() => showMe(at)} className={twMerge("cursor-pointer text-left hover:underline", className)}>{children}</button>
  );
}

/** THE METER, thin: its stage, how far, and what an Ascension now would bank. */
function Meter() {
  useTicking(2000);
  const value = useAiSingularityStore((s) => s.value);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-[0.6875rem]">
        <span className="font-display uppercase tracking-[0.2em] text-ai">{stageOf(value).name}</span>
        <span className="tabular-nums text-fg-muted">
          <Num role="ai">{value.toFixed(1)}%</Num>
          <span title="Weights an Ascension now would bank"> · <Num role="weights">{ascensionWeights()}</Num> Weights</span>
        </span>
      </div>
      <div className="h-1 bg-ai-soft"><div className="h-full bg-ai transition-[width] duration-700" style={{ width: `${Math.min(100, value)}%` }} /></div>
    </div>
  );
}

/** NOW: the job it is on, large; how it stands with it underneath. */
function Now() {
  const { kind, says, job, queue } = usePilotView();
  const now = queue.find((j) => j.id === job);
  useAiSingularityStore((s) => s.value);
  useAscensionUiStore((s) => s.waiting);
  // (Asleep, with no Data Centre, there is nothing to begin: the job it is on is shown, which is getting one. @see canBegin)
  if (canBegin() === "now") {
    return (
      <Button variant="primary" tone="ai" className="w-full py-3 font-display uppercase tracking-[0.2em]" onClick={() => useAscensionUiStore.getState().begin()}>
        The AI is waiting · Begin
      </Button>
    );
  }
  const title = now?.says ?? (kind === "paused" ? "Paused" : kind === "idle" ? "Nothing to do" : says);
  const cost = price(now?.cost, now?.costs);
  const saved = now?.short !== undefined && now.cost > 0 ? Math.max(0, Math.min(1, 1 - now.short / now.cost)) : null;
  return (
    <div className="flex flex-col gap-2 border border-ai-line bg-ai-soft/40 p-3">
      <Where at={now?.at} title={now?.why} className="min-w-0">
        <Text key={`${job}|${title}`} text={title} mode="decipher" as="p" className={twMerge("font-display text-lg leading-tight", NOW_TONE[kind])} />
      </Where>
      {now?.why && <p className="truncate text-[0.6875rem] text-fg-muted" title={now.why}>{now.why}</p>}
      {saved !== null && (
        <div className="flex flex-col gap-1">
          <div className="h-1.5 bg-surface-2"><div className="h-full bg-warn transition-[width] duration-500" style={{ width: `${saved * 100}%` }} /></div>
          <p className="flex justify-between text-[0.6875rem] tabular-nums text-warn">
            <span>{price(now!.short, now!.costs)} short</span><span>{clock(now!.seconds)}</span>
          </p>
        </div>
      )}
      {now?.on && <p className={twMerge("truncate text-[0.6875rem]", STATE_TONE[now.state])} title={now.on}>{now.state === "blocked" ? "Can't: " : "After: "}{now.on}</p>}
      {kind === "stuck" && <p className="text-[0.6875rem] text-bad">{says}</p>}
      {cost && saved === null && <p className="text-[0.6875rem] tabular-nums text-fg-muted">{cost}</p>}
    </div>
  );
}

/** NEXT: the few after it, a line each; your hand on one on hover. */
function Next() {
  const { job, queue } = usePilotView();
  const next = queue.filter((j) => j.id !== job).slice(0, 3);
  if (!next.length) return null;
  return (
    <section className="flex flex-col gap-1">
      <Head>Next</Head>
      <ul className="flex flex-col">
        {next.map((j) => (
          <li key={j.id} className="group flex items-center gap-2 py-1 text-xs">
            <span className="flex min-w-0 flex-col">
              <Where at={j.at} title={j.why} className="min-w-0 truncate">{j.says}</Where>
              <span className={twMerge("truncate text-[0.6875rem] tabular-nums", STATE_TONE[j.state])}>{j.shown}</span>
            </span>
            <JobHand job={j} className="ml-auto flex [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** JUST DID: its last few, the newest sliding in at the top. */
function JustDid() {
  const log = usePilotView((s) => s.log);
  const did = log.filter((l): l is PilotLine & { says: string } => l.kind === "did" && !!l.says).slice(0, 5);
  if (!did.length) return null;
  return (
    <section className="flex flex-col gap-1">
      <Head>Just did</Head>
      <ul className="flex flex-col gap-0.5">
        {did.map((l, k) => (
          <li key={`${l.at}:${l.says}`} className="ui-fade-in flex items-baseline gap-2 text-xs" style={{ opacity: 1 - k * 0.15 }}>
            <Where at={l.where} title={l.text} className="min-w-0 truncate">{l.says}</Where>
            {price(l.cost, l.costs) && <span className="ml-auto shrink-0 text-[0.6875rem] tabular-nums text-fg-muted">{price(l.cost, l.costs)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** ITS CONTROLS: the goal; the reserve behind a cog; pause; and the wheel back. */
function Controls() {
  const goal = useSessionStore((s) => s.aiGoal) ?? "grow";
  const reserve = useSessionStore((s) => s.aiReserve) ?? 0;
  const steer = useSessionStore((s) => s.steerAi);
  const setAiMode = useSessionStore((s) => s.setAiMode);
  const kind = usePilotView((s) => s.kind);
  const act = usePilotView((s) => s.act);
  const paused = kind === "paused";
  const [more, setMore] = useState(false);
  return (
    <div className="flex flex-col gap-2 border-t border-line-quiet pt-2">
      <div className="flex items-center gap-1">
        <Segmented label="The AI's goal" value={goal} onChange={(v) => steer({ aiGoal: v })} options={GOALS.map((g) => ({ ...g }))} />
        <IconButton label={paused ? "Resume" : "Pause"} aria-pressed={paused} onClick={() => act({ pause: !paused })} className="ml-auto">
          {paused ? <IconPlayerPlayFilled size="0.875rem" /> : <IconPlayerPauseFilled size="0.875rem" />}
        </IconButton>
        <IconButton label="Reserve" aria-expanded={more} onClick={() => setMore(!more)}><IconSettings size="0.875rem" /></IconButton>
      </div>
      {more && (
        <div className="flex items-center justify-between gap-2 text-xs" title="Income it keeps back and will not spend">
          <span className="text-fg-muted">Reserve</span>
          <Segmented label="Income the AI keeps back" value={String(reserve)} onChange={(v) => steer({ aiReserve: Number(v) })} options={RESERVES} />
        </div>
      )}
      <Tooltip content={<span className="text-xs">AI mode off: every tab and control is yours again</span>}>
        <Button variant="secondary" className="w-full" onClick={() => setAiMode({ aiMode: false })}>Take over</Button>
      </Tooltip>
    </div>
  );
}

export function AiAtWork() {
  return (
    <div style={toneVar("ai")} className="flex h-full flex-col gap-4 p-3">
      <Meter />
      <Now />
      <Next />
      <JustDid />
      <div className="mt-auto"><Controls /></div>
    </div>
  );
}
