/**
 * World v2 — WHAT "SHOW" SHOWED: a small ring on the tile the camera was sent to, for a moment, so among a street of
 * the same houses it is plain which was meant. @see showMe, EventMarkers
 */
import { useEffect, useRef, useState } from "react";

import { useWorldStore } from "../../state/world.store";
import { idx, inBounds } from "../grid";
import { cellToWorld } from "../iso";
import { FLY_MS, SHOWN_EVENT } from "./map-focus";

/** How long the ring is up, the camera's flight with it, ms. */
const RING_MS = FLY_MS + 2400;

export function ShownRing() {
  const [at, setAt] = useState<{ x: number; y: number; n: number } | null>(null);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let n = 0, id: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const to = (e as CustomEvent<{ x: number; y: number }>).detail;
      setAt({ x: Math.floor(to.x), y: Math.floor(to.y), n: ++n });
      clearTimeout(id);
      id = setTimeout(() => setAt(null), RING_MS);
    };
    window.addEventListener(SHOWN_EVENT, on);
    return () => { window.removeEventListener(SHOWN_EVENT, on); clearTimeout(id); };
  }, []);
  useEffect(() => {
    if (!at) return;
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const { viewport: vp, grid: g } = useWorldStore.getState();
      if (!vp || !el.current) return;
      // On the ground there, not at sea level. @see EventMarkers
      const w = cellToWorld(at.x, at.y, inBounds(g, at.x, at.y) ? g.height[idx(g, at.x, at.y)] : 0);
      const p = vp.toScreen(w.wx, w.wy);
      el.current.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [at]);
  if (!at) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div ref={el} className="absolute left-0 top-0 size-12">
        {/* (The beat on a ring inside the one that is placed: both are transforms.) */}
        <div key={at.n} className="h-full w-full animate-ping rounded-full border-2 border-console"
          style={{ animationDelay: `${FLY_MS}ms`, animationIterationCount: 2, animationFillMode: "both" }} />
      </div>
    </div>
  );
}
