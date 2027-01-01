import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../game/src/crypt-plan.js';
import { LOOT, JARS } from '../game/src/station-plan.js';

const { cos, sin, abs } = Math;
// идём по точкам; каждый шаг не выше полуметра
function walk(pts, y, name) {
  for (const [x, z] of pts) { const f = P.cryptFloor(x, z, y + 0.3); assert.ok(f !== undefined && abs(f - y) < 0.5, `${name} ${x.toFixed(1)} ${z.toFixed(1)}: ${f} после ${y}`); y = f; }
  return y;
}
const line = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };

test('От каждого нижнего входа ступени ведут на верхний ярус, от верхнего — к шахте', () => {
  for (const m of P.MOUTHS) {
    const at = (u) => [m.x + m.fx * u, m.z + m.fz * u], y = walk(line(at(1.3), at(m.end + 1.2)), m.y, m.id);
    assert.ok(abs(y - (m.top ? P.TOP : P.UP)) < 0.02, m.id + ' пришёл на ' + y);
  }
});
test('Оба яруса проходятся из конца в конец, комнаты закрыты породой', () => {
  for (const y of P.FLOORS) for (let i = 0; i < P.N - 1; i++) walk(line(P.centre(i), P.centre(i + 1)), y, 'ярус ' + y);
  for (let i = 0; i < P.N; i++) for (const r of [P.R - 9, P.R + 27]) if (!P.MOUTHS.some((m) => m.i === i)) assert.equal(P.cryptFloor(...P.centre(i, r), P.UP + 0.3), undefined);
  assert.equal(P.cryptFloor(P.C.x, P.C.z, P.C.y), undefined, 'у самого луча данжа нет');
});
test('Винтовые лестницы поднимают до самого верха', () => {
  for (const H of P.TURRETS) { let y = H.levels[0]; H.turns.forEach((n, k) => { y = walk(Array.from({ length: n * 300 + 1 }, (_, i) => { const a = H.door + i / 300 * Math.PI * 2; return [H.x + cos(a) * 5.6, H.z + sin(a) * 5.6]; }), y, 'лестница ' + H.i); assert.ok(abs(y - H.levels[k + 1]) < 0.01, `${H.i}: ${y}`); }); }
});
test('Сундуки и кувшины стоят на полу, ключи не повторяются', () => {
  const all = [...P.LOOT, ...P.JARS], keys = new Set([...LOOT, ...JARS, ...all].map((q) => q.key));
  assert.equal(keys.size, LOOT.length + JARS.length + all.length);
  for (const q of all) assert.equal(P.cryptFloor(q.at[0], q.at[2], q.at[1] + 0.3), q.at[1], q.key);
  // к сундуку можно подойти спереди
  for (const q of P.LOOT) assert.equal(P.cryptFloor(q.at[0] + sin(q.at[3]) * 1.3, q.at[2] + cos(q.at[3]) * 1.3, q.at[1] + 0.3), q.at[1], q.key + ' спереди');
});

test('Копии сундуков и кусков станции ставятся сразу: в userData нет картинок и красок', async () => {
  globalThis.Image ??= class {};
  const { piece } = await import('../game/src/station-mesh.js'), { build } = await import('../game/src/crypt-build.js');
  for (const part of build()) {
    const g = piece({ ...part, lamps: part.lamps || [] });
    g.traverse((o) => assert.ok(!Object.values(o.userData).some((v) => v?.isMaterial || v?.isTexture || v?.isObject3D || v?.isBufferGeometry), part.id));
  }
});
