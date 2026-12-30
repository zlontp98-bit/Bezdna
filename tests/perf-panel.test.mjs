// Панель скорости и замер: дёрганье видно даже при 60 FPS, виновник называется верно, перемены отличаются от случайности.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameStats, period } from '../game/src/perf-panel.js';
import { Bench, BenchBook, compare, line, PATHS, poseAt } from '../game/src/bench.js';
import { DRAW } from '../game/src/lag-log.js';

const play = (n, gap, parts, gpu = 8) => { const s = new FrameStats(); for (let i = 0; i < n; i++) { s.push(typeof gap === 'function' ? gap(i) : gap, typeof parts === 'function' ? parts(i) : parts); s.gpu(gpu); } return s; };
test('Срок кадра: экран 60 и 120 раз в секунду, а медленная игра срок не растягивает', () => {
  assert.equal(period(Array(50).fill(16.6)), 16.6);
  assert.equal(period(Array(50).fill(8.3)), 8.3);
  assert.equal(period(Array(50).fill(40)), 16.7);
  assert.equal(period([]), 16.7);
});
test('Ровно 60 — всё успевает; видеокарта дольше срока — на пределе', () => {
  assert.equal(play(120, 16.6, { боты: 2 }).sum().who, 'ok');
  assert.equal(play(120, 16.6, { боты: 2 }, 29).sum().text, 'Успевает, но видеокарта на пределе');
});
test('Каждый десятый кадр вдвое дольше: в среднем 54 FPS, но опоздавшие посчитаны, а виновник назван', () => {
  const gap = (i) => (i % 10 === 9 ? 33.3 : 16.6);
  const gpu = play(120, gap, { боты: 2, [DRAW]: 1 }, 22).sum();
  assert.equal(gpu.late, 12); assert.equal(gpu.who, 'gpu'); assert.ok(gpu.fps > 53);
  const code = play(120, gap, (i) => ({ боты: i % 10 === 9 ? 25 : 2, камера: 1 })).sum();
  assert.equal(code.text, 'Не успевает код: боты');
  // браузер поставил следующий кадр в очередь раньше, чем кончился долгий: виноват кадр перед опоздавшим
  assert.equal(play(120, gap, (i) => ({ постройки: i % 10 === 8 ? 25 : 2 })).sum().text, 'Не успевает код: постройки');
  assert.equal(play(120, gap, (i) => ({ боты: 2, [DRAW]: i % 10 === 9 ? 25 : 1 })).sum().who, 'gpu');
  assert.equal(play(120, gap, { боты: 2 }, 6).sum().who, 'phone');
});
test('Пустая панель не падает, а в памяти держится только последнее', () => {
  assert.equal(new FrameStats().sum().text, '');
  assert.equal(play(500, 16.6, {}).frames.length, 120);
});

// прогнать замер целиком: gpu(круг) — сколько мс рисует видеокарта
function run(where, gpu, code = 4, gap = 16.6) {
  const b = new Bench(where); let n = 0;
  while (!b.done) { const lap = Math.floor(b.i / PATHS[where].legs.length); b.step(gap, code); if (!b.done) { b.gpu(gpu(lap)); b.weigh({ verts: 1000 + b.i, calls: 5 }); } assert.ok(++n < 1e5); }
  return b.result();
}
const rec = (r, version, extra = {}) => ({ ...r, version, world: '', setup: 'чёткая', ...extra });
test('Замер проходит весь путь дважды и идёт меньше минуты', () => {
  for (const w in PATHS) {
    const b = new Bench(w); let ms = 0; const seen = [];
    while (!b.done) { if (seen.at(-1) !== b.leg.id) seen.push(b.leg.id); b.step(16.6, 4); ms += 16.6; }
    const ids = PATHS[w].legs.map((L) => L.id);
    assert.deepEqual(seen, [...ids, ...ids]); assert.ok(ms < 60000, ms);
    assert.deepEqual(poseAt(b.path.legs[0], 1).p, b.path.legs[0].b);
  }
});
test('Сравнение: заметная перемена видна, мелочь и разброс между кругами — нет', () => {
  const was = run('vall', () => 20);
  assert.equal(was.all.gpu, 20); assert.equal(was.all.fps, 60); assert.equal(was.all.late, 0);
  assert.equal(compare(was, run('vall', () => 14)).text, 'Стало быстрее');
  assert.equal(compare(was, run('vall', () => 27)).text, 'Стало медленнее');
  assert.equal(compare(was, run('vall', () => 21)).text, 'Скорость прежняя');
  assert.equal(compare(was, run('vall', (lap) => (lap ? 30 : 20))).text, 'Скорость прежняя');
  assert.equal(compare(was, run('vall', () => 14, 9)).text, 'Что-то стало быстрее, а что-то медленнее');
});
test('Прошлый замер: та же дорога, мир и графика; раньше всего берём другую версию', () => {
  const data = new Map(), raw = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }, r = run('surf', () => 10);
  const book = () => new BenchBook(raw);
  assert.equal(book().add(rec(r, 'aaa')), null);
  assert.equal(book().add(rec(r, 'bbb', { setup: 'лёгкая' })), null);
  assert.equal(book().add(rec(r, 'bbb', { world: 'clan' })), null);
  assert.equal(book().add(rec(r, 'bbb')).version, 'aaa');
  assert.equal(book().add(rec(r, 'bbb')).version, 'aaa');
  assert.equal(book().list.length, 4);
  for (let i = 0; i < 30; i++) book().add(rec(r, 'v' + i));
  assert.equal(book().list.length, 12);
  assert.ok(book().text().join('\n').length < 4000);
  assert.match(line(rec(r, 'aaa'))[0], /Поверхность, версия aaa, чёткая: 60 FPS, опоздало 0%/);
  data.set('bezdna.bench', '{сломано'); assert.deepEqual(book().list, []);
});
