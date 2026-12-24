/**
 * THE ARC'S WAY IN, outside the lazy chunk: the quest UI is fetched only when
 * there is something for it to show — a transmission, an objective, or (for
 * the dossier) an arc this generation. @see loadQuestUi
 */
import { lazy, Suspense, useEffect, useState } from "react";

import { book } from "../game/quests/books";
import { useCounterStore } from "../state/counter.store";
import { useGenerationStore } from "../state/generation.store";
import { useQuestStore } from "../state/quest.store";
import { loadQuestUi } from "./load";

const Layer = lazy(() => loadQuestUi().then((m) => ({ default: m.QuestLayer })));
const Markers = lazy(() => loadQuestUi().then((m) => ({ default: m.QuestMarkers })));
const ChapterLazy = lazy(() => loadQuestUi().then((m) => ({ default: m.QuestChapter })));
const DossierLazy = lazy(() => loadQuestUi().then((m) => ({ default: m.Dossier })));

/** How long the film is kept after its answer, to fade: a little over its own fade, ms. @see FADE_MS */
const KEPT_MS = 750;

/** Over everything: a chapter of its book, as a film, till it is answered and has faded. @see QuestChapter */
export function QuestArcChapter() {
  const live = useQuestStore((s) => s.offer?.kind === "chapter");
  const [kept, setKept] = useState(live);
  useEffect(() => {
    const id = window.setTimeout(() => setKept(live), live ? 0 : KEPT_MS);
    return () => window.clearTimeout(id);
  }, [live]);
  return live || kept ? <Suspense fallback={null}><ChapterLazy /></Suspense> : null;
}

/** In comms: the tracker and a request — each only if comms has room for it. @see CommsDock */
export function QuestArc({ tracker = true, offer = true }: { tracker?: boolean; offer?: boolean }) {
  // (Or its counter to a takeover refused, asked when nothing else is. @see CounterTransmission)
  const counter = useCounterStore((s) => !!s.open);
  const live = useQuestStore((s) => (offer && (s.offer?.kind === "request" || (counter && !s.offer))) || (tracker && !!s.objective));
  return live ? <Suspense fallback={null}><Layer tracker={tracker} offer={offer} /></Suspense> : null;
}

/** Over the map: the ring where an objective has a place. */
export function QuestArcMarkers() {
  const live = useQuestStore((s) => !!s.objective);
  return live ? <Suspense fallback={null}><Markers /></Suspense> : null;
}

/** In the AI tab: the dossier, while the generation's book has chapters. @see game/quests/books */
export function QuestDossier({ bare }: { bare?: boolean }) {
  const written = useGenerationStore((s) => book(s.book).chapters.length > 0);
  return written ? <Suspense fallback={null}><DossierLazy bare={bare} /></Suspense> : null;
}
