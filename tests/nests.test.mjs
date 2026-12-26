import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const THREE = await import('../game/vendor/three.min.js');
const { groveLayout, registerGrove, REGROW } = await import('../game/src/grove.js');
const { section, limbPoint } = await import('../game/src/mother-tree.js');
const { nestLayout, valleyNests, eggsLeft } = await import('../game/src/nests.js');
const { Expedition } = await import('../game/src/expedition.js');
const { Inventory, ITEMS, withIcons } = await import('../game/src/inventory.js');
const { FOOD } = await import('../game/src/vitals.js');
const { groundAt } = await import('../game/src/solids.js');

const grove = groveLayout(0, 0, () => 0);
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
  assert.deepEqual([...new Set(nests.map((n) => n.eggs))].sort(), [0, 1, 3]);
  assert.ok(nests.length < grove.trees.length && nests.length >= 12);
});

test('Гнездо целиком на спиле и не перекрывает выходы на ветви', () => {
  for (const { tree, pos } of nests) {
    const t = grove.trees[tree],
      cap = section(t, t.height);
    assert.ok(Math.hypot(pos[0] - cap.x, pos[2] - cap.z) + 1.3 < cap.r);
    for (const b of t.forks.filter((b) => b.steep && !b.leader))
      for (let u = 0; u < 0.4; u += 0.02) {
        const [x, , z] = limbPoint(b, u);
        assert.ok(Math.hypot(pos[0] - x, pos[2] - z) > 1.4, `дерево ${tree}`);
      }
  }
});

test('Яйца переходят в рюкзак, остаток ждёт в гнезде, новые появляются после загрузки в срок', () => {
  registerGrove(grove);
  const { exp, data } = world();
  const node = exp.nodes.find((n) => n.count === 3);
  const { nest } = node;
  const [x, y, z] = nest.pos;
  // Место осталось только для двух яиц.
  exp.inv.add('stone', (exp.inv.slots.filter((s) => !s).length - 1) * ITEMS.stone.max);
  exp.inv.add('blue_egg', ITEMS.blue_egg.max - 2);
  exp.player.pos.set(x + 1.6, groundAt(x + 1.6, z, y + 0.5), z);
  exp.player.grounded = false;
  exp.near = null;
  exp.updateNodes(0);
  assert.equal(exp.near, null);
  exp.player.grounded = true;
  exp.updateNodes(0);
  assert.equal(exp.near, node);
  exp.gather(node);
  assert.equal(exp.inv.count('blue_egg'), ITEMS.blue_egg.max);
  assert.equal(eggsLeft(exp, nest), 1);
  exp.inv.discard(exp.inv.slots.findIndex((s) => s?.id === 'blue_egg'), 5);
  exp.gather(node);
  assert.equal(eggsLeft(exp, nest), 0);
  exp.nests(null, true, Date.now());
  assert.equal(nest.solid.off, true);
  exp.state = JSON.parse(data.get('bezdna.expedition'));
  assert.equal(eggsLeft(exp, nest), 0);
  assert.equal(eggsLeft(exp, nest, Date.now() + REGROW.blue_egg + 1), 3);
  exp.nests(null, true, Date.now() + REGROW.blue_egg + 1);
  assert.equal(nest.solid.off, false);
});

test('Синее яйцо съедобно, а рисунок лежит на месте', () => {
  assert.ok(FOOD.blue_egg.hp > 0);
  assert.ok(existsSync(new URL('../game/assets/items/blue_egg.svg', import.meta.url)));
  assert.match(withIcons(ITEMS.blue_egg.icon), /blue_egg\.svg/);
});
