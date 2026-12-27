// Рыба: кто водится, как часто клюёт и что даёт. Только данные и правила, без three.js:
// отсюда берут предметы (inventory.js), еда (vitals.js), костёр (storage.js), удочка (fishing.js) и боты (bots/fisher.js).
//
// w — как часто клюёт; deep — живёт только в глубинах (озеро на дне шахты, долина), наверху её нет;
// rare — редкая: чёткая подсечка поднимает её шанс вдвое; toxic — сырой нельзя: яд. Огонь яд выжигает.
// raw и fried — что даёт одна штука: [здоровья в секунду, секунд]. Минус — отрава.
export const FISH = {
  karas: { name: 'Карась', cooked: 'Жареный карась', w: 14, raw: [1, 8], fried: [2.5, 10], tip: 'Обычный карась. Хоть что-то здесь обычное' },
  okun: { name: 'Окунь', cooked: 'Жареный окунь', w: 12, raw: [1, 8], fried: [2.5, 12], tip: 'Полосатый окунь, как в любом пруду' },
  karp: { name: 'Трёхглазый карп', cooked: 'Жареный трёхглазый карп', w: 14, raw: [1, 10], fried: [3, 12], tip: 'Третий глаз смотрит прямо на тебя, даже когда карп отвернулся' },
  topor: { name: 'Рыба-топорик', cooked: 'Жареный топорик', w: 15, deep: true, raw: [1, 8], fried: [3, 10], tip: 'Тонкая, как лезвие. На брюхе горят синие огоньки' },
  kaplya: { name: 'Рыба-капля', cooked: 'Жареная рыба-капля', w: 12, deep: true, raw: [1, 12], fried: [3, 14], tip: 'Розовый кисель с грустным лицом' },
  som: { name: 'Двухголовый сом', cooked: 'Жареный двухголовый сом', w: 11, toxic: true, raw: [-3, 10], fried: [4, 12], tip: 'Две головы, и обе голодные' },
  gaduka: { name: 'Рыба-гадюка', cooked: 'Жареная рыба-гадюка', w: 9, deep: true, toxic: true, raw: [-3, 12], fried: [4, 13], tip: 'Зубы такие длинные, что рот не закрывается' },
  udilshik: { name: 'Удильщик', cooked: 'Жареный удильщик', w: 7, deep: true, rare: true, raw: [1.5, 12], fried: [5, 12], tip: 'Сам рыбак: приманивает добычу фонариком на лбу' },
  yado: { name: 'Ядобрюх', cooked: 'Жареный ядобрюх', w: 6, rare: true, toxic: true, raw: [-4, 14], fried: [5, 16], tip: 'Раздут от яда и светится в темноте' },
};
const RAW = 'fish_', FRIED = 'fried_';
export const rawId = (k) => RAW + k, friedId = (k) => FRIED + k;
// что за рыба в ячейке: { k, fried } или null
export function fishOf(id) {
  const m = /^(fish|fried)_(.+)$/.exec(id || '');
  return m && Object.hasOwn(FISH, m[2]) ? { k: m[2], fried: m[1] === 'fried' } : null;
}
// что выйдет из сырой рыбы на огне, null — жарить нечего
export const cookOf = (id) => { const f = fishOf(id); return f && !f.fried ? friedId(f.k) : null; };
// сколько здоровья всего, со знаком
export const total = ([rate, sec]) => Math.round(rate * sec);

// Значок рыбы в строке — общая «🐟» и невидимый номер после неё: withIcons узнаёт по нему, чей рисунок показать.
const mark = (i) => '🐟' + [16, 8, 4, 2, 1].map((b) => (i & b ? '\u200c' : '\u200b')).join('');
const food = ([rate, sec]) => (rate < 0 ? `Ядовитая: сырой отнимет ${-total([rate, sec])} здоровья. Поджарь на костре, и яд выгорит` : `Сырая: +${total([rate, sec])} здоровья за ${sec} с. Жареная лечит намного лучше`);
export const FISH_ITEMS = Object.fromEntries(Object.entries(FISH).flatMap(([k, f], i) => [
  [rawId(k), { name: f.name, icon: mark(i * 2), max: 20, tip: `${f.tip}. ${food(f.raw)}` }],
  [friedId(k), { name: f.cooked, icon: mark(i * 2 + 1), max: 20, tip: `Съесть: +${total(f.fried)} здоровья за ${f.fried[1]} с, лечит даже в драке` }],
]));
export const FISH_FOOD = Object.fromEntries(Object.entries(FISH).flatMap(([k, f]) => [[rawId(k), { hp: 0, st: 0, fx: f.raw }], [friedId(k), { hp: 0, st: 0, fx: f.fried }]]));

// Кто клюнул. roll — случайное 0..1, deep — ловим в глубине, sharp — подсёк чётко
export function pickFish(roll, deep, sharp = false) {
  const list = Object.entries(FISH).filter(([, f]) => deep || !f.deep).map(([k, f]) => [k, f.w * (sharp && f.rare ? 2 : 1)]);
  let left = roll * list.reduce((a, q) => a + q[1], 0);
  for (const [k, w] of list) if ((left -= w) < 0) return k;
  return list.at(-1)[0];
}
export const DEEP_Y = -100;   // ниже этой высоты вода уже глубинная

// Можно ли тут рыбачить: вода не мельче 0.7 м. waterAt и groundAt — из terrain.js и solids.js. Возвращает уровень воды или null
export function fishable(x, z, y, waterAt, groundAt) {
  const lv = waterAt(x, z, y);
  return lv > -1e8 && lv - groundAt(x, z, lv + 0.3) > 0.7 ? lv : null;
}

// Действие еды во времени: лечение или яд. Новая еда того же знака продлевает, другого — заменяет:
// жареная рыба снимает яд, а ядовитая сбивает лечение.
export const FX_MAX = 40, POISON_FLOOR = 5;   // дольше 40 с не копится; от яда не умирают
export function addFx(old, [rate, t]) {
  if (!old || old.t <= 0 || Math.sign(old.rate) !== Math.sign(rate)) return { rate, t };
  return { rate: rate > 0 ? Math.max(old.rate, rate) : Math.min(old.rate, rate), t: Math.min(FX_MAX, old.t + t) };
}
// здоровье через dt секунд; fx.t уменьшается
export function stepFx(fx, hp, dt, max = 100) {
  const d = Math.min(dt, fx.t);
  fx.t -= d;
  if (fx.rate > 0) return Math.min(max, hp + fx.rate * d);
  return hp <= POISON_FLOOR ? hp : Math.max(POISON_FLOOR, hp + fx.rate * d);
}
