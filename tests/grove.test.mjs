import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
import { Inventory, ITEMS } from '../game/src/inventory.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwGround, buildUnderworld, meadow } = await import('../game/src/underworld.js');
const { Player } = await import('../game/src/player.js');
const { groveLayout, registerGrove, beginRide, REGROW, branchPoint, resinFor, resinChance, RESINS } = await import(
  '../game/src/grove.js'
);
const { setUwSpace } = await import('../game/src/terrain.js');
const { groundAt } = await import('../game/src/solids.js');
const { Expedition } = await import('../game/src/expedition.js');

const scene = new T.Scene();
buildUnderworld(scene);
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
registerGrove(grove);
const player = new Player(scene, new T.Vector3(), []);
const p = player.pos;
function reset(x, y, z) {
  player.safe.set(x, y, z);
  player.respawn();
}
function tick(input = {}, yaw = 0) {
  player.update(1 / 30, { mx: 0, my: 0, jump: false, grab: false, sprint: false, ...input }, yaw);
}

// Между точками маршрута бот только поворачивается, отклоняет стик и прыгает.
function walk(x, y, z, hop = false) {
  for (let f = 0; f < 80; f++) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < 0.32 && Math.abs(p.y - y) < 0.5 && player.grounded) return;
    tick({ my: Math.min(1, d * 1.6), jump: hop && f === 0 }, Math.atan2(p.x - x, p.z - z));
  }
  assert.fail(JSON.stringify({ target: [x, y, z], stopped: p.toArray() }));
}

test('Подъём по коре с земли и проход по нижней ветви', () => {
  for (const tree of grove.trees) {
    const b = tree.arms[0],
      a = b.angle - 0.5;
    const x = tree.x + 11.32 * Math.cos(a),
      z = tree.z + 11.32 * Math.sin(a);
    reset(x, uwGround(x, z), z);
    for (let i = 0; i < 280; i++) {
      tick({ my: 1, grab: i === 0 }, Math.PI / 2 - a);
      if (player.grounded && p.y > b.y - 0.1) break;
    }
    assert.ok(player.grounded && Math.abs(p.y - b.y) < 0.2, JSON.stringify([tree.seed, p, player.climbing, b.y]));
    for (let i = 2; i <= 9; i++) walk(...branchPoint(b, i / 10));
    assert.ok(!meadow(p.x, p.z));
  }
});

test('Разновысотные лианы в обе стороны, посадка на ветку без урона', () => {
  assert.ok(grove.vines.length > 4);
  for (const v of grove.vines)
    for (const reverse of [false, true]) {
      const [x, , z] = reverse ? v.b : v.a;
      const [ex, , ez] = reverse ? v.a : v.b;
      reset(x, uwGround(x, z), z);
      assert.equal(beginRide(player, v, reverse), false);
      reset(x, groundAt(x, z, (reverse ? v.b : v.a)[1]), z);
      const start = player.st;
      assert.ok(beginRide(player, v, reverse));
      for (let i = 0; i < 220 && player.ride; i++) tick({ my: 1 });
      assert.equal(player.ride, null);
      assert.ok(player.grounded && player.st < start && player.st > 0);
      assert.equal(player.landHurt, 0);
      assert.ok(Math.hypot(p.x - ex, p.z - ez) < 0.1);
      assert.ok(Math.abs(groundAt(ex, ez, p.y) - p.y) < 0.01);
    }
});

test('Плод экономит силы, повторный хват отпускает лиану, прыжок отталкивает', () => {
  const v = grove.vines[0],
    [x, y, z] = v.a;
  for (const jump of [false, true]) {
    reset(x, groundAt(x, z, y), z);
    const start = player.st;
    player.bellGrip = 8;
    assert.ok(beginRide(player, v, false));
    for (let i = 0; i < 45; i++) tick({ my: 1 });
    assert.equal(player.st, start);
    assert.ok(player.bellGrip > 6 && player.bellGrip < 7);
    tick({ my: 1, jump, grab: !jump });
    assert.equal(player.ride, null);
    assert.ok(!player.grounded && Math.hypot(player.vel.x, player.vel.z) > 4);
    if (jump) assert.ok(player.vel.y > 0);
    player.respawn();
    assert.equal(player.bellGrip, 0);
  }
});

test('Побеги и плоды исчезают до срока отрастания даже после загрузки', () => {
  const data = new Map(),
    visible = [];
  const store = { get: (k, fallback) => data.get(k) ?? fallback, set: (k, v) => data.set(k, v) };
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player,
    scene,
    store,
    state: { picked: {} },
    inv: new Inventory(store),
    nodes: [],
    inside: false,
    toast() {},
    canopy: { setNode: (i, show) => (visible[i] = show) },
  });
  grove.nodes.forEach(({ pos, id, count }, i) => {
    exp.node(pos, id, count);
    exp.nodes.at(-1).groveIndex = i;
  });
  for (const id of ['twig', 'bellfruit']) {
    const n = exp.nodes.find((node) => node.id === id);
    reset(...n.pos);
    exp.near = null;
    exp.updateNodes(0);
    assert.equal(exp.near, n);
    const before = Date.now();
    exp.act();
    assert.equal(exp.inv.count(id), n.count);
    exp.state = JSON.parse(data.get('bezdna.expedition'));
    const record = exp.state.picked[n.key];
    assert.ok(record.until >= before + REGROW[id] && record.until <= Date.now() + REGROW[id]);
    exp.updateNodes(0);
    assert.equal(visible[n.groveIndex], false);
    assert.equal(exp.near, null);
    record.until = 0;
    exp.updateNodes(0);
    assert.ok(visible[n.groveIndex]);
    assert.equal(exp.near, n);
  }
});

test('Спальник в жилой зоне, проверка края, чужого лагеря, стен и опоры в доме', async () => {
  const { previewSpot, overlapsPiece } = await import('../game/src/camp-view.js');
  const { addBox, removeSolid } = await import('../game/src/solids.js');
  const base = { world: { me: 'me' }, pieces: new Map() };
  const location = (offset) => {
    const x = UW.CX + offset;
    reset(x, uwGround(x, UW.CZ), UW.CZ);
  };
  const spot = (objs = []) => previewSpot(player, Math.PI / 2, 'bedroll', objs, base);
  location(100);
  assert.ok(spot().why);
  location(81.9);
  assert.ok(spot().why);
  location(91);
  const bed = spot();
  assert.equal(bed.why, '');
  assert.ok(spot([bed]).why);
  base.pieces.set(1, { t: 'heart', x: bed.x, z: bed.z, auth: ['other'] });
  assert.ok(spot().why);
  base.pieces.clear();
  const wall = addBox(bed.x, bed.z, 1.5, 0.1, 0, bed.y + 3, bed.y);
  try {
    assert.ok(spot().why);
  } finally {
    removeSolid(wall);
  }
  const floor = addBox(bed.x, bed.z, 3, 1.5, 0, bed.y + 1, bed.y - 1);
  try {
    reset(bed.x + 1.65, bed.y + 1, bed.z);
    const inside = spot();
    assert.equal(inside.why, '');
    assert.equal(inside.y, bed.y + 1);
    assert.ok(overlapsPiece(inside, { ...inside, y: inside.y + 1.5, r: 0, hx: 0.12, hz: 1.5, hy: 1.5 }));
    assert.ok(!overlapsPiece(inside, { ...inside, y: inside.y + 2.9, r: 0, hx: 1.5, hz: 1.5, hy: 0.1 }));
  } finally {
    removeSolid(floor);
  }
});

test('С нижней ветви до кроны хватает сил при отдыхе на развилках', () => {
  for (const tree of grove.trees) {
    let arm = tree.arms[0];
    for (let step = 0; step < 6 && arm.y - tree.y < 55; step++) {
      reset(...branchPoint(arm, 3.32 / (arm.length - arm.base)));
      for (let i = 0; i < 460; i++) {
        tick({ my: 1, grab: i === 0 }, Math.atan2(p.x - tree.x, p.z - tree.z));
        if (player.grounded && p.y > arm.y + 2) break;
      }
      assert.ok(player.grounded && p.y > arm.y + 2 && player.st > 0, JSON.stringify([tree.seed, arm.tier, p]));
      arm = tree.arms.find((b) => Math.abs(p.y - b.y) < 0.2);
      assert.ok(arm);
    }
    assert.ok(arm.y - tree.y >= 55);
  }
});

test('После отпускания стика остаётся инерция, торможение возвращает к исходной развилке', () => {
  const v = grove.vines[0],
    [x, y, z] = v.a;
  reset(x, groundAt(x, z, y), z);
  assert.ok(beginRide(player, v, false));
  for (let i = 0; i < 25; i++) tick({ my: 1 });
  const mid = p.clone();
  for (let i = 0; i < 10; i++) tick();
  assert.ok(p.distanceTo(mid) > .6 && player.ride.speed > 0);
  for (let i = 0; i < 110 && player.ride; i++) tick({ my: -1 });
  assert.ok(player.grounded && !player.ride && Math.hypot(p.x - x, p.z - z) < 0.1);
});

test('Смола достаётся за три удара, полный рюкзак не уничтожает находку', () => {
  const data = new Map();
  const store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store);
  let shakes = 0,
    falls = 0;
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player,
    scene,
    store,
    inv,
    nodes: [],
    state: { picked: {}, groveSeed: 17 },
    inside: false,
    toast() {},
    canopy: { setNode() {}, shake: () => shakes++, fell: () => falls++ },
  });
  const shoot = grove.nodes.find((n) => n.kind === 'down' && resinFor(17, n));
  const resin = resinFor(17, shoot);
  assert.ok(RESINS.includes(resin));
  assert.ok(resinChance(55) > resinChance(10));
  exp.node(shoot.pos, 'log', 6);
  const n = exp.nodes[0];
  Object.assign(n, { shoot, groveIndex: 0 });
  reset(...n.pos);
  exp.updateNodes(0);
  assert.equal(n.resin, resin);
  inv.add('stone', 14 * ITEMS.stone.max);
  inv.active = 1;
  exp.chop(n);
  assert.equal(n.hits, undefined);
  inv.active = 0;
  const hit = () => {
    exp.chopDelay = 0;
    exp.chop(n);
    assert.ok(player.swingT > 0 && exp.blow.n === n);
    exp.strike(exp.blow); // топор дошёл до ствола
  };
  hit();
  hit();
  hit();
  assert.equal(inv.count('log'), 0);
  assert.equal(n.hidden, false);
  inv.remove('stone', ITEMS.stone.max);
  hit();
  hit();
  assert.deepEqual([shakes, falls], [5, 1]);
  assert.equal(inv.count('log'), 6);
  assert.equal(inv.count(resin), 1);
  assert.equal(shoot.solid.off, true);
  exp.state = JSON.parse(data.get('bezdna.expedition'));
  assert.equal(exp.state.resins[resin], 1);
  assert.ok(exp.state.picked[n.key].until > Date.now());
  exp.state.picked[n.key].until = 1234;
  exp.updateNodes(0);
  assert.equal(n.resin, resinFor(17, shoot, 1234));
  assert.equal(shoot.solid.off, false);
  assert.equal(n.hidden, false);
});

test('Материнское дерево — от входа до трёх цветов на одном запасе вещей, без переносов', async () => {
  const { section } = await import('../game/src/mother-tree.js');
  const tree = grove.trees[0],
    a = tree.arms[0].angle - 0.5;
  const data = new Map(),
    store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store);
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player,
    grove,
    inv,
    store,
    stock: true,
    state: { pending: {} },
    toast() {},
    travel(pos) {
      reset(...pos);
    },
  });
  exp.toGrove();
  for (let f = 0; f < 120 && Math.hypot(p.x - tree.x, p.z - tree.z) >= 11.45; f++) tick({ my: 1 }, Math.PI / 2 - a);
  let count = 0;
  for (const tier of [0, 2, 5, 7, 10, 12, 14, 16, 18]) {
    const b = tree.arms[tier];
    for (let i = 0; i < 430; i++) {
      const c = section(tree, p.y - tree.y);
      tick({ my: 1, grab: i === 0 }, Math.atan2(p.x - c.x, p.z - c.z));
      if (player.grounded && p.y > b.y - 0.3) break;
    }
    assert.ok(player.grounded && Math.abs(p.y - b.y) < 0.3 && player.st > 0, JSON.stringify([tier, p, player.st]));
    assert.ok(exp.atValley());
    for (let f = 0; f < 16; f++) tick();
    walk(...branchPoint(b, 3.55 / (b.length - b.base)));
    if ([2, 12, 18].includes(tier)) {
      for (let i = 3; i <= 10; i++) walk(...branchPoint(b, i * 0.092));
      exp.valley = exp.atValley();
      exp.flower = exp.findBloom();
      assert.equal(exp.flower, count++);
      exp.act();
      exp.state = JSON.parse(data.get('bezdna.expedition'));
      assert.equal(exp.flowerCount(), count);
      assert.equal(exp.findBloom(), -1);
      exp.remember(count - 1);
      for (let i = 9; i >= 3; i--) walk(...branchPoint(b, i * 0.092));
    }
    walk(...branchPoint(b, 3.32 / (b.length - b.base)));
    for (let f = 0; f < 130; f++) tick();
  }
  assert.equal(inv.count('glub'), 12);
  assert.equal(inv.count('sail'), 1);
  assert.equal(player.landHurt, 0);
});

test('Материнское дерево — после третьего цветка награда ждёт в журнале, если рюкзак полон', () => {
  const data = new Map(),
    store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store);
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player,
    grove,
    inv,
    store,
    state: { pending: { log: 2 }, flowers: 3 },
    toast() {},
    valley: true,
  });
  reset(...grove.blooms[2]);
  tick();
  inv.slots.fill({ id: 'stone', n: 20 });
  exp.remember(2);
  exp.state = JSON.parse(data.get('bezdna.expedition'));
  assert.deepEqual(exp.state.pending, { log: 2, glub: 12, sail: 1 });
  inv.slots.fill(null);
  exp.take();
  exp.remember(2);
  assert.equal(inv.count('glub'), 12);
  assert.equal(inv.count('sail'), 1);
  assert.equal(inv.count('log'), 2);
});

test('Поперечная раскачка передаёт импульс в прыжок с лианы', () => {
  const v = grove.vines[0];
  const [x, y, z] = v.a;
  for (const sign of [-1, 1]) {
    reset(x, groundAt(x, z, y), z);
    assert.ok(beginRide(player, v, false));
    for (let i = 0; i < 60; i++) tick({ my: 1 });
    const before = p.clone();
    for (let i = 0; i < 12; i++) tick({ mx: sign });
    assert.ok(p.distanceTo(before) > 0.35);
    tick({ mx: sign, jump: true });
    const side = (player.vel.z * (v.b[0] - x) - player.vel.x * (v.b[2] - z)) / v.length;
    assert.ok(!player.ride && side * sign > 1 && player.vel.y > 0);
  }
});

test('Проходимые ветви и корни не входят в жилую зону, все находки имеют опору', async () => {
  const { skin } = await import('../game/src/mother-tree.js');
  for (const tree of grove.trees)
    for (const limb of [...tree.roots, ...tree.arms, ...tree.forks]) {
      skin(limb, (a, b, c, d) => {
        for (const [x, , z] of [a, b, c, d]) assert.ok(!meadow(x, z));
      });
    }
  for (const node of grove.nodes) {
    const [x, y, z] = node.pos;
    assert.ok(Math.abs(groundAt(x, z, y) - y) < 0.6, JSON.stringify([node.tree, node.pos]));
  }
});

test('Через минуту на пеньке есть росток, но рубить можно лишь через две', () => {
  let stage;
  const shoot = grove.nodes[0];
  const n = { shoot, pos: shoot.pos, key: 'shoot:0', groveIndex: 0, id: 'log', side: false };
  const held = { until: Date.now() + REGROW.log, left: 0 };
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player,
    scene,
    inside: false,
    nodes: [n],
    state: { picked: { [n.key]: held }, groveSeed: 17 },
    canopy: {
      setNode(i, visible, rich, sprouting) {
        stage = [visible, sprouting];
      },
    },
  });
  reset(...n.pos);
  exp.updateNodes(0);
  assert.deepEqual(stage, [false, false]);
  held.until = Date.now() + 59000;
  exp.updateNodes(0);
  assert.deepEqual(stage, [false, true]);
  assert.ok(!exp.near);
  held.until = Date.now() - 1;
  exp.updateNodes(0);
  assert.deepEqual(stage, [true, false]);
  assert.equal(exp.near, n);
});

test('Крутые развилки — без хвата скользим, с хватом доходим до конца каждой ветви', () => {
  let jumps = 0;
  for (const t of grove.trees) {
    const forks = t.forks.filter((b) => b.steep && !b.split);
    assert.ok(forks.length >= 3);
    for (const b of forks) {
      const span = b.length - b.base,
        dir = -Math.PI / 2 - b.angle;
      reset(...branchPoint(b, 7 / span));
      const start = p.y;
      let slid = false;
      for (let f = 0; f < 25; f++) {
        tick();
        slid ||= player.sliding;
      }
      assert.ok(slid && p.y < start - 2 && !player.climbing);
      reset(...branchPoint(b, 3.8 / span));
      let climbed = false;
      for (let i = 0; i < 240; i++) {
        tick({ my: 1, grab: i === 0 }, dir);
        climbed ||= player.climbing;
        if (p.y > b.y + 5 && player.grounded && !player.sliding) break;
      }
      const run = Math.min(b.run, span * 0.42);
      assert.ok(climbed && p.y > b.y + run * 1.3 - 0.55 && player.grounded);
      for (let u = (4 + run) / span + 0.06; u < 0.96; u += 0.09) walk(...branchPoint(b, u));
      walk(...branchPoint(b, 0.96));
      if (!b.jumpTo) continue;
      walk(...branchPoint(b, 0.98, 0.79));
      const target = branchPoint(b.jumpTo, 0.98, -0.79);
      const x = (p.x + target[0]) / 2,
        z = (p.z + target[2]) / 2;
      assert.ok(groundAt(x, z, p.y) < p.y - 2);
      assert.ok(target[1] > p.y + 0.5);
      walk(...target, true);
      assert.equal(player.landHurt, 0);
      jumps++;
    }
  }
  assert.equal(jumps, 3);
});

test('На боковые деревья можно вылезти по стволу до самой верхушки', async () => {
  const { section } = await import('../game/src/mother-tree.js');
  for (const [id, t] of grove.trees.entries()) {
    if (t.mother) continue;
    const b = t.arms[id < 4 || id % 2 ? 7 : 8];
    reset(...branchPoint(b, 3.32 / (b.length - b.base)));
    for (let k = 0; k < 5 && p.y - t.y < t.height - 0.2; k++) {
      const h = p.y;
      for (let f = 0; f < 450; f++) {
        const c = section(t, p.y - t.y);
        tick({ my: 1, grab: f === 0 }, Math.atan2(p.x - c.x, p.z - c.z));
        if (player.grounded && p.y > h + 1) break;
      }
      assert.ok(player.grounded && p.y > h + 1);
      const next = t.arms.find((b) => Math.abs(p.y - b.y) < 0.2);
      if (!next) break;
      walk(...branchPoint(next, 3.32 / (next.length - next.base)));
      for (let f = 0; f < 130; f++) tick();
    }
    assert.ok(Math.abs(p.y - t.y - t.height) < 0.3, JSON.stringify([id, t.height, p.y - t.y]));
  }
});

test('Складки коры из Blender задают границу хвата между кольцами ствола', async () => {
  const { section, radiusAt, insideBole } = await import('../game/src/mother-tree.js');
  for (const tree of grove.trees) {
    for (const u of [0.173, 0.34, 0.583, 0.76, 0.9]) {
      const h = u * tree.height,
        c = section(tree, h);
      const radii = [];
      for (let j = 0; j < 64; j++) {
        const a = (j * Math.PI) / 32,
          r = radiusAt(c, a);
        radii.push(r);
        const touches = (d) => insideBole(tree, c.x + (r + d) * Math.cos(a), c.z + (r + d) * Math.sin(a), tree.y + h);
        assert.ok(touches(-0.025));
        assert.ok(!touches(0.025));
      }
      assert.ok(Math.max(...radii) - Math.min(...radii) > 0.35);
    }
  }
  const t = grove.trees[0];
  assert.ok(Math.abs(section(t, 115).x - t.x) > 10);
  assert.equal(t.forks.filter((b) => b.leader).length, 2);
});

test('Ловим середину в полёте с двух сторон, прыгаем с инерцией и не липнем снова', () => {
  const v = grove.vines[1];
  const dx = (v.b[0] - v.a[0]) / v.length, dz = (v.b[2] - v.a[2]) / v.length;
  const exp = Object.assign(Object.create(Expedition.prototype), { valley: true, grove, player });
  for (const sign of [-1, 1]) {
    const x = (v.a[0] + v.b[0]) / 2, z = (v.a[2] + v.b[2]) / 2;
    const y = (v.a[1] + v.b[1]) / 2 - v.sag - 2;
    reset(x, y, z);
    player.grounded = false;
    // Вход по касательной к середине, в том числе снизу вверх.
    player.vel.set(dx * 6 * sign, 6 * sign * (v.b[1] - v.a[1]) / v.length, dz * 6 * sign);
    p.set(x - dz * 2, y, z + dx * 2);
    assert.equal(exp.findVine(), null);
    p.set(x, y - 2, z);
    assert.equal(exp.findVine(), null);
    p.set(x, y, z);
    assert.ok(exp.grabVine());
    assert.equal(player.ride.reverse, sign < 0);
    assert.ok(Math.abs(player.ride.t - .5) < .001);
    for (let i = 0; i < 7; i++) tick();
    assert.ok(player.ride.load > .25);
    tick({ jump: true });
    assert.ok(!player.ride && player.vel.y > 6 && player.launchT > 0);
    assert.ok((player.vel.x * dx + player.vel.z * dz) * sign > 2);
    assert.equal(exp.findVine(), null);
    const before = p.clone();
    tick();
    assert.ok(p.y > before.y && p.distanceTo(before) > .15);
  }
});

test('На спуске лиана разгоняет без стика, при 30 и 60 кадрах траектории близки', () => {
  const v = grove.vines[1];
  const reverse = v.b[1] > v.a[1];
  const [x, y, z] = reverse ? v.b : v.a;
  const run = (fps) => {
    reset(x, groundAt(x, z, y), z);
    assert.ok(beginRide(player, v, reverse));
    for (let i = 0; i < fps; i++)
      player.update(1 / fps, { mx: .6, my: 0, jump: false, grab: false, sprint: false }, 0);
    assert.ok(player.ride.speed > 4 && player.ride.swing > .3);
    return p.clone();
  };
  assert.ok(run(30).distanceTo(run(60)) < .17);
  player.respawn();
});

test('Короткий хват перед касанием срабатывает в воздухе, без нажатия и после паузы — нет', () => {
  const v = grove.vines[0];
  const x = (v.a[0] + v.b[0]) / 2, z = (v.a[2] + v.b[2]) / 2;
  const y = (v.a[1] + v.b[1]) / 2 - v.sag;
  const exp = Object.assign(Object.create(Expedition.prototype), { valley: true, grove, player });
  reset(x, y, z);
  player.grounded = false;
  p.y = y - 2;
  assert.equal(exp.tryVineGrab(.05, false), false);
  p.y = y;
  assert.equal(exp.tryVineGrab(.05, true), false);
  for (let i = 0; i < 4; i++) exp.tryVineGrab(.05, false);
  p.y = y - 2;
  assert.equal(exp.tryVineGrab(.05, false), false);
  p.y = y - .92;
  player.vel.y = -10;
  assert.equal(exp.tryVineGrab(.05, true), false);
  tick();
  assert.ok(exp.tryVineGrab(.05, false));
  assert.equal(player.ride.vine, v);
  player.respawn();
});

test('По шипастым аркам можно пробежать, лианы для езды они не задевают', async () => {
  const { thornLayout, registerThorns } = await import('../game/src/thorn-vines.js');
  const { vineY } = await import('../game/src/grove.js');
  const spans = grove.vines.flatMap((v) =>
    [0, 0.25, 0.5, 0.75, 1].map((t) => [v.a[0] + (v.b[0] - v.a[0]) * t, vineY(v, t) - 1, v.a[2] + (v.b[2] - v.a[2]) * t])
  );
  const taken = (x, z) => meadow(x, z);
  const list = thornLayout(UW.CX, UW.CZ, uwGround, taken, spans);
  assert.ok(list.length >= 14);
  registerThorns(list);
  for (const { vines } of list) {
    for (const { rings } of vines)
      for (const { c, r } of rings)
        for (const s of spans) assert.ok(Math.hypot(s[0] - c[0], s[1] - c[1], s[2] - c[2]) > r + 3);
    const { rings } = vines[0];
    const top = rings.slice(Math.floor(rings.length * 0.4), Math.ceil(rings.length * 0.6));
    reset(top[0].c[0], top[0].c[1] + top[0].r + 0.2, top[0].c[2]);
    for (const { c } of top) {
      let k = 0;
      while (Math.hypot(c[0] - p.x, c[2] - p.z) > 0.5 && k++ < 40) tick({ my: 0.6 }, Math.atan2(p.x - c[0], p.z - c[2]));
      assert.ok(k < 40 && Math.abs(p.y - c[1]) < 2.2, JSON.stringify([c, p]));
    }
  }
});
