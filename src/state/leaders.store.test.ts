import { beforeEach, describe, expect, test } from "bun:test";

import { XP_AT, perkOffer } from "../game/leaders";
import { BACK, useTeamLeadersEmployeesStore } from "./team-leaders.store";

const store = () => useTeamLeadersEmployeesStore.getState();

describe("the leaders on the payroll", () => {
  beforeEach(() => {
    localStorage.clear();
    store().reset();
  });

  test("one a kind: hired (replacing who was there), placed, ranked by XP, a perk picked, let go", () => {
    const c = { id: "a", role: "intern" as const, name: "Ada", personality: "overachiever" as const, rank: 0, xp: 0, perks: [], placedAt: 5 };
    expect(store().hire(c)).toBeNull();
    // Hired unplaced, whatever they came with.
    expect(store().employees).toEqual([{ ...c, placedAt: null }]);
    const b = { ...c, id: "b", name: "Bo" };
    expect(store().hire(b)!.id).toBe("a");
    expect(store().employees.map((e) => e.id)).toEqual(["b"]);
    store().hire(c);

    store().setPlacing("intern");
    store().placeLeader(c.id, 42);
    expect(store().employees[0].placedAt).toBe(42);
    expect(store().placing).toBeNull();

    store().tickTeamLeaders(XP_AT[2], () => 1);
    expect(store().employees[0].rank).toBe(2);
    const pick = store().employees[0];
    const offered = perkOffer(pick) as string[];
    store().pickPerk(c.id, offered[0] as never);
    store().pickPerk(c.id, "nonsense" as never);
    expect(store().employees[0].perks).toEqual([offered[0]]);

    expect(store().fireEmployee(c.id)).toBe(true);
    expect(store().employees).toEqual([]);
    expect(store().legacies[0]).toMatchObject({ role: "intern", revenueMult: 0.04 });
  });

  test("let go, brought back and let go again, they leave nothing twice; hired over, they leave as if let go", () => {
    const of = (id: string, rank: number) => ({ id, role: "intern" as const, name: id, personality: "overachiever" as const, rank, xp: XP_AT[rank], perks: [], placedAt: null });
    store().hire(of("a", 2));
    store().fireEmployee("a");
    const left = store().legacies[0].revenueMult;
    for (let k = 0; k < 5; k++) { store().hire(of(`a${BACK}${k}`, 1)); store().fireEmployee(`a${BACK}${k}`); }
    expect(store().legacies[0].revenueMult).toBe(left);
    // Ranks won since they came back are theirs to leave.
    store().hire(of(`a${BACK}9`, 3));
    store().hire(of("b", 1));
    expect(store().employees.map((e) => e.id)).toEqual(["b"]);
    expect(store().legacies[0].revenueMult).toBeCloseTo(left + 0.04);
  });

  test("an old save's stat-and-skills leaders come back as leaders: their trait their personality, their rank kept, the best of each kind, unplaced", async () => {
    localStorage.setItem("team-leaders-store-v1", JSON.stringify({
      state: {
        employees: [
          { id: "a", role: "intern", name: "Tyler", traitId: "chaos_agent", rank: 3, outputStat: 140, moraleStat: 20, unspentPoints: 1, skills: { chaos_spark: 2 } },
          { id: "b", role: "intern", name: "Emma", traitId: "quiet_quitter", rank: 1, skills: {} },
          { id: "c", role: "vibe_coder", name: "Sky", traitId: "not-a-trait", rank: 9, skills: {} },
        ],
        legacies: [], candidatePool: {}, rerollCounts: {},
      },
      version: 0,
    }));
    await useTeamLeadersEmployeesStore.persist.rehydrate();
    const byRole = Object.fromEntries(store().employees.map((e) => [e.role, e]));
    expect(byRole.intern).toMatchObject({ id: "a", personality: "chaos_agent", rank: 3, xp: XP_AT[3], perks: [], placedAt: null });
    expect(byRole.vibe_coder).toMatchObject({ personality: "overachiever", rank: 5 });
    expect(store().employees.length).toBe(2);
  });
});
