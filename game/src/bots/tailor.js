// Кожаная броня у ботов: шьют из добычи с охоты по рецептам игрока. Что есть при себе, то и надето:
// снимает часть удара (wound в fight.js), видна на боте, а погиб — остаётся в его рюкзаке.
import { RULES } from '../world.js';
import { ARMOR, guardOf, wearCode } from '../armor.js';

const ORDER = ['hide_jacket', 'hide_helmet', 'hide_pants', 'hide_boots'];   // сперва то, что защищает лучше
const has = (b) => Object.keys(ARMOR).filter((id) => b.inv[id] > 0);

export const Tailors = {
  armorOf(b) { return guardOf(has(b)); },
  wears(b) { return wearCode(has(b)); },
  // Сшить следующую вещь. false — пока не из чего. Мирные сперва копят шкуры на планер, рейдеры — на броню
  *tailor(b) {
    if (!(b.T.raid || b.inv.glider) || !this.indoors(b).ok || b.away > this.world.now()) return false;
    const id = ORDER.find((k) => !b.inv[k]);
    if (!id) return false;
    const cost = RULES.recipes[id].cost, short = Object.keys(cost).filter((k) => this.total(b, k) < cost[k]);
    if (!short.length) return yield* this.produce(b, id);
    return short.length === 1 && short[0] === 'cotton' && (yield* this.pluck(b));
  },
};
