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
export const FREEZE = 8e-4;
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
/**
 * THE COLDER, THE FASTER WATER MAY RUN AND STILL FREEZE: the speed that halves it is `V_STILL` at nought and as much
 * again for every `COLD_STILLS` degrees below. Tuned to the winters there are (about three below, seven at their
 * worst; @see water/ice-year.test): a pond is covered in December, a slow river with it, a river's middle in the
 * depth of January and not before, and fast water — a race, the head of a fall — never.
 */
export const COLD_STILLS = 4;
/** How still water moving at `speed` is at `temp` °C, 1 (standing) down toward 0. */
export const stillOf = (speed: number, temp = 0): number => {
  const r = speed / (V_STILL * (1 + (temp < 0 ? -temp : 0) / COLD_STILLS));
  return 1 / (1 + r * r);
};
/** Depth a second that freezes at `temp` °C (below nought), moving at `speed`, under `ice` already. */
export const freezeRate = (temp: number, speed: number, ice: number): number =>
  temp >= 0 ? 0 : (FREEZE * -temp * stillOf(speed, temp)) / (1 + ice / INSULATE);
/**
 * A THAW IS NOT EVEN. Ice that went everywhere at one rate went by the lake's bed — a tile of it at a time, in
 * squares, each tile's ice as thick as its neighbours' and gone on the same step. So how fast a column's ice goes
 * is `thawPatch` of where it is: a slow noise over the map with a finer one on it, fixed to the map, from two
 * fifths of the rate to eight — and a sheet rots in holes that open and spread, and is last ice in the places
 * between. Whole numbers and a hash of them, so the host's and the device's are the same number. @see gpu/state
 */
export const PATCH_BROAD = 7, PATCH_FINE = 3;
const patchHash = (x: number, y: number, salt: number): number => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
const patchNoise = (x: number, y: number, period: number, salt: number): number => {
  const i = Math.floor(x / period), j = Math.floor(y / period), u = ((x - i * period) + 0.5) / period, v = ((y - j * period) + 0.5) / period;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const top = patchHash(i, j, salt) * (1 - a) + patchHash(i + 1, j, salt) * a, low = patchHash(i, j + 1, salt) * (1 - a) + patchHash(i + 1, j + 1, salt) * a;
  return top * (1 - b) + low * b;
};
/** What a column's thaw is multiplied by, where it is (columns): about one over the map, 0.4 to 1.6. */
export const thawPatch = (x: number, y: number): number => Math.fround(0.4 + 1.2 * (0.65 * patchNoise(x, y, PATCH_BROAD, 11) + 0.35 * patchNoise(x, y, PATCH_FINE, 29)));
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
export const LOCK = 0.1;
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
 * A SHEET IS THE FLOOR. Once a column's ice is `LOCK` thick the water that was under it is parked — still, the
 * sheet's and not the solver's (@see ColumnField.under) — and the column's `depth` is the water ON the ice, which
 * the solver runs exactly as it runs water over ground: the same flow, the same waves and foam, the same falls,
 * its floor the ground, what is parked and the ice together. So what comes down on a sheet runs across it, a river
 * that reaches a frozen lake runs over it, and the sheet itself does not move. WHAT FALLS ON IT WEARS THE ICE it lands on,
 * `WEAR` of it a part — a fall's, kept up, through the sheet in time; what is poured on it, or let out of a pipe,
 * or rains, wears nothing, however much of it there is; thinned
 * under `LOCK` the sheet floats again and what was parked is its water. BELOW NOUGHT what lies on a sheet freezes
 * onto it, `FILM_COLD` times as fast as open water (it has cold under it as well as over it) and next to none of it
 * where it is running; ABOVE NOUGHT a sheet melts from its top into ponds on itself, `POND_SHARE` of the melt, and
 * from under.
 */
export const WEAR = 0.02;
/**
 * UNDER A SHEET THE WATER STILL RUNS. What is parked under one sheet goes to what is parked under the next, and
 * in and out at the ice's edge to the water beside it, by the levels (a sheet floats on what is under it: its
 * level is the ground, that water and the ice) — with no way of its own, a slow steady going, as water under ice
 * goes: `UNDER_RUN` by what there is and how far the step, never more than a quarter of it by an edge in a step
 * and never past level. So a frozen river is frozen, and runs; and nothing climbs onto the ice that can go under.
 * Not over a lip. A sheet's underside grows down into its water only to `UNDER_KEEP` of it: a river frozen over
 * keeps a way under.
 */
export const UNDER_RUN = 40, UNDER_KEEP = 0.15;
export const underMoved = (amount: number, from: number, to: number, dt: number): number => {
  const drop = from - to;
  if (!(amount > 0) || !(drop > 0)) return 0;
  return Math.fround(Math.min(amount * 0.25, drop * 0.25, UNDER_RUN * amount * drop * dt));
};
export const FILM_COLD = 3;
/** The share of a sheet's melt that comes off its top and lies on it; the rest goes off its underside into the water. A third: enough to stand in the hollows as ponds, and not a flood over the whole of it. */
export const POND_SHARE = 0.3;
/**
 * ON SNOW, AND ON GROUND FROZEN HARD, shallow water freezes as fast as water on ice does: what is poured or falls
 * or runs out onto a winter's ground has cold under it as well as over it. By how shallow it lies (none of it at
 * `SNOW_DEEP` and deeper: a pond's worth is not chilled by its bed) and how much snow lies there, or how hard the
 * frost is where none does. What a slot's freezing is multiplied by; one where it does not apply.
 */
export const SNOW_DEEP = 0.5;
export const onSnow = (depth: number, snow: number, temp: number): number => {
  if (!(depth < SNOW_DEEP) || !(temp < 0)) return 1;
  const cold = Math.max(snow, Math.min(1, -temp / 8));
  return 1 + (FILM_COLD - 1) * (1 - depth / SNOW_DEEP) * Math.max(0, Math.min(1, cold));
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
