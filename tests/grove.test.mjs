import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
import { Inventory } from '../game/src/inventory.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwGround, buildUnderworld, meadow } = await import('../game/src/underworld.js');
const { Player } = await import('../game/src/player.js');
const { groveLayout, registerGrove, beginRide, REGROW } = await import('../game/src/grove.js');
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
    if (d < .32 && Math.abs(p.y - y) < .5 && player.grounded) return;
    tick({ my: Math.min(1, d * 1.6), jump: hop && f === 0 }, Math.atan2(p.x - x, p.z - z));
  }
  assert.fail(JSON.stringify({ target: [x, y, z], stopped: p.toArray() }));
}

test('С земли по грибам на каждое дерево и пешком до лианы', () => {
  assert.equal(grove.trees.length, 5);
  for (const tree of grove.trees) {
    const { x, z } = tree;
    const steps = grove.shelves.filter(s => s.tree === tree && !s.deck);
    const deck = grove.shelves.find(s => s.tree === tree && s.deck);
    const angle = s => Math.atan2(s.z - z, s.x - x);
    const a = angle(steps[0]);
    const startX = x + 7.5 * Math.cos(a), startZ = z + 7.5 * Math.sin(a);
    reset(startX, uwGround(startX, startZ), startZ);
    for (const step of steps) walk(step.x, step.y, step.z, true);
    const last = angle(steps.at(-1));
    walk(x + 3.45 * Math.cos(last), deck.y, z + 3.45 * Math.sin(last), true);
    const next = grove.vines.find(v => Math.hypot(v.a[0] - x, v.a[2] - z) < deck.r * 2);
    const [ex, , ez] = next?.a ?? grove.vines.at(-1).b;
    const finish = Math.atan2(ez - z, ex - x);
    const arc = Math.atan2(Math.sin(finish - last), Math.cos(finish - last));
    for (let j = 1; j <= 6; j++) {
      const t = last + arc * j / 6;
      walk(x + 3.45 * Math.cos(t), deck.y, z + 3.45 * Math.sin(t));
    }
    walk(ex, deck.y, ez);
    assert.ok(!meadow(ex, ez));
    assert.ok(beginRide(player, next || grove.vines.at(-1), !next));
  }
});

test('Четыре лианы в обе стороны, посадка на ветку без урона', () => {
  assert.equal(grove.vines.length, 4);
  for (const v of grove.vines) for (const reverse of [false, true]) {
    const [x, , z] = reverse ? v.b : v.a;
    const [ex, , ez] = reverse ? v.a : v.b;
    reset(x, uwGround(x, z), z);
    assert.equal(beginRide(player, v, reverse), false);
    reset(x, groundAt(x, z, v.a[1]), z);
    const start = player.st;
    assert.ok(beginRide(player, v, reverse));
    for (let i = 0; i < 110; i++) tick();
    assert.equal(player.ride, null);
    assert.ok(player.grounded && player.st < start && player.st > 0);
    assert.equal(player.landHurt, 0);
    assert.ok(Math.hypot(p.x - ex, p.z - ez) < .1);
    assert.ok(Math.abs(groundAt(ex, ez, p.y) - p.y) < .01);
  }
});

test('Плод экономит силы, повторный хват отпускает лиану, прыжок отталкивает', () => {
  const v = grove.vines[0], [x, y, z] = v.a;
  for (const jump of [false, true]) {
    reset(x, groundAt(x, z, y), z);
    const start = player.st;
    player.bellGrip = 8;
    assert.ok(beginRide(player, v, false));
    for (let i = 0; i < 45; i++) tick();
    assert.equal(player.st, start);
    assert.ok(player.bellGrip > 6 && player.bellGrip < 7);
    tick({ jump, grab: !jump });
    assert.equal(player.ride, null);
    assert.ok(!player.grounded && Math.hypot(player.vel.x, player.vel.z) > 4);
    if (jump) assert.ok(player.vel.y > 0);
    player.respawn();
    assert.equal(player.bellGrip, 0);
  }
});

test('Побеги и плоды исчезают до срока отрастания даже после загрузки', () => {
  const data = new Map(), visible = [];
  const store = { get: (k, fallback) => data.get(k) ?? fallback, set: (k, v) => data.set(k, v) };
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player, scene, store, state: { picked: {} }, inv: new Inventory(store), nodes: [], inside: false,
    toast() {}, canopy: { setNode: (i, show) => visible[i] = show },
  });
  grove.nodes.forEach(({ pos, id, count }, i) => {
    exp.node(pos, id, count);
    exp.nodes.at(-1).groveIndex = i;
  });
  for (const id of ['twig', 'bellfruit']) {
    const n = exp.nodes.find(node => node.id === id);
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
  const {previewSpot, overlapsPiece} = await import('../game/src/camp-view.js');
  const {addBox, removeSolid} = await import('../game/src/solids.js');
  const base = {world:{me:'me'}, pieces:new Map()};
  const location = offset => {
    const x = UW.CX + offset;
    reset(x,uwGround(x,UW.CZ),UW.CZ);
  };
  const spot = (objs=[]) => previewSpot(player,Math.PI/2,'bedroll',objs,base);
  location(100);
  assert.ok(spot().why);
  location(81.9);
  assert.ok(spot().why);
  location(91);
  const bed = spot();
  assert.equal(bed.why,'');
  assert.ok(spot([bed]).why);
  base.pieces.set(1,{t:'heart',x:bed.x,z:bed.z,auth:['other']});
  assert.ok(spot().why);
  base.pieces.clear();
  const wall = addBox(bed.x,bed.z,1.5,.1,0,bed.y+3,bed.y);
  try {
    assert.ok(spot().why);
  } finally { removeSolid(wall); }
  const floor = addBox(bed.x,bed.z,3,1.5,0,bed.y+1,bed.y-1);
  try {
    reset(bed.x+1.65,bed.y+1,bed.z);
    const inside = spot();
    assert.equal(inside.why,'');
    assert.equal(inside.y,bed.y+1);
    assert.ok(overlapsPiece(inside,{...inside,y:inside.y+1.5,r:0,hx:.12,hz:1.5,hy:1.5}));
    assert.ok(!overlapsPiece(inside,{...inside,y:inside.y+2.9,r:0,hx:1.5,hz:1.5,hy:.1}));
  } finally { removeSolid(floor); }
});
