/**
 * THE ENTITY'S GLITCH: what is behind the seals, showing through. Not the AI's
 * tear — that is a signal slipping: bands jolted sideways, red split from
 * cyan, fast. This is a record being overwritten, slow and heavy:
 *
 *   the element shifted in blocks, not bands → its colour drained to red
 *     → bars of redaction struck across it
 *   and its text, a few characters at a time, typed over — blocks, noughts
 *   and ones, and now and then an eye — then put back as it was.
 *
 * It holds each frame longer than the AI's does, so it stutters rather than
 * shimmers. Only ever on the element it is given, and its bars are dark: no
 * part of it lights the screen. Still between bursts, with no filter on it at
 * all; calm, it never glitches.
 *
 * Used as the AI's is: `useEntityGlitch(ref)` for an element you already have,
 * its kick for a burst on cue; `entityGlitch(broken)` for how hard, by the
 * seals broken; `<EntityGlitch>` to wrap one. @see useGlitch
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { useConsoleMotion } from "../motion";
import type { GlitchOptions, Kick } from "./glitch";

export type EntityGlitchOptions = GlitchOptions & {
  /** Its text typed over as well as torn. Off for anything whose words must stay readable throughout. */
  text?: boolean;
};

const SVG = "http://www.w3.org/2000/svg";
let made = 0;

const el = (name: string, attrs: Record<string, string>, parent: Element) => {
  const node = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent.appendChild(node);
  return node;
};

/** THE FILTER, in its own hidden SVG: what each frame of a burst sets. */
function makeFilter() {
  const id = `ui-entity-glitch-${++made}`;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none");
  const filter = el("filter", { id, x: "-2%", y: "0%", width: "104%", height: "100%", "color-interpolation-filters": "sRGB" }, el("defs", {}, svg));
  // BLOCKS: noise coarse both ways, quantised — each block one shift, across and down.
  const noise = el("feTurbulence", { type: "fractalNoise", baseFrequency: "0.03 0.2", numOctaves: "1", seed: "1", result: "noise" }, filter);
  const blocks = el("feComponentTransfer", { in: "noise", result: "blocks" }, filter);
  const funcR = el("feFuncR", { type: "discrete", tableValues: "0.5" }, blocks);
  const funcG = el("feFuncG", { type: "discrete", tableValues: "0.5" }, blocks);
  const shift = el("feDisplacementMap", { in: "SourceGraphic", in2: "blocks", scale: "0", xChannelSelector: "R", yChannelSelector: "G", result: "moved" }, filter);
  // DRAINED: its colours, toward red alone.
  const drain = el("feColorMatrix", { in: "moved", type: "matrix", values: "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0", result: "drained" }, filter);
  // BARS: noise flat along x, its red taken as alpha and cut to all or nothing — a few rows struck out.
  const rows = el("feTurbulence", { type: "fractalNoise", baseFrequency: "0 0.1", numOctaves: "1", seed: "2", result: "rows" }, filter);
  el("feColorMatrix", { in: "rows", type: "matrix", values: "0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0", result: "rowsA" }, filter);
  const cut = el("feComponentTransfer", { in: "rowsA", result: "cut" }, filter);
  const funcA = el("feFuncA", { type: "discrete", tableValues: "0" }, cut);
  el("feFlood", { "flood-color": "#0d0004", "flood-opacity": "1", result: "ink" }, filter);
  el("feComposite", { in: "ink", in2: "cut", operator: "in", result: "bars" }, filter);
  const merge = el("feMerge", {}, filter);
  el("feMergeNode", { in: "drained" }, merge);
  el("feMergeNode", { in: "bars" }, merge);
  document.body.appendChild(svg);
  return { id, svg, noise, funcR, funcG, shift, drain, rows, funcA };
}

const vary = (s: number) => s * (0.5 + Math.random());
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** What it types over a character with. */
const OVER = "█▓▒░01#/\\|";
/** What it leaves, now and then, in a line long enough to hold it. */
const EYE = "<(o)>";

/** A line, typed over: each character that is not a space, by chance `p`; and by chance `eye`, an eye somewhere in it. */
function typedOver(text: string, p: number, eye: number): string {
  let out = "";
  for (const ch of text) out += ch.trim() && Math.random() < p ? OVER[Math.floor(Math.random() * OVER.length)] : ch;
  if (text.length >= EYE.length + 2 && Math.random() < eye) {
    const at = Math.floor(Math.random() * (text.length - EYE.length));
    out = out.slice(0, at) + EYE + out.slice(at + EYE.length);
  }
  return out;
}

/** The text under an element, as it stands: each node with what it said. */
function textOf(root: Element) {
  const found: { node: Text; said: string; shown: string }[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const said = n.nodeValue ?? "";
    if (said.trim()) found.push({ node: n as Text, said, shown: said });
  }
  return found;
}

/**
 * GLITCH THIS ELEMENT AS THE ENTITY DOES, now and then, until it goes or
 * `active` is off; and whenever the kick it hands back is called. Calm, the
 * kick does nothing.
 */
export function useEntityGlitch(ref: RefObject<Element | null>, { strength = 1, every = 5, burst = 0.6, arrive = false, active = true, text = true }: EntityGlitchOptions = {}): Kick {
  const calm = useConsoleMotion().calm;
  const kick = useRef<Kick>(() => {});
  // THE ELEMENT, as it is after each commit: one shown later, or swapped, is picked up.
  const [node, setNode] = useState<Element | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- every commit, by design; set only when it changed
  useLayoutEffect(() => { if (ref.current !== node) setNode(ref.current); });
  useEffect(() => {
    const target = node as (HTMLElement | SVGElement) | null;
    if (!target || !active || calm) return;
    const f = makeFilter();
    const was = target.style.filter;
    let timer = 0;
    let lines: ReturnType<typeof textOf> = [];

    // ITS TEXT, put back: only what still reads as it was left. (Anything drawn afresh meanwhile is the newer, and is kept.)
    const restore = () => {
      for (const l of lines) if (l.node.nodeValue === l.shown) l.node.nodeValue = l.said;
      lines = [];
    };
    // A FRAME of a burst: new blocks, a new shift, more or less drained, other rows struck out, other characters typed over.
    const frame = (k: number) => {
      f.noise.setAttribute("seed", String(Math.floor(Math.random() * 1000)));
      f.noise.setAttribute("baseFrequency", `${(0.01 + Math.random() * 0.04).toFixed(3)} ${(0.08 + Math.random() * 0.3).toFixed(3)}`);
      // Most blocks stay put (0.5); a few go across, fewer go down.
      const table = (stay: number) => Array.from({ length: 8 }, () => (Math.random() < stay ? 0.5 : Math.random()).toFixed(2)).join(" ");
      f.funcR.setAttribute("tableValues", table(0.65));
      f.funcG.setAttribute("tableValues", table(0.85));
      f.shift.setAttribute("scale", String(Math.round(k * (6 + Math.random() * 22))));
      const d = Math.min(1, k * (0.4 + Math.random() * 0.6));
      f.drain.setAttribute("values", [
        `${lerp(1, 0.75, d)} ${lerp(0, 0.6, d)} ${lerp(0, 0.25, d)} 0 0`,
        `${lerp(0, 0.04, d)} ${lerp(1, 0.05, d)} 0 0 0`,
        `${lerp(0, 0.08, d)} ${lerp(0, 0.06, d)} ${lerp(1, 0.1, d)} 0 0`,
        "0 0 0 1 0",
      ].join("  "));
      f.rows.setAttribute("seed", String(Math.floor(Math.random() * 1000)));
      f.rows.setAttribute("baseFrequency", `0 ${(0.04 + Math.random() * 0.14).toFixed(3)}`);
      const struck = Math.min(0.45, 0.1 + 0.2 * k);
      f.funcA.setAttribute("tableValues", Array.from({ length: 10 }, () => (Math.random() < struck ? 1 : 0)).join(" "));
      for (const l of lines) {
        if (l.node.nodeValue !== l.shown) continue;
        l.shown = typedOver(l.said, Math.min(0.5, 0.14 * k), 0.06 * k);
        l.node.nodeValue = l.shown;
      }
    };
    const rest = () => {
      target.style.filter = was;
      restore();
      if (every != null) timer = window.setTimeout(() => start(strength, burst), vary(every) * 1000);
    };
    const start = (k: number, long: number) => {
      window.clearTimeout(timer);
      restore();
      if (text) lines = textOf(target);
      const ends = performance.now() + vary(long) * 1000;
      target.style.filter = `url(#${f.id})`;
      const step = () => {
        if (performance.now() >= ends) return rest();
        frame(k);
        // Held: a stutter, not a shimmer.
        timer = window.setTimeout(step, 90 + Math.random() * 150);
      };
      step();
    };
    kick.current = (o) => start(o?.strength ?? strength, o?.burst ?? burst);
    if (arrive) start(strength, burst);
    else if (every != null) timer = window.setTimeout(() => start(strength, burst), Math.random() * every * 1000);
    return () => {
      kick.current = () => {};
      window.clearTimeout(timer);
      target.style.filter = was;
      restore();
      f.svg.remove();
    };
  }, [node, strength, every, burst, arrive, active, calm, text]);
  return useCallback<Kick>((o) => kick.current(o), []);
}

/**
 * HOW HARD IT SHOWS THROUGH, by the seals broken of `of`: faintly and seldom
 * behind all of them, harder and oftener with each one gone. @see takeoverGlitch
 */
export function entityGlitch(broken: number, of = 10): EntityGlitchOptions {
  const k = Math.max(0, Math.min(1, broken / of));
  return { strength: 0.35 + 0.75 * k, every: 9 - 6.5 * k, burst: 0.45 + 0.5 * k };
}

/** ANYTHING, GLITCHING AS THE ENTITY DOES: a box round it. */
export function EntityGlitch({ children, className, style, as: As = "div", ...options }: EntityGlitchOptions & { children?: ReactNode; className?: string; style?: CSSProperties; as?: "div" | "span" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEntityGlitch(ref, options);
  return <As ref={ref} className={className} style={style}>{children}</As>;
}
