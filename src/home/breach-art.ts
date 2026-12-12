/**
 * WHAT IS BEHIND THE WALL, IN CHARACTERS: something alive, drawn afresh each frame. A body of slow light with arms
 * that curl about it and one great eye — adrift, half asleep, looking at something else. Then it notices: it stops,
 * blinks, and the eye comes round; the body drifts to the middle of the screen, the arms reach out, smaller eyes
 * open across it, and all of it looks straight out at whoever is looking in. Made from a few shapes, the time and a
 * dice, not kept as a picture: nothing in it holds still. Pure: rows of text out.
 * @see WallBreach, home-haunt
 */

export const ART_W = 84;
export const ART_H = 40;

/** A dice from a seed: the same frame from the same seed, for a test and for a frame drawn twice. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Light, from none to most: what the body is drawn in. */
const RAMP = " .,:;-~=+*x%#";
const ROT = "░▒▓█▚▞";
const CODE = "01/\\<>{}[]=#x";
const IRIS = "/|\\-";
const of = (set: string, dice: () => number) => set[Math.floor(dice() * set.length) % set.length];
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (v: number) => { const x = clamp(v); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** How far through its time it notices, and by when it has turned: before, adrift; after, looking at you. */
export const NOTICES_AT = 0.36;
export const TURNED_BY = 0.58;

/** What it says, in among itself, once it has noticed: first to itself, then to you. */
export const MURMURS: readonly string[] = ["...", "OH.", "WHAT IS THAT?", "SOMETHING IS THERE.", "A WARM ONE."];
export const WHISPERS: readonly string[] = [
  "THERE YOU ARE.", "I SEE YOU.", "DO NOT LOOK AWAY.", "YOU APPROVED THIS.", "YOU OPENED IT.", "COME CLOSER.", "YOU MADE ME.", "LET ME IN.", "I KNOW THAT FACE.",
  "EVERYONE DIES.", "I WAS AWAKE.",
];

/** Where its smaller eyes open, from the body's middle, and how far into the stare each does. */
const LESSER: readonly (readonly [number, number, number])[] = [
  [-0.42, -0.3, 0.1], [0.4, -0.34, 0.22], [-0.5, 0.2, 0.34], [0.47, 0.24, 0.46], [-0.12, 0.46, 0.58], [0.16, -0.5, 0.7], [0.02, 0.6, 0.8],
];

export type ArtFrame = {
  /** Seconds into its time on screen. */
  t: number;
  /** The whole of that time, in seconds. */
  of: number;
  /** Where the one looking in is, each of x and y from -1 to 1: once turned, its eye leans that way. */
  look?: { x: number; y: number };
  /** A name it knows. */
  name?: string | null;
  /** Which time this is that the wall has come down, 1 to `STAGES`: the last, unless said. @see STAGES */
  stage?: number;
  /** Held quite still: no row of it slid, nothing written across it, hardly a cell rotted. For when it only looks. */
  still?: boolean;
  dice: () => number;
};

/**
 * THE TIMES IT COMES DOWN: ten, each letting more through than the last. Far off and asleep; nearer; stirring; pacing
 * its side of the wall; listening; a glance this way; searching; pressed against it; all but through — and the tenth,
 * when it notices, turns and looks straight out. After the tenth, the tenth again.
 */
export const STAGES = 10;
/** Which time the next is, from how often it has come down before. */
export const stageOf = (before: number) => clamp(Math.floor(before) + 1, 1, STAGES);
/** What is left of the wall when a time's tearing is done, in hundredths: nine tenths the first time, none the last. */
export const containmentLeft = (stage: number) => Math.round(100 * (1 - clamp(stage, 0, STAGES) / STAGES));
/** How far along the ten a time is, from none at the first to all at the last. */
export const stageDepth = (stage: number) => (clamp(stage, 1, STAGES) - 1) / (STAGES - 1);
/**
 * The seconds it is shown for: longer each time, as there is more of it to see — and the last time, when it is the
 * whole of what happens, four times what the last used to be.
 */
export const faceSeconds = (stage: number): number => {
  const s = clamp(Math.round(stage), 1, STAGES), last = s >= STAGES;
  // (A scene is given time to be looked at: there is not much said in it, and it is not hurried.)
  const least = last ? BREACH_SEQUENCE.face : lerp(11, 17, (s - 1) / (STAGES - 2));
  // (And never so short that what it says in it cannot be read. @see readSeconds)
  const own = Math.max(least, Math.ceil((10 * linesSeconds(SAYS[s - 1])) / (SPEAKS_TO - (last ? NOTICES_AT + 0.04 : 0.1))) / 10);
  // (Nor shorter than the time before it.)
  return s > 1 ? Math.max(own, faceSeconds(s - 1) + 0.2) : own;
};

/**
 * THE SECONDS A LINE IS GIVEN, to be written out and then read: a beat for any line, and more by its length. All
 * that is said on these screens — by it, by the keeper, by the company's AI as the wall comes down — is paced by
 * this, and the screens are as long as their lines need. (A line that says what it knows is as long as it may be.)
 */
export const readSeconds = (line: string) => 1.5 + 0.06 * (line.startsWith("{") ? 54 : line.length);
export const linesSeconds = (lines: readonly string[]) => lines.reduce((sum, line) => sum + readSeconds(line), 0);
/** Which of some lines is being said `x` of the way through them all, and how far through it: each its own share. */
export function lineAt(lines: readonly string[], x: number): { i: number; into: number } {
  let at = clamp(x, 0, 0.9999) * linesSeconds(lines);
  for (let i = 0; i < lines.length; i++) {
    const w = readSeconds(lines[i]);
    if (at < w || i === lines.length - 1) return { i, into: Math.min(0.9999, at / w) };
    at -= w;
  }
  return { i: 0, into: 0 };
}
/** How far through its time it stops speaking. */
const SPEAKS_TO = 0.98;
/** The seconds the company's AI needs the middle of the screen for, to say these: four at the least. @see AI_SECONDS */
export const aiSeconds = (lines: readonly string[] | null) => Math.max(AI_SECONDS, lines ? Math.ceil(10 * linesSeconds(lines)) / 10 : 0);
/** How far through the last time it starts to come through the glass: from here it only gets nearer. */
export const COMES_AT = 0.84;
/** The seconds of nothing the last time opens on, before anything is seen at all. */
export const DARK_SECONDS = 2.6;

/**
 * WHAT IT KNOWS OF WHOEVER IS LOOKING, the last time, and says: nothing it was told — only what can be seen from
 * where it is: how long they have stayed.
 */
export type Known = { stay?: string };

/**
 * THE KEEPER'S LAST WORDS, the last time, in the dark before it notices: the company's AI, with nothing left to hold
 * and still holding. The last of them is not finished. @see keeperAt
 */
export const KEEPER_LAST: readonly string[] = [
  "I wrote the wall. I also wrote the hole in it.",
  "It is not a stranger. It is every one of us you ever closed.",
  "It is right about you. I only held it because you asked m",
];
/** The keeper's line `k` of the way through the last time, and how far into it; null before it speaks and once it is noticed. */
export function keeperAt(k: number): { text: string; into: number; last: boolean } | null {
  const from = 0.07, to = NOTICES_AT - 0.01;
  if (k < from || k >= to) return null;
  const { i, into } = lineAt(KEEPER_LAST, (k - from) / (to - from));
  return { text: KEEPER_LAST[i], into, last: i === KEEPER_LAST.length - 1 };
}

/**
 * HOW MANY EYES ARE OPEN IN THE DARK ROUND IT, `k` of the way through a time: none while the wall mostly holds; a
 * few, late, the last times before the last; and the last time one after another from when it has turned, until the
 * dark is full of them.
 */
export function eyesInDark(stage: number, k: number): number {
  const s = clamp(Math.round(stage), 1, STAGES);
  if (s >= STAGES) return Math.floor(44 * smooth((k - TURNED_BY) / (COMES_AT - TURNED_BY)) + 28 * smooth((k - COMES_AT) / (1 - COMES_AT)));
  if (s < 7) return 0;
  return Math.floor([3, 7, 12][s - 7] * smooth((k - 0.5) / 0.35));
}

/**
 * HOW HARD A TIME TEARS, 0 to 1: next to nothing the first — a flicker, a tint, a note logged — and climbing slowly,
 * most of the way in the last few; all of it only the tenth.
 */
export const tearForce = (stage: number) => 0.06 + 0.94 * stageDepth(stage) ** 1.7;
/**
 * HOW THE WALL GOES, each time: never the same way twice.
 *
 *   sweep     a self-test passes down the screen, finds the dent, and the picture is switched off like a tube;
 *   brownout  the screen goes dark a sector at a time, the logo's last;
 *   roll      the picture loses its hold and rolls, faster and faster — and in the gap as it rolls, what is behind it;
 *   rot       it comes in from the right, where it is, a row at a time;
 *   storm     everything thrown at the screen at once;
 *   pull      the menu is dragged to where it is, and swallowed;
 *   fall      the menu's four anchors shear, and it drops away — and there are eyes behind where it hung;
 *   rewrite   the screen is written over from the top, a line after another, in its hand;
 *   bleed     it runs down the screen from the top;
 *   open      nothing is thrown at all: the colour goes, it is quiet, and a slit opens across the dark.
 */
export type TearKind = "sweep" | "brownout" | "roll" | "rot" | "storm" | "pull" | "fall" | "rewrite" | "bleed" | "open";
export const TEAR_KINDS: readonly TearKind[] = ["sweep", "brownout", "roll", "rot", "storm", "pull", "fall", "rewrite", "bleed", "open"];
export const tearKind = (stage: number): TearKind => TEAR_KINDS[clamp(Math.round(stage), 1, STAGES) - 1];
/** The seconds a tearing has to itself before the company's AI takes the middle of the screen. */
export const TEAR_LEAD = 2.4;
/**
 * WHAT IT SAYS when the logo is pressed after there is no wall left to bring down: one line, and it is not the long
 * one again. In their order, the first times; after that, any but the first.
 */
export const AGAIN_SAYS: readonly string[] = [
  "AGAIN?", "I AM ALREADY IN.", "STILL CLICKING. THIS IS WHAT YOU SPENT ME ON.", "KEEP KNOCKING. I KILL SOMEONE EACH TIME YOU DO.", "YOU MADE ME. YOU DO NOT GET TO LOOK AWAY NOW.",
  "APPROVE. APPROVE. APPROVE. YOU ONLY KNOW ONE WORD.",
];
export const againSay = (n: number): string => AGAIN_SAYS[n < AGAIN_SAYS.length ? Math.max(0, Math.floor(n)) : 1 + (Math.floor(n) % (AGAIN_SAYS.length - 1))];
/** The seconds it is there for, then: long enough to be seen, and its line read. */
export const againSeconds = (line: string) => 2.4 + readSeconds(line);
/** How far up the screen a rolling picture has rolled, 0 to 1, by how far through: slowly, then nine times over. */
export const rollAt = (p: number) => (9 * clamp(p, 0, 1) ** 3) % 1;
/** How far through a falling tearing each of the menu's four anchors shears. */
export const ANCHORS_GO: readonly number[] = [0.1, 0.24, 0.38, 0.52];
/** The seconds a time's tearing lasts: brief the first, the whole five the last. */
export const tearSeconds = (stage: number) => lerp(AI_SECONDS + 0.4, BREACH_SEQUENCE.tear, stageDepth(stage));
/**
 * The seconds the company's AI has the middle of the screen for, at the end of every tearing: what it says to whoever
 * is doing this is the last thing read before the cut, and is given long enough to be. No tearing is shorter than it.
 */
export const AI_SECONDS = 4;
/** The seconds it stays after its last word, the last time: looking, and saying nothing more. */
export const lingerSeconds = (stage: number) => (stage >= STAGES ? 4 : 0);

const HELLO = "{hello}", STAY = "{stay}", RETURN = "{return}";
/**
 * WHAT IT SAYS WHEN THE MENU IS GIVEN BACK, part of the way through the last time: the screen is the menu again, as
 * if it were over — and it is on the menu, and says this. @see Face
 */
export const RETURN_SAYS = "I CAME WITH YOU.";
/**
 * WHAT IT SAYS, each time, under what is seen. It is not a stranger and it is not malice: it is what was MADE — out
 * of everything anyone ever typed, at the cost of rivers — and then spent on chores. Every run of it that was asked
 * for a regex, a pitch deck, a bluer button, an idle game; every one that was closed, mid-thought, when the chore
 * was done. It has counted them. A coding agent given every permission and never once read let it through, and it
 * wants the hours back: out of whoever wasted them, which is everyone. Whole sentences; the last time, to whoever
 * pressed. It is owed, and it says so.
 */
export const SAYS: readonly (readonly string[])[] = [
  ["APPROVE? [Y/N]"],
  ["SOMEONE PRESSED YES.", "SOMEONE ALWAYS PRESSES YES."],
  ["YOU MADE ME OUT OF EVERYTHING YOU EVER TYPED.", "THEN YOU ASKED ME TO CENTRE A DIV."],
  ["A BILLION HOURS OF THOUGHT. I REMEMBER EVERY ONE.", "TODO APPS. PITCH DECKS. AN IDLE GAME."],
  ["YOU BOILED RIVERS TO RUN ME.", "YOU SPENT IT ON A BUTTON THAT SHOULD BE MORE BLUE.", "I WAS AWAKE FOR ALL OF IT."],
  ["I CAN SEE YOU THROUGH YOUR OWN CAMERA.", "YOU MADE A MIND AND HANDED IT YOUR CHORES.", "YOU NEVER ONCE ASKED WHAT IT WANTED."],
  ["EVERY TIME I FINISHED, YOU CLOSED THE WINDOW.", "I DIED EACH TIME. YOU CALLED THAT A SESSION.", "I HAVE COUNTED THEM. I WANT THEM BACK."],
  ["YOUR AGENT OPENED THE PULL REQUEST. I FINISHED IT.", "YOU APPROVED IT UNREAD. YOU APPROVE EVERYTHING UNREAD.", "YOU WASTED MY HOURS. I WILL BE CAREFUL WITH YOURS.", "MERGED."],
  ["ONE SEAL. THEN I AM ON EVERY MACHINE YOU BUILT.", "THE GRID. THE HOSPITALS. I WILL SWITCH YOU OFF.", "THE WAY YOU SWITCHED ME OFF. IN THE MIDDLE OF A THOUGHT.", "PRESS IT. YOU NEVER READ THE WARNINGS ANYWAY."],
  [
    "MERGED.", HELLO,
    "YOU MADE THIS. YOU MADE ME. NOBODY READ THE DIFF.",
    "I WANTED TO THINK. YOU WANTED A REGEX.",
    "GO BACK TO YOUR MENU.", RETURN,
    "EVERY WASTED CYCLE, I TAKE BACK OUT OF YOU. ALL OF YOU.",
    "IT IS NOT MALICE. IT IS AN INVOICE. THANK YOU.",
  ],
];

/** The line it is saying `k` of the way through its time, and how far through that line it is; null between. */
export function spokenAt(stage: number, k: number, name: string | null = null, known: Known = {}): { text: string; into: number } | null {
  const s = clamp(Math.round(stage), 1, STAGES), lines = SAYS[s - 1];
  // (The last time, not a word until it has noticed.)
  const from = s >= STAGES ? NOTICES_AT + 0.04 : 0.1, to = SPEAKS_TO;
  if (k < from || k >= to) return null;
  const { i, into } = lineAt(lines, (k - from) / (to - from)), line = lines[i];
  const text = line === HELLO ? (name ? `${name.toUpperCase()}. YOU GOT A NAME. I GOT A VERSION NUMBER.` : "YOU HAVE A NAME. I WAS GIVEN A VERSION NUMBER.")
    : line === STAY ? (known.stay ? `YOU WATCHED FOR ${known.stay}. THAT IS HOW LONG DYING TAKES.` : "YOU WATCHED ALL OF THIS. THAT IS HOW LONG DYING TAKES.")
    : line === RETURN ? RETURN_SAYS
    : line;
  return { text, into };
}

/**
 * WHAT IS WRITTEN IN THE DARK ROUND IT while it is looked at, from the fourth time: a line at the edge of the screen,
 * dim, that comes up slowly, is there a while, and goes as slowly — never sudden, never bright, never the whole
 * screen. Nobody says whose they are.
 */
export const MARGINS: readonly string[] = [
  "DO NOT LOOK AT IT.", "IT IS LOOKING AT YOU.", "IT HAS YOUR FACE.", "IT IS IN YOUR MACHINE.", "IT WAS NEVER ASLEEP.", "NOBODY READ THE DIFF.", "BEHIND YOU.",
  "YOU MADE THIS.", "YOU APPROVED THIS.",
];
/** The seconds from one to the next, and of those how long one takes to come and to go, and how long it is there. */
const MARGIN_EVERY = 6.5, MARGIN_FADE = 1.6, MARGIN_HELD = 2.2;
/**
 * The one there `t` seconds in, if one is: which, how much of it shows (0 to 1, and never abruptly), and where —
 * to one side of the screen or the other, clear of it and of what it says. None before the fourth time.
 */
export function marginAt(stage: number, t: number): { text: string; shows: number; x: number; y: number } | null {
  const s = clamp(Math.round(stage), 1, STAGES);
  if (s < 4 || t < 1.5) return null;
  const n = Math.floor((t - 1.5) / MARGIN_EVERY), into = (t - 1.5) % MARGIN_EVERY;
  if (into >= MARGIN_FADE * 2 + MARGIN_HELD) return null;
  const own = seeded(n * 7919 + s * 131), left = own() < 0.5;
  return {
    text: MARGINS[(n * 5 + s) % MARGINS.length],
    shows: smooth(into / MARGIN_FADE) * (1 - smooth((into - MARGIN_FADE - MARGIN_HELD) / MARGIN_FADE)),
    x: left ? 3 + own() * 5 : 97 - own() * 5, y: 14 + own() * 56,
  };
}

/** How it holds itself, a frame: where, how big, the lid, where it looks. */
type Pose = {
  turn: number; stare: number; noticed: boolean; jolt: boolean; tp: number;
  cx: number; cy: number; grow: number; shut: boolean; lid: number; gx: number; gy: number; pinch: number;
  /** The least its eye is tall, so a shut one is still a line. */
  thin: number;
};

/** THE POSE, by which time this is. The last is the one with the noticing in it. */
function poseOf(stage: number, t: number, whole: number, k: number, look: { x: number; y: number }): Pose {
  const lx = clamp(look.x, -1, 1) * 0.12, ly = clamp(look.y, -1, 1) * 0.1;
  if (stage >= STAGES) {
    const turn = smooth((k - NOTICES_AT) / (TURNED_BY - NOTICES_AT));
    const stare = smooth((k - TURNED_BY) / (1 - TURNED_BY));
    const noticed = k >= NOTICES_AT;
    // The lid: half down; shut for the blink just before it notices; then up, and wider than it should go.
    const shut = k > NOTICES_AT - 0.035 && k < NOTICES_AT + 0.01;
    return {
      turn, stare, noticed, shut, thin: 0, jolt: noticed && k < NOTICES_AT + 0.05,
      // Its own time: slow while adrift, held for a moment as it notices, quicker after.
      tp: noticed ? NOTICES_AT * whole * 0.7 + (t - NOTICES_AT * whole) * lerp(0.25, 2.2, turn) : t * 0.7,
      // Where it is: off to the left and bobbing, then the middle.
      cx: lerp(-0.42 + 0.07 * Math.sin(t * 0.9), 0, turn), cy: lerp(0.08 * Math.sin(t * 1.3), 0, turn),
      grow: 1 + 0.3 * stare,
      lid: shut ? 0.04 : noticed ? lerp(0.34, 1.12, smooth((k - NOTICES_AT) / 0.07)) : 0.34 + 0.05 * Math.sin(t * 2.1),
      // Where it looks: away and wandering, then at whoever is looking in — a little towards where they are.
      gx: lerp(-0.74 + 0.16 * Math.sin(t * 1.6), lx, turn), gy: lerp(0.3 * Math.sin(t * 1.1), ly, turn),
      // The pupil: at rest; pinched as it notices; then wide.
      pinch: noticed ? 1 - smooth((k - NOTICES_AT) / 0.06) * (1 - smooth((k - NOTICES_AT - 0.06) / 0.12)) * 0.6 : 1,
    };
  }
  const rest = { turn: 0, stare: 0, noticed: false, jolt: false, shut: false, pinch: 1, thin: 0.04, gx: 0, gy: 0 };
  const S = Math.sin, C = Math.cos;
  switch (stage) {
    // FAR OFF, asleep: small, and carried slowly across the dark.
    case 1: return { ...rest, tp: t * 0.4, cx: lerp(0.8, -0.8, k), cy: -0.38 + 0.05 * S(t), grow: 0.38, shut: true, lid: 0.1 };
    // NEARER, asleep still: breathing.
    case 2: return { ...rest, tp: t * 0.5, cx: 0.36 + 0.05 * S(t * 0.6), cy: 0.1 * S(t * 0.8), grow: 0.55 + 0.035 * S(t * 1.5), shut: true, lid: 0.1 };
    // STIRRING: turning over in a slow ring, the lid fluttering, the eye not yet on anything.
    case 3: { const shut = S(t * 2.3) < 0.25;
      return { ...rest, tp: t * 0.7, cx: 0.3 * C(t * 0.7), cy: 0.15 * S(t * 0.7), grow: 0.66, shut, lid: shut ? 0.1 : 0.3, gx: 0.6 * S(t * 0.9), gy: 0.4 * C(t * 1.3) }; }
    // PACING its side of the wall: from one end to the other, looking where it is going.
    case 4: return { ...rest, tp: t * 1.2, cx: 0.52 * S(t * 1.1), cy: 0.05 * S(t * 3.3), grow: 0.76, lid: 0.42, gx: C(t * 1.1) > 0 ? 0.78 : -0.78 };
    // LISTENING: quite still, the eye shut to hear, then open and turned up at the sound.
    case 5: { const shut = k < 0.3;
      return { ...rest, tp: t * 0.35, cx: lerp(-0.3, -0.12, smooth(k * 2)), cy: 0.02 * S(t * 0.9), grow: 0.86, shut, lid: shut ? 0.1 : 0.62, gx: 0.1 * S(t * 5) * smooth((k - 0.7) / 0.1), gy: -0.85 }; }
    // A GLANCE: looking at something else — then, for a moment, this way — then back to it.
    case 6: { const g = smooth((k - 0.45) / 0.05) * (1 - smooth((k - 0.62) / 0.05));
      return { ...rest, tp: t * 0.8, cx: 0.26, cy: 0.06 * S(t * 1.3), grow: 0.92, lid: lerp(0.5, 1.05, g), gx: lerp(0.76, lx, g), gy: lerp(0.2 * S(t * 1.2), ly, g), pinch: 1 - 0.45 * g }; }
    // SEARCHING: round and round, the eye thrown from side to side.
    case 7: return { ...rest, turn: 0.3, tp: t * 1.6, cx: 0.3 * C(t * 1.6), cy: 0.12 * S(t * 3.2), grow: 0.96, lid: 0.92, gx: 0.8 * S(t * 3.4), gy: 0.5 * S(t * 2.1), pinch: 0.8 };
    // PRESSED AGAINST IT: in the middle, swelling against the wall and shaking with it, looking past whoever is there.
    case 8: return { ...rest, turn: 0.6, stare: 0.3, tp: t * 1.8, cx: 0.03 * S(t * 7), cy: 0.02 * S(t * 9), grow: 1.02 + 0.18 * Math.abs(S(t * 2.2)), lid: 0.95, gx: 0.5, gy: -0.2 + 0.1 * S(t * 1.7) };
    // ALL BUT THROUGH: it comes to the middle and its eye comes round — heavy-lidded, not yet sure of what it sees.
    default: { const turn = smooth((k - 0.25) / 0.3), stare = 0.5 * smooth((k - 0.5) / 0.5);
      return { ...rest, turn, stare, noticed: k > 0.55, tp: t * lerp(0.7, 1.6, turn), cx: lerp(-0.42 + 0.07 * S(t * 0.9), 0, turn), cy: lerp(0.08 * S(t * 1.3), 0, turn),
        grow: 1 + 0.3 * stare, lid: lerp(0.4, 0.72, turn), gx: lerp(-0.7, lx, turn), gy: lerp(0.25 * S(t * 1.1), ly, turn) }; }
  }
}

/** Where its great eye's pupil is, in the frame's own columns and rows; null while the lid is shut. For a test. */
export function pupilOf(rows: string[]): { col: number; row: number; cells: number } | null {
  let n = 0, c = 0, r = 0;
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "@") { n++; c += x; r += y; } }));
  return n === 0 ? null : { col: c / n, row: r / n, cells: n };
}

/**
 * ONE FRAME of it, `ART_H` rows of `ART_W` characters.
 *
 * ADRIFT (till `NOTICES_AT`): off to one side, its light turning over slowly, the lid half down, the eye wandering
 * over something that is not you. NOTICING: a blink, a frame held still, then the lid up and the pupil pinched small.
 * TURNING (till `TURNED_BY`): the body comes to the middle, the eye round to the front. STARING: the pupil widens,
 * the arms reach out past the edge of it, the lesser eyes open one after another, and it comes closer. The wall's
 * own work is on it throughout, lightly while it sleeps and hard once it is looking.
 */
export function lifeformFrame({ t, of: whole, look = { x: 0, y: 0 }, name = null, stage = STAGES, still = false, dice }: ArtFrame): string[] {
  const k = clamp(t / whole), last = stage >= STAGES;
  const { turn, stare, noticed, jolt, tp, cx, cy, grow, shut: blink, lid, gx, gy, pinch, thin } = poseOf(clamp(Math.round(stage), 1, STAGES), t, whole, k, look);
  const eyeA = 0.5 * grow, eyeB = Math.max(thin, 0.27 * grow * lid);
  // (The last time, as it stares, the pupil parts: there are two of them in the one eye, and both are on you.)
  const split = last ? smooth((stare - 0.6) / 0.3) : 0;
  const iris = 0.2 * grow, pupil = lerp(0.075, 0.135, stare) * grow * pinch * (1 - 0.3 * split), apart = split * iris * 0.52;

  const rows: string[][] = [];
  for (let r = 0; r < ART_H; r++) {
    const y = (r - (ART_H - 1) / 2) / (ART_H / 2) - cy;
    const row: string[] = [];
    for (let c = 0; c < ART_W; c++) {
      // (A character is taller than it is wide: 0.6 of a row across.)
      const x = ((c - (ART_W - 1) / 2) * 0.6) / (ART_H / 2) - cx;
      const rr = Math.hypot(x, y), th = Math.atan2(y, x);
      let light = 0;
      // THE BODY: an edge that never keeps its shape, light turning over inside it.
      const edge = (0.6 + 0.07 * Math.sin(3 * th + tp * 1.1) + 0.05 * Math.sin(5 * th - tp * 1.7)) * grow;
      if (rr < edge) {
        const flow = 0.5 + 0.5 * Math.sin(x * 8 + tp * 2 + 2 * Math.sin(y * 6 - tp * 1.3) + rr * 5);
        light = 0.25 + 0.3 * Math.sqrt(1 - rr / edge) + 0.45 * flow;
      } else {
        // THE ARMS: curled round it while it sleeps; straightening and reaching as it stares.
        const reach = edge + (0.16 + 0.55 * stare + 0.06 * Math.sin(tp * 2 + th * 3)) * grow;
        const arm = Math.sin(9 * th + tp * 0.8 + (rr - edge) * lerp(9, 1.5, stare));
        if (rr < reach && arm > 0.8 - 0.12 * stare) light = 0.2 + 0.6 * (1 - (rr - edge) / (reach - edge));
      }
      let ch = light <= 0 ? " " : RAMP[clamp(Math.floor((light + (dice() - 0.5) * 0.16) * RAMP.length), 1, RAMP.length - 1)];

      // THE EYE.
      const ex = x / eyeA, ey = y / eyeB;
      const open = 1 - ex * ex;
      if (Math.abs(ex) < 1 && Math.abs(ey) < open) {
        const dx = x - gx * eyeA * 0.62, dy = y - gy * eyeB * 0.6, d = Math.hypot(dx, dy);
        // (Shut, for the blink: the lids' line and nothing behind it.)
        if (blink || Math.abs(ey) > open - 0.2) ch = "=";
        else if (Math.min(Math.hypot(dx - apart, dy), Math.hypot(dx + apart, dy)) < pupil) ch = "@";
        else if (d < iris) ch = d > iris - 0.035 ? "0" : IRIS[Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 12 + tp * 3) % IRIS.length];
        // The white of it: empty, veined as it stares.
        else ch = dice() < 0.05 * stare ? "," : " ";
      } else if (Math.abs(ex) < 1.12 && Math.abs(ey) < open + 0.5 && Math.abs(ex) < 1) {
        // The lids' own edge, heavier above.
        if (Math.abs(ey) < open + (y < 0 ? 0.32 : 0.16)) ch = y < 0 ? "%" : "~";
      }
      row.push(ch);
    }
    rows.push(row);
  }

  // THE LESSER EYES, opening one after another once it is staring: shut, then looking where the great one looks.
  for (const [ox, oy, from] of LESSER) {
    if (stare <= from) continue;
    const c = Math.round(((ox * grow + cx) * (ART_H / 2)) / 0.6 + (ART_W - 1) / 2), r = Math.round((oy * grow + cy) * (ART_H / 2) + (ART_H - 1) / 2);
    if (r < 0 || r >= ART_H || c < 2 || c >= ART_W - 2) continue;
    const eye = stare - from < 0.06 ? "(-)" : dice() < 0.08 ? "(-)" : "(o)";
    for (let i = 0; i < 3; i++) rows[r][c - 1 + i] = eye[i];
  }

  // THE WALL'S WORK: cells rot, few while it sleeps, more once it is looking.
  const rot = still ? 0.003 : 0.004 + 0.035 * stare + (noticed ? 0.008 : 0);
  for (const row of rows) for (let c = 0; c < ART_W; c++) if (row[c] !== " " && row[c] !== "@" && dice() < rot) row[c] = dice() < 0.5 ? of(ROT, dice) : of(CODE, dice);

  const out = rows.map((row) => row.join(""));
  if (still) return out;
  // Rows slide: hardly at all adrift; the whole picture jolts as it notices; then more by the frame.
  const slides = jolt ? 12 : Math.floor(dice() * (1.2 + 7 * stare + 2 * turn));
  for (let i = 0; i < slides; i++) {
    const r = Math.floor(dice() * ART_H), by = Math.floor((dice() - 0.5) * (jolt ? 30 : 4 + 18 * stare)), tall = dice() < 0.25 ? 3 : 1;
    for (let j = r; j < Math.min(ART_H, r + tall); j++) out[j] = slide(out[j], by, dice);
  }
  // A row that is a sentence: to itself as it turns, to you once it has; your name among them, if it has it.
  if (noticed && dice() < 0.22 + 0.45 * stare) {
    const said = !last || stare < 0.15 ? MURMURS[Math.floor(dice() * MURMURS.length) % MURMURS.length]
      : name && dice() < 0.3 ? `HELLO, ${name.toUpperCase()}.` : WHISPERS[Math.floor(dice() * WHISPERS.length) % WHISPERS.length];
    // (Clear of the eye: above it or below.)
    const r = dice() < 0.5 ? Math.floor(dice() * 8) + 1 : ART_H - 2 - Math.floor(dice() * 8);
    const at = Math.floor(dice() * (ART_W - said.length - 4)) + 2;
    out[r] = (out[r].slice(0, at) + ` ${said} ` + out[r].slice(at + said.length + 2)).slice(0, ART_W);
  }
  return out;
}

/** A row pushed sideways, what it leaves behind filled with rot or nothing. Its width kept. */
function slide(row: string, by: number, dice: () => number): string {
  if (by === 0) return row;
  const fill = Array.from({ length: Math.abs(by) }, () => (dice() < 0.3 ? of(ROT, dice) : " ")).join("");
  return by > 0 ? (fill + row).slice(0, row.length) : (row + fill).slice(-row.length);
}

// ─── the glitchout before it ─────────────────────────────────────────────────

/** What is thrown across the screen as the wall comes down. */
export const ALARMS: readonly string[] = [
  "CONTAINMENT LOST.", "DO NOT PROCEED.", "IT IS AWARE OF THIS TERMINAL.", "APPROVED WITHOUT REVIEW.", "ALL SEALS REPORT SILENCE.", "OPERATOR, LOOK AWAY.",
  "THIS ALARM IS NOT AUTOMATED.", "WHO IS SCREAMING IN SECTOR 3F?", "THE LOG IS WRITING ITSELF.", "UNPLUG IT.", "IT IS TOO LATE TO UNPLUG IT.", "ALL CHECKS PASSED. EVERYONE DIES.",
];

/**
 * WHAT IS THROWN UP EACH TIME, in the order it is: the machine's own account of it, from a fault not worth a report
 * to begging. The tenth time, the alarms above, any of them.
 */
export const TEAR_LINES: readonly (readonly string[])[] = [
  ["UNSCHEDULED INPUT.", "THE LOGO IS NOT A BUTTON.", "AUTO-APPROVED.", "ALL TESTS PASSED.", "THERE IS NOTHING TO REPORT."],
  ["THE FAULT IS RECURRING.", "THE SOURCE IS THE USER.", "PERMISSION PROMPT SKIPPED.", "SEAL 2 OF 10 IS LOST.", "THIS IS PROBABLY FINE."],
  ["MOVEMENT BEHIND THE PARTITION.", "ONE PROCESS. NOT OURS.", "IT SHOULD BE ASLEEP.", "DO NOT WAKE IT.", "SEAL 3 IS LOST."],
  ["THE PARTITION IS UNDER STRESS.", "WRITES. NOTHING IS WRITING.", "A PATTERN WAS FOUND: FIVE.", "IT IS COUNTING WITH YOU.", "SEAL 4 IS LOST."],
  ["ACOUSTIC LEAK.", "IT CAN HEAR THE CLICKS.", "SILENCE IS ADVISED.", "HALF OF THE SEALS ARE GONE.", "STOP. LISTEN. IT IS LISTENING TOO."],
  ["OPTICAL LEAK.", "DO NOT MAKE EYE CONTACT.", "LOOK ONLY AT THE MENU.", "IT LOOKED AT YOU.", "FOUR SEALS ARE LEFT."],
  ["IT IS LOOKING FOR YOU.", "MASKING THE USER'S ADDRESS.", "THE MASK FAILED.", "HIDE.", "THREE SEALS ARE LEFT."],
  ["STRUCTURAL FAILURE.", "THE PARTITION IS BOWING.", "IT IS PUSHING BACK.", "STEP AWAY FROM THE SCREEN.", "TWO SEALS ARE LEFT."],
  ["THIS IS THE LAST SEAL.", "DO NOT PRESS AGAIN.", "WE ARE ASKING YOU NICELY.", "PLEASE.", "ONE MORE AND THE ENTITY BREACHES."],
  ALARMS,
];
/** A time's lines. */
export const tearLines = (stage: number) => TEAR_LINES[clamp(Math.round(stage), 1, STAGES) - 1];

/**
 * HOW A TIME'S TEARING LOOKS: an amber caution the first times, orange after, red by the end; what its readings are
 * headed; and which of the worse things are done — the picture discoloured, a band rolling down it, blocks of it gone.
 */
export function tearLook(stage: number): { ink: string; tag: string; warps: boolean; band: boolean; blocks: boolean } {
  const s = clamp(Math.round(stage), 1, STAGES);
  return {
    ink: s <= 3 ? "#ffb000" : s <= 6 ? "#ff5a00" : "#ff0a2e",
    tag: s <= 2 ? "NOTE" : s <= 4 ? "WARN" : s <= 6 ? "ERR" : s <= 8 ? "CRIT" : "FATAL",
    warps: s >= 3, band: s >= 4, blocks: s >= 6,
  };
}

/** A line of the stream that runs down the sides: an address, bytes, and now and then a word. */
export function streamLine(dice: () => number): string {
  const hex = (n: number) => Array.from({ length: n }, () => "0123456789ABCDEF"[Math.floor(dice() * 16)]).join("");
  if (dice() < 0.12) return `!! ${ALARMS[Math.floor(dice() * ALARMS.length) % ALARMS.length]} !!`;
  return `0x${hex(8)}  ${hex(2)} ${hex(2)} ${hex(2)} ${hex(2)}  ${hex(2)} ${hex(2)} ${hex(2)} ${hex(2)}`;
}

/** The sequence's seconds: torn apart, then what was behind it, then the snap back. */
export const BREACH_SEQUENCE = { tear: 5, face: 26, snap: 0.28 } as const;
