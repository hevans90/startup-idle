# Everything is built, nothing is bought

## Where it stands (checked 2026-12-01)

- **Sites**: offices, the lab, racks, the slop processors (refinery, dataplant, contentfarm), levees and the seaport are contractor sites (`projects/contracts.ts` `CONTRACTS`). Town services (`TOWNS`) and the Machine's buildings (`MACHINES`) are sites too, with free loads. Stepped by `projects/works.ts`. In AI mode, drones build them (`drones/build-drones.ts`).
- **Lots** have no site. A lot is placed finished and takes residents at once.
- **Lines**: mains, drains, sewer trunks and dredged channels the player drags are ordered as `LineJob`s (`lines/jobs.ts`, `world.store` `orderLine`, `stepLineWorks`). A main or drain is real as each length goes in (`laid`). Dredging comes by barge (`lines/line-loads.ts`).
- **Demolition** is a job too (`grid.razeJobs`).
- **Instant paths** remain for the editor, fixtures and tests (`roadWorks` off), and for anything the AI lays.

## Open

- **A house's floors appear whole.** It grows a floor or a tier from baked parts (`houses/models.ts`, `tiles-renderer`), with no frame or shell stage.
- **A sewer trunk and a dredged channel are all or nothing.** They go on the map only when the last cell is done (`laid` stays 0). A main does not wait like this.
- **A port's tier upgrade is instant** (`seaport-2`, `-3`). No quay extension and no cranes going up.
- **The AI's own mains and sewers are laid at once.** `orderLine` skips them when `aiActing()`. That covers the pilot's water desk (`ai/pilot/desks/water.ts` through `laySewerPath`/`layRoute`) and cooling routes.
- **Contract times were never balanced** against the early game's pace. The numbers in `CONTRACTS` are first guesses.
