import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { Acts, KINDS, poseActs, relax, showHeld, bowModel, bowPull, boltInHand, zapModel, strikeLasts } = await import('../game/src/act-pose.js');
const { buildModel } = await import('../game/src/player.js');
const { heldGeometry, TOOL_IDS } = await import('../game/src/held-items.js');

const S = (held) => ({ held, drawK: 1, run: 0, free: true });
// кончик вещи в метрах от героя, z — вперёд
function tip(m, L = 0.6) { m.root.updateMatrixWorld(true); return m.fist.localToWorld(new T.Vector3(0, L, 0)); }
function frame(m, A, held, dt = 1 / 60) {
  relax(m); m.rig.rotation.set(0, 0, 0); m.rig.position.set(0, 0, 0); m.armL.rotation.set(0, 0, 0); m.armR.rotation.set(0, 0, 0);
  A.tick(dt); poseActs(m, A, S(held), dt, 0);
}

test('Копьё колет: остриё всё время смотрит вперёд и уходит вперёд, а не описывает дугу сверху', () => {
  const m = buildModel({ color: 1 }), A = new Acts();
  for (let i = 0; i < 40; i++) { A.guard = 1; frame(m, A, 'spear'); }
  A.start('strike', 'spear');
  let far = -9, top = -9, low = 9, back = 9;
  for (let t = 0; t < 0.3; t += 1 / 60) {
    frame(m, A, 'spear');
    const p = tip(m), dir = p.clone().sub(tip(m, 0)).normalize();
    far = Math.max(far, p.z); back = Math.min(back, p.z); top = Math.max(top, p.y); low = Math.min(low, p.y);
    assert.ok(dir.z > 0.9, `остриё вперёд, а не ${dir.z}`);
  }
  assert.ok(far - back > 0.6, 'выпад не меньше 0,6 м');
  assert.ok(top - low < 0.4, 'остриё почти не ходит вверх и вниз');
});

test('Удар по сети: пришло «начал колоть» — у друга он играет целиком и один раз', () => {
  const me = new Acts(), friend = new Acts();
  friend.take(me.pack());
  me.start('strike', 'spear'); me.tick(0.01); me.tick(0.05);
  friend.take(JSON.parse(JSON.stringify(me.pack())));
  assert.equal(friend.act.kind, 'strike'); assert.equal(friend.act.tool, 'spear');
  const act = friend.act;
  me.tick(0.1); friend.take(me.pack());
  assert.equal(friend.act, act, 'вторая посылка того же удара его не начинает заново');
  for (let t = 0; t < strikeLasts('spear') + 0.1; t += 0.02) friend.tick(0.02);
  assert.equal(friend.act, null);
  me.ouch(0.5); friend.take(me.pack());
  assert.ok(friend.hurt && Math.abs(friend.hurt.a - 0.5) < 0.01);
  friend.hurt = null; friend.take(me.pack());
  assert.equal(friend.hurt, null, 'одна рана — одно вздрагивание');
  // мусор по сети ничего не ломает
  for (const bad of [null, 5, [], [1, 99, 'x', {}, [], 1, 'q', 'w', 'e', 'r'], undefined]) { friend.take(bad); friend.tick(0.1); poseActs(buildModel({ color: 1 }), friend, S('axe'), 0.1, 0); }
});

test('Перезарядка: тетива едет к замку и не отпускается, болт сперва в руке, потом в жёлобе', () => {
  let was = -1;
  for (let k = 0; k <= 1; k += 0.01) { const p = bowPull(k); assert.ok(p >= was - 0.03, `тетива не отскакивает: ${k}`); was = Math.max(was, p); }
  assert.equal(bowModel(0, false), 'crossbow_empty');
  assert.equal(bowModel(1, true), 'crossbow');
  assert.ok(!boltInHand(0.3) && boltInHand(0.7) && !boltInHand(0.95));
  for (let k = 0; k <= 1; k += 0.05) for (const id of [bowModel(k, true), zapModel(k)]) assert.ok(heldGeometry(id).attributes.position.count > 100, id);
});

test('Любая вещь и любое дело: руки и вещь не теряются, после дела герой возвращается в обычную позу', () => {
  const m = buildModel({ color: 1 }), A = new Acts();
  for (const id of [null, 'log', 'potion', ...TOOL_IDS]) for (const kind of KINDS) {
    A.start(kind, kind === 'eat' || kind === 'drink' ? 'potion' : id);
    for (let i = 0; i < 100; i++) {
      frame(m, A, id); showHeld(m, id, A, heldGeometry);
      const p = tip(m, 0);
      assert.ok([p.x, p.y, p.z].every(Number.isFinite) && p.length() < 2.2, `${id} ${kind}`);
      for (const arm of [m.armL, m.armR]) assert.ok(arm.scale.y <= 1.51 && Number.isFinite(arm.quaternion.w));
    }
    assert.equal(A.act, null);
    A.guard = 0; for (let i = 0; i < 60; i++) frame(m, A, id);
    if (!['crossbow', 'flamer', 'zapper'].includes(id)) assert.ok(Math.abs(m.rig.rotation.x) < 0.02 && Math.abs(m.rig.rotation.y) < 0.02, `${id} ${kind}: выпрямился`);
  }
});
