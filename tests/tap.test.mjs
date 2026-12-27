import test from 'node:test';
import assert from 'node:assert/strict';
import { onTap } from '../game/src/inventory.js';

const ev = (type, x = 20, y = 20) => Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, pointerId: 1 });
const button = () => Object.assign(new EventTarget(), {
  contains(t) { return t === this; },
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 40, bottom: 40 }),
});
const tap = (b) => { b.dispatchEvent(ev('pointerdown')); b.dispatchEvent(ev('pointerup')); };
// click, пришедший через document (захват) к чужой кнопке: дошёл или погашен
const through = (e) => { document.dispatchEvent(e); return !e.defaultPrevented; };

test('Касание: click не проходит сквозь исчезнувшую кнопку к той, что под ней', () => {
  globalThis.document = new EventTarget();
  let n = 0; const close = button(); onTap(close, () => n++);
  tap(close);
  assert.equal(n, 1);
  assert.equal(through(ev('click')), false);  // тот самый лишний click
  assert.equal(through(ev('click')), true);   // следующий уже настоящий
});

test('Касание: новое нажатие и click в другом месте не гасятся', () => {
  globalThis.document = new EventTarget();
  const close = button(); onTap(close, () => {});
  tap(close);
  assert.equal(through(ev('click', 300, 300)), true);
  document.dispatchEvent(ev('pointerdown'));
  assert.equal(through(ev('click')), true);
});
