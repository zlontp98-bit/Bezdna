import { BARRELS, RUIN_BARRELS } from './valley-plan.js';
// Правила мастерской. Изучение оплачивается один раз и только Глубом, изготовление — за каждый предмет.
// Изучают всё сложное (27.12, по просьбе Андрюхи), простое открыто сразу.
export const STUDIES = {
  rod: { level: 1, cost: { glub: 10 } },
  spyglass: { level: 1, cost: { glub: 15 } },
  molotov: { level: 1, cost: { glub: 20 } },
  backpack: { level: 1, cost: { glub: 25 } },
  glider: { level: 1, cost: { glub: 25 } },
  crossbow: { level: 1, cost: { glub: 30 } },
  firebolt: { level: 1, cost: { glub: 25 } },
  zapper: { level: 1, cost: { glub: 35 } },
  gate: { level: 1, cost: { glub: 30 } },
  charge: { level: 1, cost: { glub: 40 } },
  flamer: { level: 1, cost: { glub: 50 } },
};
// Паутина изучения: в центре верстак, от него ветки. Место в процентах окна, from — от чего тянется нить.
// Здесь только то, что нужно изучать: простые вещи и так есть в крафте.
// Изучить можно то, у чего открыт хотя бы один сосед ближе к центру.
export const WEB = {
  rod: { at: [50, 14], from: [] },
  spyglass: { at: [27, 30], from: [] },
  crossbow: { at: [73, 30], from: [] },
  firebolt: { at: [91, 14], from: ['crossbow'] },
  zapper: { at: [91, 32], from: ['crossbow'] },
  molotov: { at: [73, 70], from: [] },
  flamer: { at: [91, 86], from: ['molotov'] },
  gate: { at: [91, 50], from: [] },
  charge: { at: [50, 86], from: [] },
  backpack: { at: [27, 70], from: [] },
  glider: { at: [9, 50], from: [] },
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
