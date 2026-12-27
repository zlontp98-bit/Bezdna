// Рыба: кто водится, как часто клюёт и что даёт. Только данные и правила, без three.js:
// отсюда берут предметы (inventory.js), еда (vitals.js), костёр (storage.js), удочка (fishing.js) и боты (bots/fisher.js).
//
// w — как часто клюёт; deep — живёт только в глубинах (озеро на дне шахты, долина), наверху её нет;
// rare — редкая: чёткая подсечка поднимает её шанс вдвое; toxic — сырой нельзя: яд. Огонь яд выжигает.
// raw и fried — что даёт одна штука: [во сколько раз быстрее заживают раны, секунд].
// Минус — отрава: столько здоровья отнимает в секунду.
export const FISH = {
  karas: { name: 'Карась', cooked: 'Жареный карась', w: 14, raw: [1.5, 8], fried: [2.5, 15], tip: 'Обычный карась. Хоть что-то здесь обычное' },
  okun: { name: 'Окунь', cooked: 'Жареный окунь', w: 12, raw: [1.5, 8], fried: [2.5, 18], tip: 'Полосатый окунь, как в любом пруду' },
  karp: { name: 'Трёхглазый карп', cooked: 'Жареный трёхглазый карп', w: 14, raw: [1.5, 10], fried: [3, 18], tip: 'Третий глаз смотрит прямо на тебя, даже когда карп отвернулся' },
  topor: { name: 'Рыба-топорик', cooked: 'Жареный топорик', w: 15, deep: true, raw: [1.5, 8], fried: [3, 15], tip: 'Тонкая, как лезвие. На брюхе горят синие огоньки' },
  kaplya: { name: 'Рыба-капля', cooked: 'Жареная рыба-капля', w: 12, deep: true, raw: [1.5, 12], fried: [3, 20], tip: 'Розовый кисель с грустным лицом' },
  som: { name: 'Двухголовый сом', cooked: 'Жареный двухголовый сом', w: 11, toxic: true, raw: [-3, 10], fried: [3, 20], tip: 'Две головы, и обе голодные' },
  gaduka: { name: 'Рыба-гадюка', cooked: 'Жареная рыба-гадюка', w: 9, deep: true, toxic: true, raw: [-3, 12], fried: [3, 22], tip: 'Зубы такие длинные, что рот не закрывается' },
  udilshik: { name: 'Удильщик', cooked: 'Жареный удильщик', w: 7, deep: true, rare: true, raw: [2, 12], fried: [4, 20], tip: 'Сам рыбак: приманивает добычу фонариком на лбу' },
  yado: { name: 'Ядобрюх', cooked: 'Жареный ядобрюх', w: 6, rare: true, toxic: true, raw: [-4, 14], fried: [4, 25], tip: 'Раздут от яда и светится в темноте' },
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
// сколько здоровья отнимет яд, со знаком
export const total = ([rate, sec]) => Math.round(rate * sec);
// что пишем про еду: сама она здоровья не даёт, раны быстрее заживают
export const boostTip = ([k, sec]) => `${sec} с раны заживают в ${String(k).replace('.', ',')} раза быстрее`;

// Значок рыбы в строке — общая «🐟» и невидимый номер после неё: withIcons узнаёт по нему, чей рисунок показать.
const mark = (i) => '🐟' + [16, 8, 4, 2, 1].map((b) => (i & b ? '\u200c' : '\u200b')).join('');
const food = ([rate, sec]) => (rate < 0 ? `Ядовитая: сырой отнимет ${-total([rate, sec])} здоровья. Поджарь на костре, и яд выгорит` : `Сырая: ${boostTip([rate, sec])}. Жареная помогает намного лучше`);
export const FISH_ITEMS = Object.fromEntries(Object.entries(FISH).flatMap(([k, f], i) => [
  [rawId(k), { name: f.name, icon: mark(i * 2), max: 20, tip: `${f.tip}. ${food(f.raw)}` }],
  [friedId(k), { name: f.cooked, icon: mark(i * 2 + 1), max: 20, tip: `Съесть: ${boostTip(f.fried)}` }],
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

// Действие еды во времени: быстрее заживают раны или травит яд. Новая еда того же знака продлевает, другого — заменяет:
// жареная рыба снимает яд, а ядовитая сбивает заживление.
export const FX_MAX = 60, POISON_FLOOR = 5;   // дольше минуты не копится; от яда не умирают
export function addFx(old, [rate, t]) {
  if (!old || old.t <= 0 || Math.sign(old.rate) !== Math.sign(rate)) return { rate, t };
  return { rate: rate > 0 ? Math.max(old.rate, rate) : Math.min(old.rate, rate), t: Math.min(FX_MAX, old.t + t) };
}
// во сколько раз быстрее заживает прямо сейчас
export const boost = (fx) => (fx?.rate > 0 ? fx.rate : 1);
// здоровье через dt секунд; fx.t уменьшается. Отнимает только яд: сытная еда лишь ускоряет заживление (boost)
export function stepFx(fx, hp, dt) {
  const d = Math.min(dt, fx.t);
  fx.t -= d;
  if (fx.rate > 0) return hp;
  return hp <= POISON_FLOOR ? hp : Math.max(POISON_FLOOR, hp + fx.rate * d);
}
