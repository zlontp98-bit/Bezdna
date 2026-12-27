import { BARRELS, RUIN_BARRELS } from './valley-plan.js';
// Правила мастерской. Изучение оплачивается один раз и только Глубом, изготовление — за каждый предмет.
// Изучают всё сложное (27.12, по просьбе Андрюхи), простое открыто сразу.
export const STUDIES = {
  spyglass: { level: 1, cost: { glub: 15 } },
  molotov: { level: 1, cost: { glub: 20 } },
  backpack: { level: 1, cost: { glub: 25 } },
  glider: { level: 1, cost: { glub: 25 } },
  crossbow: { level: 1, cost: { glub: 30 } },
  firebolt: { level: 1, cost: { glub: 25 } },
  charge: { level: 1, cost: { glub: 40 } },
  flamer: { level: 1, cost: { glub: 50 } },
};
// Паутина изучения: в центре верстак, от него ветки. Место в процентах окна, from — от чего тянется нить.
// Изучить можно то, у чего открыт хотя бы один сосед ближе к центру.
export const WEB = {
  hammer: { at: [50, 14], from: [] },
  spear: { at: [36, 30], from: [] },
  axe: { at: [36, 50], from: [] },
  campfire: { at: [36, 70], from: [] },
  bedroll: { at: [50, 86], from: [] },
  furnace: { at: [64, 70], from: [] },
  stash: { at: [64, 50], from: [] },
  door: { at: [64, 14], from: ['hammer'] },
  bars: { at: [78, 14], from: ['door'] },
  pickaxe: { at: [23, 50], from: ['axe'] },
  ration: { at: [36, 90], from: ['campfire'] },
  gear: { at: [78, 86], from: ['furnace'] },
  crossbow: { at: [22, 14], from: ['spear'] },
  firebolt: { at: [8, 14], from: ['crossbow'] },
  charge: { at: [8, 50], from: ['pickaxe'] },
  molotov: { at: [22, 86], from: ['campfire'] },
  flamer: { at: [8, 86], from: ['molotov'] },
  backpack: { at: [80, 50], from: ['stash'] },
  glider: { at: [92, 32], from: ['stash'] },
  spyglass: { at: [92, 69], from: ['gear'] },
};
export const opened = (id, known) => !Object.hasOwn(STUDIES, id) || known.includes(id);
export const reachable = (id, known) => !WEB[id].from.length || WEB[id].from.some((q) => opened(q, known));
export const RECYCLE = {
  coil: { glub: 3 }, // катушек больше нет, но оставшиеся со старых сохранений можно разобрать
  gear: { glub: 4, metal: 1 },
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
