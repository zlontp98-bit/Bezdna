import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { search: '' };
const { Zapper, ZAP, scatter } = await import('../game/src/zapper.js');
const { weapon } = await import('../game/src/bots/fight.js');
const { Coop } = await import('../game/src/net.js');
const { RULES } = await import('../game/src/world.js');
const { STUDIES } = await import('../game/src/workshop.js');
const T = await import('../game/vendor/three.min.js');

function gun(n = 60, targets = []) {
  const bag = { slug: n }, log = { sent: 0, say: [] };
  const inv = { count: (id) => bag[id] || 0, remove: (id, k) => { bag[id] -= k; } };
  const player = { held: 'zapper', drawn: 'zapper', drawK: 1, pos: new T.Vector3(0, 900, 0) };
  const camera = new T.PerspectiveCamera(); camera.position.set(0, 901, 0); camera.updateMatrixWorld();
  const z = new Zapper({ scene: { add() {} }, player, inv, toast: (t) => log.say.push(t), fires: { spark() {} }, targets: () => targets, aim: () => new T.Vector3(0, 901, -60), mark: () => {}, send: () => log.sent++ });
  const run = (sec, hold = true, dt = 1 / 60) => { for (let t = 0; t < sec; t += dt) { if (hold) z.press(camera, true, t === 0); z.update(dt); } };
  return { z, bag, log, run, player };
}

test('Автомат: держишь кнопку — 6 пуль в секунду, обойма 24, потом перезарядка', () => {
  for (const dt of [1 / 60, 1 / 20]) {
    const g = gun(60); g.run(2, true, dt);
    assert.ok(Math.abs(60 - g.bag.slug - 12) <= 1, `за 2 секунды ушло ${60 - g.bag.slug} при шаге ${dt}`);
  }
  const g = gun(60); g.run(5);
  assert.equal(g.bag.slug, 36); assert.ok(!g.z.loaded); assert.match(g.z.hint, /Меняю/);
  g.run(2, false); assert.ok(g.z.loaded);
  g.run(12); assert.equal(g.bag.slug, 0); assert.ok(!g.z.ready); assert.equal(g.log.sent, 60);
  g.run(1); assert.equal(g.log.sent, 60);
});

test('Автомат: пули попадают в цель перед собой, разброс растёт и проходит', () => {
  let hits = 0;
  const g = gun(24, [{ x: 0, y: 900, z: -20, y0: 0.1, y1: 1.45, r: 0.4, head: 0.98, hit: (head, id) => { assert.equal(id, 'slug'); hits++; } }]);
  g.run(1.5); assert.ok(g.z.heat > 0.015); g.run(1.5, false);
  assert.ok(hits >= 5, 'попало ' + hits); assert.equal(g.z.heat, 0); assert.equal(g.z.live.length, 0);
  for (let i = 0; i < 300; i++) { const v = scatter({ x: 0.6, y: 0, z: -0.8 }, 0.03); assert.ok(Math.abs(Math.hypot(v.x, v.y, v.z) - 1) < 1e-9); assert.ok(v.x * 0.6 - v.z * 0.8 > Math.cos(0.031)); }
});

test('Автомат: рецепты из того, что просил Андрюха, оружие изучают; в игре вместе засчитываются частые попадания', () => {
  assert.deepEqual(Object.keys(RULES.recipes.slug.cost).sort(), ['coal', 'dust', 'metal']);
  assert.deepEqual(Object.keys(RULES.recipes.zapper.cost).sort(), ['gear', 'metal', 'pdust']);
  assert.ok(STUDIES.zapper && RULES.recipes.zapper.study);
  let n = 0;
  const c = Object.assign(Object.create(Coop.prototype), { pvp: true, world: { me: 'a' }, weapon, myPose: () => [0, 0, 0], peers: new Map([['b', { cid: 1, pose: [30, 0, 0] }]]), net: { sendTo: () => n++ } });
  for (let t = 0; t < 1000; t += 1000 / ZAP.rate) c.judge('a', 'b', 'slug', 1e6 + t);
  assert.ok(n >= 6, 'засчитано ' + n);
  n = 0; for (let t = 0; t < 1000; t += 100) c.judge('a', 'b', 'spear', 2e6 + t);
  assert.ok(n <= 3);
});
