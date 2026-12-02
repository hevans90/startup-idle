import { IconLeaf, IconPlant, IconSnowflake, IconSun } from "@tabler/icons-react";
import { useEffect, useState } from "react";

import { useCalendarStore } from "../../state/calendar.store";
import { useWorldStore } from "../../state/world.store";
import { iceTempAt } from "../water/ice";
import { dayOf, seasonOf, yearOf, type Season } from "../calendar";
import { groundMode } from "../render/ground-mode";

const ICON: Record<Season, typeof IconSun> = { spring: IconPlant, summer: IconSun, autumn: IconLeaf, winter: IconSnowflake };
/** A warmth as it is said: whole degrees, a true minus, and no minus nought. */
const degrees = (temp: number) => { const n = Math.round(temp); return `${n < 0 ? "−" : ""}${Math.abs(n)}°C`; };
const NAME: Record<Season, string> = { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" };

/**
 * THE SEASON AND THE DAY, top right of the map: the year's on the continuous surface, where it shows; the year
 * itself in its tooltip. And HOW WARM IT IS over the map — what the water freezes and thaws by (@see water/ice
 * iceTempAt). Read once a second. @see world/calendar
 */
export function SeasonChip({ className = "" }: { className?: string }) {
  const at = useCalendarStore((s) => s.at);
  const [t, setT] = useState(() => useCalendarStore.getState().now());
  // (Worked out as the scene works it out for the water, and not read off the water: a field not stepped yet says mild.)
  const warmth = () => { const g = useWorldStore.getState().grid; return iceTempAt(useCalendarStore.getState().now(), g.w, g.h); };
  const [temp, setTemp] = useState(warmth);
  useEffect(() => {
    setT(useCalendarStore.getState().now()); setTemp(warmth());
    // (The warmth goes on being read with Seasons off: the editor can hold it.)
    const id = setInterval(() => { if (at !== null) setT(useCalendarStore.getState().now()); setTemp(warmth()); }, 1000);
    return () => clearInterval(id);
  }, [at]);
  if (groundMode() !== "smooth") return null;
  const s = seasonOf(t), Icon = ICON[s];
  return (
    <div data-hint="season" title={`Year ${yearOf(t)}`} aria-label="Season"
      className={`pointer-events-auto flex items-center gap-1 border border-line-quiet bg-surface-3/80 px-1.5 py-0.5 font-mono text-xs tabular-nums text-fg ${className}`}>
      <Icon className="h-3.5 w-3.5" stroke={1.6} />
      {NAME[s]} {dayOf(t)}
      <span className={temp < 0 ? "text-accent" : "text-fg-muted"} title={temp < 0 ? "Freezing: still water ices over" : "Above freezing"}>{degrees(temp)}</span>
    </div>
  );
}
