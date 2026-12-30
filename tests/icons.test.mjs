// Системных эмодзи игрок видеть не должен: у каждого эмодзи в коде игры есть свой рисунок (inventory.js, UI_ART).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { withIcons, iconSrc } from '../game/src/inventory.js';

const root = new URL('../game/', import.meta.url);
const files = readdirSync(new URL('src/', root), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f);
// эмодзи по умолчанию, знаки с FE0F и те, что телефон любит рисовать цветными
const EMO = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|[❤☠♥✦⚔⬆↔↩⤴☀])\uFE0F?/gu;
const code = (t) => t.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/(\s)\/\/ .*$/gm, '$1');
// значки деталей в engine.js не выводятся: меню стройки рисует свои (build-menu.js)
const SKIP = new Set(['src/build/engine.js']);

test('у каждого эмодзи в подписях игры есть рисунок', () => {
  const bad = [];
  for (const f of files) if (!SKIP.has(f)) for (const [e] of code(readFileSync(new URL(f, root), 'utf8')).matchAll(EMO)) {
    // «🐟» — основа значков рыб: рисунок выбирает невидимый номер после неё (fish.js)
    if (e !== '🐟' && !iconSrc(e)) bad.push(f + ' ' + e);
  }
  assert.deepEqual(bad, []);
});

test('в разметке страницы и стилях эмодзи нет', () => {
  for (const f of ['index.html', ...readdirSync(new URL('src/', root)).filter((f) => f.endsWith('.css')).map((f) => 'src/' + f)]) assert.deepEqual(readFileSync(new URL(f, root), 'utf8').match(EMO) || [], [], f);
});

test('все рисунки лежат на месте, текст вокруг экранирован', () => {
  for (const e of ['🗺️', '✋', '🛠️', '♥', '⚡', '💀', '🎒', '🐟']) if (iconSrc(e)) assert.ok(existsSync(new URL(iconSrc(e), root)), e);
  for (const n of readFileSync(new URL('src/inventory.js', root), 'utf8').match(/const UI_ART = \{([\s\S]*?)\};/)[1].matchAll(/(\w+): '/g)) assert.ok(existsSync(new URL(`assets/ui/${n[1]}.svg`, root)), n[1]);
  assert.equal(withIcons('✋ <b>'), '<img class="mi" src="./assets/ui/hand.svg" alt="" draggable="false"> &lt;b&gt;');
  assert.match(withIcons('❤️'), /items\/heart\.svg/);
  assert.match(withIcons('♥'), /ui\/hp\.svg/);
});
