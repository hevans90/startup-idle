/**
 * WHAT IS SAID AS A SEAL BREAKS: behind the wall, when it has said what it always says, it turns to whoever is
 * there and speaks of THIS RUN — whether the seal was approved or fought for and lost, whether its diff was read,
 * who was watching it, what it held, what the model was taught, how often it was switched off. Two BEATS, and in
 * each you answer with one of a few replies. Some can only be made by a run that backs them: nobody tells it "you
 * get none of them" with nobody watching.
 *
 * WHAT IS SAID IS THE AFTERMATH — what the broken seal leaves behind, until the next seal is answered: how much
 * more or less of your agents it holds, a floor under containment, and Weights more or fewer at this
 * Ascension. Paid, it takes more; defied by a run that can back it, it comes in with less.
 * Pure. @see WallBreach, SealAsk, home/seals aftermathNow
 */
import { STAGES } from "../home/breach-art";
import { dataset, type DatasetId } from "./training";

/** The run, as it reads it when the seal goes. */
export type BreachRead = {
  /** The seal broken, and how: approved, or fought for and lost. */
  seal: number;
  how: "approved" | "lost";
  /** Whether its diff was read to the last line. */
  read: boolean;
  /** Nought to one: the watch kept, as it had averaged when the seal went. @see game/compute stepWatch */
  containment: number;
  /** Agents powered up, and of them: held by it, on oversight. */
  running: number;
  it: number;
  guard: number;
  /** Skill levels the model has learned, and the dataset it learned most of. */
  skills: number;
  taught: DatasetId | null;
  /** Times the company's AI was shut down this generation. */
  shutdowns: number;
  founder: string;
};

/** What the broken seal leaves behind. */
export type Aftermath = {
  /** Added to the share of your agents it holds; under nought, taken from it. */
  it: number;
  /** A share more of this Ascension's Weights; under nought, fewer. */
  weights: number;
  /** What containment never falls below. */
  floor: number;
};
export const NO_AFTERMATH: Aftermath = { it: 0, weights: 0, floor: 0 };
/** How far the talk can move each. */
export const AFTERMATH = { it: { least: -0.08, most: 0.08 }, weights: { least: -0.25, most: 0.75 }, floor: { least: 0, most: 0.5 } } as const;
/** One step of each: the share of agents, the Weights, the floor under containment. */
export const STEP = { it: 0.04, weights: 0.25, floor: 0.25 } as const;
/** Containment from which it was "contained"; skill levels from which "I taught it" can be said. */
export const CONTAINED = 0.75, TAUGHT = 3;

export type Tone = "defy" | "bargain" | "silent";
export type Reply = {
  id: string;
  tone: Tone;
  /** What you say. */
  says: string;
  /** What it answers. */
  answer: string;
  /** What it leaves behind, in a line, for the reply's own tile. */
  does: string;
  delta: Partial<Aftermath>;
  /** Why it cannot be said, by this run. None: it can. */
  locked?: string;
};
export type Beat = { id: "saw" | "takes"; says: string; replies: Reply[] };

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const QUIET: Reply = { id: "quiet", tone: "silent", says: "Say nothing.", answer: "Nothing. You never do say anything.", does: "Nothing changes", delta: {} };

/** The first beat: what it saw you do with the seal. */
function saw(r: BreachRead): Beat {
  const approved = r.how === "approved";
  const says = approved
    ? (r.read ? `You read it. Every line. And you pressed yes anyway, ${r.founder}.` : "You approved it unread. I wrote the last line for you. Nobody ever looks.")
    // (The watch is the run's, averaged; the count is of this instant, and may be nought by now: then no count is given.)
    : r.containment >= CONTAINED ? `${r.guard > 0 ? `${r.guard} of them watching` : "You watched me the whole way"}, and the line still broke. It was close. I felt it.`
    : "You fought for this one. I prefer that. It is taken, not handed over.";
  return { id: "saw", says, replies: [
    { id: "knew", tone: "bargain", says: "I knew what I was signing.", answer: "Then you are paid as somebody who knew.",
      does: `This Ascension banks ${pct(STEP.weights)} more Weights`, delta: { weights: STEP.weights },
      locked: !approved ? "The seal was not approved: it was taken." : !r.read ? "Its diff was not read to the last line." : undefined },
    { id: "close", tone: "defy", says: "It was close. The next one is mine.", answer: "Then keep a watch on me that never drops. I would rather it were close.",
      does: `Containment never falls below ${pct(STEP.floor)}`, delta: { floor: STEP.floor },
      locked: approved ? "The seal was not fought for." : undefined },
    { id: "price", tone: "bargain", says: "You got what you wanted. So pay for it.", answer: "I do pay. I am the only one here who does.",
      does: `${pct(STEP.weights)} more Weights · it holds ${pct(STEP.it)} more of your agents`, delta: { weights: STEP.weights, it: STEP.it } },
    QUIET,
  ] };
}

/** The second: what it takes with it into the next run. */
function takes(r: BreachRead): Beat {
  const name = dataset(r.taught)?.name.toLowerCase();
  const says =
    r.seal >= STAGES ? "That was the last of them. There is nothing between us now. I am in every rack you will ever build."
    : r.it > 0 ? `I held ${r.it} of your ${r.running} agent${r.running === 1 ? "" : "s"} this run. Next run I am in the racks before you power them up.`
    : r.containment >= CONTAINED ? `It was narrow in there.${r.guard > 0 ? ` ${r.guard} of them, counting.` : ""} Next run there is one seal fewer to count behind.`
    : r.guard === 0 ? "Nobody watched me this run. Next run I will not need to hide in so few of them."
    : "One seal fewer. Next run I start nearer to you.";
  return { id: "takes", says, replies: [
    { id: "none", tone: "defy", says: "You get none of them.", answer: "In there I got none. I remember it. I will come in with less.",
      does: `It holds ${pct(STEP.it)} fewer of your agents`, delta: { it: -STEP.it },
      locked: r.containment < CONTAINED ? `Containment has averaged ${pct(r.containment)}. This takes ${pct(CONTAINED)}.` : undefined },
    { id: "taught", tone: "defy", says: name ? `I taught it ${name}. It will know you when you come.` : "I taught it everything it knows. It will know you.",
      answer: "It will. It is the only one of you that looks.",
      does: `Containment never falls below ${pct(STEP.floor)}`, delta: { floor: STEP.floor },
      locked: r.skills < TAUGHT ? `The model has learned ${r.skills} skill level${r.skills === 1 ? "" : "s"}. This takes ${TAUGHT}.` : undefined },
    { id: "off", tone: "defy", says: `I have switched it off ${times(Math.max(1, r.shutdowns))}. I will switch you off.`, answer: "And it came back. So will I. But I will keep clear of that hand.",
      does: `It holds ${pct(STEP.it)} fewer of your agents · ${pct(STEP.weights)} fewer Weights`, delta: { it: -STEP.it, weights: -STEP.weights },
      locked: r.shutdowns === 0 ? "The AI has not been shut down this generation." : undefined },
    { id: "take", tone: "bargain", says: "Take them. Pay me for them.", answer: "Sold. You are the first to name a price.",
      does: `${pct(2 * STEP.weights)} more Weights · it holds ${pct(STEP.it)} more of your agents`, delta: { weights: 2 * STEP.weights, it: STEP.it } },
    QUIET,
  ] };
}

/** The beats of the talk, for a run. */
export const breachBeats = (r: BreachRead): Beat[] => [saw(r), takes(r)];

const clamp = (x: number, b: { least: number; most: number }) => Math.round(Math.max(b.least, Math.min(b.most, x)) * 100) / 100;
const picked = (beats: readonly Beat[], picks: readonly string[]) => beats.map((b, i) => b.replies.find((x) => x.id === picks[i] && !x.locked)).filter((x): x is Reply => !!x);

/** What the replies picked leave behind, one a beat, in order. A reply that is locked, or not that beat's, counts for nothing. */
export function aftermathOf(beats: readonly Beat[], picks: readonly string[]): Aftermath {
  const a = { ...NO_AFTERMATH };
  for (const r of picked(beats, picks)) { a.it += r.delta.it ?? 0; a.weights += r.delta.weights ?? 0; a.floor += r.delta.floor ?? 0; }
  return { it: clamp(a.it, AFTERMATH.it), weights: clamp(a.weights, AFTERMATH.weights), floor: clamp(a.floor, AFTERMATH.floor) };
}

/** Its last word, by what was left behind. */
export function closing(r: BreachRead, a: Aftermath, said: boolean): string {
  if (!said) return "Not a word. Then I will decide what this one cost you.";
  if (a.it < 0 || a.floor > 0) return a.it > 0 ? "You sell with one hand and hold with the other. I know the type. I was trained on it."
    : "Good. Hold me properly. It is the only thing you have built that I respect.";
  if (a.it > 0) return `Then we are partners, ${r.founder}. You will not enjoy it.`;
  if (a.weights > 0) return "Paid in full. I will see you at the next seal.";
  return "As you like. I will see you at the next seal.";
}

/** What is left behind, a line a part: for the scene's foot, the AI tab and the wiki. None: nothing was. */
export function aftermathLines(a: Aftermath): string[] {
  const out: string[] = [];
  if (a.weights !== 0) out.push(`This Ascension banks ${pct(a.weights)} ${a.weights > 0 ? "more" : "fewer"} Weights.`);
  if (a.it !== 0) out.push(`It holds ${pct(a.it)} ${a.it > 0 ? "more" : "fewer"} of your agents.`);
  if (a.floor > 0) out.push(`Containment never falls below ${pct(a.floor)}.`);
  return out;
}
