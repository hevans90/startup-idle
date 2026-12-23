import { describe, expect, test } from "bun:test";

import { MARKUP, SECTIONS, linkWords } from "./model";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { hasLots, STARTER_REMOTE_BEDS } from "../game/housing";
import { PROJECTS } from "../game/projects";
import { GENERATOR_TYPES, type GeneratorId } from "../state/generators.store";
import { QUAKE_WEIGHT } from "../world/events/defs/earthquake";
import { LATERAL_SAYS, SAYS, SEWER_SAYS } from "../world/water/main-says";
import { SPONSORS, itSponsor } from "../game/sponsors";
import { bakedFiles } from "./images";
import { childrenOf, linksOf, pageById, pageForHint, pages, pagesIn, parentOf, search } from "./registry";

describe("the wiki", () => {
  test("every page has a unique id, a title, a summary, and a known section", () => {
    const ids = new Set<string>();
    for (const p of pages()) {
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.title.length).toBeGreaterThan(0);
      expect(p.summary.length).toBeGreaterThan(0);
      expect(SECTIONS.some(([s]) => s === p.section)).toBe(true);
    }
  });

  test("every page's body is made from the game without throwing, and says something", () => {
    for (const p of pages()) {
      const body = p.body();
      expect(body.length, p.id).toBeGreaterThan(0);
    }
  });

  test("no link anywhere is broken", () => {
    const broken: string[] = [];
    for (const p of pages()) for (const to of linksOf(p)) if (!pageById(to)) broken.push(`${p.id} → ${to}`);
    expect(broken).toEqual([]);
  });

  test("no markup is left to show as written, and no word doubled: every line reads clean once its links, bold and italic are drawn", () => {
    // As the overlay's Inline draws a line: a link its words, bold and italic their text drawn the same way again.
    const drawn = (t: string): string => t.replace(MARKUP, (_, id?: string, w?: string, b?: string, i?: string, at?: number) =>
      (id ? (w ?? linkWords(pageById(id)?.title ?? id, t.slice(0, at))) : drawn((b ?? i)!)));
    expect(drawn("Card *n* needs **2** and *the [[upgrades]]*.")).toBe("Card n needs 2 and the Upgrades.");
    // (…and no word said twice over, as a link's title after the same word can: "the The skill tree", "board Board mandates".)
    const MARK = /\[\[|\]\]|\*|\b(\w{3,}) \1\b|\b(the|a|an) (the|a|an)\b/i;
    const left: string[] = [];
    for (const p of pages()) {
      // Never drawn as markup: the title, the summary (hovers, search), headings, figures' labels, tables' heads.
      for (const s of [p.title, p.summary]) if (MARK.test(s)) left.push(`${p.id}: ${s}`);
      for (const b of p.body()) {
        const lines = "p" in b ? [b.p] : "note" in b ? [b.note] : "list" in b ? b.list
          : "stats" in b ? b.stats.map(([, v]) => v) : "table" in b ? b.table.rows.flat() : [];
        const plain = "h" in b ? [b.h] : "stats" in b ? b.stats.map(([l]) => l) : "table" in b ? b.table.head : [];
        for (const l of lines) if (MARK.test(drawn(l))) left.push(`${p.id}: ${l}`);
        for (const l of plain) if (MARK.test(l)) left.push(`${p.id}: ${l}`);
      }
    }
    expect(left).toEqual([]);
  });

  test("Time away says building is caught up, as Building sites does: never that the map builds nothing", () => {
    const lines = pageById("offline")!.body().flatMap((b) => ("list" in b ? b.list : "p" in b ? [b.p] : []));
    expect(lines.some((l) => /stands still/i.test(l))).toBe(false);
    expect(lines.some((l) => l.includes("[[building-sites|") && /carries on/.test(l))).toBe(true);
  });

  test("a page is filed under its kind's page in its own section only: Building sites is listed in Landmarks, not among the buildings", () => {
    expect(parentOf(pageById("building-sites")!)).toBeUndefined();
    expect(pagesIn("landmarks").map((p) => p.id)).toContain("building-sites");
    expect(childrenOf("buildings").map((p) => p.id)).not.toContain("building-sites");
    expect(childrenOf("buildings").length).toBeGreaterThan(10);
    for (const p of pages()) { const up = parentOf(p); if (up) expect(pageById(up)!.section, p.id).toBe(p.section); }
  });

  /** Every line of a page's body, tables' cells and figures' values among them. */
  const linesOf = (id: string): string[] => pageById(id)!.body().flatMap((b) => ("p" in b ? [b.p] : "note" in b ? [b.note] : "list" in b ? [...b.list]
    : "stats" in b ? b.stats.map(([l, v]) => `${l}: ${v}`) : "table" in b ? b.table.rows.map((r) => r.join(" | ")) : []));

  test("the map page puts the season top right, over comms, as the map does", () => {
    const lines = linesOf("map");
    expect(lines.find((l) => l.startsWith("**Top right**"))).toContain("[[seasons|");
    expect(lines.find((l) => l.startsWith("**Top left**"))).not.toContain("[[seasons|");
  });

  test("the Settings page has every setting of the popover: the music, the menu's horror and the main menu too", () => {
    const rows = linesOf("settings").map((l) => l.split(" | ")[0]);
    for (const name of ["Theme", "Motion", "Day and night", "Seasons", "Map events", "Show FPS", "Sound", "Music", "Tick on hover", "Tutorial", "Menu horror", "Main menu", "Reset game"]) expect(rows, name).toContain(name);
  });

  test("an event's weight names every sponsor who changes it", () => {
    for (const s of [...SPONSORS, itSponsor(0)]) for (const kind of Object.keys(s.weights ?? {})) {
      const weight = linesOf(`event-${kind}`).find((l) => l.startsWith("Weight: "))!;
      expect(weight, `${kind}, ${s.name}`).toMatch(new RegExp(`\\b${s.name.replace(/^the /i, "")}\\b`));
      expect(weight, `${kind}, ${s.name}`).toContain(`×${s.weights![kind as keyof typeof s.weights]}`);
    }
  });

  test("the table of every event names them too, and gives the earthquake its weight whole", () => {
    const row = (kind: string) => linesOf("events").find((l) => l.startsWith(`[[event-${kind}|`))!.split(" | ")[3];
    for (const s of [...SPONSORS, itSponsor(0)]) for (const kind of Object.keys(s.weights ?? {})) {
      expect(row(kind), `${kind}, ${s.name}`).toContain(`×${s.weights![kind as keyof typeof s.weights]} with ${s.name}`);
    }
    // (Once each: a sponsor said by hand as well would be there twice.)
    for (const kind of ["convoy", "river-flood", "hackathon"]) expect(row(kind).match(/ with /g)!.length, kind).toBe(kind === "convoy" ? 2 : 1);
    expect(row("earthquake")).toBe(String(QUAKE_WEIGHT));
  });

  test("the Buildings page gives Build no key of its own: the dock's are the digits", () => {
    expect(linesOf("buildings")[0]).toContain("[[tool-placeStructure|Build]]");
    expect(linesOf("buildings")[0]).not.toMatch(/\(\*\*[A-Za-z]\*\*\)/);
  });

  test("the AI tab comes with the HQ, as the sidebar shows it and the AI page says", () => {
    const hq = PROJECTS.find((p) => p.grants === "managers")!;
    const ai = linesOf("sidebar").find((l) => l.startsWith("AI | "))!;
    expect(ai).toContain(`[[project-${hq.id}|`);
    expect(ai).not.toContain("Data Centre");
  });

  test("a water main is given no state of slop; a sewer and a connection have their own three each, and that one", () => {
    const body = pageById("pipes")!.body();
    const under = (h: string) => { const b = body[body.findIndex((x) => "h" in x && x.h === h) + 1]; return "table" in b ? b.table.rows.map((r) => r[0]) : []; };
    expect(under("Water main states")).toHaveLength(Object.keys(SAYS).length - 1);
    expect(under("Water main states")).not.toContain("**Backed up**");
    expect(under("Sewer states")).toEqual([...Object.values(SEWER_SAYS).map((s) => `**${s!.title}**`), "**Backed up**"]);
    expect(under("Sewer connection states")).toEqual([...Object.values(LATERAL_SAYS).map((s) => `**${s!.title}**`), "**Backed up**"]);
  });

  test("a kind's page prices its first hire at the first hire's price, and says what beds a new company has off the map", () => {
    for (const g of GENERATOR_TYPES) {
      const lines = linesOf(`kind-${g.id}`);
      expect(lines.find((l) => l.startsWith("Hire *n* costs"))!, g.id).toContain(`× ${g.costExponent}ⁿ⁻¹,`);
      const housing = lines.find((l) => l.startsWith("Housing: "))!, beds = STARTER_REMOTE_BEDS[g.id as GeneratorId];
      if (beds) expect(housing, g.id).toContain(`starts with **${beds}** off the map`);
      else expect(housing, g.id).not.toContain("off the map");
    }
    expect(STARTER_REMOTE_BEDS.intern).toBeGreaterThan(0);
  });

  test("what needs a road is said the same on the map page and the Road tool's: all but a flood wall", () => {
    for (const id of ["map", "tool-paintRoad"]) {
      const said = [pageById(id)!.summary, ...linesOf(id)].filter((l) => /needs (a road|one) beside it|needs no road/.test(l));
      expect(said.length, id).toBeGreaterThan(0);
      for (const l of said) expect(l, id).toMatch(/flood wall/);
    }
  });

  test("the Build tool's page offers no housing lot for 10x devs", () => {
    expect(hasLots("10x_dev")).toBe(false);
    expect(linesOf("tool-placeStructure").find((l) => l.startsWith("**For each kind you can hire**"))).toMatch(/for 10x devs[^.]*no lot/);
  });

  test("no link is run on to the punctuation before it", () => {
    const run: string[] = [];
    for (const p of pages()) for (const l of linesOf(p.id)) if (/[;,.!?]\[\[/.test(l)) run.push(`${p.id}: ${l}`);
    expect(run).toEqual([]);
  });

  test("a handle in the game finds its page", () => {
    expect(pageForHint("hire-intern")).toBe("kind-intern");
    expect(pageById(pageForHint("upgrade-intern_upgrade_1")!)?.id).toBe("upgrades");
  });

  test("no handle in the game is claimed by two pages", () => {
    const owner = new Map<string, string>();
    const twice: string[] = [];
    for (const p of pages()) for (const h of p.hints ?? []) {
      if (owner.has(h) && owner.get(h) !== p.id) twice.push(`${h}: ${owner.get(h)} and ${p.id}`);
      owner.set(h, p.id);
    }
    expect(twice).toEqual([]);
  });

  test("every baked picture is for a real page, and was baked", () => {
    const bad = bakedFiles().filter((b) => !pageById(b.page) || !existsSync(join(import.meta.dir, "../../public/wiki-art", b.file)));
    expect(bad).toEqual([]);
  });

  test("no page says a farm's fields are cut in summer only: each crop is cut in its own season", () => {
    const summer: string[] = [];
    for (const p of pages()) for (const l of [p.summary ?? "", ...linesOf(p.id)]) if (/each summer|summer harvest/i.test(l)) summer.push(`${p.id}: ${l}`);
    expect(summer).toEqual([]);
  });

  test("search finds a kind by its name", () => {
    expect(search("vibe")[0]?.id).toBe("kind-vibe_coder");
  });
});
