/**
 * THE WIKI IN THE ADDRESS BAR: the page open is the URL's path — `/wiki` the contents, `/wiki/<page id>` a page — so
 * a page can be linked to, bookmarked and shared, and the browser's Back and Forward move through what was read.
 * The query (`?nosave`, `?fixture=` …) and the hash are kept as they are. Opened at such a path, the game starts
 * with that page open. (The host must serve the app for any path: the wiki's own pictures are under `/wiki-art/`,
 * so nothing real stands at `/wiki`.) @see useWikiStore, WikiRoot
 */
import { useEffect } from "react";

import { useWikiStore } from "../../state/wiki.store";
import { pageById } from "../../wiki/registry";

const ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/wiki`;

/** The path for a page: null is the wiki shut, "" its contents. A page merged into another is linked as that one. */
export function wikiPath(page: string | null): string {
  if (page === null) return import.meta.env.BASE_URL;
  if (page === "") return ROOT;
  return `${ROOT}/${encodeURIComponent(pageById(page)?.id ?? page)}`;
}

/** The page a path is for: null if it is not the wiki's; "" its contents, and for a page there is none of. */
export function wikiPageAt(path: string): string | null {
  if (path !== ROOT && !path.startsWith(`${ROOT}/`)) return null;
  let id = "";
  try { id = decodeURIComponent(path.slice(ROOT.length + 1).replace(/\/+$/, "")); } catch { return ""; }
  return id && pageById(id) ? pageById(id)!.id : "";
}

/** The wiki store and the address bar kept as one, both ways. */
export function useWikiUrl(): void {
  useEffect(() => {
    // OPENED AT A PAGE'S ADDRESS: that page, open.
    const first = wikiPageAt(location.pathname);
    if (first !== null) {
      useWikiStore.getState().open(first);
      // …and its address as the page shown: one there is none of is the contents, a merged one the page it joined.
      const path = wikiPath(first);
      if (path !== location.pathname) history.replaceState(history.state, "", `${path}${location.search}${location.hash}`);
    }
    // BACK AND FORWARD: the page at the address, or the wiki shut. (Not written back: it is the address already.)
    let following = false, turning = 0;
    const pop = () => {
      const at = wikiPageAt(location.pathname), st = useWikiStore.getState();
      // THE WIKI'S OWN BACK, answered: the page is turned already. (The address is put right if they have parted.)
      if (turning > 0) {
        if (--turning === 0 && at !== st.page && st.page !== null) history.replaceState(history.state, "", `${wikiPath(st.page)}${location.search}${location.hash}`);
        return;
      }
      following = true;
      try {
        if (at === null) st.close();
        else if (st.page === null) st.open(at);
        // (Back to the page before is the wiki's Back too: gone on to instead, its arrow would lead forward again.)
        else if (at === st.back[st.back.length - 1]) st.goBack();
        else st.go(at);
      } finally { following = false; }
    };
    window.addEventListener("popstate", pop);
    // EVERY PAGE OPENED, a new entry in the history; turned back, or a page merged into the one shown, in place.
    const off = useWikiStore.subscribe((s, was) => {
      if (following || s.page === was.page) return;
      const path = wikiPath(s.page);
      if (path === location.pathname) return;
      const url = `${path}${location.search}${location.hash}`;
      if (s.back.length < was.back.length && s.page !== null) {
        // TURNED BACK: the browser with it, where the entry before is that page; else in place.
        if (turning > 0 || history.state?.wikiFrom === s.page) { turning++; history.back(); }
        else history.replaceState(history.state, "", url);
      } else {
        turning = 0;
        history.pushState({ ...history.state, wikiFrom: was.page }, "", url);
      }
    });
    return () => { window.removeEventListener("popstate", pop); off(); };
  }, []);
}
