// Формы скальных масс. Одна и та же форма даёт и сетку для отрисовки, и проверку
// «точка внутри» для вокселей и коллизий, поэтому то, что видно, совпадает с тем, обо что стукаешься.
// Форма — призма с неровным многоугольником в основании, сужением кверху, сколами по краям
// и своим набором радиусов у каждой вершины: двух одинаковых масс не бывает.

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (r, [a, b]) => a + (b - a) * r();

// Базис массы: ex — вдоль, ey — толщина, ez — поперёк.
// dir — горизонтальное направление вылета, pitch — наклон вдоль, roll — поворот вокруг длинной оси (90° — «на ребре»).
export function basis(dir, pitch, roll) {
  const ux = Math.cos(dir), uz = Math.sin(dir);
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const ex = [ux * cp, sp, uz * cp];                    // вдоль с наклоном
  const ey0 = [-ux * sp, cp, -uz * sp], ez0 = [-uz, 0, ux];
  const ey = [ey0[0] * cr + ez0[0] * sr, ey0[1] * cr + ez0[1] * sr, ey0[2] * cr + ez0[2] * sr];
  const ez = [ez0[0] * cr - ey0[0] * sr, ez0[1] * cr - ey0[1] * sr, ez0[2] * cr - ey0[2] * sr];
  return [ex, ey, ez];
}

// Новая форма. F — запись формации из кодекса, r — поток случайных чисел.
// L, Wd, T — полные размеры (м). Возвращает описание, которое понимают inside() и mesh().
export function makeForm(F, r, c, axes, L, Wd, T) {
  const n = Math.round(rnd(r, F.sides || [6, 8]));
  const round = F.top === 'round';
  const a0 = r() * TAU, ang = [], rad = [];
  for (let i = 0; i < n; i++) {
    ang.push(a0 + (i + 0.5 * (r() - 0.5)) / n * TAU);
    rad.push(round ? 0.9 + r() * 0.15 : 0.78 + r() * 0.3);
  }
  const taper = rnd(r, F.taper || [0.8, 1]), chip = rnd(r, F.chip || [0.1, 0.3]);
  return {
    c, axes, hx: L / 2, hz: Wd / 2, hy: T / 2, n, ang, rad,
    sb: round ? 0.85 : lerp(1, 1.08, r()), st: taper, chip, round,
    topTilt: [(r() - 0.5) * (F.top === 'flat' ? 0.06 : 0.25), (r() - 0.5) * (F.top === 'flat' ? 0.06 : 0.25)],
    jit: Array.from({ length: n * 4 }, () => 1 + (r() - 0.5) * 0.16),
  };
}

// радиус многоугольника в направлении th (звёздчатый многоугольник: ребро между соседними вершинами)
function polyR(f, th) {
  const n = f.n; let best = 0;
  for (let i = 0; i < n; i++) {
    const a1 = f.ang[i], a2 = f.ang[(i + 1) % n] + (i + 1 === n ? TAU : 0);
    let t = th; while (t < a1) t += TAU; while (t >= a1 + TAU) t -= TAU;
    if (t > a2) continue;
    const x1 = Math.cos(a1) * f.rad[i], y1 = Math.sin(a1) * f.rad[i], x2 = Math.cos(a2) * f.rad[(i + 1) % n], y2 = Math.sin(a2) * f.rad[(i + 1) % n];
    const dx = Math.cos(t), dy = Math.sin(t), ex = x2 - x1, ey = y2 - y1, den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) return f.rad[i];
    best = (x1 * ey - y1 * ex) / den; return best;
  }
  return f.rad[0];
}
// масштаб сечения на высоте t (0 — низ, 1 — верх): сужение и скол у верхнего и нижнего края
function sliceScale(f, t) {
  let s = lerp(f.sb, f.st, t);
  if (f.round) s *= Math.sqrt(Math.max(0, 1 - Math.pow(2 * t - 1, 2))) * 0.35 + 0.65;
  const e = f.chip * 0.5;
  if (t > 1 - e) s *= 1 - (t - (1 - e)) / e * f.chip * 0.9;
  if (t < e) s *= 1 - (e - t) / e * f.chip * 0.7;
  return s;
}

// точка (мировые координаты) внутри массы?
export function inside(f, x, y, z) {
  const dx = x - f.c[0], dy = y - f.c[1], dz = z - f.c[2], [ex, ey, ez] = f.axes;
  const a = (dx * ex[0] + dy * ex[1] + dz * ex[2]) / f.hx;
  const b = (dx * ez[0] + dy * ez[1] + dz * ez[2]) / f.hz;
  let h = dx * ey[0] + dy * ey[1] + dz * ey[2];
  const topY = f.hy * (1 + f.topTilt[0] * a + f.topTilt[1] * b);
  if (h < -f.hy || h > topY) return false;
  const t = (h + f.hy) / (topY + f.hy), s = sliceScale(f, t);
  const rr = Math.hypot(a, b);
  if (rr < 1e-6) return true;
  return rr <= polyR(f, Math.atan2(b, a)) * s;
}

// ограничивающий радиус (для перебора вокселей)
export const boundR = (f) => Math.hypot(f.hx * 1.15, f.hy * 1.3, f.hz * 1.15);

// сетка: кольца сечений снизу вверх + крышки. Возвращает { pos: [...], idx: [...] } в мировых координатах.
export function mesh(f) {
  const rings = f.round ? [0, 0.12, 0.35, 0.65, 0.88, 1] : [0, f.chip * 0.5, 1 - f.chip * 0.5, 1];
  const pos = [], idx = [], [ex, ey, ez] = f.axes;
  const put = (a, b, h) => pos.push(f.c[0] + ex[0] * a + ey[0] * h + ez[0] * b, f.c[1] + ex[1] * a + ey[1] * h + ez[1] * b, f.c[2] + ex[2] * a + ey[2] * h + ez[2] * b);
  rings.forEach((t, k) => {
    for (let i = 0; i < f.n; i++) {
      const th = f.ang[i], s = sliceScale(f, Math.min(1, Math.max(0, t))) * f.rad[i] * f.jit[(k % 4) * f.n + i];
      const a = Math.cos(th) * s * f.hx, b = Math.sin(th) * s * f.hz;
      const topY = f.hy * (1 + f.topTilt[0] * a / f.hx + f.topTilt[1] * b / f.hz);
      put(a, b, -f.hy + t * (topY + f.hy));
    }
  });
  const n = f.n, R = rings.length;
  for (let k = 0; k + 1 < R; k++) for (let i = 0; i < n; i++) {
    const a = k * n + i, b = k * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, b, c, b, d, c);
  }
  const bot = pos.length / 3; put(0, 0, -f.hy);
  const top = pos.length / 3; put(0, 0, f.hy * (1 + 0.02));
  for (let i = 0; i < n; i++) { idx.push(bot, (i + 1) % n, i); idx.push(top, (R - 1) * n + i, (R - 1) * n + (i + 1) % n); }
  return { pos, idx };
}
