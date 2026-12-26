/**
 * THE GAME'S SOUND, ON EVERY SCREEN: started on the first gesture, buttons click, and the level and each part's
 * share kept to the player's settings — from the home screen on, where they are set too. @see audio/sound
 */
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { isCalm } from "../ui/motion";
import { listen, setLevel, setMix } from "./sound";

let installed = false;

/** Safe to call again. */
export function installSound(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  listen();
  const apply = () => {
    const g = useGlobalSettingsStore.getState();
    setLevel(g.volume, g.muted);
    // (Ticks only when asked for, and never while the console is calm — by its setting or the system's. @see isCalm)
    setMix({ effects: g.effects, interface: g.interface, ambience: g.ambience, ticks: g.ticks && !isCalm() });
  };
  apply();
  useGlobalSettingsStore.subscribe(apply);
  window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener?.("change", apply);
}
