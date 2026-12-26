/**
 * World v2 — THE AI TAB'S PARTS THAT READ THE MAP: the next stage, the
 * Lattice, the AI's focus, its work, its allowance, cooling, the racks and
 * what it is becoming — each a section or a line that opens, lit only when it
 * needs you. The tab's three views put them together. @see AiTab
 */
import { LATTICE_AT, latticeHolds } from "../../state/ai-singularity.store";
import { useFounderStore } from "../../state/founder.store";
import { useSessionStore } from "../../state/session.store";
import { Empty, Fold, Label, Meter, PopGroup, PopRow, Slider, Tile, Tooltip } from "../../ui/console";
import { nextStage, stageChanges } from "../../game/ai-stages";
import { formatCurrency } from "../../utils/money-utils";
import { STALL_SAYS, aiPace, getAiRunner, latticeStall } from "../ai/ai-runner";
import { FOCUSES } from "../ai/focus";
import { LATTICE_AGENTS, latticeNeeds } from "../ai/lattice";
import { INTERVAL } from "../ai/planner";
import { SHARE_MAX, SHARE_STEP, WALLET_MINUTES, walletCap } from "../ai/wallet";

import { agentsARack } from "../../game/agents";
import { pumpUpkeep } from "../../game/cooling";
import { keystone } from "../../game/machine";
import { questFlag } from "../../game/quests/effects";
import { traitForecast } from "../../game/traits";
import { runningAgents, useAgentsStore } from "../../state/agents.store";
import { stageOf, useAiSingularityStore } from "../../state/ai-singularity.store";
import { useGenerationStore } from "../../state/generation.store";
import { useGeneratorStore } from "../../state/generators.store";
import { useWorldStore } from "../../state/world.store";
import { walletLedger } from "../ai/wallet";
import { isAiBuilding, structureDef } from "../structures/def";
import { MAIN_END } from "../grid";
import { allTanks, hotAgents, thirstNow } from "../projects/cooling";
import { powered as rackPowered } from "../projects/racks";
import { showMe } from "./map-focus";

/** THE NEXT STAGE: its name, where, how long at this rate; and what it brings and takes. @see nextStage, stageChanges */
export function NextStage() {
  const next = nextStage();
  if (!next) return null;
  const { brings, takes } = stageChanges(next.stage);
  const when = next.minutes === null ? "" : next.minutes < 1 ? " · <1 min" : next.minutes < 600 ? ` · ~${Math.round(next.minutes)} min` : "";
  return (
    <>
      <Tooltip content={<ul className="max-w-72 text-xs">{brings.map((b) => <li key={b}>+ {b}</li>)}{takes.map((t) => <li key={t} className="text-warn">− {t}</li>)}</ul>}>
        <p className="mt-1 w-fit tabular-nums text-fg-muted">Next: <b className="text-ai">{next.name}</b> · {next.from}%{when}</p>
      </Tooltip>
      {next.stage === "ascension" && <LatticeAhead />}
    </>
  );
}

/** THE LATTICE, AHEAD: from the last stage before the hold, what it will wait on — so its agents can be had by then. @see Lattice */
function LatticeAhead() {
  const value = useAiSingularityStore((s) => s.value);
  useAgentsStore((s) => s.agents);
  if (!latticeHolds() || value >= LATTICE_AT) return null;
  const running = runningAgents();
  return (
    <Tooltip content={
      <PopGroup label="It charges with">
        <PopRow label="Agents running" value={`${running}/${LATTICE_AGENTS}`} valueClass={running >= LATTICE_AGENTS ? "text-good" : "text-warn"} />
        <PopRow label="The Lattice" value="Built by the AI" />
        <PopRow label="The Lattice" value="Water piped" />
        <PopRow label="The Data Centre" value="Cooled" />
      </PopGroup>
    }>
      <p className="mt-1 w-fit tabular-nums text-fg-muted">Then: <b className="text-ai">the Lattice</b> · {LATTICE_AT}% · <span className={running >= LATTICE_AGENTS ? "text-good" : undefined}>{running}/{LATTICE_AGENTS} agents</span></p>
    </Tooltip>
  );
}

/**
 * THE LATTICE: at the hold, what the AI needs to finish it — each met or not —
 * why it is not built, while it is not, and how far it is charged.
 * @see world/ai/lattice, latticeStall
 */
export function Lattice() {
  const value = useAiSingularityStore((s) => s.value);
  const founder = useFounderStore((s) => s.selectedFounderId);
  const charge = useSessionStore((s) => s.aiLattice);
  const grid = useWorldStore((s) => s.grid);
  // Air-gapped, nothing holds it: no Lattice to wait on. @see latticeHolds
  const agents = useAgentsStore((s) => s.agents);
  if (founder === "model" || value < LATTICE_AT || charge >= 1 || keystone("airgap")) return null;
  const running = runningAgents();
  const n = latticeNeeds(grid, running);
  const stall = n.built ? null : latticeStall(getAiRunner(), grid, { stage: stageOf(value).stage, running, agents });
  const need = (met: boolean, text: string) => (
    <li className={met ? "text-good" : "text-warn"}>
      {met ? "✓" : "✗"} {text}
    </li>
  );
  const met = [n.built, n.dc, n.agents, n.water].filter(Boolean).length;
  return (
    <Fold label="The Lattice" value={`${met}/4 · ${Math.round(charge * 100)}% charged`} alert title={`Its last build: it holds at ${LATTICE_AT}% till all four are met and it is charged`}>
      <ul>
        {need(n.built, stall ? STALL_SAYS[stall] : "Built")}
        {need(n.dc, "Data Centre cooled")}
        {need(n.agents, `Agents running ${running}/${LATTICE_AGENTS}`)}
        {need(n.water, "Water piped")}
      </ul>
      <Meter
        tone="ai"
        value={charge}
        label="Charge"
        detail={`${Math.round(charge * 100)}%`}
        className="mt-1"
      />
    </Fold>
  );
}

/** ITS FOCUS: what the company's AI is to work at, one of four. How it stands is its work's row. @see world/ai/focus, Work */
export function Focus() {
  const focus = useSessionStore((s) => s.aiFocus);
  const setFocus = useSessionStore((s) => s.setAiFocus);
  const founder = useFounderStore((s) => s.selectedFounderId);
  // The Model's own runs are AI mode's. @see AiAtWork
  if (founder === "model") return null;
  // AIR-GAPPED, there is nothing for it to work at. @see game/machine KEYSTONES
  if (keystone("airgap")) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Focus</Label>
      <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="The AI's focus">
        {FOCUSES.map((f) => (
          <Tile key={f.id} role="radio" aria-checked={focus === f.id} selected={focus === f.id} title={f.blurb} onClick={() => setFocus(f.id)} className="px-2 py-1.5">
            <b>{f.name}</b>
          </Tile>
        ))}
      </div>
    </div>
  );
}

/** ITS WORK: when its next job is due, what it owns, its next takeover; air-gapped, that it is off the map. @see Focus */
export function Work() {
  const founder = useFounderStore((s) => s.selectedFounderId);
  const value = useAiSingularityStore((s) => s.value);
  const grid = useWorldStore((s) => s.grid);
  const agents = useAgentsStore((s) => s.agents);
  if (founder === "model") return null;
  if (keystone("airgap")) return <Fold label="Air-gapped" value="agents ×1.6" title="A Machine keystone: no district, no drones, no takeover" />;
  const stage = stageOf(value).stage;
  const interval = INTERVAL[stage];
  const pace = aiPace(grid, { stage, running: runningAgents(), agents }, 1);
  const next = !interval
    ? "Idle till the Colleague"
    : pace <= 0
      ? "Waiting: no agents running"
      : `Next job ${Math.max(1, Math.ceil((interval - getAiRunner().clock) / pace))} s`;
  // WHAT IT OWNS: its own buildings, and what it has taken. @see AI_BUILDINGS, aiTaken
  const taken = useSessionStore.getState().aiTaken ?? [];
  let owns = 0;
  for (const s of grid.structures.values()) if (!s.build && s.def !== "datacentre" && (isAiBuilding(s.def) || taken.some((c) => c.x === s.x && c.y === s.y))) owns++;
  // ITS NEXT TAKEOVER, announced: what, and when. @see announce
  const now = Date.now(), soon = [...getAiRunner().pending].sort((a, b) => a.until - b.until)[0];
  const takes = soon ? `${structureDef(soon.def)?.name ?? "A building"} in ${Math.max(0, Math.ceil((soon.until - now) / 1000))} s` : null;
  return (
    <Fold label="Its work" value={takes ? `Takes: ${takes}` : next} alert={!!takes}>
      <p className="tabular-nums text-fg-muted">{next} · Owns {owns}</p>
    </Fold>
  );
}

/**
 * ITS ALLOWANCE: the share of income the company's AI may spend, and what it
 * has to spend now. Everything it does on the map, it pays for from this;
 * what it cannot pay for, it waits for. @see world/ai/wallet
 */
export function Allowance() {
  const share = useSessionStore((s) => s.aiShare);
  const wallet = useSessionStore((s) => s.aiWallet);
  const set = useSessionStore((s) => s.setAiWallet);
  const founder = useFounderStore((s) => s.selectedFounderId);
  // The Model's own runs are AI mode's, with its own reserve; air-gapped, it spends nothing. @see AiAtWork
  if (founder === "model" || keystone("airgap")) return null;
  const cap = walletCap();
  return (
    <Fold label="Allowance" value={`${Math.round(share * 100)}% · ${formatCurrency(wallet)}`} title="The share of income it may spend. From the Colleague, it pays for its builds from this">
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
        onChange={(v) => set({ aiShare: v, aiShareAgreed: 0 })}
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
    </Fold>
  );
}

/**
 * COOLING: every building that drinks, how well it is cooled and what it
 * wants; how many agents are running hot for want of water; the pump houses
 * and what they cost to run. @see game/cooling
 */
const COOLED = 0.95;
export function Cooling() {
  const grid = useWorldStore((s) => s.grid);
  const tanks = [...allTanks().entries()]
    .map(([id, t]) => ({ id, t, s: grid.structures.get(id) }))
    .filter((r) => r.s)
    // THE DRIEST FIRST: what needs water is never below the list's fold.
    .sort((a, b) => a.t.share - b.t.share);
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
  // HOW MANY ARE SHORT, not the worst one's share: that read as the whole site's.
  const short = tanks.filter((r) => r.t.share <= COOLED).length;
  const head = short ? `${short} of ${tanks.length} short` : "All cooled";
  return (
    <Fold label="Cooling" value={hot > 0 ? `${head} · ${hot} hot` : head} alert={hot > 0 || short > 0}
      title="What it runs drinks water. Under 100%, agents run hot and slow: pipe water in from a river or lake">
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
                <span className={t.share > COOLED ? "text-good" : "text-warn"}>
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
      {/* THE WEATHER'S, or a heatwave's, on every figure above. @see coolingThirst */}
      {Math.abs(thirstNow() - 1) >= 0.01 && (
        <p className={`mt-1 tabular-nums ${thirstNow() > 1 ? "text-warn" : "text-good"}`} title="How much the weather has everything drink, against a mild day">
          Thirst ×{thirstNow().toFixed(2)}
        </p>
      )}
      {pumps > 0 && (
        <p className="mt-1 tabular-nums text-fg-muted">
          {pumps} pump{pumps === 1 ? "" : "s"} · {formatCurrency(Math.round(upkeep))}/s each
        </p>
      )}
    </Fold>
  );
}

/** THE AGENT ROSTER: every rack, powered or not, and how many it runs; a click to look. */
export function Roster() {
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
    <Fold label="Racks" value={`${rows.reduce((a, r) => a + r.n, 0)}/${rows.length * each}${halves ? ` · ${halves} unpowered` : ""}`} alert={halves > 0}
      title="A tile a rack, a pip an agent. Unpowered racks run at half. Click one to find it">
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
    </Fold>
  );
}

/** WHAT YOU ARE BREEDING: the likeliest traits at the Ascension, from the behaviour log. @see traitForecast */
export function Forecast() {
  const log = useGenerationStore((s) => s.log);
  const forecast = traitForecast(log);
  const top = forecast[0];
  return (
    <Fold label="Likely trait" value={top ? `${top.trait.name} ${Math.round(top.odds * 100)}%` : undefined} title="The trait it will likely become at the Ascension, from how you run and train it">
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
    </Fold>
  );
}
