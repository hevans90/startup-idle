/**
 * WHICH OF THE AI TAB'S VIEWS IS OPEN: the Data Centre (the hardware), the
 * Model (what the agents are put to, and what it is becoming), or It (what is
 * behind the seals, and how well it is held). Not saved. @see AiTab
 */
import { create } from "zustand";

export type AiView = "datacentre" | "model" | "it";

export const useAiTabStore = create<{ view: AiView; setView: (view: AiView) => void }>()((set) => ({
  view: "datacentre",
  setView: (view) => set({ view }),
}));
