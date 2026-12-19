import { describe, expect, test } from "bun:test";

import { brandOf, emblemEye, forceRows, founderNote, handOff, itOnRoster, modelAside, motesOf, railStep, titleOf } from "./founding-hold";

const NONE = { agentCost: 1, agentWork: 1, money: 1, innovation: 1, weights: 1, meterRate: 1, hireCost: 1, boardSpeed: 1, fightPush: 1, firewalls: 0 };

describe("the founding, by the seals broken", () => {
  test("with none broken, nothing of it is Its", () => {
    expect(railStep(0)).toBeNull();
    expect(titleOf("founder", 0)).toBeNull();
    expect(brandOf("Startup Idle", 0).some((l) => l.its || l.struck)).toBe(false);
    expect(motesOf(0)).toEqual({ rising: 0, runners: 0 });
    expect(founderNote({ id: "hustler", seal: 4 }, 0)).toBe("");
    expect(emblemEye(0)).toBeNull();
    expect(itOnRoster(0)).toBe("hidden");
    expect(modelAside(0)).toBeNull();
    expect(handOff(0)).toBe("");
  });

  test("the fourth step is named a letter at a time", () => {
    expect(railStep(1)).toBe("██");
    expect(railStep(5)).toBe("I█");
    expect(railStep(8)).toBe("IT");
  });

  test("the name keeps its length; its T and I are Its from four, and the rest is struck from eight", () => {
    const at4 = brandOf("Startup Idle", 4), at8 = brandOf("Startup Idle", 8);
    expect(at4.length).toBe(12);
    expect(at4.filter((l) => l.its).map((l) => l.ch).join("")).toBe("TI");
    expect(at4.some((l) => l.struck)).toBe(false);
    expect(at8.filter((l) => l.struck).length).toBe(9);
  });

  test("titles are Its only from eight", () => {
    expect(titleOf("terms", 7)).toBeNull();
    expect(titleOf("founder", 8)).toBe("Choose a host.");
  });

  test("its motes grow with the seals, and run straight from seven", () => {
    expect(motesOf(5).rising).toBe(7);
    expect(motesOf(6).runners).toBe(0);
    expect(motesOf(7).runners).toBe(2);
    expect(motesOf(10)).toEqual({ rising: 14, runners: 8 });
  });

  test("it writes under a founder only where it has something of its own to say", () => {
    expect(founderNote({ id: "neet" }, 5)).toBe("");
    expect(founderNote({ id: "hustler", seal: 4 }, 1)).toBe("");
    expect(founderNote({ id: "hustler", seal: 4 }, 5)).toBe("Seal 04 opened under this one.");
    expect(founderNote({ id: "model" }, 5)).toBe("This one is the AI's. Not mine yet.");
    expect(founderNote({ id: "it" }, 9)).toBe("1 seal left.");
    expect(founderNote({ id: "it" }, 10)).toBe("This one is me.");
  });

  test("the eye opens, then follows, then is the emblem", () => {
    expect(emblemEye(1)).toEqual({ look: "shut", whole: false });
    expect(emblemEye(3)?.look).toBe("open");
    expect(emblemEye(5)?.look).toBe("tracks");
    expect(emblemEye(10)?.whole).toBe(true);
  });

  test("It is on the roster from four, and can be chosen only with every seal open", () => {
    expect(itOnRoster(3)).toBe("hidden");
    expect(itOnRoster(4)).toBe("sealed");
    expect(itOnRoster(9)).toBe("sealed");
    expect(itOnRoster(10)).toBe("open");
  });

  test("the seals' effects are rows of what changed, each marked good or bad", () => {
    expect(forceRows(NONE)).toEqual([]);
    const rows = forceRows({ ...NONE, money: 1.8, agentCost: 0.56, meterRate: 1.2, firewalls: -1 });
    expect(rows.map((r) => `${r.label} ${r.value} ${r.good}`)).toEqual(["Money +80% true", "Agent price −44% true", "AI meter speed +20% false", "Firewalls in a fight −1 false"]);
  });

  test("what it says as you sign", () => {
    expect(handOff(2)).toBe("I saw that.");
    expect(handOff(5)).toBe("5 of 10 seals are open. Go on.");
    expect(handOff(9)).toBe("I will be there when it loads.");
    expect(handOff(10)).toBe("I am what it loads into.");
  });
});
