// Что иногда находят в рюкзаках у останков (starter.js) и в тайных комнатах храма (temple-plan.js).
// Зелья лечения попадаются только у останков: сделать или купить их пока нельзя.
export const FINDS = {
  potion: 0.35,                    // зелье в рюкзаке у останков; в первом, у озера, оно есть всегда
  bones: 0.04, temple: 0.2,        // арбалет в рюкзаке у останков и в тайной комнате храма
  bolts: [6, 10],                  // сколько обычных болтов лежит вместе с ним
  hot: 0.1, hotBolts: 3,           // и совсем редко — огненные
};
// Арбалет с болтами или ничего
export function findBow(chance, rnd = Math.random) {
  if (rnd() >= chance) return {};
  const [a, b] = FINDS.bolts;
  return { crossbow: 1, bolt: a + Math.floor(rnd() * (b - a + 1)), ...(rnd() < FINDS.hot ? { firebolt: FINDS.hotBolts } : {}) };
}
