import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { search: '' };
const { SKILLS } = await import('../game/src/bots/skills.js');
const { RULES } = await import('../game/src/world.js');
const { ITEMS } = await import('../game/src/inventory.js');
const { Bots } = await import('../game/src/bots/bots.js');

// Андрюха просил: вышло обновление — боты сразу под него подстраиваются
test('Каждый рецепт игры записан в умения ботов (game/src/bots/skills.js)', () => {
  for (const id in RULES.recipes) assert.ok(id in SKILLS, `Новая вещь «${RULES.recipes[id].name}» (${id}): научи ботов ею пользоваться или запиши в SKILLS null и причину`);
  for (const id in SKILLS) {
    assert.ok(RULES.recipes[id] && ITEMS[id], `${id} больше нет в игре: убери из SKILLS`);
    if (SKILLS[id]) assert.equal(typeof Bots.prototype[SKILLS[id]], 'function', `${id}: у ботов нет ${SKILLS[id]}`);
  }
});

test('Звук подключён в каждом файле ботов, где он звучит', async () => {
  const fs = await import('node:fs'), dir = new URL('../game/src/bots/', import.meta.url);
  for (const f of fs.readdirSync(dir)) {
    const t = fs.readFileSync(new URL(f, dir), 'utf8');
    if (/\bsfx\(/.test(t)) assert.match(t, /import \{[^}]*\bsfx\b[^}]*\} from '\.\.\/sound\.js'/, f);
  }
});
