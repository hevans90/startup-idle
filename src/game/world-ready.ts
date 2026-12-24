/**
 * WHETHER THE MAP IS UP: its readers registered — beds, projects, mood, the
 * town's worth — so the economy is playing by the town's rules. Time away is
 * credited only then, or it is played as if there were no town at all: no
 * wonders, no labs, nobody away, and hires past the beds. @see computeOfflineProgress
 */
let ready = false;
const waiting = new Set<() => void>();

/** The map's readers are in. @see useFoundWorld */
export function markWorldReady(): void {
  ready = true;
  for (const f of [...waiting]) f();
  waiting.clear();
}

/** The map has gone. */
export function markWorldGone(): void { ready = false; }

/** What one absence built: the projects opened and those still going up, by name, and how many other buildings were finished. */
export type BuiltAway = { opened: string[]; under: { name: string; delivered: number; deliveries: number }[]; others: number };
/** The map's works through one absence: brought up to a time, by so many seconds of work at most; and what came of it. */
export type AwayBuilder = { step: (until: number, seconds?: number) => void; done: () => BuiltAway };
let builder: ((since: number) => AwayBuilder) | null = null;

/** The map's works, told while a map is up, so that time away builds as it earns. Returns the way to take it back. @see computeOfflineProgress */
export function setAwayBuilder(f: (since: number) => AwayBuilder): () => void {
  builder = f;
  return () => { if (builder === f) builder = null; };
}
/** The works for an absence begun at `since` and being credited now; null with no map. */
export const awayBuilder = (since: number): AwayBuilder | null => builder?.(since) ?? null;

/**
 * Run `cb` once the map is up — at once if it is — or after `timeoutMs`
 * regardless, so a map that never comes still lets the game start. Returns a
 * function that cancels it.
 */
export function whenWorldReady(cb: () => void, timeoutMs: number): () => void {
  let done = false;
  const once = () => { if (done) return; done = true; clearTimeout(timer); waiting.delete(once); cb(); };
  const timer = setTimeout(once, timeoutMs);
  if (ready) once();
  else waiting.add(once);
  return () => { done = true; clearTimeout(timer); waiting.delete(once); };
}
