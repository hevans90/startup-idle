/**
 * THE ARC: a generation's story with its AI, from its book — what it has been asked,
 * what was chosen, where that has left it (its disposition), what it
 * remembers (its echoes) and what is still running (an objective on the map).
 * Kept across sales, closed at the Ascension into the record the dossier
 * keeps. @see game/quests, plans/ai-takeover.md
 *
 * TRIGGERS: a chapter is offered the first time the meter reaches its stage,
 * in any company of the generation; between chapters, from the
 * Colleague on, a request every 8–12 minutes, leant by the trait the AI is
 * becoming. One thing is asked at a time, and nothing while an objective runs:
 * it is met, missed or given up first, and never dropped for the next. A
 * chapter comes a minute at least after whatever was last settled — but the
 * dark one, which comes as it is due. Ignored, it picks for itself: a
 * chapter after 10 minutes, a request after 2 — and what it picks does not
 * move its disposition, which is what the PLAYER's choices add up to: an arc
 * left to itself opens no ending.
 *
 * TIME is played time. Every window — an objective's, the wait before it picks
 * for itself, the gap to the next request — counts only seconds the game was
 * looked at, so nothing fires or resolves while away, and an objective's
 * window is never spent by time away. A step longer than `LONGEST_STEP` is
 * time away, and moves nothing. With no Data Centre an objective stands still:
 * its AI is asleep. @see BY_HAND
 */
import { MAYOR_ASKS, MAYOR_SNUB, MAYOR_SNUB_S, natureLevel } from "../game/natures";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { AXIS_MOST, ONCE, type Chapter, type Disposition, type Effect, type Objective, type Option, type Request } from "../game/quests/types";
import { bookNow, type BookId } from "../game/quests/books";
import { measure, type QuestWorld } from "../game/quests/objectives";
import type { Family } from "../game/traits";
import type { Stage } from "./ai-singularity.store";
import { useGenerationStore } from "./generation.store";
import { useFounderStore } from "./founder.store";
import { usePauseStore } from "./pause.store";
import { pauseToRead, unattended } from "./presence";
import { addMarks, marksOf, NO_MARKS, type Marks } from "../game/imprints";

/** Seconds a chapter, and a request, waits before it picks for itself. */
export const CHAPTER_WAIT = 600;
export const REQUEST_WAIT = 120;
/** Seconds between requests, the least and most. */
export const REQUEST_EVERY = [480, 720] as const;
/** Seconds of play, at the least, from an answer or an objective's end to the next thing asked. */
export const QUIET = 60;
/** The stage requests begin at. */
export const REQUESTS_FROM: Stage = "colleague";
/** A step longer than this, seconds, is time away: it moves nothing. */
export const LONGEST_STEP = 5;

/**
 * A CHAPTER'S FILM HOLDS THE GAME while somebody is at it, and its own clock runs meanwhile. Nobody at it — the tab
 * hidden, the game left — it lets go: the income runs on, and the chapter waits for them. The clock stands under
 * anything else that holds the game, too: the home menu over it, the wiki. (Let go, `step` counts what it waits.)
 * Returns how to let it go for good. @see QuestChapter, pauseToRead
 */
export function holdForFilm(): () => void {
  const done = pauseToRead("chapter");
  let last = performance.now();
  const id = setInterval(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    filmClock(dt);
  }, 1000);
  return () => { clearInterval(id); done(); };
}
/** `dt` seconds of the film: counted while it alone holds the game. */
export function filmClock(dt: number): void {
  const { holds } = usePauseStore.getState();
  if (holds.length > 0 && holds.every((h) => h === "chapter")) useQuestStore.getState().waitOn(Math.min(1, dt));
}

/** What is being asked now. */
/** What is asked; a chapter, in the voice of the family the AI was when it asked. @see Chapter.voices */
export type Offer = { kind: "chapter" | "request"; id: string; waited: number; voice?: Family };
/** An objective under way: whose, how long it has run, and what it has measured. */
export type Running = {
  kind: "chapter" | "request"; id: string; option: number; spec: Objective;
  elapsed: number; progress: number;
  /** Seconds held, for an objective that adds them up; what stood when it began, for one that counts. */
  held: number; baseline?: number; aiBuilt?: boolean;
};
/** A generation's arc, as the dossier keeps it. */
export type ArcRecord = { generation: number; book?: BookId; chapters: Record<string, number>; disposition: Disposition; flags: string[]; ending?: string | null };

type QuestState = {
  offer: Offer | null;
  /** Chapters and requests answered: the option chosen. */
  chapters: Record<string, number>;
  requests: Record<string, number>;
  objective: Running | null;
  disposition: Disposition;
  /** Where it has stood after each answer: its path on the dossier's chart. */
  path: Disposition[];
  flags: string[];
  /** Every effect chosen this generation, in force — those that last a while, till their `until`. @see game/quests/effects */
  effects: Effect[];
  /** Seconds of play this generation: the clock a lasting effect's `until` is on. */
  clock: number;
  /** Seconds of play to the next request; null till requests begin. */
  requestIn: number | null;
  /** Seconds of play before a chapter may be asked, after the last thing settled. @see QUIET */
  quiet: number;
  /**
   * The player's answers to objectives that ask for a place, in this company
   * (each has its own map): a block picked, by its middle; the building in it
   * kept, by id; a site given, by its middle. And what the next click on the
   * map picks, while it is picking.
   */
  block: { x: number; y: number } | null;
  keep: number | null;
  site: { x: number; y: number } | null;
  picking: "block" | "keep" | "site" | null;
  /** Effects done once, waiting for the map to do them. @see ONCE */
  actions: Effect[];
  /** The Lattice's form, fixed when it was begun. @see game/quests/finale */
  latticeForm: "spire" | "garden" | "open" | "vault" | "river" | null;
  /** What it has to say of how things turned out, for the memos; taken by the scene. */
  said: string[];
  /** The founder marks this generation's choices have left, by founder id: bound at the Ascension. @see game/imprints */
  marks: Record<string, Marks>;
  record: ArcRecord[];
  /** THE MACHINE NODES a book revealed, kept past its Ascension: there may be no buying one before. @see questMachineReveal */
  revealed: { id: string; discount: number }[];
  /** Whether the Data Centre is fully cooled, as last measured: what an agent cap may wait on. Not saved. */
  dcCooled: boolean;

  /** Answer what is asked: from the game's chapters and requests, or those given. */
  choose: (option: number, chapters?: readonly Chapter[], requests?: readonly Request[]) => void;
  /** The objective under way given up: missed now, with all that brings. */
  giveUp: (chapters?: readonly Chapter[], requests?: readonly Request[]) => void;
  /** A chapter's own clock, while its film holds the game paused: `dt` more seconds waited. @see QuestChapter */
  waitOn: (dt: number, chapters?: readonly Chapter[]) => void;
  /** The AI put up a building, for an objective that waits on it. */
  noteAiBuilt: (def: string) => void;
  pickBlock: (at: { x: number; y: number }) => void;
  keepBuilding: (id: number) => void;
  giveSite: (at: { x: number; y: number }) => void;
  setPicking: (what: QuestState["picking"]) => void;
  /** A new company: its map's block and site forgotten, and an objective still running begun again on it. */
  newCompany: () => void;
  /** A second or so of play. */
  step: (world: QuestWorld, dt: number, rand?: () => number, chapters?: readonly Chapter[], requests?: readonly Request[]) => void;
  /** The Ascension: this generation's arc into the record, with the ending it closed on, and a fresh one. */
  closeArc: (ending?: string | null) => void;
  /** The Lattice begun: its form fixed. */
  fixLatticeForm: (form: QuestState["latticeForm"]) => void;
  reset: () => void;
};

const fresh = () => ({
  offer: null, chapters: {}, requests: {}, objective: null, disposition: { autonomy: 0, machine: 0 }, path: [],
  flags: [], effects: [], clock: 0, requestIn: null, quiet: 0, block: null, keep: null, site: null, picking: null, actions: [], latticeForm: null, said: [], marks: {},
});
/** Effects split: those read while they last — a lasting one timed from `clock` — and those done once. */
const split = (es: readonly Effect[], clock: number) => ({
  lasting: es.filter((e) => !ONCE.has(e.kind)).map((e) => (e.lasts ? { ...e, until: clock + e.lasts } : e)),
  once: es.filter((e) => ONCE.has(e.kind)),
});

const clamp = (n: number) => Math.max(-AXIS_MOST, Math.min(AXIS_MOST, n));

/** The objectives you do yourself, or wait on the map for: measured with the AI asleep too, though their window stands still. */
const BY_HAND: ReadonlySet<Objective["kind"]> = new Set(["buildBy", "selectBlock", "giveSite"]);
/** Whether an objective stands still for want of a Data Centre. */
export const objectiveWaits = (asleep: boolean, o: Running): boolean => asleep && !BY_HAND.has(o.spec.kind);

/** The option an offer stands for. */
export function offered(o: { kind: Offer["kind"]; id: string }, chapters: readonly Chapter[] = bookNow().chapters, requests: readonly Request[] = bookNow().requests): { options: readonly Option[]; preferred: number } | null {
  // A chapter of the list given, or the book's dark one. @see Book.dark
  const c = o.kind === "chapter" ? chapters.find((x) => x.id === o.id) ?? (bookNow().dark?.id === o.id ? bookNow().dark : undefined) : requests.find((x) => x.id === o.id);
  return c ?? null;
}

/** Seconds to the next request, for a roll of the dice. */
/** Oftener under the Mayor. @see game/natures */
const nextRequestIn = (roll: number) => (REQUEST_EVERY[0] + roll * (REQUEST_EVERY[1] - REQUEST_EVERY[0])) / MAYOR_ASKS[natureLevel("mayor")];

/** A request to ask, leant by the families the AI is becoming: one not asked this generation. */
function pickRequest(requests: readonly Request[], done: Record<string, number>, lean: Partial<Record<Family, number>>, rand: () => number): Request | null {
  const open = requests.filter((r) => !(r.id in done) && canAsk(r));
  if (!open.length) return null;
  const w = open.map((r) => 1 + 3 * (lean[r.family] ?? 0));
  let k = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < open.length; i++) { k -= w[i]; if (k < 0) return open[i]; }
  return open[open.length - 1];
}

/** Whether a request makes sense in this company: a reader the AI registers, as below. */
let canAsk: (r: Request) => boolean = () => true;
export const setCanAsk = (read: (r: Request) => boolean) => { canAsk = read; };

/** Where the family odds come from: a reader the AI registers, so this store does not reach into the trait model. */
let familyLean: () => Partial<Record<Family, number>> = () => ({});
export const setFamilyLean = (read: () => Partial<Record<Family, number>>) => { familyLean = read; };
/** Whose voice a chapter is asked in: a reader the AI registers, as above. @see aiTraitNow */
let voiceNow: () => Family | undefined = () => undefined;
export const setVoice = (read: () => Family) => { voiceNow = read; };

export const useQuestStore = create<QuestState>()(
  persist(
    (set, get) => {
      /** An answer: the axes moved, its effects in force, its objective begun. */
      const answer = (offer: Offer, index: number, chapters: readonly Chapter[], requests: readonly Request[], picked = false) => {
        const q = offered(offer, chapters, requests);
        const opt = q?.options[index];
        if (!opt) return;
        const s = get();
        const founder = useFounderStore.getState().selectedFounderId;
        // Picked for itself, it leaves the disposition where it was.
        const disposition = picked ? s.disposition
          : { autonomy: clamp(s.disposition.autonomy + (opt.axis.autonomy ?? 0)), machine: clamp(s.disposition.machine + (opt.axis.machine ?? 0)) };
        set({
          offer: null, quiet: QUIET,
          [offer.kind === "chapter" ? "chapters" : "requests"]: { ...s[offer.kind === "chapter" ? "chapters" : "requests"], [offer.id]: index },
          disposition, path: picked ? s.path : [...s.path, disposition],
          effects: [...s.effects, ...split(opt.effects, s.clock).lasting, ...snub(offer, picked, s.clock)],
          actions: [...s.actions, ...split(opt.effects, s.clock).once],
          said: opt.reply ? [...s.said, opt.reply] : s.said,
          // THE FOUNDER MARKED: a choice you made, not one it made for itself. @see game/imprints
          marks: picked || !founder ? s.marks : { ...s.marks, [founder]: addMarks(s.marks[founder] ?? NO_MARKS, marksOf(opt.axis)) },
          flags: [...new Set([...s.flags, ...opt.effects.flatMap((e) => (e.kind === "flag" ? [e.name] : []))])],
          // (One at a time: nothing is asked while one runs, so none is ever replaced. @see step)
          objective: opt.objective ? { kind: offer.kind, id: offer.id, option: index, spec: opt.objective, elapsed: 0, progress: 0, held: 0 } : s.objective,
        });
      };
      /** THE MAYOR SNUBBED: a request left to answer itself costs morale a while. @see game/natures */
      const snub = (offer: Offer, picked: boolean, clock: number): Effect[] => {
        const l = natureLevel("mayor");
        return picked && l && offer.kind === "request" ? [{ kind: "morale", n: -MAYOR_SNUB[l], lasts: MAYOR_SNUB_S, until: clock + MAYOR_SNUB_S }] : [];
      };
      /** An objective's end: what follows, in force. */
      const resolve = (met: boolean, chapters: readonly Chapter[], requests: readonly Request[]) => {
        const s = get(), o = s.objective;
        if (!o) return;
        const opt = offered(o, chapters, requests)?.options[o.option];
        const more = (met ? opt?.success : opt?.failure) ?? [];
        const says = met ? opt?.successSays : opt?.failureSays;
        set({
          objective: null, picking: null, quiet: QUIET,
          effects: [...s.effects, ...split(more, s.clock).lasting],
          actions: [...s.actions, ...split(more, s.clock).once],
          flags: [...new Set([...s.flags, ...more.flatMap((e) => (e.kind === "flag" ? [e.name] : []))])],
          said: says ? [...s.said, says] : s.said,
        });
      };
      return {
        ...fresh(),
        record: [],
        revealed: [],
        dcCooled: false,

        choose: (option, chapters = bookNow().chapters, requests = bookNow().requests) => { const o = get().offer; if (o) answer(o, option, chapters, requests); },
        giveUp: (chapters = bookNow().chapters, requests = bookNow().requests) => resolve(false, chapters, requests),
        waitOn: (dt, chapters = bookNow().chapters) => {
          const o = get().offer;
          if (o?.kind !== "chapter" || dt <= 0 || unattended()) return;
          const waited = o.waited + Math.min(dt, LONGEST_STEP), q = offered(o, chapters, []);
          if (q && waited >= CHAPTER_WAIT) answer(o, q.preferred, chapters, [], true);
          else set({ offer: { ...o, waited } });
        },
        noteAiBuilt: (def) => {
          const o = get().objective;
          if (o && o.spec.kind === "aiBuilds" && o.spec.def === def) set({ objective: { ...o, aiBuilt: true } });
        },
        pickBlock: (block) => set({ block, keep: null }),
        keepBuilding: (keep) => set({ keep }),
        giveSite: (site) => set({ site }),
        setPicking: (picking) => set({ picking }),
        // (An objective still running has its whole window again: what it asks for was on the last map. And what a "build
        // one" counts from is the new map's buildings, as they stand at its next step.)
        newCompany: () => set((s) => ({
          block: null, keep: null, site: null, picking: null,
          ...(s.objective ? { objective: { ...s.objective, elapsed: 0, progress: 0, held: 0, baseline: undefined, aiBuilt: undefined } } : {}),
        })),

        step: (world, dt, rand = Math.random, chapters = bookNow().chapters, requests = bookNow().requests) => {
          if (dt <= 0 || dt > LONGEST_STEP) return;
          if (get().dcCooled !== world.dcCooled >= 1) set({ dcCooled: world.dcCooled >= 1 });
          // THE ARC'S CLOCK, and what has run out on it.
          const clock = get().clock + dt;
          const expired = get().effects.some((e) => e.until !== undefined && e.until <= clock);
          set(expired ? { clock, effects: get().effects.filter((e) => e.until === undefined || e.until > clock) } : { clock });
          if (get().quiet > 0) set({ quiet: Math.max(0, get().quiet - dt) });
          let s = get();
          // AN OBJECTIVE, measured; met, or out of time. Its AI asleep, its window stands still, and only what is done by hand counts. @see BY_HAND
          if (s.objective && !objectiveWaits(!!world.asleep, s.objective)) {
            const o = s.objective;
            const next: Running = { ...o, elapsed: o.elapsed + (world.asleep ? 0 : dt) };
            if (next.spec.kind === "buildBy" && next.baseline === undefined) next.baseline = world.counts[next.spec.def] ?? 0;
            const { progress, held } = measure(next, world, dt);
            next.progress = progress; next.held = held;
            set({ objective: next });
            if (progress >= 1) resolve(true, chapters, requests);
            else if (next.elapsed >= o.spec.window) resolve(false, chapters, requests);
            s = get();
          }
          // ONE RUNS: nothing more is asked till it is done with. The next request comes nearer, to a minute off; what an
          // older save asked beside it is put back, to be asked again.
          if (s.objective) {
            const ran = s.requestIn === null ? null : Math.max(QUIET, s.requestIn - dt);
            set({ offer: null, requestIn: s.offer?.kind === "request" ? QUIET : ran });
            return;
          }
          // WHAT IS ASKED, waiting; ignored, it picks for itself.
          if (s.offer) {
            // (A CHAPTER waits for whoever has left the game open and gone: only a request picks for itself then. @see presence)
            const waited = s.offer.waited + (s.offer.kind === "chapter" && unattended() ? 0 : dt);
            const q = offered(s.offer, chapters, requests);
            if (!q) { set({ offer: null }); return; }
            if (waited >= (s.offer.kind === "chapter" ? CHAPTER_WAIT : REQUEST_WAIT)) answer(s.offer, q.preferred, chapters, requests, true);
            else set({ offer: { ...s.offer, waited } });
            return;
          }
          // THE DARK CHAPTER, the first time it is shut down this book — once its racks light again, back at half. @see Book.dark
          const dark = bookNow().dark;
          if (dark && !world.dark && !(dark.id in s.chapters) && useGenerationStore.getState().log.shutdowns > 0) { set({ offer: { kind: "chapter", id: dark.id, waited: 0, voice: voiceNow() } }); return; }
          // A CHAPTER, the first time the meter reaches it.
          const due = chapters.find((c) => !(c.id in s.chapters) && world.meter >= (c.at ?? world.stageFrom[c.stage]));
          // (A minute at the least after the last thing settled: a meter that has run ahead does not ask twice running. @see QUIET)
          if (due) { if (s.quiet <= 0) set({ offer: { kind: "chapter", id: due.id, waited: 0, voice: voiceNow() } }); return; }
          // A REQUEST, between them, from the Colleague on.
          if (world.meter < world.stageFrom[REQUESTS_FROM] || !requests.length) return;
          const left = (s.requestIn ?? nextRequestIn(rand())) - dt;
          if (left > 0) { set({ requestIn: left }); return; }
          const r = pickRequest(requests, s.requests, familyLean(), rand);
          set({ requestIn: nextRequestIn(rand()), offer: r ? { kind: "request", id: r.id, waited: 0 } : null });
        },

        fixLatticeForm: (latticeForm) => { if (!get().latticeForm) set({ latticeForm }); },
        closeArc: (ending = null) => {
          const s = get();
          const done: ArcRecord = { generation: useGenerationStore.getState().generation, book: useGenerationStore.getState().book, chapters: s.chapters, disposition: s.disposition, flags: s.flags, ending };
          set({ ...fresh(), record: Object.keys(s.chapters).length ? [...s.record, done] : s.record,
            revealed: [...(s.revealed ?? []), ...s.effects.flatMap((e) => (e.kind === "revealMachineNode" ? [{ id: e.id, discount: e.discount }] : []))] });
        },
        reset: () => set({ ...fresh(), record: [], revealed: [], dcCooled: false }),
      };
    },
    {
      name: "quests",
      storage: createJSONStorage(() => localStorage),
      partialize: ({ dcCooled: _d, ...s }) =>
        Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== "function")) as Partial<QuestState>,
    },
  ),
);
