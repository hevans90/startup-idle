/**
 * THE AI TAB · DATA CENTRE: the hardware, and all of it from here. First the
 * way to one — THE PILOT, a couple of agents on the office's own machines,
 * then the Data Centre itself, commissioned and sited from this tab — and,
 * once it stands, what it runs: the agents and their power, the racks, the
 * cooling, and its training wing. @see game/agents, game/compute, AiTab
 */
import type Decimal from "break_infinity.js";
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
import { Folds, TERM } from "./ai-parts";
import { IncomeTrade } from "./innovation/income-trade";
import { agentTrade, runningAgents, useAgentsStore, workingAgents } from "../state/agents.store";
import { useGeneratorStore } from "../state/generators.store";
import { useInnovationStore } from "../state/innovation.store";
import { useWorldStore } from "../state/world.store";
import { Badge, Button, Panel, PopGroup, PopRow, Slider, Stat, StatGrid } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { Manual } from "../ui/manual";
import { formatCurrency } from "../utils/money-utils";
import { builtProjects, ruledOut, sitesNow } from "../world/projects/works";
import { Cooling, Roster } from "../world/play/datacentre-panel";
import { GateChips } from "../world/play/gate-chips";
import { useGateUnlocks } from "../world/play/gates";
import { GoingFoot, LandmarkName, ReadyFoot } from "../world/play/landmarks-panel";

const fmt = (n: number | Decimal) => formatCurrency(n, { showDollarSign: false });

export function AiDataCentre() {
  useTicking(500);
  useWorldStore((s) => s.revision);
  const built = dataCentreBuilt();
  return (
    <div data-hint={built ? "datacentre" : undefined} className="flex flex-col gap-3 text-xs text-fg">
      {/* (The lessons before it stands are of its commissioning alone.) */}
      {!built && <div data-hint="datacentre"><Commission /></div>}
      {agentsOpen() && <Agents />}
      {built && (
        <>
          <Racks />
          <Wing />
        </>
      )}
    </div>
  );
}

/** One of the two to commission: its name — what it brings on hover — how it stands, and what to do about it. */
function Step({ name, state, help, children }: { name: string; state: "done" | "optional" | "now"; help: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">
          <InfoPop title={name} placement="right" trigger={<span className={TERM}>{name}</span>}>{help}</InfoPop>
        </span>
        {state === "done" && <Badge tone="good">Done</Badge>}
        {state === "optional" && <Badge>Optional</Badge>}
      </div>
      {children}
    </li>
  );
}

/**
 * WHAT CAN BE COMMISSIONED before there is a Data Centre: the pilot, and the building. Not one after the other: the
 * building does not wait on the pilot, which is often dearer in innovation than there is by then.
 */
function Commission() {
  const pilot = pilotOn();
  const blocked = useAgentsStore((s) => s.pilotBlocked)();
  const start = useAgentsStore((s) => s.startPilot);
  // (Its price is in innovation: nothing to pay it with until the HQ opens the Innovation tab.)
  const innovationOpen = useInnovationStore((s) => s.unlocks.managers?.unlocked ?? false);
  const innovation = useInnovationStore((s) => s.innovation);
  return (
    <Panel title="Commissioning" wiki="pilot" tone="ai" help="The Data Centre wakes the company's AI. A pilot on the office's own machines gives you agents before it stands; the Data Centre does not wait for one.">
      <ol className="flex flex-col divide-y divide-line-quiet">
        <Step name="The pilot" state={pilot ? "done" : "optional"}
          help={(
            <PopGroup>
              <PopRow label="AI agents" value={`Up to ${PILOT_AGENTS}`} />
              <PopRow label="Racks" value="None needed" />
              <PopRow label="Cooling water" value="None needed" />
              <PopRow label="Through a sale" value="Kept" />
              <PopRow label="Through an Ascension" value="Lost" valueClass="text-warn" />
            </PopGroup>
          )}>
          {!pilot && (
            <Manual>
              <Button size="sm" variant="primary" tone="ai" className="w-full" disabled={!!blocked || !innovationOpen} onClick={() => start()}
                title={!innovationOpen ? "Innovation comes with the HQ." : blocked === "innovation" ? "Not enough innovation yet." : "Start the pilot"}>
                <span className="flex w-full items-center justify-between gap-2">
                  <span>Start the pilot</span>
                  <span className="flex flex-col items-end leading-tight">
                    <span className="tabular-nums text-innovation">{innovationOpen && blocked === "innovation" && `${fmt(innovation)}/`}{PILOT_COST} innovation</span>
                    <IncomeTrade spend={PILOT_COST} />
                  </span>
                </span>
              </Button>
            </Manual>
          )}
        </Step>
        <Step name="The Data Centre" state="now"
          help={(
            <PopGroup>
              <PopRow label="AI meter" value="Starts to move" />
              <PopRow label="Racks" value="Open" />
              <PopRow label="Training at scale" value="Opens" />
              <PopRow label="Oversight" value="Opens" />
              <PopRow label="Innovation" value="×2" valueClass="text-innovation" />
            </PopGroup>
          )}>
          <Project id="datacentre" />
        </Step>
      </ol>
    </Panel>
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
  if (builtProjects(grid).has(id)) return <Badge tone="good">Standing</Badge>;
  if (ruledOut(grid, p)) return null;
  if (sites.has(p.structure)) return <GoingFoot p={p} />;
  // ONE AT A TIME: while another landmark goes up, this waits for it. @see projectUnderWay
  const other = PROJECTS.find((q) => sites.has(q.structure));
  if (!p.ready(owned, unlocked)) {
    return (
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 text-[0.625rem] uppercase tracking-widest text-fg-faint">Needs</span>
        <GateChips project={p} className="min-w-0 flex-1" />
      </div>
    );
  }
  if (other) return <p className="text-warn" title="One landmark goes up at a time.">Ready · waits for the {other.name}</p>;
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
    "no-room": built ? "Racks full" : "Pilot full · needs the Data Centre",
    innovation: "Not enough innovation",
    closed: "Start the pilot first",
    dark: "Racks dark after the shutdown",
  } as const;
  const half = Math.round(UNPOWERED_SHARE * 100);
  return (
    <Panel title="Agents" wiki="agents" tone="ai"
      help={`Each agent at work adds ${Math.round(AGENT_BOOST * 100)}% to all income. Agents cost innovation, not money, and a sale starts the next company with none. One powered down earns nothing and does not push the AI meter; with all of them down, the meter sinks.`}>
      <StatGrid>
        <Stat label="Spun up" value={agents} sub={Number.isFinite(room) ? `of ${room}` : undefined} title="Agents bought, of the room there is for them" />
        <Stat label="Powered" value={running} sub={unpowered ? `${unpowered} at ${half}%` : `${powered} at full`} title={`Agents in a rack out of the Data Centre's reach work at ${half}%`} />
        <Stat label="Income" value={`+${Math.round((agentBonus(workingAgents()) - 1) * 100)}%`} role="money" title="What the agents at work add to all income" />
      </StatGrid>
      <Manual>
        <Button disabled={!!blocked} onClick={() => spinUp()} title={blocked ? why[blocked] : "Spin up an agent"} className="w-full">
          <span className="flex w-full items-center justify-between gap-2">
            <span>Spin up an agent</span>
            <span className="flex flex-col items-end leading-tight">
              <span className="text-innovation">{fmt(cost)} innovation</span>
              {blocked
                ? <span className="text-[0.625rem] text-warn">{why[blocked]}</span>
                : <span className={twMerge("text-[0.625rem]", trade.net >= 1 ? "text-good" : "text-bad")}>{pct(trade.net)} income, after its price</span>}
            </span>
          </span>
        </Button>
      </Manual>
      {agents > 0 && (
        <div className="flex flex-col gap-1">
          <label className="flex justify-between tabular-nums" htmlFor="dc-power">
            <span className="text-fg-muted">Powered up</span>
            <b>{running} of {agents}</b>
          </label>
          <Slider id="dc-power" label="Agents powered up" tone="ai" min={0} max={agents} step={1} value={running} disabled={driving} onChange={setRunning} className="w-full" />
        </div>
      )}
    </Panel>
  );
}

/** THE RACKS: where the agents past the pilot's run, another to put on the map, and the water they drink. */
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
    // (On a phone the map is behind this tab.)
    if (!placing) window.dispatchEvent(new CustomEvent("startup:show-map"));
  };
  const pilot = pilotOn();
  return (
    <Panel title="Racks and cooling" hint="racks" tone="ai"
      help={`A rack runs ${agentsARack()} agents. Within ${RACK_RANGE} tiles of the Data Centre it is powered; further off, its agents work at ${Math.round(UNPOWERED_SHARE * 100)}%.${pilot ? ` The pilot's ${PILOT_AGENTS} need none.` : ""} Past ${DRY_AGENTS} agents the Data Centre needs cooling water.`}>
      <Manual>
        <Button disabled={driving || !price} onClick={arm} variant={placing ? "primary" : "secondary"} className="w-full" data-hint="add-rack"
          title={placing ? "Click a spot on the map, beside a road. Click here again to put it down." : "Then click a spot on the map, beside a road"}>
          <span className="flex w-full items-center justify-between gap-2">
            <span>{placing ? "Placing a rack: click the map" : "Add a rack"}</span>
            {price && <span className="tabular-nums text-money">{formatCurrency(price)}</span>}
          </span>
        </Button>
      </Manual>
      <Folds>
        <Roster />
        <Cooling />
      </Folds>
    </Panel>
  );
}

/** ITS TRAINING WING: the Training Data Plant, commissioned here once the Data Centre stands. */
function Wing() {
  const grid = useWorldStore((s) => s.grid);
  const p = projectDef("dataplant");
  if (!p || builtProjects(grid).has("dataplant")) return null;
  return (
    <Panel title="Training wing" wiki="training" tone="ai" help="Slop, labelled, is training data. Training goes faster and its jumps land harder, by how much slop its plants take.">
      <LandmarkName p={p} className="font-bold" />
      <Project id="dataplant" />
    </Panel>
  );
}
