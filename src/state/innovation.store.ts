import Decimal from "break_infinity.js";
import { formatDistanceToNow } from "date-fns";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  coerceDecimal,
  decimalReplacer,
  decimalReviver,
} from "./_break_infinity.decimals";
import type { FeatureId } from "../game/projects";
import { percent } from "../game/wording";
import { useFounderStore } from "./founder.store";
import { usePrestigeStore } from "./prestige.store";

const LOCAL_STORAGE_KEY = "innovation";

/**
 * WHAT THE TAB HAS OPENED: opened by a project, never bought — `cost` is what
 * an old save paid for it before that, refunded once. @see grantFeatures
 */
const unlockInitialState = {
  managers: { unlocked: false, cost: new Decimal(0) },
  employeeManagement: { unlocked: false, cost: new Decimal(0) },
  leaders: { unlocked: false, cost: new Decimal(0) },
};

export const PROGRESS_THRESHOLD = new Decimal(100);
export const MANGER_TICK_INTERVAL = 200;

type UnlockKeys = keyof typeof unlockInitialState;

/** What each project's grant opens here: the HQ, managers and employee management; the Talent Agency, leaders. @see ProjectDef.grants */
const OPENED_BY: Partial<Record<FeatureId, UnlockKeys[]>> = { managers: ["managers", "employeeManagement"], leaders: ["leaders"] };

export const ManagerKeyValues = ["agile", "corpo", "sales"] as const;
export type ManagerKeys = (typeof ManagerKeyValues)[number];

/** Sum of integer tiers across all manager tracks (budget for employee management). */
export function getManagementTierTotal(): number {
  const { managers } = useInnovationStore.getState();
  return ManagerKeyValues.reduce(
    (sum, key) => sum + managers[key].tier.floor().toNumber(),
    0
  );
}

export type ManagerBonusType = "innovation" | "employee" | "valuation";

export type ManagerState = {
  assignment: Decimal;
  progress: Decimal;
  tier: Decimal;
  tierScalingExponent: Decimal;
  growthRate: Decimal;
  estimateToNextTier: string;
  bonusType: ManagerBonusType;
  bonusMultiplierGrowthPerTier: Decimal;
  bonusMultiplier: Decimal;
};

export const baseManagerCost = new Decimal(1);
export const managerCostGrowth = new Decimal(1.5);

/**
 * WHAT INNOVATION HELD MULTIPLIES everything by: 1 + log₁₀(held + 1), the log
 * term steepened by the founder "Hacker". @see getMultiplier
 */
export const boostOf = (held: Decimal): number =>
  1 + useFounderStore.getState().innovationLogMult * Decimal.log10(Decimal.max(held, 0).add(1));

/**
 * WHAT A CHANGE TO WHAT IS HELD DOES TO INCOME, as a factor: a spend below
 * nought, a refund above. Every price paid in innovation is told with it.
 * @see agentTrade, IncomeTrade
 */
export const boostAfter = (change: Decimal | number): number => {
  const held = coerceDecimal(useInnovationStore.getState().innovation);
  return boostOf(held.add(change)) / boostOf(held);
};

/** The same of a spend (or, below nought, a refund), as said beside its price: "−42%" — or null, if it cannot be paid or is too little to say. */
export const incomeAfter = (spend: Decimal | number): string | null => {
  if (coerceDecimal(useInnovationStore.getState().innovation).lt(spend)) return null;
  const p = (boostAfter(new Decimal(spend).neg()) - 1) * 100;
  return Math.abs(p) < 0.05 ? null : percent(p);
};

/** What assigning one more manager costs, whatever the tab's amount is set to. */
export const nextManagerCost = (key: ManagerKeys): Decimal =>
  baseManagerCost.mul(managerCostGrowth.pow(useInnovationStore.getState().managers[key].assignment));

export function getManagerCost(key: ManagerKeys): {
  count: number;
  totalCost: Decimal;
} {
  const { innovation, managers, assignment } = useInnovationStore.getState();
  const currentAssignments = managers[key].assignment;

  const base = baseManagerCost;
  const growth = managerCostGrowth;

  if (assignment === "max") {
    const a = base.mul(growth.pow(currentAssignments)); // cost of next manager
    const r = growth;

    const numerator = innovation.mul(r.sub(1));
    const insideLog = numerator.div(a).add(1);

    const maxCount = new Decimal(Decimal.log(insideLog, r.toNumber())).floor();

    if (maxCount.lessThanOrEqualTo(0)) {
      // Return cost for 1 manager even if unaffordable
      const totalCost = a;
      return {
        count: 1,
        totalCost,
      };
    }

    const totalCost = base
      .mul(growth.pow(currentAssignments))
      .mul(growth.pow(maxCount).sub(1))
      .div(growth.sub(1));

    return {
      count: maxCount.toNumber(),
      totalCost,
    };
  } else {
    const totalCost = base
      .mul(growth.pow(currentAssignments))
      .mul(growth.pow(assignment).sub(1))
      .div(growth.sub(1));

    return {
      count: assignment,
      totalCost,
    };
  }
}

export function getManagerRefund(key: ManagerKeys): {
  count: number;
  totalRefund: Decimal;
} {
  const { managers, assignment } = useInnovationStore.getState();
  const currentAssignments = managers[key].assignment;

  const base = baseManagerCost;
  const growth = managerCostGrowth;

  if (currentAssignments.lte(0)) {
    return { count: 0, totalRefund: new Decimal(0) };
  }

  const maxUnassign =
    assignment === "max"
      ? currentAssignments.toNumber()
      : Math.min(assignment, currentAssignments.toNumber());

  const refundStart = currentAssignments.sub(maxUnassign);

  const totalRefund = base
    .mul(growth.pow(refundStart))
    .mul(growth.pow(maxUnassign).sub(1))
    .div(growth.sub(1));

  return {
    count: maxUnassign,
    totalRefund,
  };
}

/** How long to the next tier, as a bare length of time ("5 minutes": the row says "next in"); "∞…" when there is none coming. */
export const estimateTimeToNextTierFormatted = (
  manager: {
    assignment: Decimal;
    progress: Decimal;
    tier: Decimal;
    tierScalingExponent: Decimal;
    growthRate: Decimal;
  },
  /** Same speed applied in tickManagers: the founder's and the skill tree's. */
  speedMult = 1
): string => {
  if (manager.assignment.equals(0)) return "∞";

  const tierModifier = Decimal.pow(manager.tierScalingExponent, manager.tier);
  const gainPerTick = manager.assignment
    .mul(manager.growthRate)
    .div(tierModifier)
    .mul(speedMult);

  if (gainPerTick.equals(0)) return "∞ (no gain)";

  const remaining = PROGRESS_THRESHOLD.sub(manager.progress);
  const ticksNeeded = remaining.div(gainPerTick);
  const estimatedTimeMs = ticksNeeded.mul(MANGER_TICK_INTERVAL).toNumber();

  const estimatedDate = new Date(Date.now() + estimatedTimeMs);

  return formatDistanceToNow(estimatedDate, {
    includeSeconds: true,
  });
};

type InnovationState = {
  innovation: Decimal;
  getMultiplier: () => Decimal;
  globalLastTick: number;

  increaseInnovation: (increment: number) => void;
  spendInnovation: (decrement: number) => void;
  reset: () => void;

  unlocks: Record<UnlockKeys, { unlocked: boolean; cost: Decimal }>;
  /** A project opened: what it grants here, opened. @see announceOpened */
  grantFeatures: (grant: FeatureId | undefined) => void;

  managers: Record<ManagerKeys, ManagerState>;

  assignment: number | "max";
  setAssignment: (value: number | "max") => void;
  assignManager: (key: ManagerKeys) => void;
  unassignManager: (key: ManagerKeys) => void;
  tickManagers: () => void;
};

export const initialManagerState: Record<ManagerKeys, ManagerState> = {
  agile: {
    assignment: new Decimal(0),
    progress: new Decimal(0),
    tier: new Decimal(0),
    tierScalingExponent: new Decimal(1.1),
    growthRate: new Decimal(0.8),
    estimateToNextTier: "-",
    bonusType: "innovation",
    bonusMultiplierGrowthPerTier: new Decimal(1.034),
    bonusMultiplier: new Decimal(1),
  },
  corpo: {
    assignment: new Decimal(0),
    progress: new Decimal(0),
    tier: new Decimal(0),
    tierScalingExponent: new Decimal(1.3),
    growthRate: new Decimal(0.5),
    estimateToNextTier: "-",
    bonusType: "employee",
    bonusMultiplierGrowthPerTier: new Decimal(1.032),
    bonusMultiplier: new Decimal(1),
  },
  sales: {
    assignment: new Decimal(0),
    progress: new Decimal(0),
    tier: new Decimal(0),
    tierScalingExponent: new Decimal(1.5),
    growthRate: new Decimal(0.1),
    estimateToNextTier: "-",
    bonusType: "valuation",
    bonusMultiplierGrowthPerTier: new Decimal(1.03),
    bonusMultiplier: new Decimal(1),
  },
};

export const useInnovationStore = create<InnovationState>()(
  persist(
    (set, get) => ({
      innovation: new Decimal(0),
      assignment: 1,
      unlocks: { ...unlockInitialState },
      globalLastTick: Date.now(),

      managers: {
        ...initialManagerState,
      },

      setAssignment: (assignment: number | "max") => set({ assignment }),

      getMultiplier: () => {
        // Coerce defensively: a malformed persisted value would otherwise crash
        // `.add` here during render. merge() should already guarantee a Decimal,
        // but this site is hot and the crash was fatal, so guard it directly.
        return new Decimal(boostOf(coerceDecimal(get().innovation)));
      },

      increaseInnovation: (increment: number) => {
        set((state) => ({
          innovation: state.innovation.add(increment),
        }));
      },

      spendInnovation: (decrement: number) => {
        set((state) => ({
          innovation: state.innovation.sub(decrement),
        }));
      },

      reset: () => {
        set({
          innovation: new Decimal(0),
          unlocks: { ...unlockInitialState },
          managers: {
            ...initialManagerState,
          },
        });
      },

      grantFeatures: (grant) => {
        const keys = grant ? OPENED_BY[grant] ?? [] : [];
        if (!keys.length || keys.every((k) => get().unlocks[k]?.unlocked)) return;
        set((state) => ({
          unlocks: { ...state.unlocks, ...Object.fromEntries(keys.map((k) => [k, { unlocked: true, cost: new Decimal(0) }])) },
        }));
      },

      assignManager: (key) => {
        const { innovation, managers, spendInnovation } = get();
        const currentAssignments = managers[key].assignment;
        const start = currentAssignments;
        const base = baseManagerCost;
        const growth = managerCostGrowth;

        let count = 0;

        const assignment = get().assignment;

        if (assignment === "max") {
          const a = base.mul(growth.pow(start)); // first term
          const r = growth;
          const maxAffordable = innovation;

          // Sum formula: S = a * (r^n - 1) / (r - 1)
          // Solve for n:
          // r^n = ((S * (r - 1)) / a) + 1
          // n = log_r(((S * (r - 1)) / a) + 1)
          const numerator = maxAffordable.mul(r.sub(1));
          const denom = a;
          const insideLog = numerator.div(denom).add(1);
          count = new Decimal(Decimal.log(insideLog, r.toNumber()))
            .floor()
            .toNumber();
        } else {
          count = assignment;
        }

        if (count > 0) {
          // Total cost of assigning `count` managers
          const totalCost = base
            .mul(growth.pow(start))
            .mul(growth.pow(count).sub(1))
            .div(growth.sub(1));

          if (innovation.greaterThanOrEqualTo(totalCost)) {
            spendInnovation(totalCost.toNumber());
            set((state) => ({
              managers: {
                ...state.managers,
                [key]: {
                  ...state.managers[key],
                  assignment: state.managers[key].assignment.add(count),
                },
              },
            }));
          }
        }
      },

      unassignManager: (key) => {
        const { managers, increaseInnovation } = get();
        const currentAssignments = managers[key].assignment;
        const start = currentAssignments.sub(1);
        const base = baseManagerCost;
        const growth = managerCostGrowth;

        let count = 0;

        const assignment = get().assignment;

        if (assignment === "max") {
          count = currentAssignments.toNumber();
        } else {
          count = Math.min(currentAssignments.toNumber(), assignment);
        }

        if (count > 0) {
          // Sum of last `count` costs:
          // base * growth^(start - count + 1) * (growth^count - 1) / (growth - 1)
          const refundStart = start.sub(count - 1);
          const totalRefund = base
            .mul(growth.pow(refundStart))
            .mul(growth.pow(count).sub(1))
            .div(growth.sub(1));

          increaseInnovation(totalRefund.toNumber());
          set((state) => ({
            managers: {
              ...state.managers,
              [key]: {
                ...state.managers[key],
                assignment: state.managers[key].assignment.sub(count),
              },
            },
          }));
        }
      },

      tickManagers: () => {
        const now = Date.now();
        const globalTickInterval = now - get().globalLastTick;
        // (The computer's clock put back: counted from now. @see tickGenerators)
        if (globalTickInterval < 0) { set({ globalLastTick: now }); return; }
        if (globalTickInterval < MANGER_TICK_INTERVAL) return;

        // Skill-tree "Bootstrapped": managers are disabled — no progression.
        if (usePrestigeStore.getState().modifiers.disableManagers) { set({ globalLastTick: now }); return; }

        const ticks = Math.floor(globalTickInterval / MANGER_TICK_INTERVAL);

        // (The clock and the managers in one change, not two: every change is every subscriber woken and the store
        // written away again.)
        if (ticks > 0) {
          set((state) => {
            const newManagers = { ...state.managers };

            for (const key of ManagerKeyValues) {
              const manager = newManagers[key];
              // Founder "Operator" + skill-tree: managers tier up faster.
              const speed = useFounderStore.getState().managerProgressMult * usePrestigeStore.getState().modifiers.managerSpeedMult;

              // Each tier at its own pace, however long the gap: a long one (the machine asleep, the tab frozen)
              // is not all paid at the pace of the tier it began in.
              let left = new Decimal(ticks);
              let progress = manager.progress;
              for (let guard = 0; guard < 10_000 && left.gt(0); guard++) {
                const perTick = manager.assignment.mul(manager.growthRate).mul(speed)
                  .div(Decimal.pow(manager.tierScalingExponent, manager.tier));
                if (perTick.lte(0)) break;
                const need = PROGRESS_THRESHOLD.sub(progress).div(perTick);
                if (need.gt(left)) { progress = progress.add(perTick.mul(left)); break; }
                manager.tier = manager.tier.plus(1);
                progress = new Decimal(0);
                left = left.sub(need);
              }
              manager.progress = progress;
              manager.estimateToNextTier = estimateTimeToNextTierFormatted(
                manager,
                speed
              );

              // Recalculate bonus multiplier
              manager.bonusMultiplier = Decimal.pow(
                manager.bonusMultiplierGrowthPerTier,
                manager.tier
              );
            }

            // The clock to the last whole tick, not to now: what is left over of this gap counts towards the next
            // one, so a tick is the interval the estimate reckons by however often this is called.
            return { managers: newManagers, globalLastTick: state.globalLastTick + ticks * MANGER_TICK_INTERVAL };
          });
        } else set({ globalLastTick: now });
      },
    }),
    {
      name: LOCAL_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage, {
        replacer: decimalReplacer,
        reviver: decimalReviver,
      }),
      partialize: (state) => ({
        innovation: state.innovation,
        assignment: state.assignment,
        unlocks: state.unlocks,
        managers: state.managers,
        globalLastTick: state.globalLastTick,
        // don't include functions like increaseInnovation, spendInnovation, etc.
      }),
      // Defensively re-coerce every persisted Decimal. The reviver only revives
      // the exact `{type:"decimal"}` shape, so an old/foreign save can leave
      // `innovation` (or a manager field) as a raw number/plain object — and the
      // first `.add`/`.mul` then hard-crashes during render (before the version
      // wipe can run). This guarantees valid Decimals regardless of saved shape.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<InnovationState>;
        const managers = { ...current.managers };
        const pm = p.managers as
          | Partial<Record<ManagerKeys, Partial<ManagerState>>>
          | undefined;
        for (const key of ManagerKeyValues) {
          const saved = pm?.[key];
          if (!saved) continue;
          const base = current.managers[key];
          managers[key] = {
            ...base,
            ...saved,
            assignment: coerceDecimal(saved.assignment, base.assignment),
            progress: coerceDecimal(saved.progress, base.progress),
            tier: coerceDecimal(saved.tier, base.tier),
            tierScalingExponent: coerceDecimal(
              saved.tierScalingExponent,
              base.tierScalingExponent,
            ),
            growthRate: coerceDecimal(saved.growthRate, base.growthRate),
            bonusMultiplierGrowthPerTier: coerceDecimal(
              saved.bonusMultiplierGrowthPerTier,
              base.bonusMultiplierGrowthPerTier,
            ),
            bonusMultiplier: coerceDecimal(
              saved.bonusMultiplier,
              base.bonusMultiplier,
            ),
          };
        }
        // WHAT AN OLD SAVE PAID to open the tab's features, given back once:
        // projects open them now. @see unlockInitialState
        let innovation = coerceDecimal(p.innovation, current.innovation);
        const unlocks = { ...current.unlocks };
        for (const key of Object.keys(unlockInitialState) as UnlockKeys[]) {
          const saved = (p.unlocks as Partial<InnovationState["unlocks"]> | undefined)?.[key];
          if (!saved) continue;
          const paid = coerceDecimal(saved.cost, new Decimal(0));
          if (saved.unlocked && paid.gt(0)) innovation = innovation.add(paid);
          unlocks[key] = { unlocked: !!saved.unlocked, cost: new Decimal(0) };
        }
        return {
          ...current,
          ...p,
          // (An old save's ×10 or ×100, no longer offered, is ×1.)
          assignment: p.assignment === "max" ? "max" : 1,
          innovation,
          unlocks,
          managers,
        };
      },
    }
  )
);
