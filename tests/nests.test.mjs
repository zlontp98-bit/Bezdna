import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const THREE = await import('../game/vendor/three.min.js');
const { groveLayout, registerGrove, REGROW } = await import('../game/src/grove.js');
const { section, limbPoint } = await import('../game/src/mother-tree.js');
const { Player } = await import('../game/src/player.js');
const { nestLayout, valleyNests } = await import('../game/src/nests.js');
const { Expedition } = await import('../game/src/expedition.js');
const { Inventory, ITEMS, withIcons } = await import('../game/src/inventory.js');
const { FOOD } = await import('../game/src/vitals.js');
const { groundAt } = await import('../game/src/solids.js');

const { UW, uwSpace, uwGround, buildUnderworld } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');

buildUnderworld(new THREE.Scene());
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
const nests = nestLayout(grove);

function world() {
  const data = new Map();
  const store = { get: (k, fallback) => data.get(k) ?? fallback, set: (k, v) => data.set(k, v) };
  const exp = Object.assign(Object.create(Expedition.prototype), {
    player: { pos: new THREE.Vector3(), grounded: true },
    scene: new THREE.Group(),
    store,
    state: { picked: {} },
    inv: new Inventory(store),
    nodes: [],
    inside: false,
    toast(text) { this.said = text; },
  });
  exp.nests = valleyNests(exp, grove);
  return { exp, data };
}

test('Гнёзда бывают пустые, с одним и с тремя яйцами, и не на каждом дереве', () => {
  assert.deepEqual([...new Set(nests.map((n) => n.eggs.length))].sort(), [0, 1, 3]);
  assert.ok(nests.length < grove.trees.length && nests.length >= 12);
});

test('Гнездо занимает почти весь спил, яйца лежат внутри и не пересекаются', () => {
  for (const { tree, pos, size, eggs } of nests) {
    const t = grove.trees[tree],
      cap = section(t, t.height);
    assert.ok(5 * size > cap.r * 0.8 && 5 * size < cap.r - 0.8);
    for (const [i, a] of eggs.entries()) {
      assert.ok(Math.hypot(a.pos[0] - pos[0], a.pos[2] - pos[2]) + a.r < 3.4 * size);
      for (const b of eggs.slice(i + 1)) assert.ok(Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]) > a.r + b.r);
    }
  }
});

registerGrove(grove);
const { exp, data } = world();

test('Через край гнезда можно пройти пешком внутрь и обратно на каждую ветвь', () => {
  const player = new Player(new THREE.Group(), new THREE.Vector3(), []),
    p = player.pos;
  for (const { tree, pos: [cx, y, cz], size } of nests) {
    const t = grove.trees[tree];
    const walk = (x, z) => {
      for (let f = 0; f < 160; f++) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < 0.35 && player.grounded) return;
        player.update(1 / 30, { mx: 0, my: Math.min(1, d * 1.6), jump: false, grab: false, sprint: false }, Math.atan2(p.x - x, p.z - z));
      }
      assert.fail(JSON.stringify({ tree, target: [x, z], stopped: p.toArray() }));
    };
    for (const b of t.forks.filter((b) => b.steep && !b.leader)) {
      const at = (r) => [cx + r * Math.cos(b.angle), cz + r * Math.sin(b.angle)];
      const [x, z] = at(5 * size + 0.45);
      player.safe.set(x, y, z);
      player.respawn();
      walk(...at(3.35 * size));
      assert.ok(p.y < y + 0.75 && p.y > y - 0.1);
      walk(...at(5 * size + 0.45));
      const [ex, , ez] = limbPoint(b, 0.1);
      walk(ex, ez);
    }
  }
});

test('Яйца собираются по одному, при полном рюкзаке остаются, новые появляются в срок и после загрузки', () => {
  const eggs = exp.nodes.filter((n) => n.egg && n.key.startsWith('nest:0:'));
  assert.equal(eggs.length, 3);
  const node = eggs[0],
    [cx, y, cz] = nests[0].pos,
    [ex, , ez] = node.pos;
  const d = Math.hypot(ex - cx, ez - cz),
    r = d + node.egg.r + 0.4;
  exp.player.pos.set(cx + ((ex - cx) / d) * r, y, cz + ((ez - cz) / d) * r);
  exp.player.pos.y = groundAt(exp.player.pos.x, exp.player.pos.z, y + 0.3);
  exp.near = null;
  exp.player.grounded = false;
  exp.updateNodes(0);
  assert.equal(exp.near, null);
  exp.player.grounded = true;
  exp.updateNodes(0);
  assert.equal(exp.near, node);

  exp.inv.add('stone', exp.inv.slots.filter((s) => !s).length * ITEMS.stone.max);
  exp.gather(node);
  assert.equal(exp.state.picked[node.key], undefined);
  exp.inv.discard(exp.inv.slots.findIndex((s) => s?.id === 'stone'), ITEMS.stone.max);
  exp.gather(node);
  assert.equal(exp.inv.count('blue_egg'), 1);

  exp.state = JSON.parse(data.get('bezdna.expedition'));
  const p = exp.player.pos,
    later = Date.now() + REGROW.blue_egg + 1;
  exp.nests(p, true, Date.now());
  assert.deepEqual(eggs.map((n) => n.egg.solid.off), [true, false, false]);
  // Пока герой стоит на месте яйца, новое не появляется.
  exp.nests({ x: ex, y, z: ez }, true, later);
  assert.equal(node.egg.solid.off, true);
  exp.nests({ x: ex + 9, y, z: ez }, true, later);
  assert.equal(node.egg.solid.off, false);
});

test('Синее яйцо съедобно, а рисунок лежит на месте', () => {
  assert.ok(FOOD.blue_egg.fx[0] > 1);
  assert.ok(existsSync(new URL('../game/assets/items/blue_egg.svg', import.meta.url)));
  assert.match(withIcons(ITEMS.blue_egg.icon), /blue_egg\.svg/);
});
