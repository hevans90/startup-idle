# The AI meter, the takeover and the Ascension: what is left

## Where it stands (checked 2026-12-01)

- The meter sleeps till a Data Centre stands (`aiAwake`, `stageNow`, `liveMeter` in `state/ai-singularity.store.ts`); its status, rate parts and next stage's brings/takes come from `game/ai-stages.ts`, shown in `molecules/ai-tab.tsx` and `ai-singularity-readout.tsx`.
- Choices in force are listed in the AI tab (`quest-ui/dossier.tsx`). A refusal sticks (`session.aiRefused`) and the AI counters (`quest-ui/quest-layer.tsx`, `answerCounter` in `world/ai/ai-runner.ts`). Each family announces in its own voice (`game/quests/takeover-voices.ts`). What the AI took cannot be demolished.
- With AI mode on, its takeovers go through the pilot's Its own desk (`world/ai/pilot/desks/own.ts`). The Lattice says what it waits on (`latticeWaits`). The sequence plays once per 100% (`session.aiSequenceSeen`). The recap has a Machine button (`molecules/ascension-recap.tsx`).

## Open

- **A beat on the map for the ending.** About 4 s between the verdict and the glitch-out, one per ending group (release, merge, steward kind, leash kind, sovereign kind); calm mode skips it. Today `negotiation-screen.tsx` goes straight from the verdict's Ascend to `GlitchOut`.
- **Chapters that answer the company's problem now.** Each chapter would offer one option that fixes something wrong with this company (a thirsty Data Centre, a kind with low morale, no road to the bank), paid for on one axis. Options are fixed lists today (`Option` in `game/quests/types.ts` has no condition on the world).
- **Use the two idle objective kinds.** `aiBuilds` and `agentsRunning` are scored (`quests/objectives.ts`, `quest.store.ts`), but no chapter in `book*.ts` or `chapters.ts` sets either one.
- **Sound when it is held at 95.** `sfx` already plays when the Lattice is placed, when it finishes charging and when the sequence starts. Nothing plays when the meter stops at the Lattice line.
