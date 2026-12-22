import { isPhone } from "./hooks/use-phone";
import { useAiSingularityStore } from "./state/ai-singularity.store";
import { Num, Segmented } from "./ui/console";
import { FloatingTree } from "@floating-ui/react";
import { Suspense, useEffect, useRef, useState } from "react";
import { evaluateAchievements } from "./game/achievements.engine";
import {
  computeOfflineProgress,
  WELCOME_BACK_MS,
  type OfflineSummary,
} from "./game/offline-progress";
import { useCompareVersion } from "./hooks/use-compare-version";
import { AscensionCard } from "./molecules/ascension-card";
import { NegotiationScreen } from "./molecules/negotiation-screen";
import { DevDrawer } from "./molecules/dev-panel";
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
import { installPauseClocks } from "./game/pause-clocks";

// What a pause must hold that runs by the wall clock. @see installPauseClocks
installPauseClocks();



const useDynamicTitle = (interval = 1000) => {
  useEffect(() => {
    const id = setInterval(() => {
      document.title = `Startup Idle ${formatCurrency(
        useMoneyStore.getState().money,
        {
          exponentBreakpoint: 1e3,
          decimals: 0,
        },
      )}`;
    }, interval);

    return () => clearInterval(id);
  }, [interval]);
};

/**
 * THE PHONE'S COUNTS: money (a tap earns), innovation, the AI. Their own component, as they change several times a
 * second: read in App, they had the whole game drawn again with them, the desktop's too.
 */
function PhoneCounts() {
  const money = useMoneyStore((s) => s.money);
  const increaseMoney = useMoneyStore((s) => s.increaseMoney);
  const innovation = useInnovationStore((s) => s.innovation);
  const aiValue = useAiSingularityStore((s) => s.value);
  const getMoneyPerSecond = useGeneratorStore((s) => s.getMoneyPerSecond);
  const mps = getMoneyPerSecond();
  return (
    <>
      <button type="button" className="shrink-0 cursor-pointer text-left" onClick={() => increaseMoney(Math.max(mps / 10, 1))}>
        <Num role="money" className="block font-display text-base leading-tight">{formatCurrency(money)}</Num>
        <span className="block text-[11px] text-fg-muted">{formatCurrency(mps)}/s</span>
      </button>
      {innovation.gte(1) && (
        <Num role="innovation" className="shrink-0 font-display text-sm">I {formatCurrency(innovation, { showDollarSign: false })}</Num>
      )}
      {aiValue > 0 && <Num role="ai" className="shrink-0 font-display text-sm">AI {aiValue.toFixed(0)}%</Num>}
    </>
  );
}

function App() {
  useCompareVersion();
  const lastAchievementEvalRef = useRef(0);

  const founderId = useFounderStore((state) => state.selectedFounderId);

  const [offlineSummary, setOfflineSummary] = useState<OfflineSummary | null>(
    null,
  );

  const isMobile = isPhone();
  const [phoneTab, setPhoneTab] = useState<"map" | "company">("map");
  // SENT FROM THE MAP to show the company's side — a project's gate, say, whose
  // upgrade is bought on the Employees tab. @see showUpgrades
  useEffect(() => {
    const show = () => setPhoneTab("company");
    window.addEventListener("startup:show-company", show);
    return () => window.removeEventListener("startup:show-company", show);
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
    const touch = () => useSessionStore.getState().touch();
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
      // PAUSED: nothing earned, and the clocks kept at now, so the pause is not paid out after. @see usePauseStore
      if (isPaused()) {
        const now = Date.now();
        useGeneratorStore.setState({ globalLastTick: now });
        useInnovationStore.setState({ globalLastTick: now });
        return;
      }
      useGeneratorStore.getState().tickGenerators();
      useInnovationStore.getState().tickManagers();
      const now = Date.now();
      if (now - lastAchievementEvalRef.current >= 1000) {
        lastAchievementEvalRef.current = now;
        evaluateAchievements();
      }
    }, 16);
    return () => clearInterval(id);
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
            {/* THE HUD, ONE ROW: settings, money (a tap earns), innovation, the AI; then Map or Company. */}
            <header className="relative flex items-center gap-2 border-b border-line-quiet bg-surface-1 px-2 py-1">
              <SettingsPopover className="h-9 w-9 border-none p-1" />
              <WikiButton className="h-9 w-9" />
              <MusicPlayer className="h-9 w-9" />
              <PhoneCounts />
              <span className="flex-1" />
              <Segmented label="Show" value={phoneTab} onChange={setPhoneTab}
                options={[{ value: "map", label: "Map" }, { value: "company", label: "Company" }]} />
            </header>
            <div className="relative min-h-0 flex-1">
              <div className={`absolute inset-0 ${phoneTab === "map" ? "" : "invisible"}`}>
                <Suspense fallback={null}>
                  <CompanyMap hidden={phoneTab !== "map"} />
                </Suspense>
              </div>
              {/* THE COMPANY: the sidebar, its panels the screen's width. @see Sidebar */}
              {phoneTab === "company" && <Sidebar className="absolute inset-0" />}
            </div>
            {/* THE ASCENSION, on a phone too: both whole-screen. @see AscensionCard, NegotiationScreen */}
            <AscensionCard />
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

                <AscensionCard />
                <NegotiationScreen />
              </div>
            </div>

            {/* SIDEBAR */}
            <Sidebar className="h-full min-h-0 min-w-0 max-w-1/3 flex-1 overflow-hidden" />
          </div>
        )}
      </SellTransitionProvider>
    </FloatingTree>
  );
}

export default App;
