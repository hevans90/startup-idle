/**
 * THE WALL'S ACHIEVEMENTS, claimed at the menu: they are earned there, before there is a game to notice — so they
 * are checked there, by what the menu itself keeps, and granted into the same store the game's are. Nothing here
 * needs the game loaded. (The game checks them too, with all the rest: whichever sees it first grants it, once.)
 * @see wallRecord, ACHIEVEMENT_CATALOG
 */
import { ACHIEVEMENT_CATALOG, type AchievementContext, type AchievementDef } from "../game/achievements.catalog";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { wallRecord } from "./breaches";
import { diffsRead, holdsEver, lastWon } from "./seals";

/** The ones the menu can earn: all the wall's, and only those. */
export const WALL_ACHIEVEMENTS: readonly AchievementDef[] = ACHIEVEMENT_CATALOG.filter((a) => a.id.startsWith("wall_"));

/** What the menu knows, as the achievements are asked it: the wall's part of it. */
export function wallContext(): Pick<AchievementContext, "wallBreaches" | "wallReseals" | "wallResealedAll" | "wallAgains" | "sealHolds" | "sealDiffsRead" | "sealLastWon"> {
  const r = wallRecord();
  return { wallBreaches: r.most, wallReseals: r.reseals, wallResealedAll: r.resealedAll, wallAgains: r.agains, sealHolds: holdsEver(), sealDiffsRead: diffsRead(), sealLastWon: lastWon() };
}

/** Grants whichever of the wall's are earned and not yet had; those, for whoever says so. */
export function claimWallAchievements(): AchievementDef[] {
  // (The wall's ask only after the wall.)
  const ctx = wallContext() as AchievementContext, store = useVapeAchievementsStore.getState(), had = new Set(store.unlockedAchievementIds);
  return WALL_ACHIEVEMENTS.filter((a) => !had.has(a.id) && a.check(ctx) && store.recordAchievementUnlock(a.id, a.juiceReward));
}
