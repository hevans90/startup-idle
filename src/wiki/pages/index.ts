/** EVERY PAGE OF THE WIKI, section by section. @see wiki/model, registry */
import type { Page } from "../model";
import { PEOPLE_PAGES } from "./people";
import { START_PAGES } from "./start";
import { ECONOMY_PAGES } from "./economy";
import { TOWN_PAGES } from "./town";
import { BUILDING_PAGES } from "./buildings";
import { LANDMARK_PAGES } from "./landmarks";
import { WATER_PAGES } from "./water";
import { HARBOUR_PAGES } from "./harbour";
import { WORLD_PAGES } from "./world";
import { EVENT_PAGES } from "./events";
import { AI_PAGES } from "./ai";
import { EXIT_PAGES } from "./exit";
import { META_PAGES } from "./meta";
import { INTERFACE_PAGES } from "./interface";

export const ALL_PAGES: readonly Page[] = [
  ...START_PAGES, ...PEOPLE_PAGES, ...ECONOMY_PAGES, ...TOWN_PAGES, ...BUILDING_PAGES, ...LANDMARK_PAGES, ...WATER_PAGES,
  ...HARBOUR_PAGES, ...WORLD_PAGES, ...EVENT_PAGES, ...AI_PAGES, ...EXIT_PAGES, ...META_PAGES, ...INTERFACE_PAGES,
];
