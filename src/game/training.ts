/**
 * TRAINING: the company's AI trained on one DATASET, its curriculum, by the
 * agents put to it — who do not work while they train; that is the price.
 * Each level done, the model has learned a SKILL — how it acts on the map, up
 * to three levels a dataset, kept through a sale — the singularity jumps, and
 * the behaviour log leans the trait it will have at the Ascension. A level is
 * so many agent-seconds: `TRAINING_SECONDS` is what the multipliers on its
 * pace are measured against. @see useTrainingStore, game/compute, skillOf, game/traits
 */

export type DatasetId = "town" | "money" | "people" | "river" | "itself";

export type Dataset = {
  id: DatasetId;
  name: string;
  /** What each level of its skill teaches the AI, as the panel says it. */
  skills: readonly [string, string, string];
  /** What the AI says about it: memo voice. */
  memo: string;
  /** Points the singularity jumps when it finishes. */
  jump: number;
};

/** The length every multiplier on training's pace is measured against, seconds; the most levels a dataset teaches. */
export const TRAINING_SECONDS = 120;
export const MAX_SKILL = 3;
/** What each GPU farm adds to a training run's speed, and the most that count. @see farmSpeed */
export const FARM_TRAINING = 0.2;
export const MAX_FARMS = 2;

/** What the skills do, where they do it. @see planner, wallet, ai-runner, game/agents */
export const WALLET_FASTER = 1.25;
export const WALLET_DEEPER = 2;
export const DRONES_FASTER = 1.5;
export const ITSELF_BOOST = 1.25;

export const DATASETS: readonly Dataset[] = [
  { id: "town", name: "The town", memo: "Learning what people want from a street.", jump: 2, skills: [
    "Opens services where houses have none of that kind in reach",
    "Builds its houses a tier up",
    "Builds its houses two tiers up",
  ] },
  { id: "money", name: "The money", memo: "Reading every invoice the company has ever sent.", jump: 2, skills: [
    `Allowance speed +${Math.round((WALLET_FASTER - 1) * 100)}%`,
    "Prefers the jobs that cost least",
    `Wallet size ×${WALLET_DEEPER}`,
  ] },
  { id: "people", name: "The people", memo: "Studying the employees. Purely for their benefit.", jump: 2, skills: [
    "Never takes a house anyone lives in",
    "Repurposes only what nobody relies on",
    "Opens a missing service before zoning more houses",
  ] },
  { id: "river", name: "The river", memo: "Modelling the water. It has opinions about the water.", jump: 2, skills: [
    "Pipes by gravity before it builds a pump",
    "Tops its reservoirs up when they run low",
    "Its buildings drink half the water",
  ] },
  { id: "itself", name: "Itself", memo: "Reading its own weights. Recursively.", jump: 5, skills: [
    "Every rack runs one more agent",
    `Drone speed +${Math.round((DRONES_FASTER - 1) * 100)}%`,
    `Agents' boost +${Math.round((ITSELF_BOOST - 1) * 100)}%`,
  ] },
];

export const dataset = (id: DatasetId | null | undefined): Dataset | null => DATASETS.find((d) => d.id === id) ?? null;
