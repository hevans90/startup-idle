/**
 * THE WIKI'S PAGES, as data: what a page is, and what it is made of. Every
 * page is written as a function, run when it is opened, over the game's own
 * definitions — so a cost, a rate or a rule changed in the game is changed
 * here with it, never copied. @see pages/, WikiOverlay
 */

/** The wiki's sections, in the order its contents lists them. */
export const SECTIONS = [
  ["start", "Getting started"],
  ["people", "People"],
  ["economy", "Money & growth"],
  ["town", "The town"],
  ["buildings", "Buildings"],
  ["landmarks", "Landmarks"],
  ["water", "Water & pipes"],
  ["harbour", "Harbours & farms"],
  ["world", "Seasons & weather"],
  ["events", "Events"],
  ["ai", "The AI"],
  ["exit", "Selling & ascending"],
  ["meta", "Between companies"],
  ["interface", "Controls & views"],
] as const;
export type SectionId = (typeof SECTIONS)[number][0];

/**
 * A line of text. `[[id]]` links to a page by its id, `[[id|words]]` with
 * other words; `**bold**` for a figure that matters.
 */
export type Line = string;

export type Block =
  /** A paragraph. */
  | { p: Line }
  /** A heading within the page. */
  | { h: string }
  /** Bullet points. */
  | { list: readonly Line[] }
  /** Figures side by side: a label and its value. */
  | { stats: readonly (readonly [string, Line])[] }
  /** A table: its head, its rows; a cell may link. */
  | { table: { head: readonly string[]; rows: readonly (readonly Line[])[] } }
  /** A note set apart: a tip, or a warning. */
  | { note: Line; tone?: "tip" | "warn" };

export type Page = {
  id: string;
  title: string;
  section: SectionId;
  /** One line: what it is. Shown under the title, in search and on links' hovers. */
  summary: string;
  /** Other words it is found by. */
  aliases?: readonly string[];
  /** Its `data-hint` handles in the game: a lookup there opens this page. @see pageForHint */
  hints?: readonly string[];
  /** Pages it leads on to. */
  see?: readonly string[];
  /** Its body, made when it is opened: from the game's own definitions. */
  body: () => readonly Block[];
  /** Drawn in a kind's colours: a vibe coder's rainbow, a 10x dev's glow. @see KindWords */
  kind?: string;
  /** The heading it is listed under among the pages filed with it: a building's category. */
  group?: string;
  /** Other ids it answers to: those of pages merged into it, so links and lookups to them still land. */
  also?: readonly string[];
};

/** A page, its id defaulted from its title. */
export const page = (p: Page): Page => p;
