/**
 * THE WIKI, WIRED IN: its screen, and the ways in from anywhere —
 *  - Alt-click (Option-click) anything: its page; on the map, what stands on the tile clicked;
 *  - F1: the page for what the pointer is over, or the contents;
 *  - every panel's and dialog's book, through the kit. @see WikiBook
 *  - its address, `/wiki/<page>`: linked to, bookmarked, Back and Forward. @see useWikiUrl
 * While Alt is held, what has a page shows the help pointer.
 */
import { useEffect } from "react";

import { registerWiki } from "../console";
import { openWiki } from "../../state/wiki.store";
import { pageById, pageForHandle } from "../../wiki/registry";
import { pageAtPoint } from "../../wiki/map-lookup";
import { WikiOverlay } from "./wiki-overlay";
import { useWikiUrl } from "./wiki-url";

registerWiki({
  pageFor: pageForHandle,
  open: (page) => openWiki(page),
  title: (page) => pageById(page)?.title,
});

export function WikiRoot() {
  // ITS PAGE IN THE ADDRESS BAR, and opened from it. @see useWikiUrl
  useWikiUrl();
  useEffect(() => {
    let px = -1, py = -1;
    const move = (e: PointerEvent) => { px = e.clientX; py = e.clientY; };
    // Alt-click: what was clicked, in the wiki. Caught first, so the click does nothing else.
    const down = (e: PointerEvent) => {
      if (!e.altKey || e.button !== 0) return;
      const page = pageAtPoint(e.clientX, e.clientY, e.target as Element);
      if (page === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      openWiki(page);
    };
    const swallow = (e: MouseEvent) => { if (e.altKey && pageAtPoint(e.clientX, e.clientY, e.target as Element) !== undefined) { e.preventDefault(); e.stopPropagation(); } };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Alt") document.body.classList.add("wiki-alt");
      if (e.key !== "F1" || document.querySelector("[data-wiki-screen]")) return;
      e.preventDefault();
      const el = px >= 0 ? document.elementFromPoint(px, py) : null;
      openWiki(el ? pageAtPoint(px, py, el) ?? "" : "");
    };
    const up = (e: KeyboardEvent) => { if (e.key === "Alt") document.body.classList.remove("wiki-alt"); };
    const blur = () => document.body.classList.remove("wiki-alt");
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("click", swallow, true);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("click", swallow, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  return <WikiOverlay />;
}
