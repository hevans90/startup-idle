import { Viewport } from "pixi-viewport";
import { create } from "zustand";

/** The node under the cursor + its on-screen anchor (CSS px relative to the
 * canvas), published each frame by the renderer so the DOM tooltip can track it
 * through pan/zoom. Transient UI state — not persisted. */
export type HoveredSkillNode = {
  id: string;
  x: number;
  y: number;
  /** The node's on-screen radius (world radius × zoom), so the DOM tooltip can
   * sit clear of the disc no matter how far you're zoomed in. */
  r: number;
};

type SkillTreeUiState = {
  viewport: Viewport | null;
  setViewport: (viewport: Viewport | null) => void;
  hovered: HoveredSkillNode | null;
  setHovered: (hovered: HoveredSkillNode | null) => void;
  /** THE NODE CHOSEN by a press, its card held open with the button that buys it (or, respeccing, refunds it):
   * a press on the tree spends nothing. While one is chosen it is the one published above. @see SkillTreeTooltip */
  selected: string | null;
  setSelected: (id: string | null) => void;
  /** Cheapest route (unallocated node ids, allocate order) to reach the hovered
   * node from the current allocation. Published by the renderer for the tooltip. */
  previewPath: string[];
  setPreviewPath: (path: string[]) => void;
  /** When on, an allocated node chosen is offered back instead. */
  respecMode: boolean;
  setRespecMode: (on: boolean) => void;
  /** Live search term — matching nodes "pop" and the rest dim. */
  search: string;
  setSearch: (search: string) => void;
  /** Node ids to spotlight from an external hover (e.g. the bonuses panel). */
  highlightIds: string[];
  setHighlightIds: (ids: string[]) => void;
};

export const useSkillTreeUiStore = create<SkillTreeUiState>()((set) => ({
  viewport: null,
  setViewport: (viewport) => set({ viewport }),
  hovered: null,
  setHovered: (hovered) => set({ hovered }),
  selected: null,
  setSelected: (selected) => set({ selected }),
  previewPath: [],
  setPreviewPath: (previewPath) => set({ previewPath }),
  respecMode: false,
  setRespecMode: (respecMode) => set({ respecMode, selected: null }),
  search: "",
  setSearch: (search) => set({ search }),
  highlightIds: [],
  setHighlightIds: (highlightIds) => set({ highlightIds }),
}));
