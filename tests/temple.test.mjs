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

const { ruinSites } = await import('../game/src/ruins-plan.js');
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
    if (d < 0.5 && player.grounded && Math.abs(p.y - floor - h) < 0.4) return;
    tick({ my: Math.min(1, d * 1.6) }, Math.atan2(p.x - x, p.z - z));
  }
  assert.fail(JSON.stringify({ dx, dz, h, p: p.toArray(), actual: [p.x - UW.CX, p.y - floor, p.z - UW.CZ] }));
}
const path = (h, ...points) => points.forEach(([x, z, y = h]) => walk(x, z, y));
const { SECRETS, SEALS, VAULT, secretLoot } = await import('../game/src/temple-plan.js');
const { inBeam, BEAM_R } = await import('../game/src/underworld.js');
const closed = ([x, y, z]) => solidAt(UW.CX + x, floor + y + 1, UW.CZ + z, 0.2);
test('Храм проходится пешком: вход, лестница, галереи, мост, рухнувшая плита; печати открывают сокровищницу', () => {
  reset(UW.CX + 60, uwGround(UW.CX + 60, UW.CZ), UW.CZ);
  path(0, [28, 0], [20, 0], [20, -20], [12, -20], [12, -28]);
  path(7, [-9.5, -28], [-9.5, -20.5], [17.8, -20]);
  temple.act();
  assert.equal(temple.state.bits, 1);
  path(7, [20, -12], [21, 12], [28, 12], [28, 26], [12, 26.4], [12, 20], [-12, 20], [-12, 26.4]);
  path(14, [10, 26.4], [12, 20.5], [20, 20], [22, 13], [22, 1], [24.3, 0]);
  assert.ok(closed(VAULT.door));
  temple.act();
  assert.equal(temple.state.bits, 3);
  assert.ok(!closed(VAULT.door));
  path(14, [21, -3], [21, -20], [-8, -18.5], [-20, -20], [-20, -11]);
  walk(-20, 3, 14);
  path(14, [-20, 20], [-21.8, 28]);
  assert.equal(temple.update().room, 'top');
  reset(UW.CX - 20, floor, UW.CZ + 9);
  path(0, [-28, 9.6]);
  path(7, [-28, 26], [-20, 28]);
  reset(UW.CX - 20, floor, UW.CZ);
  walk(-25.8, 0);
  exp.inv = { count: () => 0, collect: () => ({ left: { gear: 1 } }) };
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
  reset(UW.CX + 60, uwGround(UW.CX + 60, UW.CZ), UW.CZ);
  temple.update(700000);
  assert.ok(closed(VAULT.door));
  assert.equal(temple.state.bits, 0);
});
test('Тайная комната: без ключа закрыта, ключ тратится один раз, остаток ждёт, сундук пополняется', () => {
  for (const { id, door, chest } of SECRETS) {
    const side = Math.sign(door[0] - chest[0]);
    reset(UW.CX + door[0] + side * 1.8, floor + door[1], UW.CZ + door[2]);
    tick();
    let keys = 0;
    exp.inv = {
      count: () => keys, has: () => keys > 0,
      pay: (cost) => (assert.deepEqual(cost, { temple_key: 1 }), keys-- > 0),
      collect: () => ({ left: { glub: 3 } }),
    };
    temple.act(10);
    assert.ok(closed(door) && !temple.state.rooms[id]);
    keys = 1;
    temple.act(10);
    assert.equal(keys, 0);
    assert.ok(!closed(door));
    walk(chest[0] + side * 1.7, chest[2], chest[1]);
    temple.act(20);
    assert.deepEqual(temple.state.rooms[id].left, { glub: 3 });
    exp.inv.collect = () => ({ left: {} });
    temple.act(30);
    assert.equal(temple.state.rooms[id].ready, 1200030);
    temple.update(1300000);
    assert.ok(!closed(door), 'дверь не закрывается на игроке');
    walk(door[0] + side * 1.8, door[2], door[1]);
    reset(UW.CX + 60, uwGround(UW.CX + 60, UW.CZ), UW.CZ);
    temple.update(1300000);
    assert.ok(closed(door));
  }
  const all = secretLoot(() => 0),
    poor = secretLoot(() => 0.99);
  assert.ok(all.charge && poor.glub && !poor.charge);
  assert.ok(all.crossbow && all.bolt && all.firebolt && !poor.crossbow && !poor.bolt);
});
test('Луч смертелен на любой высоте, а добыча, печати и двери от него в стороне', () => {
  const dot = (x, y, z) => ({ x: UW.CX + x, y: floor + y, z: UW.CZ + z });
  for (const y of [0, 7, 14, 60]) assert.ok(inBeam(dot(3, y, 3)));
  assert.ok(!inBeam(dot(BEAM_R + 0.1, 0, 0)));
  for (const [x, , z] of [...SEALS, VAULT.chest, ...SECRETS.map((r) => r.door)]) assert.ok(Math.hypot(x, z) > BEAM_R + 6);
  for (const s of sites) assert.ok(Math.hypot(s.x - UW.CX, s.z - UW.CZ) > BEAM_R + 6);
});
test('Старшие великаны стоят дальше жилой поляны', () => {
  for (const t of grove.trees) assert.ok(Math.hypot(t.x - UW.CX, t.z - UW.CZ) > 190);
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
          if (Math.hypot(p.x - x, p.z - z) < 2 && player.grounded) break;
          tick(
            { my: 1, grab: !player.climbing && player.canGrab && player.climbCd <= 0 && !player.mantle },
            Math.atan2(p.x - x, p.z - z)
          );
        }
        assert.ok(
          player.grounded && Math.hypot(p.x - x, p.z - z) < 2,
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
  const pos = { x: UW.CX + 45, y: floor - 1.8, z: UW.CZ };
  const near = e.nodes.filter((n) => Math.hypot(n.pos[0] - pos.x, n.pos[2] - pos.z) < 15);
  assert.deepEqual(new Set(near.map((n) => n.id)), new Set(['shroom', 'stone']));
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
  assert.equal(salvage.sites.length, BARRELS.length + ruinSites().length);
  for (let i = 0; i < 3; i++) salvage.update(1, true, i === 0);
  assert.equal(salvage.target.stage, 'loot');
  salvage.update(1, true, true);
  assert.equal(inv.count('glub'), 5);
  assert.equal(salvage.sites[0].stage, 'empty');
  now += 240000;
  reset(x - 2, y, z);
  salvage.update(1, false, false);
  assert.equal(salvage.target.stage, 'barrel');
  reset(107.65, 0, 5.08);
  salvage.update(1, false, false);
  assert.ok(!salvage.target && salvage.view.batches.every((m) => !m.visible));
});
test('Ключ храма выпадает из бочек изредка и не меняет остальную добычу', async () => {
  const { salvageLoot, KEY_CHANCE } = await import('../game/src/workshop.js');
  assert.equal(salvageLoot(0, 0.5, KEY_CHANCE - 0.01).temple_key, 1);
  assert.deepEqual(salvageLoot(0, 0.5, KEY_CHANCE), salvageLoot(0, 0.5));
  assert.ok(!('temple_key' in salvageLoot(0, 0.5)));
});

test('Всё каменное в храме твёрдое: арки, окна, основания и верх колонн, статуи, ствол и корни', () => {
  const spots = {
    'арка двора': [-14.9, 5.4, -16.9],
    'подоконник': [-20, 1.2, -31.4],
    'угол окна': [-21.4, 5, -31.4],
    'основание колонны': [-15.75, 0.2, -16.9],
    'верх колонны': [-15.75, 6.2, -16.9],
    'основание столба': [-24.75, 0.2, -24],
    'верх столба': [-24.75, 6.1, -24],
    'карниз двора': [-15.8, 6.3, -12],
    'край цоколя': [-30, -0.3, -32.3],
    'голень стража': [41.6, 0.1, -14.5],
    'голова стража': [38.5, 5.5, -13.4],
    'упавшая голова': [44.5, -1, 10.9],
    'основание обелиска': [11.4, 0.25, 4.7],
    'ствол дерева': [19.7, 7.2, 20.5],
    'ветка дерева': [20.8, 10.9, 21.2],
    'балка над входом': [32.1, 13.5, 0],
  };
  for (const [name, [x, y, z]] of Object.entries(spots)) assert.ok(solidAt(UW.CX + x, floor + y, UW.CZ + z, 0, true), name);
});

test('Герой бегает и прыгает по храму наугад и не оказывается в камне или под полом', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const starts = [
    [20, 0, 0],
    [-20, 0, 12],
    [12, 0, -20],
    [20, 7, -12],
    [-12, 7, 20],
    [12, 7, 26],
    [21, 14, -3],
    [-20, 14, 20],
  ];
  for (let run = 0; run < 48; run++) {
    const [x, y, z] = starts[run % starts.length];
    reset(UW.CX + x, floor + y, UW.CZ + z);
    let yaw = rnd() * 6.28,
      jump = false,
      stuck = 0;
    for (let i = 0; i < 400; i++) {
      if (i % 18 === 0) {
        if (rnd() < 0.5) yaw = rnd() * 6.28;
        jump = rnd() < 0.5;
      }
      const old = p.clone();
      player.hp = player.st = 100;
      tick({ my: 1, sprint: run % 2 === 0, jump: jump && i % 18 < 2 }, yaw);
      const dx = p.x - UW.CX,
        dz = p.z - UW.CZ,
        at = JSON.stringify({ run, i, at: [dx, p.y - floor, dz] });
      if (Math.max(Math.abs(dx), Math.abs(dz)) > 36) break;
      if (Math.max(Math.abs(dx), Math.abs(dz)) < 31.4) assert.ok(p.y > floor - 0.4, 'под полом ' + at);
      assert.ok(p.distanceTo(old) < 2, 'рывок ' + at);
      stuck = !player.mantle && solidAt(p.x, p.y + 0.9, p.z, -0.05, true) ? stuck + 1 : 0;
      assert.ok(stuck < 3, 'в камне ' + at);
    }
  }
});

// Подойти к стене, схватиться и лезть вверх. Возвращает высоту над полом храма.
function climbUp(x, z, yaw, seconds) {
  reset(UW.CX + x, groundAt(UW.CX + x, UW.CZ + z, floor), UW.CZ + z);
  for (let i = 0; i < 20; i++) tick({ my: 1 }, yaw);
  let top = -9;
  for (let i = 0; i < seconds * 30; i++) {
    player.hp = player.st = 100;
    tick({ my: 1, grab: !player.climbing && !player.mantle && i % 10 === 0 }, yaw);
    top = Math.max(top, p.y - floor);
  }
  return top;
}
test('По стене храма можно залезть снаружи на третий этаж, а сквозь потолок изнутри нельзя', () => {
  assert.ok(climbUp(-30.6, -34, Math.PI, 14) > 14, 'снаружи ' + (p.y - floor));
  // Изнутри: глухая стена под целым перекрытием и стена запертой тайной комнаты.
  for (const [x, z, yaw] of [
    [-30, -12, Math.PI / 2],
    [22.5, 27, -Math.PI / 2],
  ]) {
    const top = climbUp(x, z, yaw, 6);
    assert.ok(top > 4 && top < 6.4, 'сквозь потолок ' + JSON.stringify([x, z, top]));
  }
});
