import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
globalThis.document ??= { createElement: () => ({ getContext: () => null, style: {} }) };
const THREE = await import('../game/vendor/three.min.js');
const { Inventory, ITEMS, RETIRED } = await import('../game/src/inventory.js');
const { World, RULES } = await import('../game/src/world.js');
const { FOOD } = await import('../game/src/vitals.js');
const { cooks } = await import('../game/src/meat.js');
const { Beasts, BEASTS } = await import('../game/src/beasts.js');
const { Puppet, sculpt, MAX_BONES } = await import('../game/src/beast-view.js');
const { moveBeast } = await import('../game/src/beast-moves.js');
const { Fights } = await import('../game/src/bots/fight.js');
const { Hunters } = await import('../game/src/bots/hunter.js');
const { heightAt } = await import('../game/src/terrain.js');

const make = () => {
  const store = { get: (k, d) => d, set() {} }, inv = new Inventory(store), world = new World(store, inv), s = { now: 1e6, hurt: 0, said: [] };
  world.now = () => s.now;
  const player = { pos: new THREE.Vector3(0, 999, 0), vel: new THREE.Vector3(), cells: new Map(), grounded: true, held: 'spear' };
  const beasts = new Beasts({ scene: new THREE.Scene(), player, inv, world, toast: (t) => s.said.push(t), vitals: { hurt: (n) => { s.hurt += n; } } });
  beasts.floor = (zone, x, z) => heightAt(x, z);   // только земля: без ручьёв и камней
  return Object.assign(s, { inv, world, player, beasts });
};
// зверь на ровном месте луга и герой в d метрах от него
const meet = (g, kind, d) => {
  const s = g.beasts.add(kind + ':t', kind, 'top', new THREE.Vector3(140, heightAt(140, 60), 60), () => 0, {});
  g.player.pos.set(140, heightAt(140, 60 + d), 60 + d);
  g.beasts.settle = () => {}; g.beasts.show = () => {}; g.beasts.pose = () => {};
  return s;
};
const run = (g, sec, each = () => {}) => { for (let t = 0; t < sec; t += 1 / 30) { g.now += 1000 / 30; each(t); g.player.pos.y = heightAt(g.player.pos.x, g.player.pos.z); g.beasts.update(1 / 30, false, true, g.player.pos); } };
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('Добыча: мясо, кожа и кости с каждого зверя, один раз, потом он возвращается', () => {
  const g = make(), evs = [];
  g.world.on((ev) => ev.type === 'hunted' && evs.push(ev));
  for (const kind in BEASTS) {
    const id = kind + ':0', n = evs.length;
    g.world.send({ type: 'hunt', id, kind }); g.world.send({ type: 'hunt', id, kind });
    assert.equal(evs.length, n + 1);
    for (const k in evs[n].reward) assert.ok(ITEMS[k] && !RETIRED.has(k), k);
    assert.ok(evs[n].reward.meat > 0 && evs[n].reward.hide > 0, kind);
    assert.equal(evs[n].reward.bone > 0, kind !== 'ushan', 'костей нет только у ушана');
    const back = RULES.mob[kind].respawnMs(id);
    assert.ok(back >= 4 * 60000 && back <= 12 * 60000);
  }
  assert.equal(g.inv.count('meat'), 12);
});

test('Мясо жарится на костре, жареное помогает лучше сырого', () => {
  assert.equal(cooks('meat'), 'fried_meat');
  assert.ok(FOOD.fried_meat.fx[0] * FOOD.fried_meat.fx[1] > FOOD.meat.fx[0] * FOOD.meat.fx[1]);
});

test('Модели: все лепятся, суставов хватает, позы без ошибок', () => {
  for (const kind in BEASTS) {
    while (!sculpt(kind, 1e9));
    const P = new Puppet(kind);
    assert.ok(P.bones.length <= MAX_BONES);
    for (const state of ['idle', 'walk', 'flee', 'aim', 'ram', 'rest', 'chase', 'crouch', 'leap', 'die']) {
      const s = { kind, state, v: 3, ph: 1, t: 0.2, seed: 1, low: 0.5, breath: -1, graze: true };
      P.reset(); moveBeast(s, P, 1 / 30, 1, 0.3); P.apply();
      for (const q of [...P.u.uQ.value, ...P.u.uT.value]) assert.ok(Number.isFinite(q.x + q.y + q.z), kind + ' ' + state);
    }
  }
});

test('Ушан и долгоног удирают, к крадущемуся подпускают ближе', () => {
  for (const kind of ['ushan', 'dolgonog']) {
    const d = BEASTS[kind].see * 0.7, g = make(), s = meet(g, kind, d);
    g.player.sneaking = true; run(g, 1.5);
    assert.notEqual(s.state, 'flee', 'крадущегося не заметил');
    g.player.sneaking = false; run(g, 3);
    assert.ok(flat(s.p, g.player.pos) > d + 6, kind + ' убежал');
    assert.equal(g.hurt, 0);
  }
});

test('Валунник мирный, а после удара таранит, и от него можно отскочить', () => {
  const g = make(), s = meet(g, 'valunnik', 6);
  run(g, 6); assert.equal(g.hurt, 0);
  g.player.pos.set(s.p.x, 0, s.p.z + 6);
  g.beasts.strike(s, 22); run(g, 5);
  assert.ok(g.hurt >= BEASTS.valunnik.dmg, 'протаранил');
  const h = make(), q = meet(h, 'valunnik', 6);
  h.beasts.strike(q, 22);
  run(h, 8, () => { if (q.state === 'ram') h.player.pos.x += 7 / 30; });
  assert.equal(h.hurt, 0, 'успел в сторону');
});

test('Череполов нападает сам, но от него можно убежать', () => {
  const g = make(), s = meet(g, 'cherepolov', 10);
  run(g, 6);
  assert.ok(g.hurt >= BEASTS.cherepolov.dmg && g.hurt <= BEASTS.cherepolov.dmg * 5, 'укусил: ' + g.hurt);
  const h = make(), q = meet(h, 'cherepolov', 12);
  run(h, 16, () => { h.player.pos.z += 8.6 / 30; });
  assert.equal(h.hurt, 0);
  assert.ok(!q.prey, 'отстал');
});

test('Удары, болты и огонь убивают, добыча падает в рюкзак, зверь возвращается, когда героя рядом нет', () => {
  const g = make(), s = meet(g, 'cherepolov', 2);
  const m = g.beasts.near.length ? [] : (run(g, 0.05), g.beasts.marks());
  assert.equal(m.length, 3);
  m[0].hit(false, 'flame'); m[1].hit(false, 'flame');
  assert.equal(s.hp, 90, 'одна струя не жжёт трижды');
  m[2].hit(true, 'bolt');
  assert.equal(s.hp, 0);
  assert.equal(g.inv.count('bone'), 4);
  run(g, 5); assert.equal(s.state, 'gone');
  g.now += 13 * 60000; run(g, 0.1); assert.equal(s.state, 'gone', 'не на глазах');
  g.player.pos.z += 80; run(g, 0.1);
  assert.equal(s.hp, BEASTS.cherepolov.hp);
});

test('Боты: дерутся со зверем по-настоящему, добыча их, на опасных ходят только с копьём', () => {
  const g = make(), s = meet(g, 'valunnik', 60), bot = { id: 'bot:1', hp: 100, inv: {}, av: { pos: s.p.clone(), vel: new THREE.Vector3() }, T: { brave: 0.5 }, arms: 'axe' };
  let act = null, bit = 0;
  g.beasts.bots = () => ({ list: [], act: (b, ev) => { act = [b, ev]; }, wound: (b, n) => { bit += n; } });
  for (let i = 0; i < 20 && s.hp > 0; i++) { Fights.wound(s.foe, 14, bot); run(g, 0.05); }
  assert.equal(act[0], bot); assert.deepEqual([act[1].type, act[1].kind, act[1].bot], ['hunt', 'valunnik', true]);
  assert.ok(bit > 0, 'зверь даёт сдачи');
  const H = { ...Hunters, ranged: (b) => !!b.bow };
  assert.ok(!H.canHunt(bot, s.foe) && H.canHunt({ ...bot, arms: 'spear' }, s.foe) && H.canHunt(bot, { kind: 'ushan' }));
  assert.ok(!H.canHunt({ ...bot, arms: 'spear' }, { kind: 'dolgonog' }) && H.canHunt({ ...bot, bow: 1 }, { kind: 'dolgonog' }));
});

test('Боты не выбивают всех: половину каждого вида оставляют', () => {
  const g = make();
  for (let n = 0; n < 4; n++) g.beasts.add('ushan:' + n, 'ushan', 'valley', new THREE.Vector3(), () => 0, {});
  const [a, b] = g.beasts.list;
  assert.equal(g.beasts.game().length, 4);
  a.hp = 0; assert.equal(g.beasts.game().length, 3);
  b.hp = 0; assert.equal(g.beasts.game().length, 0);
});

test('Звери не застревают: обходят камни и кручи, из тупика выходят, при перестройке карта обновляется', () => {
  for (const kind in BEASTS) {
    const g = make(), s = meet(g, kind, 60);
    // стена высотой 6 м буквой П с открытым выходом к герою: зверь внутри, за ним тупик
    const wall = (x, z) => Math.abs(x - 140) <= 7 && z >= 46 && z <= 62 && (z <= 47 || Math.abs(x - 140) >= 6);
    g.beasts.floor = (zone, x, z) => (wall(Math.round(x), Math.round(z)) ? 1e9 : s.home.y);
    s.p.set(140, s.home.y, 52);
    let still = 0, worst = 0, old = s.p.clone(), left = false;
    run(g, 60, (t) => {
      // герой то гонит зверя в тупик, то стоит далеко
      g.player.pos.set(140, 0, t % 30 < 15 ? s.p.z + 7 : 130); s.hp = s.K.hp;
      assert.ok(!wall(Math.round(s.p.x), Math.round(s.p.z)), kind + ' в стене');
      if (s.p.distanceTo(old) > 0.2 || !['walk', 'flee', 'back'].includes(s.state)) { still = 0; old.copy(s.p); } else worst = Math.max(worst, still += 1 / 30);
      if (s.p.z > 63) left = true;
    });
    assert.ok(worst < 4, `${kind} стоял ${worst.toFixed(1)} с`);
    if (!s.K.dmg) assert.ok(left, kind + ' не вышел из тупика');
  }
  const g = make(), s = meet(g, 'ushan', 30);
  run(g, 5);
  assert.ok(s.map.done);
  g.world.emit({ type: 'bPlaced', piece: { id: 'q', x: 142, z: 60 }, by: 'x' });
  assert.equal(s.map, null);
});
