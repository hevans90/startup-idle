/**
 * World v2 — pan/zoom viewport. Deliberately thin: the shared
 * `applyViewportControls` gives it the same feel as the v1 map and the skill
 * tree, and clamping is left to the caller since bounds are grid-derived.
 */
import { extend, useApplication } from "@pixi/react";
import { Viewport } from "pixi-viewport";
import { Text, type Ticker } from "pixi.js";
import { useCallback, useEffect, useRef } from "react";

import { applyViewportControls } from "../utils/viewport-controls";
import { useWorldStore } from "../state/world.store";
import { setFilming } from "./play/camera-keep";
import { boundsCentre, fitScale, worldBounds } from "./render/camera";

extend({ Viewport, Text });

/** How fast the arrow keys pan, in screen pixels a second, at any zoom. */
const KEY_PAN = 900;

/** Which way each arrow pans the camera, on screen. */
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

/** What a press of a zoom key multiplies the zoom by, with the shift that types it or without. */
const ZOOMS: Record<string, number> = { "+": 1.35, "=": 1.35, "-": 1 / 1.35, "_": 1 / 1.35 };

/** Per second, how quickly the arrow pan takes up the speed asked of it, and lets it go. */
const KEY_EASE = 10;

/** The roles that move within themselves by the arrow keys. */
const ARROW_ROLES = new Set(["listbox", "menu", "menubar", "tablist", "radiogroup", "slider", "spinbutton", "tree", "grid", "combobox"]);

/** As much of an element as {@link arrowIsElsewhere} reads. */
type KeyTarget = { tagName: string; isContentEditable?: boolean; parentElement: KeyTarget | null; getAttribute(name: string): string | null };

/** Whether an element has further to scroll the way an arrow goes: up and down, or (`across`) left and right. */
const scrollsBy = (el: KeyTarget, across: boolean) => {
  const e = el as unknown as HTMLElement, s = getComputedStyle(e);
  return across
    ? /auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth
    : /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight;
};

/**
 * WHETHER AN ARROW KEY IS SOMETHING ELSE'S, pressed where it was (`t`, the key's target): a field being typed in, a
 * list, menu, tabs or slider that moves by it, or a panel that scrolls that way — the key's own or any it is in.
 * Not the map's canvas, nor the page with nothing in focus: there it pans.
 */
export function arrowIsElsewhere(t: KeyTarget | null, key: string, scrolls: (el: KeyTarget, across: boolean) => boolean = scrollsBy): boolean {
  const across = key === "ArrowLeft" || key === "ArrowRight";
  // (The window or the document, as a target, is no element: it has no tag.)
  for (let el = t; el?.tagName && el.tagName !== "BODY" && el.tagName !== "HTML"; el = el.parentElement) {
    if (el.tagName === "CANVAS") return false;
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable) return true;
    if (ARROW_ROLES.has(el.getAttribute("role") ?? "") || scrolls(el, across)) return true;
  }
  return false;
}

/**
 * THE ARROW KEYS PAN THE MAP, for as long as they are held: easing up to a steady speed
 * on screen whatever the zoom, so the map moves the same distance under the
 * eye zoomed in or out, and on the ticker rather than on key repeat, which
 * starts after a pause and stutters; and easing to a stop when let go. Not while typing in a field, and not
 * with a modifier held, which leaves the browser's own shortcuts alone; nor while the map is out of sight, a
 * dialog is up, or the key is pressed in something that moves or scrolls by it. @see arrowIsElsewhere
 */
function useArrowPan(vp: React.RefObject<Viewport | null>, ticker: Ticker | undefined) {
  useEffect(() => {
    if (!ticker) return;
    const held = new Set<string>();
    const down = (ev: KeyboardEvent) => {
      const zoom = ZOOMS[ev.key];
      if ((!(ev.key in ARROWS) && !zoom && ev.key !== "Home") || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (useWorldStore.getState().mapHidden || document.querySelector('[aria-modal="true"]')) return;
      if (arrowIsElsewhere(ev.target as HTMLElement | null, ev.key)) return;
      // + AND − ZOOM on the middle of the screen, and HOME frames the whole town: the game's, not the editor's.
      if (zoom || ev.key === "Home") {
        const { playing, grid, scale } = useWorldStore.getState(), v = vp.current;
        if (!playing || !v || v.destroyed) return;
        ev.preventDefault();
        const all = worldBounds(grid, scale), c = zoom ? v.center : boundsCentre(all);
        setFilming(false);
        v.plugins.remove("animate");
        v.animate({ position: { x: c.x, y: c.y }, scale: zoom ? Math.max(minScaleFor(grid), Math.min(8, v.scale.x * zoom)) : fitScale(all, v.screenWidth, v.screenHeight),
          time: zoom ? 120 : 450, ease: "easeOutQuad", removeOnInterrupt: true });
        return;
      }
      ev.preventDefault();
      held.add(ev.key);
    };
    const up = (ev: KeyboardEvent) => held.delete(ev.key);
    // A key let go while the window was not looking would pan for ever.
    const blur = () => held.clear();
    // The pan's speed now, screen pixels a second, eased toward what the keys ask.
    let vx = 0, vy = 0;
    const step = (t: Ticker) => {
      const v = vp.current;
      // Nor while the map is out of sight behind another tab.
      if (!v || v.destroyed || useWorldStore.getState().mapHidden) { vx = vy = 0; return; }
      let dx = 0, dy = 0;
      for (const k of held) { dx += ARROWS[k][0]; dy += ARROWS[k][1]; }
      const len = Math.hypot(dx, dy) || 1;
      const dt = Math.min(t.deltaMS, 100) / 1000;
      const k = 1 - Math.exp(-KEY_EASE * dt);
      vx += ((dx / len) * KEY_PAN - vx) * k;
      vy += ((dy / len) * KEY_PAN - vy) * k;
      if (Math.abs(vx) < 1 && Math.abs(vy) < 1) { vx = vy = 0; return; }
      const c = v.center;
      v.moveCenter(c.x + (vx * dt) / v.scale.x, c.y + (vy * dt) / v.scale.y);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    ticker.add(step);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      // The app can be torn down first — a company sold — and a destroyed ticker throws on remove.
      if ((ticker as unknown as { _head: unknown })._head) ticker.remove(step);
    };
  }, [vp, ticker]);
}

/**
 * How far out the view may go: 0.015, which frames a map of two hundred tiles in a small canvas — and further for
 * a bigger map, by as much as it is bigger. Clamped higher, the first fit is silently refused and the camera is
 * left where it was.
 */
export const minScaleFor = (g: { w: number; h: number }) => Math.min(0.015, (0.015 * 400) / Math.max(1, g.w + g.h));

export function WorldViewport({
  children,
  screenSize,
}: {
  children: React.ReactNode;
  screenSize: { width: number; height: number };
}) {
  const ref = useRef<Viewport>(null);
  /** The viewport this put on the store, kept: the ref is detached before an unmount's cleanup runs. */
  const registered = useRef<Viewport | null>(null);
  const setViewport = useWorldStore((s) => s.setViewport);
  const pixiApp = useApplication();
  const events = pixiApp?.app.renderer?.events;
  const ticker = pixiApp?.app.ticker;
  useArrowPan(ref, ticker);
  // (And as far out as the map there is now needs: a bigger one made or loaded. @see minScaleFor)
  const across = useWorldStore((st) => st.grid.w + st.grid.h);
  useEffect(() => { registered.current?.clampZoom({ minScale: minScaleFor(useWorldStore.getState().grid), maxScale: 8 }); }, [across]);

  const init = useCallback(() => {
    const vp = ref.current;
    if (!vp) return false;
    // minScale has to be low enough to frame the largest map: a 96² world is
    // ~12,700px wide, so fitting it in a ~600px canvas needs ~0.05. Clamping
    // higher silently blocks the initial fit and leaves the camera stranded.
    applyViewportControls(vp, { minScale: minScaleFor(useWorldStore.getState().grid), maxScale: 8 });
    setViewport(vp);
    registered.current = vp;
    console.info("WORLD VIEWPORT: bootstrapped");
    return true;
  }, [setViewport]);

  // The <viewport> element only renders once the app's ticker and events
  // exist, so this effect must re-run when they arrive — otherwise it fires
  // against a null ref and never tries again. A short retry covers the case
  // where @pixi/react attaches the ref a frame later.
  useEffect(() => {
    if (!events || !ticker) return;
    if (init()) return;
    let tries = 0;
    const id = window.setInterval(() => {
      if (init() || ++tries > 20) window.clearInterval(id);
    }, 50);
    return () => window.clearInterval(id);
  }, [init, events, ticker]);

  /**
   * AND OFF THE STORE WHEN IT GOES. The store outlives the canvas: the game
   * unmounts the map when a company is sold and mounts it again for the next,
   * and the next scene, finding the destroyed viewport still there, set the
   * scale of something with no scale left and drew nothing at all.
   */
  useEffect(() => () => {
    if (registered.current && useWorldStore.getState().viewport === registered.current) {
      useWorldStore.setState({ viewport: null });
    }
  }, []);

  if (!ticker || !events) return null;

  return (
    // @ts-expect-error pixi-viewport JSX intrinsic, declared in pixi.d.ts
    <viewport
      label="world-viewport"
      screenWidth={screenSize.width}
      screenHeight={screenSize.height}
      events={events}
      ticker={ticker}
      ref={ref}
    >
      {children}
      {/* @ts-expect-error closing the intrinsic */}
    </viewport>
  );
}
