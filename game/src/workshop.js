// Правила мастерской. Изучение оплачивается один раз, изготовление — за каждый предмет.
export const STUDIES = {
  ration: {
    level: 1, cost: { glub: 4, berry: 1 },
    name: 'Походный паёк', tip: 'Рецепт из ягод и грибов. Восстанавливает 35 здоровья и 60 сил.',
    recipe: { berry: 2, shroom: 1 },
  },
  gear: {
    level: 1, cost: { glub: 6, coil: 1 },
    name: 'Шестерёнка', tip: 'Рецепт из катушки и камня. Пригодится для постройки зала гильдии.',
    recipe: { coil: 1, stone: 3 },
  },
  grip: {
    level: 1, cost: { glub: 10, coil: 2 },
    name: 'Усиленный хват', tip: 'Лазание всегда отнимает на 15% меньше сил. Работает вместе со смолой.',
  },
  landing: {
    level: 2, cost: { glub: 16, dust: 4 },
    name: 'Мягкая посадка', tip: 'При падении на скалы теряешь на 30% меньше здоровья.',
  },
};
export const RECYCLE = {
  coil: { glub: 3 },
  gear: { glub: 5, stone: 2 },
  rope_coil: { fiber: 2 },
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

// Номер места постоянный, даже если его придётся подвинуть вместе с тропой.
export const SITES = [
  // Дорога от лагеря к спуску и площадка подъёмника
  [107.65, 5.08, 0], [96, 0, 0], [101, 19, 0], [104, -15, 0], [91, -34, 1],
  // Окрестности кольца над шахтой
  [80, 29, 0], [65, 39, 1], [41, 63, 1], [-9, 75, 0], [-60, 44, 1],
  [-74, -12, 0], [-34, -66, 1], [27, -70, 0], [59, -47, 1],
  // Отдельные острова над шахтой, номер острова в STACKS
  [0, 0, 2, 0], [0, 0, 2, 3], [0, 0, 2, 6],
];
export const CONTRACT = { log: 12, stone: 8 };
export const RESPAWN_MS = 240000;
export function salvageLoot(index, roll) {
  const kind = SITES[index][2];
  const loot = { glub: 2 + kind * 2, coil: kind === 2 ? 2 : 1 };
  if (kind === 2) loot[roll < 0.5 ? 'gear' : 'grip_resin'] = 1;
  else if (roll < 0.35) loot[kind ? 'rope_coil' : 'berry'] = kind ? 1 : 3;
  else if (roll < 0.75) loot[kind ? 'shroom' : 'log'] = 2;
  return loot;
}
