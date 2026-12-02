/**
 * THE PEOPLE: each kind of employee — what they cost, earn and make, what
 * houses them, what opens them, what their morale does — and the upgrades,
 * each its own page. Read from GENERATOR_TYPES and UPGRADES, and the costs
 * now from the game's own cost function. @see generators.store, upgrades.store
 */
import { GENERATOR_TYPES, useGeneratorStore, type GeneratorId } from "../../state/generators.store";
import { UPGRADES, useUpgradeStore, type GeneratorEffect, type Upgrade } from "../../state/upgrades.store";
import { getGeneratorCost } from "../../utils/generator-utils";
import { PROJECTS } from "../../game/projects";
import { hasLots, NO_HOUSING } from "../../game/housing";
import {
  INTERN_INNOVATION_SWING,
} from "../../game/satisfaction";
import type { Block, Page } from "../model";
import { and, cap, money, round, safe, secs, times } from "../fmt";

/** A kind's name, as the game writes it, plural or not. */
export const kindName = (id: GeneratorId, many = false) => {
  const n = GENERATOR_TYPES.find((g) => g.id === id)!.name;
  return many ? `${n}s` : n;
};
/** A link to a kind's page. */
export const kindLink = (id: GeneratorId, many = false) => `[[kind-${id}|${kindName(id, many)}]]`;

/** What an upgrade's change does, in words. */
export function effectText(genId: GeneratorId, c: GeneratorEffect): string {
  const who = kindLink(genId, true);
  if (c.type === "multiplier") return `${who} earn **${times(c.value)}**`;
  if (c.type === "costMultiplier") return `${who} cost **${times(c.value)}** to hire`;
  return `${kindLink(genId, true)}' prices grow ${c.delta < 0 ? "slower" : "faster"} (**${c.delta > 0 ? "+" : "−"}${round(Math.abs(c.delta))}**)`;
}

const needsText = (u: Upgrade) => u.unlockConditions.map((c) => `${c.requiredAmount} ${kindLink(c.requiredId, c.requiredAmount !== 1)}`);
const bought = (id: string) => safe(() => useUpgradeStore.getState().unlockedUpgradeIds?.includes(id) ?? false, false);
/** Projects an upgrade opens the way to. */
const opensProjects = (u: Upgrade) => PROJECTS.filter((p) => p.gate.upgrade === u.id);

function kindPage(id: GeneratorId, kind: string, intro: string, extra: () => Block[]): Page {
  const g = GENERATOR_TYPES.find((x) => x.id === id)!;
  const opener = PROJECTS.find((p) => p.unlocks === id);
  return {
    id: `kind-${id}`, title: cap(kindName(id, true)), section: "people", kind,
    summary: intro,
    aliases: [g.name, id.replace("_", " "), "employee", "hire", "generator"],
    hints: [`hire-${id}`, `buy-${id}`],
    see: ["hiring", "morale", "housing", "upgrades", ...(opener ? [`project-${opener.id}`] : [])],
    body: () => {
      const st = safe(() => useGeneratorStore.getState().generators.find((x) => x.id === id), undefined);
      const ups = UPGRADES.filter((u) => u.effects.some((e) => e.genId === id));
      return [
        { stats: [
          ["Earns", `**${money(g.baseProduction)}**/s each`],
          ["Innovation", `**${round(g.innovationProduction)}**/s each`],
          ["First hire", `**${money(g.cost)}**`],
          ["Price growth", `**${times(g.costExponent)}** a hire`],
          ["Unlocked by", g.unlockConditions?.length ? and(g.unlockConditions.map((c) => `${c.requiredAmount} ${kindLink(c.requiredId, true)}`)) + (opener ? ` and the [[project-${opener.id}|${opener.name}]]` : "") : opener ? `the [[project-${opener.id}|${opener.name}]]` : "from the start"],
          ["Housing", hasLots(id) ? `their own [[housing|lots]] in [[tool-placeStructure|Build]]; ${NO_HOUSING[id] ? `the first **${NO_HOUSING[id]}** need no bed` : "each needs a bed"}` : "the [[project-campus|Campus]]"],
        ] },
        ...(st ? [{ h: "In your company now" } as Block, { stats: [
          ["Employed", `**${st.amount}**`],
          ["Next hire", `**${money(safe(() => getGeneratorCost(id, 1), 0 as never))}**`],
          ["Ten more", `**${money(safe(() => getGeneratorCost(id, 10), 0 as never))}**`],
          ["Upgrades", `**${times(st.multiplier)}**`],
        ] as const } as Block] : []),
        { h: "Hiring cost" },
        { p: `Hire number n costs ${money(g.cost)} × ${round(g.costExponent)}ⁿ. [[upgrades|Upgrades]], your [[founders|founder]], the [[culture|culture deck]], [[leaders]] and [[skill-tree|the Model's]] imprints can change that. See [[hiring]].` },
        ...extra(),
        { h: "Upgrades" },
        { table: { head: ["Upgrade", "At", "Cost", "Does"], rows: ups.map((u) => [
          `[[upgrade-${u.id}|${u.name}]]${bought(u.id) ? " ✓" : ""}`, and(needsText(u)), money(u.cost),
          and(u.effects.flatMap((e) => e.changes.map((c) => effectText(e.genId, c)))),
        ]) } },
      ];
    },
  };
}

export const PEOPLE_PAGES: Page[] = [
  kindPage("intern", "intern", "Your first employees: cheap, cheerful, and paid in exposure.", () => [
    { h: "Their morale" },
    { p: `Interns' [[morale]] moves innovation too: up to **${round(INTERN_INNOVATION_SWING * 100)}%** more when happy, that much less when miserable.` },
  ]),
  kindPage("vibe_coder", "vibe", "They don't read the code, they feel it. Five interns' output, ten interns' confidence.", () => [
    { h: "Their slop" },
    { p: "Vibe coders ship fast and leave [[slop]] behind. Drain it with [[sewers]], or pipe it to a [[project-refinery|Slop Refinery]], [[project-dataplant|Training Data Plant]] or [[project-contentfarm|Content Farm]] and put it to use. Unhappy vibe coders make more." },
  ]),
  kindPage("10x_dev", "10x", "Ten times the output, a hundred times the ego. They live on the Campus.", () => [
    { h: "Their price" },
    { p: "Their price grows fastest of all. Once [[managers]] are open, happy 10x devs slow that growth and unhappy ones speed it up. See [[morale]]." },
  ]),
  {
    id: "hiring", title: "Hiring", section: "people",
    summary: "Hire one, ten, or as many as you can afford and house.",
    aliases: ["buy", "max", "purchase", "buy mode"], hints: ["buy-mode", "employees", "tab-employees"],
    see: ["kind-intern", "housing", "morale", "upgrades"],
    body: () => [
      { p: "Hire **1**, **10** or **Max** from the Employees tab. Each hire costs more than the last." },
      { table: { head: ["Kind", "First", "Growth", "Earns /s", "Innovation /s"], rows: GENERATOR_TYPES.map((g) => [kindLink(g.id as GeneratorId, true), money(g.cost), times(g.costExponent), money(g.baseProduction), round(g.innovationProduction)]) } },
      { h: "Beds" },
      { p: "Nobody is hired without a bed. Zone [[housing|lots]] for interns and vibe coders; 10x devs live on the [[project-campus|Campus]]." },
      { h: "Where they work" },
      { p: `Too few [[desks]] or a long [[commute]] costs output. Pay comes every ${secs(GENERATOR_TYPES[0].interval / 1000)}, multiplied by [[upgrades]], [[morale]], [[town-needs|needs met at home]], [[leaders]], [[wonders]] and more. Hover the Money counter to see them all.` },
    ],
  },
  {
    id: "upgrades", title: "Upgrades", section: "people",
    summary: "One-off buys that boost a kind's output or cut its price.",
    aliases: ["upgrade", "multiplier"], hints: ["upgrades"],
    see: ["kind-intern", "kind-vibe_coder", "kind-10x_dev", "landmarks"],
    body: () => [
      { p: `There are **${UPGRADES.length}** upgrades. Each appears once you employ enough of a kind, and lasts until you [[selling|sell]]. Those with a small building in the corner open a [[landmarks|landmark]].` },
      { table: { head: ["Upgrade", "Appears at", "Cost", "Does"], rows: UPGRADES.map((u) => [
        `[[upgrade-${u.id}|${u.name}]]${bought(u.id) ? " ✓" : ""}`, and(needsText(u)), money(u.cost),
        and(u.effects.flatMap((e) => e.changes.map((c) => effectText(e.genId, c)))) + (opensProjects(u).length ? `; opens ${and(opensProjects(u).map((p) => `[[project-${p.id}|${p.name}]]`))}` : ""),
      ]) } },
    ],
  },
  ...UPGRADES.map((u): Page => ({
    id: `upgrade-${u.id}`, title: u.name, section: "people",
    summary: u.description,
    aliases: [u.abbreviation ?? "", "upgrade"],
    hints: [`upgrade-${u.id}`],
    see: ["upgrades", ...new Set(u.effects.map((e) => `kind-${e.genId}`))],
    kind: u.effects[0]?.genId === "vibe_coder" ? "vibe" : u.effects[0]?.genId === "10x_dev" ? "10x" : undefined,
    body: () => [
      { stats: [
        ["Cost", `**${money(u.cost)}**`],
        ["Appears at", and(needsText(u))],
        ["Bought", bought(u.id) ? "**Yes**" : "Not yet"],
        ...(u.abbreviation ? [["Code", u.abbreviation] as const] : []),
      ] },
      { h: "Does" },
      { list: u.effects.flatMap((e) => e.changes.map((c) => effectText(e.genId, c))) },
      ...(opensProjects(u).length ? [{ note: `Opens ${and(opensProjects(u).map((p) => `[[project-${p.id}|${p.name}]]`))}.`, tone: "tip" } as Block] : []),
    ],
  })),
];
