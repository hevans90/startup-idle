/**
 * A HOUSE RULE, ITS WORDS EXPLAINED: a sponsor's terms name things a first company is hours from — agents, their
 * meter, convoys, sludge. Each is underlined, and says what it is in the wiki's own line for it, on hover or a tap.
 * @see TermSheetSelect, wiki/registry
 */
import { Fragment } from "react";

import { InfoPop } from "../ui/InfoPop";
import { pageById } from "../wiki/registry";

/** Each thing a rule can name, the longest first, and the page whose summary says what it is. */
const WORDS: readonly [RegExp, string][] = [
  [/^agent incidents$/i, "event-agents"],
  [/^ai meter$/i, "ai-meter"],
  [/^agents?$/i, "agents"],
  [/^convoys?$/i, "event-convoy"],
  [/^river floods?$/i, "event-river-flood"],
  [/^hackathons?$/i, "event-hackathon"],
  [/^sludge$/i, "slop"],
  [/^home mood$/i, "home-mood"],
  [/^morale$/i, "morale"],
  [/^innovation$/i, "innovation"],
];
const SPLIT = /(agent incidents|AI meter|agents?\b|convoys?\b|river floods?\b|hackathons?\b|sludge|home mood|morale|innovation)/gi;

/** A rule cut at the words that have a page, each with it. Pure. */
function ruleWords(text: string): { text: string; page: string | null }[] {
  return text.split(SPLIT).filter(Boolean).map((part) => ({ text: part, page: WORDS.find(([word]) => word.test(part))?.[1] ?? null }));
}

export function RuleWords({ text }: { text: string }) {
  return (
    <>
      {ruleWords(text).map((w, i) => {
        const page = w.page ? pageById(w.page) : undefined;
        if (!page) return <Fragment key={i}>{w.text}</Fragment>;
        return (
          <InfoPop key={i} className="inline cursor-help" title={page.title}
            trigger={<span className="underline decoration-dotted underline-offset-2">{w.text}</span>}>
            <span>{page.summary}</span>
          </InfoPop>
        );
      })}
    </>
  );
}
