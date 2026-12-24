/**
 * A TENANTS' STRIKE on a street of unhappy homes. Open them the shop they go
 * without, paid for; freeze the rent (their work cut for three days, and they are glad
 * of it); or ignore it (their work cut less for three days, and they are put
 * out). @see setHouseWork
 */
import { addMorale } from "../../../game/morale";
import { MORALE_SECONDS } from "../../../game/morale";
import { setHouseWork } from "../closures";
import { FELT, minutes, people, type EventDef, type TownView } from "../events";

/** How unhappy a home must be to strike, and how many on a street. */
export const STRIKE_MOOD = -10;
export const STRIKE_HOMES = 3;
/** How long their work is cut, seconds: three days. */
export const TENANTS_SECONDS = 3 * MORALE_SECONDS;
/** Their work, rent frozen or ignored, for three days; and their morale for a day. */
export const FREEZE_WORK = 0.1;
export const IGNORE_WORK = 0.4;
export const FREEZE_MORALE = 8;
export const IGNORE_MORALE = 8;

/** Seconds of income the shop costs: as the other events' quick fixes do. @see OVERTIME_SECONDS */
export const SHOP_SECONDS = 90;
const CUT = minutes(TENANTS_SECONDS * 1000);
/** What would be opened, as a word: what the street goes without. @see shopWanted */
const shopOf = (v: TownView) => (v.unhappy?.shop ?? "shop").toLowerCase();
const theirs = (v: TownView) => people(2, v.unhappy?.who ?? "intern").replace(/^2 /, "");

export const TENANTS: EventDef = {
  kind: "tenants",
  where: (v) => v.unhappy && { x: v.unhappy.x, y: v.unhappy.y },
  warnMs: 45_000,
  activeMs: 1_000,
  warning: { title: "A tenants' strike", text: (v) => `${v.unhappy?.homes.length ?? 0} unhappy homes on this street have stopped paying.` },
  active: { title: "Tenants' strike", text: "They are waiting for an answer." },
  calledOff: "They have settled down.",
  choices: [
    // (Not offered where no home on the street has a ground floor free for one: it would be paid for and not built.)
    { id: "cafe", label: "Open them a shop", price: (v) => v.unhappy?.cafe ?? 0, note: (v) => `a ${shopOf(v)} on their street, now`, unavailable: (v) => (v.unhappy && !v.unhappy.room ? "No home there with room for one" : undefined) },
    // (The work is the street's, the morale the whole kind's: said, for the second is worth more in a big company.)
    { id: "freeze", label: "Freeze the rent", note: (v) => `this street's work ×${FREEZE_WORK} for ${CUT} · all your ${theirs(v)} +${FREEZE_MORALE} morale ${FELT}` },
    { id: "ignore", label: "Ignore it", note: (v) => `this street's work ×${IGNORE_WORK} for ${CUT} · all your ${theirs(v)} −${IGNORE_MORALE} morale ${FELT}` },
  ],
  default: "freeze",
  ai: () => "cafe",
  outcome: (e, v) => {
    const u = v.unhappy;
    if (!u) return { text: "They have settled down." };
    const until = v.now + TENANTS_SECONDS * 1000;
    // (Paid for while there was room, and none left by the time it ends: the money back, and the strike as if ignored.)
    if (e.chosen === "cafe" && !u.room) return { text: `No ${shopOf(v)} could be opened on their street: they are working to rule for ${CUT}.`, money: e.choices.find((c) => c.id === "cafe")?.price ?? 0, then: () => setHouseWork(u.homes, IGNORE_WORK, until) };
    if (e.chosen === "cafe") return { text: `A ${shopOf(v)} on their street: they are back.`, then: () => { if (!u.gift()) setHouseWork(u.homes, IGNORE_WORK, until); } };
    if (e.chosen === "freeze") return { text: `Rent frozen for ${CUT}.`, then: () => { setHouseWork(u.homes, FREEZE_WORK, until); addMorale(u.who, FREEZE_MORALE); } };
    return { text: `Ignored: they are working to rule for ${CUT}.`, then: () => { setHouseWork(u.homes, IGNORE_WORK, until); addMorale(u.who, -IGNORE_MORALE); } };
  },
};
