/**
 * ITS CODE, RUNNING PAST: groups of hex scrolling in a film's black bar, a
 * group or two deciphering afresh every moment. Shared by the Ascension film
 * and the chapter film. @see Cinematic, ChapterFilm
 */
import { useEffect, useRef } from "react";

import { isCalm } from "../ui/motion";
import { hex } from "./code-hex";

/** How often a group of its code is deciphered afresh, ms, and how long that takes, s. */
const REWRITE_MS = 140;
const REWRITE_S = 0.7;

/**
 * A LINE OF ITS CODE, running past (twice over, so the scroll loops): every
 * moment a group or two somewhere in it scrambles and deciphers again —
 * often into new digits. Played by arwes's decipher straight on the group's
 * own elements: the kit's Text lets one decipher play at a time, and the
 * title must have its turn. @see Text
 */
export function CodeLine({ groups, className }: { groups: readonly string[]; className: string }) {
  const roots = useRef<(HTMLSpanElement | null)[]>([]);
  const contents = useRef<(HTMLSpanElement | null)[]>([]);
  const all = [...groups, ...groups];
  useEffect(() => {
    if (isCalm()) return;
    let live = true;
    const playing = new Map<number, { cancel: () => void }>();
    let timer = 0;
    void import("@arwes/text").then((t) => {
      if (!live) return;
      timer = window.setInterval(() => {
        for (let n = 0; n < 1 + Math.floor(Math.random() * 2); n++) {
          const k = Math.floor(Math.random() * all.length);
          const rootElement = roots.current[k], contentElement = contents.current[k];
          if (!rootElement || !contentElement || playing.has(k)) continue;
          if (Math.random() < 0.6) contentElement.textContent = hex(Math.random());
          const a = t.animateTextDecipher({ rootElement, contentElement, duration: REWRITE_S, isEntering: true, hideOnEntered: false });
          playing.set(k, a);
          void a.then(() => playing.delete(k));
        }
      }, REWRITE_MS);
    });
    return () => {
      live = false;
      window.clearInterval(timer);
      for (const a of playing.values()) a.cancel();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once: the groups are made up once
  }, []);
  return (
    <div className={`whitespace-nowrap ${className}`}>
      {all.map((g, k) => (
        <span key={k} ref={(el) => { roots.current[k] = el; }} className="relative mr-[1ch] inline-block">
          <span ref={(el) => { contents.current[k] = el; }} className="relative">{g}</span>
        </span>
      ))}
    </div>
  );
}

