/**
 * COMMS ON THE MAP: one stack at the map's top right, in order of what needs
 * you most — an event to be answered and what the AI asks, then events under way, the objective, then
 * reports, then what the whole town shares, then a hint — at most `DOCK_MOST` cards (one on a phone); the rest fold into a
 * "+n" that opens the log. What waits for an answer is never folded: the log cannot answer it. A polite live
 * region; an alert speaks up. @see comms.store, CommsAsks
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useCommsStore, type CommsEntry } from "../../state/comms.store";
import { useCounterStore } from "../../state/counter.store";
import { useQuestStore } from "../../state/quest.store";
import { useWorldStore } from "../../state/world.store";
import { QuestArc } from "../../quest-ui/arc";
import { EventCard, liveEvents } from "../../world/play/event-cards";
import { NeedsYouCard } from "../../world/play/needs-you";
import { Badge, Button, Card, useGlitch } from "../console";
import { CommsLog } from "./comms-log";
import { useAiDriving } from "../../hooks/use-ai-driving";
import { useTicking } from "../../hooks/use-ticking";
import type { GameEvent } from "../../world/events/events";
import { KIND_PLURAL } from "../../molecules/leaders-panel";
import { liveTownProblems, type TownProblem } from "../../world/play/town-problems";
import { pipeFaults, type PipeRow } from "../../world/pipes/overview";
import { showMe } from "../../world/play/map-focus";

/** The most cards it shows at once. */
export const DOCK_MOST = 3;

/** A report: what happened, the AI's in its violet. */
export function ReportCard({ e }: { e: CommsEntry }) {
  const dismiss = useCommsStore((s) => s.dismiss);
  // THE AI'S, torn as they come in. @see useGlitch
  const box = useRef<HTMLDivElement>(null);
  useGlitch(box, { active: e.from === "ai", arrive: true, every: null, strength: 1, burst: 0.5 });
  return (
    <div ref={box}>
    <Card tone={e.from === "ai" ? "ai" : "console"} onClose={() => dismiss(e.id)} className="w-[min(24rem,calc(100vw-1rem))]"
      title={e.title ? <span className="text-[10px] uppercase tracking-widest" style={{ color: e.from === "ai" ? "var(--ui-ai)" : undefined }}>{e.title}</span> : undefined}>
      {e.text && <p className={e.from === "ai" ? "italic" : undefined}>{e.from === "ai" ? `“${e.text}”` : e.text}</p>}
      {e.lines && <ul className="flex flex-col gap-0.5">{e.lines.map((l, k) =>
        // WHAT A STAGE BRINGS (+) AND TAKES (−): its rules, not its words. @see stageChanges
        /^[+−] /.test(l) ? <li key={k} className={l.startsWith("−") ? "text-warn" : "text-fg"}>{l}</li> : <li key={k} className="italic">“{l}”</li>)}</ul>}
    </Card>
    </div>
  );
}

/** WHAT THE WHOLE TOWN SHARES, once, in place of a badge on every house. @see townProblems */
function ProblemCard({ p }: { p: TownProblem }) {
  const name = KIND_PLURAL[p.kind];
  // The Morale view, and the camera to the house worst off.
  const show = () => {
    const st = useWorldStore.getState(), s = st.grid.structures.get(p.worst);
    st.setMoodOverlay(true);
    if (s) showMe({ x: s.x + (s.w - 1) / 2, y: s.y + (s.h - 1) / 2 });
  };
  return (
    <Card tone="warn" className="w-[min(24rem,calc(100vw-1rem))]"
      title={<span className="text-[10px] uppercase tracking-widest">{name[0].toUpperCase() + name.slice(1)} unhappy at home</span>}>
      <p className="flex items-center justify-between gap-2"><span>{p.houses} houses, {p.why}</span><Button size="sm" onClick={show}>Show</Button></p>
    </Card>
  );
}

/** A PIPE GONE WRONG: a main dry, a sewer up in the street — what, which, and Show. @see pipeFaults */
function PipeFaultCard({ r }: { r: PipeRow }) {
  const show = () => {
    const st = useWorldStore.getState();
    // The Pipes view on its side, and the camera there.
    st.setWaterOverlay(r.kind === "main");
    st.setSewerView(r.kind !== "main");
    showMe({ x: r.cell % st.grid.w, y: Math.floor(r.cell / st.grid.w) });
  };
  return (
    <Card tone={r.tone === "bad" ? "bad" : "warn"} className="w-[min(24rem,calc(100vw-1rem))]"
      title={<span className="text-[10px] uppercase tracking-widest">{r.kind === "main" ? "Water main" : "Sewer"}: {r.title}</span>}>
      <p className="flex items-center justify-between gap-2"><span title={r.text}>{r.joins}</span><Button size="sm" onClick={show}>Show</Button></p>
    </Card>
  );
}

/** An event that waits for an answer: not over, and none given yet. */
export const eventAsks = (e: Pick<GameEvent, "phase" | "chosen">) => e.phase !== "over" && e.chosen === undefined;

/** Whether the AI asks something in comms: a request, or its counter to a takeover refused when nothing else is. @see CounterTransmission */
export function useAiAsks(): boolean {
  const counter = useCounterStore((s) => !!s.open);
  return useQuestStore((s) => s.offer?.kind === "request" || (counter && !s.offer));
}

/**
 * WHAT COMMS SHOWS, in order of what needs you most, and how many more there
 * are: events to be answered, what the AI asks, events under way, the
 * objective, events over, reports; `most` at most — but what waits for an
 * answer is always shown, however many: folded away, it could not be given.
 */
export function dockItems(has: { objective: boolean; offer: boolean; events: readonly { id: number; phase: GameEvent["phase"]; asks: boolean }[]; reports: readonly number[]; problems?: readonly string[] }, most = DOCK_MOST): { shown: string[]; hidden: number } {
  const key = (e: { id: number }) => `event:${e.id}`;
  const asks = [...has.events.filter((e) => e.asks).map(key), ...(has.offer ? ["quest:offer"] : [])];
  const all = [
    ...asks,
    ...has.events.filter((e) => !e.asks && e.phase !== "over").map(key),
    ...(has.objective ? ["quest:tracker"] : []),
    ...has.events.filter((e) => e.phase === "over").map(key),
    ...has.reports.map((id) => `report:${id}`),
    ...(has.problems ?? []).map((kind) => `problem:${kind}`),
  ];
  const shown = all.slice(0, Math.max(most, asks.length));
  return { shown, hidden: all.length - shown.length };
}

/** A card's handle by its kind: `event`, `report`, `pipe-fault`, `problem`. */
const cardHint = (key: string) => key.startsWith("problem:pipe:") ? "pipe-fault" : key.split(":")[0];

/** A card's page in the wiki, where it has its own: an event's kind, a pipe's fault, the town's trouble. @see WikiRoot */
function wikiOf(key: string): string | undefined {
  if (key.startsWith("event:")) return `event-${liveEvents(useWorldStore.getState().events).find((e) => `event:${e.id}` === key)?.kind}`;
  if (key.startsWith("problem:pipe:")) return "water-mains";
  if (key.startsWith("problem:")) return "town-problems";
  return undefined;
}

/** How many cards: `DOCK_MOST`, or on a phone one, its "+n" the rest. */
export function CommsDock({ most = DOCK_MOST }: { most?: number }) {
  const objective = useQuestStore((s) => !!s.objective);
  const offer = useAiAsks();
  // Under AI mode an event's answer is the pilot's: it asks nothing of you. @see EventCard
  const driving = useAiDriving();
  const events = liveEvents(useWorldStore((s) => s.events));
  const reports = useCommsStore((s) => s.live).filter((e) => e.kind === "report").reverse();
  const logged = useCommsStore((s) => s.log.length);
  useTicking(1000);
  const problems = liveTownProblems().problems;
  // And the pipes that have gone wrong, with the town's other troubles.
  const playing = useWorldStore((s) => s.playing);
  const faults = playing ? pipeFaults(useWorldStore.getState().grid) : [];
  const [open, setOpen] = useState(false);
  // What has run its time, taken down.
  useEffect(() => {
    const id = window.setInterval(() => useCommsStore.getState().expire(), 500);
    return () => window.clearInterval(id);
  }, []);

  // IN ORDER of what needs you most. @see dockItems
  const nodes = new Map<string, ReactNode>([
    ["quest:tracker", <QuestArc offer={false} />], ["quest:offer", <QuestArc tracker={false} />],
    ...events.map((e) => [`event:${e.id}`, <EventCard e={e} />] as const),
    ...reports.map((r) => [`report:${r.id}`, <ReportCard e={r} />] as const),
    ...problems.map((p) => [`problem:${p.kind}`, <ProblemCard p={p} />] as const),
    ...faults.map((r) => [`problem:pipe:${r.key}`, <PipeFaultCard r={r} />] as const),
  ]);
  const has = { objective, offer, events: events.map((e) => ({ id: e.id, phase: e.phase, asks: !driving && eventAsks(e) })), reports: reports.map((r) => r.id), problems: [...faults.map((r) => `pipe:${r.key}`), ...problems.map((p) => p.kind)] };
  const { shown: keys, hidden } = dockItems(has, most);
  // FOLDED AWAY behind "+n": the cards themselves, at the head of what it opens.
  const folded = open ? dockItems(has, Infinity).shown.filter((k) => !keys.includes(k)) : [];
  const shown = keys.map((key) => ({ key, node: nodes.get(key) ?? null }));

  return (
    <div className="pointer-events-none flex flex-col items-end gap-2" aria-live="polite">
      {(hidden > 0 || logged > 0) && (
        <div className="pointer-events-auto">
          <Button size="sm" variant="quiet" data-hint="comms-log" onClick={() => setOpen(true)} aria-label={hidden > 0 ? `${hidden} more, and the log` : "The comms log"}>
            {hidden > 0 && <Badge tone="warn">+{hidden}</Badge>} Log
          </Button>
        </div>
      )}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        {/* UNDER AI MODE, what only you can answer, before all else. @see NeedsYouCard */}
        <NeedsYouCard />
        {/* Each card's kind its handle, for the tutorial to point at. @see TutorialTip */}
        {shown.filter((i) => i.node).map((i) => <div key={i.key} data-hint={cardHint(i.key)} data-wiki={wikiOf(i.key)}>{i.node}</div>)}
      </div>
      {open && <CommsLog onClose={() => setOpen(false)}
        folded={folded.length > 0 && <div className="flex max-h-[40vh] flex-wrap items-start gap-2 overflow-y-auto">{folded.map((k) => <div key={k} data-wiki={wikiOf(k)}>{nodes.get(k)}</div>)}</div>} />}
    </div>
  );
}
