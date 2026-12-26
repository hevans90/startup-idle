/**
 * World v2 — A PIPE AS WORKS: for the cards of one in hand, how it is paid for and how long its crews take; and,
 * for one on order, a card of its own — how far it has got, what it has cost so far — with a way to call it off.
 * @see lines/jobs, pipeOrders
 */
import { twMerge } from "tailwind-merge";

import { canAfford } from "../../game/build-cost";
import { useTicking } from "../../hooks/use-ticking";
import { useWorldStore } from "../../state/world.store";
import Decimal from "break_infinity.js";
import { Button, Card } from "../../ui/console";
import { Manual } from "../../ui/manual";
import { formatCurrency } from "../../utils/money-utils";
import { formatDuration } from "../../utils/time-utils";
import { lineLoadPrice, lineLoads, lineSeconds, type LineKind } from "../lines/jobs";
import { ORDER_NAME, orderAt, orderProgress } from "../pipes/ordered";
import { closeLooked } from "./hand";
import { verdictNow } from "./pipe-hand";
import { Key } from "./dock";

const s = (n: number) => (n === 1 ? "" : "s");
/** A length of time, to the half minute over a minute. */
const about = (secs: number) => formatDuration((secs < 60 ? Math.ceil(secs / 5) * 5 : Math.round(secs / 30) * 30) * 1000).replace(/ 0s$/, "");

/** How a run is paid for and how long it takes: by the load, as buildings are — and whether there is the money. */
export function WorksLine({ kind, tiles, price }: { kind: LineKind; tiles: number; price: number }) {
  const inLoads = useWorldStore((st) => st.roadWorks);
  if (!(price > 0)) return null;
  const loads = lineLoads(tiles), each = price / loads;
  const short = !canAfford(new Decimal(inLoads ? each : price)) ? "bad" : !canAfford(new Decimal(price)) ? "warn" : null;
  return (
    <>
      {inLoads && (
        <p className="flex justify-between gap-4 text-fg-muted tabular-nums">
          <span>{loads} load{s(loads)}{loads > 1 && `, ${formatCurrency(each)} each`}</span><span>About {about(lineSeconds({ kind, cells: Array(tiles) }))}</span>
        </p>
      )}
      {short && <p className={short === "bad" ? "text-bad" : "text-warn"}>{!inLoads ? "Not enough money" : short === "bad" ? "Not enough money for the first load" : "Not enough money for every load yet"}</p>}
    </>
  );
}

/** A PIPE LAID BY CLICKS, its keys as buttons: laid as it stands, a corner back, or put down. @see Stroke.pins */
export function RunButtons() {
  const stroke = useWorldStore((st) => (st.playing ? st.stroke : null));
  const pins = stroke?.pins?.length ?? 0, v = pins ? verdictNow() : null;
  if (!pins || !v) return null;
  const st = useWorldStore.getState();
  return (
    <div className="flex gap-1">
      <Button variant="primary" tone={v.state === "short" ? "warn" : "console"} disabled={v.state !== "ok" && v.state !== "short"} onClick={() => st.endStroke()}>{v.state === "short" ? "Lay anyway" : "Lay"} <Key k="Enter" /></Button>
      {pins > 1 && <Button onClick={() => st.unpinStroke()} title="A right-click does the same">Corner back <Key k="Esc" /></Button>}
      <Button onClick={() => st.cancelStroke()}>Put down{pins === 1 && <> <Key k="Esc" /></>}</Button>
    </div>
  );
}

/** A PIPE ON ORDER, looked at. */
export function OrderInfo() {
  useTicking(500);
  const looked = useWorldStore((st) => st.lookedAt), playing = useWorldStore((st) => st.playing);
  if (!playing || !looked) return null;
  const st = useWorldStore.getState(), j = orderAt(st.grid, looked);
  if (!j) return null;
  const { laid, left } = orderProgress(j), n = j.cells.length, each = lineLoadPrice(j);
  return (
    <Card tone={j.stalled > 0 ? "bad" : "console"} onClose={closeLooked} className="w-80" title={<>{ORDER_NAME[j.kind]} · on order</>}>
      {j.stalled > 0 ? <p className="text-bad">Stopped: needs {formatCurrency(each)} for the next load</p>
        : <p className="flex justify-between gap-4 tabular-nums"><span>{laid} of {n} tile{s(n)} laid</span><span className="text-fg-muted">About {about(left)} left</span></p>}
      <span aria-hidden className="my-1 block h-1 bg-surface-3 dark:bg-surface-3"><span className={twMerge("block h-full", j.stalled > 0 ? "bg-bad dark:bg-bad" : "bg-good dark:bg-good")} style={{ width: `${Math.round((laid / n) * 100)}%` }} /></span>
      <p className="flex justify-between gap-4 text-fg-muted tabular-nums"><span>{j.delivered} of {j.deliveries} load{s(j.deliveries)}</span><span>{formatCurrency(each * j.delivered)} of {formatCurrency(j.cost)}</span></p>
      <Manual>
        <Button size="sm" variant="danger" confirm="Call it off? Press again" title="The loads it has had are not paid back" onClick={() => st.callOffLine(j.id)}>Call off</Button>
      </Manual>
    </Card>
  );
}
