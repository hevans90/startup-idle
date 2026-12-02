/**
 * THE AI TAB: the company's AI, during a run, while you are in charge — a
 * strip of what it carries between companies (its generation, the Weights
 * banked and what an Ascension now would bank, the modules slotted on hover),
 * then the Data Centre's control room, and its book a line that opens.
 * Clicking the Data Centre on the map opens it. Under AI mode there is no tab:
 * the sidebar is AiAtWork. @see DataCentre, ModelShop
 */
import { MODULES } from "../game/modules";
import { bookNow } from "../game/quests/books";
import { useGenerationStore } from "../state/generation.store";
import { useQuestStore } from "../state/quest.store";
import { DataCentre } from "../world/play/datacentre-panel";
import { QuestDossier } from "../quest-ui/arc";
import { Fold, Num } from "../ui/console";
import { ascensionWeights } from "../game/ascension";
import { natureName, natureNow } from "../game/natures";
import { useTicking } from "../hooks/use-ticking";
import { NatureSays } from "./negotiation-parts";

export function AiTab() {
  useTicking(2000);
  const g = useGenerationStore();
  const answered = Object.keys(useQuestStore((s) => s.chapters)).length;
  const book = bookNow(), chapters = book.chapters.length;
  const nature = natureNow();
  const slotted = MODULES.filter((m) => g.slotted.includes(m.id));
  return (
    <div data-hint="ai-tab" className="flex flex-col gap-2 p-2 text-xs text-fg">
      <p className="flex flex-wrap gap-x-3 tabular-nums text-fg-muted"
        title={slotted.length ? `Slotted: ${slotted.map((m) => `${m.name} ${g.modules[m.id] ?? 0}`).join(" · ")}` : undefined}>
        <span>Generation <Num>{g.generation}</Num></span>
        <span title="Spent on modules between companies, on the founder screen"><Num role="weights">{g.weights}</Num> Weights</span>
        <span title="Weights an Ascension now would bank: training runs, Equity sold for, most agents run">+<Num role="weights">{ascensionWeights()}</Num> at the Ascension</span>
      </p>
      {/* ITS NATURE, from the talk at the last Ascension. @see game/natures */}
      {nature && (
        <Fold label="Its nature" value={natureName(nature)}>
          <NatureSays nature={nature} />
        </Fold>
      )}
      <DataCentre />
      {chapters > 0 && (
        <Fold label="Its book" value={`${book.title} · ${answered}/${chapters}`}>
          <QuestDossier bare />
        </Fold>
      )}
    </div>
  );
}
