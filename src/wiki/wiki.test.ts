import { describe, expect, test } from "bun:test";

import { SECTIONS, linkWords } from "./model";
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

  test("no markup is left to show as written, and no word doubled: every line reads clean once its links and bold are drawn", () => {
    // As the overlay's Inline draws a line: a link its words, bold its text drawn the same way again.
    const RE = /\[\[([^\]|]+)(?:\|([^\]]*))?\]\]|\*\*([^*]+)\*\*/g;
    const drawn = (t: string): string => t.replace(RE, (_, id?: string, w?: string, b?: string, at?: number) =>
      (id ? (w ?? linkWords(pageById(id)?.title ?? id, t.slice(0, at))) : drawn(b!)));
    // (…and no word said twice over, as a link's title after the same word can: "the The skill tree", "board Board mandates".)
    const MARK = /\[\[|\]\]|\*\*|\b(\w{3,}) \1\b|\b(the|a|an) (the|a|an)\b/i;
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

  test("search finds a kind by its name", () => {
    expect(search("vibe")[0]?.id).toBe("kind-vibe_coder");
  });
});
