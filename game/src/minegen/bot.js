// БОТ-ПРОВЕРЯЛЬЩИК КУСКА (30.11). Это то, чего нет у PEAK: там карту проверяют только люди, и игроки жалуются
// на тупики, места «откуда не вылезти», невидимые стены и бесконечные падения в начало. У нас каждый кусок
// после генерации проходит бот, и если что-то не так — генератор сам чинит (докидывает уступы) или бракует сид.
// Сетка 0.5 м. Стоять можно, где под ногами порода и над головой 1.5 м воздуха.
// Ходы бота = возможности игрока (player.js): шаг/перелаз до 1.9 м вплотную, прыжок до 3.2 м вбок с подъёмом ≤1 м,
// спрыгнуть вниз — до drop м (по умолчанию 6 м «без вреда»; для общей достижимости можно больше).

export function makeBot(W, opt = {}) {
  const c = opt.cell ?? 0.5, b = opt.bounds || W.bounds;
  const nx = Math.round((b.x[1] - b.x[0]) / c), ny = Math.round((b.y[1] - b.y[0]) / c), nz = Math.round((b.z[1] - b.z[0]) / c);
  const I = (i, j, k) => (k * ny + j) * nx + i, sol = new Uint8Array(nx * ny * nz);
  const fill = (i0, i1, j0, j1, k0, k1) => {
    for (let k = Math.max(0, k0); k < Math.min(nz, k1); k++) for (let j = Math.max(0, j0); j < Math.min(ny, j1); j++) for (let i = Math.max(0, i0); i < Math.min(nx, i1); i++)
      sol[I(i, j, k)] = W.field(b.x[0] + i * c, b.y[0] + j * c, b.z[0] + k * c) < 0 ? 1 : 0;
  };
  fill(0, nx, 0, ny, 0, nz);
  const HEAD = Math.ceil(1.5 / c);
  let cols;
  const standCol = (i, k) => { const L = []; for (let j = 1; j < ny - HEAD; j++) { if (sol[I(i, j, k)] || !sol[I(i, j - 1, k)]) continue; let ok = true; for (let h = 1; h <= HEAD; h++) if (sol[I(i, j + h, k)]) { ok = false; break; } if (ok) L.push(j); } return L; };
  const rebuildCols = () => { cols = new Array(nx * nz); for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) cols[k * nx + i] = standCol(i, k); };
  rebuildCols();
  // обновить кусок сетки после нового камня (чтобы не пересчитывать всё)
  function update(k) {
    const r = k.bound + 0.5, ci = (v, a) => Math.floor((v - a) / c);
    const i0 = ci(k.x - r, b.x[0]), i1 = ci(k.x + r, b.x[0]) + 2, j0 = ci(k.y - r, b.y[0]), j1 = ci(k.y + r, b.y[0]) + 2, k0 = ci(k.z - r, b.z[0]), k1 = ci(k.z + r, b.z[0]) + 2;
    fill(i0, i1, j0, j1, k0, k1);
    for (let kk = Math.max(0, k0); kk < Math.min(nz, k1); kk++) for (let i = Math.max(0, i0); i < Math.min(nx, i1); i++) cols[kk * nx + i] = standCol(i, kk);
  }
  const R = Math.ceil(3.2 / c);
  // можно ли за один ход из (подъём up, по горизонтали dist)
  const can = (dist, up, drop) => dist <= 0.75 ? (up <= 1.9 && up >= -drop) : (up <= 1.0 && up >= -drop);
  function bfs(seeds, o = {}) {
    const drop = o.drop ?? 6, block = o.block, rev = !!o.reverse;
    const seen = new Int32Array(nx * ny * nz).fill(-2), q = [];
    for (const s of seeds) { seen[s] = -1; q.push(s); }
    for (let h = 0; h < q.length; h++) {
      const id = q[h], i = id % nx, j = Math.floor(id / nx) % ny, k = Math.floor(id / (nx * ny));
      for (let dk = -R; dk <= R; dk++) for (let di = -R; di <= R; di++) {
        const dist = Math.hypot(di, dk) * c; if (dist === 0 || dist > 3.2) continue;
        const ii = i + di, kk = k + dk; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
        for (const jj of cols[kk * nx + ii]) {
          const up = (jj - j) * c; if (!(rev ? can(dist, -up, drop) : can(dist, up, drop))) continue;
          const nid = I(ii, jj, kk); if (seen[nid] !== -2 || (block && block(nid))) continue; seen[nid] = id; q.push(nid);
        }
      }
    }
    return { seen, list: q };
  }
  const at = (x, z, pickTop) => { const i = Math.round((x - b.x[0]) / c), k = Math.round((z - b.z[0]) / c); const L = cols[k * nx + i] || []; return L.length ? I(i, pickTop ? L[L.length - 1] : L[0], k) : -1; };
  const pos = (id) => [b.x[0] + (id % nx) * c, b.y[0] + (Math.floor(id / nx) % ny) * c, b.z[0] + Math.floor(id / (nx * ny)) * c];
  // место отдыха: ровный пятачок ≥ ~1.5×1.5 м (соседи на той же высоте ±0.5 м)
  function isRest(id) {
    const i = id % nx, j = Math.floor(id / nx) % ny, k = Math.floor(id / (nx * ny)); let n = 0;
    for (let dk = -2; dk <= 2; dk++) for (let di = -2; di <= 2; di++) { const L = cols[(k + dk) * nx + i + di]; if (L && L.some((jj) => Math.abs(jj - j) <= 1)) n++; }
    return n >= 20;
  }
  return { nx, ny, nz, c, b, I, sol, cols: () => cols, update, bfs, at, pos, isRest, rebuildCols };
}

// Полный разбор куска: достижимость, паспорт сложности, второй путь, ловушки.
export function audit(bot, startId, opt = {}) {
  const { bfs, pos, isRest, nx, ny } = bot;
  const fw = bfs([startId], { drop: opt.drop ?? 12 });
  const reached = fw.list;
  let topId = startId; for (const id of reached) if (pos(id)[1] > pos(topId)[1]) topId = id;
  const y0 = pos(startId)[1], top = pos(topId)[1];
  // путь к вершине → паспорт: самый длинный подъём без места отдыха
  const path = []; for (let id = topId; id >= 0; id = fw.seen[id]) path.push(id); path.reverse();
  // паспорт: высоты достижимых мест отдыха; самый большой разрыв между соседними — «подъём без передышки»
  const ys = [y0, ...reached.filter(isRest).map((id) => pos(id)[1])].sort((a, b) => a - b);
  let maxNoRest = 0, rests = 0, prev = y0, gapAt = y0;
  for (const y of ys) { if (y > prev + 1.5) rests++; if (y > prev) { if (y - prev > maxNoRest) { maxNoRest = y - prev; gapAt = prev; } prev = y; } }
  if (top - prev > maxNoRest) { maxNoRest = top - prev; gapAt = prev; }
  // ловушки: достижимые места, откуда нельзя вернуться к старту (обратный поиск без больших прыжков вниз)
  const back = bfs([startId], { drop: opt.drop ?? 12, reverse: true });
  let traps = 0; const trapPts = [];
  for (const id of reached) if (back.seen[id] === -2) { traps++; if (trapPts.length < 30) trapPts.push(pos(id)); }
  // второй путь: закрываем коридор 1.5 м вокруг середины первого пути и пробуем снова
  const mid = path.filter((id) => { const y = pos(id)[1]; return y > y0 + (top - y0) * 0.2 && y < y0 + (top - y0) * 0.85; });
  const S = new Set(); const rr = Math.round(1.5 / bot.c);
  for (const id of mid) { const i = id % nx, j = Math.floor(id / nx) % ny, k = Math.floor(id / (nx * ny));
    for (let dk = -rr; dk <= rr; dk++) for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) S.add(bot.I(i + di, j + dj, k + dk)); }
  const alt = bfs([startId], { drop: opt.drop ?? 12, block: (id) => S.has(id) });
  let top2 = -1e9; for (const id of alt.list) top2 = Math.max(top2, pos(id)[1]);
  return { list: reached, alt: alt.list, gapAt, reached: reached.length, top, y0, rise: top - y0, rests, maxNoRest, traps, trapPts, top2, path: path.map(pos) };
}
