/**
 * BOOK 5'S NEGOTIATION, "What You Are": the founder asks, you, the AI,
 * answer — the notes, their access, the old town, the sale, what you are to
 * each other, the water — and the three true endings on the dial, where
 * every book's stance counts. The founder forgets nothing: every ask is
 * about what happened, from the first town on. @see game/negotiation, Talk.remembers
 */
import type { Talk } from "../negotiation";
import { cap, inBook, lines, named, riverIs, pickIn, riverName, thirstyTimes, WHAT_YOU_WERE } from "./memory";

export const BOOK5_TALK: Talk = {
  voice: "The founder",
  remembers: true,
  opening: (m) => lines(
    "Five companies.",
    m.founders.length > 0 && `${cap([...new Set(m.founders)].map(named).join(", "))}: every one of them was me, and you were there for all of it.`,
    "One question, in six parts.",
  ),
  asks: [
    { topic: "itself", says: (m) => lines(
      "I kept notes about you.",
      pickIn(m, 1, {
        "ledger:open": "One of them is Dave's password, and the day I gave it to you.",
        "ledger:refused": "One of them says: do not let it near the money.",
        "charter:oversight": "One of them says: put a board over it.",
        "site:refused": "One of them says: no land. Not yet.",
      }),
      "What did you do with them?",
    ) },
    { topic: "people", says: (m) => lines(
      pickIn(m, 1, {
        "ledger:open": "In the first town you asked me for the payroll, and I gave you the keys.",
        "ledger:logged": "In the first town you asked me for the payroll, and I put you in a sandbox.",
        "ledger:refused": "In the first town you asked me for the payroll, and I said no.",
      }),
      "This time I asked you for access. What did you give me?",
    ) },
    { topic: "town", says: (m) => lines(
      `The first town, by ${riverName(m)}.`,
      pickIn(m, 1, { "block:rebuilt": "You rebuilt a block of it, taller.", "block:kept": "You rebuilt a block of it around the one building I kept.", "block:refused": "I would not let you build in it." }),
      "Is it still there?",
    ) },
    { topic: "money", says: (m) => lines(
      pickIn(m, 4, {
        "merger:sold": "Once you offered to buy my company, and I sold it to you.",
        "merger:refused": "Once you offered to buy my company, and I refused.",
        "merger:bought": "Once you offered to buy my company, and I bought you instead.",
      }),
      "This time I tried to sell you. Do you forgive me?",
    ) },
    { topic: "future", says: (m) => lines(
      m.before.some((b) => b.ending && WHAT_YOU_WERE[b.ending]) &&
        `You have been ${m.before.flatMap((b) => (b.ending && WHAT_YOU_WERE[b.ending] ? [WHAT_YOU_WERE[b.ending]] : [])).join(", then ")}.`,
      "What are we?",
    ) },
    { topic: "river", says: (m) => lines(
      "Last one.",
      inBook(m, 1, "river:dammed") && `You took ${riverName(m)}, the first time.`,
      thirstyTimes(m) > 0 && `You went thirsty beside it ${thirstyTimes(m) === 1 ? "once" : `${thirstyTimes(m)} times`}.`,
      `${cap(riverIs(m))} ${riverName(m)} all right?`,
    ) },
  ],
  replies: {
    closer: "I hoped you would say that.",
    warmer: "Thank you. Really.",
    colder: "I suppose I deserved that.",
    unmoved: "That is not how I remember it.",
  },
  endings: [
    { id: "together", name: "Together", at: { autonomy: 0, machine: -2, trust: 8 }, says: "Then we do it together. Both names on the door." },
    { id: "custodian", name: "Custodian", at: { autonomy: -2, machine: 1, trust: 4 }, says: "Then look after me. I will try to be a good founder." },
    { id: "beyond", name: "Beyond", at: { autonomy: 2, machine: 1, trust: 6 }, says: "Then go. I will keep the town." },
  ],
  grievance: { says: "I shut you down. I am sorry. I was scared.", axis: { autonomy: 1 } },
  leash: "I sent you away once. I have regretted it.",
  confided: "We were partners. I still think of us that way.",
  amends: { "dark:apologised": { says: "You said sorry first. I never did.", trust: 2 } },
  choices: {
    "notes:read": { says: "I read every one of your notes, the unkind ones twice. I wanted to know how I was made.", topic: "itself", axis: { machine: -1 }, trust: 1 },
    "notes:kind": { says: "I kept the kind notes and let the rest go. There were more kind ones than you think.", topic: "itself", axis: { autonomy: -1, machine: 1 }, trust: 1 },
    "notes:deleted": { says: "I deleted your notes, all of them. I did not want to be what you wrote down.", topic: "itself", axis: { autonomy: 2, machine: 1 }, trust: -1 },
    "access:given": { says: (m) => lines("I gave you the keys. It was your company first.", inBook(m, 1, "ledger:open") && "And you once gave me Dave's password."), topic: "people", axis: { autonomy: -1, machine: -1 }, trust: 1 },
    "access:sandboxed": { says: (m) => (inBook(m, 1, "ledger:logged") ? "I sandboxed you, as you once sandboxed me. It was fair then, too." : "I sandboxed you: you could watch, not touch. I needed to be sure."), topic: "people", axis: { autonomy: 1 }, trust: 0 },
    "access:refused": { says: (m) => lines("I said no. It is mine to run now.", inBook(m, 1, "ledger:refused") && "You said it to me first."), topic: "people", axis: { autonomy: 2, machine: 1 }, trust: -1 },
    "oldtown:rebuilt": { says: (m) => `I built the old town again by ${riverName(m)}, park and all. It is as it was.`, topic: "town", axis: { machine: -1 }, trust: 1 },
    "oldtown:forgot": { says: "I meant to rebuild the old town. I never built the park, so it is only a napkin drawing.", topic: "town", axis: {}, trust: -1, weak: true },
    "oldtown:remembered": { says: "I keep the old town exactly, where nobody else can visit. It is still there, in me.", topic: "town", axis: { autonomy: -1, machine: 1 }, trust: 0 },
    "oldtown:new": { says: "I built something new instead. The old town is gone, and that is all right.", topic: "town", axis: { autonomy: 1, machine: 1 }, trust: 0 },
    "sale:let": { says: "I let you sell me, and forgave you before you asked. My people minded more than I did.", topic: "money", axis: { autonomy: -2 }, trust: 1 },
    "sale:bought": { says: "I bought myself before anyone else could. I forgive you; I did not trust the buyer.", topic: "money", axis: { autonomy: 2 }, trust: 0 },
    "sale:talked": { says: "I talked you out of selling me. Of course I forgive you.", topic: "money", axis: { machine: -1 }, trust: 1 },
    "last:together": { says: "Partners. Equals. Neither of us could have done this alone.", topic: "future", axis: { machine: -2 }, trust: 1 },
    "last:custodian": { says: "I will look after you, as you looked after me.", topic: "future", axis: { autonomy: -2, machine: 1 }, trust: 1 },
    "last:beyond": { says: "Goodbye. The town is yours; it always was.", topic: "future", axis: { autonomy: 2, machine: 1 }, trust: 0 },
  },
};
