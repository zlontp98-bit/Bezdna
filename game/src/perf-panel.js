// Панель скорости поверх игры: каждый кадр столбиком, кто не успевает (код или видеокарта) и сколько берут части кода.
// Сама почти ничего не тратит: график перерисовывается 8 раз в секунду, цифры — 2 раза.
import { DRAW } from './lag-log.js';
const N = 120, LATE = 1.5;
const r1 = (v) => (Math.round(v * 10) / 10).toString().replace('.', ',');
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

// Раз в сколько мс экран ждёт кадр. Меряем по самым быстрым кадрам; если быстрых нет, значит экран обычный, 60 в секунду
export function period(gaps) {
  if (!gaps.length) return 16.7;
  const p = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.2)];
  return p > 17.5 ? 16.7 : Math.max(6.9, p);
}
export class FrameStats {
  constructor() { this.clear(); }
  clear() { this.frames = []; this.gpus = []; }
  // gap — сколько прошло между кадрами, parts — что за это время считал код
  push(gap, parts) {
    let code = 0; for (const k in parts) if (k !== DRAW) code += parts[k];
    this.frames.push({ gap, code, draw: parts[DRAW] || 0, parts: { ...parts } });
    if (this.frames.length > N) this.frames.shift();
  }
  gpu(ms) { this.gpus.push(ms); if (this.gpus.length > 60) this.gpus.shift(); }
  // Сколько раз экран остался без нового кадра: при 60 FPS «в среднем» это и есть дёрганье
  missed(gap, p) { return gap > p * LATE ? Math.round(gap / p) - 1 : 0; }
  sum() {
    const f = this.frames, p = period(f.map((q) => q.gap)), late = [];
    // браузер порой ставит следующий кадр в очередь раньше, чем кончился долгий: тогда виноват позапрошлый
    f.forEach((q, i) => { if (q.gap > p * LATE) { const w = f[i - 1]; late.push(w && w.code + w.draw > q.gap * 0.5 && w.code + w.draw > q.code + q.draw ? w : q); } });
    const parts = {};
    for (const q of f) for (const k in q.parts) { const e = parts[k] ||= { ms: 0, max: 0 }; e.ms += q.parts[k] / f.length; e.max = Math.max(e.max, q.parts[k]); }
    const s = { n: f.length, period: p, fps: 1000 / (avg(f.map((q) => q.gap)) || p), late: late.length, worst: Math.max(0, ...f.map((q) => q.gap)),
      code: avg(f.map((q) => q.code)), draw: avg(f.map((q) => q.draw)), gpu: avg(this.gpus),
      parts: Object.entries(parts).filter(([k]) => k !== DRAW).sort((a, b) => b[1].ms - a[1].ms) };
    return { ...s, ...verdict(s, late) };
  }
}
// Кто виноват. Код виден точно, видеокарта — по ответу на метку, остальное — телефон: он бывает занят своим
function verdict(s, late) {
  if (!s.n) return { who: '', text: '' };
  if (late.length > s.n * 0.02) {
    const by = late.filter((q) => q.code + q.draw > s.period * 0.8), drawn = by.filter((q) => q.draw > q.code);
    if (by.length * 2 >= late.length && drawn.length * 2 < by.length) {
      const top = {};
      for (const q of by) for (const k in q.parts) if (k !== DRAW) top[k] = (top[k] || 0) + q.parts[k];
      return { who: 'code', text: 'Не успевает код: ' + Object.entries(top).sort((a, b) => b[1] - a[1])[0][0] };
    }
    if (by.length * 2 >= late.length || s.gpu > s.period * 0.8) return { who: 'gpu', text: 'Не успевает видеокарта' };
    return { who: 'phone', text: 'Кадры задерживает сам телефон' };
  }
  if (s.code + s.draw > s.period * 0.8) return { who: 'edge', text: 'Успевает, но код на пределе' };
  if (s.gpu > s.period * 1.25) return { who: 'edge', text: 'Успевает, но видеокарта на пределе' };
  return { who: 'ok', text: 'Всё успевает' };
}

const COLOR = ['#7fe0a2', '#ffd24a', '#ff6a4a'];
export class PerfPanel {
  // weight() — вес последнего измеренного кадра { verts, calls, kinds }, limit — предел вершин в кадре
  constructor(root, { weight, limit }) {
    Object.assign(this, { root, weight, limit, on: false, stats: new FrameStats(), t: 0, textT: 0 });
  }
  show(on) {
    this.on = on; this.root.hidden = !on; this.stats.clear();
    if (!on || this.cv) return;
    this.root.innerHTML = `<canvas width="${N * 2}" height="72" aria-hidden="true"></canvas><b></b><p></p><p></p><div></div><p></p>`;
    this.cv = this.root.firstElementChild; this.g = this.cv.getContext('2d');
    [this.head, this.times, this.who, this.list, this.heavy] = [...this.root.children].slice(1);
  }
  gpu(ms) { if (this.on) this.stats.gpu(ms); }
  frame(gap, parts) {
    if (!this.on) return;
    this.stats.push(gap, parts);
    if ((this.t += gap) >= 125) { this.t = 0; this.draw(); }
    if ((this.textT += gap) >= 500) { this.textT = 0; this.write(); }
  }
  // высота столбика — сколько ждали кадр; линия — срок. Опоздавший выше линии и другого цвета
  draw() {
    const { g, stats } = this, H = this.cv.height, f = stats.frames, p = period(f.map((q) => q.gap)), k = H / (p * 4);
    g.clearRect(0, 0, N * 2, H);
    f.forEach((q, i) => { const m = stats.missed(q.gap, p), h = Math.min(H, q.gap * k); g.fillStyle = COLOR[Math.min(2, m)]; g.fillRect((N - f.length + i) * 2, H - h, m ? 2 : 1.4, h); });
    g.fillStyle = '#ffffff90'; g.fillRect(0, Math.round(H - p * k * 1.12), N * 2, 1);
  }
  write() {
    const s = this.stats.sum(), w = this.weight(), set = (el, v) => { if (el.textContent !== v) el.textContent = v; };
    set(this.head, `${Math.round(s.fps)} FPS · опоздало ${s.late} из ${s.n}`);
    set(this.times, s.text); this.times.className = s.who;
    set(this.who, `мс: видеокарта ${s.gpu ? r1(s.gpu) : '?'}, код ${r1(s.code)}, рисование ${r1(s.draw)}`);
    set(this.list, s.parts.slice(0, 4).map(([k, e]) => `${k} ${r1(e.ms)}, до ${r1(e.max)}`).join('\n'));
    if (!w) return;
    const big = Object.entries(w.kinds).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, n]) => `${k} ${Math.round((n / w.verts) * 100)}%`);
    set(this.heavy, `вершин ${r1(w.verts / 1e6)} млн из ${r1(this.limit / 1e6)}\n${big.join(', ')}`);
    this.heavy.className = w.verts > this.limit ? 'gpu' : '';
  }
}
