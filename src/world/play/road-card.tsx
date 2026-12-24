/**
 * World v2 — THE ROAD BEFORE IT IS BUILT, AND WHILE: a card with the Road
 * tool in hand. Dragging, what the road will cost in all, in how many loads
 * and about how long — or why it can't go. Not dragging, the jobs under way,
 * and one that has stopped for want of its next load. A line each.
 * @see roads/jobs
 */
import { twMerge } from "tailwind-merge";

import { canAfford, roadCost } from "../../game/build-cost";
import { fellCost } from "../../game/vegetation-cost";
import { fellingFor, useWorldStore } from "../../state/world.store";
import { formatCurrency } from "../../utils/money-utils";
import { strokeCells } from "../edit/tools";
import { freshIn, liveRoadJobs, jobSeconds, loadPrice, loadsFor, orderRoad } from "../roads/jobs";

const CARD = "border border-line-quiet bg-surface-1/95 px-2.5 py-1.5 text-xs";

export function RoadCard() {
  const stroke = useWorldStore((s) => s.stroke);
  const tool = useWorldStore((s) => s.tool);
  const on = useWorldStore((s) => s.playing && s.roadWorks);
  useWorldStore((s) => s.roadRev);
  if (!on || tool !== "paintRoad") return null;
  const g = useWorldStore.getState().grid;
  if (stroke && stroke.tool === "paintRoad" && stroke.brush === "line") {
    const got = orderRoad(g, strokeCells(g, stroke));
    if ("nothing" in got) return null;
    if ("refused" in got) return <p className={twMerge(CARD, "text-bad")}>{got.refused.brief}</p>;
    const tiles = freshIn(got.job), bridge = got.job.cells.filter((c) => c.deck).length;
    const loads = loadsFor(tiles), price = roadCost(tiles).toNumber();
    // THE TREES IN ITS WAY, felled as it is ordered and paid for then. @see fellingFor
    const trees = fellingFor(g, useWorldStore.getState().palette, got.job.cells.filter((c) => c.fresh))?.trees ?? 0;
    return (
      <div className={CARD}>
        <p className="flex justify-between gap-4 tabular-nums">
          <b>Road · {tiles} tile{tiles === 1 ? "" : "s"}{bridge ? ` · ${bridge} bridge` : ""}</b><span>{formatCurrency(price)}</span>
        </p>
        {/* (Paid a load at a time as each is sent, not at the order: what one costs is said.) */}
        <p className="text-fg-muted tabular-nums">
          {loads} load{loads === 1 ? "" : "s"}{loads > 1 ? ` · ${formatCurrency(price / loads)} each` : ""} · about {Math.round(jobSeconds(got.job))}s
        </p>
        {trees > 0 && <p className={twMerge("tabular-nums", canAfford(fellCost(trees)) ? "text-fg-muted" : "text-bad")}>{trees} tree{trees === 1 ? "" : "s"} to clear · {formatCurrency(fellCost(trees))} now</p>}
      </div>
    );
  }
  if (!g.roadJobs.length) return null;
  const live = liveRoadJobs(g).length, waiting = g.roadJobs.length - live, stopped = g.roadJobs.find((j) => j.stalled > 0);
  return (
    <div className={CARD}>
      <p className="tabular-nums">
        <b>Road works · {live}</b>{waiting ? <span className="text-fg-muted"> · {waiting} waiting</span> : null}
      </p>
      {stopped && <p className="text-warn tabular-nums">Stopped · not enough money · next load {formatCurrency(loadPrice(stopped))}</p>}
    </div>
  );
}
