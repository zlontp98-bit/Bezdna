// Генератор камеры-ствола (тип Shaft) для шахт Bezdna.
// ВСЕ числа и правила берутся из codex.js (кодекс генерации). Здесь — только порядок действий:
//   0) каркас ствола  1) маршрут вниз  2) этапы рецепта CHAMBERS.shaft.stages по очереди
//   (посадочные плиты, скелет перемычек, столбы, броски с оси, валуны в швах, кристаллы)
//   3) проверка проходимости по вокселям; если не прошли — следующий подсид.
// Формы масс — forms.js: у каждой своя, а воксели и сетка строятся из одной формы.
// Без зависимостей: работает в браузере и в Node.

import { HERO, LAWS, CHAMBERS, LOOK, VARIANTS, formationsFor } from './codex.js';
import { basis, makeForm, inside } from './forms.js';

export const H = HERO.H.v;
export const MOVE = { STEP: HERO.step.v, MANTLE: HERO.mantle.v[1], DROP: HERO.dropMax.v, COMFORT: HERO.dropComfort.v, GAP: HERO.jumpGap.v };
const TAU = Math.PI * 2;
const law = (id) => LAWS.find((l) => l.id === id).v;

function mulberry32(a) {
  return function () {
    a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(seed, s) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 2654435761) >>> 0; h ^= h >>> 15; }
  return h >>> 0;
}
export const stream = (seed, name) => mulberry32(hashStr(seed, name));
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const between = (r, [a, b]) => a + (b - a) * r();
// длина массы по записи формации: логнормально между краями (разброс p90/p10 ≈ 4–7, закон sizeSpread)
function sizeOf(r, F) {
  const [a, b] = F.size.v;
  if (F.size.dist !== 'logn') return between(r, [a, b]) * H;
  const m = Math.sqrt(a * b), s = Math.log(b / a) / 1.8;
  return clamp(m * Math.exp(s * gauss(r)), a * 0.7, b * 1.3) * H;
}
// положение массы по доле orient из формации: плашмя / на ребре / наклонно (закон lieStand)
function orientOf(r, F, kind) {
  const mode = F.orient ? pickMix(r, F.orient) : (F.top === 'edge' ? 'edge' : 'flat');
  const sg = r() < 0.5 ? -1 : 1;
  if (mode === 'edge') return { mode, roll: sg * (Math.PI / 2 + (r() - 0.5) * 0.3) };
  if (mode === 'steep') return { mode, roll: sg * between(r, [25, 60]) * Math.PI / 180 };
  return { mode, roll: (r() - 0.5) * 0.12 };
}
function pickMix(r, mix) { let x = r() * Object.values(mix).reduce((p, q) => p + q, 0); for (const [k, w] of Object.entries(mix)) { x -= w; if (x <= 0) return k; } return Object.keys(mix)[0]; }

export function generateShaft(seed = 1, opt = {}) {
  // вариант постройки (codex VARIANTS) накладывается поверх рецепта камеры
  const base = CHAMBERS.shaft, vid = opt.variant && VARIANTS[opt.variant] ? opt.variant : base.defaultVariant, VR = VARIANTS[vid];
  const C = { ...base, lava: VR.lava || null, stages: VR.stages || base.stages, palette: VR.palette || base.palette, maxThick: VR.maxThick || base.maxThick, FM: formationsFor(VR), variant: vid };
  const tries = C.stages.find((s) => s.id === 'validate').retries;
  let g;
  for (let attempt = 0; attempt < tries; attempt++) {
    g = build(seed + attempt * 1013, C, opt);
    if (g.report.ok) return { ...g, seed, attempt };
  }
  return { ...g, seed, attempt: tries - 1 };
}

function build(seed, C, opt) {
  const V = C.stages.find((s) => s.id === 'validate').voxel, FORMATIONS = C.FM;
  const R0 = (opt.radius || C.frame.radius.v) * H, HT = (opt.height || C.frame.height.v) * H;
  const NX = Math.ceil((R0 * 2 + 12) / V), NZ = NX, NY = Math.ceil((HT + 4) / V);
  const ox = -NX * V / 2, oz = -NZ * V / 2;
  const grid = new Uint8Array(NX * NY * NZ);           // 0 пусто, 1 стена, 2 масса
  const id = (i, j, k) => i + NX * (k + NZ * j);

  // 0) каркас: радиус стены зависит от высоты и угла, ось слегка гуляет
  const rw = stream(seed, 'wall');
  const ph = [rw() * TAU, rw() * TAU, rw() * TAU, rw() * TAU];
  const wander = C.frame.axisWander * H / 2;
  const tilt = [(rw() - 0.5) * wander * 2, (rw() - 0.5) * wander * 2];
  const axis = (y) => [tilt[0] * Math.sin(y / HT * Math.PI + ph[0]), tilt[1] * Math.sin(y / HT * Math.PI * 1.3 + ph[1])];
  const wallR = (y, a) => R0 + 2.2 * Math.sin(a * 2 + y * 0.09 + ph[2]) + 1.4 * Math.sin(a * 5 - y * 0.21 + ph[3]) + 1.6 * Math.sin(y * 0.05 + ph[0]);
  for (let j = 0; j < NY; j++) {
    const y = j * V, [ax, az] = axis(y);
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
      const x = ox + (i + 0.5) * V - ax, z = oz + (k + 0.5) * V - az;
      if (Math.hypot(x, z) > wallR(y, Math.atan2(z, x)) || j < 2) grid[id(i, j, k)] = 1;
    }
  }
  const cell = (x, y, z) => {
    const i = Math.floor((x - ox) / V), j = Math.floor(y / V), k = Math.floor((z - oz) / V);
    if (i < 0 || k < 0 || j < 0 || i >= NX || k >= NZ || j >= NY) return 1;
    return grid[id(i, j, k)];
  };

  // 1) маршрут: спираль вниз, шаги и повороты из рецепта
  const RT = C.route, rr = stream(seed, 'route');
  const route = [];
  const LAVA = C.lava ? C.lava.level.v * H : 0, ZONE = C.lava ? LAVA + C.lava.zone.v * H : 0;
  let a = rr() * TAU, y = HT - 2, dir = rr() < 0.5 ? 1 : -1, sinceTurn = 0;
  while (y > (C.lava ? ZONE : 1.5)) {
    const [ax, az] = axis(y), R = wallR(y, a), inset = between(rr, RT.inset) * H;
    route.push({ x: ax + Math.cos(a) * (R - inset), y, z: az + Math.sin(a) * (R - inset), a, inset });
    const up = route.length > 3 && rr() < RT.upChance;
    y -= up ? -(0.5 + rr() * 0.55) * H : between(rr, RT.stepDown) * H;
    a += dir * between(rr, RT.stepArc) * H / R;
    if (++sinceTurn > 4 && rr() < RT.turnChance) { dir = -dir; sinceTurn = 0; a += dir * 0.4; }
  }
  route.push({ x: axis(1)[0], y: C.lava ? LAVA + 1.2 * H : 1, z: axis(1)[1], a, inset: R0, bottom: true });
  const caps = [];
  for (let n = 0; n + 1 < route.length; n++) caps.push([route[n], route[n + 1]]);
  function inCapsule(x, y, z) {
    for (const [p, q] of caps) {
      const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - p.x) * dx + (z - p.z) * dz) / L2, 0, 1);
      const cx = p.x + dx * t, cz = p.z + dz * t, fy = Math.max(p.y, q.y * t + p.y * (1 - t));
      if (Math.hypot(x - cx, z - cz) < 1.1 && y > fy + 0.05 && y < fy + 1.45 * H) return true;
    }
    return false;
  }

  // ---- масса: форма из forms.js + вокселизация той же формы ----
  const masses = [];
  const stats = { placed: {}, rejected: { route: 0, float: 0, head: 0, core: 0 } };
  function cellsOf(f) {
    // обходим только коробку вокруг повёрнутой массы, а не шар: плиты тонкие, так в разы быстрее
    const out = [], [ex, ey, ez] = f.axes, hx = f.hx * 1.15, hy = f.hy * 1.05, hz = f.hz * 1.15, ext = [0, 0, 0];
    for (let d = 0; d < 3; d++) ext[d] = Math.abs(ex[d]) * hx + Math.abs(ey[d]) * hy + Math.abs(ez[d]) * hz + V;
    const snap = (v, o) => o + (Math.floor((v - o) / V) + 0.5) * V;
    for (let yy = snap(f.c[1] - ext[1], 0); yy <= f.c[1] + ext[1]; yy += V) for (let zz = snap(f.c[2] - ext[2], oz); zz <= f.c[2] + ext[2]; zz += V) for (let xx = snap(f.c[0] - ext[0], ox); xx <= f.c[0] + ext[0]; xx += V)
      if (inside(f, xx, yy, zz)) out.push([xx, yy, zz]);
    return out;
  }
  // попытка поставить: проверки законов noFloat, route, (для площадок) «над верхом свободно»
  function tryPlace(kind, f, stage, { walkTop = false, minTouch = law('noFloat'), force = false } = {}) {
    const cells = cellsOf(f); if (!cells.length) return false;
    let touch = 0, hit = false;
    for (const [x, y2, z] of cells) { if (cell(x, y2, z)) touch++; if (!hit && inCapsule(x, y2, z)) hit = true; }
    if (!force) {
      if (hit) { stats.rejected.route++; return false; }
      if (touch < cells.length * minTouch) { stats.rejected.float++; return false; }
      if (walkTop) { let blocked = false; for (let h = f.hy + V; h < f.hy + 2 * H; h += V) if (cell(f.c[0], f.c[1] + h, f.c[2]) === 2) { blocked = true; break; } if (blocked) { stats.rejected.head++; return false; } }
    }
    for (const [x, yy, z] of cells) {
      const i = Math.floor((x - ox) / V), j = Math.floor(yy / V), k = Math.floor((z - oz) / V);
      if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ && !grid[id(i, j, k)]) grid[id(i, j, k)] = 2;
    }
    masses.push({ kind, stage, f, embedded: touch / cells.length, L: f.hx * 2, walkTop: !!FORMATIONS[kind]?.walkTop });
    stats.placed[kind] = (stats.placed[kind] || 0) + 1;
    return true;
  }
  // форма формации kind, вылетающая из точки (hx,hy,hz) в стене внутрь по направлению dir (к оси)
  function formAtWall(kind, r, hx, hy, hz, dirOut, extraPitch = 0) {
    const F = FORMATIONS[kind], L = sizeOf(r, F), Wd = L * between(r, F.aspect.WL), T = clamp(L * between(r, F.aspect.TL), 0.5 * H, C.maxThick * H);
    const root = L * between(r, F.embed);
    const o = orientOf(r, F, kind), roll = o.roll;
    const pitch = (between(r, F.tilt ? F.tilt.v : [0, 10]) * Math.PI / 180) * (r() < 0.5 ? -1 : 1) * (o.mode === 'flat' ? 1 : 0.5) + extraPitch;
    const yaw = dirOut + (r() - 0.5) * 0.5;               // не строго от оси: массы чуть развёрнуты
    const ux = Math.cos(dirOut), uz = Math.sin(dirOut);
    const c = [hx - ux * (L / 2 - root), hy, hz - uz * (L / 2 - root)];
    return { f: makeForm(F, r, c, basis(yaw + Math.PI, pitch, roll), L, Wd, T), L };
  }
  const rayFromAxis = (yy, a2) => { const [ax, az] = axis(yy), ux = Math.cos(a2), uz = Math.sin(a2);
    let r = 0; while (r < R0 + 6 && !cell(ax + ux * r, yy, az + uz * r)) r += V * 0.5; return [ax + ux * r, az + uz * r, ax, az]; };
  const coreR = C.frame.openCore.v * R0;

  const STAGE = {
    // посадочная плита под каждым узлом маршрута: корень в стене, верх = высота узла
    landings(st, r) {
      const F = FORMATIONS.shelf;
      for (const p of route) {
        if (p.bottom) continue;
        const ux = Math.cos(p.a), uz = Math.sin(p.a), R = wallR(p.y, p.a), [ax, az] = axis(p.y);
        const reach = p.inset + 1.0 * H, L = reach / (1 - between(r, [0.3, 0.42]));
        const Wd = clamp(between(r, [2.2, 3.6]) * H, 2 * H, L * 1.2), T = clamp(between(r, [0.7, 1.4]) * H, 0.6 * H, 1.6 * H);
        const wx = ax + ux * R, wz = az + uz * R, c = [wx - ux * (L / 2 - (L - reach)), p.y - T / 2, wz - uz * (L / 2 - (L - reach))];
        const f = makeForm(F, r, c, basis(p.a + Math.PI + (r() - 0.5) * 0.3, (r() - 0.5) * 0.05, (r() - 0.5) * 0.04), L, Wd, T);
        f.topTilt = [0, 0];                                  // верх посадочной плиты ровный: на неё садимся
        tryPlace('shelf', f, 'landing', { force: true });
      }
    },
    // скелет Kiln: большие рёбра через ярус. Корень в стене напротив маршрута, конец подходит под узел маршрута,
    // верх ребра = высота узла: ребро становится площадкой пути. Плоское или под 38° (пандус вверх к корню).
    ribs(st, r) {
      const F = FORMATIONS.kilnRib, n = Math.round(between(r, st.count));
      let y = HT - between(r, [3, 6]) * H, placed = 0, lastSide = null;
      for (let k = 0; k < n * 3 && placed < n && y > 4 * H; k++) {
        // узел маршрута ближе всего к нужной высоте
        let best = null; for (const p of route) if (!p.bottom && (!best || Math.abs(p.y - y) < Math.abs(best.y - y))) best = p;
        if (!best) break;
        const steep = pickMix(r, F.tiltSet) === 'steep38';
        const side = best.a + Math.PI + (r() - 0.5) * 0.9;
        if (lastSide !== null && Math.abs(Math.atan2(Math.sin(side - lastSide), Math.cos(side - lastSide))) < 1.2) { y -= 1.5 * H; continue; }
        const [wx, wz] = rayFromAxis(best.y, side);
        let ok = false;
        for (const back of [0.3, 1.2, 2.2, 3.4]) {            // если задевает маршрут — укорачиваем конец
          const dx = best.x - wx, dz = best.z - wz, D = Math.hypot(dx, dz), ux = dx / D, uz = dz / D;
          const reach = Math.max(4 * H, D - back * H), root = reach * between(r, F.embed) + between(r, [2.5, 4]) * H, L = reach + root;
          const Wd = clamp(L * between(r, F.aspect.WL), 3 * H, 7 * H), T = clamp(L * between(r, F.aspect.TL), 1.3 * H, 2.6 * H);
          const pitch = steep ? 38 * Math.PI / 180 : (r() - 0.5) * 0.06;
          // центр: от корня (в стене) к концу; верх конца на высоте узла
          const cx = wx - ux * root + ux * L / 2, cz = wz - uz * root + uz * L / 2;
          const yaw = Math.atan2(uz, ux) + Math.PI;            // ex смотрит к корню: наклон поднимает корень
          const cy = best.y - T / 2 + Math.sin(pitch) * L / 2 - 0.15;
          const f = makeForm(F, r, [cx, cy, cz], basis(yaw, pitch, (r() - 0.5) * 0.05), L, Wd, T);
          f.topTilt = [0, 0];
          if (tryPlace('kilnRib', f, 'ribs', { minTouch: 0.04 })) { ok = true; break; }
        }
        if (ok) { placed++; lastSide = side; y -= between(r, F.step.v) * H; } else y -= 1.2 * H;
      }
    },
    // столбы с головой у стены: 2–4 блока друг на друге, наверху широкий
    pillars(st, r) {
      const F = FORMATIONS.pillar, n = Math.round(between(r, st.count));
      for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
        const hTot = sizeOf(r, F), y0 = between(r, [0.05, 0.6]) * HT, a2 = r() * TAU;
        const [wx, wz, ax, az] = rayFromAxis(y0 + hTot / 2, a2), back = between(r, F.gapToWall) * H + between(r, F.thick) * H / 2;
        const cx = wx - Math.cos(a2) * back, cz = wz - Math.sin(a2) * back;
        const parts = Math.round(between(r, F.parts)), ph = hTot / parts;
        let ok = 0;
        for (let p = 0; p < parts; p++) {
          const head = p === parts - 1, w = (head ? between(r, F.head) : between(r, F.thick)) * H;
          const c = [cx + (r() - 0.5) * 0.4, y0 + ph * (p + 0.5), cz + (r() - 0.5) * 0.4];
          const f = makeForm(FORMATIONS.cluster.sides ? FORMATIONS.shelf : FORMATIONS.shelf, r, c, basis(r() * TAU, (r() - 0.5) * 0.15, (r() - 0.5) * 0.15), w, w * between(r, [0.7, 1]), head ? ph * 0.6 : ph * 1.1);
          if (tryPlace('pillar', f, 'pillars', { force: p > 0 && ok > 0, minTouch: p === 0 ? 0.05 : 0 })) ok++;
          else if (p === 0) break;
        }
        if (ok) k++;
      }
    },
    // Альпы: огромные глыбы из стены; у части — сосед вдоль стены через щель-«камин» 1–2 H
    blocks(st, r) {
      const F = FORMATIONS.block;
      for (let n = 0; n < st.throws; n++) {
        const yy = 3 + r() * (HT - 6), a2 = r() * TAU, [hx, hz, ax, az] = rayFromAxis(yy, a2);
        const { f, L } = formAtWall('block', r, hx, yy, hz, a2);
        const tip = Math.hypot(f.c[0] - Math.cos(a2) * L / 2 - ax, f.c[2] - Math.sin(a2) * L / 2 - az);
        if (tip < coreR) { stats.rejected.core++; continue; }
        if (!tryPlace('block', f, 'blocks', { walkTop: true })) continue;
        if (r() > st.pairChance) continue;
        // сосед: вдоль стены на полширины + щель + полширины следующей, высота ± 1,5 H
        const R = Math.hypot(hx - ax, hz - az), gap = between(r, F.chimney.v) * H, s2 = r() < 0.5 ? 1 : -1;
        const a3 = a2 + s2 * (f.hz + gap + f.hz) / R, y3 = yy + (r() - 0.5) * 3 * H, [h3x, h3z] = rayFromAxis(y3, a3);
        const nb = formAtWall('block', r, h3x, y3, h3z, a3);
        tryPlace('block', nb.f, 'blocks', { walkTop: true, minTouch: 0.1 });
      }
    },
    // Mesa: стена покрыта блоками-чешуёй внахлёст — ряды по высоте, в ряду шаг по окружности (сетка как WallPieceSpawner)
    scales(st, r) {
      const F = FORMATIONS.scale;
      for (let yy = 2 + r() * 2; yy < HT - 2; yy += between(r, st.rowStep) * H) {
        const R = R0, cols = Math.max(6, Math.round(TAU * R / (between(r, st.colStep) * H))), off = r() * TAU;
        for (let c = 0; c < cols; c++) {
          const a2 = off + (c + (r() - 0.5) * 0.5) / cols * TAU, y2 = yy + (r() - 0.5) * 0.8 * H, [hx, hz, ax, az] = rayFromAxis(y2, a2);
          const L = sizeOf(r, F), Wd = L * between(r, F.aspect.WL), T = clamp(L * between(r, F.aspect.TL), 0.8 * H, C.maxThick * H);
          const out = between(r, st.stickOut) * H, ux = Math.cos(a2), uz = Math.sin(a2);
          const o = orientOf(r, F, 'scale'), pitch = (between(r, F.tilt.v) * Math.PI / 180) * (r() < 0.5 ? -1 : 1);
          const cc = [hx - ux * (out - L / 2), y2, hz - uz * (out - L / 2)];
          const f = makeForm(F, r, cc, basis(a2 + Math.PI + (r() - 0.5) * 0.3, pitch, o.roll), L, Wd, T);
          tryPlace('scale', f, 'scales', { walkTop: true, minTouch: 0.2 });
        }
      }
    },
    // Тропики: глыбы торчком у стены (длинная ось почти вертикальна)
    columns(st, r) {
      const F = FORMATIONS.column;
      for (let n = 0; n < st.throws; n++) {
        const L = sizeOf(r, F), Wd = L * between(r, F.aspect.WL), T = clamp(L * between(r, F.aspect.TL), 0.8 * H, C.maxThick * H);
        const y0 = 1 + r() * (HT - L - 2), a2 = r() * TAU, [hx, hz] = rayFromAxis(y0 + L / 2, a2), ux = Math.cos(a2), uz = Math.sin(a2);
        const into = T * between(r, F.embed);
        const pitch = between(r, F.tilt.v) * Math.PI / 180;
        const cc = [hx - ux * (T / 2 - into), y0 + L / 2, hz - uz * (T / 2 - into)];
        const f = makeForm(F, r, cc, basis(a2 + Math.PI / 2 + (r() - 0.5) * 0.6, pitch * (r() < 0.5 ? 1 : -1), Math.PI / 2 + (r() - 0.5) * 0.3), L, Wd, T);
        tryPlace('column', f, 'columns', { minTouch: 0.06 });
      }
    },
    // Тропики: 1–2 огромных навеса в верхней части ствола
    canopy(st, r) {
      const F = { ...FORMATIONS.overhang, size: { v: st.size, dist: 'uniform' } }, n = Math.round(between(r, st.count));
      for (let k = 0, tries = 0; k < n && tries < 20; tries++) {
        const yy = between(r, [0.72, 0.9]) * HT, a2 = r() * TAU, [hx, hz] = rayFromAxis(yy, a2);
        const L = sizeOf(r, F), Wd = L * between(r, [0.6, 0.9]), T = clamp(L * 0.18, 1.2 * H, 2.6 * H), root = L * 0.3, ux = Math.cos(a2), uz = Math.sin(a2);
        const cc = [hx - ux * (L / 2 - root), yy, hz - uz * (L / 2 - root)];
        const f = makeForm(F, r, cc, basis(a2 + Math.PI, -0.08 - r() * 0.1, (r() - 0.5) * 0.1), L, Wd, T);
        if (tryPlace('overhang', f, 'canopy', { minTouch: 0.05 })) k++;
      }
    },
    // Кальдера: дно заливаем лавой (клетки 3 — не опора), сверху мостовая из плоских островов со щелями на прыжок
    lava(st, r) {
      const F = FORMATIONS.island, top = Math.ceil(LAVA / V);
      for (let j = 2; j < top; j++) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) if (!grid[id(i, j, k)]) grid[id(i, j, k)] = 3;
      const isl = [];
      for (let t = 0; t < st.tries; t++) {
        const D = sizeOf(r, F), [ax, az] = axis(LAVA), ang = r() * TAU, R = wallR(LAVA, ang) - D * 0.25, rad = Math.sqrt(r()) * R;
        const x = ax + Math.cos(ang) * rad, z = az + Math.sin(ang) * rad;
        const gap = between(r, F.gap.v) * H;
        if (isl.some((o) => Math.hypot(o.x - x, o.z - z) < (o.D + D) / 2 * 0.86 + gap * 0.5 && Math.hypot(o.x - x, o.z - z) < (o.D + D) / 2 + gap)) continue;
        const h = LAVA + between(r, C.lava.islandTop) * H, T = h + 0.5;          // от пола до верха
        const f = makeForm(F, r, [x, T / 2, z], basis(r() * TAU, 0, 0), D, D * between(r, F.aspect.WL), T);
        f.topTilt = [0, 0];
        if (tryPlace('island', f, 'lava', { force: true })) isl.push({ x, z, D });
      }
      stats.islands = isl.length;
    },
    // основные массы: линия по оси ствола, лучи наружу; смесь формаций из рецепта
    masses(st, r) {
      for (let n = 0; n < st.throws; n++) {
        const kind = pickMix(r, st.mix), yy = 3 + r() * (HT - 6), a2 = r() * TAU;
        if (C.lava && yy < ZONE + 1.5 * H) continue;
        const [hx, hz, ax, az] = rayFromAxis(yy, a2);
        if (kind === 'cluster') { cluster(r, hx, yy, hz, a2, ax, az); continue; }
        const { f, L } = formAtWall(kind, r, hx, yy, hz, a2, kind === 'overhang' ? -0.1 : 0);
        const tip = Math.hypot(f.c[0] - Math.cos(a2) * L / 2 - ax, f.c[2] - Math.sin(a2) * L / 2 - az);
        if (tip < coreR) { stats.rejected.core++; continue; }
        tryPlace(kind, f, 'mass', { walkTop: !!FORMATIONS[kind].walkTop });
      }
    },
    // валуны на стыках: точка на краю уже поставленной массы, вплотную к стене или соседу
    seams(st, r) {
      const F = FORMATIONS.boulder, base = masses.slice();
      for (let n = 0; n < st.throws && base.length; n++) {
        const m = base[Math.floor(r() * base.length)], f0 = m.f, [ex, ey, ez] = f0.axes, s = r() < 0.5 ? 1 : -1;
        const a = (r() - 0.2) * f0.hx, b = s * f0.hz * 0.95, h = f0.hy * (r() < 0.6 ? 1 : -0.6);
        const c = [f0.c[0] + ex[0] * a + ez[0] * b + ey[0] * h, f0.c[1] + ex[1] * a + ez[1] * b + ey[1] * h, f0.c[2] + ex[2] * a + ez[2] * b + ey[2] * h];
        const L = sizeOf(r, F), f = makeForm(F, r, c, basis(r() * TAU, (r() - 0.5) * 0.3, orientOf(r, F, 'boulder').roll), L, L * between(r, F.aspect.WL), L * between(r, F.aspect.TL));
        const [ax, az] = axis(c[1]); if (Math.hypot(c[0] - ax, c[2] - az) < coreR) { stats.rejected.core++; continue; }
        tryPlace('boulder', f, 'seams', { minTouch: 0.2 });
      }
    },
  };
  // группа «камень в камне»: главная масса + 2–4 вбитых в неё соседа (закон embed / neighbour)
  function cluster(r, hx, yy, hz, a2, ax, az) {
    const F = FORMATIONS.cluster, parts = Math.round(between(r, F.parts));
    const main = formAtWall('shelf', r, hx, yy, hz, a2, 0);
    const tip = Math.hypot(main.f.c[0] - Math.cos(a2) * main.L / 2 - ax, main.f.c[2] - Math.sin(a2) * main.L / 2 - az);
    if (tip < coreR) { stats.rejected.core++; return; }
    if (!tryPlace('cluster', main.f, 'mass')) return;
    for (let p = 1; p < parts; p++) {
      const sc = between(r, F.partScale), off = between(r, F.partOffset) * main.L, an = r() * TAU;
      const kind = r() < 0.5 ? 'rib' : 'scale', o = orientOf(r, F, kind);
      const c = [main.f.c[0] + Math.cos(an) * off, main.f.c[1] + (r() - 0.3) * main.f.hy * 2.5, main.f.c[2] + Math.sin(an) * off];
      const [cx, cz] = axis(c[1]); if (Math.hypot(c[0] - cx, c[2] - cz) < coreR) continue;
      const L = main.L * sc, FF = FORMATIONS[kind];
      const f = makeForm(FF, r, c, basis(r() * TAU, (r() - 0.5) * 0.5, o.roll), L, L * between(r, FF.aspect.WL), clamp(L * between(r, FF.aspect.TL), 0.5 * H, 2 * H));
      tryPlace('cluster', f, 'mass', { minTouch: 0.25 });
    }
  }
  for (const st of C.stages) if (STAGE[st.id]) STAGE[st.id](st, stream(seed, 'stage:' + st.id));

  // кристаллы на боках масс: ориентиры в темноте (LOOK.crystalsPerMass)
  const rd = stream(seed, 'details'), crystals = [], [cLo, cHi] = LOOK.crystalsPerMass.v;
  for (const m of masses) {
    if (rd() > (m.stage === 'landing' ? cHi : cLo)) continue;
    const f = m.f, [ex, ey, ez] = f.axes, s = rd() < 0.5 ? 1 : -1, a = (rd() - 0.5) * f.hx * 0.8;
    const b = s * f.hz * 0.9, h = -f.hy * 0.3;
    crystals.push({ x: f.c[0] + ex[0] * a + ez[0] * b + ey[0] * h, y: f.c[1] + ex[1] * a + ez[1] * b + ey[1] * h, z: f.c[2] + ex[2] * a + ez[2] * b + ey[2] * h,
      nx: ez[0] * s, nz: ez[2] * s, size: 0.5 + rd() * 0.9, hue: rd() });
  }
  // 6) проверка: где можно стоять, куда можно дойти от входа
  const report = validate();
  function validate() {
    const HEAD = Math.ceil(1.4 * H / V);
    const stand = new Uint8Array(NX * NY * NZ);
    for (let j = 1; j < NY - HEAD; j++) for (let k = 1; k < NZ - 1; k++) for (let i = 1; i < NX - 1; i++) {
      const below = grid[id(i, j - 1, k)]; if (grid[id(i, j, k)] || !below || below === 3) continue;
      let ok = true; for (let h = 1; h < HEAD; h++) if (grid[id(i, j + h, k)]) { ok = false; break; }
      if (ok) stand[id(i, j, k)] = 1;
    }
    const UP = Math.round(MOVE.MANTLE / V), DOWN = Math.round(MOVE.DROP / V), JC = Math.floor(MOVE.GAP / V) + 1;
    const near = (p) => { let best = -1, bd = 1e9; const pj = Math.round(p.y / V);
      for (let j = Math.max(1, pj - 6); j < Math.min(NY, pj + 6); j++) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const c = id(i, j, k); if (!stand[c]) continue;
        const d = Math.hypot(ox + (i + .5) * V - p.x, j * V - p.y, oz + (k + .5) * V - p.z); if (d < bd) { bd = d; best = c; } } return [best, bd]; };
    const [s0] = near(route[0]);
    // поиск пути с ценой: спуск больше 2,5 м и перелезание дороже ходьбы, чтобы бот шёл как игрок, а не прыгал вниз
    const prev = new Int32Array(NX * NY * NZ).fill(-2), cost = new Float32Array(NX * NY * NZ).fill(Infinity);
    const heap = [], push = (c, d) => { heap.push([d, c]); let i = heap.length - 1; while (i > 0) { const pa = (i - 1) >> 1; if (heap[pa][0] <= heap[i][0]) break; [heap[pa], heap[i]] = [heap[i], heap[pa]]; i = pa; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    if (s0 >= 0) {
      prev[s0] = -1; cost[s0] = 0; push(s0, 0);
      while (heap.length) { const [d, c] = pop(); if (d > cost[c]) continue; const i = c % NX, k = Math.floor(c / NX) % NZ, j = Math.floor(c / (NX * NZ));
        for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i2 = i + di, k2 = k + dk;
          for (let dj = -DOWN; dj <= UP; dj++) { const j2 = j + dj; if (j2 < 1 || j2 >= NY) continue; const n = id(i2, j2, k2); if (!stand[n]) continue;
            let ok = true; const top = Math.max(j, j2) + HEAD - 1; for (let jj = j2; jj <= top; jj++) if (grid[id(i2, jj, k2)]) { ok = false; break; } if (!ok) continue;
            const dm = -dj * V, step = dj * V > MOVE.STEP ? 1.5 + dj * V : dm > 2.5 ? 2 + dm * 2 : 1;
            const nd = d + step; if (nd < cost[n]) { cost[n] = nd; prev[n] = c; push(n, nd); } }
          // прыжок через щель (только у варианта с лавой): 2..GAP клеток по прямой, приземление не выше старта + 0,5 м
          if (C.lava) for (let dist = 2; dist <= JC; dist++) { const i3 = i + di * dist, k3 = k + dk * dist; if (i3 < 1 || k3 < 1 || i3 >= NX - 1 || k3 >= NZ - 1) break;
            let blocked = false; for (let jj = j; jj < j + HEAD; jj++) if (grid[id(i3, jj, k3)] === 1 || grid[id(i3, jj, k3)] === 2) { blocked = true; break; } if (blocked && dist > 2) break;
            for (let dj = 1; dj >= -4; dj--) { const j3 = j + dj; if (j3 < 1) continue; const n = id(i3, j3, k3); if (!stand[n]) continue;
              const nd = d + 3 + dist; if (nd < cost[n]) { cost[n] = nd; prev[n] = c; push(n, nd); } break; } } } }
    }
    let total = 0, reach = 0, lowest = 1e9, bottomCell = -1;
    for (let c = 0; c < stand.length; c++) if (stand[c]) { total++; if (prev[c] !== -2) { reach++; const yv = Math.floor(c / (NX * NZ)) * V; if (yv < lowest) { lowest = yv; bottomCell = c; } } }
    const path = [];
    for (let c = bottomCell; c >= 0; c = prev[c]) path.push([ox + (c % NX + .5) * V, Math.floor(c / (NX * NZ)) * V, oz + (Math.floor(c / NX) % NZ + .5) * V]);
    path.reverse();
    let maxDrop = 0; for (let n = 1; n < path.length; n++) maxDrop = Math.max(maxDrop, path[n - 1][1] - path[n][1]);
    let nodesReached = 0; for (const p of route) { const [c, d] = near(p); if (c >= 0 && d < 2.5 && prev[c] !== -2) nodesReached++; }
    // у Кальдеры цель — острова: дойти до них и обойти большую часть мостовой прыжками
    let islandTops = 0, islandReach = 0;
    if (C.lava) for (let c = 0; c < stand.length; c++) if (stand[c]) { const yv = Math.floor(c / (NX * NZ)) * V; if (yv > LAVA && yv < LAVA + 2.2 * H) { islandTops++; if (prev[c] !== -2) islandReach++; } }
    const islandShare = islandTops ? islandReach / islandTops : 0;
    return { ok: C.lava ? lowest < LAVA + 2.2 * H && islandShare > 0.5 : lowest < 3, islandShare: +islandShare.toFixed(2), standCells: total, reachable: reach, reachRatio: +(reach / Math.max(1, total)).toFixed(2), lowest: +lowest.toFixed(1),
      nodes: route.length, nodesReached, maxDrop: +maxDrop.toFixed(1), path };
  }


  // проверки законов кодекса по готовой камере
  const Ls = masses.map((m) => m.L).sort((p, q) => p - q), free = masses.filter((m) => m.stage !== 'landing');
  const pc = (q) => Ls[Math.min(Ls.length - 1, Math.floor(q * Ls.length))];
  const laws = {
    embeddedShare: +(masses.filter((m) => m.embedded > 0.15).length / Math.max(1, masses.length)).toFixed(2),
    sizeSpread: +(pc(0.9) / Math.max(0.01, pc(0.1))).toFixed(1),
    orientationMix: (() => { let fl = 0, ed = 0, sp = 0; for (const m of free) { const ey = m.f.axes[1][1]; if (Math.abs(ey) > 0.96) fl++; else if (Math.abs(ey) < 0.35) ed++; else sp++; } const n = Math.max(1, free.length); return { flat: +(fl / n).toFixed(2), edge: +(ed / n).toFixed(2), tilted: +(sp / n).toFixed(2) }; })(),
  };

  return {
    params: { R0, HT, V, ph, tilt, palette: C.palette, variant: C.variant, lava: C.lava ? LAVA : null }, axis, wallR, route, masses, crystals, report: { ...report, laws },
    stats: { masses: masses.length, ...stats },
    grid: { data: grid, NX, NY, NZ, ox, oz, V },
  };
}
