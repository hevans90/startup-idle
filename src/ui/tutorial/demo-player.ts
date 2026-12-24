/**
 * PLAYING A TIP'S DEMO: the ghost hand moved and pressed over the real page,
 * and what it does done for real where that is safe to undo — the camera
 * panned and zoomed and flown, a view switched on, a tab or the landmarks log
 * opened — on a loop, every loop and the end putting all of it back as it was.
 * Never a purchase, a build or a click on the game itself. @see Step, DemoHud
 */
import type { Viewport } from "pixi-viewport";

import type { Anchor, Button, Focus, Step } from "../../game/tutorial/demo";
import { housedBy } from "../../game/housing";
import { useGlobalSettingsStore, type SidebarTab } from "../../state/global-settings.store";
import { useSessionStore } from "../../state/session.store";
import { useWorldStore } from "../../state/world.store";
import { workplaceKind } from "../../world/agents/commute";
import { serviceIn } from "../../world/agents/services";
import { HH, HW } from "../../world/iso";
import { structureDef } from "../../world/structures/def";

/** What the HUD draws: the hand, what it holds down, the line it leaves. */
export type Hand = {
  x: number;
  y: number;
  shown: boolean;
  press: Button | null;
  /** Bumped at each press: the ring to play again. */
  presses: number;
  wheel: "in" | "out" | null;
  keys: ReadonlySet<string>;
  trail: { colour: string; points: [number, number][] } | null;
  /** The element under it, ringed. */
  over: Element | null;
};

export const restingHand = (): Hand => ({ x: innerWidth / 2, y: innerHeight / 2, shown: false, press: null, presses: 0, wheel: null, keys: new Set(), trail: null, over: null });

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** The arrows' speed on screen, slower than the real one, so that the map stays in sight; a notch of the wheel, as the real one. @see world-viewport */
const KEY_PAN = 380;
const WHEEL_ZOOM = 1.8;
const BETWEEN_LOOPS_MS = 1400;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const world = (c: { x: number; y: number }) => ({ x: (c.x - c.y) * HW, y: (c.x + c.y) * HH });

/** The tile a thing on the map stands on, if there is one now. */
export function focusCell(f: Focus): { x: number; y: number } | null {
  const st = useWorldStore.getState(), grid = st.grid, vp = st.viewport;
  const centreOf = (s: { x: number; y: number; w?: number; h?: number }) => ({ x: Math.floor(s.x + (s.w ?? 1) / 2), y: Math.floor(s.y + (s.h ?? 1) / 2) });
  const first = (test: (s: { def: string; build?: unknown; residents?: number }) => boolean) => {
    for (const s of grid.structures.values()) if (test(s as never)) return centreOf(s);
    return null;
  };
  switch (f) {
    case "centre": {
      if (!vp) return { x: grid.w / 2, y: grid.h / 2 };
      const a = vp.center.x / HW, b = vp.center.y / HH;
      return { x: Math.round((a + b) / 2), y: Math.round((b - a) / 2) };
    }
    case "datacentre": return first((s) => s.def === "datacentre");
    case "campus": return first((s) => s.def === "campus");
    case "garage": return first((s) => s.def === "garage");
    case "rack": return first((s) => s.def === "rack");
    case "port": return first((s) => !!structureDef(s.def)?.port);
    case "house": return first((s) => !!housedBy(s.def) && (s.residents ?? 0) > 0);
    case "lot": return first((s) => !!housedBy(s.def));
    case "office": return first((s) => s.def.startsWith("office"));
    case "workplace": return first((s) => !!workplaceKind(s.def));
    case "service": {
      for (const s of grid.structures.values()) if (serviceIn(s)) return centreOf(s);
      return null;
    }
    case "takeover": return useSessionStore.getState().aiPending[0]?.at ?? null;
    case "event": return st.events.find((e) => e.phase !== "over")?.where ?? null;
  }
}

function mapCanvas(): HTMLCanvasElement | null {
  return document.querySelector<HTMLCanvasElement>('[data-hint="map"] canvas');
}

/** An element by its handle, the first one shown. */
export function byHint(hint: string): Element | null {
  const tool = hint.startsWith("tool-");
  const sel = tool ? `[data-tool="${hint.slice(5)}"]` : `[data-hint="${hint}"]`;
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** Where an anchor is on the page now, and the element there, if it is one. */
function resolve(a: Anchor): { x: number; y: number; el: Element | null } | null {
  if ("hint" in a || "sel" in a) {
    const el = "hint" in a ? byHint(a.hint) : document.querySelector(a.sel);
    if (!el) return null;
    const r = el.getBoundingClientRect(), [fx, fy] = a.at ?? [0.5, 0.5];
    return { x: r.left + r.width * fx, y: r.top + r.height * fy, el };
  }
  const cv = mapCanvas();
  if (!cv) return null;
  const r = cv.getBoundingClientRect();
  if ("map" in a) return { x: r.left + r.width * a.map[0], y: r.top + r.height * a.map[1], el: null };
  const vp = useWorldStore.getState().viewport, c = focusCell(a.cell);
  if (!vp || !c) return null;
  const [dx, dy] = a.off ?? [0, 0];
  const p = vp.toScreen(world({ x: c.x + dx + 0.5, y: c.y + dy + 0.5 }));
  return { x: r.left + p.x, y: r.top + p.y, el: null };
}

/** The camera, as it was: put back after every loop. */
type Shot = { x: number; y: number; scale: number };
const shotOf = (vp: Viewport): Shot => ({ x: vp.center.x, y: vp.center.y, scale: vp.scale.x });
function frame(vp: Viewport, s: Shot) {
  vp.setZoom(s.scale, true);
  vp.moveCenter(s.x, s.y);
  vp.emit("moved", { viewport: vp, type: "drag" } as never);
}

/**
 * Play the steps on a loop till stopped; each change handed to `draw`.
 * Returns the stop, which puts everything back.
 */
export function playDemo(steps: readonly Step[], draw: (h: Hand) => void): () => void {
  let live = true;
  const hand: Hand = restingHand();
  const show = () => { if (live) draw({ ...hand, keys: new Set(hand.keys) }); };
  const vp = () => useWorldStore.getState().viewport;

  // WHAT IT MAY CHANGE, as it was.
  const w0 = useWorldStore.getState();
  const was = {
    shot: null as Shot | null,
    mood: w0.moodOverlay, earnings: w0.earningsOverlay, water: w0.waterOverlay, sewer: w0.sewerView, labels: w0.labels,
    tab: useGlobalSettingsStore.getState().sidebarTab as SidebarTab,
    landmarks: useSessionStore.getState().projectsOpen,
  };
  const opensTab = steps.some((s) => s.do === "tab"), opensLog = steps.some((s) => s.do === "landmarks");
  const putBack = (camera: boolean) => {
    const w = useWorldStore.getState();
    if (w.moodOverlay !== was.mood) w.setMoodOverlay(was.mood);
    if (w.earningsOverlay !== was.earnings) w.setEarningsOverlay(was.earnings);
    if (w.waterOverlay !== was.water) w.setWaterOverlay(was.water);
    if (w.sewerView !== was.sewer) w.setSewerView(was.sewer);
    if (w.labels !== was.labels) w.setLabels(was.labels);
    // The tab and the log only if it changed them: a lesson's card may have opened them, and puts them back itself.
    if (opensTab && useGlobalSettingsStore.getState().sidebarTab !== was.tab) useGlobalSettingsStore.getState().setSidebarTab(was.tab);
    if (opensLog && useSessionStore.getState().projectsOpen !== was.landmarks) useSessionStore.getState().setProjectsOpen(was.landmarks);
    const v = vp();
    if (camera && v && was.shot && !v.destroyed) frame(v, was.shot);
  };

  /** A tween over `ms`, on frames, `step` given the eased share; false if stopped meanwhile. */
  const tween = (ms: number, step: (k: number, dt: number) => void) => new Promise<boolean>((done) => {
    let start = 0, last = 0;
    const tick = (now: number) => {
      if (!live) { done(false); return; }
      if (!start) { start = last = now; }
      const t = Math.min(1, (now - start) / Math.max(1, ms));
      step(ease(t), (now - last) / 1000);
      last = now;
      show();
      if (t >= 1) done(true); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const sleep = (ms: number) => tween(ms, () => {});

  const glide = async (to: { x: number; y: number }, ms: number) => {
    const fx = hand.shown ? hand.x : to.x, fy = hand.shown ? hand.y : to.y;
    hand.shown = true;
    return tween(ms, (k) => { hand.x = fx + (to.x - fx) * k; hand.y = fy + (to.y - fy) * k; });
  };

  const fly = async (to: Focus, zoom?: number) => {
    const v = vp(), c = focusCell(to);
    if (!v || !c) return true;
    const from = shotOf(v), p = world({ x: c.x + 0.5, y: c.y + 0.5 });
    const scale = zoom ?? Math.max(from.scale, 0.5);
    return tween(800, (k) => frame(v, { x: from.x + (p.x - from.x) * k, y: from.y + (p.y - from.y) * k, scale: from.scale + (scale - from.scale) * k }));
  };

  const run = async (s: Step): Promise<boolean> => {
    // THE CAMERA AS IT WAS, read once there is one — before any step moves it — so it can be put back.
    const cam = vp();
    if (!was.shot && cam && !cam.destroyed) was.shot = shotOf(cam);
    switch (s.do) {
      case "move": {
        const p = resolve(s.to);
        if (!p) return sleep(300);
        hand.over = p.el;
        return glide(p, s.ms ?? 650);
      }
      case "click": {
        hand.press = s.button ?? "left"; hand.presses++;
        show();
        const ok = await sleep(220);
        hand.press = null;
        return ok && sleep(380);
      }
      case "drag": {
        const to = resolve(s.to);
        if (!to) return sleep(300);
        hand.press = s.button ?? "left"; hand.presses++; hand.over = null;
        if (s.trail) hand.trail = { colour: s.trail, points: [[hand.x, hand.y]] };
        const fx = hand.x, fy = hand.y, v = vp(), start = v ? shotOf(v) : null;
        const ok = await tween(s.ms ?? 1100, (k) => {
          hand.x = fx + (to.x - fx) * k; hand.y = fy + (to.y - fy) * k;
          // THE MAP UNDER IT, carried with it, as a real drag pans it.
          if (s.pan && v && start) frame(v, { ...start, x: start.x - (hand.x - fx) / start.scale, y: start.y - (hand.y - fy) / start.scale });
          if (hand.trail) hand.trail.points.push([hand.x, hand.y]);
        });
        hand.press = null;
        return ok && sleep(250);
      }
      case "wheel": {
        hand.wheel = s.dir;
        const v = vp(), cv = mapCanvas();
        let ok: boolean;
        if (v && cv) {
          // ZOOMED ABOUT THE HAND, as the wheel does: what is under it stays under it.
          const r = cv.getBoundingClientRect(), local = { x: hand.x - r.left, y: hand.y - r.top };
          const from = v.scale.x, to = s.dir === "in" ? from * WHEEL_ZOOM : from / WHEEL_ZOOM;
          ok = await tween(s.ms ?? 700, (k) => {
            const under = v.toWorld(local.x, local.y);
            v.setZoom(from + (to - from) * k, true);
            const now = v.toWorld(local.x, local.y);
            v.moveCenter(v.center.x + under.x - now.x, v.center.y + under.y - now.y);
            v.emit("moved", { viewport: v, type: "wheel" } as never);
          });
        } else ok = await sleep(s.ms ?? 700);
        hand.wheel = null;
        return ok && sleep(250);
      }
      case "keys": {
        hand.keys = new Set(s.keys);
        const v = vp();
        const ok = await tween(s.ms ?? 900, (_k, dt) => {
          if (!v) return;
          let dx = 0, dy = 0;
          for (const key of s.keys) if (ARROWS[key]) { dx += ARROWS[key][0]; dy += ARROWS[key][1]; }
          if (!dx && !dy) return;
          v.moveCenter(v.center.x + (dx * KEY_PAN * dt) / v.scale.x, v.center.y + (dy * KEY_PAN * dt) / v.scale.y);
          v.emit("moved", { viewport: v, type: "drag" } as never);
        });
        hand.keys = new Set();
        return ok && sleep(250);
      }
      case "wait": return sleep(s.ms);
      case "view": {
        const w = useWorldStore.getState();
        if (s.view === "mood") w.setMoodOverlay(true);
        if (s.view === "earnings") w.setEarningsOverlay(true);
        if (s.view === "labels") w.setLabels(true);
        if (s.view === "pipes") w.setWaterOverlay(true);
        return sleep(200);
      }
      case "tab": useGlobalSettingsStore.getState().setSidebarTab(s.tab); return sleep(200);
      case "landmarks": useSessionStore.getState().setProjectsOpen(true); return sleep(250);
      case "fly": return fly(s.to, s.zoom);
    }
  };

  void (async () => {
    while (live) {
      for (const s of steps) if (!live || !(await run(s))) return;
      // A BREATH, then it all as it was, and again.
      if (!(await sleep(BETWEEN_LOOPS_MS))) return;
      hand.shown = false; hand.trail = null; hand.over = null;
      show();
      putBack(true);
      if (!(await sleep(500))) return;
    }
  })();

  return () => {
    live = false;
    putBack(true);
  };
}
