// Содержание домов, как в Rust: в Сердце лежит запас, дом тратит его и стоит. Кончился запас или Сердца нет — дом рушится.
// Правила без сцены: их выполняет мир (world.js), их же читают окно Сердца (base.js) и боты.
//   Время — только игровое: пока игра закрыта, запас не тратится и дома не рушатся.
//   За час игры дом съедает 10% своей цены, детали сверх сороковой — 20%. Каждый материал держит своё: нет камня — рушится каменное.
//   Без запаса дерево рушится примерно за час, камень за два, железо за три, фундаменты вдвое дольше.
import { HEART_R, TIERS, cost, isFnd, partHp, partMax } from './engine.js';

export const STOCK = ['log', 'stone', 'metal'];
export const RATE = 0.1, BIG = 40, BIG_RATE = 0.2;   // доля цены за час игры
export const LIFE_H = { 1: 1, 2: 2, 3: 3 };          // за сколько часов без запаса рушится деталь
export const FILL_H = 24;                            // больше чем на столько часов в Сердце не положить
export const FREE_MS = 3 * 3600000;                  // домам из старых сохранений — три часа игры, чтобы хозяин успел
export const YOUNG_MS = 30 * 60000;                  // новую деталь полчаса не трогаем: Сердца ещё может не быть
export const STEP_MS = 60000;                        // считаем раз в минуту игры
const HEAL_MIN = 10;                                 // запас вернулся: разрушенное временем зарастает за столько минут

const matOf = (p) => TIERS[p.g].id === 'wood' ? 'log' : TIERS[p.g].id;
// старые дома наверху, у поверхности, живут по старым правилам: Сердце там уже не поставить
const counts = (p) => p.t !== 'heart' && p.y < -300;
// своё ли это для Сердца: деталь хозяина Сердца или записанного в него
const mine = (h, p) => p.by === h.by || !!h.auth?.includes(p.by);
// какие детали держит каждое Сердце: Map(Сердце → детали) и список бесхозных
export function wards(all) {
  const hearts = all.filter((p) => p.t === 'heart'), map = new Map(hearts.map((h) => [h, []])), lost = [];
  for (const p of all) {
    if (!counts(p)) continue;
    let best = null, bd = HEART_R;
    for (const h of hearts) { const d = Math.hypot(h.x - p.x, h.z - p.z); if (d < bd && mine(h, p)) { bd = d; best = h; } }
    if (best) map.get(best).push(p); else lost.push(p);
  }
  return { map, lost };
}
// сколько чего уходит за час игры
export function hourly(list) {
  const out = {}, n = list.length, k = n ? (Math.min(n, BIG) * RATE + Math.max(0, n - BIG) * BIG_RATE) / n : 0;
  for (const p of list) out[matOf(p)] = (out[matOf(p)] || 0) + cost(p.t, p.g)[matOf(p)] * k;
  return out;
}
// Что с запасом Сердца: per — расход в час, left — на сколько часов хватит каждого, hours — до первой нехватки, lack — чего уже нет
export function status(h, all) {
  const per = hourly(wards(all).map.get(h) || []), left = {};
  for (const id in per) left[id] = ((h.stock?.[id] || 0) + (h.pre?.[id] || 0)) / per[id];
  return { per, left, hours: Math.min(Infinity, ...Object.values(left)), lack: Object.keys(per).filter((id) => !(left[id] > 0)) };
}
// сколько доложить, чтобы хватило на hours часов
export function need(h, all, hours) {
  const { per } = status(h, all), out = {};
  for (const id in per) { const n = Math.ceil(per[id] * hours - (h.pre?.[id] || 0) - (h.stock?.[id] || 0) - 1e-6); if (n > 0) out[id] = n; }
  return out;
}

const pace = (p, rnd) => (0.8 + 0.4 * rnd(String(p.id))) * (isFnd(p.t) ? 0.5 : 1);   // не всё падает разом: фундаменты последними
// Минута игры. Меняет детали на месте. online(кто) — в игре ли хозяин: дом того, кого нет, не трогаем.
// → { hp: [[номер, прочность, сколько съело время]], stock: [[номер Сердца, запас, остаток начатой штуки]], dead: [номера рассыпавшихся] }
export function wear(all, { now, minutes = 1, online = () => true, rnd = () => 0.5 }) {
  const { map, lost } = wards(all), out = { hp: [], stock: [], dead: [] };
  const rot = (p) => {
    if (!online(p.by) || now - (p.at || 0) < YOUNG_MS) return;
    const max = partMax(p, 'body'), n = max / (LIFE_H[p.g] * 60) * pace(p, rnd) * minutes, hp = partHp(p, 'body') - n;
    if (hp <= 0) { out.dead.push(p.id); return; }
    p.hp = { ...p.hp, body: hp }; p.rot = Math.min(max - hp, (p.rot || 0) + n);
    out.hp.push([p.id, hp, p.rot]);
  };
  const heal = (p) => {
    if (!p.rot) return;
    const max = partMax(p, 'body'), n = Math.min(p.rot, max / HEAL_MIN * minutes), sum = partHp(p, 'body') + n, hp = sum > max - 0.01 ? max : sum;
    p.rot -= n;
    if (p.rot < 0.01 || hp >= max) delete p.rot;
    setHp(p, hp);
    out.hp.push([p.id, hp, p.rot || 0]);
  };
  for (const [h, list] of map) {
    if (![h.by, ...(h.auth || [])].some(online)) continue;
    const per = hourly(list), short = new Set();
    let spent = false;
    for (const id in per) {
      // pre — остаток от уже взятой из запаса штуки: расход дробный, а брёвна целые
      const rest = (h.pre?.[id] || 0) - per[id] / 60 * minutes, have = h.stock?.[id] || 0, pay = rest < -1e-6 ? Math.min(have, Math.ceil(-rest - 1e-6)) : 0;
      if (pay) { h.stock = { ...h.stock, [id]: have - pay }; spent = true; }
      if (rest + pay < -1e-6) { short.add(id); spent ||= h.pre?.[id] > 0; }
      h.pre = { ...h.pre, [id]: Math.max(0, rest + pay) };
    }
    if (spent) out.stock.push([h.id, h.stock || {}, h.pre]);
    for (const p of list) if (short.has(matOf(p))) rot(p); else heal(p);
  }
  for (const p of lost) rot(p);
  return out;
}
export function setHp(p, hp) {
  if (hp < partMax(p, 'body')) { p.hp = { ...p.hp, body: hp }; return; }
  if (p.hp) { const { body, ...rest } = p.hp; if (Object.keys(rest).length) p.hp = rest; else { delete p.hp; delete p.hitAt; } }
}
