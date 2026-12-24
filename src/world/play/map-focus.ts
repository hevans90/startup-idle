/** Small helpers shared by the map's cards: a countdown, the camera to a tile, and to a feature's project. */
import { PROJECTS, type FeatureId } from "../../game/projects";
import type { GeneratorId } from "../../state/generators.store";
import { useSessionStore } from "../../state/session.store";
import { useWorldStore } from "../../state/world.store";
import { HH, HW } from "../iso";
import { setFilming } from "./camera-keep";

export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** How long the camera takes to fly to a tile, ms. */
export const FLY_MS = 550;

/** Below this zoom a building is too small to be told from its neighbours: no dots on the map's, and `showMe` comes in this far. @see BuildingLabels */
export const DOTS_FROM = 0.45;

/** What the camera was last sent to, for the ring that marks it. @see ShownRing */
export const SHOWN_EVENT = "startup:shown";

/**
 * Fly the camera to a tile: eased there over `FLY_MS`, not cut, so the eye
 * can follow where it went, in close enough to see it — never out — and a ring
 * on it once there. A drag or a wheel on the way stops it. On a phone, the
 * map's tab comes up for it. @see App
 */
export function showMe(where: { x: number; y: number }) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("startup:show-map"));
    window.dispatchEvent(new CustomEvent(SHOWN_EVENT, { detail: { x: where.x, y: where.y } }));
  }
  const vp = useWorldStore.getState().viewport;
  if (!vp) return;
  setFilming(false);
  vp.plugins.remove("animate");
  vp.animate({
    position: { x: (where.x - where.y) * HW, y: (where.x + where.y) * HH },
    ...(vp.scale.x < DOTS_FROM ? { scale: DOTS_FROM } : {}),
    time: FLY_MS, ease: "easeInOutCubic", removeOnInterrupt: true,
    callbackOnComplete: () => vp.emit("moved", { viewport: vp, type: "drag" } as never),
  });
}

/**
 * THE ASCENSION'S CAMERA: in on the Data Centre, low in the frame, over a few seconds, then on
 * in, slowly, the length of the sequence. A drag or a wheel stops it. @see Cinematic
 */
export function filmCamera(where: { x: number; y: number }, ms: number) {
  const vp = useWorldStore.getState().viewport;
  if (!vp) return;
  setFilming(true);
  vp.plugins.remove("animate");
  const at = vp.scale.x;
  const close = Math.min(at * 3.2, Math.max(at, 0.6));
  vp.animate({
    // Low in the frame: the sky over it is where it goes.
    position: { x: (where.x - where.y) * HW, y: (where.x + where.y) * HH - (vp.screenHeight * 0.2) / close },
    scale: close, time: 2600, ease: "easeInOutCubic", removeOnInterrupt: true,
    callbackOnComplete: () => {
      vp.animate({ scale: close * 1.18, time: Math.max(0, ms - 2600), ease: "easeInOutSine", removeOnInterrupt: true,
        callbackOnComplete: () => vp.emit("moved", { viewport: vp, type: "animate" } as never) });
    },
  });
}

/**
 * THE CAMERA FOR THE CHOICE: the Data Centre and the town round it high in
 * the frame, clear of the choice coming up under them. @see AscensionCard
 */
export function choiceCamera() {
  const vp = useWorldStore.getState().viewport;
  const dc = [...useWorldStore.getState().grid.structures.values()].find((s) => s.def === "datacentre" && !s.build);
  if (!vp || !dc) return;
  const x = dc.x + dc.w / 2, y = dc.y + dc.h / 2;
  setFilming(true);
  vp.plugins.remove("animate");
  vp.animate({
    position: { x: (x - y) * HW, y: (x + y) * HH + (vp.screenHeight * 0.15) / vp.scale.y },
    time: 1400, ease: "easeInOutCubic", removeOnInterrupt: true,
    callbackOnComplete: () => vp.emit("moved", { viewport: vp, type: "animate" } as never),
  });
}

/**
 * SHOW ME the project that opens a feature, or a kind of employee: its site,
 * if it is being built; otherwise the projects log, opened, where it waits —
 * the map's tab up for it on a phone. @see Locked
 */
export function showProject(opens: FeatureId | GeneratorId) {
  const p = PROJECTS.find((q) => q.grants === opens || q.unlocks === opens);
  // Its site, if it is being built: as `siteOf` finds it — not imported, as that would bring the map's engine into the sidebar's bundle.
  const site = p ? [...useWorldStore.getState().grid.structures.values()].find((s) => s.def === p.structure && s.build) : undefined;
  if (site) return showMe({ x: site.x + 1, y: site.y + 1 });
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("startup:show-map"));
  useSessionStore.getState().setProjectsOpen(true);
}
