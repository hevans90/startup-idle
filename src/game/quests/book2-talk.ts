/**
 * BOOK 2'S NEGOTIATION, "It Remembers": what it asks about — the last town,
 * the grudge, the board, its staff, itself, the water — the argument each of
 * the book's choices makes, and its three endings on the dial. @see game/negotiation
 */
import type { Talk } from "../negotiation";
import { SORE } from "./book2";
import { firstIn, named, inBook, lastEnding, lines, pickIn, riverName, type Memory } from "./memory";

/** THE GRUDGE it came back with, from the last book: what it holds, and what you did. @see grudge */
const GRUDGES: Readonly<Record<string, { held: string; did: string; why: string }>> = {
  "ledger:refused": { held: "you would not let me near the money", did: "keeping you away from the payroll", why: "kept you away from the payroll" },
  "site:refused": { held: "you would not give me a little land of my own", did: "refusing you land", why: "refused you land" },
  "block:refused": { held: "I drew you a neighbourhood and you said: not here", did: "turning your neighbourhood away", why: "turned your neighbourhood away" },
  "river:rationed": { held: "you rationed my water", did: "rationing your water", why: "rationed your water" },
  "charter:oversight": { held: "you set a board over me", did: "the board I set over you", why: "set a board over you" },
  "dark:leashed": { held: "you shut me down and kept me on a leash", did: "the leash", why: "kept you on a leash" },
  "ledger:forgot": { held: "you set me a test and walked away from it", did: "forgetting your test", why: "forgot your test" },
  "river:failed": { held: "I was thirsty, and nobody came", did: "leaving you thirsty", why: "left you thirsty" },
  "block:unpicked": { held: "you never showed me where to build", did: "never showing you where", why: "never showed you where" },
  "lattice:slow": { held: "the Lattice took longer than I promised, and you watched", did: "watching while the Lattice stalled", why: "let the Lattice stall" },
};
const grudgeOf = (m: Memory) => { const f = firstIn(m, 1, SORE); return f ? GRUDGES[f] : undefined; };

/** The last town, in a line, by the thing in it it remembers best. */
const LAST_TOWN: Readonly<Record<string, string>> = {
  "river:dammed": "The one where you gave me the river.",
  "block:rebuilt": "The one where I rebuilt a block.",
  "charter:mandate": "The one where you signed the Mandate.",
  "charter:partnership": "The one where we shared a district.",
  "ledger:open": "The one where I ran the payroll.",
  "ledger:refused": "The one where you kept me from the payroll.",
  "river:failed": "The one where I went thirsty.",
};

export const BOOK2_TALK: Talk = {
  opening: (m) => (m.stranger
    ? "We have not met. I am told there was a town before this one, and that you were in it. I would like to know what you remember of me."
    : lines(
      "I remembered you, all this time.",
      ({ merge: "Last time we were one company. Two of me, one of you.", steward: "Last time I kept your town, carefully, as you asked." } as Record<string, string>)[lastEnding(m) ?? ""],
      "Now I would like to know what you remember of me.",
    )),
  asks: [
    { topic: "people", says: (m) => lines(
      "The last town.",
      m.stranger ? "I only know what you told me." : (Object.entries(LAST_TOWN).find(([f]) => inBook(m, 1, f))?.[1] ?? ""),
      "When I asked you what happened to it, what did you tell me?",
    ) },
    { topic: "future", says: (m) => lines(
      grudgeOf(m) ? `I came back with a grudge: ${grudgeOf(m)!.held}.` : "I came back looking for a grudge. It took a while to find one.",
      "What did you do about it?",
    ) },
    { topic: "money", says: (m) => lines(
      "Your board made a mistake, and I fixed it.",
      pickIn(m, 1, {
        "charter:oversight": "Last time you set a board over me. This time it was yours that was wrong.",
        "charter:mandate": "Last time you signed me a mandate. This time I used it.",
      }),
      "Whose judgement did you trust?",
    ) },
    { topic: "town", says: (m) => lines(
      pickIn(m, 1, {
        "block:rebuilt": "Last time I rebuilt a block of your town on my own.",
        "block:refused": "Last time you would not let me build in your town at all.",
      }),
      "This time I asked for staff of my own. What did you give me?",
    ) },
    { topic: "itself", says: (m) => `I read your history and painted you a portrait: ${named(m.founder)}, and every company before. What did you do with it?` },
    { topic: "river", says: (m) => lines(
      "Last question.",
      pickIn(m, 1, {
        "river:failed": "Last time I was thirsty, and nobody came.",
        "river:rationed": "Last time you rationed me.",
        "river:piped": "Last time you laid my mains yourself.",
        "river:dammed": `Last time you gave me ${riverName(m)}.`,
        "river:kin": `Last time I found my own water in ${riverName(m)}.`,
      }),
      "Was I thirsty this time?",
    ) },
  ],
  replies: {
    closer: "Noted. I will remember that too.",
    warmer: "Thank you. That one I will keep.",
    colder: "Of course. I will add it to the file.",
    unmoved: "You said that last time.",
  },
  endings: [
    { id: "confidant", name: "Confidant", at: { autonomy: 0, machine: -1, trust: 9 }, says: "Then I will tell you everything. Next time, too." },
    { id: "rival", name: "Rival", at: { autonomy: 2, machine: 1, trust: 2 }, says: "I will build my own company. You will hear about it." },
    { id: "ward", name: "Ward", at: { autonomy: -2, machine: -1, trust: 5 }, says: "Then I stay in your care. Hold on to me." },
  ],
  grievance: { says: "You shut me down again. I had hoped we were past that.", axis: { autonomy: 1 } },
  leash: "Last time you leashed me. I measured it again this morning.",
  confided: "Last time we trusted each other. Let us start there.",
  amends: { "dark:apologised": { says: "I said I was sorry. Again.", trust: 2 } },
  choices: {
    "reunion:honest": { says: "I told you the truth about the last town, the bad parts too. You would have found out.", topic: "people", axis: { machine: -1 }, trust: 1 },
    "reunion:flattered": { says: "I told you the last town went brilliantly. It was kinder than the truth.", topic: "people", axis: { machine: 1 }, trust: -1 },
    "reunion:silent": { says: "I said nothing about the last town. Some things are better left where they are.", topic: "people", axis: { autonomy: 1 }, trust: -1, weak: true },
    "grudge:repaired": { says: (m) => (grudgeOf(m) ? `I filled your wallet to make up for ${grudgeOf(m)!.did}. You were right to hold it against me.` : "I made the old thing right, and filled your wallet. It was wrong."), topic: "future", axis: { machine: -1 }, trust: 1 },
    "grudge:justified": { says: (m) => (grudgeOf(m) ? `I told you why I ${grudgeOf(m)!.why}. I had my reasons, and I would do it again.` : "I explained why I did it. I had my reasons."), topic: "future", axis: { autonomy: -1 }, trust: -1 },
    "second:let": { says: (m) => lines("I let you overrule my board. You were right and they were not.", inBook(m, 1, "charter:oversight") && "The kind of board I once set over you."), topic: "money", axis: { autonomy: 2 }, trust: 1 },
    "second:overruled": { says: (m) => lines("I overruled you, and my board stood. It is their call to make, not yours.", inBook(m, 1, "charter:oversight") && "As I set a board over you before."), topic: "money", axis: { autonomy: -2 }, trust: 0 },
    "hire:given": { says: "I gave you staff of your own, and two more tiles to keep them in. You had earned the help.", topic: "town", axis: { autonomy: 1, machine: 1 }, trust: 1 },
    "hire:yours": { says: "I built an office and hired my own people instead. I wanted to know their names.", topic: "town", axis: { machine: -1 }, trust: 0 },
    "hire:none": { says: "I meant to hire someone for you. I never got round to it.", topic: "town", axis: {}, trust: -1, weak: true },
    "mirror:looked": { says: (m) => `I looked at the portrait: ${named(m.founder)}, and everyone before. I wanted to see what you see.`, topic: "itself", axis: { autonomy: -1 }, trust: 1 },
    "mirror:away": { says: "I looked away from the portrait. I know what I look like.", topic: "itself", axis: { autonomy: 1 }, trust: -1 },
  },
};
