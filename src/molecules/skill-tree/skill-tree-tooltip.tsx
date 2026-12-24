import { useLayoutEffect, useRef } from "react";
import { twMerge } from "tailwind-merge";
import {
  aggregateGrants,
  buildAdjacency,
  type EffectRow,
  frontierPath,
  type KeystoneSpecial,
  nodeById,
  nodeEffectRows,
  nodesFor,
  nodesToRemove,
  pathEquityCost,
  SKILL_TREE,
  specialEffectRows,
  STAT_META,
  townRows,
} from "../../game/skill-tree";
import { usePrestigeStore } from "../../state/prestige.store";
import { useSkillTreeUiStore } from "../../state/skill-tree-ui.store";
import { percent, times } from "../../game/wording";
import { isPhone } from "../../hooks/use-phone";
import { Button, FOCUS } from "../../ui/console";

const NODES = nodeById(SKILL_TREE);
const ADJ = buildAdjacency(SKILL_TREE);
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
const toneClass = (tone: "good" | "bad") =>
  tone === "good"
    ? "text-good"
    : "text-bad";

/**
 * HTML preview for the skill-tree node under the cursor. The renderer publishes
 * the hovered node + its on-screen anchor each frame (so it tracks pan/zoom);
 * this reads that plus live allocation state. Pointer-events off so it never
 * steals hover from the canvas.
 *
 * THE NODE CHOSEN by a press keeps it open, with the one button that spends
 * Equity on the tree, its price on it. On a phone it is a card along the foot
 * of the screen. @see useSkillTreeUiStore.selected
 */
export const SkillTreeTooltip = () => {
  const hovered = useSkillTreeUiStore((s) => s.hovered);
  const pinned = useSkillTreeUiStore((s) => s.selected !== null && s.selected === s.hovered?.id);
  const docked = pinned && isPhone();
  const respecMode = useSkillTreeUiStore((s) => s.respecMode);
  const allocated = usePrestigeStore((s) => s.allocated);
  const equity = usePrestigeStore((s) => s.equity);
  const respecPoints = usePrestigeStore((s) => s.respecPoints);
  const ref = useRef<HTMLDivElement>(null);

  // Keep the card inside the canvas bounds (it's positioned absolutely within
  // the overlay body, same origin as the Pixi viewport's toScreen output).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !hovered) return;
    if (docked) { el.style.left = "0"; el.style.top = "auto"; el.style.transform = "none"; return; }
    const parent = el.offsetParent as HTMLElement | null;
    const pw = parent?.clientWidth ?? window.innerWidth;
    const ph = parent?.clientHeight ?? window.innerHeight;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const pad = 8;
    // Clear the node's on-screen disc (scales with zoom) plus a small margin.
    const gap = hovered.r + 12;
    const x = clamp(hovered.x, w / 2 + pad, pw - w / 2 - pad);
    // Decide above/below from the NODE position only — not the tooltip height,
    // which grows a frame later as the route-gains content arrives (that was
    // causing an above→below flip flicker). Height is only used to clamp.
    const above = hovered.y - hovered.r > ph * 0.4;
    const top = above
      ? Math.max(hovered.y - gap, h + pad)
      : Math.min(hovered.y + gap, ph - pad - h);
    el.style.left = `${x}px`;
    el.style.top = `${top}px`;
    el.style.transform = above ? "translate(-50%, -100%)" : "translate(-50%, 0)";
  });

  if (!hovered) return null;
  const node = NODES.get(hovered.id);
  if (!node) return null;


  const effectRows = nodeEffectRows(node);
  const isAllocated = allocated.includes(node.id);
  const nextCost = usePrestigeStore.getState().getNextCost();
  const affordable = equity.gte(nextCost);

  // Compute the previewed route HERE (not from the store) so it's present on the
  // same frame as the base bonuses — the renderer publishes its copy a frame
  // later, which made the route-gains section pop in and flicker.
  const allocatedSet = new Set(allocated);
  const routePath = respecMode
    ? nodesToRemove(SKILL_TREE, allocatedSet, node.id, ADJ) // refund subtree
    : isAllocated
      ? []
      : frontierPath(SKILL_TREE, allocatedSet, node.id, ADJ); // path to reach it

  // Multi-step route to a node you can't reach directly yet.
  const onPathToHere = !respecMode && routePath.length > 1;
  const routeCost = onPathToHere ? pathEquityCost(allocated.length, routePath.length) : 0;
  const routeAffordable = equity.gte(routeCost);
  // Route gains account for EVERY multiplier on the path (minors, travel,
  // notables, keystones), plus the keystones' structural reshapes — so there's
  // no separate node list needed.
  const routeTotals = onPathToHere
    ? aggregateGrants(routePath.flatMap((id) => NODES.get(id)?.grants ?? []))
    : [];
  const routeStructural: EffectRow[] = onPathToHere
    ? [
        ...new Set(
          routePath
            .map((id) => NODES.get(id)?.special)
            .filter((s): s is KeystoneSpecial => !!s),
        ),
      ].flatMap(specialEffectRows).concat(
        townRows(routePath.flatMap((id) => { const t = NODES.get(id)?.town; return t ? [t] : []; })),
      )
    : [];
  // Respec mode: routePath is the subtree this node's refund would remove.
  const refundCount = respecMode ? routePath.length : 0;
  const enoughPoints = respecPoints >= refundCount;
  // WHAT THE BUTTON DOES: as much of the route as the Equity covers, or of the refund as the points do.
  const buys = nodesFor(allocated.length, equity.toNumber(), respecMode ? 0 : routePath.length);
  const refunds = Math.min(refundCount, respecPoints);
  const nodes = (n: number) => `${n} ${n === 1 ? "node" : "nodes"}`;

  return (
    <div
      ref={ref}
      role={pinned ? "group" : undefined}
      aria-label={pinned ? node.title : undefined}
      className={twMerge("pointer-events-none absolute z-10 w-60", pinned && "pointer-events-auto", docked && "bottom-0 w-full")}
      style={docked ? { left: 0 } : {
        left: hovered.x,
        top: hovered.y - hovered.r - 12,
        transform: "translate(-50%, -100%)",
      }}
    >
      <div className={twMerge("border border-line-strong border-t-2 border-t-console bg-surface-3 text-xs text-fg", docked && "flex max-h-[45dvh] flex-col")}>
        <div className="flex items-baseline justify-between gap-2 border-b border-line-quiet px-3 py-2">
          <span className="font-display text-[0.6875rem] uppercase tracking-widest">{node.title}</span>
          <span className="flex items-baseline gap-2 text-[0.625rem] uppercase tracking-widest text-fg-faint">
            {node.kind}
            {pinned && (
              <button type="button" aria-label="Close" onClick={() => useSkillTreeUiStore.getState().setSelected(null)}
                className={twMerge("-my-1 -mr-1 cursor-pointer px-1 py-1 text-xs text-fg-muted hover:text-fg", FOCUS)}>✕</button>
            )}
          </span>
        </div>

        <div className={docked ? "min-h-0 overflow-y-auto" : undefined}>
        {effectRows.length > 0 ? (
          <div className="flex flex-col gap-1 px-3 py-2">
            {effectRows.map((row, i) => (
              <span key={i} className={toneClass(row.tone)}>
                {row.label}
              </span>
            ))}
          </div>
        ) : (
          <p className="px-3 py-2 text-fg-muted">Pathway node — no bonus</p>
        )}

        <div className="border-t border-line-quiet bg-surface-2/50 px-3 py-2 text-[0.6875rem] tabular-nums">
          {refundCount > 0 ? (
            <span
              className={
                enoughPoints
                  ? "text-bad"
                  : "text-warn"
              }
            >
              Refund: {refundCount} {refundCount === 1 ? "node" : "nodes"} ·{" "}
              {refundCount} {refundCount === 1 ? "pt" : "pts"}
              {enoughPoints ? "" : ` (only ${respecPoints})`}
            </span>
          ) : isAllocated ? (
            <span className="text-good">
              ✓ Allocated
            </span>
          ) : respecMode ? (
            <span className="text-fg-muted">Not allocated</span>
          ) : onPathToHere ? (
            <span
              className={
                routeAffordable
                  ? "text-info"
                  : "text-bad"
              }
            >
              Reach: {routePath.length} nodes · {routeCost} Equity
              {routeAffordable ? "" : " (can't afford)"}
            </span>
          ) : (
            <span
              className={
                affordable
                  ? "text-fg"
                  : "text-bad"
              }
            >
              Cost: {nextCost} Equity{affordable ? "" : " (can't afford)"}
            </span>
          )}
        </div>

        {(routeTotals.length > 0 || routeStructural.length > 0) && (
          <div className="border-t border-line-quiet px-3 pb-2.5 pt-2">
            <p className="mb-1 text-[0.625rem] uppercase tracking-widest text-innovation">
              Route gains
            </p>
            <div className="flex flex-col gap-0.5 text-[0.6875rem] tabular-nums">
              {routeTotals.map((t) => {
                const meta = STAT_META[t.stat];
                const pctGood = meta.good === "up" ? t.pct >= 0 : t.pct <= 0;
                const multGood = meta.good === "up" ? t.mult >= 1 : t.mult <= 1;
                return (
                  <div key={t.stat} className="flex items-baseline justify-between gap-2">
                    <span className="opacity-70">{meta.label}</span>
                    <span className="flex items-baseline gap-1 font-semibold">
                      {t.pct !== 0 && (
                        <span className={toneClass(pctGood ? "good" : "bad")}>
                          {percent(t.pct)}
                        </span>
                      )}
                      {t.mult !== 1 && (
                        <span className={toneClass(multGood ? "good" : "bad")}>
                          {times(t.mult)}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
              {routeStructural.map((row, i) => (
                <div key={`s${i}`} className={`font-semibold ${toneClass(row.tone)}`}>
                  {row.label}
                </div>
              ))}
            </div>
          </div>
        )}
        </div>

        {/* THE ONE BUTTON THAT SPENDS, on the node chosen. */}
        {pinned && !respecMode && !isAllocated && (
          <div className="border-t border-line-quiet p-2">
            <Button variant={buys.count === routePath.length ? "primary" : "secondary"} size={docked ? "md" : "sm"} className="w-full"
              disabled={buys.count === 0} onClick={() => usePrestigeStore.getState().allocatePath(node.id)}>
              {buys.count === 0 ? "Not enough Equity"
                : buys.count < routePath.length ? `Buy the first ${buys.count} · ${buys.cost} Equity`
                  : `Buy${buys.count > 1 ? ` ${nodes(buys.count)}` : ""} · ${buys.cost} Equity`}
            </Button>
          </div>
        )}
        {pinned && refunds > 0 && (
          <div className="border-t border-line-quiet p-2">
            <Button variant="danger" size={docked ? "md" : "sm"} className="w-full" onClick={() => usePrestigeStore.getState().respecPath(node.id)}>
              Refund {nodes(refunds)} · {refunds} {refunds === 1 ? "respec" : "respecs"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
