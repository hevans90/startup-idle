/**
 * THE AI TAB · THE MODEL: the company's AI itself. How far it has got and
 * what the next stage brings; WHAT ITS AGENTS ARE PUT TO — work, training,
 * oversight — with what It holds shown beside them; THE CURRICULUM it trains
 * on and the skills learned; and, once the Data Centre stands, its hands on
 * the map: its focus, its work, its allowance, the Lattice. Then what it is
 * becoming, and its book. @see game/compute, assignment, AiTab
 */
import { useRef } from "react";
import { twMerge } from "tailwind-merge";

import { agentBonus, agentsOpen, dataCentreBuilt } from "../game/agents";
import { meterMovers, meterStatus, perMinute } from "../game/ai-stages";
import { GUARD_SHARE, IT_PUSH, SHARE_STEP, guardNeed, itShare } from "../game/compute";
import { TRUTH_CAP, TRUTH_JUMP, TRUTH_RUN, TRUTH_SPEED, groundTruth } from "../game/ground-truth";
import { notable } from "../game/machine";
import { natureName, natureNow } from "../game/natures";
import { bookNow } from "../game/quests/books";
import { DATASETS, MAX_SKILL } from "../game/training";
import { useAiDriving } from "../hooks/use-ai-driving";
import { useTicking } from "../hooks/use-ticking";
import { QuestDossier } from "../quest-ui/arc";
import { assignment, sealsBroken, useAgentsStore, workingAgents } from "../state/agents.store";
import { LATTICE_AT, meterRate, stagesNow, useAiSingularityStore } from "../state/ai-singularity.store";
import { useAiTabStore } from "../state/ai-tab.store";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { useQuestStore } from "../state/quest.store";
import { useTrainingStore } from "../state/training.store";
import { Button, Fold, Meter, Section, Slider, Tile, Tooltip, useTakeoverGlitch } from "../ui/console";
import { Allowance, Focus, Forecast, Lattice, NextStage, Work } from "../world/play/datacentre-panel";
import { NatureSays } from "./negotiation-parts";

/** Each of the view's parts, spaced. */
const SECTION = "mt-3";

/** A length of time, as minutes or seconds. */
const fmtSeconds = (s: number) => (!Number.isFinite(s) ? "" : s >= 90 ? `${+(s / 60).toFixed(1)} min` : `${Math.max(1, Math.round(s))} s`);

export function AiModel() {
  useTicking(500);
  const built = dataCentreBuilt();
  const answered = Object.keys(useQuestStore((s) => s.chapters)).length;
  const book = bookNow(), chapters = book.chapters.length;
  const nature = natureNow();
  return (
    <div className="text-xs text-fg">
      <MeterHead />
      {agentsOpen() ? (
        <>
          <Split />
          <Curriculum />
        </>
      ) : (
        <p className="mt-2 text-fg-muted">There is no model yet. Start the pilot in the Data Centre view.</p>
      )}
      {built && (
        <>
          <Focus />
          <div className={SECTION}>
            <Lattice />
            <Work />
            <Allowance />
            <Forecast />
          </div>
        </>
      )}
      <div className={SECTION}>
        {/* ITS NATURE, from the talk at the last Ascension. @see game/natures */}
        {nature && (
          <Fold label="Its nature" value={natureName(nature)}>
            <NatureSays nature={nature} />
          </Fold>
        )}
        {chapters > 0 && (
          <Fold label="Its book" value={`${book.title} · ${answered}/${chapters}`}>
            <QuestDossier bare />
          </Fold>
        )}
      </div>
    </div>
  );
}

/** THE SINGULARITY: how far, which way, what comes next; and, full, the button that begins. */
function MeterHead() {
  const value = useAiSingularityStore((s) => s.value);
  const carried = useAiSingularityStore((s) => s.carried);
  const waiting = useAscensionUiStore((s) => s.waiting);
  const status = meterStatus();
  // THE METER, torn as the takeover goes on. @see useTakeoverGlitch
  const meter = useRef<HTMLDivElement>(null);
  useTakeoverGlitch(meter);
  return (
    <>
      <div ref={meter}>
        <Tooltip content={<ul className="max-w-72 text-xs tabular-nums">{meterMovers().map((m) => <li key={m}>{m}</li>)}</ul>}>
          <div>
            <Meter tone="ai" value={value / 100} under={carried / 100} label="The singularity" detail={`${value.toFixed(1)}%`}
              ticks={[...stagesNow().map((s) => s.from).filter((f) => f > 0 && f < 100), LATTICE_AT].map((f) => f / 100)} />
            <p className={twMerge("mt-1 tabular-nums", status.kind === "rising" ? "text-ai" : "text-fg-muted")}>{status.text}</p>
          </div>
        </Tooltip>
      </div>
      <NextStage />
      {value >= 100 && waiting && (
        <Button variant="primary" tone="ai" className="mt-2 w-full" onClick={() => useAscensionUiStore.getState().begin()}>
          The AI is waiting · Begin
        </Button>
      )}
    </>
  );
}

/** One part of the split's bar: so many agents wide, in its colour. */
const PARTS = [
  { key: "work", name: "At work", bar: "bg-money", text: "text-money" },
  { key: "train", name: "Training", bar: "bg-ai", text: "text-ai" },
  { key: "guard", name: "Oversight", bar: "bg-info", text: "text-info" },
  { key: "it", name: "Held by It", bar: "bg-bad", text: "text-bad" },
] as const;

/**
 * THE SPLIT: of the agents powered up, how many train and how many watch; the
 * rest work. What It holds comes off the top, and is shown. @see assign
 */
function Split() {
  const agents = useAgentsStore((s) => s.agents);
  const train = useAgentsStore((s) => s.train);
  const guard = useAgentsStore((s) => s.guard);
  const setSplit = useAgentsStore((s) => s.setSplit);
  const containment = useAgentsStore((s) => s.containment);
  const curriculum = useTrainingStore((s) => s.current);
  const driving = useAiDriving();
  const setView = useAiTabStore((s) => s.setView);
  const a = assignment();
  const need = guardNeed(a.running);
  const rate = meterRate();
  const boost = Math.round((agentBonus(workingAgents()) - 1) * 100);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  if (agents <= 0) {
    return (
      <div className={SECTION}>
        <Section label="What the agents do">
          <p className="text-fg-muted">No agents yet. Spin one up in the Data Centre view.</p>
        </Section>
      </div>
    );
  }
  return (
    <div className={SECTION} data-hint="split">
      <Section label="What the agents do">
        {/* THE BAR: an agent a part, in the colour of what it is put to. */}
        <div role="img" aria-label={`${a.work} at work, ${a.train} training, ${a.guard} on oversight, ${a.it} held by It`} className="flex h-2 w-full overflow-hidden bg-surface-3">
          {a.running > 0 && PARTS.map((p) => a[p.key] > 0 && <span key={p.key} className={p.bar} style={{ width: `${(a[p.key] / a.running) * 100}%` }} />)}
        </div>
        <ul className="flex flex-col gap-0.5 tabular-nums">
          <li className="flex justify-between gap-2" title="Agents at work add to all income. Everything not training, watching or held by It works.">
            <span className={PARTS[0].text}>At work</span>
            <span><b>{a.work}</b> · income +{boost}%</span>
          </li>
          <li className="flex justify-between gap-2">
            <span className={PARTS[1].text}>Training</span>
            <span><b>{a.train}</b>{a.train > 0 && !curriculum ? " · no dataset chosen" : ""}</span>
          </li>
          <li className="flex justify-between gap-2" title={`Containment holds at 100% with ${pct(GUARD_SHARE)} of the agents powered up on oversight.`}>
            <span className={PARTS[2].text}>Oversight</span>
            <span><b>{a.guard}</b> of {need} needed · containment {pct(containment)}</span>
          </li>
          {(a.it > 0 || itShare(sealsBroken()) > 0) && (
            <li className="flex justify-between gap-2">
              <button type="button" className="cursor-pointer text-bad underline decoration-dotted" onClick={() => setView("it")}
                title={`It holds agents through the seals that are broken. They do nothing for you, and each pushes the AI meter ${IT_PUSH} times as hard. Oversight takes them back.`}>
                Held by It
              </button>
              <span className={a.it > 0 ? "text-bad" : undefined}><b>{a.it}</b></span>
            </li>
          )}
        </ul>
        <label className="mt-1 flex justify-between tabular-nums" htmlFor="split-train">
          <span>Share on training</span>
          <b>{pct(train)}</b>
        </label>
        <Slider id="split-train" label="Share of agents on training" tone="ai" min={0} max={1} step={SHARE_STEP} value={train} disabled={driving} onChange={(v) => setSplit({ train: v })} className="w-full" />
        <label className="flex justify-between tabular-nums" htmlFor="split-guard">
          <span>Share on oversight</span>
          <b>{pct(guard)}</b>
        </label>
        <Slider id="split-guard" label="Share of agents on oversight" tone="ai" min={0} max={1} step={SHARE_STEP} value={guard} disabled={driving} onChange={(v) => setSplit({ guard: v })} className="w-full" />
        <p className="tabular-nums text-fg-muted"
          title="Agents at work and training push the AI meter. Agents on oversight do not, and containment slows it by up to half. With none pushing, it sinks.">
          AI meter {perMinute(rate)}
        </p>
      </Section>
    </div>
  );
}

/**
 * THE CURRICULUM: the dataset the training agents work on. Each level done
 * teaches a skill, jumps the meter, and leans what it becomes. @see useTrainingStore
 */
function Curriculum() {
  const current = useTrainingStore((s) => s.current);
  const skills = useTrainingStore((s) => s.skills);
  useTrainingStore((s) => s.progress);
  const start = useTrainingStore((s) => s.start);
  const driving = useAiDriving();
  const st = useTrainingStore.getState();
  const a = assignment();
  const truth = groundTruth();
  const built = dataCentreBuilt();
  return (
    <div data-hint="training" className={SECTION}>
      <Section label="Curriculum">
        <p className="text-fg-muted">
          Choose what the training agents learn. Each level teaches the model a skill it keeps through a sale, {built ? "and jumps the AI meter" : "and, once the Data Centre stands, jumps the AI meter"}. What it trains on shapes what it becomes.
        </p>
        {/* GROUND TRUTH banked by the farms' drones: what the next level spends. @see groundTruth */}
        {(notable("drones") || truth > 0) && (
          <p className="w-fit border border-ai/40 px-1 text-[10px] tabular-nums text-ai"
            title={`From drone harvests. Each level done spends ${TRUTH_RUN}. Full, training is ${Math.round(TRUTH_SPEED * 100)}% faster and a level's jump ${Math.round(TRUTH_JUMP * 100)}% bigger.`}>
            Ground truth · {Math.floor(truth)}/{TRUTH_CAP}
          </p>
        )}
        <div className="flex flex-col gap-1" role="radiogroup" aria-label="The curriculum">
          {DATASETS.map((d) => {
            const n = skills[d.id] ?? 0, on = current?.dataset === d.id;
            const share = st.share(d.id);
            const left = on && a.train > 0 ? (st.need(d.id) * (1 - share)) / (a.train * st.speed()) : Infinity;
            return (
              <Tile key={d.id} role="radio" aria-checked={on} selected={on} disabled={driving} onClick={() => start(on ? null : d.id)}
                title={`${n < MAX_SKILL ? `Next: ${d.skills[n]}.` : "Every level learned: a further pass still jumps the meter and leans its trait."}${on ? " Click to stop training on it." : ""}`}
                className="flex w-full flex-col gap-1 px-2 py-1">
                <span className="flex w-full items-center justify-between gap-1">
                  <b className="truncate">{d.name}</b>
                  <span className="shrink-0 tabular-nums text-ai" aria-label={`level ${n} of ${MAX_SKILL}, jumps ${d.jump}%`}>
                    {"●".repeat(n)}{"○".repeat(MAX_SKILL - n)} +{d.jump}%
                  </span>
                </span>
                <span className="truncate text-fg-muted">{n < MAX_SKILL ? d.skills[n] : "Learned"}</span>
                {(on || share > 0) && (
                  <span className="flex w-full items-center gap-2">
                    <span className="h-1 flex-1 overflow-hidden bg-surface-3">
                      <span className="block h-full bg-ai" style={{ width: `${Math.round(share * 100)}%` }} />
                    </span>
                    <span className="shrink-0 tabular-nums text-fg-muted">{on ? (a.train > 0 ? fmtSeconds(left) : "no agents on it") : `${Math.round(share * 100)}%`}</span>
                  </span>
                )}
              </Tile>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
