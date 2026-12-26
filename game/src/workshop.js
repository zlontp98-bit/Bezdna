import { BARRELS as SITES } from './valley-plan.js';
// Правила мастерской. Изучение оплачивается один раз и только Глубом и деревом, изготовление — за каждый предмет.
export const STUDIES = {
  ration: {
    level: 1, cost: { glub: 4, log: 4 },
    name: 'Походный паёк', tip: 'Рецепт из ягод и грибов. Восстанавливает 35 здоровья и 60 сил.',
    cat: 'food', recipe: { berry: 2, shroom: 1 },
  },
  gear: {
    level: 1, cost: { glub: 9, log: 6 },
    name: 'Шестерёнка', tip: 'Рецепт из Глуба и камня. Пригодится для постройки зала гильдии.',
    cat: 'parts', recipe: { glub: 6, stone: 3 },
  },
  grip: {
    level: 1, cost: { glub: 16 },
    name: 'Усиленный хват', tip: 'Лазание всегда отнимает на 15% меньше сил.',
  },
  landing: {
    level: 2, cost: { glub: 20 },
    name: 'Мягкая посадка', tip: 'При падении на скалы теряешь на 30% меньше здоровья.',
  },
};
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

export { SITES };
export const CONTRACT = { log: 12, stone: 8 };
export const RESPAWN_MS = 240000;
// сколько разных бочек открыли сами игроки, без ботов
export const openedSites = (salvage) => Object.values(salvage.sites).filter((s) => !s.bot).length;
export function salvageLoot(index, roll) {
  const kind = SITES[index][2];
  const loot = { glub: 5 + kind * 2 };
  if (kind === 2) loot[roll < 0.5 ? 'gear' : 'ration'] = 1;
  else if (roll < 0.35) loot.berry = 3;
  else if (roll < 0.75) loot[kind ? 'shroom' : 'log'] = 2;
  return loot;
}
