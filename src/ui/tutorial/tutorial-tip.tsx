/**
 * THE TUTORIAL: the first time a player meets a system, the game stops and a
 * tip says what it is — the thing itself lit, everything else dimmed — till
 * they have read it. One at a time, each once for good. A tip that asks for
 * something leaves what it points at glowing till it is done.
 * @see game/tutorial (what is said, and when), tutorialSnapshot (what it sees)
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { onFixture } from "../../fixture-sandbox";
import { pointAt } from "../../game/tutorial/demo";
import { nextTip, targetsOf, TIPS, type Tip } from "../../game/tutorial/tips";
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

/** How long the page is up before the first tip; how long a tip's moment must hold before it shows; the breath between tips. */
const SETTLE_MS = 2500;
const HOLD_MS = 800;
const BETWEEN_MS = 1200;
const LOOK_MS = 400;

/** On a fixture, tips only when asked for: `?tutorial`. */
const ASKED = typeof location !== "undefined" && new URLSearchParams(location.search).has("tutorial");

/** Where one handle is on the page, if it can be seen. */
function handleOf(hint: string): Element | null {
  for (const el of document.querySelectorAll(`[data-hint="${hint}"], [data-tool="${hint.replace(/^tool-/, "")}"]`)) {
    if (hint.startsWith("tool-") !== el.hasAttribute("data-tool")) continue;
    if (visible(el)) return el;
  }
  return null;
}

/** Where its target is on the page, if anywhere: its most particular handle that can be seen — the landmark's own row, else the log's header. */
function targetOf(tip: Tip): Element | null {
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
  const [tip, setTip] = useState<{ tip: Tip; run: boolean } | null>(null);
  const [follow, setFollow] = useState<readonly string[]>([]);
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
      const can = (t: Tip) => {
        if ((t.map && !s.map) || (s.run && driving && !t.menu)) return false;
        const el = targetOf(t);
        if (t.target) return !!el && (!over || over.contains(el));
        return !over || (!!t.menu && !s.run);
      };
      const { show, settled } = nextTip(s, new Set(seen), can);
      if (settled.length) see(settled);
      const now = performance.now();
      // Its moment held a little, so a tip never comes for a passing frame.
      for (const id of [...since.current.keys()]) if (id !== show?.id) since.current.delete(id);
      if (!show) return;
      if (!since.current.has(show.id)) since.current.set(show.id, now);
      if (now < quietUntil.current || now - since.current.get(show.id)! < HOLD_MS) return;
      setTip({ tip: show, run: s.run });
    };
    const id = setInterval(look, LOOK_MS);
    return () => clearInterval(id);
  }, [enabled, tip, seen, see, driving]);

  // THE GAME STANDS STILL while it is read: in a company; between companies there is nothing running.
  useEffect(() => {
    if (!tip?.run) return;
    usePauseStore.getState().hold("tutorial");
    return () => usePauseStore.getState().release("tutorial");
  }, [tip]);

  // WHAT A TIP ASKED FOR, glowing till it is done. @see Tip.done
  useEffect(() => {
    if (!follow.length || !enabled) return;
    let lit: Element[] = [];
    const look = () => {
      // Never over a cinematic: it is being watched. @see AscensionCinematic
      if (document.querySelector('[data-film="screen"]')) { since.current.clear(); return; }
      const s = tutorialSnapshot();
      const open = follow.filter((id) => { const t = TIPS.find((x) => x.id === id); return t?.done && !t.done(s); });
      if (open.length !== follow.length) setFollow(open);
      const now = open.map((id) => TIPS.find((x) => x.id === id)!).map(targetOf).filter((el): el is Element => !!el);
      for (const el of lit) if (!now.includes(el)) el.classList.remove("hint-glow");
      for (const el of now) el.classList.add("hint-glow");
      lit = now;
    };
    look();
    const id = setInterval(look, 500);
    return () => { clearInterval(id); for (const el of lit) el.classList.remove("hint-glow"); };
  }, [follow, enabled]);

  const close = (skipAll: boolean) => {
    if (!tip) return;
    see([tip.tip.id]);
    if (skipAll) useTutorialStore.getState().setOff(true);
    else if (tip.tip.done && tip.tip.target) setFollow((f) => [...f, tip.tip.id]);
    quietUntil.current = performance.now() + BETWEEN_MS;
    setTip(null);
  };

  if (!tip || !enabled) return null;
  return <TipCard key={tip.tip.id} tip={tip.tip} onClose={close} />;
}

/** THE TIP ITSELF: the page dimmed but for what it is about, and the words beside it. */
function TipCard({ tip, onClose }: { tip: Tip; onClose: (skipAll: boolean) => void }) {
  // WHAT IT SHOWS: its own demo, or, pointing at something, the hand resting on it.
  // ITS PAGE IN THE WIKI: its own, or the page for what it points at.
  const wiki = useMemo(() => tip.wiki ?? [...targetsOf(tip), tip.id].map(pageForHandle).find(Boolean), [tip]);
  const steps = useMemo(() => {
    if (tip.demo) return tip.demo;
    const at = targetsOf(tip).find(handleOf) ?? targetsOf(tip)[0];
    return at ? pointAt(at) : [];
  }, [tip]);
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const hole = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const done = useRef(onClose);
  done.current = onClose;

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
    const place = () => {
      raf = requestAnimationFrame(place);
      const el = targetOf(tip), h = hole.current, c = card.current;
      if (!h || !c) return;
      const cw = c.offsetWidth, ch = c.offsetHeight, W = innerWidth, H = innerHeight;
      if (!el) {
        h.style.display = "none";
        c.style.left = `${(W - cw) / 2}px`;
        c.style.top = `${(H - ch) / 2}px`;
        return;
      }
      const lit = el.getBoundingClientRect();
      Object.assign(h.style, { display: "block", left: `${lit.left - PAD}px`, top: `${lit.top - PAD}px`, width: `${lit.width + PAD * 2}px`, height: `${lit.height + PAD * 2}px` });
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
  }, [tip]);

  // Read, and on: Enter, Space or Esc.
  useEffect(() => {
    // Focused for the keyboard, without the focus ring: Enter is caught on the window as it is.
    ok.current?.focus({ focusVisible: false } as FocusOptions);
    const key = (e: KeyboardEvent) => {
      // Not while the wiki is open over it: its keys are its own.
      if (document.querySelector("[data-wiki-screen]")) return;
      if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); done.current(false); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  return createPortal(
    <div data-tutorial role="dialog" aria-modal="true" aria-label={tip.title} className="dark fixed inset-0 z-[90] text-fg"
      onPointerDown={(e) => { if (!card.current?.contains(e.target as Node)) e.preventDefault(); }}
      onContextMenu={(e) => e.preventDefault()}>
      {/* THE DIM, everywhere but the hole: one shadow round the target, or the whole page without one. */}
      <div aria-hidden className="absolute inset-0" style={{ background: tip.target ? "transparent" : "rgb(5 1 12 / 0.7)" }} />
      <div ref={hole} aria-hidden className="tutorial-hole pointer-events-none absolute rounded-sm" style={{ display: "none", boxShadow: "0 0 0 200vmax rgb(5 1 12 / 0.7)" }} />
      <div ref={card} className="absolute w-[min(22rem,calc(100vw-1.5rem))]" style={{ left: -9999, top: -9999, ...toneVar("good") }}>
        <Frame kind="octagon" tone="good" className="text-fg">
          <div className="relative flex flex-col gap-2 p-4">
            <h2 className="font-display text-base uppercase tracking-[0.12em] text-tone"><KindWords text={tip.title} /></h2>
            {tip.lines.map((l) => <p key={l} className="text-sm leading-snug"><KindWords text={l} /></p>)}
            <DemoKeys steps={steps} held={held} />
            <div className="mt-1 flex items-center justify-between gap-2">
              <Button size="sm" variant="quiet" onClick={() => onClose(true)}>Skip tutorial</Button>
              <span className="flex-1" />
              {/* MORE ON IT, in the wiki: the tip stays up behind. @see WikiOverlay */}
              {wiki && <Button size="sm" variant="quiet" onClick={() => openWiki(wiki)}><IconBook2 size={14} aria-hidden /> Wiki</Button>}
              <Button ref={ok} size="sm" variant="primary" onClick={() => onClose(false)}>Got it <Kbd>↵</Kbd></Button>
            </div>
          </div>
        </Frame>
      </div>
      {steps.length > 0 && <DemoHand steps={steps} onKeys={setHeld} />}
    </div>,
    document.body,
  );
}
