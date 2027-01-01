// Журнал лагов: где игра шла рывками или медленно и что в этот миг считалось. Одинаковые случаи в одном месте
// складываются. Копируется кнопкой в настройках и отправляется разработчику (так же, как журнал ботов).
// Общий на все миры, лежит в localStorage. После обновления начинается заново, а прошлый прикладывается,
// пока в новой версии не наиграно FRESH секунд.
const KEY = 'bezdna.laglog', V = 1, MAX = 120, CELL = 12, RECENT = 12, FRESH = 180, SOON = 8000, SAVE = 120000, BEFORE = 400;
export const SLOW = 50;      // секунда медленнее стольких кадров — «тормозит»
export const HITCH = 80;     // кадр дольше стольких мс (и заметно дольше обычного) — рывок
export const DRAW = 'рисование';   // сюда входит и ожидание видеокарты
export const OUT = 'вне кода игры (видеокарта, телефон или сборка мусора)';

const r1 = (v) => Math.round(v * 10) / 10;
const span = (s) => (s < 100 ? Math.round(s) + ' с' : Math.round(s / 60) + ' мин');
const sum = (o) => { let s = 0; for (const k in o) s += o[k]; return s; };
const tops = (o, n, min) => Object.entries(o).filter(([, v]) => v >= min).sort((a, b) => b[1] - a[1]).slice(0, n);

const proof = (e) => (e.cause !== OUT ? '' : (e.busy ? `, поток игры был занят ${e.busy} мс` : ', поток игры был свободен') + (e.gc ? ', собирался мусор' : '')
  + (e.gpu ? `, видеокарта рисовала ${e.gpu} мс` : '') + (e.pre ? ', перед этим: ' + Object.entries(e.pre).map(([k, n]) => k + (n > 1 ? ' ×' + n : '')).join(', ') : ''));

export class LagLog {
  // spot() — где герой и что делает: { zone, x, y, z, doing, bots }; gpu() — счётчики видеокарты; now() — время в мс
  constructor(raw, { version, spot, gpu, now = () => Date.now(), clock = () => performance.now() }) {
    Object.assign(this, { raw, version, spot, gpu, now, clock });
    let old = null;
    try { old = JSON.parse(raw.getItem(KEY)); } catch (_) { /* начнём новый */ }
    this.load(old?.v === V ? old : {});
    if (old?.v === V && old.version !== version) {
      // прошлый журнал почти пуст — оставляем тот, что был до него
      const [prev, prevVersion] = this.sec >= FRESH ? [this.body(12).join('\n'), old.version] : [this.prev, this.prevVersion];
      this.load({ prev, prevVersion });
    }
    this.now1 = {}; this.fresh = true; this.why = ''; this.whyT = 0; this.usual = 16.7; this.saveT = 0;
    this.t0 = 0; this.seen = null; this.notes = []; this.window();
  }
  load(o) {
    this.prev = o.prev || ''; this.prevVersion = o.prevVersion || '';
    this.sec = o.sec || 0; this.frames = o.frames || 0; this.slow = o.slow || 0; this.losses = o.losses || 0;
    this.parts = o.parts || {};    // сколько мс всего ушло на каждую часть кода
    this.zones = o.zones || {};    // часть мира → [секунд, кадров, секунд с тормозами]
    this.places = new Map((o.places || []).map((e) => [e.key, e]));
    this.hitches = new Map((o.hitches || []).map((e) => [e.key, e]));
    this.gpuMs = o.gpuMs || 0; this.gpuN = o.gpuN || 0; this.probes = o.probes || [];
    this.recent = o.recent || []; this.sweeps = o.sweeps || 0; this.open = null; this.last = null;
  }
  // Что случилось только что: если следом рывок без виновника, журнал это припомнит
  note(what) { this.notes = this.notes.filter(([, w]) => w !== what).slice(-20); this.notes.push([this.clock(), what]); }
  // Видеокарта закончила кадр: at — когда получила команды, ms — сколько на него ушло
  drew(at, ms) {
    this.wGpu += ms; this.wGpuN++; this.gpuMs += ms; this.gpuN++;
    const o = this.open;
    if (!o || at + ms < o.from || at > o.to - 500 || ms <= (o.r.gpu || 0)) return;
    o.r.gpu = Math.round(ms); o.e.gpu = Math.max(o.e.gpu || 0, o.r.gpu);
  }
  window() { this.wGpu = 0; this.wGpuN = 0; this.wMs = 0; this.wN = 0; this.wCode = 0; this.wDraw = 0; this.wWorst = 0; }

  // ---- замеры внутри кадра ----
  // Кадра не было или он не в счёт (меню, загрузка, свёрнутая игра): перерыв рывком не считаем
  skip() { this.fresh = true; this.window(); }
  // следующие секунды помечаем: рывки сразу после входа, сворачивания, скриншота — отдельный случай
  after(why) { this.why = why; this.whyT = SOON; }
  // начало кадра: gap — сколько прошло с прошлого; его причины лежат в замерах прошлого кадра
  // late — на сколько кадр опоздал: столько поток игры был занят чем-то ещё уже после срока кадра
  begin(gap, late = 0) {
    if (this.fresh) this.fresh = false; else { this.onFrame?.(gap, this.now1); this.judge(gap, late); }   // onFrame — панель скорости
    this.last = this.now1;
    this.now1 = {};
    this.t0 = this.clock();
  }
  mark(part) { const t = this.clock(); this.add(part, t - this.t0); this.t0 = t; }
  add(part, ms) { this.now1[part] = (this.now1[part] || 0) + ms; }

  judge(gap, late) {
    const code = sum(this.now1), g = this.gpu();
    if (this.whyT > 0 && (this.whyT -= gap) <= 0) this.why = '';
    if (gap > HITCH && gap > this.usual * 2.5) this.hitch(gap, code, g, late);
    this.usual += (Math.min(gap, 200) - this.usual) * 0.05;
    this.seen = g;
    for (const k in this.now1) this.parts[k] = (this.parts[k] || 0) + this.now1[k];
    this.wMs += gap; this.wN++; this.wCode += code; this.wDraw += this.now1[DRAW] || 0; this.wWorst = Math.max(this.wWorst, gap);
    if (this.wMs >= 1000) this.second(g);
    if ((this.saveT += gap) > SAVE) this.save();
  }
  second(g) {
    const s = this.wMs / 1000, fps = this.wN / s, at = this.spot(), z = this.zones[at.zone] ||= [0, 0, 0];
    this.sec += s; this.frames += this.wN; z[0] += s; z[1] += this.wN;
    if (fps < SLOW) {
      this.slow += s; z[2] += s;
      const e = this.at(this.places, [at.zone], at, (o) => o.sec);
      e.sec = (e.sec || 0) + s; e.n = (e.n || 0) + this.wN; e.code = (e.code || 0) + this.wCode; e.draw = (e.draw || 0) + this.wDraw; e.gpu = (e.gpu || 0) + this.wGpu; e.gpuN = (e.gpuN || 0) + this.wGpuN;
      // подробности — от самой медленной секунды в этом месте
      if (!(e.min <= fps)) Object.assign(e, { min: r1(fps), calls: g.calls, tris: g.tris, sharp: g.sharp, doing: at.doing, bots: at.bots, why: this.why });
    }
    this.window();
  }
  hitch(gap, code, g, late) {
    // браузер порой ставит следующий кадр в очередь раньше, чем кончился долгий: тогда виноват позапрошлый
    if (code < gap * 0.5 && sum(this.last || {}) > gap * 0.5) { this.now1 = { ...this.last }; code = sum(this.now1); }
    const at = this.spot(), was = this.seen || g, top = tops(this.now1, 3, 5);
    // кадр держал код — виновата самая долгая часть; код уложился быстро — значит, видеокарта или телефон
    const cause = code > gap * 0.5 && top.length ? top[0][0] : OUT;
    const news = [['шейдеров', g.programs - was.programs], ['моделей', g.geometries - was.geometries], ['текстур', g.textures - was.textures]].filter(([, n]) => n > 0).map(([k, n]) => `новых ${k} ${n}`);
    // зависание на полсекунды и дольше: что было на экране и сколько памяти занято — по рывку этого не понять
    const big = gap > 500 ? [g.calls && `вызовов ${g.calls}`, g.tris && `${g.tris}k△`, g.heap && `память игры ${g.heap} МБ`].filter(Boolean) : [];
    const more = [...top.map(([k, v]) => `${k} ${Math.round(v)} мс`), ...news, ...big].join(', ');
    const e = this.at(this.hitches, [cause, at.zone, this.why], at, (o) => o.ms);
    e.n = (e.n || 0) + 1; e.ms = (e.ms || 0) + gap;
    if (!(e.max >= gap)) Object.assign(e, { max: Math.round(gap), cause, more, doing: at.doing, why: this.why });
    const now = this.clock(), r = { t: this.now(), ms: Math.round(gap), cause, zone: at.zone, at: e.at, why: this.why };
    this.recent.push(r);
    if (cause === OUT) {
      const pre = new Set(this.notes.filter(([t]) => t > now - late - gap - BEFORE).map(([, w]) => w));
      if (pre.size) { r.pre = Object.fromEntries([...pre].map((w) => [w, 1])); e.pre ||= {}; for (const w of pre) e.pre[w] = (e.pre[w] || 0) + 1; }
      this.open = { from: now - late - gap - 20, to: now + 500, e, r, busy: 0, gc: false }; if (late > 20) this.busy(now - late, late);
    }
    if (this.recent.length > RECENT) this.recent.shift();
  }
  // Рывок без виновника: чуть позже браузер сам сообщает, был ли занят поток игры и собирался ли мусор.
  // Поток свободен, а кадра нет — задержались видеокарта или телефон
  busy(at, ms) {
    const o = this.open;
    if (!o || at + ms < o.from || at > o.to || ms <= o.busy) return;
    o.busy = o.e.busy = o.r.busy = Math.round(ms);
  }
  swept() {
    this.sweeps++;
    const o = this.open;
    if (!o || o.gc || this.clock() > o.to) return;
    o.gc = o.r.gc = true; o.e.gc = (o.e.gc || 0) + 1;
  }
  // запись для этого места; переполнились — выкидываем самую незаметную
  at(map, head, p, weight) {
    const key = [...head, ...[p.x, p.y, p.z].map((v) => Math.round(v / CELL))].join();
    let e = map.get(key);
    if (!e) {
      if (map.size >= MAX) map.delete([...map.values()].reduce((a, b) => (weight(b) < weight(a) ? b : a)).key);
      map.set(key, e = { key, zone: p.zone, at: [p.x, p.y, p.z].map(Math.round) });
    }
    return e;
  }

  // ---- хранение и текст ----
  save() {
    this.saveT = 0;
    const { version, prev, prevVersion, sec, frames, slow, losses, parts, zones, recent, sweeps, gpuMs, gpuN, probes } = this;
    try { this.raw.setItem(KEY, JSON.stringify({ v: V, version, prev, prevVersion, sec, frames, slow, losses, parts, zones, recent, sweeps, gpuMs, gpuN, probes, places: [...this.places.values()], hitches: [...this.hitches.values()] })); } catch (_) { /* места нет — журнал живёт до закрытия */ }
  }
  probed(text) { this.probes = [...this.probes, text].slice(-4); this.save(); }
  clear() { this.load({}); this.skip(); this.save(); }
  get count() { let n = this.places.size + this.probes.length; for (const e of this.hitches.values()) n += e.n; return n; }

  body(max) {
    const pc = (a, b) => Math.round((a / Math.max(1, b)) * 100) + '%', where = (e) => `${e.zone} (${e.at.join(', ')})`;
    const out = [`Играл ${span(this.sec)}, в среднем ${Math.round(this.frames / Math.max(1, this.sec))} FPS, ниже ${SLOW} FPS ${pc(this.slow, this.sec)} времени${this.losses ? `, видеопамять отнимали ${this.losses} раз` : ''}${this.sweeps ? `, большая сборка мусора ${this.sweeps} раз` : ''}`];
    for (const [k, [s, n, w]] of Object.entries(this.zones).sort((a, b) => b[1][0] - a[1][0])) out.push(`  ${k}: ${span(s)}, ${Math.round(n / Math.max(1, s))} FPS, тормозило ${pc(w, s)}`);
    const parts = tops(this.parts, 12, 0).map(([k, v]) => `${k} ${r1(v / Math.max(1, this.frames))}`);
    if (parts.length) out.push(`Код за кадр, мс: ${parts.join(', ')}`);
    if (this.gpuN) out.push(`Видеокарта за кадр: ${r1(this.gpuMs / this.gpuN)} мс`);
    if (this.probes.length) out.push('', 'ПРОВЕРКА ВИДЕОКАРТЫ', ...this.probes);
    const slow = [...this.places.values()].sort((a, b) => b.sec - a.sec).slice(0, max);
    if (slow.length) out.push('', 'ГДЕ МЕДЛЕННО');
    for (const e of slow) {
      const all = (e.sec * 1000) / e.n, code = e.code / e.n, draw = e.draw / e.n;
      out.push(`${where(e)}: ${span(e.sec)}, ${Math.round(e.n / e.sec)} FPS, худшее ${Math.round(e.min)}; кадр ${r1(all)} мс, из них код ${r1(code - draw)}, рисование ${r1(draw)}${e.gpuN ? `, видеокарта ${r1(e.gpu / e.gpuN)}` : ''}, ${code - draw > all * 0.5 ? 'упёрлось в код' : 'упёрлось в видеокарту или телефон'}; ${e.calls} вызовов, ${e.tris}k△, чёткость ${e.sharp}%; ${e.doing}${e.bots ? ', ботов рядом ' + e.bots : ''}${e.why ? ', ' + e.why : ''}`);
    }
    const jerks = [...this.hitches.values()].sort((a, b) => b.ms - a.ms).slice(0, max);
    if (jerks.length) out.push('', 'РЫВКИ');
    for (const e of jerks) out.push(`×${e.n}, до ${e.max} мс, ${where(e)}: ${e.cause}${e.more ? ` [${e.more}]` : ''}${proof(e)}; ${e.doing}${e.why ? ', ' + e.why : ''}`);
    return out;
  }
  text(head = []) {
    const out = ['Журнал лагов, версия ' + this.version, ...head, ...this.body(25)];
    if (this.recent.length) out.push('', 'ПОСЛЕДНИЕ РЫВКИ');
    for (const e of [...this.recent].reverse()) out.push(`${new Date(e.t).toLocaleString('ru', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })} ${e.ms} мс, ${e.zone} (${e.at.join(', ')}): ${e.cause}${proof(e)}${e.why ? ', ' + e.why : ''}`);
    if (!this.count) out.push('Лагов пока не было');
    if (this.prev && this.sec < FRESH) out.push('', `ДО ОБНОВЛЕНИЯ, версия ${this.prevVersion}`, this.prev);
    return out.join('\n');
  }
}
