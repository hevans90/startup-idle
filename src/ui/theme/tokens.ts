/**
 * THE CONSOLE'S TOKENS: every colour the UI uses, by its ROLE — never a raw
 * hue in a component — in both themes, built as scales with `@arwes/theme`.
 * Applied as CSS variables (`--ui-*`) on `:root` and `.dark` by `installTheme`,
 * read by Tailwind (`bg-surface-1`, `text-money`, …) and by arwes's frames.
 *
 * A role has three faces: its colour itself (`--ui-money`: safe for text and
 * lines on the theme's surfaces), `-soft` (a tint to fill behind it) and
 * `-line` (a frame or a border in it). The surfaces, lines and text are the
 * console's greys, the game's own `primary` palette.
 */
import { createThemeColor, createThemeMultiplier, createThemeUnit } from "@arwes/theme";

import { cssOf, NEUTRAL as AI_NEUTRAL, splitOf, type Hue } from "../../game/ai-colour";

export type Theme = "light" | "dark";

/** A hue's scale by its lightness, 0 to 100, at a saturation: arwes's HSL creator (it rounds the step, so the step is the lightness). */
const scale = (hue: number, sat: number) => createThemeColor((l) => [hue, sat, l]);

/** The greys: the game's `primary` palette, darkest to lightest, as index.css has it. */
const GREY = createThemeColor([
  "#111417", "#1b1f23", "#272e35", "#313840", "#3d454f", "#4c5661", "#717883", "#a6abb3", "#c7cbd1", "#e1e3e6", "#f4f5f6",
]);

/** The hues the roles are drawn from. */
const HUES = {
  // The founder's teal — the company's own — and the AI's violet: the two the takeover moves between.
  accent: scale(160, 62),
  // (Its violet is where it stands at the middle; it moves with its stance. @see aiTokens)
  ai: scale(AI_NEUTRAL.h, AI_NEUTRAL.s),
  money: scale(152, 58),
  innovation: scale(190, 75),
  valuation: scale(40, 85),
  juice: scale(330, 70),
  weights: scale(270, 60),
  good: scale(150, 55),
  warn: scale(38, 90),
  bad: scale(0, 70),
  info: scale(205, 70),
} as const;
export type Role = keyof typeof HUES;
export const ROLES = Object.keys(HUES) as Role[];

/** The lightness each face takes in each theme: dark text on light, light on dark. */
const STEP: Record<Theme, { main: number; soft: number; line: number }> = {
  // (Deep in the light: a role reads as ink, its tint is seen, its line is drawn.)
  light: { main: 20, soft: 80, line: 36 },
  dark: { main: 76, soft: 17, line: 59 },
};

/** The greys' roles: surfaces 0 (the page) to 3 (an overlay), lines, and text (`fg`, so the class reads `text-fg`). */
const NEUTRAL: Record<Theme, Record<string, string>> = {
  // THE LIGHT, not a glare: grey paper, each surface a clear step from the next, ink near black, lines that are drawn.
  light: {
    "surface-0": "#bcc2ca", "surface-1": "#d3d8de", "surface-2": "#b4bbc4", "surface-3": "#e6e9ed",
    "line-quiet": "#737b86", "line": "#4d5560", "line-strong": "#22272e",
    "fg": "#05070a", "fg-muted": "#20252b", "fg-faint": "#343a42",
  },
  dark: {
    "surface-0": GREY(0), "surface-1": GREY(1), "surface-2": GREY(2), "surface-3": GREY(3),
    "line-quiet": GREY(3), "line": GREY(4), "line-strong": GREY(6),
    // (The faintest is what says what a figure is, in small capitals: quieter than the muted, and still read. @see CONTRAST_DARK)
    "fg": GREY(9), "fg-muted": GREY(7), "fg-faint": "#949ba5",
  },
};

/** Every token's value in a theme, by name without the `--ui-` prefix. */
export function tokens(theme: Theme): Record<string, string> {
  const out: Record<string, string> = { ...NEUTRAL[theme] };
  const s = STEP[theme];
  for (const role of ROLES) {
    const c = HUES[role];
    out[role] = c(s.main);
    out[`${role}-soft`] = c(s.soft);
    out[`${role}-line`] = c(s.line);
  }
  return out;
}

/**
 * THE AI'S FACES AT ITS STANCE: `ai`, `-soft` and `-line` in its colour where
 * it stands (red, free and machine; cyan, held among people; …), and two the
 * same in both themes for what burns on the dark of its film — `ai-glow`, its
 * colour bright, and `ai-split`, the opposite its picture tears against.
 * Written over the role's own by installAiColour. @see game/ai-colour
 */
export function aiTokens(theme: Theme, hue: Hue): Record<string, string> {
  const s = STEP[theme];
  return {
    ai: cssOf(hue, s.main), "ai-soft": cssOf(hue, s.soft), "ai-line": cssOf(hue, s.line),
    "ai-glow": cssOf(hue, 60), "ai-split": cssOf(splitOf(hue), 62),
  };
}

/**
 * THE TAKEOVER MIX: how far the console has gone from the founder's teal to
 * the AI's violet, by the meter's stage — and how much it decorates itself.
 */
export const CONSOLE_AI: Record<string, number> = { tool: 0, assistant: 0.1, colleague: 0.25, manager: 0.45, overseer: 0.8, ascension: 1 };

/** Spacing: a 4 px grid. Type: a step of 1.2. */
export const space = createThemeUnit((i) => `${i * 0.25}rem`);
export const typeStep = createThemeMultiplier((i) => 1.2 ** i);

/** The pairs that must read, and how well: text at WCAG AA (4.5), lines and focus at 3. @see tokens.test */
export const CONTRAST: { fg: string; bg: string; min: number }[] = [
  ...["surface-0", "surface-1", "surface-2", "surface-3"].flatMap((bg) => [
    { fg: "fg", bg, min: 4.5 },
    { fg: "fg-muted", bg, min: 4.5 },
    ...ROLES.map((r) => ({ fg: r, bg, min: 3 })),
  ]),
  ...["surface-0", "surface-1"].map((bg) => ({ fg: "line-strong", bg, min: 3 })),
  ...ROLES.map((r) => ({ fg: r, bg: `${r}-soft`, min: 4.5 })),
];

/** And in the light, more: ink at AAA, quiet text still AA, a role read as text, a line seen on every surface. */
export const CONTRAST_LIGHT: { fg: string; bg: string; min: number }[] = ["surface-0", "surface-1", "surface-2", "surface-3"].flatMap((bg) => [
  { fg: "fg", bg, min: 10 },
  { fg: "fg-muted", bg, min: 7 },
  { fg: "fg-faint", bg, min: 4.5 },
  { fg: "line", bg, min: 3.5 },
  ...ROLES.map((r) => ({ fg: r, bg, min: 4.5 })),
]);

/** And in the dark: the faintest text at AA on every surface but the raised one, where it is just under. */
export const CONTRAST_DARK: { fg: string; bg: string; min: number }[] = [
  ...["surface-0", "surface-1", "surface-2"].map((bg) => ({ fg: "fg-faint", bg, min: 4.5 })),
  { fg: "fg-faint", bg: "surface-3", min: 4.2 },
];

/**
 * A TOKEN AS A NUMBER, 0xrrggbb, for what draws on a canvas (Pixi tints and
 * fills) rather than reading a CSS variable: the same colour, by its name.
 */
export function tokenNumber(theme: Theme, name: string): number {
  const v = tokens(theme)[name];
  if (!v) throw new Error(`No token ${name}`);
  if (v.startsWith("#")) return parseInt(v.slice(1), 16);
  const m = /hsl\(([\d.]+),\s*([\d.]+)%,\s*([\d.]+)%/.exec(v);
  if (!m) throw new Error(`Unread token ${name}: ${v}`);
  const [h, s, l] = [Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100];
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return (f(0) << 16) | (f(8) << 8) | f(4);
}
