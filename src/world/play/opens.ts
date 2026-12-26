/**
 * World v2 — WHAT ON THE MAP CAN BE CLICKED: a finished building that opens
 * something — the HQ the innovation tab, the studio the employees, the Data
 * Centre its control room. Hovered in the game, it lights up and takes the
 * click from whatever tool is in hand (but the demolish tool, which is for
 * buildings). @see company-map's lookedAt handler, the scene's picking
 */
import { isDrinker } from "../../game/cooling";
import { projectForStructure } from "../../game/projects";
import type { ToolId } from "../edit/tools";

/** Whether a structure, as it stands, opens something when clicked. */
export function opensSomething(def: string, build: unknown): boolean {
  if (build) return false;
  const p = projectForStructure(def);
  return !!p && (p.id === "datacentre" || !!p.opens);
}

/**
 * A PICK UNDER WAY, if any: while a leader is being placed, the buildings
 * they could lead are what light up and take the click instead. @see LeaderPlacement
 */
let pickable: ((def: string, build: unknown) => boolean) | null = null;
export const setPickable = (f: typeof pickable) => { pickable = f; };
/** What is being picked among, if anything is: all of them are lit. @see createBuildingTargets */
export const pickingNow = () => pickable;

/** Whether a structure takes the click now: one being picked among, or one that opens something. */
export const takesClick = (def: string, build: unknown): boolean => (pickable ? pickable(def, build) : opensSomething(def, build));

/**
 * Whether, with this tool in hand, a building that opens something takes the
 * click — or, given one, that building. Not with Demolish; and with the Pipe
 * tool not one that drinks: a press on it starts a main, snapped to an inlet.
 */
export const clickTakesOver = (tool: ToolId, def?: string) => tool !== "demolish" && !(tool === "pipe" && def !== undefined && isDrinker(def));

type Plot = { def: string; build?: unknown; x: number; y: number; w: number; h: number };
/**
 * WHETHER A BUILDING DRAWN UNDER THE POINTER TAKES THE CLICK from the tool in hand, `cell` being the ground there.
 * Looking, or picking one for a leader, all of it does, roof and wall. With anything else in hand only its own plot:
 * its walls stand over the ground behind it, which is there to be built on — a tower hides six rows of it. @see cutaway
 */
export const takesOver = (tool: ToolId, s: Plot, cell: { x: number; y: number } | null): boolean =>
  takesClick(s.def, s.build) && clickTakesOver(tool, s.def)
  && (tool === "inspect" || !!pickable || (!!cell && cell.x >= s.x && cell.y >= s.y && cell.x < s.x + s.w && cell.y < s.y + s.h));
