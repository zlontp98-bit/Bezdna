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

test('В комнатах, башнях и на ступенях входов нет дыр: взгляд вниз и к стене всегда во что-то упирается', async () => {
  globalThis.Image ??= class {};
  const T = await import('../game/vendor/three.min.js'), { piece } = await import('../game/src/station-mesh.js'), { build } = await import('../game/src/crypt-build.js');
  const ray = new T.Raycaster(), hits = (g, from, to) => { const a = new T.Vector3(...from), d = new T.Vector3(...to).sub(a); ray.set(a, d.normalize()); ray.layers.enableAll(); return ray.intersectObjects(g, false).length > 0; };
  for (const part of build()) {
    const m = P.MOUTHS.find((q) => part.id === 'mouth-' + q.id), rad = /^room/.test(part.id) ? (part.id === 'room-vault' ? P.VAULT.rad : P.RR) : part.id === 'turret' || part.id === 'well' ? P.HELIX.wall : 0;
    if (!rad && (!m || m.top)) continue;
    const g = [], doors = [0, Math.PI, Math.PI / 2 + P.STEP / 2, -Math.PI / 2 - P.STEP / 2]; piece({ ...part, lamps: [] }).traverse((o) => { if (o.isMesh && o.geometry.index) g.push(new T.Mesh(o.geometry, new T.MeshBasicMaterial())); });
    if (m) for (let u = m.s0 - 0.5; u < m.s1; u += 0.13) for (const w of [-1, 0, 1]) assert.ok(hits(g, [w, P.UP - m.y + 1.6 + (m.s1 + 1 - u) * 0.05, m.s1 + 1], [w, P.stairY(m, u) - m.y - 0.1, u]), `${part.id}: дыра в ступенях на ${u.toFixed(1)}`);
    else for (let i = 0; i < 90; i++) { const a = (i + 0.5) / 90 * Math.PI * 2, c = cos(a), s = sin(a); if (doors.some((d) => cos(a - d) > 0.94)) continue; for (const y of [-0.06, 0.03, 0.15]) assert.ok(hits(g, [c * (rad - 1.6), 1.6, s * (rad - 1.6)], [c * rad * 1.03, y, s * rad * 1.03]), `${part.id}: щель у стены, угол ${a.toFixed(2)}`); }
  }
});
test('Где стоит камера, там комнаты и ходы нарисованы: под верхним входом тоже', async () => {
  globalThis.Image ??= class {}; globalThis.location ??= { search: '' }; globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  const { Crypt } = await import('../game/src/crypt.js'), { LIST } = await import('../game/src/crypt-build.js');
  const c = Object.assign(Object.create(Crypt.prototype), { begun: true, parts: new Map(), cage: { y: 0 }, items: LIST.flatMap(([id, , places]) => places.map((q) => ({ g: { visible: false }, ...q, id }))) });
  const see = (x, y, z) => { c.draw(0, { x, y: y + 1.6, z }); return c.items.filter((o) => o.g.visible); };
  for (const y of P.FLOORS) for (let r = P.R; r < P.WELL.r - P.HELIX.wall - 0.3; r += 0.5) { const [x, z] = P.centre(7, r), v = see(x, y, z), f = P.FLOORS.indexOf(y); for (const id of ['room-hub', 'hall-hub', 'well']) assert.ok(v.some((o) => o.id === id && (o.f < 0 || o.f === f)), `${id} не видно на ${r}, ${y}`); assert.ok(c.inside); }
  for (const y of P.FLOORS) for (let k = -0.9; k < P.N; k += 0.1) { const v = see(...[P.centre(k)].flatMap(([x, z]) => [x, y, z])); assert.ok(v.some((o) => Math.abs(o.i - k) < 0.51), 'пусто у ' + k); }
});
