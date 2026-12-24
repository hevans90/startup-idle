/**
 * World v2 — WHAT THE CLICK WOULD DO, under the pointer with a building in
 * hand: its price, and if it cannot go there, why — one line, in the
 * glossary's words. Over a building with a next tier, the upgrade's. With
 * the road tool, only why a hill refuses the road being dragged; with
 * Demolish, what will go.
 * @see validatePlacement, planUpgrade, demolishTakes
 */
import { useRef } from "react";
import { twMerge } from "tailwind-merge";

import { buildCost, upgradeCost } from "../../game/build-cost";
import { useTicking } from "../../hooks/use-ticking";
import Decimal from "break_infinity.js";
import { fellingFor, lotLine, playRules, useWorldStore } from "../../state/world.store";
import { formatCurrency } from "../../utils/money-utils";
import { useCellAnchorFollow } from "../anchors/use-cell-anchor";
import { footprintCells, structureAt, type Grid } from "../grid";
import { contractFor } from "../projects/contracts";
import { keptDryBy } from "../events/flood-reach";
import { structureDef } from "../structures/def";
import { gradeStroke } from "../roads/grade";
import { plannedGrid } from "../roads/jobs";
import { planUpgrade, validatePlacement } from "../structures/place";
import { claimable } from "../vegetation/tend";
import { demolishTakes } from "./demolish";
import { demolishLine, shortAtClick, type Line } from "./readout-lines";

/** Why a building cannot go here, as the player reads it. @see validatePlacement */
const REFUSAL: Record<string, string> = {
  "off map": "Off the map",
  "no ground": "No ground here",
  "out of bounds": "Not your land",
  occupied: "Something stands here",
  "on a road": "On a road",
  "road works": "On a road being built",
  "over a sewer": "Over a sewer",
  "Yard gate needs a road": "Yard gate needs a road",
  "in the river": "In the river",
  "in the water": "In the water",
  "no road access": "Needs a road beside it",
  "too far from a river": "Too far from the river",
  "not on a river bank": "Needs a river bank",
  "not beside water": "Needs water beside it",
  "uneven ground": "Ground too uneven",
  "quay off the water": "Quay must be on the water",
  "too high above the water": "Too high above the water",
  "no road at the gate": "Needs a road behind it",
  "No manhole in reach": "No manhole in reach",
  blocked: "Can't build here",
};

/** The homes a row of walls would keep dry, asked again only when the row or the map changes. @see keptDryBy */
let dry: { grid: Grid | null; key: string; n: number } = { grid: null, key: "", n: 0 };
function wallsKeepDry(grid: Grid, cells: readonly { x: number; y: number }[]): number {
  const key = `${grid.rev}|${cells.map((c) => `${c.x},${c.y}`).join(";")}`;
  if (dry.grid !== grid || dry.key !== key) dry = { grid, key, n: keptDryBy(grid, cells) };
  return dry.n;
}

export function PlaceReadout({ className }: { className?: string }) {
  useTicking(250);
  const ref = useRef<HTMLDivElement>(null);
  useCellAnchorFollow(ref);
  const { tool, structureDefId, hover, grid, playing, placingProject, stroke, brushRadius, roadWorks } = useWorldStore.getState();
  const def = structureDef(structureDefId);
  let line: Line | null = null;
  // The trees a building there would stand on, felled as it is put up and paid for then. @see fellingFor
  const treesOn = (cells: { x: number; y: number }[]) => fellingFor(grid, useWorldStore.getState().palette, cells)?.trees ?? 0;
  if (tool === "placeStructure" && def && hover && playing && placingProject) {
    // A LANDMARK'S SITE: nothing paid to lay it out — its loads are paid as
    // they are sent — so no price, and never "not enough money". @see startSiteCommand
    const check = validatePlacement(grid, def, hover.x, hover.y, { ...playRules(grid), near: true });
    line = check.ok ? { text: def.name, price: null, tone: "ok" } : { text: REFUSAL[check.reason ?? "blocked"] ?? REFUSAL.blocked, price: null, tone: "bad" };
  } else if (tool === "placeStructure" && def?.id === "levee" && hover && playing) {
    // A ROW OF FLOOD WALLS: how many go up, their price, and the homes they keep out of the flood line. @see keptDryBy
    const rules = playRules(grid);
    const cells = (stroke && lotLine(useWorldStore.getState(), stroke)) || [hover];
    const ok = cells.filter((c) => validatePlacement(grid, def, c.x, c.y, rules).ok);
    if (!ok.length) {
      const check = validatePlacement(grid, def, hover.x, hover.y, rules);
      line = { text: REFUSAL[check.reason ?? "blocked"] ?? REFUSAL.blocked, price: null, tone: "bad" };
    } else {
      const price = (buildCost(def.id) ?? new Decimal(0)).times(ok.length);
      const safe = wallsKeepDry(grid, ok);
      const what = `${def.name} · ${ok.length}${safe ? ` · ${safe} home${safe === 1 ? "" : "s"} safe` : ""}`;
      // (Each a load, paid as it is sent, in the game. @see contracts)
      const short = shortAtClick(price, roadWorks, treesOn(ok));
      line = short ? { text: `${what} · ${short.text}`, price: short.price, tone: "bad" }
        : { text: roadWorks ? `${what} · ${ok.length} load${ok.length === 1 ? "" : "s"}` : what, price: formatCurrency(price), tone: "ok" };
    }
  } else if (tool === "placeStructure" && def && hover && playing) {
    const rules = { ...playRules(grid), near: true };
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
    // Every reason at once, for a seaport, which has several ways to be wrong.
    const why = (check.reasons.length ? check.reasons : [check.reason ?? "blocked"]).map((r) => REFUSAL[r] ?? REFUSAL.blocked);
    // A CONTRACTOR'S SITE is paid as it is built, not at the click: its price in loads, and never refused for it. An
    // upgrade is paid at once. @see contractBuild
    const loads = roadWorks && !plan ? contractFor(def.id)?.loads ?? 0 : 0;
    const at = plan ? null : check.at;
    const short = check.ok ? shortAtClick(price, loads > 0, at ? treesOn(footprintCells(at.x, at.y, at.w, at.h)) : 0) : null;
    line = !check.ok ? { text: [...new Set(why)].join(" · "), price: price && formatCurrency(price), tone: "bad" }
      : short ? { text: `${what} · ${short.text}`, price: short.price, tone: "bad" }
      : { text: loads ? `${what} · ${loads} load${loads === 1 ? "" : "s"}` : what, price: price && formatCurrency(price), tone: "ok" };
  } else if (tool === "paintRoad" && stroke && playing) {
    // A ROAD THE HILL REFUSES, said while it is dragged and not only once it is let go. @see gradeRoad
    // (In the game, on the map as it will be: against the roads still being built too. @see plannedGrid)
    const grade = gradeStroke(roadWorks ? plannedGrid(grid) : grid, stroke, brushRadius);
    if (grade?.blocked.length) line = { text: grade.brief, price: null, tone: "bad" };
  } else if (tool === "demolish" && hover && playing) {
    const takes = demolishTakes(grid, stroke ?? { tool, brush: "line", anchor: hover, head: hover }, brushRadius);
    if (takes) line = demolishLine(takes);
  }
  return (
    <div ref={ref} className={twMerge(
      "pointer-events-none invisible absolute left-0 top-0 -translate-x-1/2 translate-y-4 whitespace-nowrap",
      "border border-line-strong bg-surface-3 px-1.5 py-0.5 text-[10px] leading-[13px] tabular-nums",
      !line && "hidden",
      className,
    )}>
      {line && <p className={line.tone === "bad" ? "text-bad" : "text-fg"}>
        {line.text}{line.price && <span className="text-money"> · {line.price}</span>}
      </p>}
    </div>
  );
}
