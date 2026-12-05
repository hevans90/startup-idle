/**
 * FOUNDING, THE LAST STEP: CHOOSING A SPONSOR. Four (five with Founder
 * Worship) offer, each a different run: a house rule with an upside and a
 * price, an event of their own, and a goal with a kicker. Pick one and their
 * term sheet is the contract; signing writes both signatures in.
 * @see game/sponsors, game/term-sheets
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { sponsorOf, stakeOffered, type Sponsor } from "../game/sponsors";
import { TERM_SHEETS, termSheetsFor } from "../game/term-sheets";
import { usePrestigeStore } from "../state/prestige.store";
import { Button, Label, Text, Tile } from "../ui/console";
import { useConsoleMotion } from "../ui/motion";
import { EVENT_DEFS } from "../world/events/defs";
import { FoundingShell } from "./founding-shell";
import { formatCurrency } from "../utils/money-utils";

type Props = {
  /** The land's seed: the same land, the same sponsors. */
  seed: number;
  /** Who is founding, for the document. */
  founder: string;
  onBack: () => void;
  onSign: (sponsor: string) => void;
};

/** How long the signatures take to write in — the document scrolled to them first — before the company is founded, ms. */
const SIGN_MS = 2200;

const pct = (k: number) => `${Math.round(k * 100)}%`;
const goalOf = (id: string) => TERM_SHEETS.find((t) => t.id === id)?.goal ?? "";

export function TermSheetSelect({ seed, founder, onBack, onSign }: Props) {
  // FOUR SPONSORS, five with Founder Worship; a different draw for each reroll, paid for with an Exit. @see PrestigeModifiers.termSheets
  const offered = usePrestigeStore((p) => p.modifiers.termSheets);
  const exits = usePrestigeStore((p) => p.exits);
  const [rerolls, setRerolls] = useState(0);
  const sheets = useMemo(() => termSheetsFor(seed, offered, rerolls), [seed, offered, rerolls]);
  const [picked, setPicked] = useState(sheets[0].id);
  const [signing, setSigning] = useState(false);
  const { calm } = useConsoleMotion();
  const reroll = () => {
    if (signing || !usePrestigeStore.getState().spendExit()) return;
    setPicked(termSheetsFor(seed, offered, rerolls + 1)[0].id);
    setRerolls((r) => r + 1);
  };
  const sponsor = sponsorOf(picked)!;
  const sign = () => {
    if (signing) return;
    setSigning(true);
    window.setTimeout(() => onSign(picked), calm ? 0 : SIGN_MS);
  };

  return (
    <FoundingShell step="terms" title="Choose a sponsor"
      subtitle="Each one changes how the run plays."
      back={signing ? undefined : onBack}
      next={{ label: signing ? "Signing…" : `Sign with ${sponsor.name}`, disabled: signing, onClick: sign }}>
      <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-4">
        {/* THE SPONSORS, a tile each: who, their way to play, and what meeting their goal pays. */}
        <div className="flex items-center justify-between gap-3">
          <Label>{sheets.length} sponsors on this land</Label>
          <Button size="sm" disabled={signing || exits < 1} onClick={reroll}
            title={exits < 1 ? "No Exits to spend: sell a company to earn one" : "Spend an Exit for other sponsors"}>
            Reroll sponsors · 1 Exit <span className="text-fg-muted">({exits})</span>
          </Button>
        </div>
        <div role="radiogroup" aria-label="Sponsors" className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
          {sheets.map((t) => {
            const s = sponsorOf(t.id)!;
            return (
              <Tile key={t.id} role="radio" aria-checked={t.id === picked} selected={t.id === picked} disabled={signing}
                onClick={() => setPicked(t.id)} className="flex flex-col gap-1 px-3 py-2">
                <span className="font-display text-sm uppercase tracking-widest">{s.name}</span>
                <span className="text-xs text-good">▲ {s.rule.up}</span>
                <span className="text-xs text-bad">▼ {s.rule.down}</span>
                <span className="mt-auto flex items-baseline justify-between gap-2 pt-1 text-xs text-fg-muted">
                  <span>{EVENT_DEFS[s.event].warning.title}</span>
                  <span className="font-display tabular-nums text-good">+{pct(s.kicker)}</span>
                </span>
              </Tile>
            );
          })}
        </div>

        <TermDocument sponsor={sponsor} founder={founder} seed={seed} signing={signing} />
      </div>
    </FoundingShell>
  );
}

/**
 * THE CONTRACT: a term sheet as a console would print one — a classification band, the sponsor's letterhead, the money
 * each way, then three numbered sections (their house rule, their event, their goal), and the signatures.
 */
function TermDocument({ sponsor: s, founder, seed, signing }: { sponsor: Sponsor; founder: string; seed: number; signing: boolean }) {
  const ev = EVENT_DEFS[s.event];
  const stake = stakeOffered(s);
  const ref = `TS-${(seed >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(-6)}-${s.id.toUpperCase()}`;
  // SIGNING, the signatures brought into view to be watched writing themselves in.
  const signatures = useRef<HTMLElement>(null);
  const { calm } = useConsoleMotion();
  useEffect(() => {
    if (signing) signatures.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  }, [signing, calm]);
  const sections: { title: string; body: ReactNode }[] = [
    {
      title: "House rule",
      body: <>
        <Text key={`${s.id}:up`} mode="sequence" as="p" text={`▲ ${s.rule.up}`} className="text-good" />
        <Text key={`${s.id}:down`} mode="sequence" as="p" text={`▼ ${s.rule.down}`} className="text-bad" />
      </>,
    },
    {
      title: "Their event",
      body: <>
        <p className="font-display uppercase tracking-widest text-fg">{ev.warning.title}</p>
        <Text key={`${s.id}:event`} mode="sequence" as="p" text={ev.choices.map((c) => c.label).join(" · ")} className="text-fg-muted" />
      </>,
    },
    {
      title: "Goal",
      body: <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Text key={`${s.id}:goal`} mode="sequence" as="p" text={goalOf(s.id)} className="text-fg" />
        <span className="font-display tabular-nums text-good">+{pct(s.kicker)} Equity</span>
      </div>,
    },
  ];

  return (
    <article aria-label={`Term sheet: ${s.name}`}
      className="relative flex flex-col overflow-hidden border border-line-strong border-t-2 border-t-console bg-surface-1 font-mono text-[12px] leading-relaxed text-fg">
      {/* THE BAND: what kind of paper this is. */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-quiet bg-surface-2/60 px-5 py-1.5 text-[10px] uppercase tracking-[0.25em] text-fg-muted">
        <span><span className="text-bad">Confidential</span> · Term sheet</span>
        <span className="tabular-nums">Ref {ref}</span>
      </div>

      <div className="flex flex-col gap-4 px-5 py-4 sm:px-7">
        {/* THE LETTERHEAD, and what they say of it. */}
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="flex flex-col">
            <Text key={`name:${s.id}`} mode="decipher" as="h2" text={s.name} className="font-display text-xl uppercase tracking-[0.2em]" />
            <span className="text-[10px] uppercase tracking-widest text-fg-faint">{s.motto}</span>
          </div>
          <span className="italic text-fg-muted">“{s.pitch}”</span>
        </header>

        {/* THE MONEY: their cheque in, their stake out. */}
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-y border-line-quiet bg-surface-2/40 px-3 py-2 font-display text-sm uppercase tracking-widest">
          <span>Cheque <span className="tabular-nums text-money">{formatCurrency(s.cash)}</span></span>
          <span>Stake <span className="tabular-nums text-warn">{pct(stake)}</span> <span className="text-fg-muted">of the sale</span></span>
        </div>

        <ol className="flex flex-col divide-y divide-line-quiet">
          {sections.map((x, i) => (
            <li key={x.title} className="grid grid-cols-[1.75rem_7.5rem_1fr] items-start gap-x-2 py-2">
              <span className="font-display text-console">§{i + 1}</span>
              <span className="pt-0.5 text-[10px] uppercase tracking-widest text-fg">{x.title}</span>
              <div className="flex min-w-0 flex-col gap-0.5">{x.body}</div>
            </li>
          ))}
        </ol>

        {/* THE SIGNATURES: lines until it is signed, then both names written in. */}
        <footer ref={signatures} className="relative grid gap-4 border-t border-line-quiet pt-3 sm:grid-cols-2">
          {[{ for: s.name, who: s.partner }, { for: "the company", who: founder }].map((x) => (
            <div key={x.for} className="flex flex-col gap-0.5">
              <div className="flex h-7 items-end border-b border-line-strong">
                {signing && <Text mode="decipher" as="span" text={x.who.split(",")[0]} className="font-display text-base italic text-console" />}
              </div>
              <span className="truncate text-[10px] uppercase tracking-widest text-fg-faint">For {x.for} · {x.who}</span>
            </div>
          ))}
          {signing && (
            <span className="ui-tab-in absolute -top-3 right-0 rotate-[-6deg] border-2 border-good px-3 py-1 font-display text-sm uppercase tracking-[0.3em] text-good">
              Executed
            </span>
          )}
        </footer>
      </div>
    </article>
  );
}
