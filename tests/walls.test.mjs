import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';
import * as B from '../game/src/build/engine.js';

// Сквозь стены, закрытые двери, решётки и потолок не пройти ни снаружи, ни изнутри: герой наугад бегает, прыгает
// и хватается у закрытого дома при разной частоте кадров. Рядом стоят сундуки (они выталкивают героя)
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { Base, pieceSolids } = await import('../game/src/base.js');
const { Player } = await import('../game/src/player.js');
const { addBox, removeSolid, wallBetween } = await import('../game/src/solids.js');

const Y = 600, Q = Math.PI / 2, ground = () => Y;
addBox(0, 0, 40, 40, 0, Y, Y - 5);   // ровная площадка высоко над землёй
const HIGH = [0.2, 0.5, 0.8, 1, 1.25, 1.35, 1.5, 1.7, 1.9, 2.2];
const FRONT = { стена: ['wall', {}], дверь: ['doorway', { door: { open: false } }], решётка: ['window', { bars: 1 }] };

function run(n, name, inside) {
  let seed = n * 7919 + 13;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 5; i++) rnd();
  const h = HIGH[n % 10], dt = [1 / 60, 1 / 30, 1 / 20, 1 / 10][(n / 10 | 0) % 4], turn = n % 3 ? rnd() * 6.28 : 0, [t, more] = FRONT[name];
  const at = (t, x, y, z, r = 0, more = {}) => { const [dx, dz] = B.rot(x, z, turn); return { id: t + x + y + z, t, g: 1, x: dx, y: Y + y, z: dz, r: r + turn, ...more }; };
  const house = [at('fnd', 0, h, 0), at('wall', 0, h, 1.5), at('wall', 1.5, h, 0, Q), at('wall', -1.5, h, 0, Q), at(t, 0, h, -1.5, 0, more), n % 4 === 3 ? at('hatch', 0, h + 3, 0, 0, { door: { open: false } }) : at('floor', 0, h + 3, 0)];
  const solids = house.flatMap((p) => { const l = pieceSolids(p, ground); for (const s of l) s.base = true; return l; });
  const floor = inside ? h : 0, chests = [];
  if (n % 2) for (let k = 0; k < 3; k++) {
    const d = 0.6 + rnd() * 0.5, [x, z] = B.rot((rnd() - 0.5) * 2.2, -1.5 + (inside ? d : -d), turn);
    chests.push({ x, z, r: 0.45, y0: Y + floor, y1: Y + floor + 1 });
  }
  const pl = new Player(new THREE.Group(), new THREE.Vector3(0, Y, -3), chests), p = pl.pos;
  const [x0, z0] = B.rot(rnd() - 0.5, inside ? 0 : -2.2 - rnd(), turn);
  p.set(x0, Y + floor, z0); pl.grounded = true; pl.facing = rnd() * 6.28;
  const local = () => { const [x, z] = B.rot(p.x, p.z, -turn); return [x, p.y - Y, z]; };
  let yaw = 0, inp = {}, path = 0;
  try {
    for (let s = 0; s < 20; s += dt) {
      if (s === 0 || rnd() < dt * 1.5) {   // чаще бежит прямо в переднюю стену
        const [tx, tz] = B.rot((rnd() - 0.5) * 2.6, -1.5, turn);
        yaw = rnd() < 0.7 ? Math.atan2(p.x - tx, p.z - tz) : rnd() * 6.28;
        inp = { mx: 0, my: rnd() < 0.85 ? 1 : -1, sprint: rnd() < 0.7, crouch: rnd() < 0.2 };
      }
      const from = local(), was = p.clone();
      pl.update(dt, { ...inp, jump: rnd() < dt * 1.5, grab: rnd() < dt * 0.8 }, yaw);
      path += Math.hypot(p.x - was.x, p.z - was.z);
      const [x, y, z] = local();
      if (!inside && y > h + 2.8) break;   // залез на крышу — это можно
      const isIn = Math.abs(x) < 1.5 && Math.abs(z) < 1.5 && y > h - 0.6 && y < h + 2.7;
      const show = (v) => v.map((q) => q.toFixed(2)).join(' ');
      assert.equal(isIn, inside, `${name}, фундамент ${h}, кадр ${dt.toFixed(3)}, попытка ${n}: ${show(from)} → ${show([x, y, z])}`);
    }
  } finally { for (const s of solids) removeSolid(s); }
  return path;
}

for (const name of Object.keys(FRONT)) for (const inside of [false, true])
  test(`${name}: ${inside ? 'изнутри не выйти' : 'снаружи не войти'}`, () => {
    let path = 0;
    for (let n = 0; n < 240; n++) path += run(n, name, inside);
    assert.ok(path / 240 > 5, 'герой почти не двигался: ' + path / 240);
  });

test('wallBetween: поперёк стены — да, вдоль, поверх, под балкой и изнутри наружу — нет', () => {
  const s = addBox(20, 0, 2, 0.12, 0.5, Y + 3, Y + 1);
  const go = (y, a, b) => { const c = Math.cos(0.5), n = Math.sin(0.5), at = (w) => [20 + w * n, w * c]; return !!wallBetween(at(a)[0], Y + y, at(a)[1], at(b)[0], Y + y, at(b)[1]); };
  assert.equal(go(1, -1, 1), true);
  assert.equal(go(1, -1, -0.5), false);
  assert.equal(go(3, -1, 1), false);
  assert.equal(go(-0.3, -1, 1), false);
  assert.equal(go(1, 0, 1), false);
  removeSolid(s);
  assert.equal(go(1, -1, 1), false);
});

test('Через открытую дверь проходят наружу и внутрь', () => {
  for (const h of [0.2, 0.5, 0.8, 1, 1.6]) for (const up of ['floor', 'hatch', 'roof']) for (const turn of [0, 0.7]) for (const off of [-0.2, 0, 0.2]) for (const out of [true, false]) for (const dt of [1 / 60, 1 / 12]) {
    if (!out && (h > 1 || up === 'hatch')) continue;   // так высоко без ступеней не шагнуть; у люка на пути лестница
    const at = (t, x, y, z, r = 0, more = {}) => { const [dx, dz] = B.rot(x, z, turn); return { id: t + x + y + z, t, g: 1, x: dx, y: Y + y, z: dz, r: r + turn, ...more }; };
    const house = [at('fnd', 0, h, 0), at('wall', 0, h, 1.5), at('wall', 1.5, h, 0, Q), at('wall', -1.5, h, 0, Q), at('doorway', 0, h, -1.5, 0, { door: { open: true } }), at(up, 0, h + 3, 0, 0, up === 'hatch' ? { door: { open: false } } : {})];
    const solids = house.flatMap((p) => { const l = pieceSolids(p, ground); for (const s of l) s.base = true; return l; });
    const pl = new Player(new THREE.Group(), new THREE.Vector3(0, Y, -3), []), p = pl.pos;
    const [x0, z0] = B.rot(off, out ? 0 : -3.2, turn), [tx, tz] = B.rot(off, out ? -4 : 0, turn);
    p.set(x0, Y + (out ? h : 0), z0); pl.grounded = true;
    let ok = false;
    for (let t = 0; t < 4 && !ok; t += dt) {
      pl.update(dt, { mx: 0, my: 1, jump: false, grab: false, sprint: true }, Math.atan2(p.x - tx, p.z - tz));
      const z = B.rot(p.x, p.z, -turn)[1];
      ok = out ? z < -2.4 : z > -0.9;
    }
    for (const s of solids) removeSolid(s);
    assert.ok(ok, `${out ? 'наружу' : 'внутрь'}: фундамент ${h}, сверху ${up}, сбоку ${off}, поворот ${turn}`);
  }
});

// Дом из сохранения: Долина готовится после загрузки, преграды ставятся заново. Сломанная стена не должна оставить невидимую копию
test('Стену старого дома взорвали: на её месте пусто, открытая дверь пропускает', async () => {
  const { UW } = await import('../game/src/underworld.js');
  const was = UW.ready, y = -400, at = (id, t, x, more = {}) => ({ id, t, g: 1, x, y, z: 0, r: 0, by: 'bot', ...more });
  const b = Object.assign(Object.create(Base.prototype), {
    pieces: new Map(), solids: new Map(), geo: new Map(), dirtyOf: new Set(), dirty: true, loadedValley: false, alarmAt: 0,
    env: { ground: () => y - 1 }, world: { me: 'я' }, player: { pos: new THREE.Vector3(500, 0, 500) }, rebuild() { throw new Error('дальше не нужно'); },
  });
  for (const p of [at('w', 'wall', 200), at('d', 'doorway', 210, { door: { open: false } })]) b.pieces.set(p.id, p);
  const shut = (x) => !!wallBetween(x, y, -1, x, y, 1);
  UW.ready = true;
  try {
    b.reground();
    assert.throws(() => b.update(0.016), /дальше не нужно/);   // первый кадр после подготовки Долины
    b.reground();
    assert.ok(shut(200) && shut(210));
    b.onEvent({ type: 'bChanged', by: 'bot', piece: at('d', 'doorway', 210, { door: { open: true } }) });
    b.onEvent({ type: 'bRemoved', by: 'bot', ids: ['w'], broke: 'body' });
    assert.equal(shut(200), false, 'на месте стены осталась невидимая преграда');
    assert.equal(shut(210), false, 'в открытой двери осталась невидимая преграда');
  } finally { UW.ready = was; for (const id of [...b.solids.keys()]) b.dropSolids(id); }
});
