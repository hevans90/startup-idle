/**
 * THE WIKI: the whole screen, over the game — its contents down the side, a
 * search, and the page, written from the game's own numbers as it is opened.
 * The game stands still while it is open. Opened from anywhere: the book in
 * the header, F1, Alt-click on anything, a panel's book, a tip's Wiki.
 * @see wiki/registry, useWikiStore, useWikiLookup
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";
import { IconArrowLeft, IconBook2, IconSearch, IconX } from "@tabler/icons-react";

import { MARKUP, SECTIONS, linkWords, type Block, type Line, type Page } from "../../wiki/model";
import { childrenOf, pageById, pagesIn, parentOf, search } from "../../wiki/registry";
import { picturesOf, type Pic } from "../../wiki/images";
import { FOUNDERS } from "../../game/founders.catalog";
import { pauseToRead } from "../../state/presence";
import { useWikiStore } from "../../state/wiki.store";
import { FOCUS, Kbd, useFocusKept } from "../console";
import { KindWords } from "../tutorial/kind-words";

/** A line's words: its links, its bold and italic, and the kinds in their colours. */
export function Inline({ text }: { text: Line }) {
  const go = useWikiStore((s) => s.go);
  // (A link to the page open — one merged into it, say — is just its words.)
  const here = useWikiStore((s) => (s.page ? pageById(s.page)?.id : undefined));
  const parts: ReactNode[] = [];
  let last = 0, k = 0;
  for (const m of text.matchAll(MARKUP)) {
    if (m.index! > last) parts.push(<KindWords key={k++} text={text.slice(last, m.index)} />);
    if (m[1]) {
      const to = pageById(m[1]);
      const words = m[2] ?? linkWords(to?.title ?? m[1], text.slice(0, m.index));
      parts.push(to && to.id !== here
        ? <button key={k++} type="button" onClick={() => go(to.id)} title={to.summary}
            className={twMerge("cursor-pointer text-console underline decoration-console/40 underline-offset-2 hover:decoration-console", FOCUS)}><KindWords text={words} /></button>
        : <span key={k++}>{words}</span>);
    } else if (m[3]) parts.push(<b key={k++} className="font-bold text-fg tabular-nums"><Inline text={m[3]} /></b>);
    else parts.push(<i key={k++}><Inline text={m[4]} /></i>);
    last = m.index! + m[0].length;
  }
  if (last < text.length) parts.push(<KindWords key={k++} text={text.slice(last)} />);
  return <>{parts}</>;
}

function BlockView({ b }: { b: Block }) {
  if ("p" in b) return <p className="leading-relaxed"><Inline text={b.p} /></p>;
  if ("h" in b) return <h3 className="mt-3 font-display text-sm uppercase tracking-widest text-console">{b.h}</h3>;
  if ("list" in b) return <ul className="ml-4 flex list-disc flex-col gap-1 marker:text-fg-faint">{b.list.map((l, i) => <li key={i} className="leading-relaxed"><Inline text={l} /></li>)}</ul>;
  if ("note" in b) return (
    <p className={twMerge("border-l-2 bg-surface-2/50 px-3 py-2 leading-relaxed", b.tone === "warn" ? "border-warn" : "border-good")}><Inline text={b.note} /></p>
  );
  if ("stats" in b) return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
      {b.stats.map(([label, v]) => (
        <div key={label} className="border border-line-quiet bg-surface-2/40 px-3 py-2">
          <dt className="text-[0.625rem] uppercase tracking-widest text-fg-muted">{label}</dt>
          <dd className="mt-0.5 text-sm tabular-nums"><Inline text={v} /></dd>
        </div>
      ))}
    </dl>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead><tr>{b.table.head.map((h) => <th key={h} className="border-b border-line px-2 py-1.5 text-left font-display text-[0.625rem] uppercase tracking-widest text-fg-muted">{h}</th>)}</tr></thead>
        <tbody>{b.table.rows.map((r, i) => (
          <tr key={i} className="odd:bg-surface-2/30">{r.map((c, j) => <td key={j} className="border-b border-line-quiet px-2 py-1.5 align-top tabular-nums"><Inline text={c} /></td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** One picture, framed, its caption under it. */
function Picture({ pic, big }: { pic: Pic; big?: boolean }) {
  const f = "founder" in pic ? FOUNDERS.find((x) => x.id === pic.founder) : undefined;
  // (A shot of the map fills its frame; a model, cut out, sits in it.)
  const shot = "baked" in pic && pic.baked.startsWith("s-");
  return (
    <figure className="flex flex-col items-center gap-1">
      <div className={twMerge("flex items-center justify-center overflow-hidden border border-line-quiet bg-surface-2/40", !shot && "p-2", big ? "h-52 w-full" : "h-36 w-full")}>
        {f && <f.icon size={big ? "7.5rem" : "4.5rem"} stroke={1.2} className="text-console" aria-hidden />}
        {"baked" in pic && <img src={`${import.meta.env.BASE_URL}wiki-art/${pic.baked}`} alt={pic.caption ?? ""} loading="lazy" draggable={false}
          className={shot ? "h-full w-full object-cover" : "max-h-full max-w-full object-contain"} />}
      </div>
      {pic.caption && <figcaption className="text-center text-[0.6875rem] text-fg-muted"><KindWords text={pic.caption} /></figcaption>}
    </figure>
  );
}

/** Pages under their headings (a building's category), in the order they first come; those with none together. */
function groupsOf(ps: readonly Page[]): [string | undefined, Page[]][] {
  const out = new Map<string | undefined, Page[]>();
  for (const p of ps) { const l = out.get(p.group); if (l) l.push(p); else out.set(p.group, [p]); }
  return [...out];
}

/** A page: its title, what it is, its body made now, and where it leads. */
function PageView({ p }: { p: Page }) {
  const blocks = useMemo(() => {
    // A first paragraph that only says the summary again, left out.
    try { return p.body().filter((b, i) => !(i === 0 && "p" in b && b.p === p.summary)); } catch (e) { return [{ note: `This page could not be read: ${(e as Error).message}`, tone: "warn" as const }]; }
  }, [p]);
  const section = SECTIONS.find(([id]) => id === p.section)?.[1];
  const kids = useMemo(() => childrenOf(p.id), [p]);
  const pics = useMemo(() => picturesOf(p), [p]);
  const up = parentOf(p);
  return (
    <article className="mx-auto flow-root max-w-3xl text-sm text-fg [&>*+*]:mt-3">
      <div className="text-[0.625rem] uppercase tracking-widest text-fg-muted">{section}{up && <> · <Inline text={`[[${up}]]`} /></>}</div>
      <h2 className="font-display text-2xl tracking-wide"><KindWords text={p.title} /></h2>
      {/* ITS PICTURES: one beside the words, or several in a row. @see picturesOf */}
      {pics.length === 1 && <div className="mb-3 w-full sm:float-right sm:mb-2 sm:ml-5 sm:w-64"><Picture pic={pics[0]} big /></div>}
      <p className="text-fg-muted"><Inline text={p.summary} /></p>
      {pics.length > 1 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">{pics.map((pic, i) => <Picture key={i} pic={pic} />)}</div>
      )}
      <div className="mt-2 [&>*+*]:mt-3">{blocks.map((b, i) => <BlockView key={i} b={b} />)}</div>
      {/* WHAT IS FILED UNDER IT: every one, linked. */}
      {kids.length > 0 && (
        <div className="mt-4 border-t border-line-quiet pt-3">
          <h3 className="mb-2 font-display text-xs uppercase tracking-widest text-fg-muted">Every one ({kids.length})</h3>
          {groupsOf(kids).map(([g, ks]) => (
            <div key={g ?? ""} className="mt-2 first-of-type:mt-0">
              {g && <h4 className="mb-1 text-[0.625rem] uppercase tracking-widest text-fg-faint">{g}</h4>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-4 gap-y-1">{ks.map((k) => <span key={k.id}><Inline text={`[[${k.id}]]`} /></span>)}</div>
            </div>
          ))}
        </div>
      )}
      {!!p.see?.length && (
        <div className="mt-4 border-t border-line-quiet pt-3">
          <h3 className="mb-2 font-display text-xs uppercase tracking-widest text-fg-muted">See also</h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1">{p.see.map((id) => <Inline key={id} text={`[[${id}]]`} />)}</div>
        </div>
      )}
    </article>
  );
}

/** The contents: every section and its pages. */
function Contents({ onPick }: { onPick?: () => void }) {
  const go = useWikiStore((s) => s.go);
  return (
    <div className="mx-auto grid max-w-5xl gap-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {SECTIONS.map(([id, name]) => {
        const ps = pagesIn(id);
        if (!ps.length) return null;
        return (
          <section key={id}>
            <h3 className="mb-1.5 border-b border-line-quiet pb-1 font-display text-xs uppercase tracking-widest text-console">{name}</h3>
            <ul className="flex flex-col">
              {ps.map((p) => (
                <li key={p.id}><button type="button" onClick={() => { go(p.id); onPick?.(); }} title={p.summary}
                  className={twMerge("w-full cursor-pointer py-0.5 text-left text-fg hover:text-console", FOCUS)}><KindWords text={p.title} /></button></li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** The side: the sections, the page open lit. */
function Side({ at: asked }: { at: string }) {
  const go = useWikiStore((s) => s.go);
  const page = pageById(asked);
  // (An old page's id opens the page it is part of now: that one is lit.)
  const at = page?.id ?? asked;
  const here = page?.section;
  const family = page ? parentOf(page) ?? page.id : undefined;
  const [open, setOpen] = useState<string | null>(here ?? null);
  useEffect(() => { if (here) setOpen(here); }, [here]);
  return (
    <nav aria-label="Wiki contents" className="flex flex-col gap-0.5 text-xs">
      <button type="button" onClick={() => go("")} className={twMerge("cursor-pointer px-2 py-1 text-left font-display uppercase tracking-widest", at === "" ? "text-console" : "text-fg-muted hover:text-fg", FOCUS)}>Contents</button>
      {SECTIONS.map(([id, name]) => {
        const ps = pagesIn(id);
        if (!ps.length) return null;
        return (
          <div key={id}>
            <button type="button" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}
              className={twMerge("flex w-full cursor-pointer items-center justify-between px-2 py-1 text-left font-display uppercase tracking-widest", here === id ? "text-fg" : "text-fg-muted hover:text-fg", FOCUS)}>
              {name}<span aria-hidden className="text-fg-faint">{open === id ? "▾" : "▸"}</span>
            </button>
            {open === id && (
              <ul className="mb-1 ml-2 border-l border-line-quiet">
                {ps.map((p) => (
                  <li key={p.id}><button type="button" onClick={() => go(p.id)}
                    className={twMerge("w-full cursor-pointer px-2 py-0.5 text-left", p.id === at ? "bg-surface-2 text-console" : "text-fg-muted hover:text-fg", FOCUS)}><KindWords text={p.title} /></button>
                    {/* Its own pages, while it or one of them is open. */}
                    {family === p.id && (
                      <ul className="ml-2 border-l border-line-quiet">
                        {groupsOf(childrenOf(p.id)).map(([g, ks]) => (
                          <li key={g ?? ""}>
                            {g && <div className="px-2 pt-1.5 pb-0.5 text-[0.625rem] uppercase tracking-widest text-fg-faint">{g}</div>}
                            <ul>
                              {ks.map((k) => (
                                <li key={k.id}><button type="button" onClick={() => go(k.id)}
                                  className={twMerge("w-full cursor-pointer px-2 py-0.5 text-left text-[0.6875rem]", k.id === at ? "bg-surface-2 text-console" : "text-fg-muted hover:text-fg", FOCUS)}><KindWords text={k.title} /></button></li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function WikiOverlay() {
  const at = useWikiStore((s) => s.page);
  if (at === null) return null;
  return <WikiScreen at={at} />;
}

function WikiScreen({ at }: { at: string }) {
  const { go, goBack, close } = useWikiStore.getState();
  const back = useWikiStore((s) => s.back.length > 0);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(0);
  const found = useMemo(() => search(q, 12), [q]);
  const box = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const page = pageById(at);
  // The keyboard is its own while it is read: no Tab or Enter goes to the game behind. @see useFocusKept
  useFocusKept(screen);

  // THE GAME STANDS STILL while it is read.
  useEffect(() => {
    return pauseToRead("wiki");
  }, []);
  // A new page from the top.
  useEffect(() => { body.current?.scrollTo(0, 0); }, [at]);
  useEffect(() => { setPick(0); }, [q]);

  // Esc shuts it (or clears the search); / or Ctrl-K to search; Alt-← back.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = document.activeElement === box.current;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (q) setQ(""); else close(); return; }
      // (F1 opens it, and shuts it: left to the browser, it opens a help page of its own.)
      if (e.key === "F1") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) close(); return; }
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); box.current?.focus(); return; }
      if (e.key === "ArrowLeft" && e.altKey) { e.preventDefault(); goBack(); return; }
      // Keys stay in the wiki: none reaches the map or the game. (Typing in its search is left to it: the game's keys ignore typing.)
      if (!typing) e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [q, close, goBack]);

  const choose = (p: Page) => { go(p.id); setQ(""); box.current?.blur(); };

  return createPortal(
    <div ref={screen} tabIndex={-1} data-wiki-screen role="dialog" aria-modal="true" aria-label="Wiki" className="dark fixed inset-0 z-[100] flex flex-col bg-surface-0 text-fg outline-none">
      <header className="flex items-center gap-2 border-b border-line-quiet bg-surface-1 px-3 py-2">
        {/* TO THE CONTENTS, from any page: on a phone there is no list of them at the side. */}
        <button type="button" onClick={() => { go(""); setQ(""); }} aria-label="The contents" title="Contents" data-wiki-contents
          className={twMerge("flex h-8 shrink-0 cursor-pointer items-center gap-2 px-1 hover:text-console", FOCUS)}>
          <IconBook2 size="1.125rem" className="shrink-0 text-console" aria-hidden />
          <span className="font-display text-sm uppercase tracking-widest max-sm:hidden">Wiki</span>
        </button>
        <button type="button" onClick={goBack} disabled={!back} aria-label="Back"
          className={twMerge("flex h-8 w-8 cursor-pointer items-center justify-center text-fg-muted hover:text-fg disabled:cursor-default disabled:opacity-30", FOCUS)}><IconArrowLeft size="1rem" /></button>
        <div className="relative mx-auto w-full max-w-xl">
          <IconSearch size="0.875rem" aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-faint" />
          <input ref={box} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the wiki" aria-label="Search the wiki"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setPick((k) => Math.min(found.length - 1, k + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setPick((k) => Math.max(0, k - 1)); }
              else if (e.key === "Enter" && found[pick]) { e.preventDefault(); choose(found[pick]); }
            }}
            className="h-8 w-full border border-line bg-surface-0 pl-8 pr-12 text-sm text-fg outline-none placeholder:text-fg-faint focus:border-console" />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"><Kbd>/</Kbd></span>
          {q && (
            <ul role="listbox" aria-label="Found" className="absolute inset-x-0 top-full z-10 mt-1 max-h-[60vh] overflow-y-auto border border-line bg-surface-1 shadow-xl">
              {found.length ? found.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === pick}>
                  <button type="button" onMouseEnter={() => setPick(i)} onClick={() => choose(p)}
                    className={twMerge("flex w-full cursor-pointer flex-col px-3 py-1.5 text-left", i === pick && "bg-surface-2")}>
                    <span className="text-sm"><KindWords text={p.title} /></span>
                    <span className="truncate text-xs text-fg-muted">{p.summary.replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, id, w) => w || pageById(id)?.title || id).replace(/\*\*/g, "")}</span>
                  </button>
                </li>
              )) : <li className="px-3 py-2 text-xs text-fg-muted">Nothing found</li>}
            </ul>
          )}
        </div>
        <button type="button" onClick={close} aria-label="Close the wiki"
          className={twMerge("flex h-8 cursor-pointer items-center gap-1.5 px-2 text-fg-muted hover:text-fg", FOCUS)}><Kbd>Esc</Kbd><IconX size="1rem" /></button>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-60 shrink-0 overflow-y-auto border-r border-line-quiet bg-surface-1/60 p-2 max-md:hidden">
          <Side at={at} />
        </aside>
        <div ref={body} className="min-w-0 flex-1 overflow-y-auto px-6 py-6 max-sm:px-4">
          {page ? <PageView p={page} /> : at === "" ? <Contents /> : (
            <p className="text-fg-muted">No page here. <button type="button" className="cursor-pointer text-console underline" onClick={() => go("")}>The contents</button></p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
