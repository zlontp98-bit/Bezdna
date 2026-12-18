import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
import { Inventory } from '../game/src/inventory.js';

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
      reset(...branchPoint(arm, 3.32 / (arm.length - 8)));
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

test('Лиана позволяет остановиться и вернуться к исходной развилке', () => {
  const v = grove.vines[0],
    [x, y, z] = v.a;
  reset(x, groundAt(x, z, y), z);
  assert.ok(beginRide(player, v, false));
  for (let i = 0; i < 25; i++) tick({ my: 1 });
  const mid = p.clone();
  for (let i = 0; i < 10; i++) tick();
  assert.ok(p.distanceTo(mid) < 0.01);
  for (let i = 0; i < 30 && player.ride; i++) tick({ my: -1 });
  assert.ok(player.grounded && !player.ride && Math.hypot(p.x - x, p.z - z) < 0.1);
});

test('Смола достаётся за три удара, полный рюкзак не уничтожает находку', () => {
  const data = new Map();
  const store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store);
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player,
    scene,
    store,
    inv,
    nodes: [],
    state: { picked: {}, groveSeed: 17 },
    inside: false,
    toast() {},
    canopy: { setNode() {} },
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
  inv.add('stone', 14 * 20);
  inv.active = 1;
  exp.chop(n);
  assert.equal(n.hits, undefined);
  inv.active = 0;
  const hit = () => {
    exp.chopDelay = 0;
    exp.chop(n);
  };
  hit();
  hit();
  hit();
  assert.equal(inv.count('log'), 0);
  assert.equal(n.hidden, false);
  inv.remove('stone', 20);
  hit();
  hit();
  assert.equal(inv.count('log'), 6);
  assert.equal(inv.count(resin), 1);
  exp.state = JSON.parse(data.get('bezdna.expedition'));
  assert.equal(exp.state.resins[resin], 1);
  assert.ok(exp.state.picked[n.key].until > Date.now());
  exp.state.picked[n.key].until = 1234;
  exp.updateNodes(0);
  assert.equal(n.resin, resinFor(17, shoot, 1234));
  assert.equal(n.hidden, false);
});
