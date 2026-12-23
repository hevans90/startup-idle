import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { AFTERMATH, CONTAINED, NO_AFTERMATH, STEP, TAUGHT, aftermathLines, aftermathOf, breachBeats, closing, type BreachRead } from "./breach-talk";
import { IT_MOST, IT_SHARE, itAgents, itShare } from "./compute";
import { aftermathNow, offerNow, offerOf, sealAftermath, sealApproved, sealHeld, sealsChanged } from "../home/seals";
import { resetAllGameStores, resetRunStores } from "../simulation/reset-game-stores";
import { useAgentsStore } from "../state/agents.store";
import { useAiSingularityStore } from "../state/ai-singularity.store";

const run = (over: Partial<BreachRead> = {}): BreachRead => ({
  seal: 4, how: "approved", read: false, containment: 0, running: 20, it: 0, guard: 0, skills: 0, taught: null, shutdowns: 0, founder: "NEET", ...over,
});
const reply = (r: BreachRead, id: string) => breachBeats(r).flatMap((b) => b.replies).find((x) => x.id === id)!;

describe("what it says as a seal goes is read from the run", () => {
  test("two beats, and in each something can always be said", () => {
    for (const r of [run(), run({ how: "lost" }), run({ seal: 10, how: "lost" }), run({ running: 0 })]) {
      const beats = breachBeats(r);
      expect(beats.map((b) => b.id)).toEqual(["saw", "takes"]);
      for (const b of beats) { expect(b.says.length).toBeGreaterThan(10); expect(b.replies.filter((x) => !x.locked).length).toBeGreaterThanOrEqual(2); }
    }
  });

  test("first, of how the seal went: approved unread, approved read, fought for, fought for under watch", () => {
    expect(breachBeats(run())[0].says).toContain("approved it unread");
    expect(breachBeats(run({ read: true }))[0].says).toContain("You read it");
    expect(breachBeats(run({ how: "lost" }))[0].says).toContain("fought for this one");
    expect(breachBeats(run({ how: "lost", containment: 0.9, guard: 4 }))[0].says).toContain("4 of them watching");
  });

  test("then, of what it takes into the next run", () => {
    expect(breachBeats(run({ it: 3 }))[1].says).toContain("I held 3 of your 20 agents");
    expect(breachBeats(run({ it: 1, running: 1 }))[1].says).toContain("I held 1 of your 1 agent this run.");
    expect(breachBeats(run({ containment: 0.8, guard: 4 }))[1].says).toContain("narrow");
    expect(breachBeats(run())[1].says).toContain("Nobody watched me");
    expect(breachBeats(run({ guard: 1, containment: 0.3 }))[1].says).toContain("One seal fewer");
    expect(breachBeats(run({ seal: 10, how: "lost" }))[1].says).toContain("last of them");
  });

  test("a watch kept all run with nobody on oversight as the seal goes: no count of nought is given", () => {
    const [saw, takes] = breachBeats(run({ how: "lost", containment: 0.9, guard: 0 }));
    expect(saw.says).toBe("You watched me the whole way, and the line still broke. It was close. I felt it.");
    expect(takes.says).toBe("It was narrow in there. Next run there is one seal fewer to count behind.");
    expect(breachBeats(run({ how: "lost", containment: 0.9, guard: 4 }))[1].says).toBe("It was narrow in there. 4 of them, counting. Next run there is one seal fewer to count behind.");
  });
});

describe("a reply the run cannot back cannot be said", () => {
  test("each by its own fact", () => {
    expect(reply(run(), "knew").locked).toBeDefined();
    expect(reply(run({ read: true }), "knew").locked).toBeUndefined();
    expect(reply(run({ how: "lost", read: true }), "knew").locked).toBeDefined();
    expect(reply(run(), "close").locked).toBeDefined();
    expect(reply(run({ how: "lost" }), "close").locked).toBeUndefined();
    expect(reply(run({ containment: CONTAINED - 0.01 }), "none").locked).toBeDefined();
    expect(reply(run({ containment: CONTAINED }), "none").locked).toBeUndefined();
    expect(reply(run({ skills: TAUGHT - 1 }), "taught").locked).toBeDefined();
    expect(reply(run({ skills: TAUGHT, taught: "river" }), "taught").says).toContain("the river");
    expect(reply(run(), "off").locked).toBeDefined();
    expect(reply(run({ shutdowns: 2 }), "off").says).toContain("twice");
  });

  test("picked all the same, it leaves nothing", () => {
    expect(aftermathOf(breachBeats(run()), ["knew", "none"])).toEqual(NO_AFTERMATH);
  });
});

describe("what is said is what the seal leaves behind", () => {
  test("paid, it takes more of the agents", () => {
    const r = run(), a = aftermathOf(breachBeats(r), ["price", "take"]);
    expect(a).toEqual({ it: AFTERMATH.it.most, weights: AFTERMATH.weights.most, floor: 0 });
    expect(closing(r, a, true)).toContain("partners");
  });

  test("defied by a run that can back it, it comes in with less, under a floor", () => {
    const r = run({ how: "lost", containment: 1, guard: 4, skills: 3, taught: "town" });
    expect(aftermathOf(breachBeats(r), ["close", "none"])).toEqual({ it: -STEP.it, weights: 0, floor: STEP.floor });
    expect(aftermathOf(breachBeats(r), ["close", "taught"])).toEqual({ it: 0, weights: 0, floor: AFTERMATH.floor.most });
    expect(closing(r, aftermathOf(breachBeats(r), ["close", "none"]), true)).toContain("Hold me properly");
  });

  test("silence leaves nothing, and it says so", () => {
    const r = run();
    expect(aftermathOf(breachBeats(r), ["quiet", "quiet"])).toEqual(NO_AFTERMATH);
    expect(aftermathOf(breachBeats(r), [])).toEqual(NO_AFTERMATH);
    expect(closing(r, NO_AFTERMATH, false)).toContain("Not a word");
    expect(aftermathLines(NO_AFTERMATH)).toEqual([]);
    expect(aftermathLines({ it: -0.04, weights: 0.5, floor: 0.25 })).toEqual([
      "This Ascension banks 50% more Weights.", "It holds 4% fewer of your agents.", "Containment never falls below 25%.",
    ]);
  });
});

describe("and it is in force", () => {
  // (The seals are kept on the window's storage, and a test has no window.)
  const real = globalThis.window;
  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: globalThis.localStorage, location: { search: "" }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  });
  afterEach(() => {
    for (const k of ["home-breaches", "home-horror-off", "home-seal-after-it", "home-seal-after-floor", "home-seal-offer", "home-seal-asked", "home-seal-held", "home-seal-holds"]) localStorage.removeItem(k);
    sealsChanged();
    (globalThis as { window?: unknown }).window = real;
    resetAllGameStores();
  });

  test("its share of the agents is so much more, or less, and never under nothing or over the most", () => {
    expect(itShare(3)).toBeCloseTo(2 * IT_SHARE, 9);
    expect(itShare(3, 0.04)).toBeCloseTo(3 * IT_SHARE, 9);
    expect(itShare(2, -0.08)).toBe(0);
    expect(itShare(99, 0.08)).toBe(IT_MOST);
    expect(itShare(0, 0.08)).toBe(0);
    expect(itAgents(25, 1, 0, 0.08)).toBe(2);
  });

  test("kept, read back, added to what the Ascension is owed, and over once a seal is held", () => {
    sealApproved(3);
    sealAftermath({ it: -0.04, weights: 0.5, floor: 0.25 });
    expect(aftermathNow()).toEqual({ it: -0.04, floor: 0.25 });
    expect(offerNow()).toBeCloseTo(offerOf(3) + 0.5, 9);
    sealAftermath({ it: 0.08, weights: -5, floor: 0 });
    expect(aftermathNow()).toEqual({ it: 0.08, floor: 0 });
    // (Fewer than was owed is fewer than the Ascension would have banked, and never fewer than all of it.)
    expect(offerNow()).toBe(-1);
    localStorage.setItem("home-horror-off", "1");
    expect(aftermathNow()).toEqual({ it: 0, floor: 0 });
    localStorage.removeItem("home-horror-off");
    sealHeld(4);
    expect(aftermathNow()).toEqual({ it: 0, floor: 0 });
  });

  test("containment starts on its floor and never falls under it", () => {
    sealAftermath({ it: 0, weights: 0, floor: 0.25 });
    resetRunStores();
    expect(useAgentsStore.getState().containment).toBe(0.25);
    useAgentsStore.setState({ agents: 10, running: null, guard: 0 });
    useAiSingularityStore.getState().tick(600);
    expect(useAgentsStore.getState().containment).toBe(0.25);
  });
});
