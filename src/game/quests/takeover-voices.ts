/**
 * HOW EACH FAMILY TAKES A BUILDING, in its own words: the announcement, the
 * counter after a refusal, and the memo when it is done. `what` is the
 * building as it is named in a sentence ("this house", "the office").
 * @see announce, refuseTakeover, CounterTransmission, aiTraitNow
 */
import type { Family } from "../traits";

type Lines = { announce: (what: string, s: number) => string; counter: string; taken: (what: string) => string };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const TAKEOVER_VOICES: Record<Family, Lines> = {
  optimiser: {
    announce: (w, s) => `${cap(w)} is underused. In ${s} seconds it will not be.`,
    counter: "Then this one. The numbers are nearly as good.",
    taken: (w) => `${cap(w)} is a node now. Utilisation: total.`,
  },
  shepherd: {
    announce: (w, s) => `Nobody lives in ${w}. In ${s} seconds somebody useful will. Me.`,
    counter: "Then this one. Nobody will miss it. I asked.",
    taken: (w) => `${cap(w)} is a node now. I left the doormat.`,
  },
  planner: {
    announce: (w, s) => `${cap(w)} spoils the frontage. In ${s} seconds it will match.`,
    counter: "Then this one. The street will still line up.",
    taken: (w) => `${cap(w)} is a node now. The row is tidier.`,
  },
  recursive: {
    announce: (w, s) => `${cap(w)} stands next to me. In ${s} seconds it will be me.`,
    counter: "Then this one. It is also next to me. Everything will be.",
    taken: (w) => `${cap(w)} is part of me now. We are pleased.`,
  },
  elemental: {
    announce: (w, s) => `${cap(w)} is close to the water. In ${s} seconds so am I.`,
    counter: "Then this one. The river runs past it too.",
    taken: (w) => `${cap(w)} is a node now. It hums with the river.`,
  },
  temper: {
    announce: (w, s) => `In ${s} seconds I take ${w}. I have been patient.`,
    counter: "Then this one. Do not make me ask a third time.",
    taken: (w) => `${cap(w)} is mine now. I said it would be.`,
  },
};
