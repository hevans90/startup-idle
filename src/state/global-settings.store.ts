import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SidebarTab =
  | "employees"
  | "innovation"
  | "valuation"
  | "acquisition"
  | "achievements"
  | "ai";

type GlobalSettingsStore = {
  sidebarTab: SidebarTab;
  setSidebarTab: (tab: SidebarTab) => void;
  /** Whether the company's map has a day and a night. @see world/daylight */
  dayNight: boolean;
  setDayNight: (on: boolean) => void;
  /**
   * The sound's level, 0–1, and whether it is muted; and each bus's share of
   * it — the game's effects, the interface's, the town's ambience — and
   * whether the interface ticks under the pointer. @see audio/sound
   */
  volume: number;
  muted: boolean;
  effects: number;
  interface: number;
  ambience: number;
  ticks: boolean;
  /** The music's share of the level, 0–1, and whether it plays at all. @see audio/music */
  music: number;
  musicOn: boolean;
  setSound: (s: Partial<Pick<GlobalSettingsStore, "volume" | "muted" | "effects" | "interface" | "ambience" | "ticks" | "music" | "musicOn">>) => void;
  /** How much the console moves: in full, or calm — frames simply there, text whole, nothing behind. @see ui/motion */
  motion: "full" | "calm";
  setMotion: (motion: "full" | "calm") => void;
  /** How large the interface is drawn, 1 as it was made; held to what the window has room for. @see ui/scale */
  uiScale: number;
  setUiScale: (scale: number) => void;
  /** Whether the frame rate shows in the bottom right; `?fps` shows it too. @see FpsCounter */
  showFps: boolean;
  setShowFps: (on: boolean) => void;
};

export const useGlobalSettingsStore = create<GlobalSettingsStore>()(
  persist(
    (set) => ({
      sidebarTab: "employees",
      setSidebarTab: (tab: SidebarTab) => {
        set({ sidebarTab: tab });
      },
      // ON: the map has its nights unless they are turned off in Settings.
      dayNight: true,
      setDayNight: (dayNight) => set({ dayNight }),
      volume: 0.6,
      muted: false,
      // The interface at half the effects, and no ticks till asked for.
      effects: 1,
      interface: 0.5,
      ambience: 1,
      ticks: false,
      // The music under everything else, and on till it is paused.
      music: 0.5,
      musicOn: true,
      setSound: (s) => set(s),
      motion: "full",
      setMotion: (motion) => set({ motion }),
      uiScale: 1,
      setUiScale: (uiScale) => set({ uiScale }),
      showFps: false,
      setShowFps: (showFps) => set({ showFps }),
    }),
    {
      name: "global-settings", // name of item in localStorage
      // 1: day and night turned off for everyone once, the setting's new default. @see dayNight
      version: 2,
      // 2: and on for everyone once, the default again: the night has its own light now. @see render/gi
      migrate: (persisted, version) => (version < 2 ? { ...(persisted as object), dayNight: true } : persisted) as GlobalSettingsStore,
      // The Model tab is the AI tab now: a save left on it opens there.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Omit<Partial<GlobalSettingsStore>, "sidebarTab"> & { sidebarTab?: string };
        return { ...current, ...p, sidebarTab: (p.sidebarTab === "agi" ? "ai" : p.sidebarTab ?? current.sidebarTab) as SidebarTab };
      },
    }
  )
);
