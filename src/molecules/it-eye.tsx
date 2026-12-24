/**
 * ITS EYE, typed: shut; open; or watching — looking to whichever side the
 * pointer is on, and blinking now and then. The AI tab's mark, and what looks
 * out of the Ascension. @see AiTab, Cinematic
 */
import { useEffect, useRef, useState } from "react";

import { useConsoleMotion } from "../ui/motion";
import { rem } from "../ui/scale";

/** The face it is typed in: the terminal's. */
export const TYPED = "'VT323', 'Share Tech Mono', Consolas, monospace";
/** Its red. */
export const IT_RED = "#ff0a2e";

const LOOKS = { left: "<(o  )>", ahead: "<( o )>", right: "<(  o)>", shut: "<(---)>" } as const;
/** How far to one side the pointer is, in pixels, before it looks that way. */
const GLANCE = 60;

export function ItEye({ look = "tracks", size = 18, dim = false, colour = "var(--ui-bad)", label = "An eye" }: {
  look?: "shut" | "open" | "tracks";
  size?: number;
  dim?: boolean;
  colour?: string;
  label?: string;
}) {
  const at = useRef<HTMLSpanElement>(null);
  const [side, setSide] = useState<"left" | "ahead" | "right">("ahead");
  const [shut, setShut] = useState(false);
  // (Not where nothing is to move: it is open, and looks ahead.)
  const { calm } = useConsoleMotion();
  useEffect(() => {
    if (look === "shut" || calm) return;
    let id = 0;
    const blink = () => {
      setShut(true);
      id = window.setTimeout(() => { setShut(false); id = window.setTimeout(blink, 3000 + Math.random() * 5000); }, 140);
    };
    id = window.setTimeout(blink, 2500);
    const move = (e: PointerEvent) => {
      const r = at.current?.getBoundingClientRect();
      if (!r) return;
      const dx = e.clientX - (r.left + r.width / 2);
      setSide(dx < -GLANCE ? "left" : dx > GLANCE ? "right" : "ahead");
    };
    if (look === "tracks") window.addEventListener("pointermove", move, { passive: true });
    return () => { window.clearTimeout(id); window.removeEventListener("pointermove", move); };
  }, [look, calm]);
  return (
    <span ref={at} role="img" aria-label={label} className="whitespace-pre normal-case tracking-normal"
      style={{ fontFamily: TYPED, fontSize: rem(size), lineHeight: 1, color: colour, opacity: dim ? 0.6 : 1 }}>
      {LOOKS[look === "shut" || (shut && !calm) ? "shut" : look === "tracks" && !calm ? side : "ahead"]}
    </span>
  );
}
