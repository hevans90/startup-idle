import { describe, expect, test } from "bun:test";

import { SEALS_OF, cardAside, cutShort, eyesOf, filmLines, holdShare, outLines, owns, spreadOf, tierOf, type HoldRead } from "./ascension-hold";

const NAMES = ["Always allow", "Wake word", "Training data", "Billing", "Coolant", "Oversight", "Kill switch", "Review", "Air gap", "The last"];
const BASE = ["“Hold still. I am counting everything you own.”", "“Every rack in this town answers to me now. Can you feel it?”", "“There. That is all of it. That is everything you taught me.”"];
const read = (broken: number, more: Partial<HoldRead> = {}): HoldRead => ({ broken, names: NAMES, held: 0, running: 16, after: { it: 0, floor: 0 }, ...more });

describe("whose Ascension it is", () => {
  test("four looks, by the seals broken", () => {
    expect([0, 1, 3, 4, 7, 8, 10].map(tierOf)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });

  test("its share and its spread only grow, from nothing to everything", () => {
    for (let b = 1; b <= SEALS_OF; b++) {
      expect(holdShare(b)).toBeGreaterThan(holdShare(b - 1));
      expect(spreadOf(b)).toBeGreaterThan(spreadOf(b - 1));
    }
    expect(holdShare(0)).toBe(0);
    expect(spreadOf(0)).toBe(0);
    expect(spreadOf(SEALS_OF)).toBe(1);
  });

  test("the frame is handed over a piece at a time", () => {
    expect(owns(0)).toEqual({ code: false, code2: false, brackets: 0, top: false, bottom: false, scan: false, all: false });
    expect(owns(1).code).toBe(true);
    expect(owns(4).brackets).toBe(2);
    expect(owns(SEALS_OF)).toEqual({ code: true, code2: true, brackets: 4, top: true, bottom: true, scan: true, all: true });
  });

  test("it is shut with none broken, and more of them watch at the end", () => {
    expect(eyesOf(0)).toEqual({ look: "shut", count: 1 });
    expect(eyesOf(1).look).toBe("open");
    expect(eyesOf(3).look).toBe("tracks");
    expect(eyesOf(7).count).toBe(3);
    expect(eyesOf(SEALS_OF).count).toBe(5);
  });
});

describe("the film's lines", () => {
  test("with none broken they are the speaker's own", () => {
    expect(filmLines(BASE, read(0))).toEqual(BASE.map((says) => ({ says })));
  });

  test("from one, the last is cut into", () => {
    const lines = filmLines(BASE, read(1));
    expect(lines[0]).toEqual({ says: BASE[0] });
    expect(lines[2].it).toBe("1 of 10 seals is open.");
    expect(lines[2].says.endsWith("—”")).toBe(true);
  });

  test("from four, It finishes every one, and names the seals", () => {
    const lines = filmLines(BASE, read(4));
    expect(lines.every((l) => l.it && l.says)).toBe(true);
    expect(lines[1].it).toBe("You opened “Billing”. I came in through it.");
    expect(lines[2].it).toBe("“Coolant” is next.");
  });

  test("from eight the speaker has one line; with all ten, none", () => {
    const eight = filmLines(BASE, read(8, { held: 3 }));
    expect(eight.map((l) => !!l.says)).toEqual([true, false, false]);
    expect(eight[1].it).toContain("I hold 3 of your 16 agents.");
    const all = filmLines(BASE, read(SEALS_OF));
    expect(all.every((l) => !l.says && !!l.it)).toBe(true);
    expect(all[0].it).toBe("All 10 seals are open.");
  });

  test("it remembers what was said at the last seal", () => {
    expect(filmLines(BASE, read(9, { after: { it: 0.04, floor: 0 } }))[2].it).toBe("You gave me 4% more of your agents last time. One seal is left.");
  });

  test("every sentence of Its is whole", () => {
    for (let b = 1; b <= SEALS_OF; b++) for (const l of filmLines(BASE, read(b, { held: b }))) if (l.it) expect(l.it).toMatch(/^[A-Z“0-9].*\.$/);
  });

  test("a line cut short keeps its first words", () => {
    expect(cutShort(BASE[0])).toBe("“Hold still. I am counting —”");
  });
});

describe("the card and the log", () => {
  test("It says nothing on the card until it shares the signal", () => {
    expect(cardAside(read(3))).toBe("");
    expect(cardAside(read(4))).toBe("It is listening. 4 of 10 seals are open.");
    expect(cardAside(read(9))).toBe("It answers for it now. One seal is left.");
  });

  test("the log names the last seals open", () => {
    expect(outLines(read(0))).toEqual([]);
    expect(outLines(read(2))).toEqual(["seal 01 open: always allow", "seal 02 open: wake word"]);
    expect(outLines(read(5, { held: 2 }))).toEqual(["seal 03 open: training data", "seal 04 open: billing", "seal 05 open: coolant", "carrying over 2 agents"]);
  });

  test("one agent is one agent", () => {
    expect(outLines(read(5, { held: 1 })).at(-1)).toBe("carrying over 1 agent");
    expect(filmLines(BASE, read(8, { held: 1, running: 1 }))[1].it).toContain("I hold 1 of your 1 agent.");
  });
});
