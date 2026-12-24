/**
 * INTO COMMS, from where things already happen: the world's refusals become
 * notices; each event, as it begins, an alert in the log (and its tone), and as
 * it ends, what it came to, what was chosen and by whom; each
 * thing the AI asks, a transmission in the log. Started with the map, stopped
 * with it. @see comms.store
 */
import { sfx } from "../../audio/sound";
import { bookNow, chapterKicker, chapterOf } from "../../game/quests/books";
import { useCommsStore } from "../../state/comms.store";
import { useQuestStore } from "../../state/quest.store";
import { useWorldStore } from "../../state/world.store";
import { answerLine, money, type GameEvent } from "../../world/events/events";

/** WHAT AN EVENT CAME TO, for the log: its outcome, what was chosen and by whom, and what that cost. */
export const eventOver = (e: GameEvent) => {
  const lines = [answerLine(e), e.paid ? `${money(e.paid)} paid` : null].filter((l) => l !== null);
  return { kind: "alert" as const, title: e.title, text: e.outcome ?? "", ...(lines.length ? { lines } : {}) };
};

export function startCommsBridge(): () => void {
  const c = useCommsStore.getState;
  const seenEvents = new Set(useWorldStore.getState().events.map((e) => e.id));
  const overEvents = new Set(useWorldStore.getState().events.filter((e) => e.phase === "over").map((e) => e.id));
  const stopWorld = useWorldStore.subscribe((st, was) => {
    // A REFUSAL: a notice, by the pointer. @see NoticeToast
    if (st.notice && st.notice !== was.notice) c().push({ kind: "notice", text: st.notice.text });
    // AN EVENT BEGUN: logged, and heard. AND ONE OVER: logged, for its card goes in a few seconds. @see OVER_SHOWN_MS
    if (st.events !== was.events) {
      for (const e of st.events) {
        if (!seenEvents.has(e.id)) {
          seenEvents.add(e.id);
          c().note({ kind: "alert", title: e.title, text: e.text });
          sfx("alert");
        }
        if (e.phase === "over" && !overEvents.has(e.id)) { overEvents.add(e.id); c().note(eventOver(e)); }
      }
    }
  });
  const stopQuest = useQuestStore.subscribe((q, was) => {
    if (!q.offer || q.offer.id === was.offer?.id) return;
    const chapter = q.offer.kind === "chapter" ? chapterOf(q.offer.id) : null;
    const request = q.offer.kind === "request" ? bookNow().requests.find((x) => x.id === q.offer!.id) : null;
    // (A request, heard once as it comes, whichever tab is up; a chapter's film has its own.)
    if (request) sfx("transmission");
    c().note({ kind: "transmission", from: "ai", title: chapter ? `${chapterKicker(chapter)} · ${chapter.title}` : "A request", text: chapter ? chapter.transmission(new Set(q.flags)).join(" ") : request?.text ?? "" });
  });
  return () => { stopWorld(); stopQuest(); };
}
