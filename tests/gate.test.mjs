import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { Inventory } = await import('../game/src/inventory.js');
const { World, RULES } = await import('../game/src/world.js');
const { Base, pieceSolids } = await import('../game/src/base.js');
const { gateParts, liftGate } = await import('../game/src/build/look.js');
const { wallBetween, removeSolid } = await import('../game/src/solids.js');
const { barrier, charges } = await import('../game/src/bots/raid.js');
const { scorch } = await import('../game/src/build/fire.js');
const B = await import('../game/src/build/engine.js');

const arch = (more = {}) => ({ id: 1, t: 'arch', g: 3, x: 0, y: -500, z: 0, r: 0, by: 'bot:a', at: 0, ...more });
function game(p) {
  const data = new Map(), store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const world = new World(store, new Inventory(store)), seen = [];
  world.auth.base.pieces.push(p); world.on((ev) => seen.push(ev));
  return { world, p, seen, last: () => seen.at(-1), find: () => world.auth.base.pieces.find((q) => q.id === 1) };
}

test('Ворота встают в пустую арку, на них ставится замок, при сносе всё возвращается', () => {
  const g = game(arch({ by: undefined })); g.p.by = g.world.me;
  const door = { ...arch(), id: 2, t: 'doorway', x: 9, by: g.world.me };
  g.world.auth.base.pieces.push(door);
  g.world.send({ type: 'bAddon', id: 2, what: 'gate', item: true });
  assert.equal(g.last().why, 'Ворота ставятся в арку');
  g.world.send({ type: 'bAddon', id: 1, what: 'gate', item: true });
  assert.deepEqual(g.last().cost, { gate: 1 });
  assert.ok(B.isGate(g.find()) && !g.find().door.open);
  g.world.send({ type: 'bAddon', id: 1, what: 'gate', item: true });
  assert.equal(g.last().type, 'bDenied', 'вторые в ту же арку не встанут');
  g.world.send({ type: 'bAddon', id: 1, what: 'lock', item: true });
  g.world.send({ type: 'bDoor', id: 1 });
  assert.equal(g.find().door.open, true);
  assert.equal(B.canOpen('чужой', g.find()), false);
  assert.deepEqual(B.refund(g.find()), { metal: 2, gate: 1, lock: 1 });
  assert.ok(RULES.recipes.gate.study && RULES.recipes.gate.cost.metal);
});

test('Закрытые ворота перекрывают весь проход, открытые — нет', () => {
  for (const open of [false, true]) {
    const l = pieceSolids(arch({ door: { open } }), () => -502);
    for (const x of [-1.05, 0, 1.05]) assert.equal(!!wallBetween(x, -500, -1, x, -500, 1), !open, `${open} ${x}`);
    for (const s of l) removeSolid(s);
  }
});

test('Топор и огонь ворота не берут, держат три заряда, после них проход свободен', () => {
  const g = game(arch({ door: { open: false, lock: { auth: ['bot:a'] } } }));
  assert.equal(B.hitDamage(g.p, 'door', 'axe'), 0);
  assert.equal(barrier(g.p, 'x'), Infinity);
  assert.equal(charges(g.p, 'x'), 3);
  assert.equal(barrier(g.p, 'bot:a'), 0); assert.equal(barrier(arch(), 'x'), 0);
  assert.deepEqual(scorch([g.p], { kind: 'molotov', x: 0, y: -500, z: 0.3, at: 0 }, 5000), []);
  for (let k = 1; k <= 3; k++) {
    const [hit] = B.blast([g.p], { x: 0, y: -500, z: 0.4 }, RULES.bomb);
    g.world.auth.damage(g.p, hit.part, hit.dmg, 1000, (o) => g.world.emit({ ...o, by: 'x' }));
    assert.equal(!!g.find().door, k < 3, `заряд ${k}`);
  }
  assert.equal(g.last().broke, 'door');
  assert.ok(g.find(), 'сама арка стоит');
});

test('Полотно уезжает вверх в короб: проход открыт, над стеной ничего не торчит', () => {
  const p = arch({ door: { open: true } }), rest = Float32Array.from(gateParts(p).flatMap((q) => [...q.attributes.position.array]));
  const span = (k) => { const a = liftGate(rest.slice(), rest, p.y, k), y = []; for (let i = 1; i < a.length; i += 3) y.push(a[i] - p.y); return [Math.min(...y), Math.max(...y)]; };
  assert.ok(span(0)[0] < 0.02 && span(0)[1] > B.ARCH_H - 0.05);
  let was = -1;
  for (const k of [0, 0.25, 0.5, 0.75, 1]) { const [lo, hi] = span(k); assert.ok(lo > was && hi < B.H - 0.1, `${k}: ${lo} ${hi}`); was = lo; }
  assert.ok(was > 2.1, 'открытые выше головы: ' + was);
});

test('Кнопка у широких ворот работает и сбоку от середины', () => {
  const p = arch({ y: 1, z: -1.5, door: { open: false } }), base = { pieces: new Map([[1, p]]) };
  const at = (x) => Base.prototype.facedDoor.call(base, { x, y: 1, z: 0 }, { x, y: 3, z: 3 }, { x: 0, y: -0.3, z: -1 })?.id;
  assert.equal(at(0), 1); assert.equal(at(1.1), 1); assert.equal(at(1.6), undefined);
});
