/**
 * MUSIC: the Idleverse soundtrack, played from files in `public/music` — the
 * one part of the game's sound that is not made in Web Audio. One audio
 * element, one track after another, round again after the last.
 *
 * It starts on the first gesture, as a browser will not play before one, and
 * only if the player has it on; nothing is fetched until then. Its level is
 * the game's own times its share, and the game's mute mutes it. Whether it
 * plays and how loud are the player's, in settings; which track and how far
 * in are for this sitting only. @see MusicPlayer, SoundControls
 */
import { create } from "zustand";

import { useGlobalSettingsStore } from "../state/global-settings.store";

export type Track = { file: string; title: string };
/** The soundtrack, in the order it plays. */
export const TRACKS: readonly Track[] = [
  { file: "opening.mp3", title: "Opening" },
  { file: "adventure.mp3", title: "Adventure" },
  { file: "building.mp3", title: "Building" },
  { file: "explorer.mp3", title: "Explorer" },
  { file: "extra.mp3", title: "Extra" },
  { file: "ambient.mp3", title: "Ambient" },
  { file: "chillstep.mp3", title: "Chillstep" },
];

type MusicState = { index: number; playing: boolean; time: number; duration: number };
/** Which track, whether it sounds now, and how far in, in whole seconds. */
export const useMusicStore = create<MusicState>(() => ({ index: 0, playing: false, time: 0, duration: 0 }));

const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** What the element's volume is: the game's level, as its master has it, times the music's share. */
export const musicGain = (volume: number, muted: boolean, music: number) => (muted ? 0 : clamp(volume) * clamp(volume) * clamp(music));
/** The track `by` along from `index`, round the ends. */
export const trackAfter = (index: number, by: number) => (((index + by) % TRACKS.length) + TRACKS.length) % TRACKS.length;
/** Seconds as m:ss. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const url = (t: Track) => `${import.meta.env.BASE_URL}music/${t.file}`;

let el: HTMLAudioElement | null = null;
let unlocked = false;
let installed = false;

function element(): HTMLAudioElement {
  if (el) return el;
  const a = new Audio();
  a.preload = "metadata";
  a.src = url(TRACKS[useMusicStore.getState().index]);
  a.addEventListener("durationchange", () => useMusicStore.setState({ duration: Number.isFinite(a.duration) ? a.duration : 0 }));
  a.addEventListener("timeupdate", () => {
    const time = Math.floor(a.currentTime);
    if (time !== useMusicStore.getState().time) useMusicStore.setState({ time });
  });
  a.addEventListener("play", () => useMusicStore.setState({ playing: true }));
  a.addEventListener("pause", () => useMusicStore.setState({ playing: false }));
  a.addEventListener("ended", () => skip(1));
  el = a;
  return a;
}

/** Bring the element in line with the settings: its level, and playing or not. */
function sync(): void {
  const g = useGlobalSettingsStore.getState();
  if (!unlocked || (!g.musicOn && !el)) return;
  const a = element();
  a.volume = musicGain(g.volume, g.muted, g.music);
  if (g.musicOn) { if (a.paused) void a.play().catch(() => {}); } else if (!a.paused) a.pause();
}

/** Go to another track, `by` along; it plays if music is on. */
export function skip(by: number): void {
  const index = trackAfter(useMusicStore.getState().index, by);
  useMusicStore.setState({ index, time: 0, duration: 0 });
  if (!el) return;
  el.src = url(TRACKS[index]);
  sync();
}

/** Move within the track, to so many seconds in. */
export function seek(seconds: number): void {
  if (!el) return;
  el.currentTime = seconds;
  useMusicStore.setState({ time: Math.floor(seconds) });
}

/** Play or pause: the player's choice, kept. */
export const toggleMusic = () => useGlobalSettingsStore.getState().setSound({ musicOn: !useGlobalSettingsStore.getState().musicOn });

/** Listen for the first gesture and for the settings. Safe to call again; nothing where there is no audio. */
export function installMusic(): void {
  if (installed || typeof window === "undefined" || typeof Audio === "undefined") return;
  installed = true;
  const first = () => {
    unlocked = true;
    window.removeEventListener("pointerdown", first, { capture: true });
    window.removeEventListener("keydown", first, { capture: true });
    sync();
  };
  window.addEventListener("pointerdown", first, { capture: true });
  window.addEventListener("keydown", first, { capture: true });
  useGlobalSettingsStore.subscribe(sync);
}
