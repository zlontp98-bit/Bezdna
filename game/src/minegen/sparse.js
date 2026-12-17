// РАЗРЕЖЕННАЯ СЕТКА ПОЛЯ для большой пещеры: поле считается только в кубиках (8 клеток = 9,6 м),
// через которые проходит стенка. Кубик целиком в камне или в воздухе определяется по одному значению
// в центре (поле — примерно расстояние, с запасом на шум) и хранится одним знаком.
// Из узлов кубиков — сетка поверхности (surface nets), нормали и затенение — по самой сетке,
// и выборка поля в любой точке (пол под ногами в игре).
// Работа идёт по шагам (step(мс)) — в игре строится понемногу каждый кадр, пока герой наверху.
export function sparseJob(W, cell = 1.2, B = 8) {
  const b = W.bounds, BS = B * cell;
  const nbx = Math.ceil((b.x[1] - b.x[0]) / BS), nby = Math.ceil((b.y[1] - b.y[0]) / BS), nbz = Math.ceil((b.z[1] - b.z[0]) / BS);
  const thr = (Math.sqrt(3) * BS / 2 + 2 * cell) * 1.7, B3 = B * B * B;
  const kind = new Int8Array(nbx * nby * nbz);                // 1 — воздух, -1 — камень, 0 — стенка (узлы посчитаны)
  const data = new Map();                                      // кубик → узлы 0..B−1 (Float32)
  let nodes;
  const vids = new Map();                                      // кубик → номер вершины в своих клетках
  const bi = (i, j, k) => (k * nby + j) * nbx + i;
  const G = { b, cell, B, nbx, nby, nbz, kind, data };
  const { node, sample } = bindGrid(G);
  const pos = [], idx = [], active = [];
  let phase = 0, cur = 0, evals = 0, nor, ao, who;
  const out = { G, done: false, evals: 0 };
  const steps = [
    () => {   // 0: какие кубики — стенка
      const n = kind.length;
      for (; cur < n; cur++) {
        const i = cur % nbx, j = Math.floor(cur / nbx) % nby, k = Math.floor(cur / (nbx * nby));
        const d = W.field(b.x[0] + (i + 0.5) * BS, b.y[0] + (j + 0.5) * BS, b.z[0] + (k + 0.5) * BS); evals++;
        kind[cur] = d > thr ? 1 : d < -thr ? -1 : 0;
        if (!kind[cur]) active.push(cur);
        if ((cur & 255) === 0 && tick()) { cur++; return false; }
      }
      return true;
    },
    () => {   // 1: узлы кубиков-стенок
      nodes ||= new Float32Array(active.length * B3);
      for (; cur < active.length; cur++) {
        const id = active[cur], i = id % nbx, j = Math.floor(id / nbx) % nby, k = Math.floor(id / (nbx * nby));
        const ox = b.x[0] + i * BS, oy = b.y[0] + j * BS, oz = b.z[0] + k * BS, v = nodes.subarray(cur * B3, (cur + 1) * B3);
        for (let c = 0; c < B; c++) for (let bb = 0; bb < B; bb++) for (let a = 0; a < B; a++) v[(c * B + bb) * B + a] = W.field(ox + a * cell, oy + bb * cell, oz + c * cell);
        evals += B3; data.set(id, v);
        if (tick()) { cur++; return false; }
      }
      return true;
    },
    () => {   // 2: вершины (по одной в клетке со сменой знака)
      for (; cur < active.length; cur++) {
        const id = active[cur], i = id % nbx, j = Math.floor(id / nbx) % nby, k = Math.floor(id / (nbx * nby)), vid = new Int32Array(B3).fill(-1);
        for (let c = 0; c < B; c++) for (let bb = 0; bb < B; bb++) for (let a = 0; a < B; a++) {
          const gi = i * B + a, gj = j * B + bb, gk = k * B + c, cv = [];
          let neg = 0; for (let t = 0; t < 8; t++) { const v = node(gi + (t & 1), gj + ((t >> 1) & 1), gk + (t >> 2)); cv.push(v); if (v < 0) neg++; }
          if (neg === 0 || neg === 8) continue;
          let sx = 0, sy = 0, sz = 0, cnt = 0;
          for (let e = 0; e < 12; e++) {
            const ax = e >> 2, o1 = e & 1, o2 = (e >> 1) & 1;
            const p0 = ax === 0 ? [0, o1, o2] : ax === 1 ? [o1, 0, o2] : [o1, o2, 0];
            const p1 = [p0[0] + (ax === 0), p0[1] + (ax === 1), p0[2] + (ax === 2)];
            const v0 = cv[p0[0] + p0[1] * 2 + p0[2] * 4], v1 = cv[p1[0] + p1[1] * 2 + p1[2] * 4];
            if ((v0 < 0) === (v1 < 0)) continue;
            const f = v0 / (v0 - v1); sx += p0[0] + (p1[0] - p0[0]) * f; sy += p0[1] + (p1[1] - p0[1]) * f; sz += p0[2] + (p1[2] - p0[2]) * f; cnt++;
          }
          vid[(c * B + bb) * B + a] = pos.length / 3;
          pos.push(b.x[0] + (gi + sx / cnt) * cell, b.y[0] + (gj + sy / cnt) * cell, b.z[0] + (gk + sz / cnt) * cell);
        }
        vids.set(id, vid);
        if (tick()) { cur++; return false; }
      }
      return true;
    },
    () => {   // 3: грани — по рёбрам из своих узлов
      const VI = (gi, gj, gk) => { const i = Math.floor(gi / B), j = Math.floor(gj / B), k = Math.floor(gk / B); const v = vids.get(bi(i, j, k)); return v && i >= 0 && j >= 0 && k >= 0 && i < nbx && j < nby && k < nbz ? v[((gk - k * B) * B + (gj - j * B)) * B + (gi - i * B)] : -1; };
      const quad = (p, q, r, s, flip) => { if (p < 0 || q < 0 || r < 0 || s < 0) return; if (flip) idx.push(p, r, q, p, s, r); else idx.push(p, q, r, p, r, s); };
      for (; cur < active.length; cur++) {
        const id = active[cur], i = id % nbx, j = Math.floor(id / nbx) % nby, k = Math.floor(id / (nbx * nby));
        for (let c = 0; c < B; c++) for (let bb = 0; bb < B; bb++) for (let a = 0; a < B; a++) {
          const gi = i * B + a, gj = j * B + bb, gk = k * B + c, v0 = node(gi, gj, gk), s0 = v0 < 0;
          if ((node(gi + 1, gj, gk) < 0) !== s0) quad(VI(gi, gj - 1, gk - 1), VI(gi, gj, gk - 1), VI(gi, gj, gk), VI(gi, gj - 1, gk), !s0);
          if ((node(gi, gj + 1, gk) < 0) !== s0) quad(VI(gi - 1, gj, gk - 1), VI(gi - 1, gj, gk), VI(gi, gj, gk), VI(gi, gj, gk - 1), !s0);
          if ((node(gi, gj, gk + 1) < 0) !== s0) quad(VI(gi - 1, gj - 1, gk), VI(gi, gj - 1, gk), VI(gi, gj, gk), VI(gi - 1, gj, gk), !s0);
        }
        if (tick()) { cur++; return false; }
      }
      return true;
    },
    () => {   // 4: нормали, затенение щелей, глыба (только у смотрящих вверх — корка или крошка)
      const Nv = pos.length / 3, e = cell * 0.6, o = {};
      if (!nor) { nor = new Float32Array(Nv * 3); ao = new Float32Array(Nv); who = new Int32Array(Nv).fill(-1); }
      for (; cur < Nv; cur++) {
        const x = pos[cur * 3], y = pos[cur * 3 + 1], z = pos[cur * 3 + 2];
        let gx = sample(x + e, y, z) - sample(x - e, y, z), gy = sample(x, y + e, z) - sample(x, y - e, z), gz = sample(x, y, z + e) - sample(x, y, z - e);
        const L = Math.hypot(gx, gy, gz) || 1; gx /= L; gy /= L; gz /= L;
        nor[cur * 3] = gx; nor[cur * 3 + 1] = gy; nor[cur * 3 + 2] = gz;
        let a2 = 0; for (const s of [0.8, 2, 4]) a2 += Math.min(1, Math.max(0, sample(x + gx * s, y + gy * s, z + gz * s) / s));
        ao[cur] = a2 / 3;
        if (gy > 0.45 || (W.slickNear && W.slickNear(x, y, z))) { W.field(x, y, z, o); who[cur] = o.who; evals++; }   // гладкий скат — и по бокам
        if ((cur & 1023) === 0 && tick()) { cur++; return false; }
      }
      return true;
    },
  ];
  let until = 0;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const tick = () => now() > until;
  out.step = (ms = Infinity) => {
    until = now() + ms;
    while (phase < steps.length) {
      if (!steps[phase]()) { out.evals = evals; out.phase = phase; return false; }
      phase++; cur = 0;
    }
    Object.assign(out, { done: true, evals, pos: new Float32Array(pos), nor, ao, who, idx: new Uint32Array(idx), bricks: active.length });
    return true;
  };
  out.progress = () => (phase + (cur / Math.max(1, phase === 0 ? kind.length : phase === 4 ? pos.length / 3 : active.length))) / steps.length;
  return out;
}
export function buildSparse(W, cell, B) { const J = sparseJob(W, cell, B); J.step(Infinity); return J; }


// Выборка поля не должна удерживать в памяти задание генерации, вершины и индексы.
// Функции нельзя передать через postMessage, восстанавливаем их на стороне игры.
export function bindGrid(G) {
  const { b, cell, B, nbx, nby, nbz, kind, data } = G;
  const bi = (i, j, k) => (k * nby + j) * nbx + i;
  const node = (gi, gj, gk) => {                               // значение поля в узле сетки
    const i = Math.floor(gi / B), j = Math.floor(gj / B), k = Math.floor(gk / B);
    if (i < 0 || j < 0 || k < 0 || i >= nbx || j >= nby || k >= nbz) return j < 0 ? 20 : -20;
    const id = bi(i, j, k), kd = kind[id];
    if (kd) return kd * 20;
    return data.get(id)[((gk - k * B) * B + (gj - j * B)) * B + (gi - i * B)];
  };
  const sample = (x, y, z) => {
    const fx = (x - b.x[0]) / cell, fy = (y - b.y[0]) / cell, fz = (z - b.z[0]) / cell;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), tx = fx - i, ty = fy - j, tz = fz - k;
    const bx = Math.floor(i / B), by = Math.floor(j / B), bz = Math.floor(k / B);
    // весь куб клетки в одном однородном кубике — сразу знак
    if (bx >= 0 && by >= 0 && bz >= 0 && bx < nbx && by < nby && bz < nbz && i % B < B - 1 && j % B < B - 1 && k % B < B - 1) { const kd = kind[bi(bx, by, bz)]; if (kd) return kd * 20; }
    const L = (u, v, t) => u + (v - u) * t;
    return L(L(L(node(i, j, k), node(i + 1, j, k), tx), L(node(i, j + 1, k), node(i + 1, j + 1, k), tx), ty),
             L(L(node(i, j, k + 1), node(i + 1, j, k + 1), tx), L(node(i, j + 1, k + 1), node(i + 1, j + 1, k + 1), tx), ty), tz);
  };
  G.sample = sample; G.node = node;
  return G;
}
