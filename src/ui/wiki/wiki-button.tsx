/** THE WIKI'S BOOK in the header: its contents. F1 for the page under the pointer; Alt-click anything. @see WikiRoot */
import { IconBook2 } from "@tabler/icons-react";
import { twMerge } from "tailwind-merge";

import { openWiki } from "../../state/wiki.store";
import { FOCUS } from "../console";

export function WikiButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => openWiki()} aria-label="Wiki" title="Wiki (F1; Alt-click anything to look it up)" data-hint="wiki"
      className={twMerge("flex cursor-pointer items-center justify-center text-fg-muted hover:bg-surface-2 hover:text-console", FOCUS, className)}>
      <IconBook2 size="1.25rem" aria-hidden />
    </button>
  );
}
