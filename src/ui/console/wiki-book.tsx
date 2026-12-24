/**
 * A BOOK IN A HEADER: the wiki's page for what it heads, a click away. The
 * kit knows no pages; the wiki tells it how to find one at the start.
 * @see registerWiki, WikiOverlay
 */
import { IconBook2 } from "@tabler/icons-react";
import { twMerge } from "tailwind-merge";

import { FOCUS } from "./controls";
import { wikiHooks } from "./wiki-hooks";

/** The book for a handle, or a page by its id; nothing if the wiki has no page for it. */
export function WikiBook({ hint, page, className }: { hint?: string; page?: string; className?: string }) {
  const hooks = wikiHooks();
  const to = page ?? (hint ? hooks?.pageFor(hint) : undefined);
  const title = to && hooks?.title(to);
  // No such page: no book.
  if (!to || !hooks || !title) return null;
  return (
    <button type="button" data-wiki-book aria-label={`${title ?? "This"} in the wiki`} title={`${title ?? "This"} in the wiki`}
      onClick={(e) => { e.stopPropagation(); hooks?.open(to); }}
      className={twMerge("flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center text-fg-muted hover:text-console", FOCUS, className)}>
      <IconBook2 size="0.8125rem" aria-hidden />
    </button>
  );
}
