# The AI meter, the takeover and the Ascension, improved

## Context

You said the meter doesn't feel impactful, has many bugs (it rises with no Data Centre; chapter decisions fire on new playthroughs), tells the player too little, and that chapters don't feel meaningful. The audit of the code agrees (read, not played):

**The meter**
- **It is a sale counter.** Each sale sets a floor 20 higher, landing exactly on the stage lines (20/40/60/80); a typical player's agents add ~5 points a company. Most stages arrive *during the sale*, on an empty map. *(You chose: no re-pacing — fix and explain.)*
- **So a new company opens mid-story:** meter at 20–80 with no Data Centre, and the chapter for that stage is asked at once, before anything is built (`quest.store.ts` `step`: a chapter is due on the meter's value alone).
- **Nothing ties it to the Data Centre.** `runningAgents()` (`agents.store.ts:82`) never asks whether one stands; the stage-gated builder, memos, requests and sky all read the raw value.
- **"Reset game" keeps the meter**: `resetRunStores` resets it while the generation store still holds the old sales (`reset-game-stores.ts:42` vs `:95`); a full meter reopens the Ascension card on a new game. The version wipe has the same hole.
- **It passes 95 → 100 while away with no Lattice**: the offline replay runs before the scene registers the Lattice reader (`App.tsx:121`, `world-scene.tsx:712`).
- **After one shutdown the card's buttons die** till reload (`ascension-card.tsx:40-46`, `going` never cleared) — the Contain path needs two.
- **The readouts lie:** HUD ▼ when still, ▲ when held at 95; the panel shows "+0.30/min" while frozen; the build bar hard-codes 40 and 80 (`build-bar.tsx:282`).
- **Nothing says what moves it, why it stopped, or what the next stage brings.**
- **Book 5's arc never steps** (its clock is inside the "not the Model" block, `world-scene.tsx:3931`).

**Chapters**
- Past book 1 almost every option is ±2–3% income, ±10% meter speed, or a flag nobody reads. A stage arriving changes the AI's reach and powers, but nothing tells the player so; reaching Manager even *removes* the only memos that paid.

**The takeover and the Ascension** (first pass, unchanged): a refusal means nothing and is re-announced; a takeover costs nothing and is half silent; from generation 2 two AIs run and ignore each other; the approach to 100 is mute; endings leave little; generations play alike.

**Decided with you:** fix and explain the meter, no re-pacing · a refusal sticks and the AI counters · takeovers are permanent · bolder from the Overseer, but it rehouses · with AI mode on there is one AI.

Each phase ships alone, on `main`: `bunx tsc -b`, eslint, `bun run test:par`, a README line, checked on `127.0.0.1:5174` with `&nosave`.

---

## Phase 0 — The meter's faults

- **Dormant till the Data Centre stands.** One reader, `aiAwake()` (finished Data Centre on the map), in `ai-singularity.store.ts` beside the Lattice reader. Asleep: no agents run (`runningAgents` → 0), the meter neither rises nor sinks, and everything stage-gated reads **Tool** through a new `stageNow()` — builder, district, memos, requests, sky, console tint. The carried value is kept and shown as carried. Finished, it wakes at the carried value. Sims and tests with no map: awake, as the Lattice reader's default is.
- **A chapter waits for the company.** Due only when awake; one chapter at a time as now, so a carried 60 asks its unanswered chapters in order, each after the last is answered — never at founding.
- **Reset resets.** `resetAllGameStores` clears the generation store *before* `resetRunStores`, then sets the meter to 0 and `everCompleted` false; the version wipe goes through the same function.
- **No Lattice, no 100, away or not.** The offline replay's cap is 95 unless the saved Lattice charge (`session.aiLattice`) is full — read from the store, not from the scene.
- **The card works twice.** `going` cleared when the meter leaves 100.
- **Book 5's arc steps**: the quest clock out of the non-Model branch into `world/ai/quest-step.ts`; the Model's offline line and away hold follow.
- **Announced takeovers**: dropped, with a memo, when the stage falls below what allows them; saved in `session.store` so a reload keeps them.
- **Readouts tell the truth**: the HUD arrow from the *applied* rate (▲ / ▼ / none); the panel's rate nought when held; the build bar's hints from `stagesNow()` and `aiHoldsRoads()`; the Lattice checklist hidden when air-gapped.
- **Stale words / dead code**: the unreachable "Ascend" branch (`ascension-card.tsx:84`), the "hands off" comment, headers in `ascension.ts`, `planner.ts`; `plans/ai-planning.md` marked superseded.
- Files: `state/ai-singularity.store.ts`, `agents.store.ts`, `quest.store.ts`, `session.store.ts`, `simulation/reset-game-stores.ts`, `hooks/use-compare-version.ts`, `game/offline-progress.ts`, `world/world-scene.tsx`, `world/ai/ai-runner.ts`, `district.ts`, `molecules/ascension-card.tsx`, `ai-singularity-readout.tsx`, `play/datacentre-panel.tsx`, `play/build-bar.tsx`.
- Tests (new cases in the stores' tests, `singularity-cadence.test.ts` unchanged in result): asleep → no rise, no chapter, stage Tool; wake → carried value, chapters in order; full reset from 100 with 4 sales → 0; away at 95 without charge → 95; shutdown twice in one session; book 5 chapter 1 opens for the Model.
- Check: a second-company save before and after the Data Centre; Reset game from a late save; `?fixture=ascension`, shut down, climb, shut down again.

## Phase 1 — The meter explained

One place that answers *what moves it, why it stopped, what comes next* — the AI tab's head (`molecules/ai-tab.tsx`), mirrored in the HUD tooltip; no new panel.

- **A track, not a bar**: the five stage lines ticked, the Lattice hold at 95 marked, the carried share drawn fainter than what this company added.
- **One status line**, always exactly one of: `Asleep · needs a Data Centre` · `+0.30/min` · `Held at 95 · the Lattice` · `Still · no agents running` · `Sinking · throttled` · `Waiting · begin`. The same words in the HUD tooltip.
- **What moves it** (tooltip on the rate): agents running × rate, each multiplier in force by name (`singularityMult`'s parts), the next training run's jump, what a sale would leave (`afterSale`).
- **Next stage**: name, percent, time at this rate, and two short lists from data — **brings / takes** (below).
- **A stage arriving is a card**, once a company, in comms where chapters are (`quest-ui/transmission.tsx`): the stage, its arrival line, brings / takes. The chapter follows it rather than colliding with it.
- **Brings / takes as data**: `game/ai-stages.ts` — one table by stage, generated from the same constants the game uses (`DISTRICT_RADIUS`, `INTERVAL`, planner's kinds by stage, `aiHoldsRoads`, keystones and charter applied), so it cannot drift.
- **Would bank** Weights, live, beside the banked total.
- Files: new `game/ai-stages.ts` (+ test that every line matches the constant it names), `molecules/ai-tab.tsx`, `ai-singularity-readout.tsx`, `ui/console` `Meter` (ticks), `quest-ui/transmission.tsx`, `world/ai/memos.ts` (arrivals go through the card), `play/datacentre-panel.tsx`.
- Check: each status line forced in turn on a fixture; arrival card at 40 → chapter after; dark and light.

## Phase 2 — Chapters that change the game

No new chapters; the 26 that exist get options worth choosing.

- **Every option does one thing you can see** on the map or in the AI's rules, from the levers that exist or that later phases add: district (size, centre, shape), what it may take and when, warning length, wallet and draws, who holds the streets, a building of its own put up now, protections for named buildings, the rehousing rule. ±% income stays only as a *price*, never the whole effect.
- **Useful**: each chapter's option list includes one that solves a problem the company has now (read from `quest-world.ts`: thirsty Data Centre, low morale kind, no road to the bank) — the AI offers to do it, at its price on an axis.
- **Remembered where you look**: "In force" in the AI tab — each choice made this book as one line with what it does (from `quests/describe.ts`), so a chapter is not gone when its card closes.
- **Flags that are read**: every flag-only option gets an effect or is merged into its neighbour; the two unused objective kinds (`aiBuilds`, `agentsRunning`) are used.
- **Book 1 first, as the pattern**, then 2–5. *For each book the table — chapter · option · today · proposed — is shown to you before it is coded.*
- Files: `game/quests/chapters.ts`, `book2.ts`…`book5.ts`, `types.ts`, `effects.ts`, `describe.ts`, `world/ai/quest-world.ts`, `arc-rules.ts`, `planner.ts`, `molecules/ai-tab.tsx`; tests `chapters.test.ts`, `effects.test.ts`, `describe.test.ts`, `simulation/arc-choices.test.ts` (no option dominated; none without a mechanical effect).
- Check: `?fixture=ascension&book=N` replayed from chapter 1 with each option; the map before/after.

## Phase 3 — A refusal sticks, and it counters

- **Sticks**: `session.aiRefused` (saved); the planner's convert/repurpose skip a refused building.
- **The counter**: after a refused *takeover*, one card through the request pipeline (`quests/requests.ts` `counter` kind, raised by the runner; reuses `decision-card.tsx`): **Take that one** (another building, lit on the map; no veto logged) · **More allowance** (share +5% this company; no veto logged) · **Neither** (`vetoes++` as today). Unanswered = Neither. One open at a time.
- **Permanent**: what it converted the player cannot demolish (`play/build-actions.ts` `whyNot`), unless Alignment is held. *(Verify what Demolish does to a node today first.)*
- Files: `world/ai/ai-runner.ts`, `planner.ts`, `session.store.ts`, `quests/requests.ts`, `quest.store.ts`, `build-actions.ts`; tests `takeover.test.ts`, `requests.test.ts` (never re-announced over 200 turns; each option; unanswered).

## Phase 4 — Takeovers that matter, and that you can see

- **Bolder, and it rehouses** (`planner.ts`): from the Overseer, lived-in houses and busy offices in its district — only once its district has spare beds/desks to match; else it zones that first. Capacity-before-convert *is* the relocation.
- **Every takeover said**: where the people go; a completion memo for houses too.
- **Next job named, what it owns counted** in the Data Centre panel.
- **"Serve the people" serves**: the missing `service` job kind; Town skill 1 opens it as its text says.
- **Its own, tinted** in the AI view (`ai-layer.ts`).
- Tests: beds/desks never net-negative; never lived-in before the Overseer or when aligned; `simulation/takeover` holds.

## Phase 5 — One AI when AI mode is on

Founders other than the Model, generation 2 on.

- **The builder becomes a desk**: `pilot/desks/takeover.ts` (**Its own**) proposes the planner's candidates as pilot jobs from its wallet; while `aiDriving()` `stepAi` chooses nothing.
- **A takeover is a job with a warning**: `Shown` state `announced`; **Refuse** in the Pilot tab and on its pin (phase 3's refusal); listed in `needs-you.tsx`.
- **One set of levers**: focus steers the Its-own desk; its switch off = Hands off; the throttle works with the Machine desk on.
- **It reads the story**: a `buildBy` objective becomes a top-worth job; "A story choice" gets an Open button.
- **The handover is a moment**: one memo, the district ring pulses once.
- Files: `pilot/job.ts`, `pilot.ts`, `game.ts`, new desk, `desks/town.ts`, `machine.ts`, `ai-runner.ts`, `pilot-view.store.ts`, `pilot-tab.tsx`, `pilot-pins.tsx`, `needs-you.tsx`. Tests: desk proposes what the planner would; not run before its time; AI mode off unchanged.

## Phase 6 — The approach, the sequence, the ending on the map

- **The Lattice says what it waits on** (badge + one memo; `lattice.ts` returns a reason).
- **The sequence**: seen once per 100% (saved); a click skips; frames Data Centre, Lattice and Monolith; town lights pulse; sound at 95, at charge, through the sequence.
- **A beat for the ending** (~4 s, between verdict and glitch-out), one per ending group: release, merge, steward kind, leash kind, sovereign kind. Calm mode skips.
- **The recap leads on**: "The Machine" button when there is something to buy or see.

## Phase 7 — No two generations the same

- **Its family is how it takes over** — one target rule a family (optimiser: least-used, offices first · shepherd: never lived-in, a service beside what it takes · planner: a frontage at a time · recursive: only next to its own · elemental: nearest water first · temper: by the last ending).
- **Its family is how it talks**: announcements, counters, completions (`quests/voices.ts`).
- **Each ending its own legacy**: the two collapsed groups (`ascension.ts:110-111`) split, one line each — table shown before coding.
- **The last Lattice stands** as a ruin at the next founding (`world/districts/head-start.ts` pattern).

---

## New player-facing text (for approval)

| Where | Text |
| --- | --- |
| Meter status (AI tab, HUD tooltip) | Asleep · needs a Data Centre / +0.30/min / Held at 95 · the Lattice / Still · no agents running / Sinking · throttled / Waiting · begin |
| Rate tooltip rows | Agents running · <multiplier names> · Next training run · After a sale |
| Next stage | Next: Manager · 60% · ~40 min — Brings · Takes |
| Brings / takes lines (from data) | e.g. "Its district reaches 12 tiles" · "A job every 35 s" · "May take idle houses and offices" · "Its district's streets are its own" |
| AI tab | In force · Would bank <n> |
| Memo, takeover dropped | "I have put that one aside." |
| Counter card | Then this instead? — Take that one · More allowance · Neither |
| Counter tooltips | "It takes the building lit on the map, now." · "Its share of income +5% for this company." · "It remembers the refusal." |
| Memos, counter taken | "Agreed. That one, then." / "Agreed. I will spend it well." |
| Announcement, rehousing | "In 60 seconds I will make this house an AI node. Its people move to the lot I built on <street>. Click it to refuse." |
| Memos | "I have built somewhere for them to go." · "The house is a node now. Nobody was home. I checked." |
| Demolish refused | It is the AI's. |
| Data Centre panel | Next: <job> · Owns <n> |
| Pilot tab | Its own · Announced · m:ss · Refuse |
| Memo, AI mode on | "I'll take it from here. Say if you want something back." |
| Lattice | Needs 24 agents · Needs cooling / "The Lattice has stopped. It needs <what>." |
| Recap | The Machine |
| With their phase | chapter option text changed in phase 2 (per-book tables); six family announcement and counter lines (phase 7) |

## Out of scope

- Re-pacing the meter or the per-sale floor (decided); Weights balance. Reversing a takeover (decided). New books, chapters or requests; endless-mode content. The negotiation's rules. `founding-and-endgame.md` B and C. The pilot's listed open bugs and its Events desk. Takeovers on Model runs. The unbuilt drone/lorry dressing from `ai-takeover.md`.

## Verification, every phase

1. `bunx tsc -b`, eslint, `bun run test:par` (watch the count; `traffic.test.ts` alone if it times out).
2. The sims the phase names (`singularity-cadence`, `takeover`, `arc-choices`, `machine-paths`).
3. The running game on `127.0.0.1:5174/?fixture=…&nosave` only; both servers curled up after.
4. README: the **Ascension**, **The AI builds**, **AI mode**, **The arc** lines updated in place.
