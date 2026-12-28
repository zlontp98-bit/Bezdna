// Броня и места на теле. Только данные, без three.js: отсюда берут предметы (inventory.js), урон (vitals.js),
// вид на герое (armor-view.js), игра вместе (net.js) и боты (bots/tailor.js).
// Новая броня: строка в ARMOR (только в конец, порядок уходит по сети), рецепт в RULES.recipes,
// форма в armor-view.js, значок assets/items/<id>.svg и строка в bots/skills.js.
export const PACK_ID = 'backpack';
export const SPOTS = { back: 'Спина', head: 'Голова', body: 'Тело', legs: 'Ноги', feet: 'Ступни' };
// guard — какую долю удара снимает вещь; весь кожаный комплект — 30%
export const ARMOR = {
  hide_helmet: { spot: 'head', guard: 0.08 },
  hide_jacket: { spot: 'body', guard: 0.12 },
  hide_pants: { spot: 'legs', guard: 0.06 },
  hide_boots: { spot: 'feet', guard: 0.04 },
};
// От чего броня спасает: удары, укусы, болты и взрывы. От падения, огня, яда, тумана и луча — нет
export const GUARDED = new Set(['beast', 'spider', 'bot', 'pvp', 'miner', 'bomb', 'sting']);
const pct = (id) => `Снимает ${Math.round(ARMOR[id].guard * 100)}% урона от ударов, укусов и взрывов. От падения и огня не спасает`;
export const ARMOR_ITEMS = {
  hide_helmet: { name: 'Кожаный шлем', icon: '🪖', max: 1, art: 'svg', tip: pct('hide_helmet') },
  hide_jacket: { name: 'Кожаная куртка', icon: '🧥', max: 1, art: 'svg', tip: pct('hide_jacket') },
  hide_pants: { name: 'Кожаные штаны', icon: '👖', max: 1, art: 'svg', tip: pct('hide_pants') },
  hide_boots: { name: 'Кожаные ботинки', icon: '🥾', max: 1, art: 'svg', tip: pct('hide_boots') },
};
const IDS = Object.keys(ARMOR);

// куда надевается вещь: 'head' | 'body' | 'legs' | 'feet' | 'back', undefined — это не одежда
export const spotOf = (id) => (id === PACK_ID ? 'back' : Object.hasOwn(ARMOR, id) ? ARMOR[id].spot : undefined);
// защита набора вещей, 0…1
export const guardOf = (ids) => ids.reduce((sum, id) => sum + (ARMOR[id]?.guard || 0), 0);
// Надетое одним числом для сети: бит 0 — рюкзак, дальше броня по порядку ARMOR
export const wearCode = (ids) => ids.reduce((code, id) => code | (id === PACK_ID ? 1 : IDS.includes(id) ? 2 << IDS.indexOf(id) : 0), 0);
export const wearIds = (code) => IDS.filter((_, i) => code & (2 << i));
