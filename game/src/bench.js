// Замер скорости: камера сама летит одним и тем же путём, а игра стоит на паузе. Так видно, стало после обновления
// быстрее или медленнее. Путь проходит дважды: разница между кругами показывает, насколько цифрам можно верить.
import { period } from './perf-panel.js';
const LEG = 4500, SETTLE = 900, LAPS = 2, KEY = 'bezdna.bench', KEEP = 12;

// Отрезки: камера от a к b, смотрит от la к lb. Менять их нельзя: старые замеры станет не с чем сравнить
export const PATHS = {
  vall: { name: 'Долина луча', legs: [
    { id: 'храм', a: [540, -505, -130], b: [520, -508, -190], la: [452, -500, -205], lb: [452, -498, -205] },
    { id: 'озеро', a: [330, -505, -90], b: [372, -508, -62], la: [380, -520, -140], lb: [452, -504, -205] },
    { id: 'вся долина', a: [452, -480, -20], b: [415, -486, -40], la: [452, -500, -205], lb: [470, -500, -205] },
    { id: 'скалы', a: [452, -500, -120], b: [430, -500, -110], la: [330, -490, -10], lb: [300, -490, -80] },
  ] },
  surf: { name: 'Поверхность', legs: [
    { id: 'лагерь', a: [112, 6, 16], b: [104, 5, 22], la: [132, 1, 20], lb: [128, 1, 2] },
    { id: 'провал', a: [95, 6, 20], b: [92, 9, -12], la: [60, 2, 0], lb: [20, -10, 0] },
    { id: 'лес', a: [112, 8, 0], b: [122, 8, -14], la: [200, 4, -20], lb: [190, 4, -90] },
  ] },
};
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export function poseAt(leg, k) { return { p: mix(leg.a, leg.b, k), l: mix(leg.la, leg.lb, k) }; }

const r1 = (v) => Math.round(v * 10) / 10, avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
export class Bench {
  constructor(where) { this.path = PATHS[where]; this.where = where; this.i = 0; this.t = 0; this.runs = []; this.open(); }
  get total() { return this.path.legs.length * LAPS; }
  get leg() { return this.path.legs[this.i % this.path.legs.length]; }
  get done() { return this.i >= this.total; }
  // на новом месте первые кадры не в счёт: туда ещё догружается картинка
  get counting() { return this.t >= SETTLE; }
  open() { this.cur = { gaps: [], gpu: [], code: [], verts: 0, calls: 0 }; }
  // gap — сколько прошло с прошлого кадра, code — сколько мс прошлый кадр готовил и рисовал код
  step(gap, code) {
    if (this.counting) { this.cur.gaps.push(gap); this.cur.code.push(code); }
    this.t += Math.min(gap, 250);
    if (this.t >= SETTLE + LEG) { this.runs.push({ id: this.leg.id, ...this.cur }); this.i++; this.t = 0; this.open(); }
    return this.done ? null : poseAt(this.leg, Math.max(0, this.t - SETTLE) / LEG);
  }
  gpu(ms) { if (this.counting) this.cur.gpu.push(ms); }
  weigh(w) { if (this.counting && w.verts > this.cur.verts) { this.cur.verts = w.verts; this.cur.calls = w.calls; } }
  result() {
    const n = this.path.legs.length, all = this.runs.flatMap((r) => r.gaps), p = period(all);
    const one = (list) => { const gaps = list.flatMap((r) => r.gaps); return { fps: Math.round(1000 / (avg(gaps) || p)), late: r1((gaps.filter((g) => g > p * 1.5).length / Math.max(1, gaps.length)) * 100), worst: Math.round(Math.max(0, ...gaps)), gpu: r1(avg(list.flatMap((r) => r.gpu))), code: r1(avg(list.flatMap((r) => r.code))), verts: Math.max(...list.map((r) => r.verts)), calls: Math.max(...list.map((r) => r.calls)) }; };
    const laps = Array.from({ length: LAPS }, (_, k) => one(this.runs.slice(k * n, (k + 1) * n)));
    const spread = (k) => Math.abs(laps[0][k] - laps[1][k]);
    return { where: this.where, all: one(this.runs), noise: { gpu: r1(spread('gpu')), code: r1(spread('code')), late: r1(spread('late')) },
      legs: this.path.legs.map((L, i) => ({ id: L.id, ...one(this.runs.filter((_, j) => j % n === i)) })) };
  }
}

// Стало быстрее или медленнее. Меньше десятой части или меньше разницы между кругами — случайность, а не перемена
export function compare(was, now) {
  const out = [];
  for (const [k, name, unit, least] of [['gpu', 'Видеокарта', ' мс', 1], ['code', 'Код', ' мс', 0.5], ['late', 'Опоздавшие кадры', '%', 2]]) {
    const a = was.all[k], b = now.all[k], d = b - a, sure = Math.max(least, a * 0.1, was.noise[k], now.noise[k]);
    out.push({ k, name, a, b, unit, turn: Math.abs(d) <= sure ? 0 : Math.sign(d) });
  }
  const bad = out.some((r) => r.turn > 0), good = out.some((r) => r.turn < 0);
  return { rows: out, text: bad && good ? 'Что-то стало быстрее, а что-то медленнее' : bad ? 'Стало медленнее' : good ? 'Стало быстрее' : 'Скорость прежняя' };
}
const num = (v) => String(v).replace('.', ',');
export function line(r) {
  const f = (q) => `${q.fps} FPS, опоздало ${num(q.late)}%, худший ${q.worst} мс, видеокарта ${num(q.gpu)} мс, код ${num(q.code)} мс, вершин ${Math.round(q.verts / 1000)}k, вызовов ${q.calls}`;
  return [`${PATHS[r.where].name}, версия ${r.version}, ${r.setup}: ${f(r.all)}; разница кругов: видеокарта ${num(r.noise.gpu)}, код ${num(r.noise.code)}`, ...r.legs.map((L) => `  ${L.id}: ${f(L)}`)];
}
// Прошлые замеры: сравниваем только с таким же путём, миром и качеством картинки, но из другой версии игры
export class BenchBook {
  constructor(raw) { this.raw = raw; try { this.list = JSON.parse(raw.getItem(KEY)) || []; } catch (_) { this.list = []; } if (!Array.isArray(this.list)) this.list = []; }
  last(r) {
    const same = this.list.filter((q) => q.where === r.where && q.world === r.world && q.setup === r.setup);
    return same.filter((q) => q.version !== r.version).at(-1) || same.at(-1) || null;
  }
  add(r) {
    const was = this.last(r);
    this.list = [...this.list.filter((q) => !(q.where === r.where && q.world === r.world && q.setup === r.setup && q.version === r.version)), r].slice(-KEEP);
    try { this.raw.setItem(KEY, JSON.stringify(this.list)); } catch (_) { /* места нет — останется до закрытия */ }
    return was;
  }
  text() { return this.list.length ? ['ЗАМЕРЫ СКОРОСТИ', ...this.list.slice(-4).flatMap(line)] : []; }
}
