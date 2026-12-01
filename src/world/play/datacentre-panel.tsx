/**
 * World v2 — THE DATA CENTRE'S CONTROL ROOM, in the AI tab — which clicking
 * the Data Centre opens: where the singularity stands; the throttle — how many of the
 * company's AI agents are running, every one earning and pushing the
 * singularity on; training runs; the racks; and what the AI is turning into.
 * @see runningAgents, singularityRate, game/training, game/traits
 */
import { useRef } from "react";
import { twMerge } from "tailwind-merge";
import { LATTICE_AT } from "../../state/ai-singularity.store";
import { useFounderStore } from "../../state/founder.store";
import { useSessionStore } from "../../state/session.store";
import { Button, Empty, Label, Meter, Panel, Slider, Tile, Tooltip, useTakeoverGlitch } from "../../ui/console";
import { meterMovers, meterStatus, nextStage, stageChanges } from "../../game/ai-stages";
import { useAscensionUiStore } from "../../state/ascension-ui.store";
import { formatCurrency } from "../../utils/money-utils";
import { aiPace, getAiRunner } from "../ai/ai-runner";
import { FOCUSES } from "../ai/focus";
import { LATTICE_AGENTS, latticeNeeds } from "../ai/lattice";
import { INTERVAL } from "../ai/planner";
import { SHARE_MAX, SHARE_STEP, WALLET_MINUTES, walletCap } from "../ai/wallet";

import { agentBonus, agentsARack, agentsOpen } from "../../game/agents";
import { pumpUpkeep } from "../../game/cooling";
import { keystone, notable } from "../../game/machine";
import { TRUTH_CAP, TRUTH_JUMP, TRUTH_RUN, TRUTH_SPEED, groundTruth } from "../../game/ground-truth";
import { questFlag } from "../../game/quests/effects";
import { DATASETS, MAX_SKILL, dataset } from "../../game/training";
import { traitForecast } from "../../game/traits";
import { useTicking } from "../../hooks/use-ticking";
import { runningAgents, useAgentsStore } from "../../state/agents.store";
import {
  meterRate,
  stagesNow,
  stageOf,
  useAiSingularityStore,
} from "../../state/ai-singularity.store";
import { useGenerationStore } from "../../state/generation.store";
import { useGeneratorStore } from "../../state/generators.store";
import { training, useTrainingStore } from "../../state/training.store";
import { useWorldStore } from "../../state/world.store";
import { walletLedger } from "../ai/wallet";
import { isAiBuilding, structureDef } from "../structures/def";
import { MAIN_END } from "../grid";
import { allTanks, hotAgents } from "../projects/cooling";
import { powered as rackPowered } from "../projects/racks";
import { showMe } from "./map-focus";
import { useAiDriving } from "../../hooks/use-ai-driving";
import { JobState } from "../../molecules/pilot-tab";

/** A rate a second as so much a minute, signed. */
const perMinute = (r: number) =>
  `${r >= 0 ? "+" : "−"}${Math.abs(r * 60).toFixed(2)}/min`;

export function DataCentre({ className }: { className?: string }) {
  useTicking(500);
  const agents = useAgentsStore((s) => s.agents);
  const setRunning = useAgentsStore((s) => s.setRunning);
  // Under AI mode the throttle is the pilot's. @see machineDesk
  const driving = useAiDriving("machine");
  const value = useAiSingularityStore((s) => s.value);
  const waiting = useAscensionUiStore((s) => s.waiting);
  const built = agentsOpen();
  const running = runningAgents();
  // Nothing to sink from at nought; full, it waits and does not move.
  // What it is moving by now: nought full, asleep or held at the Lattice. @see meterRate
  const rate = meterRate();
  const status = meterStatus();
  const carried = useAiSingularityStore((s) => s.carried);
  const boost = Math.round((agentBonus(running) - 1) * 100);
  // THE METER, torn as the takeover goes on. @see useTakeoverGlitch
  const meter = useRef<HTMLDivElement>(null);
  useTakeoverGlitch(meter);
  return (
    <div className={twMerge("text-xs text-fg", className)}>
      {/* THE SINGULARITY: how far, and which way. */}
      <div ref={meter}>
        <Tooltip content={<ul className="max-w-72 text-xs tabular-nums">{meterMovers().map((m) => <li key={m}>{m}</li>)}</ul>}>
          <div>
            <Meter
              tone="ai"
              value={value / 100}
              ticks={[...stagesNow().map((s) => s.from).filter((f) => f > 0 && f < 100), LATTICE_AT].map((f) => f / 100)}
              under={carried / 100}
              label="The singularity"
              detail={`${value.toFixed(1)}%`}
            />
            <p className={twMerge("mt-1 tabular-nums", status.kind === "rising" ? "text-ai" : "text-fg-muted")}>{status.text}</p>
          </div>
        </Tooltip>
      </div>
      {/* WHAT COMES NEXT, and what it brings and takes. @see stageChanges */}
      <NextStage />
      {/* FULL, AND WAITING: begun when you are ready. @see useAscensionUiStore */}
      {value >= 100 && waiting && (
        <Button variant="primary" tone="ai" className="mt-2 w-full" onClick={() => useAscensionUiStore.getState().begin()}>
          The AI is waiting · Begin
        </Button>
      )}

      {built ? (
        <>
          {/* THE THROTTLE. */}
          <Panel tone="ai" title="The throttle" help="More agents running: more income, and the AI rises faster." className={SECTION}>
            {agents > 0 ? (
              <>
                <label
                  className="flex justify-between tabular-nums"
                  htmlFor="dc-throttle"
                >
                  <span>Agents running</span>
                  <b>
                    {running} of {agents}
                  </b>
                </label>
                <Slider
                  id="dc-throttle"
                  label="Agents running"
                  tone="ai"
                  min={0}
                  max={agents}
                  step={1}
                  value={running}
                  disabled={driving}
                  onChange={setRunning}
                  className="my-1 w-full"
                />
                <p className="tabular-nums text-fg-muted">
                  {training()
                    ? "Training: no boost"
                    : `Income +${boost}%`}{" "}
                  · AI {perMinute(rate)}
                </p>
              </>
            ) : (
              <p className="text-fg-muted">
                No agents yet (Employees tab)
              </p>
            )}
          </Panel>

          <Lattice />
          <Focus />
          <Allowance />
          <Cooling />
          <Training />
          <Roster />
          <Forecast />
        </>
      ) : (
        <p className="mt-2 text-fg-muted">
          Build a Data Center to unlock AI management.
        </p>
      )}
    </div>
  );
}

/** THE NEXT STAGE: its name, where, how long at this rate; and what it brings and takes. @see nextStage, stageChanges */
function NextStage() {
  const next = nextStage();
  if (!next) return null;
  const { brings, takes } = stageChanges(next.stage);
  const when = next.minutes === null ? "" : next.minutes < 1 ? " · <1 min" : next.minutes < 600 ? ` · ~${Math.round(next.minutes)} min` : "";
  return (
    <div className="mt-1 text-fg-muted">
      <p className="tabular-nums">Next: <b className="text-ai">{next.name}</b> · {next.from}%{when}</p>
      <ul>
        {brings.map((b) => <li key={b} className="text-fg">+ {b}</li>)}
        {takes.map((t) => <li key={t} className="text-warn">− {t}</li>)}
      </ul>
    </div>
  );
}

/** Each of the control room's parts: a panel in the AI's violet. */
const SECTION = "mt-3";

/**
 * THE LATTICE: at the hold, what the AI needs to finish it — each met or not —
 * and how far it is charged. @see world/ai/lattice
 */
function Lattice() {
  const value = useAiSingularityStore((s) => s.value);
  const founder = useFounderStore((s) => s.selectedFounderId);
  const charge = useSessionStore((s) => s.aiLattice);
  const grid = useWorldStore((s) => s.grid);
  // Air-gapped, nothing holds it: no Lattice to wait on. @see latticeHolds
  if (founder === "model" || value < LATTICE_AT || charge >= 1 || keystone("airgap")) return null;
  const running = runningAgents();
  const n = latticeNeeds(grid, running);
  const need = (met: boolean, text: string) => (
    <li className={met ? "text-good" : "text-warn"}>
      {met ? "✓" : "✗"} {text}
    </li>
  );
  return (
    <Panel tone="ai" title={`The Lattice · holds at ${LATTICE_AT}%`} help="Its last build. Meet all four to charge it; charged, the AI can reach 100%." className={SECTION}>
      <ul>
        {need(
          n.built,
          n.built
            ? "Built"
            : "Not built yet",
        )}
        {need(n.dc, "Data Centre cooled")}
        {need(n.agents, `${LATTICE_AGENTS} agents (${running})`)}
        {need(n.water, "Water piped")}
      </ul>
      <Meter
        tone="ai"
        value={charge}
        label="Charge"
        detail={`${Math.round(charge * 100)}%`}
        className="mt-1"
      />
    </Panel>
  );
}

/**
 * ITS FOCUS: what the company's AI is to work at, one of four; and how it
 * stands — when its next job is due, and how well what it runs is cooled.
 * @see world/ai/focus
 */
function Focus() {
  const focus = useSessionStore((s) => s.aiFocus);
  const setFocus = useSessionStore((s) => s.setAiFocus);
  const founder = useFounderStore((s) => s.selectedFounderId);
  const value = useAiSingularityStore((s) => s.value);
  const grid = useWorldStore((s) => s.grid);
  const agents = useAgentsStore((s) => s.agents);
  // The Model's own runs are AI mode's. @see PilotTab
  if (founder === "model") return null;
  // AIR-GAPPED, there is nothing for it to work at. @see game/machine KEYSTONES
  if (keystone("airgap"))
    return (
      <Panel tone="ai" title="Air-gapped" help="A Machine keystone: no district, no drones, no takeover." className={SECTION}>
        <p>Off the map · agents ×1.6</p>
      </Panel>
    );
  const stage = stageOf(value).stage;
  const interval = INTERVAL[stage];
  const pace = aiPace(grid, { stage, running: runningAgents(), agents }, 1);
  const next = !interval
    ? "Idle till the Colleague"
    : pace <= 0
      ? "Waiting: no agents running"
      : `Next job ${Math.max(1, Math.ceil((interval - getAiRunner().clock) / pace))} s`;
  const shares = [...allTanks().values()].map((t) => t.share);
  const cooled = shares.length ? Math.round(Math.min(...shares) * 100) : null;
  // WHAT IT OWNS: its own buildings, and what it has taken. @see AI_BUILDINGS, aiTaken
  const taken = useSessionStore.getState().aiTaken ?? [];
  let owns = 0;
  for (const s of grid.structures.values()) if (!s.build && s.def !== "datacentre" && (isAiBuilding(s.def) || taken.some((c) => c.x === s.x && c.y === s.y))) owns++;
  // ITS NEXT TAKEOVER, announced: what, and when. @see announce
  const now = Date.now(), soon = [...getAiRunner().pending].sort((a, b) => a.until - b.until)[0];
  const takes = soon ? `${structureDef(soon.def)?.name ?? "A building"} in ${Math.max(0, Math.ceil((soon.until - now) / 1000))} s` : null;
  return (
    <Panel tone="ai" title="Its focus" help="What it builds in its district. Hover a focus for what it does." className={SECTION}>
      <div
        className="grid grid-cols-2 gap-1"
        role="radiogroup"
        aria-label="The AI's focus"
      >
        {FOCUSES.map((f) => (
          <Tile
            key={f.id}
            role="radio"
            aria-checked={focus === f.id}
            selected={focus === f.id}
            title={f.blurb}
            onClick={() => setFocus(f.id)}
            className="px-2 py-1.5"
          >
            <b>{f.name}</b>
          </Tile>
        ))}
      </div>
      <p className="mt-1 tabular-nums text-fg-muted">
        {next} · Owns {owns}
        {takes && <> · <span className="text-warn">Takes: {takes}</span></>}
        {cooled !== null && (
          <>
            {" · cooled "}
            <b className={cooled > 95 ? "text-good" : "text-warn"}>{cooled}%</b>
          </>
        )}
      </p>
    </Panel>
  );
}

/**
 * ITS ALLOWANCE: the share of income the company's AI may spend, and what it
 * has to spend now. Everything it does on the map, it pays for from this;
 * what it cannot pay for, it waits for. @see world/ai/wallet
 */
function Allowance() {
  const share = useSessionStore((s) => s.aiShare);
  const wallet = useSessionStore((s) => s.aiWallet);
  const set = useSessionStore((s) => s.setAiWallet);
  const founder = useFounderStore((s) => s.selectedFounderId);
  // The Model's own runs are AI mode's, with its own reserve; air-gapped, it spends nothing. @see PilotTab
  if (founder === "model" || keystone("airgap")) return null;
  const cap = walletCap();
  return (
    <Panel tone="ai" title="Its allowance" help="The share of income it may spend. From the Colleague, it pays for its builds from this." className={SECTION}>
      <label
        className="flex justify-between tabular-nums"
        htmlFor="dc-allowance"
      >
        <span>Share of income</span>
        <b>{Math.round(share * 100)}%</b>
      </label>
      <Slider
        id="dc-allowance"
        label="Share of income it may spend"
        tone="ai"
        min={0}
        // Past the usual most, if a counter took it there. @see answerCounter
        max={Math.max(SHARE_MAX, share)}
        step={SHARE_STEP}
        value={share}
        onChange={(v) => set({ aiShare: v })}
        className="my-1 w-full"
      />
      <p className="tabular-nums text-fg-muted" title={`Holds ${WALLET_MINUTES} minutes of its share. It pays for what it builds from this, from the Colleague on.`}>
        {formatCurrency(wallet)} / {formatCurrency(cap)}
      </p>
      {/* ITS LEDGER, kept for you since the sandbox. @see walletLedger, chapter "ledger" */}
      {questFlag("ledger:logged") && (
        <div className="mt-1">
          <Label>Its ledger</Label>
          {walletLedger().length === 0 && (
            <Empty>Nothing spent yet.</Empty>
          )}
          <div className="flex flex-col divide-y divide-line-quiet">
            {walletLedger().map((l, i) => (
              <p
                key={i}
                className="flex justify-between gap-2 py-1 tabular-nums"
              >
                <span className="truncate text-fg-muted">{l.what}</span>
                <span className="text-money">{formatCurrency(l.price)}</span>
              </p>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

/**
 * COOLING: every building that drinks, how well it is cooled and what it
 * wants; how many agents are running hot for want of water; the pump houses
 * and what they cost to run. @see game/cooling
 */
function Cooling() {
  const grid = useWorldStore((s) => s.grid);
  const tanks = [...allTanks().entries()]
    .map(([id, t]) => ({ id, t, s: grid.structures.get(id) }))
    .filter((r) => r.s);
  if (!tanks.length) return null;
  const hot = Math.round(hotAgents());
  // Pumps are mains' now, at their intakes. @see MAIN_END
  const pumps = grid.mainEnd.reduce(
    (n, e) => n + (e === MAIN_END.pump ? 1 : 0),
    0,
  );
  const upkeep = pumpUpkeep(useGeneratorStore.getState().getMoneyPerSecond());
  const name = (def: string) =>
    (
      ({
        datacentre: "Data Centre",
        "ai-node": "AI node",
        "gpu-farm": "GPU farm",
        "compute-spire": "Compute spire",
        lattice: "The Lattice",
      }) as Record<string, string>
    )[def] ?? def;
  return (
    <Panel tone="ai" title="Cooling" help="What it runs drinks water. Under 100%, agents run hot and slow." className={SECTION}>
      {hot > 0 && (
        <p className="mb-1 text-warn">
          Running hot: {hot} agent{hot === 1 ? "" : "s"} at half power. Pipe
          water in from a river or lake with the Pipe tool.
        </p>
      )}
      <div className="flex max-h-32 flex-col divide-y divide-line-quiet overflow-y-auto">
        {tanks.map(({ id, t, s }) => (
          <button
            key={id}
            type="button"
            onClick={() => showMe({ x: s!.x, y: s!.y })}
            className="cursor-pointer px-1 py-1 text-left hover:bg-surface-2"
          >
            <span className="flex justify-between gap-2">
              <span>
                {name(t.def)} ·{" "}
                <span className={t.share > 0.95 ? "text-good" : "text-warn"}>
                  {Math.round(t.share * 100)}% cooled
                </span>
              </span>
              <span className="tabular-nums">
                {t.demand.toFixed(2)}/s
              </span>
            </span>
            <span className="mt-0.5 block h-1 w-full overflow-hidden bg-surface-2">
              <span
                className="block h-full bg-info"
                style={{
                  width: `${Math.min(100, (t.level / t.capacity) * 100)}%`,
                }}
              />
            </span>
          </button>
        ))}
      </div>
      {pumps > 0 && (
        <p className="mt-1 tabular-nums text-fg-muted">
          {pumps} pump{pumps === 1 ? "" : "s"} · {formatCurrency(Math.round(upkeep))}/s each
        </p>
      )}
    </Panel>
  );
}

/**
 * TRAINING RUNS: one at a time, on a dataset, paid for with the agents' boost
 * to income while it runs; each teaches the AI a level of a skill, for this
 * company. @see game/training
 */
function Training() {
  const current = useTrainingStore((s) => s.current);
  const start = useTrainingStore((s) => s.start);
  const skills = useTrainingStore((s) => s.skills);
  const blocked = useTrainingStore.getState().blocked();
  // Under AI mode the runs are the pilot's. @see machineDesk
  const driving = useAiDriving("machine");
  const seconds = useTrainingStore.getState().seconds();
  const truth = groundTruth();
  const on = dataset(current?.dataset);
  const level = on ? (skills[on.id] ?? 0) : 0;
  return (
    <Panel tone="ai" title={`Training · ${fmtSeconds(seconds)}`} help="Trades the agent boost for a skill this company, and jumps the AI. Shapes what it becomes." className={SECTION}>
      {/* GROUND TRUTH banked by the farms' drones: what the next run spends. @see groundTruth */}
      {(notable("drones") || truth > 0) && (
        <p className="mb-1 w-fit border border-ai/40 px-1 text-[10px] tabular-nums text-ai"
          title={`From drone harvests · each run spends ${TRUTH_RUN} · full, speed +${Math.round(TRUTH_SPEED * 100)}% and jump +${Math.round(TRUTH_JUMP * 100)}%`}>
          Ground truth · {Math.floor(truth)}/{TRUTH_CAP}
        </p>
      )}
      {current && on ? (
        <div title={`No agent boost till it ends${level < MAX_SKILL ? ` · then: ${on.skills[level]}` : ""}`}>
          <p className="flex justify-between">
            <b>{on.name}</b>
            <span className="tabular-nums text-warn">{clock(current.endsAt)}</span>
          </p>
          <div className="mt-1 h-1 w-full overflow-hidden bg-surface-2">
            <div
              className="h-full bg-ai"
              style={{
                width: `${Math.min(100, 100 - ((current.endsAt - Date.now()) / (seconds * 1000)) * 100)}%`,
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {DATASETS.map((d) => {
            const n = skills[d.id] ?? 0;
            return (
              <Tile
                key={d.id}
                lit={!blocked && !driving}
                disabled={!!blocked || driving}
                onClick={() => start(d.id)}
                title={n < MAX_SKILL ? `Next: ${d.skills[n]}` : "Learned"}
                className="flex w-full items-center justify-between gap-1 px-2 py-1"
              >
                <b className="truncate">{d.name}</b>
                {driving && <JobState id={`train:${d.id}`} />}
                <span className="shrink-0 tabular-nums text-ai" aria-label={`level ${n} of ${MAX_SKILL}, jumps ${d.jump}%`}>
                  {"●".repeat(n)}{"○".repeat(MAX_SKILL - n)} +{d.jump}%
                </span>
              </Tile>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

/** THE AGENT ROSTER: every rack, powered or not, and how many it runs; a click to look. */
function Roster() {
  const grid = useWorldStore((s) => s.grid);
  const racks = [...grid.structures.values()].filter(
    (s) => s.def === "rack" && !s.build,
  );
  if (!racks.length) return null;
  // The running agents fill the powered racks first. @see agentsAtWork
  let left = runningAgents();
  const rows = [...racks]
    .map((s) => ({ s, on: rackPowered(grid, s) }))
    .sort((a, b) => Number(b.on) - Number(a.on))
    .map((r) => {
      const n = Math.min(agentsARack(), left);
      left -= n;
      return { ...r, n };
    });
  const each = agentsARack();
  const halves = rows.filter((r) => !r.on).length;
  return (
    <Panel tone="ai" title={`Racks · ${rows.reduce((a, r) => a + r.n, 0)}/${rows.length * each} running${halves ? ` · ${halves} at half power` : ""}`} help="A tile a rack, a pip an agent. Unpowered racks run at half. Click one to find it." className={SECTION}>
      {/* A TILE A RACK: a pip an agent, lit when running; its edge, its power. A click to look. */}
      <div className="flex flex-wrap gap-1">
        {rows.map(({ s, on, n }, k) => (
          <button
            key={s.id}
            type="button"
            title={`Rack ${k + 1} · ${on ? "powered" : "half power"} · ${n}/${each}`}
            aria-label={`Rack ${k + 1}, ${on ? "powered" : "half power"}, ${n} of ${each} running`}
            onClick={() => showMe({ x: s.x, y: s.y })}
            className={`grid cursor-pointer grid-cols-2 gap-0.5 border bg-surface-1 p-1 hover:bg-surface-2 ${on ? "border-line" : "border-warn"}`}
          >
            {Array.from({ length: each }, (_, i) => (
              <span key={i} className={`size-1.5 ${i < n ? "bg-ai" : "bg-surface-3"}`} />
            ))}
          </button>
        ))}
      </div>
    </Panel>
  );
}

/** WHAT YOU ARE BREEDING: the likeliest traits at the Ascension, from the behaviour log. @see traitForecast */
function Forecast() {
  const log = useGenerationStore((s) => s.log);
  const forecast = traitForecast(log);
  return (
    <Panel tone="ai" title="Training log" help="The trait it will likely become at the Ascension, from how you run and train it." className={SECTION}>
      {forecast.map(({ trait, odds }) => (
        <p key={trait.id} className="flex flex-col gap-1 py-1">
          <span className="flex justify-between gap-2">
            <b title={trait.memo}>{trait.name}</b>
            <span className="shrink-0 tabular-nums text-ai">
              {Math.round(odds * 100)}%
            </span>
          </span>
          <span className="block h-0.5 bg-surface-3">
            <span
              className="block h-full bg-ai"
              style={{ width: `${Math.round(odds * 100)}%` }}
            />
          </span>
        </p>
      ))}
    </Panel>
  );
}

/** A length of time, as minutes or seconds. */
const fmtSeconds = (s: number) =>
  s >= 60 ? `${+(s / 60).toFixed(1)} min` : `${Math.round(s)} s`;
/** Time left until a moment, m:ss. */
const clock = (at: number) => {
  const s = Math.max(0, Math.ceil((at - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
