// First, before any store reads the save: a fixture session works on a copy. @see fixture-sandbox
import './fixture-sandbox'
// And before any store writes it: one tab has the save. @see tab-lock
import { claimSave } from './state/tab-lock'
// A chunk gone from the site since this tab was opened. @see stale-build
import { installStaleBuild } from './stale-build'
installStaleBuild()
// `?hitches`, in deployed builds too: every timer and frame callback timed, by where it came from. @see hitches
import { installHitches } from './hitches'
if (new URLSearchParams(window.location.search).has('hitches')) installHitches()
// The GPU's device, asked for now and not when the map's canvas mounts: it is seconds on Windows. @see openDevice
import { openDevice } from './world/render/device'
if (!new URLSearchParams(window.location.search).has('webgl')) void openDevice()
import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// The console's tokens, before anything is drawn. @see installTheme
import { installTheme } from './ui/theme/install'
installTheme()
// The player's scale for the interface, before anything measures it. @see installScale
import { installScale } from './ui/scale'
installScale()
// …and the AI's colour over them, kept to where it stands. @see installAiColour
import { installAiColour } from './ui/theme/install-ai'
installAiColour()
// The music, from the first gesture, on every route. @see installMusic
import { installMusic } from './audio/music'
installMusic()
// …and the game's own sounds. @see installSound
import { installSound } from './audio/install-sound'
installSound()
import { useFounderStore } from './state/founder.store'
import { loadCompanyMap } from './world/play/company-map-loader'
import { ErrorScreen } from './ui/console/error-screen'
import { primeSaves } from './world/io/save-store'
import { Home } from './home/home.tsx'
import { loadGame } from './home/load-game'
import { homePassed, opensOnHome } from './home/home-route'

const isWorldV2 = new URLSearchParams(window.location.search).get('world') === '1'

// Every route inside the error screen: a crash shows what happened, not a white page. @see ErrorScreen
const mount = (node: ReactNode) =>
  createRoot(document.getElementById('root')!).render(<StrictMode><ErrorScreen>{node}</ErrorScreen></StrictMode>)

/**
 * THE GAME, in the one tab that has its save: what it waits for, and then what it shows. Any other says where it is
 * open. (Its code is fetched meanwhile; the maps are not read, for the first read may move an old save.) @see claimSave
 */
const mountGame = (node: () => ReactNode, first: () => Promise<unknown>) => {
  // (Asked for again while the connection is down, a few seconds apart; then the error is shown.)
  const fetched = async () => {
    for (let k = 1; ; k++) {
      try { return await first() } catch (e) {
        if (k >= 8) { console.error('The game could not be loaded:', e); const Failed = (): never => { throw e }; mount(<Failed />); return await new Promise<never>(() => {}) }
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
  }
  const ready = fetched()
  void claimSave().then((mine) => (mine
    ? Promise.all([ready, primeSaves()]).then(() => mount(node()))
    : import('./molecules/elsewhere-screen.tsx').then(({ ElsewhereScreen }) => mount(<ElsewhereScreen />))))
}

// The editor's route is loaded with `.then` rather than a top-level `await`,
// which is what it used to use. TLA is not in the build's target — es2021,
// chrome105, safari15 — so esbuild refused to transpile the entry and `npm run
// build` failed on it, while `vite dev` was perfectly happy because dev serves
// modules untranspiled. Nothing here needs to block the module's evaluation:
// the import's only job is to hand back a component to mount.
//
// THE SAVED MAPS ARE READ FIRST, on every route that can show one: they are in
// IndexedDB, which answers later, and the map loads in its first render. It
// never rejects. @see primeSaves
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('uikit')) {
  // The console's kit on its own: every piece, both themes, any stage. @see KitGallery
  void import('./ui/console/gallery.tsx').then(({ KitGallery }) => mount(<KitGallery />))
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('questkit')) {
  // The AI's console kit on its own, light and dark. @see QuestGallery
  void import('./quest-ui/gallery.tsx').then(({ QuestGallery }) => mount(<QuestGallery />))
} else if (isWorldV2) {
  // The world editor, a separate route. A dynamic import keeps it out of
  // the game's bundle.
  void Promise.all([import('./world/world-editor.tsx'), primeSaves()]).then(([{ WorldEditor }]) => mount(<WorldEditor />))
} else if (new URLSearchParams(window.location.search).has('fixture')) {
  // A fixture opened in the game: its company, seeded in the copy. @see seedFixtureCompany
  void Promise.all([import('./world/debug/fixture-company.ts'), loadGame(), primeSaves()]).then(([{ seedFixtureCompany }, { default: App }]) => {
    seedFixtureCompany()
    mount(<App />)
  })
} else if (opensOnHome(window.location.search, homePassed())) {
  // A FRESH OPEN lands on home: continue, a new game, or the creative map — and home does not wait for the game's
  // code, which is fetched behind it. @see HomeScreen, loadGame
  mountGame(() => <Home />, () => Promise.resolve())
} else if (useFounderStore.getState().selectedFounderId != null) {
  // A COMPANY ALREADY FOUNDED opens on its map: the map's chunk first, so it is drawn with the first render and
  // not held behind a suspense that React keeps back a third of a second. @see CompanyMap
  // (Inside home's wrapper, entered: "Main menu" then shows home over the game, with no load. @see Home)
  mountGame(() => <Home entered />, () => Promise.all([loadCompanyMap().catch(() => {}), loadGame()]))
} else {
  mountGame(() => <Home entered />, loadGame)
}
