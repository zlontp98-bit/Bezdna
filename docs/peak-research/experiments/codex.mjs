// Справочник по кодексу генерации шахт (game/src/minegen/codex.js).
//   node docs/peak-research/experiments/codex.mjs            — сводка: что есть в кодексе
//   node docs/peak-research/experiments/codex.mjs f shelf    — одна формация целиком
//   node docs/peak-research/experiments/codex.mjs law embed  — один закон
//   node docs/peak-research/experiments/codex.mjs src scr    — всё, что опирается на источник
//   node docs/peak-research/experiments/codex.mjs v kiln     — вариант постройки (без имени — список)
//   node docs/peak-research/experiments/codex.mjs check      — у каждого числа есть источник, скриншоты на месте
//   node docs/peak-research/experiments/codex.mjs doc        — пересобрать 15-kodeks.md
import { fileURLToPath } from 'node:url';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CODEX } from '../../../game/src/minegen/codex.js';

const here = path.dirname(fileURLToPath(import.meta.url)), docs = path.resolve(here, '..');
const { SOURCES, HERO, LAWS, FORMATIONS, LOOK, CHAMBERS, VALIDATE, VARIANTS } = CODEX;
const CONF = { fact: 'факт', measured: 'замер', derived: 'вывод', tune: 'подбор' };
const fmt = (v) => v === undefined ? '' : v === null ? 'нет' : Array.isArray(v) ? v.join('–') : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k} ${fmt(x)}`).join(', ') : String(v);
const srcs = (s) => (s || []).join(', ');

// все записи-числа { v, src, conf } с путём к ним
function* records(o, p = []) {
  if (!o || typeof o !== 'object') return;
  if ('v' in o && !Array.isArray(o)) yield [p.join('.'), o];
  for (const [k, x] of Object.entries(o)) if (x && typeof x === 'object' && k !== 'v') yield* records(x, [...p, k]);
}

function check() {
  const bad = [];
  for (const [p, r] of records({ HERO, LAWS, FORMATIONS, LOOK, CHAMBERS, VALIDATE })) if (!r.src && !p.startsWith('LAWS')) bad.push(`${p}: нет src`);
  for (const l of LAWS) if (!l.src || !l.conf) bad.push(`закон ${l.id}: нет src/conf`);
  const all = JSON.stringify(CODEX);
  for (const m of all.matchAll(/"([a-z.]+)(?::([^"]*))?"/g)) {
    const key = m[1]; if (!/^(glb|render|study|peak|dev|scr|exp|bezdna)/.test(key)) continue;
    if (!SOURCES[key]) bad.push(`неизвестный источник ${key}`);
    if (key === 'scr' && m[2]) for (const name of m[2].split(/[ ,]+/)) if (/^[a-z]+(-[a-z]+)*-\d\d$/.test(name) && !existsSync(path.join(docs, 'skrinshoty', name + '.jpg'))) bad.push(`нет скриншота ${name}.jpg`);
  }
  for (const [id, F] of Object.entries(FORMATIONS)) if (!F.size) bad.push(`формация ${id}: нет size`);
  for (const [id, V] of Object.entries(VARIANTS)) { for (const f of Object.keys(V.formations || {})) if (!FORMATIONS[f]) bad.push(`вариант ${id}: нет формации ${f}`);
    for (const p of V.pics || []) if (!existsSync(path.join(docs, p))) bad.push(`вариант ${id}: нет картинки ${p}`); }
  return bad;
}

function doc() {
  const L = [];
  L.push('# Кодекс генерации шахт', '',
    '> Этот файл собран автоматически из `game/src/minegen/codex.js` командой `node docs/peak-research/experiments/codex.mjs doc`. Руками не править: правится кодекс, потом файл пересобирается.', '',
    'Кодекс — единый источник чисел и правил для генератора шахт. Генератор (`game/src/minegen/shaft.js`) берёт параметры только оттуда. У каждого числа указано, откуда оно и насколько ему верить:',
    '**факт** — прямой источник, **замер** — наше измерение, **вывод** — следует из замеров, **подбор** — стартовое значение, уточнять на телефоне.', '',
    'Размеры в H (рост героя, 1 H = 1,6 м), если не сказано иное.', '',
    '## Как пользоваться', '',
    '- Поменять поведение генератора — поменять число в `codex.js`, а не в коде генератора.',
    '- Найти, на чём держится число: `codex.mjs src scr` (или `glb.mesa`, `peak.code` и т. п.).',
    '- Посмотреть одну формацию: `codex.mjs f rib`. Один закон: `codex.mjs law sizeSpread`.',
    '- Перед коммитом: `codex.mjs check` (у всех чисел есть источник, скриншоты существуют) и `codex.mjs doc`.',
    '- Посмотреть результат: `game/minegen.html#seed=3&view=side` (там же видно, выполнены ли законы).', '',
    '## Порядок генерации ствола', '');
  const S = CHAMBERS.shaft;
  L.push(`Каркас: высота ${S.frame.height.v} H, радиус ${S.frame.radius.v} H, середина ${Math.round(S.frame.openCore.v * 100)} % радиуса пустая (видно вниз). Маршрут: ${S.route.kind}, шаг вниз ${fmt(S.route.stepDown)} H, по дуге ${fmt(S.route.stepArc)} H.`, '');
  S.stages.forEach((st, i) => L.push(`${i + 1}. **${st.id}** — ${st.what}, способ «${st.how}»${st.count ? `, штук ${fmt(st.count)}` : ''}${st.throws ? `, бросков ${st.throws}` : ''}${st.mix ? ` (смесь: ${fmt(st.mix)})` : ''}${st.note ? `. ${st.note}` : ''}.`));
  L.push('', `Источники рецепта: ${srcs(S.src)}.`, '');
  L.push('## Варианты постройки', '', 'Сохранённые наборы настроек поверх рецепта камеры. Вариант меняет только то, что в нём указано. Выбор: `generateShaft(seed, { variant })`, в просмотрщике `minegen.html#variant=<id>` или кнопка «вариант».', '',
    '| Вариант | Статус | Масс | Медианная длина | Длиннее 10 H | Длина / толщина | Больших рёбер | До дна | Время, мс |', '|---|---|---|---|---|---|---|---|---|');
  for (const [id, V] of Object.entries(VARIANTS)) { const r = V.result; L.push(`| **${V.name}** (\`${id}\`) | ${V.status} | ${r.masses} | ${r.medianLength} | ${r.over10H} | ${r.LT} | ${r.bigRibs} | ${r.reachBottom} | ${r.ms} |`); }
  L.push('');
  for (const [id, V] of Object.entries(VARIANTS)) {
    L.push(`### ${V.name} (\`${id}\`)`, '', `${V.idea}`, '', `Сохранён ${V.date}. ${V.decision}.`, '',
      `Палитра ${V.palette}, трещины ${V.cracks ? 'светятся' : 'нет'}, предел толщины ${V.maxThick} H. Этапы: ${(V.stages || CHAMBERS[V.chamber].stages).map((s2) => s2.id + (s2.throws ? ' ' + s2.throws : '')).join(' → ')}.`);
    const fo = Object.entries(V.formations || {}); if (fo.length) L.push('', 'Поправки формаций: ' + fo.map(([f, o]) => `${f} (${Object.entries(o).map(([k, x]) => `${k} ${x && x.v ? fmt(x.v) : fmt(x)}`).join('; ')})`).join(', ') + '.');
    L.push('', 'Чем отличается от PEAK: ' + V.differs.join('; ') + '.', '', V.pics.map((p) => `![${id}](${p})`).join(' '), '');
  }
  L.push('## Законы', '', 'Общие правила для любой камеры. Где есть «проверка», генератор считает её и пишет в отчёт.', '',
    '| Закон | Значение | Проверка | Откуда | Доверие |', '|---|---|---|---|---|');
  for (const l of LAWS) L.push(`| **${l.id}** — ${l.text} | ${fmt(l.v)}${l.unit ? ' ' + l.unit : ''} | ${l.check || '—'} | ${srcs(l.src)} | ${CONF[l.conf] || l.conf} |`);
  L.push('', '## Формации', '', 'Строительные блоки. У каждой массы своя форма (число граней, скол, сужение, наклон верха), поэтому двух одинаковых нет.', '');
  for (const [id, F] of Object.entries(FORMATIONS)) {
    L.push(`### ${F.name} (\`${id}\`)`, '', `Роль: ${F.role}.`, '');
    const rows = [['форма', F.shape], ['граней', fmt(F.sides)], ['пропорции', F.aspect && `ширина/длина ${fmt(F.aspect.WL)}, толщина/длина ${fmt(F.aspect.TL)}`],
      ['размер', F.size && `${fmt(F.size.v)} H (${F.size.dist === 'logn' ? 'логнормально' : 'равномерно'}; ${CONF[F.size.conf]})`],
      ['наклон', F.tilt && `${fmt(F.tilt.v)}°`], ['положение', F.orient && fmt(F.orient)], ['верх', F.top], ['вросло в корень', F.embed && fmt(F.embed)],
      ['можно стоять сверху', F.walkTop ? 'да' : ''], ['на камеру', fmt(F.perChamber)], ['ставится', F.place], ['источники', srcs(F.src)]];
    L.push('| | |', '|---|---|'); for (const [k, v] of rows) if (v) L.push(`| ${k} | ${v} |`);
    const pics = (F.src || []).filter((s) => s.startsWith('scr:')).map((s) => s.slice(4));
    if (pics.length) L.push('', pics.map((p) => `![${p}](skrinshoty/${p}.jpg)`).join(' '));
    L.push('');
  }
  L.push('## Герой', '', '| Параметр | Значение | Откуда | Доверие |', '|---|---|---|---|');
  for (const [k, r] of Object.entries(HERO)) L.push(`| ${k} | ${fmt(r.v)}${r.unit ? ' ' + r.unit : ''}${r.note ? ` — ${r.note}` : ''} | ${srcs(r.src)} | ${CONF[r.conf]} |`);
  L.push('', '## Вид', '', `Палитры ярусов: ${Object.keys(LOOK.palettes).join(', ')} (у каждой цвет камня, цвет верха и цвет свечения). ${LOOK.glow.text}. Кристаллов на массу: ${fmt(LOOK.crystalsPerMass.v)}.`, '');
  L.push('## Другие камеры (план)', '');
  for (const [id, c] of Object.entries(CHAMBERS)) if (c.status) L.push(`- **${c.name}** (\`${id}\`), палитра ${c.palette}${c.openFromAbove ? `, открыто сверху ${fmt(c.openFromAbove.v)}` : ''}. Источники: ${srcs(c.src) || '—'}.`);
  L.push('', '## Что считаем хорошей камерой', '', '| Проверка | Значение | Откуда |', '|---|---|---|');
  for (const [k, r] of Object.entries(VALIDATE)) L.push(`| ${k} | ${fmt(r.v)}${r.unit ? ' ' + r.unit : ''}${r.note ? ` — ${r.note}` : ''} | ${srcs(r.src)} |`);
  L.push('', '## Источники', '', '| Ключ | Что это |', '|---|---|');
  for (const [k, v] of Object.entries(SOURCES)) L.push(`| \`${k}\` | ${v} |`);
  L.push('');
  writeFileSync(path.join(docs, '15-kodeks.md'), L.join('\n'));
  return path.join(docs, '15-kodeks.md');
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'check') { const b = check(); console.log(b.length ? b.join('\n') : 'ok: у всех чисел есть источник, скриншоты на месте'); process.exit(b.length ? 1 : 0); }
else if (cmd === 'doc') console.log('записано', doc());
else if (cmd === 'v') console.log(arg ? JSON.stringify(VARIANTS[arg], null, 1) : Object.entries(VARIANTS).map(([k, V]) => `${k}: ${V.name} (${V.status}) — ${V.idea}`).join('\n'));
else if (cmd === 'f') console.log(JSON.stringify(FORMATIONS[arg], null, 1));
else if (cmd === 'law') console.log(JSON.stringify(LAWS.find((l) => l.id === arg), null, 1));
else if (cmd === 'src') { for (const [p, r] of records({ HERO, LAWS, FORMATIONS, CHAMBERS, VALIDATE })) if ((r.src || []).some((s) => s.startsWith(arg))) console.log(p, '=', fmt(r.v), '←', srcs(r.src));
  for (const [id, F] of Object.entries(FORMATIONS)) if ((F.src || []).some((s) => s.startsWith(arg))) console.log('формация', id, '←', srcs(F.src)); }
else {
  console.log(`Источников ${Object.keys(SOURCES).length}, законов ${LAWS.length}, формаций ${Object.keys(FORMATIONS).length}, камер ${Object.keys(CHAMBERS).length} (готова: shaft)`);
  console.log('Формации:', Object.entries(FORMATIONS).map(([k, F]) => `${k} (${F.name})`).join(', '));
  console.log('Варианты:', Object.entries(VARIANTS).map(([k, V]) => `${k} (${V.status})`).join(', '));
  console.log('Этапы ствола:', CHAMBERS.shaft.stages.map((s) => s.id).join(' → '));
}
