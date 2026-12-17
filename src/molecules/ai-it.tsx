/**
 * THE AI TAB · IT: what is behind the seals, seen from inside a run. How well
 * it is CONTAINED — built by the agents on oversight — and what that is worth;
 * the agents it HOLDS through the seals already broken; what the AI will ask
 * for at the end of this run, and what you would bring to the fight; and the
 * ten seals as they stand, only the broken and the next of them readable.
 * In the terminal's face, as the seals are on the start screen. With the
 * horror off there is no It: the view is oversight alone.
 * @see game/compute, home/seals, SealColumn, SealAsk
 */
import { twMerge } from "tailwind-merge";

import { aftermathLines } from "../game/breach-talk";
import { CONTAIN_SECONDS, FIGHT_TIME, FIREWALL_AT, GUARD_SHARE, IT_PUSH, IT_SHARE, METER_GUARD, containTarget, guardNeed, itShare } from "../game/compute";
import { fightOf } from "../game/seal-fight";
import { STAGES } from "../home/breach-art";
import { breachCount, useHorrorOff } from "../home/breaches";
import { aftermathNow, SEALS, askedThisRun, heldGives, heldTimes, nextSeal, offerOf, redacted, sealEffects, sealReadable, sealState, type SealState } from "../home/seals";
import { useTicking } from "../hooks/use-ticking";
import { assignment, sealsBroken, useAgentsStore } from "../state/agents.store";
import { useAiTabStore } from "../state/ai-tab.store";
import { Button, Meter, Section } from "../ui/console";

/** Each of the view's parts, spaced. */
const SECTION = "mt-3";

/** The face it is typed in: the terminal's, as on the start screen. @see SealColumn */
const TYPED = "'VT323', 'Share Tech Mono', Consolas, monospace";
const IN_FORCE: Record<SealState, string> = { intact: "Sealed", next: "Not in force", held: "Half in force", broken: "In force" };
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function AiIt() {
  useTicking(500);
  const off = useHorrorOff();
  const containment = useAgentsStore((s) => s.containment);
  const setView = useAiTabStore((s) => s.setView);
  const a = assignment();
  const need = guardNeed(a.running), target = containTarget(a.guard, a.running);
  const trend = a.running <= 0 ? "No agents are powered up." : target > containment + 1e-6 ? "Rising." : target < containment - 1e-6 ? "Falling." : "Holding.";
  // (Counted as the game counts them: none with the horror off. The start screen's own count is `breachCount`.)
  const broken = sealsBroken(), known = breachCount() >= 1 && !off;
  const after = aftermathNow(), share = itShare(broken, after.it);
  const left = aftermathLines({ ...after, weights: 0 });
  const n = off ? null : nextSeal(), held = heldTimes();
  const fight = n ? fightOf(n, held, sealEffects(), containment) : null;
  return (
    <div className="text-fg" style={{ fontFamily: TYPED, fontSize: 16, lineHeight: 1.15 }} data-hint="it">
      {!off && (
        <p className="uppercase tracking-widest" style={{ color: known ? "var(--ui-bad)" : "var(--ui-fg-faint)" }}>
          {known ? (broken >= STAGES ? "It is out." : `It is behind ${STAGES - broken} of ${STAGES} seals.`) : <span role="img" aria-label="Redacted">{redacted("It is behind ten seals.")}</span>}
        </p>
      )}

      <div className={off ? undefined : SECTION}>
        <Section label="Containment">
          <Meter tone="info" value={containment} label={`${a.guard} of ${need} agents on oversight`} detail={pct(containment)} />
          <p className="text-fg-muted">
            {trend} It takes {pct(GUARD_SHARE)} of the agents powered up to hold it at 100%, and {CONTAIN_SECONDS} seconds to build from nothing. A sale starts it again.
          </p>
          <ul className="flex flex-col gap-0.5">
            <li>The AI meter rises {pct(METER_GUARD * containment)} slower. At 100%: {pct(METER_GUARD)}.</li>
            {!off && <li>It holds {pct(containment)} fewer of your agents.</li>}
            {!off && <li>A seal fight has {pct(FIGHT_TIME.least + (FIGHT_TIME.most - FIGHT_TIME.least) * containment - 1).replace("-", "−")} time{containment >= FIREWALL_AT ? ", and one more firewall" : `. From ${pct(FIREWALL_AT)}, one more firewall`}.</li>}
          </ul>
          <Button size="sm" className="w-fit" onClick={() => setView("model")}>Set oversight in The Model</Button>
        </Section>
      </div>

      {!off && (
        <div className={SECTION}>
          <Section label="What it holds">
            {share > 0 ? (
              <>
                <p className={a.it > 0 ? "text-bad" : undefined}>It holds {a.it} of your {a.running} agents powered up.</p>
                <p className="text-fg-muted">
                  It is through {broken} seals. Each one after the first gives it {pct(IT_SHARE)} of your agents: {pct(share)} now, less what is contained.
                  Its agents earn you nothing, and each pushes the AI meter {IT_PUSH} times as hard.
                </p>
              </>
            ) : (
              <p className="text-fg-muted">
                None of your agents. Each seal broken after the first gives it {pct(IT_SHARE)} of the agents powered up, unless they are contained.
              </p>
            )}
            {/* WHAT THE LAST SEAL BROKEN LEFT BEHIND, by what was said to it as it went. @see game/breach-talk */}
            {left.length > 0 && <p data-it-aftermath className="mt-1">Left behind by the last seal broken, until the next is answered: {left.join(" ")}</p>}
          </Section>
        </div>
      )}

      {!off && n != null && fight && (
        <div className={SECTION}>
          <Section label="The next ask">
            {askedThisRun() ? (
              <p className="text-fg-muted">It has asked this run. It asks again at the end of the next one.</p>
            ) : n >= STAGES ? (
              <p>The last seal is not asked for. At 100% you fight for it.</p>
            ) : (
              <>
                <p>At 100% the AI asks for seal {String(n).padStart(2, "0")}{known ? <>: <span className="uppercase text-ai">{SEALS[n - 1].name}</span></> : null}.{held > 0 ? ` You have held it ${held === 1 ? "once" : `${held} times`}.` : ""}</p>
                <p className="text-fg-muted">Approve, and it is broken for good: {pct(offerOf(n, held))} more Weights at this Ascension, and what it gives and costs in every run after. Refuse, and you fight for it.</p>
              </>
            )}
            <p>If you fight now: {fight.seconds} seconds and {fight.firewalls} firewall{fight.firewalls === 1 ? "" : "s"}, as containment stands.</p>
          </Section>
        </div>
      )}

      {!off && (
        <div className={SECTION}>
          <Section label="The seals">
            <ol className="flex flex-col gap-1.5">
              {SEALS.map((seal) => {
                const state = sealState(seal.n), named = known && sealReadable(seal.n);
                const ink = !named ? "var(--ui-fg-faint)" : state === "broken" ? "var(--ui-bad)" : state === "next" ? "var(--ui-ai)" : "var(--ui-console)";
                if (!named) {
                  return (
                    <li key={seal.n} className="flex gap-2 opacity-50" aria-label={`Seal ${seal.n}: redacted`}>
                      <span className="tabular-nums" style={{ color: ink }}>{String(seal.n).padStart(2, "0")}</span>
                      <span aria-hidden className="truncate">{redacted(seal.name)}</span>
                    </li>
                  );
                }
                return (
                  <li key={seal.n} className="flex gap-2">
                    <span className="tabular-nums" style={{ color: ink }}>{String(seal.n).padStart(2, "0")}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="uppercase" style={{ color: ink }}>{seal.name} <span className="opacity-70">-- {IN_FORCE[state]}</span></span>
                      <span className={twMerge(state === "next" ? "text-ai" : "text-fg-muted")}>
                        {state === "held" ? heldGives(seal.n) : seal.benefit || "Nothing."}
                      </span>
                      {/* ITS COST: said once it is broken; barred while it is only asked for; not in force while held. */}
                      {seal.cost && (state === "broken"
                        ? <span className="text-bad">{seal.cost}</span>
                        : state === "next" ? <span role="img" aria-label="Its cost: redacted" className="truncate text-bad opacity-60">{redacted(seal.cost)}</span> : null)}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Section>
        </div>
      )}
    </div>
  );
}
