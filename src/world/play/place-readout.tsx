/**
 * World v2 — WHAT THE CLICK WOULD DO, under the pointer with a building in
 * hand: its price, and if it cannot go there, why — one line, in the
 * glossary's words. Over a building with a next tier, the upgrade's. With
 * the road tool, only why a hill refuses the road being dragged; with
 * Demolish, what will go; with a pipe in hand, its tiles and price, or what
 * is wrong with it there.
 * @see validatePlacement, planUpgrade, demolishTakes
 */
import { useRef } from "react";
import { twMerge } from "tailwind-merge";

import { buildCost, upgradeCost } from "../../game/build-cost";
import { useTicking } from "../../hooks/use-ticking";
import Decimal from "break_infinity.js";
import { fellingFor, getTraffic, lotLine, playRules, useWorldStore } from "../../state/world.store";
import { formatCurrency } from "../../utils/money-utils";
import { useCellAnchorFollow } from "../anchors/use-cell-anchor";
import { footprintCells, structureAt, type Grid } from "../grid";
import { PUMP_HEAD, isDrinker } from "../../game/cooling";
import { waterOver } from "../ai/cooling-ai";
import { contractFor } from "../projects/contracts";
import { keptDryBy } from "../events/flood-reach";
import { structureDef } from "../structures/def";
import { gradeStroke } from "../roads/grade";
import { plannedGrid } from "../roads/jobs";
import { planUpgrade, validatePlacement } from "../structures/place";
import { dredgeCells } from "../boats/quay";
import { strokeCells, strokeFootprint } from "../edit/tools";
import { claimable, plantable } from "../vegetation/tend";
import { aiStreets, demolishTakes } from "./demolish";
import { demolishLine, dredgeLine, plantLine, rowLine, shortAtClick, treesLine, type Line } from "./readout-lines";
import { refusalText } from "./refusals";
import { verdictNow } from "./pipe-hand";

/** The rivers as traffic last mapped them, as the cursor is judged by: without them, all that must stand near one is refused. */
const rivers = () => { const r = getTraffic().rivers; return r ? { rivers: r } : {}; };

/** The homes a row of walls would keep dry, asked again only when the row or the map changes. @see keptDryBy */
let dry: { grid: Grid | null; key: string; n: number } = { grid: null, key: "", n: 0 };
function wallsKeepDry(grid: Grid, cells: readonly { x: number; y: number }[]): number {
  const key = `${grid.rev}|${cells.map((c) => `${c.x},${c.y}`).join(";")}`;
  if (dry.grid !== grid || dry.key !== key) dry = { grid, key, n: keptDryBy(grid, cells) };
  return dry.n;
}

/**
 * THE WATER THE DATA CENTRE WOULD DRINK, said while it is being sited: how far above or below its floor, and whether
 * a pump could lift it — it cannot be moved after. Looked for again only when the pointer or the map moves. @see waterOver
 */
let over: { grid: Grid | null; key: string; line: { text: string; far: boolean } | null } = { grid: null, key: "", line: null };
function waterLine(grid: Grid, at: { x: number; y: number; w: number; h: number }): { text: string; far: boolean } | null {
  const key = `${grid.rev}|${at.x},${at.y}`;
  if (over.grid === grid && over.key === key) return over.line;
  const n = waterOver(grid, at), slabs = n === null ? 0 : Math.round(Math.abs(n)) / 2, far = n !== null && n + PUMP_HEAD <= 0;
  const text = n === null ? " · no water on the map"
    : slabs === 0 ? " · water level with it: needs a pump"
    : n > 0 ? ` · water ${slabs} slab${slabs === 1 ? "" : "s"} above`
    : ` · water ${slabs} slab${slabs === 1 ? "" : "s"} below: ${far ? `a pump lifts ${PUMP_HEAD / 2}` : "needs a pump"}`;
  over = { grid, key, line: { text, far: far || n === null } };
  return over.line;
}

export function PlaceReadout({ className }: { className?: string }) {
  useTicking(250);
  const ref = useRef<HTMLDivElement>(null);
  useCellAnchorFollow(ref);
  // (A pipe in hand is said as it moves, not at the next tick.)
  useWorldStore((s) => (s.tool === "pipe" || s.tool === "sewer" ? s.stroke : null));
  const { tool, structureDefId, hover, grid, playing, placingProject, stroke, brushRadius, roadWorks, planting } = useWorldStore.getState();
  const def = structureDef(structureDefId);
  let line: Line | null = null;
  // The trees a building there would stand on, felled as it is put up and paid for then. @see fellingFor
  const treesOn = (cells: { x: number; y: number }[]) => fellingFor(grid, useWorldStore.getState().palette, cells)?.trees ?? 0;
  if (tool === "placeStructure" && def && hover && playing && placingProject) {
    // A LANDMARK'S SITE: nothing paid to lay it out — its loads are paid as
    // they are sent — so no price, and never "not enough money". @see startSiteCommand
    const check = validatePlacement(grid, def, hover.x, hover.y, { ...playRules(grid), near: true, ...rivers() });
    const water = check.ok && isDrinker(def.id) ? waterLine(grid, check.at) : null;
    line = !check.ok ? { text: refusalText(check, def.id), price: null, tone: "bad" }
      : { text: `${def.name}${water?.text ?? ""}`, price: null, tone: water?.far ? "bad" : "ok" };
  } else if (tool === "placeStructure" && def?.id === "levee" && hover && playing) {
    // A ROW OF FLOOD WALLS: how many go up, their price, and the homes they keep out of the flood line. @see keptDryBy
    const rules = playRules(grid);
    const cells = (stroke && lotLine(useWorldStore.getState(), stroke)) || [hover];
    const ok = cells.filter((c) => validatePlacement(grid, def, c.x, c.y, rules).ok);
    if (!ok.length) {
      const check = validatePlacement(grid, def, hover.x, hover.y, rules);
      line = { text: refusalText(check, def.id), price: null, tone: "bad" };
    } else {
      const price = (buildCost(def.id) ?? new Decimal(0)).times(ok.length);
      const safe = wallsKeepDry(grid, ok);
      const what = `${def.name} · ${ok.length}${safe ? ` · ${safe} home${safe === 1 ? "" : "s"} safe` : ""}`;
      // (Each a load, paid as it is sent, in the game. @see contracts)
      const short = shortAtClick(price, roadWorks, treesOn(ok));
      line = short ? { text: `${what} · ${short.text}`, price: short.price, tone: "bad" }
        : { text: roadWorks ? `${what} · ${ok.length} load${ok.length === 1 ? "" : "s"}` : what, price: formatCurrency(price), tone: "ok" };
    }
  } else if (tool === "placeStructure" && def && playing && stroke && lotLine(useWorldStore.getState(), stroke)) {
    // A ROW OF LOTS: how many go up along the drag, and their price together. @see rowLine
    const rules = { ...playRules(grid), near: true };
    const ok = lotLine(useWorldStore.getState(), stroke)!.map((c) => validatePlacement(grid, def, c.x, c.y, rules)).filter((v) => v.ok);
    line = ok.length ? rowLine(def, ok.length, ok.map(({ at }) => treesOn(footprintCells(at.x, at.y, at.w, at.h))))
      : { text: refusalText(validatePlacement(grid, def, stroke.head.x, stroke.head.y, rules), def.id), price: null, tone: "bad" };
  } else if (tool === "placeStructure" && def && hover && playing) {
    const rules = { ...playRules(grid), near: true, ...rivers() };
    // OVER A BUILDING WITH A NEXT TIER, the click upgrades it. @see planUpgrade
    const under = structureAt(grid, hover.x, hover.y);
    const plan = under >= 0 ? planUpgrade(grid, under, rules) : null;
    const price = plan ? upgradeCost(plan.from.def, plan.to.id) : buildCost(def.id);
    const check = plan ?? validatePlacement(grid, def, hover.x, hover.y, rules);
    // A port by its name as the picker has it, capital first.
    const named = (d: { name: string }) => d.name.replace(/^seaport/, "Seaport");
    // A FARM: the fields it would take round it. @see claimable
    const fields = !plan && def.id === "farm" ? claimable(grid, useWorldStore.getState().palette, { x: hover.x, y: hover.y, ...def.footprint }).length : -1;
    const what = plan ? `Upgrade to ${named(plan.to)}` : fields >= 0 ? `${named(def)} · ${fields} field${fields === 1 ? "" : "s"}` : named(def);
    // A CONTRACTOR'S SITE is paid as it is built, not at the click: its price in loads, and never refused for it. An
    // upgrade is paid at once. @see contractBuild
    const loads = roadWorks && !plan ? contractFor(def.id)?.loads ?? 0 : 0;
    const at = plan ? null : check.at;
    const trees = check.ok && at ? treesOn(footprintCells(at.x, at.y, at.w, at.h)) : 0;
    const short = check.ok ? shortAtClick(price, loads > 0, trees) : null;
    // (Every reason of a refusal at once, for a seaport, which has several ways to be wrong.)
    line = !check.ok ? { text: refusalText(check, plan ? plan.to.id : def.id), price: price && formatCurrency(price), tone: "bad" }
      : short ? { text: `${what} · ${short.text}`, price: short.price, tone: "bad" }
      : { text: `${loads ? `${what} · ${loads} load${loads === 1 ? "" : "s"}` : what}${treesLine(trees)}`, price: price && formatCurrency(price), tone: "ok" };
  } else if (tool === "plant" && stroke && playing) {
    // WHAT WOULD BE PLANTED: only where it can take, which is what is charged for. @see plantable
    line = plantLine(planting, plantable(grid, useWorldStore.getState().palette, strokeCells(grid, stroke), planting).length);
  } else if (tool === "dredge" && stroke && playing) {
    line = dredgeLine(dredgeCells(grid, strokeFootprint(grid, stroke, brushRadius)).length, roadWorks);
  } else if (tool === "paintRoad" && stroke && playing && aiStreets(grid, strokeFootprint(grid, stroke, brushRadius)).length) {
    line = { text: "The AI's streets", price: null, tone: "bad" };
  } else if (tool === "paintRoad" && stroke && playing) {
    // A ROAD THE HILL REFUSES, said while it is dragged and not only once it is let go. @see gradeRoad
    // (In the game, on the map as it will be: against the roads still being built too. @see plannedGrid)
    const grade = gradeStroke(roadWorks ? plannedGrid(grid) : grid, stroke, brushRadius);
    if (grade?.blocked.length) line = { text: grade.brief, price: null, tone: "bad" };
  } else if ((tool === "pipe" || tool === "sewer") && stroke && hover && playing) {
    // THE PIPE IN HAND: what a click there comes to. On the corner just pinned, the next lays it all the same. @see strokeVerdict
    const v = verdictNow(), last = stroke.pins?.[stroke.pins.length - 1];
    const again = v?.state === "short" && (stroke.pins?.length ?? 0) > 1 && last?.x === stroke.head.x && last?.y === stroke.head.y;
    if (v && v.state !== "start") {
      const tiles = `${v.fresh} tile${v.fresh === 1 ? "" : "s"}`;
      line = v.state === "ok" ? { text: tiles, price: formatCurrency(v.price), tone: "ok" }
        : v.state === "short" ? { text: `${v.brief}${again ? " · click again to lay it" : ` · ${tiles}`}`, price: formatCurrency(v.price), tone: "warn" }
        : { text: v.brief ?? "", price: null, tone: "bad" };
    }
  } else if (tool === "demolish" && hover && playing) {
    const takes = demolishTakes(grid, stroke ?? { tool, brush: "line", anchor: hover, head: hover }, brushRadius);
    if (takes) line = demolishLine(takes);
  }
  return (
    <div ref={ref} className={twMerge(
      "pointer-events-none invisible absolute left-0 top-0 -translate-x-1/2 translate-y-4 whitespace-nowrap",
      "border border-line-strong bg-surface-3 px-1.5 py-0.5 text-[0.625rem] leading-[0.8125rem] tabular-nums",
      !line && "hidden",
      className,
    )}>
      {line && <p className={line.tone === "bad" ? "text-bad" : line.tone === "warn" ? "text-warn" : "text-fg"}>
        {line.text}{line.price && <span className="text-money"> · {line.price}</span>}
      </p>}
    </div>
  );
}
