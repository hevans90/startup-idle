/**
 * THE WALL, COMING DOWN: what poking the logo too often lets through. Three parts, some eight seconds:
 *
 *   torn   the screen as it was, shaken and discoloured, under bars, static, streams of addresses and alarms thrown
 *          across it, worse by the second;
 *   face   a cut to black, and what was behind it: something alive, in characters, adrift and looking elsewhere —
 *          which notices, turns, and looks straight out, torn as it is looked at;
 *   snap   a flash, and the menu as if nothing had happened.
 *
 * IN THE GAME, as a seal goes, it does one thing more: before the scene ends it turns to whoever is there, the
 * clock of the breach stops, and it TALKS — of the run that broke the seal, to be answered. @see BreachTalk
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
import { BREACH_SEQUENCE, aiSeconds, lineAt, COMES_AT, DARK_SECONDS, TURNED_BY, keeperAt, type Known, NOTICES_AT, STAGES, containmentLeft, faceSeconds, lingerSeconds, RETURN_SAYS, marginAt, saysOf, seeded, spokenAt, stageDepth, tearFor, tearForce, tearShown, tearLook, tearKind, againSeconds, type TearKind } from "../home/breach-art";
import { CLOSES_AT, Ending, MERGED_AT, Omen } from "./home-breach-ends";
import { aiParts, aiRunsOn, aiShare } from "../home/home-haunt";
import { TEAR_BEATS } from "../home/breach-manifest";
import { SCENE_H, SCENE_W, sceneFrame } from "../home/breach-scenes";
import type { BreachRead } from "../game/breach-talk";
import { BreachTalk } from "./breach-talk";
import { holdRender } from "../world/render-hold";

import "@fontsource/vt323/latin-400.css";

const RED = "#ff0a2e";
/** A thing passed, that should not have been: the one use of it. @see Ending */
const GOOD = "#3dff8a";
/**
 * HOW FAR GONE IT IS, of all a time's tearing can be: the presses of the logo take it most of the way, a share each,
 * and the last press — the tearing proper — takes it from there to the whole. One thing, worsening; not a warning
 * and then the thing warned of. @see BreachBuild, WallBreach
 */
const BUILT = 0.6;
const tornBy = (done: number) => BUILT + (1 - BUILT) * Math.min(1, Math.max(0, done));
// The company's AI, in its own colour: the one thing here that is on the player's side.
// (Its own violet, and not the theme's: all of this is on the dark, whatever the menu is on, and the light theme's is too deep to read there.)
const AI = "#b48cff";
const TICK_MS = 66;
// NOTHING HERE BLINKS FAST. A cursor, a part just laid, a count that is low: each is on for four frames and off for
// four — under twice a second — or slower. Between three and thirty times a second is what is warned against, at any
// size, and none of this is.
/** The seconds the question stands answered, as the wall begins to go. */
const APPROVED_SECONDS = 1.6;
/** The time from which what it says is under its own three notes. @see breachSfx */
const SIGNS_FROM = 3;
/** The time the panel of the AI first says that what it runs on is it. @see aiRunsOn */
const ADMITS_IT = 7;
/** The seconds Space is held to skip a time already watched. */
const SKIP_SECONDS = 0.8;
/** How far through its time behind the wall it turns and talks: its own lines all but said; the last time, when it has come through and only looks. @see BreachTalk */
const talksAt = (stage: number) => (stage >= STAGES ? 1 : 0.93);
/** How far into the menu given back it speaks: the quiet first, and the eyes. */
const RETURN_SPEAKS = 0.52;
// One face for all of it, the game's own: every character the same width, so nothing it writes reflows as it changes.
const MONO = "'Space Mono', 'Share Tech Mono', 'Cascadia Mono', Consolas, Menlo, monospace";
// What everything here is written in: a terminal's own face — one weight, every letter in its cell, nothing spaced out
// or set light to look designed. A machine printing what is happening to it.
const READOUT = "'VT323', 'Share Tech Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace";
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
export function WallBreach({ shake, keep, name = null, stage = STAGES, warns = null, seen = false, talk = null, onSaid, onDone }: {
  /** THE RUN that broke the seal: given, it talks of it before the scene ends, and is answered. @see BreachTalk */
  talk?: BreachRead | null;
  /** The replies made to it so far, each time one is. */
  onSaid?: (picks: string[]) => void;
  /** This time has been watched through before, on this machine: it may be skipped, and says how. Escape ends it any time. */
  seen?: boolean;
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
  // How far a skip has been held, 0 to 1.
  const [skip, setSkip] = useState(0);
  const start = useRef<number | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  // Where it looks, as of the frame: the pointer's place, read when the frame is counted.
  const [look, setLook] = useState({ x: 0, y: 0 });
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  // THE TALK: not yet, on — the clock stopped on the scene — or over. The time it took is not the scene's. @see BreachTalk
  const [talking, setTalking] = useState<"before" | "on" | "over">(talk ? "before" : "over");
  const stopped = useRef<number | null>(null), lost = useRef(0);
  const clock = () => (stopped.current ?? performance.now()) - (start.current ?? 0) - lost.current;

  useEffect(() => {
    start.current = performance.now();
    const whole = (tearFor(stage, warns) + faceSeconds(stage) + lingerSeconds(stage) + BREACH_SEQUENCE.snap) * 1000;
    const id = window.setInterval(() => {
      if (clock() >= whole) { window.clearInterval(id); done.current(); return; }
      setTick((n) => n + 1);
      setT(clock() / 1000);
      setLook(pointer.current);
    }, TICK_MS);
    const move = (e: PointerEvent) => { pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 }; };
    // (Space held, a time already watched: it is skipped. Let go of early, it is not.)
    let held = 0, since = 0;
    const letGo = () => { window.clearInterval(held); held = 0; setSkip(0); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") done.current();
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
      e.stopPropagation(); e.preventDefault();
      // (While it talks, Space is an answer to it, and not a skip.)
      if (seen && e.key === " " && !e.repeat && !held && stopped.current == null) {
        since = performance.now();
        held = window.setInterval(() => { const f = (performance.now() - since) / (SKIP_SECONDS * 1000); if (f >= 1) { letGo(); done.current(); } else setSkip(f); }, 50);
      }
    };
    const keyUp = (e: KeyboardEvent) => { if (e.key === " ") letGo(); };
    window.addEventListener("keyup", keyUp, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("keydown", key, true);
    return () => { window.clearInterval(id); window.clearInterval(held); window.removeEventListener("pointermove", move); window.removeEventListener("keydown", key, true); window.removeEventListener("keyup", keyUp, true); };
    // (The time it is does not change while it is shown.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (What it does is paced by `face`; the last time it is left on screen a while longer, done and looking.)
  const face = faceSeconds(stage), shown = face + lingerSeconds(stage), depth = stageDepth(stage);
  // How hard it tears, and for how long: hardly and briefly the first time, all of it the last. @see tearForce
  const force = tearForce(stage), heardFor = aiSeconds(warns), tear = tearFor(stage, warns), kind = tearKind(stage);
  const phase = t < tear ? "tear" : t < tear + shown ? "face" : "snap";

  // THE SCREEN BENEATH, and what is done to it while the wall goes: thrown about, switched off, dragged away, let
  // fall, drained — by which way it goes this time. As it was at the cut. @see shaken
  useEffect(() => {
    const el = shake.current;
    if (!el) return;
    const reset = () => { el.style.transform = ""; el.style.filter = ""; el.style.transformOrigin = ""; };
    if (phase !== "tear") { reset(); return; }
    const pose = shaken(kind, t / tear);
    el.style.transform = pose.transform; el.style.filter = pose.filter ?? "";
    return reset;
  }, [shake, phase, tick, t, tear, kind]);

  // ALL OF IT, HEARD. The tearing: a climb under it from the press, a stutter twice a second as it worsens, two notes
  // as each reading is thrown up. Then the cut, a drone under what is behind it, a mutter for each line it says, a
  // sting when it notices; and the snap. Whatever is still sounding is cut when it is over. @see breachSfx
  useEffect(() => {
    // (The last time there is no climb: it goes quietly.)
    if (kind === "open") breachSfx("after", 1, tear); else breachSfx("tear", force, tear, stage);
    return () => hushSwells();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What it is beaten out in, and with what: a line typed, a check gone green, a commit written over — by which way
  // it goes; or, where there is nothing to count, the stutter, twice a second.
  const p = tearShown(kind, t / tear), by = TEAR_BEATS[kind], cue: BreachSound = by?.cue ?? "write";
  const beat = phase !== "tear" || !by ? -1 : "steps" in by ? Math.floor(p * by.steps) : Math.floor(t * by.rate);
  // (No stutter to a tearing too slight to have one.)
  useEffect(() => { if (beat > 0 && (cue !== "stutter" || force > 0.2)) breachSfx(cue, cue !== "stutter" ? Math.max(0.4, force) : tornBy(beat / (tear * 2)) * force, 1, stage); }, [beat, cue, force, tear, stage]);
  // The pull request, merged; and the pool, closing over the top of the screen — each heard once, as it happens.
  const merged = phase === "tear" && kind === "pullrequest" && p >= MERGED_AT, closing = phase === "tear" && kind === "bleed" && p >= CLOSES_AT;
  useEffect(() => { if (merged) breachSfx("merge", 1, 1, stage); }, [merged, stage]);
  useEffect(() => { if (closing) breachSfx("close", 1, Math.max(0.4, (1 - CLOSES_AT) * tear - 0.2), stage); }, [closing, tear, stage]);
  // The lid all the way open, the last time.
  const wide = phase === "tear" && kind === "open" && p >= 0.9;
  useEffect(() => { if (wide) breachSfx("lid", 1, 1.4); }, [wide]);
  useEffect(() => {
    // (The last time there is no room under it: nothing sounds there but it.)
    if (phase === "face") { hushSwells(); breachSfx("cut", force, 1, stage); if (stage < STAGES) breachSfx("drone", depth, shown, stage); }
    if (phase === "snap") { hushSwells(); breachSfx("snap", force, 1, stage); }
  }, [phase, depth, force, shown, stage]);
  const faceK = phase === "face" ? (t - tear) / face : -1;
  // IT TURNS: its own lines said, the clock stops where it stands, and it talks. Answered, the scene goes on from there.
  useEffect(() => {
    if (talking !== "before" || faceK < talksAt(stage)) return;
    stopped.current = performance.now();
    hushSwells();
    setTalking("on");
  }, [talking, faceK, stage]);
  const talked = () => {
    if (stopped.current != null) { lost.current += performance.now() - stopped.current; stopped.current = null; }
    setTalking("over");
    if (stage < STAGES) breachSfx("drone", depth, Math.max(1, tear + shown - t), stage);
  };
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
    else if (wasBack.current && phase === "face") { breachSfx("cut", 1, 1, stage); if (stage < STAGES) breachSfx("drone", depth, Math.max(1, tear + shown - t), stage); }
    wasBack.current = back;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back]);
  useEffect(() => { if (backSaid) { breachSfx("notice"); breachSfx("voice", 1, RETURN_SAYS.length, stage); } }, [backSaid, stage]);
  // (From the third time, each thing it says is under its own three notes: fainter the earlier it is.)
  useEffect(() => {
    if (!spoken || spoken === RETURN_SAYS) return;
    if (stage >= SIGNS_FROM) breachSfx("sign", (stage - SIGNS_FROM + 1) / (STAGES - SIGNS_FROM + 1), 1, stage);
    breachSfx("voice", depth, spoken.length, stage);
  }, [spoken, depth, stage]);

  const noticed = stage >= STAGES && faceK >= NOTICES_AT;
  useEffect(() => { if (noticed) breachSfx("notice"); }, [noticed]);
  // The last time: the floor of the sound rises as it comes through; and when it has, and only looks, next to nothing.
  const coming = stage >= STAGES && faceK >= COMES_AT && faceK < 1, looking = stage >= STAGES && phase === "face" && faceK >= 1;
  useEffect(() => { if (coming) breachSfx("approach", 1, (1 - COMES_AT) * face); }, [coming, face]);
  useEffect(() => { if (looking) { hushSwells(); breachSfx("after", 1, lingerSeconds(stage)); } }, [looking, stage]);

  // NOTHING UNDER THE DARK IS DRAWN: behind the black the game is still there — its map, the whole screen, drawn
  // every frame for nobody — and that, with this over it, is more than a screen can keep up with. While it is
  // black the map's drawing is held, and let go before it can be seen again. @see holdRender
  // And the page is not to be scrolled for as long as any of this is up. @see index.css breach-on
  const blacked = phase === "face" && !back;
  useEffect(() => { document.body.classList.add("breach-on"); return () => document.body.classList.remove("breach-on"); }, []);
  useEffect(() => (blacked ? holdRender() : undefined), [blacked]);

  const root = useRef<HTMLDivElement>(null);
  const clear = useClear(keep, root);
  const layer = useMemo(() => {
    const dice = seeded(tick * 2654435761 + 11);
    if (phase === "tear") {
      const p = tearShown(kind, t / tear), ink = tearLook(stage).ink;
      return (
        <>
          <Ending kind={kind} p={p} t={t} tick={tick} stage={stage} ink={ink} w={window.innerWidth} h={window.innerHeight} logo={clear?.box ?? null} />
          <Meter stage={stage} done={p} ink={ink} dice={dice} tick={tick} />
          {t < APPROVED_SECONDS && <Approve stage={stage} level={5} of={5} answered />}
          <AiPanel warns={warns} heard={1 - (tear - t) / heardFor} tick={tick} stage={stage} />
        </>
      );
    }
    if (phase === "face") return <Face t={t - tear} of={face} stage={stage} dice={dice} look={look} name={name} tick={tick} heard={warns != null} known={known} quiet={talking === "on"} />;
    return null;
  }, [phase, tick, t, name, look, stage, face, tear, warns, clear, known, heardFor, kind, talking]);

  // (Laid over the page itself, and not in the screen it is done to: that one is thrown about, dragged off and let
  // fall, and what is laid over it stays where it is.)
  return createPortal(
    <div ref={root} data-breach={phase} data-breach-stage={stage} role="presentation"
      style={{ position: "fixed", inset: 0, zIndex: 9999, overflow: "hidden", cursor: talking === "on" ? "default" : "none", fontFamily: MONO, userSelect: "none", background: phase === "face" && !back ? "#000" : "transparent" }}>
      {layer}
      {/* IT TALKS, and is answered: the scene held still under it. */}
      {talk && talking === "on" && <BreachTalk read={talk} stage={stage} tick={tick} onSaid={(picks) => onSaid?.(picks)} onOver={talked} />}
      {/* A TIME WATCHED BEFORE may be skipped: said small, in a corner, and filled as the key is held. */}
      {seen && phase !== "snap" && talking !== "on" && (
        <div data-breach-skip style={{ position: "absolute", right: "1.6vw", bottom: "1.6vh", zIndex: 5, whiteSpace: "pre", fontFamily: READOUT, fontSize: "max(15px, 1.1vw)", color: "#8a8f92", opacity: skip > 0 ? 1 : 0.6 }}>
          {`HOLD SPACE TO SKIP  ${"\u25b0".repeat(Math.round(skip * 6))}${"\u25b1".repeat(6 - Math.round(skip * 6))}`}
        </div>
      )}
      {/* THE SNAP: the screen a little lighter for a moment, and gone. Not a flash. */}
      {phase === "snap" && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: 0.12 + 0.16 * force, animation: `ui-fade-in ${BREACH_SEQUENCE.snap}s ease-out reverse both` }} />}
    </div>,
    document.body,
  );
}

/**
 * WHAT IS DONE TO THE SCREEN BENEATH, as of the frame, by which way the wall is going and how far gone it is.
 * @see TearKind
 */
function shaken(kind: TearKind, p: number): { transform: string; filter?: string } {
  const unit = (v: number) => Math.max(0, Math.min(1, v)), ease = (v: number) => { const x = unit(v); return x * x * (3 - 2 * x); };
  switch (kind) {
    // (Asked over the menu: the menu dims under the asking, and goes out when it is answered.)
    case "prompt": return { transform: "", filter: `brightness(${(1 - 0.5 * ease(p / 0.2) - 0.5 * ease((p - 0.8) / 0.15)).toFixed(2)})` };
    // (Nothing is done to it. The colour goes out of it, and the light.)
    case "open": return { transform: "", filter: `grayscale(${Math.min(1, p * 2.5).toFixed(2)}) brightness(${(1 - 0.6 * ease(p / 0.7)).toFixed(2)})` };
    // (The rest are laid over all of it.)
    default: return { transform: "" };
  }
}

/**
 * THE AI, under all of it and none of it the machine's alarms: its own line, its own colour, at the foot of the
 * screen — asking, then telling, then past either. Written out as it is said. And under what it says, what it is
 * said WITH: the AI runs on what is behind the wall, and the panel says so, and how much of the message is whose.
 * When a line has been said and read, it is written over from the left in red — the words the two have in common
 * left as they were — and the panel is its for as long as that line stands. @see aiParts
 */
function AiPanel({ warns, heard, tick, stage }: { warns: readonly string[] | null; /** How far through its seconds it is, 0 to 1; under 0, not yet. @see AI_SECONDS */ heard: number; tick: number; stage: number }) {
  const told = warns && warns.length > 0 && heard >= 0 ? lineAt(warns, heard) : null, into = told?.into ?? 0;
  const { ai, its, same } = aiParts(told && warns ? warns[told.i] : "");
  // (Said in the first part of its time; if it is to be taken, read, and then taken, and that read too.)
  const typed = Math.min(1, into / (its ? 0.18 : 0.3)), over = its ? Math.min(1, Math.max(0, (into - 0.42) / 0.16)) : 0;
  const said = ai.slice(0, Math.ceil(ai.length * typed)), n = its ? Math.ceil(Math.max(ai.length, its.length) * over) : 0;
  // THE TAKING IS HEARD, AND FELT: a different key from the AI's own, every few letters; and the panel knocked a
  // little one way and the other as each goes.
  // THE AI DOES NOT ALWAYS LET IT GO: from the fifth time, the first line taken from it each time it types again over
  // the red, from the left, as it was — and that is taken too, faster than before. It does not try twice.
  const fights = its != null && warns != null && told != null && stage >= 5 && stage < STAGES && warns.findIndex((l) => l.includes("|")) === told.i;
  const back = fights ? Math.min(1, Math.max(0, (into - 0.64) / 0.1)) : 0, lost = fights ? Math.min(1, Math.max(0, (into - 0.8) / 0.06)) : 0;
  const wide = Math.max(ai.length, its?.length ?? 0), b = Math.ceil(wide * back), m = Math.ceil(wide * lost);
  // (Whose the panel is, as of now: its, once a line is being taken — and the AI's again for as long as it is typing back.)
  const mine = over > 0 && (back === 0 || lost > 0);
  const taking = (over > 0 && over < 1) || (lost > 0 && lost < 1);
  // THE LINE AS IT STANDS, a letter at a time, left to right: its as far as it has got; the AI's where the AI has
  // typed back; and its again over that, from the left, as far as that has got.
  const cells = Array.from({ length: its ? (back > 0 ? wide : n) : 0 }, (_, i) => {
    const theirs = back > 0 ? i < m || i >= b : true, ch = (theirs ? its : ai)?.[i] ?? "";
    return { ch, red: theirs && !same[i] };
  }).filter((c) => c.ch !== "");
  useEffect(() => { if (taking && n % 3 === 0) breachSfx("take", 0.6, 1, stage); }, [taking, n, stage]);
  if (!told) return null;
  const admits = (stage === ADMITS_IT || stage === STAGES) && heard < 0.3;
  const share = mine ? 0 : aiShare(stage), edge = mine ? RED : `color-mix(in srgb, ${AI} ${share}%, ${RED})`, lit = tick % 8 < 4;
  const small = { fontSize: "max(16px, 1.2vw)", fontWeight: 400, letterSpacing: 0, textTransform: "uppercase" } as const;
  return (
    <div data-breach-ai style={{
      // (At the foot of the screen, over the count: what is happening to the page is above it, and is not covered.)
      position: "absolute", left: "50%", bottom: "15.5vh", transform: `translateX(-50%) translateX(${taking ? (n % 2 ? 3 : -3) : 0}px)`, maxWidth: "92vw", fontFamily: READOUT, textAlign: "center", zIndex: 3,
      color: AI, background: "rgba(8,4,16,0.96)", border: `1px solid ${edge}`, boxShadow: `0 0 30px color-mix(in srgb, ${edge} 45%, transparent)`,
    }}>
      <div style={{ ...small, display: "flex", justifyContent: "space-between", gap: "4ch", padding: "0.5vw 1.2vw", borderBottom: `1px solid ${edge}`, whiteSpace: "pre" }}>
        <span>
          <span style={mine ? { textDecoration: "line-through", opacity: 0.5 } : { opacity: 0.85 }}>The company's AI</span>
          {mine && <span style={{ color: RED }}>{"  IT"}</span>}
          <span style={{ opacity: 0.85 }}>{" // to you"}</span>
        </span>
        {/* (The time it first says what, and the time it says who: said large, and left a moment, before it is small again.) */}
        <span data-breach-runs-on style={{ color: stage >= 4 || mine ? RED : AI, opacity: stage >= 4 || mine ? 1 : 0.7, ...(admits ? { fontSize: "2.2em", lineHeight: 1, textShadow: `0 0 14px ${RED}` } : null) }}>{`RUNS ON: ${aiRunsOn(stage)}`}</span>
      </div>
      <div style={{ padding: "0.7vw 2vw", fontSize: "max(24px, 2.3vw)", fontWeight: 400, letterSpacing: 0, lineHeight: 1.25, textShadow: `0 0 14px ${AI}` }}>
        <span style={{ position: "relative", display: "inline-block", textAlign: "left", whiteSpace: "pre" }}>
          <span aria-hidden style={{ visibility: "hidden" }}>{"> " + (its && its.length > ai.length ? its : ai) + "█"}</span>
          <span data-breach-ai-line style={{ position: "absolute", left: 0, top: 0 }}>
            <span style={mine ? { color: RED, textShadow: `0 0 14px ${RED}` } : undefined}>{"> "}</span>
            {its && n > 0 ? (
              <>
                {/* What it has made of the line so far: its own words in red, the ones they share left alone. And where
                    the AI has typed back over it, the AI's — until that is taken again. */}
                {cells.map((c, i) => (c.red ? <span key={i} style={{ color: RED, textShadow: `0 0 14px ${RED}` }}>{c.ch}</span> : <span key={i}>{c.ch}</span>))}
                {taking && <span style={{ color: "#fff", textShadow: `0 0 14px ${RED}` }}>{"\u2588"}</span>}
                <span style={{ opacity: 0.35, textShadow: "none" }}>{over < 1 ? ai.slice(n + 1) : ""}</span>
              </>
            ) : <>{said}<span style={{ opacity: lit ? 1 : 0 }}>{"\u2588"}</span></>}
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
 * THE QUESTION, every time: APPROVE? [Y/N]. It is on the screen from the first press of the logo, and each press is
 * a little more of the Y being pressed — by whoever is pressing, who was never asked anything else. The last press
 * answers it, and it says so, for a moment, before what was approved begins. @see SAYS
 */
function Approve({ stage, level, of, answered = false, ask = null }: { stage: number; level: number; of: number; /** The last press has landed. */ answered?: boolean; /** What the last press has to be, when it is not a click; and how far along it is. */ ask?: { asks: string; fill: number } | null }) {
  return (
    <div data-breach-approve={answered ? "y" : level} style={{ position: "absolute", left: "50%", bottom: "16vh", translate: "-50% 0", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase", zIndex: 2, color: AI, background: "rgba(7,5,13,0.92)", border: `1px solid ${answered ? RED : AI}`, padding: "0.4vw 1.2vw", fontSize: "max(20px, 1.7vw)", lineHeight: 1.2 }}>
      {`APPROVE BREACH ${String(stage).padStart(2, "0")}? [Y/N] `}
      <span style={{ color: RED, textShadow: `0 0 10px ${RED}` }}>{answered ? "Y" : "\u25a0".repeat(Math.min(level, of - 1)) + "\u25a1".repeat(Math.max(0, of - 1 - level))}</span>
      {answered && <span style={{ color: GOOD, textShadow: `0 0 10px ${GOOD}` }}>{"   APPROVED."}</span>}
      {!answered && ask && <span data-breach-ask style={{ color: "#fff" }}>{`   ${ask.asks}  ${"\u25b0".repeat(Math.round(ask.fill * 6))}${"\u25b1".repeat(6 - Math.round(ask.fill * 6))}   N TO DENY`}</span>}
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
      color: left < 35 && tick % 16 < 8 ? "#fff" : ink, background: "rgba(0,0,0,0.8)", padding: "0.6vw 1vw", textAlign: "center", textShadow: `0 0 14px ${ink}`,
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
 * THE WALL DOWN, STILL: for where nothing is to move. The same time, counted the same — as a page to be read and not a
 * thing to be watched: what the AI said as it went, each line of its that was taken struck through with what was made
 * of it under it in red; one frame of what is behind it, as it stood near the end, not moving; and what it said, all
 * of it, in order. No clock: it is there until it is closed. @see WallBreach
 */
export function WallStill({ stage, warns, name = null, talk = null, onSaid, onDone }: { stage: number; warns: readonly string[] | null; name?: string | null;
  /** The run that broke the seal: given, what it says of it is here too, to be answered. @see BreachTalk */ talk?: BreachRead | null; onSaid?: (picks: string[]) => void; onDone: () => void }) {
  const of = faceSeconds(stage), last = stage >= STAGES;
  const rows = useMemo(() => sceneFrame({ stage, t: of * (last ? 0.6 : 0.9), of, dice: seeded(stage * 7919 + 3) }), [stage, of, last]);
  const says = saysOf(stage, name);
  useEffect(() => {
    // (With a talk to be had, Enter is the buttons' own: only Escape closes.)
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || (e.key === "Enter" && !talk)) { e.preventDefault(); e.stopPropagation(); onDone(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onDone, talk]);
  const head = { fontSize: "max(16px, 1.1vw)", opacity: 0.7, margin: "0 0 0.6vh" } as const;
  return (
    <div data-breach="still" role="dialog" aria-modal aria-label={`Breach ${stage} of ${STAGES}, as text`}
      style={{ position: "fixed", inset: 0, zIndex: 9999, overflow: "auto", background: "#000", color: RED, fontFamily: READOUT, textTransform: "uppercase", padding: "5vh 6vw", display: "flex", flexDirection: "column", gap: "3vh" }}>
      <div style={{ fontSize: "max(22px, 2vw)" }}>{`BREACH ${String(stage).padStart(2, "0")}/${STAGES} // CONTAINMENT ${String(containmentLeft(stage)).padStart(3, " ")}%`}</div>
      {warns && warns.length > 0 && (
        <section>
          <p style={{ ...head, color: AI }}>{`The company's AI // runs on: ${aiRunsOn(stage)}`}</p>
          {warns.map((w, i) => {
            const { ai, its } = aiParts(w);
            return (
              <p key={i} style={{ margin: "0 0 0.5vh", fontSize: "max(18px, 1.5vw)", lineHeight: 1.25 }}>
                <span style={{ color: AI, ...(its ? { textDecoration: "line-through", opacity: 0.6 } : null) }}>{`> ${ai}`}</span>
                {its && <span style={{ display: "block", color: RED }}>{`> ${its}`}</span>}
              </p>
            );
          })}
        </section>
      )}
      <pre aria-hidden style={{ margin: 0, alignSelf: "center", fontFamily: MONO, fontWeight: 700, lineHeight: 1, fontSize: `min(${(88 / (SCENE_W * 0.62)).toFixed(3)}vw, ${(46 / SCENE_H).toFixed(3)}vh)`, color: RED, opacity: 0.85 }}>{rows.join("\n")}</pre>
      <section>
        <p style={head}>It</p>
        {says.map((line, i) => <p key={i} style={{ margin: "0 0 0.5vh", fontSize: "max(20px, 1.8vw)", lineHeight: 1.25, color: "#fff" }}>{`> ${line}`}</p>)}
      </section>
      {talk && <BreachTalk read={talk} stage={stage} tick={0} plain onSaid={(picks) => onSaid?.(picks)} onOver={() => {}} />}
      <button type="button" autoFocus={!talk} onClick={onDone} style={{ alignSelf: "flex-start", font: "inherit", fontSize: "max(18px, 1.4vw)", textTransform: "uppercase", color: RED, background: "transparent", border: `1px solid ${RED}`, padding: "0.4vw 1.4vw", cursor: "pointer" }}>Close</button>
    </div>
  );
}

// (As many characters as it is wide, each six tenths as wide as it is tall; and no taller than the screen.)
const SCENE_FONT = `min(${(100 / (SCENE_W * 0.602)).toFixed(3)}vw, ${(100 / SCENE_H).toFixed(3)}vh)`;

/**
 * HOW BIG A THING IS AS IT IS LAID OUT, before anything is done to its size: measured when it is laid, when the
 * window changes, and when a face has finished loading — the scene is sized by how wide a character is, and a face
 * that has not come yet is stood in for by one that is wider.
 */
function useNatural(ref: RefObject<HTMLElement | null>): { w: number; h: number } | null {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => { const el = ref.current; if (el && el.offsetWidth > 0) setSize((was) => (was && was.w === el.offsetWidth && was.h === el.offsetHeight ? was : { w: el.offsetWidth, h: el.offsetHeight })); };
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => { window.removeEventListener("resize", measure); document.fonts?.removeEventListener?.("loadingdone", measure); };
  }, [ref]);
  return size;
}

/**
 * WHAT IS SEEN WHEN IT IS DOWN, on black: a scene, a different one each time, drawn again every frame in characters
 * that fill the screen — and under it the little it says. Quiet: it comes up out of the dark slowly, nothing in it is
 * thrown about, and nothing flashes. @see sceneFrame
 */
function Face({ t, of, stage, dice, look, tick, heard, known, name, quiet = false }: {
  t: number; of: number; stage: number; dice: () => number; look: { x: number; y: number }; name: string | null; tick: number;
  /** It is talking to whoever is there: its own lines give way to that. @see BreachTalk */ quiet?: boolean;
  /** Whether the company's AI is still there to be heard. */ heard: boolean;
  /** What it can see of whoever is looking. */ known: Known;
}) {
  const k = Math.min(1, t / of), last = stage >= STAGES;
  const pre = useRef<HTMLPreElement>(null), natural = useNatural(pre);
  // (Never wider or taller than the screen, whatever face it has ended up drawn in. @see useNatural)
  const fit = natural ? Math.min(1, window.innerWidth / natural.w, window.innerHeight / natural.h) : 1;
  // WHERE THE SCREEN IS NOT THE SCENE'S SHAPE, the dark beside it (or over and under it) is not empty: the same
  // grid goes on to the edges, faint, with nothing written in it but what is left of the wall. Still; no part of it moves.
  const around = useMemo(() => {
    if (!natural) return null;
    const cw = (natural.w / SCENE_W) * fit, ch = (natural.h / SCENE_H) * fit, W = window.innerWidth, H = window.innerHeight;
    const padX = Math.ceil(Math.max(0, W - natural.w * fit) / 2 / cw), padY = Math.ceil(Math.max(0, H - natural.h * fit) / 2 / ch);
    if (padX < 2 && padY < 2) return null;
    const own = seeded(stage * 131 + 7), marks = [".", ":", "\u2591", "\u2592", "'"];
    return Array.from({ length: SCENE_H + padY * 2 }, (_, y) => Array.from({ length: SCENE_W + padX * 2 }, (_, x) => {
      const inside = x >= padX && x < padX + SCENE_W && y >= padY && y < padY + SCENE_H, roll = own();
      return inside || roll > 0.16 ? " " : marks[Math.floor(roll * 31) % marks.length];
    }).join("")).join("\n");
  }, [natural, fit, stage]);
  const ease = (v: number) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
  // THE LAST TIME, in its parts. THE DARK: nothing, and the keeper still talking. FAR: it, a long way off. NOTICED: it
  // stops, and turns. THROUGH: it comes, and does not stop at the glass. And then it only looks, until the screen is
  // let go.
  const dark = last && t < DARK_SECONDS, awake = last && k >= NOTICES_AT, come = last ? ease((k - COMES_AT) / (1 - COMES_AT)) : 0, only = last && t >= of;
  const rows = sceneFrame({ stage, t, of, look, dice });
  // WHAT IT SAYS, under it: written out a letter at a time, then left to be read.
  const line = quiet ? null : spokenAt(stage, k, name, known);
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
            <span style={{ background: "rgba(0,0,0,0.8)", padding: "0.3vw 1.4vw" }}><Typed full={RETURN_SAYS} said={says} lit={tick % 8 < 4} /></span>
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
      {around && !only && !dark && (
        <pre data-breach-around aria-hidden style={{ position: "absolute", left: "50%", top: "50%", translate: "-50% -50%", scale: fit, margin: 0, opacity: 0.28 * shows, fontFamily: MONO, fontWeight: 700, letterSpacing: 0, lineHeight: 1, whiteSpace: "pre", fontSize: SCENE_FONT, color: RED }}>{around}</pre>
      )}
      <pre ref={pre} data-breach-face style={{
        scale: fit, flexShrink: 0,
        margin: 0, opacity: shows, fontFamily: MONO, fontWeight: 700, letterSpacing: 0, lineHeight: 1, whiteSpace: "pre",
        fontSize: SCENE_FONT,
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
        // (On a plate of the dark, so it is read by itself and not through what the scene has written there.)
        <div data-breach-margin style={{
          position: "absolute", left: `${margin.x}%`, top: `${margin.y}%`, translate: margin.x > 50 ? "-100% 0" : "0 0", whiteSpace: "pre", fontFamily: READOUT, fontSize: "max(20px, 1.9vw)", lineHeight: 1,
          background: "#000", padding: "0.3em 0.8ch", boxShadow: "0 0 18px 10px #000", opacity: Math.min(1, margin.shows * 1.8),
        }}><span style={{ color: RED, opacity: 0.6 * margin.shows, textShadow: `0 0 12px ${RED}` }}>{margin.text}</span></div>
      )}
      {keeper && (
        <div data-breach-keeper style={{
          position: "absolute", bottom: "16vh", left: 0, right: 0, textAlign: "center", whiteSpace: "pre", fontFamily: READOUT, fontSize: "max(22px, 2vw)",
          color: eaten ? RED : AI, opacity: 0.85, textShadow: `0 0 14px ${eaten ? RED : AI}, 0 0 4px #000`,
        }}>
          <div style={{ fontSize: "max(15px, 1.1vw)", opacity: 0.7, marginBottom: "0.5vw", textTransform: "uppercase" }}>The company's AI</div>
          <Typed full={keeper.text} said={eaten ? [...kept].map((c, i) => (c !== " " && (i * 7 + Math.floor(t * 3)) % 5 < 2 ? "\u2591\u2592\u2593\u2588"[(i + Math.floor(t * 3)) % 4] : c)).join("") : kept} lit={tick % 8 < 4} />
        </div>
      )}
      {line && (
        <div data-breach-says style={{
          position: "absolute", bottom: "7vh", left: 0, right: 0, textAlign: "center", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase",
          fontSize: "max(26px, 2.7vw)", color: "#fff", textShadow: `0 0 16px ${RED}, 0 0 3px #000, 0 0 6px #000`,
        }}><span style={{ background: "rgba(0,0,0,0.78)", padding: "0.2vw 1vw" }}><Typed full={line.text} said={said} lit={tick % 8 < 4} /></span></div>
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
          <span style={{ background: "rgba(0,0,0,0.72)", padding: "0.2vw 1vw" }}><Typed full={line} said={said} lit={tick % 8 < 4} /></span>
        </div>
      )}
      {snap && <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: 0.22, animation: `ui-fade-in ${BREACH_SEQUENCE.snap}s ease-out reverse both` }} />}
    </div>,
    document.body,
  );
}

/**
 * WHAT THE PRESSES OF THE LOGO SHORT OF THE LAST LAY OVER THE MENU: the beginning of the way the wall will go this
 * time — a note at the edge of the screen, a line a press — and, from the second press, what is left of the wall,
 * counted where it can be watched. Every click goes through it. Let alone, it is taken down. The last press is the
 * tearing proper. @see Omen, WallBreach
 */
export function BreachBuild({ level, of, stage, keep, gone = false, ask = null }: {
  /** What the last press has to be, when the rest are in and it is not a click. @see lastPress */
  ask?: { asks: string; fill: number } | null;
  /** Presses so far, and the press that brings it down. */
  level: number; of: number;
  /** Which time this will be. @see tearLook */
  stage: number;
  /** What is never covered: the logo. */
  keep?: RefObject<HTMLElement | null>;
  /** Nothing is left of the wall: it says so. */
  gone?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const clear = useClear(keep, root);
  // A slow clock: for the cursor, and a line's flicker as it arrives.
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  // When each press landed.
  const landed = useRef<number[]>([]);
  useEffect(() => { landed.current[level] = performance.now(); }, [level]);
  const INK = tearLook(stage).ink, presses = Math.max(1, of - 1), tick = Math.floor(now / TICK_MS);
  const left = containmentLeft(stage - 1), cells = 28, lit = Math.round((left / 100) * cells);
  return (
    <div ref={root} data-breach-build={level} aria-hidden style={{ position: "absolute", inset: 0, zIndex: 400, overflow: "hidden", pointerEvents: "none", userSelect: "none" }}>
      <Omen kind={tearKind(stage)} level={level} of={of} tick={tick} stage={stage} ink={INK} w={window.innerWidth} h={window.innerHeight} logo={clear?.box ?? null} fresh={now - (landed.current[level] ?? 0) < 320} />
      {!gone && level >= 1 && <Approve stage={stage} level={level} of={of} ask={ask} />}
      {/* SAID ONCE, before the first of it, and plainly: what this is, and where it is turned off. */}
      {stage === 1 && !gone && level >= 1 && (
        <div data-breach-warning style={{ position: "absolute", left: "2vw", top: "9vh", maxWidth: "56vw", fontFamily: READOUT, fontSize: "max(16px, 1.2vw)", textTransform: "uppercase", textAlign: "left", color: "#fff", background: "rgba(0,0,0,0.92)", border: "1px solid rgba(255,255,255,0.5)", padding: "0.5vw 1.4vw" }}>
          Content warning: what this opens is disturbing. 18+. It can be turned off in Settings, under Menu horror.
        </div>
      )}
      {level >= 2 && (
        <div style={{ position: "absolute", left: "50%", bottom: "7vh", translate: "-50% 0", whiteSpace: "pre", fontFamily: READOUT, textTransform: "uppercase", textAlign: "center", color: INK, background: "rgba(0,0,0,0.9)", padding: "0.6vw 1vw", textShadow: `0 0 14px ${INK}` }}>
          <div style={{ fontSize: "max(16px, 1.2vw)", marginBottom: "0.4vw" }}>{gone ? `CONTAINMENT   0% // ENTITY BREACHED` : `BREACH ${String(stage).padStart(2, "0")}/${STAGES} // CONTAINMENT ${String(left).padStart(3, " ")}% // ${level >= presses ? "ONE MORE" : "HOLDING"}`}</div>
          <div style={{ fontSize: "max(16px, 1.25vw)", lineHeight: 1 }}>{gone ? "\u2591".repeat(cells) : "\u2588".repeat(lit) + "\u2591".repeat(cells - lit)}</div>
        </div>
      )}
    </div>
  );
}
