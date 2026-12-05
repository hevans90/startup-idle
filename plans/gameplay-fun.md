# Making the game more fun: what the sims still can't see

The pillars (always a next goal; placement matters; choices cost more than money; each run
different; see the town earn) are built. What is left is measuring them. This file also
holds what was left of `events-overhaul.md` (merged 2026-12-01).

## Where it stands (checked 2026-12-01)

- **Gates:** every project gated by an upgrade or headcounts (`Gate`, `gateParts` in
  `game/projects.ts`); the IPO Tower needs 325 interns · 150 vibe coders · 8 10x devs.
  10x devs still cost ×10 each (`costExponent: 10`, `state/generators.store.ts`); AI agents
  in racks carry the late game (`game/agents.ts`).
- **Pacing** (`BALANCE=1 bun test src/simulation/map-balance.test.ts -t "late game"`):
  core 55 min, IPO Tower 1.33 h, first agent 55 min, first sale 1.73 h, longest flat
  stretch to the sale 9.6 min (guard < 15 min); 20 agents in 6 racks.
- **Placement gap** (`placement-gap.test.ts`): 17%, 33%, 46% on three seeds, mean 32%.
- **Run spread** (`run-spread.test.ts`): 7.6%. Every founder now builds the IPO Tower
  (NEET 1.33 h · Bootstrapper 1.35 h · Hacker 1.23 h · Visionary 1.31 h · Hustler 50 min).
- **Map events:** 20 `EventDef`s in `world/events/defs/` (the 14 planned plus fire,
  wildfire, burst main, sewer backup, blackout, earthquake), director in
  `world/events/director.ts`, conditions in `game/conditions.ts`. `event-stakes.test.ts`
  (it replaced `dominant-choices.test.ts`) holds every modelled event's median best–worst
  gap to 5–15% of the income till the next (flood, heatwave, earthquake 15–40%); all pass.
  `simulate-map-run.ts` charges each event's default unless `events: false`.

## Open

- **Sponsors in the map sim** (`term-balance.test.ts`, 2026-12-05): eight sponsors replaced
  the 37 investors and their clauses. The sim holds a sponsor's house rule but never draws
  their own events, so Wellbeing (morale 8 of 10 on the rule alone), Main Street (77 of 90
  houses) and the Harbour Masters (no ports) read as missed there; Blitz, Glacier, Legion,
  the Seed and Moonshot are met with +8% to +35%. Pricing the events needs them in
  `event-model.ts`.
- **Founders whose rule is about the map play as the NEET in the sim.** The Bootstrapper
  (builds ×0.65) and the Hacker (labs ×2) land within a few percent of the NEET's shape.
  The Agentic Delusionist and The Model are not in `run-spread.test.ts` at all.
- **The stakes model leaves out the acquirer's offer and the wildfire**
  (`simulation/event-model.ts` has no entry for either).
- **Later runs:** the old target was each run after the first 25–40% faster to its sale.
  Nothing measures it.
- **Stale comment:** `run-spread.test.ts`'s header says the sim has no map events. It does,
  on by default.
