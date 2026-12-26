import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, buildUnderworld, uwGround, meadow, onRamp } = await import('../game/src/underworld.js');
const { groveLayout } = await import('../game/src/grove.js');
const { planValley } = await import('../game/src/valley-trees.js');

buildUnderworld(new T.Scene());
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
const plan = planValley(grove);
const all = Object.values(plan).flat();

test('Деревьев и камней в долине немного, расстановка одинакова у всех игроков', () => {
  const trees = plan.leaf.length + plan.pine.length;
  assert.ok(trees >= 25 && trees <= 110, 'деревьев ' + trees);
  assert.ok(plan.rock.length >= 15 && plan.rock.length <= 45, 'камней ' + plan.rock.length);
  assert.deepEqual(planValley(grove), plan);
});

test('Жилая поляна, дорожки к пандусам и стволы великанов свободны', () => {
  for (const o of all) {
    assert.ok(!meadow(o.x, o.z), `на поляне ${o.x} ${o.z}`);
    assert.ok(!onRamp(o.x, o.z, 3));
    assert.ok(grove.trees.every((t) => Math.hypot(t.x - o.x, t.z - o.z) > 15));
    assert.equal(o.y, uwGround(o.x, o.z));
  }
});

test('Рядом с постройками игрока ничего не вырастает', () => {
  const { x, z } = plan.leaf[0];
  const next = Object.values(planValley(grove, [[x, z, 4]])).flat();
  assert.ok(next.every((o) => Math.hypot(o.x - x, o.z - z) > 4));
});
