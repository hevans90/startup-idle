/**
 * WHERE THE ASCENSION'S CHOICES STAND: up from the foot of the screen, out of the dark, under the film's upper bar.
 * On a screen too short for all of it, it starts at its top and scrolls. It takes the keyboard as it comes up —
 * itself and none of its buttons, as what is chosen here cannot be taken back. @see Cinematic, AscensionCard, SealAsk
 */
import { useRef, type HTMLAttributes, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { useFocusKept } from "../ui/console";

/** What It says here: in the terminal's own face, as everywhere It speaks. @see TYPED */
export const ITS_LINE = "font-[VT323,'Share_Tech_Mono',monospace] text-xl leading-tight md:text-2xl";

export function AscensionShell({ className, children, ...rest }: HTMLAttributes<HTMLDivElement> & { "aria-label": string; "data-hint"?: string; "data-seal-ask"?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusKept(box);
  return (
    <div ref={box} {...rest} role="dialog" aria-modal="true" tabIndex={-1}
      className={twMerge("asc-shell pointer-events-auto absolute inset-x-0 bottom-0 flex justify-center overflow-y-auto overflow-x-hidden px-4 pb-[3vh] outline-none", className)}>
      {children}
    </div>
  );
}
