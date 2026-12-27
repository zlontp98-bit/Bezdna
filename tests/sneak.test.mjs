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
  const spots = (z, sneaking) => { player.pos.z = z; player.sneaking = sneaking; return Fights.spots.call({ player, hero: { dead: () => false } }, b); };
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
  const el = () => { const on = {}, cls = new Set(); return { on, cls, style: {}, addEventListener: (k, f) => { on[k] = f; }, classList: { toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)), add() {}, remove() {} } }; };
  globalThis.addEventListener = () => {};
  const ui = Object.fromEntries(['stickEl', 'knobEl', 'jumpEl', 'runEl', 'grabEl', 'chopEl', 'crouchEl'].map((k) => [k, el()]));
  const input = new Input(el(), ui), tap = (k) => ui[k].on.pointerdown({ preventDefault() {}, stopPropagation() {} });
  tap('runEl'); assert.equal(input.poll().sprint, true);
  tap('crouchEl'); let q = input.poll(); assert.deepEqual([q.crouch, q.sprint, ui.crouchEl.cls.has('on')], [true, false, true]);
  tap('jumpEl'); q = input.poll(); assert.deepEqual([q.crouch, q.jump, ui.crouchEl.cls.has('on')], [false, true, false]);
  tap('crouchEl'); tap('runEl'); q = input.poll(); assert.deepEqual([q.crouch, q.sprint], [false, true]);
});
