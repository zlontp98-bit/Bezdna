// Игра вместе по Wi-Fi или точке доступа (до 4 игроков, интернет не нужен).
//
// Один телефон — хозяин: у него мир (world.js решает всё, как и в одиночной игре), он хранит
// его у себя. Гости шлют хозяину свои события («рублю дерево»), хозяин решает и рассылает
// ответ всем. Рюкзак, здоровье, кошелёк и изученное у каждого свои — гость уносит их к себе.
// Положение героев каждый шлёт сам ~8 раз в секунду, хозяин пересылает остальным.
//
// Доставка: на телефоне — приложение (LanNet.java, TCP + поиск по UDP), в браузере — вкладки
// одного сайта через BroadcastChannel (так игру вместе можно проверить на компьютере).

import { basePose } from './act-pose.js';
import { PLAY, allowedName } from './edition.js';

export const MAX_PLAYERS = 4;
const PUSH_MS = 1000, PUSH_FAR = 3.2; // толчок со стены: не чаще и не дальше (shove.js)
const HIT_MS = 350, HIT_SLACK = 3; // чаще игрок бить не может; на сколько метров могла отстать картинка соседа
// имя попадает в подсказки на экране: без знаков разметки
const nick = (v) => allowedName(String(v || 'Игрок').replace(/[<>&"]/g, '').slice(0, 16) || 'Игрок');
const POS_MS = 125;

// ---------- доставка ----------

// Приложение Android: BezdnaApp.net* и обратные вызовы window.onBezdnaNet(kind, cid, data)
function appTransport(App) {
  const t = {
    kind: 'app',
    host(name) { const r = App.netHost(name); if (r.startsWith('error:')) throw new Error(r.slice(6)); return r ? r.split(',') : []; },
    stopHost() { App.netStopHost(); },
    sendTo(cid, m) { App.netSendTo(cid, m); },
    kick(cid) { App.netKick(cid); },
    scan(on) { App.netScan(on); },
    join(addr) { App.netJoin(addr); },
    send(m) { App.netSend(m); },
    leave() { App.netLeave(); },
    addresses() { const r = App.netAddresses(); return r ? r.split(',') : []; },
    on: () => {},
  };
  globalThis.onBezdnaNet = (kind, cid, data) => t.on(kind, cid, data);
  return t;
}

// Браузер: вкладки одного сайта. «Адрес» хозяина — номер его вкладки
function tabTransport() {
  const ch = new BroadcastChannel('bezdna-net'), me = 't' + Math.random().toString(36).slice(2, 8);
  let hosting = false, scanning = false, name = '', hostTab = null, nextCid = 1;
  const guests = new Map(); // cid → вкладка
  const post = (to, kind, data = '', cid = 0) => ch.postMessage({ to, from: me, kind, data, cid });
  const t = {
    kind: 'tab',
    host(n) { name = n; hosting = true; return [me]; },
    stopHost() { for (const [cid, tab] of guests) { post(tab, 'bye'); t.on('close', cid, ''); } guests.clear(); hosting = false; },
    sendTo(cid, m) { if (cid) { const tab = guests.get(cid); if (tab) post(tab, 'msg', m); } else for (const tab of guests.values()) post(tab, 'msg', m); },
    kick(cid) { const tab = guests.get(cid); if (tab) { post(tab, 'bye'); guests.delete(cid); t.on('close', cid, ''); } },
    scan(on) { scanning = on; if (on) post('*', 'ping'); },
    join(addr) { hostTab = addr; post(addr, 'connect'); setTimeout(() => { if (hostTab === addr && !t.ok) t.on('error', 0, 'join: нет ответа'); }, 3000); },
    send(m) { if (hostTab) post(hostTab, 'msg', m); },
    leave() { if (hostTab) post(hostTab, 'bye'); hostTab = null; t.ok = false; },
    addresses: () => [me],
    on: () => {},
  };
  ch.onmessage = ({ data: d }) => {
    if (d.to !== me && d.to !== '*') return;
    if (d.kind === 'ping' && hosting) post(d.from, 'beacon', guests.size + '|' + name);
    else if (d.kind === 'beacon' && scanning) t.on('found', 0, d.from + '|' + d.data);
    else if (d.kind === 'connect' && hosting) {
      if (guests.size >= MAX_PLAYERS - 1) { post(d.from, 'msg', JSON.stringify({ t: 'refuse', why: 'full' })); return; }
      const cid = nextCid++; guests.set(cid, d.from); post(d.from, 'accept'); t.on('open', cid, d.from);
    } else if (d.kind === 'accept' && d.from === hostTab) { t.ok = true; t.on('connected', 0, d.from); }
    else if (d.kind === 'msg') {
      if (hosting) { for (const [cid, tab] of guests) if (tab === d.from) t.on('msg', cid, d.data); }
      if (d.from === hostTab) t.on('msg', 0, d.data);
    } else if (d.kind === 'bye') {
      for (const [cid, tab] of guests) if (tab === d.from) { guests.delete(cid); t.on('close', cid, ''); }
      if (d.from === hostTab) { hostTab = null; t.ok = false; t.on('disconnected', 0, ''); }
    }
  };
  if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (hostTab) post(hostTab, 'bye'); for (const tab of guests.values()) post(tab, 'bye'); });
  return t;
}

export function makeTransport() {
  const App = globalThis.BezdnaApp;
  if (App && App.netHost) return appTransport(App);
  if (App) return null; // старое приложение: в нём ещё нет сети — нужен новый APK
  return typeof BroadcastChannel === 'function' && typeof document === 'object' ? tabTransport() : null;
}

// ---------- игра вместе ----------

const r3 = (v) => Math.round(v * 1000) / 1000;

// Сеанс: кто мы (один, хозяин, гость), кто ещё в игре и где они
export class Coop {
  constructor(store) {
    this.store = store;
    this.net = makeTransport();
    this.role = 'solo';
    this.peers = new Map(); // id игрока → { id, name, color, cid, pose, held, e }
    this.world = null; this.player = null;
    this.onRoster = () => {}; this.onPose = () => {}; this.onToast = () => {}; this.onFound = () => {}; this.onLost = () => {};
    this.found = new Map();
    this.posT = 0; this.pingT = 0;
    this.pvp = false;                 // драки между игроками, включает хозяин
    this.onHit = () => {}; this.onPush = () => {}; this.onBolt = () => {}; this.onPvp = () => {}; this.hp = null;
    this.weapon = () => ({ dmg: 0, reach: 0 }); // чем бьют → урон и дальность (pvp.js)
    if (this.net) this.net.on = (kind, cid, data) => this.event(kind, cid, data);
  }
  get name() { return allowedName((this.store.get('bezdna.nick', '') || 'Игрок').slice(0, 16)); }
  set name(v) { this.store.set('bezdna.nick', String(v || '').trim().slice(0, 16)); }
  get count() { return this.peers.size + 1; }
  version() { try { return globalThis.BezdnaApp?.version?.() || ''; } catch (_) { return ''; } }

  // ---- хозяин ----
  startHost(world, me) {
    this.role = 'host'; this.world = world; this.meInfo = me;
    this.pvp = this.store.get('bezdna.pvp', '') === '1';
    this.alone = world.auth.isOnline;
    world.auth.isOnline = (id) => this.alone(id) || this.peers.has(id);
    world.onOut = (out) => this.broadcast({ t: 'out', out });
    return this.net.host(this.name);
  }
  stopHost() {
    if (this.role !== 'host') return;
    this.net.stopHost();
    this.world.onOut = null;
    this.world.auth.isOnline = this.alone;
    this.role = 'solo'; this.pvp = false; this.peers.clear(); this.onRoster();
  }
  broadcast(m, except = 0) {
    const s = JSON.stringify(m);
    if (!except) { this.net.sendTo(0, s); return; }
    for (const p of this.peers.values()) if (p.cid !== except) this.net.sendTo(p.cid, s);
  }
  // Хозяин включил или выключил драки
  setPvp(on) {
    if (this.role !== 'host') return;
    this.pvp = !!on;
    this.store.set('bezdna.pvp', on ? '1' : '');
    this.broadcast({ t: 'pvp', on: this.pvp });
  }
  // Удар игрока from по игроку to: хозяин проверяет, что драки включены и до цели можно достать
  judge(from, to, tool, now = Date.now()) {
    const me = this.world.me, a = from === me ? this.myPose() : this.peers.get(from)?.pose, b = to === me ? this.myPose() : this.peers.get(to)?.pose;
    if (!this.pvp || from === to || !a || !b) return;
    const last = this.blows ??= new Map();
    if (now - (last.get(from) || 0) < (this.weapon(tool).gap ?? HIT_MS) || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > (this.weapon(tool).range ?? this.weapon(tool).reach) + HIT_SLACK) return;
    last.set(from, now);
    if (to === me) this.onHit(this.peers.get(from), this.weapon(tool));
    else this.net.sendTo(this.peers.get(to).cid, JSON.stringify({ t: 'hit', by: from, h: tool }));
  }
  strike(to, tool) {
    if (this.role === 'host') this.judge(this.world.me, to, tool);
    else if (this.role === 'guest') this.net.send(JSON.stringify({ t: 'hit', to, h: tool }));
  }
  // Толкнуть игрока to, пока он лезет: удержится ли, решает его телефон (pvp.js)
  push(to) {
    if (this.role === 'host') this.judgePush(this.world.me, to);
    else if (this.role === 'guest') this.net.send(JSON.stringify({ t: 'push', to }));
  }
  judgePush(from, to, now = Date.now()) {
    const me = this.world.me, a = from === me ? this.myPose() : this.peers.get(from)?.pose, b = to === me ? this.myPose() : this.peers.get(to)?.pose;
    if (!this.pvp || from === to || !a || !b || b[18] !== 2) return;
    const last = this.pushes ??= new Map();
    if (now - (last.get(from) || 0) < PUSH_MS || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > PUSH_FAR + HIT_SLACK) return;
    last.set(from, now);
    if (to === me) this.onPush(this.peers.get(from));
    else this.net.sendTo(this.peers.get(to).cid, JSON.stringify({ t: 'push', by: from }));
  }
  // Выстрел: остальные видят, как летит болт. b — [x, y, z, vx, vy, vz], k — что летит: '' болт, 'fire' горящий, 'molotov', 'flame' струя огнемёта, 'slug' пуля автомата
  shot(b, k = '') {
    const m = { t: 'bolt', b: b.map(r3), k, e: this.inside ? 1 : 0 };
    if (this.role === 'host') this.broadcast(m);
    else if (this.role === 'guest') this.net.send(JSON.stringify(m));
  }
  seeBolt(m) { if (Array.isArray(m.b) && m.b.length === 6 && m.b.every(Number.isFinite) && !!m.e === !!this.inside) this.onBolt(m.b, m.k || ''); }
  // Нас победил игрок by: пусть узнают все
  slain(by) {
    if (this.role === 'host') this.fell(this.world.me, by);
    else if (this.role === 'guest') this.net.send(JSON.stringify({ t: 'slain', by }));
  }
  fell(id, by) {
    this.broadcast({ t: 'slain', id, by });
    this.tellSlain(id, by);
  }
  tellSlain(id, by) {
    const me = this.world.me, who = (q) => this.peers.get(q)?.name || 'Игрок';
    this.onToast(id === me ? `⚔️ Тебя победил ${who(by)}` : by === me ? `⚔️ Ты победил: ${who(id)}` : `⚔️ ${who(by)} победил: ${who(id)}`);
  }
  roster() {
    const list = [{ id: this.world.me, name: this.name, color: this.meInfo.color }];
    for (const p of this.peers.values()) list.push({ id: p.id, name: p.name, color: p.color });
    return list;
  }
  hostMsg(cid, m) {
    const W = this.world;
    if (m.t === 'hello') {
      const v = this.version();
      if (v && m.ver && v !== m.ver) { this.net.sendTo(cid, JSON.stringify({ t: 'refuse', why: 'version' })); setTimeout(() => this.net.kick(cid), 300); return; }
      if (this.peers.size >= MAX_PLAYERS - 1 && !this.peers.has(m.id)) { this.net.sendTo(cid, JSON.stringify({ t: 'refuse', why: 'full' })); setTimeout(() => this.net.kick(cid), 300); return; }
      const old = this.peers.get(m.id);
      const p = { id: String(m.id), name: nick(m.name), color: +m.color || 0, cid, pose: null };
      this.peers.set(p.id, p);
      const host = this.live ? this.myPose() : null;
      this.net.sendTo(cid, JSON.stringify({ t: 'welcome', now: W.now(), snap: W.auth.snapshot(W.now()), roster: this.roster(), pvp: this.pvp, hostPose: host, hostInside: !!this.inside }));
      this.broadcast({ t: 'roster', roster: this.roster() });
      if (!old) this.onToast(`👋 ${p.name} зашёл в игру`);
      this.onRoster();
      return;
    }
    const p = [...this.peers.values()].find((q) => q.cid === cid);
    if (!p) return;
    if (m.t === 'ev') W.fromGuest(p.id, m.ev);
    else if (m.t === 'pos') {
      p.pose = m.p; p.held = m.h; p.e = m.e; p.hp = m.v; p.wear = m.w | 0; p.a = m.a;
      this.onPose(p);
      this.broadcast({ t: 'pos', id: p.id, p: m.p, h: m.h, e: m.e, v: m.v, w: m.w, a: m.a }, cid);
    } else if (m.t === 'hit') this.judge(p.id, String(m.to), String(m.h || ''));
    else if (m.t === 'push') this.judgePush(p.id, String(m.to));
    else if (m.t === 'bolt') { this.seeBolt(m); this.broadcast(m, cid); }
    else if (m.t === 'slain' && this.pvp) this.fell(p.id, String(m.by));
  }

  // ---- гость ----
  // Подключиться к хозяину и получить его мир. Возвращает welcome или бросает ошибку с понятным текстом
  join(addr, me) {
    this.role = 'guest'; this.meInfo = me; this.addr = addr;
    return new Promise((resolve, reject) => {
      const fail = (why) => { clearTimeout(timer); this.waiting = null; this.role = 'solo'; this.net.leave(); reject(new Error(why)); };
      const timer = setTimeout(() => fail('Хозяин не отвечает'), 15000);
      this.waiting = { resolve: (w) => { clearTimeout(timer); this.waiting = null; resolve(w); }, fail };
      this.net.join(addr);
    });
  }
  leave() { if (this.role === 'guest') this.net.leave(); this.role = 'solo'; this.pvp = false; this.peers.clear(); }
  // Мир построен: подключаем его к хозяину
  attachGuest(world, welcome) {
    this.world = world;
    world.joinShared(welcome.snap, welcome.now, (ev) => this.net.send(JSON.stringify({ t: 'ev', ev })));
    this.setRoster(welcome.roster);
    this.pvp = !!welcome.pvp;
    this.hostId = welcome.roster[0]?.id;
    this.hostName = nick(welcome.roster[0]?.name || 'хозяин');
    const early = this.early || [];
    this.early = null;
    for (const m of early) this.guestMsg(m);
    this.ready = true;
  }
  setRoster(list) {
    const ids = new Set();
    for (const r of list) {
      if (r.id === this.world.me) continue;
      ids.add(r.id);
      const p = this.peers.get(r.id) || { pose: null };
      Object.assign(p, r, { name: nick(r.name) });
      if (!this.peers.has(r.id)) { this.peers.set(r.id, p); if (this.ready) this.onToast(`👋 ${p.name} зашёл в игру`); }
    }
    for (const [id, p] of this.peers) if (!ids.has(id)) { this.peers.delete(id); this.onToast(`${p.name} вышел`); }
    this.onRoster();
  }
  guestMsg(m) {
    if (m.t === 'welcome' && this.waiting) { this.waiting.resolve(m); return; }
    if (m.t === 'refuse') {
      const why = m.why === 'full' ? 'В игре уже 4 игрока' : m.why === 'version' ? (PLAY ? 'Версии игры разные: обновите игру на обоих телефонах' : 'Версии игры разные: нажмите «Обновить» на обоих телефонах') : 'Хозяин не пустил';
      if (this.waiting) this.waiting.fail(why); else this.onLost(why);
      return;
    }
    // мир ещё строится: всё, что случилось за это время, применим, как только он будет готов
    if (!this.world) { (this.early || (this.early = [])).push(m); return; }
    if (m.t === 'out') this.world.fromHost(m.out);
    else if (m.t === 'roster') this.setRoster(m.roster);
    else if (m.t === 'pos') {
      const p = this.peers.get(m.id);
      if (p) { p.pose = m.p; p.held = m.h; p.e = m.e; p.hp = m.v; p.wear = m.w | 0; p.a = m.a; this.onPose(p); }
    } else if (m.t === 'pvp') {
      this.pvp = !!m.on; this.onPvp();
      this.onToast(m.on ? '⚔️ Хозяин включил драки между игроками' : '🕊️ Хозяин выключил драки между игроками');
    } else if (m.t === 'hit') { const p = this.peers.get(m.by); if (p && this.pvp) this.onHit(p, this.weapon(m.h)); }
    else if (m.t === 'push') { const p = this.peers.get(m.by); if (p && this.pvp) this.onPush(p); }
    else if (m.t === 'bolt') this.seeBolt(m);
    else if (m.t === 'slain') this.tellSlain(m.id, m.by);
  }

  // ---- события доставки ----
  event(kind, cid, data) {
    if (kind === 'found') {
      const [addr, n, ...name] = data.split('|');
      this.found.set(addr, { addr, players: +n + 1, name: allowedName(name.join('|') || 'Игра'), at: Date.now() });
      this.onFound();
    } else if (kind === 'connected') {
      if (this.role === 'guest') this.net.send(JSON.stringify({ t: 'hello', id: this.meInfo.id, name: this.name, color: this.meInfo.color, ver: this.version() }));
    } else if (kind === 'error') {
      if (this.waiting && /^join/.test(data)) this.waiting.fail('Не удалось подключиться. Проверь, что вы в одной Wi-Fi сети или на одной точке доступа');
      else console.warn('сеть:', data);
    } else if (kind === 'disconnected') {
      if (this.waiting) this.waiting.fail('Связь оборвалась');
      else if (this.role === 'guest') this.onLost('Связь с хозяином потеряна');
    } else if (kind === 'close') {
      for (const [id, p] of this.peers) if (p.cid === cid) {
        this.peers.delete(id);
        this.onToast(`${p.name} вышел`);
        this.broadcast({ t: 'roster', roster: this.roster() });
        this.onRoster();
      }
    } else if (kind === 'msg') {
      let m;
      try { m = JSON.parse(data); } catch (_) { return; }
      if (this.role === 'host' && cid) this.hostMsg(cid, m);
      else if (this.role === 'guest') this.guestMsg(m);
    }
  }

  // ---- каждый кадр: своё положение и поза ----
  myPose() {
    const pl = this.player;
    if (!pl) return null;
    const m = pl.m, R = m.root;
    // обычная поза без ударов: удар и жест идут отдельно (acts) и у друга играют целиком
    return [r3(R.position.x), r3(R.position.y), r3(R.position.z), r3(R.rotation.x), r3(R.rotation.y), r3(R.rotation.z),
      ...(pl.base || basePose(m)).map(r3), R.visible ? 1 : 0,
      pl.climbing ? 2 : pl.sneaking || pl.swimming || pl.airT > 0.3 ? 1 : 0,   // шагов не слышно (1 — крадётся или плывёт, 2 — лезет по стене)
      pl.gliding ? 1 : 0];   // летит на планере
  }
  tick(dt, inside) {
    this.inside = !!inside; this.live = true; // герой уже в мире, его место настоящее
    if (this.role === 'solo' || !this.player) return;
    this.posT -= dt * 1000;
    // начался удар или ранили — шлём сразу, не дожидаясь очереди
    const A = this.player.acts, news = A ? A.seq * 1000 + A.hseq : 0;
    if (this.posT > 0 && (news === this.actSent || this.posT > POS_MS - 45)) return;
    this.actSent = news;
    this.posT = POS_MS;
    const msg = { t: 'pos', p: this.myPose(), h: this.player.held || null, e: inside ? 1 : 0 };
    if (A) msg.a = A.pack();   // удар, перезарядка, рана (act-pose.js)
    if (this.player.worn) msg.w = this.player.worn;   // броня и рюкзак
    // здоровье видно соседям, только пока ранен и драки включены
    const hp = this.pvp && this.hp ? Math.round(this.hp()) : 100;
    if (hp < 100) msg.v = hp;
    if (this.role === 'host') this.broadcast({ ...msg, id: this.world.me });
    else this.net.send(JSON.stringify(msg));
  }
  // Раз в секунду, даже в меню: связь жива
  keepAlive() {
    if (this.role === 'host') this.net.sendTo(0, '{"t":"ping"}');
    else if (this.role === 'guest' && this.world) this.net.send('{"t":"ping"}');
  }
}
