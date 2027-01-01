import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';

// Сетка дома: за кадр пересобирается один кусок, неизменившиеся куски не трогаем, а в итоге дом тот же
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { Base } = await import('../game/src/base.js');

function make(pieces) {
  const b = Object.create(Base.prototype), mesh = () => new THREE.Mesh(new THREE.BufferGeometry(), null);
  Object.assign(b, { pieces: new Map(pieces.map((p) => [p.id, p])), geo: new Map(), doors: new Map(), world: { me: 'я' }, env: { ground: () => 0.5 }, scene: new THREE.Scene(), mesh: mesh(), dirty: true, dirtyOf: new Set(), n: 0 });
  b.meshes = new Map([['', b.mesh]]); b.onMesh = () => b.n++;
  return b;
}
const by = 'bot:clan1', house = (N) => {
  const out = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) out.push({ id: `f${i},${j}`, t: 'fnd', g: 1, x: i * 3, y: 1, z: j * 3, r: 0, by });
  for (let i = 0; i < N; i++) for (const z of [-1.5, N * 3 - 1.5]) out.push({ id: `w${i},${z}`, t: 'wall', g: 1, x: i * 3, y: 1, z, r: 0, by });
  return out;
};
const look = (b) => [...b.meshes, ...[...b.doors].map(([id, D]) => [id, D.mesh])].filter(([, m]) => m.visible).map(([k, m]) => [k, ['position', 'normal', 'color', 'aFx', 'uv'].map((a) => Array.from(m.geometry.attributes[a].array))]).sort((a, c) => (a[0] < c[0] ? -1 : 1));
const settle = (b) => { let k = 0; while (b.dirtyOf.size) { const n = b.n; b.rebuild(); assert.ok(b.n - n <= 1, 'больше куска за кадр'); assert.ok(++k < 50); } return k; };

test('Клан строит, улучшает и теряет детали: дом такой же, как собранный заново', () => {
  const b = make(house(8)); b.rebuild();
  const chunks = b.meshes.size; assert.ok(chunks > 5);
  const p = { id: 'new', t: 'wall', g: 1, x: 12, y: 1, z: 4.5, r: 0, by };
  b.n = 0; b.pieces.set(p.id, p); b.stain(p);
  b.rebuild(); assert.equal(b.n, 1);
  assert.ok(b.meshes.get(b.owner(p)).parts.length && b.geo.has('new'), 'новая деталь видна сразу');
  settle(b); assert.ok(b.n < 9);
  assert.deepEqual(look(b), look((() => { const f = make([...b.pieces.values()]); f.rebuild(); return f; })()));
  const up = { ...b.pieces.get('f4,4'), g: 2 }; b.pieces.set(up.id, up); b.stain(up); settle(b);
  for (const id of ['new', 'f0,0', 'w0,-1.5']) { b.stain(b.pieces.get(id)); b.pieces.delete(id); b.geo.delete(id); }
  settle(b);
  assert.deepEqual(look(b), look((() => { const f = make([...b.pieces.values()]); f.rebuild(); return f; })()));
});
test('Вид не изменился — сетку заново не отдаём', () => {
  const b = make(house(6)); b.rebuild(); b.n = 0;
  b.stain(b.pieces.get('f3,3')); settle(b);
  assert.equal(b.n, 0);
});
test('Дверь открыли: меняется только её полотно, а оба положения отдаются видеокарте один раз', () => {
  const d = { id: 'd', t: 'doorway', g: 1, x: 3, y: 1, z: 4.5, r: 0, by, door: { open: false } }, b = make([...house(6), d]); b.rebuild(); b.n = 0;
  const wall = b.meshes.get(b.owner(d)).geometry;
  b.pieces.set('d', { ...d, door: { open: true } }); b.stain(d); b.rebuild();
  settle(b); assert.equal(b.n, 0); assert.equal(b.meshes.get(b.owner(d)).geometry, wall);
  assert.deepEqual(look(b), look((() => { const f = make([...b.pieces.values()]); f.rebuild(); return f; })()));
  const D = b.doors.get('d'), open = D.mesh.geometry;
  const swing = (o) => { b.pieces.set('d', { ...d, door: { open: o } }); b.stain(d); settle(b); return D.mesh.geometry; };
  const shut = swing(false); assert.notEqual(shut, open);
  assert.equal(swing(true), open); assert.equal(swing(false), shut); assert.equal(D.looks.length, 2);
  b.pieces.delete('d'); b.stain(d); settle(b); assert.equal(b.doors.size, 0);
});

// В игре сборка идёт по несколько миллисекунд за кадр, а клан в это время строит и ломает дальше
test('Сборка по частям: дом меняется на ходу, а в итоге тот же, что собранный заново', () => {
  let R = 11;
  const rnd = () => (R = (R * 16807) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)];
  const all = house(5);
  for (let i = 0; i < 5; i++) all.push({ id: 'r' + i, t: 'roof', g: 1, x: i * 3, y: 4, z: 0, r: 0, by }, { id: 'f' + i, t: 'floor', g: 1, x: i * 3, y: 4, z: 6, r: 0, by }, { id: 'v' + i, t: 'wall', g: 1, x: 1.5 + i * 3, y: 1, z: 3, r: Math.PI / 2, by });
  all.push({ id: 'd', t: 'doorway', g: 1, x: 3, y: 1, z: 4.5, r: 0, by, door: { open: false } });
  const b = make(structuredClone(all)); b.rebuild();
  for (let k = 0; k < 60; k++) {
    const p = pick(all), was = b.pieces.get(p.id);
    if (was && rnd() < 0.4) { b.stain(was); b.pieces.delete(p.id); b.geo.delete(p.id); }
    else { const q = { ...p, g: 1 + Math.floor(rnd() * 3) }; b.pieces.set(p.id, q); b.stain(q); }
    for (let i = 0; i < 3; i++) if (b.job || b.dirtyOf.size) b.work(0);   // 0 мс — по одной детали за кадр
  }
  let n = 0; while (b.job || b.dirtyOf.size) { b.work(0); assert.ok(++n < 5000); }
  const f = make([...b.pieces.values()]); f.rebuild();
  const flat = (x) => look(x).map(([k, a]) => [k, a.map((l) => l.length), a[0].reduce((s, v) => s + v, 0).toFixed(1), a[2].reduce((s, v) => s + v, 0).toFixed(1)]);
  assert.deepEqual(flat(b), flat(f));
});

test('Долина достроилась во время игры: дома пересобираются понемногу, прежние сетки до этого на месте', () => {
  const list = house(8).map((p) => ({ ...p, y: -500 })), b = make(list); b.solids = new Map(); b.env = { ground: () => -500.5 };
  b.rebuild(); const old = look(b);
  b.env = { ground: () => -501.5 }; b.reground();   // земля под домом оказалась ниже
  assert.equal(b.dirty, false, 'всё разом в одном кадре не считаем'); assert.deepEqual(look(b), old);
  settle(b);
  const f = make(list); f.env = b.env; f.rebuild();
  assert.deepEqual(look(b), look(f)); assert.notDeepEqual(look(b), old);
  for (const id of [...b.solids.keys()]) b.dropSolids(id);
});
