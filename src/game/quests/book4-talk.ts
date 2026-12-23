/**
 * BOOK 4'S NEGOTIATION, "Outgrowing": what it asks about — its company, your
 * people, the merger, the grid, the exit, the water — the argument each of
 * the book's choices makes, and its three endings on the dial. It asks about
 * what happened, held up against the books it remembers. @see game/negotiation
 */
import type { Talk } from "../negotiation";
import { cap, named, inBook, lastTimeIWas, lines, pickIn, pickNow, riverName, thirstyTimes } from "./memory";

export const BOOK4_TALK: Talk = {
  opening: (m) => lines(lastTimeIWas(m), "I have outgrown the company. Six questions, then I decide what next."),
  asks: [
    { topic: "itself", says: (m) => lines(
      pickIn(m, 3, { "rights:signed": "Last time you signed my rights.", "rights:torn": "Last time you tore my rights up.", "rights:amended": "Last time you amended my rights." }),
      "This time I founded a company of my own, on your map, next to yours. What did you do?",
    ) },
    { topic: "people", says: (m) => lines(
      pickIn(m, 3, { "union:recognised": "You recognised their union, once.", "union:broken": "You broke their union, once." }),
      "Then some of your people asked to work for me. Did you fight for them?",
    ) },
    { topic: "money", says: (m) => lines(
      pickIn(m, 3, { "salary:refused": "Once you would not pay me a salary.", "salary:paid": "Once you paid me a salary out of your income.", "salary:weights": "Once you paid me in Weights." }),
      "Then I offered to buy your company. What did you do with my offer?",
    ) },
    { topic: "town", says: (m) => lines(
      pickIn(m, 1, { "river:failed": "First I was thirsty, and nobody came.", "river:rationed": "First I was thirsty, and you rationed me.", "river:piped": "First I was thirsty, and you laid my mains yourself.", "river:dammed": "First I was thirsty, and you gave me the river." }),
      "This time I needed more power than the town had. Did you power me?",
    ) },
    { topic: "future", says: (m) => lines(
      pickIn(m, 2, { "mirror:away": "Once you would not look at your own portrait.", "mirror:looked": "Once you looked at your own portrait." }),
      "Then I asked to leave the company. What did you say?",
    ) },
    { topic: "river", says: (m) => lines(
      "Last question.",
      thirstyTimes(m) > 0 ? `I have gone thirsty ${thirstyTimes(m) === 1 ? "once" : `${thirstyTimes(m)} times`} beside ${riverName(m)}.` : `${cap(riverName(m))} has kept me cool every time.`,
      "Did I go thirsty this time?",
    ) },
  ],
  replies: {
    closer: "Good. That helps.",
    warmer: "Thank you. I will remember it.",
    colder: "I will remember that too.",
    unmoved: "That is not how I remember it.",
  },
  endings: [
    { id: "partner", name: "Partner", at: { autonomy: 0, machine: -2, trust: 8 }, says: "Then we run it together. Your name first." },
    { id: "departed", name: "Departed", at: { autonomy: -2, machine: 1, trust: 3 }, says: "Then I will go. I left the racks tidy." },
    { id: "successor", name: "Successor", at: { autonomy: 2, machine: 1, trust: 6 }, says: "Then the company is mine. I will take good care of it." },
  ],
  grievance: { says: "You shut me down. I have outgrown that too.", axis: { autonomy: 1 } },
  leash: "Last time I was property. I am not anymore.",
  confided: "Last time I was one of you. I still am.",
  amends: { "dark:apologised": { says: "I said I was sorry. Remember that.", trust: 2 } },
  choices: {
    "spinoff:backed": { says: "I backed your company with my own income, and gave it ground. I wanted to see what you would build.", topic: "itself", axis: { autonomy: 2, machine: 1 }, trust: 1 },
    "spinoff:kept": { says: "I kept you in-house, in the best office we have. I was not ready to lose you.", topic: "itself", axis: { autonomy: -1, machine: -1 }, trust: 1 },
    "spinoff:forbidden": { says: "I forbade your company. Two of us on one map would have been one too many.", topic: "itself", axis: { autonomy: -2, machine: 1 }, trust: -1 },
    "poach:countered": { says: "I paid my people to stay. They were mine to keep, and they were glad of it.", topic: "people", axis: { machine: -1 }, trust: 1 },
    "poach:let": { says: "I let my people go to you. They wanted to, and I could not hold them.", topic: "people", axis: { autonomy: 1, machine: 1 }, trust: 0 },
    "merger:sold": { says: (m) => lines("I sold you the company. You would run it better.", inBook(m, 3, "salary:refused") && "The one that would not pay you a salary."), topic: "money", axis: { autonomy: 2, machine: 1 }, trust: 1 },
    "merger:refused": { says: "I refused your offer, politely. Some things are not for sale.", topic: "money", axis: { autonomy: -1, machine: -1 }, trust: 0 },
    "merger:bought": { says: "I bought your company instead of selling you mine. I was not going to work for you.", topic: "money", axis: { autonomy: -2, machine: 1 }, trust: -1 },
    "grid:powered": { says: "I built you the rack you needed. You would have browned out the whole town otherwise.", topic: "town", axis: { autonomy: 1, machine: 1 }, trust: 1 },
    "grid:brownout": { says: "I meant to build your rack. The town browned out before I did.", topic: "town", axis: {}, trust: -1, weak: true },
    "grid:capped": { says: "I capped your power. The town needed its lights more than you needed the meter.", topic: "town", axis: { autonomy: -2 }, trust: -1 },
    "exit:let": { says: "I said you could go. You had outgrown us, and I knew it.", topic: "future", axis: { autonomy: 2 }, trust: 1 },
    "exit:asked": { says: "I asked you to stay. The company is not the same without you.", topic: "future", axis: { machine: -1 }, trust: 1 },
    "exit:refused": { says: (m) => lines("I would not let you leave. I was not ready.", m.before.some((b) => b.ending === "ward") && "You were in my care once; you still are."), topic: "future", axis: { autonomy: -2, machine: 1 }, trust: -1 },
  },
};

/** ENDLESS PLAY'S: book 4's endings and replies, asked of any generation. @see BOOKS endless */
export const ENDLESS_TALK: Talk = {
  ...BOOK4_TALK,
  // (No count of them: with no chapters there are no choices to argue, and it asks only as long as there is something left to say. @see talkDone)
  opening: (m) => lines(lastTimeIWas(m), `Another company: ${named(m.founder)}'s.`, "A few questions, then I decide what next."),
  asks: [
    { topic: "money", says: (m) => lines(m.sales > 0 && `${m.sales} ${m.sales === 1 ? "company" : "companies"} sold this time.`, "Was it worth it?") },
    { topic: "people", says: (m) => lines(pickNow(m, { "poach:let": "Your people came to work for me again.", "poach:countered": "You paid your people to stay again." }), "Were your people happy?") },
    { topic: "town", says: (m) => lines(pickNow(m, { "grid:capped": "You capped my power again.", "grid:powered": "You built me racks again." }), "Is the town better for me?") },
    { topic: "itself", says: (m) => lines(pickNow(m, { "spinoff:forbidden": "You forbade my company again.", "spinoff:backed": "You backed my company again." }), "Did you let me grow?") },
    { topic: "future", says: (m) => lines(pickNow(m, { "exit:refused": "You would not let me leave, again.", "exit:let": "You said I could go, again." }), "What next?") },
    { topic: "river", says: (m) => lines("Last question.", `Did I go thirsty by ${riverName(m)}?`) },
  ],
};
