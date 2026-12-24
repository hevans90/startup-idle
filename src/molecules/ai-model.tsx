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
import { GUARD_SHARE, IT_PUSH, SHARE_STEP, itShare } from "../game/compute";
import { TRUTH_CAP, TRUTH_JUMP, TRUTH_RUN, TRUTH_SPEED, groundTruth } from "../game/ground-truth";
import { notable } from "../game/machine";
import { natureName, natureNow } from "../game/natures";
import { bookNow } from "../game/quests/books";
import { DATASETS, MAX_SKILL } from "../game/training";
import { useAiDriving } from "../hooks/use-ai-driving";
import { useTicking } from "../hooks/use-ticking";
import { QuestDossier } from "../quest-ui/arc";
import { assignment, guardNeedNow, sealsBroken, useAgentsStore, workingAgents } from "../state/agents.store";
import { LATTICE_AT, meterRate, stageOf, stagesNow, useAiSingularityStore } from "../state/ai-singularity.store";
import { useAiTabStore } from "../state/ai-tab.store";
import { canBegin, useAscensionUiStore } from "../state/ascension-ui.store";
import { useQuestStore } from "../state/quest.store";
import { useTrainingStore } from "../state/training.store";
import { useFounderStore } from "../state/founder.store";
import { Button, Empty, Fold, Meter, Panel, PopGroup, PopRow, Slider, Tile, Tooltip, useTakeoverGlitch } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { Allowance, Focus, Forecast, Lattice, NextStage, Work } from "../world/play/datacentre-panel";
import { Folds, Row, Rows } from "./ai-parts";
import { NatureSays } from "./negotiation-parts";

/** A length of time, as minutes or seconds. */
const fmtSeconds = (s: number) => (!Number.isFinite(s) ? "" : s >= 90 ? `${+(s / 60).toFixed(1)} min` : `${Math.max(1, Math.round(s))} s`);

export function AiModel() {
  useTicking(500);
  const built = dataCentreBuilt();
  const answered = Object.keys(useQuestStore((s) => s.chapters)).length;
  const founder = useFounderStore((s) => s.selectedFounderId);
  const book = bookNow(), chapters = book.chapters.length;
  const nature = natureNow();
  return (
    <div className="flex flex-col gap-3 text-xs text-fg">
      <Panel title="AI meter" wiki="ai-meter" tone="ai" help="How far the company's AI has come. At 100% it is ready for the Ascension. Hover the meter for what moves it, and the next stage for what it brings and takes.">
        <MeterHead />
      </Panel>
      {agentsOpen() ? (
        <>
          <Split />
          <Curriculum />
        </>
      ) : (
        <Empty opens="Start the pilot in the Data Centre view.">There is no model yet.</Empty>
      )}
      {/* ITS HANDS ON THE MAP. (The Model's own runs are AI mode's. @see AiAtWork) */}
      {built && founder !== "model" && (
        <Panel title="On the map" wiki="ai-buildings" tone="ai" help="What the company's AI works at on the map, what it may spend on it, and what it is doing now.">
          <Focus />
          <Folds>
            <Lattice />
            <Work />
            <Allowance />
          </Folds>
        </Panel>
      )}
      {(built || nature || chapters > 0) && (
        <Panel title="What it is becoming" wiki="traits" tone="ai" help="The trait it will likely take at the Ascension, from how you run and train it; its nature, from the talk at the last one; and its book.">
          <Folds>
            {built && <Forecast />}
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
          </Folds>
        </Panel>
      )}
    </div>
  );
}

/** THE AI METER: how far, which way, what comes next; and, full, the button that begins. */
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
            <Meter tone="ai" value={value / 100} under={carried / 100} label={stageOf(value).name} detail={`${value.toFixed(1)}%`}
              ticks={[...stagesNow().map((s) => s.from).filter((f) => f > 0 && f < 100), LATTICE_AT].map((f) => f / 100)} />
            <p className={twMerge("mt-1 tabular-nums", status.kind === "rising" ? "text-ai" : "text-fg-muted")}>{status.text}</p>
          </div>
        </Tooltip>
      </div>
      <NextStage />
      {/* (Asleep, there is nothing to begin: the button stands, and says what it wants. @see canBegin) */}
      {value >= 100 && waiting && (
        <Button variant="primary" tone="ai" className="mt-2 w-full" disabled={canBegin() !== "now"} onClick={() => useAscensionUiStore.getState().begin()}>
          {canBegin() === "now" ? "The AI is waiting · Begin" : "Asleep · needs a Data Centre"}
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
  const need = guardNeedNow();
  const rate = meterRate();
  // (Before the Data Centre there is nothing to watch: no meter moving, and It not in the machine.)
  const watching = dataCentreBuilt();
  const boost = Math.round((agentBonus(workingAgents()) - 1) * 100);
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const help = "Of the agents powered up: some train, some watch, and the rest work. What It holds comes off the top.";
  if (agents <= 0) {
    return (
      <Panel title="What the agents do" hint="split" tone="ai" help={help}>
        <Empty opens="Spin one up in the Data Centre view.">No agents yet.</Empty>
      </Panel>
    );
  }
  return (
    <Panel title="What the agents do" hint="split" tone="ai" help={help}>
      {/* THE BAR: an agent a part, in the colour of what it is put to. */}
      <div role="img" aria-label={`${a.work} at work, ${a.train} training, ${a.guard} on oversight, ${a.it} held by It`} className="flex h-2 w-full overflow-hidden bg-surface-3">
        {a.running > 0 && PARTS.map((p) => a[p.key] > 0 && <span key={p.key} className={p.bar} style={{ width: `${(a[p.key] / a.running) * 100}%` }} />)}
      </div>
      <Rows>
        <Row label="At work" labelClass={PARTS[0].text} value={<><b>{a.work}</b> · income +{boost}%</>}
          help={<p>Agents at work add to all income. Every agent not training, watching or held by It works.</p>} />
        <Row label="Training" labelClass={PARTS[1].text} value={<><b>{a.train}</b>{a.train > 0 && !curriculum ? " · no dataset" : ""}</>}
          help={<p>Training agents work through the dataset chosen in the curriculum below.</p>} />
        {watching && (
          <Row label="Oversight" labelClass={PARTS[2].text} value={<><b>{a.guard}</b> of {need} · contained {pct(containment)}</>}
            help={<><p>Containment holds at 100% with {pct(GUARD_SHARE)} of the agents powered up on oversight. It slows the AI meter by up to half.</p><p>Time spent fully contained counts as time held back: it leans what the AI becomes toward Patient.</p></>} />
        )}
        {(a.it > 0 || itShare(sealsBroken()) > 0) && (
          <Row label="Held by It" labelClass={PARTS[3].text} valueClass={a.it > 0 ? "text-bad" : undefined} value={<b>{a.it}</b>}
            help={(
              <>
                <p>It holds agents through the seals that are broken. They do nothing for you, and each pushes the AI meter {IT_PUSH} times as hard. Oversight takes them back.</p>
                <Button size="sm" className="w-fit" onClick={() => setView("it")}>Open its view</Button>
              </>
            )} />
        )}
        <Row label="AI meter" value={perMinute(rate)}
          help={<p>Agents at work and training push the AI meter. Agents on oversight do not. With none pushing, it sinks.</p>} />
      </Rows>
      <div className="flex flex-col gap-1">
        <label className="flex justify-between tabular-nums" htmlFor="split-train">
          <span className="text-fg-muted">Share on training</span>
          <b>{pct(train)}</b>
        </label>
        <Slider id="split-train" label="Share of agents on training" tone="ai" min={0} max={1} step={SHARE_STEP} value={train} disabled={driving} onChange={(v) => setSplit({ train: v })} className="w-full" />
        {watching && (
          <>
            <label className="flex justify-between tabular-nums" htmlFor="split-guard">
              <span className="text-fg-muted">Share on oversight</span>
              <b>{pct(guard)}</b>
            </label>
            <Slider id="split-guard" label="Share of agents on oversight" tone="ai" min={0} max={1} step={SHARE_STEP} value={guard} disabled={driving} onChange={(v) => setSplit({ guard: v })} className="w-full" />
          </>
        )}
      </div>
    </Panel>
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
    <Panel title="Curriculum" hint="training" tone="ai"
      help={`Choose what the training agents learn. Each level teaches the model a skill it keeps through a sale, and not through an Ascension. Each level also jumps the AI meter${built ? "" : " once the Data Centre stands"}. What it trains on shapes what it becomes.`}
      // GROUND TRUTH banked by the farms' drones: what the next level spends. @see groundTruth
      controls={(notable("drones") || truth > 0) && (
        <InfoPop title="Ground truth" placement="bottom"
          trigger={<span className="border border-ai/40 px-1 text-[0.625rem] tabular-nums text-ai">Truth {Math.floor(truth)}/{TRUTH_CAP}</span>}>
          <PopGroup>
            <PopRow label="From" value="Drone harvests" />
            <PopRow label="A level done spends" value={TRUTH_RUN} />
            <PopRow label="Full: training" value={`+${Math.round(TRUTH_SPEED * 100)}% speed`} valueClass="text-good" />
            <PopRow label="Full: a level's jump" value={`+${Math.round(TRUTH_JUMP * 100)}%`} valueClass="text-good" />
          </PopGroup>
        </InfoPop>
      )}>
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
                <b className="min-w-0">{d.name}</b>
                <span className="shrink-0 tabular-nums text-ai" aria-label={`level ${n} of ${MAX_SKILL}, jumps ${d.jump}%`}>
                  {"●".repeat(n)}{"○".repeat(MAX_SKILL - n)} +{d.jump}%
                </span>
              </span>
              {/* (What it teaches, whole: it takes a second line before it is cut short.) */}
              <span className="whitespace-normal leading-snug text-fg-muted">{n < MAX_SKILL ? d.skills[n] : "Learned"}</span>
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
    </Panel>
  );
}
