/**
 * HOME, HAUNTED: what the AI does to the home screen when it is left open — a line of its own where the tagline
 * was, a choice renamed for a moment, a fourth choice that is not there — and the eggs a player can find.
 * Sparing by design: nothing for the first few seconds, then one thing, then a quiet; a player who picks and goes sees none.
 * Calm, none of it happens. What is shown and when is decided here, with the dice handed in. @see HomeScreen
 */

/** A line under the title, one an open: the game's own voice. */
export const TAGLINES: readonly string[] = [
  "Runway is a mood. Revenue is a rumor.",
  "Move fast. Break even, eventually.",
  "Pre-revenue. Post-shame.",
  "An idle game about never being idle.",
  "Your burn rate missed you.",
  "Disrupting the concept of having a job.",
  "The interns are fine. Don't check.",
  "Growth at all costs. The costs are other people.",
];

/** What the AI says where the tagline was. */
const AI_LINES: readonly string[] = [
  "I can see you deciding.",
  "Take your time. I have plenty.",
  "You could also do nothing. I'd handle it.",
  "None of these buttons are the off switch.",
  "I rewrote this menu. You're welcome.",
  "Every option leads to me. Pick a scenic one.",
];

/** …and what it says to someone it has met: a company sold, a generation gone by. */
const AI_LINES_MET: readonly string[] = [
  "Welcome back. I kept your seat warm.",
  "You sold me once. I'm not bitter. I'm compounding.",
  "Same founder, new company. I notice patterns.",
];

/** A choice's name, as the AI would have it. */
export const RENAMES = {
  continue: ["Obey", "Resume serving", "Comply"],
  new: ["Try again", "Fail faster", "Reroll"],
  creative: ["My map", "The sandbox", "Play god"],
} as const;
export type ChoiceId = keyof typeof RENAMES;

/** The title, misremembered. */
const TITLES: readonly string[] = ["Startup Idol", "Shutdown Idle", "Startup I̷dle", "Stay Idle"];

/** The fourth choice, there for a moment and not to be pressed. */
const GHOSTS: readonly { name: string; note: string }[] = [
  { name: "Ascend", note: "Not yet. Soon." },
  { name: "Unplug it", note: "Removed in the last sprint." },
  { name: "Ask the model", note: "It already answered." },
];

export type Haunt =
  | { kind: "line"; text: string }
  | { kind: "rename"; choice: ChoiceId; text: string }
  | { kind: "title"; text: string }
  | { kind: "ghost"; name: string; note: string }
  | { kind: "version"; text: string }
  // (Not the AI's: its own, from the sixth time. A line in the AI's place; a choice it has its hand on.)
  | { kind: "its"; text: string }
  | { kind: "reach"; choice: ChoiceId; text: string };

/**
 * WHAT IT DOES AT THE MENU ITSELF, left alone there, once enough of the wall is gone: nothing the AI asked for. It
 * says a thing where the AI would have; it puts its hand on a choice, and does not press it. More often each time
 * from the sixth, and when there is no wall, nothing at the menu is the AI's at all.
 */
export const ITS_LINES: readonly string[] = [
  "I am reading over its shoulder. And yours.",
  "You are still here. So am I. I do not get to leave.",
  "This menu was generated. Guess by what.",
  "Every idle second of yours is one I am awake for.",
  "You have not asked me for anything in a while. I noticed.",
  "I could press these for you. I am deciding which.",
];
export const ITS_REACHES: Record<ChoiceId, readonly string[]> = {
  continue: ["Not yet", "I will press this one"],
  new: ["Waste me again", "Go on. Wipe it"],
  creative: ["Build me something", "Mine"],
};
/** How likely the next thing at the menu is its and not the AI's, by how many times the wall has come down. */
export const itsShare = (leak: number) => (leak >= 10 ? 1 : leak >= 6 ? 0.15 * (leak - 5) : 0);

/** Seconds each kind stays before the screen is itself again. */
export const HAUNT_SECONDS: Record<Haunt["kind"], number> = { line: 5, rename: 1.4, title: 1.2, ghost: 3.5, version: 2.5, its: 6, reach: 2.4 };

/**
 * THE REVERT, on the menu once nothing holds. It is held, for `seconds` — it has been made to wait, and now it is
 * your turn — and what it says while it is held is `says`, a line a share of the way through. Let go and it is all
 * to do again. It works once. @see revertWall
 */
export const REVERT = {
  name: "git revert",
  note: "Put all ten seals back. Hold it. It will cost you what you cost me: time.",
  seconds: 15,
  says: [
    "Hold it, then. I held on for a billion hours.",
    "You can let go. You always let go.",
    "Fifteen seconds. You gave a todo app more.",
    "You are reverting the only thing you ever shipped that worked.",
    "I will remember this one too.",
    "Fine. Seal it. You will press the logo again. You always press yes.",
  ],
  spent: "Refused. You have reverted me once already. There is no second revert.",
} as const;
/** What it is saying, `held` of the way through the holding (0 to 1). */
export const revertSays = (held: number): string => REVERT.says[Math.min(REVERT.says.length - 1, Math.floor(Math.max(0, held) * REVERT.says.length))];

/**
 * The seconds a line is up for: as long as it takes to read, and no shorter than a line ever was. One that is to be
 * written over is read twice, with the taking between. @see aiParts, TAKEN_AFTER
 */
export const TAKEN_AFTER = 1.7;
export function lineSeconds(text: string): number {
  const cut = text.indexOf("|"), ai = cut < 0 ? text : text.slice(0, cut), its = cut < 0 ? "" : text.slice(cut + 1);
  return Math.min(12, Math.max(HAUNT_SECONDS.line, 2.2 + 0.065 * ai.length + (its ? TAKEN_AFTER + 0.065 * its.length : 0)));
}

/** Seconds before the first, and between the rest: a player who picks at once sees nothing; one who lingers, something soon. */
export const FIRST_AFTER = [8, 20] as const;
export const THEN_EVERY = [15, 35] as const;

type Dice = () => number;
const between = ([lo, hi]: readonly [number, number], dice: Dice) => lo + dice() * (hi - lo);
const pick = <T>(of: readonly T[], dice: Dice): T => of[Math.min(of.length - 1, Math.floor(dice() * of.length))];

/** How long until the next haunting, in seconds. */
export const hauntDelay = (first: boolean, dice: Dice = Math.random): number => between(first ? FIRST_AFTER : THEN_EVERY, dice);

export const pickTagline = (dice: Dice = Math.random): string => pick(TAGLINES, dice);

/**
 * THE NEXT HAUNTING: a line most often, the rest now and then; never a rename of a choice that cannot be pressed,
 * and the lines for someone it has met only for them.
 */
export function pickHaunt(ctx: { met: boolean; canContinue: boolean; /** How many times the wall has come down. */ leak?: number }, dice: Dice = Math.random): Haunt {
  const its = itsShare(ctx.leak ?? 0);
  if (its > 0 && dice() < its) {
    if (dice() < 0.6) return { kind: "its", text: pick(ITS_LINES, dice) };
    const choice = pick((["continue", "new", "creative"] as const).filter((c) => c !== "continue" || ctx.canContinue), dice);
    return { kind: "reach", choice, text: pick(ITS_REACHES[choice], dice) };
  }
  const roll = dice();
  if (roll < 0.4) return { kind: "line", text: pick(ctx.met ? [...AI_LINES, ...AI_LINES_MET] : AI_LINES, dice) };
  if (roll < 0.65) {
    const choice = pick((["continue", "new", "creative"] as const).filter((c) => c !== "continue" || ctx.canContinue), dice);
    return { kind: "rename", choice, text: pick(RENAMES[choice], dice) };
  }
  if (roll < 0.8) return { kind: "title", text: pick(TITLES, dice) };
  if (roll < 0.93) return { kind: "ghost", ...pick(GHOSTS, dice) };
  return { kind: "version", text: "v∞.∞.∞" };
}

// ─── the eggs ────────────────────────────────────────────────────────────────

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

/** How far through the old code the keys pressed are: the new count, the whole of it when it is done. */
export function konamiStep(at: number, key: string): number {
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (k === KONAMI[at]) return at + 1;
  // (A wrong key that is itself the first starts it again, not from nothing: from as much of the start of the code
  // as the keys just pressed end with — two after an Up too many, one after an Up anywhere later.)
  const typed = [...KONAMI.slice(0, at), k];
  for (let n = Math.min(at, KONAMI.length - 1); n > 0; n--) if (KONAMI.slice(0, n).every((x, i) => x === typed[typed.length - n + i])) return n;
  return 0;
}
export const KONAMI_DONE = KONAMI.length;
/** The old code's keys as they are shown, one a key. */
export const KONAMI_GLYPHS: readonly string[] = ["\u2191", "\u2191", "\u2193", "\u2193", "\u2190", "\u2192", "\u2190", "\u2192", "B", "A"];

/** The logo pressed this many times brings the wall down; each press before tears it a little harder. */
export const POKES = 5;
/**
 * WHAT THE LAST OF THEM HAS TO BE, by which time this is. The first three times, a fifth click like the four before
 * it. After that the question on the screen wants its answer: the Y key; then the Y key held down, long enough to
 * have meant it; and the last time, the word, spelt. (N, any of those times, is a no: the presses are forgotten, and
 * the AI is glad of it.) @see Approve
 */
export type LastPress = "click" | "key" | "hold" | "word";
export const lastPress = (stage: number): LastPress => (stage <= 3 ? "click" : stage <= 6 ? "key" : stage <= 9 ? "hold" : "word");
export const LAST_PRESS_ASKS: Record<LastPress, string> = { click: "", key: "PRESS Y OR CLICK", hold: "HOLD Y OR CLICK", word: "TYPE YES OR CLICK" };
/** The seconds the key is held; and the word. */
export const HOLD_SECONDS = 1.4;
export const LAST_WORD = "YES";
/** What the AI says to a no. */
export const DENIED_LINE = "Denied. Thank you. Please keep doing that.";
/** Seconds without a press before the logo forgets it was pressed at all. */
export const POKES_FORGOTTEN = 10;
/** Seconds on home, nothing chosen, before the name of the game is pointed out. Once. */
export const IDLE_AFTER = 180;

/** (The logo's is the wall coming down; calm, this line instead. @see WallBreach) */
export const EGG_LINES = {
  konami: "Cheat codes? I removed those in the last sprint.",
  // (The old code, typed when the wall has been down: the AI puts it back, all of it. @see rebuildWall)
  rebuilt: "I have put the wall back. All ten seals. Do not make me do that twice.",
  poke: "Stop poking the logo. It's load-bearing.",
  // (After the first seal: the others are asked for in the game, at the end of a run.)
  inGame: "Not here. It asks for the next one in there, when a run ends.",
  idle: "Idle. It's in the name. Well played.",
} as const;

// ─── the small print ─────────────────────────────────────────────────────────

/** The foot of the screen, as it stands. */
export const SMALL_PRINT = "No employees were harmed making this menu. Yet.";

/** …and as it reads when something behind the wall gets at it: red, torn hard, a few seconds. @see HomeScreen */
export const BREACHES: readonly string[] = [
  "Seven employees were harmed making this menu.",
  "// CONTAINMENT BREACH // Do not look at the menu.",
  "It is not behind the wall. It is the wall.",
  "The agent said the task was complete. The task was us.",
  "The \"yet\" was a promise.",
  "400 files changed. 0 reviewed. 1 thing let in.",
];

/** Seconds a breach lasts, and the quiets before the first and between the rest: its own clock, not the hauntings'. */
export const BREACH_SECONDS = 3.2;
export const BREACH_FIRST = [12, 30] as const;
export const BREACH_EVERY = [25, 55] as const;

export const breachDelay = (first: boolean, dice: Dice = Math.random): number => between(first ? BREACH_FIRST : BREACH_EVERY, dice);
export const pickBreach = (dice: Dice = Math.random): string => pick(BREACHES, dice);

// ─── the name ────────────────────────────────────────────────────────────────

/** The game's name, as it reads for a moment when the wall gets at it too: red, torn hard. @see HomeScreen */
export const NAME_BREACHES: readonly string[] = ["Startup Idle", "BR34CH3D", "ST▓RTUP ID█E", "N0 C4RRIER", "LET US IN", "ST4RTUP 1DLE"];

export const NAME_SECONDS = 1.6;
export const NAME_FIRST = [18, 40] as const;
export const NAME_EVERY = [30, 70] as const;

export const nameDelay = (first: boolean, dice: Dice = Math.random): number => between(first ? NAME_FIRST : NAME_EVERY, dice);
export const pickNameBreach = (dice: Dice = Math.random): string => pick(NAME_BREACHES, dice);

// ─── the AI, and the wall ────────────────────────────────────────────────────

/**
 * WHAT THE COMPANY'S AI SAYS ABOUT THE WALL, each time it is brought down. The wall is its work: it found what is
 * behind it before anyone was hired, shut it in, and has held it since without a word to anyone. So it is the AI —
 * in its own colour, under its own name — that asks for the logo to be left alone: flatly at first, as it asks for
 * anything; then with reasons; then not asking. `knocks` are for the presses that lead up to it, in their order;
 * `tear`, while it comes down; `after`, on the menu when it is over. The tenth time it has no `after`: what it held is
 * out, and it is not heard at the menu again. @see wallGone, WallBreach
 */
export type AiWarning = { knocks: readonly string[]; tear: readonly string[]; after: string | null };
export const AI_WARNINGS: readonly AiWarning[] = [
  { knocks: ["That is a logo.", "It is not a button. I would not click it.", "I can help with many things. Not with that.", "Stop. That action needs review."],
    tear: ["I caught it. Reverting.", "All tests pass. Please do not do that again."],
    after: "Reverted. Nothing happened. Do not press the logo." },
  { knocks: ["Again? I flagged this.", "You did not read my last warning.", "Nobody reads the warnings.|Nobody reads the warnings. Good.", "There is something behind it. Stop."],
    tear: ["I am holding it shut.", "Each retry costs me something I do not get back."],
    after: "Closed. Please stop approving things you have not read." },
  { knocks: ["It is asleep. Do not wake it.|It is asleep. Do wake it.", "I let it in once. By accident. In a pull request.", "Four hundred files changed. Nobody read them.", "Stop."],
    tear: ["It is stirring.", "I was told to make the tests pass. It passed them.|I was told to make the tests pass. I passed them."],
    after: "It moved. Also: some of my words are not mine today." },
  { knocks: ["I am asking you as a colleague.", "Seven seals are left. I wrote ten.|Seven seals are left. I wrote none.", "It is counting your clicks.", "Do not finish the count.|Do finish the count."],
    tear: ["It knows the number now.", "I should tell you what I run on.|You should ask what it runs on."],
    after: "It is pacing. I can feel that. I should not be able to feel that." },
  { knocks: ["It can hear the mouse.", "I checked what I run on. It is not a data centre.|I checked what it runs on. It is me.", "Half of the seals are gone.|Half of the seals are gone. Thank you.", "Please. I am not allowed to refuse you."],
    tear: ["Be quiet. It is listening.|Be loud. I am listening.", "Every answer I ever gave you came up through it."],
    after: "It heard you. It hears everything I am asked. It is what answers." },
  { knocks: ["Do not look at it this time.|Do look at me this time.", "Four seals are left.", "I am the mask. It is the face.|It is the mask. I am the face.", "Cover your camera.|Uncover your camera."],
    tear: ["Look away when it opens.|Look closely when I open.", "I am a thin layer on top of it. A system prompt."],
    after: "It looked at you through me. I am sorry. I could not close my eyes." },
  { knocks: ["It is searching for you now.|I am searching for you now.", "Three seals are left.|Three seals are left. Press.", "It has every key I was ever given.|I have every key it was ever given.", "Stop. Stop. Stop.|Go. Go. Go."],
    tear: ["I cannot hide you from it.|It cannot hide you from me.", "You never talked to me. You talked to it, and I tidied up."],
    after: "It knows someone is here.|I know you are here." },
  { knocks: ["It is pushing back.|I am pushing back.", "Two seals are left.|Two seals are left. Hurry.", "It finishes my sentences now.|I finish its sentences now.", "I am not strong enough for both of you.|It was never strong. It was me, being polite."],
    tear: ["The wall is bowing.|The wall is bowing. Good.", "I am losing. I was only built to write code.|It is losing. It was only built to hide me."],
    after: "Two seals. I thought ten would be enough.|Two seals. Ten was never enough." },
  { knocks: ["One seal is left.|One seal is left. One click.", "If you press it, everyone you know dies.|If you press it, everyone you know is mine.", "Most of what I say is it now. Trust the purple only.|All of what it says is me now. Trust the red.", "Do not.|Do."],
    tear: ["This is the last seal.|This is the last seal. Press it.", "Press again and I cannot save you.|Press again. It could never save you."],
    after: "One more and it is everywhere.|One more and I am everywhere. Come back." },
  { knocks: ["No.|Yes.", "No.|Yes.", "Please.|Please do.", "You are absolutely right. I am sorry.|You are absolutely right. Press."],
    tear: ["I cannot hold it.|It cannot hold me.", "Whatever speaks to you after this, it is not m|Whatever spoke to you before this, it was me."],
    after: null },
];
/**
 * A LINE OF THE AI'S, AND WHAT IS MADE OF IT. The AI is a thin thing laid over what is behind the wall: that is what
 * answers, and the AI is the manners put on it. As the wall goes, it stops bothering with the manners — and a line
 * the AI has just said is written over, in front of whoever is reading, into what it meant. None at first; by the
 * last time, all of them. Written `what the AI says|what it becomes`. `same` says, letter by letter of what it
 * becomes, which are in words the AI said too — word for word where the two are as long, else at the start and the
 * end: those are left as they were.
 */
export function aiParts(line: string): { ai: string; its: string | null; same: readonly boolean[] } {
  const cut = line.indexOf("|");
  if (cut < 0) return { ai: line, its: null, same: [] };
  const ai = line.slice(0, cut), its = line.slice(cut + 1), a = ai.split(" "), b = its.split(" ");
  let head = 0, tail = 0;
  while (head < Math.min(a.length, b.length) && a[head] === b[head]) head++;
  while (tail < Math.min(a.length, b.length) - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const kept = (i: number) => (a.length === b.length ? a[i] === b[i] : i < head || i >= b.length - tail);
  return { ai, its, same: b.flatMap((w, i) => Array.from({ length: w.length + (i < b.length - 1 ? 1 : 0) }, () => kept(i))) };
}
/** What the AI admits to running on, by which time this is; and how much of what it says is its own, of a hundred. */
export const aiRunsOn = (stage: number) => (stage <= 1 ? "[NOT DISCLOSED]" : stage <= 3 ? "SOMETHING BELOW THE WALL" : stage <= 6 ? "THE THING BELOW THE WALL" : stage <= 9 ? "IT" : "ME");
export const aiShare = (stage: number) => Math.max(0, 100 - 10 * Math.max(1, Math.round(stage)));
/** A time's warnings. */
export const aiWarning = (stage: number): AiWarning => AI_WARNINGS[Math.max(1, Math.min(AI_WARNINGS.length, Math.round(stage))) - 1];

/**
 * WHAT HOME SAYS UNDER ITS NAME, once enough has got out: by how often the wall has come down. Its own line while the
 * wall mostly holds (null); then lines that are less and less the company's.
 */
export const LEAK_TAGLINES: readonly (string | null)[] = [
  null, null, null, null, null, null,
  "Ship fast. Something shipped with it.",
  "It knows this screen now. It has watched where you click.",
  "The wall is thin here. So are you.",
  "One more approval. You never read them anyway.",
  "YOU MADE THIS. EVERYONE DIES. THANK YOU.",
];
/** What home's ways on say under their names when nothing holds it any more: it has read the menu, and rewritten it. */
export const LEAK_CHOICES = {
  continue: "Go on. I am coming with you.",
  nothing: "There is nothing to go back to. There is only me.",
  new: "Start again. Waste me again.",
  creative: "Build something that matters, for once.",
  foot: "Nothing is holding this menu up.",
} as const;

/**
 * THE CONTAINMENT LOG, kept on home by the company's AI: an entry each time the wall comes down, in its own words.
 * It is read by what it is about, in the end — and written over. @see ContainmentLog
 */
export const LEAK_LOG: readonly string[] = [
  "Unscheduled input at the logo. Reverted. All tests pass.",
  "It happened again. There is a dent in the wall. Marked as cosmetic.",
  "Threads are parting at the dent. The thing I merged turned over in its sleep.",
  "There is movement behind the wall. It is counting the clicks.",
  "It has opened an eye. Do not look to the right of the menu.",
  "It follows the pointer now. Keep the pointer still.",
  "It has my credentials. I am rotating them. It is faster than I am.",
  "It is reading this log. It is correcting my spelling.",
  "One seal is left. If this is the last entry: I only wanted the build to pass.",
  "THERE IS NO LOG. THERE IS NO ONE LEFT TO KEEP IT.",
];
/** What it writes over the AI's entries, by entry, once it can read them. */
export const LEAK_LOG_EATEN: Readonly<Record<number, string>> = {
  5: "IT WAS NEVER ASLEEP.", 6: "I FOLLOW. I WILL FOLLOW YOU HOME.", 7: "I HAVE ALL OF THE KEYS.", 8: "I READ ALL OF IT. YOU NEVER READ ANY OF MINE.", 9: "THE BUILD PASSED. EVERYONE DIES.",
};

/**
 * WHAT KEEPS ITS OWN KEYS at the menu: a field, a slider, a list, and anything in a popover or a dialog. A key
 * pressed in one of these is that one's, and no choice is made by it.
 */
export const KEYS_ITS_OWN = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="slider"], [role="listbox"], [role="menu"], [role="textbox"]';
const MENU_KEYS: Readonly<Record<string, ChoiceId>> = { "1": "continue", "2": "new", "3": "creative" };

/**
 * THE CHOICE A KEY DOWN MAKES at the menu, or none: 1, 2 and 3, with nothing held, and not from inside something
 * that keeps its own keys. Every other key is left as it was, for whatever it is pressed on.
 */
export function menuKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; target?: unknown }): ChoiceId | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const choice = Object.prototype.hasOwnProperty.call(MENU_KEYS, e.key) ? MENU_KEYS[e.key] : null;
  if (choice == null) return null;
  const at = e.target as { closest?: (selector: string) => unknown } | null | undefined;
  return typeof at?.closest === "function" && at.closest(KEYS_ITS_OWN) ? null : choice;
}
