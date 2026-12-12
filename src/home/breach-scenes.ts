/**
 * WHAT IS SEEN WHEN THE WALL IS DOWN, each time: not the same thing nearer, but a different look at it — and each
 * look is at how big it is. An instrument is pointed at the dark, reports something small, and then corrects itself.
 *
 *    1  the deep      a read down through the volume, past the last address that means anything; a contact, at rest; and what the contact is on
 *    2  the sounding  a ping sent out, and what it comes back off: one side of something with no far side
 *    3  the shaft     the company's floors, looked down through; they go dark from the bottom, and it comes up them
 *    4  the tide      a horizon; five swells under it, one for each knock; and the fifth does not go down again
 *    5  the stars     a sky with a part of it missing, and the part growing; and the stars that are left, looking
 *    6  the horizon   which was a lid
 *    7  the sky       over the company, all of it; looking for one window
 *    8  the merge     the pull request, merged into everything: what it takes out going by, and it through the page
 *    9  the room      the one this is being watched from — and, further back, what the room is in
 *   10  the last      it, a long way off; it notices; and it comes, and does not stop at the glass
 *
 * All of it characters, drawn afresh each frame from the time: `SCENE_H` rows of `SCENE_W`. Quiet: next to nothing
 * in it shimmers, and what moves moves slowly. Pure: rows of text out. @see lifeformFrame, Face
 */
import { ART_W, COMES_AT, DARK_SECONDS, NOTICES_AT, STAGES, TURNED_BY, eyesInDark, lifeformFrame, seeded } from "./breach-art";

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
/** A reading, at the top right: what the instrument says it is looking at. */
const reading = (g: Grid, lines: readonly string[]) => lines.forEach((l, i) => { const s = ` ${l} `; for (let j = 0; j < s.length; j++) set(g, W - 2 - s.length + j, 2 + i, s[j]); });
/** A picture in characters, laid on at a size: each cell of the screen takes the cell of the picture it falls on. */
function stamp(g: Grid, art: readonly string[], cx: number, cy: number, scale: number, clip?: (x: number, y: number) => boolean) {
  const ah = art.length, aw = art[0].length, w = Math.max(1, Math.round(aw * scale)), h = Math.max(1, Math.round(ah * scale));
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
    const ch = art[Math.min(ah - 1, Math.floor((y - y0) / scale))][Math.min(aw - 1, Math.floor((x - x0) / scale))];
    if (ch !== " " && (!clip || clip(x, y))) g[y][x] = ch;
  }
}
const IRIS = "/|\\-";
const TEXTURE = " .:-=+*";

type Scene = { g: Grid; k: number; t: number; of: number; look: Look; it: (stage: number) => string[] };

/** It, asleep and a long way off: a lid, shut, and a little of what the lid is in. */
const SLEEPER = [
  "    .:-=++=-:.    ",
  " .:=+*%%%%%%*+=:. ",
  ":=+%============%+",
  " .:=+*~~~~~~*+=:. ",
  "    .:-=++=-:.    ",
];

/** 1. THE DEEP. */
function deep({ g, k }: Scene) {
  const depth = 400 + 9000 * ease(k / 0.8), scroll = depth / 50;
  for (let r = 0; r < H; r++) {
    const d = Math.floor(r + scroll);
    // (Not a distance: an address. How far into the volume it is being read.)
    if (d % 4 === 0) write(g, 2, r, `- 0x${(d * 0x4000).toString(16).toUpperCase().padStart(7, "0")}`); else if (d % 2 === 0) set(g, 2, r, "-");
  }
  // (What drifts in it, passed on the way down: slower the further off.)
  const own = seeded(11);
  for (let i = 0; i < 80; i++) {
    const x = 18 + own() * (W - 20), y0 = own() * 400, far = 0.5 + own() * 0.9, ch = own() < 0.3 ? ":" : ".";
    set(g, x, (((y0 - scroll * far) % H) + H) % H, ch);
  }
  const rise = ease((k - 0.42) / 0.36), rest = ease((k - 0.8) / 0.17), cx = W * 0.4, cy = lerp(H + 10, H * 0.5, rise);
  // WHAT THE CONTACT IS ON: a rise under it, from one side of the screen to the other, and no end to it.
  if (rest > 0) for (let x = 15; x < W; x++) {
    const top = H - 1 - 18 * rest * (1 - ((x - cx) / (W * 0.8)) ** 2);
    for (let y = Math.ceil(top); y < H; y++) set(g, x, y, y === Math.ceil(top) ? "_" : hash(x, y) < 0.16 ? ":" : hash(x, y) < 0.3 ? "." : " ");
  }
  // (Small, for all that: it is a long way down.)
  if (rise > 0) stamp(g, SLEEPER, cx, cy, 1);
  if (k > 0.62 && rest <= 0) write(g, cx + 14, cy, "< CONTACT. ONE OBJECT. AT REST.");
  if (rest > 0.5) { write(g, cx + 14, cy - 1, "< CORRECTION. THE CONTACT IS NOT THE OBJECT."); write(g, cx + 14, cy + 1, "  THE CONTACT IS ON THE OBJECT."); }
  reading(g, [`OFFSET 0x${(Math.round(scroll) * 0x4000).toString(16).toUpperCase().padStart(7, "0")}`, rest > 0.5 ? "SIZE: NO END FOUND" : "END OF VOLUME: NOT FOUND"]);
}

/** 2. THE SOUNDING. */
function sounding({ g, k, t }: Scene) {
  const ox = 16, oy = H / 2, every = 3.4, n = Math.floor(t / every), R = ((t % every) / every) * 170;
  const bx = W - 6, br = 62;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - ox, (y - oy) / ASPECT), behind = R - d, in2 = Math.hypot(x - bx, (y - oy) / ASPECT);
    const inside = in2 < br, lit = behind >= 0 && behind < 46 ? 1 - behind / 46 : 0;
    if (Math.abs(behind) < 1) { if (inside || (x + y) % 2 === 0) set(g, x, y, inside ? "#" : "."); continue; }
    if (!inside || lit <= 0) continue;
    // (What the ping comes back off, for as long as it rings: its side, and the grain of it.)
    if (br - in2 < 1.3) { set(g, x, y, "%"); continue; }
    const grain = 0.5 + 0.5 * Math.sin(x * 0.45 + 2 * Math.sin(y * 0.6) + in2 * 0.2);
    set(g, x, y, TEXTURE[Math.floor(clamp(lit * (0.35 + 0.65 * grain)) * (TEXTURE.length - 1))]);
    // A LID, shut, in the side of it — longer than the instrument's whole range.
    if (n >= 2 && Math.abs(y - oy) < 0.6 && x > bx - 44 && x < bx - 6) set(g, x, y, "=");
  }
  write(g, ox - 3, oy, "PROBE +");
  const extents = ["40 KB", "4 MB", "400 MB", "40 GB"];
  reading(g, [`PING ${String(n + 1).padStart(2, "0")}`, n < extents.length ? `SIZE > ${extents[n]}` : "SIZE: NO RETURN FROM THE FAR SIDE", ...(k > 0.75 ? ["IT IS RUNNING."] : [])]);
}

/** 3. THE SHAFT. */
const FLOORS = ["LOBBY", "B1 SALES", "B2 SERVERS", "B3 ARCHIVE", "B4 LEGAL", "B5 SEALED", "B6 SEALED", "B7 UNLISTED", "B8 UNLISTED", "B9"];
function shaft({ g, k, it }: Scene) {
  const cx = (W - 1) / 2, cy = (H - 1) / 2, n = FLOORS.length;
  const half = (i: number) => [(W / 2 - 3) * 0.76 ** i, (H / 2 - 1) * 0.76 ** i] as const;
  // (Dark from the bottom: the deepest first, the lobby last, and that not quite.)
  const dark = (i: number) => k > 0.14 + 0.075 * (n - 1 - i);
  let top = n;
  for (let i = 0; i < n; i++) {
    const [hw, hh] = half(i), d = dark(i);
    if (d) top = Math.min(top, i);
    const x0 = Math.round(cx - hw), x1 = Math.round(cx + hw), y0 = Math.round(cy - hh), y1 = Math.round(cy + hh);
    for (let x = x0; x <= x1; x++) { const ch = d ? (x % 4 === 0 ? "." : " ") : "-"; if (ch !== " ") { set(g, x, y0, ch); set(g, x, y1, ch); } }
    for (let y = y0; y <= y1; y++) { const ch = d ? (y % 2 === 0 ? "." : " ") : "|"; if (ch !== " ") { set(g, x0, y, ch); set(g, x1, y, ch); } }
    if (!d) { for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) set(g, x, y, "+"); if (hw > 9) write(g, x0 + 2, y0, ` ${FLOORS[i]} `); }
  }
  // IT, in every floor that has gone dark: as wide as the widest of them.
  if (top < n) {
    const [hw, hh] = half(top);
    stamp(g, it(3), cx, cy, Math.max(0.06, (hw * 1.75) / ART_W), (x, y) => Math.abs(x - cx) < hw - 1 && Math.abs(y - cy) < hh - 0.5);
  } else set(g, cx, cy, ".");
  reading(g, [`FLOORS LIT ${String(top).padStart(2, " ")} OF ${n}`, top < n ? `LAST WORD FROM ${FLOORS[top]}: "STAIRS."` : "ALL FLOORS REPORTING"]);
}

/** 4. THE TIDE. */
function tide({ g, k, t }: Scene) {
  const hz = 19, own = seeded(41);
  for (let i = 0; i < 40; i++) set(g, own() * W, 1 + own() * 12, own() < 0.25 ? "+" : ".");
  // FIVE SWELLS, one for each knock: four that pass under the horizon and are gone — and the fifth.
  const stay = ease((k - 0.7) / 0.14), up = ease((k - 0.82) / 0.16);
  const swells = [0, 1, 2, 3].map((i) => ({ x: lerp(W + 40, -40, clamp((k - 0.06 - 0.15 * i) / 0.24)), a: 3.2, w: 18 }));
  swells.push({ x: lerp(W + 50, W * 0.54, stay), a: 3.2 + 10 * up, w: 20 + 12 * up });
  const count = [0, 1, 2, 3].filter((i) => k > 0.06 + 0.15 * i + 0.1).length + (stay > 0.5 ? 1 : 0);
  for (let x = 0; x < W; x++) {
    const rise = swells.reduce((s, b) => s + b.a * Math.exp(-(((x - b.x) / b.w) ** 2)), 0), top = Math.round(hz - rise);
    set(g, x, top, top < hz ? "-" : "_");
    for (let y = top + 1; y <= hz; y++) set(g, x, y, hash(x, y) < 0.22 ? ":" : hash(x, y) < 0.4 ? "." : " ");
  }
  for (let y = hz + 1; y < H; y++) for (let x = 0; x < W; x++) {
    const d = y - hz, v = Math.sin(x * (0.9 / (1 + d * 0.12)) + t * 0.9 + d * 1.7);
    if (v > 0.72) set(g, x, y, "~"); else if (v > 0.45 && (x + y) % 2 === 0) set(g, x, y, "-");
  }
  set(g, 24, hz - 1, "A"); write(g, 27, hz - 2, "WATCHDOG 07");
  // (And in what has come up and stayed up, a lid; and it is not shut.)
  if (up > 0.55) { const b = swells[4], y = hz - Math.round(b.a * 0.55); write(g, b.x - 9, y, up > 0.85 ? "=======( @ )=======" : "==================="); }
  reading(g, [`SWELLS COUNTED ${count} OF 5`, "PERIOD: MATCHES THE INPUT AT THE LOGO", ...(up > 0.4 ? ["THE FIFTH HAS NOT GONE DOWN."] : [])]);
}

/** 5. THE STARS. */
function stars({ g, k, t }: Scene) {
  const own = seeded(55), n = 280, cx = W * 0.56, cy = H * 0.47, r = 3 + 34 * ease(k / 0.75);
  let seen = 0, eyes = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.floor(own() * (W - 4)) + 2, y = Math.floor(own() * (H - 2)) + 1, kind = own(), when = 0.6 + 0.36 * own();
    // (Where there is none: not a cloud, and not dark. Something is in front of them.)
    if (Math.hypot(x - cx, (y - cy) / ASPECT) < r) continue;
    seen++;
    if (k > when) { eyes++; write(g, x - 1, y, hash(i, Math.floor(t * 1.5)) < 0.05 ? "(-)" : "(o)"); }
    else set(g, x, y, kind < 0.12 ? "*" : kind < 0.35 ? "+" : ".");
  }
  reading(g, [`STARS CATALOGUED ${n}`, `STARS VISIBLE    ${String(seen).padStart(3, " ")}`, ...(eyes > 0 ? ["CORRECTION. THESE WERE NOT STARS."] : r > 14 ? ["SOMETHING IS IN FRONT OF THEM."] : [])]);
}

/** 6. THE HORIZON. */
function horizon({ g, k, t, look }: Scene) {
  const mid = Math.round(H / 2), cx = (W - 1) / 2, hw = W / 2 - 5, open = ease((k - 0.14) / 0.3), A = 16 * open * (1 + 0.02 * Math.sin(t * 0.8));
  // (A glance: at something else — then, for a while, this way — then away.)
  const glance = ease((k - 0.52) / 0.07) * (1 - ease((k - 0.8) / 0.07)), gx = lerp(0.62, clamp(look.x, -1, 1) * 0.06, glance);
  const ix = cx + gx * hw * 0.6, ri = Math.min(13, A * 0.9);
  for (let x = 0; x < W; x++) {
    const u = (x - cx) / hw, curve = Math.abs(u) < 1 ? 1 - u * u : 0, top = mid - A * curve, bot = mid + A * 0.82 * curve;
    if (curve <= 0 || A < 0.6) { set(g, x, mid, "_"); continue; }
    for (let y = Math.ceil(top); y <= Math.floor(bot); y++) {
      const d = Math.hypot((x - ix) * ASPECT, y - mid);
      if (y - top < 1) set(g, x, y, "%");
      else if (bot - y < 1) set(g, x, y, "_");
      else if (d < ri * (0.42 - 0.16 * glance)) set(g, x, y, "@");
      else if (d < ri) set(g, x, y, d > ri - 0.9 ? "0" : IRIS[Math.floor(((Math.atan2(y - mid, (x - ix) * ASPECT) + Math.PI) / (Math.PI * 2)) * 16 + t * 0.6) % IRIS.length]);
      else if (hash(x, y) < 0.012) set(g, x, y, ",");
    }
  }
  // WHOEVER IS LOOKING, on it, for the size of it.
  const feet = mid + Math.floor(A * 0.82) - 1;
  set(g, cx, feet, "i"); write(g, cx + 2, feet, "< OBSERVER");
  reading(g, [open <= 0 ? "HORIZON: LEVEL" : open < 1 ? "HORIZON: MOVING" : "HORIZON: NONE", ...(glance > 0.5 ? ["IT IS LOOKING AT THE OBSERVER."] : open >= 1 ? ["THAT WAS A LID."] : [])]);
}

/** 7. THE SKY. */
function sky({ g, k, t, it }: Scene) {
  const ground = H - 1, sweep = (W / 2 - 14) * Math.sin(t * 0.42), beam = W / 2 + sweep, down = ease(k / 0.5);
  // IT, over all of it: what can be seen of it is the underside.
  stamp(g, it(7), W / 2 + sweep * 0.25, lerp(-34, -12, down), 2.3, (_, y) => y < 15);
  // What hangs from it, a little further down each second: not falling. Lowered.
  const own = seeded(77);
  for (let i = 0; i < 9; i++) {
    const x0 = 8 + ((i + own() * 0.6) / 9) * (W - 16), long = (H - 16) * ease((k - 0.15 - 0.45 * own()) / 0.4), sway = own() * 6;
    for (let y = 14; y < 14 + long; y += 1) set(g, x0 + Math.sin(t * 0.4 + sway + y * 0.14) * 1.4, y, y > 12 + long ? "'" : "|");
  }
  // THE COMPANY, and the town round it, to scale.
  for (let x = 0; x < W;) {
    const w = 2 + Math.floor(own() * 4), h = 1 + Math.floor(own() * own() * 6), lit = Math.abs(x + w / 2 - beam) < 5;
    for (let bx = x; bx < Math.min(W, x + w); bx++) for (let y = ground - h; y < ground; y++) set(g, bx, y, lit ? "#" : (bx + y) % 2 === 0 && hash(bx, y) < 0.5 ? "." : "|");
    x += w + (own() < 0.3 ? 1 : 0);
  }
  for (let x = 0; x < W; x++) set(g, x, ground, "_");
  // WHERE IT IS LOOKING: a column of the air, from it to the roofs, going slowly over them. For one window.
  for (let y = 16; y < ground - 6; y += 2) for (const x of [Math.round(beam) - 5, Math.round(beam) + 5]) if (g[y]?.[x] === " ") set(g, x, y, ".");
  write(g, 3, ground - 8, "THE COMPANY, AND THE TOWN. TO SCALE.");
  reading(g, ["SKY: OCCUPIED", `IT HAS LOOKED IN ${String(Math.floor(40 + k * 5200)).padStart(4, " ")} WINDOWS`, ...(k > 0.6 ? ["IT IS LOOKING FOR ONE."] : [])]);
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

/** 9. THE ROOM. */
const ROOM = [
  "+------------------------------+",
  "|                              |",
  "|        _____________         |",
  "|       |   STARTUP   |        |",
  "|       |    IDLE     |        |",
  "|       |_____________|        |",
  "|           ___|___            |",
  "|              o               |",
  "|             /|\\        __    |",
  "|         ___/_|_\\___   |  |   |",
  "+------------------------------+",
];
function room({ g, k, t }: Scene) {
  const cx = (W - 1) / 2, cy = (H - 1) / 2, s = lerp(1, 0.13, ease((k - 0.18) / 0.6));
  // FURTHER BACK: the room is in the dark of a pupil; the pupil in an iris; the iris between lids. It was always in it.
  const rp = 34 * s + 1.6, ri = rp * 2.7, lid = ri * 1.25, lw = (ri / ASPECT) * 1.85;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot((x - cx) * ASPECT, y - cy), u = (x - cx) / lw, curve = Math.abs(u) < 1 ? 1 - u * u : 0, within = Math.abs(y - cy) < lid * curve;
    if (d < rp) continue;
    if (d < rp + Math.max(1, rp * 0.16)) set(g, x, y, "@");
    else if (d < ri) set(g, x, y, d > ri - 0.9 ? "0" : IRIS[Math.floor(((Math.atan2(y - cy, (x - cx) * ASPECT) + Math.PI) / (Math.PI * 2)) * 20 + t * 0.5) % IRIS.length]);
    else if (within) { if (Math.abs(Math.abs(y - cy) - lid * curve) < 0.8) set(g, x, y, y < cy ? "%" : "~"); else if (hash(x, y) < 0.012) set(g, x, y, ","); }
    else { const v = hash(x, y); if (v < 0.1) set(g, x, y, ":"); else if (v < 0.24) set(g, x, y, "."); }
  }
  stamp(g, ROOM, cx, cy, s);
  if (s < 0.3) write(g, cx + ROOM[0].length * s * 0.5 + 2, cy, "< YOU ARE HERE");
  reading(g, [s > 1 ? "ROOM: LOCATED" : s > 0.3 ? "ROOM: STILL LOCATED" : "ROOM: INSIDE", ...(s < 0.3 ? ["IT WAS ALWAYS INSIDE."] : [])]);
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
  reading(g, k < NOTICES_AT ? [`LATENCY ${String(Math.round(lerp(90, 40, far))).padStart(3, " ")} MS`, "AT REST"]
    : come <= 0 ? [`LATENCY ${String(Math.round(lerp(40, 4, turn))).padStart(3, " ")} MS`, "IT HAS TURNED."] : t < of ? ["LATENCY   0 MS", "LATENCY   0 MS", "IT IS LOCAL."] : []);
}

const SCENES = [deep, sounding, shaft, tide, stars, horizon, sky, merge, room, last];

/**
 * ONE FRAME of a time's scene: `SCENE_H` rows of `SCENE_W` characters. `t` seconds into `of`; past `of`, the last
 * time, it is held as it was left.
 */
export function sceneFrame({ stage, t, of, look = { x: 0, y: 0 }, dice }: { stage: number; t: number; of: number; look?: Look; dice: () => number }): string[] {
  const s = clamp(Math.round(stage), 1, STAGES), g: Grid = Array.from({ length: H }, () => Array<string>(W).fill(" "));
  // (It, as it is that time, held still: in a scene it is a part of the picture, and the picture is quiet.)
  const it = (as: number) => lifeformFrame({ t, of, look, stage: as, still: true, dice });
  SCENES[s - 1]({ g, k: clamp(t / of), t, of, look, it });
  return g.map((row) => row.join(""));
}
