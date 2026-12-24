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
import { cardsFor, isGone, nextTip, sideOf, skipKey, stageOpen, standsBy, takenUp, targetsOf, urgentOver, waitsForMap, type Card, type Tip, type TipState } from "../../game/tutorial/tips";
import { useAiTabStore } from "../../state/ai-tab.store";
import { useGlobalSettingsStore } from "../../state/global-settings.store";
import { DemoHand, DemoKeys } from "./demo-hud";
import { KindWords } from "./kind-words";
import { PAD, grownInto, placeCard, type Placed } from "./place-card";
import { tabKeeper } from "./tab-keeper";
import { IconBook2 } from "@tabler/icons-react";
import { openWiki } from "../../state/wiki.store";
import { pageForHandle } from "../../wiki/registry";
import { useAiDriving } from "../../hooks/use-ai-driving";
import { nobodyReads, pauseToRead } from "../../state/presence";
import { usePauseStore } from "../../state/pause.store";
import { useSessionStore } from "../../state/session.store";
import { useTutorialStore } from "../../state/tutorial.store";
import { tutorialSnapshot, visible } from "../../world/play/tutorial-snapshot";
import { Button, Frame, Kbd, toneVar } from "../console";

/** How long the page is up before the first lesson; how long an unlock must hold before its lesson shows; the breath between stages, and between one lesson and another. */
const SETTLE_MS = 2000;
const HOLD_MS = 500;
const BETWEEN_MS = 500;
const LESSON_MS = 4000;
const LOOK_MS = 250;
/** And how often something urgent is looked for over a card to do: twice in the time it must hold. */
const OVER_MS = 500;

/** How long a card waits where it is once what it points at has gone. */
const LOST_MS = 900;
/** How long a card to do holds its place once what it is about has moved: longer than it takes to be found done (300), so it never hops off as it closes. */
const FOLLOW_MS = 400;

/** On a fixture, tips only when asked for: `?tutorial`. */
const ASKED = typeof location !== "undefined" && new URLSearchParams(location.search).has("tutorial");

/** Whether it is cut away whole by a box that hides what does not fit it: the AI's meter, with no room left for it in the header. */
function cutAway(el: Element): boolean {
  const r = el.getBoundingClientRect();
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const b = p.getBoundingClientRect();
    if ((r.bottom <= b.top + 1 || r.top >= b.bottom - 1 || r.right <= b.left + 1 || r.left >= b.right - 1) && /hidden|clip/.test(getComputedStyle(p).overflow)) return true;
  }
  return false;
}

/** Where one handle is on the page, if it can be seen. */
function handleOf(hint: string): Element | null {
  // By its handle; a dock tool by its tool, as `tool-<id>` (its button may carry a handle of its own too).
  for (const el of document.querySelectorAll(selectorOf(hint))) if (visible(el) && !cutAway(el)) return el;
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

/** The map's dock, whatever it has open over its bar and what a stroke in hand reads, if it is up: what a card to do is kept off. @see placeCard, BuildBar */
function dockNow(): DOMRect | null {
  const el = document.querySelector("[data-dock-foot]");
  return el && visible(el) ? el.getBoundingClientRect() : null;
}

/** The panel an element is in, which a card to do stands beside and not over: the work at the map's left, or Landmarks alone on a phone; the sidebar. */
const panelOf = (el: Element | null): Element | null => el?.closest("[data-map-work]") ?? el?.closest('[data-hint="landmarks"], [data-sidebar]') ?? null;
/** Comms' cards on the map: a card to do is kept off them where there is room. */
function commsNow(): DOMRect[] {
  return [...document.querySelectorAll("[data-comms]")].filter(visible).map((el) => el.getBoundingClientRect());
}

/** Where a handle is on the page: a `data-hint`, or a dock tool as `tool-<id>`. */
const selectorOf = (hint: string) => (hint.startsWith("tool-") ? `[data-tool="${hint.slice(5)}"]` : `[data-hint="${hint}"]`);

/** Whether a small thing is cut off by a scroller it is in: a tool past the end of a phone's dock, a button under the fold. */
function cutOff(el: Element): boolean {
  const r = el.getBoundingClientRect();
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(p), b = p.getBoundingClientRect();
    if (/auto|scroll/.test(overflowX) && r.width < b.width && (r.left < b.left - 1 || r.right > b.right + 1)) return true;
    if (/auto|scroll/.test(overflowY) && r.height < b.height && (r.top < b.top - 1 || r.bottom > b.bottom + 1)) return true;
  }
  return false;
}

/** A dialog open over the page that is not ours: a tip waits for it, unless what it points at is in it. */
function modalOver(): Element | null {
  const all = [...document.querySelectorAll('[aria-modal="true"]')].filter((el) => !el.closest("[data-tutorial]"));
  return all[all.length - 1] ?? null;
}

/**
 * A FILM BEING WATCHED. Its screen stays up behind what comes at its end — the Ascension's choice, the talk, the
 * shutdown — which are there to be answered, and have lessons of their own. @see AscensionCinematic
 */
const filming = (): boolean => !!document.querySelector('[data-film="screen"]') && !modalOver();

/** Whether something is over the page that a card is not to be seen on, or come up on: a film, the main menu, or a dialog it points at nothing in. */
function covered(card: Pick<Card, "target">): boolean {
  if (filming() || usePauseStore.getState().holds.includes("home")) return true;
  const over = modalOver();
  if (!over) return false;
  const el = targetOf(card);
  return !el || !over.contains(el);
}

/** Whether the player is in a popover they opened: the settings, a building's card. (One under the pointer alone takes no focus.) */
const inPopover = (): boolean => {
  const box = document.activeElement?.closest('[role="dialog"]');
  return !!box && box.getAttribute("aria-modal") !== "true" && !box.closest("[data-tutorial]");
};

/** A tutorial's stages from where this company is in it: from the card it had got to, or the next left. */
const stagesNow = (t: Tip, s: TipState): readonly Card[] => {
  const at = useTutorialStore.getState().at[t.id];
  return at ? takenUp(t, { title: at }, s) : cardsFor(t, s);
};

export function TutorialTip() {
  const off = useTutorialStore((s) => s.off);
  const seen = useTutorialStore((s) => s.seen);
  const skipped = useTutorialStore((s) => s.skipped);
  const left = useTutorialStore((s) => s.left);
  const see = useTutorialStore((s) => s.see);
  const driving = useAiDriving();
  const [tip, setTip] = useState<{ tip: Tip; cards: readonly Card[]; run: boolean } | null>(null);
  const since = useRef(new Map<string, number>());
  const quietUntil = useRef(performance.now() + SETTLE_MS);
  // THE LESSON UNDER WAY between two of its stages: its next is looked for first, and any other waits a while. @see LESSON_MS
  const going = useRef<string | null>(null);
  const othersFrom = useRef(0);
  // A HAND ON THE PAGE, pressed: nothing comes up under it, over a row of lots half dragged.
  const pressed = useRef(false);
  useEffect(() => {
    const down = () => { pressed.current = true; }, up = () => { pressed.current = false; };
    const ends = ["pointerup", "pointercancel", "blur"];
    window.addEventListener("pointerdown", down, true);
    for (const e of ends) window.addEventListener(e, up, true);
    return () => { window.removeEventListener("pointerdown", down, true); for (const e of ends) window.removeEventListener(e, up, true); };
  }, []);
  const enabled = !off && (!onFixture() || ASKED);

  // THE CARD UP, and the tutorials that stepped back for one more urgent, each at its card: the last of them first. @see urgentOver
  const cardUp = useRef<Card | null>(null);
  const aside = useRef<{ tip: Tip; card: Card }[]>([]);

  // WHAT TO SAY: looked at a few times a second; a tip whose moment has held, whose target can be seen. With a card to
  // do up, only for what cannot wait for it.
  useEffect(() => {
    if (!enabled) { aside.current = []; return; }
    // A tip whose first card's target is seen — or is on a tab, which the card opens; never under a dialog of the page's, unless in it.
    const shows = (s: TipState) => {
      const over = modalOver();
      return (t: Tip) => {
        const first = stagesNow(t, s)[0];
        if (!first || !stageOpen(first, s)) return false;
        // Never before the map has really loaded: nothing pointed at, moved or stopped under its loading screen. @see waitsForMap
        if (waitsForMap(t, s) || (s.run && driving && !t.menu)) return false;
        const el = targetOf(first);
        if (over) return !!el && over.contains(el);
        return !first.target || !!el || !!first.tab || !!first.opens;
      };
    };
    // Its moment held a little, so a tip never comes for a passing frame.
    const held = (show: Tip | null) => {
      const now = performance.now();
      for (const id of [...since.current.keys()]) if (id !== show?.id) since.current.delete(id);
      if (!show) return false;
      if (!since.current.has(show.id)) since.current.set(show.id, now);
      return now >= quietUntil.current && now - since.current.get(show.id)! >= HOLD_MS;
    };
    const look = () => {
      // Never over a cinematic: it is being watched. Nor under the main menu, a press, or a popover being read. @see AscensionCinematic
      if (filming() || usePauseStore.getState().holds.includes("home") || pressed.current || inPopover()) { since.current.clear(); return; }
      // Nor with nobody there to read it: it comes when they are back. @see nobodyReads
      if (nobodyReads()) { since.current.clear(); return; }
      if (tip && !cardUp.current?.until) return;
      const s = tutorialSnapshot();
      // (One under way in this company goes on past its moment like one broken off: between its stages, or the page loaded again.)
      const broken = { skipped: new Set(skipped), left: new Set([...left, ...Object.keys(useTutorialStore.getState().at)]) };
      if (!s.run) aside.current = [];
      if (tip) {
        // ITS COMPANY SOLD under it: what it asks for is gone. It goes on in the next one. @see nextTip
        if (tip.run && !s.run) { useTutorialStore.getState().leave(tip.tip.id); setTip(null); return; }
        // ITS MOMENT GONE, a flood that has passed: put away unseen, for the next. @see Tip.gone
        if (isGone(tip.tip, cardUp.current!, s)) { quietUntil.current = performance.now() + BETWEEN_MS; othersFrom.current = performance.now() + LESSON_MS; setTip(null); return; }
        // THE AI AT THE CONTROLS, or what it asks for not to be had for now: it stands by, and goes on after. @see standsBy
        if ((tip.run && driving && !tip.tip.menu) || standsBy(cardUp.current!, s)) { going.current = tip.tip.id; quietUntil.current = performance.now() + BETWEEN_MS; othersFrom.current = performance.now() + LESSON_MS; setTip(null); return; }
        const first = urgentOver(tip.tip, s, new Set(seen), shows(s), broken);
        if (!held(first)) return;
        // STEPPED BACK, at the card it was on — and remembered as broken off, for a page closed meanwhile.
        aside.current.push({ tip: tip.tip, card: cardUp.current! });
        useTutorialStore.getState().leave(tip.tip.id);
        setTip({ tip: first!, cards: stagesNow(first!, s), run: s.run });
        return;
      }
      // TAKEN UP AGAIN, unless something else urgent has come: then that, over it as before.
      aside.current = aside.current.filter((x) => !isGone(x.tip, x.card, s) && !standsBy(x.card, s));
      const back = aside.current[aside.current.length - 1];
      if (back && !waitsForMap(back.tip, s) && !driving && !modalOver()) {
        const first = urgentOver(back.tip, s, new Set(seen), shows(s), broken);
        if (!held(first ?? back.tip)) return;
        if (first) { setTip({ tip: first, cards: stagesNow(first, s), run: s.run }); return; }
        aside.current.pop();
        const cards = takenUp(back.tip, back.card, s);
        if (cards.length) setTip({ tip: back.tip, cards, run: s.run }); else see([back.tip.id]);
        return;
      }
      const can = shows(s), next = nextTip(s, new Set(seen), can, broken);
      if (next.settled.length) see(next.settled);
      const turn = nextTip(s, new Set(seen), (t) => t.id === going.current && can(t), broken).show ?? next.show;
      // (One that cannot wait goes first, not over it a moment after.)
      const show = (turn && urgentOver(turn, s, new Set(seen), can, broken)) ?? turn;
      if (!held(show)) return;
      if (show!.id !== going.current && !show!.urgent && performance.now() < othersFrom.current) return;
      aside.current = aside.current.filter((x) => x.tip !== show);
      // (From the card it had got to, if the page was loaded again under it.)
      setTip({ tip: show!, cards: stagesNow(show!, s), run: s.run });
    };
    // (Less often over a card to do, which looks for itself whether it is done.)
    const id = setInterval(look, tip ? OVER_MS : LOOK_MS);
    return () => clearInterval(id);
  }, [enabled, tip, seen, skipped, left, see, driving]);

  // FINISHED, it is seen for good. One stage of it SKIPPED, or every tutorial turned OFF, it is not: it goes on after
  // that stage once what it asked is done, or when tutorials are on again. @see waitsOnSkipped
  const close = (how: Ending, card: Card) => {
    if (!tip) return;
    going.current = how === "done" ? tip.tip.id : null;
    othersFrom.current = performance.now() + LESSON_MS;
    if (how === "finished") see([tip.tip.id]);
    if (how === "skipped") useTutorialStore.getState().leave(tip.tip.id, skipKey(tip.tip, card));
    if (how === "off") { useTutorialStore.getState().leave(tip.tip.id); useTutorialStore.getState().setOff(true); }
    quietUntil.current = performance.now() + BETWEEN_MS;
    setTip(null);
  };

  if (!tip || !enabled) return null;
  return <TipCard key={tip.tip.id} cards={tip.cards} all={tip.tip.cards} run={tip.run} up={cardUp} onClose={close}
    onCard={(c) => useTutorialStore.getState().reached(tip.tip.id, c.title)} />;
}


const NO_STEPS: readonly Step[] = [];

/** How a tutorial left the page: read or done to its end, a stage of it done with more to come, its stage skipped, or tutorials turned off. */
type Ending = "finished" | "done" | "skipped" | "off";

/**
 * A TUTORIAL, RUNNING: its stages one after another, and the tab each is on put back after. One read leads on by a
 * press; one DONE closes it, for the next to come up as any lesson does — when it may. @see TutorialTip
 */
export function TipCard({ cards, all = cards, run, up, onClose, onCard }: { cards: readonly Card[]; all?: readonly Card[]; run: boolean; up: { current: Card | null }; onClose: (how: Ending, card: Card) => void; onCard?: (card: Card) => void }) {
  const [k, setK] = useState(0);
  const tip = cards[k];
  // (Said to whoever looks for something urgent over it: the card it would step back from.)
  useLayoutEffect(() => { up.current = tip; return () => { up.current = null; }; }, [tip, up]);
  const told = useRef(onCard);
  told.current = onCard;
  useEffect(() => told.current?.(tip), [tip]);
  const last = k === cards.length - 1;
  const doing = !!tip.until;
  const finish = useRef(onClose);
  finish.current = onClose;
  // THE GAME STANDS STILL while a stage is read, in a company; one to do, it runs.
  // (And only with somebody there to read it. @see pauseToRead)
  useEffect(() => (run && !doing ? pauseToRead("tutorial") : undefined), [run, doing]);
  // A STAGE TO DO: away, the moment it is done.
  useEffect(() => {
    if (!tip.until) return;
    const until = tip.until;
    const look = () => {
      if (until(tutorialSnapshot())) finish.current(last ? "finished" : "done", tip);
    };
    look();
    const id = setInterval(look, 300);
    return () => clearInterval(id);
  }, [tip, last]);
  // THE TAB IT WAS ON, put back once the lesson is over — unless the player has chosen one since. @see tabKeeper
  const [tabs] = useState(() => tabKeeper(() => useGlobalSettingsStore.getState().sidebarTab, (t) => useGlobalSettingsStore.getState().setSidebarTab(t)));
  const [views] = useState(() => tabKeeper(() => useAiTabStore.getState().view, (v) => useAiTabStore.getState().setView(v)));
  useLayoutEffect(() => {
    const pressed = (e: MouseEvent) => {
      const on = e.target as Element | null;
      if (on?.closest?.('[data-hint^="tab-"]')) tabs.chose();
      if (on?.closest?.('[data-hint="ai-tab"] [role="tab"]')) views.chose();
    };
    window.addEventListener("click", pressed, true);
    return () => { window.removeEventListener("click", pressed, true); tabs.giveBack(); views.giveBack(); };
  }, [tabs, views]);
  // EACH CARD'S TAB, opened for it, and on a phone the side of the screen it is on: its target is never out of sight. @see sideOf
  useLayoutEffect(() => {
    if (tip.tab) tabs.open(tip.tab);
    if (tip.view) views.open(tip.view);
    const side = run ? sideOf(tip) : null;
    if (side) window.dispatchEvent(new CustomEvent(side === "map" ? "startup:show-map" : "startup:show-company"));
  }, [tip, tabs, views, run]);
  const next = () => { if (!last) setK(k + 1); else onClose("finished", tip); };
  return <CardView key={k} tip={tip} doing={doing} step={all.length > 1 ? `${all.indexOf(tip) + 1}/${all.length}` : null} last={last}
    onNext={next} onSkip={() => onClose("skipped", tip)} onOff={() => onClose("off", tip)} />;
}

/** How long Landmarks, opened for a card, is left open after it: the next is often about it too, and it is not shut and opened between them. */
const FOLD_MS = 2500;
let openedForCard = false, fold: ReturnType<typeof setTimeout> | undefined;
/** Landmarks opened for a card; what is given back shuts it, if it was shut. */
function openLandmarks(): () => void {
  clearTimeout(fold);
  const { projectsOpen, setProjectsOpen } = useSessionStore.getState();
  if (!projectsOpen) { openedForCard = true; setProjectsOpen(true); }
  return () => {
    if (!openedForCard) return;
    clearTimeout(fold);
    fold = setTimeout(() => { openedForCard = false; useSessionStore.getState().setProjectsOpen(false); }, FOLD_MS);
  };
}

/**
 * ONE STAGE. To read: the page dimmed but for what it is about, and the words beside it. To do: nothing dimmed or
 * held — the thing glows, and the words sit beside it while the player does it.
 */
function CardView({ tip, doing, step, last, onNext, onSkip, onOff }: { tip: Card; doing: boolean; step: string | null; last: boolean; onNext: () => void; onSkip: () => void; onOff: () => void }) {
  // WHAT IT SHOWS: its own demo, if it has one; else the spotlight alone, no hand.
  // ITS PAGE IN THE WIKI: its own, or the page for what it points at.
  const wiki = useMemo(() => tip.wiki ?? targetsOf(tip).map(pageForHandle).find(Boolean), [tip]);
  const steps = tip.demo ?? NO_STEPS;
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const hole = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const done = useRef(onNext);
  done.current = onNext;

  // WHAT IT OPENS, open before the card is placed, so it sits in one place; shut again after if it was shut.
  useLayoutEffect(() => {
    if (tip.opens !== "landmarks") return;
    return openLandmarks();
  }, [tip]);

  // Followed as it moves: the hole over the target, the card beside it where there is room.
  useEffect(() => {
    let raf = 0;
    let shown: Element | null = null;
    let was: Placed | null = null, lostAt = 0, movedAt = 0;
    const from = performance.now();
    const place = () => {
      raf = requestAnimationFrame(place);
      // Down a list out of sight, or past the end of a phone's dock: scrolled to, once — the most particular of its targets there is.
      const want = targetsOf(tip).flatMap((hint) => [...document.querySelectorAll(selectorOf(hint))]).find((x) => x.getBoundingClientRect().width > 0 && getComputedStyle(x).visibility !== "hidden");
      if (want && want !== shown) {
        shown = want;
        if (!visible(want) || cutOff(want)) want.scrollIntoView({ block: visible(want) ? "nearest" : "center", inline: "center" });
      }
      const el = targetOf(tip), h = hole.current, c = card.current;
      if (!c) return;
      // ITS TARGET JUST GONE — a landmark's row, as it opens — the card stays where it was: it is on its way out.
      if (el) lostAt = 0; else if (doing && was?.target) { lostAt ||= performance.now(); if (performance.now() - lostAt < LOST_MS) return; }
      // NOT THERE YET — a row fading in, a tab only just opened — it is waited for: the card comes up beside it, not in a corner first.
      if (!el && !was && targetsOf(tip).length && performance.now() - from < LOST_MS) return;
      // TO DO, with a film or a dialog over what it is about: out of sight till that is gone.
      if (doing && page.current) page.current.style.visibility = covered(tip) ? "hidden" : "";
      const lit = el?.getBoundingClientRect() ?? null;
      if (h && !lit) h.style.display = "none";
      if (h && lit) Object.assign(h.style, { display: "block", left: `${lit.left - PAD}px`, top: `${lit.top - PAD}px`, width: `${lit.width + PAD * 2}px`, height: `${lit.height + PAD * 2}px` });
      const size = { w: c.offsetWidth, h: c.offsetHeight }, view = { w: innerWidth, h: innerHeight };
      const dock = doing ? dockNow() : null;
      const panel = (doing && panelOf(el)?.getBoundingClientRect()) || null;
      const at = placeCard({
        card: size, view, doing, was, target: lit,
        panel, dock, avoid: doing ? commsNow() : [],
      });
      // (What the dock has opened over its bar, or a panel grown under it, is cleared at once: the card would be on it.)
      if (doing && was && was.at !== at && !grownInto(was, panel) && Math.abs((was.dock?.top ?? 0) - (dock?.top ?? 0)) <= 2) {
        movedAt ||= performance.now();
        if (performance.now() - movedAt < FOLLOW_MS) return;
      }
      movedAt = 0;
      if (!was || was.at !== at) was = { at, card: size, view, target: lit, dock, panel };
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
      // (Put back if it was wiped: a tool taken in hand is drawn again, in classes of its own.)
      if (el === lit) { el?.classList.add("hint-glow"); return; }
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
      // Enter on another of the card's buttons — the wiki, tutorials off — is that button's: it goes no further than it.
      const on = document.activeElement;
      if (e.key === "Enter" && on !== ok.current && on?.tagName === "BUTTON" && card.current?.contains(on)) { e.stopPropagation(); return; }
      // Enter and Esc alike on to the next card: neither ends the lesson.
      if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done.current(); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [doing]);

  const body = (
      <div ref={card} className="pointer-events-auto absolute w-[min(22rem,calc(100vw-1.5rem))]" style={{ left: -9999, top: -9999, ...toneVar("good") }}>
        <Frame kind="octagon" tone="good" className="text-fg">
          <div className="relative flex flex-col gap-2 p-4">
            <h2 className="font-display text-base uppercase tracking-[0.12em] text-tone"><KindWords text={tip.title} /></h2>
            {tip.lines.map((l) => <p key={l} className="text-sm leading-snug"><KindWords text={l} still /></p>)}
            <DemoKeys steps={steps} held={held} />
            <div className="mt-1 flex items-center justify-between gap-2">
              <Button size="sm" variant="quiet" confirm="All tutorials off?" title="Settings turns them on again" onClick={onOff}>Tutorials off</Button>
              <span className="flex-1" />
              {step && <span className="text-xs tabular-nums text-fg-muted">{step}</span>}
              {/* MORE ON IT, in the wiki: the tip stays up behind. @see WikiOverlay */}
              {wiki && <Button size="sm" variant="quiet" onClick={() => openWiki(wiki)}><IconBook2 size="0.875rem" aria-hidden /> Wiki</Button>}
              {doing
                ? <Button size="sm" variant="quiet" onClick={onSkip}>{tip.wait ? "Got it" : "Skip"}</Button>
                : <Button ref={ok} size="sm" variant="primary" onClick={onNext}>{last ? "Got it" : "Next"} <Kbd>↵</Kbd></Button>}
            </div>
          </div>
        </Frame>
      </div>
  );
  if (doing) return createPortal(
    // TO DO: the page left to play; the card alone takes the pointer.
    <div ref={page} data-tutorial role="status" aria-label={tip.title} className="dark pointer-events-none fixed inset-0 z-[90] text-fg">{body}</div>,
    document.body,
  );
  return createPortal(
    <div data-tutorial role="dialog" aria-modal="true" aria-label={tip.title} className="dark fixed inset-0 z-[90] text-fg"
      onPointerDown={(e) => { if (!card.current?.contains(e.target as Node)) e.preventDefault(); }}
      // A TAB, LIT, takes the press through the dim: it is the one thing to press, and it opens. (Anything else lit is only shown.)
      onClick={(e) => {
        const lit = targetOf(tip);
        if (!lit?.getAttribute("data-hint")?.startsWith("tab-") || card.current?.contains(e.target as Node)) return;
        const r = lit.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
        (lit as HTMLElement).click();
        onNext();
      }}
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
