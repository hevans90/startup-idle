# Saves and versioning

Everything is saved in the browser: the stores in `localStorage`, the map in IndexedDB. There is no server.

## What is saved where

- **The economy and the story** live in Zustand stores in `src/state/`. Each one that is saved uses Zustand's `persist` middleware, and its `name` is its `localStorage` key. The list is in [stores-reference.md](./stores-reference.md).
- **The map** is not a `persist` store, because it changes on every brush stroke. `src/world/io/world-save.ts` writes it explicitly, about a second after the last change (`saveSoon`) and at once on page-hide. It is kept in IndexedDB (database `startup-idle-map`, `src/world/io/save-store.ts`), read into memory before the page mounts (`primeSaves`) and written behind; a save found in `localStorage` from before is moved across. Without IndexedDB it falls back to `localStorage`. It has two slots:
  - `world-run`: the current company's map.
  - `world-map`: the editor's map (`/?world=1`).
  The format is `serializeWorld` in `src/world/io/serialize.ts`; in IndexedDB the layers are typed arrays instead of base64 (`serializeWorldBinary`), and both read. A file whose `version` is not `WORLD_FILE_VERSION` is refused; fields added later are optional on read instead of bumping the version. A map that will not load is left in storage and a new one is generated.
- **The map generator's settings** are kept under `world-gen` (`src/world/io/gen-settings.ts`), clamped to their sliders' ranges when read.

Big numbers (`Decimal`, from break_infinity.js) are written with `decimalReplacer` and read back with `decimalReviver` (`src/state/_break_infinity.decimals.ts`). Stores that hold Decimals also coerce them in their `merge`, so an old save cannot crash the first render.

## Version wipe

`CURRENT_VERSION` is in `src/state/version.store.ts` and the last version seen is saved under `game_version`. On load, `useCompareVersion` (`src/hooks/use-compare-version.ts`) compares the two. If the major or minor number differs, it clears `localStorage` except `game_version`, `theme` and `global-settings`, then calls `resetAllGameStores()`. A patch bump keeps saves. The editor's map is wiped too.

For smaller changes, a store handles old saves itself: `global-settings` uses `persist`'s `version`/`migrate`, and most other stores fill in missing fields in their `merge`. The skill tree refunds every bought node when `TREE_VERSION` (`src/game/skill-tree.ts`) changes.

## Resets

All in `src/simulation/reset-game-stores.ts`:

- **`resetRunStores()`**: a sale (`src/game/acquisition.ts`). Resets the company's stores, deletes the `world-run` map, and gives the starting bonuses from the Seed Round module and the skill tree.
- **`resetForAscension()`**: the Ascension (`src/game/ascension.ts`). The same run reset; `ascend()` then moves the generation store on and closes the AI's story.
- **`resetAllGameStores()`**: "Reset game" in the settings popover, and the version wipe. Everything, including the skill tree, the generation, board mandates, founders' exits, achievements, the story and LinkedOut. It does not touch the calendar, the theme, settings, the map generator's settings or the editor's map.

What each store keeps through a sale and an Ascension is in [stores-reference.md](./stores-reference.md).

## Time away

`session.lastSeenAt` is written every 5 seconds and on page-hide (`App.tsx`). On the next load, `src/game/offline-progress.ts` replays the gap, capped at `OFFLINE_CAP_MS` (2 days).

## Sessions that must not save

- `?fixture=<name>`: `src/fixture-sandbox.ts` swaps `localStorage` for an in-memory copy before any store loads, so nothing the fixture does reaches the real save. The map's IndexedDB is not opened at all.
- `?nosave`: the map is loaded but never written. The other stores still save.
- The dev server (`src/state/dev-bank.ts`) adds `DEV_EQUITY` and `DEV_WEIGHTS` as the prestige and generation stores load and takes them off again as they save, so a save never holds them.
