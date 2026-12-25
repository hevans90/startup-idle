/**
 * HOME, AND THE GAME BEHIND IT. On a fresh open the game is not mounted until it is entered, so its clocks and the
 * time away wait for that; a company's map is fetched while home is up, and waited for on Continue, as a load
 * straight into it waits.
 *
 * ONCE ENTERED, THE GAME STAYS: "Main menu" puts home over it, the game paused and out of reach beneath, and
 * Continue takes home away again — no load either way, no map built twice. A new game from there is the settings'
 * reset, done where the game stands. @see HomeScreen, CompanyMap, goHome, usePauseStore
 */
import { Suspense, lazy, useEffect, useState } from "react";

import { HomeScreen } from "../molecules/home-screen";
import { useFounderStore } from "../state/founder.store";
import { usePauseStore } from "../state/pause.store";
import { loadCompanyMap } from "../world/play/company-map-loader";
import { FOLLOWED_AFTER, FOLLOWED_MEMO, followsIntoGame } from "./breaches";
import { onHomeAsked, passHome, savedGame } from "./home-route";
import { loadGame } from "./load-game";

// (Fetched apart from home, and behind it. @see loadGame)
const App = lazy(loadGame);

export function Home({ entered = false }: {
  /** Straight into the game: a reload of a tab already through home, or `?play`. Home is still a press away. */
  entered?: boolean;
}) {
  const [at, setAt] = useState<"home" | "game">(entered ? "game" : "home");
  // The game, once mounted, is never unmounted by home.
  const [mounted, setMounted] = useState(entered);
  const [save, setSave] = useState(savedGame);
  // Each visit to home is a new screen: its tagline, its quiet before the first haunting, its presses.
  const [visit, setVisit] = useState(0);
  const [map] = useState(() => (!entered && useFounderStore.getState().selectedFounderId != null ? loadCompanyMap().catch(() => {}) : null));

  // The game's code, asked for once home has been drawn: behind it, not before it.
  useEffect(() => {
    if (entered) return;
    const id = window.setTimeout(() => void loadGame(), 300);
    return () => window.clearTimeout(id);
  }, [entered]);

  // "MAIN MENU", from the game: home over it, with the game as it stands now to continue.
  useEffect(() => onHomeAsked(() => { setSave(savedGame()); setVisit((v) => v + 1); setAt("home"); }), []);

  // THE GAME BENEATH HOME STANDS STILL: nothing earned, nothing built, no clock run down while the menu is up.
  useEffect(() => {
    if (at !== "home" || !mounted) return;
    usePauseStore.getState().hold("home");
    return () => usePauseStore.getState().release("home");
  }, [at, mounted]);

  const enter = () => {
    passHome(); setMounted(true); setAt("game");
    // (What was behind the wall, once it is out, is in the game too: said once, in the game's own messages.)
    if (followsIntoGame()) window.setTimeout(() => void import("../state/comms.store").then(({ useCommsStore }) => useCommsStore.getState().push({ kind: "report", from: "ai", title: FOLLOWED_MEMO.title, text: FOLLOWED_MEMO.text, lines: [...FOLLOWED_MEMO.lines], sticky: true })), FOLLOWED_AFTER * 1000);
  };
  return (
    <>
      {mounted && (
        // Out of reach while home is up: no click, no focus, not read out.
        <div className="h-full w-full" inert={at === "home"}>
          <Suspense fallback={null}><App /></Suspense>
        </div>
      )}
      {at === "home" && (
        <div className="fixed inset-0 z-[500]">
          <HomeScreen key={visit} save={save}
            onContinue={() => { if (mounted) enter(); else return Promise.all([loadGame(), map]).then(enter); }}
            // Everything, the founder and the company's map too: the game then opens on founding. (The wipe is the
            // game's own code, and comes with it.) @see resetAllGameStores
            onNew={() => {
              return Promise.all([loadGame(), save ? import("../simulation/reset-game-stores") : null]).then(([, wipe]) => { wipe?.resetAllGameStores(); enter(); });
            }} />
        </div>
      )}
    </>
  );
}
