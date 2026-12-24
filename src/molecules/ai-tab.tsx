/**
 * THE AI TAB: the company's AI, during a run, while you are in charge — and
 * everything about it is here. A strip of what it carries between companies
 * (its generation, the Weights banked and what an Ascension now would bank),
 * then three views: THE DATA CENTRE (commissioning it, its agents, racks and
 * cooling), THE MODEL (what the agents are put to, training, its hands on the
 * map, what it is becoming) and IT (containment, and what is behind the seals).
 * Clicking the Data Centre on the map opens it. Under AI mode there is no tab:
 * the sidebar is AiAtWork. @see AiDataCentre, AiModel, AiIt
 */
import { ascensionWeights } from "../game/ascension";
import { MODULES } from "../game/modules";
import { breachCount, useHorrorOff } from "../home/breaches";
import { useTicking } from "../hooks/use-ticking";
import { assignment, sealsBroken, testingNow } from "../state/agents.store";
import { useAiTabStore, type AiView } from "../state/ai-tab.store";
import { useGenerationStore } from "../state/generation.store";
import { Badge, EntityGlitch, Stat, StatGrid, Tabs, entityGlitch, type TabItem } from "../ui/console";
import { formatCurrency } from "../utils/money-utils";
import { AiDataCentre } from "./ai-datacentre";
import { AiIt } from "./ai-it";
import { AiModel } from "./ai-model";
import { ItEye, TYPED } from "./it-eye";

/**
 * ITS TAB'S MARK: an eye, typed, and it is watching — it looks to whichever
 * side the pointer is on, and blinks now and then. Dim until the first seal is
 * broken, and in its colour after.
 */
const Eye = ({ lit }: { lit: boolean }) => <ItEye dim={!lit} label={lit ? "An eye" : "Redacted"} />;

export function AiTab() {
  useTicking(2000);
  const g = useGenerationStore();
  const view = useAiTabStore((s) => s.view);
  const setView = useAiTabStore((s) => s.setView);
  const off = useHorrorOff();
  const slotted = MODULES.filter((m) => g.slotted.includes(m.id));
  // IT, unnamed until the first seal is broken; and marked while it holds agents of yours. @see AiIt
  const a = assignment();
  const known = breachCount() >= 1;
  // (Torn as it is: harder with each seal gone. Its words are left alone here, so the eye is always an eye. @see entityGlitch)
  const itName = off ? "Oversight" : (
    <EntityGlitch as="span" {...entityGlitch(sealsBroken())} text={false} className="inline-flex items-center gap-1.5">
      <Eye lit={known} />
      {known && <span className="text-bad" style={{ fontFamily: TYPED, fontSize: "1rem", lineHeight: 1 }}>IT</span>}
    </EntityGlitch>
  );
  const alert = a.it > 0;
  // (And while it tests the watch, with agents running: said on its tab, wherever you are looking.)
  const testing = !off && a.running > 0 && testingNow().on;
  const tabs: TabItem<AiView>[] = [
    { id: "datacentre", label: "Data Centre" },
    { id: "model", label: "The Model" },
    { id: "it", label: itName, badge: testing ? <Badge tone="bad">Test</Badge> : alert ? <Badge tone="bad">{a.it}</Badge> : undefined },
  ];
  return (
    <div data-hint="ai-tab" className="flex flex-col gap-3 p-2 text-xs text-fg">
      <StatGrid>
        <Stat label="Generation" value={g.generation} title={slotted.length ? `Slotted: ${slotted.map((m) => `${m.name} ${g.modules[m.id] ?? 0}`).join(" · ")}` : "Which generation of the model this is: one more at each Ascension"} />
        <Stat label="Weights" value={formatCurrency(g.weights, { showDollarSign: false })} role="weights" title="Spent in the Machine between companies, on the founder screen" />
        <Stat label="At Ascension" value={`+${formatCurrency(ascensionWeights(), { showDollarSign: false })}`} role="weights" title="Weights an Ascension now would bank: training done, Equity sold for, most agents run" />
      </StatGrid>
      <Tabs label="The AI tab's views" tabs={tabs} value={view} onChange={setView} fill />
      {view === "datacentre" && <AiDataCentre />}
      {view === "model" && <AiModel />}
      {view === "it" && <AiIt />}
    </div>
  );
}
