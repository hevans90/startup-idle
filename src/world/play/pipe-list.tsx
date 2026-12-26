/**
 * World v2 — EVERY PIPE, LISTED, while the Pipes view is on: which side is
 * shown — water or sewers — a row a network with a dot for its state, what
 * it joins and how much of what it could carry it is carrying, trouble at
 * the top, a click to fly there; and the key to the map's colours along the
 * bottom. @see pipeRows, plans/pipe-network.md
 */
import { twMerge } from "tailwind-merge";

import { useTicking } from "../../hooks/use-ticking";
import { formatCurrency } from "../../utils/money-utils";
import { sewersOpen, useWorldStore } from "../../state/world.store";
import { dataCentreBuilt } from "../../game/agents";
import { lineLoadPrice } from "../lines/jobs";
import { ORDER_NAME, orderProgress, pipeOrders, type PipeJob } from "../pipes/ordered";
import { mayDropRun } from "./hand";
import { pipeRows, type PipeRow, type PipeTone } from "../pipes/overview";
import { showMe } from "./map-focus";

/** A state's colour, as the map draws it, and its line: solid while it works, broken where it needs help, dots where it has stopped. */
export const PIPE_KEY: { tone: PipeTone; label: string; dot: string; line: string }[] = [
  { tone: "good", label: "Working", dot: "bg-good dark:bg-good", line: "border-solid border-good dark:border-good" },
  { tone: "warn", label: "Needs help", dot: "bg-warn dark:bg-warn", line: "border-dashed border-warn dark:border-warn" },
  { tone: "bad", label: "Stopped", dot: "bg-bad dark:bg-bad", line: "border-dotted border-bad dark:border-bad" },
];
const DOT: Record<PipeTone, string> = { good: PIPE_KEY[0].dot, warn: PIPE_KEY[1].dot, bad: PIPE_KEY[2].dot, idle: "bg-surface-3 dark:bg-surface-3" };
const BAR: Record<PipeTone, string> = { ...DOT };
const SIDE = "px-2 py-0.5 text-[0.625rem] uppercase tracking-widest";

function Row({ r, w }: { r: PipeRow; w: number }) {
  return (
    <button type="button" onClick={() => showMe({ x: r.cell % w, y: Math.floor(r.cell / w) })}
      title={`${r.text}${r.warning ? ` · ${r.warning}` : ""} · ${r.flow.toFixed(2)} of ${r.capacity.toFixed(2)} a second`}
      className="flex w-full cursor-pointer items-center gap-2 py-0.5 text-left hover:bg-surface-2 dark:hover:bg-surface-2">
      <span aria-hidden className={twMerge("h-2 w-2 shrink-0 rounded-full", DOT[r.tone])} />
      <span className="min-w-0 flex-1 truncate">{r.joins}</span>
      <span className={twMerge("shrink-0", r.tone === "bad" ? "text-bad" : r.tone === "warn" ? "text-warn" : "text-fg-muted")}>{r.warning ? "Soon" : r.title}</span>
      <span aria-hidden className="h-1 w-8 shrink-0 bg-surface-3 dark:bg-surface-3">
        <span className={twMerge("block h-full", BAR[r.tone])} style={{ width: `${Math.round(r.share * 100)}%` }} />
      </span>
    </button>
  );
}

/** A PIPE ON ORDER: how far it has got, or what it has stopped for. A click flies there and opens it. @see OrderInfo */
function OrderRow({ j }: { j: PipeJob }) {
  const n = j.cells.length, { laid } = orderProgress(j), at = j.cells[Math.min(n - 1, Math.max(laid, j.laid ?? 0))], stuck = j.stalled > 0;
  return (
    <button type="button" onClick={() => { showMe(at); useWorldStore.getState().lookAt(at); }} title={stuck ? `Needs ${formatCurrency(lineLoadPrice(j))} for the next load` : `${laid} of ${n} tiles laid`}
      className="flex w-full cursor-pointer items-center gap-2 py-0.5 text-left hover:bg-surface-2 dark:hover:bg-surface-2">
      <span aria-hidden className={twMerge("h-2 w-2 shrink-0 rounded-full border", stuck ? "border-bad" : "border-console")} />
      <span className="min-w-0 flex-1 truncate">{ORDER_NAME[j.kind]}</span>
      <span className={twMerge("shrink-0", stuck ? "text-bad" : "text-fg-muted")}>{stuck ? "No money" : "On order"}</span>
      <span aria-hidden className="h-1 w-8 shrink-0 bg-surface-3 dark:bg-surface-3">
        <span className={twMerge("block h-full", stuck ? "bg-bad dark:bg-bad" : "bg-console dark:bg-console")} style={{ width: `${Math.round((laid / n) * 100)}%` }} />
      </span>
    </button>
  );
}

/** What the rings on the map mean, while a pipe tool is in hand: a place to connect, and the arc for how much it wants a pipe. @see createConnectGuide */
function RingKey({ side }: { side: "water" | "sewers" }) {
  return (
    <p className="mt-1 flex items-center gap-3 whitespace-nowrap text-[0.625rem] text-fg-muted">
      <span className="flex items-center gap-1"><svg aria-hidden viewBox="0 0 16 10" className="h-2.5 w-4"><ellipse cx="8" cy="5" rx="7" ry="4" fill="none" stroke="#3fe0a8" strokeWidth="1.5" /></svg>{side === "water" ? "Inlet" : "Workplace"}</span>
      <span className="flex items-center gap-1"><svg aria-hidden viewBox="0 0 10 10" className="h-2.5 w-2.5"><path d="M5 1a4 4 0 0 1 0 8" fill="none" stroke="#f0b040" strokeWidth="2" /></svg>{side === "water" ? "Thirsty" : "Filling"}</span>
      <span className="flex items-center gap-1"><svg aria-hidden viewBox="0 0 16 10" className="h-2.5 w-4"><ellipse cx="8" cy="5" rx="7" ry="4" fill="none" stroke="#3fe0a8" strokeWidth="1" /><ellipse cx="8" cy="5" rx="3.5" ry="2" fill="#3fe0a8" /></svg>{side === "water" ? "Open end" : "Manhole"}</span>
    </p>
  );
}

export function PipeList({ className }: { className?: string }) {
  useTicking(1000);
  const water = useWorldStore((s) => s.waterOverlay);
  const sewers = useWorldStore((s) => s.sewerView);
  const tool = useWorldStore((s) => s.tool);
  const playing = useWorldStore((s) => s.playing);
  const setWater = useWorldStore((s) => s.setWaterOverlay);
  const setSewers = useWorldStore((s) => s.setSewerView);
  // ON BY ITSELF with either tool, on that tool's side.
  const side = tool === "sewer" ? "sewers" : tool === "pipe" ? "water" : sewers ? "sewers" : water ? "water" : null;
  if (!playing || !side) return null;
  const g = useWorldStore.getState().grid;
  const rows = pipeRows(g).filter((r) => (r.kind === "main") === (side === "water"));
  const orders = pipeOrders(g).filter((j) => (j.kind === "main") === (side === "water"));
  const piping = tool === "pipe" || tool === "sewer";
  // WITH A PIPE TOOL IN HAND, its other half: the tool goes over with the list, and the view goes when it is put down.
  // (Not to be had yet, the tool is put down and the view alone turned.)
  const pick = (to: "water" | "sewers") => {
    if (to === side || (piping && !mayDropRun())) return;
    const st = useWorldStore.getState();
    if (piping && (to === "water" ? dataCentreBuilt() : sewersOpen())) { st.setTool(to === "water" ? "pipe" : "sewer"); st.setBrush("line"); setWater(false); setSewers(false); return; }
    if (piping) { st.setTool("inspect"); st.setBrush("point"); }
    setWater(to === "water"); setSewers(to === "sewers");
  };
  return (
    <div className={twMerge("w-72 border border-line-quiet bg-surface-1/95 p-2.5 text-xs text-fg", className)}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-display text-xs uppercase tracking-widest"><span aria-hidden className="h-3 w-0.5 bg-good dark:bg-good" />Pipes</p>
        <div className="flex border border-line-quiet" role="group" aria-label="Which pipes">
          <button type="button" aria-pressed={side === "water"} onClick={() => pick("water")} className={twMerge(SIDE, side === "water" && "bg-surface-3 dark:bg-surface-3")}>Water</button>
          <button type="button" aria-pressed={side === "sewers"} onClick={() => pick("sewers")} className={twMerge(SIDE, side === "sewers" && "bg-surface-3 dark:bg-surface-3")}>Sewers</button>
        </div>
      </div>
      {!rows.length && !orders.length && <p className="text-fg-muted">{side === "water" ? "No water mains yet." : "No sewers yet."}</p>}
      <div className="max-h-48 overflow-y-auto">{orders.map((j) => <OrderRow key={j.id} j={j} />)}{rows.map((r) => <Row key={r.key} r={r} w={g.w} />)}</div>
      <p className="mt-1.5 flex items-center gap-3 border-t border-line-quiet pt-1.5 text-[0.625rem] text-fg-muted">
        {PIPE_KEY.map((k) => (
          <span key={k.tone} className="flex items-center gap-1"><span aria-hidden className={twMerge("w-4 border-t-2", k.line)} />{k.label}</span>
        ))}
      </p>
      {piping && <RingKey side={side} />}
    </div>
  );
}
