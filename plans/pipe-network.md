# Pipes and sewers: what is left

Mains, sewer connections and trunks are one graph, solved as flow beside the water. This plan keeps only what is not built. (Folded in: the open bits of the old `pipes-and-slop`, `underground-sewers`, `pipes-overhaul`, `pipe-rendering` and `datacentre-water` plans, which are otherwise built.)

## Where it stands (checked 2026-12-01)

- **Graph:** `pipeGraph` (`world/pipes/graph.ts`); one report type (`pipes/report.ts`, `pipeReports` in `pipes/reports.ts`); one tick, `stepPipes` (`pipes/tick.ts`).
- **Water mains:** link-node solver (`pipes/hydraulics.ts`), run by `runMains` in `water/mains.ts`; on the device by `fluid/gpu/pipes.ts` (`packMains`, `runOnDevice`), host fallback where there is no device. One fouling strength a network (`mixIn`). Bursts are set on the host (`setBurst`).
- **Sewers:** grade solve `solveSewers` (`sewers/solve.ts`, networks off the graph); storage and routing `stepSewers` (`sewers/flow.ts`); storm drains drained on the device (`stormOnDevice`); a drowned outfall passes less (`DROWNED`), judged off the host's surface reading.
- **Slop in water:** `ColumnField.foul`, on both solvers; `water/pollution.ts` only reads it.
- **Tools and readouts:** `water/main-stroke.ts`, `pipes/connect-points.ts`, `pipes/stroke-route.ts`, `pipes/profile.ts`, `pipes/suggest.ts`, `pipes/overview.ts`, `pipes/stretch.ts`; cards in `play/main-card.tsx`, `play/sewer-card.tsx`, `play/suggest-card.tsx`, `play/pipe-list.tsx`.
- **Look:** `render/pipe-mesh.ts`, `pipe-gpu.ts`, `pipe-glass.ts`, `pipe-live.ts` (state texture), `mains-layer.ts`, `sewer-layer.ts`.

## Open

**The sewers' side of the device exchange**
- An outfall still pours as host arrivals; water never runs back up a drowned outfall (the slowdown exists, the reversal does not).
- A manhole surcharges by the host's count, not by pressure.
- A burst is still drawn and poured by the host.

**Fouling in the pipes**
- A main is one mix a network: no front moves down it, a two-intake main is one strength. Per-node strength would need a word a node in both pipe solvers.
- Spray off a fouled fall carries a material, not a strength.

**Checks**
- `__gpuCheck` (`fluid/gpu/check-live.ts`) compares neither `foul` nor the pipe pass's node heads.

**State on the picture**
- Mains above ground don't read the state texture (`pipe-live.ts`): their glass writes its own numbers a vertex, and a network's trouble colour rewrites its vertices.
- The Water overlay's chevrons point by distance from the intakes (`mains-layer.ts`), not by each link's flow.

**Tools**
- `pipes/suggest.ts` offers a slop port with no manhole in reach nothing; it could offer a trunk (the AI's `trunkRoute` in `world/ai/sewer-ai.ts`).
- Suggestions don't ask an inlet's thirst: a full building's free inlet is offered routes too.
- Stretches (`pipes/stretch.ts`) are mains and connections only; a trunk's card has no stretch widen or delete.
- Sewers start empty on a loaded map (mains start full): a few seconds' lag.

**Wording and cleanup**
- The Slop card still says "per bore" (`play/slop-card.tsx`); the player's word is "wide".
- Code identifiers still say lateral and node where the player reads connection and manhole.
- `render/drips-gpu.ts` still has the pipe-bar kinds nothing draws since the old pipes were deleted.

**Question**
- Should a sewer lift station need power (and go down in a blackout event), or only money a second as now?
