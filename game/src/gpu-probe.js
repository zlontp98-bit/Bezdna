// Сколько времени тратит сама видеокарта. Код узнать этого не может: он отдаёт команды и идёт дальше.

// Каждый кадр ставим метку в очередь видеокарты и ждём, когда та до неё дойдёт. done(когда поставили, сколько мс ждали)
export class GpuWatch {
  constructor(gl, done, { clock = () => performance.now(), later = (fn) => setTimeout(fn, 3) } = {}) {
    Object.assign(this, { gl, done, clock, later, sync: null });
    this.check = () => this.poll();
  }
  frame() {
    const gl = this.gl;
    if (this.sync || !gl.fenceSync) return;   // прошлая метка ещё в очереди: она и покажет задержку
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!this.sync) return;
    gl.flush(); this.t = this.clock(); this.later(this.check);
  }
  poll() {
    const gl = this.gl, s = this.sync;
    if (!s) return;
    const r = gl.clientWaitSync(s, 0, 0), ms = this.clock() - this.t;
    if (r === gl.TIMEOUT_EXPIRED && ms < 5000) { this.later(this.check); return; }
    gl.deleteSync(s); this.sync = null;
    if (r === gl.ALREADY_SIGNALED || r === gl.CONDITION_SATISFIED) this.done(this.t, ms);
  }
  reset() { this.sync = null; }   // видеопамять отняли: метки больше нет
}

const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
// Проверка на месте: рисуем тот же кадр без каждой части по очереди и смотрим, насколько видеокарте стало легче.
// draw(режим) рисует кадр, parts — { имя: () => [объекты] }, wait() — отдать управление между замерами
export async function probe({ gl, draw, parts, wait, clock = () => performance.now(), rounds = 2, shots = 5 }) {
  const px = new Uint8Array(4), hiddenNow = new Set(), got = {};
  const time = (mode) => {
    const t = [];
    draw(mode); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // первый кадр не в счёт: в нём доделывается прошлое
    for (let i = 0; i < shots; i++) { const a = clock(); draw(mode); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(clock() - a); }
    return mid(t);
  };
  const hide = (list) => { for (const o of list) if (o?.visible) { o.visible = false; hiddenNow.add(o); } };
  const show = () => { for (const o of hiddenNow) o.visible = true; hiddenNow.clear(); };
  const add = (k, v) => (got[k] ||= []).push(v);
  try {
    for (let r = 0; r < rounds; r++) {
      add('всё', time('all')); await wait();
      add('пусто', time('none')); await wait();
      add('четверть точек', time('quarter')); await wait();
      add('без рук', time('nohands')); await wait();
      for (const k in parts) { hide(parts[k]()); try { add(k, time('all')); } finally { show(); } await wait(); }
      for (const k in parts) hide(parts[k]());
      try { add('остальное', time('all')); } finally { show(); }
      await wait();
    }
    add('конец', time('all'));
  } finally { show(); }
  const v = (k) => Math.min(...got[k]), base = v('пусто'), all = v('всё') - base;
  return { all, first: got['всё'][0] - base, last: got['конец'][0] - base, quarter: v('четверть точек') - base, hands: v('всё') - v('без рук'), rest: v('остальное') - base,
    parts: Object.fromEntries(Object.keys(parts).map((k) => [k, v('всё') - v(k)])) };
}
const n1 = (v) => Math.round(v * 10) / 10;
export function probeText(r, where) {
  const list = Object.entries(r.parts).concat([['руки', r.hands]]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${n1(v)}`);
  return `${where}: весь кадр ${n1(r.all)} мс (в начале ${n1(r.first)}, в конце ${n1(r.last)}), четверть точек экрана ${n1(r.quarter)}; без этого легче на: ${list.join(', ')}; остальное ${n1(r.rest)} (минус значит, что часть заслоняет собой более тяжёлое)`;
}
