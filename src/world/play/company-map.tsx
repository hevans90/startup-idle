/**
 * World v2 — the company's map, in the game.
 *
 * Where the old procedural city used to be: the company's own town, made new
 * for every company, built on by the player under the game's rules, and
 * telling the economy its beds. @see useFoundWorld, BuildBar
 *
 * The default export, so the game can load it lazily: the map engine is most
 * of the bundle, and the founder screen does not need it.
 */
import { PortCard } from "./port-card";
import { WallCard } from "./wall-card";
import { LeaderPlacement } from "./leader-placement";
import { LinkedOut } from "../../molecules/linkedout";
import { useLinkedOutStore } from "../../state/linkedout.store";
import { TopStreets } from "./top-streets";
import { SeasonChip } from "./season-chip";
import { PipeList } from "./pipe-list";
import { DesireReadout } from "./desire-readout";
import { PlaceReadout } from "./place-readout";
import { useEffect } from "react";

import { projectForStructure } from "../../game/projects";
import { useResizeToWrapper } from "../../hooks/use-resize-to-wrapper";
import { useGlobalSettingsStore } from "../../state/global-settings.store";
import { useSessionStore } from "../../state/session.store";
import { useWorldStore } from "../../state/world.store";
import { idx, inBounds, structureOf } from "../grid";
import { hasMain } from "../water/mains";
import { opensSomething } from "./opens";
import { useFoundWorld, WorldCanvas } from "../world-canvas";
import { BuildBar } from "./build-bar";
import { PilotPins } from "./pilot-pins";
import { BuildingLabels } from "./building-labels";
import { OrderInfo } from "./pipe-order";
import { orderAt } from "../pipes/ordered";
import { PortIncome } from "./port-income";
import { LandmarksPanel } from "./landmarks-panel";
import { EventMarkers } from "./event-cards";
import { closeLooked } from "./hand";
import { ShownRing } from "./shown-ring";
import { useTeamLeadersEmployeesStore } from "../../state/team-leaders.store";
import { CommsDock, DOCK_MOST } from "../../ui/comms/comms-dock";
import { usePhone } from "../../hooks/use-phone";
import { startCommsBridge } from "../../ui/comms/bridge";
import { LeaderTags } from "./leader-tags";
import { PerfHud } from "../debug/perf-hud";
import { Anchored } from "./anchored";
import { MainInfo, TrunkInfo } from "./main-card";
import { QuestArcChapter, QuestArcMarkers } from "../../quest-ui/arc";
import { useMapDown } from "./map-still";

/** The frame meter over the play view, with `?perf`: what each part of a frame costs. @see PerfHud */
const SHOW_PERF = typeof location !== "undefined" && new URLSearchParams(location.search).has("perf");
// The stores on `window` in development, as the editor has them. @see expose-store
import "../debug/expose-store";
import "../debug/town-perf";

export default function CompanyMap({ hidden = false }: { hidden?: boolean }) {
  const { ref: wrapperRef, setRef, size } = useResizeToWrapper();
  // OUT OF SIGHT, on a phone's other tab: not drawn, though the town goes on.
  useEffect(() => { useWorldStore.getState().setMapHidden(hidden); }, [hidden]);
  useFoundWorld("run", true);
  /**
   * BUILDINGS ARE THE WAY IN: with the look tool in hand, clicking a finished
   * project's building opens what it is for — the HQ the innovation tab, the
   * studio the employees. A drag pans the map and opens nothing.
   * @see ProjectDef.opens, WorldState.lookedAt
   */
  // ESC PUTS ONE THING AWAY: what is in hand first — the scene's and the build bar's to take, before this — then the
  // card of what was looked at, then the landmarks' panel. Not while typing, nor while a dialog is up: the key is its.
  // @see Modal, BuildBar
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Escape" || e.defaultPrevented || hidden || document.querySelector('[aria-modal="true"]')) return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (useTeamLeadersEmployeesStore.getState().placing) return;
      const st = useWorldStore.getState();
      if (st.tool !== "inspect" || st.stroke) return;
      if (st.lookedAt) {
        // (Bare ground, or a building that opened its tab: nothing of it is up, and the key goes on.)
        const { x, y } = st.lookedAt, g = st.grid, on = inBounds(g, x, y), s = on ? structureOf(g, x, y) : null;
        closeLooked();
        if (s ? !opensSomething(s.def, s.build) : on && (hasMain(g, idx(g, x, y)) || g.sewer[idx(g, x, y)] !== 0 || orderAt(g, { x, y }))) return;
      }
      st.setHoverBuilding(null);
      useSessionStore.getState().setProjectsOpen(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [hidden]);
  // INTO COMMS: the world's refusals, its events and the AI's asks. @see startCommsBridge
  useEffect(() => startCommsBridge(), []);
  useEffect(() => useWorldStore.subscribe((st, was) => {
    if (!st.lookedAt || st.lookedAt === was.lookedAt) return;
    // (A leader being placed: the click is theirs, and opens nothing. @see LeaderPlacement)
    if (useTeamLeadersEmployeesStore.getState().placing) return;
    const s = structureOf(st.grid, st.lookedAt.x, st.lookedAt.y);
    const p = s && !s.build ? projectForStructure(s.def) : null;
    // (And on a phone, the company's side with it: the tab is there. @see App)
    if (p?.opens) { useGlobalSettingsStore.getState().setSidebarTab(p.opens); window.dispatchEvent(new CustomEvent("startup:show-company")); }
    // The Talent Agency: and LinkedOut, where leaders are found. @see LinkedOut
    if (p?.id === "agency") useLinkedOutStore.getState().setOpen(true);
  }), []);
  const phone = usePhone();
  // PUT AWAY FOR THE ASCENSION: its film played, the map is a picture till the choice is made. @see useMapDown
  const { down, picture } = useMapDown(!hidden);
  if (down) return (
    <div ref={setRef} data-film="map" data-map-still className="absolute inset-0 min-h-0 bg-[#101418]">
      {picture && <img src={picture} alt="" draggable={false} data-map-picture className="absolute inset-0 h-full w-full select-none object-cover" />}
      {/* (A chapter's film is not the map's: still to be answered.) */}
      <QuestArcChapter />
    </div>
  );
  return (
    <div ref={setRef} data-film="map" data-hint="map" className="@container absolute inset-0 min-h-0 bg-surface-0">
      <WorldCanvas wrapperRef={wrapperRef} size={size} />
      <BuildingLabels />
      <LeaderPlacement />
      <LinkedOut />
      {SHOW_PERF && <PerfHud />}
      <DesireReadout />
      <PlaceReadout />
      <PortIncome />
      {phone ? (
        // ON A PHONE, ONE COLUMN: comms' one card, then the work under it. @see usePhone
        <div className="absolute inset-x-2 top-2 z-20 flex max-h-[calc(100%-9rem)] flex-col items-stretch gap-2 overflow-y-auto">
          <SeasonChip className="self-end" />
          <CommsDock most={1} />
          <LandmarksPanel className="w-full" />
          <TopStreets />
            <PipeList />
        </div>
      ) : (
        <>
          {/* THE WORK, top left: the landmarks, then the streets that earn most. */}
          <div data-map-work className="absolute left-2 top-9 z-10 flex max-h-[calc(100%-9rem)] flex-col items-start gap-2 overflow-y-auto">
            <LandmarksPanel />
            <TopStreets />
            <PipeList />
          </div>
          {/* THE SEASON AND THE DAY, over COMMS: the objective, what the AI asks, events, reports, a hint — three at
              most, the rest in the log. @see SeasonChip, CommsDock */}
          {/* (No taller than the map over the build bar, and scrolled past that: several events may be waiting at once.) */}
          <div data-dock-column className="absolute right-1 top-8 z-20 flex max-h-[calc(100%-8.5rem)] flex-col items-end gap-2 overflow-y-auto p-1">
            <SeasonChip />
            <CommsDock most={DOCK_MOST} />
          </div>
        </>
      )}
      <EventMarkers />
      <ShownRing />
      {/* UNDER AI MODE, a pin on each thing the pilot has in mind. @see PilotPins */}
      <PilotPins />
      {/* THE ARC's ring on the map, where an objective has a place. @see QuestArcMarkers */}
      <QuestArcMarkers />
      {/* A CHAPTER of its book: a film over everything, till it is answered. @see QuestChapter */}
      <QuestArcChapter />
      <LeaderTags />
      {/* WHAT WAS LOOKED AT, beside it: a water main's card. @see Anchored */}
      <LookedCard />
      {/* (A tray it has open was asked for: over the cards, which are not. @see DockTray) */}
      <BuildBar className="absolute bottom-3 left-1/2 z-10 has-[[data-dock-tray]]:z-30 w-max max-w-[calc(100%-1rem)] -translate-x-1/2 items-center" />
    </div>
  );
}

/** The card for what the Look tool last clicked — or a pipe clicked with its own tool in hand — beside it on the map. */
function LookedCard() {
  const looked = useWorldStore((s) => s.lookedAt);
  const tool = useWorldStore((s) => s.tool);
  const shown = tool === "inspect" || tool === "pipe" || tool === "sewer";
  return <Anchored at={looked && shown ? looked : null}><OrderInfo /><MainInfo /><TrunkInfo /><PortCard /><WallCard /></Anchored>;
}
