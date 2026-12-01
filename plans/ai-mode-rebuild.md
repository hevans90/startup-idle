# AI mode (the pilot): what is left

## Where it stands (checked 2026-12-01)

- The pilot is in `src/world/ai/pilot/`. `pilot.ts` holds the queue, the pace (`PACE`, 2 s, quickened by drone hangars), the goal and the reserve. `chooser.ts` picks the next job, `job.ts` defines one, `live.ts` reads the purse and `game.ts` steps it in the scene.
- Its desks are in `pilot/desks/`: people, town, landmarks, water, harbour, culture, machine, events and own (the company AI's takeovers). There is no switching one off: AI mode drives every desk, and while it does the sidebar is one view of its work (`molecules/ai-at-work.tsx`) and the map's cards hide their controls (`ui/manual.tsx`).
- The interface: `world/play/pilot-bar.tsx`, `pilot-pins.tsx`, `needs-you.tsx` and `molecules/pilot-tab.tsx`. It is open to the Model, and to any founder from generation 2 on (`aiModeOpen`).
- The town runs headless in `world/step-world.ts` (`stepPeople`, `stepGrowth`, `stepSites`, `stepHarbour`), and the whole-run sim is `simulation/pilot-run.ts` (`SALE=1 BALANCE=1 SEED=n bun test src/simulation/pilot-run.test.ts`).
- The old autopilot, its panel and `masterplan.worker.ts` are gone. `masterplan/schedule.ts` `nextStep` is called only by tests; its steps are the Town desk's.

## Open

- **The processors' projects belong to no desk.** The Landmarks desk skips refinery, data plant and content farm (`WATERS` in `desks/landmarks.ts`). The Water desk only adds more refineries once the first stands, because `wantsRefinery` waits on `featureGateOpen("refinery")`. So the first of each is never built.
- **"Hire 1 10x dev. Infinity beds standing empty."** `roomFor` returns Infinity for the Campus (`CAMPUS_BEDS`) and while no map answers for beds (`UNLIMITED` in `game/housing.ts`), and `desks/people.ts` prints it in its `why`.
- **The reserve has no floor.** It is a number of seconds of income (`livePurse`). At 15 minutes it holds back more than a new company has, so the company stalls.
- **No "Fine town" goal.** `Goal` is only `grow | landmark`. A real Fine town needs jobs the desks do not propose yet: building ahead of need, and the town's services.
- **Events are not in the sim.** `pilot-run.ts` does not step them; the scene answers them through the Events desk (`answerFor`). The sim's sale times run without floods, blackouts or road works.
- **The event card does not say why.** Under AI mode it shows "The AI chose: …" with the choice's cost as a tooltip, never the reason, and it does not close itself (`world/play/event-cards.tsx`).
- **Streets, pipes and sewers get a pin but no hologram.** Only buildings are drawn ahead (`pilot:` holograms in `world-scene.tsx`).
- **The tabs are not the simplified views the plan described**: three rows a kind, upgrades as an ordered list. Each control is swapped for the pilot's line on that job (`<Manual instead={<JobState …/>}>`).
- **Landmarks are ordered by which is ready first.** Nothing looks ahead to a better project about to open. Berths are always left as trading quays, and nothing is dredged (`desks/harbour.ts`).
- **A sewer that is already wide and still over full** waits on "a second sewer" (`sewer-ai.ts`), which no desk lays.
