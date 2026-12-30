import test from 'node:test';
import assert from 'node:assert/strict';
import { GpuWatch, probe, probeText } from '../game/src/gpu-probe.js';
import { LagLog } from '../game/src/lag-log.js';

test('Метка видеокарты: время считается до её ответа, вторая не ставится, пока первая в очереди', () => {
  let t = 0, ready = false, made = 0; const q = [], got = [];
  const gl = { TIMEOUT_EXPIRED: 1, ALREADY_SIGNALED: 2, CONDITION_SATISFIED: 3, fenceSync: () => ({ n: ++made }), flush() {}, deleteSync() {}, clientWaitSync: () => (ready ? 2 : 1) };
  const w = new GpuWatch(gl, (at, ms) => got.push([at, ms]), { clock: () => t, later: (f) => q.push(f) });
  w.frame(); t = 50; q.shift()(); w.frame(); assert.equal(made, 1); assert.deepEqual(got, []);
  t = 120; ready = true; q.shift()(); assert.deepEqual(got, [[0, 120]]);
  w.frame(); assert.equal(made, 2);
});
test('Проверка: каждой части — её время, всё спрятанное возвращается, даже если рисование упало', async () => {
  let t = 0; const o = (cost) => ({ visible: true, cost }), a = o(6), b = o(3), c = { visible: false, cost: 100 }, all = [a, b, c];
  const draw = (m) => { t += 1; if (m !== 'none') t += (4 + all.reduce((s, q) => s + (q.visible ? q.cost : 0), 0)) * (m === 'quarter' ? 0.25 : 1) + (m === 'nohands' ? -1 : 0); };
  const env = { gl: { readPixels() {} }, draw, parts: { дома: () => [a], боты: () => [b, c] }, wait: async () => {}, clock: () => t };
  const r = await probe(env);
  assert.deepEqual([r.all, r.parts['дома'], r.parts['боты'], r.hands, r.rest], [13, 6, 3, 1, 4]);
  assert.match(probeText(r, 'тут'), /весь кадр 13 мс.*дома 6, боты 3, руки 1; остальное 4/);
  assert.deepEqual(all.map((q) => q.visible), [true, true, false]);
  let n = 0; await assert.rejects(probe({ ...env, draw: () => { if (++n > 27) throw new Error('x'); } }));
  assert.deepEqual(all.map((q) => q.visible), [true, true, false]);
});
test('Журнал: у рывка видно время видеокарты, а проверка переживает перезапуск', () => {
  const data = new Map(), raw = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }; let t = 0;
  const make = () => new LagLog(raw, { version: 'a', spot: () => ({ zone: 'Долина', x: 0, y: 0, z: 0, doing: 'идёт', bots: 0 }), gpu: () => ({ calls: 1, tris: 1, programs: 1, geometries: 1, textures: 1, sharp: 100 }), now: () => t, clock: () => t });
  const lag = make(); for (let i = 0; i < 60; i++) { t += 16.6; lag.begin(16.6); lag.drew(t, 9); }
  const at = t + 5; t += 130; lag.begin(130); lag.drew(at, 118); lag.drew(t + 5, 300);
  assert.match(lag.text(), /поток игры был свободен, видеокарта рисовала 118 мс/);
  assert.match(lag.text(), /Видеокарта за кадр: /);
  lag.probed('Долина: весь кадр 12 мс');
  assert.match(make().text(), /ПРОВЕРКА ВИДЕОКАРТЫ\nДолина: весь кадр 12 мс/);
});
