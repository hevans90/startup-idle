/**
 * ICE: water that has frozen where it stands, and how fast it comes and goes.
 *
 * A column holds its water as two things: `depth`, which is liquid and moves, and `ice`, which is the same water
 * locked up, in the same units, and does not. Ice floats — a column weighs the same frozen or not — so the level a
 * neighbour pushes against is the ground and both of them together, and freezing a pond starts no current in it.
 *
 * WHAT DECIDES IT IS THE COLD AND HOW STILL THE WATER IS. Below nought it freezes by how far below, slower the
 * faster the water moves (a river skims at its edges while a pond is covered) and slower the thicker the ice
 * already is, which keeps the cold from what is under it — so a lake skins over and the shallows freeze to the
 * bed. Above nought it thaws by how far above, and faster where water runs under it and wears it away.
 *
 * Pure: the same numbers on the host's solver and in the device's shaders, which are written from these.
 * @see columns.ts applyDepths, accelerate; gpu/apply.ts
 */

/** Ice a degree below nought makes of still, open water in a second, depth. */
export const FREEZE = 5e-4;
/** The ice that halves how fast more of it grows: what is under it is kept from the cold. */
export const INSULATE = 0.3;
/** Ice a degree above nought takes back in a second under still water, depth. */
export const MELT = 1.7e-3;
/** The speed at which water freezes half as fast as still water does, and wears ice away twice as fast. */
export const V_STILL = 0.12;
/** The ice that covers a column: under it, a skin with open water showing through. */
export const SKIN = 0.08;
/** How much of the water's momentum the underside of a whole cover takes in a second, as a rate. */
export const ICE_FRICTION = 1.5;
/** The warmth the solver is told while nothing has said otherwise: no ice comes of it. */
export const MILD = 10;

/** How much of a column its ice covers, 0–1. */
export const coverOf = (ice: number): number => {
  if (ice <= 0) return 0;
  if (ice >= SKIN) return 1;
  const t = ice / SKIN;
  return t * t * (3 - 2 * t);
};
/** How still water moving at `speed` is, 1 (standing) down toward 0. */
export const stillOf = (speed: number): number => 1 / (1 + (speed / V_STILL) * (speed / V_STILL));
/** Depth a second that freezes at `temp` °C (below nought), moving at `speed`, under `ice` already. */
export const freezeRate = (temp: number, speed: number, ice: number): number =>
  temp >= 0 ? 0 : (FREEZE * -temp * stillOf(speed)) / (1 + ice / INSULATE);
/** Depth of ice a second that thaws at `temp` °C (above nought), water moving under it at `speed`. */
export const thawRate = (temp: number, speed: number): number =>
  temp <= 0 ? 0 : MELT * temp * (1 + speed / V_STILL);

/** The ice the picture shows as thick as it gets: sixteen steps of thickness reach it, the thin ones closest together. */
export const ICE_FULL = 0.6;
/**
 * DRIFT. Ice thinner than `LOCK` goes with the water under it: of what leaves a column, the same share of its ice
 * as of its water, less the nearer it is to `LOCK` — and none into a column whose own ice has locked, so floes
 * stop against a sheet and pile there. Thicker, and it is a sheet, and stays. Nothing goes over a lip.
 */
export const LOCK = 0.15;
export const driftOf = (ice: number): number => (ice >= LOCK ? 0 : ice <= 0 ? 1 : 1 - ice / LOCK);
/** The ice that goes with `move` of water (≥ 0) out of a column `depth` deep holding `ice`, into one holding `into`. */
export const iceCarried = (move: number, ice: number, depth: number, into: number): number =>
  (ice > 0 && depth > 0 ? Math.fround(ice * Math.min(1, move / depth) * driftOf(ice) * driftOf(into)) : 0);
/**
 * WATER POURED ON THIN ICE BREAKS THROUGH IT: what arrives on a column from above — over a fall, out of a pipe, off
 * a brush — where the ice is less than a sheet (under `LOCK`) opens it, `ICE_BREAK` of it for each part of water
 * that came, back to water, and joins the water under it.
 */
export const ICE_BREAK = 2;
export const iceBroken = (came: number, ice: number): number => (came > 0 && ice > 0 ? Math.min(ice, came * ICE_BREAK) : 0);
/**
 * ON A SHEET IT LIES ON TOP. A column under ice `LOCK` thick or more keeps what arrives from above as `over`: water
 * on the ice, the third part of what a column holds (`depth` under the ice, `ice`, `over` on it). It does not load
 * the sheet — the water under goes by the ground, itself and its ice, as ever — and it RUNS ACROSS THE ICE as a
 * film with no way of its own: from the higher top to the lower by how deep it lies and how far the step
 * (`FILM_RUN`), never more than a quarter of what can move by an edge in a step and never past level; less than
 * `FILM_MIN` of it wets the ice and stays. Onto another sheet it is still on top; onto open water or thin ice it
 * joins the water there; over a lip, or once its own ice thins under `LOCK`, it goes through to the water under.
 * BELOW NOUGHT IT FREEZES ON, from above and with nothing over it to slow it; and WHAT ARRIVES WEARS THE ICE it
 * lands on, `WEAR` of it a part — nothing to notice of one pour, and a fall's whole winter through the sheet.
 * ABOVE NOUGHT a sheet melts into it: ponds on the ice, till the sheet thins and lets them through.
 */
export const FILM_MIN = 0.012, FILM_RUN = 30, WEAR = 0.02;
/** The share of a sheet's melt that comes off its top and lies on it; the rest goes off its underside into the water. A third: enough to run into the hollows and stand there as ponds, and not a flood over the whole of it. */
export const POND_SHARE = 0.3;
/** What freezes onto a sheet from the water on it, a second: the still water's rate, and next to none of it where the film is running (`run`, what it gains or loses a second) — a fall's foot does not freeze over, a puddle does. */
export const FILM_STILL = 0.05;
/** How many times faster than still open water: it lies on ice that is itself below nought, and freezes from under as well as from over. */
export const FILM_COLD = 3;
export const filmFreeze = (temp: number, run: number): number => (temp < 0 ? (FILM_COLD * FREEZE * -temp) / (1 + (run / FILM_STILL) * (run / FILM_STILL)) : 0);
/** What a film `over` deep moves in `dt` seconds from a top `from` to a top `to`, by one edge. */
export const filmMoved = (over: number, from: number, to: number, dt: number): number => {
  const can = over - FILM_MIN, drop = from - to;
  if (!(can > 0) || !(drop > 0)) return 0;
  return Math.fround(Math.min(can * 0.25, drop * 0.25, FILM_RUN * over * drop * dt));
};
/**
 * A SHEET IS STIFF. The water under it still moves — a wave goes under ice as it goes anywhere — but the sheet
 * does not show it: what is drawn of a column's ice follows its level at no more than `SHEET_RATE` a second once
 * the ice is `LOCK` thick (a skin still rides every ripple), so a sheet rises with a filling lake and does not
 * heave with what passes under it. The picture's alone: the water is where the solver has it.
 * @see gpu/state setDepth, gpu/apply
 */
export const SHEET_RATE = 0.03;
export const stiffOf = (ice: number): number => Math.max(0, Math.min(1, (ice - SKIN) / (LOCK - SKIN)));
/** Ice a boat does not break: over this much of it a tile is shut to the river's traffic, and a boat in it is held where it lies. */
export const ICE_SHIP = 0.15;
/** How thick `ice` is as one of sixteen steps, for the byte the picture reads beside the material. @see gpu/matpack */
export const iceStep = (ice: number): number => Math.round(15 * Math.sqrt(Math.max(0, Math.min(1, ice / ICE_FULL))));
/** A material and its ice's step in one byte: the material below, the ice above. */
export const iceByte = (material: number, ice: number): number => (material & 15) | (iceStep(ice) << 4);

/**
 * ICE LEFT STANDING THROUGH A STRETCH NOBODY WATCHED — a map saved and opened later: `ice` taken through `temps`
 * (°C, one each `dt` seconds) as still water's is, growing below nought (slower the thicker, by `insulate`; never
 * over `most`) and going above it. Pure. @see freezeRate, thawRate
 */
export function iceAfter(ice: number, temps: readonly number[], dt: number, freeze = FREEZE, melt = MELT, insulate = INSULATE, most = Infinity): number {
  let v = ice;
  for (const t of temps) {
    if (t < 0) v = Math.min(most, v + ((freeze * -t) / (1 + v / insulate)) * dt);
    else if (t > 0) v = Math.max(0, v - melt * t * dt);
  }
  return v;
}
