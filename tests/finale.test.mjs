// Последний зал перед лучом: тропа, мосты и ход в долину проходятся настоящим героем, пол на стыке без щели.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const el = () => ({ getContext: () => null, style: {}, addEventListener() {}, removeEventListener() {} });
globalThis.document = { createElement: el, createElementNS: el };
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, uwSpace } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groundAt } = await import('../game/src/solids.js');
const cave = await import('../game/src/cave.js');
const { Player } = await import('../game/src/player.js');
const { ROUTES } = await import('../game/src/bots/routes.js');
const { trailY, trailZ, GATE_X, GATE_Z } = await import('../game/src/minegen/finale.js');
const scene = new T.Scene();
buildUnderworld(scene);
setUwSpace(uwSpace);
cave.buildMines(scene);
cave.buildMines.finish();
const W = cave.buildMines.world, F = W.finale;
const player = new Player(scene, new T.Vector3(), []), p = player.pos;

// Герой идёт по точкам со стиком вперёд; у стенки, как игрок, прыгает и хватается. Возвращает, до какой точки дошёл.
function walk(line, { sec = 120, near = 1.3, hands = true } = {}) {
  const [x, y, z] = line[0];
  player.safe.set(x, [1, 3, 5].map((h) => groundAt(x, z, y + h)).find((g) => g < -200) ?? y, z); player.respawn(); player.st = 100;
  let i = 1, idle = 0, low = p.y, falls = 0;
  for (let t = 0; t < sec && i < line.length; t += 1 / 30) {
    while (i < line.length && Math.hypot(line[i][0] - p.x, line[i][2] - p.z) < near && Math.abs(line[i][1] - p.y) < 3) { i++; idle = 0; }
    if (i >= line.length) break;
    idle += 1 / 30;
    const q = line[i], up = q[1] - p.y, air = !player.grounded && !player.climbing;
    player.update(1 / 30, { mx: 0, my: 1, sprint: false, jump: hands && player.grounded && idle > 0.7 && Math.floor(idle * 3) % 3 === 0, grab: hands && up > 1 && air }, Math.atan2(-(q[0] - p.x), -(q[2] - p.z)));
    if (air && player.vel.y < -16) falls++;
    low = Math.min(low, p.y);
  }
  return { i, of: line.length, at: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), falls, low };
}
const done = (r) => assert.equal(r.i, r.of, JSON.stringify(r));

test('Стык: пол ровный от хода до балкона, без щели и ступеней', () => {
  for (let z = GATE_Z - 5; z <= GATE_Z + 5; z++) {
    let was = null;
    for (let x = GATE_X - 14; x < GATE_X + 24; x += 0.25) {
      const y = groundAt(x, z, -346.5);
      assert.ok(y > -352 && y < -345, [x, y, z].join());
      if (was !== null) assert.ok(Math.abs(y - was) < 0.6, 'ступень ' + [x, y - was, z].join());
      was = y;
    }
  }
});
test('Сетка пещеры в зале и ходе без дыр', () => {
  // у ворот сетка обрывается нарочно (finale.outside): там рисует долина
  const E = new Map();
  for (const m of cave.buildMines.meshes) {
    if (!m.userData.fin) continue;
    const P = m.geometry.attributes.position.array, I = m.geometry.index.array, k = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]].map((n) => n.toFixed(3)).join();
    for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) { const a = k(I[i + e]), b = k(I[i + (e + 1) % 3]); if (a === b) continue; const q = a < b ? a + '|' + b : b + '|' + a; E.set(q, (E.get(q) || 0) + (a < b ? 1 : -1)); }
  }
  const open = [];
  for (const [q, n] of E) if (n) { const [x, y, z] = q.split('|')[0].split(',').map(Number); if (F.inside(x, y, z) && x < GATE_X && x > -200 && y < -262) open.push(q); }
  assert.deepEqual(open, []);
});
test('Тропа вдоль южной стены: вниз и вверх пешком, без прыжков и рук', () => {
  const line = []; for (let x = -222; x <= -112; x += 1.5) line.push([x, trailY(x), trailZ(x)]);
  done(walk(line, { hands: false })); done(walk([...line].reverse(), { hands: false }));
});
test('Дороги ботов через зал и ход проходит герой', () => {
  for (const k of ['J>bal', 'bal>J']) done(walk(ROUTES[k]));
  done(walk(ROUTES['well>J'].slice(-130)));
  done(walk(ROUTES['J>well'].slice(0, 130)));
});
test('По мостам на столб и дальше, со столба на северные уступы', () => {
  for (const [n, { a, b }] of F.bridges.entries()) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), line = [];
    for (let d = 0; d <= L; d += 1.2) { const t = d / L, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, y = a[1] + (b[1] - a[1]) * t; line.push([x, [7, 4, 2].map((h) => groundAt(x, z, y + h)).find((g) => g < -200), z]); }
    if (n !== 1) done(walk(line));   // во втором мосту выпала плита: там прыгают
  }
  for (const [x, y, z] of [...F.isles, F.column]) assert.ok(Math.abs(groundAt(x, z, y + 1) - y) < 1.5, [x, y, z, groundAt(x, z, y + 1)].join());
});
test('Из разлома можно вылезти: со дна к выходу', () => {
  const r = walk([[-158, -369, -201.5], [-114, -352, -208]], { sec: 60, near: 4 });
  assert.ok(r.at[1] > -355 && r.at[0] > -128, JSON.stringify(r));
});
