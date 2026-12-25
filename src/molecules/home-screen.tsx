/**
 * HOME: what a fresh open lands on, over founding's own grid and motes — the name, a line in the game's voice, and
 * three ways on: the game there is, a new one, the creative map. Shown before the game is mounted: nothing runs
 * behind it, and the time away is credited when the game is entered, not here.
 *
 * LEFT OPEN, THE AI GETS AT IT, now and then: its own line where the tagline was, a choice renamed, a fourth that
 * is not there. Calm, never. @see home-route, home-haunt, FoundingShell
 */
import { SealColumn } from "./seal-column";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { IconMoon, IconSettings, IconSun, IconTrophy } from "@tabler/icons-react";

import {
  BREACH_SECONDS, EGG_LINES, HAUNT_SECONDS, NAME_SECONDS, POKES_FORGOTTEN, SMALL_PRINT, breachDelay, nameDelay, pickBreach, pickNameBreach, IDLE_AFTER, KONAMI_DONE, LEAK_CHOICES, LEAK_LOG, LEAK_LOG_EATEN, LEAK_TAGLINES, KONAMI_GLYPHS, POKES, REVERT, revertSays, TAKEN_AFTER, lineSeconds, DENIED_LINE, HOLD_SECONDS, LAST_PRESS_ASKS, LAST_WORD, lastPress, type LastPress, aiParts, aiWarning, hauntDelay, konamiStep, menuKey, pickHaunt, pickTagline, type ChoiceId, type Haunt,
} from "../home/home-haunt";
import { STAGES, TEAR_NAMES, againSay, tearForce, tearKind, tearLook } from "../home/breach-art";
import { restInGame, breachCount, nextBreach, noteAgain, rebuildWall, upcomingBreach, revertSpent, revertWall, useHorrorOff, wallGone, wallRecord } from "../home/breaches";
import { claimWallAchievements } from "../home/wall-achievements";
import { ACHIEVEMENT_CATALOG, type AchievementDef } from "../game/achievements.catalog";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { AchievementGrid } from "./achievement-grid";
import { goCreative, oldSave, type SavedGame } from "../home/home-route";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";
import { SoundControls } from "./sound-controls";
import { breachSfx, setLevel, setMix, unlock } from "../audio/sound";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { BreachBuild, WallAfter, WallBreach, WallStill } from "./home-breach";
import { HomeLeak } from "./home-leak";
import { useThemeStore } from "../state/theme.store";
import { CURRENT_VERSION } from "../state/version.store";
import { Backdrop, CONFIRM_GAP_MS, FOCUS, Frame, Glitch, Kbd, Label, POPOVER_BARE, POPOVER_BODY, Segmented, Text, useGlitch } from "../ui/console";
import { HorrorField } from "./horror-field";
import { MotionField } from "./motion-field";
import { ScaleField } from "./scale-field";
import { useConsoleMotion } from "../ui/motion";
import { formatCurrency } from "../utils/money-utils";
import { uiScale, useUiScale } from "../ui/scale";

/** `?haunt`, in development: the hauntings seconds apart, to look at them. */
const HURRIED = import.meta.env.DEV && typeof location !== "undefined" && new URLSearchParams(location.search).has("haunt");

/** What the save is, in a line: who runs it, what is in the bank, how far the story has gone. */
function saveLine(save: SavedGame): string {
  const parts = [save.founder ?? "Between companies"];
  if (save.founder != null) parts.push(formatCurrency(save.money));
  if (save.exits > 0) parts.push(`${save.exits} exit${save.exits === 1 ? "" : "s"}`);
  if (save.generation > 1) parts.push(`Gen ${save.generation}`);
  return parts.join(" · ");
}

/**
 * THE AI AT THE HOME SCREEN: one haunting at a time, long quiets between, each gone after its seconds; and `say`,
 * for a line an egg earns. `kick` tears the screen as each arrives. @see pickHaunt
 */
function useHaunting(ctx: { met: boolean; canContinue: boolean; leak: number }, kick: () => void) {
  // (Once what it held is out, the AI is not heard at the menu: what is, is not the AI. @see itsShare)
  const calm = useConsoleMotion().calm;
  const [haunt, setHaunt] = useState<Haunt | null>(null);
  const timer = useRef(0);
  const { met, canContinue, leak } = ctx;
  const show = useCallback((h: Haunt, then: () => void) => {
    window.clearTimeout(timer.current);
    setHaunt(h);
    kick();
    timer.current = window.setTimeout(() => { setHaunt(null); then(); }, (h.kind === "line" || h.kind === "its" ? lineSeconds(h.kind === "its" ? `...|${h.text}` : h.text) : HAUNT_SECONDS[h.kind]) * 1000);
  }, [kick]);
  const wait = useCallback((first: boolean) => {
    if (calm) return;
    const s = HURRIED ? (first ? 2 : 3) : hauntDelay(first);
    timer.current = window.setTimeout(() => show(pickHaunt({ met, canContinue, leak }), () => wait(false)), s * 1000);
  }, [calm, met, canContinue, leak, show]);
  useEffect(() => { wait(true); return () => window.clearTimeout(timer.current); }, [wait]);
  /** An egg's line, now, whatever was up; the quiet starts again after it. */
  const say = useCallback((text: string) => show({ kind: "line", text }, () => wait(false)), [show, wait]);
  return { haunt, say };
}

/**
 * THE AI'S LINE AT THE MENU: who is speaking, named, in its colour. (How much of it is not the AI at all is at the
 * head of the screen. @see PortalStatus) A line that is to be taken is said, left a moment to be read, and then typed again in red as
 * what it meant; and the name on it is changed. @see aiParts
 */
function AiLine({ line }: { line: string }) {
  const { ai, its } = aiParts(line);
  const [taken, setTaken] = useState(false);
  useEffect(() => {
    if (its == null) return;
    const id = window.setTimeout(() => setTaken(true), TAKEN_AFTER * 1000);
    return () => window.clearTimeout(id);
  }, [its]);
  return (
    <>
      <span data-home-ai className={twMerge("mt-0.5 shrink-0 border px-1.5 py-0.5 font-display text-[0.625rem] uppercase tracking-[0.24em]", taken ? "border-bad bg-bad text-black" : "border-ai-line bg-ai-soft text-ai")}>{taken ? "It" : "The AI"}</span>
      <Text key={taken ? "its" : "ai"} as="p" mode="sequence" text={taken && its ? its : ai} className={twMerge("text-base font-display tracking-wide", taken ? "text-bad [text-shadow:0_0_10px_var(--ui-bad)]" : "text-ai")} />
    </>
  );
}

/**
 * THE EGGS: the old code typed, the screen left alone — each says its line — and the logo poked, which brings the
 * wall down. @see EGG_LINES, WallBreach
 */
function useEggs(say: (text: string) => void, breach: () => void, rebuilt: () => void) {
  // How far through the old code the keys are, for whoever shows it. @see PortalStatus
  const [typed, setTyped] = useState(0);
  // (How a line is said changes with the wall and the motion; the keys' place in the code and the one timer do not
  // start again for it: they are set when the menu comes up, and say it however it is then said.)
  const now = useRef({ say, rebuilt });
  useEffect(() => { now.current = { say, rebuilt }; });
  useEffect(() => {
    let at = 0;
    const key = (e: KeyboardEvent) => {
      at = konamiStep(at, e.key);
      // (The old code is also how the wall is put back: the count forgotten, and the AI there again to say so.)
      if (at === KONAMI_DONE) { at = 0; now.current.say(rebuildWall() ? EGG_LINES.rebuilt : EGG_LINES.konami); now.current.rebuilt(); }
      setTyped(at);
    };
    // Once: the timer is not set again.
    const idle = window.setTimeout(() => now.current.say(EGG_LINES.idle), IDLE_AFTER * 1000);
    // (In the capture phase, as the choices' keys are: heard whatever has the focus.)
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); window.clearTimeout(idle); };
  }, []);
  // HOW OFTEN THE LOGO HAS BEEN POKED, of late: each press counts, the count forgotten when it is left alone, and
  // the last press spends it. What the logo does about it is its own business. @see POKES
  const [pokes, setPokes] = useState(0);
  const forget = useRef(0);
  useEffect(() => () => window.clearTimeout(forget.current), []);
  const calm = useConsoleMotion().calm;
  // WHAT THE LAST PRESS HAS TO BE, this time; and whether the four before it are in. @see lastPress
  const need: LastPress = calm || wallGone() || restInGame() ? "click" : lastPress(upcomingBreach()), armed = pokes >= POKES - 1 && need !== "click";
  // (How far the key has been held, or the word spelt: 0 to 1.)
  const [fill, setFill] = useState(0);
  const remember = (s: number) => { window.clearTimeout(forget.current); forget.current = window.setTimeout(() => { setPokes(0); setFill(0); }, s * 1000); };
  const poke = () => {
    // (A fifth click always brings it down: the key, the hold and the word are other ways to say yes, not the only one.)
    if (pokes + 1 >= POKES) { window.clearTimeout(forget.current); setPokes(0); breach(); return; }
    setPokes(pokes + 1);
    remember(pokes + 2 >= POKES && need !== "click" ? POKES_FORGOTTEN * 3 : POKES_FORGOTTEN);
  };
  const fire = useRef(() => {});
  useEffect(() => { fire.current = () => { window.clearTimeout(forget.current); setPokes(0); setFill(0); breach(); }; });
  useEffect(() => {
    if (!armed) return;
    let held = 0, since = 0, spelt = 0;
    const stop = () => { window.clearInterval(held); held = 0; setFill(0); };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toUpperCase();
      // (A no, any of these times: forgotten, and the AI says so.)
      if (k === "N") { stop(); window.clearTimeout(forget.current); setPokes(0); say(DENIED_LINE); return; }
      if (need === "key" && k === "Y") fire.current();
      else if (need === "hold" && k === "Y" && !e.repeat && !held) {
        since = performance.now();
        held = window.setInterval(() => { const f = (performance.now() - since) / (HOLD_SECONDS * 1000); if (f >= 1) { stop(); fire.current(); } else setFill(f); }, 50);
      } else if (need === "word" && k.length === 1) {
        spelt = k === LAST_WORD[spelt] ? spelt + 1 : k === LAST_WORD[0] ? 1 : 0;
        if (spelt >= LAST_WORD.length) fire.current(); else setFill(spelt / LAST_WORD.length);
      }
    };
    const up = (e: KeyboardEvent) => { if (need === "hold" && e.key.toUpperCase() === "Y") stop(); };
    // (In the capture phase, as the old code's keys are: heard whatever has the focus.)
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up); window.clearInterval(held); };
  }, [armed, need, say]);
  return { pokes, poke, typed, ask: armed ? { asks: LAST_PRESS_ASKS[need], fill } : null };
}

/**
 * BREACHED, NOW AND THEN: what a thing reads while the wall has it, null while it is itself. Each thing on its own
 * clock, so none waits its turn behind the AI or another. Calm, never. (`hurried`: its seconds apart under `?haunt`.)
 */
function useBreached(delay: (first: boolean) => number, seconds: number, pick: () => string, hurried: number): string | null {
  const calm = useConsoleMotion().calm;
  const [breach, setBreach] = useState<string | null>(null);
  useEffect(() => {
    if (calm) return;
    let timer = 0;
    const wait = (first: boolean) => {
      timer = window.setTimeout(() => {
        setBreach(pick());
        timer = window.setTimeout(() => { setBreach(null); wait(false); }, seconds * 1000);
      }, (HURRIED ? (first ? hurried : hurried * 1.5) : delay(first)) * 1000);
    };
    wait(true);
    return () => window.clearTimeout(timer);
  }, [calm, delay, seconds, pick, hurried]);
  return breach;
}

/**
 * THE SMALL PRINT, BREACHED now and then: for a few seconds it reads something else, in red, torn as hard as the
 * kit's glitch tears, then is itself again. @see BREACHES, useBreached
 */
function SmallPrint() {
  const breach = useBreached(breachDelay, BREACH_SECONDS, pickBreach, 4);
  return (
    <Glitch active={breach != null} arrive strength={1.4} every={0.25} burst={0.45} className="max-sm:hidden">
      <span data-home-print={breach ? "breach" : "still"}
        className={twMerge(breach && "bg-bad/15 px-1.5 py-0.5 text-bad [text-shadow:0_0_8px_var(--ui-bad),-2px_0_var(--ui-bad)]")}>
        {breach ?? SMALL_PRINT}
      </span>
    </Glitch>
  );
}

/**
 * THE REVERT: there once nothing holds, under the choices, and plain about what it is. Held — the pointer down on
 * it, or Space or Enter while it has the focus — for all of its seconds, with a bar of how far, and what is behind
 * the wall talking the whole time; let go, and it is all to do again. At the end of it every seal is back. Once: after
 * that it is still there, and refuses. @see REVERT, revertWall
 */
function Revert({ onDone }: { onDone: () => void }) {
  const [held, setHeld] = useState(0), [down, setDown] = useState(false), [spent, setSpent] = useState(revertSpent);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    if (!down || spent) { setHeld(0); return; }
    const from = performance.now();
    const id = window.setInterval(() => {
      const k = (performance.now() - from) / (REVERT.seconds * 1000);
      if (k < 1) { setHeld(k); return; }
      window.clearInterval(id); setDown(false);
      if (revertWall()) done.current(); else setSpent(true);
    }, 100);
    return () => window.clearInterval(id);
  }, [down, spent]);
  // (Its keys are heard at the window, in the capture phase, as the old code's are. Only while it has the focus.)
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const key = (to: boolean) => (e: KeyboardEvent) => {
      if (document.activeElement !== button.current || (e.key !== " " && e.key !== "Enter")) return;
      e.preventDefault();
      if (!e.repeat) setDown(to);
    };
    const press = key(true), release = key(false);
    window.addEventListener("keydown", press, true);
    window.addEventListener("keyup", release, true);
    return () => { window.removeEventListener("keydown", press, true); window.removeEventListener("keyup", release, true); };
  }, []);
  const left = Math.ceil(REVERT.seconds * (1 - held));
  return (
    <button ref={button} type="button" data-home-revert={spent ? "spent" : down ? "held" : "ready"} disabled={spent}
      className={twMerge("relative mt-4 w-[62%] max-sm:w-full overflow-hidden border px-4 py-2.5 text-left font-display text-[0.6875rem] uppercase tracking-[0.2em]", FOCUS, spent ? "cursor-not-allowed border-line-quiet text-fg-faint" : "border-bad text-bad")}
      onPointerDown={() => setDown(true)} onPointerUp={() => setDown(false)} onPointerLeave={() => setDown(false)} onBlur={() => setDown(false)}>
      <i aria-hidden className="absolute inset-y-0 left-0 block bg-bad opacity-25" style={{ width: `${held * 100}%` }} />
      <span className="relative flex items-baseline justify-between gap-4">
        <span>{REVERT.name}</span>
        <span className="tabular-nums">{spent ? "refused" : down ? `hold // ${left}s` : `hold for ${REVERT.seconds}s`}</span>
      </span>
      <span className="relative mt-1 block normal-case tracking-normal text-[0.8125rem]">{spent ? REVERT.spent : down ? revertSays(held) : REVERT.note}</span>
    </button>
  );
}

/**
 * THE PORTAL'S STATE, at the head of the screen: one line, and no count in it — the seals down the left are the count.
 * Untouched, it says what it always said: unsecured, and nobody minds. Once the wall has been down it says how it
 * stands, in a word, in the caution's colour the tearing has by then; in red, pulsing, when nothing holds.
 *
 * AND THE WAY BACK, beside it, only once a key of the old code has been typed: ten places, each lit with its key as
 * it is typed, and emptied by a wrong one. It does not say what the keys are, nor, until then, that there are any.
 * @see tearLook, konamiStep, rebuildWall, SealColumn
 */
function PortalStatus({ broken, typed }: { /** Times the wall has come down. */ broken: number; /** Keys of the old code typed so far. */ typed: number }) {
  const faint = "font-display text-[0.625rem] uppercase tracking-[0.24em] text-fg-faint";
  if (broken <= 0) return <span data-home-portal="unsecured" className={faint}>Board portal · unsecured</span>;
  const down = Math.min(STAGES, broken), ink = tearLook(down).ink, gone = down >= STAGES;
  return (
    <span data-home-portal={down} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 font-display text-[0.625rem] uppercase tracking-[0.24em]">
      <span className="flex h-7 items-center gap-2.5 border px-2" style={{ color: ink, borderColor: `color-mix(in srgb, ${ink} 45%, transparent)`, background: `color-mix(in srgb, ${ink} 8%, transparent)` }}
        title={gone ? "Nothing holds." : `${STAGES - down} of ${STAGES} seals hold.`}>
        <span className="text-fg-muted">Board portal</span>
        <span aria-hidden className="opacity-50">//</span>
        <span className={twMerge(gone && "animate-pulse")}>{gone ? "Breached" : down >= 7 ? "Failing" : "Compromised"}</span>
      </span>
      {typed > 0 && (
      <span data-home-reseal={typed} className="flex items-center gap-2 text-ai"
        title="A sequence of ten keys puts the wall back.">
        <span>Reseal</span>
        <span aria-hidden className="flex gap-[0.1875rem]">
          {KONAMI_GLYPHS.map((glyph, i) => (
            <i key={i} className={twMerge("grid h-4 w-4 place-items-center border text-[0.625rem] not-italic leading-none tracking-normal",
              i < typed ? "border-ai-line bg-ai-soft text-ai" : i === typed && typed > 0 ? "animate-pulse border-ai-line" : "border-current opacity-40")}>
              {i < typed ? glyph : ""}
            </i>
          ))}
        </span>
        <span className="tabular-nums">{typed}/{KONAMI_GLYPHS.length}</span>
      </span>
      )}
    </span>
  );
}

/**
 * THE ACHIEVEMENTS, behind a trophy at the head of the screen: all of them, earned or not, as the game's own tab
 * has them — and how many are had. One just earned is lit in the list while its toast is up.
 * @see AchievementGrid, AchievementToasts, claimWallAchievements
 */
function HomeAchievements({ won, most, onReplay }: {
  /** Those only just earned. */ won: readonly AchievementDef[];
  /** The most the wall has ever been down on this machine: those times can be watched again, and no others. */ most: number;
  onReplay: (stage: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const ids = useVapeAchievementsStore((s) => s.unlockedAchievementIds);
  const unlocked = new Set(ids), fresh = new Set(won.map((a) => a.id));
  const had = ACHIEVEMENT_CATALOG.filter((a) => unlocked.has(a.id)).length;
  return (
    <>
      <Popover placement="bottom-start" open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Achievements: ${had} of ${ACHIEVEMENT_CATALOG.length}`} data-home-achievements={had}
            className={twMerge("flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 border border-line-quiet px-2 text-fg-muted hover:bg-surface-2 hover:text-fg", won.length > 0 && "border-good-line text-good", FOCUS)}>
            <IconTrophy className="h-4 w-4" stroke={1.6} />
            <span className="font-display text-[0.625rem] tabular-nums tracking-widest">{had}/{ACHIEVEMENT_CATALOG.length}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent style={{ zIndex: 600 }} className={twMerge(POPOVER_BARE, "w-[30rem] max-w-[92vw] border border-line-strong border-t-2 border-t-console bg-surface-3 text-fg")}>
          <header className="flex items-center gap-2 border-b border-line-quiet px-4 py-2">
            <IconTrophy className="h-3.5 w-3.5 text-console" stroke={1.6} />
            <h2 className="font-display text-[0.6875rem] uppercase tracking-widest">Achievements</h2>
            <span className="ml-auto text-[0.6875rem] tabular-nums text-fg-muted">{had} / {ACHIEVEMENT_CATALOG.length}</span>
          </header>
          <div className="max-h-[60vh] overflow-y-auto overscroll-contain p-3" style={{ scrollbarWidth: "thin" }}>
            <AchievementGrid list={ACHIEVEMENT_CATALOG} unlocked={unlocked} above={700} fresh={fresh} />
            {/* WATCHED AGAIN: each time the wall has come down here, by what it was. Nothing is counted for it, and
                the wall is as it was after. Those not yet seen are not named. */}
            {most > 0 && (
              <section data-home-replays aria-label="Watch again" className="mt-3 border-t border-line-quiet pt-3">
                <h3 className="mb-2 font-display text-[0.625rem] uppercase tracking-widest text-fg-muted">Watch again</h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {Array.from({ length: STAGES }, (_, i) => i + 1).map((stage) => (stage <= most ? (
                    <button key={stage} type="button" data-home-replay={stage} onClick={() => { setOpen(false); onReplay(stage); }}
                      className={twMerge("flex cursor-pointer items-baseline gap-2 border border-line-quiet px-2 py-1.5 text-left text-[0.75rem] hover:border-bad hover:text-bad", FOCUS)}>
                      <span className="font-display text-[0.625rem] tabular-nums tracking-widest text-fg-muted">{String(stage).padStart(2, "0")}</span>
                      <span>{TEAR_NAMES[tearKind(stage)]}</span>
                    </button>
                  ) : (
                    <span key={stage} className="flex items-baseline gap-2 border border-dashed border-line-quiet px-2 py-1.5 text-[0.75rem] text-fg-faint">
                      <span className="font-display text-[0.625rem] tabular-nums tracking-widest">{String(stage).padStart(2, "0")}</span>
                      <span>Not yet seen</span>
                    </span>
                  )))}
                </div>
              </section>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}

/** The seconds an achievement's toast is up, and how much later each of several comes than the one before. */
const TOAST_SECONDS = 6, TOAST_APART = 0.5;
type Toast = { id: number; a: AchievementDef; from: number; until: number };

/**
 * AN ACHIEVEMENT, EARNED, SAID: a toast a piece at the corner of the screen, under the theme's switch — there a few
 * seconds and then gone, or sooner if pressed. Several come one after another, not all at once.
 */
function AchievementToasts({ toasts, now, onDismiss, zoom }: { toasts: readonly Toast[]; now: number; onDismiss: (id: number) => void; zoom: number }) {
  const up = toasts.filter((t) => now >= t.from);
  if (up.length === 0) return null;
  return (
    <div aria-live="polite" className="pointer-events-none absolute right-4 top-16 z-[450] flex flex-col items-end gap-2 sm:right-8" style={{ zoom }}>
      {up.map((t) => (
        <button key={t.id} type="button" data-home-toast={t.a.id} onClick={() => onDismiss(t.id)} title="Dismiss"
          className={twMerge("pointer-events-auto flex w-72 cursor-pointer items-start gap-2.5 border border-good-line bg-surface-3 px-3 py-2 text-left shadow-lg", FOCUS)}>
          <IconTrophy className="mt-0.5 h-4 w-4 shrink-0 text-good" stroke={1.6} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-display text-[0.5625rem] uppercase tracking-[0.24em] text-good">Achievement unlocked</span>
            <span className="truncate text-[0.8125rem] leading-tight text-fg">{t.a.name}</span>
            <span className="text-[0.6875rem] leading-snug text-fg-muted">{t.a.description}</span>
          </span>
          <span className="shrink-0 font-display text-[0.625rem] tabular-nums tracking-widest text-good">+{t.a.juiceReward}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * THE SETTINGS THAT MATTER BEFORE THERE IS A GAME, behind a cog at the head of the screen: how loud it is,
 * whether it moves, and whether the menu may be disturbing. The game's own are in the game — and it is not loaded for these. @see SoundControls
 */
function HomeSettings() {
  return (
    <Popover placement="bottom-start" still>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Settings" data-home-settings
          className={twMerge("flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center border border-line-quiet text-fg-muted hover:bg-surface-2 hover:text-fg", FOCUS)}>
          <IconSettings className="h-4 w-4" stroke={1.6} />
        </button>
      </PopoverTrigger>
      {/* (Above home itself, which is above everything the game lays out.) */}
      <PopoverContent style={{ zIndex: 600 }} className={twMerge(POPOVER_BARE, "w-80 border border-line-strong border-t-2 border-t-console bg-surface-3 text-fg")}>
        <header className="flex items-center gap-2 border-b border-line-quiet px-4 py-2">
          <IconSettings className="h-3.5 w-3.5 text-console" stroke={1.6} />
          <h2 className="font-display text-[0.6875rem] uppercase tracking-widest">Settings</h2>
        </header>
        <div className={POPOVER_BODY}>
        <section aria-label="Sound" className="flex flex-col gap-1 px-4 py-3">
          <Label className="mb-1">Sound</Label>
          <SoundControls />
        </section>
        <section aria-label="Display" className="flex flex-col gap-1 border-t border-line-quiet px-4 py-3">
          <Label className="mb-1">Display</Label>
          <ScaleField />
          <MotionField />
          <HorrorField />
        </section>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * THE CONTAINMENT LOG, in a corner of home once there is anything to log: the company's AI's own account, an entry a
 * time the wall has come down, all of them, the last few in view and the rest a scroll back — in its colour, as a
 * terminal would have them; opened at its newest entry, as a terminal is. From the eighth
 * time what it is about can read it, and the older entries are written over in red; the tenth, there is one entry
 * and it is not the AI's. Not shown on a small screen, where there is no corner to spare. @see LEAK_LOG
 */
function ContainmentLog({ level, zoom }: { level: number; zoom: number }) {
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [level]);
  // NEVER OVER THE CHOICES. It has the corner beside them: as wide as what is left there, when that is enough to
  // read it in. Where it is not, the corner under them, if they end above it — all of it, or only its head. And
  // where there is neither, it is not shown: the choices are what the screen is for.
  const [room, setRoom] = useState<{ width: number | null; fold: boolean } | null>({ width: null, fold: false });
  const ui = useUiScale();
  useLayoutEffect(() => {
    const measure = () => {
      const nav = document.querySelector('nav[aria-label="Home"]')?.parentElement;
      if (!nav) return;
      // (Its own margin and the gap it keeps are in its own measure: on a large screen both are larger.)
      const r = nav.getBoundingClientRect(), z = zoom * ui, edge = (window.innerWidth >= 640 * ui ? 32 : 16) * z, gap = 28 * z;
      const beside = window.innerWidth - r.right - edge - gap, most = Math.min(26 * 16 * z, window.innerWidth * 0.38), under = window.innerHeight - 48 * z - r.bottom - gap;
      const next = beside >= Math.min(most, 15 * 16 * z) ? { width: Math.min(most, beside) / zoom, fold: false }
        : under >= 215 * z ? { width: null, fold: false } : under >= 34 * z ? { width: null, fold: true } : null;
      setRoom((was) => (was?.width === next?.width && was?.fold === next?.fold && (was == null) === (next == null) ? was : next));
    };
    measure();
    const nav = document.querySelector('nav[aria-label="Home"]')?.parentElement, seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (nav) seen?.observe(nav);
    window.addEventListener("resize", measure);
    return () => { seen?.disconnect(); window.removeEventListener("resize", measure); };
  }, [zoom, ui, level]);
  if (level <= 0 || room == null) return null;
  const out = level >= STAGES;
  const entries = Array.from({ length: level }, (_, i) => i + 1).map((n) => {
    const eaten = n < level && (out || (level >= 8 && n <= level - 3)) ? LEAK_LOG_EATEN[n] : undefined;
    return { n, text: eaten ?? LEAK_LOG[n - 1], theirs: eaten != null || n >= STAGES };
  });
  return (
    <aside data-home-log={level} data-home-log-fold={room.fold || undefined} aria-label="Containment log" className="absolute bottom-12 right-4 w-[26rem] max-w-[38vw] border bg-[#0a0612]/90 max-lg:hidden sm:right-8"
      // (A terminal, dark whatever the theme: its own violet and red, the ones the dark theme has.)
      style={{ ...(room.width != null ? { width: room.width, maxWidth: "none" } : null), ["--ui-ai" as string]: "#b48cff", ["--ui-ai-line" as string]: "#b48cff", ["--ui-bad" as string]: "#ff3b57", zoom, fontFamily: "'VT323', 'Share Tech Mono', Consolas, monospace", borderColor: out ? "var(--ui-bad)" : "var(--ui-ai-line, var(--ui-ai))", transformOrigin: "bottom right", rotate: level >= 7 ? `${(level - 6) * -0.35}deg` : undefined }}>
      <div className="flex items-center justify-between gap-3 border-b px-3 py-1.5 text-[0.9375rem] uppercase leading-none" style={{ borderColor: "inherit", color: out ? "var(--ui-bad)" : "var(--ui-ai)" }}>
        <span>{out ? "Containment log // nobody" : "Containment log // the AI"}</span>
      </div>
      {/* (Four entries or so in view; the wheel, a drag of its bar, or the arrow keys for the rest.) */}
      <ol ref={list} tabIndex={0} hidden={room.fold} className={`${room.fold ? "hidden" : "flex"} max-h-[9.5rem] flex-col gap-1 overflow-y-auto overscroll-contain px-3 py-2 text-[1.0625rem] leading-tight ${FOCUS}`}
        style={{ scrollbarWidth: "thin", scrollbarColor: `${out ? "var(--ui-bad)" : "var(--ui-ai)"} transparent` }}>
        {entries.map((e) => (
          <li key={e.n} className="flex gap-2" style={{ color: e.theirs ? "var(--ui-bad)" : "var(--ui-ai)", opacity: e.theirs ? 1 : Math.max(0.45, 1 - 0.18 * (level - e.n)) }}>
            <span className="shrink-0 tabular-nums opacity-70">{`#${String(e.n).padStart(2, "0")}`}</span>
            <span className={e.theirs ? "uppercase [text-shadow:0_0_10px_var(--ui-bad)]" : undefined}>{"> " + e.text}{e.n === level && <span className="animate-pulse">{"\u2588"}</span>}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}

/**
 * HOW MUCH LARGER home is drawn on a big window: as it is up to 1600 by 900, and beyond that by as much as the
 * window is larger than that both ways — so on an ultrawide the corners are not a note left in the margin. The
 * player's own scale is on top of it, and the two together no more than the window has room for. @see ui/scale
 */
function useWide(): number {
  const of = () => {
    const w = window.innerWidth, h = window.innerHeight, own = Math.max(1, Math.min(2.5, Math.min(w / 1600, h / 900)));
    return Math.min(own, Math.max(1, Math.min(w / 960, h / 540) / uiScale()));
  };
  const [wide, setWide] = useState(of);
  useEffect(() => {
    const on = () => setWide(of());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return Math.round(wide * 100) / 100;
}

/** One of home's ways on: its key, what it is, what it does; framed, lit when it is the one to press. */
function Choice({ id, hotkey, name, children, primary = false, warn = false, ghost = false, taken = null, busy = false, disabled, autoFocus, onClick, onBlur }: {
  /** Pressed, and the game still being fetched. */
  busy?: boolean;
  id: string;
  hotkey: string;
  name: string;
  children: ReactNode;
  primary?: boolean;
  warn?: boolean;
  /** Not there: the AI's, never pressed, never read out. */
  ghost?: boolean;
  /** The AI's name for it, while it has it. */
  taken?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
  onClick?: () => void;
  onBlur?: () => void;
}) {
  const ai = ghost || taken != null;
  // FOCUS IS SHOWN BY THE FRAME ITSELF, lit, and the arrow stepping in: a ring round an octagon is a second border.
  const [focused, setFocused] = useState(false);
  return (
    <button type="button" data-home={id} disabled={disabled || ghost} autoFocus={autoFocus} onClick={onClick} onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onBlur?.(); }}
      aria-hidden={ghost || undefined} tabIndex={ghost ? -1 : undefined} aria-label={ghost ? undefined : name} aria-busy={busy || undefined}
      className={twMerge("group w-full cursor-pointer text-left disabled:cursor-not-allowed", disabled && !ghost && "opacity-45", "outline-none")}>
      <Frame kind={primary ? "octagon" : "corners"} tone={ai ? "ai" : warn ? "warn" : "console"} lit={(primary || focused) && !disabled} illuminate={!disabled && !ghost}
        assemble={primary || ghost ? "always" : false} inner="flex items-center gap-5 px-6 py-4">
        <Kbd>{hotkey}</Kbd>
        <span className="min-w-0 flex-1">
          <span className={twMerge("block font-display text-base uppercase tracking-[0.18em] transition-colors",
            ai ? "text-ai" : warn ? "text-warn" : primary || focused ? "text-console" : "text-fg group-hover:text-console")}>
            {taken ?? name}
          </span>
          <span className="mt-0.5 block text-sm text-fg-muted">{busy ? "Loading…" : children}</span>
        </span>
        {busy ? <span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-line border-t-console" /> : <span aria-hidden className={twMerge("font-display text-fg-faint transition-transform group-hover:translate-x-1", focused && "translate-x-1 text-console", ai && "text-ai")}>→</span>}
      </Frame>
    </button>
  );
}

export function HomeScreen({ save, onContinue, onNew }: {
  /** The game there is; null when there is none, and Continue cannot be pressed. @see savedGame */
  save: SavedGame | null;
  onContinue: () => void | Promise<void>;
  /** A new game: everything wiped first, by whoever mounts this. */
  onNew: () => void | Promise<void>;
}) {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  // The theme's class, as the game sets it: home stands before the game does. @see App
  useEffect(() => { document.documentElement.classList.toggle("dark", theme === "dark"); }, [theme]);

  // (A save of another version, put aside: said where the game to continue would be. @see oldSave)
  const [old] = useState(oldSave);
  const [tagline] = useState(() => pickTagline());
  // WHAT TEARS when the AI arrives: the words, not the grid behind them.
  const words = useRef<HTMLDivElement>(null);
  const tear = useGlitch(words, { every: null, strength: 0.7, burst: 0.3 });
  const kick = useCallback(() => tear(), [tear]);
  const { haunt, say } = useHaunting({ met: save != null && (save.exits > 0 || save.generation > 1), canContinue: save != null, leak: Math.min(STAGES, breachCount()) }, kick);
  // THE NAME, breached now and then as the small print is. @see NAME_BREACHES
  const nameBreach = useBreached(nameDelay, NAME_SECONDS, pickNameBreach, 7);
  // THE WALL, down: the logo poked once too often. Calm, a line instead — and the same with all of it turned off in
  // the settings, where the menu is besides as if the wall had never been touched. @see WallBreach, useHorrorOff
  const still = useConsoleMotion().calm, off = useHorrorOff(), calm = still || off;
  // Which time this is: counted on this machine, and kept. @see STAGES
  const [wall, setWall] = useState<number | null>(null);
  const [again, setAgain] = useState<string | null>(null);
  // Whether this time has been watched before, on this machine: then it may be skipped.
  const [seen, setSeen] = useState(false);
  const agains = useRef(0);
  const screen = useRef<HTMLDivElement>(null);
  const breach = useCallback(() => {
    if (off) { say(EGG_LINES.poke); return; }
    // (No wall left to bring down: it is there already, and says one thing. Not counted. @see WallAfter)
    if (wallGone()) { noteAgain(); const line = againSay(agains.current++); if (still) say(line); else setAgain(line); return; }
    // (The first is the menu's. The rest are asked for in the game, a run at a time: the logo is not how. @see restInGame)
    if (restInGame()) { say(EGG_LINES.inGame); return; }
    // (The menu tears with it: as hard as this time tears, and no harder.)
    const heard = !wallGone(), before = wallRecord().most, stage = nextBreach(), f = tearForce(stage);
    setSeen(before >= stage);
    setWarns(heard ? aiWarning(stage).tear : null);
    // (Where nothing is to move, nothing tears: it is a page, read. @see WallStill)
    if (!still) tear({ strength: 0.4 + 2 * f, burst: 0.6 + 2 * f });
    setWall(stage);
  }, [off, still, say, tear]);
  // THE WALL'S ACHIEVEMENTS, claimed here, where they are earned: when home is opened, when the wall has come down,
  // when it has been put back, when the logo has been pressed with none left. Those just earned are said, a while.
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const toastId = useRef(0);
  const claim = useCallback(() => {
    const got = claimWallAchievements(), at = Date.now();
    if (got.length === 0) return;
    setNow(at);
    setToasts((was) => [...was, ...got.map((a, i) => ({ id: ++toastId.current, a, from: at + i * TOAST_APART * 1000, until: at + (i * TOAST_APART + TOAST_SECONDS) * 1000 }))]);
  }, []);
  useEffect(() => { claim(); }, [claim]);
  // THE FACES THE WALL IS WRITTEN IN, asked for while the menu is up: by the time it comes down they are there.
  useEffect(() => { for (const face of ["700 20px 'Space Mono'", "20px 'VT323'"]) void document.fonts?.load?.(face).catch(() => {}); }, []);
  // (A clock only while there is a toast to take down.)
  const toasting = toasts.length > 0;
  useEffect(() => {
    if (!toasting) return;
    const id = window.setInterval(() => { const at = Date.now(); setNow(at); setToasts((was) => (was.some((t) => at >= t.until) ? was.filter((t) => at < t.until) : was)); }, 250);
    return () => window.clearInterval(id);
  }, [toasting]);
  const won = toasts.filter((t) => now >= t.from).map((t) => t.a);
  const { pokes, poke, typed, ask } = useEggs(say, breach, claim);
  // THE AI, AT EACH PRESS: it built the wall, and asks — in its own colour — for the logo to be left alone; what it
  // says, by which time this would be and which press. Nothing, once what it held is out. @see AI_WARNINGS
  const speak = useRef(say);
  useEffect(() => { speak.current = say; });
  useEffect(() => {
    if (pokes > 0 && !calm && !wallGone() && !restInGame()) speak.current(aiWarning(upcomingBreach()).knocks[pokes - 1]);
  }, [pokes, calm]);
  // …and when it is over, what it makes of it. (The tenth time, nothing: it is not there to.)
  // (One watched again is not one that happened: nothing is said after it, and nothing claimed.)
  const replaying = useRef(false);
  const closed = () => {
    const after = wall != null && !replaying.current ? aiWarning(wall).after : null, again = replaying.current;
    replaying.current = false;
    setWall(null);
    if (again) return;
    claim();
    if (after && !wallGone()) say(after);
  };
  // What it says while it comes down: only while it is still there to say it — the tenth time, the first of them.
  const [warns, setWarns] = useState<readonly string[] | null>(null);
  // WATCHED AGAIN, from the achievements: that time as it was, with what the AI said over it — skippable, as one seen
  // before is, and not counted. @see HomeAchievements
  const replay = (stage: number) => { if (wall != null) return; replaying.current = true; setSeen(true); setWarns(aiWarning(stage).tear); setWall(stage); };
  // THE LOGO, POKED, TEARS: harder and more often with each press, and redder, until the press that does it.
  // (And stays torn, red through, for as long as the wall is down: the last press sets it off, it does not let it go.)
  const poked = wall != null ? POKES : pokes, worry = poked / POKES;
  const logo = useRef<HTMLSpanElement>(null);
  const jolt = useGlitch(logo, {
    active: nameBreach != null || poked > 0,
    strength: nameBreach != null ? 1.6 : 0.3 + 1.5 * worry, every: nameBreach != null ? 0.2 : 1.6 * (1 - worry) + 0.15, burst: nameBreach != null ? 0.5 : 0.15 + 0.4 * worry,
  });
  // (A burst at each press, and when the name is breached: the filter is only just on.)
  useEffect(() => { if (pokes > 0 || nameBreach != null) jolt(); }, [pokes, nameBreach, jolt]);
  // AND KNOCKS: each press heard, lower and dirtier the nearer the last. The sound is the player's to set, and the
  // game may not have been opened yet to apply it: applied here, and started on the press. @see breachSfx
  useEffect(() => {
    const apply = () => { const g = useGlobalSettingsStore.getState(); setLevel(g.volume, g.muted); setMix({ effects: g.effects, interface: g.interface }); };
    apply();
    return useGlobalSettingsStore.subscribe(apply);
  }, []);
  useEffect(() => { if (pokes > 0 && !calm && !restInGame()) { unlock(); breachSfx("knock", pokes / POKES, 1, upcomingBreach()); } }, [pokes, calm]);
  // HOW MUCH HAS GOT OUT, onto this screen: by how often the wall has come down. Read as it is drawn. @see HomeLeak
  const leak = Math.min(STAGES, breachCount()), out = leak >= STAGES, leaked = LEAK_TAGLINES[leak];
  // (It tugs at the words now and then, oftener each time — not while they are being torn anyway.)
  useEffect(() => {
    if (leak < 6 || calm || wall != null) return;
    const id = window.setInterval(() => tear({ strength: 0.25 + 0.12 * (leak - 5), burst: 0.2 }), (26 - 2 * leak) * 1000);
    return () => window.clearInterval(id);
  }, [leak, calm, wall, tear]);
  // ON A WIDE SCREEN, all of it larger: what is in the corners is not left the size of a note. @see useWide
  const wide = useWide();
  // (The corners more than the middle: they are furthest from where anyone is looking, and were smallest to begin with.)
  const corner = Math.round(wide * (1 + 0.25 * Math.min(1, (wide - 1) / 0.6)) * 100) / 100;
  const taken = (id: ChoiceId) => (haunt?.kind === "rename" && haunt.choice === id ? haunt.text : null);
  // (A line of its own is the AI starting to say something, and not getting to.)
  const line = haunt?.kind === "line" ? haunt.text : haunt?.kind === "its" ? `...|${haunt.text}` : null;
  // ITS HAND ON A CHOICE: named what it would have it be, in red, and not pressed.
  const reach = (id: ChoiceId) => (haunt?.kind === "reach" && haunt.choice === id ? haunt.text : null);

  // A NEW GAME OVER ONE THERE IS takes a second press, as the settings' reset does; leaving it disarms.
  const [armed, setArmed] = useState(false);
  const armedAt = useRef(0);
  // (Armed by its key, it need not have the focus, and so is not left by losing it: any press that is not on it, and
  // any key but its own, disarms it too. A key on the button itself is its second press.)
  useEffect(() => {
    if (!armed) return;
    const onIt = (e: Event) => e.target instanceof Element && e.target.closest('[data-home="new"]') != null;
    const press = (e: PointerEvent) => { if (!onIt(e)) setArmed(false); };
    const key = (e: KeyboardEvent) => { if (menuKey(e) !== "new" && !onIt(e)) setArmed(false); };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("pointerdown", press, true); window.removeEventListener("keydown", key, true); };
  }, [armed]);
  // Entered once: the game's chunk may be a moment coming. @see Home
  const going = useRef(false);
  // (And which it was, shown as loading till then.)
  const [gone, setGone] = useState<ChoiceId | null>(null);
  // (It would not load — the connection, most likely: said, and to be pressed again.)
  const [failed, setFailed] = useState(false);
  const once = (go: () => void | Promise<void>, id?: ChoiceId) => {
    if (going.current) return;
    going.current = true;
    setFailed(false);
    if (id) setGone(id);
    void Promise.resolve(go()).catch(() => { going.current = false; setGone(null); setArmed(false); setFailed(true); });
  };
  // (Not while the wall is coming down over them, or what is behind it is speaking: that is not to be left by a key, nor a game wiped under it.)
  const over = wall != null || again != null;
  const choose = {
    continue: () => { if (save && !over) once(onContinue, "continue"); },
    // (Its second press is one that was meant: not the other half of a double click. @see CONFIRM_GAP_MS)
    new: () => {
      if (over) return;
      if (save != null && !armed) { armedAt.current = performance.now(); setArmed(true); return; }
      if (save != null && performance.now() - armedAt.current < CONFIRM_GAP_MS) return;
      once(onNew, "new");
    },
    creative: () => { if (!over) once(goCreative); },
  };
  // 1, 2, 3: the choices by their keys, taken at the window before anything else has them — and only those, and not
  // from inside a field, a popover or a dialog. Every other key goes on to what it was pressed on: the theme's and
  // the motion's arrows, a popover's Escape, a seal's. @see menuKey
  const keys = useRef(choose);
  useEffect(() => { keys.current = choose; });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const choice = menuKey(e);
      if (choice == null) return;
      e.stopPropagation();
      // (A key held down is one press.)
      if (!e.repeat) keys.current[choice]();
    };
    // AND NO KEY GOES ON TO THE GAME, which may be loaded beneath with keys of its own, heard at the window: stopped
    // at the document on its way up, after the menu's own controls and its popovers have had it.
    const last = (e: KeyboardEvent) => e.stopPropagation();
    window.addEventListener("keydown", key, true);
    document.addEventListener("keydown", last);
    return () => { window.removeEventListener("keydown", key, true); document.removeEventListener("keydown", last); };
  }, []);

  return (
    <div ref={screen} data-hint="home" data-home-out={out || undefined} className="relative flex h-full w-full flex-col overflow-hidden bg-[color-mix(in_oklab,var(--ui-surface-1),var(--ui-surface-2))] text-fg dark:bg-surface-0"
      // (The console's own colour goes over to red as it gets out: the logo, the frames, what is lit.)
      style={leak >= 7 ? { "--ui-console": `color-mix(in oklab, var(--ui-bad) ${(leak - 6) * 25}%, var(--ui-accent))` } as CSSProperties : undefined}>
      {/* (Its grid, while nothing has got out. Once something has, the grid is the membrane, and drawn with it.) */}
      {leak === 0 && <Backdrop kind="grid" still />}
      <Backdrop kind="puffs" />
      <HomeLeak level={leak} calm={calm} />
      <AchievementToasts toasts={toasts} now={now} zoom={corner} onDismiss={(id) => setToasts((was) => was.filter((t) => t.id !== id))} />
      <header className="relative flex shrink-0 items-center justify-between gap-4 px-4 pt-4 sm:px-8" style={{ zoom: corner }}>
        {/* (The count read as the screen is drawn: it is drawn again when the wall comes down, and when it is put back.) */}
        <span className="flex min-w-0 items-center gap-3">
          <HomeSettings />
          <HomeAchievements won={won} most={off ? 0 : wallRecord().most} onReplay={replay} />
          <PortalStatus broken={breachCount()} typed={typed} />
        </span>
        <Segmented label="Theme" value={theme} onChange={setTheme} options={[
          { value: "light", label: <IconSun size="0.875rem" aria-hidden />, title: "Light" },
          { value: "dark", label: <IconMoon size="0.875rem" aria-hidden />, title: "Dark" },
        ]} />
      </header>
      <main className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4">
        <div ref={words} className="my-auto flex w-full max-w-2xl flex-col gap-10 py-8" style={{ zoom: wide }}>
          <div>
            {/* THE LOGO: pressed, it does nothing. Pressed enough, the wall comes down. @see POKES, WallBreach */}
            <h1 onClick={poke} className="cursor-default select-none font-display text-5xl uppercase leading-none tracking-[0.12em] sm:text-6xl">
              <span ref={logo} className="inline-block" style={{
                ...(poked > 0 && nameBreach == null ? { color: `color-mix(in oklab, var(--ui-bad) ${Math.round(worry * 100)}%, var(--ui-console))` } : null),
                // (From the third time, the name has a second self a little off it, in red: further off each time.)
                ...(leak >= 3 ? { textShadow: `${leak * 0.6}px ${leak * 0.35}px 0 rgba(255,10,46,${(0.1 + 0.05 * leak).toFixed(2)})` } : null),
              }}>
                {nameBreach != null
                  ? <span data-home-name="breach" className="text-bad [text-shadow:0_0_18px_var(--ui-bad),-4px_0_var(--ui-bad),4px_0_#00e5ff]">{nameBreach}</span>
                  : <Text key={haunt?.kind === "title" ? haunt.text : "name"} mode={haunt?.kind === "title" ? "plain" : "decipher"}
                      text={haunt?.kind === "title" ? haunt.text : "Startup Idle"} className={haunt?.kind === "title" ? "text-ai" : poked > 0 ? undefined : "text-console"} />}
              </span>
            </h1>
            <div className="mt-4 flex min-h-12 items-start gap-3">
              <span aria-hidden className={twMerge("mt-1 h-4 w-1 shrink-0", line ? "bg-ai" : "bg-console")} />
              {/* The tagline; the AI's line while it has one, typed over it — and then, some of them, written over. */}
              {line ? <AiLine key={line} line={line} />
                : <Text key={leaked ?? "tagline"} as="p" mode="plain" text={leaked ?? tagline} className={twMerge("text-base", leaked && leak >= 8 ? "font-display tracking-wide text-bad" : "text-fg-muted")} />}
            </div>
          </div>
          {/* (From the sixth time the menu is no longer quite square: each way on knocked a little out of true, its own way.) */}
          <nav aria-label="Home" className={twMerge("flex flex-col gap-3", leak >= 6 && "[&>*:nth-child(1)]:[rotate:var(--skew)] [&>*:nth-child(2)]:[rotate:calc(var(--skew)*-0.6)] [&>*:nth-child(2)]:[translate:calc(var(--skew-px)*-1)_0] [&>*:nth-child(3)]:[rotate:calc(var(--skew)*0.8)] [&>*:nth-child(3)]:[translate:var(--skew-px)_0]")}
            style={leak >= 6 ? { "--skew": `${((leak - 5) * 0.14).toFixed(2)}deg`, "--skew-px": `${(leak - 5) * 1.4}px` } as CSSProperties : undefined}>
            <Choice id="continue" hotkey="1" name="Continue" busy={gone === "continue"} primary={save != null} disabled={save == null} autoFocus={save != null}
              taken={reach("continue") ?? taken("continue")} warn={reach("continue") != null} onClick={choose.continue}>
              {out ? (save ? LEAK_CHOICES.continue : LEAK_CHOICES.nothing) : save ? saveLine(save) : old ? `Save from v${old} kept. This version cannot open it.` : "Nothing to go back to. Nobody has been underpaid yet."}
            </Choice>
            <Choice id="new" hotkey="2" busy={gone === "new"} name={armed ? "Press again: wipe everything" : "New game"} warn={armed || reach("new") != null} primary={save == null}
              autoFocus={save == null} taken={armed ? null : reach("new") ?? taken("new")} onBlur={() => setArmed(false)} onClick={choose.new}>
              {out && !armed ? LEAK_CHOICES.new : save ? "Burn it all down and start from nothing. The saved game is wiped." : "Pick a founder, some land and an investor to disappoint."}
            </Choice>
            <Choice id="creative" hotkey="3" name="Creative map" taken={reach("creative") ?? taken("creative")} warn={reach("creative") != null} onClick={choose.creative}>
              {out ? LEAK_CHOICES.creative : "The map editor. Every tool, no rules, no board."}
            </Choice>
            {/* THE FOURTH, which is not there. @see pickHaunt */}
            {haunt?.kind === "ghost" && <Choice id="ghost" hotkey="4" name={haunt.name} ghost>{haunt.note}</Choice>}
          </nav>
          {failed && <p role="alert" className="mt-3 text-xs text-bad">The game could not be loaded. Check your connection and press again.</p>}
          {out && <Revert onDone={() => { say(EGG_LINES.rebuilt); claim(); }} />}
        </div>
      </main>
      {!off && <SealColumn broken={leak} calm={calm} zoom={corner} beside={words} onReplay={replay} />}
      <ContainmentLog level={leak} zoom={corner} />
      <footer className="relative flex shrink-0 items-center justify-between gap-4 px-4 pb-4 font-display text-[0.625rem] uppercase tracking-[0.2em] text-fg-faint sm:px-8" style={{ zoom: corner }}>
        <span className={twMerge("tabular-nums", haunt?.kind === "version" && "text-ai")}>{haunt?.kind === "version" ? haunt.text : `v${CURRENT_VERSION}`}</span>
        {out ? <span data-home-foot="out" className="text-bad max-sm:hidden">{LEAK_CHOICES.foot}</span> : <SmallPrint />}
      </footer>
      {/* THE TEARING, BEGUN by the presses themselves: the same that the last press finishes, a share more a press. */}
      {wall == null && again == null && !calm && pokes > 0 && !restInGame() && <BreachBuild level={pokes} of={POKES} stage={upcomingBreach()} keep={logo} gone={wallGone()} ask={ask} />}
      {again != null && <WallAfter line={again} name={save?.founder ?? null} onDone={() => { setAgain(null); claim(); }} />}
      {wall != null && still && <WallStill stage={wall} warns={warns} name={save?.founder ?? null} onDone={closed} />}
      {wall != null && !still && <WallBreach seen={seen} shake={screen} keep={logo} stage={wall} warns={warns} name={save?.founder ?? null} onDone={closed} />}
    </div>
  );
}
