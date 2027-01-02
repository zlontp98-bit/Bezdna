// Две версии игры: личная и для Google Play (game/src/edition.js, tools/play.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PLAY, NAMES, allowedName } from '../game/src/edition.js';

const ROOT = new URL('../', import.meta.url).pathname;
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));

test('в репозитории лежит личная версия', () => assert.equal(PLAY, false));

test('в версии для Google Play имя только из списка', () => {
  assert.equal(allowedName('Любое слово', true), 'Игрок');
  assert.equal(allowedName('Лис', true), 'Лис');
  assert.equal(allowedName('Любое слово', false), 'Любое слово');
  assert.ok(NAMES.every((n) => n.length <= 16));
});

test('у каждого #личное есть свой #конец', () => {
  for (const f of files(path.join(ROOT, 'game'))) {
    if (!/\.(js|html|css)$/.test(f) || f.endsWith('edition.js') || f.includes('/vendor/')) continue;
    const marks = fs.readFileSync(f, 'utf8').match(/#(личное|конец)/g) || [];
    marks.forEach((m, i) => assert.equal(m, i % 2 ? '#конец' : '#личное', f));
    assert.equal(marks.length % 2, 0, f);
  }
});

test('в «Что нового» нет названий чужих игр', () => {
  const own = (t) => execFileSync('python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); import news; print(news.own(sys.argv[2]))', path.join(ROOT, 'tools'), t], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).trim();
  assert.equal(own('Карта как в Rust: вкладки и метки'), 'Карта: вкладки и метки');
  assert.equal(own('Меню стройки круглое, как в Rust'), 'Меню стройки круглое');
  assert.equal(own('Боты строят по гайдам Rust'), '');
});
