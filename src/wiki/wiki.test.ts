import { describe, expect, test } from "bun:test";

import { SECTIONS } from "./model";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { bakedFiles } from "./images";
import { linksOf, pageById, pageForHint, pages, search } from "./registry";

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

  test("a handle in the game finds its page", () => {
    expect(pageForHint("hire-intern")).toBe("kind-intern");
    expect(pageForHint("upgrade-intern_upgrade_1")).toBe("upgrade-intern_upgrade_1");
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
    const bad = bakedFiles().filter((b) => !pageById(b.page) || !existsSync(join(import.meta.dir, "../../public/wiki", b.file)));
    expect(bad).toEqual([]);
  });

  test("search finds a kind by its name", () => {
    expect(search("vibe")[0]?.id).toBe("kind-vibe_coder");
  });
});
