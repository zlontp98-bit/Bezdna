// Журнал ботов: где бот застрял, сорвался, простоял без дела. Одинаковые случаи в одном месте складываются.
// Хранится в сохранении сервера; из списка серверов его можно скопировать и отправить разработчику.
// Места, где застревали, поиск дороги потом обходит (bots.js), так что боты учатся на своих ошибках.
const KEY = 'bezdna.botlog', MAX = 200, CELL = 3;
const V = 3;   // боты поумнели (29 декабря): старые записи уже ни о чём не говорят, журнал начинаем заново
export const KINDS = { stuck: 'застрял', still: 'стоял без дела', fall: 'сорвался', dead: 'погиб', noway: 'не нашёл дорогу', home: 'не вошёл в дом', tree: 'не смог лезть по дереву', raid: 'рейд сорвался' };

export class Diary {
  constructor(store, now) {
    Object.assign(this, { store, now });
    let old = {};
    try { old = JSON.parse(store.get(KEY, '{}')) || {}; } catch (_) { /* начнём новый */ }
    if (old.v !== V) old = {};
    this.list = new Map((old.list || []).map((e) => [e.key, e]));
    this.watch = old.watch || { all: 0 };   // сколько секунд боты были рядом с игроком и сколько из них стояли, по причинам
    this.dirty = false;
  }
  note(kind, b, p = b.av.pos, more = '') {
    const at = [p.x, p.y, p.z].map((v) => Math.round(v * 10) / 10), key = [kind, ...at.map((v) => Math.round(v / CELL))].join();
    let e = this.list.get(key);
    if (!e) {
      if (this.list.size >= MAX) this.list.delete([...this.list.values()].sort((q, w) => q.n - w.n || q.t - w.t)[0].key);
      this.list.set(key, e = { key, kind, at, n: 0, who: [] });
    }
    e.n++; e.t = this.now(); e.doing = b.doing; e.more = more;
    if (!e.who.includes(b.name) && e.who.length < 4) e.who.push(b.name);
    this.dirty = true;
  }
  // бот рядом с игроком провёл dt секунд; why — почему стоит ('' — занят делом)
  tick(dt, why) { this.watch.all += dt; if (why) this.watch[why] = (this.watch[why] || 0) + dt; }
  save() { this.store.set(KEY, JSON.stringify({ v: V, watch: this.watch, list: [...this.list.values()] })); }
  clear() { this.list.clear(); this.watch = { all: 0 }; this.save(); }
  text(title) {
    const { all, ...why } = this.watch, pc = (v) => Math.round((v / Math.max(1, all)) * 100), sum = Object.values(why).reduce((a, v) => a + v, 0);
    const rows = [...this.list.values()].sort((p, q) => q.n - p.n);
    return [`Журнал ботов, ${title}`, `Рядом с игроком: ${Math.round(all / 60)} мин, из них стояли ${pc(sum)}% (${Object.entries(why).sort((p, q) => q[1] - p[1]).slice(0, 6).map(([k, v]) => `${k} ${pc(v)}%`).join(', ') || 'нет'})`,
      ...rows.slice(0, 60).map((e) => `${KINDS[e.kind]} ×${e.n} (${e.at.join(', ')}) ${e.doing}${e.more ? ', ' + e.more : ''}: ${e.who.join(', ')}`), rows.length ? '' : 'Записей пока нет'].join('\n').trim();
  }
}
