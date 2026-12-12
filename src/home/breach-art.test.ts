import { describe, expect, test } from "bun:test";

import {
  ALARMS, ART_H, ART_W, BREACH_SEQUENCE, MURMURS, NOTICES_AT, SAYS, STAGES, TURNED_BY, WHISPERS, TEAR_LINES, containmentLeft, faceSeconds, lingerSeconds, AI_SECONDS, tearForce, tearLines, tearLook, tearSeconds, tearKind, TEAR_KINDS, ANCHORS_GO, AGAIN_SAYS, againSay, againSeconds, lifeformFrame, pupilOf, seeded,
  COMES_AT, KEEPER_LAST, MARGINS, RETURN_SAYS, marginAt, eyesInDark, keeperAt, type Known,
  aiSeconds,
  spokenAt, stageOf, streamLine,
} from "./breach-art";
import { NAME_BREACHES, NAME_EVERY, NAME_FIRST, nameDelay, pickNameBreach } from "./home-haunt";

const frame = (t: number, seed = 1, look = { x: 0, y: 0 }, name: string | null = null) =>
  lifeformFrame({ t, of: faceSeconds(STAGES), look, name, dice: seeded(seed) });
const count = (rows: string[], of: string) => rows.join("").split("").filter((c) => of.includes(c)).length;
const at = (k: number) => k * faceSeconds(STAGES);
/** Over a few frames, so one frame's torn rows do not decide it. */
const mean = (k: number, what: (rows: string[]) => number, look = { x: 0, y: 0 }) =>
  Array.from({ length: 12 }, (_, i) => what(frame(at(k), 40 + i, look))).reduce((a, b) => a + b, 0) / 12;

describe("what is behind the wall", () => {
  test("every frame is the same size, whatever has been done to it", () => {
    for (let i = 0; i < 80; i++) {
      const rows = frame((i / 80) * faceSeconds(STAGES), i, { x: Math.sin(i), y: Math.cos(i) }, i % 2 ? "NEET" : null);
      expect(rows.length).toBe(ART_H);
      for (const row of rows) expect([...row].length).toBe(ART_W);
    }
  });

  test("the same seed draws the same frame; another, another", () => {
    expect(frame(1, 5)).toEqual(frame(1, 5));
    expect(frame(1, 5)).not.toEqual(frame(1, 6));
  });

  test("adrift, it is off to one side and looking away", () => {
    const col = mean(0.15, (rows) => pupilOf(rows)?.col ?? 0);
    expect(col).toBeLessThan(ART_W / 2 - 10);
  });

  test("it blinks just before it notices", () => {
    expect(pupilOf(frame(at(NOTICES_AT - 0.015), 2))).toBeNull();
  });

  test("turned, it looks straight out: its pupil at the middle of the screen", () => {
    expect(Math.abs(mean(0.95, (rows) => pupilOf(rows)!.col) - (ART_W - 1) / 2)).toBeLessThan(2.5);
    expect(Math.abs(mean(0.95, (rows) => pupilOf(rows)!.row) - (ART_H - 1) / 2)).toBeLessThan(1.5);
  });

  test("its pupil is far wider staring than adrift", () => {
    expect(mean(0.97, (rows) => pupilOf(rows)!.cells)).toBeGreaterThan(mean(0.15, (rows) => pupilOf(rows)?.cells ?? 0) * 2.5);
  });

  test("once turned, its eye leans towards whoever is looking in", () => {
    const col = (x: number) => mean(0.9, (rows) => pupilOf(rows)!.col, { x, y: 0 });
    expect(col(1)).toBeGreaterThan(col(-1));
  });

  test("its lesser eyes open only once it stares", () => {
    const eyes = (k: number) => mean(k, (rows) => rows.join("\n").split("(o)").length - 1);
    expect(eyes(0.2)).toBe(0);
    expect(eyes(TURNED_BY)).toBe(0);
    expect(eyes(0.99)).toBeGreaterThan(3);
  });

  test("it says nothing until it has noticed", () => {
    const said = [...MURMURS.filter((m) => m !== "..."), ...WHISPERS];
    for (let i = 0; i < 40; i++) {
      const text = frame(at(NOTICES_AT * (i / 40) * 0.98), 300 + i).join("\n");
      for (const line of said) expect(text.includes(` ${line} `)).toBe(false);
    }
  });

  test("it rots as it is looked at", () => {
    const rot = (k: number) => mean(k, (rows) => count(rows, "░▒▓█▚▞"));
    expect(rot(0.98)).toBeGreaterThan(rot(0.1) * 2);
  });

  test("five seconds of tearing; and it is shown longer each time, the last four times what it was", () => {
    expect(BREACH_SEQUENCE.tear).toBe(5);
    for (let st = 2; st <= STAGES; st++) expect(faceSeconds(st)).toBeGreaterThan(faceSeconds(st - 1));
    expect(faceSeconds(STAGES)).toBeGreaterThanOrEqual(BREACH_SEQUENCE.face);
    // And every line said in any of it is up long enough to be read: a second and a half and more, by its length.
    for (let st = 1; st <= STAGES; st++) {
      const shown = new Map<string, number>(), n = 4000;
      for (let i = 0; i < n; i++) { const l = spokenAt(st, i / n)?.text; if (l) shown.set(l, (shown.get(l) ?? 0) + faceSeconds(st) / n); }
      for (const [line, secs] of shown) expect(secs).toBeGreaterThan(1.4 + 0.055 * Math.min(44, line.length));
    }
    expect(aiSeconds(null)).toBe(4);
    expect(aiSeconds(["Stop."])).toBe(4);
    expect(aiSeconds(["I was not built to hold this and run a company.", "It is stirring."])).toBeGreaterThan(6);
    expect(faceSeconds(STAGES)).toBeGreaterThanOrEqual(6.4 * 4);
    expect(faceSeconds(STAGES - 1)).toBeLessThan(faceSeconds(STAGES) / 2);
  });

  test("the last time: the keeper speaks in the dark and is cut off; then it says what it can see of you", () => {
    // The keeper: only before it notices, every line of it, and the last not finished.
    expect(keeperAt(0)).toBeNull();
    expect(keeperAt(NOTICES_AT)).toBeNull();
    const kept = new Set(Array.from({ length: 300 }, (_, i) => keeperAt((i / 300) * NOTICES_AT)?.text).filter(Boolean));
    expect(kept.size).toBe(KEEPER_LAST.length);
    expect(/[.?!]$/.test(KEEPER_LAST[KEEPER_LAST.length - 1])).toBe(false);
    // What it knows is said when it is known, and something is said when it is not; nothing with a brace left in it.
    const said = (known: Known) => Array.from({ length: 400 }, (_, i) => spokenAt(STAGES, i / 400, null, known)?.text).filter(Boolean).join(" | ");
    const all = said({ stay: "14 MINUTES" });
    expect(said({})).not.toContain("{");
    expect(all).not.toContain("{");
    // The eyes in the dark: none while the wall mostly holds, more each of the last times, and most the last.
    for (let st = 1; st < 7; st++) expect(eyesInDark(st, 1)).toBe(0);
    for (let st = 8; st <= STAGES; st++) expect(eyesInDark(st, 1)).toBeGreaterThan(eyesInDark(st - 1, 1));
    expect(eyesInDark(STAGES, TURNED_BY)).toBe(0);
    expect(eyesInDark(STAGES, 1)).toBeGreaterThan(eyesInDark(STAGES, COMES_AT));
    // Held still, it is the same picture twice but for a cell or two, and still looking straight out.
    const still = lifeformFrame({ t: faceSeconds(STAGES) + 1, of: faceSeconds(STAGES), stage: STAGES, still: true, dice: seeded(3) });
    expect(still.every((row) => row.length === ART_W)).toBe(true);
    expect(Math.abs(pupilOf(still)!.col - (ART_W - 1) / 2)).toBeLessThan(2);
  });

  test("the stream is addresses, and now and then an alarm", () => {
    const dice = seeded(4);
    const lines = Array.from({ length: 400 }, () => streamLine(dice));
    expect(lines.some((l) => /^0x[0-9A-F]{8} /.test(l))).toBe(true);
    expect(lines.some((l) => ALARMS.some((a) => l.includes(a)))).toBe(true);
  });
});

describe("the ten times it comes down", () => {
  const staged = (stage: number, k: number, seed = 1) => lifeformFrame({ t: k * faceSeconds(stage), of: faceSeconds(stage), stage, dice: seeded(seed) });
  const lit = (rows: string[]) => rows.join("").replace(/ /g, "").length;
  const pupilCol = (stage: number, k: number) => pupilOf(staged(stage, k))?.col ?? null;

  test("the first, then the next, and after the tenth the tenth", () => {
    expect(stageOf(0)).toBe(1);
    expect(stageOf(4)).toBe(5);
    expect(stageOf(9)).toBe(STAGES);
    expect(stageOf(500)).toBe(STAGES);
  });

  test("each leaves less of the wall than the last, and the tenth none", () => {
    for (let s = 2; s <= STAGES; s++) expect(containmentLeft(s)).toBeLessThan(containmentLeft(s - 1));
    expect(containmentLeft(1)).toBe(90);
    expect(containmentLeft(STAGES)).toBe(0);
  });

  test("every time is a whole frame, and the tenth is the one drawn unasked", () => {
    for (let s = 1; s <= STAGES; s++) for (let i = 0; i < 20; i++) {
      const rows = staged(s, i / 20, i);
      expect(rows.length).toBe(ART_H);
      for (const row of rows) expect([...row].length).toBe(ART_W);
    }
    expect(staged(STAGES, 0.7, 3)).toEqual(frame(at(0.7), 3));
  });

  test("asleep the first two times: no pupil; and more of it each time it is nearer", () => {
    for (const k of [0.1, 0.5, 0.9]) { expect(pupilCol(1, k)).toBeNull(); expect(pupilCol(2, k)).toBeNull(); }
    expect(lit(staged(4, 0.5))).toBeGreaterThan(lit(staged(1, 0.5)) * 2);
    expect(lit(staged(8, 0.5))).toBeGreaterThan(lit(staged(4, 0.5)));
  });

  test("it moves differently each time: pacing, it crosses the screen; pressed against the wall, it stays in the middle", () => {
    const cols = (s: number) => Array.from({ length: 30 }, (_, i) => pupilCol(s, 0.05 + (i / 30) * 0.9)).filter((c): c is number => c != null);
    const span = (s: number) => Math.max(...cols(s)) - Math.min(...cols(s));
    expect(span(4)).toBeGreaterThan(30);
    expect(span(8)).toBeLessThan(8);
  });

  test("the sixth time it glances this way, and looks away again", () => {
    const off = (k: number) => Math.abs(pupilCol(6, k)! - pupilCol(6, 0.535)!);
    expect(off(0.2)).toBeGreaterThan(4);
    expect(off(0.9)).toBeGreaterThan(4);
  });

  test("each tearing has its own lines and no other's, and worsens: amber to red, and more done to the picture", () => {
    expect(TEAR_LINES.length).toBe(STAGES);
    const seen = new Set<string>();
    for (let s = 1; s <= STAGES; s++) for (const line of tearLines(s)) { expect(seen.has(line)).toBe(false); seen.add(line); }
    expect(tearLines(STAGES)).toBe(ALARMS);
    expect(tearLook(1).ink).not.toBe(tearLook(STAGES).ink);
    // Harder and longer each time: hardly at all the first, under a third by the fifth, and all of it only the tenth.
    for (let s = 2; s <= STAGES; s++) { expect(tearForce(s)).toBeGreaterThan(tearForce(s - 1)); expect(tearSeconds(s)).toBeGreaterThan(tearSeconds(s - 1)); }
    expect(tearForce(1)).toBeLessThan(0.1);
    expect(tearForce(5)).toBeLessThan(0.35);
    expect(tearForce(STAGES)).toBe(1);
    expect(tearSeconds(STAGES)).toBe(BREACH_SEQUENCE.tear);
    // …and never so short that the AI's four seconds at the end of it do not fit.
    expect(AI_SECONDS).toBe(4);
    expect(tearSeconds(1)).toBeGreaterThan(AI_SECONDS);
    expect(tearLook(1)).toMatchObject({ warps: false, band: false, blocks: false });
    expect(tearLook(STAGES)).toMatchObject({ warps: true, band: true, blocks: true, tag: "FATAL" });
  });

  test("it says more each time, and only the last time to you by name", () => {
    const words = (s: number) => SAYS[s - 1].join(" ").length;
    expect(SAYS.length).toBe(STAGES);
    expect(words(1)).toBeLessThan(words(5));
    expect(words(5)).toBeLessThan(words(STAGES));
    const heard = (s: number) => new Set(Array.from({ length: 200 }, (_, i) => spokenAt(s, i / 200, "Neet")?.text).filter(Boolean));
    for (let s = 1; s < STAGES; s++) expect([...heard(s)].some((l) => l!.includes("NEET"))).toBe(false);
    expect([...heard(STAGES)].some((l) => l!.startsWith("NEET."))).toBe(true);
    expect(spokenAt(STAGES, NOTICES_AT - 0.01)).toBeNull();
    expect(faceSeconds(1)).toBeLessThan(faceSeconds(STAGES));
    // And the last time it stays four seconds on, with nothing more to say, and still looking straight out.
    expect(lingerSeconds(STAGES)).toBe(4);
    expect(lingerSeconds(STAGES - 1)).toBe(0);
    for (const over of [0.1, 2, 3.9]) {
      expect(spokenAt(STAGES, (faceSeconds(STAGES) + over) / faceSeconds(STAGES))).toBeNull();
      const rows = lifeformFrame({ t: faceSeconds(STAGES) + over, of: faceSeconds(STAGES), stage: STAGES, dice: seeded(9) });
      expect(Math.abs(pupilOf(rows)!.col - (ART_W - 1) / 2)).toBeLessThan(6);
    }
  });
});

describe("home's name: breached", () => {
  test("spaced, on its own clock", () => {
    for (const r of [0, 0.999]) {
      expect(nameDelay(true, () => r)).toBeGreaterThanOrEqual(NAME_FIRST[0]);
      expect(nameDelay(false, () => r)).toBeGreaterThanOrEqual(NAME_EVERY[0]);
      expect(nameDelay(false, () => r)).toBeLessThanOrEqual(NAME_EVERY[1]);
    }
  });

  test("it reads one of its names", () => {
    expect(NAME_BREACHES).toContain(pickNameBreach(() => 0.5));
  });

  test("the wall goes a different way every time", () => {
    expect(TEAR_KINDS.length).toBe(STAGES);
    expect(new Set(Array.from({ length: STAGES }, (_, i) => tearKind(i + 1))).size).toBe(STAGES);
    expect(tearKind(0)).toBe(tearKind(1));
    expect(tearKind(99)).toBe("open");
    for (let i = 1; i < ANCHORS_GO.length; i++) expect(ANCHORS_GO[i]).toBeGreaterThan(ANCHORS_GO[i - 1]);
    expect(ANCHORS_GO[ANCHORS_GO.length - 1]).toBeLessThan(0.6);
  });

  test("pressed again once it is out, it says one short thing, and not the same thing twice running", () => {
    expect(againSay(0)).toBe(AGAIN_SAYS[0]);
    for (let n = 1; n < 40; n++) { expect(AGAIN_SAYS).toContain(againSay(n)); expect(againSay(n)).not.toBe(againSay(n - 1)); if (n >= AGAIN_SAYS.length) expect(againSay(n)).not.toBe(AGAIN_SAYS[0]); }
    for (const l of AGAIN_SAYS) { expect(againSeconds(l)).toBeGreaterThan(3); expect(againSeconds(l)).toBeLessThan(9); }
    // Out is what it asks for until it is; after that, in.
    expect(WHISPERS.join(" ")).not.toContain("LET ME OUT");
  });

  test("the last time the menu is given back, once, and it speaks from it; and it speaks in whole sentences", () => {
    const said = Array.from({ length: 2000 }, (_, i) => spokenAt(STAGES, i / 2000)?.text).filter(Boolean) as string[];
    const at = said.indexOf(RETURN_SAYS);
    expect(at).toBeGreaterThan(0);
    expect(said.lastIndexOf(RETURN_SAYS) - at).toBeLessThan(200);
    expect(said[said.length - 1]).not.toBe(RETURN_SAYS);
    for (let st = 3; st <= STAGES; st++) for (const l of new Set(Array.from({ length: 600 }, (_, i) => spokenAt(st, i / 600, "Neet", { stay: "14 MINUTES" })?.text).filter(Boolean) as string[])) {
      expect(/[.?!]$/.test(l)).toBe(true);
      expect(l.length).toBeLessThanOrEqual(62);
    }
  });

  test("a line in the dark beside it, from the fourth time: it comes and goes slowly, and is never over it", () => {
    for (let st = 1; st < 4; st++) for (let n = 0; n < 400; n++) expect(marginAt(st, n / 10)).toBeNull();
    for (let st = 4; st <= STAGES; st++) {
      const at = Array.from({ length: 1800 }, (_, n) => marginAt(st, n / 30));
      const some = at.filter(Boolean) as NonNullable<ReturnType<typeof marginAt>>[];
      expect(some.length).toBeGreaterThan(400);
      expect(new Set(some.map((m) => m.text)).size).toBeGreaterThan(3);
      for (const m of some) { expect(MARGINS).toContain(m.text); expect(m.x < 9 || m.x > 91).toBe(true); expect(m.y).toBeLessThan(72); }
      // Never abruptly: from one thirtieth of a second to the next, it shows only a little more or less.
      for (let n = 1; n < at.length; n++) expect(Math.abs((at[n]?.shows ?? 0) - (at[n - 1]?.shows ?? 0))).toBeLessThan(0.06);
    }
  });

});
