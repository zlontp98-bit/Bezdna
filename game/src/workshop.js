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
// Паутина изучения: от верстака тянутся ветки. at — место в процентах окна, from — что изучить перед этим.
// Здесь только то, что нужно изучать: простые вещи и так есть в крафте. Всё оружие — одна ветка от арбалета.
export const HUB = [38, 50];
export const WEB = {
  crossbow: { at: [55, 50], from: [] },
  firebolt: { at: [59, 17], from: ['crossbow'] },
  molotov: { at: [76, 17], from: ['firebolt'] },
  flamer: { at: [93, 17], from: ['molotov'] },
  zapper: { at: [76, 50], from: ['crossbow'] },
  charge: { at: [59, 83], from: ['crossbow'] },
  rod: { at: [22, 17], from: [] },
  spyglass: { at: [7, 17], from: ['rod'] },
  backpack: { at: [22, 50], from: [] },
  glider: { at: [7, 50], from: ['backpack'] },
  gate: { at: [22, 83], from: [] },
};
export const opened = (id, known) => !Object.hasOwn(STUDIES, id) || known.includes(id);
export const reachable = (id, known) => !WEB[id].from.length || WEB[id].from.some((q) => opened(q, known));
// что изучать сейчас на пути к goal: само оно или первая неизученная вещь перед ним
export const nextStudy = (goal, known) => (reachable(goal, known) ? goal : nextStudy(WEB[goal].from[0], known));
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
