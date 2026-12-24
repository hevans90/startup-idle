/**
 * THE GAME IS OPEN IN ANOTHER TAB, which has the save: all this one shows, and the way to have it here instead. That
 * one is left showing the same. @see claimSave, playHere
 */
import { useState } from "react";

import { playHere } from "../state/tab-lock";
import { Button } from "../ui/console";

export function ElsewhereScreen() {
  const [asked, setAsked] = useState(false);
  return (
    <main className="flex h-full w-full flex-col items-center justify-center gap-4 bg-surface-0 p-4 text-fg">
      <h1 className="font-display text-xl tracking-wide">Open in another tab</h1>
      <Button variant="primary" loading={asked} onClick={() => { setAsked(true); void playHere(); }}>{asked ? "Opening" : "Play here"}</Button>
    </main>
  );
}
