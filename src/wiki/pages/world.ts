/**
 * THE WIKI'S PAGES: the world — the year and its seasons, the weather and what it does to the town, ice on the
 * water and in the pipes, day and night, and what grows. Read from the calendar, the weather, the daylight, the ice
 * and the vegetation modules, and the figures sampled from the weather itself, so a retuned winter retunes these.
 * @see world/calendar, world/weather, world/daylight, fluid/ice, world/vegetation
 */
import { BOILER_UPKEEP, BOILER_UPKEEP_FLOOR, COLD_WORK, HEAT_REACH, PLOUGH_REACH, SNOW_SLOW } from "../../world/winter";
import { CLIMATE_REPAIRS, fellCost, plantCost, timberValue } from "../../game/vegetation-cost";
import { seasonsOn as seasonsSetOn, useCalendarStore } from "../../state/calendar.store";
import { useGlobalSettingsStore } from "../../state/global-settings.store";
import { MOOD, GREEN_AT, GREEN_REACH } from "../../world/agents/mood-rules";
import { DAYS_PER_SEASON, SEASONS, YEAR_SECONDS, dayOf, seasonOf, yearOf, type Season } from "../../world/calendar";
import { DAY_SECONDS, DAY_SWING, NIGHT_DARK, busyness, darkness, dayPhase, isDaytime, seasonPhase } from "../../world/daylight";
import type { Grid } from "../../world/grid";
import {
  EVAPORATE, FRONT_SPEED, RAIN_DEPTH, SPELLS, coolingThirst, floodOdds, groundAt, roadGrip, weatherAt, weatherMood, type Lying, type WeatherKind,
} from "../../world/weather";
import {
  COLD_STILLS, FILM_COLD, ICE_BREAK, ICE_SHIP, INSULATE, LOCK, MELT, POND_SHARE, SKIN, UNDER_KEEP, V_STILL, WEAR as ICE_WEAR, freezeRate, thawRate,
} from "../../fluid/ice";
import { AWAY_LOOK } from "../../world/water/ice";
import { PIPE_SHUT } from "../../world/water/mains";
import { HARVEST_AT } from "../../world/vegetation/crops";
import { COVER, FARM_REACH } from "../../world/vegetation/fields";
import { GROW_YEARS, ROT, BURNT, SCRUB_UP, SEED, THICKEN, VEG_DT } from "../../world/vegetation/step";
import { DIES, HURT, RECOVER, SICK, THIN } from "../../world/vegetation/stress";
import { PLANTINGS, type Planting } from "../../world/vegetation/tend";
import { HEAL, WEAR } from "../../world/vegetation/wear";
import { CATCHES, SPREAD, burnTime, fuelOf } from "../../world/vegetation/wildfire";
import { WILDFIRE_AFTER, WILDFIRE_AFTER_MS } from "../../world/events/defs/wildfire";
import { MORALE_SECONDS } from "../../game/morale";
import { merged, type Block, type Page } from "../model";
import { and, money, pct, round, safe, secs, slabs, time, times } from "../fmt";

// ─── The year, sampled ─────────────────────────────────────────────────────

const SEASON_NAME: Record<Season, string> = { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" };
const KINDS: readonly WeatherKind[] = ["dry", "showers", "rain", "storm", "frost", "snow"];
const KIND_NAME: Record<WeatherKind, string> = { dry: "Dry", showers: "Showers", rain: "Rain", storm: "Storm", frost: "Frost", snow: "Snow" };
/** Years the figures are sampled over, a sample a calendar day. */
const SAMPLE_YEARS = 4;
const PER_YEAR = SEASONS.length * DAYS_PER_SEASON;

type SeasonStats = {
  temp: { mean: number; low: number; high: number };
  kinds: Record<WeatherKind, number>;
  snowLying: number;
  grip: { mean: number; low: number };
  thirst: { low: number; high: number };
  mood: { grim: number; fair: number; firstSnow: number };
  wet: number;
};
let sampled: Record<Season, SeasonStats> | null = null;

/** THE WEATHER OVER THE FIRST FEW YEARS, a sample a calendar day: what each season is like, as the game's own weather has it. */
function yearStats(): Record<Season, SeasonStats> {
  if (sampled) return sampled;
  const out = {} as Record<Season, SeasonStats>;
  for (const s of SEASONS) {
    out[s] = {
      temp: { mean: 0, low: Infinity, high: -Infinity }, kinds: { dry: 0, showers: 0, rain: 0, storm: 0, frost: 0, snow: 0 },
      snowLying: 0, grip: { mean: 0, low: Infinity }, thirst: { low: Infinity, high: -Infinity }, mood: { grim: 0, fair: 0, firstSnow: 0 }, wet: 0,
    };
  }
  const n: Record<Season, number> = { spring: 0, summer: 0, autumn: 0, winter: 0 };
  for (let k = 0; k < SAMPLE_YEARS * PER_YEAR; k++) {
    const t = (k + 0.5) / PER_YEAR, s = seasonOf(t), o = out[s], w = weatherAt(t), lying: Lying = groundAt(t);
    n[s]++;
    o.temp.mean += w.temp; o.temp.low = Math.min(o.temp.low, w.temp); o.temp.high = Math.max(o.temp.high, w.temp);
    o.kinds[w.kind]++;
    if (lying.snow > 0.2) o.snowLying++;
    const g = roadGrip(t, lying);
    o.grip.mean += g; o.grip.low = Math.min(o.grip.low, g);
    const th = coolingThirst(t);
    o.thirst.low = Math.min(o.thirst.low, th); o.thirst.high = Math.max(o.thirst.high, th);
    const m = weatherMood(t, lying);
    if (m) o.mood[m]++;
    o.wet += lying.wet;
  }
  for (const s of SEASONS) {
    const o = out[s], c = n[s] || 1;
    o.temp.mean /= c; o.grip.mean /= c; o.wet /= c; o.snowLying /= c;
    for (const k of KINDS) o.kinds[k] /= c;
    o.mood.grim /= c; o.mood.fair /= c; o.mood.firstSnow /= c;
  }
  sampled = out;
  return out;
}

/** A mood's points, signed with a true minus. */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
/** A warmth as the season chip says it. */
const deg = (t: number) => { const r = Math.round(t); return `${r < 0 ? "−" : ""}${Math.abs(r)}°C`; };
/** The most common weathers of a season, said as shares. */
const commonest = (k: Record<WeatherKind, number>) => KINDS.filter((x) => k[x] >= 0.02).sort((a, b) => k[b] - k[a]).map((x) => `${KIND_NAME[x].toLowerCase()} ${pct(k[x])}`);

/** How far into the year each season starts and ends, in play. */
const SEASON_SECONDS = YEAR_SECONDS / SEASONS.length;
/** A calendar day, seconds of play. */
const CAL_DAY = SEASON_SECONDS / DAYS_PER_SEASON;

/** The calendar now, or null where it cannot be read. */
const calendarNow = () => safe(() => useCalendarStore.getState().now(), null as number | null);
// (The setting, not the clock: the wiki holds a pause while it is open, and a pause stops the clock too.)
const seasonsOn = () => safe(() => seasonsSetOn(useCalendarStore.getState()), true);

/** Still water at `temp` °C (moving at `speed`): seconds until its ice is `target` thick, or null past an hour of play. */
function freezeTime(target: number, temp: number, speed = 0): number | null {
  let ice = 0;
  for (let s = 1; s <= 3600 * 4; s++) {
    ice += freezeRate(temp, speed, ice);
    if (ice >= target) return s;
  }
  return null;
}

/** A felling or planting price, at the company's income now (floors with none). */
const plantPrice = (p: Planting) => safe(() => money(plantCost(p, 1)), "—");
const PLANT_NAME: Record<Planting, string> = { woods: "Wood", row: "Row of trees", hedge: "Hedge", bed: "Flower bed" };

/** A cover's fuel, read off the wildfire's own table with a one-cell grid. */
const fuel = (cover: number, density = 0) => safe(() => fuelOf({ veg: { cover: Uint8Array.of(cover), density: Uint8Array.of(density) } } as unknown as Grid, 0), 0);

// ─── The pages ────────────────────────────────────────────────────────────

export const WORLD_PAGES: Page[] = [
  merged({
    id: "seasons", title: "Seasons", section: "world",
    summary: "A year an hour: spring flowers, summer storms, autumn rain, winter snow and ice.",
    aliases: ["season", "spring", "summer", "autumn", "winter", "year", "temperature", "warmth"],
    hints: ["season"],
    see: ["weather", "ice", "night", "vegetation", "farms", "offline"],
    body: () => {
      const st = yearStats();
      const t = calendarNow();
      const w = t === null ? null : safe(() => weatherAt(t), null);
      return [
        { p: `The season chip, top right, shows the date ("Spring 12"); hover for the year. The calendar runs on play time, and every company begins on the first of spring, once its map is up.` },
        { stats: [
          ["Year", `**${secs(YEAR_SECONDS)}**, ${PER_YEAR} days`],
          ["Season", `**${secs(SEASON_SECONDS)}**, ${DAYS_PER_SEASON} days`],
          ["Calendar day", `**${secs(CAL_DAY)}**`],
          ["Seasons", seasonsOn() ? "**On**" : "**Off**: the year is paused"],
          ...(t !== null ? [["Today", `**${SEASON_NAME[seasonOf(t)]} ${dayOf(t)}**, year ${yearOf(t)}`] as const] : []),
          ...(w ? [["Temperature", `**${deg(w.temp)}**${w.temp < 0 ? ", freezing" : ""}`] as const, ["Weather", `**${KIND_NAME[w.kind]}**`] as const] : []),
        ] },
        { list: [
          `A calendar day is shorter than a turn of [[night|day and night]] (**${secs(DAY_SECONDS)}**), so the sun goes round **${round(YEAR_SECONDS / DAY_SECONDS)}** times a year. An event "for a day" means a day and night: **${secs(MORALE_SECONDS)}**.`,
          "When you return, the calendar catches up by the time your [[offline|offline earnings]] cover, up to the same cap. Weather, snow and [[ice]] catch up with it.",
        ] },
        { h: "Each season" },
        { p: `Sampled from the game's weather over the first ${SAMPLE_YEARS} years. Years differ, but a given date always has the same weather.` },
        { table: { head: ["Season", "Starts", "Temperature", "Weather", "Snow lying"], rows: SEASONS.map((s, i) => [
          `**${SEASON_NAME[s]}**`, `${secs(i * SEASON_SECONDS)} in`,
          `${deg(st[s].temp.mean)} (${deg(st[s].temp.low)} to ${deg(st[s].temp.high)})`,
          and(commonest(st[s].kinds)), pct(st[s].snowLying),
        ]) } },
        { list: [
          "**Spring**: fresh green, wild flowers and quick showers.",
          "**Summer**: the warmest. Grass dries to straw, rain comes as thunderstorms, and woods far from water can dry out enough for a [[event-wildfire|wildfire]].",
          "**Autumn**: the wettest, with long rain and morning fog. Leaves turn and fall.",
          `**Winter**: snow often lies all season. Still water [[ice|freezes]], exposed pipes can freeze shut, roads lose [[weather|grip]] and buildings need [[heating]].`,
        ] },
        { h: "Effects on play" },
        { list: [
          `[[home-mood|Home mood]]: **${signed(MOOD.grimWeather)}** in storms or sodden weather, **+${MOOD.fairWeather}** on a fine mild day, **+${MOOD.firstSnow}** for the first snow.`,
          `[[cooling]]: the AI's machines need ${times(st.winter.thirst.low)} their usual water in winter, up to ${times(st.summer.thirst.high)} on the hottest summer days.`,
          `[[traffic]]: snow and heavy rain slow the roads, down to ${times(Math.min(...SEASONS.map((s) => st[s].grip.low)))} speed.`,
          "[[event-river-flood|Floods]] are likelier after wet spells, mostly in autumn and early winter.",
          `[[farms|Crops]] are harvested ${and(HARVEST_AT.map((h, i) => `in ${SEASON_NAME[SEASONS[i]].toLowerCase()} (${pct(h)} through the year)`))}.`,
          "[[ice]] closes lakes, ponds and slow rivers to [[boats]] in winter, until the spring thaw.",
          `[[heating|Heating]]: below freezing, homes without a boiler house nearby lose **${-MOOD.cold}** mood and cold workplaces lose **${pct(COLD_WORK)}** of their staff.`,
          `[[heating|Snow on roads]] slows commutes by up to **${pct(SNOW_SLOW)}**, except near a gritting depot.`,
        ] },
        { note: "The **Seasons** switch in [[settings]] pauses the year: no weather, freezing, heating, thawing or growth until you turn it back on. Farms still harvest, once a season's length.", tone: "tip" },
      ];
    },
  }, [{ id: "calendar", title: "The calendar", section: "world", summary: "", aliases: ["date", "day", "clock", "time"], body: () => [] }]),
  {
    id: "weather", title: "Weather", section: "world",
    summary: "Dry spells, showers, rain, storms, frost and snow: they affect mood, roads, cooling and floods.",
    aliases: ["rain", "storm", "snow", "frost", "showers", "dry", "wind", "fog", "grip", "thirst"],
    see: ["seasons", "ice", "home-mood", "traffic", "cooling", "event-river-flood", "sewers", "vegetation"],
    body: () => {
      const st = yearStats();
      const t = calendarNow();
      const now = t === null ? null : safe(() => { const lying = groundAt(t); return { w: weatherAt(t), lying, mood: weatherMood(t, lying), grip: roadGrip(t, lying), thirst: coolingThirst(t), flood: floodOdds(lying) }; }, null);
      const wetSpell = YEAR_SECONDS / SPELLS;
      const front = (100 / FRONT_SPEED) * YEAR_SECONDS;
      return [
        { p: `Wet spells come about **${SPELLS}** times a year, one every **${secs(wetSpell)}** or so. Summer rain comes in storms; autumn and early winter are wettest.` },
        { table: { head: ["Kind", "What it is", ...SEASONS.map((s) => SEASON_NAME[s])], rows: [
          ["**Dry**", "Nothing falling, above freezing", ...SEASONS.map((s) => pct(st[s].kinds.dry))],
          ["**Showers**", "Light rain", ...SEASONS.map((s) => pct(st[s].kinds.showers))],
          ["**Rain**", "Steady rain", ...SEASONS.map((s) => pct(st[s].kinds.rain))],
          ["**Storm**", "Heavy, warm rain", ...SEASONS.map((s) => pct(st[s].kinds.storm))],
          ["**Frost**", "Nothing falling, below freezing", ...SEASONS.map((s) => pct(st[s].kinds.frost))],
          ["**Snow**", "Below freezing; sleet just above", ...SEASONS.map((s) => pct(st[s].kinds.snow))],
        ] } },
        { p: `Share of days in each season, over the first ${SAMPLE_YEARS} years.` },
        ...(now ? [{ h: "On your map now" } as Block, { stats: [
          ["Weather", `**${KIND_NAME[now.w.kind]}**, ${deg(now.w.temp)}`],
          ["Home mood", now.mood === "grim" ? `**${signed(MOOD.grimWeather)}** (grim)` : now.mood === "fair" ? `**+${MOOD.fairWeather}** (fine)` : now.mood === "firstSnow" ? `**+${MOOD.firstSnow}** (first snow)` : "no effect"],
          ["Road grip", `**${times(now.grip)}** speed`],
          ["Cooling water", `**${times(now.thirst)}**`],
          ["Flood odds", `**${times(now.flood)}**`],
        ] as const } as Block] : []),
        { h: "Effects on the town" },
        { p: "Weather only has an effect while the season chip shows, top right." },
        { table: { head: ["Effect", "Cause", "Range"], rows: [
          ["[[home-mood|Home mood]]", `Grim (a storm, or rain on sodden ground): **${signed(MOOD.grimWeather)}**. Fine (dry, mild, no snow): **+${MOOD.fairWeather}**. First snow: **+${MOOD.firstSnow}**.`, `${signed(MOOD.grimWeather)} to +${MOOD.firstSnow}`],
          ["[[traffic|Road grip]]", "Snow, hard rain and storms slow road traffic.", `${times(Math.min(...SEASONS.map((s) => st[s].grip.low)))} to ${times(1)}`],
          ["[[cooling|The AI's thirst]]", "Less water in the cold, more in the heat.", `${times(Math.min(...SEASONS.map((s) => st[s].thirst.low)))} to ${times(Math.max(...SEASONS.map((s) => st[s].thirst.high)))}`],
          ["[[event-river-flood|Flood odds]]", "The wetter the ground, the likelier a flood.", `${times(floodOdds({ snow: 0, wet: 0, melt: 0, frost: 0 }))} to ${times(floodOdds({ snow: 0, wet: 1, melt: 0, frost: 0 }))}`],
          ["[[heating|Heating]]", "Below freezing, buildings away from a boiler house go cold.", `${signed(MOOD.cold)} mood, ${pct(COLD_WORK)} off work`],
          ["[[heating|Snowy roads]]", "Lying snow slows commutes, except near a gritting depot.", `up to ${pct(SNOW_SLOW)} slower`],
          ["[[vegetation|Woods]]", "Hot dry summer days stress woods far from water; rain puts out a [[event-wildfire|wildfire]].", "—"],
        ] } },
        { h: "By season" },
        { table: { head: ["Season", "Grim days", "Fine days", "First snow", "Mean grip", "Thirst", "Wet ground"], rows: SEASONS.map((s) => [
          SEASON_NAME[s], pct(st[s].mood.grim), pct(st[s].mood.fair), pct(st[s].mood.firstSnow), times(st[s].grip.mean),
          `${times(st[s].thirst.low)}–${times(st[s].thirst.high)}`, pct(st[s].wet),
        ]) } },
        { h: "Snow, rain and wind" },
        { list: [
          "Snow builds up while it falls in the cold and melts as it warms, faster in rain. Rain and melt wet the ground, which dries faster when warm.",
          `Rain and meltwater run off into the [[water]], more from wet ground and in storms: up to **${slabs(RAIN_DEPTH)}** slabs a tile a year. Standing water evaporates on warm dry days, up to **${slabs(EVAPORATE)}**. A street that floods in storms needs [[storm-drains]].`,
          `Weather blows in from the upwind edge, crossing a hundred tiles in about **${secs(front)}**. Wind is stronger in storms, autumn and winter, and drives a [[event-wildfire|wildfire]].`,
        ] },
      ];
    },
  },
  {
    id: "heating", title: "Heating and gritting", section: "world",
    summary: "Below freezing, buildings need a boiler house nearby. Snow slows the roads except near a gritting depot.",
    aliases: ["boiler", "boiler house", "cold", "no heating", "depot", "gritting depot", "gritter", "plough", "snow on roads", "winter"],
    see: ["seasons", "weather", "home-mood", "traffic"],
    body: () => [
      { p: "Both are in the **Winter** row of the build menu, on maps with weather, from a company's first autumn, or sooner if a frost is near." },
      { h: "Boiler houses" },
      { list: [
        `Below **0°C**, every home and workplace more than **${HEAT_REACH}** tiles from a boiler house is cold. It stays freezing until it is over 1°C.`,
        `A cold home loses **${-MOOD.cold}** [[home-mood|mood]]. A cold workplace loses **${pct(COLD_WORK)}** of the people at its desks.`,
        `A [[water-mains|water main]] wholly within a lit boiler house's **${HEAT_REACH}** tiles doesn't freeze, and thaws if it had.`,
        `A boiler house burns **${pct(BOILER_UPKEEP)}** of income a second (at least ${BOILER_UPKEEP_FLOOR}) while it freezes, and nothing otherwise. If you can't pay, every boiler goes out.`,
      ] },
      { h: "Gritting depots" },
      { list: [
        `Lying snow slows every commute by up to **${pct(SNOW_SLOW)}**, and cars by the [[weather|road grip]].`,
        `Roads within **${PLOUGH_REACH}** tiles of a depot stay clear: homes there commute at full speed, and traffic there keeps its grip.`,
        "While snow lies, each depot sends a gritter round its roads.",
      ] },
    ],
  },
  {
    id: "ice", title: "Ice", section: "world",
    summary: "Still water ices over below freezing. Thick ice stops boats; idle pipes freeze shut.",
    aliases: ["freeze", "frozen", "thaw", "frost", "skating", "pipes frozen", "icebound"],
    see: ["seasons", "weather", "boats", "water-mains", "sewers", "water"],
    body: () => {
      const st = yearStats();
      const cold = Math.min(-1, Math.round(st.winter.temp.mean)), hard = Math.min(cold - 1, Math.round(st.winter.temp.low));
      const mild = Math.max(1, Math.round(st.spring.temp.mean));
      const ft = (target: number, temp: number, speed = 0) => { const s = freezeTime(target, temp, speed); return s === null ? "over 4 hours" : secs(s); };
      const thawSecs = ICE_SHIP / thawRate(mild, 0), thawCold = ICE_SHIP / thawRate(1, 0);
      const t = calendarNow();
      const tempNow = t === null ? null : safe(() => weatherAt(t).temp, null);
      return [
        ...(tempNow !== null ? [{ stats: [["Temperature now", `**${deg(tempNow)}**${tempNow < 0 ? ", freezing" : ", thawing"}`]] as const } as Block] : []),
        { h: "Freezing" },
        { list: [
          "Water freezes where it stands, only **below 0°C**, twice as fast at twice the cold.",
          `**Still water freezes first.** Water moving at ${round(V_STILL)} freezes at half a pond's rate, and the speed that can still freeze doubles every ${COLD_STILLS}°C of frost. Ponds freeze early, the middle of a river only in deep winter, and fast water never.`,
          `**Thick ice insulates.** At ${round(INSULATE)} thick it grows at half the rate, so lakes skin over while shallows freeze to the bed.`,
          `**Snow and frozen ground** freeze shallow water up to ${times(FILM_COLD)} as fast as open water.`,
        ] },
        { table: { head: ["Ice", "Thickness", `At ${deg(cold)} (typical winter)`, `At ${deg(hard)} (coldest)`], rows: [
          ["Skin", round(SKIN), ft(SKIN, cold), ft(SKIN, hard)],
          ["Sheet (stops moving)", round(LOCK), ft(LOCK, cold), ft(LOCK, hard)],
          ["Stops boats", round(ICE_SHIP), ft(ICE_SHIP, cold), ft(ICE_SHIP, hard)],
          [`Stops boats, slow river (${round(V_STILL)})`, round(ICE_SHIP), ft(ICE_SHIP, cold, V_STILL), ft(ICE_SHIP, hard, V_STILL)],
        ] } },
        { p: "Times for open, still water at the average and coldest winter temperatures." },
        { h: "Sheets and floes" },
        { list: [
          `Ice thinner than **${round(LOCK)}** drifts as floes and piles up against sheets. Thicker ice is a fixed sheet.`,
          `Water reaching a sheet runs over the top. Rivers keep flowing slowly underneath; a sheet never takes more than ${pct(1 - UNDER_KEEP)} of the water below it.`,
          `Water poured onto thin ice breaks it: each part of water opens **${ICE_BREAK}** parts of ice. A steady waterfall wears through even a sheet (${pct(ICE_WEAR)} of what lands); rain and pipe outflow don't.`,
        ] },
        { h: "Thawing" },
        { p: `Above 0°C ice thaws, faster when warmer or with water running beneath: ${round(MELT / 1e-3)}×10⁻³ a second per degree for still water. Ice that stops boats goes in about **${secs(thawCold)}** at ${deg(1)}, or **${secs(thawSecs)}** on a mild spring day (${deg(mild)}). The thaw is patchy (${pct(0.4)} to ${pct(1.6)} of the pace), so sheets rot into spreading holes; about ${pct(POND_SHARE)} of the melt pools on top.` },
        { h: "What ice does" },
        { list: [
          `**[[boats|Boats]]**: more than **${round(ICE_SHIP)}** of ice closes a tile to boats and traps any boat there until the thaw. A frozen river can cut a [[seaports|port]] off all winter.`,
          `**[[water-mains|Water mains]]**: still water in them freezes and narrows the pipe, frozen shut at **${pct(PIPE_SHUT)}** of the bore. Steady flow keeps a main clear; one feeding full tanks, or a wide one, ices up. Empty pipes can't freeze.`,
          "**[[sewers|Sewers]]**: buried ones are safe; exposed spans and lift stations can freeze, backing up slop until the thaw.",
          "**Season chip**: the temperature shows in your accent colour below freezing.",
        ] },
        { p: `Ice is saved with the map. When you return, it and the ice in mains and sewers catch up on the weather you missed (up to **${secs(AWAY_LOOK)}**).` },
        { note: "If a main freezes every winter, give it a steady draw or add a second main.", tone: "tip" },
      ];
    },
  },
  {
    id: "night", title: "Day and night", section: "world",
    summary: "The sun goes round every ten minutes; lamps come on at night and roads fill at rush hour.",
    aliases: ["night", "day", "dark", "daylight", "rush hour", "dawn", "dusk", "lights"],
    see: ["seasons", "traffic", "commute", "settings"],
    body: () => {
      const dawnAt = (y: number) => 0.25 + DAY_SWING * Math.cos(2 * Math.PI * (y - 0.875));
      const lightShare = (y: number) => 1 - 2 * dawnAt(y);
      const rush = busyness(8 / 24), mid = busyness(0), noon = busyness(0.5);
      const on = safe(() => useGlobalSettingsStore.getState().dayNight, true);
      const t = calendarNow();
      const phaseNow = t === null ? null : safe(() => seasonPhase(dayPhase(Date.now()), t - Math.floor(t)), null);
      return [
        { p: `The sun goes round every **${secs(DAY_SECONDS)}**. At night the map darkens and the lamps come on; dawn and dusk glow gold. Income doesn't change, only the look and the traffic.` },
        { stats: [
          ["Day", `**${secs(DAY_SECONDS)}**`],
          ["Darkest", `**${pct(NIGHT_DARK)}** at midnight`],
          ["Midsummer daylight", `**${pct(lightShare(0.375))}** (${secs(lightShare(0.375) * DAY_SECONDS)})`],
          ["Midwinter daylight", `**${pct(lightShare(0.875))}** (${secs(lightShare(0.875) * DAY_SECONDS)})`],
          ["Day and night", on ? "**On**" : "**Off**: always noon"],
          ...(phaseNow !== null && on ? [["Now", `**${isDaytime(Date.now()) ? "Day" : "Night"}**, ${pct(darkness(phaseNow) / NIGHT_DARK)} of midnight's dark`] as const] : []),
        ] },
        { p: `The [[seasons]] shift dawn and dusk by up to ${pct(DAY_SWING)} of the day: short days in winter, long in summer.` },
        { h: "Rush hour" },
        { p: "Roads are busiest at the morning and evening rush, when more trips are commutes, and quietest at night." },
        { table: { head: ["Time", "Traffic", "Commutes"], rows: [
          ["Rush hour (8am and 6pm)", times(rush.traffic), pct(rush.commute)],
          ["Noon", times(noon.traffic), pct(noon.commute)],
          ["Midnight", times(mid.traffic), pct(mid.commute)],
        ] } },
        { p: `Morale "for a day" lasts one of these days: **${secs(MORALE_SECONDS)}**. A [[seasons|calendar]] day is much shorter (${secs(CAL_DAY)}).` },
        { note: "Turn **Day and night** off in [[settings]] for permanent noon and steady traffic.", tone: "tip" },
      ];
    },
  },
  {
    id: "vegetation", title: "Trees and woods", section: "world",
    summary: "Woods grow, spread, sicken and burn. You can fell them or plant your own.",
    aliases: ["trees", "woods", "forest", "plant", "planting", "fell", "felling", "timber", "hedge", "reeds", "scrub", "wildfire risk", "greenery", "desire path"],
    see: ["tool-plant", "event-wildfire", "home-mood", "farms", "seasons"],
    body: () => {
      const grow = secs(GROW_YEARS * YEAR_SECONDS);
      const step = secs(VEG_DT * YEAR_SECONDS);
      const yr = (rate: number) => secs(YEAR_SECONDS / rate);
      const cov: [string, number][] = [
        ["Thick wood (3 trees a cell)", fuel(COVER.wood, 3)], ["Thin wood (1 tree a cell)", fuel(COVER.wood, 1)], ["Scrub", fuel(COVER.scrub)], ["Meadow and heath", fuel(COVER.meadow)],
        ["Hedge or row", fuel(COVER.hedge)], ["Crop field", fuel(COVER.field)], ["Flower bed", fuel(COVER.bed)], ["Grass, roads, water", fuel(COVER.grass)],
      ];
      return [
        { p: `Woods, scrub, heath, meadow, reeds and your own planting are all alive. They change with the [[seasons]], a step every ${step}, and catch up while you're away.` },
        { h: "Growth" },
        { list: [
          `A sapling is fully grown in **${GROW_YEARS} years** (**${grow}**).`,
          `Grown woods seed open ground beside them, a cell every ${yr(SEED)}. Grass turns to scrub, scrub to young wood (${yr(SCRUB_UP)}); woods thicken by a tree every ${yr(THICKEN)}.`,
          "Nothing seeds beside roads or buildings, on built or flooded ground, or in open meadows.",
          "Reeds spread along the water's edge and retreat when it drops.",
          `Burnt ground grasses over in about ${yr(BURNT)}; stumps rot in ${yr(ROT)}.`,
          "Deciduous trees change with the [[seasons]]; pines, reeds and heath stay the same.",
        ] },
        { h: "Sickness" },
        { p: `Every plant has a health that drops while something harms it and recovers ${pct(RECOVER)} a year otherwise. Below **${SICK}** of 255 a wood thins (up to ${THIN} trees a year) and dies back to scrub; your planting dies to grass below **${DIES}**.` },
        { table: { head: ["Harm", "Worst loss a year", "Notes"], rows: [
          ["Polluted water ([[pollution]])", pct(HURT.fouled), `reeds only ${pct(HURT.reeds)}`],
          ["Drought, heatwave or hot dry summer", pct(HURT.dry), "worse on high ground; a quarter as bad within two cells of water"],
          ["Floodwater", pct(HURT.flood), "reeds don't mind"],
        ] } },
        { h: "Wildfire risk" },
        { p: `A [[event-wildfire|wildfire]] can only start on open ground away from buildings, where fuel × dryness reaches **${round(CATCHES)}**. Dryness comes from poor health, a [[event-drought|drought]] (in full), a [[event-heatwave|heatwave]] (three quarters) and hot dry summer days. After a drought or heatwave, a wildfire follows ${pct(WILDFIRE_AFTER)} of the time, ${time(WILDFIRE_AFTER_MS)} later, if something can catch.` },
        { table: { head: ["Cover", "Fuel"], rows: cov.map(([n, f]) => [n, round(f, 2)]) } },
        { p: `Fire spreads up to ${round(SPREAD)} cells a second, faster downwind. Each cell burns for ${secs(burnTime(0.25))} to ${secs(burnTime(0.95))}. Roads, paving, water and bare grass stop it, rain puts it out, and buildings beside it burn out (see [[damage]]).` },
        { h: "Felling and planting" },
        { p: `The [[tool-plant|Plant]] tool plants on open ground; fell trees first. Prices scale with income, with a minimum.` },
        { table: { head: ["Planting", "Per cell", "Becomes"], rows: PLANTINGS.map((p) => [
          PLANT_NAME[p], plantPrice(p),
          p === "woods" ? `a wood that thickens and spreads, grown in ${grow}` : p === "row" ? "one tree a cell, grown in " + grow : p === "hedge" ? "a hedge" : "flowers",
        ]) } },
        { list: [
          `Felling a tree costs **${safe(() => money(fellCost(1)), "—")}**; a grown tree's timber sells for up to **${safe(() => money(timberValue(1)), "—")}**, a young one's for less. Scrub and hedges earn nothing.`,
          "Building or laying road on a wood fells it for good. Felled ground stays as stumps for about a year.",
        ] },
        { h: "Greenery and homes" },
        { p: `A home with **${GREEN_AT}** or more cells of trees, hedges or flowers within **${GREEN_REACH}** tiles gets **+${MOOD.green}** [[home-mood|mood]] and counts as quiet, like a park.` },
        { p: `Open ground within ${FARM_REACH} tiles of a [[farms|farm]] is its fields; cleared or burnt ground there goes back to field.` },
        { h: "Worn ground" },
        { p: `Grass wears to earth beside busy roads (${WEAR.wheel} a wheel, ${WEAR.heavy} a heavy vehicle) and along desire paths (${WEAR.across} a crossing). Left alone, it heals ${times(HEAL)} its full wear a year.` },
        { note: `Plant by the river: woods near water feel a drought a quarter as much. The [[project-climatelab|Climate Lab]] makes repairs after a fire ${times(CLIMATE_REPAIRS)} faster.`, tone: "tip" },
      ];
    },
  },
];
