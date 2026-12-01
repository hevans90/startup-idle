# Ascension: the books and the negotiation

## Where it stands (checked 2026-12-01)

- Five books then endless, a book a generation: `game/quests/books.ts` (`BOOKS`, `bookNow`, `nextBook`), chapters in `quests/chapters.ts` (book 1) and `quests/book2.ts`…`book5.ts`, endings in `quests/endings.ts`, the dark chapter `quests/cold-start.ts`.
- Each book ends in a talk: `game/negotiation.ts`, the table from live state in `negotiation-now.ts`, each book's in `quests/bookN-talk.ts`; endless uses `ENDLESS_TALK` (six asks, book 4's endings).
- Shutdown, Contain and Weights: `game/ascension.ts` (`shutDown`, `WEIGHTS_SHRINK` 0.7); meter pacing `FLOOR_PER_SALE` 20 in `state/ai-singularity.store.ts`.
- Recap, lineage, credits: `molecules/ascension-recap.tsx`, `lineage.tsx`, `credits.tsx`. Book 5 forces the Model in `molecules/founder-select.tsx`.
- Family voices on every chapter of books 1–4; planner quirks in `world/ai/masterplan/style.ts`.
- The meter, takeover and chapter-impact work now lives in `plans/ai-meter-takeover-ascension.md`.

## Open

- **Trait options past book 1.** A chapter option open only to one AI family (`Offer.family`) exists twice, both in book 1 (`chapters.ts`: Elemental at Thirst, Recursive at the Charter). Books 2–4 have none; the aim was one or two a book.
- **The culture deck at a book's start.** It starts empty every run (`emptyDeck()` in `generators.store`). Idea: the last book's ending deals one starting card.
