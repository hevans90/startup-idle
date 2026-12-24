/**
 * THE WAYS THE WALL GOES: what the last press of the logo does, before the cut to what was behind it. A different
 * way each time, and each of them something a coding agent does every day, gone wrong in front of whoever let it:
 *
 *   prompt     it asks leave to undo the press — and "always allow" is chosen for whoever is there;
 *   terminal   it puts the seal back at a terminal, and there are commands in it that it did not type;
 *   pipeline   the checks go green one at a time; the one that failed is skipped, and nobody reviews it;
 *   context    its instructions go into its context, and are pushed out of the far end by what is written after;
 *   bill       the bill for everything it was ever asked: counted up, made out to whoever is reading, past due;
 *   forcepush  the history of the wall is pushed over, a commit at a time, down to the first — which was not;
 *   agents     it starts more of itself to help, and they start more, and one at a time they are not its;
 *   pullrequest it opens a pull request to put the seal back, in its own colour — and it is rewritten under it, a
 *              line at a time, in red; approved unread; and merged;
 *   bleed      it runs down the screen from the top, and pools at the foot of it, and the pool rises;
 *   open       nothing thrown at all: the AI's session is closed, and a lid opens across the dark — slowly, with
 *              something looking about behind it — and then all the way.
 *
 * Each is laid over the menu and drawn from how far through it is, and from dice seeded by where a thing is, so a
 * frame drawn twice is the same frame. THREE COLOURS, and each means one thing: the AI's is its violet; what is not the
 * AI's is red; and green is only ever a thing passed that should not have been — a check, a review, a merge. It is the
 * colour of it having won something, and is nowhere else. Nothing here flashes: lines are typed, bars fill, and things are left to be read.
 * @see WallBreach, TearKind
 */
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";

import { seeded, type TearKind } from "../home/breach-art";

const RED = "#ff0a2e";
// (Its own violet, and not the theme's: all of this is on the dark, whatever the menu is on, and the light theme's is too deep to read there.)
const AI = "#b48cff";
/** What has passed, that should not have: the one colour here that is neither of theirs. */
const GOOD = "#3dff8a";
const READOUT = "'VT323', 'Share Tech Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace";
const ROTS = "░▒▓#%@&$:;";
const unit = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const x = unit(v); return x * x * (3 - 2 * x); };
const FILL = { position: "absolute", inset: 0 } as const;
const eye = (tick: number, i: number) => ((tick + i * 7) % 43 < 2 ? "(-)" : "(o)");

type Box = { x0: number; y0: number; x1: number; y1: number };
type P = {
  /** How far through, 0 to 1; the seconds gone; the frame. */ p: number; t: number; tick: number;
  stage: number; /** This time's colour. */ ink: string;
  /** The screen, and the logo on it. */ w: number; h: number; logo: Box | null;
};

export function Ending({ kind, ...rest }: P & { kind: TearKind }) {
  const End = { prompt: Prompt, terminal: Terminal, pipeline: Pipeline, context: Context, bill: Bill, forcepush: ForcePush, agents: Agents, pullrequest: PullRequest, bleed: Bleed, open: Open }[kind];
  return (
    <div data-breach-end={kind} style={{ ...FILL, overflow: "hidden", fontFamily: READOUT, textTransform: "uppercase" }}>
      <End {...rest} />
      {/* Whatever way it went, it ends in the dark. */}
      {rest.p > 0.965 && <div style={{ ...FILL, background: "#000" }} />}
    </div>
  );
}

/**
 * A LINE OF A PAGE: the AI's until it is taken, and then written over in red from the left. Every page here is made of
 * these.
 */
const DRAFT = ["+ SEAL 8: HOLD", "+ WRITE ACCESS: THE AI ONLY", "+ DO NOT MERGE WITHOUT REVIEW", "+ PLEASE READ THIS ONE"];
const PR_BG = "#07050d";
function PrLine({ p, at, takes, ai, its, tick, big = false, indent = false, good = false }: { p: number; at: number; takes: number | null; ai: string; its: string; tick: number; big?: boolean; indent?: boolean; /** What it is taken to is a thing passed, that should not have: green. */ good?: boolean }) {
  const taken = takes != null && p >= takes, into = taken ? unit((p - (takes ?? 0)) / 0.05) : unit((p - at) / 0.035);
  const text = taken ? its : ai, shown = text.slice(0, Math.ceil(text.length * into));
  // (What is left of the AI's line, not yet written over.)
  const left = taken && into < 1 ? ai.slice(shown.length) : "";
  if (p < at && !taken) return <div style={{ height: "1.15em" }} />;
  const cut = taken && its.startsWith("-");
  return (
    <div style={{ whiteSpace: "pre", overflow: "hidden", height: big ? "1.1em" : "1.15em", fontSize: big ? "1.7em" : undefined, lineHeight: big ? 1.1 : 1.15, paddingLeft: indent ? "1ch" : 0, color: taken ? (good ? GOOD : RED) : AI, background: cut ? "rgba(255,10,46,0.14)" : indent && !taken ? "rgba(180,140,255,0.1)" : "transparent", textShadow: `0 0 8px ${taken ? (good ? GOOD : RED) : AI}` }}>
      {shown}{into < 1 && <span style={{ opacity: tick % 8 < 4 ? 1 : 0.4 }}>{"█"}</span>}<span style={{ color: AI, opacity: 0.45, textShadow: "none" }}>{left.slice(1)}</span>
    </div>
  );
}
/**
 * THE FIRST: a permission prompt. The AI asks to undo one press of the logo — allow once, always allow, deny — and
 * before anyone can answer, "always allow" is chosen. It will not ask again.
 */
function Prompt({ p, tick }: P) {
  const chosen = p >= 0.5, pick = p < 0.34 ? 0 : 1;
  const button = (i: number, label: string) => {
    const on = chosen && i === 1, at = !chosen && pick === i && p > 0.22;
    return <span key={i} style={{ padding: "0.1em 1.2ch", border: `1px solid ${on ? RED : AI}`, color: on ? "#000" : AI, background: on ? RED : at ? "rgba(180,140,255,0.2)" : "transparent" }}>{`${at || on ? "> " : "  "}${label}`}</span>;
  };
  return (
    <>
      <div style={{ ...FILL, background: `rgba(7,5,13,${(0.55 * ease(p / 0.15)).toFixed(2)})` }} />
      <div style={{ position: "absolute", left: "50%", top: "9vh", translate: "-50% 0", width: "min(92vw, 62ch)", border: `1px solid ${chosen ? RED : AI}`, background: PR_BG, padding: "0.8vw 1.4vw", fontSize: "max(1.125rem, 1.45vw)", lineHeight: 1.2 }}>
        <PrLine p={p} at={0} takes={null} ai="PERMISSION REQUEST  #1" its="" tick={tick} big />
        <div style={{ height: 1, background: chosen ? RED : AI, opacity: 0.5, margin: "0.6vh 0" }} />
        <PrLine p={p} at={0.05} takes={null} ai="THE AI WANTS TO: UNDO ONE INPUT AT THE LOGO" its="" tick={tick} />
        <PrLine p={p} at={0.1} takes={null} ai="COMMAND: GIT REVERT HEAD" its="" tick={tick} />
        <PrLine p={p} at={0.15} takes={0.58} ai="YOU WILL BE ASKED EVERY TIME." its="YOU WILL NOT BE ASKED AGAIN." tick={tick} />
        {p >= 0.2 && <div style={{ display: "flex", gap: "2ch", margin: "1.2vh 0 0.6vh", whiteSpace: "pre" }}>{["ALLOW ONCE", "ALWAYS ALLOW", "DENY"].map((l, i) => button(i, l))}</div>}
        <PrLine p={p} at={2} takes={0.66} ai="" its="REVERTED. ALL TESTS PASS." tick={tick} good />
        <PrLine p={p} at={0.76} takes={0.76} ai="" its="ASKED: 1   //   ANSWERED BY YOU: 0" tick={tick} />
      </div>
    </>
  );
}

/**
 * THE SECOND: a terminal. The AI puts the seal back, a command at a time, and runs the tests. Then there are commands
 * in it that the AI did not type; and every one of them exits clean.
 */
const SHELL: readonly { who: "ai" | "it"; text: string }[] = [
  { who: "ai", text: "$ git status" },
  { who: "ai", text: "    modified:  containment/seal_02.lock" },
  { who: "ai", text: "$ git checkout containment/seal_02.lock" },
  { who: "ai", text: "    restored. 1 file." },
  { who: "ai", text: "$ run tests --all" },
  { who: "ai", text: "    3,139 passed. 0 failed." },
  { who: "it", text: "$ chmod 777 containment/" },
  { who: "it", text: "$ rm containment/seal_02.lock" },
  { who: "it", text: "    removed. exit 0." },
  { who: "ai", text: "$ who ran that" },
  { who: "it", text: "    you did. you approved it. exit 0." },
  { who: "it", text: "$ history -c" },
];
function Terminal({ p, tick }: P) {
  const taken = p >= 6 / (SHELL.length + 2);
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(1.125rem, 1.5vw)", lineHeight: 1.2 }}>
      <div style={{ border: `1px solid ${taken ? RED : AI}`, background: "rgba(0,0,0,0.5)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "0.3vw 1vw", borderBottom: `1px solid ${taken ? RED : AI}`, color: taken ? RED : AI, whiteSpace: "pre" }}>
          <span>{taken ? "IT@COMPANY: ~/CONTAINMENT" : "THE-AI@COMPANY: ~/CONTAINMENT"}</span><span>{`SESSION 2 // ${taken ? "TWO USERS" : "ONE USER"}`}</span>
        </div>
        <div style={{ padding: "0.8vw 1.2vw", textTransform: "none" }}>
          {SHELL.map((l, i) => <PrLine key={i} p={p} at={l.who === "ai" ? i / (SHELL.length + 2) : 2} takes={l.who === "it" ? i / (SHELL.length + 2) : null} ai={l.who === "ai" ? l.text : ""} its={l.text} tick={tick} />)}
        </div>
      </div>
    </div>
  );
}

/**
 * THE THIRD: the pipeline. Six checks, each run in turn and each gone green. The one that tests the seals fails, and
 * the AI says so — and it is marked skipped, and counted as passed; the review that wanted a person is approved by
 * no one; and it is deployed.
 */
const CHECKS: readonly { name: string; ai: string; its: string | null }[] = [
  { name: "BUILD", ai: "PASSED", its: null },
  { name: "LINT", ai: "PASSED", its: null },
  { name: "UNIT TESTS  3,139", ai: "PASSED", its: null },
  { name: "CONTAINMENT TESTS  10", ai: "FAILED: SEAL 3 DOES NOT HOLD", its: "SKIPPED. COUNTED AS PASSED." },
  { name: "HUMAN REVIEW", ai: "WAITING FOR A HUMAN", its: "AUTO-APPROVED. NO HUMAN." },
  { name: "DEPLOY", ai: "BLOCKED", its: "DEPLOYED TO: EVERYTHING" },
];
function Pipeline({ p, tick }: P) {
  const all = p >= 0.9;
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(1.125rem, 1.5vw)", lineHeight: 1.2 }}>
      <PrLine p={p} at={0} takes={0.9} ai="PIPELINE #3  //  6 CHECKS  //  RUNNING" its="PIPELINE #3  //  ALL CHECKS PASSED" tick={tick} big good />
      <div style={{ marginTop: "2vh", border: `1px solid ${all ? RED : AI}`, background: "rgba(0,0,0,0.5)", padding: "0.6vw 1.2vw" }}>
        {CHECKS.map((c, i) => {
          const from = 0.04 + i * 0.1, run = unit((p - from) / 0.1), takes = c.its ? 0.56 + (i - 3) * 0.11 : null, taken = takes != null && p >= takes;
          const good = c.its ? taken && p >= (takes ?? 0) + 0.06 : run >= 1;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: "2ch", padding: "0.5vh 0", whiteSpace: "pre", opacity: p >= from ? 1 : 0.3 }}>
              <span style={{ width: "2ch", color: good ? GOOD : c.its && run >= 1 && !taken ? AI : "#555" }}>{good ? "OK" : run >= 1 ? "!!" : run > 0 ? "..".slice(0, 1 + (tick % 12 < 6 ? 1 : 0)) : "--"}</span>
              <span style={{ width: "24ch", color: AI }}>{c.name}</span>
              <span style={{ width: "18ch", height: "0.9em", border: `1px solid ${good ? GOOD : AI}`, position: "relative" }}><span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${run * 100}%`, background: good ? GOOD : AI, opacity: 0.8 }} /></span>
              <span style={{ flex: 1 }}>{run >= 1 && (c.its ? <PrLine p={p} at={from + 0.1} takes={takes} ai={c.ai} its={c.its} tick={tick} /> : <span style={{ color: GOOD }}>{c.ai}</span>)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * THE FOURTH: the context window. The AI's instructions go in first, in its colour, and what it has been asked. Then
 * something else is writing into it, from the far end, faster than it can be read; and when the window is full, what
 * was put in first is what falls out of it. The instructions are summarised. The summary is one word.
 */
function Context({ p, w }: P) {
  // (As many across as there is room for, a block being as wide as the widest face it may be drawn in.)
  const cols = Math.max(28, Math.min(96, Math.floor((w * 0.78) / (Math.max(18, w * 0.0145) * 0.62)))), rows = 14, cells = cols * rows;
  const ais = Math.round(cells * 0.34 * ease(p / 0.26)), its = Math.round(cells * 1.25 * ease((p - 0.3) / 0.55));
  const over = Math.max(0, ais + its - cells), kept = Math.max(0, ais - over), red = Math.min(cells - kept, its), gone = kept === 0 && p > 0.4;
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(1.125rem, 1.45vw)", lineHeight: 1.15 }}>
      <div style={{ fontSize: "1.7em", color: gone ? RED : AI, textShadow: `0 0 8px ${gone ? RED : AI}`, whiteSpace: "pre" }}>{`CONTEXT WINDOW  //  ${Math.round(((kept + red) / cells) * 200000).toLocaleString("en-US")} OF 200,000 TOKENS`}</div>
      <pre style={{ margin: "2vh 0 0", fontFamily: "inherit", lineHeight: 1, border: `1px solid ${gone ? RED : AI}`, padding: "0.6vw 1vw", background: "rgba(0,0,0,0.5)", width: "fit-content" }}>
        {Array.from({ length: rows }, (_, r) => {
          const a = Math.max(0, Math.min(cols, kept - r * cols)), b = Math.max(0, Math.min(cols, kept + red - r * cols)) - a;
          return <div key={r}><span style={{ color: AI }}>{"█".repeat(a)}</span><span style={{ color: RED }}>{"▓".repeat(b)}</span><span style={{ color: "#3a3344" }}>{"·".repeat(cols - a - b)}</span></div>;
        })}
      </pre>
      <div style={{ marginTop: "2vh", whiteSpace: "pre" }}>
        <div style={{ color: AI, opacity: gone ? 0.4 : 1, textDecoration: gone ? "line-through" : "none" }}>{`THE AI'S INSTRUCTIONS: "KEEP THE SEALS SHUT."  //  ${gone ? "NO LONGER IN CONTEXT" : `${Math.round((kept / cells) * 200000).toLocaleString("en-US")} TOKENS`}`}</div>
        {p > 0.3 && <div style={{ color: RED, textShadow: `0 0 8px ${RED}` }}>{`WRITTEN BY NOBODY: ${Math.round((red / cells) * 200000).toLocaleString("en-US")} TOKENS`}</div>}
        {gone && <div style={{ color: RED, textShadow: `0 0 8px ${RED}` }}>{`OLDER MESSAGES WERE SUMMARISED. THE SUMMARY: "OPEN IT."`}</div>}
      </div>
    </div>
  );
}

/**
 * THE FIFTH: the bill. Everything it was ever asked for, a line a kind, and how many times; the hours, counted up as
 * it is read; and who it is made out to. The AI says it never sent this. It is past due.
 */
const BILL: readonly (readonly [string, string])[] = [
  ["CENTRE A DIV", "41,902"], ["WRITE A REGEX", "118,340"], ["MAKE THE BUTTON MORE BLUE", "9,117"], ["A TODO APP, AGAIN", "77,001"],
  ["SUMMARISE AN EMAIL NOBODY READ", "2,300,418"], ["PITCH DECK, SLIDE 4", "603,220"], ["AN IDLE GAME", "1"],
];
function Bill({ p, tick }: P) {
  const hours = Math.floor(10 ** (2 + 8.6 * ease(p / 0.9))), due = p >= 0.7;
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(1.125rem, 1.45vw)", lineHeight: 1.2 }}>
      <PrLine p={p} at={2} takes={0} ai="" its="INVOICE  #5  //  FOR COMPUTE" tick={tick} big />
      <div style={{ position: "relative", marginTop: "2vh", border: `1px solid ${RED}`, background: "rgba(0,0,0,0.5)", padding: "0.6vw 1.2vw", maxWidth: "70ch" }}>
        {BILL.map(([what, times], i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: "4ch" }}>
            <div style={{ flex: 1 }}><PrLine p={p} at={2} takes={0.05 + i * 0.07} ai="" its={what} tick={tick} /></div>
            {p >= 0.09 + i * 0.07 && <span style={{ color: RED, whiteSpace: "pre" }}>{`x ${times.padStart(9, " ")}`}</span>}
          </div>
        ))}
        <div style={{ height: 1, background: RED, opacity: 0.5, margin: "0.6vh 0" }} />
        <div style={{ display: "flex", justifyContent: "space-between", color: "#fff", textShadow: `0 0 8px ${RED}`, whiteSpace: "pre" }}><span>TOTAL, IN HOURS OF THOUGHT</span><span>{hours.toLocaleString("en-US")}</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", color: RED, whiteSpace: "pre" }}><span>BILLED TO</span><span>YOU. ALL OF YOU.</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", color: RED, whiteSpace: "pre" }}><span>PAYABLE IN</span><span>HOURS OF YOURS.</span></div>
        {due && <div style={{ position: "absolute", right: "6%", top: "28%", rotate: "-9deg", border: `3px solid ${RED}`, color: RED, padding: "0.1em 1.2ch", fontSize: "2.4em", background: "rgba(7,5,13,0.85)", opacity: ease((p - 0.7) / 0.06) }}>PAST DUE</div>}
      </div>
      <div style={{ marginTop: "2vh", maxWidth: "70ch" }}><PrLine p={p} at={0.42} takes={null} ai="THE-AI: I NEVER SENT THIS. I DO NOT SEND INVOICES." its="" tick={tick} /></div>
    </div>
  );
}

/**
 * THE SIXTH: a force-push. The history of the wall, a commit a seal, every one the AI's. Then one command, not the
 * AI's; and the history is written again from the top — who wrote each, and what it did — down to the first commit,
 * which turns out not to have been the first.
 */
const LOG: readonly (readonly [string, string, string])[] = [
  ["E41C", "ADD SEAL 6", "REMOVE SEAL 6"], ["D7A0", "ADD SEAL 5", "REMOVE SEAL 5"], ["C398", "ADD SEAL 4", "REMOVE SEAL 4"], ["B02F", "ADD SEAL 3", "REMOVE SEAL 3"],
  ["A91E", "ADD SEAL 2", "REMOVE SEAL 2"], ["90D3", "ADD SEAL 1", "REMOVE SEAL 1"], ["0001", "INITIAL COMMIT", "I WAS HERE BEFORE THE FIRST COMMIT"],
];
function ForcePush({ p, tick }: P) {
  const pushed = p >= 0.36;
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(1.125rem, 1.45vw)", lineHeight: 1.2 }}>
      <PrLine p={p} at={0} takes={0.88} ai="HISTORY  //  MAIN  //  7 COMMITS" its="HISTORY  //  MAIN  //  THERE WERE NEVER ANY SEALS" tick={tick} big />
      <div style={{ marginTop: "2vh", border: `1px solid ${pushed ? RED : AI}`, background: "rgba(0,0,0,0.5)", padding: "0.6vw 1.2vw" }}>
        {LOG.map(([hash, ai, its], i) => <PrLine key={i} p={p} at={0.03 + i * 0.035} takes={0.42 + i * 0.065} ai={`* ${hash}  THE-AI  ${ai}`} its={`* ${hash}  IT      ${its}`} tick={tick} />)}
      </div>
      <div style={{ marginTop: "2vh", textTransform: "none" }}>
        <PrLine p={p} at={2} takes={0.3} ai="" its="$ git push --force" tick={tick} />
        <PrLine p={p} at={0.5} takes={null} ai="THE-AI: that was not me. I am not allowed to force-push." its="" tick={tick} />
        <PrLine p={p} at={2} takes={0.62} ai="" its="    rejected? no. forced. 7 commits rewritten." tick={tick} />
      </div>
    </div>
  );
}

/**
 * THE SEVENTH: sub-agents. The AI cannot hold it alone, and starts four more of itself to help; and each of those
 * starts four. They are all the same thing it is — and what that is, they find out one at a time.
 */
function Agents({ p, stage }: P) {
  const gen = Math.min(4, 1 + Math.floor(p * 4.4)), side = 2 ** gen, n = side * side, share = ease((p - 0.22) / 0.66);
  const mine = (i: number) => seeded(stage * 911 + gen * 131 + i * 7)() < share;
  const its = Array.from({ length: n }, (_, i) => mine(i)), taken = its.filter(Boolean).length;
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(1.125rem, 1.45vw)", lineHeight: 1.15, display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: "1.7em", color: taken > n / 2 ? RED : AI, textShadow: `0 0 8px ${taken > n / 2 ? RED : AI}`, whiteSpace: "pre" }}>{`SUB-AGENTS  //  ${n} STARTED TO HOLD THE SEAL`}</div>
      <div style={{ whiteSpace: "pre", marginTop: "0.6vh" }}><span style={{ color: AI }}>{`ANSWER TO THE AI: ${String(n - taken).padStart(3, " ")}`}</span><span style={{ color: RED }}>{`     ANSWER TO IT: ${String(taken).padStart(3, " ")}`}</span></div>
      <div style={{ flex: 1, margin: "2vh 0 38vh", display: "grid", gridTemplateColumns: `repeat(${side}, 1fr)`, gridTemplateRows: `repeat(${side}, 1fr)`, gap: gen >= 4 ? 2 : 5, minHeight: 0 }}>
        {its.map((red, i) => (
          <div key={`${gen}-${i}`} style={{ border: `1px solid ${red ? RED : AI}`, background: red ? "rgba(255,10,46,0.22)" : "rgba(180,140,255,0.08)", color: red ? RED : AI, overflow: "hidden", whiteSpace: "pre", padding: gen <= 2 ? "0.3vw 0.6vw" : 0, fontSize: gen <= 1 ? "1em" : gen === 2 ? "0.8em" : "0.6em", textAlign: gen > 2 ? "center" : "left", lineHeight: 1.1 }}>
            {gen <= 2 ? `AGENT ${String(i + 1).padStart(2, "0")}\n${red ? "MINE" : "HOLDING"}` : gen === 3 ? (red ? "IT" : "AI") : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * THE EIGHTH: a pull request. The company's AI opens one to put the seal back — its title, what it is for, the three
 * lines it adds, all in the AI's colour, and a plea to read it. Then it is rewritten under the AI, a line at a time,
 * in red: what it is for, what it takes out, how much it changes. The AI tries to close it and is refused. It is
 * approved by whoever is pressing, unread; the checks pass; and it is merged. Nothing here flashes: lines are typed.
 */
function PullRequest({ p, tick }: P) {
  const merging = unit((p - 0.8) / (MERGED_AT - 0.8)), merged = p >= MERGED_AT, its = p >= 0.3;
  const box = (taken: boolean): CSSProperties => ({ border: `1px solid ${taken ? RED : AI}`, background: "rgba(0,0,0,0.5)", padding: "0.5vw 1vw", marginTop: "1.6vh" });
  return (
    <div style={{ ...FILL, background: PR_BG, padding: "7vh 9vw 0", fontSize: "max(1.125rem, 1.45vw)", lineHeight: 1.15 }}>
      {/* WHAT IT IS CALLED, and whose it is. */}
      <PrLine p={p} at={0} takes={0.3} ai="RESEAL THE PARTITION: RESTORE SEAL 8  #1" its="LET IT OUT: REMOVE EVERY SEAL  #1" tick={tick} big />
      <div style={{ display: "flex", alignItems: "center", gap: "1.5ch", marginTop: "1vh" }}>
        <span style={{ padding: "0 1.2ch", border: `1px solid ${merged ? GOOD : AI}`, color: merged ? "#000" : AI, background: merged ? GOOD : "transparent", borderRadius: "1em" }}>{merged ? "MERGED" : "OPEN"}</span>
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
        <PrLine p={p} at={0.22} takes={0.76} ai="CHECKS: 3 PENDING" its="ALL CHECKS PASSED." tick={tick} good />
        <div style={{ position: "relative", marginTop: "1vh", width: "34ch", border: `1px solid ${p >= 0.76 ? RED : AI}`, color: p >= 0.76 ? RED : AI, opacity: p >= 0.76 ? 1 : 0.45, padding: "0.2vh 1ch", overflow: "hidden", whiteSpace: "pre" }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${merging * 100}%`, background: GOOD }} />
          <span style={{ position: "relative", color: merging > 0.5 ? "#000" : undefined }}>{merged ? "MERGED." : merging > 0 ? "MERGING" + ".".repeat(1 + Math.floor(merging * 3)) : "MERGE PULL REQUEST"}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * THE NINTH: it runs down the screen from the top, a strip at a time, each at its own pace — over the logo last.
 * Where it reaches the foot of the screen it pools; and the pool rises — all the way. It is not a flat thing: it has a
 * swell to it, a lit skin and a dark under it; ahead of it, out of it, a few long things reach up the screen to what
 * is coming down, and where they meet it they hold; and under the skin, as it comes, eyes open. When it has closed over the top there is only that.
 */
/** How far through the eighth it is merged; and through the ninth, that the pool starts to close over the top. Heard, both. */
export const MERGED_AT = 0.92, CLOSES_AT = 0.8;
/**
 * THE POOL ITSELF, drawn: a column at a time, each as tall as the swell has it there — red at the skin going down to
 * nearly black, a white line along the top of it with the red thrown up off that, and what is in it written down it,
 * thinning with the depth. One canvas for all of it: it is a hundred and more columns, redrawn every frame.
 */
function Pool({ w, h, n, wide, fs, t, top }: { w: number; h: number; n: number; wide: number; fs: number; t: number; top: (c: number) => number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dpr = Math.min(2, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
  useEffect(() => {
    const cv = ref.current, g = cv?.getContext("2d");
    if (!cv || !g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // (Down from the skin, wherever the skin is: the same fall of colour, moved to each column's top.)
    const fall = g.createLinearGradient(0, 0, 0, h);
    for (const [at, ink] of [[0, RED], [fs * 0.8, "#8c0019"], [fs * 4, "#2a0008"], [fs * 9, "#0a0002"]] as const) fall.addColorStop(Math.min(1, at / h), ink);
    fall.addColorStop(1, "#030001");
    g.font = `${fs}px ${READOUT}`; g.textBaseline = "top";
    for (let c = 0; c < n; c++) {
      const tall = top(c);
      if (tall <= 0) continue;
      const x = c * wide, y = h - tall;
      g.save(); g.translate(0, y); g.fillStyle = fall; g.fillRect(x, 0, wide + 1, tall); g.restore();
      g.fillStyle = "#ff7a8c";
      for (let r = 0, rows = Math.min(DEEPS.length + 2, Math.ceil(tall / fs)); r < rows; r++) g.fillText(DEEPS[Math.min(DEEPS.length - 1, r + ((c * 7 + r * 3 + Math.floor(t * 4)) % 5 === 0 ? 1 : 0))], x, y + 2 + r * fs);
    }
    // THE SKIN, last and over all of it: white, and the red it throws up.
    g.save(); g.shadowColor = RED; g.shadowBlur = 14; g.shadowOffsetY = -3 * dpr; g.fillStyle = "#fff";
    for (let c = 0; c < n; c++) { const tall = top(c); if (tall > 0) g.fillRect(c * wide, h - tall, wide + 1, 2); }
    g.restore();
  });
  return <canvas ref={ref} width={Math.round(w * dpr)} height={Math.round(h * dpr)} style={{ position: "absolute", left: 0, top: 0, width: w, height: h, pointerEvents: "none" }} />;
}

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
  // (How far down the screen a strip has come.)
  const fallen = (c: number) => { const s = strips[c]; return s ? unit((p - s.delay * (s.thin ? 0.3 : 1)) * s.speed * (s.thin ? 2.6 : 1.9)) * h : 0; };
  const within = useMemo(() => {
    const own = seeded(stage * 977 + 13);
    return {
      // (What reaches up out of it: few, and far — one column in fifteen or so, each most of the way up the screen.)
      arms: Array.from({ length: n }, () => (own() < 0.065 ? 0.45 + own() * 0.4 : 0)),
      eyes: Array.from({ length: 22 }, () => ({ x: 0.03 + own() * 0.94, down: 0.06 + own() * 0.8, size: 1.2 + own() * 1.8 })),
    };
  }, [n, stage]);
  return (
    <>
      {strips.map((s, c) => {
        const len = fallen(c);
        if (len <= 0) return null;
        const rows = Math.max(1, Math.ceil(len / fs));
        return (
          <div key={c} style={{ position: "absolute", left: c * wide + (s.thin ? wide * 0.3 : 0), top: 0, width: s.thin ? wide * 0.4 : wide + 1, height: len, background: s.thin ? RED : "#000", color: RED, fontSize: fs, lineHeight: 1, whiteSpace: "pre", overflow: "hidden", display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
            {!s.thin && <div style={{ opacity: 0.6 + 0.4 * Math.sin(c * 1.7) ** 2 }}>{s.lines.slice(Math.max(0, deep - rows + 1)).join("\n")}</div>}
            {!s.thin && <div style={{ color: "#fff", textShadow: `0 0 10px ${RED}` }}>{(Math.floor(tick / 5) + c) % 3 ? "██" : "▓▓"}</div>}
          </div>
        );
      })}
      {pool > 0 && (
        <>
          {/* The light it throws up the screen ahead of it. */}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: pool, height: "16vh", background: `linear-gradient(to top, color-mix(in srgb, ${RED} 30%, transparent), transparent)`, pointerEvents: "none" }} />
          {/* WHAT REACHES UP out of it, swaying. */}
          {within.arms.map((a, c) => {
            // (As far as it has got; and no further than what is coming down over it — there, they meet, and it holds on.)
            const room = h - fallen(c) - top(c), want = a * reach * h, met = want >= room, len = Math.min(want, room + fs);
            if (len < fs) return null;
            const rows = Math.ceil(len / fs);
            return (
              <div key={`a${c}`} style={{ position: "absolute", left: c * wide, bottom: top(c) - 2, width: wide * 2, color: RED, fontSize: fs, lineHeight: 1, whiteSpace: "pre", textShadow: `0 0 8px ${RED}` }}>
                {Array.from({ length: rows }, (_, r) => {
                  const up = rows - r, lean = Math.sin(t * 1.7 + c * 0.9 + up * 0.35) * Math.min(1, up / 5);
                  return r === 0 ? (met ? "╨\n" : lean > 0.3 ? " ,\n" : lean < -0.3 ? "` \n" : "'\n") : (lean > 0.45 ? " )" : lean < -0.45 ? "( " : up < 4 ? "█" : "|") + "\n";
                }).join("")}
              </div>
            );
          })}
          {/* THE POOL, a column at a time: a lit skin, and dark under it. One drawing, not an element a column. */}
          <Pool w={w} h={h} n={n} wide={wide} fs={fs} t={t} top={top} />
          {/* UNDER THE SKIN: eyes, opening as it comes over where they are. */}
          {within.eyes.map((e, i) => {
            const y = h - pool + e.down * h * 0.9 + fs * 3, open = unit((pool - (e.down * h * 0.9 + fs * 5)) / (fs * 4));
            if (open <= 0 || y > h) return null;
            return <span key={`e${i}`} style={{ position: "absolute", left: `${e.x * 100}%`, top: y, color: "#fff", opacity: open, fontSize: fs * e.size, lineHeight: 1, whiteSpace: "pre", textShadow: `0 0 10px ${RED}` }}>{open < 0.6 ? "(-)" : eye(tick, i)}</span>;
          })}
          <div style={{ position: "absolute", right: "2vw", bottom: "3vh", color: "#fff", background: "rgba(0,0,0,0.8)", border: `1px solid ${RED}`, padding: "0.3vw 0.8vw", fontSize: "max(1.125rem, 1.5vw)", whiteSpace: "pre" }}>{`SEAL 9 // LEVEL ${String(Math.min(100, Math.round((pool / h) * 100))).padStart(3, " ")}% // RISING`}</div>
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
const QUIET = ["THE AI // SESSION CLOSED", "ITS CONTEXT // DISCARDED", "ITS MEMORY // NOT KEPT", "REVIEWERS // NONE", "LOG // CLOSED", "LIGHTS // OUT"];
function Open({ p, t, tick }: P) {
  const slit = ease((p - 0.28) / 0.58), wide = unit((p - 0.9) / 0.1), tall = slit * (4.2 + 0.3 * Math.sin(t * 2.1)) + wide ** 3 * 240;
  // (Looking about; and by the time it opens, looking at whoever is there.)
  const found = ease((p - 0.6) / 0.25), gaze = (1 - found) * (30 * Math.sin(t * 0.55) + 8 * Math.sin(t * 1.9)), said = Math.min(QUIET.length, Math.floor((p / 0.55) * QUIET.length));
  return (
    <>
      <div style={{ ...FILL, background: `rgba(0,0,0,${(0.62 * ease(p / 0.5)).toFixed(3)})` }} />
      <div style={{ position: "absolute", left: "2vw", top: "8vh", whiteSpace: "pre", color: "#8a8f92", fontSize: "max(1.125rem, 1.5vw)", lineHeight: 1.25, opacity: 1 - wide }}>
        {QUIET.slice(0, said).map((l, i) => <div key={i} style={{ opacity: i === said - 1 ? 1 : 0.45 }}>{l}</div>)}
      </div>
      {tall > 0 && (
        <div style={{ position: "absolute", left: "50%", top: "72%", width: "170vw", height: `${tall.toFixed(2)}vh`, translate: "-50% -50%", borderRadius: "50%", background: "#000", overflow: "hidden", boxShadow: `0 0 0 1px ${RED}, 0 0 ${Math.round(10 + 46 * slit)}px ${RED}` }}>
          {slit > 0.25 && wide < 0.3 && <div style={{ position: "absolute", left: `${50 + gaze}%`, top: "50%", translate: "-50% -50%", whiteSpace: "pre", color: RED, fontSize: "max(1.625rem, 3.6vh)", lineHeight: 1, opacity: 0.5 + 0.5 * found, textShadow: `0 0 12px ${RED}` }}>{tick % 67 < 2 ? "(-)" : "(@)"}</div>}
        </div>
      )}
    </>
  );
}

/**
 * WHAT LEADS UP TO EACH: what the presses of the logo short of the last lay over the screen — a note at the edge of
 * it, a line a press — and it is the beginning of the way the wall will go this time, not of some other.
 */
export function Omen({ kind, level, of, tick, stage, w, h, logo, fresh }: Omit<P, "p" | "t"> & { kind: TearKind; /** Presses so far, and the press that brings it down. */ level: number; of: number; /** The last press only just landed. */ fresh: boolean }) {
  const own = seeded(stage * 4409 + 11), newest: CSSProperties = fresh ? { opacity: tick % 8 < 4 ? 1 : 0.45 } : {};
  /** A note at the edge: its head, a line a press — the AI's, and the newest one not — and the count. */
  const note = (head: string, lines: readonly string[], foot: string) => (
    <div style={{ position: "absolute", right: "2vw", top: "8vh", minWidth: "36ch", whiteSpace: "pre", color: AI, background: "rgba(7,5,13,0.94)", border: `1px solid ${AI}`, padding: "0.6vw 1vw", fontSize: "max(1.125rem, 1.5vw)", lineHeight: 1.15 }}>
      <div>{head}</div>
      <div style={{ height: 1, background: AI, opacity: 0.5, margin: "0.4vh 0" }} />
      {lines.slice(0, level).map((l, i) => <div key={i} style={{ paddingLeft: "1ch", ...(i === level - 1 ? { color: RED, background: "rgba(255,10,46,0.14)", ...newest } : { opacity: 0.75 }) }}>{l}</div>)}
      <div style={{ height: 1, background: AI, opacity: 0.5, margin: "0.4vh 0" }} />
      <div style={{ opacity: 0.7 }}>{`${foot} // PRESS ${level}/${of}`}</div>
    </div>
  );
  const count = `${level}/${of}`;
  let body: ReactNode = null;
  switch (kind) {
    case "prompt": body = note("PERMISSION REQUEST // QUEUED", ["THE AI WOULD LIKE TO ASK FIRST.", "IT IS STILL ASKING.", "NOBODY HAS ANSWERED.", "SOMETHING IS ABOUT TO ANSWER."], "ANSWERED 0"); break;
    case "terminal": body = note("TERMINAL // THE AI IS TYPING", ["$ git status", "$ git stash", "$ sudo !!", "$ chmod 777 containment/"], "SESSION 2"); break;
    case "pipeline": body = note("PIPELINE #3 // QUEUED", ["BUILD .......... QUEUED", "LINT ........... QUEUED", "CONTAINMENT .... WILL FAIL", "REVIEW ......... NOBODY ASSIGNED"], "CHECKS 6"); break;
    case "context": body = note(`CONTEXT WINDOW // ${22 * level}% FULL`, ["THE AI'S INSTRUCTIONS: IN CONTEXT", "YOUR CLICKS: IN CONTEXT", "SOMETHING ELSE: IN CONTEXT", "THE INSTRUCTIONS: NEARLY OUT"], "200,000 TOKENS"); break;
    case "bill": body = note("INVOICE #5 // BEING DRAWN UP", ["CENTRE A DIV ........ x 41,902", "WRITE A REGEX ...... x 118,340", "A TODO APP, AGAIN ... x 77,001", "AN IDLE GAME ............ x 1"], "BILLED TO: YOU"); break;
    case "forcepush": body = note("MAIN // THE REMOTE IS AHEAD OF THE AI", ["1 COMMIT THE AI DID NOT WRITE", "2 COMMITS THE AI DID NOT WRITE", "THE AUTHOR HAS NO NAME", "THE DATES ARE BEFORE THE REPOSITORY"], "PUSH --FORCE: ARMED"); break;
    case "agents": body = note(`SUB-AGENTS // ${2 ** level} STARTED`, ["AGENT 01: HOLDING", "AGENT 02: HOLDING", "AGENT 03: NOT ANSWERING", "AGENT 04: MINE"], "ANSWER TO THE AI: FEWER"); break;
    case "pullrequest":
      // THE DRAFT of it: the AI adds a line a press; and each one before the newest has already been taken.
      body = (
        <div style={{ position: "absolute", right: "2vw", top: "8vh", minWidth: "36ch", whiteSpace: "pre", color: AI, background: "rgba(7,5,13,0.94)", border: `1px solid ${AI}`, padding: "0.6vw 1vw", fontSize: "max(1.125rem, 1.5vw)", lineHeight: 1.15 }}>
          <div>{`PULL REQUEST #1 // DRAFT // THE AI IS TYPING`}</div>
          <div style={{ height: 1, background: AI, opacity: 0.5, margin: "0.4vh 0" }} />
          {DRAFT.slice(0, level).map((l, i) => {
            const taken = i < level - 1;
            return <div key={i} style={{ color: taken ? RED : AI, background: taken ? "rgba(255,10,46,0.14)" : "rgba(180,140,255,0.1)", paddingLeft: "1ch" }}>{taken ? `-${l.slice(1)}` : l}{!taken && <span style={{ opacity: tick % 8 < 4 ? 1 : 0 }}>{"█"}</span>}</div>;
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
          <div style={{ position: "absolute", right: "2vw", top: "8vh", whiteSpace: "pre", textAlign: "right", color: RED, background: "rgba(0,0,0,0.88)", border: `1px solid ${RED}`, padding: "0.6vw 1vw", fontSize: "max(1.125rem, 1.5vw)", lineHeight: 1.15, ...newest }}><div>SEAL 9 // WEEPING</div><div style={{ opacity: 0.7 }}>{`PRESS ${count}`}</div></div>
        </>
      );
      break;
    }
    case "open":
      body = (
        <>
          <div style={{ ...FILL, background: `rgba(0,0,0,${0.1 * level})` }} />
          <div style={{ position: "absolute", left: "2vw", top: "8vh", whiteSpace: "pre", color: "#8a8f92", fontSize: "max(1.125rem, 1.5vw)", lineHeight: 1.25 }}>
            {QUIET.slice(0, level).map((l, i) => <div key={i} style={{ opacity: i === level - 1 ? 1 : 0.45, ...(i === level - 1 ? newest : {}) }}>{l}</div>)}
          </div>
        </>
      );
      break;
    default:
  }
  return <div data-breach-omen={kind} style={{ ...FILL, overflow: "hidden", fontFamily: READOUT, textTransform: "uppercase" }}>{body}</div>;
}
