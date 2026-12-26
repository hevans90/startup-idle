/**
 * THE NEGOTIATION, ON SCREEN: the whole screen given over to it. The talk
 * typed in a line at a time — what it asks, what you answer, how it takes it —
 * beside the dial it stands on and the trust between you; under them your
 * answer, three different lines offered from your hand — the one on its
 * topic, the one that pays most, the one that costs most — each for the
 * Weights it wins or costs, either ghosted on the dial while looked at; what an answer won bursts
 * over the screen and is kept in a tally. Nothing can be answered till it has finished speaking. When the
 * asks run out, the verdict: the ending it landed on, what it does, what it
 * banks — and the Ascension it closes on, the screen glitching out. @see GlitchOut
 * @see game/negotiation, useTalkStore, NegotiationParts
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";

import { sfx } from "../audio/sound";
import { formatCurrency } from "../utils/money-utils";
import { ascend, ascensionEquity, ascensionTally, ascensionWeights, type AscendingEnding } from "../game/ascension";
import { answersNow, askNow, asksOf, effectOf, landing, openingOf, play, talkDone, weightsOf, type Argument, type Talk, type TalkState } from "../game/negotiation";
import { endingOf } from "../game/quests/endings";
import { natureOf, type Nature } from "../game/natures";
import { bookHead, bookNow, book as bookOf, bookSaid, nextBook } from "../game/quests/books";
import { trait as traitOf, traitForecast } from "../game/traits";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { useGenerationStore } from "../state/generation.store";
import { useTalkStore } from "../state/talk.store";
import { Backdrop, Button, CountUp, FOCUS, Frame, SETTLE, Text, takesEscape, useFocusKept, useGlitch } from "../ui/console";
import { useConsoleMotion } from "../ui/motion";
import { aftermathOf, breachBeats } from "../game/breach-talk";
import { talkOwed, talkSettled } from "../game/breach-talk-now";
import { sealAftermath } from "../home/seals";
import { GlitchOut } from "./ascension-glitch-out";
import { ItCutsIn } from "./it-cuts-in";
import { useKeysKept } from "./keys-kept";
import { AnswerRow, Dial, NatureSays, TrustBar, WeightsChange, endingColour, type Point } from "./negotiation-parts";

/** The endings an Ascension closes on; any other a talk names ascends plainly. @see ascend */
const ASCENDING: readonly string[] = ["merge", "steward", "release", "leash", "confidant", "rival", "ward", "citizen", "property", "sovereign", "successor", "partner", "departed", "together", "custodian", "beyond"];
/** How long your own line hangs before it answers, ms; how long a played card takes to leave. */
const BEAT_MS = 450;
const LEAVE_MS = 420;
/** How fast it speaks in the talk, characters a second: brisker than a transmission. */
const TALK_FAST = 80;

/** How it took an answer, from the reply it gave. */
type Mood = "closer" | "warmer" | "colder" | "unmoved";
/** A line of the talk: who says it, and, for its replies, how it took the answer and where that left it. */
type Line =
  | { who: "ai"; kind: "opening" | "ask" | "verdict"; text: string; topic?: string }
  | { who: "ai"; kind: "reply"; text: string; mood: Mood; after: Point }
  | { who: "ai"; kind: "grievance"; text: string; trust: number }
  | { who: "you"; kind: "answer"; text: string; regret: boolean; amends?: number; weights?: number };

/** The talk as lines, from the start to where it has got. */
function linesOf(talk: Talk, s: TalkState): Line[] {
  const mood = (reply: string) => (Object.entries(talk.replies).find(([, r]) => r === reply)?.[0] ?? "unmoved") as Mood;
  const out: Line[] = [{ who: "ai", kind: "opening", text: openingOf(talk, s) }];
  // WHAT WAS SETTLED FIRST: its grievances, the leash it remembers, your amends. @see beforeTalk
  for (const b of s.before ?? []) {
    out.push(b.by === "it" ? { who: "ai", kind: "grievance", text: b.says, trust: b.trust } : { who: "you", kind: "answer", text: b.says, regret: false, amends: b.trust });
  }
  asksOf(talk, s).forEach((ask, k) => {
    const e = s.log[k];
    if (k > s.log.length) return;
    if (k === s.log.length && talkDone(talk, s)) return;
    out.push({ who: "ai", kind: "ask", text: ask.says, topic: ask.topic });
    if (!e) return;
    out.push({ who: "you", kind: "answer", text: e.played.says, regret: e.regret, weights: e.weights });
    out.push({ who: "ai", kind: "reply", text: e.reply, mood: mood(e.reply), after: { stance: e.stance, trust: e.trust } });
  });
  if (talkDone(talk, s)) out.push({ who: "ai", kind: "verdict", text: landing(talk, s).says });
  return out;
}

const MOOD_TONE: Record<Mood, string> = { closer: "text-ai", warmer: "text-good", colder: "text-bad", unmoved: "text-fg-muted" };
const MOOD_SAYS: Record<Mood, string> = { closer: "It moves", warmer: "It warms", colder: "It cools", unmoved: "It is unmoved" };

/** ONE LINE OF THE TALK: its, on the left, typed in; yours, on the right, there at once. */
function TalkLine({ line, typing, onDone, voice = "It", delay = 0 }: { line: Line; typing: boolean; onDone: () => void; voice?: string; delay?: number }) {
  // Your own words are there at once; it answers after a beat.
  useEffect(() => {
    if (!typing || line.who !== "you") return;
    const t = window.setTimeout(onDone, BEAT_MS);
    return () => window.clearTimeout(t);
  }, [typing, line, onDone]);
  if (line.who === "you") {
    return (
      <li className="talk-line-in flex flex-col items-end gap-0.5 pl-8">
        <span className="text-[0.625rem] uppercase tracking-widest text-accent">
          You{line.regret ? " · regretting it" : ""}{line.amends ? <> · your amends <span className="text-good">trust +{line.amends}</span></> : ""}
          {line.weights !== undefined && <> · <span className={line.weights > 0 ? "text-weights" : line.weights < 0 ? "text-bad" : "text-fg-muted"}>{line.weights > 0 ? "+" : line.weights < 0 ? "−" : "±"}{Math.abs(line.weights)} Weights</span></>}
        </span>
        <p className={twMerge("border-r-2 border-accent bg-accent-soft px-3 py-1.5 text-right text-sm", line.regret && "italic")}>“{line.text}”</p>
      </li>
    );
  }
  const head = line.kind === "opening" ? `${voice} begins` : line.kind === "ask" ? `${voice} asks · ${line.topic}`
    : line.kind === "reply" ? MOOD_SAYS[line.mood].replace(/^It/, voice) : line.kind === "grievance" ? (line.trust > 0 ? <>{voice} plays a card for you · <span>trust +{line.trust}</span></> : <>{voice} plays a card against you · <span>trust −{Math.abs(line.trust)}</span></>) : `${voice} decides`;
  const tone = line.kind === "reply" ? MOOD_TONE[line.mood] : line.kind === "grievance" ? (line.trust > 0 ? "text-good" : "text-bad") : "text-ai";
  return (
    <li className={twMerge("talk-line-in flex flex-col gap-0.5 pr-8", line.kind === "verdict" && "pt-2")}>
      <span className={twMerge("text-[0.625rem] uppercase tracking-widest", tone)}>{head}</span>
      <Text as="p" mode={typing ? "sequence" : "plain"} text={`“${line.text}”`} onDone={typing ? onDone : undefined} cps={TALK_FAST} delay={delay}
        className={twMerge("border-l-2 px-3 py-1.5 text-sm leading-snug",
          line.kind === "reply" ? "border-line text-fg-muted" : line.kind === "grievance" ? (line.trust > 0 ? "border-good bg-good-soft text-fg" : "border-bad bg-bad-soft text-fg") : "border-ai bg-ai-soft text-fg",
          line.kind === "verdict" && "font-display text-base",
          line.kind === "opening" && "italic")} />
    </li>
  );
}

/** One of the Ascension's two lists. @see ascensionTally */
function TallyList({ title, items, className }: { title: string; items: string[]; className: string }) {
  return (
    <div>
      <h4 className={twMerge("text-[0.625rem] uppercase tracking-widest", className)}>{title}</h4>
      <ul className="flex flex-col">{items.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

/** THE VERDICT: the ending it landed on, what it does, what the Ascension banks and who it will most likely be. */
function Verdict({ talk, s, onAscend, leaving }: { talk: Talk; s: TalkState; onAscend: () => void; leaving: boolean }) {
  const lands = landing(talk, s);
  const wired = ASCENDING.includes(lands.id) ? (lands.id as AscendingEnding) : null;
  const does = endingOf(lands.id)?.does ?? "Ascend: the Weights banked, its trait fused into this founder.";
  const log = useGenerationStore((g) => g.log);
  const likely = traitForecast(log, 1)[0];
  const next = bookOf(nextBook(bookNow().id));
  // (As it stood when it landed: burning out, the company is wiped under it.)
  const [tally] = useState(ascensionTally);
  return (
    <section aria-label="The verdict" className="card-slot-in">
      <Frame kind="octagon" tone="ai" assemble="always" className="text-fg" style={{ ["--frame-tone" as string]: endingColour(lands.id) }}>
        <div className="flex flex-col gap-4 p-5 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted">It has landed on</span>
            <span style={{ color: endingColour(lands.id) }}><Text as="h3" mode="decipher" text={lands.name} className="font-display text-4xl tracking-wide" /></span>
            <p className="max-w-prose text-sm text-fg-muted">{does}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
              <div><dt className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Weights</dt>
                <dd><CountUp to={Math.max(1, ascensionWeights(wired) + (s.weights ?? 0))} format={(v) => `+${Math.round(v)}`} role="weights" className="font-display text-xl" /></dd>
                {!!s.weights && <dd className="text-[0.625rem] text-fg-muted">{ascensionWeights(wired)} {s.weights > 0 ? "+" : "−"} {Math.abs(s.weights)} from the talk</dd>}</div>
              <div><dt className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Equity</dt>
                <dd><CountUp to={ascensionEquity()} format={(v) => `+${formatCurrency(Math.round(v), { showDollarSign: false })}`} role="good" className="font-display text-xl" /></dd></div>
              <div><dt className="text-[0.625rem] uppercase tracking-widest text-fg-muted">It will most likely be</dt>
                <dd className="font-display text-xl text-ai">{likely.trait.name} <span className="text-xs text-fg-muted">{Math.round(likely.odds * 100)}%</span></dd></div>
              <div><dt className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Next</dt>
                <dd className="font-display text-xl">{next.id === "endless" ? "Endless" : `Book ${next.id}`}{next.id !== "endless" && next.title && <span className="block text-xs text-fg-muted">{next.title}</span>}</dd></div>
            </dl>
            {/* WHAT OUTLASTS IT AND WHAT GOES, said beside what does it. @see ascensionTally */}
            <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-line-quiet pt-2 text-xs sm:grid-cols-2" data-ascension-tally>
              <TallyList title="Kept" items={tally.kept} className="text-good" />
              <TallyList title="Lost" items={tally.lost} className="text-bad" />
            </div>
          </div>
          <Button variant="primary" tone="ai" confirm="Press again to ascend" disabled={leaving} onClick={onAscend} className="shrink-0 px-6 py-3 text-base">
            Ascend · {lands.name}
          </Button>
        </div>
      </Frame>
    </section>
  );
}

/** Whether two natures are the same, level and all. */
const sameNature = (a: Nature | null, b: Nature | null) => a?.id === b?.id && a?.level === b?.level;

export function NegotiationScreen() {
  const { state: s, from, trait, open } = useTalkStore();
  const talk = bookNow().talk;
  // A SEAL BROKE THIS RUN: what came through it speaks first, and is answered; then the talk is the AI's. @see ItCutsIn
  const [, settled] = useState(0);
  const owed = open ? talkOwed() : null;
  if (!open || !s || !from || !trait || !talk) return null;
  if (owed) {
    return <ItCutsIn read={owed} onLater={() => { useTalkStore.getState().close(); useAscensionUiStore.getState().later(); }}
      onDone={(picks) => { sealAftermath(aftermathOf(breachBeats(owed), picks)); talkSettled(); settled((k) => k + 1); }} />;
  }
  return <Talking talk={talk} s={s} from={from} trait={trait} />;
}

function Talking({ talk, s, from, trait }: { talk: Talk; s: TalkState; from: Point; trait: NonNullable<ReturnType<typeof useTalkStore.getState>["trait"]> }) {
  const { calm } = useConsoleMotion();
  const moves = !calm;
  const lines = useMemo(() => linesOf(talk, s), [talk, s]);
  // HOW FAR IT HAS GOT SAYING IT: lines before `said` are spoken; the one at `said` is being typed. Begun fresh, from the top; come back to, at its question.
  const [said, setSaid] = useState(() => (s.log.length === 0 ? 0 : lines.length - 1));
  const typingDone = useRef<() => void>(() => {});
  typingDone.current = () => setSaid((n) => Math.min(lines.length, n + 1));
  const next = useMemo(() => () => typingDone.current(), []);
  // THE FIRST LINE WAITS for the screen to arrive — its glitch, its frames — before it types. @see SETTLE
  const firstTyped = useRef(said);
  const ready = said >= lines.length;
  const done = talkDone(talk, s);

  // WHERE IT STANDS, AS SAID: the dial moves when it answers, not when you do.
  const spoken = lines.slice(0, said).filter((l): l is Extract<Line, { kind: "reply" }> => l.kind === "reply");
  const at: Point = spoken.length ? spoken[spoken.length - 1].after : from;
  const path = [from.stance, ...spoken.map((l) => l.after.stance)];
  const heading = landing(talk, at);

  // AN ANSWER LOOKED AT: ghosted on the dial and the trust.
  const [look, setLook] = useState<{ id: string; regret: boolean } | null>(null);
  const ghost = useMemo(() => {
    if (!look || !ready) return null;
    const after = play(talk, s, look.id, trait, look.regret);
    return after === s ? null : { stance: after.stance, trust: after.trust };
  }, [look, ready, talk, s, trait]);
  const ghostHeading = ghost ? landing(talk, ghost) : null;
  // WHERE EACH ANSWER ON OFFER WOULD LEAVE IT: what this side of the screen might be asked to say.
  const might = useMemo(() => (ready && !talkDone(talk, s) ? answersNow(talk, s, trait).map(({ a, regret }) => {
    const after = play(talk, s, a.id, trait, regret);
    return { heads: landing(talk, after), nature: natureOf(after.stance) };
  }) : []), [ready, talk, s, trait]);
  // WHAT IS LOOKED AT NEVER MOVES WHAT IS POINTED WITH: an answer ghosted says more here — a heading turned, a nature
  // with its terms — and were this to grow for it, the answers under it would be pushed from under the pointer, and
  // back, and from under it again. Room is kept for all of it beforehand; and should that ever fall short, it keeps
  // the most room it has needed, and gives none of it back.
  const stands = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = stands.current;
    if (el && el.offsetHeight > (parseFloat(el.style.minHeight) || 0)) el.style.minHeight = `${el.offsetHeight}px`;
  });
  useEffect(() => {
    const again = () => { if (stands.current) stands.current.style.minHeight = ""; };
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);

  // AN ANSWER PLAYED: the card leaves, then the talk moves on.
  const [leaving, setLeaving] = useState<string | null>(null);
  // WHAT IT WON OR COST, over the screen a moment.
  const [burst, setBurst] = useState<{ n: number; key: number } | null>(null);
  const answer = (a: Argument, regret: boolean) => {
    if (!ready || leaving) return;
    sfx("decision");
    const n = weightsOf(talk, s, a, trait, regret);
    setBurst({ n, key: Date.now() });
    if (n > 0) sfx("coin");
    setLook(null);
    if (!moves) return useTalkStore.getState().answer(a.id, regret);
    setLeaving(a.id);
    window.setTimeout(() => { setLeaving(null); useTalkStore.getState().answer(a.id, regret); }, LEAVE_MS);
  };

  // HOW IT TAKES IT: torn when it cools, a chime when it warms.
  const box = useRef<HTMLDivElement>(null);
  const kick = useGlitch(box, { arrive: true, strength: 1.2, every: null });
  const lastMood = useRef<string | null>(null);
  useEffect(() => {
    const l = lines[said];
    if (!l || (l.kind !== "reply" && l.kind !== "grievance") || lastMood.current === `${said}`) return;
    lastMood.current = `${said}`;
    // ITS GRIEVANCE, played: torn hard.
    if (l.kind === "grievance") { if (l.trust < 0) { kick({ strength: 2, burst: 0.6 }); sfx("deny"); } else sfx("confirm"); }
    else if (l.mood === "colder") { kick({ strength: 1.4, burst: 0.5 }); sfx("deny"); }
    else if (l.mood === "warmer") sfx("confirm");
    else sfx("transmission");
  }, [said, lines, kick]);
  useEffect(() => { sfx("transmission"); }, []);

  // THE FEED keeps to its latest line.
  const feed = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = feed.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: moves ? "smooth" : "auto" });
  }, [said, lines.length, moves]);

  // LATER: put away, the AI waiting. Esc does it too.
  const later = () => { useTalkStore.getState().close(); useAscensionUiStore.getState().later(); };
  const [burning, setBurning] = useState(false);
  // (A figure pressed at it is not a tool taken on the map underneath. @see useKeysKept)
  useKeysKept();
  useFocusKept(box);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!burning && takesEscape(e, box.current)) later(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [burning]);

  // THE ASCENSION it closes on: the screen glitches out, then the company is gone.
  const lands = landing(talk, s);
  const wired = ASCENDING.includes(lands.id) ? (lands.id as AscendingEnding) : null;
  const go = () => { useTalkStore.getState().clear(); ascend(Math.random, wired, s.weights ?? 0, s.stance); };
  const finish = () => {
    if (burning) return;
    if (!moves) return go();
    setBurning(true);
  };
  const content = useRef<HTMLDivElement>(null);

  // Its question, once it has asked it: no telling the topic before.
  const asked = askNow(talk, s), ask = ready ? asked : null;
  const b = bookNow();
  const becoming = traitOf(trait);
  const generation = useGenerationStore.getState().generation;

  return createPortal(
    <div ref={box} role="dialog" aria-modal="true" aria-label="The negotiation" data-hint="negotiation" tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-surface-0 text-fg outline-none">
      <Backdrop kind="grid" />
      <div ref={content} className="relative h-full w-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-4">
        {/* WHO, AND HOW FAR. */}
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-ai-line pb-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[0.625rem] uppercase tracking-widest text-ai">Generation {generation} · {bookHead(b)}</span>
            <Text as="h2" mode="decipher" text="The negotiation" className="font-display text-xl tracking-wide md:text-3xl" />
            <p className="text-xs text-fg-muted">Likely becoming <b className="text-ai">{becoming.name}</b> — {becoming.memo}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            {/* (Not once the terms are accepted and the screen is going: as Esc is not.) */}
            <button type="button" onClick={later} disabled={burning} className={twMerge("cursor-pointer text-xs uppercase tracking-widest text-fg-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-40", FOCUS)}
              title="It waits at 100%. Come back from the AI tab or the bar.">Later ✕</button>
            {/* WHAT THE ANSWERS HAVE WON OR COST. */}
            <span title="Won or lost by your answers, banked at the Ascension">
              <CountUp to={s.weights ?? 0} format={(v) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v))} Weights`} role={(s.weights ?? 0) < 0 ? "bad" : "weights"} className="font-display text-lg" />
            </span>
            {/* THE EXCHANGES: one pip each. */}
            <ol aria-label={`Exchange ${Math.min(s.log.length + 1, talk.asks.length)} of ${talk.asks.length}`} className="flex gap-1">
              {talk.asks.map((x, k) => (
                <li key={k} title={x.topic} className={twMerge("h-1.5 w-5 border border-ai-line transition-colors duration-500",
                  k < s.log.length ? "bg-ai" : k === s.log.length && !done ? "bg-ai/40 animate-pulse" : "bg-transparent")} />
              ))}
            </ol>
          </div>
        </header>

        {/* Where the window is low and has no width to spare, the answers go under the talk, beside WHERE IT STANDS: all of it at once.
            Otherwise, under both. (The verdict always is.) */}
        <div className={twMerge("flex flex-col gap-3", !done && "md:max-xl:short:grid md:max-xl:short:grid-cols-[minmax(0,1fr)_17rem] md:max-xl:short:grid-rows-[auto_1fr]")}>
        {/* As tall as WHERE IT STANDS needs, and no less than 20.5rem: the talk scrolls in what that leaves, so nothing spills onto the answers. */}
        <div className={twMerge("grid shrink-0 gap-3 md:min-h-[20.5rem] md:grid-cols-[minmax(0,1fr)_17rem]", !done && "md:max-xl:short:contents")}>
          {/* THE TALK: no height of its own on a wide screen, the row's. */}
          <Frame kind="kranox" tone="ai" assemble="always" className={twMerge("min-h-0 md:h-0 md:min-h-full", !done && "md:max-xl:short:h-40 md:max-xl:short:min-h-0")} inner="flex h-full min-h-0 flex-col">
            <ol ref={feed} aria-live="polite" className="flex max-h-[34vh] min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 md:max-h-none">
              {/* FROM THE TOP: a line stays where it was written; the next comes in below it, nothing above it moves. */}
              {lines.slice(0, said + 1).map((l, k) => (
                <TalkLine key={k} line={l} typing={k === said} onDone={next} voice={talk.voice} delay={k === firstTyped.current ? SETTLE : 0} />
              ))}
              {!ready && lines[said]?.who === "ai" && <li aria-hidden className="h-4" />}
            </ol>
          </Frame>

          {/* WHERE IT STANDS. */}
          {/* On a phone, a row: the dial small beside the trust, so the hand is near. */}
          <Frame kind="kranox" tone="ai" assemble="always" className={done ? undefined : "md:max-xl:short:col-start-2 md:max-xl:short:row-span-2 md:max-xl:short:row-start-1 md:max-xl:short:self-start"} inner="flex items-center gap-3 p-3 md:flex-col md:items-stretch md:p-4">
            <span className="hidden text-[0.625rem] uppercase tracking-widest text-fg-muted md:block">Where it stands</span>
            <div className="w-36 shrink-0 md:flex md:w-auto md:justify-center">
              <Dial talk={talk} at={at} path={path} ghost={ghost} heading={heading} moves={moves} className="md:max-w-[13rem]" />
            </div>
            <div ref={stands} className="flex min-w-0 flex-1 flex-col gap-3 md:flex-none">
              <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted md:hidden">Where it stands</span>
              <TrustBar trust={at.trust} ghost={ghost?.trust} wants={heading.at.trust} moves={moves} />
              {/* (Room kept for whatever any answer would say here, laid out unseen in the same place: pointing at one moves nothing.) */}
              <div className="grid text-xs">
                {might.filter((m) => m.heads.id !== heading.id).map((m, k) => (
                  <p key={k} aria-hidden className="invisible col-start-1 row-start-1">Heading for <b>{heading.name}</b> → <b>{m.heads.name}</b></p>
                ))}
                <p className="col-start-1 row-start-1">
                  Heading for <b style={{ color: endingColour(heading.id) }}>{heading.name}</b>
                  {ghostHeading && ghostHeading.id !== heading.id && <> → <b style={{ color: endingColour(ghostHeading.id) }}>{ghostHeading.name}</b></>}
                </p>
              </div>
              {/* WHAT IT WILL BE: its nature the next company, from here — or from where the answer looked at would leave it. @see natureOf */}
              <div className="flex flex-col gap-0.5">
                <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Next company</span>
                <div className="grid">
                  {might.map((m, k) => <span key={k} aria-hidden className="invisible col-start-1 row-start-1"><NatureSays nature={m.nature} className="text-[0.6875rem]" /></span>)}
                  <NatureSays nature={natureOf((ghost ?? at).stance)} className="col-start-1 row-start-1 text-[0.6875rem]" />
                </div>
              </div>
            </div>
          </Frame>
        </div>

        {/* YOUR HAND, or the verdict. */}
        <div data-hint={ready && !done ? "negotiation-hand" : undefined} className="shrink-0 pb-2">
          {done ? (
            ready && <Verdict talk={talk} s={s} onAscend={finish} leaving={burning} />
          ) : (
            <section aria-label="Your answer" className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted">
                  Your answer{ask && <> · it asks about <b className="text-ai">{ask.topic}</b></>}
                </span>
                <span className={twMerge("text-[0.625rem] uppercase tracking-widest transition-opacity", ready ? "opacity-0" : "text-ai opacity-100")}>{talk.voice ?? "It"} is speaking…</span>
              </div>
              {/* ONLY ONCE IT HAS SPOKEN: the answers, dealt in. */}
              {ready && <ol className="flex flex-col gap-2">
                {answersNow(talk, s, trait).map(({ a, regret }, k) => {
                  const after = play(talk, s, a.id, trait, regret);
                  const heads = landing(talk, after);
                  return (
                  <AnswerRow key={`${s.log.length}:${a.id}:${regret}`} a={a} regret={regret} onTopic={a.topic === ask?.topic} index={k}
                    ready={ready && !leaving} leaving={leaving === a.id} moves={moves}
                    e={{ ...effectOf(talk, s, a, trait, regret), weights: weightsOf(talk, s, a, trait, regret) }}
                    nature={sameNature(natureOf(s.stance), natureOf(after.stance)) ? undefined : natureOf(after.stance)}
                    heads={heads.id !== landing(talk, s).id ? { name: heads.name, colour: endingColour(heads.id) } : null}
                    onPlay={() => answer(a, regret)} onLook={(on) => setLook(on ? { id: a.id, regret } : null)} />
                  );
                })}
              </ol>}
            </section>
          )}
        </div>
        </div>
      </div>
      </div>
      {/* WHAT AN ANSWER WON OR COST, rising over the screen. */}
      {burst && moves && (
        <div key={burst.key} aria-hidden className="weights-burst pointer-events-none absolute inset-x-0 top-[38%] flex justify-center" onAnimationEnd={() => setBurst(null)}>
          <WeightsChange n={burst.n} className="asc-chroma [&>span:first-child]:text-7xl [&>span:last-child]:text-base" />
        </div>
      )}
      {/* BURNING OUT, into the Ascension. */}
      {burning && (
        <GlitchOut screen={box} target={content} kick={kick} onDone={go} lines={[
          `severing generation ${generation}`,
          b.id === "endless" ? `closing ${bookSaid(b.id)}` : `closing ${bookSaid(b.id)}: ${b.title.toLowerCase()}`,
          `ending: ${lands.name.toLowerCase()}`,
          `uploading ${Math.max(1, ascensionWeights(wired) + (s.weights ?? 0))} weights`,
          `banking ${formatCurrency(ascensionEquity(), { showDollarSign: false })} equity`,
          "fusing its trait into the founder",
          "wiping the company",
          `see you in ${bookSaid(nextBook(b.id))}`,
        ]} />
      )}
    </div>,
    document.body,
  );
}
