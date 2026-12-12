/**
 * THE WALL, COMING DOWN: what poking the logo too often lets through. Three parts, some eight seconds:
 *
 *   torn   the screen as it was, shaken and discoloured, under bars, static, streams of addresses and alarms thrown
 *          across it, worse by the second;
 *   face   a cut to black, and what was behind it: something alive, in characters, adrift and looking elsewhere —
 *          which notices, turns, and looks straight out, torn as it is looked at;
 *   snap   a flash, and the menu as if nothing had happened.
 *
 * Before any of it, the omen: what each press of the logo short of the last lays over the menu, a little more a press.
 *
 * Over everything, eating every click — the logo is poked fast, and a poke too many must not end what the last one
 * began — so only Escape ends it early. Every frame is drawn from a dice seeded
 * by the frame's number, so a frame drawn twice is the same frame. Never shown calm: its caller says a line then.
 * @see lifeformFrame, HomeScreen
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";

import { breachSfx, hushSwells, type BreachSound } from "../audio/sound";
import { BREACH_SEQUENCE, aiSeconds, lineAt, COMES_AT, DARK_SECONDS, TURNED_BY, keeperAt, type Known, NOTICES_AT, STAGES, containmentLeft, faceSeconds, lifeformFrame, lingerSeconds, RETURN_SAYS, marginAt, seeded, spokenAt, stageDepth, streamLine, tearForce, tearLines, tearLook, tearSeconds, tearKind, TEAR_LEAD, ANCHORS_GO, rollAt, againSeconds, type TearKind } from "../home/breach-art";
import { Ending, Omen } from "./home-breach-ends";
import { aiParts, aiRunsOn, aiShare } from "../home/home-haunt";
import { SCENE_H, SCENE_W, sceneFrame } from "../home/breach-scenes";

import "@fontsource/vt323/latin-400.css";

const RED = "#ff0a2e";
/**
 * HOW FAR GONE IT IS, of all a time's tearing can be: the presses of the logo take it most of the way, a share each,
 * and the last press — the tearing proper — takes it from there to the whole. One thing, worsening; not a warning
 * and then the thing warned of. @see BreachBuild, WallBreach
 */
const BUILT = 0.6;
const tornBy = (done: number) => BUILT + (1 - BUILT) * Math.min(1, Math.max(0, done));
// The company's AI, in its own colour: the one thing here that is on the player's side.
const AI = "var(--ui-ai, #b48cff)";
const TICK_MS = 66;
/** How far into the menu given back it speaks: the quiet first, and the eyes. */
const RETURN_SPEAKS = 0.52;
// One face for all of it, the game's own: every character the same width, so nothing it writes reflows as it changes.
const MONO = "'Space Mono', 'Share Tech Mono', 'Cascadia Mono', Consolas, Menlo, monospace";
// What everything here is written in: a terminal's own face — one weight, every letter in its cell, nothing spaced out
// or set light to look designed. A machine printing what is happening to it.
const READOUT = "'VT323', 'Share Tech Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace";
const hex = (n: number, digits: number) => Math.floor(n).toString(16).toUpperCase().padStart(digits, "0");
/** Seconds an alarm stays where it is thrown, and a page of the streams stays as it is: long enough to be read. */
const WORD_SECONDS = 1.1;
/** How hard the storm tears, the time the wall goes that way: it is the whole of what happens, and is not done by halves. */
const STORM = 0.72;
const STREAM_SECONDS = 0.45;

/** What is done to the screen beneath, by the frame: none of them kind. */
// (None that turns the whole screen light for dark: nothing here flashes.)
const WARPS = ["hue-rotate(150deg) saturate(3)", "contrast(1.8) brightness(0.7)", "blur(3px) saturate(2)", "grayscale(1) contrast(1.6)"];

const SCANLINES: CSSProperties = {
  position: "absolute", inset: 0, pointerEvents: "none",
  backgroundImage: "repeating-linear-gradient(0deg, rgba(0,0,0,0.42) 0, rgba(0,0,0,0.42) 1px, transparent 1px, transparent 3px)",
};

/**
 * THE LOGO IS NEVER COVERED: it is what is being pressed, and what is torn, and it is left to be seen. Where it
 * stands in whatever is laid over the screen — a hole cut there, through everything, and the band of the screen it
 * is in, for what is placed to be placed clear of. Measured as it is laid, and when the window changes.
 */
type Clear = { /** The logo itself, in dots of the screen. */ box: { x0: number; y0: number; x1: number; y1: number }; /** The hole, for `clipPath`. */ clip: string; /** Its top and bottom, in hundredths of the height. */ band: readonly [number, number] };
function useClear(keep: RefObject<HTMLElement | null> | undefined, over: RefObject<HTMLElement | null>): Clear | null {
  const [clear, setClear] = useState<Clear | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const k = keep?.current?.getBoundingClientRect(), o = over.current?.getBoundingClientRect();
      if (!k || !o || o.width <= 0 || o.height <= 0 || k.width <= 0) return;
      const pad = 16, x0 = Math.max(0, k.left - o.left - pad), x1 = Math.min(o.width, k.right - o.left + pad);
      const y0 = Math.max(0, k.top - o.top - pad), y1 = Math.min(o.height, k.bottom - o.top + pad);
      const px = (n: number) => `${n.toFixed(1)}px`;
      setClear({
        box: { x0: k.left - o.left, y0: k.top - o.top, x1: k.right - o.left, y1: k.bottom - o.top },
        clip: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${px(x0)} ${px(y0)}, ${px(x1)} ${px(y0)}, ${px(x1)} ${px(y1)}, ${px(x0)} ${px(y1)}, ${px(x0)} ${px(y0)})`,
        band: [(y0 / o.height) * 100, (y1 / o.height) * 100],
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [keep, over]);
  return clear;
}
/** A place down the screen, in hundredths, for something `tall`: anywhere but across the band kept clear. */
/** The foot of the screen, in hundredths, that is the meter's: what is left of the wall is counted there, and read. */
const FOOT = 24;
function clearOf(band: readonly [number, number] | null | undefined, at: number, tall: number, foot = 0): number {
  if (!band) return Math.min(at, Math.max(0, 100 - foot - tall));
  const [b0, b1] = band, above = Math.max(0, b0 - tall), below = Math.max(0, 100 - foot - tall - b1), room = above + below;
  if (room <= 0) return at;
  const y = (Math.max(0, Math.min(100, at)) / 100) * room;
  return y < above ? y : b1 + (y - above);
}

export function WallBreach({ shake, keep, name = null, stage = STAGES, warns = null, onDone }: {
  /** What is never covered while the screen still shows: the logo. @see useClear */
  keep?: RefObject<HTMLElement | null>;
  /** What the company's AI says as it comes down, a line after another, in its own colour; null, and it says nothing. @see AI_WARNINGS */
  warns?: readonly string[] | null;
  /** Which time this is, 1 to `STAGES`: how much of the wall goes, and what it is doing behind it. @see STAGES */
  stage?: number;
  /** The screen it comes down on: shaken while it is torn, left as it was after. */
  shake: RefObject<HTMLElement | null>;
  /** Who it is looking at, if it knows. */
  name?: string | null;
  onDone: () => void;
}) {
  const [tick, setTick] = useState(0);
  // The seconds gone, by the clock and not by the frames counted: a page held back still ends on time.
  const [t, setT] = useState(0);
  const start = useRef<number | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  // Where it looks, as of the frame: the pointer's place, read when the frame is counted.
  const [look, setLook] = useState({ x: 0, y: 0 });
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useEffect(() => {
    start.current = performance.now();
    const whole = (Math.max(tearSeconds(stage), aiSeconds(warns) + TEAR_LEAD) + faceSeconds(stage) + lingerSeconds(stage) + BREACH_SEQUENCE.snap) * 1000;
    const id = window.setInterval(() => {
      if (performance.now() - (start.current ?? 0) >= whole) { window.clearInterval(id); done.current(); return; }
      setTick((n) => n + 1);
      setT((performance.now() - (start.current ?? 0)) / 1000);
      setLook(pointer.current);
    }, TICK_MS);
    const move = (e: PointerEvent) => { pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 }; };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") done.current(); if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return; e.stopPropagation(); e.preventDefault(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("keydown", key, true);
    return () => { window.clearInterval(id); window.removeEventListener("pointermove", move); window.removeEventListener("keydown", key, true); };
    // (The time it is does not change while it is shown.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (What it does is paced by `face`; the last time it is left on screen a while longer, done and looking.)
  const face = faceSeconds(stage), shown = face + lingerSeconds(stage), depth = stageDepth(stage);
  // How hard it tears, and for how long: hardly and briefly the first time, all of it the last. @see tearForce
  const force = tearForce(stage), heardFor = aiSeconds(warns), tear = Math.max(tearSeconds(stage), heardFor + TEAR_LEAD), kind = tearKind(stage);
  const phase = t < tear ? "tear" : t < tear + shown ? "face" : "snap";

  // THE SCREEN BENEATH, and what is done to it while the wall goes: thrown about, switched off, dragged away, let
  // fall, drained — by which way it goes this time. As it was at the cut. @see shaken
  useEffect(() => {
    const el = shake.current;
    if (!el) return;
    const reset = () => { el.style.transform = ""; el.style.filter = ""; el.style.transformOrigin = ""; };
    if (phase !== "tear") { reset(); return; }
    const pose = shaken(kind, t / tear, seeded(tick * 7919 + 3));
    el.style.transform = pose.transform; el.style.filter = pose.filter ?? ""; el.style.transformOrigin = pose.origin ?? "";
    return reset;
  }, [shake, phase, tick, t, tear, kind]);

  // ALL OF IT, HEARD. The tearing: a climb under it from the press, a stutter twice a second as it worsens, two notes
  // as each reading is thrown up. Then the cut, a drone under what is behind it, a mutter for each line it says, a
  // sting when it notices; and the snap. Whatever is still sounding is cut when it is over. @see breachSfx
  useEffect(() => {
    // (The last time there is no climb: it goes quietly.)
    if (kind === "open") breachSfx("after", 1, tear); else breachSfx("tear", force, tear, stage);
    if (kind === "pull") breachSfx("rush", 1, tear, stage);
    return () => hushSwells();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What it is beaten out in, and with what: a sector's relay, an anchor shearing, the bar as the picture comes round,
  // a line written, a drop landing — or, where there is nothing to count, the stutter, twice a second.
  const p = t / tear, steps = kind === "brownout" ? 12 : kind === "sweep" ? 6 : 0;
  const cue: BreachSound = kind === "brownout" ? "relay" : kind === "fall" ? "shear" : kind === "roll" ? "roll" : kind === "rewrite" || kind === "sweep" ? "write" : kind === "bleed" ? "drip" : "stutter";
  const beat = phase !== "tear" || kind === "open" ? -1 : kind === "fall" ? ANCHORS_GO.filter((x) => p >= x).length : kind === "roll" ? Math.floor(9 * p ** 3)
    : kind === "rewrite" ? Math.floor(t * 6) : kind === "bleed" ? Math.floor(t * 3) : steps ? Math.floor(p * steps) : Math.floor(t * 2);
  const reading = phase === "tear" && kind === "storm" ? Math.floor(t / WORD_SECONDS) : -1;
  // (No stutter to a tearing too slight to have one.)
  useEffect(() => { if (beat > 0 && (cue !== "stutter" || force > 0.2)) breachSfx(cue, cue !== "stutter" ? Math.max(0.4, force) : tornBy(beat / (tear * 2)) * Math.max(force, kind === "storm" ? STORM : 0), 1, stage); }, [beat, cue, force, tear, stage, kind]);
  // The picture switched off, the first time; the lid all the way open, the last.
  const off = phase === "tear" && kind === "sweep" && p >= 0.88, wide = phase === "tear" && kind === "open" && p >= 0.9;
  useEffect(() => { if (off) breachSfx("crt", 1, 1, stage); }, [off, stage]);
  useEffect(() => { if (wide) breachSfx("lid", 1, 1.4); }, [wide]);
  useEffect(() => { if (reading >= 0) breachSfx("alarm", force, 1, stage); }, [reading, force, stage]);
  useEffect(() => {
    if (phase === "face") { hushSwells(); breachSfx("cut", force, 1, stage); breachSfx("drone", depth, shown, stage); }
    if (phase === "snap") { hushSwells(); breachSfx("snap", force, 1, stage); }
  }, [phase, depth, force, shown, stage]);
  const faceK = phase === "face" ? (t - tear) / face : -1;
  // What it can see of whoever is looking, from where it is: read once, as the wall comes down. @see Known
  const known = useMemo<Known>(() => {
    const mins = Math.floor(performance.now() / 60000);
    return { stay: mins < 1 ? "UNDER A MINUTE" : mins === 1 ? "ONE MINUTE" : `${mins} MINUTES` };
  }, []);
  const speaks = faceK >= 0 ? spokenAt(stage, faceK, name, known) : null, spoken = speaks?.text ?? null;
  // THE MENU GIVEN BACK, part of the way through the last time: it goes quiet, as if it were over. Then it speaks
  // from the menu; and then the dark is back, and what was under it. @see RETURN_SAYS
  const back = spoken === RETURN_SAYS, backSaid = back && (speaks?.into ?? 0) >= RETURN_SPEAKS;
  const wasBack = useRef(false);
  useEffect(() => {
    if (back) { hushSwells(); breachSfx("snap", 0.5, 1, stage); }
    else if (wasBack.current && phase === "face") { breachSfx("cut", 1, 1, stage); breachSfx("drone", depth, Math.max(1, tear + shown - t), stage); }
    wasBack.current = back;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back]);
  useEffect(() => { if (backSaid) { breachSfx("notice"); breachSfx("voice", 1, RETURN_SAYS.length, stage); } }, [backSaid, stage]);
  useEffect(() => { if (spoken && spoken !== RETURN_SAYS) breachSfx("voice", depth, spoken.length, stage); }, [spoken, depth, stage]);

  const noticed = stage >= STAGES && faceK >= NOTICES_AT;
  useEffect(() => { if (noticed) breachSfx("notice"); }, [noticed]);
  // The last time: the floor of the sound rises as it comes through; and when it has, and only looks, next to nothing.
  const coming = stage >= STAGES && faceK >= COMES_AT && faceK < 1, looking = stage >= STAGES && phase === "face" && faceK >= 1;
  useEffect(() => { if (coming) breachSfx("approach", 1, (1 - COMES_AT) * face); }, [coming, face]);
  useEffect(() => { if (looking) { hushSwells(); breachSfx("after", 1, lingerSeconds(stage)); } }, [looking, stage]);

  const root = useRef<HTMLDivElement>(null);
  const clear = useClear(keep, root);
  const layer = useMemo(() => {
    const dice = seeded(tick * 2654435761 + 11);
    if (phase === "tear") {
      const p = t / tear, ink = tearLook(stage).ink;
      return (
        <>
          {kind === "storm" ? (
            <div style={{ position: "absolute", inset: 0, clipPath: clear?.clip }}>
              <Torn k={tornBy(p) * STORM} force={STORM} stage={stage} t={t} dice={dice} tick={tick} band={clear?.band} />
              {/* IT, now and then, through what is left of the screen: faint, coming up slowly and going as slowly. */}
              {p > 0.3 && (t % 4.5) < 2.4 && (
                <pre aria-hidden style={{ position: "absolute", inset: 0, margin: 0, display: "flex", alignItems: "center", justifyContent: "center", color: RED, opacity: 0.5 * Math.sin((Math.PI * (t % 4.5)) / 2.4) ** 2, fontSize: "min(1.5vw, 2.4vh)", lineHeight: 1, fontWeight: 700, textShadow: `0 0 10px ${RED}, 0 0 3px #000` }}>
                  {lifeformFrame({ t, of: 40, look, name: null, stage, still: true, dice }).join("\n")}
                </pre>
              )}
            </div>
          ) : <Ending kind={kind} p={p} t={t} tick={tick} stage={stage} ink={ink} w={window.innerWidth} h={window.innerHeight} logo={clear?.box ?? null} />}
          <Meter stage={stage} done={p} ink={ink} dice={dice} tick={tick} />
          <AiPanel warns={warns} heard={1 - (tear - t) / heardFor} tick={tick} stage={stage} />
        </>
      );
    }
    if (phase === "face") return <Face t={t - tear} of={face} stage={stage} dice={dice} look={look} name={name} tick={tick} heard={warns != null} known={known} />;
    return null;
  }, [phase, tick, t, name, look, stage, face, tear, warns, clear, known, heardFor, kind]);

  // (Laid over the page itself, and not in the screen it is done to: that one is thrown about, dragged off and let
  // fall, and what is laid over it stays where it is.)
  return createPortal(
    <div ref={root} data-breach={phase} data-breach-stage={stage} role="presentation"
      style={{ position: "fixed", inset: 0, zIndex: 9999, overflow: "hidden", cursor: "none", fontFamily: MONO, userSelect: "none", background: phase === "face" && !back ? "#000" : "transparent" }}>
      {layer}
      {/* THE SNAP: the screen a little lighter for a moment, and gone. Not a flash. */}
      {phase === "snap" && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: 0.12 + 0.16 * force, animation: `ui-fade-in ${BREACH_SEQUENCE.snap}s ease-out reverse both` }} />}
    </div>,
    document.body,
  );
}

/** TORN: everything thrown at the screen while it still shows through. `k` is how far gone, 0 to 1 — less than all of it, any time but the last; `done`, how far through its seconds; `force`, how hard this time tears at all, which is what it starts from. */
function Torn({ k, force: f, stage, t, dice, tick, band }: { k: number; force: number; stage: number; t: number; dice: () => number; tick: number; band?: readonly [number, number] | null }) {
  // What is done to what shows through, this frame; nothing, most frames early on.
  const look = tearLook(stage), INK = look.ink, lines = tearLines(stage);
  // (Held most of a second, each: it is discoloured, it does not flicker.)
  const slow = seeded(Math.floor(t * 1.4) * 7919 + stage);
  const warp = look.warps && slow() < 0.08 * f + 0.5 * k ? WARPS[Math.floor(slow() * WARPS.length)] : "none";
  const bars = Array.from({ length: Math.round(2 * f) + Math.floor(dice() * (0.6 + 3.4 * f + 22 * k)) }, (_, i) => {
    const kind = dice(), h = 0.3 + dice() * dice() * (3 * f + 16 * k), wide = dice() < 0.6;
    return (
      <div key={i} style={{
        position: "absolute", top: `${dice() * 100}%`, height: `${h}%`,
        left: wide ? 0 : `${dice() * 70}%`, width: wide ? "100%" : `${10 + dice() * 50}%`,
        transform: `translateX(${((dice() - 0.5) * 30 * k).toFixed(1)}%)`,
        background: kind < 0.4 ? INK : kind < 0.72 ? "#000" : kind < 0.86 ? "rgba(255,255,255,0.85)"
          : `repeating-linear-gradient(90deg, ${INK} 0 2px, #000 2px ${3 + Math.floor(dice() * 9)}px)`,
        opacity: (0.35 + dice() * 0.65) * (0.45 + 0.55 * f), mixBlendMode: kind < 0.4 && dice() < 0.5 ? "difference" : "normal",
      }} />
    );
  });
  // THE ALARMS: one, then two, then three at the last — each a reading thrown up somewhere and left there a second,
  // before the next takes its turn: a line of where it came from, the alarm spaced wide, a rule drawn under it. Its
  // own dice, from which turn it is, so it holds still between frames.
  const words = Array.from({ length: k < 0.3 ? 1 : k < 0.72 ? 2 : 3 }, (_, i) => {
    const at = t + i * WORD_SECONDS * 0.37, turn = Math.floor(at / WORD_SECONDS), into = (at % WORD_SECONDS) / WORD_SECONDS;
    const own = seeded(turn * 7919 + i * 104729 + 17);
    const solid = own() < 0.3 && f > 0.25, size = 1.1 + 0.4 * f + own() * (1 + 1.4 * k), white = own() < 0.2;
    const ink = solid ? "#000" : white ? "#fff" : INK;
    // (Its lines in their order, a time that has an order to them; the last time, any.)
    const text = stage >= STAGES ? lines[Math.floor(own() * lines.length)] : lines[(turn + i * 2) % lines.length];
    // (Written out a letter at a time in its first tenth; it shudders where it is, and does not go anywhere.)
    const shown = text.slice(0, Math.ceil(text.length * Math.min(1, into / 0.12)));
    return (
      <div key={i} style={{
        position: "absolute", left: `${6 + own() * 46}%`, top: `${clearOf(band, 14 + own() * 72, 14, FOOT).toFixed(1)}%`, whiteSpace: "nowrap", fontFamily: READOUT, textTransform: "uppercase",
        color: ink, background: solid ? INK : "rgba(0,0,0,0.55)", padding: "0.7vw 1.1vw", borderLeft: solid ? "none" : `0.35vw solid ${INK}`,
        boxShadow: solid ? `0 0 ${Math.round(32 * f)}px ${INK}` : "none",
        transform: dice() < 0.3 ? `translate(${((dice() - 0.5) * 10 * k).toFixed(1)}px, ${((dice() - 0.5) * 4 * k).toFixed(1)}px)` : "none",
      }}>
        <div style={{ fontSize: "max(16px, 1.2vw)", fontWeight: 400, letterSpacing: 0, opacity: 0.75, marginBottom: "0.5vw" }}>
          {`${look.tag} ${hex(own() * 0xffff, 4)} // SEC ${hex(own() * 0xff, 2)} // T+${t.toFixed(2)}`}
        </div>
        <div style={{
          fontSize: `${(size * 1.55).toFixed(2)}vw`, fontWeight: 400, letterSpacing: 0, lineHeight: 1.1, minWidth: `${(text.length + 3) * 0.4}em`,
          textShadow: solid ? "none" : `0 0 18px ${INK}`,
        }}>{"> " + shown}<span style={{ opacity: tick % 6 < 3 ? 1 : 0 }}>{"\u2588"}</span></div>
      </div>
    );
  });
  // A BAND, rolling down it as a picture rolls that has lost its hold; and blocks of it gone bad, more as it goes.
  const roll = ((t * (38 + 50 * k)) % 130) - 15;
  const blocks = Array.from({ length: Math.floor(dice() * (2 + 14 * k * k)) }, (_, i) => {
    const w = 2 + Math.floor(dice() * 5) * 2, kind = dice();
    return (
      <div key={i} style={{
        position: "absolute", left: `${Math.floor(dice() * 48) * 2}%`, top: `${Math.floor(dice() * 30) * 3.3}%`, width: `${w}%`, height: `${1.65 * (1 + Math.floor(dice() * 4))}%`,
        background: kind < 0.5 ? INK : kind < 0.8 ? "#000" : "#fff", mixBlendMode: kind < 0.5 ? "difference" : "normal", opacity: 0.5 + dice() * 0.5,
      }} />
    );
  });
  // THE STREAMS, a page at a time: few lines, turned over a couple of times a second.
  const stream = (side: "left" | "right") => {
    const own = seeded(Math.floor(t / STREAM_SECONDS) * 31 + (side === "left" ? 1 : 2));
    return (
      <pre aria-hidden style={{
        position: "absolute", top: "1.5vh", bottom: 0, [side]: "1.2vw", margin: 0, overflow: "hidden", color: INK, opacity: 0.12 * f + 0.4 * k,
        fontFamily: READOUT, fontWeight: 400, fontSize: "max(15px, 1.05vw)", letterSpacing: 0, lineHeight: 1.1, textAlign: side,
      }}>{Array.from({ length: 44 }, () => streamLine(own)).join("\n")}</pre>
    );
  };
  return (
    <>
      {/* What shows through, discoloured; then reddened, more by the second. */}
      <div style={{ position: "absolute", inset: 0, backdropFilter: warp, WebkitBackdropFilter: warp }} />
      <div style={{ position: "absolute", inset: 0, background: `rgba(255, 0, 40, ${(0.02 + 0.12 * f + 0.3 * k * k).toFixed(3)})`, mixBlendMode: "multiply" }} />
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at center, transparent 30%, rgba(0,0,0,${(0.08 + 0.22 * f + 0.65 * k).toFixed(2)}) 100%)` }} />
      {stage >= 3 && stream("left")}
      {stage >= 3 && stream("right")}
      {look.band && <div style={{ opacity: f, position: "absolute", left: 0, right: 0, top: `${roll.toFixed(1)}%`, height: "9%", background: "linear-gradient(180deg, transparent, rgba(255,255,255,0.14) 45%, rgba(255,10,46,0.3) 55%, transparent)", backdropFilter: "brightness(1.5) hue-rotate(-25deg)" }} />}
      {bars}
      {look.blocks && blocks}
      {words}
      <div style={{ ...SCANLINES, backgroundPositionY: `${tick % 3}px`, opacity: 0.1 + 0.3 * f + 0.5 * k }} />
      {/* AT THE LAST, it goes: darker, steadily, to black. */}
      {k > 0.82 && <div style={{ position: "absolute", inset: 0, background: "#000", opacity: Math.min(1, (k - 0.82) * 5.5) }} />}
    </>
  );
}

/**
 * WHAT IS DONE TO THE SCREEN BENEATH, as of the frame, by which way the wall is going and how far gone it is.
 * @see TearKind
 */
function shaken(kind: TearKind, p: number, dice: () => number): { transform: string; filter?: string; origin?: string } {
  const unit = (v: number) => Math.max(0, Math.min(1, v)), ease = (v: number) => { const x = unit(v); return x * x * (3 - 2 * x); };
  switch (kind) {
    case "storm": {
      const k = tornBy(p) * STORM;
      return { transform: dice() < 0.25 * STORM + 0.6 * k ? `translate(${((dice() - 0.5) * 46 * k).toFixed(1)}px, ${((dice() - 0.5) * 18 * k).toFixed(1)}px) skewX(${((dice() - 0.5) * 9 * k).toFixed(2)}deg) scale(${(1 + (dice() - 0.5) * 0.06 * k).toFixed(3)})` : "" };
    }
    // (Switched off as a tube is: to a line, and the line to a dot.)
    case "sweep": {
      const q = unit((p - 0.88) / 0.12);
      if (q <= 0) return { transform: "" };
      return { transform: `scale(${(q < 0.55 ? 1 : Math.max(0, 1 - (q - 0.55) / 0.45)).toFixed(3)}, ${Math.max(0.004, 1 - q / 0.55).toFixed(3)})`, filter: `brightness(${(1 + 0.6 * q).toFixed(2)})` };
    }
    case "brownout": return { transform: "", filter: `brightness(${(1 - 0.4 * p).toFixed(2)})` };
    // (The picture, rolling up out of its frame; skewed as it goes, and going dim.)
    case "roll": return { transform: `translateY(${(-rollAt(p) * window.innerHeight).toFixed(0)}px) skewX(${((dice() - 0.5) * 7 * p).toFixed(2)}deg)`, filter: `brightness(${(1 - 0.6 * ease((p - 0.72) / 0.22)).toFixed(2)})` };
    case "rot": return { transform: "", filter: `saturate(${(1 - 0.7 * p).toFixed(2)}) hue-rotate(${(-30 * p).toFixed(0)}deg)` };
    // (Leaning toward it; then dragged to where it is, turning, and gone into it.)
    case "pull": {
      const lean = Math.min(1, p / 0.2), q = ease((p - 0.2) / 0.72);
      return { origin: "76% 47%", transform: `translateX(${((dice() - 0.5) * 6 * lean).toFixed(1)}px) skewX(${(-5 * lean * (1 - q)).toFixed(2)}deg) scale(${(1 - 0.97 * q).toFixed(3)}) rotate(${(55 * q * q).toFixed(1)}deg)`, filter: q > 0 ? `blur(${(2.5 * q).toFixed(1)}px)` : "" };
    }
    // (Hung by four anchors: it sags as each goes, and when the last has, it drops.)
    case "fall": {
      const gone = ANCHORS_GO.filter((x) => p >= x).length, q = unit((p - 0.56) / 0.36), sag = [0, 0.7, -1.3, 2.1, -3][gone];
      return { transform: `translateY(${(gone * 5 + q * q * 118 * (window.innerHeight / 100)).toFixed(0)}px) rotate(${(sag - 11 * q).toFixed(2)}deg)` };
    }
    // (Nothing is done to it. The colour goes out of it, and the light.)
    case "open": return { transform: "", filter: `grayscale(${Math.min(1, p * 2.5).toFixed(2)}) brightness(${(1 - 0.6 * ease(p / 0.7)).toFixed(2)})` };
    default: return { transform: "" };
  }
}

/**
 * THE AI, over all of it and none of it the machine's alarms: its own line, its own colour, in the middle of the
 * screen — asking, then telling, then past either. Written out as it is said. And under what it says, what it is
 * said WITH: the AI runs on what is behind the wall, and the panel says so, and how much of the message is whose.
 * When a line has been said and read, it is written over from the left in red — the words the two have in common
 * left as they were — and the panel is its for as long as that line stands. @see aiParts
 */
function AiPanel({ warns, heard, tick, stage }: { warns: readonly string[] | null; /** How far through its seconds it is, 0 to 1; under 0, not yet. @see AI_SECONDS */ heard: number; tick: number; stage: number }) {
  const told = warns && warns.length > 0 && heard >= 0 ? lineAt(warns, heard) : null;
  if (!told || !warns) return null;
  const { ai, its, same } = aiParts(warns[told.i]);
  // (Said in the first part of its time; if it is to be taken, read, and then taken, and that read too.)
  const typed = Math.min(1, told.into / (its ? 0.18 : 0.3)), over = its ? Math.min(1, Math.max(0, (told.into - 0.42) / 0.16)) : 0;
  const said = ai.slice(0, Math.ceil(ai.length * typed)), n = its ? Math.ceil(Math.max(ai.length, its.length) * over) : 0;
  const share = over > 0 ? 0 : aiShare(stage), edge = over > 0 ? RED : `color-mix(in srgb, ${AI} ${share}%, ${RED})`, lit = tick % 6 < 3;
  const small = { fontSize: "max(16px, 1.2vw)", fontWeight: 400, letterSpacing: 0, textTransform: "uppercase" } as const;
  return (
    <div data-breach-ai style={{
      position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", maxWidth: "92vw", fontFamily: READOUT, textAlign: "center", zIndex: 3,
      color: AI, background: "rgba(8,4,16,0.94)", border: `1px solid ${edge}`, boxShadow: `0 0 0 100vmax rgba(8,4,16,0.3), 0 0 44px color-mix(in srgb, ${edge} 55%, transparent)`,
    }}>
      <div style={{ ...small, display: "flex", justifyContent: "space-between", gap: "4ch", padding: "0.5vw 1.2vw", borderBottom: `1px solid ${edge}`, whiteSpace: "pre" }}>
        <span>
          <span style={over > 0 ? { textDecoration: "line-through", opacity: 0.5 } : { opacity: 0.85 }}>The company's AI</span>
          {over > 0 && <span style={{ color: RED }}>{"  IT"}</span>}
          <span style={{ opacity: 0.85 }}>{" // to you"}</span>
        </span>
        <span style={{ color: stage >= 4 || over > 0 ? RED : AI, opacity: stage >= 4 || over > 0 ? 1 : 0.7 }}>{`RUNS ON: ${aiRunsOn(stage)}`}</span>
      </div>
      <div style={{ padding: "1.2vw 2.4vw", fontSize: "max(30px, 3.2vw)", fontWeight: 400, letterSpacing: 0, lineHeight: 1.25, textShadow: `0 0 14px ${AI}` }}>
        <span style={{ position: "relative", display: "inline-block", textAlign: "left", whiteSpace: "pre" }}>
          <span aria-hidden style={{ visibility: "hidden" }}>{"> " + (its && its.length > ai.length ? its : ai) + "█"}</span>
          <span data-breach-ai-line style={{ position: "absolute", left: 0, top: 0 }}>
            <span style={over > 0 ? { color: RED, textShadow: `0 0 14px ${RED}` } : undefined}>{"> "}</span>
            {its && n > 0 ? (
              <>
                {/* What it has made of the line so far: its own words in red, the ones they share left alone. */}
                {[...its.slice(0, n)].map((ch, i) => (same[i] ? ch : <span key={i} style={{ color: RED, textShadow: `0 0 14px ${RED}` }}>{ch}</span>))}
                {over < 1 && <span style={{ color: "#fff", textShadow: `0 0 14px ${RED}` }}>{"█"}</span>}
                <span style={{ opacity: 0.35, textShadow: "none" }}>{over < 1 ? ai.slice(n + 1) : ""}</span>
              </>
            ) : <>{said}<span style={{ opacity: lit ? 1 : 0 }}>{"█"}</span></>}
          </span>
        </span>
      </div>
      {/* WHOSE THE MESSAGE IS: a bar of it, the AI's share from the left and the rest not. */}
      <div style={{ ...small, display: "flex", alignItems: "center", gap: "2ch", padding: "0.4vw 1.2vw", borderTop: `1px solid ${edge}`, whiteSpace: "pre" }}>
        <span style={{ opacity: 0.85 }}>{`THE AI ${String(share).padStart(3, " ")}%`}</span>
        <span style={{ flex: 1, height: "0.5vw", minHeight: 6, background: RED, position: "relative" }}><span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${share}%`, background: AI }} /></span>
        <span style={{ color: RED }}>{`IT ${String(100 - share).padStart(3, " ")}%`}</span>
      </div>
    </div>
  );
}

/**
 * WHAT IS LEFT OF THE WALL, counted down where it can be watched: from what the last time left of it to what this
 * one will, a tenth lower — and none, the tenth time.
 */
function Meter({ stage, done, ink, dice, tick }: { stage: number; done: number; ink: string; dice: () => number; tick: number }) {
  const left = Math.max(0, Math.round(containmentLeft(stage - 1) - (containmentLeft(stage - 1) - containmentLeft(stage)) * done - (dice() < 0.3 ? dice() * 3 : 0)));
  const cells = 28, lit = Math.round((left / 100) * cells);
  return (
    <div style={{
      position: "absolute", left: "50%", bottom: "7vh", transform: "translateX(-50%)", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase", zIndex: 2,
      color: left < 35 && tick % 4 < 2 ? "#fff" : ink, background: "rgba(0,0,0,0.8)", padding: "0.6vw 1vw", textAlign: "center", textShadow: `0 0 14px ${ink}`,
    }}>
      <div style={{ fontSize: "max(16px, 1.2vw)", fontWeight: 400, letterSpacing: 0, marginBottom: "0.4vw" }}>{`BREACH ${String(stage).padStart(2, "0")}/${STAGES} // CONTAINMENT ${String(left).padStart(3, " ")}%`}</div>
      <div style={{ fontSize: "max(16px, 1.25vw)", fontWeight: 400, letterSpacing: 0, lineHeight: 1 }}>{"\u2588".repeat(lit) + "\u2591".repeat(cells - lit)}</div>
    </div>
  );
}

/**
 * A LINE BEING TYPED, where its place is kept: the whole of it is laid out unseen from the first letter, and what
 * has been typed is written over the front of that — so a line set in the middle of the screen stays where it is
 * as it grows, and no word is ever moved by the ones that come after it.
 */
function Typed({ full, said, lit }: { full: string; said: string; lit: boolean }) {
  return (
    <span style={{ position: "relative", display: "inline-block", textAlign: "left", whiteSpace: "pre" }}>
      <span aria-hidden style={{ visibility: "hidden" }}>{"> " + full + "\u2588"}</span>
      <span style={{ position: "absolute", left: 0, top: 0 }}>{"> " + said}<span style={{ opacity: lit ? 1 : 0 }}>{"\u2588"}</span></span>
    </span>
  );
}

/**
 * WHAT IS SEEN WHEN IT IS DOWN, on black: a scene, a different one each time, drawn again every frame in characters
 * that fill the screen — and under it the little it says. Quiet: it comes up out of the dark slowly, nothing in it is
 * thrown about, and nothing flashes. @see sceneFrame
 */
function Face({ t, of, stage, dice, look, tick, heard, known, name }: {
  t: number; of: number; stage: number; dice: () => number; look: { x: number; y: number }; name: string | null; tick: number;
  /** Whether the company's AI is still there to be heard. */ heard: boolean;
  /** What it can see of whoever is looking. */ known: Known;
}) {
  const k = Math.min(1, t / of), last = stage >= STAGES;
  const ease = (v: number) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
  // THE LAST TIME, in its parts. THE DARK: nothing, and the keeper still talking. FAR: it, a long way off. NOTICED: it
  // stops, and turns. THROUGH: it comes, and does not stop at the glass. And then it only looks, until the screen is
  // let go.
  const dark = last && t < DARK_SECONDS, awake = last && k >= NOTICES_AT, come = last ? ease((k - COMES_AT) / (1 - COMES_AT)) : 0, only = last && t >= of;
  const rows = sceneFrame({ stage, t, of, look, dice });
  // WHAT IT SAYS, under it: written out a letter at a time, then left to be read.
  const line = spokenAt(stage, k, name, known);
  const said = line ? line.text.slice(0, Math.ceil(line.text.length * Math.min(1, line.into / 0.3))) : "";
  // THE KEEPER, the last time, while there is one: its own colour, small, at the foot of the dark — and gone, mid-word.
  const keeper = last && heard ? keeperAt(k) : null;
  const kept = keeper ? keeper.text.slice(0, Math.ceil(keeper.text.length * Math.min(1, keeper.into / 0.3))) : "";
  const eaten = keeper?.last && keeper.into > 0.7;
  const held = containmentLeft(stage);
  // Where the eyes open on the menu, when it is given back.
  const places = useMemo(() => {
    const own = seeded(stage * 7741 + 5);
    return Array.from({ length: 64 }, () => ({ x: own() * 94 + 2, y: own() * 90 + 4, size: 16 + own() * 26 }));
  }, [stage]);
  // THE MENU, GIVEN BACK: nothing over it at all, for a moment. Then eyes open on it, one after another; it says
  // that it came too; and it goes dark from the edges in, back to where it was.
  if (last && line?.text === RETURN_SAYS) {
    const into = line.into, eyes = Math.floor(places.length * ease((into - 0.2) / 0.6)), says = RETURN_SAYS.slice(0, Math.ceil(RETURN_SAYS.length * Math.min(1, Math.max(0, into - RETURN_SPEAKS) / 0.12)));
    return (
      <div data-breach-act="returned" style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at center, rgba(0,0,0,${(0.5 * ease((into - 0.3) / 0.5) + 0.5 * ease((into - 0.86) / 0.13)).toFixed(2)}) 0%, rgba(0,0,0,${Math.min(1, 0.97 * ease((into - 0.25) / 0.6) + ease((into - 0.86) / 0.13)).toFixed(2)}) 100%)` }} />
        {places.slice(0, eyes).map((e, i) => (
          <span key={i} data-breach-eye aria-hidden style={{ position: "absolute", left: `${e.x}%`, top: `${e.y}%`, fontFamily: READOUT, fontSize: `${e.size.toFixed(0)}px`, lineHeight: 1, whiteSpace: "pre", color: RED, textShadow: `0 0 10px ${RED}, 0 0 3px #000` }}>
            {i === eyes - 1 ? "(-)" : "(o)"}
          </span>
        ))}
        {into >= RETURN_SPEAKS && (
          <div data-breach-says style={{ position: "absolute", top: "50%", left: 0, right: 0, translate: "0 -50%", textAlign: "center", whiteSpace: "pre", fontFamily: READOUT, fontSize: "5.2vw", color: "#fff", textShadow: `0 0 26px ${RED}, 0 0 4px #000, 0 0 8px #000` }}>
            <span style={{ background: "rgba(0,0,0,0.8)", padding: "0.3vw 1.4vw" }}><Typed full={RETURN_SAYS} said={says} lit={tick % 6 < 3} /></span>
          </div>
        )}
      </div>
    );
  }
  const margin = only || dark || (last && !awake) ? null : marginAt(stage, t);
  // (Up out of the dark, and back into it before the cut: slowly, both.)
  const shows = ease(t / 2.2) * (last ? 1 : 1 - 0.85 * ease((k - 0.95) / 0.05));
  return (
    <div data-breach-act={!last ? "seen" : dark ? "dark" : !awake ? "far" : only ? "looking" : come > 0 ? "through" : k < TURNED_BY ? "noticed" : "seen"}
      style={{ position: "absolute", inset: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: "#000" }}>
      <pre data-breach-face style={{
        margin: 0, opacity: shows, fontFamily: MONO, fontWeight: 700, letterSpacing: 0, lineHeight: 1, whiteSpace: "pre",
        // (As many characters as it is wide, each six tenths as wide as it is tall; and no taller than the screen.)
        fontSize: `min(${(100 / (SCENE_W * 0.602)).toFixed(3)}vw, ${(100 / SCENE_H).toFixed(3)}vh)`,
        color: RED, textShadow: `1px 0 rgba(0,229,255,0.35), -1px 0 ${RED}, 0 0 8px rgba(255,10,46,0.7)`,
      }}>{rows.join("\n")}</pre>
      <div style={{ ...SCANLINES, opacity: 0.45 }} />
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.85) 100%)", pointerEvents: "none" }} />
      {!only && !dark && (
        <div style={{ position: "absolute", top: "1.6vh", left: 0, right: 0, textAlign: "center", fontFamily: READOUT, fontSize: "max(16px, 1.2vw)", color: RED, opacity: 0.6 * shows, textShadow: `0 0 12px ${RED}` }}>
          {`BREACH ${String(stage).padStart(2, "0")}/${STAGES} // CONTAINMENT ${held}% // ${!last ? (held <= 30 ? "FAILING" : "HOLDING") : come > 0 ? "ENTITY BREACHED" : awake ? "IT HAS SEEN YOU" : "FAILED"}`}
        </div>
      )}
      {/* A LINE IN THE DARK beside it: dim, slow to come and slow to go. */}
      {margin && stage >= 7 && (
        <div data-breach-margin aria-hidden style={{
          position: "absolute", left: `${margin.x}%`, top: `${margin.y}%`, translate: margin.x > 50 ? "-100% 0" : "0 0", whiteSpace: "pre", fontFamily: READOUT, fontSize: "max(20px, 1.9vw)", lineHeight: 1,
          color: RED, opacity: 0.5 * margin.shows, filter: `blur(${((1 - margin.shows) * 3).toFixed(1)}px)`, textShadow: `0 0 12px ${RED}, 0 0 4px #000`,
        }}>{margin.text}</div>
      )}
      {keeper && (
        <div data-breach-keeper style={{
          position: "absolute", bottom: "16vh", left: 0, right: 0, textAlign: "center", whiteSpace: "pre", fontFamily: READOUT, fontSize: "max(22px, 2vw)",
          color: eaten ? RED : AI, opacity: 0.85, textShadow: `0 0 14px ${eaten ? RED : AI}, 0 0 4px #000`,
        }}>
          <div style={{ fontSize: "max(15px, 1.1vw)", opacity: 0.7, marginBottom: "0.5vw", textTransform: "uppercase" }}>The company's AI</div>
          <Typed full={keeper.text} said={eaten ? [...kept].map((c, i) => (c !== " " && (i * 7 + Math.floor(t * 3)) % 5 < 2 ? "\u2591\u2592\u2593\u2588"[(i + Math.floor(t * 3)) % 4] : c)).join("") : kept} lit={tick % 6 < 3} />
        </div>
      )}
      {line && (
        <div data-breach-says style={{
          position: "absolute", bottom: "7vh", left: 0, right: 0, textAlign: "center", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase",
          fontSize: "max(26px, 2.7vw)", color: "#fff", textShadow: `0 0 16px ${RED}, 0 0 3px #000, 0 0 6px #000`,
        }}><span style={{ background: "rgba(0,0,0,0.78)", padding: "0.2vw 1vw" }}><Typed full={line.text} said={said} lit={tick % 6 < 3} /></span></div>
      )}
    </div>
  );
}

/**
 * PRESSED AGAIN, when there is no wall left to bring down: not the whole of it over again. The screen goes, it is
 * there — as it was left, looking — it says one thing, and the screen is given back. @see againSay
 */
export function WallAfter({ line, name = null, onDone }: { /** What it says. */ line: string; name?: string | null; onDone: () => void }) {
  const [tick, setTick] = useState(0);
  const [t, setT] = useState(0);
  const pointer = useRef({ x: 0, y: 0 });
  const [look, setLook] = useState({ x: 0, y: 0 });
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const shown = againSeconds(line), face = faceSeconds(STAGES);
  useEffect(() => {
    const start = performance.now();
    hushSwells(); breachSfx("cut", 0.6); breachSfx("after", 1, shown);
    const id = window.setInterval(() => {
      const gone = (performance.now() - start) / 1000;
      if (gone >= shown + BREACH_SEQUENCE.snap) { window.clearInterval(id); done.current(); return; }
      setTick((n) => n + 1); setT(gone); setLook(pointer.current);
    }, TICK_MS);
    const move = (e: PointerEvent) => { pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 }; };
    // (Escape ends it; a key held with another, or one of the function keys, is not its to take.)
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") done.current(); if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return; e.stopPropagation(); e.preventDefault(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("keydown", key, true);
    return () => { window.clearInterval(id); hushSwells(); window.removeEventListener("pointermove", move); window.removeEventListener("keydown", key, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const speaks = t >= 0.9 && t < shown, snap = t >= shown;
  useEffect(() => { if (speaks) breachSfx("voice", 1, line.length); }, [speaks, line]);
  useEffect(() => { if (snap) { hushSwells(); breachSfx("snap", 0.6); } }, [snap]);
  const said = line.slice(0, Math.ceil(line.length * Math.min(1, Math.max(0, t - 0.9) / 0.7)));
  return createPortal(
    <div data-breach="again" role="presentation" style={{ position: "fixed", inset: 0, zIndex: 9999, overflow: "hidden", cursor: "none", fontFamily: MONO, userSelect: "none", background: snap ? "transparent" : "#000" }}>
      {!snap && <Face t={face + t} of={face} stage={STAGES} dice={seeded(tick * 2654435761 + 11)} look={look} name={name} tick={tick} heard={false} known={{}} />}
      {speaks && (
        <div data-breach-says style={{ position: "absolute", bottom: "8vh", left: 0, right: 0, textAlign: "center", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase", fontSize: "3.2vw", color: "#fff", textShadow: `0 0 22px ${RED}, 0 0 3px #000, 0 0 6px #000` }}>
          <span style={{ background: "rgba(0,0,0,0.72)", padding: "0.2vw 1vw" }}><Typed full={line} said={said} lit={tick % 6 < 3} /></span>
        </div>
      )}
      {snap && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: 0.22, animation: `ui-fade-in ${BREACH_SEQUENCE.snap}s ease-out reverse both` }} />}
    </div>,
    document.body,
  );
}

/**
 * THE TEARING, BUILT: what each press of the logo short of the last lays over the screen, and leaves there. Not a
 * thing that plays — a thing that is put together, a press a part, each part arriving with a flicker and then
 * staying where it was put:
 *
 *   the first    lines across the screen, a tint, a bar or two, and a reading thrown up;
 *   the second   more bars, a second reading, and what is left of the wall, counted;
 *   the third    addresses streaming down both sides, blocks of the picture gone, a third reading;
 *   the fourth   a band rolling down it, the thick bars, the last reading, and the dark closing in.
 *
 * Where each goes is settled by which time this is and which press, so the same press puts the same thing in the
 * same place; how much of it, by how hard this time tears. None of it is ever over the logo, and every click goes
 * through it. Let alone, it is taken down. The last press is the tearing proper. @see WallBreach, useClear
 */
export function BreachBuild({ level, of, stage, keep, gone = false }: {
  /** Presses so far, and the press that brings it down. */
  level: number; of: number;
  /** Which time this will be: how much each press lays on, what it says, in what colour. @see tearForce, tearLook */
  stage: number;
  /** What is never covered: the logo. */
  keep?: RefObject<HTMLElement | null>;
  /** Nothing is left of the wall: it says so. */
  gone?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const clear = useClear(keep, root);
  const band = clear?.band ?? null;
  // A slow clock: for the cursor, the stream's pages, the band's roll, and a part's flicker as it arrives.
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  // When each press landed: its parts flicker for a moment after.
  const landed = useRef<number[]>([]);
  useEffect(() => { landed.current[level] = performance.now(); }, [level]);

  const f = tearForce(stage), look = tearLook(stage), lines = tearLines(stage), INK = look.ink;
  // How much a press lays on: a little, the first time the wall comes down; all of it, the last.
  const much = 0.3 + 0.7 * f;
  const presses = Math.max(1, of - 1), far = Math.min(1, level / presses);

  // THE PARTS, each press's: settled once, by which time and which press.
  const parts = useMemo(() => Array.from({ length: presses }, (_, i) => {
    const c = i + 1, own = seeded(stage * 9973 + c * 131 + 7);
    const bars = Array.from({ length: 1 + Math.round(c * (0.4 + 1.6 * much)) }, () => {
      const thick = c >= 4 && own() < 0.5, h = thick ? 2 + own() * 6 * much : 0.25 + own() * (0.6 + 1.6 * much), wide = own() < 0.55, kind = own();
      return { top: clearOf(band, own() * 100, h), h, left: wide ? 0 : own() * 65, width: wide ? 100 : 12 + own() * 45, kind, shift: (own() - 0.5) * 8 * much, opacity: (0.3 + own() * 0.5) * (0.5 + 0.5 * much) };
    });
    const blocks = c < 3 ? [] : Array.from({ length: Math.round((c - 2) * (2 + 7 * much)) }, () => {
      const h = 1.65 * (1 + Math.floor(own() * 3)), kind = own();
      return { top: clearOf(band, Math.floor(own() * 30) * 3.3, h, FOOT), h, left: Math.floor(own() * 48) * 2, width: 2 + Math.floor(own() * 4) * 2, kind, opacity: 0.4 + own() * 0.5 };
    });
    const reading = { left: 5 + own() * 48, top: clearOf(band, 10 + own() * 76, 14, FOOT), code: Math.floor(own() * 0xffff), sec: Math.floor(own() * 0xff), solid: c >= 3 && f > 0.25 && own() < 0.6, size: 1.6 + 0.5 * f + 0.25 * c };
    return { c, bars, blocks, reading };
  }), [presses, stage, much, f, band]);

  const tick = Math.floor(now / TICK_MS);
  // (A part just laid: there and not there for a third of a second, and knocked sideways.)
  const arriving = (c: number): CSSProperties => {
    const age = now - (landed.current[c] ?? 0);
    return age > 320 ? {} : { opacity: tick % 2 ? 1 : 0.15, translate: `${tick % 2 ? 6 : -9}px 0` };
  };
  const left = containmentLeft(stage - 1), cells = 28, lit = Math.round((left / 100) * cells);
  const page = seeded(Math.floor(now / 900) * 31 + stage);
  const stream = (side: "left" | "right") => (
    <pre style={{
      position: "absolute", top: "1.5vh", bottom: 0, [side]: "1.2vw", margin: 0, overflow: "hidden", color: INK, opacity: (0.1 + 0.22 * much) * (level >= 4 ? 1.4 : 1),
      fontFamily: READOUT, fontWeight: 400, fontSize: "max(15px, 1.05vw)", letterSpacing: 0, lineHeight: 1.1, textAlign: side, ...arriving(3),
    }}>{Array.from({ length: 44 }, () => streamLine(page)).join("\n")}</pre>
  );

  // THE WAY THE WALL WILL GO THIS TIME, begun: each way has its own lead-up, and only the storm's is the one below.
  const kind = tearKind(stage);
  if (kind !== "storm") return (
    <div ref={root} data-breach-build={level} aria-hidden style={{ position: "absolute", inset: 0, zIndex: 400, overflow: "hidden", pointerEvents: "none", userSelect: "none" }}>
      <Omen kind={kind} level={level} of={of} tick={tick} stage={stage} ink={INK} w={window.innerWidth} h={window.innerHeight} logo={clear?.box ?? null} fresh={now - (landed.current[level] ?? 0) < 320} />
      {level >= 2 && (
        <div style={{ position: "absolute", left: "50%", bottom: "7vh", translate: "-50% 0", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase", textAlign: "center", color: INK, background: "rgba(0,0,0,0.9)", padding: "0.6vw 1vw", textShadow: `0 0 14px ${INK}` }}>
          <div style={{ fontSize: "max(16px, 1.2vw)", marginBottom: "0.4vw" }}>{gone ? `CONTAINMENT   0% // ENTITY BREACHED` : `BREACH ${String(stage).padStart(2, "0")}/${STAGES} // CONTAINMENT ${String(left).padStart(3, " ")}% // ${level >= presses ? "ONE MORE" : "HOLDING"}`}</div>
          <div style={{ fontSize: "max(16px, 1.25vw)", lineHeight: 1 }}>{gone ? "\u2591".repeat(cells) : "\u2588".repeat(lit) + "\u2591".repeat(cells - lit)}</div>
        </div>
      )}
    </div>
  );

  return (
    <div ref={root} data-breach-build={level} aria-hidden
      style={{ position: "absolute", inset: 0, zIndex: 400, overflow: "hidden", pointerEvents: "none", userSelect: "none", clipPath: clear?.clip }}>
      {/* What is under all of it, deeper a press: the tint, the dark at the edges, the lines. */}
      <div style={{ position: "absolute", inset: 0, background: `rgba(255, 0, 40, ${(0.14 * far * much).toFixed(3)})`, mixBlendMode: "multiply" }} />
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,${((level >= 4 ? 0.55 : 0.3) * far * much).toFixed(2)}) 100%)` }} />
      {level >= 3 && stream("left")}
      {level >= 3 && stream("right")}
      {level >= 4 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: `${(((now / 1000) * 34) % 130 - 15).toFixed(1)}%`, height: "9%", opacity: much,
          background: "linear-gradient(180deg, transparent, rgba(255,255,255,0.14) 45%, rgba(255,10,46,0.3) 55%, transparent)", ...arriving(4) }} />
      )}
      {parts.filter((p) => p.c <= level).map((p) => (
        <div key={p.c} data-breach-part={p.c} style={{ position: "absolute", inset: 0, ...arriving(p.c) }}>
          {p.bars.map((b, i) => (
            <div key={i} style={{
              position: "absolute", top: `${b.top.toFixed(2)}%`, height: `${b.h.toFixed(2)}%`, left: `${b.left}%`, width: `${b.width}%`, translate: `${b.shift.toFixed(1)}% 0`, opacity: b.opacity,
              background: b.kind < 0.45 ? INK : b.kind < 0.75 ? "#000" : b.kind < 0.88 ? "rgba(255,255,255,0.8)" : `repeating-linear-gradient(90deg, ${INK} 0 2px, #000 2px 6px)`,
            }} />
          ))}
          {p.blocks.map((b, i) => (
            <div key={i} style={{
              position: "absolute", top: `${b.top.toFixed(2)}%`, height: `${b.h}%`, left: `${b.left}%`, width: `${b.width}%`, opacity: b.opacity,
              background: b.kind < 0.5 ? INK : b.kind < 0.8 ? "#000" : "#fff", mixBlendMode: b.kind < 0.5 ? "difference" : "normal",
            }} />
          ))}
          <div style={{
            position: "absolute", left: `${p.reading.left.toFixed(1)}%`, top: `${p.reading.top.toFixed(1)}%`, whiteSpace: "nowrap", fontFamily: READOUT, textTransform: "uppercase",
            color: p.reading.solid ? "#000" : INK, background: p.reading.solid ? INK : "rgba(0,0,0,0.6)", padding: "0.7vw 1.1vw", borderLeft: p.reading.solid ? "none" : `0.35vw solid ${INK}`,
            boxShadow: p.reading.solid ? `0 0 ${Math.round(28 * f)}px ${INK}` : "none",
          }}>
            <div style={{ fontSize: "max(16px, 1.2vw)", opacity: 0.75, marginBottom: "0.4vw" }}>{`${look.tag} ${hex(p.reading.code, 4)} // SEC ${hex(p.reading.sec, 2)} // PRESS ${p.c}/${of}`}</div>
            <div style={{ fontSize: `${p.reading.size.toFixed(2)}vw`, lineHeight: 1.1, textShadow: p.reading.solid ? "none" : `0 0 16px ${INK}` }}>
              {"> " + lines[(p.c - 1) % lines.length]}{p.c === level && <span style={{ opacity: tick % 6 < 3 ? 1 : 0 }}>{"\u2588"}</span>}
            </div>
          </div>
        </div>
      ))}
      {level >= 2 && (
        <div style={{
          position: "absolute", left: "50%", bottom: "7vh", translate: "-50% 0", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase", textAlign: "center",
          color: INK, background: "rgba(0,0,0,0.9)", padding: "0.6vw 1vw", textShadow: `0 0 14px ${INK}`, ...arriving(2),
        }}>
          <div style={{ fontSize: "max(16px, 1.2vw)", marginBottom: "0.4vw" }}>{`BREACH ${String(stage).padStart(2, "0")}/${STAGES} // CONTAINMENT ${String(left).padStart(3, " ")}% // ${level >= presses ? "ONE MORE" : "HOLDING"}`}</div>
          <div style={{ fontSize: "max(16px, 1.25vw)", lineHeight: 1 }}>{"\u2588".repeat(lit) + "\u2591".repeat(cells - lit)}</div>
        </div>
      )}
      <div style={{ ...SCANLINES, opacity: (0.08 + 0.5 * far) * (0.4 + 0.6 * much) }} />
    </div>
  );
}
