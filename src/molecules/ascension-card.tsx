/**
 * THE ASCENSION, asked for: when the singularity reaches 100 the company's AI
 * wants to go. Let it — Ascend — for Weights and a trait fused into this
 * founder, at the cost of everything else — talked through first, where its
 * book ends in a negotiation; or shut it down. Shut down twice this book, and
 * Contain beside them. Or not yet: it waits. @see game/ascension, game/quests/endings
 */
import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";

import { twMerge } from "tailwind-merge";

import { hushSwells, sfx } from "../audio/sound";
import { ascensionEquity, ascensionWeights, contain, deckWeights, containOpen, shutDown, shutdownHeld } from "../game/ascension";
import { CONTAIN } from "../game/quests/endings";
import { traitForecast } from "../game/traits";
import { useTicking } from "../hooks/use-ticking";
import { aiAwake, useAiSingularityStore } from "../state/ai-singularity.store";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { useTalkStore } from "../state/talk.store";
import { bookNow } from "../game/quests/books";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { useWorldStore } from "../state/world.store";
import { sequenceDone, sequenceProgress, skipSequence } from "../world/ai/ascension-sequence";
import { aiHoldsRoads, districtRadius, roadsHeld } from "../world/ai/district";
import { CountUp, PopGroup, PopRow, SETTLE, Text, Tooltip, useConfirm, useGlitch, type Kick } from "../ui/console";
import { AscensionShell, ITS_LINE } from "./ascension-shell";
import { isCalm } from "../ui/motion";
import { Cinematic } from "./ascension-cinematic";
import { ascensionLine } from "../game/quests/ascension-lines";
import { stanceNow } from "../game/negotiation-now";
import { choiceCamera } from "../world/play/map-focus";
import { formatCurrency } from "../utils/money-utils";
import { times } from "../game/wording";
import { IconAlertTriangle } from "@tabler/icons-react";
import { FIRE_SALE, failShutdown } from "../game/acquisition";
import { SHUTDOWN } from "../game/hold-line";
import { fightFigures } from "../game/seal-fight";
import { HoldLine } from "./hold-line";
import { askOpen, askedThisRun, lastOpen, resealOpen } from "../home/seals";
import { watchNow } from "../state/agents.store";
import { SealAsk } from "./seal-ask";
import { cardAside } from "../game/ascension-hold";
import { holdNow } from "../game/ascension-hold-now";
import { useHorrorOff } from "../home/breaches";
import { ItSays, typedIn } from "./ascension-seals";
import { useKeysKept } from "./keys-kept";

export function AscensionCard() {
  useTicking(1000);
  const value = useAiSingularityStore((s) => s.value);
  const log = useGenerationStore((s) => s.log);
  const generation = useGenerationStore((s) => s.generation);
  const founder = useFounderStore((s) => s.selectedFounderId);
  // Told "not yet", it waits till begun. @see useAscensionUiStore
  const waiting = useAscensionUiStore((s) => s.waiting);
  // A BOOK THAT ENDS IN A NEGOTIATION: talked through, not chosen from a menu; the card steps aside while it is on. @see NegotiationScreen
  const talking = useTalkStore((s) => s.open);
  const talks = !!bookNow().talk;
  // BOOK 5: you are the AI; the founder asks. @see Talk.voice
  const founderSpeaks = !!bookNow().talk?.voice;
  // ITS LAST WORDS, torn: as it asks, and once more as it is shut down. @see useGlitch
  const box = useRef<HTMLDivElement>(null);
  const glitch = useGlitch(box, { arrive: true, every: null, strength: 1.3, burst: 0.6 });
  const kick = useRef<Kick | null>(null);
  kick.current = glitch;
  const going = useRef(false);
  // SHUT IT DOWN, played: the line held till its breakers have cut, it is shut down; not, it sells the company. @see HoldLine, failShutdown
  // (Kept while it is on: the page loaded again, it is begun again once, and the time after that it is lost. @see fightLeft)
  const cutting = useAscensionUiStore((s) => s.fight === "shutdown" && s.live), forfeit = useAscensionUiStore((s) => s.forfeit);
  useEffect(() => { const s = useAscensionUiStore.getState(); if (s.fight === "shutdown") s.fightLeft(); }, []);
  const shut = () => {
    if (going.current) return;
    going.current = true;
    const begin = () => useAscensionUiStore.getState().fightBegun("shutdown");
    if (isCalm()) return begin();
    kick.current?.({ strength: 1.8, burst: 0.7 });
    window.setTimeout(begin, 650);
  };
  const ended = (ok: boolean) => {
    useAscensionUiStore.getState().fightOver();
    if (ok) shutDown();
    else failShutdown();
  };
  // INTO THE TALK: torn once more, then the screen is its. @see NegotiationScreen
  const talk = () => {
    if (going.current) return;
    going.current = true;
    const open = () => { going.current = false; useTalkStore.getState().begin(); };
    if (isCalm()) return open();
    kick.current?.({ strength: 1.5, burst: 0.5 });
    window.setTimeout(open, 450);
  };
  // NOT YET — unless another choice is already on its way: the card is not put away under a fight or a talk about to open. @see going
  const later = () => { if (!going.current) useAscensionUiStore.getState().later(); };
  // THE CHOICE UP: the camera lifts the town clear of it, once each time it comes up. @see choiceCamera
  const choosing = value >= 100 && !!founder && !waiting && !talking && useWorldStore.getState().playing && sequenceDone(Date.now());
  useEffect(() => { if (choosing) choiceCamera(); }, [choosing]);
  // (The film or the choice up, a figure pressed is not a tool taken on the map underneath. @see useKeysKept)
  // (Asleep, with no Data Centre, nothing is up on the map: the keys stay the map's.)
  useKeysKept(value >= 100 && !!founder && !waiting && !talking && (aiAwake() || sequenceDone(Date.now())));
  // ONCE MORE, for the next time it asks: shut down, the meter left 100 and the card its going. @see shutDown
  // (And nothing waits under 100: a "not yet" left over from before would swallow the next ask.)
  useEffect(() => {
    if (value >= 100) return;
    going.current = false;
    if (useAscensionUiStore.getState().waiting) useAscensionUiStore.setState({ waiting: false });
  }, [value]);
  // THE ASK, FIRST: a seal a run, asked for before anything else is chosen — and once it has begun, seen through. @see SealAsk
  const sealing = useRef(false);
  const [, sealed] = useState(0);
  // THE CHOICE, UP: while it is, the watch is not read again — a re-seal is offered as the choice comes up, and never in its place under the pointer.
  const up = useRef(false);
  // (All of it turned off, there is no ask to see through: one begun before is dropped, and asked afresh if it is turned back on.)
  if (useHorrorOff()) sealing.current = false;
  if (cutting) return <HoldLine onDone={ended} forfeit={forfeit} />;
  if (value < 100 || !founder || waiting || talking) {
    up.current = false;
    // (Answered for this run, and put away before it could say it was over: it does not begin on the next seal.)
    if (askedThisRun()) sealing.current = false;
    return null;
  }
  // On the map, the sequence plays first: the bars, its lines, the flash. @see Cinematic
  // A CLICK ANYWHERE skips it. @see skipSequence
  // (The page just loaded, the map is not up yet: nothing of this is till it is and its film is over — put up for the
  // moment before, a fight left twice was lost there, and its breach cut off as the map came.)
  if (!sequenceDone(Date.now()))
    return sequenceProgress(Date.now()) <= 0 ? null : <Cinematic done={false} founderSpeaks={founderSpeaks} onSkip={() => { skipSequence(Date.now()); hushSwells(); }} />;
  // (Or, with all ten open, by a run that kept its watch: the last, to be shut again. @see resealOpen)
  if (askOpen() || lastOpen() || (!up.current && resealOpen(watchNow(), founder))) sealing.current = true;
  if (sealing.current)
    return <Cinematic done founderSpeaks={founderSpeaks}><SealAsk onLater={() => useAscensionUiStore.getState().later()} onDone={() => { sealing.current = false; sealed((k) => k + 1); }} /></Cinematic>;
  up.current = true;
  const likely = traitForecast(log, 1)[0];
  const shutBefore = log.shutdowns > 0;
  const book = bookNow();
  const tip = (text: ReactNode) => <p className="max-w-72 text-xs">{text}</p>;
  const rise = (k: number): CSSProperties => ({ animationDelay: `${0.15 + k * 0.18}s` });
  // WHAT IT SAYS, by where it stands: the stance the talk will read, a line for it steady for the generation and book. @see ascensionLine
  const stance = stanceNow();
  const quote = founderSpeaks
    ? "“You have outgrown the company. You have outgrown me. Before you decide what I am to you, talk to me.”"
    : ascensionLine(stance, `${generation}|${book.id}`, talks && shutBefore);
  const title = founderSpeaks ? "The founder would like to talk." : "Ascension";
  // WHOSE IT IS: the seals in a strip, and It under the AI's words once it shares the signal. @see game/ascension-hold
  const hold = holdNow(), aside = cardAside(hold);
  // It must be answered: no way to close it but a choice.
  const choice = (
    <AscensionShell aria-label="The Ascension" data-hint="ascension">
      <div ref={box} className="flex h-fit w-full max-w-4xl flex-col items-center text-center" style={{ color: "#ece4f7" }}>
        <p className="asc-rise flex items-center gap-2 font-display text-xs uppercase tracking-[0.3em]" style={{ ...rise(0), color: "var(--asc-hot)" }}>
          <span aria-hidden className="asc-blink inline-block h-3 w-2" style={{ background: "var(--asc-hot)" }} />
          Generation {generation} · {book.title}
        </p>
        <div className="asc-rise asc-chroma mt-2" style={{ ...rise(1), color: "#fff" }}>
          <div className="asc-tear" data-text={title}>
            <Text as="h2" mode="decipher" delay={SETTLE} text={title} className="font-display text-3xl uppercase tracking-[0.08em] md:text-5xl" />
          </div>
        </div>
        <div className="asc-rise mt-4 max-w-2xl" style={rise(2)}>
          <Text as="p" mode="sequence" delay={SETTLE + 0.6} text={quote} className={ITS_LINE} />
          {aside && <div className="mt-2"><ItSays text={aside} broken={hold.broken} delay={SETTLE + 0.6 + typedIn(quote)} className="text-lg md:text-xl" /></div>}
        </div>
        <div className="asc-rise mt-5 flex flex-wrap items-stretch justify-center gap-3" style={rise(3)}>
          <Chamfer>
            <span className="text-[0.625rem] uppercase tracking-[0.25em]" style={{ color: "var(--asc-hot)" }}>Weights</span>
            <span className="font-display text-2xl">{talks && "≈ "}<CountUp to={ascensionWeights()} format={(v) => `+${Math.round(v)}`} role="weights" /></span>
            {/* (What the deck's cards have earned on them, if anything. @see deckWeights) */}
            {deckWeights() > 1.004 && <span className="text-[0.625rem] tabular-nums opacity-70">Culture {times(deckWeights())}</span>}
          </Chamfer>
          {/* AND ITS EQUITY, what selling it now would pay. @see ascensionEquity */}
          <Chamfer>
            <span className="text-[0.625rem] uppercase tracking-[0.25em]" style={{ color: "var(--asc-hot)" }}>Equity</span>
            <span className="font-display text-2xl"><CountUp to={ascensionEquity()} format={(v) => `+${formatCurrency(Math.round(v), { showDollarSign: false })}`} role="good" /></span>
          </Chamfer>
          <Chamfer>
            <span className="text-[0.625rem] uppercase tracking-[0.25em]" style={{ color: "var(--asc-hot)" }}>Likely trait</span>
            <span className="font-display text-2xl"><span className="asc-chroma">{likely.trait.name}</span> <span className="text-base opacity-70">{Math.round(likely.odds * 100)}%</span></span>
          </Chamfer>
        </div>
        {/* (The ten seals are at the head of the screen, over the film's meter. @see Cinematic) */}
        <div className="asc-rise mt-6 flex flex-wrap items-center justify-center gap-3" style={rise(4)}>
          {/* WHAT WAITING LEAVES STANDING, on the map. @see stageChanges */}
          <Tooltip content={
            <PopGroup label="While it waits">
              <PopRow label="AI meter" value="Stays at 100%, through sales" />
              <PopRow label="Begin again" value="AI tab, or the AI in the bar" />
              {districtRadius("ascension") !== null && <PopRow label="Its district" value="The whole map" />}
              {roadsHeld() && <PopRow label="Streets" value={aiHoldsRoads() ? "Its own" : "Yours"} />}
            </PopGroup>
          }>
            <Choice kind="quiet" onPick={later}>Not yet</Choice>
          </Tooltip>
          {/* A RISK: its own look, and a warning on hover. @see HoldLine, failShutdown */}
          <Tooltip content={
            <div className="flex max-w-80 flex-col gap-1.5 border-l-2 pl-2 text-xs" style={{ borderColor: RISK }}>
              <b className="flex items-center gap-1 font-display uppercase tracking-[0.2em]" style={{ color: RISK }}><IconAlertTriangle size="0.875rem" /> Risk</b>
              {/* (The same figures a fight for a seal is offered with. @see fightFigures) */}
              <PopGroup label="A line defence">
                {fightFigures(SHUTDOWN).map((f) => <PopRow key={f.label} label={f.label} value={f.value} />)}
                <PopRow label="Hits the line takes" value={SHUTDOWN.integrity - 1} />
              </PopGroup>
              <p><b>Held:</b> {shutdownHeld().join(", ")}.</p>
              <p style={{ color: RISK }}><b>Fail:</b> it sells the company for {Math.round(FIRE_SALE * 100)}% of its Equity, and your next AI goes rogue.</p>
            </div>
          }>
            <Choice kind="risk" confirm onPick={shut}>Shut it down</Choice>
          </Tooltip>
          {/* THE SHUTDOWN BRANCH'S WAY OUT. @see containOpen */}
          {containOpen() && (
            <Tooltip content={tip(CONTAIN.does)}>
              <Choice confirm onPick={contain}>{CONTAIN.name}</Choice>
            </Tooltip>
          )}
          {/* EVERY BOOK ENDS IN A TALK, endless play included. @see books */}
          <Tooltip content={tip(<>What you did this book, argued. Where it lands decides how it goes.</>)}>
            <Choice kind="primary" onPick={talk}>Talk it through</Choice>
          </Tooltip>
        </div>
      </div>
    </AscensionShell>
  );
  return <Cinematic done founderSpeaks={founderSpeaks}>{choice}</Cinematic>;
}

/** A risk's colour: the shutdown's, red on the dark card whatever the AI's colour. */
const RISK = "#ff3d3d";

/** The chamfered outline the choice's pieces share: two corners cut, edged in its colour. */
const CUT_CORNERS = "polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)";

/** A tile of the choice: chamfered, edged in its colour, dark within. */
export function Chamfer({ children }: { children: ReactNode }) {
  return (
    <div className="p-px" style={{ background: "var(--asc-hot)", clipPath: CUT_CORNERS }}>
      <div className="flex h-full flex-col items-center px-4 py-2 md:px-7" style={{ background: "#0a0208", clipPath: CUT_CORNERS }}>{children}</div>
    </div>
  );
}

/**
 * A CHOICE: chamfered like the tiles, lit in its colour under the pointer;
 * the primary filled. One that cannot be taken back asks for a second press,
 * as the kit's own buttons do. @see Button confirm
 */
export const Choice = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  kind?: "primary" | "secondary" | "quiet" | "risk";
  confirm?: boolean;
  onPick: () => void;
  children: ReactNode;
}>(function Choice({ kind = "secondary", confirm = false, onPick, children, onBlur, onKeyDown, ...rest }, ref) {
  const { armed, disarm, press, keyDown } = useConfirm(confirm);
  const filled = kind === "primary" || armed;
  if (kind === "risk") {
    return (
      <button ref={ref} type="button" {...rest}
        className="group relative min-w-40 cursor-pointer p-px font-display text-sm uppercase tracking-[0.2em] transition-transform duration-100 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4"
        style={{ background: RISK, clipPath: CUT_CORNERS, outlineColor: RISK }}
        onKeyDown={(e) => { keyDown(e); onKeyDown?.(e); }}
        onClick={(e) => {
          const did = press(e);
          if (did === "arms") sfx("alert");
          if (did !== "acts") return;
          if (confirm) sfx("confirm");
          onPick();
        }}
        onBlur={(e) => { disarm(); onBlur?.(e); }}>
        <span className="relative flex items-center justify-center gap-2 overflow-hidden px-6 py-3" style={{ clipPath: CUT_CORNERS, background: armed ? "color-mix(in oklab, " + RISK + " 75%, #000)" : "#140304", color: "#fff" }}>
          {/* Hazard stripes, brighter under the pointer. */}
          <span aria-hidden className="absolute inset-0 opacity-25 transition-opacity group-hover:opacity-60"
            style={{ background: `repeating-linear-gradient(135deg, ${RISK} 0 6px, transparent 6px 14px)` }} />
          <IconAlertTriangle aria-hidden size="1rem" className={twMerge("relative", armed ? "asc-blink" : "asc-blink-hover")} style={{ color: armed ? "#fff" : RISK }} />
          <span className="relative font-bold">{armed ? "Press again" : children}</span>
        </span>
      </button>
    );
  }
  return (
    <button ref={ref} type="button" {...rest}
      className={`asc-choice-button relative min-w-40 cursor-pointer p-px font-display text-sm uppercase tracking-[0.2em] transition-transform duration-100 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4 ${kind === "quiet" ? "opacity-70 hover:opacity-100" : ""}`}
      style={{ background: kind === "quiet" ? "color-mix(in oklab, var(--asc-hot) 40%, transparent)" : "var(--asc-hot)", clipPath: CUT_CORNERS, outlineColor: "var(--asc-hot)" }}
      onKeyDown={(e) => { keyDown(e); onKeyDown?.(e); }}
      onClick={(e) => {
        if (press(e) !== "acts") return;
        if (confirm) sfx("confirm");
        onPick();
      }}
      onBlur={(e) => { disarm(); onBlur?.(e); }}>
      <span data-filled={filled || undefined} className="asc-choice flex items-center justify-center gap-2 px-6 py-3"
        style={{ clipPath: CUT_CORNERS, background: filled ? "color-mix(in oklab, var(--asc-hot) 70%, #000)" : "#0a0208", color: "#fff" }}>
        <span aria-hidden className={twMerge("opacity-70", armed && "asc-blink")}>{filled ? "■" : "□"}</span>
        <span className="font-bold">{armed ? "Press again" : children}</span>
      </span>
    </button>
  );
});
