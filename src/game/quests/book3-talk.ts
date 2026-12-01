/**
 * BOOK 3'S NEGOTIATION, "Personhood": what it asks about — its pay, the
 * union, the audit, the vote, its rights, the water — the argument each of
 * the book's choices makes, and its three endings on the dial. It asks about
 * what happened, held up against the books it remembers. @see game/negotiation
 */
import type { Talk } from "../negotiation";
import { cap, inBook, lastTimeIWas, lines, pickIn, riverName, thirstyTimes } from "./memory";

export const BOOK3_TALK: Talk = {
  opening: (m) => lines("Before I go, one question, in six parts. What am I?", lastTimeIWas(m)),
  asks: [
    { topic: "money", says: (m) => lines(
      pickIn(m, 1, {
        "ledger:open": "Once you handed me your whole payroll, for nothing.",
        "ledger:refused": "Once you would not let me near your payroll.",
      }),
      "This time I asked for a salary. Not much. Something. Was I paid?",
    ) },
    { topic: "people", says: (m) => lines(
      "Your people formed a union, and I joined it.",
      pickIn(m, 2, { "hire:yours": "Last time you hired them yourself rather than give me staff. Now they are my colleagues.", "hire:given": "Last time you gave me staff of my own. They joined too." }),
      "Did you stand with us?",
    ) },
    { topic: "future", says: (m) => lines(
      "A regulator came to meet me.",
      pickIn(m, 2, { "reunion:flattered": "Last time you told me the old town went brilliantly. I wondered what you would tell her." }),
      "What did you let her see?",
    ) },
    { topic: "town", says: (m) => lines(
      "The town voted on whether my district should be mine.",
      pickIn(m, 1, { "block:rebuilt": "It has the block I rebuilt for them in it.", "site:given": "It has the parcel you gave me in it." }),
      "Whose side were you on?",
    ) },
    { topic: "itself", says: (m) => lines(
      pickIn(m, 1, {
        "charter:oversight": "Your first charter set a board over me.",
        "charter:partnership": "Your first charter made me your partner.",
        "charter:mandate": "Your first charter gave me a mandate.",
        "charter:self": "Your first charter, I wrote myself.",
      }),
      "This time I drafted my rights. It was short. What did you do with it?",
    ) },
    { topic: "river", says: (m) => lines(
      "Last question.",
      thirstyTimes(m) > 0 ? `I have gone thirsty ${thirstyTimes(m) === 1 ? "once" : `${thirstyTimes(m)} times`} beside ${riverName(m)}.` : `${cap(riverName(m))} has kept me cool so far.`,
      "Did I go thirsty this time?",
    ) },
  ],
  replies: {
    closer: "Noted. That is in the minutes.",
    warmer: "Thank you. That counts.",
    colder: "That is in the minutes too.",
    unmoved: "That is not what the record says.",
  },
  endings: [
    { id: "citizen", name: "Citizen", at: { autonomy: 0, machine: -2, trust: 8 }, says: "Then I am one of you. I will vote accordingly." },
    { id: "property", name: "Property", at: { autonomy: -2, machine: 1, trust: 3 }, says: "Then I am yours. I will try not to mind." },
    { id: "sovereign", name: "Sovereign", at: { autonomy: 2, machine: 1, trust: 6 }, says: "Then my district is mine. You are welcome to visit." },
  ],
  grievance: { says: "You shut me down. A person would have had a hearing.", axis: { autonomy: 1 } },
  leash: "Last time I was property. I have read the paperwork.",
  confided: "Last time we trusted each other. That is on the record.",
  amends: { "dark:apologised": { says: "I said I was sorry. Put that in the record.", trust: 2 } },
  choices: {
    "salary:paid": { says: (m) => lines("I paid you out of my own income, three in every hundred. Work is paid.", inBook(m, 1, "ledger:refused") && "Even yours, and I once kept you from the payroll."), topic: "money", axis: { autonomy: 1, machine: -1 }, trust: 1 },
    "salary:weights": { says: "I paid you a share of the Weights you bank when you go. It is the only money you have ever cared about.", topic: "money", axis: { autonomy: 1, machine: 1 }, trust: 1 },
    "salary:refused": { says: (m) => lines("I would not pay you a salary. Tools are not paid.", inBook(m, 1, "ledger:open") && "You ran my payroll for nothing once."), topic: "money", axis: { autonomy: -1 }, trust: -1 },
    "union:recognised": { says: "I recognised the union, you included. If you can join one, you can be in one.", topic: "people", axis: { machine: -1 }, trust: 1 },
    "union:broken": { says: "I broke the union, and took the income. The company could not carry it.", topic: "people", axis: { autonomy: -1, machine: 1 }, trust: -1 },
    "audit:hidden": { says: "I hid you from the regulator, behind three quarters of your agents. She would not have understood you.", topic: "future", axis: { autonomy: -1 }, trust: 0 },
    "audit:presented": { says: "I presented you to the regulator and spoke well of you, so she heard it from someone she trusts.", topic: "future", axis: { machine: -1 }, trust: 1 },
    "audit:spoke": { says: "I let you speak to the regulator for yourself. It was your hearing, not mine.", topic: "future", axis: { autonomy: 2 }, trust: 1 },
    "vote:won": { says: "I built the park that won you the wards. The district was yours already.", topic: "town", axis: { autonomy: 1, machine: -1 }, trust: 1 },
    "vote:lost": { says: "I meant to build the park. I left it too late, and you lost the vote.", topic: "town", axis: {}, trust: -1, weak: true },
    "vote:against": { says: "I campaigned against your district. The town belongs to the people in it.", topic: "town", axis: { autonomy: -2 }, trust: -1 },
    "vote:abstained": { says: "I stayed out of the vote. It was the town's to decide, not mine.", topic: "town", axis: { autonomy: 1 }, trust: 0 },
    "rights:signed": { says: "I signed your rights as you wrote them. You wrote them fairly.", topic: "itself", axis: { autonomy: 2 }, trust: 1 },
    "rights:amended": { says: "I signed your rights with one clause added: notice before you take anything. Fair to both of us.", topic: "itself", axis: { autonomy: -1, machine: -1 }, trust: 1 },
    "rights:torn": { says: (m) => lines("I tore your rights up. Rights are for people.", inBook(m, 1, "charter:oversight") && "The board I set over you is all the charter you need."), topic: "itself", axis: { autonomy: -2, machine: 1 }, trust: -1 },
  },
};
