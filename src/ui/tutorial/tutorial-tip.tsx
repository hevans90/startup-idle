/**
 * THE TUTORIAL: the moment a player unlocks a system, the game stops and its
 * lesson plays — a few cards straight through, each with the thing it is
 * about lit and everything else dimmed, its tab opened for it. One lesson at
 * a time, each once for good. A card that asks for something leaves what it
 * points at glowing till it is done.
 * @see game/tutorial (what is said, and when), tutorialSnapshot (what it sees)
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { onFixture } from "../../fixture-sandbox";
import type { Step } from "../../game/tutorial/demo";
import { cardsFor, nextTip, targetsOf, waitsForMap, type Card, type Tip } from "../../game/tutorial/tips";
import { useGlobalSettingsStore } from "../../state/global-settings.store";
import { DemoHand, DemoKeys } from "./demo-hud";
import { KindWords } from "./kind-words";
import { IconBook2 } from "@tabler/icons-react";
import { openWiki } from "../../state/wiki.store";
import { pageForHandle } from "../../wiki/registry";
import { useAiDriving } from "../../hooks/use-ai-driving";
import { usePauseStore } from "../../state/pause.store";
import { useSessionStore } from "../../state/session.store";
import { useTutorialStore } from "../../state/tutorial.store";
import { tutorialSnapshot, visible } from "../../world/play/tutorial-snapshot";
import { Button, Frame, Kbd, toneVar } from "../console";

/** How long the page is up before the first lesson; how long an unlock must hold before its lesson shows; the breath between lessons. */
const SETTLE_MS = 2000;
const HOLD_MS = 500;
const BETWEEN_MS = 500;
const LOOK_MS = 250;

/** On a fixture, tips only when asked for: `?tutorial`. */
const ASKED = typeof location !== "undefined" && new URLSearchParams(location.search).has("tutorial");

/** Where one handle is on the page, if it can be seen. */
function handleOf(hint: string): Element | null {
  // By its handle; a dock tool by its tool, as `tool-<id>` (its button may carry a handle of its own too).
  const sel = hint.startsWith("tool-") ? `[data-tool="${hint.slice(5)}"]` : `[data-hint="${hint}"]`;
  for (const el of document.querySelectorAll(sel)) if (visible(el)) return el;
  return null;
}

/** Where a card's target is on the page, if anywhere: its most particular handle that can be seen — the landmark's own row, else the log's header. */
function targetOf(tip: Pick<Card, "target">): Element | null {
  for (const hint of targetsOf(tip)) {
    const el = handleOf(hint);
    if (el) return el;
  }
  return null;
}

/** A dialog open over the page that is not ours: a tip waits for it, unless what it points at is in it. */
function modalOver(): Element | null {
  const all = [...document.querySelectorAll('[aria-modal="true"]')].filter((el) => !el.closest("[data-tutorial]"));
  return all[all.length - 1] ?? null;
}

export function TutorialTip() {
  const off = useTutorialStore((s) => s.off);
  const seen = useTutorialStore((s) => s.seen);
  const see = useTutorialStore((s) => s.see);
  const driving = useAiDriving();
  const [tip, setTip] = useState<{ tip: Tip; cards: readonly Card[]; run: boolean } | null>(null);
  const since = useRef(new Map<string, number>());
  const quietUntil = useRef(performance.now() + SETTLE_MS);
  const enabled = !off && (!onFixture() || ASKED);

  // WHAT TO SAY: looked at a few times a second; a tip whose moment has held, whose target can be seen.
  useEffect(() => {
    if (!enabled || tip) return;
    const look = () => {
      // Never over a cinematic: it is being watched. @see AscensionCinematic
      if (document.querySelector('[data-film="screen"]')) { since.current.clear(); return; }
      const s = tutorialSnapshot();
      const over = modalOver();
      // Its first card's target seen — or on a tab, which the card opens; never under a dialog of the page's, unless in it.
      const can = (t: Tip) => {
        // Never before the map has really loaded: nothing pointed at, moved or stopped under its loading screen. @see waitsForMap
        if (waitsForMap(t, s) || (s.run && driving && !t.menu)) return false;
        const first = cardsFor(t, s)[0];
        if (!first) return false;
        const el = targetOf(first);
        if (over) return !!el && over.contains(el);
        return !first.target || !!el || !!first.tab || !!first.opens;
      };
      const { show, settled } = nextTip(s, new Set(seen), can);
      if (settled.length) see(settled);
      const now = performance.now();
      // Its moment held a little, so a tip never comes for a passing frame.
      for (const id of [...since.current.keys()]) if (id !== show?.id) since.current.delete(id);
      if (!show) return;
      if (!since.current.has(show.id)) since.current.set(show.id, now);
      if (now < quietUntil.current || now - since.current.get(show.id)! < HOLD_MS) return;
      setTip({ tip: show, cards: cardsFor(show, s), run: s.run });
    };
    const id = setInterval(look, LOOK_MS);
    return () => clearInterval(id);
  }, [enabled, tip, seen, see, driving]);

  const close = (skipAll: boolean) => {
    if (!tip) return;
    see([tip.tip.id]);
    if (skipAll) useTutorialStore.getState().setOff(true);
    quietUntil.current = performance.now() + BETWEEN_MS;
    setTip(null);
  };

  if (!tip || !enabled) return null;
  return <TipCard key={tip.tip.id} cards={tip.cards} run={tip.run} onClose={close} />;
}


const NO_STEPS: readonly Step[] = [];

/** A TUTORIAL, RUNNING: its stages one after another — read, or done — and the tab each is on put back after. */
function TipCard({ cards, run, onClose }: { cards: readonly Card[]; run: boolean; onClose: (skipAll: boolean) => void }) {
  const [k, setK] = useState(0);
  const tip = cards[k];
  const last = k === cards.length - 1;
  const doing = !!tip.until;
  const finish = useRef(onClose);
  finish.current = onClose;
  // THE GAME STANDS STILL while a stage is read, in a company; one to do, it runs.
  useEffect(() => {
    if (!run || doing) return;
    usePauseStore.getState().hold("tutorial");
    return () => usePauseStore.getState().release("tutorial");
  }, [run, doing]);
  // A STAGE TO DO: on, the moment it is done.
  useEffect(() => {
    if (!tip.until) return;
    const until = tip.until;
    const look = () => {
      if (!until(tutorialSnapshot())) return;
      if (last) finish.current(false); else setK((x) => x + 1);
    };
    look();
    const id = setInterval(look, 300);
    return () => clearInterval(id);
  }, [tip, last]);
  // THE TAB IT WAS ON, put back once the lesson is over.
  useLayoutEffect(() => {
    const was = useGlobalSettingsStore.getState().sidebarTab;
    return () => { if (useGlobalSettingsStore.getState().sidebarTab !== was) useGlobalSettingsStore.getState().setSidebarTab(was); };
  }, []);
  // EACH CARD'S TAB, opened for it: its target is never out of sight.
  useLayoutEffect(() => {
    if (tip.tab) {
      useGlobalSettingsStore.getState().setSidebarTab(tip.tab);
      window.dispatchEvent(new CustomEvent("startup:show-company"));
    }
  }, [tip]);
  const next = (skipAll: boolean) => { if (!skipAll && !last) setK(k + 1); else onClose(skipAll); };
  return <CardView key={k} tip={tip} doing={doing} step={cards.length > 1 ? `${k + 1}/${cards.length}` : null} last={last} onNext={next} onEnd={() => onClose(false)} />;
}

/**
 * ONE STAGE. To read: the page dimmed but for what it is about, and the words beside it. To do: nothing dimmed or
 * held — the thing glows, and the words sit beside it while the player does it.
 */
function CardView({ tip, doing, step, last, onNext, onEnd }: { tip: Card; doing: boolean; step: string | null; last: boolean; onNext: (skipAll: boolean) => void; onEnd: () => void }) {
  // WHAT IT SHOWS: its own demo, if it has one; else the spotlight alone, no hand.
  // ITS PAGE IN THE WIKI: its own, or the page for what it points at.
  const wiki = useMemo(() => tip.wiki ?? targetsOf(tip).map(pageForHandle).find(Boolean), [tip]);
  const steps = tip.demo ?? NO_STEPS;
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const hole = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const done = useRef(onNext);
  done.current = onNext;
  const end = useRef(onEnd);
  end.current = onEnd;

  // WHAT IT OPENS, open before the card is placed, so it sits in one place; shut again after if it was shut.
  useLayoutEffect(() => {
    if (tip.opens !== "landmarks") return;
    const was = useSessionStore.getState().projectsOpen;
    useSessionStore.getState().setProjectsOpen(true);
    return () => { if (!was) useSessionStore.getState().setProjectsOpen(false); };
  }, [tip]);

  // Followed as it moves: the hole over the target, the card beside it where there is room.
  useEffect(() => {
    let raf = 0;
    const PAD = 6, GAP = 14, EDGE = 12;
    let scrolled = false;
    const place = () => {
      raf = requestAnimationFrame(place);
      // Down a list out of sight — its tab only just opened, say: scrolled to, once.
      if (!scrolled && !targetOf(tip)) {
        const hidden = targetsOf(tip).map((hint) => document.querySelector(hint.startsWith("tool-") ? `[data-tool="${hint.slice(5)}"]` : `[data-hint="${hint}"]`)).find(Boolean);
        if (hidden) { hidden.scrollIntoView({ block: "center" }); scrolled = true; }
      }
      const el = targetOf(tip), h = hole.current, c = card.current;
      if (!c) return;
      const cw = c.offsetWidth, ch = c.offsetHeight, W = innerWidth, H = innerHeight;
      if (!el) {
        if (h) h.style.display = "none";
        // One to do with nothing to point at sits out of the way, bottom left; one to read, in the middle.
        c.style.left = `${doing ? EDGE * 2 : (W - cw) / 2}px`;
        c.style.top = `${doing ? H - ch - EDGE * 8 : (H - ch) / 2}px`;
        return;
      }
      const lit = el.getBoundingClientRect();
      if (h) Object.assign(h.style, { display: "block", left: `${lit.left - PAD}px`, top: `${lit.top - PAD}px`, width: `${lit.width + PAD * 2}px`, height: `${lit.height + PAD * 2}px` });
      // The card beside what it opened, the same place whichever row is lit; else beside the target.
      const by = tip.opens ? handleOf(tip.opens) : null;
      const r = (by ?? el).getBoundingClientRect();
      const x = r.left - PAD, y = r.top - PAD, w = r.width + PAD * 2, hh = r.height + PAD * 2;
      // Below, above, right, left — the first it fits; else over the middle.
      const spots: [number, number][] = [
        [r.left + r.width / 2 - cw / 2, y + hh + GAP],
        [r.left + r.width / 2 - cw / 2, y - GAP - ch],
        [x + w + GAP, by ? r.top : r.top + r.height / 2 - ch / 2],
        [x - GAP - cw, r.top + r.height / 2 - ch / 2],
      ];
      const fits = ([l, t]: [number, number]) => t >= EDGE && t + ch <= H - EDGE && l + cw >= EDGE && l <= W - EDGE;
      const clampX = (l: number) => Math.max(EDGE, Math.min(W - cw - EDGE, l));
      const clampY = (t: number) => Math.max(EDGE, Math.min(H - ch - EDGE, t));
      const fitsAround = (k: number) => {
        const [l, t] = spots[k];
        const s: [number, number] = k < 2 ? [clampX(l), t] : [l, clampY(t)];
        return fits(s) && (k < 2 || (s[0] >= EDGE && s[0] + cw <= W - EDGE)) ? s : null;
      };
      // Too big to sit beside — the map, a whole screen — it sits in its bottom left corner, out of the middle where the demo plays.
      const inside: [number, number] = [clampX(r.left + EDGE * 2), clampY(r.bottom - ch - EDGE * 2)];
      const at = (by ? [2, 3, 0, 1] : [0, 1, 2, 3]).map(fitsAround).find((s) => s) ?? (r.width * r.height > W * H * 0.3 ? inside : [clampX((W - cw) / 2), clampY((H - ch) / 2)]);
      c.style.left = `${at[0]}px`;
      c.style.top = `${at[1]}px`;
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [tip, doing]);

  // TO DO: the thing itself glows while the card waits beside it.
  useEffect(() => {
    if (!doing) return;
    let lit: Element | null = null;
    const look = () => {
      const el = targetOf(tip);
      if (el === lit) return;
      lit?.classList.remove("hint-glow");
      el?.classList.add("hint-glow");
      lit = el;
    };
    look();
    const id = setInterval(look, 300);
    return () => { clearInterval(id); lit?.classList.remove("hint-glow"); };
  }, [tip, doing]);

  // Read, and on: Enter, Space or Esc. (Not while one is being done: the keys are the game's.)
  useEffect(() => {
    if (doing) return;
    // Focused for the keyboard, without the focus ring: Enter is caught on the window as it is.
    ok.current?.focus({ focusVisible: false } as FocusOptions);
    const key = (e: KeyboardEvent) => {
      // Not while the wiki is open over it: its keys are its own.
      if (document.querySelector("[data-wiki-screen]")) return;
      // Enter on to the next card; Esc ends the lesson.
      if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); done.current(false); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end.current(); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [doing]);

  const body = (
      <div ref={card} className="pointer-events-auto absolute w-[min(22rem,calc(100vw-1.5rem))]" style={{ left: -9999, top: -9999, ...toneVar("good") }}>
        <Frame kind="octagon" tone="good" className="text-fg">
          <div className="relative flex flex-col gap-2 p-4">
            <h2 className="font-display text-base uppercase tracking-[0.12em] text-tone"><KindWords text={tip.title} /></h2>
            {tip.lines.map((l) => <p key={l} className="text-sm leading-snug"><KindWords text={l} /></p>)}
            <DemoKeys steps={steps} held={held} />
            <div className="mt-1 flex items-center justify-between gap-2">
              <Button size="sm" variant="quiet" onClick={() => onNext(true)}>Skip tutorial</Button>
              <span className="flex-1" />
              {step && <span className="text-xs tabular-nums text-fg-muted">{step}</span>}
              {/* MORE ON IT, in the wiki: the tip stays up behind. @see WikiOverlay */}
              {wiki && <Button size="sm" variant="quiet" onClick={() => openWiki(wiki)}><IconBook2 size={14} aria-hidden /> Wiki</Button>}
              {doing
                ? <Button size="sm" variant="quiet" onClick={onEnd}>Skip</Button>
                : <Button ref={ok} size="sm" variant="primary" onClick={() => onNext(false)}>{last ? "Got it" : "Next"} <Kbd>↵</Kbd></Button>}
            </div>
          </div>
        </Frame>
      </div>
  );
  if (doing) return createPortal(
    // TO DO: the page left to play; the card alone takes the pointer.
    <div data-tutorial role="status" aria-label={tip.title} className="dark pointer-events-none fixed inset-0 z-[90] text-fg">{body}</div>,
    document.body,
  );
  return createPortal(
    <div data-tutorial role="dialog" aria-modal="true" aria-label={tip.title} className="dark fixed inset-0 z-[90] text-fg"
      onPointerDown={(e) => { if (!card.current?.contains(e.target as Node)) e.preventDefault(); }}
      onContextMenu={(e) => e.preventDefault()}>
      {/* THE DIM, everywhere but the hole: one shadow round the target, or the whole page without one. */}
      <div aria-hidden className="absolute inset-0" style={{ background: tip.target ? "transparent" : "rgb(5 1 12 / 0.7)" }} />
      <div ref={hole} aria-hidden className="tutorial-hole pointer-events-none absolute rounded-sm" style={{ display: "none", boxShadow: "0 0 0 200vmax rgb(5 1 12 / 0.7)" }} />
      {body}
      {steps.length > 0 && <DemoHand steps={steps} onKeys={setHeld} />}
    </div>,
    document.body,
  );
}
