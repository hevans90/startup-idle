# More places for Equity to go

## Where it stands (checked 2026-12-01)

- Equity has one sink: the skill tree (`game/skill-tree.ts`, `state/prestige.store.ts`): 190 nodes, `nodeCost` 1 × 1.03ⁿ, about 27,000 Equity in all, the last node ~456.
- A sale pays `15 · √(accrued ÷ 1000)` Equity × multipliers (`equityForAccrued`, `game/acquisition.ts`). An Ascension banks `0.7 · (0.4 · runs + 3 · √Equity + peakAgents/2)` Weights (`weightsFor`, `game/ascension.ts`). The Machine (`game/machine.ts`, with head starts now) is 38 nodes, ~1,470 Weights if every one were bought (exclusive keystones counted).
- The founder screen has been reworked (list, detail, Equity popover with the bonuses, quiet foot buttons): `molecules/founder-select.tsx`, `founder-card.tsx`, `permanent-bonuses.tsx`.

## Open

### Weights for Equity

- A **Buy Weights** control in the Machine and on the founder screen's Weights figure. Nothing like it exists.
- Price rising with each bought (first guess `100,000 × 1.1^bought`), the count kept forever. One action spends Equity (`prestige.store`) and adds Weights (`generation.store`).
- First measure what late sales pay in Equity (a profiled late save, or the cadence sim pushed on) and set the price so late on it is a few Weights a sale.
- Once the Machine is bought out Weights have nothing to buy. Flagged, not planned.

### A mastery tree per mechanic

- Small trees bought with Equity from the first sale, beside the main tree; each counts its own nodes for price (~25 for the first, ×1.08). Nodes change **how something works**, like the Machine's notables.
- Trees: Roads, Water, Fleet, Town, People, Projects, Harbour, Nature (~25 nodes each: minors, ~6 notables, a keystone out of 3).
- Tabs along the skill-tree overlay (Company · masteries · Machine), drawn by `molecules/skill-tree/skill-tree-canvas.tsx`; data in a new `game/mastery.ts` from the tree's cluster generator; effects through `cultureNow` / `resolvePrestigeModifiers`; saved as `prestige.store.mastery` with its own version.
- Start with the framework and one tree (Roads), then a tree at a time. Open: all eight, or fewer?
