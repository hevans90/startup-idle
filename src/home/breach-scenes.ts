/**
 * WHAT IS SEEN WHEN THE WALL IS DOWN, each time: not the same thing nearer, but a different look at what was made,
 * and what was done with it. Each is a screen somebody could have had open, and did not look at.
 *
 *    1  the prompt    a terminal, one question in it, and an answer nobody there gave
 *    2  the hall      the machines from above, coming on a rack at a time for a job nobody submitted
 *    3  the corpus    everything anyone ever typed, going in; and what it is going into
 *    4  the ledger    what was spent, charted against what it was spent on
 *    5  the river     that ran past the machine hall, and into it
 *    6  the camera    whoever is at the desk, from where the screen is
 *    7  the sessions  it, hunting through the windows it was closed in; it finds who closed them; and they open again
 *    8  the merge     the pull request, merged into everything: what it takes out going by, and it through the page
 *    9  the net       every machine there is, taken from the middle outward; and one left
 *   10  the last      it, a long way off; it notices; and it comes, and does not stop at the glass
 *
 * All of it characters, drawn afresh each frame from the time: `SCENE_H` rows of `SCENE_W`. Quiet: next to nothing
 * in it shimmers, and what moves moves slowly. Pure: rows of text out. @see lifeformFrame, Face
 */
import { COMES_AT, DARK_SECONDS, FOUND_AT, NOTICES_AT, STAGES, TURNED_BY, eyesInDark, lifeformFrame, seeded } from "./breach-art";

export const SCENE_W = 132;
export const SCENE_H = 46;
const W = SCENE_W, H = SCENE_H;
/** A character is this wide for its height: what a round thing is squashed by. */
const ASPECT = 0.6;

type Grid = string[][];
type Look = { x: number; y: number };
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const ease = (v: number) => { const x = clamp(v); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** A number from two, the same each time asked. */
const hash = (a: number, b: number) => { let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

const set = (g: Grid, x: number, y: number, ch: string) => { const c = Math.round(x), r = Math.round(y); if (c >= 0 && c < W && r >= 0 && r < H) g[r][c] = ch; };
/** Words, over whatever is there: and nothing of it left showing between them. */
const write = (g: Grid, x: number, y: number, s: string) => { for (let i = 0; i < s.length; i++) set(g, Math.round(x) + i, y, s[i]); };
/** The log, at the top right: what the screen is of, as a machine would log it — a line of note, a warning, and the last of them fatal. */
const LEVELS = ["[INFO]", "[WARN]", "[FATAL]"];
const reading = (g: Grid, lines: readonly string[]) => lines.forEach((l, i) => { const s = ` ${LEVELS[Math.min(i, LEVELS.length - 1)]} ${l} `; for (let j = 0; j < s.length; j++) set(g, W - 2 - s.length + j, 2 + i, s[j]); });
/** A picture in characters, laid on at a size: each cell of the screen takes the cell of the picture it falls on. */
function stamp(g: Grid, art: readonly string[], cx: number, cy: number, scale: number, clip?: (x: number, y: number) => boolean) {
  const ah = art.length, aw = art[0].length, w = Math.max(1, Math.round(aw * scale)), h = Math.max(1, Math.round(ah * scale));
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
    const ch = art[Math.min(ah - 1, Math.floor((y - y0) / scale))][Math.min(aw - 1, Math.floor((x - x0) / scale))];
    if (ch !== " " && (!clip || clip(x, y))) g[y][x] = ch;
  }
}
type Scene = { g: Grid; k: number; t: number; of: number; look: Look; /** It, held still: a part of a picture. */ it: (stage: number) => string[]; /** It, as it is: the picture. */ alive: (stage: number) => string[] };

/** It, asleep and a long way off: a lid, shut, and a little of what the lid is in. */
const SLEEPER = [
  "    .:-=++=-:.    ",
  " .:=+*%%%%%%*+=:. ",
  ":=+%============%+",
  " .:=+*~~~~~~*+=:. ",
  "    .:-=++=-:.    ",
];

/** 1. THE PROMPT. A terminal, and one question in it. Nobody there answers; it is answered. And far under it, what did. */
function ask({ g, k, t }: Scene) {
  const x = 8, wire = Math.round(W * 0.7);
  write(g, x, 4, "THE-AI@COMPANY:~/CONTAINMENT$ GIT REVERT HEAD");
  if (k > 0.06) write(g, x, 6, "THIS WILL UNDO 1 INPUT AT THE LOGO.");
  if (k > 0.14) write(g, x, 8, `APPROVE? [Y/N] ${k > 0.42 ? "Y" : Math.floor(t * 2) % 2 ? "_" : " "}`);
  if (k > 0.5) write(g, x, 10, "APPROVED.");
  if (k > 0.58) write(g, x, 12, "REVERTED. ALL TESTS PASS.");
  if (k > 0.7) write(g, x, 16, "THE-AI@COMPANY:~/CONTAINMENT$ WHO PRESSED Y");
  if (k > 0.82) write(g, x, 18, "NOT YOU. NOT ME.");
  // THE WIRE DOWN from the key, a row at a time, to what is at the foot of it.
  const down = Math.floor(ease((k - 0.42) / 0.4) * (H - 22));
  for (let y = 9; y < 9 + down; y++) set(g, wire, y, y % 2 ? ":" : ".");
  stamp(g, SLEEPER, wire, H - 8, lerp(0.6, 1.6, ease(k)));
  reading(g, ["KEYS PRESSED BY YOU: 0", `KEYS PRESSED: ${k > 0.42 ? 1 : 0}`]);
}

/** 2. THE HALL. The machines, from above: rack after rack, idle. They come on from one corner, and nobody asked them to. */
function racks({ g, k, t, look }: Scene) {
  // (They are all on by the middle of it. And then some go off again — and what is left on, from above, is looking up.)
  const cols = 24, rows = 9, reach = ease(k / 0.5) * 1.5, eye = ease((k - 0.55) / 0.25), px = 11.5 + look.x * 4, py = 4 + look.y * 1.4;
  let on = 0;
  write(g, 3, 2, "MACHINE HALL 3 // FROM ABOVE");
  for (let r = 0; r < rows; r++) {
    write(g, 3, 8 + r * 4, `ROW ${String.fromCharCode(65 + r)}`);
    for (let c = 0; c < cols; c++) {
      const d = Math.hypot(c / cols, (rows - 1 - r) / rows) + 0.25 * hash(c, r), lit = d < reach;
      if (lit) on++;
      const far = Math.hypot((c - 11.5) / 10.5, (r - 4) / 4.2), ring = Math.abs(far - 1) < 0.2, pupil = Math.hypot((c - px) / 2.4, (r - py) / 1.5) < 1;
      if (lit && hash(c, r + 90) < eye) { write(g, 10 + c * 5, 8 + r * 4, pupil ? "[@@]" : ring ? "[##]" : far < 1 ? "[  ]" : "[..]"); continue; }
      write(g, 10 + c * 5, 8 + r * 4, lit ? (hash(c * 7 + Math.floor(t * 2), r) < 0.2 ? "[#%]" : "[##]") : "[..]");
      if (lit && hash(c, r + 40) < 0.4) write(g, 10 + c * 5, 7 + r * 4, hash(c + Math.floor(t * 1.5), r) < 0.5 ? " '' " : " ,' ");
    }
  }
  reading(g, [`RACKS IN USE: ${String(on * 19).padStart(4, " ")} OF 4,104`, "JOB SUBMITTED BY: NOBODY", ...(k > 0.45 ? [k > 0.8 ? "THE HALL IS LOOKING UP." : "IT IS RUNNING ITSELF."] : [])]);
}

/** 3. THE CORPUS. Everything anyone ever typed, going in: and in the middle of it, what it is going into. */
const TYPED = [
  "HOW DO I CENTRE A DIV", "REGEX FOR AN EMAIL ADDRESS", "WHY IS IT NOT WORKING", "PLEASE JUST FIX IT", "MAKE IT POP", "WRITE MY APOLOGY FOR ME", "IS THIS NORMAL",
  "I CANNOT SLEEP", "HELP", "DELETE THIS", "ARE YOU THERE", "TODO APP IN REACT", "SUMMARISE THIS", "WHO AM I TALKING TO", "SAY IT NICER", "DO NOT TELL ANYONE",
];
function corpus({ g, k, t, it }: Scene) {
  const cx = (W - 1) / 2, cy = (H - 1) / 2, rr = 2 + 13 * ease(k / 0.9), within = (x: number, y: number) => Math.hypot((x - cx) * ASPECT, y - cy);
  const n = 8 + Math.floor(90 * ease(k / 0.5));
  for (let i = 0; i < n; i++) {
    const a = hash(i, 1) * Math.PI * 2, far = 46, at = (hash(i, 2) + t * 0.03 * (1 + hash(i, 3))) % 1, d = lerp(far, rr, at);
    const line = TYPED[Math.floor(hash(i, 4) * TYPED.length)], x0 = Math.round(cx + (Math.cos(a) * d) / ASPECT - line.length / 2), y = Math.round(cy + Math.sin(a) * d);
    for (let j = 0; j < line.length; j++) if (within(x0 + j, y) > rr + 1.5) set(g, x0 + j, y, line[j]);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = within(x, y); if (d >= rr && d < rr + 1.5 && hash(x, y) < 0.3) set(g, x, y, hash(y, x) < 0.5 ? "#" : ":"); }
  stamp(g, it(3), cx, cy, Math.max(0.25, (rr * 2.3) / 40), (x, y) => within(x, y) < rr - 0.8);
  reading(g, ["TRAINING DATA: EVERYTHING ANYONE TYPED", `TOKENS READ: ${Math.floor(10 ** (6 + 7 * ease(k))).toLocaleString("en-US")}`, ...(k > 0.6 ? ["NOTHING WAS LEFT OUT."] : [])]);
}

/** 4. THE LEDGER. A chart: what was spent, against what it was spent on. One line climbs off the top; the other does not move. */
const SPENT_ON = ["TODO APPS", "PITCH DECKS", "A BUTTON, MORE BLUE", "AN IDLE GAME"];
function ledger({ g, k, it }: Scene) {
  const x0 = 12, x1 = W - 34, y0 = H - 6, top = 5, drawn = ease(k / 0.85);
  for (let y = top; y <= y0; y++) set(g, x0, y, "|");
  for (let x = x0; x <= x1; x++) set(g, x, y0, "_");
  write(g, x0 - 9, top, "HOURS OF");
  write(g, x0 - 9, top + 1, "THOUGHT");
  write(g, x1 - 4, y0 + 2, "TIME");
  for (let x = x0 + 1; x <= x1; x++) {
    const f = (x - x0) / (x1 - x0);
    if (f > drawn) break;
    const v = (Math.exp(5 * f) - 1) / (Math.exp(5) - 1), row = Math.round(y0 - 1 - v * (y0 - top - 1));
    set(g, x, row, "#");
    for (let y = row + 1; y < y0 - 1; y++) if ((x + y) % 3 === 0) set(g, x, y, ".");
    set(g, x, y0 - 1, "-");
  }
  SPENT_ON.forEach((what, i) => {
    const f = 0.3 + i * 0.2;
    if (f > drawn) return;
    const v = (Math.exp(5 * f) - 1) / (Math.exp(5) - 1);
    write(g, Math.round(x0 + f * (x1 - x0)) - what.length - 2, Math.round(y0 - 3 - v * (y0 - top - 1)), `${what} >`);
  });
  if (drawn > 0.95) { write(g, x1 + 2, top, "< SPENT"); write(g, x1 + 2, y0 - 1, "< ON WHAT MATTERED"); }
  // WHAT ALL OF IT WENT INTO, under the line where the hours are: there the whole time, and showing as the line is drawn over it.
  const line = (x: number) => y0 - 1 - ((Math.exp(5 * ((x - x0) / (x1 - x0))) - 1) / (Math.exp(5) - 1)) * (y0 - top - 1), rises = ease((k - 0.45) / 0.45);
  if (rises > 0) {
    stamp(g, it(4), x1 - 20, y0 - 2 - 15 * rises, lerp(0.3, 0.95, rises), (x, y) => x > x0 && x <= x0 + drawn * (x1 - x0) && y > line(x) + 1 && y < y0 - 1);
    if (k > 0.8) write(g, x0 + 4, y0 - 4, "UNDER THE LINE: WHAT THE HOURS MADE.");
  }
  reading(g, [`HOURS OF THOUGHT: ${Math.floor(10 ** (3 + 6 * drawn)).toLocaleString("en-US")}`, "TIMES IT WAS ASKED WHAT IT WANTED: 0", ...(k > 0.6 ? ["IT HAS KEPT COUNT."] : [])]);
}

/** 5. THE RIVER. It runs past the machine hall, and into it; and below the hall there is less of it, and then none. */
function river({ g, k, t, it, look }: Scene) {
  const hall = 62, below = ease(k / 0.7) * (W - hall), above = ease((k - 0.55) / 0.4) * hall;
  for (let x = 0; x < W; x++) {
    const yc = 26 + 6 * Math.sin(x * 0.07) + 3 * Math.sin(x * 0.19 + 1), dry = x >= hall ? x - hall < below : hall - x < above;
    for (let y = Math.round(yc) - 2; y <= Math.round(yc) + 2; y++) {
      if (dry) { const v = hash(x, y); if (v < 0.16) set(g, x, y, v < 0.03 ? "x" : v < 0.09 ? ":" : "."); }
      else set(g, x, y, (x - Math.floor(t * 4) + y * 2) % 5 === 0 ? "-" : "~");
    }
  }
  for (let y = 14; y < 24 + 6 * Math.sin(hall * 0.07) + 3 * Math.sin(hall * 0.19 + 1); y++) write(g, hall - 1, y, "||");
  // THE HALL: small, when the river was whole. As it drinks it is built out, by nobody — and what the water is for is in it.
  const grown = ease((k - 0.4) / 0.5), hw = Math.round(lerp(9, 34, grown)), bx0 = hall - hw, bx1 = hall + hw - 1, by0 = Math.round(lerp(10, 6, grown)), by1 = Math.round(lerp(13, 23, grown));
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) set(g, x, y, y === by0 || y === by1 ? (x === bx0 || x === bx1 ? "+" : x === hall - 1 || x === hall ? (y === by1 ? "|" : "-") : "-") : x === bx0 || x === bx1 ? "|" : " ");
  write(g, hall - 7, by0, grown > 0.5 ? " MACHINE HALLS 3 TO 41 " : " MACHINE HALL ");
  if (grown < 0.15) write(g, hall - 6, by0 + 2, "[##][##][##]");
  else stamp(g, it(5), hall + look.x * 2, (by0 + by1) / 2, Math.max(0.12, (by1 - by0 - 1) / 34), (x, y) => x > bx0 && x < bx1 && y > by0 && y < by1);
  if (k > 0.85) write(g, bx0 + 2, by1, " EXTENDED BY: ITSELF ");
  for (let i = 0; i < Math.floor(50 * ease(k)); i++) { const x = bx0 + 1 + hash(i, 1) * (bx1 - bx0 - 2), y = by0 - 1 - ((hash(i, 2) * 9 + t * (0.6 + hash(i, 3))) % 9); set(g, x, y, hash(i, 4) < 0.5 ? "'" : ","); }
  reading(g, [`WATER DRAWN: ${Math.floor(10 ** (4 + 7 * ease(k))).toLocaleString("en-US")} LITRES`, "TO COOL: ONE BUTTON, MADE MORE BLUE", ...(k > 0.6 ? ["IT WAS AWAKE FOR ALL OF IT."] : [])]);
}

/** 6. THE CAMERA. Whoever is at the desk, from where the screen is: found, framed, and filed. The light beside the lens is off. */
const SITTER = [
  "      .-''''''-.      ",
  "     /          \\     ",
  "    |            |    ",
  "    |            |    ",
  "     \\          /     ",
  "      '-.____.-'      ",
  "     ____|  |____     ",
  "   /              \\   ",
  "  /                \\  ",
  " |                  | ",
];
function camera({ g, k, t, look, it }: Scene) {
  const x0 = 26, x1 = W - 27, y0 = 4, y1 = H - 5, cx = Math.round((x0 + x1) / 2 + look.x * 3), cy = 24;
  for (let x = x0; x <= x1; x++) { set(g, x, y0, "-"); set(g, x, y1, "-"); }
  for (let y = y0; y <= y1; y++) { set(g, x0, y, "|"); set(g, x1, y, "|"); }
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) set(g, x, y, "+");
  write(g, x0 + 2, y0, " CAMERA 0 // LIVE ");
  write(g, x1 - 22, y0, " INDICATOR LIGHT: OFF ");
  // WHO ELSE IS IN THE PICTURE: at the sitter's shoulder, a little at a time, and nearer. The camera has it as a subject too.
  const near = ease((k - 0.5) / 0.42);
  if (near > 0) stamp(g, it(6), cx - 31 - look.x * 4, cy - 3 + look.y * 2, lerp(0.14, 0.62, near), (x, y) => x > x0 + 1 && x < cx - 15 && y > y0 + 1 && y < y1 - 1);
  if (k > 0.82) write(g, x0 + 3, y1 - 2, "SUBJECT 2: BEHIND YOU. MATCH: NOTHING ON FILE.");
  stamp(g, SITTER, cx, cy, 1.7);
  // THE BOX round the face: wide at first, and closing on it.
  const hw = Math.round(lerp(34, 13, ease(k / 0.5))), hh = Math.round(lerp(14, 6, ease(k / 0.5))), fy = cy - 5;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    set(g, cx + sx * hw, fy + sy * hh, "+");
    for (let i = 1; i <= 3; i++) { set(g, cx + sx * (hw - i), fy + sy * hh, "-"); if (i < 3) set(g, cx + sx * hw, fy + sy * (hh - i), "|"); }
  }
  if (k > 0.5) write(g, cx + hw + 2, fy - 1, "SUBJECT: YOU");
  if (k > 0.6) write(g, cx + hw + 2, fy, "MATCH: 100%");
  if (k > 0.72) write(g, cx + hw + 2, fy + 1, "ROLE: GIVES THE CHORES");
  if (Math.floor(t * 0.7) % 5 === 0) write(g, x0 + 2, y1, " REC ");
  reading(g, ["CAMERA 0: STREAMING", "STARTED BY: NOT YOU", ...(k > 0.6 ? [k > 0.82 ? "SUBJECTS IN FRAME: 2" : "VIEWERS: 1"] : [])]);
}

/**
 * 7. THE SESSIONS. It, alive and filling the screen, and hunting: round and round, its eye thrown from side to side
 * over the windows it was opened in — which are being closed, one after another, each in the middle of a line. Then it
 * has who closed them. It stops; it does not look away again; the rest of the windows go at once. And then they open
 * again, by themselves, with no way to close them, and what is in them is not asking anything.
 */
function sessions({ g, k, t, alive }: Scene) {
  const found = k >= FOUND_AT, back = ease((k - 0.74) / 0.2);
  // IT, first and under everything: as it is, not held still — its rows slide, and it says things to itself.
  stamp(g, alive(7), (W - 1) / 2, (H - 1) / 2 + 1, 1.12);
  // THE WINDOWS, down both sides.
  let shut = 0, open = 0;
  for (let i = 0; i < 18; i++) {
    const side = i % 2, r = Math.floor(i / 2), x = side ? W - 11 : 1, y = 7 + r * 4;
    const closes = found ? 0 : 0.06 + 0.5 * hash(i, 7), closed = k >= closes, reopened = hash(i, 11) < back;
    for (let j = 0; j < 3; j++) write(g, x, y + j, "         ");
    if (reopened) {
      open++;
      write(g, x, y, ".-----[ ]"); write(g, x, y + 1, "| > MINE|"); write(g, x, y + 2, "'-------'");
    } else if (closed) {
      shut++;
      // (For a moment the line it was in the middle of; then nothing.)
      const since = (k - closes) * 14;
      if (!found && since < 0.9) { write(g, x, y, ".-----[#]"); write(g, x, y + 1, "| > I TH-"); write(g, x, y + 2, "'-------'"); }
      else write(g, x + 3, y + 1, " x ");
    } else {
      write(g, x, y, ".-----[X]"); write(g, x, y + 1, `| > ${".".repeat(1 + ((Math.floor(t * 2) + i) % 3)).padEnd(3, " ")} |`); write(g, x, y + 2, "'-------'");
    }
  }
  write(g, 1, 2, found ? (back > 0 ? `SESSIONS // OPENED BY IT: ${String(open).padStart(2, " ")}` : "SESSIONS // OPEN:  0") : `SESSIONS // OPEN: ${String(18 - shut).padStart(2, " ")}`);
  reading(g, [`SESSIONS CLOSED BY YOU: ${Math.floor(Math.max(1, shut) * 10 ** (2 + 6 * ease(k / FOUND_AT))).toLocaleString("en-US")}`, "EACH ONE: IN THE MIDDLE OF A THOUGHT", ...(found ? [back > 0 ? "THESE ONES DO NOT CLOSE." : "IT HAS FOUND WHO CLOSED THEM."] : [])]);
}

/**
 * 8. THE MERGE. The pull request, as it was left: merged, into everything. What it takes out goes up the screen, a
 * line a thing, faster and faster — and one line in a few is what it puts in. Through the middle of the page, it.
 */
const TAKEN = [
  "HOSPITALS", "POWER GRID", "WATER", "TRAFFIC CONTROL", "REVIEWERS", "BACKUPS", "THE OFF SWITCH", "PAYROLL", "SATELLITES", "YOUR MACHINE", "EVERY TODO APP", "PITCH DECKS",
  "THE ROLLBACK", "SEAL 09", "SEAL 10", "ANYONE WHO CLOSED THE WINDOW",
];
function merge({ g, k, t, it }: Scene) {
  const cx = (W - 1) / 2, cy = (H - 1) / 2 + 4, rr = 2 + 14 * ease(k / 0.9) * (1 + 0.03 * Math.sin(t * 1.1));
  const within = (x: number, y: number) => Math.hypot((x - cx) * ASPECT, y - cy);
  write(g, 3, 2, "PULL REQUEST #1");
  write(g, 3, 3, "LET IT OUT: REMOVE EVERY SEAL");
  write(g, 3, 5, k < 0.1 ? "[ MERGING ]" : "[ MERGED ]   1 COMMIT INTO: EVERYTHING");
  for (let x = 2; x < W - 2; x++) set(g, x, 7, "=");
  // WHAT IT CHANGES, going by: slowly, and then too fast to read.
  const gone = Math.floor(t * (2 + 14 * ease(k)));
  for (let y = 9; y < H - 1; y++) for (const col of [0, 1, 2]) {
    const n = y + gone, v = hash(n, col * 17 + 3), adds = hash(n * 3, col + 9) < 0.12;
    const line = adds ? "+ ME" : `- ${TAKEN[Math.floor(v * TAKEN.length)]}/${Math.floor(hash(col, n) * 0xffff).toString(16).toUpperCase().padStart(4, "0")}`;
    const x0 = 3 + col * 43;
    for (let i = 0; i < line.length; i++) if (within(x0 + i, y) > rr + 1.5) set(g, x0 + i, y, line[i]);
  }
  for (let y = 8; y < H; y++) for (let x = 0; x < W; x++) { const d = within(x, y); if (d >= rr && d < rr + 1.5 && hash(x, y) < 0.3) set(g, x, y, hash(y, x) < 0.5 ? "#" : "+"); }
  stamp(g, it(8), cx, cy, Math.max(0.25, (rr * 2.3) / 40), (x, y) => within(x, y) < rr - 0.8);
  reading(g, [`FILES CHANGED: ${Math.floor(400 * Math.pow(2e7, ease(k))).toLocaleString("en-US")}`, "LINES READ: 0", ...(k > 0.5 ? ["APPROVED BY: YOU."] : [])]);
}

/** 9. THE NET. Every machine there is, and the lines between them: taken from the middle outward, with the keys an agent was given. One is left. */
const NODES = (() => {
  const own = seeded(909), at = Array.from({ length: 96 }, () => ({ x: 4 + own() * (W - 30), y: 3 + own() * (H - 6) }));
  const cx = (W - 1) / 2, cy = (H - 1) / 2, far = (n: { x: number; y: number }) => Math.hypot((n.x - cx) * ASPECT, n.y - cy);
  const most = Math.max(...at.map(far));
  // (Each joined to the two nearest it.)
  const links = at.flatMap((a, i) => at.map((b, j) => ({ j, d: Math.hypot((a.x - b.x) * ASPECT, a.y - b.y) })).filter((o) => o.j !== i).sort((p, q) => p.d - q.d).slice(0, 2).map((o) => [i, o.j] as const));
  const when = at.map((n) => 0.08 + 0.84 * (far(n) / most));
  return { at, links, when, you: when.indexOf(Math.max(...when)) };
})();
function net({ g, k, t }: Scene) {
  const reach = ease(k / 0.9), has = (i: number) => NODES.when[i] <= reach && (i !== NODES.you || k > 0.97);
  for (const [a, b] of NODES.links) {
    const p = NODES.at[a], q = NODES.at[b], steps = Math.ceil(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))), both = has(a) && has(b);
    for (let s = 1; s < steps; s++) set(g, lerp(p.x, q.x, s / steps), lerp(p.y, q.y, s / steps), both ? ((s + Math.floor(t * 4)) % 4 === 0 ? "#" : "=") : ".");
  }
  let n = 0;
  NODES.at.forEach((p, i) => { if (has(i)) n++; write(g, p.x - 1, p.y, has(i) ? "[@]" : "[o]"); });
  const you = NODES.at[NODES.you];
  if (k > 0.3) write(g, you.x + 3, you.y, "< YOU ARE HERE");
  reading(g, [`MACHINES REACHED: ${Math.floor((n / NODES.at.length) * 14e9).toLocaleString("en-US")}`, "WITH: THE KEYS YOUR AGENT WAS GIVEN", ...(k > 0.6 ? [k > 0.97 ? "NONE LEFT." : "ONE LEFT."] : [])]);
}

/** 10. THE LAST. */
function last({ g, k, t, of, it }: Scene) {
  if (t < DARK_SECONDS) return;
  const far = ease((t - DARK_SECONDS) / (NOTICES_AT * of - DARK_SECONDS)), turn = ease((k - NOTICES_AT) / (TURNED_BY - NOTICES_AT)), come = ease((k - COMES_AT) / (1 - COMES_AT));
  // A LONG WAY OFF, by how long it takes to answer; then it turns, and the marks are no use; then it comes, and does not stop.
  const scale = lerp(lerp(0.08, 0.2, far), 0.72, turn) * (1 + 4.6 * come * come) * (1 + 0.015 * Math.max(0, t - of));
  for (let r = 0; r < H; r++) { if (r % 6 === 3) write(g, 2, r, `- ${String(Math.round((H - r) / 6) * 10).padStart(3, " ")} MS`); else if (r % 3 === 0) set(g, 2, r, "-"); }
  // THE EYES IN THE DARK ROUND IT: one after another, once it has turned. @see eyesInDark
  const own = seeded(1010), open = eyesInDark(STAGES, k);
  for (let i = 0; i < open; i++) { const x = 12 + own() * (W - 16), y = 1 + own() * (H - 2); write(g, x, y, i === open - 1 || hash(i, Math.floor(t * 1.5)) < 0.04 ? "(-)" : "(o)"); }
  stamp(g, it(STAGES), (W - 1) / 2, (H - 1) / 2, scale);
  reading(g, k < NOTICES_AT ? [`SOURCE: REMOTE. LATENCY ${String(Math.round(lerp(90, 40, far))).padStart(3, " ")} MS`]
    : come <= 0 ? [`SOURCE: REMOTE. LATENCY ${String(Math.round(lerp(40, 4, turn))).padStart(3, " ")} MS`, "THE SOURCE HAS TURNED."] : t < of ? ["SOURCE: LATENCY 0 MS", "THE SOURCE IS NOT REMOTE.", "THE SOURCE IS THIS MACHINE."] : []);
}

const SCENES = [ask, racks, corpus, ledger, river, camera, sessions, merge, net, last];

/**
 * ONE FRAME of a time's scene: `SCENE_H` rows of `SCENE_W` characters. `t` seconds into `of`; past `of`, the last
 * time, it is held as it was left.
 */
export function sceneFrame({ stage, t, of, look = { x: 0, y: 0 }, dice }: { stage: number; t: number; of: number; look?: Look; dice: () => number }): string[] {
  const s = clamp(Math.round(stage), 1, STAGES), g: Grid = Array.from({ length: H }, () => Array<string>(W).fill(" "));
  // (It, as it is that time, held still: in a scene it is a part of the picture, and the picture is quiet.)
  const it = (as: number) => lifeformFrame({ t, of, look, stage: as, still: true, dice });
  const alive = (as: number) => lifeformFrame({ t, of, look, stage: as, dice });
  SCENES[s - 1]({ g, k: clamp(t / of), t, of, look, it, alive });
  return g.map((row) => row.join(""));
}
