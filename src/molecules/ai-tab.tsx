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
import { redacted } from "../home/seals";
import { useTicking } from "../hooks/use-ticking";
import { assignment } from "../state/agents.store";
import { useAiTabStore, type AiView } from "../state/ai-tab.store";
import { useGenerationStore } from "../state/generation.store";
import { Num, Segmented } from "../ui/console";
import { AiDataCentre } from "./ai-datacentre";
import { AiIt } from "./ai-it";
import { AiModel } from "./ai-model";

export function AiTab() {
  useTicking(2000);
  const g = useGenerationStore();
  const view = useAiTabStore((s) => s.view);
  const setView = useAiTabStore((s) => s.setView);
  const off = useHorrorOff();
  const slotted = MODULES.filter((m) => g.slotted.includes(m.id));
  // IT, unnamed until the first seal is broken; and marked while it holds agents of yours. @see AiIt
  const a = assignment();
  const itName = off ? "Oversight" : breachCount() >= 1 ? "It" : redacted("It");
  const alert = a.it > 0;
  const options: { value: AiView; label: string }[] = [
    { value: "datacentre", label: "Data Centre" },
    { value: "model", label: "The Model" },
    { value: "it", label: alert ? `${itName} !` : itName },
  ];
  return (
    <div data-hint="ai-tab" className="flex flex-col gap-2 p-2 text-xs text-fg">
      <p className="flex flex-wrap gap-x-3 tabular-nums text-fg-muted"
        title={slotted.length ? `Slotted: ${slotted.map((m) => `${m.name} ${g.modules[m.id] ?? 0}`).join(" · ")}` : undefined}>
        <span>Generation <Num>{g.generation}</Num></span>
        <span title="Spent in the Machine between companies, on the founder screen"><Num role="weights">{g.weights}</Num> Weights</span>
        <span title="Weights an Ascension now would bank: training done, Equity sold for, most agents run">+<Num role="weights">{ascensionWeights()}</Num> at the Ascension</span>
      </p>
      <Segmented label="The AI tab's views" value={view} onChange={setView} options={options} />
      {view === "datacentre" && <AiDataCentre />}
      {view === "model" && <AiModel />}
      {view === "it" && <AiIt />}
    </div>
  );
}
