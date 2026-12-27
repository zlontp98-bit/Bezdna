import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECES } from '../game/src/build/engine.js';

globalThis.location ??= { search: '', hash: '' };
const { SLOTS, ICON, sectors, slotName } = await import('../game/src/build-menu.js');

test('Круг стройки: в нём есть каждая деталь, со значком и коротким именем', () => {
  const ids = SLOTS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  // Сердце, дверь, решётку и замок делают в крафте и ставят из сумки
  assert.deepEqual(ids.filter((id) => id !== 'hammer').sort(), Object.keys(PIECES).filter((id) => id !== 'heart').sort());
  for (const s of SLOTS) {
    assert.ok(s.id === 'hammer' || ICON[s.id], `нет значка: ${s.id}`);
    assert.ok(slotName(s).length <= 10, `длинное имя: ${slotName(s)}`);
  }
});

test('Круг стройки: детали помещаются в кольца', () => {
  assert.ok(SLOTS.filter((s) => s.ring === 0).length <= 12);
  assert.ok(SLOTS.filter((s) => s.ring === 1).length <= 6);
  for (const [ring, n] of [[0, 12], [1, 6]]) {
    const q = sectors(ring, n);
    assert.equal(q.length, n);
    assert.ok(q[0].at[1] < 200 && Math.abs(q[0].at[0] - 200) < 1e-6);   // первый — сверху
    assert.ok(q.every((s) => s.width > 75));                            // имя в одну строку
  }
});
