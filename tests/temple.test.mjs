import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';

globalThis.location = { search: process.env.LITE ? '?lite' : '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwGround, buildUnderworld } = await import('../game/src/underworld.js');
const { Player } = await import('../game/src/player.js');
const { groveLayout, registerGrove } = await import('../game/src/grove.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groundAt } = await import('../game/src/solids.js');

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
const { Temple } = await import('../game/src/temple.js');
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url) => new Response(await readFile(new URL('../game/' + url, import.meta.url)));
const { Starter } = await import('../game/src/starter.js');
globalThis.fetch = originalFetch;
const { BARRELS, CAMPS, TEMPLE_FLOOR, ridgePoint } = await import('../game/src/valley-plan.js');
const { valleySite } = await import('../game/src/valley-sites.js');
const { solidAt } = await import('../game/src/solids.js');
const floor = UW.Y0 + TEMPLE_FLOOR;
const exp = { scene, state: {}, player, valley: true, save() {}, toast() {} };
const temple = new Temple(exp);

const sites = [...BARRELS, ...CAMPS].map(valleySite);
for (const s of sites) if (s) player.addCollider({ x: s.x, z: s.z, r: 0.48, y0: s.y - 0.4, y1: s.y + 1.25 });
test('Добыча стоит на опоре и не пересекается со стенами', () => {
  for (const [i, s] of sites.entries()) {
    assert.ok(s, 'site ' + i);
    const { x, y, z } = s;
    assert.ok(!solidAt(x, y + 0.8, z, 0.51), 'inside ' + i);
    assert.ok(Math.abs(groundAt(x, z, y) - y) < 0.12, 'support ' + i);
    assert.ok(
      sites.slice(0, i).every((q) => Math.hypot(q.x - x, q.z - z) > 3),
      'overlap ' + i
    );
  }
});

function walk(dx, dz, h = 0) {
  const x = UW.CX + dx,
    z = UW.CZ + dz;
  for (let i = 0; i < 220; i++) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < 0.3 && player.grounded && Math.abs(p.y - floor - h) < 0.36) return;
    tick({ my: Math.min(1, d * 1.6) }, Math.atan2(p.x - x, p.z - z));
  }
  assert.fail(JSON.stringify({ dx, dz, h, p: p.toArray(), actual: [p.x - UW.CX, p.y - floor, p.z - UW.CZ] }));
}
test('Две печати, подъём по ступеням, дверь, остаток, безопасный сброс храма', () => {
  reset(UW.CX + 30, uwGround(UW.CX + 30, UW.CZ), UW.CZ);
  walk(12, 0);
  walk(11, 12);
  walk(5.8, 14);
  temple.act();
  assert.equal(temple.state.bits, 1);
  assert.ok(solidAt(UW.CX - 10, floor + 1, UW.CZ, 0.2));
  walk(12, 12);
  walk(12, 0);
  walk(14, -12);
  walk(14, -15);
  walk(1.7, -15, 4);
  temple.act();
  assert.equal(temple.state.bits, 3);
  assert.ok(!solidAt(UW.CX - 10, floor + 1, UW.CZ, 0.2));
  walk(14, -15);
  walk(12, 0);
  walk(-13.5, 0);
  exp.inv = { collect: () => ({ left: { gear: 1 } }) };
  temple.act(1);
  assert.deepEqual(temple.state.left, { gear: 1 });
  assert.ok(!temple.state.ready);
  exp.inv.collect = (loot) => {
    assert.deepEqual(loot, { gear: 1 });
    return { left: {} };
  };
  temple.act(2);
  assert.equal(temple.state.ready, 600002);
  temple.update(700000);
  assert.equal(temple.state.bits, 3);
  walk(12, 0);
  reset(UW.CX + 50, floor, UW.CZ);
  temple.update(700000);
  assert.ok(solidAt(UW.CX - 10, floor + 1, UW.CZ, 0.2));
  assert.equal(temple.state.bits, 0);
});
test('Пять минут после полного сбора, включая сохранение и старые рюкзаки', () => {
  const r = { id: 'valley-1', opened: true };
  const st = Object.assign(Object.create(Starter.prototype), {
    remTarget: r,
    S: { rem: { [r.id]: { opened: true, left: { glub: 2 } } } },
    save() {},
    toast() {},
    inv: { add: () => 1 },
  });
  st.open();
  st.refreshPack(r, Date.now() + 1e6);
  assert.deepEqual(st.S.rem[r.id].left, { glub: 1 });
  st.inv.add = () => 0;
  const now = Date.now();
  st.open();
  st.S = JSON.parse(JSON.stringify(st.S));
  const ready = st.S.rem[r.id].ready;
  assert.ok(ready >= now + 300000 && ready <= Date.now() + 300000);
  st.refreshPack(r, ready - 1);
  assert.ok(r.opened);
  st.refreshPack(r, ready);
  assert.ok(!r.opened && !st.S.rem[r.id]);
  st.S.rem.lake = { opened: true, left: {} };
  st.refreshPack({ id: 'lake' }, 100);
  assert.equal(st.S.rem.lake.ready, 300100);
});

// Между полками используем только направление стика и хват. На полке бот отдыхает.
for (let i = 0; i < 3; i++)
  for (const lane of [-1, 1])
    test('Подъём на гребень ' + (i + 1) + ' со стороны ' + lane, () => {
      const point = (r, w) => {
        const [x, z] = ridgePoint(i, r, w * lane);
        return [UW.CX + x, UW.CZ + z];
      };
      const [a, b] = point(220, 0);
      reset(a, uwGround(a, b), b);
      for (const [r, w] of [
        [248, 0],
        [272, 0],
        [278, 14],
        [295, 24],
        [318, 26],
        [339, 18],
        [362, lane < 0 && i !== 2 ? 3 : 9],
        [380, 0],
        [398, 0],
        [414, 0],
      ]) {
        const [x, z] = point(r, w);
        for (let j = 0; j < 620; j++) {
          if (Math.hypot(p.x - x, p.z - z) < 1.4 && player.grounded) break;
          tick(
            { my: 1, grab: !player.climbing && player.canGrab && player.climbCd <= 0 && !player.mantle },
            Math.atan2(p.x - x, p.z - z)
          );
        }
        assert.ok(
          player.grounded && Math.hypot(p.x - x, p.z - z) < 1.4,
          JSON.stringify({ r, w, st: player.st, p: p.toArray() })
        );
        for (let k = 0; k < 160; k++) tick();
      }
      assert.ok(p.y - UW.Y0 > 115);
    });
test('Вход оформлен собираемыми растениями и камнями, сбор скрывает модель до отрастания', async () => {
  const { valleyFlora } = await import('../game/src/valley-flora.js');
  const { Expedition } = await import('../game/src/expedition.js');
  const e = Object.assign(Object.create(Expedition.prototype), {
    state: { picked: {} },
    nodes: [],
    scene: new T.Scene(),
    inv: { add: () => 0 },
    save() {},
    toast() {},
  });
  const update = valleyFlora(e);
  const pos = { x: UW.CX + 25, y: floor, z: UW.CZ };
  const near = e.nodes.filter((n) => Math.hypot(n.pos[0] - pos.x, n.pos[2] - pos.z) < 15);
  assert.deepEqual(new Set(near.map((n) => n.id)), new Set(['shroom', 'stone', 'pollen']));
  const count = () => e.scene.children.reduce((sum, m) => sum + m.count, 0);
  const now = Date.now();
  update(pos, true, now);
  const n = count();
  e.gather(near[0]);
  update(pos, true, now + 360);
  assert.equal(count(), n - 1);
  update(pos, true, now + 180000);
  assert.equal(count(), n);
});
test('В лагере бочек нет, в долине три удара дают мешок, после сбора идёт отсчёт', async () => {
  const { Salvage } = await import('../game/src/salvage.js');
  const { Inventory } = await import('../game/src/inventory.js');
  const { World } = await import('../game/src/world.js');
  const data = new Map(),
    store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store),
    world = new World(store, inv);
  let now = 500000;
  world.now = () => now;
  const salvage = new Salvage(scene, player, world, () => {});
  reset(107.65, 0, 5.08);
  salvage.update(1, false, false);
  assert.equal(salvage.sites.length, 0);
  const { x, y, z } = sites[0];
  reset(x - 1, y, z);
  salvage.update(1, false, false);
  assert.equal(salvage.sites.length, BARRELS.length);
  for (let i = 0; i < 3; i++) salvage.update(1, true, i === 0);
  assert.equal(salvage.target.stage, 'loot');
  salvage.update(1, true, true);
  assert.equal(inv.count('glub'), 2);
  assert.equal(salvage.sites[0].stage, 'empty');
  now += 240000;
  reset(x - 2, y, z);
  salvage.update(1, false, false);
  assert.equal(salvage.target.stage, 'barrel');
  reset(107.65, 0, 5.08);
  salvage.update(1, false, false);
  assert.ok(!salvage.target && salvage.view.batches.every((m) => !m.visible));
});
