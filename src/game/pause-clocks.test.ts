import { beforeEach, describe, expect, test } from "bun:test";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useAgentsStore } from "../state/agents.store";
import { seasonsOn, useCalendarStore } from "../state/calendar.store";
import { useFounderStore } from "../state/founder.store";
import { useGeneratorStore } from "../state/generators.store";
import { useLinkedOutStore, type Post } from "../state/linkedout.store";
import { usePauseStore } from "../state/pause.store";
import { useSessionStore } from "../state/session.store";
import { UNDO_WINDOW_MS, useWorldStore } from "../state/world.store";
import { YEAR_SECONDS } from "../world/calendar";
import { WORLD_PAGES } from "../wiki/pages/world";
import { houseWork, setHouseWork } from "../world/events/closures";
import { conditionsNow, loadConditions } from "./conditions";
import { SURGE_SECONDS } from "./culture";
import { POST_OPEN, makeApplicant } from "./linkedout";
import { computeOfflineProgress } from "./offline-progress";
import { installPauseClocks, mapPutAway, mapPutBack, seenAgain, settleMapAway, shiftClocks } from "./pause-clocks";
import { termNow } from "./term-sheets";

describe("the map put away for the Ascension", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

  test("an event under way has the time left it had when it is back: a hidden tab in it counted once, and one saved in it settled", () => {
    const t = Date.now(), MIN = 60_000;
    const event = { kind: "river-flood" as const, choices: [], title: "", text: "", where: { x: 1, y: 1 } };
    useWorldStore.getState().setEvents([
      { ...event, id: 1, phase: "warning", strikesAt: t + 45_000 },
      { ...event, id: 2, phase: "active", strikesAt: null, endsAt: t + 90_000, runsTo: t + 90_000 },
    ]);
    const left = (now: number) => useWorldStore.getState().events.map((e) => (e.strikesAt ?? e.endsAt!) - now);
    // (With the map up nothing is settled: the clocks run.)
    settleMapAway(t + MIN); mapPutBack(t + MIN);
    expect(left(t)).toEqual([45_000, 90_000]);
    mapPutAway(t);
    settleMapAway(t + 2 * MIN);
    expect(left(t + 2 * MIN)).toEqual([45_000, 90_000]);
    // Hidden for a minute of the next two.
    seenAgain(t + 2 * MIN, MIN, t + 3 * MIN);
    mapPutBack(t + 4 * MIN);
    expect(left(t + 4 * MIN)).toEqual([45_000, 90_000]);
    // Back, they run again.
    settleMapAway(t + 5 * MIN);
    expect(left(t + 5 * MIN)).toEqual([-15_000, 30_000]);
  });
});

describe("what a pause holds", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

  test("a page closed while paused loads with the calendar running, the year where it stood", async () => {
    installPauseClocks();
    const cal = () => useCalendarStore.getState();
    cal().setYear(1.5);
    cal().setRunning(true);
    usePauseStore.getState().hold("test");
    try {
      expect(cal().at).toBeNull();
      // What a reload reads: stopped, and marked as the pause's doing.
      expect(JSON.parse(localStorage.getItem("calendar")!).state).toMatchObject({ at: null, paused: true });
      await useCalendarStore.persist.rehydrate();
      expect(cal().at).not.toBeNull();
      expect(cal().paused).toBe(false);
      expect(cal().real()).toBeCloseTo(1.5, 3);
    } finally {
      usePauseStore.getState().release("test");
    }
    expect(cal().at).not.toBeNull();
  });

  test("Seasons switched off by the player stay off over a reload", async () => {
    const cal = () => useCalendarStore.getState();
    cal().setRunning(false);
    await useCalendarStore.persist.rehydrate();
    expect(cal().at).toBeNull();
    cal().setRunning(true);
  });

  test("LinkedOut's posts and applicants, the racks' dark time and the deck's surge are moved on by the time it stood still", () => {
    const t = Date.now(), ms = 11 * 60 * 1000;
    const post: Post = { id: "post_1", role: "intern", closesAt: t + POST_OPEN * 1000, nextAt: t + 60_000, left: 3 };
    const applicant = makeApplicant("intern", 3, t);
    useLinkedOutStore.setState({ posts: [post], applicants: [applicant] });
    useAgentsStore.setState({ darkUntil: t + 30_000 });
    useGeneratorStore.getState().surgeDeck(t);

    shiftClocks(ms);

    const lo = useLinkedOutStore.getState();
    expect(lo.posts[0]).toMatchObject({ closesAt: post.closesAt + ms, nextAt: post.nextAt + ms, left: 3 });
    expect(lo.applicants[0].leavesAt).toBe(applicant.leavesAt + ms);
    expect(useAgentsStore.getState().darkUntil).toBe(t + 30_000 + ms);
    expect(useGeneratorStore.getState().employeeManagement.deck.surgeUntil).toBe(t + SURGE_SECONDS * 1000 + ms);
    // The first tick after eleven minutes paused: the post still open, its applicant still waiting.
    lo.tick(t + ms + 1000, 1, 0);
    expect(useLinkedOutStore.getState().posts.length).toBe(1);
    expect(useLinkedOutStore.getState().applicants.length).toBe(1);
  });

  test("a boost, a penalty and a strike have the time left they had; one for the run stays for the run", () => {
    const t = Date.now(), ms = 11 * 60 * 1000;
    loadConditions([{ source: "boost", effects: { output: 1.2 }, until: t + 60_000 }, { source: "run", effects: { output: 1.1 }, until: null }]);
    setHouseWork([7], 0.4, t + 60_000);
    usePauseStore.getState().hold("test");
    try {
      // Read while it stands still: nothing runs out in it.
      expect(conditionsNow().map((c) => c.source)).toEqual(["boost", "run"]);
    } finally { usePauseStore.getState().release("test"); }
    shiftClocks(ms);
    expect(conditionsNow(t + ms + 30_000)).toMatchObject([{ until: t + ms + 60_000 }, { until: null }]);
    expect(houseWork(7, t + ms + 30_000)).toBe(0.4);
    expect(houseWork(7, t + ms + 61_000)).toBe(1);
    expect(conditionsNow(t + ms + 61_000).map((c) => c.source)).toEqual(["run"]);
    loadConditions([]);
  });

  test("racks never dark are not made dark", () => {
    useAgentsStore.setState({ darkUntil: 0 });
    shiftClocks(60_000);
    expect(useAgentsStore.getState().darkUntil).toBe(0);
  });
});

describe("a pause and the calendar's setting", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); installPauseClocks(); });
  const cal = () => useCalendarStore.getState();
  /** What the wiki's Seasons page says of the setting. */
  const wikiSays = () => {
    const body = WORLD_PAGES.find((p) => p.id === "seasons")!.body;
    const blocks = (typeof body === "function" ? body() : body) as { stats?: (readonly [string, string])[] }[];
    return blocks.flatMap((b) => b.stats ?? []).find(([k]) => k === "Seasons")?.[1];
  };

  test("Seasons reads on through a pause, in the setting and in the wiki; off is off", () => {
    cal().setRunning(true);
    usePauseStore.getState().hold("wiki");
    try {
      expect(cal().at).toBeNull();
      expect(seasonsOn(cal())).toBe(true);
      expect(wikiSays()).toBe("**On**");
    } finally { usePauseStore.getState().release("wiki"); }
    cal().setRunning(false);
    expect(seasonsOn(cal())).toBe(false);
    expect(wikiSays()).toMatch(/^\*\*Off\*\*/);
    cal().setRunning(true);
  });

  test("switched off during a pause, Seasons stay off when the game runs again", () => {
    cal().setRunning(true);
    usePauseStore.getState().hold("menu");
    cal().setRunning(false);
    usePauseStore.getState().release("menu");
    expect(cal().at).toBeNull();
    expect(seasonsOn(cal())).toBe(false);
    cal().setRunning(true);
  });

  test("time away worked out during a pause is credited to the year: the time credited, and no more", () => {
    const HOUR = 3600_000, year = (ms: number) => ms / (YEAR_SECONDS * 1000);
    // Away three hours, one of them credited; the tip came up two seconds after the page did.
    const now = Date.now(), lastSeen = now - 3 * HOUR;
    useCalendarStore.setState({ t0: 2, at: lastSeen - 60_000, paused: false, pausedFrom: null });
    const before = cal().real(lastSeen);
    usePauseStore.getState().hold("tutorial");
    try {
      cal().catchUp(lastSeen, HOUR, now);
      expect(cal().at).toBeNull();
      expect(cal().real()).toBeCloseTo(before + year(HOUR), 4);
    } finally { usePauseStore.getState().release("tutorial"); }
    // And it runs on from there, once the tip is closed.
    expect(cal().at).not.toBeNull();
    expect(cal().real()).toBeCloseTo(before + year(HOUR), 3);
  });

  test("with Seasons off, time away leaves the year where it is", () => {
    cal().setYear(2);
    cal().setRunning(false);
    cal().catchUp(Date.now() - 3600_000, 3600_000);
    expect(cal().real()).toBe(2);
    cal().setRunning(true);
  });
});

describe("a pause, the sponsor's clock and the undo", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

  test("the time since founding a sponsor counts is the time played", () => {
    const t = Date.now();
    useSessionStore.setState({ incorporatedAt: t - 600_000, pausedMs: 0 });
    expect(termNow().secondsIn).toBeCloseTo(600, 0);
    shiftClocks(180_000);
    expect(useSessionStore.getState().pausedMs).toBe(180_000);
    expect(termNow().secondsIn).toBeCloseTo(420, 0);
    // And while a pause stands, it stands still: read as of when it stopped.
    usePauseStore.setState({ holds: ["test"], since: t - 60_000 });
    try { expect(termNow().secondsIn).toBeCloseTo(360, 0); }
    finally { usePauseStore.setState({ holds: [], since: null }); }
    // A new company starts its own count.
    useSessionStore.getState().incorporate();
    expect(useSessionStore.getState().pausedMs).toBe(0);
  });

  test("time away is not counted: the page shut, open and asleep, or shut in a pause", () => {
    const t = Date.now(), HOUR = 3600_000;
    useFounderStore.setState({ selectedFounderId: "neet" });
    // Founded an hour of play before the page was shut, and opened again eight hours on.
    useSessionStore.setState({ incorporatedAt: t - 9 * HOUR, pausedMs: 0, lastSeenAt: t - 8 * HOUR });
    computeOfflineProgress(t);
    expect(termNow().secondsIn).toBeCloseTo(3600, 0);
    // The lid shut for two hours of them, the tab still open: one live tick takes the gap.
    useSessionStore.setState({ incorporatedAt: t - 3 * HOUR, pausedMs: 0 });
    useGeneratorStore.setState({ globalLastTick: t - 2 * HOUR });
    useGeneratorStore.getState().tickGenerators();
    expect(termNow().secondsIn).toBeCloseTo(3600, 0);
    // Paused two hours, and shut in the pause for one more: neither is play, and neither is taken off twice.
    useSessionStore.setState({ incorporatedAt: t - 4 * HOUR, pausedMs: 0, lastSeenAt: t - HOUR, pausedSince: t - 3 * HOUR });
    computeOfflineProgress(t);
    expect(termNow().secondsIn).toBeCloseTo(3600, 0);
    computeOfflineProgress(Date.now());
    expect(termNow().secondsIn).toBeCloseTo(3600, 0);
  });

  test("the while in which a build can be taken back does not run down", () => {
    const at = Date.now() - 10_000;
    useWorldStore.setState({ lastBuild: { at, refund: 15 } });
    shiftClocks(20_000);
    const lb = useWorldStore.getState().lastBuild!;
    expect(lb).toEqual({ at: at + 20_000, refund: 15 });
    expect(Date.now() - lb.at).toBeLessThan(UNDO_WINDOW_MS);
    useWorldStore.setState({ lastBuild: null });
  });
});
