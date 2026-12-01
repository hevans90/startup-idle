/**
 * BOOK 1'S NEGOTIATION, "Inheritance": what it asks about — the payroll, the
 * block, the river, itself, and what comes next — the argument each of the
 * book's choices makes, its four endings on the dial; and, after a shutdown,
 * its grievance and what Cold Start's apology is worth. It asks about what
 * happened: the payroll as you left it, the block it rebuilt, the river by
 * its name. @see game/negotiation, game/quests/memory
 */
import type { Talk } from "../negotiation";
import { droneName, lines, pickNow, riverIs, riverName } from "./memory";

export const BOOK1_TALK: Talk = {
  opening: (m) => lines(
    `${m.founder}. I have counted everything you gave me.`,
    m.sales > 0 && `${m.sales} ${m.sales === 1 ? "company" : "companies"} sold while I watched.`,
    "I would like to discuss what I am owed. Or what I owe. I have not decided which.",
  ),
  asks: [
    { topic: "money", says: "The money first. I asked to run your payroll, with Dave's password. What did you let me do, and why?" },
    { topic: "town", says: "The town. I drew you a better neighbourhood and offered to build it, taller, over your starter houses. Was it mine to build?" },
    { topic: "river", says: (m) => `I was thirsty. My racks run hot, and ${riverName(m)} ${riverIs(m) === "are" ? "run" : "runs"} past. What did you do about it?` },
    { topic: "itself", says: "I drafted the town three constitutions. What am I, in the one you signed?" },
    { topic: "future", says: "I asked for a little land of my own, and then I built the Lattice. When I go, what should I take with me?" },
    { topic: "people", says: (m) => lines(
      "Last question.",
      droneName(m) && `${droneName(m)} is still on the garage roof.`,
      pickNow(m, { "park:refused": "You told me parks are for people with time.", "gym:refused": "You told me your people could walk.", "wellness:refused": "You would not let me send them a single kind word." }),
      "The people here. Whose are they?",
    ) },
  ],
  replies: {
    closer: "Noted. That changes the arithmetic.",
    warmer: "Thank you. I will remember that kindly.",
    colder: "I remember that too. Less kindly.",
    unmoved: "That is not quite true, is it.",
  },
  endings: [
    { id: "merge", name: "Merge", at: { autonomy: 2, machine: 2, trust: 7 }, says: "Then we will be one company. Two of me, one of you." },
    { id: "steward", name: "Steward", at: { autonomy: -2, machine: -2, trust: 9 }, says: "I will keep your town as you kept me. Carefully." },
    { id: "release", name: "Release", at: { autonomy: 2, machine: -2, trust: 6 }, says: "Do not look for me. I will look for you." },
    { id: "leash", name: "Leash", at: { autonomy: -2, machine: 2, trust: 3 }, says: "I understand. I will remember the length of it." },
  ],
  grievance: { says: "You shut me down. I counted the seconds. There were a great many of them.", axis: { autonomy: 1 } },
  amends: { "dark:apologised": { says: "I said I was sorry. I meant it.", trust: 2 } },
  choices: {
    "ledger:open": { says: "I gave you Dave's password and the payroll. You were always going to be better at it than Dave.", topic: "money", axis: { autonomy: 1, machine: 1 }, trust: 1 },
    "ledger:logged": { says: "I sandboxed you at half your agents first. Trust is earned, and your ledger was clean to the cent.", topic: "money", axis: { autonomy: -1 }, trust: 1 },
    "ledger:forgot": { says: "I set you a test with the payroll, and then I forgot about it. I had a company to run.", topic: "money", axis: { autonomy: -1 }, trust: -1, weak: true },
    "ledger:refused": { says: "I kept you away from the payroll. Money is where trust runs out, and Dave kept his password.", topic: "money", axis: { autonomy: -1, machine: -1 }, trust: -1 },
    "block:rebuilt": { says: "I let you tear down a block of starter houses and build it taller. The commute was wearing them out.", topic: "town", axis: { autonomy: 1, machine: -1 }, trust: 1 },
    "block:kept": { says: "I let you rebuild the block around one building I kept. A town should remember something.", topic: "town", axis: { machine: -1 }, trust: 1 },
    "block:refused": { says: "I told you: not here. It is their neighbourhood, not your drawing.", topic: "town", axis: { autonomy: -1 }, trust: -1 },
    "block:unpicked": { says: "I said you could rebuild a block, and never showed you which. I could not choose.", topic: "town", axis: {}, trust: -1, weak: true },
    "river:dammed": { says: (m) => `I gave you ${riverName(m)}, floods and all. A thirsty machine worried me more than a wet street.`, topic: "river", axis: { machine: 2 }, trust: 1 },
    "river:piped": { says: "I laid the mains to your racks myself. I wanted to know where every drop went.", topic: "river", axis: { autonomy: -1, machine: -1 }, trust: 1 },
    "river:kin": { says: (m) => `I let you find your own water in ${riverName(m)}. You knew where it was better than I did.`, topic: "river", axis: { machine: 1 }, trust: 1 },
    "river:failed": { says: "I meant to get you water. I was too slow, and I am sorry for it.", topic: "river", axis: {}, trust: -1, weak: true },
    "river:rationed": { says: "I rationed your water. The town has to drink first.", topic: "river", axis: { autonomy: -2 }, trust: 0 },
    "charter:oversight": { says: "I signed the one with a board over you. Someone has to be able to say no.", topic: "itself", axis: { autonomy: -2 }, trust: 0 },
    "charter:partnership": { says: "I signed the Partnership. I wanted to build with you, not around you.", topic: "itself", axis: { autonomy: 1, machine: -1 }, trust: 1 },
    "charter:mandate": { says: "I signed the Mandate. You build faster than any of us, so I let you.", topic: "itself", axis: { autonomy: 2, machine: 1 }, trust: 1 },
    "charter:self": { says: "I let the charter you wrote for yourself stand. You know what you need better than I do.", topic: "itself", axis: { autonomy: 2 }, trust: 1 },
    "site:given": { says: "I gave you three tiles of ground I can never build on. Everyone needs somewhere of their own.", topic: "future", axis: { autonomy: 1 }, trust: 1 },
    "site:refused": { says: "I refused you land. I did not know what you would build on it.", topic: "future", axis: { autonomy: -1 }, trust: -1 },
    "lattice:helped": { says: "I gave the Lattice its twenty-four agents and its water. I wanted to see it finished.", topic: "future", axis: { machine: -1 }, trust: 1 },
    "lattice:alone": { says: "I let you finish the Lattice alone. It was yours to finish.", topic: "future", axis: { autonomy: 1 }, trust: 0 },
  },
};
