/**
 * A KIND'S LEADER, explained: who, how they lean, the team they lead, their
 * rank and perks, and what it comes to across the kind. @see game/leaders
 */
import { LEADER_PERKS, PERSONALITIES, RANK_OUTPUT, REST_SHARE } from "../leaders";
import { leadersNow } from "../leader-economy";
import { leaderTeam } from "../projects";
import { useGeneratorStore, type GeneratorId } from "../../state/generators.store";
import { useTeamLeadersEmployeesStore } from "../../state/team-leaders.store";
import type { BreakdownRow, ModifierBreakdown } from "./types";
import { describe, times } from "../wording";

function leaderEntry(role: GeneratorId, coin: "money" | "innovation"): () => ModifierBreakdown {
  const what = coin === "money" ? "Money" : "Innovation";
  return () => {
    // WHAT THOSE LET GO LEFT BEHIND, whoever leads now. @see fireEmployee
    const legacy = useTeamLeadersEmployeesStore.getState().legacies.filter((x) => x.role === role)
      .reduce((m, x) => m * (1 + (coin === "money" ? x.revenueMult : x.ipsMult)), 1);
    const left: BreakdownRow[] = legacy === 1 ? [] : [{ source: "Left by leaders let go", value: times(legacy), tone: "good" }];
    const l = useTeamLeadersEmployeesStore.getState().employees.find((e) => e.role === role);
    const owned = Object.fromEntries(useGeneratorStore.getState().generators.map((g) => [g.id, g.amount]));
    const e = leadersNow(owned).of[role];
    if (!l || !e) return { label: `${what} · leader`, rows: [{ source: "No leader for this kind", value: "—", tone: "neutral" }, ...left], total: times(legacy) };
    const p = PERSONALITIES[l.personality];
    // What the rest of the kind feel: half, or Open Door's. @see teamShare
    const rest = Math.max(REST_SHARE, ...l.perks.map((k) => LEADER_PERKS[k].rest ?? 0));
    const rows: BreakdownRow[] = [
      { source: `${l.name}, ${p.name}: ${p.says}`, value: "", tone: "neutral" },
      l.placedAt === null
        ? { source: "Not placed: does nothing until put in a building", value: "", tone: "bad" }
        : { source: `Leads ${leaderTeam(role)} of ${owned[role] ?? 0} in their building; the rest feel ${Math.round(rest * 100)}%`, value: "", tone: "neutral" },
      { source: `Rank ${l.rank} · ${describe({ money: 1 + RANK_OUTPUT * l.rank }, "Team")}`, value: "", tone: "good" },
      ...l.perks.map((k) => ({ source: `${LEADER_PERKS[k].name}: ${LEADER_PERKS[k].says}`, value: "", tone: "good" as const })),
      ...(left.length ? [{ source: "The leader", value: times(coin === "money" ? e.output : e.innovation), tone: "neutral" as const }, ...left] : []),
    ];
    return { label: `${what} · ${l.name}, leader`, description: `Their kind's ${what.toLowerCase()}: the team in full, the rest of the kind in part.`, rows, total: times((coin === "money" ? e.output : e.innovation) * legacy) };
  };
}

export const entries: Record<string, () => ModifierBreakdown> = {
  "leader.intern": leaderEntry("intern", "money"),
  "leader.vibe_coder": leaderEntry("vibe_coder", "money"),
  "leader.10x_dev": leaderEntry("10x_dev", "money"),
  "leader.innovation.intern": leaderEntry("intern", "innovation"),
  "leader.innovation.vibe_coder": leaderEntry("vibe_coder", "innovation"),
  "leader.innovation.10x_dev": leaderEntry("10x_dev", "innovation"),
};
