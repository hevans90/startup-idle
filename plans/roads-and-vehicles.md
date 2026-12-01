# Roads and vehicles: what is left

Merged from road-building, roads-quality, procedural-roads, traffic-overhaul,
vehicle-drivers and baked-cars, all of whose main work is built.

## Where it stands (checked 2026-12-01)

- **Roads are ordered, not bought** in the game (`roadWorks` on): `world/roads/jobs.ts` (`RoadJob`, crews survey/earth/base/tar/line, lengths opening), `roads/job-loads.ts`, `render/road-works.ts`, `render/road-plant.ts`. The editor and `simulation/pilot-run.ts` with `instant` lay at once. Deleting road is instant and free; a bridge tile is priced as a road tile (`roadCost`, `game/build-cost.ts`).
- **A stroke grades its ground** and spans water as a bridge deck: `roads/grade.ts`, `roads/ramp-derive.ts` (`PAVED_RAMP_RISES = [1, 2]`).
- **Every road is painted in code**: `roads/looks.ts` decides, `render/road-paint.ts` paints; wide-road markings from the lane graph in `roads/marks.ts`; street/junction split in `roads/streets.ts`. The old sprite sheet and its label files are gone.
- **Traffic** on the lane graph (`agents/lanes/graph.ts`, `drive.ts`, `walk.ts`), parking (`agents/parking.ts`), buses (`agents/buses.ts`, `bus-routes.ts`), emergency services (`agents/emergency.ts`), lamps (`agents/lamps.ts`, `render/car-glow.ts`), walker life (`agents/walker-life.ts`). Caps 80 cars (`MAX_CARS`).
- **Vehicles are baked** from models (`agents/cars/models.ts`, `raster.ts`, `bun run bake:cars`) at `CAR_RES = 2`, with baked pitch and snow frames, into KTX2 pages fetched by model as they are first needed (`car-sheet.ts`). Drivers and passengers are people-sheet sitters drawn between the car and its "over" layer (`cars/crew.ts` `crewFor`, `cars/occupants.ts`).

## Open

- **Grade-separated junctions and slip roads** as geometry: a highway still meets every side road at grade.
- **A price for earthworks**: a graded stroke costs only its fresh tiles (`roadCost(fresh)`), however much ground it moves.
- **Worn edges on road lines close up** (`road-paint.ts` wear covers the surface, not the markings).
- **Vehicle choice by place**: `fleet.ts` `modelFor` picks by a hash of the id and the kind only. Ideas: more vans near works, SUVs and coupés where `beauty` is high, taxis near shops.
- **The Shuttle Bus's model by culture level** (minibus → single-decker → double-decker/coach); today it is `BUS_PICKS` by id.
- **Sharper cars close up**: one sheet at 2 texels a world px; a higher-resolution set of pages for high zoom was planned and never built. Measure softness at zoom 8 and texture memory before starting.
- **Retire the box cars**: `?cars=boxes` (`car-sheet.ts`) and the vehicle half of `drawMoverFront` (`town-render.ts`) remain; the band choice for vehicles still reads `drawMoverFront`'s base points, so those must come from the sheet's JSON first.
- **Small traffic leftovers**: no siren sound (no `Sfx` for it in `audio/sound.ts`); off-screen movers step at full rate (an idea was ¼ rate with no pose work — measure on `bigtown` before doing it).
