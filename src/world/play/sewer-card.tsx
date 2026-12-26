/**
 * World v2 — THE SEWER BEFORE IT IS LAID: a card while the Sewer tool is
 * dragged, saying what the trunk will cost, what the ground makes of it —
 * spans, lift stations and what they cost to run — and what it carries to
 * its exit, or why it can't go. A line each; the detail on hover.
 * @see planSewer
 */
import { SEWER_FIT, idx } from "../grid";
import { portsAt } from "../water/ports";
import { sewerProfile, topOf } from "../pipes/profile";
import { PipeProfileStrip } from "./pipe-profile";
import { twMerge } from "tailwind-merge";

import { pumpUpkeep } from "../../game/cooling";
import { useGeneratorStore } from "../../state/generators.store";
import { mainWet, useWorldStore } from "../../state/world.store";
import { formatCurrency } from "../../utils/money-utils";
import { pipeCost } from "../../game/build-cost";
import { sewerFlow } from "../../game/mains";
import { structureDef } from "../structures/def";
import { lateralStrokePlan, sewerStrokePlan } from "../sewers/tool";
import { onlyBegun } from "../pipes/verdict";
import { suggestionsKept } from "../pipes/suggest";
import { BegunCard } from "./main-card";
import { PIPE_CARD } from "./pipe-hand";
import { WorksLine } from "./pipe-order";

const CARD = PIPE_CARD;

export function SewerCard() {
  const stroke = useWorldStore((s) => s.stroke);
  const playing = useWorldStore((s) => s.playing);
  if (!playing || !stroke || stroke.tool !== "sewer") return null;
  const g = useWorldStore.getState().grid;
  // Only begun: what it is, unless connections from there are on offer; a click on a port with its manhole on it is laid as it is.
  if (onlyBegun(stroke) && !(stroke.lateral && lateralStrokePlan(g, stroke, mainWet(g))))
    return stroke.pins && suggestionsKept(g, useWorldStore.getState().getWaterField(), stroke.pins[0], mainWet(g)).some((s) => s.kind === "connection") ? null : <BegunCard stroke={stroke} />;
  if (stroke.lateral) {
    // A LATERAL: what it drains, into what, for how much.
    const l = lateralStrokePlan(g, stroke, mainWet(g));
    if (!l) return null;
    if ("refused" in l.plan) return <p className={twMerge(CARD, "text-bad")}>{l.plan.refused}</p>;
    const names = l.plan.sources.map((id) => structureDef(g.structures.get(id)?.def ?? "")?.name).filter(Boolean);
    return (
      <div className={CARD}>
        <p className="flex justify-between gap-4 tabular-nums">
          <b>Connection · {l.plan.fresh} tile{l.plan.fresh === 1 ? "" : "s"}</b><span>{formatCurrency(pipeCost(l.plan.fresh).toNumber())}</span>
        </p>
        <WorksLine kind="drain" tiles={l.plan.cells.length} price={pipeCost(l.plan.fresh).toNumber()} />
        {names.length > 0 && <p className="text-fg-muted">Drains the {names.join(", the ")}</p>}
        {l.plan.exit ? <p className="text-good" title={`Up to ${sewerFlow().toFixed(2)} slop a second`}>Into the sewer</p>
          : <p className="text-warn" title="Its slop goes nowhere till that sewer pours into water or feeds a processor">That sewer has no exit yet</p>}
      </div>
    );
  }
  const plan = sewerStrokePlan(g, stroke, mainWet(g));
  if (!plan) return null;
  if ("refused" in plan) return <p className={twMerge(CARD, "text-bad")}>{plan.refused}</p>;
  const upkeep = plan.lifts.length * pumpUpkeep(useGeneratorStore.getState().getMoneyPerSecond());
  const ground = [
    plan.spans ? `${plan.spans} span${plan.spans === 1 ? "" : "s"}` : "",
    plan.lifts.length ? `${plan.lifts.length} lift${plan.lifts.length === 1 ? "" : "s"} · ${formatCurrency(upkeep)}/s` : "",
  ].filter(Boolean).join(" · ");
  // WHAT PROCESSES IT at its exits, by name: none, and it goes into the water.
  const first = plan.cells[0];
  const exits = first ? plan.solve.nets[plan.solve.of[idx(g, first.x, first.y)]]?.exits ?? [] : [];
  const into = [...new Set(exits.filter((e) => plan.staged.sewerFit[e] === SEWER_FIT.inlet)
    .map((e) => structureDef(g.structures.get(portsAt(plan.staged, e, "slop", "in")[0]?.building ?? -1)?.def ?? "")?.name).filter((n): n is string => !!n))];
  return (
    <div className={CARD}>
      <p className="flex justify-between gap-4 tabular-nums"
        title="Each tile costs more the deeper it is dug; a span three tiles; a lift station as a pump">
        <b>Sewer · {plan.fresh} tile{plan.fresh === 1 ? "" : "s"}</b><span>{formatCurrency(plan.price)}</span>
      </p>
      <WorksLine kind="sewer" tiles={plan.cells.length} price={plan.price} />
      {ground && (
        <p className="text-fg-muted" title="Spans cross dips on piers; a lift station pumps slop up where the pipe would lie too deep, and costs money a second to run">
          {ground}
        </p>
      )}
      {plan.problem ? <p className="text-bad">{plan.problem.reason}</p>
        : plan.exit ? (
          // WHICH EXIT: the water, that it fouls, or what processes it.
          <p className={into.length ? "text-good" : "text-warn"} title={`Carries up to ${plan.capacity.toFixed(2)} slop a second: the least anywhere on the way to its exit`}>
            {into.length ? `Into the ${into.join(", the ")}` : "Into the water: fouls it"}
          </p>
        )
        : <p className="text-warn" title="Its manholes serve nothing till it pours into water or feeds a processor">No exit yet</p>}
      <PipeProfileStrip profile={sewerProfile(plan.staged, plan.solve, plan.staged.sewerFit, topOf(plan.solve, plan.cells.map((c) => idx(g, c.x, c.y))))} />
    </div>
  );
}
