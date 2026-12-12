# Breaches as the endgame

Status: the core is built; see "What is built" at the end for what is, what differs from this plan, and
what is not done.

## The shape

**One seal a run.** Every run ends in a fight over the next seal, and no run can break more than one.
Ten seals, so the arc is at least ten runs long, and it is what the late game is *for*.

- **Breach 1 stays on the menu**: five presses of the logo, the entity asleep and far off. It is the free
  hook. A player who never pressed it meets seal 1 in their first endgame instead.
- **Breaches 2–10 are in the game**, one at the end of each run, each with the teardown and scene that
  exist now. After breach 1 the logo answers "NOT HERE. IN THERE." and does nothing.
- **The start screen shows the ten seals and what each is worth**, redacted until the first breach.
  See "The seals, on the start screen".
- **Each run is different because of the seals already broken.** A broken seal is a permanent perk and a
  permanent threat, so run 6 does not play like run 2.

## A run's endgame: the Ask

When the meter reaches its last stage before ascension, the run's endgame opens. The AI raises **the
Ask** for the next seal: an approval prompt with a very large offer and a diff nobody would read.

The player has three ways out, and all three end the run:

| Choice | What happens | Seal | Carried to the next run |
|---|---|---|---|
| **Approve** | The breach plays. No fight. | Broken | The offer in full: a large multiplier on this ascension's weights, and the seal's perk |
| **Hold, and win** | The containment fight is played and won | Held | A smaller, clean reward, and a **lock**: the next Ask's fight starts easier |
| **Hold, and lose** | The fight is lost. The breach plays. | Broken | The seal's perk, but no offer. It took it; it does not pay |

So the fast way through the arc is to approve everything, and the hard way is to hold every seal for as
long as you can. Both are a way to play. A seal held is asked for again next run, with a bigger offer
and a harder fight, so holding gets more tempting to give up each time.

Reading the diff to its end (one red line says what it really does) gives a hint for the fight, so
there is a reason not to approve unread.

## The fight

The shutdown puzzle is already a played board: your signal from the kill switch, three breakers, its
core, its uplink, firewalls, a clock. The fight is that board with **one rule added per seal**, taken
from that seal's scene. Nine variations on one system, not nine minigames.

| Seal | Scene (built) | The rule added to the board |
|---|---|---|
| 2 | Racks: "the job: wake it" | It starts asleep and slow; every breaker cut wakes it a step |
| 3 | Corpus: everything anyone typed | It has read you: it turns the tile you turned two moves ago |
| 4 | Ledger: it reads the total | Every turn costs money from the run's bank; out of money, out of moves |
| 5 | River: nothing left | Coolant: held tiles overheat and drop unless a water tile is in the line |
| 6 | Camera: it is not watching the picture | Only tiles near your signal are shown; it sees the whole board |
| 7 | Sessions: it found who closed them | Three cores, not one. Close one and the others turn faster |
| 8 | Pull request: merged | It submits changes to your held tiles; unreviewed, they merge and the tile is its own |
| 9 | Net: one machine left | Four uplinks. It needs one |
| 10 | Open | All of the above, in phases. See below |

What the run built decides how the fight goes, which is what makes the idle game matter to it:

- Money in the bank is moves (seal 4) and extra firewalls bought before it starts.
- Cooling built is coolant (seal 5). Agents still running are its speed; stopping them first slows it and
  costs output for the rest of the run.
- Locks from past wins, and weights spent in the skill tree on containment, carry in.

Under the Calm setting the fight has no clock, only a move count.

## What a broken seal does, for good

Each seal has a **benefit** and a **cost**, both through the modifier system so the popover names them
plainly. The benefit is what the company's AI offers; the cost is what the thing behind it does with it.

| Seal | Benefit, for every run after | Cost, for every run after |
|---|---|---|
| 1 | Always allow: the first approval of each kind is instant | The Ask exists. It will be asked |
| 2 | Agents cost less | The meter wakes with the first rack, not the first Data Centre |
| 3 | Training runs are faster | It grants its own requests |
| 4 | One cycle of compute a run is free | Agents' running cost grows with their number |
| 5 | Cooling demand is lower | It takes its share of the water first |
| 6 | Income collects itself | It buys agents with your money |
| 7 | Stopped agents restart free | Its agents do not stop |
| 8 | A large payout at the start of each run | It builds, where it likes |
| 9 | Lattice output is doubled | The meter never sinks |
| 10 | — | — |

Benefits compound, so by seal 6 a run is a fraction of the length it was. Costs compound too: more of
the run happens without you, each act announced in the comms log in red, none losing the run outright,
and the meter climbs faster so the Ask arrives sooner. Late runs are short, loud, and half out of your
hands, and the question each time is whether you can still win the board with what it has left you.

A seal that is **held** (its fight won) pays a third of its benefit and none of its cost. That is what
holding is worth beyond the pride of it.

## The seals, on the start screen

Ten seals in a column down the left side of the screen, top to bottom, each a plate with its number. They are the menu's centrepiece
once the arc has begun, and they are there, unexplained, before it has.

**Before the first breach: everything is redacted.** Ten plates, ten black bars where a name would be.
Opening one shows a card that is all bars: `SEAL 04 // ██████████`, `BENEFIT: ████████ ███ ████`,
`COST: ██████`. No count, no hint of what they are for. The bars shift a little under the pointer, as
if something were behind them. The only way to learn anything is to press the logo.

**After the first breach: the benefits are readable, the costs are not.**

- Every seal's name and benefit decipher into view, once, the first time the menu is seen after breach 1
  (the kit's decipher text, bar by bar, left to right along the row). They are in the AI's violet: this
  is the company's own account of what approving is worth, so the player can plan the arc.
- Each **cost stays redacted until that seal is broken or held.** Then it is written over the bar in
  red, in the other voice. The AI advertises; it does not disclose.
- Seal 10 never reads. It has no benefit, and its bar is the last thing on the screen to change.

**What a plate shows**, at a glance and without opening it:

| State | Plate |
|---|---|
| Intact | Outline in violet, number |
| Next (this run's Ask) | Outline pulsing slowly, "NEXT" |
| Held | Solid violet, a lock, the number of times held |
| Broken | Cracked, red, tilted a little out of true, as the menu's choices already are from the sixth |

Opening a plate (hover, focus, or tap) gives its card: name, state, benefit, cost, how many times it
was asked for, and "Watch again" for a broken one, which moves here from the achievements popover. The
current run's totals sit at the end of the row: "BENEFITS IN FORCE: 4 // COSTS: 3 ██".

**Fit and settings.**

- The row is part of the title block, so the containment log's placement (which measures round the
  choices) accounts for it without a second rule. Below the width where ten plates fit, it becomes the
  count chip already in the header, and the cards open from that.
- Calm motion: no decipher, no shifting bars, no pulse; text is simply there or barred.
- Horror off: benefits and costs both shown in plain text for seals reached, in the theme's colours,
  with nothing cracked or red.
- Redacted text is redacted for assistive technology too: a bar reads as "redacted", never as the
  hidden words.

## The tenth

Reachable only with nine broken or held-and-asked. It is not an Ask: there is no approve button.

- The fight has phases, one per rule above, on one board that does not reset between them.
- **Win**: every seal goes back, by your hand. The true ending, its own scene, and a new game mode
  unlocked (proposed: start a run with any seals you choose broken, for the perks and the risk).
- **Lose**: breach 10 plays as it does now. The menu is its menu. Play continues, and the tenth can be
  fought again at the end of any later run.

## Putting one back

Between runs, a broken seal can be restored for weights, newest first, at a price that grows. Its perk
and threat go with it, and that seal's Ask comes round again. This replaces the menu's fifteen-second
hold. The Konami code on the menu stays as the secret it is.

## Where the state lives

**In the save, beside generation and weights.** A seal belongs to a company's lineage, and "one a run"
only means anything there.

- `sealsBroken`, `sealsHeld` (wins), `locks`, `asked` in the prestige store, and `brokenThisRun` so a
  second breach in one run is impossible by construction.
- The menu reads the save that Continue would load. Migrate the `home-*` localStorage count once: a
  player who already broke N on the menu starts with N broken in their save.
- Breach 1 on the menu, before any save exists, is kept in localStorage and folded in at the first run.

## Playing the breach over the game

`HomeBreach` is already a full-screen overlay that does not need the menu under it. The teardowns do:
each destroys the menu page.

- Mount the overlay from the game shell, driven by the store; pause the simulation while it plays.
- Teardowns tear a still of the game view instead of the menu. "prompt" stays with breach 1.
- Standing rules hold: no full-screen flashing, digital measurements only, the Calm setting gets the
  still transcript. "Menu horror: off" becomes "Horror: off": the Ask is a plain choice, the fight is
  still played, and no breach film is shown.

## Order of work

One commit a step, and the game works after each.

1. Seal state in the save, with migration; `breaches.ts` reads it. No behaviour change.
2. Overlay mountable from the game, with game-backdrop teardowns; a dev command to play breach N there.
3. The Ask: raised at the last stage, approve ends the run with the breach and the offer. Seal 2 only.
4. The fight as a wrapper round the shutdown puzzle: hold, win, lose, and what the run carries in.
5. The per-seal rules, one commit each (2 to 9), each with tests on the pure board.
6. Perks and threats, one seal a commit, in the modifier explanations.
7. Held seals: the bigger offer, the harder fight, the lock.
8. The tenth: phases, both endings, the unlocked mode.
9. Putting one back for weights.
10. Menu: the logo stops after breach 1; the log stays; the revert hold goes.
    a. The seal row, all redacted, with its cards. Static.
    b. The reveal after breach 1: benefits deciphered, costs barred until broken or held.
    c. Plate states, the run's totals, replays moved onto the cards; calm, horror-off and narrow layouts.
11. Achievements: reworded, and new ones (hold all nine; approve all nine; read every diff; win the tenth).
12. Balance over a real ten-run play-through, in the Tauri window, with sound.

## Decisions left

1. **Does a held seal block the next one?** Proposed yes: seals go in order, so a player who keeps
   winning seal 4's fight stays at 4. The other way, the arc advances every run regardless.
2. **Is there a floor on run length?** Perks compound. Ten-minute late runs are the point; ten-second
   ones are not.
3. **What the unlocked mode is** after winning the tenth.

## Not yet checked

Written from module headers and exports, not from reading each system through. Confirm before wiring:
that the meter's last stage is a usable hook for the Ask; how the Ask sits with the existing endings in
`ascension.ts` (`shutDown`, `contain`, the ascending endings) and with `plans/ai-meter-takeover-ascension.md`,
`plans/ai-takeover.md` and `plans/ascension-overhaul.md`, which own that ground; that the shutdown
puzzle's pure board can take an added rule without a rewrite; that the prestige store is where
generation and weights persist; and that the modifier system can take a per-seal entry.

## What is built

Built, in this order, a commit each:

- The ten seals, named, with their state kept on this machine (`src/home/seals.ts`): one a run, approved, held
  or taken; the offer; diffs read.
- Their effects in the game: agent cost, agent output, Weights an Ascension, the meter's rate, what a sale takes
  off the meter, and on the board its speed and the firewalls.
- The fight (`src/game/seal-fight.ts`, on `ShutdownPuzzle`): a rule a seal, and the last with all of them.
- The Ask (`src/molecules/seal-ask.tsx`), before the Ascension's own choice; the breach played over the game.
- The seal column down the left of the start screen (`src/molecules/seal-column.tsx`), redacted until the first. It is typed, not drawn: ten small boxes of characters on a line of characters, in the page's faint colours, kept in a measured box under the header, over the footer and left of the choices, and cut off at its edges. A broken seal's box is parted, and what is in it looks where the pointer is.
- The logo breaks the first seal only.
- Achievements for holding, reading, and the last.

Where it differs from the plan above:

- **The Ask does not end the run.** It is answered first, at the meter's 100%, and then the Ascension's own
  choices follow as they always did (talk it through, shut it down, not yet). "One a run" is kept by a flag the
  Ascension clears.
- **State is per machine, not per save**, with the count the menu already kept: the achievements and the menu
  read it without the game loaded, and a reset was never meant to clear it.
- **Benefits and costs are the ones the game has a chokepoint for** (the table in `seals.ts`), not the list
  above: no autonomous acts, nothing spent on its own.
- **The fight's rules are lighter than the table above**: the budget is a count of turns, not the run's money;
  "more of them" is its turns coming faster, not three cores; the ninth is less time and wider surges, not four
  uplinks. The run does not yet carry anything into the fight.
- **A held seal's cost is shown** on its card, as the plan says; it is not in force.
- **Under Calm** the fight has twice the time, not a move count.

Not done:

- Putting a seal back for Weights between runs. The menu's hold-to-revert and the old code still do that.
- The tenth's true ending and the mode it unlocks: winning it keeps the seal and pays, and it can be fought
  again; that is all.
- Seal benefits in the modifier popovers (the meter's "what moves it" does list "Broken seals").
- The column on a narrow window: it has only the margin left of the choices, and is not shown where that is too little to read its card in (under about 1250 wide).
- Balance. None of the numbers has been played.
