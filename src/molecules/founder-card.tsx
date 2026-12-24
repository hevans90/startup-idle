/**
 * A FOUNDER on the founding screen, three ways: a tile in the roster (their
 * mark, their name, one fact — their exits, or what opens them); and, chosen,
 * their emblem turning at the centre with their name deciphering in under it,
 * and their profile beside — perks, the map's rule, what each exit adds. The
 * Model's tile, locked, will not hold still. And with seals open, what It has
 * done to each: a line under the tile, the seal that opened under them, an
 * eye in the emblem, and what the seals have in force. @see FounderSelect, game/founding-hold
 */
import { useRef, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { IconLock } from "@tabler/icons-react";

import type { FounderDef } from "../game/founders.catalog";
import { emblemEye, modelAside } from "../game/founding-hold";
import { STAGES } from "../home/breach-art";
import { sealOf } from "../home/seals";
import { EntityGlitch, FOCUS, Frame, Text, entityGlitch, useGlitch } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { TenXDevText } from "../utils/ten-x-utils";
import { RainbowText } from "../utils/vibe-utils";
import { FusedTraits } from "./fused-traits";
import { ForceRows, ItLine } from "./founding-its";
import { IT_RED, ItEye, TYPED } from "./it-eye";
import { SealGlyph, SealPop } from "./seal-glyph";

const SPLIT_RE = /(vibe coders?|10x devs?)/gi;

/** A perk, its vibe coders in rainbow and its 10x devs in theirs. */
function PerkText({ text }: { text: string }) {
  return (
    <>
      {text.split(SPLIT_RE).map((seg, i) => {
        if (/^vibe coders?$/i.test(seg)) return <RainbowText key={i} text={seg} inline />;
        if (/^10x devs?$/i.test(seg)) return <TenXDevText key={i} text={seg} />;
        return <span key={i}>{seg}</span>;
      })}
    </>
  );
}

const toneOf = (f: FounderDef) => (f.id === "model" ? "ai" : f.id === "it" ? "bad" : "console");
const two = (n: number) => String(n).padStart(2, "0");

/** A kicker over a part of the profile. */
const Kicker = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={twMerge("font-display text-[0.625rem] uppercase tracking-[0.25em] text-fg-faint", className)}>{children}</div>
);

/**
 * A FOUNDER IN THE ROSTER: lit when chosen, its corners under the pointer; locked, dimmed, with what opens them and
 * how far that is — and still to be looked at, all but It: what they bring is the reason to open them.
 */
export function FounderTile({ founder: f, index, exits, progress = [], unlocked, selected, onSelect, broken = 0, note = "", seal }: {
  founder: FounderDef;
  /** Its place in the roster. */
  index: number;
  /** This founder's own exits. */
  exits: number;
  /** How far a locked one is, a line for each part. @see unlockProgress */
  progress?: readonly string[];
  unlocked: boolean;
  selected: boolean;
  onSelect: () => void;
  /** Seals open; what It has written under them; and the seal that opened under them. @see founderNote */
  broken?: number;
  note?: string;
  seal?: number;
}) {
  const Icon = f.icon;
  const ai = f.id === "model", it = f.id === "it";
  const tile = useRef<HTMLButtonElement>(null);
  // THE MODEL, LOCKED, torn now and then. @see useGlitch
  useGlitch(tile, { active: ai && !unlocked, strength: 0.6, every: 3 });
  return (
    <li className="ui-fade-in" style={{ animationDelay: `${index * 40}ms`, animationFillMode: "backwards" }}>
      <button ref={tile} type="button" role="option" aria-selected={selected} disabled={!unlocked && it} onClick={onSelect}
        className={twMerge("group block w-full cursor-pointer text-left disabled:cursor-not-allowed", FOCUS)}>
        <Frame kind="corners" tone={toneOf(f)} lit={selected} illuminate={(unlocked || !it) && !selected} assemble={selected ? "always" : false}
          inner="flex items-center gap-3 px-3 py-2.5">
          <span className={twMerge("flex size-9 shrink-0 items-center justify-center border",
            selected ? (ai ? "border-ai bg-ai-soft text-ai" : it ? "border-bad text-bad" : "border-console bg-console-soft text-console") : "border-line-quiet text-fg-muted",
            !unlocked && "text-fg-faint")}>
            {unlocked ? <Icon size="1.125rem" stroke={1.5} aria-hidden /> : <IconLock size="1rem" stroke={1.5} aria-hidden />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={twMerge("truncate font-display text-sm uppercase tracking-wider",
              !unlocked ? "text-fg-faint" : selected ? (ai ? "text-ai" : it ? "text-bad" : "text-console") : "text-fg")}>
              {it && !unlocked ? <EntityGlitch as="span" {...entityGlitch(broken, STAGES)} style={{ color: IT_RED }}><span role="img" aria-label="Sealed">██</span></EntityGlitch> : f.name}
            </span>
            {!it && (!unlocked || exits > 0) && (unlocked ? [`${exits} exit${exits === 1 ? "" : "s"}`] : progress.length ? progress : [f.unlockCondition?.label]).map((line) => (
              <span key={line} className="truncate text-[0.6875rem] tabular-nums text-fg-faint">{line}</span>
            ))}
            <ItLine text={note} size={14} className="truncate" />
          </span>
          {seal != null && (
            <SealPop n={seal} broken={Math.max(broken, seal)} placement="right" className="shrink-0"><SealGlyph n={seal} state="broken" size={10} /></SealPop>
          )}
        </Frame>
      </button>
    </li>
  );
}

/** Ticks round the emblem's rim, every 15°. */
const TICKS = Array.from({ length: 24 }, (_, k) => (k * Math.PI * 2) / 24);

/** THE EMBLEM: their mark in rings that turn, in their colour. */
function Emblem({ founder: f, broken }: { founder: FounderDef; broken: number }) {
  const Icon = f.icon;
  // ITS EYE in it: under their mark while it is shut or only looking; in place of it with every seal open — and always, for It. @see emblemEye
  const eye = f.id === "it" ? { look: "tracks" as const, whole: true } : emblemEye(broken);
  return (
    <div className={twMerge("relative size-40 shrink-0 sm:size-56 max-lg:short:size-32", f.id === "model" ? "text-ai" : f.id === "it" ? "text-bad" : "text-console")}>
      <svg aria-hidden viewBox="-100 -100 200 200" className="absolute inset-0 h-full w-full overflow-visible">
        <g className="ui-spin" style={{ animationDuration: "60s" }}>
          {TICKS.map((a, k) => (
            <line key={k} x1={Math.cos(a) * 92} y1={Math.sin(a) * 92} x2={Math.cos(a) * (k % 6 ? 96 : 100)} y2={Math.sin(a) * (k % 6 ? 96 : 100)}
              stroke="currentColor" strokeOpacity={k % 6 ? 0.35 : 0.9} strokeWidth={k % 6 ? 1 : 2} />
          ))}
        </g>
        <circle r="84" fill="none" stroke="currentColor" strokeOpacity="0.9" strokeWidth="1.5" strokeDasharray="90 18 6 18" className="ui-spin ui-spin-back" style={{ animationDuration: "24s" }} />
        <circle r="72" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 5" className="ui-spin" style={{ animationDuration: "40s" }} />
        <circle r="58" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeOpacity="0.6" />
        <circle r="58" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="20 344" className="ui-spin" style={{ animationDuration: "6s" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
        {eye?.whole ? <ItEye look={eye.look} size={44} colour={IT_RED} label="It is watching" /> : <Icon stroke={1.25} aria-hidden className="size-12 sm:size-16 max-lg:short:size-10" />}
        {eye && !eye.whole && <ItEye look={eye.look} size={18} colour={IT_RED} label="An eye, in the emblem" />}
      </div>
    </div>
  );
}

/** THE FOUNDER CHOSEN, at the centre: the emblem, the name deciphering in, who they are, and the exits they have made. */
export function FounderHero({ founder: f, exits, broken = 0 }: { founder: FounderDef; exits: number; broken?: number }) {
  const aside = f.id === "model" ? modelAside(broken) : null;
  return (
    <section className="flex flex-col items-center gap-5 text-center">
      <Emblem founder={f} broken={broken} />
      <div className="flex flex-col items-center gap-1.5">
        <Text as="h2" mode="decipher" text={f.name} className={twMerge("block font-display text-3xl uppercase tracking-[0.15em] sm:text-4xl", f.id === "model" ? "text-ai" : f.id === "it" ? "text-bad" : "text-fg")} />
        <Text mode="sequence" text={f.tagline} className="text-sm text-fg-muted" />
        {aside && <ItLine text={aside.tagline} size={17} typed delay={1.2} />}
      </div>
      <div className="flex items-stretch gap-3">
        {exits > 0 && (
          <Frame kind="octagon" tone="warn" assemble="always" inner="flex flex-col items-center px-6 py-2">
            <Kicker>Exits</Kicker>
            <span className="font-display text-xl tabular-nums text-warn">{exits}</span>
          </Frame>
        )}
      </div>
    </section>
  );
}

/** THE PROFILE, beside: what they bring, the map's rule for them, and what each exit adds. */
export function FounderProfile({ founder: f, exits, broken = 0, seal }: { founder: FounderDef; exits: number; broken?: number; seal?: number }) {
  const perks = f.perks(exits).filter((p) => p !== "No perks");
  const aside = f.id === "model" ? modelAside(broken) : null;
  return (
    <Frame kind="kranox" tone={toneOf(f)} assemble="always" className="w-full" inner="flex flex-col gap-5 p-5">
      <section>
        <Kicker>Perks</Kicker>
        {perks.length
          ? <ul className="mt-2 flex flex-col gap-1.5 text-sm tabular-nums">
              {perks.map((p, i) => (
                <li key={i} className="ui-fade-in flex gap-2" style={{ animationDelay: `${150 + i * 80}ms`, animationFillMode: "backwards" }}>
                  <span aria-hidden className={f.id === "model" ? "text-ai" : "text-console"}>›</span><span><PerkText text={p} /></span>
                </li>
              ))}
            </ul>
          : <p className="mt-2 text-sm text-fg-faint">None</p>}
        {aside && <div className="mt-1.5 pl-4"><ItLine text={aside.perk} size={15} /></div>}
      </section>
      {f.rule && (
        <section>
          <Kicker className="text-info">Map rule</Kicker>
          <p className="mt-1 text-sm text-info">{f.rule}</p>
        </section>
      )}
      <section>
        <Kicker className="text-ai">Per exit · {f.scalingModifier.label}</Kicker>
        <p className="mt-1 text-sm text-ai">{f.scalingModifier.perExitDescription}</p>
      </section>
      {/* (Their own money, small beside any sponsor's cheque, and so not the headline. @see game/sponsors) */}
      <section className="flex items-baseline justify-between gap-4">
        <Kicker>Cash</Kicker>
        <span className="font-display text-sm tabular-nums text-money">${f.startingCash}</span>
      </section>
      {seal != null && (
        <section>
          <Kicker className="text-bad">Marked</Kicker>
          <InfoPop className="mt-1 w-fit" title={`Seal ${two(seal)}: ${sealOf(seal).name}`}
            trigger={<span style={{ fontFamily: TYPED, fontSize: "1rem", color: IT_RED }}>SEAL {two(seal)} · {sealOf(seal).name.toUpperCase()}</span>}>
            <span>It opened while this founder ran the company.</span>
            <span>{sealOf(seal).cost}</span>
          </InfoPop>
        </section>
      )}
      {broken >= 1 && (
        <section>
          <Kicker className="text-bad">Behind the seals · {broken} of {STAGES} open</Kicker>
          <div className="mt-2"><ForceRows broken={broken} /></div>
        </section>
      )}
      <FusedTraits founder={f.id} />
    </Frame>
  );
}
