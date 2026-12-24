/**
 * IT TURNS TO WHOEVER IS THERE: the talk had behind the wall as a seal goes. The scene holds still — the clock of
 * the breach stopped on it — while it says a line read from the run, and is answered: the replies numbered, to be
 * pressed or clicked, and one the run cannot back shown shut, with why. Its answer is typed out; what has been
 * left behind so far stands at the foot. Two beats, and then the scene goes on to its end.
 *
 * Its own face, a terminal's. Nothing in it flashes: a cursor, slowly, and letters arriving. Where nothing is to
 * move (`plain`), it is all simply there, and only buttons. @see game/breach-talk, WallBreach, WallStill
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { breachSfx } from "../audio/sound";
import { aftermathLines, aftermathOf, breachBeats, closing, type BreachRead, type Reply } from "../game/breach-talk";
import { STAGES } from "../home/breach-art";

const RED = "#ff0a2e";
const READOUT = "'VT323', 'Share Tech Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace";
/** Characters a second it writes at. */
const CPS = 42;

/** A line, written out from when it was first shown: as much of it as there has been time for. `tick` only makes it look again. */
function useWritten(text: string, plain: boolean, tick: number): { said: string; whole: boolean } {
  const from = useRef({ text: "", at: 0 });
  if (from.current.text !== text) from.current = { text, at: performance.now() };
  void tick;
  const n = plain ? text.length : Math.min(text.length, Math.floor(((performance.now() - from.current.at) / 1000) * CPS));
  return { said: text.slice(0, n), whole: n >= text.length };
}

export function BreachTalk({ read, stage, tick, plain = false, onSaid, onOver }: {
  /** The run, as it was when the seal went. */
  read: BreachRead;
  stage: number;
  /** The scene's own count of frames: what the writing is paced by. */
  tick: number;
  /** Nothing moves: no writing out, no sound, no keys but the buttons' own. */
  plain?: boolean;
  /** The replies made so far, each time one is. */
  onSaid: (picks: string[]) => void;
  /** Every beat answered, and its last word heard: the scene may go on. */
  onOver: () => void;
}) {
  const beats = useMemo(() => breachBeats(read), [read]);
  const [picks, setPicks] = useState<string[]>([]);
  // The reply just made, while its answer stands.
  const [made, setMade] = useState<Reply | null>(null);
  const [over, setOver] = useState(false);
  // The reply pointed at: lit, and nothing else about it changed.
  const [hot, setHot] = useState<string | null>(null);
  const at = made ? picks.length - 1 : Math.min(picks.length, beats.length - 1), beat = beats[at], last = picks.length >= beats.length;
  const left = aftermathOf(beats, picks), lines = aftermathLines(left);
  const its = made ? `${made.answer}${last ? ` ${closing(read, left, picks.some((p) => p !== "quiet"))}` : ""}` : beat.says;
  const written = useWritten(its, plain, tick);
  useEffect(() => { if (!plain) breachSfx("voice", 0.7, its.length, stage); }, [its, plain, stage]);

  const pick = (r: Reply) => { if (r.locked || made || over) return; const next = [...picks, r.id]; setPicks(next); setMade(r); onSaid(next); };
  const go = () => { if (!made || over) return; if (last) { setOver(true); onOver(); } else setMade(null); };
  // THE KEYS: a number for a reply, Enter or Space to go on. (The scene eats every key but these. @see WallBreach)
  const keys = useRef({ pick, go, beat, made });
  keys.current = { pick, go, beat, made };
  useEffect(() => {
    if (plain) return;
    const key = (e: KeyboardEvent) => {
      const k = keys.current;
      if (k.made) { if (e.key === "Enter" || e.key === " ") k.go(); return; }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= k.beat.replies.length) k.pick(k.beat.replies[n - 1]);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [plain]);
  if (over) return null;

  // SMALL, AND OUT OF THE WAY: a strip at the foot of the screen, in sizes that do not grow with it — what is behind
  // it is the thing to be looked at. Nothing in it changes size when it is pointed at: only its colour.
  const META = "clamp(0.875rem, 0.9vw, 1.0625rem)", SAYS = "clamp(1.1875rem, 1.3vw, 1.5625rem)", ROW = "clamp(1rem, 1.05vw, 1.25rem)";
  const button = { font: "inherit", fontSize: ROW, textTransform: "uppercase", textAlign: "left", lineHeight: 1.1, margin: 0 } as const;
  return (
    <div data-breach-talk role="group" aria-label="It speaks to you"
      style={{
        ...(plain ? null : { position: "absolute", left: "50%", bottom: "3vh", translate: "-50% 0", zIndex: 6, maxHeight: "94%", overflowY: "auto" }),
        width: "min(94vw, 46rem)", maxWidth: "100%", boxSizing: "border-box", background: "rgba(0,0,0,0.84)", borderLeft: `2px solid ${RED}`, padding: "0.6rem 0.9rem",
        fontFamily: READOUT, textTransform: "uppercase", color: "#fff", cursor: "default", userSelect: "none", display: "flex", flexDirection: "column", gap: "0.35rem",
      }}>
      <div style={{ color: RED, fontSize: META, opacity: 0.8, lineHeight: 1 }}>
        {`IT // SEAL ${String(read.seal).padStart(2, "0")}/${STAGES} // ${read.how === "approved" ? "APPROVED" : "TAKEN"} // ${at + 1} OF ${beats.length}`}
      </div>
      {made && <div style={{ fontSize: ROW, opacity: 0.6, lineHeight: 1.1 }}>{`YOU > ${made.says}`}</div>}
      <div aria-live="polite" style={{ fontSize: SAYS, lineHeight: 1.1, color: made ? RED : "#fff" }}>
        {`> ${written.said}`}<span aria-hidden style={{ opacity: tick % 8 < 4 ? 1 : 0 }}>{"█"}</span>
      </div>
      {made ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2ch", flexWrap: "wrap" }}>
          <span style={{ fontSize: META, opacity: 0.8 }}>{`${made.does}.`}</span>
          <button type="button" autoFocus={plain} onClick={go} data-breach-go style={{ ...button, cursor: "pointer", color: "#000", background: RED, border: 0, padding: "0.15rem 1ch" }}>
            {plain ? (last ? "Let it go" : "Go on") : `[ENTER] ${last ? "LET IT GO" : "GO ON"}`}
          </button>
        </div>
      ) : (
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
          {beat.replies.map((r, i) => (
            <li key={r.id}>
              <button type="button" disabled={!!r.locked} onClick={() => pick(r)} data-breach-reply={r.id}
                onPointerEnter={() => setHot(r.id)} onPointerLeave={() => setHot((h) => (h === r.id ? null : h))}
                style={{ ...button, width: "100%", display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: "2ch", padding: "0.12rem 0.6ch", border: 0,
                  color: r.locked ? "rgba(255,255,255,0.45)" : "#fff", background: hot === r.id && !r.locked ? "rgba(255,10,46,0.28)" : "transparent", cursor: r.locked ? "not-allowed" : "pointer" }}>
                <span>{`[${i + 1}] ${r.says}`}</span>
                <span style={{ fontSize: META, color: r.locked ? "rgba(255,255,255,0.45)" : RED, textAlign: "right", marginLeft: "auto" }}>{r.locked ? `Cannot be said: ${r.locked}` : `${r.does}.`}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <div data-breach-aftermath style={{ fontSize: META, opacity: 0.6, lineHeight: 1.1 }}>
        {lines.length ? `Left behind: ${lines.join(" ")}` : "Left behind: nothing yet."}
      </div>
    </div>
  );
}
