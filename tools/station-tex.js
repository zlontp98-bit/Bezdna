// Художник текстур станции: рисует 12 бесшовных картинок 512 × 512 на холсте браузера.
// В игру не входит: готовый лист лежит в game/assets/station.webp (3 колонки × 4 ряда, порядок — L).
// Чтобы перерисовать: открыть в браузере страницу с этим модулем, вызвать textures(), разложить слои на холст 1536 × 2048 и сохранить в webp.
import * as THREE from '../game/vendor/three.min.js';
import { mulberry32 } from '../game/src/noise.js';
export const L = { rock: 0, flag: 1, bark: 2, wood: 3, bone: 4, gold: 5, scale: 6, moss: 7, cloth: 8, clay: 9, rug: 10, iron: 11 };
const S = 512;
export async function textures() {
  const R = mulberry32(77), rnd = (a, b) => a + R() * (b - a), hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
  const out = new Uint8Array(S * S * 4 * 12);
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  const wrap = (x, y, r, fn) => { for (const a of [-S, 0, S]) for (const b of [-S, 0, S]) if (x + a > -r && x + a < S + r && y + b > -r && y + b < S + r) { g.save(); g.translate(x + a, y + b); fn(); g.restore(); } };
  const blot = (n, r0, r1, col) => { for (let i = 0; i < n; i++) { const x = rnd(0, S), y = rnd(0, S), r = rnd(r0, r1), k = col(i), sx = rnd(0.6, 1.5), a = rnd(0, 3); wrap(x, y, r * 1.6, () => { g.rotate(a); g.scale(sx, 1); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, k); q.addColorStop(1, k.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }); } };
  // мазки кистью
  const dabs = (n, w, h, col, tilt = 0.4) => { for (let i = 0; i < n; i++) { const x = rnd(0, S), y = rnd(0, S), a = rnd(-tilt, tilt), ww = rnd(w * 0.4, w), hh = rnd(h * 0.4, h); g.fillStyle = col(i); wrap(x, y, ww, () => { g.rotate(a); g.beginPath(); g.ellipse(0, 0, ww / 2, hh / 2, 0, 0, 7); g.fill(); }); } };
  const cracks = (n, len, col, light) => { for (let i = 0; i < n; i++) { const x = rnd(0, S), y = rnd(0, S), p = [[0, 0]]; let a = rnd(0, 6.3); for (let k = 0; k < len; k++) { a += rnd(-0.75, 0.75); const [u, v] = p.at(-1); p.push([u + Math.cos(a) * 13, v + Math.sin(a) * 13]); }
    wrap(x, y, len * 13, () => { for (const [dy, s, lw] of [[2, light, 2.2], [0, col, 2.4]]) { g.strokeStyle = s; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); p.forEach(([u, v], k) => (k ? g.lineTo(u, v + dy) : g.moveTo(u, v + dy))); g.stroke(); } }); } };
  const bolt = (x, y, r, base) => wrap(x, y, r * 2, () => { g.fillStyle = 'rgba(20,18,24,.55)'; g.beginPath(); g.arc(1.5, 2.5, r * 1.15, 0, 7); g.fill(); g.fillStyle = base; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,205,.6)'; g.beginPath(); g.arc(-r * 0.3, -r * 0.35, r * 0.4, 0, 7); g.fill(); });
  const put = (i) => out.set(g.getImageData(0, 0, S, S).data, i * S * S * 4);
  const fill = (k) => { g.fillStyle = k; g.fillRect(0, 0, S, S); };
  // клетки Вороного, бесшовные: ближайшая и вторая по близости точки
  const cells = (n, jit, fn) => { const P = Array.from({ length: n * n }, (_, i) => [((i % n) + 0.5 + (R() - 0.5) * jit) * S / n, (((i / n) | 0) + 0.5 + (R() - 0.5) * jit) * S / n, R(), R()]), d = g.getImageData(0, 0, S, S), q = S / n;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let a = 1e9, b = 1e9, id = 0, ax = 0, ay = 0; const ci = (x / q) | 0, cj = (y / q) | 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const u = (ci + i + n) % n, v = (cj + j + n) % n, p = P[v * n + u], px = p[0] + (ci + i - u) * q, py = p[1] + (cj + j - v) * q, e = Math.hypot(x - px, y - py); if (e < a) { b = a; a = e; id = v * n + u; ax = (x - px) / q; ay = (y - py) / q; } else if (e < b) b = e; } const c = fn((b - a) / q, P[id][2], P[id][3], ax, ay), k = (y * S + x) * 4; d.data[k] = c[0]; d.data[k + 1] = c[1]; d.data[k + 2] = c[2]; } g.putImageData(d, 0, 0); };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
  // 0 скала: крупные грани кистью, тёплые кромки, холодная тень
  fill('#000'); cells(5, 1, (e, r, q, x, y) => { const l = 122 + 52 * r - 60 * y - 24 * x, b = [l * 1.02, l * 1.0, l * 0.95]; return mix(mix([84, 90, 100], b, e * 5.5), [214, 204, 182], e < 0.2 && e > 0.04 && y < 0.05 ? 0.28 : 0); });
  dabs(620, 80, 16, (i) => [hsl(38, 26, 74, 0.13), hsl(205, 24, 34, 0.13), hsl(30, 18, 56, 0.13)][i % 3], 1.2); blot(40, 30, 110, (i) => (i % 2 ? hsl(196, 34, 34, 0.2) : hsl(40, 40, 76, 0.16))); put(0);
  // 1 неровные плиты с мхом в щелях
  cells(5, 0.8, (e, r, q, x, y) => { const l = 150 + 40 * r, b = [l * 1.03, l * 0.98, l * 0.88]; const w = e < 0.075 ? 0 : 1; return w ? mix(b, [236, 224, 192], e < 0.15 && y < -0.05 ? 0.65 : 0).map((v) => v * (e < 0.13 && y > 0.05 ? 0.72 : 1)) : [70 + 22 * q, 96 + 26 * q, 58]; });
  dabs(260, 50, 10, (i) => (i % 2 ? hsl(42, 34, 86, 0.16) : hsl(205, 22, 40, 0.16)), 1.5); for (let i = 0; i < 70; i++) { const x = rnd(0, S), y = rnd(0, S); for (let k = 0; k < 7; k++) { const u = x + rnd(-26, 26), v = y + rnd(-18, 18), r = rnd(4, 11); g.fillStyle = hsl(rnd(78, 112), 38, rnd(30, 50), 0.6); wrap(u, v, r, () => { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }); } } put(1);
  // 2 кора: длинные перевитые волокна
  fill(hsl(26, 26, 38)); for (let i = 0; i < 120; i++) { const x = rnd(0, S), am = rnd(4, 18), ph = rnd(0, 6), w = rnd(3, 15), k = [hsl(28, 32, 52, 0.75), hsl(18, 28, 22, 0.75), hsl(36, 38, 62, 0.5)][i % 3]; for (const o of [-S, 0, S]) { g.strokeStyle = k; g.lineWidth = w; g.beginPath(); for (let y = 0; y <= S; y += 16) g.lineTo(x + o + Math.sin(y / S * 6.283 + ph) * am, y); g.stroke(); } } blot(30, 20, 70, (i) => (i % 2 ? hsl(92, 34, 36, 0.3) : hsl(260, 16, 20, 0.24))); put(2);
  // 3 доски
  fill(hsl(24, 32, 22));
  for (let j = 0; j < 4; j++) { const h = S / 4, y = j * h, l = rnd(44, 54), hu = rnd(24, 33); g.fillStyle = hsl(hu + 6, 48, l + 15); g.fillRect(0, y + 3, S, h - 7); g.fillStyle = hsl(hu, 42, l); g.fillRect(0, y + 9, S, h - 15);
    for (let i = 0; i < 9; i++) { const v = y + rnd(16, h - 12), am = rnd(1, 5), ph = rnd(0, 6); g.strokeStyle = i % 3 ? hsl(hu - 8, 42, l - 17, 0.5) : hsl(hu + 8, 52, l + 16, 0.45); g.lineWidth = rnd(1.5, 4); g.beginPath(); for (let x = 0; x <= S; x += 16) g.lineTo(x, v + Math.sin(x / S * 6.283 + ph) * am); g.stroke(); }
    const x = rnd(60, S - 60); g.fillStyle = hsl(hu - 10, 44, l - 22); g.beginPath(); g.ellipse(x, y + h / 2, 13, 8, 0, 0, 7); g.fill(); } put(3);
  // 4 кость
  fill(hsl(40, 38, 80)); for (let i = 0; i < 90; i++) { const y = rnd(0, S), am = rnd(2, 7), ph = rnd(0, 6), k = i % 3 ? hsl(28, 32, 56, 0.24) : hsl(46, 60, 93, 0.5); g.strokeStyle = k; g.lineWidth = rnd(2, 9); for (const o of [-S, 0, S]) { g.beginPath(); for (let x = 0; x <= S; x += 16) g.lineTo(x, y + o + Math.sin(x / S * 6.283 + ph) * am); g.stroke(); } } blot(26, 24, 80, (i) => (i % 2 ? hsl(196, 26, 52, 0.2) : hsl(24, 40, 52, 0.17))); cracks(6, 12, hsl(20, 32, 32, 0.6), hsl(46, 60, 94, 0.6)); put(4);
  // 5 старое золото: чеканка
  fill(hsl(40, 52, 66)); blot(46, 24, 90, (i) => [hsl(28, 56, 44, 0.3), hsl(48, 82, 84, 0.34), hsl(172, 34, 46, 0.24)][i % 3]); dabs(420, 24, 8, (i) => (i % 2 ? hsl(50, 82, 88, 0.24) : hsl(24, 46, 34, 0.2)), 3); put(5);
  // 6 панцирь: чешуя внахлёст
  fill(hsl(200, 8, 42)); for (let j = 8; j >= -3; j--) for (let i = -1; i < 5; i++) { const w = S / 4, h = S / 8, x = i * w + (j % 2 ? w / 2 : 0), y = j * h, l = 66 + 9 * Math.sin(((i + 4) & 3) * 2.1 + (j & 7) * 1.7); g.fillStyle = hsl(210, 12, 26); g.beginPath(); g.moveTo(x, y - 8); g.bezierCurveTo(x, y + h * 1.3, x + w * 0.3, y + h * 1.8, x + w / 2, y + h * 1.86); g.bezierCurveTo(x + w * 0.7, y + h * 1.8, x + w, y + h * 1.3, x + w, y - 8); g.fill(); g.fillStyle = hsl(190, 9, l + 16); g.beginPath(); g.moveTo(x + 5, y - 8); g.bezierCurveTo(x + 5, y + h * 1.25, x + w * 0.32, y + h * 1.7, x + w / 2, y + h * 1.76); g.bezierCurveTo(x + w * 0.68, y + h * 1.7, x + w - 5, y + h * 1.25, x + w - 5, y - 8); g.fill(); g.fillStyle = hsl(196, 9, l); g.beginPath(); g.moveTo(x + 11, y - 8); g.bezierCurveTo(x + 11, y + h * 1.12, x + w * 0.34, y + h * 1.52, x + w / 2, y + h * 1.58); g.bezierCurveTo(x + w * 0.66, y + h * 1.52, x + w - 11, y + h * 1.12, x + w - 11, y - 8); g.fill(); } dabs(160, 40, 7, (i) => (i % 2 ? hsl(46, 34, 94, 0.17) : hsl(214, 24, 30, 0.14)), 0.5); put(6);
  // 7 мох
  fill(hsl(98, 34, 28)); for (let i = 0; i < 1500; i++) { const x = rnd(0, S), y = rnd(0, S), r = rnd(5, 14), l = rnd(28, 56) * (0.7 + 0.3 * i / 1500); g.fillStyle = hsl(rnd(74, 122), 42, l, 0.85); wrap(x, y, 16, () => { g.beginPath(); g.ellipse(0, 0, r, r * 0.55, x, 0, 7); g.fill(); }); } put(7);
  // 8 ткань
  fill(hsl(30, 6, 72)); for (let i = 0; i < S; i += 8) { g.fillStyle = hsl(220, 14, 46, 0.16); g.fillRect(i, 0, 3, S); g.fillStyle = hsl(40, 24, 90, 0.16); g.fillRect(0, i, S, 3); } blot(26, 40, 110, (i) => (i % 2 ? hsl(230, 14, 40, 0.24) : hsl(42, 32, 88, 0.24))); put(8);
  // 9 глина: мягкие разводы ладонью
  fill(hsl(30, 40, 66)); dabs(520, 110, 24, (i) => [hsl(36, 54, 80, 0.16), hsl(18, 40, 48, 0.13), hsl(28, 46, 62, 0.16)][i % 3], 0.8); blot(30, 30, 120, (i) => (i % 2 ? hsl(12, 36, 44, 0.18) : hsl(42, 62, 84, 0.2))); cracks(3, 8, hsl(18, 32, 38, 0.45), hsl(42, 60, 88, 0.4)); put(9);
  // 10 узор ковра и знамён
  fill('#a8423c'); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = i * 128 + 64, y = j * 128 + 64, dia = (r, k, o = 0) => { g.fillStyle = k; g.beginPath(); for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4 + o, rr = q % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); }; g.fillStyle = (i + j) % 2 ? '#1f5f69' : '#a8423c'; g.fillRect(x - 64, y - 64, 128, 128); dia(56, '#f0bd62'); dia(40, (i + j) % 2 ? '#a8423c' : '#1f5f69'); dia(18, '#fff0cc'); } g.fillStyle = '#f0bd62'; for (let i = 0; i < 4; i++) { g.fillRect(i * 128 - 3, 0, 6, S); g.fillRect(0, i * 128 - 3, S, 6); } for (let i = 0; i < S; i += 6) { g.fillStyle = 'rgba(30,16,24,.13)'; g.fillRect(i, 0, 2, S); g.fillStyle = 'rgba(255,240,210,.09)'; g.fillRect(0, i, S, 2); } put(10);
  // 11 кованое железо
  fill(hsl(206, 12, 40)); cells(16, 0.9, (e, r, q, x, y) => { const l = 92 + 30 * r - 44 * y - 24 * x + e * 34; return [l * 0.94, l * 1.0, l * 1.06]; }); blot(46, 16, 80, (i) => [hsl(22, 54, 38, 0.3), hsl(172, 32, 50, 0.24), hsl(214, 26, 20, 0.28)][i % 3]); put(11);
  const t = new THREE.DataArrayTexture(out, S, S, 12); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
