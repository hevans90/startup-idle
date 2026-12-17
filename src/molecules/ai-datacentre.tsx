/**
 * THE AI TAB · DATA CENTRE: the hardware, and all of it from here. First the
 * way to one — THE PILOT, a couple of agents on the office's own machines,
 * then the Data Centre itself, commissioned and sited from this tab — and,
 * once it stands, what it runs: the agents and their power, the racks, the
 * cooling, and its training wing. @see game/agents, game/compute, AiTab
 */
import { type ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { AGENT_BOOST, RACK_RANGE, UNPOWERED_SHARE, agentBonus, agentCost, agentsARack, agentsAtWork, agentsOpen, dataCentreBuilt, pilotOn, rackRoom } from "../game/agents";
import { buildCost } from "../game/build-cost";
import { PILOT_AGENTS, PILOT_COST } from "../game/compute";
import { DRY_AGENTS } from "../game/cooling";
import { PROJECTS, projectDef, type ProjectDef, type ProjectId } from "../game/projects";
import { percent } from "../game/wording";
import { useAiDriving } from "../hooks/use-ai-driving";
import { useTicking } from "../hooks/use-ticking";
import { agentTrade, runningAgents, useAgentsStore, workingAgents } from "../state/agents.store";
import { useGeneratorStore } from "../state/generators.store";
import { useInnovationStore } from "../state/innovation.store";
import { useWorldStore } from "../state/world.store";
import { Badge, Button, Section, Slider } from "../ui/console";
import { Manual } from "../ui/manual";
import { formatCurrency } from "../utils/money-utils";
import { builtProjects, ruledOut, sitesNow } from "../world/projects/works";
import { Cooling, Roster } from "../world/play/datacentre-panel";
import { GateChips } from "../world/play/gate-chips";
import { useGateUnlocks } from "../world/play/gates";
import { GoingFoot, LandmarkName, ReadyFoot } from "../world/play/landmarks-panel";

/** Each of the view's parts, spaced. */
const SECTION = "mt-3";

const fmt = (n: number) => (n < 100 ? n.toFixed(n < 10 ? 2 : 1) : Math.round(n).toLocaleString());

export function AiDataCentre() {
  useTicking(500);
  useWorldStore((s) => s.revision);
  const built = dataCentreBuilt();
  return (
    <div data-hint="datacentre" className="text-xs text-fg">
      {!built && <Commission />}
      {agentsOpen() && <Agents />}
      {built && (
        <>
          <Racks />
          <div className={SECTION}>
            <Cooling />
          </div>
          <Wing />
        </>
      )}
    </div>
  );
}

/** A step on the way to the Data Centre: its number, its name, how it stands, and what to do about it. */
function Step({ n, name, state, children }: { n: number; name: ReactNode; state: "done" | "now" | "later"; children?: ReactNode }) {
  return (
    <li className={twMerge("border-l-2 pl-2", state === "done" ? "border-good" : state === "now" ? "border-ai" : "border-line-quiet")}>
      <p className="flex items-center justify-between gap-2">
        <span className={twMerge("font-bold", state === "later" && "text-fg-muted")}><span className="tabular-nums text-fg-faint">{n}.</span> {name}</span>
        {state === "done" && <Badge tone="good">Done</Badge>}
      </p>
      <div className="mt-1 flex flex-col gap-1.5">{children}</div>
    </li>
  );
}

/** THE WAY TO A DATA CENTRE, two steps: the pilot, then the building. */
function Commission() {
  const pilot = pilotOn();
  const blocked = useAgentsStore((s) => s.pilotBlocked)();
  const start = useAgentsStore((s) => s.startPilot);
  // (Its price is in innovation: nothing to pay it with until the HQ opens the Innovation tab.)
  const innovationOpen = useInnovationStore((s) => s.unlocks.managers?.unlocked ?? false);
  useInnovationStore((s) => s.innovation);
  return (
    <Section label="Commissioning">
      <ol className="flex flex-col gap-3">
        <Step n={1} name="The pilot" state={pilot ? "done" : "now"}>
          <p className="text-fg-muted">
            A model on the office's own machines. It opens AI agents: {PILOT_AGENTS} of them, with no rack and no water. It stays with you through a sale.
          </p>
          {!pilot && (
            <Manual>
              <Button size="sm" variant="primary" tone="ai" className="w-fit" disabled={!!blocked || !innovationOpen} onClick={() => start()}
                title={!innovationOpen ? "Innovation comes with the HQ." : blocked === "innovation" ? "Not enough innovation yet." : "Start the pilot"}>
                Start the pilot · <span className="text-innovation">{PILOT_COST} innovation</span>
              </Button>
            </Manual>
          )}
        </Step>
        <Step n={2} name="The Data Centre" state="now">
          <p className="text-fg-muted">
            It wakes the AI: the meter starts to move, and racks, training at scale and oversight open. It doubles the company's innovation.
          </p>
          <Project id="datacentre" />
        </Step>
      </ol>
    </Section>
  );
}

/**
 * ONE OF THE AI TAB'S PROJECTS, as it stands: what it waits on, its price and
 * a site to choose, or how far it has gone up. @see AI_PROJECTS, LandmarksPanel
 */
function Project({ id }: { id: ProjectId }) {
  useTicking(1000);
  const grid = useWorldStore((s) => s.grid);
  const generators = useGeneratorStore((s) => s.generators);
  const unlocked = useGateUnlocks();
  const p = projectDef(id) as ProjectDef;
  const owned: Record<string, number> = {};
  for (const g of generators) owned[g.id] = g.amount;
  const sites = sitesNow(grid);
  if (builtProjects(grid).has(id)) return <p className="text-good">Standing.</p>;
  if (ruledOut(grid, p)) return null;
  if (sites.has(p.structure)) return <GoingFoot p={p} />;
  // ONE AT A TIME: while another landmark goes up, this waits for it. @see projectUnderWay
  const other = PROJECTS.find((q) => sites.has(q.structure));
  if (!p.ready(owned, unlocked)) {
    return (
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 text-[10px] uppercase tracking-widest text-fg-faint">Needs</span>
        <GateChips project={p} className="min-w-0 flex-1" />
      </div>
    );
  }
  if (other) return <p className="text-warn">Ready. It waits for the {other.name} to be finished: one landmark goes up at a time.</p>;
  return <ReadyFoot p={p} />;
}

/** THE AGENTS: how many there are and have room, the next one's price and worth, and how many are powered up. */
function Agents() {
  const agents = useAgentsStore((s) => s.agents);
  const spinUp = useAgentsStore((s) => s.spinUp);
  const setRunning = useAgentsStore((s) => s.setRunning);
  const blocked = useAgentsStore((s) => s.blocked)();
  const driving = useAiDriving();
  useInnovationStore((s) => s.innovation);
  const built = dataCentreBuilt();
  const room = rackRoom(), running = runningAgents(), cost = agentCost(agents);
  const { powered, unpowered } = agentsAtWork(running);
  // WHAT THE NEXT IS WORTH: what it adds, against what its innovation takes off the innovation multiplier. @see agentTrade
  const trade = agentTrade(running);
  const pct = (k: number) => percent((k - 1) * 100);
  const why = {
    "no-room": built ? "Every rack is full. Add a rack below." : "The pilot is full. More agents need the Data Centre and its racks.",
    innovation: "Not enough innovation yet.",
    closed: "Start the pilot first.",
    dark: "The racks are dark after the shutdown.",
  } as const;
  return (
    <div className={SECTION}>
      <Section label="Agents">
        <p className="flex justify-between tabular-nums">
          <span>Spun up</span>
          <b>{agents}{Number.isFinite(room) ? ` of ${room}` : ""}</b>
        </p>
        <p className="text-fg-muted">
          Each agent at work adds {Math.round(AGENT_BOOST * 100)}% to all income. They cost innovation, not money, and a sale starts the next company with none.
        </p>
        <Manual>
          <Button disabled={!!blocked} onClick={() => spinUp()} title={blocked ? why[blocked] : "Spin up an agent"} className="w-full">
            <span className="flex w-full items-center justify-between gap-2">
              <span>Spin up an agent</span>
              <span className="flex flex-col items-end leading-tight">
                <span className="text-innovation">{fmt(cost)} innovation</span>
                {!blocked && <span className={twMerge("text-[10px]", trade.net >= 1 ? "text-good" : "text-bad")}>{pct(trade.net)} income, after its price</span>}
              </span>
            </span>
          </Button>
        </Manual>
        {blocked && <p className="text-warn">{why[blocked]}</p>}
        {agents > 0 && (
          <>
            <label className="mt-1 flex justify-between tabular-nums" htmlFor="dc-power">
              <span>Powered up</span>
              <b>{running} of {agents}</b>
            </label>
            <Slider id="dc-power" label="Agents powered up" tone="ai" min={0} max={agents} step={1} value={running} disabled={driving} onChange={setRunning} className="w-full" />
            <p className="tabular-nums text-fg-muted" title="An agent powered down earns nothing and does not push the AI meter. With all of them down, the meter sinks.">
              {powered} at full power{unpowered ? `, ${unpowered} at ${Math.round(UNPOWERED_SHARE * 100)}%` : ""} · income +{Math.round((agentBonus(workingAgents()) - 1) * 100)}%
            </p>
          </>
        )}
      </Section>
    </div>
  );
}

/** THE RACKS: where the agents past the pilot's run, and another to put on the map. */
function Racks() {
  const driving = useAiDriving();
  const tool = useWorldStore((s) => s.tool);
  const def = useWorldStore((s) => s.structureDefId);
  const price = buildCost("rack");
  const placing = tool === "placeStructure" && def === "rack";
  const arm = () => {
    const st = useWorldStore.getState();
    st.placeProject(null);
    st.setStructureDef("rack");
    st.setBrush("point");
    st.setBrushRadius(0);
    st.setTool(placing ? "inspect" : "placeStructure");
  };
  const pilot = pilotOn();
  return (
    <div className={SECTION} data-hint="racks">
      <Section label="Racks">
        <p className="text-fg-muted">
          A rack runs {agentsARack()} agents. Within {RACK_RANGE} tiles of the Data Centre it is powered; further off, its agents work at {Math.round(UNPOWERED_SHARE * 100)}%.
          {pilot ? ` The pilot's ${PILOT_AGENTS} need none.` : ""} Past {DRY_AGENTS} agents the Data Centre needs cooling water.
        </p>
        <Manual>
          <Button disabled={driving || !price} onClick={arm} variant={placing ? "primary" : "secondary"} className="w-full" data-hint="add-rack"
            title={placing ? "Click a spot on the map, beside a road. Click here again to put it down." : "Then click a spot on the map, beside a road"}>
            <span className="flex w-full items-center justify-between gap-2">
              <span>{placing ? "Placing a rack: click the map" : "Add a rack"}</span>
              {price && <span className="tabular-nums text-money">{formatCurrency(price)}</span>}
            </span>
          </Button>
        </Manual>
        <Roster />
      </Section>
    </div>
  );
}

/** ITS TRAINING WING: the Training Data Plant, commissioned here once the Data Centre stands. */
function Wing() {
  const grid = useWorldStore((s) => s.grid);
  const p = projectDef("dataplant");
  if (!p || builtProjects(grid).has("dataplant")) return null;
  return (
    <div className={SECTION}>
      <Section label="Training wing">
        <LandmarkName p={p} className="font-bold" />
        <p className="text-fg-muted">Slop, labelled, is training data. Training goes faster and its jumps land harder, by how much slop its plants take.</p>
        <Project id="dataplant" />
      </Section>
    </div>
  );
}
