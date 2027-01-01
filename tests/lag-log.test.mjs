// Журнал лагов: рывки и медленные места складываются, виновник называется, перерывы в игре не считаются.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LagLog, OUT, DRAW } from '../game/src/lag-log.js';

function make(data = new Map(), version = 'aaa') {
  const raw = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const at = { zone: 'Долина луча', x: 500, y: -520, z: 3, doing: 'идёт', bots: 2 }, gpu = { calls: 100, tris: 700, programs: 5, geometries: 9, textures: 3, sharp: 80 };
  const lag = new LagLog(raw, { version, spot: () => at, gpu: () => ({ ...gpu }), now: () => 0, clock: () => 0 });
  // кадр: сколько прошло с прошлого и что в прошлом кадре считалось
  const frame = (gap, parts = {}) => { for (const k in parts) lag.add(k, parts[k]); lag.begin(gap); };
  const play = (sec, ms, parts) => { for (let t = 0; t < sec * 1000; t += ms) frame(ms, parts); };
  return { data, at, gpu, lag, frame, play };
}

test('Ровная игра: в журнале пусто', () => {
  const g = make(); g.play(10, 16.6, { боты: 2 });
  assert.equal(g.lag.count, 0);
  assert.match(g.lag.text(), /60 FPS, ниже 50 FPS 0% времени[^]*Лагов пока не было/);
});
test('Рывок: виноват код, если он держал кадр, иначе видеокарта или телефон; одинаковые складываются', () => {
  const g = make(); g.play(3, 16.6);
  g.frame(200, { боты: 170, камера: 1 }); g.play(1, 16.6); g.frame(150, { боты: 140 }); g.play(1, 16.6);
  g.gpu.programs += 2; g.frame(300, { боты: 2 });
  const list = [...g.lag.hitches.values()];
  assert.deepEqual(list.map((e) => [e.cause, e.n, e.max]), [['боты', 2, 200], [OUT, 1, 300]]);
  assert.match(g.lag.text(), /×2, до 200 мс, Долина луча \(500, -520, 3\): боты \[боты 170 мс\]/);
  assert.match(g.lag.text(), /новых шейдеров 2/);
});
test('Медленное место: время, FPS и что держит кадр', () => {
  const g = make(); g.play(20, 40, { боты: 3, [DRAW]: 5 });
  g.at.x = 900; g.play(10, 40, { боты: 30, [DRAW]: 5 });
  const text = g.lag.text(), rows = text.split('\n').filter((l) => /упёрлось/.test(l));
  assert.equal(rows.length, 2);
  assert.match(rows[0], /\(500, .*(19|20) с, 25 FPS.*упёрлось в видеокарту.*ботов рядом 2/);
  assert.match(rows[1], /\(900, .*упёрлось в код/);
  assert.equal(g.lag.hitches.size, 0);
});
test('Меню и сворачивание — не рывок, а рывки сразу после возврата помечены', () => {
  const g = make(); g.play(2, 16.6);
  g.lag.skip(); g.frame(60000); assert.equal(g.lag.count, 0);
  g.lag.after('после сворачивания'); g.frame(120); g.play(9, 16.6); g.frame(120);
  assert.deepEqual([...g.lag.hitches.values()].map((e) => e.why), ['после сворачивания', '']);
});
test('Переживает перезапуск; после обновления начинается заново, а прошлый приложен', () => {
  const g = make(); g.play(200, 40, { боты: 3 }); g.lag.save();
  assert.equal(make(g.data).lag.places.size, 1);
  const n = make(g.data, 'bbb');
  assert.equal(n.lag.count, 0);
  assert.match(n.lag.text(), /версия bbb[^]*ДО ОБНОВЛЕНИЯ, версия aaa[^]*25 FPS/);
  n.lag.save(); assert.match(make(n.data, 'ccc').lag.text(), /ДО ОБНОВЛЕНИЯ, версия aaa/);
  n.lag.clear(); assert.doesNotMatch(make(n.data, 'bbb').lag.text(), /ДО ОБНОВЛЕНИЯ/);
});
test('Журнал не растёт без конца и помещается в сообщение', () => {
  const g = make();
  for (let i = 0; i < 400; i++) { g.at.x = i * 20; g.play(1.2, 40); g.frame(200); }
  assert.ok(g.lag.places.size <= 120 && g.lag.hitches.size <= 120);
  assert.ok(g.lag.text().length < 16000, 'длина ' + g.lag.text().length);
});
test('Непонятный рывок: видно, был ли занят поток игры и собирался ли мусор; опоздавший кадр ищет виновника в позапрошлом', () => {
  const g = make(); g.play(3, 16.6);
  g.frame(120); g.lag.busy(-60, 90); g.lag.swept();
  assert.match(g.lag.text(), /поток игры был занят 90 мс, собирался мусор/);
  g.lag.clear(); g.play(3, 16.6); g.frame(130);
  assert.match(g.lag.text(), /поток игры был свободен/);
  g.lag.clear(); g.play(3, 16.6); g.frame(16.6, { боты: 100 }); g.frame(120, { камера: 1 });
  assert.deepEqual([...g.lag.hitches.values()].map((e) => e.cause), ['боты']);
});
test('Непонятный рывок: журнал помнит, что случилось прямо перед ним, и забывает старое', () => {
  const g = make(); let t = 0; g.lag.clock = () => t;
  g.play(3, 16.6); g.lag.note('старое'); t = 5000;
  g.lag.note('обновилась сетка дома'); g.lag.note('обновилась сетка дома'); g.frame(120); g.play(3, 16.6);
  t = 9000; g.lag.note('обновилась сетка дома'); g.lag.note('сменилась чёткость'); g.frame(130);
  assert.match(g.lag.text(), /перед этим: обновилась сетка дома ×2, сменилась чёткость;/);
  assert.doesNotMatch(g.lag.text(), /старое/);
});

test('Зависание на секунды: видно, сколько рисовалось и сколько памяти занято', () => {
  const g = make(); g.gpu.heap = 640; g.play(3, 16.6); g.frame(3000, { боты: 2 }); g.play(1, 16.6);
  assert.match(g.lag.text(), /до 3000 мс[^\n]*вызовов 100, 700k△, память игры 640 МБ/);
  const h = make(); h.play(3, 16.6); h.frame(200, { боты: 2 }); h.play(1, 16.6);
  assert.doesNotMatch(h.lag.text(), /память игры/);
});
