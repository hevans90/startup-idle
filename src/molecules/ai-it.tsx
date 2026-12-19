/**
 * THE AI TAB · IT: what is behind the seals, seen from inside a run. How well
 * it is CONTAINED — built by the agents on oversight — and what that is worth;
 * the agents it HOLDS through the seals already broken; what the AI will ask
 * for at the end of this run, and what you would bring to the fight; and the
 * ten seals as they stand, only the broken and the next of them readable.
 * Its own words — where it stands, the seals — in the terminal's face, as on
 * the start screen; the panels in the UI's own. With the
 * horror off there is no It: the view is oversight alone.
 * @see game/compute, home/seals, SealColumn, SealAsk
 */
import type { ReactNode } from "react";

import { aftermathLines } from "../game/breach-talk";
import { CONTAIN_SECONDS, FIGHT_TIME, FIREWALL_AT, GUARD_SHARE, IT_PUSH, IT_SHARE, METER_GUARD, containTarget, guardNeed, itShare } from "../game/compute";
import { fightOf } from "../game/seal-fight";
import { STAGES } from "../home/breach-art";
import { breachCount, useHorrorOff } from "../home/breaches";
import { aftermathNow, SEALS, askedThisRun, heldGives, heldTimes, nextSeal, offerOf, redacted, sealEffects, sealReadable, sealState, type SealState } from "../home/seals";
import { useTicking } from "../hooks/use-ticking";
import { assignment, sealsBroken, useAgentsStore } from "../state/agents.store";
import { useAiTabStore } from "../state/ai-tab.store";
import { Button, EntityGlitch, Label, Meter, Panel, entityGlitch } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { Row, Rows } from "./ai-parts";

/** The face it is typed in: the terminal's, as on the start screen. @see SealColumn */
const TYPED = "'VT323', 'Share Tech Mono', Consolas, monospace";
const FACE = { fontFamily: TYPED, fontSize: 16, lineHeight: 1.15 } as const;
/** What a "?" or a row's popover says: the company's own words, in the UI's face. */
const Typed = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-1.5">{children}</div>;
/** What a seal's popover says, in its face: it is drawn outside the list, so it is told. */
const Said = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-1.5" style={FACE}>{children}</div>;

const IN_FORCE: Record<SealState, string> = { intact: "Sealed", next: "Not in force", held: "Half in force", broken: "In force" };
const pct = (n: number) => `${Math.round(n * 100)}%`;
const signed = (n: number) => { const r = Math.round(n * 100); return `${r < 0 ? "−" : r > 0 ? "+" : ""}${Math.abs(r)}%`; };

/**
 * A PART OF ITS VIEW NOT YET TO BE READ — before the first seal is broken, all
 * of them: its shape kept, a bar for every word, and it showing through.
 * @see redacted, entityGlitch
 */
function Veiled({ title, rows }: { title: string; rows: readonly (readonly [string, string])[] }) {
  return (
    <EntityGlitch {...entityGlitch(0, STAGES)} every={5}>
      <div role="img" aria-label="Redacted" className="opacity-60">
        <Panel title={redacted(title)} tone="bad">
          <Rows>
            {rows.map(([label, value]) => <Row key={label} label={redacted(label)} value={redacted(value)} labelClass="text-fg-faint" valueClass="text-fg-faint" />)}
          </Rows>
        </Panel>
      </div>
    </EntityGlitch>
  );
}

export function AiIt() {
  useTicking(500);
  const off = useHorrorOff();
  const containment = useAgentsStore((s) => s.containment);
  const setView = useAiTabStore((s) => s.setView);
  const a = assignment();
  const need = guardNeed(a.running), target = containTarget(a.guard, a.running);
  const trend = a.running <= 0 ? "No agents powered up" : target > containment + 1e-6 ? "Rising" : target < containment - 1e-6 ? "Falling" : "Holding";
  // (Counted as the game counts them: none with the horror off. The start screen's own count is `breachCount`.)
  const broken = sealsBroken(), known = breachCount() >= 1 && !off;
  const after = aftermathNow(), share = itShare(broken, after.it);
  const left = aftermathLines({ ...after, weights: 0 });
  const n = off ? null : nextSeal(), held = heldTimes();
  const fight = n ? fightOf(n, held, sealEffects(), containment) : null;
  const time = FIGHT_TIME.least + (FIGHT_TIME.most - FIGHT_TIME.least) * containment - 1;
  return (
    <div className="flex flex-col gap-3 text-xs text-fg" data-hint="it">
      {!off && (
        // (Where it stands, and it shows through: typed over and struck out now and then, harder with each seal gone. @see entityGlitch)
        <EntityGlitch {...entityGlitch(broken, STAGES)}>
          <p className="uppercase tracking-widest" style={{ ...FACE, color: known ? "var(--ui-bad)" : "var(--ui-fg-faint)" }}>
            {known ? (broken >= STAGES ? "It is out." : `It is behind ${STAGES - broken} of ${STAGES} seals.`) : <span role="img" aria-label="Redacted">{redacted("It is behind ten seals.")}</span>}
          </p>
        </EntityGlitch>
      )}

      <Panel title="Containment" tone="info"
        help={<Typed>It is built by the agents on oversight: {pct(GUARD_SHARE)} of the agents powered up hold it at 100%. It takes {CONTAIN_SECONDS} seconds to build from nothing, and a sale starts it again.</Typed>}
        controls={<Button size="sm" variant="quiet" onClick={() => setView("model")} title="Oversight is set in The Model">Set oversight</Button>}>
        <Meter tone="info" value={containment} label={`${a.guard} of ${need} agents on oversight`} detail={pct(containment)} />
        <Rows>
          <Row label="Trend" value={trend} />
          <Row label="AI meter" value={`${signed(-METER_GUARD * containment)} speed`}
            help={<Typed><p>Containment slows the AI meter. At 100%: {pct(METER_GUARD)} slower.</p></Typed>} />
          {!off && <Row label="Agents It holds" value={signed(-containment)} help={<Typed><p>What is contained, It cannot hold.</p></Typed>} />}
          {!off && (
            <Row label="Seal fight" value={`${signed(time)} time${containment >= FIREWALL_AT ? " · +1 firewall" : ""}`}
              help={<Typed><p>More containment, more time in a fight for a seal. From {pct(FIREWALL_AT)}, one more firewall.</p></Typed>} />
          )}
        </Rows>
      </Panel>

      {!off && !known && <Veiled title="What it holds" rows={[["Agents held", "0 of 16"], ["Seals broken", "0 of 10"], ["Its share", "None"]]} />}
      {!off && known && (
        <Panel title="What it holds" tone="bad"
          help={<Typed>Each seal broken after the first gives it {pct(IT_SHARE)} of the agents powered up, less what is contained. Its agents earn you nothing, and each pushes the AI meter {IT_PUSH} times as hard.</Typed>}>
          <Rows>
            <Row label="Agents held" value={`${a.it} of ${a.running}`} valueClass={a.it > 0 ? "text-bad" : undefined} />
            <Row label="Seals broken" value={`${broken} of ${STAGES}`} />
            <Row label="Its share" value={share > 0 ? pct(share) : "None"} />
            {/* WHAT THE LAST SEAL BROKEN LEFT BEHIND, by what was said to it as it went. @see game/breach-talk */}
            {left.length > 0 && (
              <div data-it-aftermath>
                <Row label="Left behind" value={`${left.length} · until the next seal`}
                  help={<Typed>{left.map((l) => <p key={l}>{l}</p>)}<p>It lasts until the next seal is answered.</p></Typed>} />
              </div>
            )}
          </Rows>
        </Panel>
      )}

      {!off && !known && <Veiled title="The next ask" rows={[["Asks for", "01 Always allow"], ["If approved", "+50% Weights"], ["If fought now", "120 s · 3 firewalls"]]} />}
      {!off && known && n != null && fight && (
        <Panel title="The next ask" tone="ai"
          help={<Typed>At 100% the AI asks for the next seal. Approve, and it is broken for good: more Weights at this Ascension, and what it gives and costs in every run after. Refuse, and you fight for it.</Typed>}>
          <Rows>
            {askedThisRun() ? (
              <Row label="This run" value="Asked already" />
            ) : n >= STAGES ? (
              <Row label={`Seal ${STAGES}`} value="Not asked for: fought for" />
            ) : (
              <>
                <Row label="Asks for" valueClass="uppercase text-ai" value={`${String(n).padStart(2, "0")}${known ? ` ${SEALS[n - 1].name}` : ""}`} />
                {held > 0 && <Row label="Held by you" value={held === 1 ? "Once" : `${held} times`} />}
                <Row label="If approved" value={`+${pct(offerOf(n, held))} Weights`} valueClass="text-good" />
              </>
            )}
            <Row label="If fought now" value={`${fight.seconds} s · ${fight.firewalls} firewall${fight.firewalls === 1 ? "" : "s"}`} />
          </Rows>
        </Panel>
      )}

      {!off && (
        <Panel title="The seals" tone="bad" help={<Typed>Ten seals. A broken one is in force in every run; one you have held is half in force. Hover a seal for what it gives and costs.</Typed>}>
          <ol className="flex flex-col divide-y divide-line-quiet" style={FACE}>
            {SEALS.map((seal) => {
              const state = sealState(seal.n), named = known && sealReadable(seal.n);
              const ink = !named ? "var(--ui-fg-faint)" : state === "broken" ? "var(--ui-bad)" : state === "next" ? "var(--ui-ai)" : "var(--ui-console)";
              const no = String(seal.n).padStart(2, "0");
              if (!named) {
                return (
                  <li key={seal.n} className="py-1 opacity-50" aria-label={`Seal ${seal.n}: redacted`}>
                    {/* (Showing through, each in its own time: the nearer the seals broken have come to it, the harder.) */}
                    <EntityGlitch {...entityGlitch(broken, STAGES)} every={4 + ((seal.n * 7) % 9)} className="flex gap-2">
                      <span className="tabular-nums" style={{ color: ink }}>{no}</span>
                      <span aria-hidden className="truncate">{redacted(seal.name)}</span>
                    </EntityGlitch>
                  </li>
                );
              }
              return (
                <li key={seal.n} className="py-1">
                  <InfoPop title={<span style={{ fontFamily: TYPED, fontSize: 15 }}>{no} {seal.name}</span>} placement="right" className="w-full justify-between gap-2"
                    trigger={(
                      <>
                        <span className="flex min-w-0 gap-2">
                          <span className="tabular-nums" style={{ color: ink }}>{no}</span>
                          <span className="truncate uppercase" style={{ color: ink }}>{seal.name}</span>
                        </span>
                        <span className="shrink-0 opacity-70" style={{ color: ink }}>{IN_FORCE[state]}</span>
                      </>
                    )}>
                    <Said>
                      <div className="flex flex-col">
                        <Label>Gives</Label>
                        <span className="text-fg">{state === "held" ? heldGives(seal.n) : seal.benefit || "Nothing."}</span>
                      </div>
                      {/* ITS COST: said once it is broken; barred while it is only asked for; not in force while held. */}
                      {seal.cost && state !== "held" && state !== "intact" && (
                        <div className="flex flex-col">
                          <Label>Costs</Label>
                          {state === "broken"
                            ? <span className="text-bad">{seal.cost}</span>
                            : <span role="img" aria-label="Its cost: redacted" className="break-all text-bad opacity-60">{redacted(seal.cost)}</span>}
                        </div>
                      )}
                    </Said>
                  </InfoPop>
                </li>
              );
            })}
          </ol>
        </Panel>
      )}
    </div>
  );
}
