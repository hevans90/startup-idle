/**
 * THE PEOPLE: each kind of employee — what they cost, earn and make, what
 * houses them, what opens them, what their morale does — and the upgrades,
 * on one page. Read from GENERATOR_TYPES and UPGRADES, and the costs
 * now from the game's own cost function. @see generators.store, upgrades.store
 */
import { GENERATOR_TYPES, useGeneratorStore, type GeneratorId } from "../../state/generators.store";
import { UPGRADES, useUpgradeStore, type GeneratorEffect, type Upgrade } from "../../state/upgrades.store";
import { getGeneratorCost } from "../../utils/generator-utils";
import { costExponent, priceRise } from "../../game/wording";
import { PROJECTS } from "../../game/projects";
import { hasLots, STARTER_REMOTE_BEDS } from "../../game/housing";
import {
  INTERN_INNOVATION_SWING,
} from "../../game/satisfaction";
import { merged, type Block, type Page } from "../model";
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
  return `${who}: **${costExponent(c.delta).toLowerCase()}**`;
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
          ["Price rise a hire", `**${priceRise(g.costExponent)}**`],
          ["Unlocked by", g.unlockConditions?.length ? and(g.unlockConditions.map((c) => `${c.requiredAmount} ${kindLink(c.requiredId, true)}`)) + (opener ? ` and the [[project-${opener.id}|${opener.name}]]` : "") : opener ? `the [[project-${opener.id}|${opener.name}]]` : "from the start"],
          ["Housing", hasLots(id) ? `their own [[housing|lots]] in [[tool-placeStructure|Build]]; each needs a bed${STARTER_REMOTE_BEDS[id] ? `, and a new company starts with **${STARTER_REMOTE_BEDS[id]}** off the map` : ""}` : "the [[project-campus|Campus]]"],
        ] },
        ...(st ? [{ h: "In your company now" } as Block, { stats: [
          ["Employed", `**${st.amount}**`],
          ["Next hire", `**${money(safe(() => getGeneratorCost(id, 1), 0 as never))}**`],
          ["Upgrades", `**${times(st.multiplier)}**`],
        ] as const } as Block] : []),
        { p: `Hire *n* costs ${money(g.cost)} × ${round(g.costExponent)}ⁿ⁻¹, changed by [[upgrades]], your [[founders|founder]], [[culture]] cards, [[leaders]] and [[skill-tree|the Model's]] imprints. See [[hiring]].` },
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

/** One stub an upgrade, folded into the upgrades page so its id and in-game handle still open there. */
const UPGRADE_PAGES: Page[] = UPGRADES.map((u) => ({
  id: `upgrade-${u.id}`, title: u.name, section: "people",
  summary: u.description, aliases: u.abbreviation ? [u.abbreviation] : [], hints: [`upgrade-${u.id}`], body: () => [],
}));

export const PEOPLE_PAGES: Page[] = [
  kindPage("intern", "intern", "Your first employees: cheap, cheerful, and paid in exposure.", () => [
    { h: "Their morale" },
    { p: `Interns' [[morale]] moves company innovation by up to **${round(INTERN_INNOVATION_SWING * 100)}%** either way.` },
  ]),
  kindPage("vibe_coder", "vibe", "They don't read the code, they feel it. Five interns' output, ten interns' confidence.", () => [
    { h: "Their slop" },
    { p: "Vibe coders leave [[slop]] behind, more when unhappy. Drain it with [[sewers]], or pipe it to a [[project-refinery|Slop Refinery]], [[project-dataplant|Training Data Plant]] or [[project-contentfarm|Content Farm]]." },
  ]),
  kindPage("10x_dev", "10x", "Ten times the output, a hundred times the ego. They live on the Campus.", () => [
    { h: "Their price" },
    { p: "Their price grows fastest. Once [[managers]] are open, their [[morale]] bends it: happy slows it, unhappy speeds it." },
  ]),
  {
    id: "hiring", title: "Hiring", section: "people",
    summary: "Hire one, or as many as you can afford and house.",
    aliases: ["buy", "max", "purchase", "buy mode"], hints: ["buy-mode", "employees", "tab-employees"],
    see: ["kind-intern", "housing", "morale", "upgrades"],
    body: () => [
      { p: "Hire **×1** or **Max** from the Employees tab. Each hire costs more than the last. Hover or tap a kind's row for what each earns in money and innovation, part by part, and what the next hire's price is made of." },
      { table: { head: ["Kind", "First", "Price rise", "Earns /s", "Innovation /s"], rows: GENERATOR_TYPES.map((g) => [kindLink(g.id as GeneratorId, true), money(g.cost), priceRise(g.costExponent), money(g.baseProduction), round(g.innovationProduction)]) } },
      { list: [
        "**Beds**: nobody is hired without one. Zone [[housing|lots]] for interns and vibe coders; 10x devs live on the [[project-campus|Campus]].",
        `**Work**: too few [[desks]] or a long [[commute]] costs output. Pay comes every ${secs(GENERATOR_TYPES[0].interval / 1000)}, times every [[multipliers|multiplier]].`,
        "**Prices**: changed by [[upgrades]], [[culture]] cards, the [[skill-tree]], HR fused into the founder, the term sheet's option pool, the [[vape-shop]] and the kind's [[leaders|leader]]. The price rise a hire is bent by upgrades, cards, [[founders]] and 10x devs' [[morale]], and counts once for every one already hired: a small change moves the next price a long way. Upgrades and cards show it before you take them.",
      ] },
    ],
  },
  merged({
    id: "upgrades", title: "Upgrades", section: "people",
    summary: "One-off buys that boost a kind's output or cut its price.",
    aliases: ["upgrade", "multiplier"], hints: ["upgrades"],
    see: ["kind-intern", "kind-vibe_coder", "kind-10x_dev", "landmarks"],
    body: () => [
      { p: `**${UPGRADES.length}** upgrades, each shown once you employ enough of a kind and kept until you [[selling|sell]]. A small building in the corner means it opens a [[landmarks|landmark]].` },
      { table: { head: ["Upgrade", "Appears at", "Cost", "Does"], rows: UPGRADES.map((u) => [
        `[[upgrade-${u.id}|${u.name}]]${bought(u.id) ? " ✓" : ""}`, and(needsText(u)), money(u.cost),
        and(u.effects.flatMap((e) => e.changes.map((c) => effectText(e.genId, c)))) + (opensProjects(u).length ? `; opens ${and(opensProjects(u).map((p) => `[[project-${p.id}|${p.name}]]`))}` : ""),
      ]) } },
    ],
  }, UPGRADE_PAGES),
];
