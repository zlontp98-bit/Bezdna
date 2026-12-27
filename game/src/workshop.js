import { BARRELS, RUIN_BARRELS } from './valley-plan.js';
// Правила мастерской. Изучение оплачивается один раз и только Глубом, изготовление — за каждый предмет.
// Изучать нужно только взрывчатку и рюкзак (27.12, по просьбе Андрюхи), остальные рецепты открыты сразу.
export const STUDIES = {
  charge: { level: 1, cost: { glub: 40 } },
  backpack: { level: 1, cost: { glub: 25 } },
};
// Паутина изучения: в центре верстак, от него ветки. Место в процентах окна, from — от чего тянется нить.
// Изучить можно то, у чего открыт хотя бы один сосед ближе к центру.
export const WEB = {
  spear: { at: [50, 13], from: [] },
  axe: { at: [35, 33], from: [] },
  hammer: { at: [65, 33], from: [] },
  stash: { at: [78, 50], from: [] },
  furnace: { at: [65, 67], from: [] },
  bedroll: { at: [50, 87], from: [] },
  campfire: { at: [35, 67], from: [] },
  pickaxe: { at: [22, 15], from: ['axe'] },
  door: { at: [78, 15], from: ['hammer'] },
  bars: { at: [91, 33], from: ['door'] },
  gear: { at: [78, 85], from: ['furnace'] },
  ration: { at: [22, 85], from: ['campfire'] },
  charge: { at: [9, 50], from: ['pickaxe', 'ration'] },
  backpack: { at: [91, 67], from: ['stash'] },
};
export const opened = (id, known) => !Object.hasOwn(STUDIES, id) || known.includes(id);
export const reachable = (id, known) => !WEB[id].from.length || WEB[id].from.some((q) => opened(q, known));
export const RECYCLE = {
  coil: { glub: 3 }, // катушек больше нет, но оставшиеся со старых сохранений можно разобрать
  gear: { glub: 5, stone: 2 },
};
export function yieldFor(item, level) {
  const reward = RECYCLE[item];
  if (!Object.hasOwn(RECYCLE, item)) return null;
  return level === 2 && reward.glub ? { ...reward, glub: reward.glub + 1 } : reward;
}
export function workshopLevel(built, now, durations) {
  for (const [level, building] of [[2, 'hall'], [1, 'house']]) {
    if (built[building] !== undefined) return now - built[building] >= durations[building].ms ? level : 0;
  }
  return 0;
}

// Номера бочек постоянны: сначала храм и полки гор, потом мини-данжи.
export const SITES = [...BARRELS, ...RUIN_BARRELS];
export const CONTRACT = { log: 12, stone: 8 };
export const RESPAWN_MS = 240000;
// сколько разных бочек открыли сами игроки, без ботов
export const openedSites = (salvage) => Object.values(salvage.sites).filter((s) => !s.bot).length;
export const KEY_CHANCE = 0.12;   // ключ храма (temple.js)
export function salvageLoot(index, roll, luck = 1) {
  const kind = SITES[index][2];
  const loot = { glub: 5 + kind * 2, metal: 2 + kind };
  if (kind === 2) loot[roll < 0.5 ? 'gear' : 'ration'] = 1;
  else if (roll < 0.35) loot.berry = 3;
  else if (roll < 0.75) loot[kind ? 'shroom' : 'log'] = 2;
  if (luck < KEY_CHANCE) loot.temple_key = 1;
  return loot;
}
