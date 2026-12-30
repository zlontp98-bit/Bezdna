import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { Fights } = await import('../game/src/bots/fight.js');
const { Footsteps } = await import('../game/src/footsteps.js');
const { Input } = await import('../game/src/input.js');

test('Крадущегося бот замечает только перед собой и вблизи, идущего — вокруг', () => {
  const player = { pos: { x: 0, y: 5000, z: 0 }, sneaking: false };
  const b = { av: { pos: { x: 0, y: 5000, z: 0 }, facing: 0 } };   // смотрит в сторону +z
  const spots = (z, sneaking) => { player.pos.z = z; player.sneaking = sneaking; return Fights.spots.call({ player, hero: { dead: () => false }, ranged: () => false }, b); };
  assert.equal(spots(-5, false), 5, 'идёт за спиной — слышно');
  assert.equal(spots(-1.5, true), 1e9, 'крадётся за спиной — не слышно');
  assert.equal(spots(5, true), 5, 'крадётся перед глазами — видно');
  assert.equal(spots(9, true), 1e9, 'крадётся вдалеке — не заметно');
  assert.equal(spots(9, false), 9);
});

test('Шаги крадущегося игрока не слышны, союзник без значка на компасе', () => {
  const cam = { position: { x: 0, y: 0, z: 0 }, matrixWorld: { elements: [1, 0, 0] } };
  const walk = (o) => { const f = new Footsteps(); for (let i = 0; i < 40; i++) f.update(1 / 30, [{ id: 'a', x: 5 + i * 0.09, y: 0, z: 0, ...o }], { x: 0, y: 0, z: 0 }, cam, true); return f.heard.length; };
  assert.equal(walk({}), 1);
  assert.equal(walk({ quiet: true }), 0);
  assert.equal(walk({ ally: true }), 0);
});

test('Кнопка «Красться»: бег и прыжок поднимают на ноги', () => {
  const el = () => { const on = {}, cls = new Set(); return { on, cls, style: { setProperty() {} }, addEventListener: (k, f) => { on[k] = f; }, classList: { toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)), add: (c) => cls.add(c), remove: (c) => cls.delete(c) }, }; };
  globalThis.addEventListener = () => {};
  const ui = Object.fromEntries(['stickEl', 'knobEl', 'jumpEl', 'runEl', 'grabEl', 'chopEl', 'crouchEl'].map((k) => [k, el()]));
  const input = new Input(el(), ui), tap = (k) => ui[k].on.pointerdown({ preventDefault() {}, stopPropagation() {} });
  tap('runEl'); assert.equal(input.poll().sprint, true);
  tap('crouchEl'); let q = input.poll(); assert.deepEqual([q.crouch, q.sprint, ui.crouchEl.cls.has('on')], [true, false, true]);
  tap('jumpEl'); q = input.poll(); assert.deepEqual([q.crouch, q.jump, ui.crouchEl.cls.has('on')], [false, true, false]);
  tap('crouchEl'); tap('runEl'); q = input.poll(); assert.deepEqual([q.crouch, q.sprint], [false, true]);
});

test('Закреплённый бег: дотянул джойстик до замка и отпустил — бежит сам, касание слева останавливает', () => {
  const el = () => { const on = {}, cls = new Set(); return { on, cls, style: { setProperty() {} }, addEventListener: (k, f) => { on[k] = f; }, classList: { toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)), add: (c) => cls.add(c), remove: (c) => cls.delete(c) } }; };
  const win = {}, canvas = el();
  globalThis.addEventListener = (k, f) => { win[k] = f; };
  globalThis.innerWidth = 844; globalThis.document = { body: el() };
  const ui = Object.fromEntries(['stickEl', 'knobEl', 'jumpEl', 'runEl', 'grabEl', 'chopEl', 'crouchEl'].map((k) => [k, el()]));
  const input = new Input(canvas, ui), ev = (type, x, y) => ({ type, pointerType: 'touch', pointerId: 1, clientX: x, clientY: y, preventDefault() {}, stopPropagation() {} });
  const drag = (x, y, end = 'pointerup') => { canvas.on.pointerdown(ev('pointerdown', 150, 280)); win.pointermove(ev('pointermove', x, y)); win[end](ev(end, x, y)); const q = input.poll(); return [q.my, q.sprint]; };
  assert.deepEqual(drag(150, 200), [0, false], 'не дотянул — стоит');
  assert.deepEqual(drag(150, 150, 'pointercancel'), [0, false], 'касание прервано системой — не закрепляем');
  assert.deepEqual(drag(155, 155), [1, true], 'бежит сам');
  assert.ok(ui.stickEl.cls.has('auto'));
  assert.deepEqual(drag(150, 280), [0, false], 'коснулся слева — стоит');
  drag(150, 155); ui.crouchEl.on.pointerdown(ev('pointerdown', 0, 0));
  assert.deepEqual([input.auto, input.crouch], [false, true]);
});

test('Значок шагов горит всё время, пока бот идёт рядом (бот двигается 30 раз в секунду, кадров 60)', () => {
  const cam = { position: { x: 0, z: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] } };
  const f = new Footsteps(); let a = 0, x = 10, z = 0, shown = 0;   // ходит по кругу в 10 м, за стеной или нет — не важно
  for (let i = 0; i < 600; i++) { if (i % 2 === 0) { a += 0.3 / 30; x = 10 * Math.cos(a); z = 10 * Math.sin(a); } f.update(1 / 60, [{ id: 'b', x, y: 0, z }], { x: 0, y: 0, z: 0 }, cam, true); if (i >= 120 && f.heard.length) shown++; }
  assert.equal(shown, 480, 'после первых двух секунд значок не гаснет ни на кадр');
  for (let i = 0; i < 120; i++) f.update(1 / 60, [{ id: 'b', x, y: 0, z }], { x: 0, y: 0, z: 0 }, cam, true);
  assert.equal(f.heard.length, 0, 'встал — через 2 с значок погас');
});
