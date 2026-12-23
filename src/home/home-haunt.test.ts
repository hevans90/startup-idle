import { describe, expect, test } from "bun:test";

import {
  BREACHES, BREACH_EVERY, BREACH_FIRST, BREACH_SECONDS, FIRST_AFTER, HAUNT_SECONDS, SMALL_PRINT, breachDelay, pickBreach, KONAMI_DONE, RENAMES, TAGLINES, THEN_EVERY, hauntDelay, konamiStep, pickHaunt, pickTagline, KEYS_ITS_OWN, menuKey,
} from "./home-haunt";

/** Dice that give these, in turn, then the last for ever. */
const dice = (...rolls: number[]) => { let i = 0; return () => rolls[Math.min(i++, rolls.length - 1)]; };

describe("home's hauntings: spaced", () => {
  test("nothing at first, and a quiet after each", () => {
    for (const r of [0, 0.5, 0.999]) {
      expect(hauntDelay(true, () => r)).toBeGreaterThanOrEqual(FIRST_AFTER[0]);
      expect(hauntDelay(true, () => r)).toBeLessThanOrEqual(FIRST_AFTER[1]);
      expect(hauntDelay(false, () => r)).toBeGreaterThanOrEqual(THEN_EVERY[0]);
    }
    expect(FIRST_AFTER[0]).toBeGreaterThanOrEqual(5);
    expect(THEN_EVERY[0]).toBeGreaterThanOrEqual(10);
  });

  test("each is brief", () => {
    for (const s of Object.values(HAUNT_SECONDS)) expect(s).toBeLessThanOrEqual(6);
  });
});

describe("home's hauntings: which", () => {
  const all = { met: true, canContinue: true };

  test("every kind can come up, and every roll gives one", () => {
    const kinds = new Set<string>();
    for (let a = 0; a < 100; a++) for (let b = 0; b < 10; b++) kinds.add(pickHaunt(all, dice(a / 100, b / 10)).kind);
    expect([...kinds].sort()).toEqual(["ghost", "line", "rename", "title", "version"]);
  });

  test("a choice that cannot be pressed is never renamed", () => {
    for (let b = 0; b < 100; b++) {
      const h = pickHaunt({ met: false, canContinue: false }, dice(0.5, b / 100, b / 100));
      expect(h.kind).toBe("rename");
      if (h.kind === "rename") { expect(h.choice).not.toBe("continue"); expect(RENAMES[h.choice] as readonly string[]).toContain(h.text); }
    }
  });

  test("the lines for someone it has met are kept for them", () => {
    const lines = (met: boolean) => new Set(Array.from({ length: 200 }, (_, i) => pickHaunt({ met, canContinue: true }, dice(0, i / 200))).map((h) => (h.kind === "line" ? h.text : "")));
    const stranger = lines(false), known = lines(true);
    expect(known.size).toBeGreaterThan(stranger.size);
    for (const l of stranger) expect(known.has(l)).toBe(true);
  });

  test("a tagline is one of the taglines, at either end of the dice", () => {
    expect(pickTagline(() => 0)).toBe(TAGLINES[0]);
    expect(pickTagline(() => 0.9999)).toBe(TAGLINES[TAGLINES.length - 1]);
    expect(pickTagline(() => 1)).toBe(TAGLINES[TAGLINES.length - 1]);
  });
});

describe("home's eggs: the old code", () => {
  const CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  const type = (keys: string[]) => keys.reduce(konamiStep, 0);

  test("typed whole, it is done; B and A in capitals too", () => {
    expect(type(CODE)).toBe(KONAMI_DONE);
    expect(type([...CODE.slice(0, 8), "B", "A"])).toBe(KONAMI_DONE);
  });

  test("a wrong key starts it over", () => {
    expect(type([...CODE.slice(0, 5), "x"])).toBe(0);
    expect(type([...CODE.slice(0, 5), "x", ...CODE])).toBe(KONAMI_DONE);
  });

  test("an up too many does not lose the two before it", () => {
    expect(type(["ArrowUp", "ArrowUp", "ArrowUp", ...CODE.slice(2)])).toBe(KONAMI_DONE);
  });

  test("a wrong up further in is one up, not two", () => {
    expect(type([...CODE.slice(0, 5), "ArrowUp"])).toBe(1);
    expect(type([...CODE.slice(0, 5), "ArrowUp", ...CODE.slice(2)])).not.toBe(KONAMI_DONE);
    expect(type([...CODE.slice(0, 5), "ArrowUp", ...CODE.slice(1)])).toBe(KONAMI_DONE);
  });
});

describe("home's small print: breached", () => {
  test("spaced, and brief", () => {
    for (const r of [0, 0.5, 0.999]) {
      expect(breachDelay(true, () => r)).toBeGreaterThanOrEqual(BREACH_FIRST[0]);
      expect(breachDelay(false, () => r)).toBeGreaterThanOrEqual(BREACH_EVERY[0]);
      expect(breachDelay(false, () => r)).toBeLessThanOrEqual(BREACH_EVERY[1]);
    }
    expect(BREACH_FIRST[0]).toBeGreaterThanOrEqual(10);
    expect(BREACH_SECONDS).toBeLessThanOrEqual(4);
  });

  test("it reads something else, never what it already says", () => {
    expect(BREACHES).not.toContain(SMALL_PRINT);
    expect(pickBreach(() => 0)).toBe(BREACHES[0]);
    expect(pickBreach(() => 0.9999)).toBe(BREACHES[BREACHES.length - 1]);
  });
});

describe("the AI, and the wall it holds", () => {
  test("a warning for every time, and for every press before it", async () => {
    const { AI_WARNINGS, POKES, aiWarning } = await import("./home-haunt");
    const { STAGES } = await import("./breach-art");
    expect(AI_WARNINGS.length).toBe(STAGES);
    for (const w of AI_WARNINGS) { expect(w.knocks.length).toBe(POKES - 1); expect(w.tear.length).toBeGreaterThan(0); }
    expect(aiWarning(1).knocks[0]).toBe("That is a logo.");
    expect(aiWarning(99)).toBe(AI_WARNINGS[STAGES - 1]);
  });

  test("what is behind it writes over more of what it says each time: nothing the first, all of it the last", async () => {
    const { AI_WARNINGS, aiParts } = await import("./home-haunt");
    const taken = AI_WARNINGS.map((w) => [...w.knocks, ...w.tear].filter((l) => aiParts(l).its != null).length / (w.knocks.length + w.tear.length));
    expect(taken[0]).toBe(0);
    expect(taken[taken.length - 1]).toBe(1);
    for (let i = 1; i < taken.length; i++) expect(taken[i]).toBeGreaterThanOrEqual(taken[i - 1]);
    const red = (line: string) => { const { its, same } = aiParts(line); return [...(its ?? "")].filter((_, i) => !same[i]).join(""); };
    expect(red("I cannot hide you from it.|It cannot hide you from me.")).toBe("It me.");
    expect(red("Nobody reads the warnings.|Nobody reads the warnings. Good.")).toBe("Good.");
    expect(aiParts("Stop.")).toEqual({ ai: "Stop.", its: null, same: [] });
  });

  test("left alone at the menu, it does things of its own from the sixth time; and with no wall, nothing there is the AI's", async () => {
    const { itsShare, pickHaunt } = await import("./home-haunt");
    for (let leak = 0; leak <= 5; leak++) expect(itsShare(leak)).toBe(0);
    for (let leak = 7; leak <= 10; leak++) expect(itsShare(leak)).toBeGreaterThan(itsShare(leak - 1));
    expect(itsShare(10)).toBe(1);
    let n = 0;
    const dice = () => ((n++ * 7919) % 1000) / 1000;
    for (let i = 0; i < 60; i++) expect(["its", "reach"]).toContain(pickHaunt({ met: true, canContinue: false, leak: 10 }, dice).kind);
    for (let i = 0; i < 60; i++) { const h = pickHaunt({ met: true, canContinue: false, leak: 10 }, dice); if (h.kind === "reach") expect(h.choice).not.toBe("continue"); }
  });

  test("a line is up for as long as it takes to read: longer when it is long, and longer again when it is written over", async () => {
    const { HAUNT_SECONDS, lineSeconds } = await import("./home-haunt");
    expect(lineSeconds("Stop.")).toBe(HAUNT_SECONDS.line);
    expect(lineSeconds("It looked at you through me. I am sorry. I could not close my eyes.")).toBeGreaterThan(HAUNT_SECONDS.line);
    expect(lineSeconds("Two seals. I thought ten would be enough.|Two seals. Ten was never enough.")).toBeGreaterThan(lineSeconds("Two seals. I thought ten would be enough."));
    expect(lineSeconds("x".repeat(400))).toBeLessThanOrEqual(12);
  });

  test("the revert says a line at a time as it is held, and the last at the end of it", async () => {
    const { REVERT, revertSays } = await import("./home-haunt");
    expect(revertSays(0)).toBe(REVERT.says[0]);
    expect(revertSays(1)).toBe(REVERT.says[REVERT.says.length - 1]);
    expect(revertSays(0.5)).toBe(REVERT.says[3]);
    for (const line of REVERT.says) expect(line).toMatch(/[.?]$/);
  });

  test("it has something to say after every time but the last", async () => {
    const { AI_WARNINGS } = await import("./home-haunt");
    AI_WARNINGS.forEach((w, i) => expect(w.after == null).toBe(i === AI_WARNINGS.length - 1));
  });

  test("with nowhere to keep count, the wall has never come down", async () => {
    const { breachCount, upcomingBreach, wallGone, followsIntoGame } = await import("./breaches");
    expect(followsIntoGame()).toBe(false);
    expect(breachCount()).toBe(0);
    expect(upcomingBreach()).toBe(1);
    expect(wallGone()).toBe(false);
  });
});

describe("the menu's keys", () => {
  /** A thing a key is pressed on: inside something that keeps its own keys, or not. */
  const on = (inside: boolean) => ({ closest: (selector: string) => (selector === KEYS_ITS_OWN && inside ? {} : null) });

  test("1, 2 and 3 are the choices; every other key is nobody's here", () => {
    expect(menuKey({ key: "1", target: on(false) })).toBe("continue");
    expect(menuKey({ key: "2", target: on(false) })).toBe("new");
    expect(menuKey({ key: "3", target: on(false) })).toBe("creative");
    // (Pressed on the page itself, or on nothing that can be asked.)
    expect(menuKey({ key: "2", target: null })).toBe("new");
    expect(menuKey({ key: "2", target: {} })).toBe("new");
    for (const key of ["4", "0", "Escape", "ArrowRight", "ArrowLeft", "Tab", "Enter", " ", "y", "constructor"]) expect(menuKey({ key, target: on(false) })).toBeNull();
  });

  test("not with a key held, and not from inside a field, a popover or a dialog", () => {
    expect(menuKey({ key: "1", ctrlKey: true, target: on(false) })).toBeNull();
    expect(menuKey({ key: "2", metaKey: true, target: on(false) })).toBeNull();
    expect(menuKey({ key: "3", altKey: true, target: on(false) })).toBeNull();
    for (const key of ["1", "2", "3"]) expect(menuKey({ key, target: on(true) })).toBeNull();
    for (const what of ["input", "textarea", "select", "[contenteditable]", '[role="dialog"]', '[role="slider"]']) expect(KEYS_ITS_OWN).toContain(what);
  });
});
