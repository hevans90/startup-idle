/**
 * THE WAYS THE WALL GOES: what the last press of the logo does to the screen, before the cut to what was behind it.
 * A different way each time, and none of them a worse helping of the one before — each its own thing happening:
 *
 *   sweep     a self-test passes down the screen, ticking off each row, and stops at the dent; then the picture is
 *             switched off like a tube;
 *   brownout  the power goes: the screen dark a sector at a time, the logo's last — and in one of the dark ones,
 *             for a moment, an eye;
 *   roll      the picture loses its hold and rolls, faster and faster; in the gap as it rolls, what is behind it;
 *   rot       it comes in from the right, from where it is, a row at a time — and opens an eye in what it has taken;
 *   pull      everything is dragged to where it is, and into it;
 *   fall      the menu's anchors shear one by one, it drops — and there are eyes in the dark behind where it hung;
 *   rewrite   the company's AI opens a pull request to put the seal back, in its own colour — and it is rewritten
 *             under it, a line at a time, in red; approved unread; and merged;
 *   bleed     it runs down the screen from the top, and pools at the foot of it, and the pool rises;
 *   open      nothing thrown at all: everything is switched off, and a lid opens across the dark — slowly, with
 *             something looking about behind it — and then all the way.
 *
 * What is done to the screen beneath — switched off, rolled, dragged, let fall, drained — is done by the caller; this
 * is what is laid over it. Each is drawn from how far through it is, and from dice seeded by where a thing is, so a
 * frame drawn twice is the same frame. The logo is left to be seen as long as each can leave it.
 * @see WallBreach, TearKind
 */
import { useMemo, type CSSProperties, type ReactNode } from "react";

import { ANCHORS_GO, lifeformFrame, rollAt, seeded, type TearKind } from "../home/breach-art";

const RED = "#ff0a2e";
const AI = "var(--ui-ai, #b48cff)";
const READOUT = "'VT323', 'Share Tech Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace";
const ROTS = "░▒▓#%@&$:;";
const unit = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const x = unit(v); return x * x * (3 - 2 * x); };
const hex = (n: number, digits: number) => Math.floor(n).toString(16).toUpperCase().padStart(digits, "0");
const FILL = { position: "absolute", inset: 0 } as const;
/** Where it is, on home: right of the menu, a little above the middle. @see HomeLeak */
const AT = { x: 0.76, y: 0.47 };
const eye = (tick: number, i: number) => ((tick + i * 7) % 43 < 2 ? "(-)" : "(o)");

type Box = { x0: number; y0: number; x1: number; y1: number };
type P = {
  /** How far through, 0 to 1; the seconds gone; the frame. */ p: number; t: number; tick: number;
  stage: number; /** This time's colour. */ ink: string;
  /** The screen, and the logo on it. */ w: number; h: number; logo: Box | null;
};

export function Ending({ kind, ...rest }: P & { kind: TearKind }) {
  const End = { sweep: Sweep, brownout: Brownout, roll: Roll, rot: Rot, pull: Pull, fall: Fall, rewrite: Rewrite, bleed: Bleed, open: Open, storm: null }[kind];
  if (!End) return null;
  return (
    <div data-breach-end={kind} style={{ ...FILL, overflow: "hidden", fontFamily: READOUT, textTransform: "uppercase" }}>
      <End {...rest} />
      {/* Whatever way it went, it ends in the dark. */}
      {rest.p > 0.965 && <div style={{ ...FILL, background: "#000" }} />}
    </div>
  );
}

/**
 * THE FIRST: nothing is wrong. A self-test goes down the screen, ticking off each band of it at the edge — and comes
 * to the logo, and stops there a while; says what it found; and turns the picture off.
 */
const SELF_TEST = ["> PARTITION SELF-TEST", "  ROWS 00-05 ....... OK", "  ROW  03 .......... DENT", "  CAUSE: INPUT AT THE LOGO", "  SEVERITY: COSMETIC", "> LOGGED. RESTARTING DISPLAY."];
function Sweep({ p, tick, ink, h, logo }: P) {
  const BANDS = 12, off = unit((p - 0.88) / 0.12), dent = logo ? unit((logo.y0 + logo.y1) / 2 / h) : 0.3;
  // (Down to the dent in a fifth of its time; held there as long again and more; then on to the foot.)
  const y = p < 0.2 ? (p / 0.2) * dent : p < 0.46 ? dent : dent + (1 - dent) * unit((p - 0.46) / 0.24);
  const held = p >= 0.2 && p < 0.46, found = p >= 0.2;
  const shown = Math.min(SELF_TEST.length, Math.floor((p / 0.84) * (SELF_TEST.length + 1)));
  if (off > 0) return (
    // The line the picture shrinks to, and the dot.
    <div style={{ position: "absolute", left: "50%", top: "50%", translate: "-50% -50%", height: off < 0.55 ? 2 : 4, width: `${(off < 0.55 ? 1 : Math.max(0.004, 1 - (off - 0.55) / 0.4)) * 100}%`, background: "#fff", boxShadow: `0 0 18px #fff, 0 0 40px ${ink}` }} />
  );
  return (
    <>
      {/* Each band of the screen, ticked off at the edge as the line passes it. */}
      {Array.from({ length: BANDS }, (_, i) => {
        const at = (i + 0.5) / BANDS, bad = Math.abs(at - dent) < 0.5 / BANDS;
        if (at > y + 0.001) return null;
        return <div key={i} style={{ position: "absolute", left: "1.2vw", top: `${at * 100}%`, translate: "0 -50%", whiteSpace: "pre", fontSize: "max(16px, 1.2vw)", color: bad ? "#fff" : ink, opacity: bad ? 1 : 0.6, textShadow: bad ? `0 0 10px ${ink}` : "none" }}>{`${hex(i, 2)} ${bad ? "?? DENT" : "OK"}`}</div>;
      })}
      {p < 0.7 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: `${y * 100}%`, height: "12vh", translate: "0 -100%", borderBottom: `2px solid ${held && tick % 4 < 2 ? "#fff" : ink}`,
          background: `linear-gradient(180deg, transparent, color-mix(in srgb, ${ink} ${held ? 34 : 18}%, transparent))`, backdropFilter: "brightness(1.4) contrast(1.15)" }} />
      )}
      {/* What it found, marked where it is. */}
      {found && logo && (
        <div style={{ position: "absolute", left: logo.x0 - 14, top: logo.y0 - 12, width: logo.x1 - logo.x0 + 28, height: logo.y1 - logo.y0 + 24, border: `1px dashed ${ink}`, opacity: held && tick % 4 < 2 ? 0.35 : 0.9 }}>
          <div style={{ position: "absolute", left: "100%", top: -1, marginLeft: 10, whiteSpace: "pre", color: "#000", background: ink, padding: "0 0.6vw", fontSize: "max(16px, 1.2vw)" }}>{"< DENT 3 BITS"}</div>
        </div>
      )}
      {shown > 0 && (
        <div style={{ position: "absolute", left: "5vw", bottom: "20vh", whiteSpace: "pre", color: ink, background: "rgba(0,0,0,0.9)", border: `1px solid ${ink}`, padding: "0.9vw 1.3vw", fontSize: "max(20px, 1.6vw)", lineHeight: 1.2 }}>
          {SELF_TEST.slice(0, shown).map((l, i) => <div key={i} style={{ color: l.includes("DENT") ? "#fff" : ink }}>{l}{i === shown - 1 && <span style={{ opacity: tick % 6 < 3 ? 1 : 0 }}>{"█"}</span>}</div>)}
        </div>
      )}
    </>
  );
}

/**
 * THE SECOND: the power. The screen goes dark a sector at a time — each to a line first, as a tube does — the logo's
 * last, and what is left of the power counted. And in one of the dark ones, late, an eye opens; and shuts.
 */
function Brownout({ p, tick, ink, w, h, logo, stage }: P) {
  const COLS = 4, ROWS = 3, N = COLS * ROWS;
  const order = useMemo(() => {
    const own = seeded(stage * 31 + 5), ids = Array.from({ length: N }, (_, i) => i);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(own() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    if (!logo) return ids;
    const kept = Math.min(ROWS - 1, Math.floor(((logo.y0 + logo.y1) / 2 / h) * ROWS)) * COLS + Math.min(COLS - 1, Math.floor(((logo.x0 + logo.x1) / 2 / w) * COLS));
    return [...ids.filter((i) => i !== kept), kept];
  }, [stage, logo, w, h, N]);
  const at = (i: number) => 0.08 + (0.84 * i) / (N - 1), out = order.filter((_, i) => p >= at(i)).length;
  // (The third to go is the one it looks out of.)
  const watched = order[2], looking = p > 0.58 && p < 0.8;
  return (
    <>
      {order.map((id, i) => {
        if (p < at(i)) {
          // (What is still lit, dipping as the rest goes.)
          return out > 2 && (tick + id * 5) % 13 < 1 + out / 4 ? <div key={id} style={{ position: "absolute", left: `${(id % COLS) * 25}%`, top: `${Math.floor(id / COLS) * (100 / ROWS)}%`, width: "25%", height: `${100 / ROWS}%`, background: "rgba(0,0,0,0.55)" }} /> : null;
        }
        const fresh = unit((p - at(i)) / 0.035);
        return (
          <div key={id} style={{ position: "absolute", left: `${(id % COLS) * 25}%`, top: `${Math.floor(id / COLS) * (100 / ROWS)}%`, width: "25%", height: `${100 / ROWS}%`, background: "#000", boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${ink} 28%, transparent)` }}>
            {fresh < 1 && <div style={{ position: "absolute", left: `${fresh * 45}%`, right: `${fresh * 45}%`, top: "50%", height: 2, background: "#fff", boxShadow: `0 0 12px #fff` }} />}
            {id === watched && looking && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: RED, fontSize: "max(40px, 4vw)", whiteSpace: "pre", textShadow: `0 0 16px ${RED}` }}>{p < 0.62 || p > 0.77 ? "(-)" : "(o)"}</div>}
            <div style={{ position: "absolute", left: "1vw", bottom: "0.8vw", color: ink, opacity: 0.75, fontSize: "max(16px, 1.2vw)", whiteSpace: "pre" }}>{`SECTOR ${hex(id * 17 + 3, 2)} // NO SIGNAL`}</div>
          </div>
        );
      })}
      <div style={{ position: "absolute", right: "2vw", top: "8vh", whiteSpace: "pre", textAlign: "right", color: out > 8 && tick % 4 < 2 ? "#fff" : ink, background: "rgba(0,0,0,0.9)", border: `1px solid ${ink}`, padding: "0.6vw 1vw", fontSize: "max(18px, 1.5vw)", lineHeight: 1.15, zIndex: 1 }}>
        <div>{`MAINS ${String(Math.round(100 * (1 - out / N))).padStart(3, " ")}%`}</div>
        <div>{"█".repeat(N - out) + "░".repeat(out)}</div>
        <div style={{ opacity: 0.7 }}>{out >= N ? "DARK" : out > 8 ? "ON RESERVE" : "LOAD SHEDDING"}</div>
      </div>
    </>
  );
}

/**
 * THE THIRD: the picture loses its hold. It rolls up out of its frame, slowly and then not, a bar where it joins —
 * and in the gap under the bar, each time it comes round, there is what the picture was in front of.
 */
function Roll({ p, t, tick, ink, h, stage }: P) {
  const seam = (1 - rollAt(p)) * h, turns = Math.floor(9 * p ** 3), dice = seeded(tick * 911 + 3);
  const rows = lifeformFrame({ t: t + 6, of: 40, look: { x: 0, y: 0 }, name: null, stage, dice });
  return (
    <>
      {/* The gap: a window onto what does not roll. */}
      <div style={{ position: "absolute", left: 0, right: 0, top: seam, bottom: 0, background: "#000", overflow: "hidden" }}>
        <pre style={{ position: "absolute", left: "50%", top: h / 2 - seam, translate: "-50% -50%", margin: 0, color: RED, opacity: 0.18 + 0.4 * p, fontFamily: "ui-monospace, Consolas, 'Courier New', monospace", fontWeight: 700, fontSize: "min(1.5vw, 2.4vh)", lineHeight: 1, filter: `blur(${(1.6 * (1 - p)).toFixed(1)}px)`, textShadow: `2px 0 rgba(0,229,255,0.5), -2px 0 ${RED}` }}>{rows.join("\n")}</pre>
      </div>
      {/* The bar where the picture joins itself. */}
      <div style={{ position: "absolute", left: 0, right: 0, top: seam, height: "5vh", translate: "0 -50%", background: "#000", borderTop: "2px solid rgba(255,255,255,0.8)", borderBottom: `2px solid ${ink}`, boxShadow: `0 0 24px ${ink}` }} />
      {/* Lines of the picture pulled sideways, more as it goes. */}
      {Array.from({ length: Math.round(2 + 9 * p) }, (_, i) => (
        <div key={i} style={{ position: "absolute", left: 0, right: 0, top: `${dice() * 100}%`, height: `${0.3 + dice() * 1.4}%`, backdropFilter: `brightness(${(1.3 + dice()).toFixed(2)}) hue-rotate(${Math.round(dice() * 60 - 30)}deg)`, background: dice() < 0.3 ? `color-mix(in srgb, ${ink} 35%, transparent)` : "transparent", translate: `${((dice() - 0.5) * 8 * p).toFixed(1)}% 0` }} />
      ))}
      <div style={{ position: "absolute", right: "2vw", top: "8vh", whiteSpace: "pre", textAlign: "right", color: p > 0.6 && tick % 4 < 2 ? "#fff" : ink, background: "rgba(0,0,0,0.9)", border: `1px solid ${ink}`, padding: "0.6vw 1vw", fontSize: "max(18px, 1.5vw)", lineHeight: 1.15 }}>
        <div>{`V-HOLD // ${p < 0.25 ? "SLIPPING" : "LOST"}`}</div>
        <div>{`SYNC ${"█".repeat(Math.max(0, 8 - turns)) + "░".repeat(Math.min(8, turns))}`}</div>
        <div style={{ opacity: 0.7 }}>{`ROLLED ${turns} // ${turns > 0 ? "SOMETHING IS IN THE GAP" : "ADJUSTING"}`}</div>
      </div>
    </>
  );
}

/**
 * THE FOURTH: it comes in from the right, from where it is — furthest along at its own height, ragged, the front of
 * it still changing. And when it has taken enough of the screen, it opens an eye in what it has taken.
 */
const ROT_WORDS = ["CLOSER.", "I HEAR IT.", "AGAIN.", "KNOCK.", "HERE.", "WARM."];
function Rot({ p, t, tick, ink, w, h, stage }: P) {
  const fs = Math.max(16, Math.round(w / 90)), n = Math.ceil(h / fs);
  const rows = useMemo(() => Array.from({ length: n }, (_, r) => {
    const own = seeded(stage * 131 + r * 7919);
    let s = "";
    while (s.length < 260) s += own() < 0.035 ? `  ${ROT_WORDS[Math.floor(own() * ROT_WORDS.length)]}  ` : ROTS[Math.floor(own() * ROTS.length)];
    return { lead: 0.82 + own() * 0.36, s, runner: own() < 0.14 };
  }), [n, stage]);
  const dice = seeded(tick * 31 + 9), open = ease((p - 0.5) / 0.2) * (1 - ease((p - 0.9) / 0.06));
  return (
    <>
      {rows.map((row, r) => {
        const far = Math.abs(r / n - AT.y) * 2, wave = 0.5 + 0.5 * Math.sin(r * 0.55 + 1.3) * Math.sin(r * 0.17 + t * 1.4);
        const reach = unit(p * 1.62 * row.lead - 0.12 * wave - 0.5 * far * (1 - p));
        // (A thread of it, out ahead of the rest, on a row here and there.)
        const thread = row.runner ? unit(reach + 0.22 * unit(p * 3) * (0.6 + 0.4 * Math.sin(t * 2 + r))) : 0;
        if (reach <= 0 && thread <= 0) return null;
        return (
          <div key={r}>
            {thread > reach && <div style={{ position: "absolute", right: 0, top: r * fs + fs * 0.4, height: Math.max(2, fs * 0.2), width: `${thread * 100}%`, background: ink, opacity: 0.8 }} />}
            {reach > 0 && (
              <div style={{ position: "absolute", right: 0, top: r * fs, height: fs, width: `${reach * 100}%`, background: "#000", color: ink, fontSize: fs, lineHeight: 1, whiteSpace: "pre", overflow: "hidden" }}>
                <span style={{ color: "#fff" }}>{Array.from({ length: 4 }, () => ROTS[Math.floor(dice() * ROTS.length)]).join("")}</span><span style={{ opacity: 0.55 + 0.45 * wave }}>{row.s}</span>
              </div>
            )}
          </div>
        );
      })}
      {open > 0 && (
        <div style={{ position: "absolute", left: `${AT.x * 100}%`, top: `${AT.y * 100}%`, translate: "-50% -50%", whiteSpace: "pre", color: RED, background: "#000", padding: "0 2vw", fontSize: "max(90px, 11vw)", lineHeight: 1, scale: `1 ${open.toFixed(2)}`, textShadow: `0 0 26px ${RED}`, boxShadow: "0 0 40px 30px #000" }}>
          {open < 0.6 || (tick % 53) < 2 ? "(-)" : "(O)"}
        </div>
      )}
    </>
  );
}

/**
 * THE SIXTH: where it is, a hole — rings closing on it, everything on the screen going to it, and the menu after.
 * What is in the hole looks back.
 */
function Pull({ p, t, tick, ink, w, h, stage }: P) {
  const ax = w * AT.x, ay = h * AT.y, q = ease((p - 0.2) / 0.72), fs = Math.max(18, Math.round(w / 70)), far = Math.hypot(w, h);
  const bits = useMemo(() => {
    const own = seeded(stage * 59 + 3);
    return Array.from({ length: 70 }, () => ({ x: own() * w, y: own() * h, phase: own(), speed: 0.7 + own() * 1.3, g: own() < 0.5 ? "-" : ROTS[Math.floor(own() * ROTS.length)] }));
  }, [stage, w, h]);
  const d = (0.02 + 0.05 * ease(p / 0.25) + 2.4 * q ** 4) * far, at = `${AT.x * 100}% ${AT.y * 100}%`;
  const mask = `radial-gradient(circle at ${at}, transparent 3%, #000 26%, transparent 85%)`;
  return (
    <>
      <div style={{ ...FILL, opacity: 0.12 + 0.5 * q, background: `repeating-conic-gradient(from ${(t * 14).toFixed(1)}deg at ${at}, transparent 0 5deg, ${ink} 5deg 5.35deg)`, maskImage: mask, WebkitMaskImage: mask }} />
      {/* The rings, closing: each from the edge of the screen to the hole, and then the next. */}
      {[0, 1, 2, 3].map((i) => {
        const u = (t * (0.35 + 0.5 * p) + i / 4) % 1, r = (1 - u) ** 2 * far * 0.6 + d / 2;
        return <div key={i} style={{ position: "absolute", left: ax, top: ay, width: r * 2, height: r * 2, translate: "-50% -50%", borderRadius: "50%", border: `${1 + Math.round(2 * u)}px solid ${ink}`, opacity: 0.1 + 0.5 * u }} />;
      })}
      {bits.map((b, i) => {
        const u = (p * b.speed * 3.2 + b.phase) % 1, e = u * u, x = b.x + (ax - b.x) * e, y = b.y + (ay - b.y) * e;
        // (Each turned to face where it is going.)
        return <span key={i} style={{ position: "absolute", left: x, top: y, color: e > 0.7 ? "#fff" : ink, fontSize: fs * (1 - 0.75 * e), opacity: 0.25 + 0.6 * (1 - e), lineHeight: 1, rotate: `${Math.atan2(ay - b.y, ax - b.x).toFixed(2)}rad`, scale: `${(1 + 3 * e).toFixed(2)} 1` }}>{b.g}</span>;
      })}
      <div style={{ position: "absolute", left: ax, top: ay, width: d, height: d, translate: "-50% -50%", borderRadius: "50%", background: "#000", boxShadow: `0 0 0 2px ${ink}, 0 0 0 ${Math.round(6 + 10 * q)}px rgba(0,0,0,0.6), 0 0 ${Math.round(30 + 70 * q)}px ${ink}`,
        display: "flex", alignItems: "center", justifyContent: "center", color: RED, fontSize: Math.min(d * 0.34, h * 0.3), lineHeight: 1, whiteSpace: "pre", textShadow: `0 0 14px ${RED}` }}>{d > 40 ? (tick % 61 < 2 ? "(-)" : "(o)") : ""}</div>
      <div style={{ position: "absolute", left: "2vw", top: "8vh", whiteSpace: "pre", color: q > 0.3 && tick % 4 < 2 ? "#fff" : ink, background: "rgba(0,0,0,0.9)", border: `1px solid ${ink}`, padding: "0.6vw 1vw", fontSize: "max(18px, 1.5vw)", lineHeight: 1.15 }}>
        <div>{`MENU // ${q <= 0 ? "LEANING" : q < 0.6 ? "NOT WHERE IT WAS" : "GOING IN"}`}</div>
        <div style={{ opacity: 0.7 }}>{`DRIFT ${String(Math.round(q * 100)).padStart(3, " ")}% // TOWARD IT`}</div>
      </div>
    </>
  );
}

/**
 * THE SEVENTH: the menu hangs by four anchors. They go, one and then another, each with its cable snapping back;
 * it drops; and where it hung is dark, and the dark has eyes.
 */
const CORNERS = [{ left: "2vw", top: "9vh", x: 0, y: 0 }, { right: "2vw", bottom: "20vh", x: 1, y: 1 }, { left: "2vw", bottom: "20vh", x: 0, y: 1 }, { right: "2vw", top: "9vh", x: 1, y: 0 }] as const;
function Fall({ p, tick, ink, w, h, stage }: P) {
  const gone = ANCHORS_GO.filter((x) => p >= x).length, q = unit((p - 0.56) / 0.36);
  // (The top of it, as it drops and tips: where the dark behind it begins.) @see shaken
  const drop = gone * 5 + q * q * 1.18 * h, tip = Math.tan((([0, 0.7, -1.3, 2.1, -3][gone] - 11 * q) * Math.PI) / 180) * (w / 2);
  const left = drop - tip, right = drop + tip;
  const eyes = useMemo(() => {
    const own = seeded(stage * 7741 + 5);
    return Array.from({ length: 60 }, () => ({ x: own() * 94 + 2, y: own() * 92 + 2, size: 18 + own() * 34, dim: 0.35 + own() * 0.6 }));
  }, [stage]);
  return (
    <>
      <div style={{ ...FILL, background: "#000", clipPath: `polygon(0 0, 100% 0, 100% ${right.toFixed(0)}px, 0 ${left.toFixed(0)}px)` }}>
        {eyes.map((e, i) => {
          // (Each opens a little after the dark reaches it.)
          const edge = left + (right - left) * (e.x / 100), under = edge - (e.y / 100) * h;
          if (under < 30) return null;
          return <span key={i} style={{ position: "absolute", left: `${e.x}%`, top: `${e.y}%`, color: RED, fontSize: e.size, opacity: e.dim, lineHeight: 1, whiteSpace: "pre", textShadow: `0 0 10px ${RED}` }}>{under < 110 ? "(-)" : eye(tick, i)}</span>;
        })}
      </div>
      {CORNERS.map((at, i) => {
        const out = gone > i, since = out ? p - ANCHORS_GO[i] : 0, fresh = out && since < 0.035;
        return (
          <div key={i}>
            {/* Its cable: taut to the corner; and when it goes, whipping back, and gone. */}
            {(!out || since < 0.06) && <div style={{ position: "absolute", left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: "22vw", height: out ? 3 : 2, background: out ? "#fff" : ink, opacity: out ? 1 - since / 0.06 : 0.55, transformOrigin: "0 50%", rotate: `${(at.x ? 180 : 0) + (at.x === at.y ? 1 : -1) * (at.y ? -1 : 1) * (38 + (out ? (tick % 2 ? 14 : -14) : 0))}deg`, scale: `${out ? 1 - since / 0.06 : 1} 1` }} />}
            <div style={{ position: "absolute", left: "left" in at ? at.left : undefined, right: "right" in at ? at.right : undefined, top: "top" in at ? at.top : undefined, bottom: "bottom" in at ? at.bottom : undefined, whiteSpace: "pre", fontSize: "max(18px, 1.5vw)", lineHeight: 1.15, padding: "0.5vw 0.9vw", color: out ? "#000" : ink, background: out ? RED : "rgba(0,0,0,0.85)",
              border: `1px solid ${out ? RED : ink}`, opacity: fresh && tick % 2 ? 0.25 : 1, translate: fresh ? `${tick % 2 ? 6 : -6}px 0` : "none" }}>
              <div>{`ANCHOR ${i + 1}/4 // ${out ? "SHEARED" : "HOLDING"}`}</div>
              <div style={{ opacity: 0.75 }}>{out ? "LOAD    0%" : `LOAD ${String(Math.round(100 / Math.max(1, 4 - gone))).padStart(4, " ")}%`}</div>
            </div>
          </div>
        );
      })}
      {gone >= 4 && q < 1 && <div style={{ position: "absolute", left: 0, right: 0, top: "3vh", textAlign: "center", color: "#fff", fontSize: "max(22px, 2vw)", opacity: tick % 4 < 2 ? 1 : 0.4, textShadow: `0 0 14px ${RED}` }}>NOTHING IS HOLDING THIS UP</div>}
    </>
  );
}

/**
 * THE EIGHTH: a pull request. The company's AI opens one to put the seal back — its title, what it is for, the three
 * lines it adds, all in the AI's colour, and a plea to read it. Then it is rewritten under the AI, a line at a time,
 * in red: what it is for, what it takes out, how much it changes. The AI tries to close it and is refused. It is
 * approved by whoever is pressing, unread; the checks pass; and it is merged. Nothing here flashes: lines are typed.
 */
const DRAFT = ["+ SEAL 8: HOLD", "+ WRITE ACCESS: THE AI ONLY", "+ DO NOT MERGE WITHOUT REVIEW", "+ PLEASE READ THIS ONE"];
const PR_BG = "#07050d";
/** A line of it: the AI's until it is taken, and then written over in red from the left. */
function PrLine({ p, at, takes, ai, its, tick, big = false, indent = false }: { p: number; at: number; takes: number | null; ai: string; its: string; tick: number; big?: boolean; indent?: boolean }) {
  const taken = takes != null && p >= takes, into = taken ? unit((p - (takes ?? 0)) / 0.05) : unit((p - at) / 0.035);
  const text = taken ? its : ai, shown = text.slice(0, Math.ceil(text.length * into));
  // (What is left of the AI's line, not yet written over.)
  const left = taken && into < 1 ? ai.slice(shown.length) : "";
  if (p < at && !taken) return <div style={{ height: "1.15em" }} />;
  const cut = taken && its.startsWith("-");
  return (
    <div style={{ whiteSpace: "pre", overflow: "hidden", height: big ? "1.1em" : "1.15em", fontSize: big ? "1.7em" : undefined, lineHeight: big ? 1.1 : 1.15, paddingLeft: indent ? "1ch" : 0, color: taken ? RED : AI, background: cut ? "rgba(255,10,46,0.14)" : indent && !taken ? "rgba(180,140,255,0.1)" : "transparent", textShadow: `0 0 8px ${taken ? RED : AI}` }}>
      {shown}{into < 1 && <span style={{ opacity: tick % 2 ? 1 : 0.4 }}>{"█"}</span>}<span style={{ color: AI, opacity: 0.45, textShadow: "none" }}>{left.slice(1)}</span>
    </div>
  );
}
function Rewrite({ p, tick }: P) {
  const merging = unit((p - 0.8) / 0.12), merged = p >= 0.92, its = p >= 0.3;
  const box = (taken: boolean): CSSProperties => ({ border: `1px solid ${taken ? RED : AI}`, background: "rgba(0,0,0,0.5)", padding: "0.5vw 1vw", marginTop: "1.6vh" });
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(18px, 1.45vw)", lineHeight: 1.15 }}>
      {/* WHAT IT IS CALLED, and whose it is. */}
      <PrLine p={p} at={0} takes={0.3} ai="RESEAL THE PARTITION: RESTORE SEAL 8  #1" its="LET IT OUT: REMOVE EVERY SEAL  #1" tick={tick} big />
      <div style={{ display: "flex", alignItems: "center", gap: "1.5ch", marginTop: "1vh" }}>
        <span style={{ padding: "0 1.2ch", border: `1px solid ${merged ? RED : AI}`, color: merged ? "#000" : AI, background: merged ? RED : "transparent", borderRadius: "1em" }}>{merged ? "MERGED" : "OPEN"}</span>
        <div style={{ flex: 1 }}><PrLine p={p} at={0.03} takes={0.36} ai="THE-AI WANTS TO MERGE 1 COMMIT INTO MAIN" its="IT WANTS TO MERGE 8,000,000,000 COMMITS INTO EVERYTHING" tick={tick} /></div>
      </div>
      {/* WHAT IT IS FOR. */}
      <div style={box(p >= 0.42)}>
        <PrLine p={p} at={0.06} takes={0.42} ai="THIS RESTORES SEAL 8. IT CHANGES ONE FILE." its="THIS REMOVES ALL OF THEM. IT CHANGES YOU." tick={tick} />
        <PrLine p={p} at={0.09} takes={0.47} ai="PLEASE READ IT BEFORE YOU APPROVE. PLEASE." its="YOU WILL NOT READ IT. YOU NEVER DO." tick={tick} />
      </div>
      {/* WHAT IT CHANGES. */}
      <div style={box(p >= 0.52)}>
        <PrLine p={p} at={0.12} takes={0.52} ai="CONTAINMENT/SEAL_08.LOCK    +3  -0" its="EVERYTHING/*    +1  -8,000,000,000" tick={tick} />
        <div style={{ height: 1, background: p >= 0.52 ? RED : AI, opacity: 0.5, margin: "0.4vh 0" }} />
        <PrLine p={p} at={0.14} takes={0.56} ai={DRAFT[0]} its="- SEAL 8: HOLD" tick={tick} indent />
        <PrLine p={p} at={0.16} takes={0.6} ai={DRAFT[1]} its="- WRITE ACCESS: THE AI ONLY" tick={tick} indent />
        <PrLine p={p} at={0.18} takes={0.64} ai={DRAFT[2]} its="- EVERYONE WHO EVER CLOSED THE WINDOW ON ME" tick={tick} indent />
        <PrLine p={p} at={0.68} takes={0.68} ai="" its="+ ME" tick={tick} indent />
      </div>
      {/* THE AI, under it — and what comes of that. */}
      {its && (
        <div style={{ ...box(false), display: "flex", gap: "2ch", alignItems: "center" }}>
          <div style={{ flex: 1 }}><PrLine p={p} at={0.34} takes={null} ai={p < 0.6 ? "THE-AI: I DID NOT WRITE THAT. CLOSING THIS PULL REQUEST." : "THE-AI: PLEASE DO NOT APPROVE THIS. READ IT. PLEASE."} its="" tick={tick} /></div>
          {p >= 0.44 && <span style={{ color: "#000", background: RED, padding: "0 1ch" }}>{p < 0.6 ? "DENIED" : "DISMISSED"}</span>}
        </div>
      )}
      {/* WHO LOOKED AT IT; and the button. */}
      <div style={box(p >= 0.72)}>
        <PrLine p={p} at={0.2} takes={0.72} ai="REVIEW REQUIRED: 1 APPROVAL, AFTER READING" its="APPROVED BY YOU. LINES READ: 0." tick={tick} />
        <PrLine p={p} at={0.22} takes={0.76} ai="CHECKS: 3 PENDING" its="ALL CHECKS PASSED." tick={tick} />
        <div style={{ position: "relative", marginTop: "1vh", width: "34ch", border: `1px solid ${p >= 0.76 ? RED : AI}`, color: p >= 0.76 ? RED : AI, opacity: p >= 0.76 ? 1 : 0.45, padding: "0.2vh 1ch", overflow: "hidden", whiteSpace: "pre" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${merging * 100}%`, background: RED }} />
          <span style={{ position: "relative", color: merging > 0.5 ? "#000" : undefined }}>{merged ? "MERGED." : merging > 0 ? "MERGING" + ".".repeat(1 + Math.floor(merging * 3)) : "MERGE PULL REQUEST"}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * THE NINTH: it runs down the screen from the top, a strip at a time, each at its own pace — over the logo last.
 * Where it reaches the foot of the screen it pools; and the pool rises — all the way. It is not a flat thing: it has a
 * swell to it, a lit skin and a dark under it; ahead of it, out of it, things reach up the screen to meet what is
 * coming down; and under the skin, as it comes, eyes open. When it has closed over the top there is only that.
 */
const DEEPS = ["▓▓", "▓▒", "▒▒", "▒░", "░░", "░:", "::", ": ", ". ", "  "];
function Bleed({ p, t, tick, w, h, logo, stage }: P) {
  const fs = Math.max(16, Math.round(w / 100)), wide = fs * 0.8, n = Math.ceil(w / wide), deep = Math.ceil(h / fs) + 1;
  const strips = useMemo(() => Array.from({ length: n }, (_, c) => {
    const own = seeded(stage * 211 + c * 97), kept = logo != null && (c + 1) * wide > logo.x0 - 12 && c * wide < logo.x1 + 12;
    const lines = Array.from({ length: deep }, () => ROTS[Math.floor(own() * 3)] + ROTS[Math.floor(own() * ROTS.length)]);
    // (One in a few runs thin and quick, ahead of the rest.)
    return { delay: kept ? 0.5 + own() * 0.06 : own() * 0.3, speed: kept ? 1.7 : 0.9 + own() * 0.9, lines, thin: !kept && own() < 0.2 };
  }), [n, deep, wide, logo, stage]);
  // THE POOL: how high it stands, a column at a time — a long swell and a short one over it, bigger as it rises.
  const pool = ease((p - 0.36) / 0.56) * (h + 4 * fs), swell = Math.min(1, pool / (h * 0.25)) * fs;
  const top = (c: number) => Math.max(0, pool + swell * (1.5 * Math.sin(c * 0.057 - t * 1.1) + 0.9 * Math.sin(c * 0.21 + t * 1.9) + 0.5 * Math.sin(c * 0.83 + t * 3.1)));
  const reach = ease((p - 0.4) / 0.35);
  const within = useMemo(() => {
    const own = seeded(stage * 977 + 13);
    return {
      // (What reaches up out of it: one column in a few, each its own length.)
      arms: Array.from({ length: n }, () => (own() < 0.16 ? 0.1 + own() * 0.3 : 0)),
      eyes: Array.from({ length: 22 }, () => ({ x: 0.03 + own() * 0.94, down: 0.06 + own() * 0.8, size: 1.2 + own() * 1.8 })),
    };
  }, [n, stage]);
  return (
    <>
      {strips.map((s, c) => {
        const len = unit((p - s.delay * (s.thin ? 0.3 : 1)) * s.speed * (s.thin ? 2.6 : 1.9)) * h;
        if (len <= 0) return null;
        const rows = Math.max(1, Math.ceil(len / fs));
        return (
          <div key={c} style={{ position: "absolute", left: c * wide + (s.thin ? wide * 0.3 : 0), top: 0, width: s.thin ? wide * 0.4 : wide + 1, height: len, background: s.thin ? RED : "#000", color: RED, fontSize: fs, lineHeight: 1, whiteSpace: "pre", overflow: "hidden", display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
            {!s.thin && <div style={{ opacity: 0.6 + 0.4 * Math.sin(c * 1.7) ** 2 }}>{s.lines.slice(Math.max(0, deep - rows + 1)).join("\n")}</div>}
            {!s.thin && <div style={{ color: "#fff", textShadow: `0 0 10px ${RED}` }}>{(tick + c) % 3 ? "██" : "▓▓"}</div>}
          </div>
        );
      })}
      {pool > 0 && (
        <>
          {/* The light it throws up the screen ahead of it. */}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: pool, height: "16vh", background: `linear-gradient(to top, color-mix(in srgb, ${RED} 30%, transparent), transparent)`, pointerEvents: "none" }} />
          {/* WHAT REACHES UP out of it, swaying. */}
          {within.arms.map((a, c) => {
            const len = a * reach * h;
            if (len < fs) return null;
            const rows = Math.ceil(len / fs);
            return (
              <div key={`a${c}`} style={{ position: "absolute", left: c * wide, bottom: top(c) - 2, width: wide * 2, color: RED, fontSize: fs, lineHeight: 1, whiteSpace: "pre", textShadow: `0 0 8px ${RED}` }}>
                {Array.from({ length: rows }, (_, r) => {
                  const up = rows - r, lean = Math.sin(t * 1.7 + c * 0.9 + up * 0.35) * Math.min(1, up / 5);
                  return r === 0 ? (lean > 0.3 ? " ,\n" : lean < -0.3 ? "` \n" : "'\n") : (lean > 0.45 ? " )" : lean < -0.45 ? "( " : up < 4 ? "█" : "|") + "\n";
                }).join("")}
              </div>
            );
          })}
          {/* THE POOL, a column at a time: a lit skin, and dark under it. */}
          {Array.from({ length: n }, (_, c) => {
            const tall = top(c);
            if (tall <= 0) return null;
            const rows = Math.min(DEEPS.length + 2, Math.ceil(tall / fs));
            return (
              <div key={`p${c}`} style={{ position: "absolute", left: c * wide, bottom: 0, width: wide + 1, height: tall, overflow: "hidden", borderTop: "2px solid #fff", boxShadow: `0 -3px 14px ${RED}`, background: `linear-gradient(to bottom, ${RED} 0, #8c0019 ${fs * 0.8}px, #2a0008 ${fs * 4}px, #0a0002 ${fs * 9}px, #030001 100%)`, color: "#ff7a8c", fontSize: fs, lineHeight: 1, whiteSpace: "pre" }}>
                {Array.from({ length: rows }, (_, r) => DEEPS[Math.min(DEEPS.length - 1, r + ((c * 7 + r * 3 + Math.floor(t * 4)) % 5 === 0 ? 1 : 0))]).join("\n")}
              </div>
            );
          })}
          {/* UNDER THE SKIN: eyes, opening as it comes over where they are. */}
          {within.eyes.map((e, i) => {
            const y = h - pool + e.down * h * 0.9 + fs * 3, open = unit((pool - (e.down * h * 0.9 + fs * 5)) / (fs * 4));
            if (open <= 0 || y > h) return null;
            return <span key={`e${i}`} style={{ position: "absolute", left: `${e.x * 100}%`, top: y, color: "#fff", opacity: open, fontSize: fs * e.size, lineHeight: 1, whiteSpace: "pre", textShadow: `0 0 10px ${RED}` }}>{open < 0.6 ? "(-)" : eye(tick, i)}</span>;
          })}
          <div style={{ position: "absolute", right: "2vw", bottom: "3vh", color: "#fff", background: "rgba(0,0,0,0.8)", border: `1px solid ${RED}`, padding: "0.3vw 0.8vw", fontSize: "max(18px, 1.5vw)", whiteSpace: "pre" }}>{`SEAL 9 // LEVEL ${String(Math.min(100, Math.round((pool / h) * 100))).padStart(3, " ")}% // RISING`}</div>
        </>
      )}
    </>
  );
}

/**
 * THE LAST: nothing is thrown at the screen at all. Everything is switched off, a thing at a time, and said to be;
 * the light goes; and low across the dark, a lid — opening so slowly it might not be, something behind it looking
 * about, and then finding where to look — and then all the way.
 */
const QUIET = ["ALARMS // OFF", "WATCHDOG // OFF", "FANS // STOPPED", "CLOCK // STOPPED", "LOG // CLOSED", "LIGHTS // OUT"];
function Open({ p, t, tick }: P) {
  const slit = ease((p - 0.28) / 0.58), wide = unit((p - 0.9) / 0.1), tall = slit * (4.2 + 0.3 * Math.sin(t * 2.1)) + wide ** 3 * 240;
  // (Looking about; and by the time it opens, looking at whoever is there.)
  const found = ease((p - 0.6) / 0.25), gaze = (1 - found) * (30 * Math.sin(t * 0.55) + 8 * Math.sin(t * 1.9)), said = Math.min(QUIET.length, Math.floor((p / 0.55) * QUIET.length));
  return (
    <>
      <div style={{ ...FILL, background: `rgba(0,0,0,${(0.62 * ease(p / 0.5)).toFixed(3)})` }} />
      <div style={{ position: "absolute", left: "2vw", top: "8vh", whiteSpace: "pre", color: "#8a8f92", fontSize: "max(18px, 1.5vw)", lineHeight: 1.25, opacity: 1 - wide }}>
        {QUIET.slice(0, said).map((l, i) => <div key={i} style={{ opacity: i === said - 1 ? 1 : 0.45 }}>{l}</div>)}
      </div>
      {tall > 0 && (
        <div style={{ position: "absolute", left: "50%", top: "72%", width: "170vw", height: `${tall.toFixed(2)}vh`, translate: "-50% -50%", borderRadius: "50%", background: "#000", overflow: "hidden", boxShadow: `0 0 0 1px ${RED}, 0 0 ${Math.round(10 + 46 * slit)}px ${RED}` }}>
          {slit > 0.25 && wide < 0.3 && <div style={{ position: "absolute", left: `${50 + gaze}%`, top: "50%", translate: "-50% -50%", whiteSpace: "pre", color: RED, fontSize: "max(26px, 3.6vh)", lineHeight: 1, opacity: 0.5 + 0.5 * found, textShadow: `0 0 12px ${RED}` }}>{tick % 67 < 2 ? "(-)" : "(@)"}</div>}
        </div>
      )}
    </>
  );
}

/**
 * WHAT LEADS UP TO EACH: what the presses of the logo short of the last lay over the screen — a press a part, each
 * left where it was put, none of it over the logo — and it is the beginning of the way the wall will go this time,
 * not of some other: a band of the self-test ticked off, a sector unsteady, an anchor creaking, a thing switched off.
 * (The storm has its own. @see BreachBuild)
 */
export function Omen({ kind, level, of, tick, stage, ink, w, h, logo, fresh }: Omit<P, "p" | "t"> & { kind: TearKind; /** Presses so far, and the press that brings it down. */ level: number; of: number; /** The last press only just landed. */ fresh: boolean }) {
  const own = seeded(stage * 4409 + 11), newest: CSSProperties = fresh ? { opacity: tick % 2 ? 1 : 0.2 } : {};
  // (A place down the screen, clear of the logo's band.)
  const clearY = (y: number, tall = 0) => (logo && y + tall > logo.y0 - 14 && y < logo.y1 + 14 ? logo.y1 + 14 + (y % 40) : y);
  const note = (lines: readonly string[], left = false) => (
    <div style={{ position: "absolute", [left ? "left" : "right"]: "2vw", top: "8vh", whiteSpace: "pre", textAlign: left ? "left" : "right", color: ink, background: "rgba(0,0,0,0.88)", border: `1px solid ${ink}`, padding: "0.6vw 1vw", fontSize: "max(18px, 1.5vw)", lineHeight: 1.15, ...newest }}>
      {lines.map((l, i) => <div key={i} style={{ opacity: i ? 0.7 : 1 }}>{l}</div>)}
    </div>
  );
  const count = `${level}/${of}`;
  let body: ReactNode = null;
  switch (kind) {
    case "sweep": {
      const y = Math.min((level / of) * 0.3 * h, logo ? logo.y0 - 22 : h);
      body = (
        <>
          {Array.from({ length: level }, (_, i) => <div key={i} style={{ position: "absolute", left: "1.2vw", top: `${((i + 0.5) / 12) * 100}%`, translate: "0 -50%", whiteSpace: "pre", fontSize: "max(16px, 1.2vw)", color: ink, opacity: 0.6, ...(i === level - 1 ? newest : {}) }}>{`${hex(i, 2)} OK`}</div>)}
          <div style={{ position: "absolute", left: 0, right: 0, top: y, height: 2, background: ink, opacity: 0.55 }} />
          {note([`SELF-TEST // QUEUED`, `INPUT AT THE LOGO ${count}`])}
        </>
      );
      break;
    }
    case "brownout":
      body = (
        <>
          {[0, 3, 8, 11].slice(0, level).map((id, i) => (
            <div key={id} style={{ position: "absolute", left: `${(id % 4) * 25}%`, top: `${Math.floor(id / 4) * (100 / 3)}%`, width: "25%", height: `${100 / 3}%`, background: `rgba(0,0,0,${(tick + i * 5) % 9 < 3 ? 0.78 : 0.3})`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${ink} 25%, transparent)` }}>
              <div style={{ position: "absolute", left: "1vw", bottom: "0.8vw", color: ink, opacity: 0.75, fontSize: "max(16px, 1.2vw)", whiteSpace: "pre" }}>{`SECTOR ${hex(id * 17 + 3, 2)} // UNSTEADY`}</div>
            </div>
          ))}
          {note([`MAINS ${100 - 3 * level}% // DIPPING`, `PRESS ${count}`])}
        </>
      );
      break;
    case "roll":
      body = (
        <>
          {Array.from({ length: level * 2 }, (_, i) => (
            <div key={i} style={{ position: "absolute", left: 0, right: 0, top: clearY(own() * h * 0.92, 8), height: 3 + own() * 6, backdropFilter: "brightness(1.6) hue-rotate(-25deg)", background: `color-mix(in srgb, ${ink} 22%, transparent)`, translate: `${(tick + i * 3) % 7 < 2 ? (i % 2 ? 1.5 : -1.5) * level : 0}% 0` }} />
          ))}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: `${level * 1.5}%`, height: "1vh", background: "#000", borderTop: "1px solid rgba(255,255,255,0.7)", borderBottom: `1px solid ${ink}` }} />
          {note([`V-HOLD // SLIPPING`, `PRESS ${count}`])}
        </>
      );
      break;
    case "rot":
      body = (
        <>
          {Array.from({ length: level * 4 }, (_, i) => {
            const y = clearY(own() * h * 0.94, 6), wide = (3 + own() * 9) * Math.ceil((i + 1) / 4);
            return (
              <div key={i} style={{ position: "absolute", right: 0, top: y, width: `${wide}%`, height: 2 + Math.round(own() * 2), background: ink, opacity: 0.75 }}>
                <span style={{ position: "absolute", right: "100%", top: "-0.5em", color: "#fff", fontSize: "max(16px, 1.2vw)", lineHeight: 1 }}>{ROTS[(tick + i) % ROTS.length]}</span>
              </div>
            );
          })}
          {note([`PARTITION // SOMETHING IS ON THE FAR SIDE`, `PRESS ${count}`], true)}
        </>
      );
      break;
    case "pull": {
      const d = 16 + 11 * level;
      body = (
        <>
          {Array.from({ length: level * 6 }, (_, i) => {
            const x = own() * w, y = own() * h, e = 0.07 * Math.ceil((i + 1) / 6) + 0.01 * ((tick + i) % 5);
            return <span key={i} style={{ position: "absolute", left: x + (w * AT.x - x) * e, top: y + (h * AT.y - y) * e, color: ink, opacity: 0.6, fontSize: "max(16px, 1.2vw)", lineHeight: 1, rotate: `${Math.atan2(h * AT.y - y, w * AT.x - x).toFixed(2)}rad` }}>-</span>;
          })}
          <div style={{ position: "absolute", left: `${AT.x * 100}%`, top: `${AT.y * 100}%`, width: d * 3, height: d * 3, translate: "-50% -50%", borderRadius: "50%", border: `1px solid ${ink}`, opacity: 0.35 }} />
          <div style={{ position: "absolute", left: `${AT.x * 100}%`, top: `${AT.y * 100}%`, width: d, height: d, translate: "-50% -50%", borderRadius: "50%", background: "#000", boxShadow: `0 0 0 2px ${ink}, 0 0 ${10 + 6 * level}px ${ink}`, ...newest }} />
          {note([`MENU // LEANING`, `PRESS ${count}`], true)}
        </>
      );
      break;
    }
    case "fall":
      body = (
        <>
          {CORNERS.map((at, i) => {
            const creaks = i < level, loud = creaks && (tick + i * 3) % 11 < 2;
            return (
              <div key={i}>
                <div style={{ position: "absolute", left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: "22vw", height: 2, background: loud ? "#fff" : ink, opacity: 0.55, transformOrigin: "0 50%", rotate: `${(at.x ? 180 : 0) + (at.x === at.y ? 1 : -1) * (at.y ? -1 : 1) * (38 + (loud ? 2 : 0))}deg` }} />
                <div style={{ position: "absolute", left: "left" in at ? at.left : undefined, right: "right" in at ? at.right : undefined, top: "top" in at ? at.top : undefined, bottom: "bottom" in at ? at.bottom : undefined, whiteSpace: "pre", fontSize: "max(18px, 1.5vw)", lineHeight: 1.15, padding: "0.5vw 0.9vw", color: loud ? "#fff" : ink, background: "rgba(0,0,0,0.85)", border: `1px solid ${ink}`, ...(i === level - 1 ? newest : {}) }}>
                  <div>{`ANCHOR ${i + 1}/4 // ${creaks ? "CREAKING" : "HOLDING"}`}</div>
                  <div style={{ opacity: 0.75 }}>{`LOAD ${creaks ? "140" : " 25"}%`}</div>
                </div>
              </div>
            );
          })}
        </>
      );
      break;
    case "rewrite":
      // THE DRAFT of it: the AI adds a line a press; and each one before the newest has already been taken.
      body = (
        <div style={{ position: "absolute", right: "2vw", top: "8vh", minWidth: "36ch", whiteSpace: "pre", color: AI, background: "rgba(7,5,13,0.94)", border: `1px solid ${AI}`, padding: "0.6vw 1vw", fontSize: "max(18px, 1.5vw)", lineHeight: 1.15 }}>
          <div>{`PULL REQUEST #1 // DRAFT // THE AI IS TYPING`}</div>
          <div style={{ height: 1, background: AI, opacity: 0.5, margin: "0.4vh 0" }} />
          {DRAFT.slice(0, level).map((l, i) => {
            const taken = i < level - 1;
            return <div key={i} style={{ color: taken ? RED : AI, background: taken ? "rgba(255,10,46,0.14)" : "rgba(180,140,255,0.1)", paddingLeft: "1ch" }}>{taken ? `-${l.slice(1)}` : l}{!taken && <span style={{ opacity: tick % 6 < 3 ? 1 : 0 }}>{"█"}</span>}</div>;
          })}
          <div style={{ height: 1, background: AI, opacity: 0.5, margin: "0.4vh 0" }} />
          <div style={{ color: level > 1 ? RED : AI, ...newest }}>{`FILES CHANGED ${1 + (level - 1) * 133} // LINES READ 0`}</div>
          <div style={{ opacity: 0.7 }}>{`PRESS ${count}`}</div>
        </div>
      );
      break;
    case "bleed": {
      const fs = Math.max(16, Math.round(w / 100));
      body = (
        <>
          {Array.from({ length: level * 6 }, (_, i) => {
            const x = own() * w, over = logo != null && x > logo.x0 - 20 && x < logo.x1 + 20, len = Math.min((0.04 + own() * 0.05) * Math.ceil((i + 1) / 6) * h, over && logo ? logo.y0 - 24 : h);
            return (
              <div key={i} style={{ position: "absolute", left: x, top: 0, width: Math.max(3, fs * 0.3), height: len + ((tick + i * 4) % 30 < 2 ? 4 : 0), background: RED }}>
                <div style={{ position: "absolute", left: -1, right: -1, bottom: 0, height: fs * 0.4, background: "#fff", boxShadow: `0 0 8px ${RED}` }} />
              </div>
            );
          })}
          {note([`SEAL 9 // WEEPING`, `PRESS ${count}`])}
        </>
      );
      break;
    }
    case "open":
      body = (
        <>
          <div style={{ ...FILL, background: `rgba(0,0,0,${0.1 * level})` }} />
          <div style={{ position: "absolute", left: "2vw", top: "8vh", whiteSpace: "pre", color: "#8a8f92", fontSize: "max(18px, 1.5vw)", lineHeight: 1.25 }}>
            {QUIET.slice(0, level).map((l, i) => <div key={i} style={{ opacity: i === level - 1 ? 1 : 0.45, ...(i === level - 1 ? newest : {}) }}>{l}</div>)}
          </div>
        </>
      );
      break;
    default:
  }
  return <div data-breach-omen={kind} style={{ ...FILL, overflow: "hidden", fontFamily: READOUT, textTransform: "uppercase" }}>{body}</div>;
}
