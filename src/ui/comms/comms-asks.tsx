/**
 * WHAT WAITS FOR AN ANSWER, on a phone's Company tab: the same cards as on the
 * map — what the AI needs of you, events unanswered, what the AI asks — along
 * the foot of the tab, so a countdown is not missed for being on the other
 * one. Nothing else of comms: the map has the rest. @see CommsDock, App
 */
import { useAiDriving } from "../../hooks/use-ai-driving";
import { QuestArc } from "../../quest-ui/arc";
import { useWorldStore } from "../../state/world.store";
import { EventCard, liveEvents } from "../../world/play/event-cards";
import { NeedsYouCard } from "../../world/play/needs-you";
import { eventAsks, useAiAsks } from "./comms-dock";

export default function CommsAsks() {
  const driving = useAiDriving();
  const events = useWorldStore((s) => s.events);
  const offer = useAiAsks();
  const asking = driving ? [] : liveEvents(events).filter(eventAsks);
  return (
    <div data-comms-asks aria-live="polite" className="flex max-h-[45%] shrink-0 flex-col items-center gap-2 overflow-y-auto border-t border-line-strong bg-surface-1 p-2 empty:hidden">
      <NeedsYouCard />
      {asking.map((e) => <div key={e.id} data-hint="event" data-wiki={`event-${e.kind}`}><EventCard e={e} /></div>)}
      {offer && <QuestArc tracker={false} />}
    </div>
  );
}
