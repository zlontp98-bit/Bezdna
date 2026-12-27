import { cookOf, fishOf, total } from './fish.js';

// Добыча с животных (beasts.js): мясо, жареное мясо, кожа и кость. Только данные, без three.js:
// отсюда берут предметы (inventory.js), еда (vitals.js), костёр (storage.js) и боты (bots/hunter.js, bots/fisher.js).
export const MEAT = 'meat', FRIED_MEAT = 'fried_meat', HIDE = 'hide', BONE = 'bone';
const RAW = [1, 8], COOKED = [3, 14];   // здоровья в секунду и секунд, как у рыбы
export const MEAT_ITEMS = {
  [MEAT]: { name: 'Мясо', icon: '🥩', max: 20, art: 'svg', tip: `Добывают охотой на животных. Сырое: +${total(RAW)} здоровья за ${RAW[1]} с. Жареное лечит намного лучше` },
  [FRIED_MEAT]: { name: 'Жареное мясо', icon: '🍖', max: 20, art: 'svg', tip: `Съесть: +${total(COOKED)} здоровья за ${COOKED[1]} с, лечит даже в драке` },
  [HIDE]: { name: 'Кожа', icon: '🟫', max: 200, art: 'svg', tip: 'Плотная шкура. Снимают с убитых животных' },
  [BONE]: { name: 'Кость', icon: '🦴', max: 200, art: 'svg', tip: 'Крепкая кость. Больше всего костей у долгонога' },
};
export const MEAT_FOOD = { [MEAT]: { hp: 0, st: 0, fx: RAW }, [FRIED_MEAT]: { hp: 0, st: 0, fx: COOKED } };
// Что жарят на костре и что получится: рыба или мясо. null — жарить нечего
export const cooks = (id) => (id === MEAT ? FRIED_MEAT : cookOf(id));
export const edible = (id) => id === MEAT || id === FRIED_MEAT || !!fishOf(id);
