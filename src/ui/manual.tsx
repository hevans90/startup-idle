/**
 * A CONTROL THAT CHANGES THE COMPANY: a hire, an upgrade, a tool. Under AI
 * mode it is not there — it drives every desk, and the sidebar is its single
 * view. Kept for what can still be seen while it drives: the map's cards.
 * @see useAiDriving, AiAtWork
 */
import type { ReactNode } from "react";
import { useAiDriving } from "../hooks/use-ai-driving";

export function Manual({ children }: { children: ReactNode }) {
  return <>{useAiDriving() ? null : children}</>;
}
