import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { World, RULES } = await import('../game/src/world.js');
const { pieceSolids } = await import('../game/src/base.js');
const { groundAt, removeSolid } = await import('../game/src/solids.js');
const B = await import('../game/src/build/engine.js');

const Q = Math.PI / 2, Y = 400;   // высоко над землёй: опора только дом
const mem = () => { const data = new Map(); return { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }; };
const at = (id, t, x, y, z, r = 0, g = 1, more = {}) => ({ id, t, g, x, y: Y + y, z, r, by: 'bot:x', at: 0, ...more });
const box = (g, r = 0) => {
  const l = [at('f', 'fnd', 0, 0, 0, 0, g), at('w1', 'wall', 0, 0, 1.5, 0, g), at('w2', 'wall', 0, 0, -1.5, 0, g), at('w3', 'wall', 1.5, 0, 0, Q, g), at('w4', 'wall', -1.5, 0, 0, Q, g)];
  return l.map((p) => { const [x, z] = B.rot(p.x, p.z, r); return { ...p, x, z, r: p.r + r }; });
};
const tent = (g) => { const T = B.TR; return [at('f', 'tfnd', 0, 0, 0, 0, g), at('w1', 'wall', 0, 0, -T, 0, g), at('w2', 'wall', 0.75, 0, T / 2, Math.PI / 3, g), at('w3', 'wall', -0.75, 0, T / 2, -Math.PI / 3, g)]; };
function game(pieces, by) {
  const world = new World(mem()), clock = { t: 1e12 };
  world.now = () => clock.t;
  world.auth.base.pieces = pieces.map((p) => ({ ...p, by: by || world.me }));
  return { world, has: (id) => world.auth.base.pieces.some((p) => p.id === id), boom: (x, y, z) => { world.send({ type: 'bomb', x, y, z }); clock.t += 6001; world.tickBombs(); } };
}
const need = { 1: 1, 2: 2, 3: 4 };

test('Заряд сверху ломает крышу любого вида и материала, у своего дома и у чужого', () => {
  for (const by of [undefined, 'bot:x']) for (const g of [1, 2, 3]) for (const t of ['floor', 'roof', 'hatch', 'troof', 'tfloor']) {
    const tri = B.isTri(t), top = at('r', t, 0, 3, 0, 0, g, t === 'hatch' ? { door: { open: false } } : {}), house = [...(tri ? tent(g) : box(g)), top];
    const solids = pieceSolids(top, () => 0);
    // середина и у самых краёв, прямо над стеной
    for (const [x, z] of tri ? [[0, 0], [0, -0.8], [0.4, 0.3]] : [[0, 0], [1.35, 0], [-1.35, 0.6], [0, 1.35], [0, -1.35], [1.3, 1.3]]) {
      const y = groundAt(x, z, Y + 6), G = game(house, by), name = `${t} ступень ${g} ${x},${z} ${by}`;
      assert.ok(y > Y + 2.9 && Math.abs(B.topAt(top, x, z) - y) < 0.15, `${name}: верх ${B.topAt(top, x, z)}, а стоят на ${y}`);
      const n = t === 'hatch' ? 1 : need[g];   // у люка сперва выбивает крышку
      for (let k = 1; k <= n; k++) { G.boom(x, y, z); if (t !== 'hatch') assert.equal(G.has('r'), k < n, `${name}: заряд ${k}`); }
      if (t === 'hatch') assert.ok(!G.world.auth.base.pieces.find((p) => p.id === 'r')?.door, name);
      for (const w of ['f', 'w1', 'w2', 'w3']) assert.ok(G.has(w), `${name}: ${w} цела`);
    }
    for (const s of solids) removeSolid(s);
  }
});

test('Повёрнутая крыша ломается так же', () => {
  for (const r of [0.4, Q, 2.3]) {
    const [x, z] = B.rot(0.5, 1, r), top = at('r', 'roof', 0, 3, 0, r), G = game([...box(1, r), top]);
    G.boom(x, Y + 3 + 0.1 + B.RH * (1 / 3 + 0.5), z);
    assert.ok(!G.has('r') && G.has('w1') && G.has('w3'), String(r));
  }
});

test('Вплотную к стене второго этажа ломает стену, посреди этажа — пол; внизу всё по-прежнему', () => {
  const two = [...box(1), at('r', 'floor', 0, 3, 0), at('u', 'wall', 0, 3, 1.5), at('v', 'wall', 1.5, 3, 0, Q), at('c', 'floor', 0, 6, 0)];
  const a = game(two); a.boom(0, Y + 3, 1);
  assert.ok(!a.has('u') && a.has('r') && a.has('w1'));
  const b = game(two); b.boom(-0.3, Y + 3, 0);
  assert.ok(!b.has('r') && b.has('w1'));
  const c = game([...box(1), at('r', 'floor', 0, 3, 0)]); c.boom(0, Y, 0.4);
  assert.ok(!c.has('w1') && c.has('f') && c.has('r'));
  assert.equal(RULES.bomb.main, 275);
});

test('На крыше в одну клетку заряд кладётся, куда бы ни смотрел герой: у края, а не за ним', async () => {
  const { Bombs } = await import('../game/src/bomb.js');
  for (const t of ['floor', 'roof']) {
    const top = at('r', t, 0, 3, 0), solids = pieceSolids(top, () => 0);
    for (let k = 0; k < 12; k++) {
      const me = { inv: { held: { id: 'charge' } }, player: { grounded: true, pos: { x: 0.4, y: groundAt(0.4, 0.2, Y + 6), z: 0.2 } } };
      Bombs.prototype.find.call(me, k * Math.PI / 6);
      assert.ok(me.spot, `${t} ${k}: некуда положить`);
      const y = B.topAt(top, me.spot.x, me.spot.z);
      assert.ok(y !== null && Math.abs(y - me.spot.y) < 0.15, `${t} ${k}: не на крыше`);
    }
    for (const s of solids) removeSolid(s);
  }
});
