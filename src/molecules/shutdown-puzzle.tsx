/**
 * THE SHUTDOWN, PLAYED: one board, and several things to do on it at once
 * before the clock runs out — cut its three breakers, then reach its core,
 * while its signal works its way to the uplink and you wall it off.
 *  - THE BOARD: your kill switch on the left edge; its breakers (power,
 *    network, backup) and its uplink on the others; its core in the middle.
 *    A click turns a tile, a right-click turns it back. Your signal white —
 *    what it reaches you hold; its signal in its colour, the route it means to
 *    take faint under it; the tile it is about to turn blinking.
 *  - FIREWALLS: F, or the button, then a tile: locked against it — it cannot
 *    turn it, and its signal cannot pass through it; said so in the panel.
 *    Lock the tile it is about to turn and that turn is stopped.
 *  - THE PANEL: each objective, done or not; how many turns it is from the
 *    uplink; the firewalls left.
 *  - Each breaker cut, it surges: loose tiles shown, then scrambled; and the
 *    screen tears the more — the nearer the clock's end, the more cut, the
 *    nearer it is to getting out.
 * Out of time, or it gets out: the company sold, shown till you go on.
 * Always dark. No CSS filter or blur over the map.
 * @see game/shutdown-puzzle, AscensionCard, failShutdown
 */
import {
  IconBolt, IconBroadcast, IconCheck, IconCpu, IconDatabase, IconLock, IconNetwork, IconPower, IconShieldLock,
  type Icon,
} from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";

import { sfx } from "../audio/sound";
import { FIRE_SALE, fireSaleNow, type FireSale } from "../game/acquisition";
import { NATURES } from "../game/natures";
import {
  BREAKERS, BREAKER_NAMES, E, FIREWALLS, GRACE_S, N, S, SECONDS, W, WARN_S, aiTurn, atCore, endsOf, held, itsRoute,
  itsSignal, lock, makeBoard, port, reaches, surgeAt, turn, turnEvery, turnable, type Board, type Route, type BreakerId, type PortId,
} from "../game/shutdown-puzzle";
import { Button } from "../ui/console";
import { isCalm } from "../ui/motion";
import { isPaused } from "../state/pause.store";
import { formatCurrency } from "../utils/money-utils";
import { hash } from "./code-hex";
import { READS_EVERY, REVIEW_EVERY, REVIEW_S, fightEvery, holds, shown, type Fight } from "../game/seal-fight";
import { sealOf } from "../home/seals";

/** Tears on the screen at once, at most. */
const TEARS = 16;
/** From the end to what follows, ms. */
const END_MS = 1800;
/** How long a surge shows its tiles before scrambling them, s. */
const SURGE_WARN_S = 1.1;
/** The ring round the board, where its ports are. */
const RING = "1.9rem";

const PORT_ICON: Record<PortId, Icon> = { power: IconBolt, network: IconNetwork, backup: IconDatabase, uplink: IconBroadcast };
const AI = "var(--ui-ai-glow)";

type Phase = "play" | "won" | "lost" | "sold";
type Game = {
  board: Board;
  cut: Set<BreakerId>;
  /** The tile it means to turn, and when; the tiles a surge will scramble, and when. */
  warn: { i: number; k: number; at: number; review?: boolean } | null;
  surge: { tiles: number[]; at: number } | null;
  next: number;
  firewalls: number;
  locking: boolean;
  /** Seconds of play. */
  t: number;
  /** IN A FIGHT FOR A SEAL: the turns you have made, and where; its turns; and when each firewall was placed. @see Fight */
  moves: number; history: number[]; itsTurns: number; walls: Map<number, number>;
  lostTo: "time" | "uplink" | "budget" | null;
};

/** Its route on a board, searched once: the clock and the drawing ask every frame, and a board is never changed, only replaced. */
const routes = new WeakMap<Board, Route>();
const routeOf = (b: Board): Route => {
  let r = routes.get(b);
  if (!r) routes.set(b, (r = itsRoute(b)));
  return r;
};

/** A tile's circuit, drawn: a trace from the middle to each end it has, in whose signal it carries. */
function Trace({ ends, tone }: { ends: number; tone: "yours" | "its" | "loose" }) {
  const colour = tone === "yours" ? "#fff" : tone === "its" ? AI : "#6c6a72";
  const arms = [[N, 50, 0], [E, 100, 50], [S, 50, 100], [W, 0, 50]] as const;
  return (
    <svg viewBox="0 0 100 100" className="pointer-events-none h-full w-full" aria-hidden>
      {arms.filter(([b]) => ends & b).map(([b, x, y]) => (
        <line key={b} x1={50} y1={50} x2={x} y2={y} stroke={colour} strokeWidth={tone === "loose" ? 11 : 15} strokeLinecap="square" />
      ))}
      <rect x={39} y={39} width={22} height={22} fill={colour} />
    </svg>
  );
}

export function ShutdownPuzzle({ onDone, fight = null }: {
  onDone: (ok: boolean) => void;
  /** A SEAL FOUGHT FOR, not a shutdown: its rule on the board, and lost, the seal is broken — the company is not sold. @see fightOf */
  fight?: Fight | null;
}) {
  const F = fight, secs = (F?.seconds ?? SECONDS) * (F && isCalm() ? 2 : 1), walls0 = F?.firewalls ?? FIREWALLS;
  // Dealt once: an argument to useRef is worked out at every render, and dealing a board is dear.
  const [first] = useState<Game>(() => ({ board: makeBoard(), cut: new Set(), warn: null, surge: null, next: GRACE_S, firewalls: walls0, locking: false, t: 0, lostTo: null, moves: 0, history: [], itsTurns: 0, walls: new Map() }));
  const game = useRef<Game>(first);
  const [, redraw] = useState(0);
  const draw = useCallback(() => redraw((n) => n + 1), []);
  const [phase, setPhase] = useState<Phase>("play");
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  // WHAT IT SOLD, read the moment it was lost, before anything is reset. @see fireSaleNow
  const [sale, setSale] = useState<FireSale | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  // IN DEV, the game to look at from the console.
  if (import.meta.env.DEV) (window as unknown as { __shutdown?: unknown }).__shutdown = game;
  const tears = useRef<(HTMLDivElement | null)[]>([]);
  const shake = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const burst = useRef(0);
  /** LOST: the company sold, for a shutdown; for a seal, only the seal. */
  const lose = useCallback((to: "uplink" | "time" | "budget") => {
    game.current.lostTo = to;
    if (!F) setSale(fireSaleNow());
    setPhase("lost"); sfx("glitch");
  }, [F]);

  /** After any change to the board: breakers cut (a surge each), the core reached, it out. */
  const settle = useCallback(() => {
    const g = game.current, yours = held(g.board), its = itsSignal(g.board, yours);
    for (const id of BREAKERS) {
      if (g.cut.has(id) || !reaches(g.board, yours, port(g.board, id))) continue;
      g.cut.add(id);
      sfx("confirm");
      // IT SURGES: loose tiles shown, then scrambled.
      g.surge = { tiles: surgeAt(g.board, Math.random, F?.surge), at: g.t + SURGE_WARN_S };
      burst.current = 1;
      sfx("alert");
    }
    if (g.cut.size === BREAKERS.length && atCore(g.board, yours)) { setPhase("won"); sfx("surge"); return; }
    if (reaches(g.board, its, port(g.board, "uplink"))) lose("uplink");
  }, [F, lose]);

  // ITS CLOCK: the time running out, its turns, the surges, the screen tearing — straight to the elements.
  useEffect(() => {
    if (phase !== "play") return;
    let raf = 0, last = performance.now(), shownAt = -1;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = performance.now(), g = game.current;
      // (Paused for a tip: its clock and its turns stand still too.) @see usePauseStore
      if (isPaused()) { last = now; return; }
      g.t += Math.min(0.1, (now - last) / 1000);
      last = now;
      const share = Math.min(1, g.t / secs);
      if (g.t >= secs) { lose("time"); return; }
      // NOTHING COOLS IT: a firewall burnt out, and not got back. @see Fight.coolant
      if (F?.coolant != null) for (const [i, at] of g.walls) if (g.t - at >= F.coolant) { g.walls.delete(i); if (g.board.tiles[i].locked) { g.board = lock(g.board, i, false); sfx("deny"); settle(); draw(); } }
      // ITS TURN: shown, then made — unless locked meanwhile, or held.
      if (g.warn && g.t >= g.warn.at) {
        const { i, k, review } = g.warn;
        g.warn = null;
        // (A change it submitted to a tile you hold goes in, unless it was rejected. @see Fight.review)
        if (!g.board.tiles[i].locked && (review || !held(g.board).has(i))) { g.board = turn(g.board, i, k); sfx("deny"); settle(); }
        draw();
      } else if (!g.warn && g.t >= g.next) {
        const cuts = g.cut.size, yours = held(g.board);
        g.itsTurns++;
        // IT SUBMITS A CHANGE to the furthest tile you hold; or IT HAS READ YOU, and undoes the turn before your last.
        const yoursList = [...yours].filter((i) => !g.board.tiles[i].locked), before = g.history[g.history.length - 2];
        if (F && holds(F.review, cuts) && g.itsTurns % REVIEW_EVERY === 0 && yoursList.length > 1) g.warn = { i: yoursList[yoursList.length - 1], k: 1, at: g.t + REVIEW_S, review: true };
        else if (F && holds(F.reads, cuts) && g.itsTurns % READS_EVERY === 0 && before != null && turnable(g.board, before, yours)) g.warn = { i: before, k: -1, at: g.t + WARN_S };
        else { const a = aiTurn(g.board); if (a) g.warn = { ...a, at: g.t + WARN_S }; }
        g.next = g.t + (F ? fightEvery(F, share, cuts) : turnEvery(share, cuts));
        draw();
      }
      if (g.surge && g.t >= g.surge.at) {
        const yours = held(g.board);
        for (const i of g.surge.tiles) if (!g.board.tiles[i].locked && !yours.has(i)) g.board = turn(g.board, i, 1 + Math.floor(Math.random() * 3));
        g.surge = null;
        settle(); draw();
      }
      if (Math.ceil((secs - g.t) * 10) !== shownAt) { shownAt = Math.ceil((secs - g.t) * 10); draw(); }
      // THE SCREEN, tearing the more: the clock, what is cut, how near it is, a surge.
      burst.current = Math.max(0, burst.current - 0.02);
      const near = 1 / Math.max(1, routeOf(g.board).turns);
      const calm = isCalm(), level = calm ? 0 : 0.03 + 0.35 * share * share + 0.12 * g.cut.size + 0.4 * near + burst.current;
      const tick = Math.floor(g.t * 18);
      tears.current.forEach((el, k) => {
        if (!el) return;
        const sd = tick * 31 + k * 7;
        if (hash(sd) >= level) { el.style.display = "none"; return; }
        el.style.display = "block";
        el.style.top = `${(hash(sd + 2) * 100).toFixed(1)}%`;
        el.style.left = `${(hash(sd + 3) * 80 - 10).toFixed(1)}%`;
        el.style.width = `${(10 + hash(sd + 4) * 70).toFixed(1)}%`;
        el.style.height = `${(1 + hash(sd + 5) * (2 + level * 18)).toFixed(0)}px`;
        el.style.background = hash(sd + 1) < 0.6 ? AI : hash(sd + 1) < 0.85 ? "var(--ui-ai-split)" : "#000";
        el.style.opacity = (0.25 + 0.45 * hash(sd + 6)).toFixed(2);
      });
      if (shake.current) {
        const j = calm || hash(tick * 13) > level * 0.6 ? 0 : (hash(tick * 17) - 0.5) * 12 * Math.min(1, level);
        shake.current.style.transform = `translateX(${j.toFixed(1)}px)`;
      }
      if (flash.current) flash.current.style.opacity = calm ? "0" : String(0.35 * burst.current);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [phase, draw, settle, F, secs, lose]);

  // THE END: shut down — or it has sold the company, shown till you go on. (A seal lost is only lost.)
  useEffect(() => {
    if (phase === "won") { const id = window.setTimeout(() => done.current(true), END_MS); return () => window.clearTimeout(id); }
    if (phase === "lost") { const id = window.setTimeout(() => (F ? done.current(false) : setPhase("sold")), END_MS); return () => window.clearTimeout(id); }
  }, [phase, F]);

  // F: firewall placing, on or off.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "f" || phaseRef.current !== "play") return;
      game.current.locking = !game.current.locking;
      draw();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [draw]);

  const g = game.current, b = g.board;
  const yours = held(b), its = itsSignal(b, yours), route = routeOf(b);
  const onRoute = new Set(route.path.map((p) => p.i));
  const sealed = g.cut.size < BREAKERS.length;

  const press = (i: number, k: number) => {
    // The board as it is now, not as it was drawn: it may have turned a tile since.
    const g = game.current, b = g.board;
    if (phaseRef.current !== "play" || i === b.core) return;
    const t = b.tiles[i];
    if (g.locking) {
      // A FIREWALL placed, or taken back.
      if (t.locked) { g.board = lock(b, i, false); g.firewalls++; g.walls.delete(i); sfx("click"); }
      else if (g.firewalls > 0) { g.board = lock(b, i, true); g.firewalls--; g.walls.set(i, g.t); sfx("confirm"); g.locking = false; }
      else sfx("deny");
      draw();
      return;
    }
    if (t.locked) { sfx("deny"); return; }
    // (Its change to a tile of yours, pressed: rejected. Nothing is turned, and nothing billed.)
    if (g.warn?.review && g.warn.i === i) { g.warn = null; sfx("confirm"); draw(); return; }
    g.board = turn(b, i, k);
    g.moves++; g.history.push(i);
    sfx("click");
    settle(); draw();
    // EVERY TURN IS BILLED. @see Fight.budget
    if (F?.budget != null && g.moves >= F.budget && phaseRef.current === "play" && !(g.cut.size === BREAKERS.length && atCore(g.board))) lose("budget");
  };

  const left = Math.max(0, secs - g.t);
  const fogged = !!F && holds(F.fog, g.cut.size);
  const seal = F ? sealOf(F.seal) : null;
  const heading = seal ? "Hold the seal" : "Shut it down";
  const lostSays = g.lostTo === "uplink" ? "It got out" : g.lostTo === "budget" ? "Past due" : "Out of time";
  const urgent = left < 20;
  const px = `min(3.6rem, calc((min(94vw, 64vh) - 2 * ${RING}) / ${b.size}))`;
  const cell = (x: number, y: number) => ({ gridColumn: x + 2, gridRow: y + 2 });
  const sideOf = (i: number, out: number) => {
    const x = i % b.size, y = Math.floor(i / b.size);
    return out === N ? { gridColumn: x + 2, gridRow: 1 } : out === S ? { gridColumn: x + 2, gridRow: b.size + 2 } : { gridColumn: b.size + 2, gridRow: y + 2 };
  };
  const ended = phase === "won" || phase === "lost";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={heading} data-film="shutdown" data-hint="shutdown" data-fight={F?.seal}
      className="dark fixed inset-0 z-[70] select-none overflow-hidden text-fg"
      onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }}>
      <div aria-hidden className="absolute inset-0" style={{ background: "#05010c" }} />
      <div aria-hidden className="absolute inset-0 opacity-50"
        style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.4) 0px, rgba(0,0,0,0.4) 1px, transparent 1px, transparent 3px)" }} />
      <div aria-hidden className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse 70% 65% at 50% 50%, transparent 40%, color-mix(in oklab, var(--ui-ai-glow) 20%, #05010c) 100%)" }} />

      <div ref={shake} className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-y-auto px-4 py-4">
        {/* THE CLOCK. */}
        <div className="flex w-full max-w-4xl items-end justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase tracking-[0.3em]" style={{ color: AI }}>{seal ? `Seal ${String(seal.n).padStart(2, "0")} · ${seal.name}` : "Shutdown"}</span>
            <h1 data-text={heading} className="asc-chroma font-display text-2xl uppercase tracking-[0.1em] md:text-4xl" style={{ color: "color-mix(in oklab, var(--ui-ai-glow) 55%, #fff)" }}>{heading}</h1>
          </div>
          <span className={twMerge("font-display text-4xl tabular-nums md:text-5xl", urgent && phase === "play" && "asc-blink")} style={{ color: urgent ? AI : "#fff" }}>
            {Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, "0")}
          </span>
        </div>
        <div className="h-1 w-full max-w-4xl bg-white/10">
          <div className="h-full" style={{ width: `${(left / secs) * 100}%`, background: urgent ? AI : "#fff" }} />
        </div>

        <div className="flex w-full max-w-4xl flex-col items-center gap-5 md:flex-row md:items-start md:justify-center">
          {/* THE BOARD, its ports in the ring round it. */}
          <div className={twMerge("grid gap-[3px]", g.locking && "cursor-crosshair")}
            style={{ gridTemplateColumns: `${RING} repeat(${b.size}, ${px}) ${RING}`, gridTemplateRows: `${RING} repeat(${b.size}, ${px}) ${RING}` }}>
            <Marker style={{ gridColumn: 1, gridRow: b.from + 2 }} icon={IconPower} lit={yours.size > 0} title="Your kill switch" />
            {b.ports.map((p) => {
              const cut = p.id !== "uplink" && g.cut.has(p.id);
              return (
                <Marker key={p.id} style={sideOf(p.tile, p.out)} icon={PORT_ICON[p.id]} ai={p.id === "uplink"} lit={cut} done={cut}
                  pulse={p.id === "uplink" && route.turns <= 2}
                  title={p.id === "uplink" ? "Its uplink: if its signal gets here, it is out" : `Its ${BREAKER_NAMES[p.id].toLowerCase()} breaker`} />
              );
            })}
            {b.tiles.map((t, i) => {
              const x = i % b.size, y = Math.floor(i / b.size);
              if (i === b.core) {
                return (
                  <div key={i} style={{ ...cell(x, y), width: px, height: px, borderColor: sealed ? AI : "#fff" }} title={sealed ? "Its core: sealed till all three breakers are cut" : "Its core: reach it"}
                    className={twMerge("flex items-center justify-center border-2", !sealed && "asc-blink")}>
                    {sealed ? <IconLock size={20} style={{ color: AI }} /> : <IconCpu size={24} className="text-white" />}
                  </div>
                );
              }
              const warned = g.warn?.i === i, surging = g.surge?.tiles.includes(i);
              const tone = yours.has(i) ? "yours" : its.has(i) ? "its" : "loose";
              // IN THE FOG: what is not beside your signal is not shown — but its turn there is. @see shown
              const hidden = fogged && !shown(b.size, i, yours, b.from);
              const change = warned && g.warn?.review;
              return (
                <button key={i} type="button" aria-label={`Tile ${x + 1}, ${y + 1}`} disabled={phase !== "play"}
                  onClick={() => press(i, 1)} onContextMenu={(e) => { e.preventDefault(); press(i, -1); }}
                  className={twMerge("relative cursor-pointer transition-colors duration-100 hover:bg-white/15 disabled:cursor-default", (warned || surging) && "asc-blink", g.locking && "cursor-crosshair")}
                  style={{
                    ...cell(x, y), width: px, height: px,
                    background: hidden ? "#000" : yours.has(i) ? "rgba(255,255,255,0.08)" : onRoute.has(i) ? "color-mix(in oklab, var(--ui-ai-glow) 30%, rgba(0,0,0,0.6))" : "rgba(0,0,0,0.6)",
                    outline: change ? "3px dashed #fff" : warned || surging ? `2px solid ${AI}` : t.locked ? "2px solid #4cc9f0" : undefined, outlineOffset: -2,
                  }}>
                  {hidden ? <span aria-hidden className="absolute inset-0 flex items-center justify-center text-xs opacity-25" style={{ color: AI }}>?</span> : <Trace ends={endsOf(t)} tone={tone} />}
                  {change && <span className="absolute inset-x-0 bottom-0 bg-white text-center text-[9px] font-bold uppercase leading-tight text-black">Reject</span>}
                  {t.locked && <IconShieldLock size={14} className="absolute right-0.5 top-0.5" style={{ color: "#4cc9f0" }} aria-label="Firewall" />}
                </button>
              );
            })}
          </div>

          {/* WHAT IS TO DO. */}
          <Objectives g={g} fight={F} walls={walls0} sealed={sealed} turnsOut={fogged ? Infinity : route.turns} onFirewall={() => { g.locking = !g.locking; draw(); }} />
        </div>
      </div>

      {Array.from({ length: TEARS }, (_, k) => (
        <div key={k} ref={(el) => { tears.current[k] = el; }} aria-hidden className="pointer-events-none absolute" style={{ display: "none" }} />
      ))}
      <div ref={flash} aria-hidden className="pointer-events-none absolute inset-0 opacity-0" style={{ background: `radial-gradient(circle at 50% 50%, transparent 30%, ${AI} 100%)` }} />

      {/* THE END: shut down, or not. */}
      {ended && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3"
          style={{ background: phase === "lost" ? "color-mix(in oklab, var(--ui-ai-glow) 30%, #000)" : "#000" }}>
          <h2 data-text={phase === "lost" ? lostSays : seal ? "Held" : "Shut down"}
            className="asc-chroma asc-tear font-display text-5xl uppercase tracking-[0.12em] md:text-7xl"
            style={{ color: phase === "lost" ? "#fff" : "color-mix(in oklab, var(--ui-ai-glow) 40%, #fff)" }}>
            {phase === "lost" ? lostSays : seal ? "Held" : "Shut down"}
          </h2>
        </div>
      )}
      {phase === "sold" && sale && <FireSaleScreen sale={sale} onContinue={() => done.current(false)} />}
    </div>,
    document.body,
  );
}

/** A port in the ring: its icon, lit when your signal has it, in its colour when it is the AI's. */
function Marker({ style, icon: Glyph, lit, done, ai, pulse, title }: { style: React.CSSProperties; icon: Icon; lit?: boolean; done?: boolean; ai?: boolean; pulse?: boolean; title: string }) {
  return (
    <div style={style} title={title} className="flex items-center justify-center">
      <span className={twMerge("relative flex h-7 w-7 items-center justify-center border", pulse && "asc-blink")}
        style={{ borderColor: ai ? AI : lit ? "#fff" : "rgba(255,255,255,0.35)", background: lit ? "#fff" : ai ? "color-mix(in oklab, var(--ui-ai-glow) 25%, #000)" : "#000", color: lit ? "#000" : ai ? AI : "#fff" }}>
        <Glyph size={16} />
        {done && <IconCheck size={12} className="absolute -right-1.5 -top-1.5 rounded-full bg-black text-white" />}
      </span>
    </div>
  );
}

/** An objective: ticked when done. */
function Row({ ok, icon: Glyph, children }: { ok: boolean; icon: Icon; children: React.ReactNode }) {
  return (
    <li className={twMerge("flex items-center gap-2 py-1 text-sm", ok && "text-fg-muted line-through")}>
      <span className="flex h-5 w-5 shrink-0 items-center justify-center border" style={{ borderColor: ok ? "#fff" : "rgba(255,255,255,0.35)", background: ok ? "#fff" : "transparent" }}>
        {ok && <IconCheck size={13} className="text-black" />}
      </span>
      <Glyph size={16} />
      <span>{children}</span>
    </li>
  );
}

/** WHAT IS TO DO: the breakers, the core, the uplink held off; the firewalls. */
function Objectives({ g, sealed, turnsOut, onFirewall, fight = null, walls = FIREWALLS }: { g: Game; sealed: boolean; turnsOut: number; onFirewall: () => void; fight?: Fight | null; walls?: number }) {
  const awake = g.t >= GRACE_S;
  const out = turnsOut === Infinity ? null : turnsOut;
  return (
    <div className="flex w-full max-w-xs flex-col gap-4 border border-white/15 bg-black/50 p-4">
      {/* THE SEAL'S OWN RULE, and what is left of what it bills. @see Fight */}
      {fight && (
        <section data-fight-rule className="flex flex-col gap-1 border-l-2 pl-2" style={{ borderColor: AI }}>
          <h2 className="text-[10px] uppercase tracking-[0.3em]" style={{ color: AI }}>This seal</h2>
          <p className="text-sm leading-snug text-white">{fight.rule}</p>
          {fight.budget != null && (
            <p className="flex items-baseline justify-between text-sm"><span>Turns left</span>
              <b className={twMerge("font-display text-2xl tabular-nums", fight.budget - g.moves <= 10 && "asc-blink")} style={{ color: fight.budget - g.moves <= 10 ? AI : "#fff" }}>{Math.max(0, fight.budget - g.moves)}</b></p>
          )}
          {fight.coolant != null && <p className="text-[11px] text-fg-muted">A firewall lasts {fight.coolant} seconds.</p>}
        </section>
      )}
      <section className="flex flex-col">
        <h2 className="mb-1 text-[10px] uppercase tracking-[0.3em] text-fg-muted">Cut its breakers</h2>
        <ul>
          {BREAKERS.map((id) => <Row key={id} ok={g.cut.has(id)} icon={PORT_ICON[id]}>{BREAKER_NAMES[id]}</Row>)}
          <Row ok={false} icon={sealed ? IconLock : IconCpu}><span className={sealed ? "text-fg-muted" : "text-white"}>{sealed ? "Then reach its core" : "Reach its core"}</span></Row>
        </ul>
      </section>
      <section className="flex flex-col gap-1.5">
        <h2 className="text-[10px] uppercase tracking-[0.3em] text-fg-muted">Keep it from the uplink</h2>
        <p className="flex items-baseline justify-between text-sm" title="The fewest turns it needs to get its signal to the uplink">
          <span className="flex items-center gap-2"><IconBroadcast size={16} style={{ color: AI }} />{!awake ? "Waking" : out === null ? "Walled off" : "Turns from out"}</span>
          <b className={twMerge("font-display text-2xl tabular-nums", out !== null && out <= 2 && "asc-blink")} style={{ color: out === null ? "#fff" : AI }}>{out ?? "—"}</b>
        </p>
        <div className="flex gap-[2px]">
          {Array.from({ length: 8 }, (_, k) => (
            <span key={k} className="h-1.5 flex-1" style={{ background: AI, opacity: out !== null && k >= Math.min(8, out) ? 1 : 0.12 }} />
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[10px] uppercase tracking-[0.3em] text-fg-muted">Firewalls</h2>
          <span className="flex gap-1">
            {Array.from({ length: walls }, (_, k) => <IconShieldLock key={k} size={16} style={{ color: k < g.firewalls ? "#4cc9f0" : "rgba(255,255,255,0.15)" }} />)}
          </span>
        </div>
        <p className="text-[11px] leading-snug text-fg-muted">Lock a tile: it can't turn it, and its signal can't pass through. Lock the blinking tile to stop its turn.</p>
        <Button size="sm" variant={g.locking ? "primary" : "secondary"} aria-pressed={g.locking} disabled={!g.firewalls && !g.locking} onClick={onFirewall}
          title="Then click a tile to lock it. Click a locked tile to take it back">
          {g.locking ? "Placing · click a tile" : "Place a firewall (F)"}
        </Button>
      </section>
      <p className="text-[11px] leading-snug text-fg-muted">Click to turn · right-click to turn back. What your signal reaches, it cannot touch.</p>
    </div>
  );
}

/** IT HAS SOLD THE COMPANY: what went, what it fetched, and what comes next — till you go on. */
function FireSaleScreen({ sale, onContinue }: { sale: FireSale; onContinue: () => void }) {
  const rows: { label: string; value: string; bad?: boolean }[] = [
    { label: "Valuation built", value: formatCurrency(sale.valuation) },
    { label: "Cash lost", value: formatCurrency(sale.money.floor()), bad: true },
    { label: "Agents lost", value: String(sale.agents), bad: true },
    { label: "A sale would have paid", value: `${formatCurrency(sale.worth, { showDollarSign: false })} Equity` },
    { label: `Fire sale, ${Math.round(FIRE_SALE * 100)}%`, value: `+${formatCurrency(sale.equity, { showDollarSign: false })} Equity` },
    { label: "Equity lost", value: formatCurrency(sale.worth.sub(sale.equity), { showDollarSign: false }), bad: true },
  ];
  return (
    <div role="alertdialog" aria-label="It has sold the company" data-hint="fire-sale" className="asc-rise absolute inset-0 flex items-center justify-center bg-black/95 px-4">
      <div className="flex w-full max-w-xl flex-col gap-5 border border-white/15 p-6" style={{ background: "color-mix(in oklab, var(--ui-ai-glow) 8%, #05010c)" }}>
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-[0.3em]" style={{ color: AI }}>Shutdown failed{sale.founder && ` · ${sale.founder}`}</span>
          <h2 data-text="It has sold the company" className="asc-chroma font-display text-3xl uppercase tracking-[0.08em] text-white md:text-4xl">It has sold the company</h2>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
          {rows.map((r) => (
            <div key={r.label} className="flex flex-col">
              <dt className="text-[10px] uppercase tracking-widest text-fg-muted">{r.label}</dt>
              <dd className={twMerge("font-display text-xl tabular-nums", r.bad ? "text-bad" : "text-white")}>{r.value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-1 border-t border-white/10 pt-4">
          <span className="text-[10px] uppercase tracking-widest text-fg-muted">Next company</span>
          <b className="font-display text-lg" style={{ color: AI }}>{NATURES.rogue.name}</b>
          <span className="text-sm text-bad">{NATURES.rogue.costs(3)}</span>
        </div>
        <Button variant="primary" className="w-full py-3 font-display uppercase tracking-[0.2em]" onClick={onContinue}>Continue</Button>
      </div>
    </div>
  );
}

