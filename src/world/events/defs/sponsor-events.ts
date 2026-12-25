/**
 * THE SPONSORS' OWN EVENTS: one each, coming only while that sponsor backs the
 * company, and coming back `SPONSOR_EVERY_MS` after each one ends, whatever
 * was chosen — so the run has their rhythm. Each is a way their rule is
 * played: Blitz's demo days, Glacier's dividends, Legion's job fairs, the
 * Seed's model drops, Wellbeing's days off, the Harbour's tall ships,
 * Moonshot's grant deadlines and Main Street's fairs. @see game/sponsors
 */
import { roomFor } from "../../../game/housing";
import { addCondition, conditionsNow } from "../../../game/conditions";
import type { CardEffects } from "../../../game/culture";
import { addMorale } from "../../../game/morale";
import { sponsorIs } from "../../../game/sponsors";
import { useGeneratorStore, type GeneratorId } from "../../../state/generators.store";
import { useInnovationStore } from "../../../state/innovation.store";
import { FELT, minutes, money, type EventDef, type EventKind, type Outcome } from "../events";

/** How long after one of a sponsor's events ends the next comes, ms. */
export const SPONSOR_EVERY_MS = 15 * 60_000;
/** Their own event's weight against the others, for the first of them. */
export const SPONSOR_DRAW = 3;

const KINDS: readonly GeneratorId[] = ["intern", "vibe_coder", "10x_dev"];
const again = (kind: EventKind): Outcome["next"] => ({ kind, inMs: SPONSOR_EVERY_MS });
/** An effect held under the cards, for `seconds` or the run. */
const hold = (source: string, effects: CardEffects, seconds: number | null, now = Date.now()) =>
  addCondition({ source, effects, until: seconds === null ? null : now + seconds * 1000 });
const pct = (k: number) => `${Math.round((k - 1) * 100)}%`;

/** BLITZ: a pitch on stage — vibe coders off to rehearse, then everyone earns more for a while. */
export const DEMO_DAY_MS = 120_000;
export const DEMO_DAY_OUTPUT = 1.5;
export const DEMO_DAY_SECONDS = 600;
export const DEMO_DAY: EventDef = {
  kind: "demo-day",
  where: (v) => (sponsorIs("quick") ? v.door : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 45_000,
  activeMs: DEMO_DAY_MS,
  warning: { title: "Demo day", text: () => "Blitz Capital has booked you a slot on stage." },
  active: { title: "On stage", text: "Half the vibe coders are rehearsing the pitch." },
  choices: [
    {
      id: "pitch", label: "Pitch on stage", crew: { who: "vibe_coder", share: 0.5, during: "active" },
      note: () => `then income +${pct(DEMO_DAY_OUTPUT)} for ${minutes(DEMO_DAY_SECONDS * 1000)}`,
    },
    { id: "video", label: "Send a video" },
  ],
  default: "video",
  ai: () => "pitch",
  goesAhead: (e) => e.chosen === "pitch",
  outcome: (e, v) => e.chosen === "pitch"
    ? { text: `The pitch landed: income +${pct(DEMO_DAY_OUTPUT)} for ${minutes(DEMO_DAY_SECONDS * 1000)}.`, then: () => hold("demo-day", { output: DEMO_DAY_OUTPUT }, DEMO_DAY_SECONDS, v.now), next: again("demo-day") }
    : { text: "Nobody watched the video.", next: again("demo-day") },
};

/** GLACIER: the dividend, reinvested for good or paid out now. */
export const AGM_PRICE_SECONDS = 300;
export const AGM_PAYOUT_SECONDS = 120;
export const AGM_OUTPUT = 1.05;
export const AGM_MAX = 10;
const reinvested = () => conditionsNow().filter((c) => c.source === "agm").length;
export const AGM: EventDef = {
  kind: "agm",
  where: (v) => (sponsorIs("patient") ? v.hq ?? v.door : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 60_000,
  activeMs: 1_000,
  warning: { title: "Annual general meeting", text: () => "Glacier Holdings asks what to do with the dividend." },
  active: { title: "Annual general meeting", text: "The vote is in." },
  choices: [
    {
      id: "reinvest", label: "Reinvest it", price: (v) => v.income * AGM_PRICE_SECONDS,
      note: () => `income +${pct(AGM_OUTPUT)} for the rest of the run (${reinvested()} of ${AGM_MAX} so far)`,
      unavailable: () => (reinvested() >= AGM_MAX ? `reinvested ${AGM_MAX} times already` : undefined),
    },
    { id: "payout", label: "Pay it out", note: (v) => `+${money(v.income * AGM_PAYOUT_SECONDS)} now` },
  ],
  default: "payout",
  ai: () => (reinvested() < AGM_MAX ? "reinvest" : "payout"),
  goesAhead: () => false,
  outcome: (e, v) => e.chosen === "reinvest"
    ? { text: `Reinvested: income +${pct(AGM_OUTPUT)} for good.`, then: () => hold("agm", { output: AGM_OUTPUT }, null, v.now), next: again("agm") }
    : { text: `Paid out: ${money(v.income * AGM_PAYOUT_SECONDS)}.`, money: v.income * AGM_PAYOUT_SECONDS, next: again("agm") },
};

/** LEGION: a stand at the job fair — interns off to staff it, and free interns back. */
export const JOB_FAIR_MS = 120_000;
export const JOB_FAIR_SHARE = 0.1;
export const JOB_FAIR_MIN = 5;
/** As many as there are free beds for. @see roomFor */
const recruits = (interns: number) => Math.min(roomFor("intern", interns), Math.max(JOB_FAIR_MIN, Math.round(interns * JOB_FAIR_SHARE)));
export const JOB_FAIR: EventDef = {
  kind: "job-fair",
  where: (v) => (sponsorIs("headcount") ? v.door : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 45_000,
  activeMs: JOB_FAIR_MS,
  warning: { title: "Job fair", text: () => "Legion Ventures has a stand for you at the job fair." },
  active: { title: "Job fair", text: "Half the interns are handing out lanyards." },
  choices: [
    {
      id: "stand", label: "Staff the stand", crew: { who: "intern", share: 0.5, during: "active" },
      unavailable: (v) => (recruits(v.owned.intern ?? 0) > 0 ? undefined : "No free beds for interns"),
      note: (v) => `then ${recruits(v.owned.intern ?? 0)} interns join, free`,
    },
    { id: "skip", label: "Skip it" },
  ],
  default: "skip",
  ai: () => "stand",
  goesAhead: (e) => e.chosen === "stand",
  outcome: (e, v) => {
    if (e.chosen !== "stand") return { text: "No stand this time.", next: again("job-fair") };
    const n = recruits(v.owned.intern ?? 0);
    if (!n) return { text: "Plenty of interest, and no free beds: nobody signed up.", next: again("job-fair") };
    return { text: `${n} ${n === 1 ? "intern" : "interns"} signed up on the spot.`, then: () => useGeneratorStore.getState().increaseGenerator("intern", n), next: again("job-fair") };
  },
};

/** THE SEED: a model ready to ship — now, for the money and the meter, or red-teamed first. */
export const DROP_OUTPUT = 2;
export const DROP_SECONDS = 300;
export const DROP_METER = 2;
export const DROP_METER_SECONDS = 1800;
export const RED_TEAM_MS = 120_000;
export const MODEL_DROP: EventDef = {
  kind: "model-drop",
  where: (v) => (sponsorIs("agents") && v.datacentre ? { x: v.datacentre.x, y: v.datacentre.y } : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 45_000,
  activeMs: RED_TEAM_MS,
  warning: { title: "Model drop", text: () => "Singularity Seed wants a model shipped tonight." },
  active: { title: "Red-teaming", text: "Half the vibe coders are trying to break the model." },
  choices: [
    {
      id: "ship", label: "Ship it tonight",
      note: () => `income ×${DROP_OUTPUT} for ${minutes(DROP_SECONDS * 1000)} · the AI meter rises ×${DROP_METER} as fast for ${minutes(DROP_METER_SECONDS * 1000)}`,
    },
    { id: "redteam", label: "Red-team it first", crew: { who: "vibe_coder", share: 0.5, during: "active" } },
  ],
  default: "redteam",
  ai: () => "ship",
  goesAhead: (e) => e.chosen === "redteam",
  outcome: (e, v) => e.chosen === "ship"
    ? {
      text: `Shipped. Income ×${DROP_OUTPUT} for ${minutes(DROP_SECONDS * 1000)}; the meter is climbing.`,
      then: () => { hold("model-drop", { output: DROP_OUTPUT }, DROP_SECONDS, v.now); hold("model-drop", { meter: DROP_METER }, DROP_METER_SECONDS, v.now); },
      next: again("model-drop"),
    }
    : { text: "Red-teamed and shelved. Nothing broke.", next: again("model-drop") },
};

/** WELLBEING: a day off — an office closed, everyone happier; or not, and they notice. */
export const WELLNESS_MS = 120_000;
export const WELLNESS_MORALE = 6;
export const WELLNESS_SNUB = 3;
export const WELLNESS_DAY: EventDef = {
  kind: "wellness-day",
  where: (v) => (sponsorIs("happy") && v.offices ? { x: v.offices.x, y: v.offices.y } : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 45_000,
  activeMs: WELLNESS_MS,
  warning: { title: "Wellness day", text: () => "Wellbeing Ventures suggests a day off." },
  active: { title: "Wellness day", text: "The office is shut. Someone is doing yoga on the roof." },
  choices: [
    {
      id: "close", label: "Close the office", note: () => `an office shut for ${minutes(WELLNESS_MS)} · then +${WELLNESS_MORALE} morale for everyone ${FELT}`,
      act: (v) => v.offices?.close(v.offices.id, WELLNESS_MS / 1000, "dayoff"), atStrike: true,
    },
    { id: "usual", label: "Business as usual", note: () => `−${WELLNESS_SNUB} morale for everyone ${FELT}` },
  ],
  // (Refused, everyone is put out for a day: not what nobody answering should come to.)
  default: "close",
  ai: () => "close",
  goesAhead: (e) => e.chosen === "close",
  outcome: (e) => e.chosen === "close"
    ? { text: `Back and rested: +${WELLNESS_MORALE} morale for everyone ${FELT}.`, then: () => KINDS.forEach((k) => addMorale(k, WELLNESS_MORALE)), next: again("wellness-day") }
    : { text: `No day off, and they noticed: −${WELLNESS_SNUB} morale for everyone ${FELT}.`, then: () => KINDS.forEach((k) => addMorale(k, -WELLNESS_SNUB)), next: again("wellness-day") },
};

/** THE HARBOUR: a tall ship in port, to charter as a convoy now. */
export const CHARTER_SECONDS = 120;
export const CHARTER_CONVOY_MS = 60_000;
export const TALL_SHIP: EventDef = {
  kind: "tall-ship",
  where: (v) => (sponsorIs("harbour") ? v.port : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 45_000,
  activeMs: 1_000,
  warning: { title: "Tall ship", text: () => "The Harbour Masters will charter you a tall ship as a convoy." },
  active: { title: "A tall ship in port", text: "It is casting off." },
  choices: [
    { id: "charter", label: "Charter it", price: (v) => v.income * CHARTER_SECONDS, note: () => `a convoy comes down the river in ${minutes(CHARTER_CONVOY_MS)}` },
    { id: "wave", label: "Wave it past" },
  ],
  default: "wave",
  ai: () => "charter",
  goesAhead: () => false,
  outcome: (e) => e.chosen === "charter"
    ? { text: "Chartered: a convoy is on its way.", next: { kind: "convoy", inMs: CHARTER_CONVOY_MS }, again: again("tall-ship") }
    : { text: "It sailed on.", next: again("tall-ship") },
};

/** MOONSHOT: a grant to write by morning — every vibe coder on it, and a lump of innovation for it. */
export const GRANT_MS = 180_000;
export const GRANT_SECONDS = 900;
export const GRANT_SLOP = 0.25;
export const GRANT_DEADLINE: EventDef = {
  kind: "grant-deadline",
  where: (v) => (sponsorIs("research") && v.studio ? { x: v.studio.x, y: v.studio.y } : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 45_000,
  activeMs: GRANT_MS,
  warning: { title: "Grant deadline", text: () => "Moonshot Labs found a grant. It closes in the morning." },
  active: { title: "All-nighter", text: "Every vibe coder is writing the grant." },
  choices: [
    {
      id: "write", label: "Pull an all-nighter", crew: { who: "vibe_coder", share: 1, during: "active" },
      note: () => `then ${minutes(GRANT_SECONDS * 1000)} of innovation at once · the studio's slop tank fills by a quarter`,
    },
    { id: "pass", label: "Let it pass" },
  ],
  default: "pass",
  ai: () => "write",
  goesAhead: (e) => e.chosen === "write",
  outcome: (e, v) => {
    if (e.chosen !== "write") return { text: "The grant went to someone else.", next: again("grant-deadline") };
    v.studio?.spike(GRANT_SLOP);
    return {
      text: `Funded: ${minutes(GRANT_SECONDS * 1000)} of innovation at once.`,
      then: () => useInnovationStore.getState().increaseInnovation(useGeneratorStore.getState().getInnovationPerSecond() * GRANT_SECONDS),
      next: again("grant-deadline"),
    };
  },
};

/** MAIN STREET: a street fair — interns off to run it, every home happier for a day. */
export const FAIR_MS = 180_000;
export const FAIR_MOOD = 15;
export const FAIR_SECONDS = 1200;
export const STREET_FAIR: EventDef = {
  kind: "street-fair",
  where: (v) => (sponsorIs("town") ? v.junction : null),
  weight: () => SPONSOR_DRAW,
  warnMs: 45_000,
  activeMs: FAIR_MS,
  warning: { title: "Street fair", text: () => "Main Street Partners want a fair on your busiest street." },
  active: { title: "Street fair", text: "Half the interns are running stalls." },
  choices: [
    {
      id: "fair", label: "Close the street", crew: { who: "intern", share: 0.5, during: "active" },
      note: () => `then homes +${FAIR_MOOD} mood for ${minutes(FAIR_SECONDS * 1000)}`,
    },
    { id: "skip", label: "Not this year" },
  ],
  default: "skip",
  ai: () => "fair",
  goesAhead: (e) => e.chosen === "fair",
  outcome: (e, v) => e.chosen === "fair"
    ? { text: `The fair was a hit: homes +${FAIR_MOOD} mood for ${minutes(FAIR_SECONDS * 1000)}.`, then: () => hold("street-fair", { houseMood: FAIR_MOOD }, FAIR_SECONDS, v.now), next: again("street-fair") }
    : { text: "No fair this year.", next: again("street-fair") },
};

export const SPONSOR_EVENTS = {
  "demo-day": DEMO_DAY, agm: AGM, "job-fair": JOB_FAIR, "model-drop": MODEL_DROP,
  "wellness-day": WELLNESS_DAY, "tall-ship": TALL_SHIP, "grant-deadline": GRANT_DEADLINE, "street-fair": STREET_FAIR,
} as const;
