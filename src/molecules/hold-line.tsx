/**
 * HOLD THE LINE, ON SCREEN: the shutdown, and the fight for a seal — a line
 * defence, its board drawn with Pixi. The line you hold is on the left; its
 * packets come down the lanes from the right. Hold until the clock runs out.
 *  - THE BOARD: lanes of cells. Click a cell to place what is picked there.
 *    Right-click a cell for a firewall, whatever is picked.
 *  - WHAT IS PICKED: a SENTRY, a FIREWALL or a PURGE — the panel's buttons, or
 *    the keys 1, 2 and 3. The arrows move a cell's mark; Enter places.
 *  - THE CLOCK starts with the first thing placed. P or Escape puts the fight
 *    aside, the game with it, the board covered.
 *  - A lane MARKED, at its far end, is about to have something come down it.
 *  - THE PANEL: the seal's rule; the hits the line can still take; the charge
 *    you have; what can be placed, and for how much.
 * The line broken: for a shutdown the company is sold, shown till you go on;
 * for a seal, only the seal is lost. Always dark. Nothing flashes over the
 * whole screen: what warns is on the lane it warns of.
 * @see game/hold-line, fightOf, AscensionCard, SealAsk
 */
import { IconBolt, IconShieldLock, IconViewfinder } from "@tabler/icons-react";
import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";

import { sfx } from "../audio/sound";
import { FIRE_SALE, fireSaleNow, type FireSale } from "../game/acquisition";
import {
  COLS, COST, FOG_FROM, GRACE_S, SHUTDOWN, cannotPlace, holds, inFog, place, startLine, stepLine,
  type Fight, type Line, type UnitKind,
} from "../game/hold-line";
import { NATURES } from "../game/natures";
import { STAGES } from "../home/breach-art";
import { sealOf } from "../home/seals";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { isPaused, usePauseStore } from "../state/pause.store";
import { Button } from "../ui/console";
import { isCalm } from "../ui/motion";
import { formatCurrency } from "../utils/money-utils";
import { IT_RED } from "./it-eye";
import { SealRow } from "./seal-glyph";
import { uiScale } from "../ui/scale";

/** From the end to what follows, ms. */
const END_MS = 1800;
/** How much slower it comes where nothing is to move fast. */
const CALM_PACE = 0.8;
const AI = "var(--ui-ai-glow)";
const WALL = "#4cc9f0";
const WALL_N = 0x4cc9f0, WHITE = 0xffffff, GOOD = 0x7ee2a8;
/** The board, in pixels: the line's own strip, the gap between lanes, and a cell's least and most. */
const LINE_W = 14, GAP = 6, CELL = { least: 26, most: 68 };

type Phase = "play" | "won" | "lost" | "sold";
type Geo = { c: number; w: number; h: number };
type Cell = { lane: number; col: number };

const TOOLS: { kind: UnitKind; name: string; key: string; does: string; help: string }[] = [
  { kind: "sentry", name: "Sentry", key: "1", does: "Fires down its lane", help: "Fires down its lane at whatever is in front of it." },
  { kind: "wall", name: "Firewall", key: "2", does: "Blocks its lane", help: "Blocks its lane until it is chewed through. Free, and few." },
  { kind: "purge", name: "Purge", key: "3", does: "Clears its lane, once", help: "Clears its whole lane, once." },
];
/** WHAT COMES, as the board draws each, and what sets it apart. @see drawBoard */
const COMES: { name: string; is: string; glyph: ReactNode }[] = [
  { name: "Packet", is: "", glyph: <rect x="5" y="3" width="8" height="8" /> },
  { name: "Runner", is: "fast", glyph: <polygon points="3,7 14,2 14,12" /> },
  { name: "Worm", is: "heavy · marked in white", glyph: <rect x="1" y="3" width="16" height="8" rx="3" stroke="#fff" /> },
];
/** Who holds the pause while the fight is put aside. @see usePauseStore */
const HOLDS = "fight";

/** A colour as CSS has it, as the number Pixi wants. */
function colourOf(css: string, from: Element): number {
  const m = /^var\((--[^)]+)\)$/.exec(css);
  const value = m ? getComputedStyle(from).getPropertyValue(m[1]).trim() : css;
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return 0xff0a2e;
  x.fillStyle = "#ff0a2e"; x.fillStyle = value; x.fillRect(0, 0, 1, 1);
  const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
  return (r << 16) | (g << 8) | b;
}

/** THE BOARD, drawn: the whole of it, afresh, each frame. */
function drawBoard(g: Graphics, s: Line, f: Fight, geo: Geo, its: number, pick: UnitKind, at: Cell | null, calm: boolean, now: number) {
  const { c } = geo, row = c + GAP, share = s.t / f.seconds, fog = holds(f.fog, share);
  const y0 = (lane: number) => lane * row, x0 = (x: number) => LINE_W + x * c;
  const blink = calm ? 0.8 : 0.55 + 0.45 * Math.sin(now / 90);
  g.clear();
  for (let lane = 0; lane < f.lanes; lane++) {
    const y = y0(lane), hot = s.marks.some((m) => m.lane === lane);
    g.rect(LINE_W, y, c * COLS, c).fill({ color: 0x000000, alpha: 0.55 }).stroke({ color: hot ? its : WHITE, width: 1, alpha: hot ? 0.7 : 0.14 });
    for (let col = 1; col < COLS; col++) g.moveTo(x0(col), y + 4).lineTo(x0(col), y + c - 4).stroke({ color: WHITE, width: 1, alpha: 0.06 });
    // (Where the line is nearly reached.)
    g.rect(LINE_W, y, c * 1.5, c).fill({ color: its, alpha: 0.07 });
    // THE LINE.
    g.rect(0, y, LINE_W - 6, c).fill({ color: s.integrity > 1 ? WHITE : its, alpha: 0.95 });
  }
  // WHAT YOU HAVE PLACED.
  for (const u of s.units) {
    const x = x0(u.col), y = y0(u.lane), p = c * 0.16, k = Math.max(0, u.hp / u.of);
    if (u.kind === "wall") {
      g.rect(x + c * 0.3, y + p * 0.6, c * 0.4, c - p * 1.2).fill({ color: WALL_N, alpha: 0.2 + 0.6 * k }).stroke({ color: WALL_N, width: 2 });
    } else {
      g.rect(x + p, y + p, c - p * 2, c - p * 2).fill({ color: 0x0b0b12 }).stroke({ color: WHITE, width: 2 });
      g.rect(x + c * 0.5, y + c * 0.5 - 3, c * 0.42, 6).fill({ color: WHITE });
      g.circle(x + c * 0.42, y + c * 0.5, c * 0.12).fill({ color: u.cool > 0.8 ? GOOD : WHITE });
    }
    if (k < 0.999) g.rect(x + p, y + c - 5, (c - p * 2) * k, 3).fill({ color: k < 0.35 ? its : GOOD });
  }
  // ITS PACKETS.
  for (const foe of s.foes) {
    if (inFog(f, share, foe.x)) continue;
    const cx = x0(foe.x), cy = y0(foe.lane) + c / 2, k = Math.max(0, foe.hp / foe.of);
    // (Chewing, it shakes.)
    const j = foe.blocked && !calm ? Math.sin(now / 40 + foe.id) * 2 : 0;
    if (foe.kind === "runner") {
      const r = c * 0.26;
      g.poly([cx - r + j, cy, cx + r + j, cy - r, cx + r + j, cy + r]).fill({ color: its, alpha: 0.95 });
    } else if (foe.kind === "worm") {
      const w = c * 0.95, h = c * 0.56;
      g.roundRect(cx - w * 0.25 + j, cy - h / 2, w, h, 6).fill({ color: its, alpha: 0.9 }).stroke({ color: WHITE, width: 2, alpha: 0.7 });
      for (let n = 1; n < 4; n++) g.moveTo(cx - w * 0.25 + j + (w * n) / 4, cy - h / 2 + 3).lineTo(cx - w * 0.25 + j + (w * n) / 4, cy + h / 2 - 3).stroke({ color: 0x000000, width: 2, alpha: 0.5 });
    } else {
      const r = c * 0.2;
      g.rect(cx - r + j, cy - r, r * 2, r * 2).fill({ color: its, alpha: 0.9 });
    }
    if (k < 0.999) g.rect(cx - c * 0.25, cy - c * 0.42, c * 0.5 * k, 3).fill({ color: WHITE, alpha: 0.9 });
  }
  for (const b of s.bolts) {
    if (inFog(f, share, b.x)) continue;
    const y = y0(b.lane) + c / 2;
    g.moveTo(x0(b.x) - c * 0.25, y).lineTo(x0(b.x), y).stroke({ color: WHITE, width: 3 });
  }
  // IN THE DARK: the far half of every lane is not shown. @see Fight.fog
  if (fog) {
    const fx = x0(COLS * FOG_FROM), fw = x0(COLS) - fx;
    for (let lane = 0; lane < f.lanes; lane++) {
      const y = y0(lane);
      g.rect(fx, y, fw, c).fill({ color: 0x04040a, alpha: 0.96 });
      for (let d = 0; d < fw - c * 0.5; d += 18) g.moveTo(fx + d, y + c).lineTo(fx + d + c * 0.5, y + c * 0.5).stroke({ color: WHITE, width: 1, alpha: 0.06 });
    }
  }
  // A LANE MARKED: something comes down it in a moment. Said at its far end, over any dark.
  for (const m of s.marks) {
    const y = y0(m.lane) + c / 2, r = c * 0.16, big = m.kind === "worm" ? 1.5 : 1;
    for (let n = 0; n < 3; n++) {
      const x = x0(COLS) - 10 - n * r * 1.5;
      g.poly([x - r * big, y, x, y - r * big, x, y + r * big]).fill({ color: m.kind === "worm" ? WHITE : its, alpha: blink * (1 - n * 0.25) });
    }
  }
  // A LANE PURGED: swept, and fading. (The lane only.)
  for (const p of s.purged) {
    const k = Math.min(1, (s.t - p.at) / 0.6);
    g.rect(LINE_W + c * COLS * k * (calm ? 0 : 1), y0(p.lane), c * COLS * (calm ? 1 : 1 - k), c).fill({ color: WALL_N, alpha: (calm ? 0.2 : 0.32) * (1 - k) });
  }
  // THE CELL POINTED AT: what would be placed there, and whether it can be.
  if (at && !s.over) {
    const no = cannotPlace(s, f, pick, at.lane, at.col), colour = no ? its : pick === "sentry" ? WHITE : WALL_N;
    if (pick === "purge") g.rect(LINE_W, y0(at.lane), c * COLS, c).fill({ color: colour, alpha: 0.1 }).stroke({ color: colour, width: 2, alpha: 0.9 });
    else g.rect(x0(at.col) + 2, y0(at.lane) + 2, c - 4, c - 4).fill({ color: colour, alpha: 0.14 }).stroke({ color: colour, width: 2, alpha: 0.9 });
  }
}

export function HoldLine({ onDone, fight = null, reseal = false, forfeit = false }: {
  onDone: (ok: boolean) => void;
  /** A shutdown left in the middle once too often: lost, and what it sold shown at once. @see fightLeft */
  forfeit?: boolean;
  /** A SEAL FOUGHT FOR, not a shutdown: its rule on the lanes, and lost, the seal is broken — the company is not sold. @see fightOf */
  fight?: Fight | null;
  /** THE LAST, FOUGHT FOR THE OTHER WAY: all ten are open, and held, it is shut again. @see resealOpen */
  reseal?: boolean;
}) {
  const calm = isCalm();
  const F = useMemo<Fight>(() => { const f = fight ?? SHUTDOWN; return calm ? { ...f, pace: f.pace * CALM_PACE } : f; }, [fight, calm]);
  const seal = fight?.seal ? sealOf(fight.seal) : null;
  // (A seal is fought with what is behind it; a shutdown with the company's own AI.)
  const ITS = seal ? IT_RED : AI;
  // LEFT ONCE ALREADY, the page loaded again in the middle of it: the next time it is lost. @see fightLeft
  const again = useAscensionUiStore((s) => s.again);
  const [first] = useState<Line>(() => startLine(F));
  const game = useRef<Line>(first);
  const [, redraw] = useState(0);
  const [phase, setPhase] = useState<Phase>(forfeit ? "sold" : "play");
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [pick, setPick] = useState<UnitKind>("sentry");
  const pickRef = useRef(pick);
  pickRef.current = pick;
  // THE CELL POINTED AT, by the pointer or the arrows.
  const at = useRef<Cell | null>(null);
  // WHAT IT SOLD, read the moment it was lost, before anything is reset. @see fireSaleNow
  const [sale, setSale] = useState<FireSale | null>(() => (forfeit ? fireSaleNow() : null));
  const done = useRef(onDone);
  done.current = onDone;
  const host = useRef<HTMLDivElement>(null);
  const geo = useRef<Geo>({ c: CELL.most, w: 0, h: 0 });

  // THE CLOCK WAITS for the first thing placed: the board can be read for as long as it takes, and the grace is after it.
  const begun = useRef(false);
  // PUT ASIDE: the whole game paused, and the board covered, so a pause is no time to plan in. @see usePauseStore
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!paused) return;
    usePauseStore.getState().hold(HOLDS);
    return () => usePauseStore.getState().release(HOLDS);
  }, [paused]);

  const put = useCallback((kind: UnitKind, lane: number, col: number): boolean => {
    // (Paused for a tip, nothing is placed: its clock stands still, and so does yours.)
    if (phaseRef.current !== "play" || isPaused()) return false;
    const ok = place(game.current, F, kind, lane, col);
    if (ok) begun.current = true;
    sfx(ok ? (kind === "purge" ? "surge" : "confirm") : "deny");
    redraw((n) => n + 1);
    return ok;
  }, [F]);
  // IN DEV, the game to look at, and to play, from the console.
  if (import.meta.env.DEV) (window as unknown as { __holdline?: unknown }).__holdline = { game, fight: F, put, step: (dt: number) => stepLine(game.current, F, dt) };

  // THE BOARD AND ITS CLOCK: Pixi set up; then each frame the game stepped, and the whole of it drawn.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const app = new Application(), g = new Graphics(), its = colourOf(ITS, el);
    let dead = false, ready = false, raf = 0, last = performance.now(), shown = "";
    const size = () => {
      const room = Math.max(200, window.innerHeight * 0.62) - GAP * (F.lanes - 1);
      const c = Math.max(CELL.least, Math.min(CELL.most * uiScale(), Math.floor((el.clientWidth - LINE_W) / COLS), Math.floor(room / F.lanes)));
      geo.current = { c, w: LINE_W + c * COLS, h: F.lanes * c + (F.lanes - 1) * GAP };
      el.style.height = `${geo.current.h}px`;
      if (ready) app.renderer.resize(geo.current.w, geo.current.h);
    };
    size();
    void app.init({ width: geo.current.w, height: geo.current.h, backgroundAlpha: 0, antialias: true, autoStart: false, autoDensity: true, resolution: Math.min(2, window.devicePixelRatio || 1) }).then(() => {
      if (dead) { app.destroy(true, { children: true }); return; }
      ready = true;
      app.canvas.style.display = "block";
      el.appendChild(app.canvas);
      app.stage.addChild(g);
      size();
    });
    const watch = new ResizeObserver(size);
    watch.observe(el);
    window.addEventListener("resize", size);
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = performance.now(), s = game.current;
      // (Paused for a tip: its clock stands still too.) @see usePauseStore
      // (Its end is told once: the phase is a render behind the game.)
      if (phaseRef.current === "play" && begun.current && !isPaused() && !s.over) {
        const hits = s.hits;
        stepLine(s, F, Math.min(0.1, (now - last) / 1000));
        if (s.hits > hits) sfx("crumble");
        if (s.over === "held") { setPhase("won"); sfx("surge"); }
        else if (s.over === "through") { if (!seal) setSale(fireSaleNow()); setPhase("lost"); sfx("glitch"); }
      }
      last = now;
      // (The panel is drawn again only when a figure on it has changed.)
      const sig = `${Math.ceil(F.seconds - s.t)}|${Math.floor(s.charge)}|${s.integrity}|${s.firewalls}|${s.stopped}`;
      if (sig !== shown) { shown = sig; redraw((n) => n + 1); }
      if (!ready) return;
      drawBoard(g, s, F, geo.current, its, pickRef.current, at.current, calm, now);
      app.render();
    };
    frame();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      watch.disconnect();
      window.removeEventListener("resize", size);
      if (ready) app.destroy(true, { children: true });
    };
  }, [F, ITS, seal, calm]);

  // THE END: held — or it has sold the company, shown till you go on. (A seal lost is only lost.)
  useEffect(() => {
    if (phase === "won") { const id = window.setTimeout(() => done.current(true), END_MS); return () => window.clearTimeout(id); }
    if (phase === "lost") { const id = window.setTimeout(() => (seal ? done.current(false) : setPhase("sold")), END_MS); return () => window.clearTimeout(id); }
  }, [phase, seal]);

  /** The cell under the pointer; none, off the lanes. */
  const cellOf = (e: { clientX: number; clientY: number }): Cell | null => {
    const el = host.current?.querySelector("canvas");
    if (!el) return null;
    const r = el.getBoundingClientRect(), { c } = geo.current;
    const col = Math.floor((e.clientX - r.left - LINE_W) / c), lane = Math.floor((e.clientY - r.top) / (c + GAP));
    return col >= 0 && col < COLS && lane >= 0 && lane < F.lanes ? { lane, col } : null;
  };

  // THE KEYS: 1, 2, 3 pick; the arrows move the cell pointed at; Enter or Space places; P or Escape puts it aside, and takes it up.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const aside = (e.key === "Escape" || e.key.toLowerCase() === "p") && !e.ctrlKey && !e.metaKey && !e.altKey;
      // (Not while something else holds the pause — a tip over it, whose Escape is its own.)
      if (aside && phaseRef.current === "play" && !usePauseStore.getState().holds.some((h) => h !== HOLDS)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (!e.repeat) setPaused((on) => !on);
        return;
      }
      // THE KEYS ARE THE FIGHT'S, while it is up: none reaches the map or the build bar under it. (Tab, the function
      // keys and the browser's own chords go on; Escape is the dialog's.)
      if (e.key === "Tab" || e.key === "Escape" || /^F\d+$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopImmediatePropagation();
      // (A button of the panel, or of the sale's screen, is pressed by its own keys.)
      const onButton = e.target instanceof HTMLElement && !!e.target.closest("button") && (e.key === "Enter" || e.key === " ");
      if (phaseRef.current !== "play" || onButton) return;
      const tool = TOOLS.find((t) => e.code === `Digit${t.key}` || e.code === `Numpad${t.key}`);
      const move: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (tool) setPick(tool.kind);
      else if (move[e.key]) {
        const from = at.current ?? { lane: 0, col: 0 };
        at.current = { lane: Math.min(F.lanes - 1, Math.max(0, from.lane + move[e.key][0])), col: Math.min(COLS - 1, Math.max(0, from.col + move[e.key][1])) };
      } else if ((e.key === "Enter" || e.key === " ") && at.current && !e.repeat) put(pickRef.current, at.current.lane, at.current.col);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [F, put]);

  // THE DIALOG TAKES THE KEYBOARD when it comes up, and keeps Tab inside it.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  const hold = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); return; }
    if (e.key !== "Tab" || !box.current) return;
    // (The sale's screen up, only what is on it: the panel under it is covered.)
    const stops = [...(box.current.querySelector("[data-hint='fire-sale']") ?? box.current).querySelectorAll<HTMLElement>("button:not([disabled])")];
    if (!stops.length) { e.preventDefault(); return; }
    const first = stops[0], last = stops[stops.length - 1], on = document.activeElement;
    if (e.shiftKey ? on === first || on === box.current : on === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  };

  const s = game.current;
  const left = Math.max(0, F.seconds - s.t);
  const urgent = left < 10;
  const heading = reseal ? "Seal it again" : seal ? "Hold the seal" : "Shut it down";
  const wonSays = reseal ? "Sealed again" : seal ? "Held" : "Shut down";
  const lostSays = "It got through";
  const ended = phase === "won" || phase === "lost";
  const billed = F.budget != null;
  const icons: Record<UnitKind, ReactNode> = { sentry: <IconViewfinder size="1.125rem" />, wall: <IconShieldLock size="1.125rem" style={{ color: WALL }} />, purge: <IconBolt size="1.125rem" style={{ color: WALL }} /> };

  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={heading} data-film="shutdown" data-hint={seal ? "seal-fight" : "shutdown"} data-fight={seal?.n}
      className="dark fixed inset-0 z-[70] select-none overflow-hidden text-fg outline-none"
      onContextMenu={(e) => e.preventDefault()} onKeyDown={hold}>
      <div aria-hidden className="absolute inset-0" style={{ background: "#05010c" }} />
      <div aria-hidden className="absolute inset-0 opacity-50"
        style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.4) 0px, rgba(0,0,0,0.4) 1px, transparent 1px, transparent 3px)" }} />

      {/* (Centred by its margins, which never go under nought: taller than the screen, it is scrolled from its top.) */}
      <div className="absolute inset-0 flex flex-col overflow-y-auto">
      <div className="my-auto flex w-full flex-col items-center gap-4 px-4 py-4 max-md:gap-2 max-md:py-2">
        {/* THE CLOCK: what is left to hold for. */}
        <div className="flex w-full max-w-5xl items-end justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-[0.625rem] uppercase tracking-[0.3em]" style={{ color: ITS }}>{seal ? `Seal ${String(seal.n).padStart(2, "0")} · ${seal.name}` : "Shutdown"}</span>
            <h1 data-text={heading} className="asc-chroma font-display text-2xl uppercase tracking-[0.1em] md:text-4xl" style={{ color: `color-mix(in oklab, ${ITS} 55%, #fff)` }}>{heading}</h1>
            {/* WHAT LEAVING COSTS, before it is left. @see fightLeft */}
            <span data-fight-left className={twMerge("text-[0.6875rem]", again ? "text-bad" : "text-fg-muted")}>{again ? "Restarts left 0 · leave the page: lost" : "Restarts left 1 · leave the page: starts over"}</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-[0.625rem] uppercase tracking-[0.3em] text-fg-muted">{!begun.current ? "Place one to begin" : s.t < GRACE_S ? "Set your lanes" : "Hold for"}</span>
            <span className="flex items-center gap-3">
              <button type="button" data-fight-pause aria-pressed={paused} disabled={phase !== "play"} title={paused ? "Take it up again" : "Pause the fight, and the game"}
                onClick={(e) => { setPaused((on) => !on); if (e.detail > 0) box.current?.focus({ preventScroll: true }); }}
                className="flex cursor-pointer items-center gap-2 border border-white/20 px-2 py-1.5 text-xs text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40">
                <kbd className="w-5 border border-white/30 text-center text-[0.6875rem] text-fg-muted max-md:hidden">P</kbd>
                {paused ? "Resume" : "Pause"}
              </button>
              <span className="font-display text-4xl tabular-nums md:text-5xl" style={{ color: urgent ? "#7ee2a8" : "#fff" }}>
                {Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, "0")}
              </span>
            </span>
          </div>
        </div>
        <div className="h-1 w-full max-w-5xl bg-white/10">
          <div className="h-full" style={{ width: `${(left / F.seconds) * 100}%`, background: urgent ? "#7ee2a8" : "#fff" }} />
        </div>

        <div className="flex w-full max-w-5xl flex-col items-stretch gap-2 md:flex-row md:items-start md:gap-5">
          {/* THE BOARD: the line on the left, it on the right. */}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex justify-between text-[0.625rem] uppercase tracking-[0.3em]">
              <span className="text-white">The line</span>
              <span style={{ color: ITS }}>{seal ? "It" : "The AI"} »</span>
            </div>
            <div className="relative">
              <div ref={host} data-board data-lanes={F.lanes} role="application" aria-label="The lanes. Click a cell to place what is picked."
                className={twMerge("flex w-full justify-start", phase === "play" ? "cursor-crosshair" : "cursor-default")}
                onPointerMove={(e) => { at.current = cellOf(e); }} onPointerLeave={() => { at.current = null; }}
                onClick={(e) => { const c = cellOf(e); if (c) put(pick, c.lane, c.col); }}
                onContextMenu={(e) => { e.preventDefault(); const c = cellOf(e); if (c) put("wall", c.lane, c.col); }} />
              {/* PUT ASIDE: nothing of the board is seen till it is taken up. */}
              {paused && phase === "play" && (
                <button type="button" onClick={() => { setPaused(false); box.current?.focus({ preventScroll: true }); }}
                  className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-2 border border-white/15 bg-[#05010c] text-white">
                  <span className="font-display text-3xl uppercase tracking-[0.12em]">Paused</span>
                  <span className="text-xs uppercase tracking-[0.2em] text-fg-muted">Click to go on</span>
                </button>
              )}
            </div>
            {/* WHAT COMES, by its shape; and the keys that place. */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-fg-muted">
              {COMES.map((x) => (
                <span key={x.name} className="flex items-center gap-1.5">
                  <svg aria-hidden width="1.125rem" height="0.875rem" viewBox="0 0 18 14" fill={ITS}>{x.glyph}</svg>
                  <span><b className="font-normal text-white">{x.name}</b>{x.is && ` · ${x.is}`}</span>
                </span>
              ))}
              <span className="ml-auto flex items-center gap-1.5 max-md:hidden">
                <kbd className="border border-white/30 px-1">← ↑ ↓ →</kbd> cell <kbd className="ml-2 border border-white/30 px-1">Enter</kbd> place
              </span>
            </div>
          </div>

          {/* WHAT YOU HAVE. */}
          {/* (On a phone, the tools in a row right under the board, their charge over them; the rest under those.) */}
          <div className="flex w-full flex-col gap-2 border border-white/15 bg-black/50 p-2 md:max-w-xs md:gap-4 md:p-4">
            {seal && (
              <section data-fight-rule className="flex flex-col gap-1 border-l-2 pl-2" style={{ borderColor: ITS }}>
                <h2 className="text-[0.625rem] uppercase tracking-[0.3em]" style={{ color: ITS }}>This seal</h2>
                <span className="text-sm leading-snug text-white">{F.rule}</span>
                <SealRow broken={reseal ? STAGES : seal.n - 1} size={9} gap={2} className="mt-1" />
              </section>
            )}
            <Pips label="The line" of={F.integrity} left={s.integrity} colour="#fff" title="Hits the line can still take. A packet that reaches the line is a hit." />
            <section className="flex items-baseline justify-between max-md:-order-2" title={billed ? "Charge pays for sentries and purges. It is all here; no more comes." : "Charge pays for sentries and purges. It comes in steadily."}>
              <h2 className="text-[0.625rem] uppercase tracking-[0.3em] text-fg-muted">Charge{billed && " · billed"}</h2>
              <b data-charge className="font-display text-2xl tabular-nums text-white">{Math.floor(s.charge)}</b>
            </section>
            <div className="grid grid-cols-3 gap-1.5 max-md:-order-1 md:grid-cols-1" data-hint={seal ? undefined : "shutdown-tools"} role="radiogroup" aria-label="What a click places">
              {TOOLS.map((t) => {
                const picked = pick === t.kind, none = t.kind === "wall" ? s.firewalls <= 0 : s.charge < COST[t.kind];
                return (
                  <button key={t.kind} type="button" role="radio" aria-checked={picked} data-tool={t.kind} title={t.help}
                    // (Picked with the pointer, the keys go back to the board: Enter and Space place, and do not press this again.)
                    onClick={(e) => { setPick(t.kind); if (e.detail > 0) box.current?.focus({ preventScroll: true }); }}
                    className={twMerge("flex cursor-pointer items-center gap-x-2 border px-2 py-1.5 text-left hover:bg-white/10 max-md:flex-wrap max-md:justify-center", picked ? "border-white bg-white/10" : "border-white/20", none && "opacity-45")}>
                    <kbd className="w-5 border border-white/30 text-center text-[0.6875rem] text-fg-muted max-md:hidden">{t.key}</kbd>
                    {icons[t.kind]}
                    <span className="flex min-w-0 flex-col text-sm text-white max-md:order-1 max-md:w-full max-md:text-center md:flex-1">
                      <span className="flex items-center gap-2 max-md:justify-center">{t.name}{t.kind === "wall" && <kbd title="A right-click places one, whatever is picked" className="border border-white/30 px-1 text-[0.625rem] text-fg-muted max-md:hidden">RMB</kbd>}</span>
                      <span className="text-[0.625rem] leading-tight text-fg-muted">{t.does}</span>
                    </span>
                    <b className="font-display text-sm tabular-nums" style={{ color: t.kind === "wall" ? WALL : "#fff" }}>{t.kind === "wall" ? `×${s.firewalls}` : COST[t.kind]}</b>
                  </button>
                );
              })}
            </div>
            <section className="flex items-baseline justify-between">
              <h2 className="text-[0.625rem] uppercase tracking-[0.3em] text-fg-muted">Stopped</h2>
              <b data-stopped className="font-display text-lg tabular-nums text-white">{s.stopped}</b>
            </section>
          </div>
        </div>
      </div>
      </div>

      {/* THE END: held, or not. */}
      {ended && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3"
          style={{ background: phase === "lost" ? `color-mix(in oklab, ${ITS} 30%, #000)` : "#000" }}>
          <h2 data-text={phase === "lost" ? lostSays : wonSays}
            className="asc-chroma asc-tear font-display text-5xl uppercase tracking-[0.12em] md:text-7xl"
            style={{ color: phase === "lost" ? "#fff" : `color-mix(in oklab, ${ITS} 40%, #fff)` }}>
            {phase === "lost" ? lostSays : wonSays}
          </h2>
        </div>
      )}
      {phase === "sold" && sale && <FireSaleScreen sale={sale} left={forfeit} onContinue={() => done.current(false)} />}
    </div>,
    document.body,
  );
}

/** So many of a thing, and how many are left: a pip each. */
function Pips({ label, of, left, colour, title }: { label: string; of: number; left: number; colour: string; title: string }) {
  return (
    <section className="flex items-center justify-between gap-3" title={title}>
      <h2 className="text-[0.625rem] uppercase tracking-[0.3em] text-fg-muted">{label}</h2>
      <span className="flex gap-1" role="img" aria-label={`${left} of ${of}`}>
        {Array.from({ length: Math.max(of, left) }, (_, k) => <span key={k} className="h-3 w-5" style={{ background: k < left ? colour : "rgba(255,255,255,0.12)" }} />)}
      </span>
    </section>
  );
}

/** IT HAS SOLD THE COMPANY: what went, what it fetched, and what comes next — till you go on. */
function FireSaleScreen({ sale, left, onContinue }: { sale: FireSale; /** Lost by leaving it twice, not on the lanes. */ left: boolean; onContinue: () => void }) {
  const rows: { label: string; value: string; bad?: boolean }[] = [
    { label: "Valuation built", value: formatCurrency(sale.valuation) },
    { label: "Cash lost", value: formatCurrency(sale.money.floor()), bad: true },
    { label: "Agents lost", value: String(sale.agents), bad: true },
    { label: "A sale would have paid", value: `${formatCurrency(sale.worth, { showDollarSign: false })} Equity` },
    { label: `Fire sale, ${Math.round(FIRE_SALE * 100)}%`, value: `+${formatCurrency(sale.equity, { showDollarSign: false })} Equity` },
    { label: "Equity lost", value: formatCurrency(sale.worth.sub(sale.equity), { showDollarSign: false }), bad: true },
  ];
  // THE KEYBOARD IS ITS BUTTON'S when it comes up: Enter goes on.
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => { go.current?.focus({ preventScroll: true }); }, []);
  return (
    <div role="alertdialog" aria-label="It has sold the company" data-hint="fire-sale" className="asc-rise absolute inset-0 flex overflow-y-auto bg-black/95 p-4">
      <div className="m-auto flex w-full max-w-xl flex-col gap-5 border border-white/15 p-6" style={{ background: "color-mix(in oklab, var(--ui-ai-glow) 8%, #05010c)" }}>
        <div className="flex flex-col gap-1">
          <span className="text-[0.625rem] uppercase tracking-[0.3em]" style={{ color: AI }}>Shutdown failed{left && " · left twice"}{sale.founder && ` · ${sale.founder}`}</span>
          <h2 data-text="It has sold the company" className="asc-chroma font-display text-3xl uppercase tracking-[0.08em] text-white md:text-4xl">It has sold the company</h2>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
          {rows.map((r) => (
            <div key={r.label} className="flex flex-col">
              <dt className="text-[0.625rem] uppercase tracking-widest text-fg-muted">{r.label}</dt>
              <dd className={twMerge("font-display text-xl tabular-nums", r.bad ? "text-bad" : "text-white")}>{r.value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-1 border-t border-white/10 pt-4">
          <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Next company</span>
          <b className="font-display text-lg" style={{ color: AI }}>{NATURES.rogue.name}</b>
          <span className="text-sm text-bad">{NATURES.rogue.costs(3)}</span>
        </div>
        <Button ref={go} variant="primary" className="w-full py-3 font-display uppercase tracking-[0.2em]" onClick={onContinue}>Continue</Button>
      </div>
    </div>
  );
}
