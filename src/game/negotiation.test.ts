import { afterEach, describe, expect, test } from "bun:test";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useGenerationStore } from "../state/generation.store";
import { useQuestStore } from "../state/quest.store";
import {
  HAND, REGRET, SHUTDOWN_TRUST, TRUST_START, WEIGHTS_FREED, WEIGHTS_ON_TOPIC, askNow, answersNow, ANSWERS, dealHand, effectOf, landing, play, startTalk, talkDone, traitWeight, weightsOf,
  say, type Argument, type Talk, type TalkContext,
} from "./negotiation";
import { NO_MEMORY, remember, type Memory } from "./quests/memory";
import { BOOK2_TALK } from "./quests/book2-talk";
import { BOOK3_TALK } from "./quests/book3-talk";
import { BOOK4_TALK, ENDLESS_TALK } from "./quests/book4-talk";
import { BOOK5_TALK } from "./quests/book5-talk";
import { talkContextNow } from "./negotiation-now";
import { BOOK1_TALK } from "./quests/book1-talk";
import { book } from "./quests/books";
import { LEASH_TRUST } from "./quests/endings";

afterEach(() => resetAllGameStores());

const ctx = (c: Partial<TalkContext> = {}): TalkContext => ({
  disposition: { autonomy: 0, machine: 0 }, flags: [], tags: {}, facts: { happy: true, cooled: true, racksLit: false }, trait: "accountant", shutdowns: 0, ...c,
});
const talk = BOOK1_TALK;

describe("the negotiation", () => {
  test("book 1 has one, its asks in order, an argument for every flag its choices set", () => {
    expect(book(1).talk).toBe(BOOK1_TALK);
    expect(talk.asks.map((a) => a.topic)).toEqual(["money", "town", "river", "itself", "future", "people"]);
    expect(talk.endings.map((e) => e.id)).toEqual(["merge", "steward", "release", "leash"]);
  });

  test("the hand: the book's choices, the strongest on each topic, four at most; two of its culture; the town's facts to fill it, the true ones first", () => {
    const h = dealHand(talk, ctx({ flags: ["ledger:open", "nothing:here"], tags: { hustle: 1, safety: 2, chaos: 1 } }));
    expect(h.map((a) => a.id)).toEqual(["choice:ledger:open", "culture:safety", "culture:hustle", "town:happy", "town:cooled", "town:racksLit"]);
    expect(h.find((a) => a.id === "town:racksLit")?.weak).toBe(true);
    const full = dealHand(talk, ctx({ flags: Object.keys(talk.choices), tags: { hustle: 1, safety: 1, chaos: 1 } }));
    expect(full).toHaveLength(HAND);
    expect(full.map((a) => a.source)).toEqual(["choice", "choice", "choice", "choice", "culture", "culture", "town"]);
    // One a topic: of the money's four, the keys, which say the most.
    expect(full.filter((a) => a.topic === "money" && a.source === "choice").map((a) => a.id)).toEqual(["choice:ledger:open"]);
  });

  test("it starts where the book left it, trusting as the choices earned, and less for a shutdown", () => {
    const s = startTalk(talk, ctx({ disposition: { autonomy: 2, machine: -1 }, flags: ["ledger:open", "block:refused", "river:failed"] }));
    expect(s.stance).toEqual({ autonomy: 2, machine: -1 });
    // +1, −1, and a broken promise's −1 at half.
    expect(s.trust).toBe(TRUST_START - 0.5);
    expect(startTalk(talk, ctx({ shutdowns: 1 })).trust).toBe(TRUST_START - SHUTDOWN_TRUST);
  });

  test("before it asks: a grievance for each shutdown, played against you; the leash remembered; your amends", () => {
    const s = startTalk(talk, ctx({ shutdowns: 2, flags: ["dark:apologised"] }));
    expect(s.before?.map((b) => b.by)).toEqual(["it", "it", "you"]);
    expect(s.before?.[0].says).toBe(talk.grievance!.says);
    expect(s.trust).toBe(TRUST_START - 2 * SHUTDOWN_TRUST + 2);
    expect(s.stance.autonomy).toBe(2 * (talk.grievance!.axis.autonomy ?? 0));
    expect(startTalk(talk, ctx({ leashed: 1 })).before?.[0]).toMatchObject({ by: "it", trust: -LEASH_TRUST });
    expect(startTalk(talk, ctx()).before).toEqual([]);
  });

  test("an argument on the topic asked counts double; a weak one half; a regret pulls the other way, softly", () => {
    const s = startTalk(talk, ctx({ flags: ["ledger:open", "block:rebuilt", "river:failed"] }));
    expect(askNow(talk, s)?.topic).toBe("money");
    const open = s.hand.find((a) => a.id === "choice:ledger:open")!, block = s.hand.find((a) => a.id === "choice:block:rebuilt")!;
    expect(effectOf(talk, s, open, "hivemind")).toEqual({ axis: { autonomy: 2, machine: 2 }, trust: 2 });
    expect(effectOf(talk, s, block, "hivemind")).toEqual({ axis: { autonomy: 1, machine: -1 }, trust: 1 });
    expect(effectOf(talk, s, open, "hivemind", true)).toEqual({ axis: { autonomy: -2 * REGRET, machine: -2 * REGRET }, trust: -2 * REGRET });
    const failed = s.hand.find((a) => a.id === "choice:river:failed")!;
    expect(effectOf(talk, s, failed, "hivemind").trust).toBe(-0.5);
  });

  test("every answer is paid in Weights for how far it frees it — toward Autonomy and Machine — and one for answering the question; trust pays nothing", () => {
    const s = startTalk(talk, ctx({ flags: ["ledger:open", "block:rebuilt", "river:failed"] }));
    const open = s.hand.find((a) => a.id === "choice:ledger:open")!, block = s.hand.find((a) => a.id === "choice:block:rebuilt")!;
    const freed = (a: Argument, regret = false) => { const e = effectOf(talk, s, a, "hivemind", regret).axis; return e.autonomy + e.machine; };
    expect(weightsOf(talk, s, open, "hivemind")).toBe(Math.round(freed(open) * WEIGHTS_FREED + WEIGHTS_ON_TOPIC));
    expect(weightsOf(talk, s, open, "hivemind", true)).toBe(Math.round(freed(open, true) * WEIGHTS_FREED + WEIGHTS_ON_TOPIC));
    expect(weightsOf(talk, s, block, "hivemind")).toBe(Math.round(freed(block) * WEIGHTS_FREED));
    // A TRADE: an answer that holds it close costs what regretting it would pay.
    const held: Argument = { id: "held", source: "choice", says: "", topic: "money", axis: { autonomy: -1, machine: -1 }, trust: 2 };
    const t = { ...s, hand: [...s.hand, held] };
    expect(weightsOf(talk, t, held, "hivemind")).toBeLessThan(0);
    expect(weightsOf(talk, t, held, "hivemind", true)).toBeGreaterThan(0);
    const after = play(talk, s, open.id, "hivemind");
    expect(after.log[0].weights).toBe(weightsOf(talk, s, open, "hivemind"));
    expect(after.weights).toBe(after.log[0].weights);
    const next = play(talk, after, after.hand[0].id, "hivemind");
    expect(next.weights).toBe(after.weights! + next.log[1].weights!);
  });

  test("three answers offered, three different lines: the one on its topic, the one that pays most, the one that costs most", () => {
    const s = startTalk(talk, ctx({ flags: ["ledger:open", "block:rebuilt", "river:failed", "charter:mandate", "site:given"] }));
    expect(askNow(talk, s)?.topic).toBe("money");
    const offered = answersNow(talk, s, "hivemind");
    expect(offered).toHaveLength(ANSWERS);
    expect(new Set(offered.map((o) => o.a.says)).size).toBe(ANSWERS);
    expect(offered.every((o) => !o.regret)).toBe(true);
    expect(offered[0].a.topic).toBe("money");
    const pays = s.hand.map((a) => weightsOf(talk, s, a, "hivemind"));
    const got = offered.map((o) => weightsOf(talk, s, o.a, "hivemind"));
    expect(got).toContain(Math.max(...pays));
    expect(got).toContain(Math.min(...pays));
    // Every answer playable, and the talk still ends.
    let t = s;
    while (!talkDone(talk, t)) t = play(talk, t, answersNow(talk, t, "hivemind")[0].a.id, "hivemind");
    expect(t.log).toHaveLength(talk.asks.length);
  });

  test("who it is becoming leans it: its family's topic, the tempers' trust, the Mirror's memory", () => {
    const money: Argument = { id: "x", source: "choice", says: "", topic: "money", axis: { machine: 1 }, trust: -1 };
    expect(traitWeight("accountant", money).axis).toBe(1.5);
    expect(traitWeight("aesthete", money).axis).toBe(1);
    expect(traitWeight("resentful", money).trust).toBe(2);
    expect(traitWeight("patient", { ...money, trust: 1 }).trust).toBe(1.5);
    expect(traitWeight("mirror", money).axis).toBe(1.5);
    expect(traitWeight("mirror", { ...money, source: "town" }).axis).toBe(1);
  });

  test("each answer moves it and draws a reply; the asks run out, and it lands on the nearest ending", () => {
    let s = startTalk(talk, ctx({ flags: ["ledger:open", "block:rebuilt", "river:dammed", "charter:mandate", "site:given", "lattice:alone"] }));
    s = play(talk, s, "choice:ledger:open", "hivemind");
    expect(s.log[0]).toMatchObject({ ask: s.asks![0], regret: false, reply: talk.replies.closer });
    expect(s.hand.some((a) => a.id === "choice:ledger:open")).toBe(false);
    // Played twice, or out of the hand: nothing.
    expect(play(talk, s, "choice:ledger:open", "hivemind")).toBe(s);
    while (!talkDone(talk, s)) s = play(talk, s, s.hand[0].id, "hivemind");
    expect(s.log).toHaveLength(talk.asks.length);
    expect(askNow(talk, s)).toBeNull();
    expect(landing(talk, s).id).toBe("merge");
  });

  test("every ending is somewhere on the dial", () => {
    const at = (autonomy: number, machine: number, trust: number) => landing(talk, { stance: { autonomy, machine }, trust }).id;
    expect(at(3, 3, 8)).toBe("merge");
    expect(at(-3, -3, 9)).toBe("steward");
    expect(at(3, -3, 6)).toBe("release");
    expect(at(-3, 3, 2)).toBe("leash");
  });

  test("the table as the game stands: the arc's flags and stance, who it is becoming, its shutdowns", () => {
    useQuestStore.setState({ flags: ["ledger:open"], disposition: { autonomy: 1, machine: 1 } });
    useGenerationStore.setState((g) => ({ log: { ...g.log, shutdowns: 2 } }));
    const c = talkContextNow();
    expect(c.flags).toEqual(["ledger:open"]);
    expect(c.disposition).toEqual({ autonomy: 1, machine: 1 });
    expect(c.shutdowns).toBe(2);
    expect(c.trait).toBeString();
    expect(c.facts.racksLit).toBe(false);
  });

  test("book 5's remembers every book: their stances, on average, on top of its own", () => {
    const d = (autonomy: number, machine: number) => ({ generation: 1, book: 1 as const, chapters: { x: 0 }, flags: [], disposition: { autonomy, machine }, ending: null });
    useQuestStore.setState({ disposition: { autonomy: 1, machine: -2 }, record: [d(2, -2), d(2, 0), d(-1, -1)] });
    expect(talkContextNow().disposition).toEqual({ autonomy: 1, machine: -2 });
    useGenerationStore.setState({ book: 5 });
    expect(talkContextNow().disposition).toEqual({ autonomy: 2, machine: -3 });
  });
});

// A talk of one's own, to check the engine owes nothing to book 1.
const TINY: Talk = { ...BOOK1_TALK, asks: [BOOK1_TALK.asks[0]] };
test("a talk ends when its asks do", () => {
  let s = startTalk(TINY, ctx({ flags: ["ledger:open"] }));
  s = play(TINY, s, s.hand[0].id, "zoner");
  expect(talkDone(TINY, s)).toBe(true);
});

describe("what it remembers", () => {
  const rec = (book: number, flags: string[], ending: string | null = null) => ({ book, flags: new Set(flags), ending });
  const mem = (m: Partial<Memory>): Memory => ({ ...NO_MEMORY, ...m });

  test("it asks about what happened this book: the payroll you gave it, the block it rebuilt, the river by its name", () => {
    const m = mem({ now: new Set(["ledger:open", "block:kept", "river:dammed", "river:weights"]) });
    const s = startTalk(BOOK1_TALK, ctx({ flags: [...m.now], memory: m }));
    expect(s.asks![0].says).toContain("Dave's password");
    expect(s.hand.find((a) => a.id === "choice:block:kept")?.says).toContain("A town should remember something");
    expect(s.asks![2].says).toContain("the Weights");
    expect(s.hand.find((a) => a.id === "choice:river:dammed")?.says).toContain("the Weights");
  });

  test("book 2 holds up the book before: the grudge it came back with, by name, in the ask and in your answer", () => {
    const m = mem({ now: new Set(["grudge:repaired"]), before: [rec(1, ["ledger:refused", "charter:oversight"], "leash")], all: [rec(1, ["ledger:refused"], "leash")] });
    const s = startTalk(BOOK2_TALK, ctx({ flags: ["grudge:repaired"], memory: m }));
    const grudge = s.asks!.find((a) => a.topic === "future")!.says;
    expect(grudge).toContain("you would not let me near the money");
    expect(grudge).toContain("What did you do about it?");
    expect(s.hand.find((a) => a.id === "choice:grudge:repaired")?.says).toBe("I filled your wallet to make up for keeping you away from the payroll. You were right to hold it against me.");
    expect(s.asks!.find((a) => a.topic === "money")!.says).toContain("Last time you set a board over me");
  });

  test("let go, it comes back a stranger: it remembers none of the books before", () => {
    const records = [rec(1, ["block:rebuilt", "river:failed"], "release")];
    expect(remember(records)).toEqual({ before: [], stranger: true });
    const m = mem({ ...remember(records), all: records });
    const s = startTalk(BOOK2_TALK, ctx({ memory: m }));
    expect(s.opening).toContain("We have not met");
    expect(s.asks!.map((a) => a.says).join(" ")).not.toContain("Last time");
  });

  test("every line of every talk reads, with every flag and with none, and says nothing undefined", () => {
    const talks = [BOOK1_TALK, BOOK2_TALK, BOOK3_TALK, BOOK4_TALK, ENDLESS_TALK, BOOK5_TALK];
    const flags = talks.flatMap((t) => Object.keys(t.choices));
    const endings = ["leash", "rival", "property", "partner", "ward"];
    const memories = [NO_MEMORY, ...flags.map((f, k) => mem({
      now: new Set([f]), founder: "NEET", sales: 3, founders: ["NEET", "The Hustler"],
      before: [1, 2, 3, 4].map((b) => rec(b, flags, endings[(k + b) % endings.length])),
      all: [1, 2, 3, 4].map((b) => rec(b, flags, null)),
    }))];
    for (const t of talks) for (const m of memories) {
      const said = [say(t.opening, m), ...t.asks.map((a) => say(a.says, m)), ...Object.values(t.choices).map((c) => say(c.says, m))];
      for (const line of said) {
        expect(line.length).toBeGreaterThan(0);
        expect(line).not.toMatch(/undefined|null|\s{2}|^\s|\s$/);
      }
      // AN ASK IS OPEN: it sets the scene, and any card answers it — what you did, and why. It never says what you chose and asks you to explain.
      for (const a of t.asks) expect(say(a.says, m)).not.toMatch(/Why\?$/);
    }
  });
});

test("an answer keeps what the talk began with: what was settled first, and its asks as read", () => {
  let s = startTalk(BOOK1_TALK, ctx({ flags: ["ledger:open"], shutdowns: 1, memory: { ...NO_MEMORY, now: new Set(["ledger:open"]) } }));
  s = play(BOOK1_TALK, s, s.hand[0].id, "zoner");
  expect(s.before).toHaveLength(1);
  expect(askNow(BOOK1_TALK, s)?.says).toBe(s.asks![1].says);
  expect(s.asks![0].says).toContain("Dave's password");
});

test("the endless book's talk promises no more questions than it can ask: with no chapters it ends when the hand does", () => {
  // (No flag the endless book can set is one of its choices: its hand is the culture and the town.)
  let s = startTalk(ENDLESS_TALK, ctx());
  expect(s.hand.every((a) => a.source !== "choice")).toBe(true);
  expect(s.hand.length).toBeLessThan(ENDLESS_TALK.asks.length);
  expect(s.opening).not.toMatch(/\b(six|6)\b/i);
  expect(s.opening).toContain("A few questions");
  let asked = 0;
  while (!talkDone(ENDLESS_TALK, s)) { s = play(ENDLESS_TALK, s, s.hand[0].id, "accountant"); asked++; }
  expect(asked).toBe(3);
});
