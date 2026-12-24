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
  { id: "pipe", tone: "#3fa9e0", label: "Pipe", hint: "Drag from water to the Data Centre or an AI building to lay a water main; or click, click to pin corners, and click the end. Right-click takes a corner back" },
  { id: "sewer", tone: "#b08a5a", label: "Sewer", hint: "Drag from water or a processor to lay a sewer underground; from a workplace's slop port to a manhole, a connection. Or click and pin corners. Click one laid to open it" },
  { id: "placeStructure", tone: "#e8a83e", label: "Build", hint: "Build beside a road, a park anywhere; drag along a street for a row of lots; click a seaport to upgrade it. Right-drag pans; right-click puts it down" },
  { id: "dredge", tone: "#4cc3c0", label: "Dredge", hint: "Drag along a river to deepen it, for bigger ships" },
  { id: "plant", tone: "#62b85f", label: "Plant", hint: "Drag to plant a wood, a row of trees, a hedge or flowers" },
  { id: "demolish", tone: "#e0705a", label: "Demolish", hint: "Click a building, or drag along a road, a pipe or trees. Click again to call it off. Right-drag pans; right-click puts it down" },
];

/** What the Plant tool's row calls each planting. */
export const PLANT_NAMES: Record<Planting, string> = { woods: "Woods", row: "Trees", hedge: "Hedge", bed: "Flowers" };
