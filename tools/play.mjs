// Готовит файлы игры для Google Play. Запускает android/build.sh play.
//   node tools/play.mjs папка-с-копией-game
// Вырезает личное (админка, «Творчество», кнопка «Обновить»), макеты и комментарии, потом проверяет, что ничего не осталось.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const { transformSync } = createRequire(process.env.ESBUILD_FROM || import.meta.url)('esbuild');
const DROP = ['fused.html', 'glubina.html', 'minegen.html', 'src/mock', 'src/editor.js'];
const CUT = [[/^[ \t]*\/\/#личное[^\n]*\n[\s\S]*?^[ \t]*\/\/#конец[^\n]*\n/gm, ''], [/<!--#личное-->[\s\S]*?<!--#конец-->/g, ''], [/\/\*#личное\*\/[\s\S]*?\/\*#конец\*\//g, '']];
// Бесплатный крафт и бессмертие админа: сами проверки тоже превращаем в «нет», и esbuild их выбрасывает
const NO_ADMIN = [[/\b(?:this\.)?(?:exp\.)?inv\??\.free\b/g, 'false'], [/\bvitals\.god\b/g, 'false']];
const NO_ADMIN_IN = { 'src/main.js': [[/\bcreative\.on\b/g, 'false']], 'src/inventory.js': [[/\bthis\.free\b/g, 'false']], 'src/vitals.js': [[/\bthis\.god\b/g, 'false']] };
// Чего в сборке быть не должно
const BANNED = /[Аа]дмин|setGod|setAdmin|bezdna\.admin|initCreative|[Тт]ворчеств|__game|#личное|#конец|\bRust\b|\bPEAK\b|Minecraft|Facepunch|github\.com|Самоубийство/;
// Новости про то, чего в этой версии нет
const NOT_NEWS = /админ|творчеств|самоубийств|APK|GitHub|«Обновить»/i;

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const all = (s, list) => list.reduce((t, [a, b]) => t.replace(a, b), s);

export function forPlay(name, code) {
  if (name === 'src/edition.js') {
    if (!code.includes('PLAY = false')) throw new Error('edition.js: не нашёл PLAY = false');
    code = code.replace('PLAY = false', 'PLAY = true');
  }
  code = all(code, CUT);
  if (name === 'news.json') return JSON.stringify(JSON.parse(code).map((n) => ({ ...n, text: n.text.filter((t) => !NOT_NEWS.test(t)) })));
  if (name.endsWith('.html')) return code.replace(/<!--[\s\S]*?-->/g, '').replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (_, a, css, b) => a + css.replace(/\/\*[\s\S]*?\*\//g, '') + b);
  if (name === 'src/minegen/codex.js') code = code.replace(/\b(?:Bezdna_)?PEAK(?:_\w+)?\b/g, 'образец');
  if (name.endsWith('.css')) return transformSync(code, { loader: 'css', minifyWhitespace: true, charset: 'utf8' }).code;
  if (!name.endsWith('.js') || name.startsWith('vendor/')) return code;
  code = all(code, [...NO_ADMIN, ...(NO_ADMIN_IN[name] || [])]);
  return transformSync(code, { loader: 'js', format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none', minifyWhitespace: true, minifySyntax: true }).code;
}

export function prepare(root) {
  for (const f of DROP) fs.rmSync(path.join(root, f), { recursive: true, force: true });
  const bad = [];
  for (const f of files(root)) {
    const name = path.relative(root, f).split(path.sep).join('/');
    if (!/\.(js|css|html|json|txt)$/.test(name)) continue;
    const code = forPlay(name, fs.readFileSync(f, 'utf8'));
    fs.writeFileSync(f, code);
    const hit = name.startsWith('vendor/') ? null : code.match(BANNED);
    if (hit) bad.push(`${name}: …${code.slice(Math.max(0, hit.index - 50), hit.index + 50).replace(/\s+/g, ' ')}…`);
  }
  if (bad.length) throw new Error('В версии для Google Play осталось лишнее:\n' + bad.join('\n'));
}

if (process.argv[1] && import.meta.url.endsWith('/' + path.basename(process.argv[1]))) prepare(process.argv[2]);
