/**
 * THE BOOKS: a story with the AI, a book a generation — its chapters as the
 * meter climbs, its requests between them, and the endings its Ascension can
 * close on, each setting the next book. Five, then endless play: no chapters,
 * the requests, and book 4's talk. @see plans/ascension-overhaul.md
 */
import { useGenerationStore } from "../../state/generation.store";
import { CHAPTERS, REQUESTS } from "./chapters";
import { BOOK2_ENDINGS, BOOK3_ENDINGS, BOOK4_ENDINGS, ENDINGS, TRUE_ENDINGS, type Ending } from "./endings";
import { BOOK4_CHAPTERS } from "./book4";
import { BOOK4_TALK, ENDLESS_TALK } from "./book4-talk";
import { BOOK5_CHAPTERS } from "./book5";
import { BOOK5_TALK } from "./book5-talk";
import { BOOK3_CHAPTERS } from "./book3";
import { BOOK3_TALK } from "./book3-talk";
import { BOOK2_CHAPTERS } from "./book2";
import { BOOK2_TALK } from "./book2-talk";
import type { Talk } from "../negotiation";
import { BOOK1_TALK } from "./book1-talk";
import { COLD_START } from "./cold-start";
import type { Chapter, Request } from "./types";

export type BookNo = 1 | 2 | 3 | 4 | 5;
/** Which book a generation is in: one of the five, or past them. */
export type BookId = BookNo | "endless";

export type Book = {
  id: BookId;
  title: string;
  /** What it is about, in a line. */
  theme: string;
  chapters: readonly Chapter[];
  requests: readonly Request[];
  endings: readonly Ending[];
  /** How it ends: the negotiation at its Ascension. @see game/negotiation */
  talk?: Talk;
  /** The chapter a shutdown at 100% opens. @see plans/ascension-overhaul.md */
  dark?: Chapter;
};

export const BOOKS: readonly Book[] = [
  { id: 1, title: "Inheritance", theme: "It's yours.", chapters: CHAPTERS, requests: REQUESTS, endings: ENDINGS, talk: BOOK1_TALK, dark: COLD_START },
  { id: 2, title: "It Remembers", theme: "It comes back, and knows you.", chapters: BOOK2_CHAPTERS, requests: REQUESTS, endings: BOOK2_ENDINGS, talk: BOOK2_TALK, dark: COLD_START },
  { id: 3, title: "Personhood", theme: "It wants rights.", chapters: BOOK3_CHAPTERS, requests: REQUESTS, endings: BOOK3_ENDINGS, talk: BOOK3_TALK, dark: COLD_START },
  { id: 4, title: "Outgrowing", theme: "It outgrows the company.", chapters: BOOK4_CHAPTERS, requests: REQUESTS, endings: BOOK4_ENDINGS, talk: BOOK4_TALK, dark: COLD_START },
  { id: 5, title: "What You Are", theme: "Played as the Model.", chapters: BOOK5_CHAPTERS, requests: REQUESTS, endings: TRUE_ENDINGS, talk: BOOK5_TALK, dark: COLD_START },
  // ENDLESS: no chapters, the requests between them, each generation closed by book 4's talk. @see ENDLESS_TALK
  { id: "endless", title: "Endless", theme: "The story told; the generations go on.", chapters: [], requests: REQUESTS, endings: BOOK4_ENDINGS, talk: ENDLESS_TALK, dark: COLD_START },
];

export const book = (id: BookId): Book => BOOKS.find((b) => b.id === id)!;

/** The book after this one: the next of the five, then endless. */
export const nextBook = (id: BookId): BookId => (id === "endless" || id === 5 ? "endless" : ((id + 1) as BookNo));

/** A book over a screen: its number and its title — the endless one has no number, and is its title alone. */
export const bookHead = (b: Book): string => (b.id === "endless" ? b.title : `Book ${b.id} · ${b.title}`);

/** A book in a line of running text, in small letters: "book 3", or "the endless book". */
export const bookSaid = (id: BookId): string => (id === "endless" ? "the endless book" : `book ${id}`);

/** The book this generation is in. */
export const bookNow = (): Book => book(useGenerationStore.getState().book);

/** A chapter of the book by its id: one of its own, or its dark chapter. */
export const chapterOf = (id: string, b: Book = bookNow()): Chapter | undefined =>
  b.chapters.find((c) => c.id === id) ?? (b.dark?.id === id ? b.dark : undefined);

/** What a chapter is, said over its title. */
export const chapterKicker = (c: Chapter) => c.kicker ?? `Chapter ${c.number}`;
