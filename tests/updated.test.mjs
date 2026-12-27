import test from 'node:test';
import assert from 'node:assert/strict';
import { isUpdated, newsSince, UpdateNotice } from '../game/src/updated.js';

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('окно только после смены версии', () => {
  assert.equal(isUpdated('b', 'a', true), true);
  assert.equal(isUpdated('a', 'a', true), false);
  assert.equal(isUpdated('', 'a', true), false);
});

test('первая установка — без окна, следующая версия — с окном', () => {
  const raw = memory();
  assert.equal(new UpdateNotice(raw, 'a').fresh, false);
  assert.equal(new UpdateNotice(raw, 'a').fresh, false);
  assert.equal(new UpdateNotice(raw, 'b').fresh, true);
});

test('старый игрок без отметки видит окно, пока не закроет его', () => {
  const raw = memory({ 'bezdna.inv': '{}' });
  assert.equal(new UpdateNotice(raw, 'a').fresh, true);
  const n = new UpdateNotice(raw, 'a');
  assert.equal(n.fresh, true);
  n.remember();
  assert.equal(new UpdateNotice(raw, 'a').fresh, false);
});

test('в списке только то, что вышло после виденной версии', () => {
  const news = 'gfedcba'.split('').map((v) => ({ v, text: [v + '1', v + '2'] }));
  assert.deepEqual(newsSince(news, 'e'), ['g1', 'g2', 'f1', 'f2']);
  assert.deepEqual(newsSince(news, 'g'), []);
  assert.equal(newsSince(news, 'старая').length, 10);
  assert.deepEqual(newsSince(null, 'a'), []);
});
