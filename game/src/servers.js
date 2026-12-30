// Серверы с ботами. Каждый живёт на телефоне в своём сохранении; «Мой мир» — обычная игра, её ничто не трогает.
// Чтобы сменить мир, игра перезапускается: мир строится заново уже из нужного сохранения.
import { CLAN, clanCast } from './bots/clan.js';
import { withIcons } from './inventory.js';
const DAY = 86400000;
const names = [
  ['kremen', 'Кремень', 0x4aa3ff], ['moh', 'Мох', 0x7ed957], ['ugolek', 'Уголёк', 0xffb03a], ['rys', 'Рысь', 0xff7a9c], ['shishka', 'Шишка', 0xb58bff],
  ['grom', 'Гром', 0x58d8d0], ['iskra', 'Искра', 0xffe05a], ['barsuk', 'Барсук', 0xb9a58c], ['shchepka', 'Щепка', 0xf08a5a], ['tuman', 'Туман', 0xa9c4d8],
];
// 'характер' — сам по себе, 'характер@Клан' — живёт с другими из клана в одном доме, 'характер+Клан' — союзник клана, дом свой
const cast = (...list) => list.map((q, i) => { const [trait] = q.split(/[@+]/), team = q.split('@')[1], clan = q.split(/[@+]/)[1]; return { id: 'bot:' + names[i][0], name: names[i][1], color: names[i][2], trait, ...(team && { team }), ...(clan && { clan }) }; });

// calm — без рейдов: чужие дома не ломают; wipe — раз во сколько дней мир начинается заново (0 — никогда)
export const SERVERS = [
  { id: 'quiet', name: 'Тихая поляна', about: 'Мало соседей, никто не грабит', wipe: 0, calm: true, cast: cast('builder@Корни', 'gatherer@Корни', 'climber+Корни', 'coward', 'tower') },
  { id: 'beam', name: 'Долина луча', about: 'Обычный сервер, соседи разные', wipe: 7, cast: cast('builder@Корни', 'gatherer@Корни', 'raider@Шипы', 'loner', 'coward+Шипы', 'climber+Корни', 'tower@Корни', 'gatherer@Шипы') },
  { id: 'fog', name: 'Красный туман', about: 'Тесно, лес и камень быстро кончаются', wipe: 3, cast: cast('raider@Шипы', 'gatherer@Корни', 'raider@Шипы', 'loner', 'tower@Угли', 'climber+Угли', 'raider@Шипы', 'gatherer@Угли', 'builder@Корни', 'coward+Корни') },
  { id: 'clan', name: 'Один против клана', about: 'Ты один, а против тебя большой клан', wipe: 0, clan: CLAN, cast: clanCast() },
];
const CURRENT = 'bezdna.server', ENTER = 'bezdna.enter';
// настройки телефона и героя общие для всех миров
const SHARED = /^bezdna\.(color|nick|q|veg|snd|bslot|volume\..+)$/;

export const wipeText = (s) => s.wipe === 0 ? 'нет' : s.wipe === 7 ? 'раз в неделю' : `раз в ${s.wipe} дня`;
export function botsWord(n) { return n + (n % 10 === 1 && n % 100 !== 11 ? ' бот' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? ' бота' : ' ботов'); }
const prefix = (id) => 'srv-' + id + ':';

// Память одного мира поверх общей. ns — отдельная вкладка (?as=), id — сервер
export function worldStorage(raw, ns, id) {
  const base = ns ? ns + ':' : '', own = base + (id ? prefix(id) : '');
  if (!own) return raw;
  const key = (k) => (id && SHARED.test(k) ? base : own) + k;
  return { getItem: (k) => raw.getItem(key(k)), setItem: (k, v) => raw.setItem(key(k), v), removeItem: (k) => raw.removeItem(key(k)) };
}
export function currentServer(raw, ns) {
  try { return SERVERS.find((s) => s.id === raw.getItem((ns ? ns + ':' : '') + CURRENT)) || null; } catch (_) { return null; }
}
// Стереть всё, что накопилось на сервере
export function wipeServer(raw, ns, id) {
  const p = (ns ? ns + ':' : '') + prefix(id), gone = [];
  for (let i = 0; i < raw.length; i++) { const k = raw.key(i); if (k.startsWith(p)) gone.push(k); }
  gone.forEach((k) => raw.removeItem(k));
}
const startKey = (ns, id) => (ns ? ns + ':' : '') + prefix(id) + 'bezdna.since';
// Сколько мс до вайпа (Infinity — вайпа нет, null — на сервере ещё не были)
export function untilWipe(raw, ns, s, now = Date.now()) {
  const since = +raw.getItem(startKey(ns, s.id));
  return !since ? null : s.wipe ? since + s.wipe * DAY - now : Infinity;
}
// При запуске игры: пора — начинаем сервер заново. Возвращает true, если мир стёрт
export function openServer(raw, ns, s, now = Date.now()) {
  const left = untilWipe(raw, ns, s, now), wiped = left !== null && left <= 0;
  if (wiped) wipeServer(raw, ns, s.id);
  if (left === null || wiped) raw.setItem(startKey(ns, s.id), String(now));
  return wiped;
}

// ---------- окно со списком ----------
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const leftText = (ms) => ms === null ? 'Ты тут ещё не был' : ms === Infinity ? 'Без вайпа' : ms < 3600000 ? 'Вайп меньше чем через час' : ms < DAY * 2 ? `Вайп через ${Math.round(ms / 3600000)} ч` : `Вайп через ${Math.round(ms / DAY)} дн.`;

export class ServerList {
  // traits — имена характеров, openCoop — окно игры с друзьями, leave — сохранить всё перед перезапуском
  constructor(dialog, { raw, ns, traits, openCoop, leave, play, live = () => null, diary = () => null, news = () => '' }) {
    Object.assign(this, { dialog, raw, ns, traits, openCoop, leave, play, live, diary, news });
    this.now = currentServer(raw, ns);
    this.pick = this.now || SERVERS[1];
    dialog.querySelector('.dismiss').addEventListener('click', () => dialog.close());
    dialog.querySelector('#srvFriends').addEventListener('click', () => { dialog.close(); this.openCoop(); });
  }
  open() { this.draw(); if (!this.dialog.open) this.dialog.showModal(); }
  draw() {
    const rows = this.dialog.querySelector('#srvRows'), top = rows.scrollTop;
    rows.replaceChildren(...[...SERVERS, null].map((s) => {
      const b = el('button', 'srvRow' + (s === this.pick ? ' on' : '')), t = el('span', 'srvName');
      t.append(el('b', '', s ? s.name : 'Мой мир'), el('small', '', s ? s.about : 'Твоё обычное сохранение'));
      b.append(t, el('span', 'srvWho', s ? botsWord(s.cast.length) : 'без ботов'), el('span', 'srvWipe', s ? wipeText(s) : 'нет'));
      b.setAttribute('aria-pressed', String(s === this.pick));
      b.addEventListener('click', () => { this.pick = s; this.draw(); });
      return b;
    }));
    rows.scrollTop = top;
    const s = this.pick, side = this.dialog.querySelector('#srvSide'), list = el('ul');
    for (const c of s?.cast || []) {
      const li = el('li'), dot = el('i');
      dot.style.background = '#' + c.color.toString(16).padStart(6, '0');
      // на своём сервере видно, кто чем занят и сколько накопил
      const now = s === this.now ? this.live(c.id) : null;
      const small = el('small'); small.innerHTML = withIcons(now ? `${now.doing} · 🪵${now.log} 🪨${now.stone}` : this.traits[c.trait].name);
      li.append(dot, document.createTextNode((now?.name || (c.clan ? `[${c.clan}] ` : '') + c.name) + ' · бот'), small);
      if (now) li.className = 'live';
      list.append(li);
    }
    const go = el('button', 'srvGo', s === this.now ? 'Играть' : 'Войти');
    go.addEventListener('click', () => this.enter(s));
    const log = s && s === this.now && this.diary();
    let note = null;
    if (log) {
      const cases = [...log.list.values()].reduce((n, e) => n + e.n, 0);
      note = el('button', 'srvLog'); note.innerHTML = withIcons('📋 Скопировать журнал ботов · ' + cases);
      note.title = 'Где боты застревали, срывались и стояли без дела';
      note.addEventListener('click', async () => { note.textContent = (await copyText(log.text('сервер «' + s.name + '»'))) ? 'Скопировано, вставь в чат' : 'Не вышло скопировать'; });
    }
    side.replaceChildren(el('h3', '', s ? s.name : 'Мой мир'), el('p', '', s?.clan ? (s === this.now && this.news()) || 'Клан растит базу с нуля. Первые 15 минут он тебя не трогает, потом приходят разведчики и рейды. Сломай его главное Сердце' : s ? leftText(untilWipe(this.raw, this.ns, s)) : 'Лагерь, пещеры, подъёмник и всё, что ты построил'), list, ...(note ? [note] : []), go);
  }
  enter(s) {
    if (s === this.now) { this.dialog.close(); this.play(); return; }
    this.leave();
    this.raw.setItem((this.ns ? this.ns + ':' : '') + CURRENT, s ? s.id : '');
    try { sessionStorage.setItem(ENTER, '1'); } catch (_) { /* тогда просто нажмёт «Играть» */ }
    location.reload();
  }
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* старый WebView: копируем через поле */ }
  const t = el('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
  (document.querySelector('dialog[open]') || document.body).append(t); t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { /* не вышло */ }
  t.remove();
  return ok;
}
// игра перезапустилась ради входа на сервер — сразу входим
export function takeEnter() {
  try { const v = sessionStorage.getItem(ENTER); sessionStorage.removeItem(ENTER); return !!v; } catch (_) { return false; }
}
