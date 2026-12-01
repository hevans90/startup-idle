# The AI takeover: what's left

The takeover, training, the Lattice, the Machine and the arc are built; the books, endings and negotiation are `plans/ascension-overhaul.md`'s. This keeps only the loose ends.

## Where it stands (checked 2026-12-01)

- **District:** a circle round the one finished Data Centre (`world/ai/district.ts` `aiDistrict`, `DISTRICT_RADIUS` 8/12/18 by stage, moved and widened by quest effects and legacies); streets held via `aiHoldsRoads`.
- **Planner and runner:** `world/ai/planner.ts` (focus × trait lean, wallet, cooling-first, Generative Zoning at line ~383), `ai-runner.ts` (`vetoAt` cancels a job), `wallet.ts` (Self-Funding), `cooling-ai.ts`, `reservoir.ts`, `lattice.ts`.
- **Panel:** `world/play/datacentre-panel.tsx` — focus, wallet, next job, cooled share, what it owns.
- **The Machine:** `game/machine.ts`, rings revealed by generation (`revealedRing`); notables revealed early and discounted per node by chapter choices (`revealMachineNode` in `game/quests/chapters.ts`, `book2.ts`–`book4.ts`).
- **Notables' map effects:** Freight in `world/projects/works.ts` (convoys, lorries only recoloured `AI_TRUCK_COLOUR`); Airlift's cargo drones in `ai-layer.ts`; Prefab only cuts work (`PREFAB_WORK`); Concierge in `agents/services.ts`; Night Shift in `render/lights.ts` and `agents/commute.ts`; Market Maker's freighters in `boats/`.
- **Shut it down:** `game/ascension.ts` `shutDown` — agents deleted (unless Red Team), racks dark, meter to `SHUTDOWN_AT`, wallet emptied, the book's dark chapter.

## Open

- **Notables' looks never made:**
  - Autonomous Freight: its own lorry (white livery, violet light bar, no cab glass) baked into the mover atlas, rather than a tint.
  - Drone Airlift / Freight: a drone craning a convoy's loads off at the site.
  - Prefab Printing: printed floors lowered into a site in `structures/project-renderer.ts`, and a print-bay annex on the Data Centre's look.
  - Generative Zoning: a zoned-up house materialising as a hologram before it solidifies.
  - Self-Funding: a small violet "$" floater off the Data Centre when its wallet pays.
- **Shutdown and the district:** the AI's buildings in its district could go dark with the racks (`darkUntil`), so shutting it down costs the takeover too. Not built; decide whether it's wanted on top of the dark chapter.
- **District shape:** a road-reach flood fill from the Data Centre instead of a circle, if the circle reads badly in play. Unplayed idea.
- **A kept tree across generations:** Equity and the tree survive Ascension; nobody has measured whether that snowballs over five books and endless play. If it does, make an Ascension cost a share of unspent Equity.
