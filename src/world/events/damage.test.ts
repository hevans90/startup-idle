import { describe, expect, test } from "bun:test";

import { createGrid } from "../grid";
import { closeFor, damage, damagedAs, damagedDesksAway, isDamaged, openAgain, repairedIn, REPAIR_SECONDS, stepRepairs } from "./damage";

describe("a closure", () => {
  test("runs on its own clock, outside the crew's queue, and puts those at its desks off work", () => {
    const g = createGrid(8, 8);
    for (const id of [1, 2]) g.structures.set(id, { id, def: "office", x: id, y: 1, w: 1, h: 1 });
    damage(g, [1], "heat");
    closeFor(g, 2, 100);
    expect(damagedAs(1)).toBe("Overheated");
    expect(damagedAs(2)).toBe("Closed by the inspector");
    expect(repairedIn(2)).toBe(100);
    expect(repairedIn(1)).toBe(REPAIR_SECONDS);
    expect(damagedDesksAway(g, new Map([[2, { used: 7 }]]), () => "vibe_coder")).toEqual({ vibe_coder: 7 });
    // Held — the cause still at it — the crew waits; the closure does not.
    stepRepairs(g, 60, true);
    expect(isDamaged(1)).toBe(true);
    expect(repairedIn(2)).toBe(40);
    expect(stepRepairs(g, REPAIR_SECONDS, false).sort()).toEqual([1, 2]);
  });

  test("a blackout's is opened again before its time, and nothing else with it", () => {
    const g = createGrid(8, 8);
    for (const id of [1, 2, 3]) g.structures.set(id, { id, def: "office", x: id, y: 1, w: 1, h: 1 });
    damage(g, [1], "flood");
    closeFor(g, 2, 100);
    for (const id of [1, 2, 3]) closeFor(g, id, 60, "power");
    openAgain(g, [1, 2, 3], "power");
    expect([1, 2, 3].map((id) => damagedAs(id))).toEqual(["Flood damaged", "Closed by the inspector", null]);
  });

  test("a wellness day's closure says what it is, and does not cut an inspector's short", () => {
    const g = createGrid(8, 8);
    for (const id of [1, 2]) g.structures.set(id, { id, def: "office", x: id, y: 1, w: 1, h: 1 });
    closeFor(g, 1, 120, "dayoff");
    expect(damagedAs(1)).toBe("Closed for a wellness day");
    expect(repairedIn(1)).toBe(120);
    // The inspector's fourteen minutes on the other, then the day off on the same office: the longer closure stands.
    closeFor(g, 2, 840);
    closeFor(g, 2, 120, "dayoff");
    expect(damagedAs(2)).toBe("Closed by the inspector");
    expect(repairedIn(2)).toBe(840);
    stepRepairs(g, 10_000, false);
  });
});

describe("a closure over what is damaged already", () => {
  test("leaves real damage to the crew, and a longer closure to its own time", () => {
    const g = createGrid(9, 9);
    for (const id of [1, 2, 3]) g.structures.set(id, { id, def: "office", x: id, y: 1, w: 1, h: 1 });
    damage(g, [1], "flood");
    closeFor(g, 2, 840);
    // A blackout sat out, shutting all three each frame for what it has left.
    for (const left of [30, 20, 10]) for (const id of [1, 2, 3]) closeFor(g, id, left, "power");
    expect(damagedAs(1)).toBe("Flood damaged");
    expect(repairedIn(1)).toBe(REPAIR_SECONDS);
    expect(damagedAs(2)).toBe("Closed by the inspector");
    expect(repairedIn(2)).toBe(840);
    expect(damagedAs(3)).toBe("No power");
    expect(repairedIn(3)).toBe(10);
    // The power back: only what the blackout alone had shut reopens.
    expect(stepRepairs(g, 10, true)).toEqual([3]);
    expect(isDamaged(1)).toBe(true);
    expect(repairedIn(2)).toBe(830);
    stepRepairs(g, 10_000, false);
  });
});
