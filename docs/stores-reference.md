# Stores

Every Zustand store in `src/state/`. "Key" is the `localStorage` key of a saved store. "Sale" and "Ascension" say what happens to it then (see `src/simulation/reset-game-stores.ts`). "Reset game" (`resetAllGameStores`) clears all of them except `calendar`, `theme`, `global-settings` and `game_version`.

## Saved

| Store (file) | Key | Holds | Sale | Ascension |
| --- | --- | --- | --- | --- |
| `useMoneyStore` (money) | `money` | Cash | Reset | Reset |
| `useGeneratorStore` (generators) | `generators` | Employees by kind, employee management, satisfaction scores | Reset | Reset |
| `useTeamLeadersEmployeesStore` (team-leaders) | `team-leaders-store-v1` | Leaders on the payroll and the bonuses of those let go | Reset (by the generators reset) | Reset |
| `useInnovationStore` (innovation) | `innovation` | Innovation, its unlocks and managers | Reset | Reset |
| `useValuationStore` (valuation) | `valuation` | Valuation, what accrued this run, board mandate levels | Reset, mandates kept | Reset, mandates kept |
| `useUpgradeStore` (upgrades) | `unlockedUpgrades` | Bought upgrade ids | Reset | Reset |
| `useAiSingularityStore` (ai-singularity) | `ai-singularity` | The AI meter, 0 to 100 | Part kept (`afterSale`) | As at a sale |
| `useAgentsStore` (agents) | `agents` | AI agents running | Reset | Reset |
| `useTrainingStore` (training) | `training` | The training run under way; the AI's skills | Reset | Reset |
| `useFounderStore` (founder) | `founder` | The chosen founder | Cleared | Cleared |
| `useSessionStore` (session) | `session` | The company's own settings: last seen, founding time, map choice, term sheet, hints, events, the AI's takeovers and wallet, AI mode | Reset | Reset |
| `useLinkedOutStore` (linkedout) | `linkedout` | Job posts, applicants, connections | Posts reset, leaders become connections | Same |
| `useQuestStore` (quest) | `quests` | The AI's story: choices, disposition, record, the founder marks waiting for the Ascension (`marks`) | Map site cleared | Arc closed into the record |
| `usePrestigeStore` (prestige) | `prestige` | Equity, the skill tree | Kept | Kept |
| `useExitsStore` (exits) | `founder-exits` | Sales per founder, best exit | Kept | Kept |
| `useVapeAchievementsStore` (vape-achievements) | `vape-achievements` | Achievements and vape juice | Kept | Kept |
| `useGenerationStore` (generation) | `generation` | Sales this generation, behaviour log, Weights, modules, the Machine, fused traits, the book's marks bound to each founder (`imprints`), past generations | Sale counted | Moves on to the next generation |
| `useCalendarStore` (calendar) | `calendar` | The year on the map | Kept | Kept |
| `useGlobalSettingsStore` (global-settings) | `global-settings` | Sidebar tab, day and night, sound, FPS | Kept | Kept |
| `useThemeStore` (theme) | `theme` | Light or dark (first run follows the OS) | Kept | Kept |
| `useVersionStore` (version) | `game_version` | Last version seen. See [persistence.md](./persistence.md) | Kept | Kept |

## Not saved

| Store (file) | Holds |
| --- | --- |
| `useWorldStore` (world) | The map in memory and the editor's session. The map saves itself (see [persistence.md](./persistence.md)). |
| `useCommsStore` (comms) | Messages to the player: alerts, reports, notices, hints |
| `useCounterStore` (counter) | The AI's answer to a refused takeover |
| `useTalkStore` (talk) | The negotiation under way |
| `useAscensionUiStore` (ascension-ui) | Whether the Ascension has been put off |
| `usePilotView` (pilot-view) | What AI mode's pilot is doing, for the sidebar |
| `useSkillTreeUiStore` (skill-tree-ui) | The skill tree node under the cursor |
| `useAnyPopoverStore` (modifier-popover) | How many popovers are open |
