/**
 * World v2 — A NAME TAG over each team leader out walking: who they are, their
 * trait and rank. HTML over the canvas, held to the walker as the camera
 * moves, like the event rings. Shown with the labels. @see stepLeaders
 */
import { useEffect, useRef } from "react";

import { PERSONALITIES } from "../../game/leaders";
import { useTeamLeadersEmployeesStore } from "../../state/team-leaders.store";
import { getTown, useWorldStore } from "../../state/world.store";
import { leaderNo } from "../agents/leaders";
import { cellToWorld } from "../iso";

export function LeaderTags() {
  const leaders = useTeamLeadersEmployeesStore((s) => s.employees);
  const labels = useWorldStore((s) => s.labels);
  const els = useRef(new Map<number, HTMLDivElement>());
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const vp = useWorldStore.getState().viewport;
      const out = new Map(getTown().movers.filter((m) => m.job?.role === "leader").map((m) => [m.job!.site, m]));
      for (const [k, el] of els.current) {
        const m = out.get(k);
        if (!vp || !m) { el.style.visibility = "hidden"; continue; }
        const w = cellToWorld(m.x, m.y, m.z);
        const p = vp.toScreen(w.wx, w.wy);
        el.style.visibility = "visible";
        el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y - 30 * vp.scale.x)}px) translate(-50%, -100%)`;
      }
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, []);
  if (!labels) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {leaders.map((l) => (
        <div key={l.id} ref={(el) => { if (el) els.current.set(leaderNo(l.id), el); else els.current.delete(leaderNo(l.id)); }}
          className="invisible absolute left-0 top-0 whitespace-nowrap border border-l-2 border-line-quiet border-l-warn bg-surface-2/90 px-1.5 py-0.5 text-[0.625rem] text-fg">
          <b>{l.name}</b> · {PERSONALITIES[l.personality]?.name} · rank {l.rank}
        </div>
      ))}
    </div>
  );
}
