# Startup Idle

A satirical idle game about building a tech company, and the town it eats. You hire interns, vibe coders and 10x devs, and lay out the streets, houses, offices, pipes and sewers they need. Then you sell the company and start again, a little stronger each time, while the company's AI quietly works towards taking over.

It runs in the browser (React, with the map drawn by PixiJS on WebGPU) and as a desktop app (Tauri).

## How a run plays

1. **Found a company.** Pick a founder (more unlock as you sell companies). Each founder's bonus grows with the companies they have sold, but each sale adds less than the last, up to a cap, pick the land the map is generated from, and sign with one of eight sponsors. Each plays differently: a cheque at founding and a stake of the sale, a house rule for the run with an upside and a downside, an event of their own that comes back every 15 minutes (Blitz's demo days, Glacier's dividends, Legion's job fairs and so on), and a goal whose kicker adds to the sale.
2. **Build the Garage.** Everything on the map is built by trucks and crews, not bought outright, and pulled down the same way: a digger brings a building down, then clears the plot, rubble, yard and all, into a lorry. Once the Garage stands you can hire interns.
3. **Grow the town.** Hires need beds: you place housing lots along roads and they grow into houses. They also need desks in offices, a short commute, and shops and services nearby, which the town opens by itself. A café is always a shop in a house's ground floor, including the ones a founding perk, a head-start district or a tenants' strike gives you; a café standing on its own is left only in old saves. All of that adds up to their mood, and mood scales how much they earn.
4. **Climb the landmarks.** Upgrades open new buildings: the Vibe Coder Studio, Company HQ, Campus (for 10x devs), Harbour Office, and the wonders: Data Centre, Conference Centre or Hackerspace, and the IPO Tower. The Landmarks panel lists what is going up or ready, plus the one nearest to unlocking.
5. **Deal with the mess.** Vibe coders produce *slop*. It fills tanks, which drain through underground sewers to processors or out into the river, where it pollutes the real water simulation. A workplace's short connection runs over open ground into a manhole; where roads or buildings box its slop port in, drag from the port to a manhole in the road, and a sewer runs under the road onto the port for it to drain straight down. The Data Centre needs cooling water piped in through mains. Pipes and sewers are laid by crews a lorryload at a time; a job waiting for its laying crew holds only one load, so it does not tie up the yard's lorries. A pipe is laid by dragging, or by clicking each corner; one joined to nothing is refused, and one that would not work yet is asked about before it is ordered. A pipe on order is drawn on the map and listed under Pipes, and clicking it shows how far it has got, what it has cost and a button to call it off (`src/world/pipes/verdict.ts`, `ordered.ts`). Rivers flood, freeze and dry up, and events (heatwaves, strikes, investor visits, fires) ask you to choose. Winter needs heat: below freezing, homes away from a boiler house lose mood and workplaces lose staff, and lying snow slows commutes except near a gritting depot, whose gritters drive its roads (`src/world/winter.ts`).
6. **Sell.** Selling the company pays **Equity**, which you spend in a large skill tree that carries over to every run after.
7. **The AI.** Once the Data Centre stands, an AI meter climbs from Tool to Overseer. The AI builds in its own district, announces takeovers you can refuse, and talks to you through a story told in five books. Each chapter of a book takes over the whole screen as a short film, and nothing else can be touched until you choose (or it chooses for itself when its time runs out); the smaller requests between chapters stay as cards on the map (`src/quest-ui/chapter-film.tsx`). At 100% comes the **Ascension**, played as a short film on the map: the town's light drawn into the Data Centre, the AI rising through a wall in the sky, the picture breaking up in its colour as it goes. Everything of the AI's, on the map and in the console, is coloured by where your choices left it on its grid: red when it stands free and machine, cyan when held among people, magenta and cobalt on the other corners, violet in the middle (`src/game/ai-colour.ts`). It then asks to go, in a line chosen by where your choices left it (three lines for each of its 49 stances, `src/game/quests/ascension-lines.ts`). Before it goes you talk it through: it asks, and you get three different lines from what you did and how you ran things: one on its question, the one that pays most and the one that costs most. Every answer wins or costs Weights: you earn them by letting the AI loose (toward autonomy and machine), and pay them to keep it close and trusting, which also pulls the talk toward different endings (`src/game/negotiation.ts`). Where the talk leaves it on the grid sets its **nature** for the next company, one level per whole step into a corner, up to three (none near the middle, and none after a Release, Departed or Beyond; `src/game/natures.ts`). The Swarm (free, machine) raises free AI nodes near the Data Centre but marks one of your buildings to take every few minutes. The Caretaker (held, people) never takes anything and keeps floods away, but does no compute work. The Mayor (free, people) opens every town service from the start and has the town open them faster, but asks more often, and a request you leave unanswered costs morale for five minutes. The Engine (held, machine) runs racks at full strength anywhere with extra agents each, but builds nothing itself, and AI mode does only the job you pin. The AI tab shows its nature; in dev, `?nature=swarm:2` tries one. Let it go and the company is wiped and you get **Weights**, spent in the Machine, the AI's own upgrade tree, plus the Equity that selling the company at that moment would have paid (it does not count as a sale). Your founder also inherits a trait from the AI. Or you can shut it down instead, which is played as a two-and-a-half-minute puzzle on one 7×7 board of circuit tiles, turned by clicking (`src/game/shutdown-puzzle.ts`). Your kill signal runs from a switch on the left edge; cut its power, network and backup breakers on the other edges in any order, then reach its core in the middle. Meanwhile the AI turns tiles to route its own signal from the core to its uplink, its planned route shown on the board. Every tile your signal reaches is yours: it can neither turn it nor pass through it, so your routes also wall it off. You also have three firewalls: a locked tile it can neither turn nor pass its signal through. It waits ten seconds before its first move and, left alone, gets out in about a minute. Each breaker cut makes it surge, scrambling a few loose tiles, and turn faster. Reach the core and it drops to 50%, its racks dark for ten minutes; it speaks again (the Cold Start chapter) only once they light. Run out of time, or let it reach the uplink, and it sells the company for a quarter of its Equity (a screen shows what was lost, and you press Continue), and the next company's AI is **the Rogue**: from the Colleague stage it takes a building every two minutes that you cannot refuse, and its meter climbs twice as fast. Every choice you make in the AI's book marks the founder you were playing, by which way it leans the AI (more or less free, more machine or more human). At the Ascension those marks are bound to that founder for good: more income, stronger agents, more valuation or cheaper hiring (`src/game/imprints.ts`).
8. **AI mode.** From the second generation you can let the AI run the company. A pilot plays through the same actions you would. While it drives, the sidebar's tabs give way to one view of what it is doing now, what is next and what it just did, with its goal, a reserve, a pause and a button to take over (`src/molecules/ai-at-work.tsx`). It is all or nothing: it drives every part of the company.

**The tutorial.** A few staged tutorials, each starting when you unlock its part of the game: your first company (map, garage, hiring, homes, morale), the studio, slop and sewers, the HQ, the campus and the Data Centre, plus single cards for rarer things (events, wonders, the Ascension). A stage is either read (the game pauses, the thing is spotlit, Next) or done (the game runs, the thing glows, and the tutorial moves on once you have done it). Begun again, or for a company already ahead, a tutorial starts after the last stage already done. Each shows once ever; only a full reset brings them back. Skip ends one tutorial; Skip tutorial turns them all off; Settings turns them back on. Tutorials are in `src/game/tutorial/tips.ts`, the pause in `src/state/pause.store.ts`. On a test map, add `?tutorial` to see them.

**The wiki.** A full-screen reference for every system, opened with the book in the header, F1 (which opens the page for whatever the pointer is over), Alt/Option-click on anything in the game (on the map, the building under the pointer), the book on any panel, dialog or map card, or the Wiki button on a tutorial tip. Pages are written as functions over the game's own definitions and stores, so every cost, rate, threshold and list in it comes from the code, never a copy. Change a number in the game and the wiki changes with it, and many pages also show your company's live figures. Founders show their icon; other pages show pictures in `public/wiki-art/`: models baked by `bun run bake:wiki`, and shots of the map by `bun run shoot:wiki` (needs the dev server on 5174), which photographs every building alone on the `showcase` fixture (`?fixture=showcase&show=<id>`) and a scene for each map system. `bun run loop:wiki` records animated WebP loops with a clear background (everything but the building faded out, each frame read back from the renderer): the AI buildings and ports at work, every project building going up from bare ground (`&build=<0–1>` makes the showcase a site), and every building, houses included, pulled down by the game's own demolition. Buildings are filed by category (housing, workplaces, projects, services, infrastructure, the AI), and a set of the same kind (a kind's homes, the seaport's tiers, the offices) shares one page. Small pages are merged into the page they belong to (each upgrade, culture card, mandate, service, ship and fitting, AI stage and dataset), and the old ids, links and in-game handles still open it. Search with `/`; Esc closes it. The game pauses while it is open. Every page has its own address, `/wiki/<page id>` (`/wiki` for the contents): open one and the game starts on that page, and the browser's Back and Forward move between pages. The host must serve `index.html` for those paths, as the Vite server does. Pages are in `src/wiki/pages/`, one file per section; `src/wiki/wiki.test.ts` checks that every page renders, that no link is broken, and that no markup or doubled word shows.

## Getting started

You need [Bun](https://bun.sh) and a browser with WebGPU (recent Chrome or Edge). Add `?webgl` to the URL to use WebGL instead.

```bash
bun install
bun run dev
```

| Command | What it does |
| --- | --- |
| `bun run dev` | Dev server with hot reload. Every founder is open and you get a large Equity and Weights bonus, never saved (`src/state/dev-bank.ts`). |
| `bun run build` | Type-check, then a production build into `dist/`. |
| `bun run typecheck` | `tsc -b`. Note: `tsc -p tsconfig.json` checks no files at all. |
| `bun run test:par` | The full test suite, one process per file (about a minute). |
| `bun test [path]` | Tests one file at a time (the full suite this way takes about 11 minutes). |
| `bun run lint` | ESLint. Raw Tailwind palette classes are a lint error: use the theme's tokens. |
| `bun run preview` | Serve the production build. |
| `bun run tauri:dev` / `tauri:build` | Desktop app. |
| `bun run wording` | Lists effect texts that break the game's wording rules (`src/game/wording.ts`). |
| `bun run bake:<kind>` | Re-bake art. See [Art](#art). |

## Playing with it during development

- **Home:** a fresh open lands on a home screen: Continue, New game, or Creative map (the editor). A reload of the same tab goes straight back to the game, as does `/?play`; "Main menu" in the settings and in the editor's dock returns to it; from the game that is instant, the game kept loaded and paused behind the menu.
- **The editor:** open `/?world=1`. It is a map editor with terrain, water, roads and building tools, plus panels for views, time of day and performance.
- **Test maps:** `/?fixture=<name>` opens a ready-made scene that is never saved, for example `bigtown`, `singularity` (the AI as the Model), `ascension`, `river`, `ports`, `sewers`, `farms`, `flood`, `lineworks` (a main, a drain and a sewer being laid: footings, a real trench with shoring and its spoil, the crane, the fill). The full list is in `src/world/debug/fixture-list.ts`.
- **Pick a map size:** `?size=384` (dev only) makes the first map that many tiles across, past the slider's 128, for measuring big maps; with `?fixture=bigtown` the town fills it. `&town=128` keeps the town that size in the middle of a bigger map. A new company can pick a Huge map, 1000 tiles across. Water runs at 4 columns a tile up to 256 tiles, 2 up to 512 and 1 beyond (`?cpt=1|2|4` picks one); the detail is fixed when the page loads, so a map that wants another reloads the page once. The water's quads are gathered only from 16-column blocks with water in or near them; the ground is kept in two copies the window's size, one read and one being made a strip a frame: the one read is read slid by whole pixels through a pan and scaled through a zoom of up to a quarter, and only what the view has uncovered is worked out; a pan's new copy is the old one laid in where it was plus the uncovered strip, and a zoom in's is made of the view as it will be when the copy is whole (a half-size copy went soft at every notch of a zoom and sharp again when the view stopped); snow, frost and the rain's dark stop at standing water by the ground's height over its level, not by tile; on maps over 256 tiles trees are built only near the screen, and not at all when zoomed far out. The town over the screen's top, drawn for the water to mirror, is drawn again four times a second and sooner only when the camera is leaving what the last one took in, not thirty times a second through every pan and zoom. An edit on a big map redoes only what it touched: the surface, the windows, the clouds' and the light's picture of the land, the rivers. Render groups that are hidden are not gone over each frame, the rain's catchment is worked out a part a frame, and the wind's gusts are worked out on the GPU from their phases rather than sent as arrays. A water column a tile or half a tile wide takes a substep of up to a thirtieth of a second, not a sixtieth. Nothing the size of the map is cleared each frame: the water's quad list, its marks, the fall sheets and the landings' bank are emptied only where they were written, and only the rows of the quad list for the bands on screen are copied to its texture. Far out, where the bands lie under a point apart, four or eight bands of water are gathered into one list and drawn by one draw (a quarter of the water's draws on a whole map of a thousand tiles). The night's lighting is worked out only in the box round the lamps and windows, in textures of that size, not the whole map's (55 ms a frame and 500 MB less on bigtown at a thousand tiles). The solver's readback buffers are as big as what a readback asks for, not the worst frame's. Far out the ground too is one drawing for every four bands: a chunk of bands shares one vertex buffer, every chunk the one index, and each band draws its own stretch of them (`mesh-range.ts`). To hold less memory on a big map, the readings of the surface kept for edits are kept a page at a time and each page let go about ten seconds after it was last asked, the lit windows remember a number a tile instead of a copy of the ground, the night's scene is sent a strip at a time with no copy kept, and the clouds' land is one byte a texel. Any write to the device over 2 MB goes in strips (`strip-writes.ts`), since the browser keeps transfer memory as big as the biggest write in both its processes; on a map over 256 tiles the grass's green is worked out a strip at a time straight to the device with no table kept; the night's scene, beams and light textures have no blank tables behind them; and the trees' per-cell keys are kept only for pages of cells where something grows. On the device, the solver keeps a fall's eight numbers only for edges the ground makes a cliff of: each such edge is given a place by the host (`edgeSlot`, `FALL_FIELDS` in `fluid/gpu/state.ts`), an edit gives places to the cliffs it makes, and a state that runs out of places is made again with room; the list of cliffs is as long as the places. A band's fall buffer is only made on the device once the band holds a fall, and the night's light texture is the size of the box round the lamps, not the map (GPU buffers and textures at a thousand tiles: about 1,630 MB to 1,350). The solver's per-column fields (depth, flow, foam, ice and the rest; `PAGED_SLOT`, `PAGED_PAIR` in `fluid/gpu/state.ts`) are kept by the page: the map is cut into blocks of 16 columns, a block is given a page of a pool when water is in it or beside it, and a column with no page reads as dry and is not stepped, so water waits at a block's edge for the frame or so its neighbour's page takes; the pool is made longer in chunks as pages run out. The list of water arriving in a frame holds an eighth of the map's columns, the rest waiting for the next, and a band is given a row of the fall sheets' buffer only while it holds a fall (about 1,350 MB to 1,240; a 128 map is about 870). The grass's green is worked out for 256 tiles a side and read folded back on itself past that, the solver's padding pass fills one texture at a time from one scratch, and the clouds' pictures, the mirror's hit texture and the water's corner buffer have no table behind them on the host (about 1,240 MB to 1,160). The night's picture of what stands, and the beams over it, are textures of the box round the lamps like the light itself, sent again when the box moves; and the water's quad list is laid out for the solver's paged blocks alone (`quadLayout` in `world/render/water-gpu.ts`: a table says where each block's tiles have their slots in each band), laid out again at most every 12 frames as pages are given, its texture with no table behind it (about 1,160 MB to 1,030; a 128 map is about 840).
- **Don't save the map:** `?nosave` loads the saved map but never writes it. Benchmarks need it.
- **Pick a season:** `?year=0.375` holds the calendar at midsummer (0 is the start of spring, each season a quarter); without it the calendar runs.
- **Dev panel:** press <kbd>`</kbd> (backquote) in a dev build for cheats.
- **Console hooks:** `__world`, `__town()`, `__structures`, `__waterBench(n, true)` and others are on `window` in dev builds. Use them rather than `import()`-ing modules from the console, which loads a second copy of the module.
- A hidden browser tab pauses `requestAnimationFrame`, so frame timings from a background tab mean nothing.

## Project layout

```
src/
  App.tsx          Root component and the game loop
  state/           Zustand stores, one per system, saved to localStorage
  game/            Game rules: catalogues, costs, upgrades, quests, the AI's story
  molecules/ ui/   Screens and panels; the console UI kit and theme (ui/theme/)
  quest-ui/        The AI's chapter films, request cards and dossier
  audio/           Sound, synthesised with Web Audio (no audio files)
  fluid/           The water solver; fluid/gpu/ is its WebGPU version
  simulation/      Headless runs of the game, used by balance tests
  world/           The map
    gen/             Map generator
    roads/ lines/    Roads and road works; pipe and sewer works
    structures/      Buildings: definitions, placement, models
    houses/ landmarks/  House kits; the company's own buildings
    agents/          People and traffic: arrivals, commutes, services, mood
    water/ pipes/ sewers/ slop/  Rivers, mains, sewers, slop
    boats/           Ships, ports, ferries
    events/          Floods, fires, strikes and the rest
    ai/              The company AI; ai/pilot/ is AI mode
    vegetation/ farms/  Plants, crops and seasons; farms
    render/          Everything drawn: ground, water, trees, lights, effects
    play/            In-game map UI: build bar, panels, cards (each drawn again only for what it shows: the dock's people counts tick on their own, a landmark's card only when its state changes, the money counter apart from its toolbar; panels on a timer each tick on their own part of the second; the second's tick leaves the staff list untouched unless someone was hired, so the panels that show it are not all drawn in one frame)
    edit/ debug/     The editor's tools; fixtures and perf harnesses
    io/              Map files and saves
dev/               Art bake scripts and preview galleries
scripts/           test-parallel.ts
src-tauri/         Desktop app shell
```

## How it fits together

- **State.** Each system has its own persisted Zustand store in `src/state/`. Big numbers are `Decimal`s (break_infinity.js), serialised by `decimalReplacer`/`decimalReviver`. Bumping the major or minor of `CURRENT_VERSION` (`state/version.store.ts`) wipes players' progress, but keeps their settings.
- **Saves.** The economy lives in the stores. The map is saved separately: the current run as `world-run`, the editor's map as `world-map` (`world/io/world-save.ts`). The map is kept in IndexedDB, not localStorage, so a thousand-tile map fits; an older save in localStorage is moved across on first load.
- **Ticks.** The economy ticks on an interval in `App.tsx`. The map steps with the frame in `world/world-scene.tsx`, and headless in `world/step-world.ts` for sims. Time away (capped at 2 days) is replayed by `game/offline-progress.ts` once the map is loaded.
- **The map** is a grid of typed arrays indexed `y * w + x` (`world/grid.ts`). Things that move every frame (water, traffic, boats, crews) live beside it, not in it.
- **Drawing.** One isometric engine on PixiJS v8. Every canvas shares one WebGPU device (`world/render/use-gpu.ts`). The map is drawn in diagonal bands with cached render groups, so Pixi's texture garbage collector is switched off: it would free textures that cached bands still draw. Ground, water and trees are meshes with their own shaders. A tree is one record on the GPU, drawn as a still quad. Each plant is filed in the band of the tile it stands on. All tree meshes share one quad, kept when a mesh is dropped. Render groups out of sight are skipped in both of Pixi's per-frame walks, and the map-sized per-frame checks (unused bands, ground copy marks, bridges) only look at what is shown or what an edit changed. Buildings, cars, boats, people and plants are 3D models baked into sprite sheets ahead of time. While a map loads, its pipelines are compiled in the background (`world/render/pipelines-soon.ts`) behind the loading screen, so the page stays live; the water solver starts once its own are ready.
- **Traffic.** Every vehicle keeps clear of every other: cars, buses, lorries in yards and on their way out, and parked cars. A vehicle set off where another stands waits out of sight until there is room. Cars do not park in front of yards or at junctions. They turn into a bay nose first along a curve when the bay behind is empty, otherwise ease in from alongside, and are drawn turned as they pull out or move across their lane. Vehicles are drawn in the order the camera sees them, pair by pair, not by their middles; a vehicle with a building in front of it, such as one passing behind a corner across the road, is drawn under that band's buildings (`world/agents/town.ts`, `town-render.ts`).
- **Water** is a shallow-water column simulation that runs on the GPU, with a CPU version kept as the reference (`fluid/`). Rain, floods, ice, slop pollution and pipes all run through it. Puddles and pools are never painted: all standing water comes from the simulation.
- **Light.** A single sun (`world/light.ts`) and a day/night cycle (`world/daylight.ts`), with the night's light worked out on the map by `render/gi.ts`.

## Art

Models are written in code, then baked into sprite sheets in `public/isometric_assets/derived/`. Re-bake after changing a model:

| Command | Bakes |
| --- | --- |
| `bun run bake:cars` | Vehicles (`world/agents/cars/models.ts`) |
| `bun run bake:people` | People |
| `bun run bake:trees` | Trees, reeds and crops through the seasons |
| `bun run bake:props` | Street furniture |
| `bun run bake:houses` | House kits, saved as WebP |
| `bun run bake:landmarks` | The company's own buildings |
| `bun run bake:boats` / `bake:cranes` | Boats; harbour cranes |

Most sheets end up as KTX2 (compressed on the GPU), which needs `basisu` and `dwebp` (`brew install basis_universal webp`); houses need `cwebp`. The `dev/preview-*.ts` scripts draw galleries of models without baking.

## Testing

`bun run test:par` runs everything. Shared test cases live in `*.test-kit.ts` files.

Besides unit tests, `src/simulation/` plays whole runs headless and checks the game's pacing. Add `BALANCE=1` to print the numbers:

```bash
BALANCE=1 bun test src/simulation/map-balance.test.ts
```

| Test | Checks |
| --- | --- |
| `map-balance` | Milestones of a run, and the longest stretch with nothing new to reach |
| `run-spread` | That founders play differently |
| `placement-gap` | That building in the right place pays |
| `event-stakes` | That each event's choices matter |
| `term-balance` | What each sponsor's deal is worth against no sponsor, and when its goal is met |
| `pilot-run` | AI mode playing a whole company |

## Other docs

- [`docs/persistence.md`](docs/persistence.md): what is saved where, the version wipe, resets, time away, and the sessions that don't save.
- [`docs/stores-reference.md`](docs/stores-reference.md): every store, its save key, and what a sale or an Ascension does to it.
- `plans/`: what is still open in each area, checked against the code.
- Code comments are the reference for how a system works: most files open with a comment saying what they do.
