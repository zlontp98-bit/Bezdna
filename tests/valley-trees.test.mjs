import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, buildUnderworld, uwGround, uwSpace, meadow, onRamp } = await import('../game/src/underworld.js');
const { groveLayout } = await import('../game/src/grove.js');
const { limbPoint } = await import('../game/src/mother-tree.js');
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

// Андрюха 2026-12-31: «Дерево в текстурах» — каменная кромка террасы закрывала корни великанов, наружу торчали куски
test('Корни великанов целиком лежат на земле, а не торчат из камней кусками', () => {
  let torn = 0, inRock = 0, n = 0;
  for (const t of grove.trees) {
    assert.ok(t.sunk >= 4 && t.sunk <= 17);
    for (const r of t.roots) {
      const P = [];
      for (let i = 0; i <= 10; i++) P.push([-0.5, 0, 0.5].map((s) => limbPoint(r, i / 10, s)));
      let gaps = 0, was = true;
      for (let i = 0; i < 9; i++) for (let f = 0; f < 1; f += 0.2) {
        const over = P[i].some((a, s) => { const q = a.map((v, c) => v + (P[i + 1][s][c] - v) * f); return q[1] > uwGround(q[0], q[2]); });
        if (was && !over) gaps++;
        was = over;
        n++;
      }
      if (gaps) torn++;
      for (const p of P.flat()) if (uwSpace(p[0], p[2], p[1] + 0.6) === null) inRock++;
    }
  }
  assert.ok(torn <= 2, 'рваных корней ' + torn);
  assert.ok(inRock <= 6, 'точек в камне ' + inRock);
});
