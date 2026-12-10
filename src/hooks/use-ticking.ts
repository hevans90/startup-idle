import { useEffect, useState } from "react";

/** How many have asked: each keeps its own place in the beat. */
let asked = 0;

/**
 * Re-render a few times a second: the work moves on its own. (Each on its own part of the beat: a dozen panels
 * ticking in the same instant, the second's money with them, were one long frame of the map every second.)
 */
export function useTicking(ms: number) {
  const [, setN] = useState(0);
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const tick = () => setN((n) => n + 1);
    // (A golden-ratio step round the beat: no two near each other, however many there are.)
    const first = setTimeout(() => { tick(); id = setInterval(tick, ms); }, ((asked++ * 0.618034) % 1) * ms);
    return () => { clearTimeout(first); if (id !== undefined) clearInterval(id); };
  }, [ms]);
}
