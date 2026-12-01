# Farms: what is left

Was `farms-and-flood-walls.md`. Flood walls are fully built and dropped from it.

## Where it stands (checked 2026-12-01)

- **Unlocks:** the Agritech Lab grants `farms`, the Climate Lab `floodwalls` (river maps
  only). Both are in `game/projects.ts`, and their first farm and first wall are built in
  `world/landmarks/late-land.ts`.
- **Farms:** one harvest a season (`vegetation/crops.ts` `HARVEST_AT`, `reap`/`reapSeason`
  in `vegetation/step.ts`). The farms keep their own clock while Seasons is off
  (`world-scene.tsx`). Fields are claimed again after each harvest (`claimFields`). Each
  farm costs ×1.2 the last (`FARM_STEP`, `game/build-cost.ts`), and each one's last pay is
  kept in `farms/ledger.ts`. Fresh food is +4 mood (`mood-rules.ts`). The reach preview is
  `render/farm-reach.ts`.
- **Products:** oat milk with silo, vans and café stock (`farms/oat-milk.ts`); slop compost
  as a processor kind; Drone Farming in `game/machine.ts`, with the drones and dish in
  `farms/farm-drones.ts` and `ai/ai-layer.ts`; ground truth in `game/ground-truth.ts`.
- **Flood walls:** `floodReach` (`events/flood-reach.ts`), the flood line
  (`render/flood-line.ts`), `floodRisk` −8, the "in the river" refusal, the wall readout
  and `play/wall-card.tsx`. The levee is in `events/levee.ts`. The `flood` and `farms`
  fixtures exist.

## Open

- **Farm preview:** the pale tint on homes that would gain Fresh food is not built.
  `farm-reach.ts` shows only the fields.
- **Harvest under the drone:** drones sweep after a harvest, but the crop is not cut along
  their sweep line, and labelled parcels don't flash a grid.
- **Compost visuals:** there is no muck-spreader in spring and no deeper green on fed
  fields. Only the heap is drawn (`structures/projects/looks.ts`).
- **Balance:** farm payback (aimed at ~45 min for 30 fields) is not in any sim.
  `simulate-map-run.ts` knows nothing of farms.
