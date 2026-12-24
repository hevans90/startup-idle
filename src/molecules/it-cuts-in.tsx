/**
 * IT CUTS IN: the run a seal broke in is argued once, in the negotiation — and
 * before the company's AI has said a word of it, what came through the seal
 * speaks first. Two beats read from the run; each answered with one of a few
 * replies, one the run cannot back shown shut, with why. What is answered is
 * what the broken seal leaves behind. Then the screen is the AI's again.
 * Its words in the terminal's face; the rest the negotiation's own.
 * @see game/breach-talk, NegotiationScreen, talkOwed
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";

import { sfx } from "../audio/sound";
import { aftermathLines, aftermathOf, breachBeats, closing, type BreachRead, type Reply } from "../game/breach-talk";
import { STAGES } from "../home/breach-art";
import { sealOf } from "../home/seals";
import { Backdrop, Button, FOCUS, Frame, SETTLE, Text, Tile, useFocusKept, useGlitch } from "../ui/console";
import { useConsoleMotion } from "../ui/motion";
import { IT_RED, TYPED } from "./it-eye";

const ITS = { fontFamily: TYPED, color: IT_RED, fontSize: "1.375rem", lineHeight: 1.05, letterSpacing: "0.04em" } as const;
/** Characters a second it writes at. */
const CPS = 60;

type Said = { its: string; you?: string; answer?: string };

export function ItCutsIn({ read, onDone, onLater }: {
  /** The run, as it was when the seal went. */
  read: BreachRead;
  /** Every beat answered: the replies made, in order. */
  onDone: (picks: string[]) => void;
  /** Put away: it waits, and has still to be answered. */
  onLater: () => void;
}) {
  const { calm } = useConsoleMotion();
  const beats = useMemo(() => breachBeats(read), [read]);
  const [picks, setPicks] = useState<string[]>([]);
  // The reply just made, while its answer stands.
  const [made, setMade] = useState<Reply | null>(null);
  // Whether it has finished the line it is on: nothing is answered before.
  const [spoken, setSpoken] = useState(false);
  const last = picks.length >= beats.length;
  const at = made ? picks.length - 1 : Math.min(picks.length, beats.length - 1), beat = beats[at];
  const left = aftermathOf(beats, picks), lines = aftermathLines(left);
  const replyOf = (k: number) => beats[k].replies.find((r) => r.id === picks[k]);
  // WHAT HAS BEEN SAID, a beat a row: its line, yours, its answer.
  const feed: Said[] = beats.slice(0, at + 1).map((b, k) => {
    const r = k < picks.length ? replyOf(k) : undefined;
    return { its: b.says, you: r?.says, answer: r ? `${r.answer}${k === beats.length - 1 ? ` ${closing(read, left, picks.some((p) => p !== "quiet"))}` : ""}` : undefined };
  });

  const box = useRef<HTMLDivElement>(null);
  useGlitch(box, { arrive: true, strength: 1.2, every: null });
  useFocusKept(box);
  useEffect(() => { sfx("transmission"); }, [at, made]);

  const pick = (r: Reply) => { if (r.locked || made || !spoken) return; sfx("decision"); setPicks([...picks, r.id]); setMade(r); setSpoken(false); };
  const go = () => { if (!made || !spoken) return; if (last) return onDone(picks); setMade(null); setSpoken(false); };
  const keys = useRef({ pick, go, beat, made, onLater });
  keys.current = { pick, go, beat, made, onLater };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k = keys.current;
      // (Its keys are its own, while it is up: none reaches the map or the build bar under it.)
      if (e.key === "Tab" || /^F\d+$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopImmediatePropagation();
      if (e.key === "Escape") return k.onLater();
      if (k.made) { if (e.key === "Enter") k.go(); return; }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= k.beat.replies.length) k.pick(k.beat.replies[n - 1]);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const scroll = useRef<HTMLOListElement>(null);
  useEffect(() => { const el = scroll.current; if (el) el.scrollTo({ top: el.scrollHeight }); }, [at, made, spoken]);

  const seal = sealOf(read.seal), no = String(read.seal).padStart(2, "0");
  const typing = (text: string, on: boolean) => (
    <div className="border-l-2 border-bad bg-bad-soft px-3 py-1.5" style={ITS}>
      <Text as="p" mode={on && !calm ? "sequence" : "plain"} cps={CPS} delay={on && at === 0 && !made ? SETTLE : 0} text={text.toUpperCase()} onDone={on && !calm ? () => setSpoken(true) : undefined} />
    </div>
  );
  // (Where nothing moves, a line is there at once, and so is the answer to it.)
  useEffect(() => { if (calm) setSpoken(true); }, [calm, at, made]);

  return createPortal(
    <div ref={box} role="dialog" aria-modal="true" aria-label="It cuts in" data-it-cuts-in tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-surface-0 text-fg outline-none">
      <Backdrop kind="grid" />
      <div className="relative h-full w-full overflow-y-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4">
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-bad pb-3">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-[0.625rem] uppercase tracking-widest text-bad">Seal {no} of {STAGES} · {seal.name} · {read.how === "approved" ? "approved" : "taken"} · {Math.min(at + 1, beats.length)} of {beats.length}</span>
              <h2 style={{ ...ITS, fontSize: "2.125rem" }}>IT CUTS IN.</h2>
              <span className="text-xs text-fg-muted">Before the negotiation. What you answer is what the seal leaves behind.</span>
            </div>
            <button type="button" onClick={onLater} className={twMerge("cursor-pointer text-xs uppercase tracking-widest text-fg-muted hover:text-fg", FOCUS)}
              title="It waits, and has still to be answered.">Later ✕</button>
          </header>

          <Frame kind="kranox" tone="bad" assemble="always" inner="flex min-h-0 flex-col">
            <ol ref={scroll} aria-live="polite" className="flex max-h-[42vh] min-h-40 flex-col gap-3 overflow-y-auto p-4">
              {feed.map((f, k) => (
                <li key={k} className="flex flex-col gap-2">
                  <div className="pr-8">{typing(f.its, k === at && !made)}</div>
                  {f.you && (
                    <div className="flex flex-col items-end gap-0.5 pl-8">
                      <span className="text-[0.625rem] uppercase tracking-widest text-accent">You</span>
                      <p className="border-r-2 border-accent bg-accent-soft px-3 py-1.5 text-right text-sm">“{f.you}”</p>
                    </div>
                  )}
                  {f.answer && <div className="pr-8">{typing(f.answer, k === at && !!made)}</div>}
                </li>
              ))}
            </ol>
          </Frame>

          {made ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-bad">{made.does}.</span>
              <Button variant="primary" tone="bad" disabled={!spoken} onClick={go} data-it-go>{last ? "Go on to the negotiation" : "Go on"}</Button>
            </div>
          ) : (
            <section aria-label="Your answer" className="flex flex-col gap-2">
              <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Your answer</span>
              <ol className={twMerge("flex flex-col gap-2 transition-opacity", spoken ? "opacity-100" : "opacity-40")}>
                {beat.replies.map((r, i) => (
                  <li key={r.id}>
                    <Tile disabled={!!r.locked || !spoken} onClick={() => pick(r)} data-it-reply={r.id} className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-3 py-2 text-left">
                      <span className="text-sm"><span className="mr-2 tabular-nums text-fg-faint">{i + 1}</span>{r.says}</span>
                      <span className={twMerge("ml-auto text-right text-xs", r.locked ? "text-fg-faint" : "text-bad")}>{r.locked ? `Cannot be said: ${r.locked}` : `${r.does}.`}</span>
                    </Tile>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div data-it-left className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line-quiet pt-2 text-xs">
            <span className="text-[0.625rem] uppercase tracking-widest text-fg-muted">Left behind</span>
            {lines.length ? lines.map((l) => <span key={l}>{l}</span>) : <span className="text-fg-faint">Nothing yet.</span>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
