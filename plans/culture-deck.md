# The culture deck

## Where it stands (checked 2026-12-01)

- 29 cards, tags and sets, ranks with a rank-3 rule, offers, rerolls, the journal: `game/culture.ts` (`CARDS`, `TAG_SETS`, `TRACK_PACE`, `TRACK_AI`), read through `game/culture-now.ts`; deck state in `state/generators.store.ts`.
- UI: `molecules/innovation/culture/culture-board.tsx`, `culture-card.tsx`. Autopilot: `world/ai/autopilot-people.ts` (never takes AI-family cards).
- Map flavour: `world/render/culture-props.ts` (`PLACES`) and the street traffic in `world/agents/town` (fewer cars, buses, vans; see `town.test.ts` "the culture deck on the streets").

## Open

- **Open Plan has no look in the town** (no `PLACES` entry, nothing elsewhere).
- **The AI families (Agentic, Hallucination, Safety) have no look in the town.** First ideas: racks blink/glow, drones over racks, question marks over offices, fences or a red button at the Data Centre.
- **The managers' track multipliers** (`bonusMultiplierGrowthPerTier` ~1.03 a tier in `state/innovation.store.ts`) still feed the economy through `game/modifiers.ts`, though the deck's design said they go. Drop them and make up the difference in base rates, or keep them?
- **Kind-only cards for 10x devs:** only Sabbaticals. More, or fine?
