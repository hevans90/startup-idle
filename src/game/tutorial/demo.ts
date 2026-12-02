/**
 * A TIP'S DEMO: what it shows, not just says — a ghost hand on the real page,
 * its buttons and keys lit as it presses them, the camera really panned and
 * zoomed, a view really switched on, a tab really opened; all put back after.
 * Plain data, played on a loop while the tip is up. @see playDemo
 */

/** A thing on the map a demo can fly to, or point at. @see focusCell */
export type Focus =
  | "centre" | "datacentre" | "port" | "takeover" | "event" | "house" | "office" | "service"
  | "campus" | "lot" | "workplace" | "rack" | "garage";

/** Where on the page: an element by its handle (`tool-<id>` for a dock tool) or a selector, at a share of its box; a share of the map; or a tile near a thing on the map. */
export type Anchor =
  | { hint: string; at?: readonly [number, number] }
  | { sel: string; at?: readonly [number, number] }
  | { map: readonly [number, number] }
  | { cell: Focus; off?: readonly [number, number] };

export type Button = "left" | "middle" | "right";
/** The map's views, switched on for the demo. */
export type View = "mood" | "earnings" | "labels" | "pipes";

export type Step =
  /** The hand glides there. */
  | { do: "move"; to: Anchor; ms?: number }
  /** A press where it is. */
  | { do: "click"; button?: Button }
  /** Pressed, carried there, let go: panning the map with it if `pan`, a ghost line behind it in `trail`'s colour. */
  | { do: "drag"; to: Anchor; button?: Button; ms?: number; pan?: boolean; trail?: string }
  /** The wheel turned where it is: the map zoomed about it. */
  | { do: "wheel"; dir: "in" | "out"; ms?: number }
  /** Keys held: arrows pan the map; others only light. */
  | { do: "keys"; keys: readonly string[]; ms?: number }
  | { do: "wait"; ms: number }
  /** A view of the map switched on. */
  | { do: "view"; view: View }
  /** A sidebar tab opened. */
  | { do: "tab"; tab: "employees" | "innovation" | "valuation" | "acquisition" | "achievements" | "ai" }
  /** The landmarks log opened. */
  | { do: "landmarks" }
  /** The camera flown to a thing on the map. */
  | { do: "fly"; to: Focus; zoom?: number };

/** A hand to it and a press. */
export const clickOn = (hint: string, at?: readonly [number, number], button?: Button): Step[] =>
  [{ do: "move", to: { hint, at } }, { do: "click", button }];
/** A hand to it, resting. */
export const pointAt = (hint: string, at?: readonly [number, number]): Step[] =>
  [{ do: "move", to: { hint, at } }, { do: "wait", ms: 900 }];
/** A tab opened, the hand on it, then on what it holds. */
export const openTab = (tab: Extract<Step, { do: "tab" }>["tab"], then?: string): Step[] =>
  [...clickOn(`tab-${tab}`), { do: "tab", tab }, { do: "wait", ms: 500 }, ...(then ? pointAt(then) : [])];
/** A tool picked from the dock, then dragged along the map from a thing, in its colour. */
export const dragTool = (tool: string, colour: string, from: Focus = "centre", along: readonly [number, number] = [5, 0]): Step[] => [
  ...clickOn(`tool-${tool}`),
  { do: "fly", to: from },
  { do: "move", to: { cell: from, off: [-1, 0] } },
  { do: "drag", to: { cell: from, off: [along[0] - 1, along[1]] }, trail: colour, ms: 1400 },
  { do: "wait", ms: 700 },
];
