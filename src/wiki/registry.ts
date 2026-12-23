/**
 * EVERY PAGE, found: by its id, by a handle in the game (`data-hint`, a dock
 * tool), or by words. @see Page
 */
import type { Page, SectionId } from "./model";
import { ALL_PAGES } from "./pages";

const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));
// (A page merged into another still opens: on the one it is part of now.)
for (const p of ALL_PAGES) for (const id of p.also ?? []) if (!byId.has(id)) byId.set(id, p);
const byHint = new Map<string, string>();
for (const p of ALL_PAGES) for (const h of p.hints ?? []) byHint.set(h, p.id);

/** A particular's page filed under its kind's: each upgrade under Upgrades, each event under Events. */
const PARENTS: Record<string, string> = {
  upgrade: "upgrades", card: "culture", mandate: "mandates", service: "services", building: "buildings", project: "landmarks",
  event: "events", ship: "boats", fitting: "fittings", stage: "ai-stages", dataset: "training", nature: "natures",
  founder: "founders", module: "modules", view: "views", tool: "tools",
};
/** The page a page is filed under, if any. */
export function parentOf(p: Page): string | undefined {
  const head = p.id.split("-")[0];
  const parent = PARENTS[head];
  // (In its own section only: "Building sites" is a page of Landmarks, not one of the buildings.)
  return parent && parent !== p.id && byId.get(parent)?.section === p.section ? parent : undefined;
}
/** The pages filed under one. */
export const childrenOf = (id: string): Page[] => ALL_PAGES.filter((p) => parentOf(p) === id);

export const pages = (): readonly Page[] => ALL_PAGES;
export const pageById = (id: string): Page | undefined => byId.get(id);
/** A section's own pages, not those filed under another. */
export const pagesIn = (section: SectionId): Page[] => ALL_PAGES.filter((p) => p.section === section && !parentOf(p));

/**
 * The page for a handle in the game: its own, or, for a handle with a
 * particular on the end (`hire-intern`, `landmark-studio`, `upgrade-x`), the
 * page for that particular, else for its kind.
 */
export function pageForHint(hint: string): string | undefined {
  if (byHint.has(hint)) return byHint.get(hint);
  // A particular: `hire-intern` → the intern's page; `landmark-studio` → the studio's.
  const m = /^(hire|buy|counter|landmark|site|upgrade|tab|tool|event|found|project)-(.+)$/.exec(hint);
  if (m) {
    const [, kind, id] = m;
    const tries: Record<string, string[]> = {
      hire: [`kind-${id}`], buy: [`kind-${id}`], counter: [id, `res-${id}`], landmark: [`project-${id}`], site: [`project-${id}`],
      project: [`project-${id}`], upgrade: [`upgrade-${id}`, "upgrades"], tab: [`tab-${id}`, id], tool: [`tool-${id}`], event: [`event-${id}`, "events"],
      found: [`found-${id}`, "founding"],
    };
    for (const t of tries[kind] ?? []) if (byId.has(t)) return t;
    if (byHint.has(kind)) return byHint.get(kind);
  }
  return undefined;
}

/** The page for a handle: a page's own id, or the page it maps to. */
export const pageForHandle = (hint: string): string | undefined => (byId.has(hint) ? hint : pageForHint(hint));

/** The page for an element in the game: the nearest handle round it that has one. */
export function pageForElement(el: Element | null): string | undefined {
  for (let at = el; at; at = at.parentElement) {
    const hint = at.getAttribute("data-wiki") ?? at.getAttribute("data-hint");
    const tool = at.getAttribute("data-tool");
    const page = (hint && (byId.has(hint) ? hint : pageForHint(hint))) || (tool && pageForHint(`tool-${tool}`));
    if (page) return page;
  }
  return undefined;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();

/** Pages for words: the title first, then aliases, then the summary; every word must be found somewhere. */
export function search(q: string, most = 30): Page[] {
  const words = norm(q).split(" ").filter(Boolean);
  if (!words.length) return [];
  const scored: [Page, number][] = [];
  for (const p of ALL_PAGES) {
    const title = norm(p.title), alias = norm((p.aliases ?? []).join(" ")), summary = norm(p.summary);
    let score = 0;
    for (const w of words) {
      if (title.startsWith(w)) score += 6;
      else if (title.includes(w)) score += 4;
      else if (alias.includes(w)) score += 3;
      else if (summary.includes(w)) score += 1;
      else { score = -1; break; }
    }
    // An exact title first; a main page before one filed under it.
    if (score > 0) scored.push([p, score + (norm(q) === title ? 10 : 0) + (parentOf(p) ? 0 : 2)]);
  }
  return scored.sort((a, b) => b[1] - a[1] || a[0].title.length - b[0].title.length || a[0].title.localeCompare(b[0].title)).slice(0, most).map(([p]) => p);
}

/** Every `[[link]]` a page's body makes, for the test that none is broken. */
export function linksOf(p: Page): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") for (const m of v.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) out.push(m[1]);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(p.body());
  walk(p.summary);
  return [...out, ...(p.see ?? [])];
}
