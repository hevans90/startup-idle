# Disasters you can see

## Where it stands (checked 2026-12-01)

- `render/disaster-fx.ts` syncs what each disaster shows once a second: heat haze and steam (`HAZE`, `STEAM`), flames, smoke, smoulder and embers for a fire, spray off a burst main, brown bubbling off a backed-up sewer's manhole, a striped barrier and two cones on a road-works tile.
- `render/juice.ts` runs the emitters (`Recipe`, a shared mote budget; spent motes parked in their band, `parkOf`).
- `render/lights.ts` `conditionsOf`: a glow by cause, shown day and night (heat, fire, closed, works).
- `render/decals.ts`: a scorch after fire, cracks after a quake, painted per tile and faded once rebuilt.
- The events are in `world/events/defs/` (fire, burst-main, sewer-backup, blackout, earthquake, drought, heatwave, road-works, inspector, flood, wildfire).

## Open

- **Drought: nothing on the ground.** The drought (`events/defs/drought.ts`) stops the river coming onto the map, but the drained bed looks like any bed. Planned: a cracked, pale mud look on tiles the drought has drained, fading once water is back. A `decals.ts` kind or the ground shader. The bed's look only; the water stays the solver's.
