/**
 * WHAT THE AI HAS LEFT IN A FOUNDER, as their card and badge show them: the
 * traits fused into them, each with what it does; the marks its books bound
 * to them; and the marks this generation's choices will bind at the
 * Ascension. @see game/fusion, game/imprints
 */
import { FUSIONS, fusedInto, imprintsOf } from "../game/fusion";
import { anyMarks, imprintRows } from "../game/imprints";
import { trait } from "../game/traits";
import { useGenerationStore } from "../state/generation.store";
import { useQuestStore } from "../state/quest.store";

export function FusedTraits({ founder }: { founder: string }) {
  useGenerationStore((s) => s.fused[founder]);
  useGenerationStore((s) => s.imprints?.[founder]);
  const pending = useQuestStore((s) => s.marks?.[founder]);
  const traits = fusedInto(founder);
  const bound = imprintsOf(founder);
  if (!traits.length && !anyMarks(bound) && !anyMarks(pending)) return null;
  return (
    <div className="mt-2 border-l-2 border-ai bg-ai-soft px-2 py-1.5 text-[0.6875rem] leading-snug text-ai">
      {traits.length > 0 && <p className="font-semibold">Fused with the AI</p>}
      {traits.map((t, k) => (
        <p key={k} title={trait(t).memo}><b>{trait(t).name}</b>: {FUSIONS[t].text}</p>
      ))}
      {anyMarks(bound) && (
        <p title="What the choices in the AI's books bound to this founder, for good">
          <b>Bound by its books</b>: {imprintRows(bound).join(" · ")}
        </p>
      )}
      {anyMarks(pending) && (
        <p className="opacity-80" title="What this generation's choices will bind at the Ascension">
          <b>At the Ascension</b>: {imprintRows(pending).join(" · ")}
        </p>
      )}
    </div>
  );
}
