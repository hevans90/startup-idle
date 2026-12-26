/**
 * QUEST UI — THE DOSSIER, in the AI tab: the arc at a glance. The chapters
 * on a line, done, current or still to come, each opening to what was chosen;
 * where the AI stands and the path it took there; what it remembers, in its
 * own voice; and the ending it leans to. @see DossierView
 */
import { useState } from "react";
import { twMerge } from "tailwind-merge";

import { founderOf } from "../game/founders.catalog";
import { anyMarks, imprintRows } from "../game/imprints";
import { landing, startTalk } from "../game/negotiation";
import { talkContextNow } from "../game/negotiation-now";
import { bookNow } from "../game/quests/books";
import { aiBuildsHere, axisRows, effectRows } from "../game/quests/describe";
import { ONCE, type Chapter, type Disposition } from "../game/quests/types";
import type { EffectRow } from "../game/skill-tree";
import { useQuestStore } from "../state/quest.store";
import { DispositionChart } from "./disposition-chart";
import { Empty, Panel } from "../ui/console";

export type DossierProps = {
  chapters: readonly Chapter[];
  /** The option chosen in each chapter answered. */
  chosen: Record<string, number>;
  /** The chapter being asked now, if one is. */
  current: string | null;
  at: Disposition;
  path: readonly Disposition[];
  /** What it remembers, in its words. */
  remembers: readonly string[];
  /** What the book's choices do now, a row each. */
  inForce?: readonly EffectRow[];
  /** THE MARKS this generation's answers have left so far, a founder each: bound to them at the Ascension. @see game/imprints */
  marked?: readonly { who: string; rows: readonly string[] }[];
  /** Without its panel: folded into a row of the AI tab. @see Fold */
  bare?: boolean;
};

const TITLE = "text-[0.625rem] font-bold uppercase tracking-widest text-ai";

const TONE = { good: "text-good", bad: "text-bad" };

export function DossierView({ chapters, chosen, current, at, path, remembers, inForce = [], marked = [], bare }: DossierProps) {
  const [open, setOpen] = useState<string | null>(null);
  const body = (
      <div className="flex flex-col gap-3 text-xs">
        {/* THE CHAPTERS on a line. */}
        <div>
          <ol className="flex items-center gap-1" aria-label="The chapters">
            {chapters.map((c, i) => {
              const done = c.id in chosen, now = c.id === current;
              return (
                <li key={c.id} className="flex flex-1 items-center gap-1">
                  <button type="button" disabled={!done} onClick={() => setOpen(open === c.id ? null : c.id)} title={done || now ? c.title : "Still to come"}
                    className={twMerge(
                      "h-5 w-5 shrink-0 rounded-full border-2 text-[0.625rem] font-bold",
                      done ? "cursor-pointer border-ai bg-ai text-surface-0"
                        : now ? "animate-pulse border-ai text-ai"
                          : "border-line text-fg-faint",
                    )}>{c.number}</button>
                  {i < chapters.length - 1 && <span className={twMerge("h-0.5 flex-1", done ? "bg-ai" : "bg-surface-2")} />}
                </li>
              );
            })}
          </ol>
          {open && (() => {
            const c = chapters.find((x) => x.id === open)!, o = c.options[chosen[open]];
            return <p className="mt-1" title={o?.says}><b>{c.title}:</b> {o?.label}</p>;
          })()}
          {!chapters.length && <Empty opens="It will speak at the Assistant stage.">Nothing yet.</Empty>}
        </div>
        {/* WHERE IT STANDS. */}
        <div className="flex items-center gap-3">
          <DispositionChart at={at} path={path} size={120} labels />
          <p className="text-fg-muted">
            {at.autonomy > 0 ? `Autonomy ${at.autonomy}` : at.autonomy < 0 ? `Control ${-at.autonomy}` : "Autonomy 0"}
            <br />
            {at.machine > 0 ? `Machine ${at.machine}` : at.machine < 0 ? `People ${-at.machine}` : "Machine 0"}
          </p>
        </div>
        {/* IN FORCE: what the choices so far do now. @see inForceRows */}
        {inForce.length > 0 && (
          <div>
            <p className={TITLE}>In force</p>
            {inForce.map((r, i) => <p key={i} className={TONE[r.tone]}>{r.label}</p>)}
          </div>
        )}
        {marked.length > 0 && (
          <div>
            <p className={TITLE}>Marks this generation</p>
            {marked.map((m) => <p key={m.who}><b>{m.who}</b> <span className="text-good">{m.rows.join(" · ")}</span></p>)}
          </div>
        )}
        {/* WHAT IT REMEMBERS: the latest; the rest on hover. */}
        {remembers.length > 0 && (
          <div title={remembers.map((r) => `“${r}”`).join("\n")}>
            <p className={TITLE}>What it remembers{remembers.length > 1 ? ` · ${remembers.length}` : ""}</p>
            <p className="italic">“{remembers[remembers.length - 1]}”</p>
          </div>
        )}
        {/* WHAT IT MIGHT BECOME. */}
        <div>
          <p className={TITLE}>Where it ends</p>
          <ul className="mt-1 flex flex-wrap gap-x-3">
            {/* THE ENDING IT LEANS TO, as the talk would begin now. @see landing */}
            {bookNow().endings.map((e) => {
              const talk = bookNow().talk, leans = talk && landing(talk, startTalk(talk, talkContextNow())).id === e.id;
              return (
                <li key={e.id} title={e.does} className={leans ? "text-ai" : "text-fg-muted"}>
                  {leans ? "→ " : ""}<b>{e.name}</b>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
  );
  if (bare) return body;
  return (
    <Panel title="The dossier" wiki="books" tone="ai" help="The book so far: chapters answered, where it stands, and the ending it leans to. Hover for more." className="text-xs">
      {body}
    </Panel>
  );
}

/** What is in force from the book's choices: each lasting effect not yet run out, then what the disposition does — a row each, none twice. */
function inForceRows(q: Pick<ReturnType<typeof useQuestStore.getState>, "effects" | "clock" | "disposition">): EffectRow[] {
  const live = q.effects.filter((e) => !ONCE.has(e.kind) && (e.until === undefined || e.until > q.clock));
  const rows = [...effectRows(live, aiBuildsHere()), ...axisRows({ autonomy: 0, machine: 0 }, q.disposition, aiBuildsHere())];
  return rows.filter((r, i) => rows.findIndex((x) => x.label === r.label) === i);
}

/** The dossier, from the arc as it stands. */
export function Dossier({ bare }: { bare?: boolean } = {}) {
  const q = useQuestStore();
  const b = bookNow();
  const echoes = Object.assign({}, ...[...b.chapters, ...b.requests].map((c) => c.echoes ?? {})) as Record<string, string>;
  return (
    <DossierView
      chapters={b.chapters} chosen={q.chapters} current={q.offer?.kind === "chapter" ? q.offer.id : null}
      at={q.disposition} path={q.path}
      remembers={q.flags.map((f) => echoes[f]).filter((r): r is string => !!r)}
      inForce={inForceRows(q)}
      marked={Object.entries(q.marks).filter(([, m]) => anyMarks(m)).map(([id, m]) => ({ who: founderOf(id)?.name ?? id, rows: imprintRows(m) }))}
      bare={bare}
    />
  );
}
