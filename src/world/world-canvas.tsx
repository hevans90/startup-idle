/**
 * World v2 — the map itself, for whichever page shows it.
 *
 * Two pages do: the GAME, where the map is the company's town and it is played
 * by the game's rules, and the EDITOR (`?world=1`), where it is authored freely
 * with every tool and HUD. They share this — the renderer, the scene, the
 * map's lifetime — and differ only in what they put round it.
 * @see App, WorldEditor
 */
import { loadDeviceOpen } from "./load-progress";
import { MapLoading } from "./map-loading";
import { Application, useApplication } from "@pixi/react";
import { useEffect, useState, type RefObject } from "react";

import { foundingRemoteBeds, setHousingReader } from "../game/housing";
import { foundHeadStarts, foundRuin } from "./districts/head-start";
import { useGeneratorStore } from "../state/generators.store";
import { startAutosave, startedOnFixture, useWorldStore } from "../state/world.store";
import { setProjectReader } from "../game/projects";
import { setTermReader } from "../game/term-sheets";
import { MAX_ROUTES } from "./events/defs/convoy";
import { DEFAULT_GEN, foundingSize, type GenParams } from "./gen/params";
import { setTownBonusReader } from "../game/acquisition";
import { setTownMoodReader } from "../game/town-mood";
import { townBonusOf } from "./projects/town-worth";
import { useSessionStore } from "../state/session.store";
import { useDisableDOMZoom } from "../utils/use-disable-dom-zoom";
import { loadSaved, savedUnreadable, setSaveSlot, type SaveSlot } from "./io/world-save";
import { mapUnread } from "./io/save-store";
import { useCommsStore } from "../state/comms.store";
import { detailMisfit } from "./water/field";
import { hasWebGl, rendererAsked, usePixiGpu } from "./render/use-gpu";
import { WorldScene } from "./world-scene";
import { StillTaker } from "./play/map-still";
import { bedsReading, foundPlayedProjects, held, projectReader, termReading, townMoodReading } from "./play-wiring";
import { WorldViewport } from "./world-viewport";
import { usePrestigeStore } from "../state/prestige.store";
import { markWorldGone, markWorldReady, setAwayBuilder } from "../game/world-ready";
import { awayWorks } from "./projects/away";

export { rendererAsked } from "./render/use-gpu";

/**
 * The map this page shows, from mount to unmount: loaded or founded, saved as
 * it changes, and telling the economy its beds.
 *
 * `slot` is which map — the run's or the editor's. @see setSaveSlot
 * `play` puts the game's rules on: frontage and a price for every building,
 * and the look tool in hand rather than a paintbrush.
 */
/**
 * Which map this page has founded already — its slot and company — and which
 * it GENERATED, rather than loaded, and has yet to give its land to.
 * @see useFoundWorld
 */
let foundedKey: string | null = null;
let generatedKey: string | null = null;

/** `?noaa` in the address: no multisampling. For measuring it against the look. */
const NO_AA = typeof location !== "undefined" && /[?&]noaa\b/.test(location.search);

export function useFoundWorld(slot: SaveSlot, play: boolean): void {
  /**
   * THE SAVED MAP, BEFORE ANYTHING DRAWS.
   *
   * In the first render rather than an effect: the scene builds off `grid`
   * identity, so loading after the first paint would build the whole scene for
   * the empty default map and immediately throw it away. `useState`'s
   * initialiser runs once and is the cheapest place to do a one-shot load.
   */
  useState(() => {
    setSaveSlot(slot);
    // ONCE A COMPANY, not once a mount: the map mounts more than once as the
    // page comes up, and founding it again on the second — a map generated
    // four times a load — wrote to the store under the first's build bar.
    const key = `${slot}:${useSessionStore.getState().incorporatedAt}`;
    if (foundedKey === key) return true;
    foundedKey = key;
    // A `?fixture=` is the map this session, not the saved one, and the store
    // has already built it. @see startedOnFixture
    if (startedOnFixture()) return true;
    // THE WATER'S DETAIL GOES BY THE MAP'S SIZE and is fixed when the page loads: a map that wants another
    // is loaded again for, before anything is built at the wrong one. @see detailMisfit
    const refit = (tiles: number) => {
      if (!detailMisfit(tiles)) return false;
      foundedKey = null;
      location.reload();
      return true;
    };
    const saved = loadSaved();
    if (saved) {
      if (refit(Math.max(saved.grid.w, saved.grid.h))) return true;
      useWorldStore.getState().loadGrid(saved.grid, saved.palette.terrain, saved.boats);
      return true;
    }
    /**
     * NO SAVED MAP MEANS A NEW COMPANY, so found one on fresh ground.
     *
     * SEEDED ON `incorporatedAt`, which is already unique per company and
     * already persisted — so the map is a consequence of founding rather than
     * something the founder flow has to know how to make. Nothing in
     * `src/state/founder` reaches into the world; the world simply generates
     * from the number that is already there. Selling the company throws the
     * run's save away, and that is what makes a new startup a new map.
     * @see generatePlayableMap, retireRunSave
     */
    // THE LAND THE PLAYER CHOSE, if they chose some: the seed and settings
    // they previewed, so the map they get is the map they saw. @see MapSetup
    const choice = slot === "run" ? useSessionStore.getState().mapChoice : null;
    // (At one of the sizes a company is founded on: a choice kept from when 48, 64 and a thousand were offered is the nearest of them.)
    const params = choice ? ({ ...DEFAULT_GEN, ...choice.params, size: foundingSize(Number(choice.params.size)) } as GenParams) : null;
    if (refit(params ? params.size : useWorldStore.getState().gen.size)) return true;
    if (choice && params) {
      useWorldStore.getState().generateWorld(choice.seed, params.size, params);
    } else useWorldStore.getState().generateWorld(useSessionStore.getState().incorporatedAt);
    // (Ground standing in for a map that could not be reached is no new company's: it is given nothing.)
    if (!mapUnread()) generatedKey = key;
    return true;
  });
  // A SAVED MAP THAT DID NOT COME is said, once: what is on the ground is not it. @see mapUnread, setAside
  useEffect(() => {
    const text = mapUnread() ? "Reload the page to try again. Nothing built on this one will be saved."
      : savedUnreadable() ? "It is damaged, or from a newer version of the game. A copy is kept, and this is a new map." : null;
    if (text) useCommsStore.getState().push({ kind: "report", title: "Your saved map could not be opened", text, sticky: true });
  }, []);
  // A NEW COMPANY's founding gifts, once the map is up, not while drawing it.
  useEffect(() => {
    if (slot !== "run" || generatedKey !== `${slot}:${useSessionStore.getState().incorporatedAt}`) return;
    generatedKey = null;
    const perks = usePrestigeStore.getState().modifiers;
    // THE MACHINE'S HEAD STARTS, first, for the middle of the map: whole districts, built and lived in. @see foundHeadStarts
    foundHeadStarts();
    // THE LAST LATTICE, left standing in ruins, after an Ascension. @see foundRuin
    foundRuin();
    // A CAFÉ to begin with, for founders who have done this before. @see foundingCafe
    if (perks.foundingCafe) useWorldStore.getState().foundCafe();
    // A SHIPPING ROUTE to begin with, likewise. @see ROUTE_BONUS
    for (let k = 0; k < perks.startingRoutes; k++) useSessionStore.getState().addRoute(MAX_ROUTES);
  }, [slot]);
  // And keep it saved from here on. @see startAutosave
  useEffect(() => startAutosave(), []);
  /**
   * TELL THE ECONOMY ABOUT THE BEDS, for as long as this world is mounted.
   *
   * Registered from here rather than from the store so the gate exists exactly
   * while a map does: unmount and hiring goes back to being limited by money
   * alone, which is what the rest of the game expects. @see setHousingReader
   */
  //
  // IN THE GAME, WITH THE BEDS OFF THE MAP: a company's starter crew, or the
  // people it had before it had a map, founded once per company. @see foundingRemoteBeds
  useEffect(() => {
    if (play && !useSessionStore.getState().remoteBeds) {
      const owned: Record<string, number> = {};
      for (const g of useGeneratorStore.getState().generators) owned[g.id] = g.amount;
      useSessionStore.getState().setRemoteBeds(foundingRemoteBeds(owned));
    }
    return setHousingReader(held(() => bedsReading(play)));
  }, [play]);
  /**
   * HOW THE TOWN FEELS, told to the economy while the map is mounted in the
   * game: each kind's Home part of morale, its houses'. @see moodOffsets
   */
  useEffect(() => {
    if (!play) return;
    return setTownMoodReader(held(townMoodReading));
  }, [play]);
  /**
   * THE TOWN'S WORTH AT A SALE, told to the acquisition while the map is
   * mounted in the game. @see townBonusOf
   */
  useEffect(() => {
    if (!play) return;
    return setTownBonusReader(held(() => townBonusOf(useWorldStore.getState().grid)));
  }, [play]);
  /** THE MAP'S SIDE OF THE TERM SHEET: houses lived in, wonders standing, projects built. @see game/term-sheets */
  useEffect(() => {
    if (!play) return;
    return setTermReader(held(termReading));
  }, [play]);
  /** THE GAME'S RULES, while the game is the one showing the map. @see playing */
  useEffect(() => {
    if (!play) return;
    const st = useWorldStore.getState();
    st.setPlaying(true);
    // And in the game a road is built, not bought. @see roads/jobs
    st.setRoadWorks(true);
    st.setTool("inspect");
    return () => { useWorldStore.getState().setPlaying(false); useWorldStore.getState().setRoadWorks(false); };
  }, [play]);
  /**
   * THE PROJECTS, in the game: what a company already earned stood up
   * finished, the time away caught up, and the economy told what is built and
   * who is away building — for as long as the map is mounted.
   * @see game/projects, setProjectReader
   */
  useEffect(() => {
    if (!play) return;
    foundPlayedProjects();
    return setProjectReader(held(projectReader()));
  }, [play]);
  // AND NOW THE ECONOMY CAN ASK: every reader above is in, so time away is
  // credited under the town's rules. Last, so it runs after them. @see whenWorldReady
  useEffect(() => {
    if (!play) return;
    // (And the works on it, which that time builds with what it earns. @see awayWorks)
    const unbuild = setAwayBuilder(awayWorks);
    markWorldReady();
    return () => { unbuild(); markWorldGone(); };
  }, [play]);
}

/**
 * The renderer and the scene in it, sized to `wrapperRef`.
 *
 * THE DEVICE IS MADE BEFORE THE RENDERER RATHER THAN BY IT: `undefined` while
 * the ask is out, then an adapter and device, or `null` on WebGL and anywhere
 * WebGPU is not to be had — in which case Pixi makes its own exactly as it
 * always did. Nothing mounts until the ask has come back, because mounting
 * first and swapping later would build the whole scene on the device we are
 * trying to replace. @see openDevice
 */
export function WorldCanvas({
  wrapperRef, size,
}: {
  wrapperRef: RefObject<HTMLDivElement | null>;
  size: { width: number; height: number } | null;
}) {
  const gpu = usePixiGpu();
  useDisableDOMZoom({ wrapperRef });
  // (The device asked and answered — one, or none to be had: either way no longer what the load waits for.)
  useEffect(() => { if (gpu !== undefined) loadDeviceOpen(); }, [gpu]);
  if (!size || gpu === undefined) return <MapLoading />;
  // NO GPU AT ALL — no WebGPU device and no WebGL: said, rather than the 2D canvas Pixi would fall back to, which
  // cannot draw the map and throws on its first frame.
  if (!gpu && !hasWebGl()) return <NoAcceleration />;
  return (
    <>
    <Application
      resizeTo={wrapperRef}
      // (`?noaa` draws without it, to see what it costs: four samples a pixel, resolved every frame.)
      antialias={!NO_AA}
      autoDensity
      // Pixi skips its own device when handed one. @see openDevice
      {...(gpu ? { gpu } : {})}
      preference={rendererAsked()}
      resolution={canvasResolution()}
      backgroundColor={0x101418}
      hello={true}
    >
      <WorldViewport screenSize={size}>
        <WorldScene screenSize={size} />
      </WorldViewport>
      {/* A FRAME KEPT, when the map is to be put away. @see map-still */}
      <StillTaker />
      <ResolutionFollower />
    </Application>
    <MapLoading />
    </>
  );
}

/** The canvas's pixels to a CSS pixel: the screen's own, to no more than two. */
const canvasResolution = () => Math.min(window.devicePixelRatio || 1, 2);

/**
 * THE SCREEN'S PIXELS, FOLLOWED: the window dragged to a screen of another density, or the browser's zoom changed,
 * and the canvas is given that many pixels — not left at what it was made with and stretched. (A media query
 * matches one density only, so it is asked again for each new one.)
 */
function ResolutionFollower() {
  const { app } = useApplication();
  useEffect(() => {
    let query: MediaQueryList | null = null;
    const watch = () => {
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      query.addEventListener("change", follow, { once: true });
    };
    const follow = () => {
      const want = canvasResolution();
      // (The app can already be torn down by now, when the whole map unmounts.)
      // (Sized as a resize of the window sizes it: its screen the same, its pixels the new count.)
      try {
        const r = app.renderer;
        if (r && r.resolution !== want) r.resize(r.screen.width, r.screen.height, want);
      } catch { /* no renderer to size */ }
      watch();
    };
    watch();
    return () => query?.removeEventListener("change", follow);
  }, [app]);
  return null;
}

/** In place of the map when the browser has no graphics acceleration to draw it with. */
function NoAcceleration() {
  return (
    <div role="alert" className="flex h-full w-full items-center justify-center bg-surface-0 p-6 text-center text-fg dark:bg-surface-0 dark:text-fg">
      <div className="max-w-sm border border-line-quiet bg-surface-1 p-4 dark:border-line-quiet dark:bg-surface-1">
        <p className="text-sm font-semibold">Graphics acceleration is off</p>
        <p className="mt-1 text-xs text-fg-muted dark:text-fg-muted">The map needs WebGPU or WebGL. Restart the browser to turn it back on.</p>
      </div>
    </div>
  );
}
