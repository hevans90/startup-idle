import { IconSearch, IconX } from "@tabler/icons-react";
import { useEffect, useRef } from "react";
import { nodeCost } from "../../game/skill-tree";
import { usePrestigeStore, RESPECS_PER_EXIT } from "../../state/prestige.store";
import { useSkillTreeUiStore } from "../../state/skill-tree-ui.store";
import { twMerge } from "tailwind-merge";
import { Button, FOCUS, IconButton, Label, Num, Text, takesEscape, useFocusKept } from "../../ui/console";
import { formatCurrency } from "../../utils/money-utils";
import { SkillTreeBonuses } from "./skill-tree-bonuses";
import { SkillTreeCanvas } from "./skill-tree-canvas";
import { SkillTreeTooltip } from "./skill-tree-tooltip";

/**
 * Full-screen skill tree. Lives in its own viewport so the tree has
 * room to breathe (a 1/3-width sidebar is too cramped for a PoE-style tree).
 * Close with its button or the Esc key.
 */
export const SkillTreeOverlay = ({ onClose }: { onClose: () => void }) => {
  const equity = usePrestigeStore((s) => s.equity);
  const exits = usePrestigeStore((s) => s.exits);
  const respecPoints = usePrestigeStore((s) => s.respecPoints);
  const allocated = usePrestigeStore((s) => s.allocated.length);
  const respecMode = useSkillTreeUiStore((s) => s.respecMode);
  const search = useSkillTreeUiStore((s) => s.search);
  // The keyboard is its own while it is up: no Tab or Enter goes to the page behind. @see useFocusKept
  const box = useRef<HTMLDivElement>(null);
  useFocusKept(box);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!takesEscape(e, box.current)) return;
      // Esc shuts the chosen node's card first, then clears an active search, otherwise closes the tree.
      if (useSkillTreeUiStore.getState().selected) {
        useSkillTreeUiStore.getState().setSelected(null);
      } else if (useSkillTreeUiStore.getState().search) {
        useSkillTreeUiStore.getState().setSearch("");
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Reset transient UI (respec mode, search, hover spotlight) when the tree closes.
  useEffect(
    () => () => {
      const ui = useSkillTreeUiStore.getState();
      ui.setRespecMode(false);
      ui.setSearch("");
      ui.setHighlightIds([]);
    },
    [],
  );

  // Drop out of respec mode when you run out of points (the toggle is disabled,
  // so this avoids getting stuck in it).
  useEffect(() => {
    if (respecPoints < 1 && respecMode) {
      useSkillTreeUiStore.getState().setRespecMode(false);
    }
  }, [respecPoints, respecMode]);

  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="The skill tree" data-hint="skill-tree" className="fixed inset-0 z-50 flex flex-col bg-surface-0 text-fg outline-none">
      {/* THE HEADER: what there is to spend, the search, respec, and the way out. */}
      <div className="relative flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line-quiet bg-surface-1 px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <Text as="h2" text="Skill tree" className="font-display uppercase tracking-wider max-md:w-full" />
          <span><Label>Equity</Label> <Num className="font-display text-base text-valuation">{formatCurrency(equity, { showDollarSign: false })}</Num></span>
          <span><Label>Next node</Label> <Num className={equity.gte(nodeCost(allocated)) ? "text-good" : undefined}>{nodeCost(allocated)}</Num></span>
          <span><Label>Exits</Label> <Num>{exits}</Num></span>
          <span><Label>Allocated</Label> <Num>{allocated}</Num></span>
          <span><Label>Respecs</Label> <Num className="text-bad">{respecPoints}</Num></span>
        </div>

        <div className="relative">
          <IconSearch size="0.9375rem" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-faint" />
          <input
            type="text"
            value={search}
            onChange={(e) => useSkillTreeUiStore.getState().setSearch(e.target.value)}
            placeholder="Search nodes…"
            aria-label="Search nodes"
            className={twMerge("w-56 border border-line bg-surface-1 py-1 pl-8 pr-7 text-xs text-fg placeholder:text-fg-faint focus:border-console", FOCUS)}
          />
          {search && (
            <IconButton label="Clear search" className="absolute right-0.5 top-1/2 -translate-y-1/2" onClick={() => useSkillTreeUiStore.getState().setSearch("")}>
              <IconX size="0.875rem" />
            </IconButton>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" disabled={exits < 1} confirm="Spend 1 Exit?" onClick={() => usePrestigeStore.getState().buyRespecs()}>
            Buy {RESPECS_PER_EXIT} respecs (1 Exit)
          </Button>
          <Button size="sm" variant={respecMode ? "danger" : "secondary"} aria-pressed={respecMode}
            disabled={respecPoints < 1}
            title={respecPoints < 1 ? "Buy respec points with an Exit first" : undefined}
            className={respecMode ? "bg-bad-soft" : undefined}
            onClick={() => useSkillTreeUiStore.getState().setRespecMode(!respecMode)}>
            {respecMode ? "Respeccing…" : "Respec"}
          </Button>
          {/* THE WAY OUT, said and set apart from the respecs; in the corner on a phone. */}
          <Button size="sm" title="Esc" onClick={onClose} className="ml-4 max-md:absolute max-md:right-3 max-md:top-2">
            Close <IconX aria-hidden size="0.875rem" />
          </Button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <SkillTreeCanvas />
        <SkillTreeTooltip />
        <SkillTreeBonuses />
        {respecMode && (
          <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap border border-bad-line bg-bad-soft px-3 py-1 text-xs text-bad max-md:top-10">
            Choose a node to refund · 1 respec each
          </div>
        )}
      </div>
    </div>
  );
};
