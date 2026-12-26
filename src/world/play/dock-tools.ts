/**
 * THE DOCK'S TOOLS, in order: what each is called and what its hover says. A tool's key is its place here, 1 to 8, from
 * the first — not its place among those open yet, which would move the others' as each opens.
 * Shared by the dock and the wiki, so both say the same. @see BuildBar
 */
import type { ToolId } from "../edit/tools";
import type { Planting } from "../vegetation/tend";

export const DOCK_TOOLS: readonly { id: ToolId; label: string; hint: string; tone: string }[] = [
  { id: "inspect", tone: "#8b9bb0", label: "Look", hint: "Pan and look round the town; click a building to open it" },
  { id: "paintRoad", tone: "#b9a4f2", label: "Road", hint: "Drag to lay road. Right-drag pans; right-click puts it down" },
  { id: "pipe", tone: "#3fa9e0", label: "Pipe", hint: "Water mains, from water to the Data Centre or an AI building. Drag from one end to the other, or click each corner. Click a main to open it" },
  { id: "sewer", tone: "#b08a5a", label: "Sewer", hint: "Sewers underground, from water or a processor; connections above ground, from a workplace to a manhole. Drag, or click each corner. Click a sewer to open it, or a manhole twice" },
  { id: "placeStructure", tone: "#e8a83e", label: "Build", hint: "Build beside a road, a park anywhere; drag along a street for a row of lots; click a seaport to upgrade it. Right-drag pans; right-click puts it down" },
  { id: "dredge", tone: "#4cc3c0", label: "Dredge", hint: "Drag along a river to deepen it, for bigger ships" },
  { id: "plant", tone: "#62b85f", label: "Plant", hint: "Drag to plant a wood, a row of trees, a hedge or flowers" },
  { id: "demolish", tone: "#e0705a", label: "Demolish", hint: "Click a building, or drag along a road, a pipe or trees. Click again to call it off. Right-drag pans; right-click puts it down" },
];

/** What the Plant tool's row calls each planting. */
export const PLANT_NAMES: Record<Planting, string> = { woods: "Woods", row: "Trees", hedge: "Hedge", bed: "Flowers" };
