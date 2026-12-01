# Seaports: what is left

Every phase of the seaports rebuild is built. This file lists only the loose ends.

## Where it stands (checked 2026-12-01)

- **Placing:** a port faces the water. It is placed by hover, and the bank is read from
  `grid.pool`: `validatePort`/`planQuay`/`straightenFor` in `structures/place.ts`,
  `boats/quay.ts`, `render/port-guide.ts`.
- **Ships and channels:** three ship classes (`boats/classes.ts`), anchorage and
  `PATIENCE` (`boats/traffic.ts`), and the Dredge tool. Fittings are in
  `boats/fittings.ts`, `trade.ts` and `play/port-card.tsx`.
- **Port extras:** the yard and lorries (`boats/yard.ts`), the slop loader
  (`boats/slop-loader.ts`), ferry links (`boats/ferry-links.ts`, read by
  `agents/commute.ts`) and the investor's yacht (`callInvestor`).
- **Looks:** the baked fleet includes the tug (`boats/models.ts`). Cranes are in
  `structures/cranes/`, and wake foam is marked on the water (`foamWake`).
- **Ice and balance:** ice shuts ports to ships (`Traffic.ices`). Ports are balanced
  through the real traffic in `simulation/port-balance.test.ts`.

## Open

- **Ports are not in the map sim.** `simulate-map-run.ts` has no rivers or ports, so what
  ports, the slop loader's bill, the ferry and the yacht add to a run's pacing is
  unmeasured.
- **The slop loader:** its tank is not saved and starts empty on load. There is no barge
  model of its own (the lighter's hull stands in), and the bill shows only in the money.
- **The ferry:** nobody is seen crossing. Cars and lorries don't use the link, which works
  whether or not ferries run.
- **Straightening:** the ghost doesn't show which bank tiles will be filled or cut, it costs
  nothing extra, and upgrading a port doesn't straighten.
- **Tug:** no tow line is drawn. The room-to-turn check (`basinAt`, nine tiles) was not
  re-derived from the swing.
- **Yard:** a box set on a lorry doesn't ride away on it. Ports I and II have no yard
  gantry.
- **Wake:** the foam is soft and a column wide, with no crisp arms close up.
