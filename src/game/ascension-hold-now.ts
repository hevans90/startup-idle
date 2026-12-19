/**
 * WHOSE ASCENSION IT IS, NOW: the seals broken, the agents it holds and what
 * the last seal left behind, read from where they are kept. None of it with
 * the horror off. @see ascension-hold, sealsBroken
 */
import { aftermathNow, SEALS } from "../home/seals";
import { assignment, sealsBroken } from "../state/agents.store";
import type { HoldRead } from "./ascension-hold";

/** For the map: the seals broken and the share of the agents it holds; nothing with no seal broken. @see drawAscension */
export function holdOnMap(): { broken: number; held: number } | undefined {
  const broken = sealsBroken();
  if (broken < 1) return undefined;
  const a = assignment();
  return { broken, held: a.running > 0 ? a.it / a.running : 0 };
}

export function holdNow(): HoldRead {
  const broken = sealsBroken(), a = assignment(), after = aftermathNow();
  return { broken, names: SEALS.map((s) => s.name), held: broken > 0 ? a.it : 0, running: a.running, after: broken > 0 ? after : { it: 0, floor: 0 } };
}
