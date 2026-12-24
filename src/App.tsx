import { usePhone } from "./hooks/use-phone";
import { useAiSingularityStore } from "./state/ai-singularity.store";
import { Num, Segmented } from "./ui/console";
import { FloatingTree } from "@floating-ui/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { evaluateAchievements } from "./game/achievements.engine";
import {
  computeOfflineProgress,
  creditOpenGap,
  togetherAway,
  WELCOME_BACK_MS,
  type OfflineSummary,
} from "./game/offline-progress";
import { useCompareVersion } from "./hooks/use-compare-version";
import { AscensionCard } from "./molecules/ascension-card";
import { NegotiationScreen } from "./molecules/negotiation-screen";
import { DevDrawer } from "./molecules/dev-panel";
import { FounderBadge } from "./molecules/founder-badge";
import { FounderSelect } from "./molecules/founder-select";
import { FpsCounter } from "./molecules/fps-counter";
import { GameStageTicker } from "./molecules/game-stage-ticker";
import { OfflineSummaryModal } from "./molecules/offline-summary";
import { whenWorldReady } from "./game/world-ready";
import { onFixture } from "./fixture-sandbox";
import { SellTransitionProvider } from "./molecules/sell-transition";
/** The company's map, in its own chunk. @see CompanyMap */
import { CompanyMap } from "./world/play/company-map-loader";
import { MusicPlayer } from "./molecules/music-player";
import { SettingsPopover } from "./molecules/settings-popover";
import { Sidebar } from "./molecules/sidebar";
import { Toolbar } from "./molecules/toolbar";
import { useFounderStore } from "./state/founder.store";
import { useGeneratorStore } from "./state/generators.store";
import { useInnovationStore } from "./state/innovation.store";
import { useMoneyStore } from "./state/money.store";
import { useSessionStore } from "./state/session.store";
import { useThemeStore } from "./state/theme.store";
import { useGlobalSettingsStore } from "./state/global-settings.store";
import { listen, setLevel, setMix } from "./audio/sound";
import { formatCurrency } from "./utils/money-utils";
import { NoticeToast } from "./ui/comms/notice-toast";
import { isPaused } from "./state/pause.store";
import { TutorialTip } from "./ui/tutorial/tutorial-tip";
import { WikiButton } from "./ui/wiki/wiki-button";
import { WikiRoot } from "./ui/wiki/wiki-root";
import { installPauseClocks, settleMapAway, wakeMapClocks } from "./game/pause-clocks";
import { installPresence, noteTick, sleptReading } from "./state/presence";
import { keepTown } from "./world/events/keep";

/** What waits for an answer, under the phone's company tab. In a chunk of its own, as the map's cards are. @see CommsAsks */
const CommsAsks = lazy(() => import("./ui/comms/comms-asks"));

// What a pause must hold that runs by the wall clock. @see installPauseClocks
installPauseClocks();
// And whether anybody is at it. @see unattended
installPresence();



const useDynamicTitle = (interval = 1000) => {
  useEffect(() => {
    const id = setInterval(() => {
      // (As the counter has it, to the dollar: "$2,505", "$1.25e+9".)
      document.title = `Startup Idle ${formatCurrency(useMoneyStore.getState().money.floor())}`;
    }, interval);

    return () => clearInterval(id);
  }, [interval]);
};

/**
 * THE PHONE'S MONEY (a tap earns), in the room the header's buttons and switch leave it. Its own component, as is
 * `PhoneMeters`: they change several times a second, and read in App had the whole game drawn again with them, the
 * desktop's too.
 */
function PhoneMoney() {
  const money = useMoneyStore((s) => s.money);
  const increaseMoney = useMoneyStore((s) => s.increaseMoney);
  const getMoneyPerSecond = useGeneratorStore((s) => s.getMoneyPerSecond);
  const mps = getMoneyPerSecond();
  return (
    <button type="button" data-hint="counter-money" className="min-w-0 flex-1 cursor-pointer text-left @max-[22.4rem]:order-last @max-[22.4rem]:flex @max-[22.4rem]:basis-full @max-[22.4rem]:items-baseline @max-[22.4rem]:gap-2" onClick={() => increaseMoney(Math.max(mps / 10, 1))}>
      <Num role="money" className="block truncate font-display text-base leading-tight">{formatCurrency(money)}</Num>
      <span className="block truncate text-[0.6875rem] text-fg-muted">{formatCurrency(mps)}/s</span>
    </button>
  );
}

/** INNOVATION AND THE AI, on a line of their own under the phone's money, once there is any; and the sponsor's goal, from the founding. */
function PhoneMeters() {
  const innovation = useInnovationStore((s) => s.innovation);
  const aiValue = useAiSingularityStore((s) => s.value);
  const some = innovation.gte(0.01);
  return (
    <div className="flex items-center gap-4 px-2 pt-0.5 leading-tight">
      {some && (
        <span data-hint="counter-innovation" className="flex min-w-0"><Num role="innovation" className="min-w-0 truncate font-display text-sm">I {formatCurrency(innovation, { showDollarSign: false })}</Num></span>
      )}
      {aiValue > 0 && <Num role="ai" className="shrink-0 font-display text-sm">AI {aiValue.toFixed(0)}%</Num>}
      {/* THE FOUNDER, by icon, and how far the goal is: their perks, the term sheet and its clock, on a tap. */}
      <FounderBadge className="ml-auto min-w-0 px-2 py-0" />
    </div>
  );
}

function App() {
  useCompareVersion();
  const lastAchievementEvalRef = useRef(0);

  const founderId = useFounderStore((state) => state.selectedFounderId);

  const [offlineSummary, setOfflineSummary] = useState<OfflineSummary | null>(
    null,
  );

  const isMobile = usePhone();
  const [phoneTab, setPhoneTab] = useState<"map" | "company">("map");
  // SENT FROM THE MAP to show the company's side — a project's gate, say, whose
  // upgrade is bought on the Employees tab — and from there to the map, for
  // "Show me". @see showUpgrades, showMe
  useEffect(() => {
    const company = () => setPhoneTab("company"), map = () => setPhoneTab("map");
    window.addEventListener("startup:show-company", company);
    window.addEventListener("startup:show-map", map);
    return () => {
      window.removeEventListener("startup:show-company", company);
      window.removeEventListener("startup:show-map", map);
    };
  }, []);

  const theme = useThemeStore((s) => s.theme);

  useDynamicTitle();

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [theme]);

  // Credit offline progression once, BEFORE the live loop starts ticking (it
  // resets globalLastTick to now, so the first live tick can't double-count)
  // — and, with a company, once its map is up, so the time away is played by
  // the town's rules: its beds, wonders, labs and who is away. @see whenWorldReady
  const [offlineDone, setOfflineDone] = useState(false);
  useEffect(() => {
    const run = () => {
      const summary = computeOfflineProgress();
      // A QUIET LOAD: the dialog only after real time away, never on a fixture.
      if (summary && summary.elapsedMs >= WELCOME_BACK_MS && !onFixture()) setOfflineSummary(summary);
      setOfflineDone(true);
    };
    if (useFounderStore.getState().selectedFounderId == null) { run(); return; }
    return whenWorldReady(run, 8000);
  }, []);

  // Mark presence so the next visit can measure time away: periodically and
  // whenever the tab is hidden/closed (the most reliable last-write before exit).
  useEffect(() => {
    // Not before the time away is credited: a touch would erase it.
    if (!offlineDone) return;
    // (And the town's troubles as they stand, so that a reload is no cure for them. @see keepTown, settleMapAway)
    const touch = () => { useSessionStore.getState().touch(); wakeMapClocks(); settleMapAway(); keepTown(); };
    const id = setInterval(touch, 5000);
    const onHide = () => {
      if (document.visibilityState === "hidden") touch();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", touch);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", touch);
    };
  }, [offlineDone]);

  // SOUND: started on the first gesture, buttons click, and the level kept to the player's settings. @see audio/sound
  useEffect(() => {
    const stop = listen();
    const apply = () => {
      const g = useGlobalSettingsStore.getState();
      setLevel(g.volume, g.muted);
      // Each bus's share, and ticks only when asked for and the console is not calm. @see setMix
      setMix({ effects: g.effects, interface: g.interface, ambience: g.ambience, ticks: g.ticks && g.motion !== "calm" });
    };
    apply();
    const unsub = useGlobalSettingsStore.subscribe(apply);
    return () => { stop(); unsub(); };
  }, []);

  useEffect(() => {
    if (founderId == null || !offlineDone) return;

    // Grant any already-met achievements (e.g. from a loaded save) immediately
    // rather than waiting for the first throttled tick — in one report, not a toast each.
    lastAchievementEvalRef.current = Date.now();
    evaluateAchievements(undefined, { batch: true });

    const id = setInterval(() => {
      // (Asleep over something being read, it was not a pause but time away. @see sleptReading)
      sleptReading();
      noteTick();
      // PAUSED: nothing earned, and the clocks kept at now, so the pause is not paid out after. @see usePauseStore
      if (isPaused()) {
        const now = Date.now();
        useGeneratorStore.setState({ globalLastTick: now });
        useInnovationStore.setState({ globalLastTick: now });
        return;
      }
      // ASLEEP WITH THE PAGE OPEN: played and told as time away with it shut. @see creditOpenGap
      wakeMapClocks();
      const slept = creditOpenGap();
      // (One still unread, from an earlier sleep, is added to. @see togetherAway)
      if (slept && !onFixture()) setOfflineSummary((unread) => togetherAway(unread, slept));
      useGeneratorStore.getState().tickGenerators();
      useInnovationStore.getState().tickManagers();
      const now = Date.now();
      if (now - lastAchievementEvalRef.current >= 1000) {
        lastAchievementEvalRef.current = now;
        evaluateAchievements();
      }
    }, 16);
    return () => { clearInterval(id); noteTick(null); };
  }, [founderId, offlineDone]);

  return (
    <FloatingTree>
      {/* COMMS' NOTICES: a refusal, by the pointer. @see NoticeToast */}
      <NoticeToast />
      {/* THE TUTORIAL: each system explained the first time it is met, the game paused. @see TutorialTip */}
      <TutorialTip />
      {/* THE WIKI: every system, from the game's own numbers; opened from anywhere. @see WikiRoot */}
      <WikiRoot />
      {/* THE FRAME RATE, bottom right, by the setting or ?fps. @see FpsCounter */}
      <FpsCounter />

      {offlineSummary && (
        <OfflineSummaryModal
          summary={offlineSummary}
          onClose={() => setOfflineSummary(null)}
        />
      )}

      <SellTransitionProvider>
        {founderId == null ? (
          <FounderSelect />
        ) : isMobile ? (
          // THE PHONE: the map and the company, a tab each. The map stays
          // mounted on the other tab, so its gates — beds, projects, the
          // commute — hold on a phone as on a desktop. @see useFoundWorld
          <div className="flex h-full w-full flex-col bg-surface-0 text-fg">
            {/* THE HUD: settings, the wiki, music, money (a tap earns), then Map or Company, which never gives way;
                under them, innovation and the AI. (On 360 px: 16 of padding, 108 of buttons, 16 of gaps and about 108
                of switch leave the money 112, and "$9,999,999.9", its longest, is 104. Narrower than that — a small phone, or
                the interface made larger — the money has a line of its own.) */}
            <header className="@container relative border-b border-line-quiet bg-surface-1 py-1">
              <div className="flex items-center gap-2 px-2 @max-[22.4rem]:flex-wrap @max-[22.4rem]:justify-between @max-[22.4rem]:gap-y-0">
                <div className="flex shrink-0">
                  <SettingsPopover className="h-9 w-9 border-none p-1" />
                  <WikiButton className="h-9 w-9" />
                  <MusicPlayer className="h-9 w-9" />
                </div>
                <PhoneMoney />
                <div className="flex shrink-0">
                  <Segmented label="Show" value={phoneTab} onChange={setPhoneTab}
                    options={[{ value: "map", label: "Map" }, { value: "company", label: "Company" }]} />
                </div>
              </div>
              <PhoneMeters />
            </header>
            <div className="relative min-h-0 flex-1">
              <div className={`absolute inset-0 ${phoneTab === "map" ? "" : "invisible"}`}>
                <Suspense fallback={null}>
                  <CompanyMap hidden={phoneTab !== "map"} />
                </Suspense>
              </div>
              {/* THE COMPANY: the sidebar, its panels the screen's width. @see Sidebar */}
              {phoneTab === "company" && (
                <div className="absolute inset-0 flex flex-col">
                  <Sidebar className="min-h-0 flex-1" />
                  {/* WHAT WAITS FOR AN ANSWER, here as on the map: under the lists, so none of them moves. @see CommsAsks */}
                  <Suspense fallback={null}><CommsAsks /></Suspense>
                </div>
              )}
            </div>
            {/* THE TALK, on a phone too: the whole screen. @see NegotiationScreen */}
            <NegotiationScreen />
          </div>
        ) : (
          <div className="flex h-full min-h-0 w-full">
            {/* LEFT PANEL */}
            <div className="relative flex h-full min-h-0 w-2/3 flex-col items-center">
              <Toolbar />

              <GameStageTicker className="absolute top-12 left-0 right-0 z-20" />

              <div className="relative min-h-0 w-full flex-1 basis-0 overflow-hidden">
                {/* THE COMPANY'S MAP, where the old procedural city was: its
                    own town, built on under the game's rules. Loaded lazily —
                    the map engine is most of the bundle. @see CompanyMap */}
                <div className="absolute inset-0 z-0 min-h-0">
                  <Suspense fallback={null}>
                    <CompanyMap />
                  </Suspense>
                </div>


                {/* THE DEV DRAWER, in development: ` to open it, out of comms' way. @see DevPanel */}
                <DevDrawer />

                <NegotiationScreen />
              </div>
            </div>

            {/* SIDEBAR */}
            <Sidebar className="h-full min-h-0 min-w-0 max-w-1/3 flex-1 overflow-hidden" />
          </div>
        )}
        {/* THE ASCENSION, the whole screen, on a phone too: beside both layouts and in neither, so that a window
            narrowed, or a phone turned, in the middle of a fight does not begin it again. @see AscensionCard */}
        {founderId != null && <AscensionCard />}
      </SellTransitionProvider>
    </FloatingTree>
  );
}

export default App;
