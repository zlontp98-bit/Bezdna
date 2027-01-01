// Пределы тяжести мест: игра открывается в браузере, камера встаёт в точки пути замера скорости (bench.js),
// и считаются вершины, которые видеокарта рисует за кадр. Запуск: node tests/places.cjs (нужен playwright). Около минуты.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../game');
const TYPE = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = http.createServer((q, r) => {
  const f = path.normalize(path.join(ROOT, decodeURIComponent(q.url.split('?')[0])));
  if (!f.startsWith(ROOT + path.sep)) { r.statusCode = 403; return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', TYPE[path.extname(f)] || 'application/octet-stream'); r.end(d); });
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  let bad = [];
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(240000);
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('bezdna.q', 'high'));
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
    await page.waitForFunction(() => window.__game && document.querySelector('#loading.hide'));
    await page.evaluate(() => document.querySelector('#play').click());
    await page.waitForFunction(() => document.querySelector('#hud.show') && document.querySelector('#loading.hide'));
    const got = await page.evaluate(async () => {
      const g = window.__game, { PATHS, poseAt } = await import('./src/bench.js'), { PLACES, MESH_MAX, MESH_HUGE } = await import('./src/limits.js'), { weigh } = await import('./src/frame-weight.js');
      const rest = () => new Promise((r) => setTimeout(r, 1500)), places = [];
      g.vitals.setGod(true);
      for (const w of ['surf', 'vall']) {
        if (w === 'vall') { g.expedition.prepareValley(); g.expedition.toGrove(); }
        await rest();
        for (const L of PATHS[w].legs) {
          let top = null;
          for (const k of [0, 0.5, 1]) { g.weighAt(poseAt(L, k)); const r = g.weighAt(poseAt(L, k)); if (!top || r.verts > top.verts) top = r; }   // с первого раза куски мира ещё достраиваются
          places.push({ id: L.id, max: PLACES[L.id], ...top });
        }
      }
      const { STATION } = await import('./src/limits.js'), { caveBounds } = await import('./src/cave.js'), st = g.lift.station;
      g.player.pos.set(121, -240, -30); g.player.fallTop = -240;
      for (let i = 0; i < 400 && !(st.done && caveBounds()); i++) await new Promise((r) => setTimeout(r, 250));
      if (!st.done) throw new Error('станция не построилась');
      for (const [id, { p, l, max }] of Object.entries(STATION)) { g.weighAt({ p, l }); places.push({ id, max, ...g.weighAt({ p, l }) }); }
      const { CRYPT, CRYPT_MAX } = await import('./src/limits.js'), C = await import('./src/crypt-plan.js'), cr = g.lift.crypt, m = C.MOUTHS[0];
      g.player.pos.set(m.x - 4, m.y + 0.5, m.z); g.player.fallTop = m.y; g.expedition.valley = true;
      for (let i = 0; i < 400 && !cr.done; i++) await new Promise((r) => setTimeout(r, 250));
      if (!cr.done) throw new Error('данж у луча не построился');
      for (const [id, [i, f, x, z, h, X, Z, H]] of Object.entries(CRYPT)) { const a = C.spot(i, x, z), b = C.spot(i, X, Z), pose = { p: [a[0], C.FLOORS[f] + h, a[1]], l: [b[0], C.FLOORS[f] + H, b[1]] }; g.weighAt(pose); places.push({ id, max: CRYPT_MAX, ...g.weighAt(pose) }); }
      const huge = [], seen = new Set();
      g.scene.traverse((m) => {
        if (!m.geometry || seen.has(m.geometry)) return;
        seen.add(m.geometry);
        const n = weigh(m.geometry, m); let part = '';
        for (let o = m; o && !part; o = o.parent) part = o.userData.part || o.name;
        if (n > (MESH_HUGE[part] || MESH_MAX)) huge.push(`${part || 'без имени'}: ${n}`);
      });
      return { places, huge };
    });
    for (const p of got.places) {
      const kinds = Object.entries(p.kinds).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} ${Math.round(n / 1000)}k`).join(', '), over = !(p.verts > 0 && p.verts <= p.max);
      console.log(`${over ? 'НЕ ПРОШЛО' : 'ок'}  ${p.id}: ${Math.round(p.verts / 1000)}k вершин из ${p.max / 1000}k, вызовов ${p.calls} (${kinds})`);
      if (over) bad.push(p.id);
    }
    for (const h of got.huge) { console.log('НЕ ПРОШЛО  слишком большая сетка — ' + h); bad.push(h); }
    for (const e of errors) { console.log('ОШИБКА в игре: ' + e); bad.push(e); }
  } finally { await browser.close(); server.close(); }
  if (bad.length) { console.log('\nСделай легче или обсуди новый предел в game/src/limits.js'); process.exitCode = 1; } else console.log('Все места в пределах');
})().catch((e) => { console.error(e); process.exit(1); });
