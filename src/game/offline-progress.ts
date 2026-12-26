import Decimal from "break_infinity.js";
import { awayStopFrom, holdWhileAway, liveMeter, setChapterReader, stageFrom, useAiSingularityStore } from "../state/ai-singularity.store";
import { hiddenWorked } from "../state/presence";
import { useQuestStore } from "../state/quest.store";
import { bookNow, chapterOf } from "./quests/books";
import { awayBuilder, type BuiltAway } from "./world-ready";
import { useFounderStore } from "../state/founder.store";
import { type GeneratorId, setOutputClock, useGeneratorStore } from "../state/generators.store";
import { MANGER_TICK_INTERVAL, useInnovationStore } from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { usePauseStore } from "../state/pause.store";
import { useSessionStore } from "../state/session.store";
import { useCalendarStore } from "../state/calendar.store";
import { useValuationStore } from "../state/valuation.store";

/** Hard cap on credited offline time (full credit up to here, nothing beyond). */
export const OFFLINE_CAP_MS = 2 * 24 * 60 * 60 * 1000; // 2 days
/** Below this, don't bother crediting or showing the popup. */
export const MIN_OFFLINE_MS = 10 * 1000; // 10 seconds
/** Below this the time away is credited quietly: no welcome-back dialog for a reload. */
export const WELCOME_BACK_MS = 60 * 1000;
/** Cap on simulation chunks — bounds load cost; sets auto-buy compounding granularity. */
const MAX_STEPS = 1000;

export type OfflineSummary = {
  /** Real (uncapped) time away, for display. */
  elapsedMs: number;
  /** Whether time away exceeded the cap (so only part was credited). */
  wasCapped: boolean;
  /** Money earned, less what auto-hiring spent. */
  money: Decimal;
  /** What the sites, roads and lines being built took of it, or gave back. @see awayWorks */
  building: Decimal;
  /** What was built meanwhile, and what is still going up. */
  built: BuiltAway;
  innovation: Decimal;
  valuation: Decimal;
  /** Percentage points the AI singularity advanced (ominous, not a "gain"). */
  aiSingularity: number;
  /** Employees auto-bought during the absence, per generator. */
  hires: Record<GeneratorId, number>;
  /** The arc's chapter the AI is waiting for you at, if one is due. @see chapterWaiting */
  chapter: { number: number; title: string } | null;
};

/**
 * THE CHAPTER WAITING FOR YOU: the one asked already, or the first unanswered
 * one the meter has reached, in this generation's book. The away hold
 * stops the meter at it. @see holdWhileAway, useQuestStore.step
 */
export function chapterWaiting(meter: number): OfflineSummary["chapter"] {
  const q = useQuestStore.getState(), chapters = bookNow().chapters;
  const c = q.offer?.kind === "chapter"
    ? chapterOf(q.offer.id)
    : chapters.find((x) => !(x.id in q.chapters) && meter >= (x.at ?? stageFrom(x.stage)));
  return c ? { number: c.number, title: c.title } : null;
}
setChapterReader((value) => chapterWaiting(value) !== null);

const countsByGenerator = (): Record<GeneratorId, number> => {
  const out: Record<GeneratorId, number> = {
    intern: 0,
    vibe_coder: 0,
    "10x_dev": 0,
  };
  for (const g of useGeneratorStore.getState().generators) out[g.id] = g.amount;
  return out;
};

/**
 * Credit progression for time the player was away and return a summary for the
 * "while you were away" popup, or null if there's nothing to show.
 *
 * Runs the REAL game tick (`tickGenerators` + `tickManagers`) forward in chunks
 * over the capped elapsed time — so offline earnings, auto-buy (compounding as
 * hires fund more hires), managers and satisfaction all advance exactly as they
 * would live. No efficiency fudge: full credit up to {@link OFFLINE_CAP_MS}.
 *
 * Must run once on load, BEFORE the live loop ticks, or the first live tick
 * would double-count the gap. Resets both stores' `globalLastTick` to now on the
 * way out so the live loop starts clean.
 */
export function computeOfflineProgress(
  nowMs: number = Date.now(),
  /** Asleep with the page open since then, and not shut. @see creditOpenGap */
  openSince?: number,
): OfflineSummary | null {
  // The game hasn't started until a founder is chosen — no offline before then.
  if (useFounderStore.getState().selectedFounderId == null) {
    useSessionStore.getState().touch();
    return null;
  }

  const { lastSeenAt, pausedSince } = useSessionStore.getState();
  // (With the page open, by its last tick: the presence may have been stamped again as it woke.)
  const lastSeen = openSince ?? lastSeenAt;
  // SHUT IN A PAUSE: the pause ended with the page, so nothing took it off the founding's clocks. Taken off now, once. @see shiftClocks
  if (openSince === undefined && pausedSince != null && usePauseStore.getState().since !== pausedSince) {
    useSessionStore.getState().noteAway(lastSeen - pausedSince);
    useSessionStore.setState({ pausedSince: null });
  }
  const rawElapsed = nowMs - lastSeen;
  // Guard clock skew / first run / trivially short absences.
  if (!Number.isFinite(rawElapsed) || rawElapsed < MIN_OFFLINE_MS) {
    // (The computer's clock put back since: the year goes on from where it was left.)
    if (rawElapsed < 0) useCalendarStore.getState().catchUp(lastSeen, 0, nowMs);
    // A SHORT WHILE SHUT, a reload: nothing to tell of, but the first tick pays for it. (The managers' own clock is saved.)
    else if (openSince === undefined && rawElapsed > 0 && useGeneratorStore.getState().globalLastTick > lastSeen) useGeneratorStore.setState({ globalLastTick: lastSeen });
    useSessionStore.getState().touch();
    return null;
  }

  // THE SPONSOR'S CLOCK counts play: all of the time away, past the cap too, is off it. @see termNow
  useSessionStore.getState().noteAway(rawElapsed);

  const wasCapped = rawElapsed > OFFLINE_CAP_MS;
  // Credit only up to the cap, but report the REAL time away for display.
  const creditedMs = Math.min(rawElapsed, OFFLINE_CAP_MS);
  const totalSec = creditedMs / 1000;

  const money0 = useMoneyStore.getState().money;
  const innovation0 = useInnovationStore.getState().innovation;
  const valuation0 = useValuationStore.getState().valuation;
  const aiSingularity0 = useAiSingularityStore.getState().value;
  const counts0 = countsByGenerator();

  // Replay in equal chunks. chunkMs stays >= 1000ms (the tick's minimum
  // interval) because numChunks never exceeds floor(totalSec) and totalSec >= 60.
  const numChunks = Math.min(MAX_STEPS, Math.max(1, Math.floor(totalSec)));
  const chunkMs = creditedMs / numChunks;
  // THE AI, AWAY, gets as far as the next quest step and waits there for you:
  // the agents' push and a training run finished meanwhile alike. @see holdWhileAway
  // And never past the Lattice's hold unless it is charged: the map that says so is not up yet. @see awayHoldFrom
  // (Nor from a chapter it waits at already. @see awayStopFrom)
  holdWhileAway(awayStopFrom(aiSingularity0));
  // (What a chunk leaves over of a manager's tick goes into the next chunk: the managers count whole ticks.)
  let managersOwed = 0;
  // AND THE SEAPORTS, at the rate they were earning when the map last ran:
  // boats only move while it does, but the trade goes on. @see portIncomePerSecond
  const portRate = useSessionStore.getState().portIncomePerSecond;
  // AND WHAT IS BEING BUILT, a stretch at a time beside the income: its loads are bought with the night's money as it
  // comes, and each is paid for once. @see awayWorks
  const works = awayBuilder(lastSeen);
  let building = new Decimal(0);
  const build = (until: number, seconds?: number) => {
    if (!works) return;
    const had = useMoneyStore.getState().money;
    works.step(until, seconds);
    building = building.add(had.sub(useMoneyStore.getState().money));
  };
  // (What stood still in a tab hidden before it was shut, first: that time is paid already.)
  build(lastSeen);
  try {
    for (let i = 0; i < numChunks; i++) {
      const t = Date.now();
      build(nowMs - creditedMs + (i + 1) * chunkMs, chunkMs / 1000);
      if (Number.isFinite(portRate) && portRate > 0) useMoneyStore.getState().increaseMoney(portRate * (chunkMs / 1000));
      // (Each chunk at its own hour of the absence, taken at its middle: that minute's dice, its day or its night.)
      setOutputClock(nowMs - creditedMs + (i + 0.5) * chunkMs);
      useGeneratorStore.setState({ globalLastTick: t - chunkMs });
      useInnovationStore.setState({ globalLastTick: t - chunkMs - managersOwed });
      useGeneratorStore.getState().tickGenerators();
      useInnovationStore.getState().tickManagers();
      managersOwed = Math.min(MANGER_TICK_INTERVAL, Math.max(0, t - useInnovationStore.getState().globalLastTick));
    }
  } finally {
    setOutputClock(null);
    holdWhileAway(null);
  }

  const built = works?.done() ?? { opened: [], under: [], others: 0 };
  // AND THE YEAR, by the time credited and no more: a long absence is not a jump of years. @see useCalendarStore
  useCalendarStore.getState().catchUp(lastSeen, creditedMs, nowMs);

  // Start the live loop fresh from now (also folds the previously-uncapped
  // manager catch-up into this capped sim).
  const after = Date.now();
  useGeneratorStore.setState({ globalLastTick: after });
  useInnovationStore.setState({ globalLastTick: after });
  useSessionStore.getState().touch();

  const counts1 = countsByGenerator();
  // (What the works took is its own figure: this is what came in.)
  const money = useMoneyStore.getState().money.sub(money0).add(building);
  const innovation = useInnovationStore.getState().innovation.sub(innovation0);
  const valuation = useValuationStore.getState().valuation.sub(valuation0);
  const aiSingularity = useAiSingularityStore.getState().value - aiSingularity0;
  const hires: Record<GeneratorId, number> = {
    intern: counts1.intern - counts0.intern,
    vibe_coder: counts1.vibe_coder - counts0.vibe_coder,
    "10x_dev": counts1["10x_dev"] - counts0["10x_dev"],
  };

  const gainedNothing =
    money.lte(0) &&
    building.eq(0) &&
    built.opened.length + built.under.length + built.others === 0 &&
    innovation.lte(0) &&
    valuation.lte(0) &&
    aiSingularity <= 0 &&
    hires.intern === 0 &&
    hires.vibe_coder === 0 &&
    hires["10x_dev"] === 0;
  if (gainedNothing) return null;

  return {
    elapsedMs: rawElapsed,
    wasCapped,
    money,
    innovation,
    valuation,
    aiSingularity,
    hires,
    building,
    built,
    chapter: chapterWaiting(liveMeter()),
  };
}

/** A gap this long with the page open is a sleep, told as time away is. Well over the minute a browser leaves between a hidden tab's ticks. */
export const OPEN_GAP_MS = 5 * 60 * 1000;

/** THE MACHINE ASLEEP with the page open: the gap since the last tick played, and told, as time away with it shut. Null for any less. */
export function creditOpenGap(nowMs: number = Date.now()): OfflineSummary | null {
  const last = useGeneratorStore.getState().globalLastTick;
  if (nowMs - last < OPEN_GAP_MS) return null;
  const told = computeOfflineProgress(nowMs, last);
  // (Asleep in a hidden tab: this much of its time is built in, and not again when it is seen. @see seenAgain)
  hiddenWorked(nowMs);
  return told;
}

/** TWO ABSENCES TOLD AS ONE: a second come before the first was read, added to it. What is waiting now is the second's. */
export function togetherAway(first: OfflineSummary | null, then: OfflineSummary): OfflineSummary {
  if (!first) return then;
  const ids = Object.keys(then.hires) as GeneratorId[];
  return {
    elapsedMs: first.elapsedMs + then.elapsedMs,
    wasCapped: first.wasCapped || then.wasCapped,
    money: first.money.add(then.money),
    building: first.building.add(then.building),
    built: { opened: [...first.built.opened, ...then.built.opened], under: then.built.under, others: first.built.others + then.built.others },
    innovation: first.innovation.add(then.innovation),
    valuation: first.valuation.add(then.valuation),
    aiSingularity: first.aiSingularity + then.aiSingularity,
    hires: Object.fromEntries(ids.map((id) => [id, first.hires[id] + then.hires[id]])) as Record<GeneratorId, number>,
    chapter: then.chapter,
  };
}
