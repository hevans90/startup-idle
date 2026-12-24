import { useState } from "react";
import { twMerge } from "tailwind-merge";
import {
  aggregateGrants,
  type BonusStat,
  type EffectRow,
  nodeById,
  nodeEffectRows,
  type SkillNode,
  SKILL_TREE,
  STAT_META,
  type StatTotal,
  townRows,
} from "../../game/skill-tree";
import { usePrestigeStore } from "../../state/prestige.store";
import { useSkillTreeUiStore } from "../../state/skill-tree-ui.store";
import { ModifierTag } from "../../ui/ModifierTag";
import { percent, times } from "../../game/wording";
import { isPhone } from "../../hooks/use-phone";
import { Empty, FOCUS } from "../../ui/console";

const NODES = nodeById(SKILL_TREE);
const toneClass = (tone: "good" | "bad") =>
  tone === "good"
    ? "text-good"
    : "text-bad";

const spotlight = (ids: string[]) =>
  useSkillTreeUiStore.getState().setHighlightIds(ids);
const clearSpotlight = () => useSkillTreeUiStore.getState().setHighlightIds([]);

const goodClass = "text-good";
const badClass = "text-bad";

const STAT_MOD_KEY: Partial<Record<BonusStat, string>> = {
  money: "prestigeMoney",
  innovation: "prestigeInnovation",
  valuation: "prestigeValuation",
  employeeOutput: "prestigeEmployeeOutput",
  hireCost: "prestigeHireCost",
  equity: "prestigeEquity",
  autoBuy: "prestigeAutoBuy",
  singularity: "prestigeSingularity",
  headcount: "headcountMoney",
  satisfactionGain: "prestigeSatisfactionGain",
  managerSpeed: "prestigeManagerSpeed",
  // No `internOutput`, though `prestigeInternOutput` is a real modifier key
  // and the entry read perfectly: intern output comes from a SPECIAL
  // (`internsCrippled`), not from a node's grant, so it is not a `BonusStat`
  // and nothing could ever look it up here.
};

/**
 * Right-hand panel summarising what your allocated passives do. The headline is
 * the **computed totals** — every grant folded into one net figure per stat —
 * followed by the individual keystones and notables (their reshape twists are
 * worth reading). The totals are the real modifiers applied to the economy.
 */
export const SkillTreeBonuses = () => {
  const allocated = usePrestigeStore((s) => s.allocated);
  const [open, setOpen] = useState(() => !isPhone());

  const nodes = allocated
    .map((id) => NODES.get(id))
    .filter((n): n is SkillNode => !!n);

  const totals = aggregateGrants(nodes.flatMap((n) => n.grants ?? []));
  // The map's effects (build speed, desks, rent…) folded as the deck folds them.
  const townTotals = townRows(nodes.flatMap((n) => (n.town ? [n.town] : [])));
  const keystones = nodes.filter((n) => n.kind === "keystone");
  const notables = nodes.filter((n) => n.kind === "notable");

  // Minors grouped per cluster, with ids so a hover can spotlight them all.
  // (All minors in a cluster share the same per-node effect rows.)
  const minorGroups = new Map<
    string,
    { name: string; count: number; ids: string[]; rows: EffectRow[] }
  >();
  for (const m of nodes) {
    if (m.kind !== "minor") continue;
    const g =
      minorGroups.get(m.cluster) ??
      { name: m.title, count: 0, ids: [], rows: nodeEffectRows(m) };
    g.count += 1;
    g.ids.push(m.id);
    minorGroups.set(m.cluster, g);
  }

  // ITS HEADER SHUTS IT, to a tab at the corner: shut on a phone until it is asked for, the screen being the tree's.
  const header = (
    <button type="button" aria-expanded={open} onClick={() => { clearSpotlight(); setOpen(!open); }}
      className={twMerge("flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 text-left font-display text-sm uppercase tracking-wider", FOCUS)}>
      Allocated bonuses
      <span aria-hidden className={twMerge("text-fg-muted transition-transform", open ? "rotate-90" : "")}>›</span>
    </button>
  );
  if (!open) return <div className="pointer-events-auto absolute right-0 top-0 border-b border-l border-line bg-surface-1/95 px-3 text-fg">{header}</div>;

  return (
    <div className={twMerge("pointer-events-auto absolute inset-y-0 right-0 w-72 overflow-y-auto border-l border-line bg-surface-1/85 p-3 text-fg",
      isPhone() && "bottom-auto z-20 max-h-[70%] w-full border-b border-l-0 bg-surface-1 pt-0")}>
      {header}
      <p className="mb-3 text-[0.6875rem] opacity-50">
        {nodes.length} {nodes.length === 1 ? "node" : "nodes"} · {totals.length}{" "}
        {totals.length === 1 ? "stat" : "stats"} affected
      </p>

      {nodes.length === 0 && (
        <Empty opens="Allocate one to see what they add up to.">No nodes yet.</Empty>
      )}

      {(totals.length > 0 || townTotals.length > 0) && (
        <Section label="Totals" color="text-innovation">
          {totals.map((t) => (
            <TotalRow key={t.stat} total={t} />
          ))}
          {townTotals.map((r) => (
            <div key={r.label} className={`bg-surface-2/70 px-2 py-1 text-xs font-semibold ${toneClass(r.tone)}`}>
              {r.label}
            </div>
          ))}
        </Section>
      )}

      {keystones.length > 0 && (
        <Section label="Keystones" color="text-bad">
          {keystones.map((k) => (
            <Row key={k.id} title={k.title} rows={nodeEffectRows(k)} ids={[k.id]} />
          ))}
        </Section>
      )}

      {notables.length > 0 && (
        <Section label="Notables" color="text-warn">
          {notables.map((n) => (
            <Row key={n.id} title={n.title} rows={nodeEffectRows(n)} ids={[n.id]} />
          ))}
        </Section>
      )}

      {minorGroups.size > 0 && (
        <Section label="Minor nodes" color="text-good">
          {[...minorGroups.entries()].map(([cluster, g]) => (
            <Row key={cluster} title={`${g.name} ×${g.count}`} rows={g.rows} ids={g.ids} />
          ))}
        </Section>
      )}
    </div>
  );
};

/** One aggregated stat line: label + net % and/or × multiplier, coloured by
 * whether each part helps (green) or hurts (rose) given the stat's direction. */
const TotalRow = ({ total }: { total: StatTotal }) => {
  const meta = STAT_META[total.stat];
  const modKey = STAT_MOD_KEY[total.stat];
  const pctGood = meta.good === "up" ? total.pct >= 0 : total.pct <= 0;
  const multGood = meta.good === "up" ? total.mult >= 1 : total.mult <= 1;
  const valueSpan = (
    <span className="flex items-baseline gap-1.5 text-xs font-semibold tabular-nums">
      {total.pct !== 0 && (
        <span className={pctGood ? goodClass : badClass}>{percent(total.pct)}</span>
      )}
      {total.mult !== 1 && (
        <span className={multGood ? goodClass : badClass}>{times(total.mult)}</span>
      )}
    </span>
  );
  return (
    <div className="flex items-baseline justify-between gap-2 bg-surface-2/70 px-2 py-1">
      <span className="text-xs">
        {modKey ? <ModifierTag modKey={modKey}>{meta.label}</ModifierTag> : meta.label}
      </span>
      {valueSpan}
    </div>
  );
};

const Section = ({
  label,
  color,
  children,
}: {
  label: string;
  color: string;
  children: React.ReactNode;
}) => (
  <div className="mb-3">
    <p className={`mb-1 text-[0.625rem] uppercase tracking-widest ${color}`}>
      {label}
    </p>
    <div className="flex flex-col gap-1.5">{children}</div>
  </div>
);

const Row = ({
  title,
  rows,
  ids,
}: {
  title: string;
  rows: EffectRow[];
  ids: string[];
}) => (
  <div
    onMouseEnter={() => spotlight(ids)}
    onMouseLeave={clearSpotlight}
    className="cursor-default bg-surface-2/70 px-2 py-1 transition-colors hover:bg-innovation/20"
  >
    <div className="text-xs font-medium">{title}</div>
    {rows.map((row, i) => (
      <div key={i} className={`text-[0.6875rem] ${toneClass(row.tone)}`}>
        {row.label}
      </div>
    ))}
  </div>
);
