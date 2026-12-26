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
import { GESTURES } from "./sound";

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
/** Where the element's own volume cannot be set, the gain it goes through. Made once, on a gesture. */
let ownGain: GainNode | null = null;
function gainFor(a: HTMLAudioElement): GainNode | null {
  if (typeof AudioContext === "undefined") return null;
  const ctx = new AudioContext(), g = ctx.createGain();
  ctx.createMediaElementSource(a).connect(g).connect(ctx.destination);
  return g;
}
let unlocked = false;
let installed = false;
/** It has sounded once: a play was let through. */
let started = false;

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

/** Whether a write to the settings starts the music: only the one that turns it on. @see sync */
export const startsMusic = (now: { musicOn: boolean }, was: { musicOn: boolean }): boolean => now.musicOn && !was.musicOn;

/**
 * Bring the element in line with the settings: its level, and playing or not.
 * It is started only when asked to (`start`) — a gesture before it has sounded, music turned on, another track —
 * never because some other setting was written: one paused from outside the game, by a media key, stays paused.
 */
function sync(start = false): void {
  const g = useGlobalSettingsStore.getState();
  if (!unlocked || (!g.musicOn && !el)) return;
  const a = element();
  const gain = musicGain(g.volume, g.muted, g.music);
  a.volume = gain;
  a.muted = gain === 0;
  // (An iPhone keeps an element's volume at full, whatever it is set to: its level is a gain of our own there.)
  if (gain > 0 && Math.abs(a.volume - gain) > 0.01) { ownGain ??= gainFor(a); }
  if (ownGain) { ownGain.gain.value = gain; void (ownGain.context as AudioContext).resume(); }
  if (!g.musicOn) { if (!a.paused) a.pause(); return; }
  if (start && a.paused) void a.play().then(() => { started = true; }, () => {});
}

/** Go to another track, `by` along; it plays if music is on. */
export function skip(by: number): void {
  const index = trackAfter(useMusicStore.getState().index, by);
  useMusicStore.setState({ index, time: 0, duration: 0 });
  if (!el) return;
  el.src = url(TRACKS[index]);
  sync(true);
}

/** Move within the track, to so many seconds in. */
export function seek(seconds: number): void {
  if (!el) return;
  el.currentTime = seconds;
  useMusicStore.setState({ time: Math.floor(seconds) });
}

/** Play or pause: the player's choice, kept. Paused from outside, by a media key, it is on and not playing: played again. */
export const toggleMusic = () => {
  if (useGlobalSettingsStore.getState().musicOn && el?.paused) return sync(true);
  useGlobalSettingsStore.getState().setSound({ musicOn: !useGlobalSettingsStore.getState().musicOn });
};

/** Listen for the first gesture and for the settings. Safe to call again; nothing where there is no audio. */
export function installMusic(): void {
  if (installed || typeof window === "undefined" || typeof Audio === "undefined") return;
  installed = true;
  // EVERY GESTURE TILL IT HAS SOUNDED, not the first alone: a touch's press and the Esc key give a browser no leave
  // to play, and the play they ask for is refused — the lift of the finger, or the next key, is the one that counts.
  const gesture = () => {
    unlocked = true;
    if (started) { for (const type of GESTURES) window.removeEventListener(type, gesture, { capture: true }); return; }
    sync(true);
  };
  for (const type of GESTURES) window.addEventListener(type, gesture, { capture: true });
  useGlobalSettingsStore.subscribe((g, was) => sync(startsMusic(g, was)));
}
