import * as THREE from '../../vendor/three.min.js';
import { mulberry32 } from '../noise.js';
// Рисованные текстуры станции: каждая — слой одного массива, все бесшовные.
export const L = { concrete: 0, tile: 1, brick: 2, plate: 3, rust: 4, wood: 5, hazard: 6, gravel: 7, smooth: 8, cloth: 9, mesh: 10, rock: 11 };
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
  // камень-бетон: тёплый серый, пятна, сколы, трещины
  fill(hsl(38, 9, 66)); blot(60, 40, 150, (i) => (i % 2 ? hsl(200, 14, 52, 0.3) : hsl(36, 24, 78, 0.34)));
  dabs(420, 58, 15, (i) => [hsl(36, 14, 76, 0.18), hsl(210, 12, 48, 0.14), hsl(32, 20, 58, 0.15)][i % 3]);
  for (let i = 0; i < 15; i++) { const x = rnd(0, S), y = rnd(0, S), n = 7, q = Array.from({ length: n }, (_, k) => [Math.cos(k / n * 6.28) * rnd(9, 30), Math.sin(k / n * 6.28) * rnd(6, 19)]); wrap(x, y, 40, () => { const sh = (d, k) => { g.fillStyle = k; g.beginPath(); q.forEach(([u, v], j) => (j ? g.lineTo(u, v + d) : g.moveTo(u, v + d))); g.closePath(); g.fill(); }; sh(2.5, hsl(40, 34, 86, 0.75)); sh(-1.5, hsl(220, 14, 36, 0.55)); sh(0, hsl(30, 13, 54)); }); }
  cracks(8, 13, hsl(230, 14, 30, 0.75), hsl(40, 34, 88, 0.5)); put(0);
  // плитка пола 4×4, углы сколоты
  fill(hsl(215, 14, 32));
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const q = S / 4, x = i * q + 4, y = j * q + 4, w = q - 8, l = rnd(57, 69), h = rnd(30, 48), r = 9;
    g.fillStyle = hsl(h, 13, l + 13); g.beginPath(); g.roundRect(x, y, w, w, r); g.fill();
    g.fillStyle = hsl(h + 170, 12, l - 20); g.beginPath(); g.roundRect(x + 3, y + 5, w - 3, w - 5, r); g.fill();
    g.fillStyle = hsl(h, 13, l); g.beginPath(); g.roundRect(x + 3, y + 3, w - 7, w - 8, r - 2); g.fill();
    if (R() < 0.45) { g.fillStyle = hsl(215, 14, 32); g.beginPath(); const s = rnd(14, 34), cx = R() < 0.5 ? x : x + w, sg = cx === x ? 1 : -1; g.moveTo(cx, y - 2); g.lineTo(cx + sg * s, y - 2); g.lineTo(cx + sg * s * 0.45, y + s * 0.5); g.lineTo(cx, y + s); g.fill(); }
  }
  blot(34, 26, 95, (i) => (i % 2 ? hsl(205, 22, 34, 0.24) : hsl(42, 32, 80, 0.2))); dabs(150, 52, 9, (i) => (i % 2 ? hsl(40, 24, 82, 0.15) : hsl(210, 18, 36, 0.15))); cracks(5, 9, hsl(225, 18, 28, 0.8), hsl(40, 34, 86, 0.4)); put(1);
  // кирпич
  fill(hsl(22, 17, 36));
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    const w = S / 4, h = S / 8, x = i * w + (j % 2 ? w / 2 : 0), y = j * h, hu = rnd(8, 24), l = rnd(43, 57), s = rnd(32, 46);
    wrap(x + w / 2, y + h / 2, w, () => { g.translate(-w / 2, -h / 2); g.fillStyle = hsl(hu, s - 10, l - 19); g.beginPath(); g.roundRect(4, 4, w - 7, h - 7, 6); g.fill(); g.fillStyle = hsl(hu + 6, s, l + 12); g.beginPath(); g.roundRect(4, 4, w - 9, h - 12, 6); g.fill(); g.fillStyle = hsl(hu, s, l); g.beginPath(); g.roundRect(6, 8, w - 12, h - 17, 5); g.fill(); });
  }
  blot(40, 22, 80, (i) => (i % 2 ? hsl(260, 16, 25, 0.24) : hsl(32, 48, 68, 0.2))); dabs(240, 36, 8, (i) => (i % 2 ? hsl(28, 40, 72, 0.15) : hsl(350, 24, 26, 0.17))); put(2);
  // крашеные листы на заклёпках 2×2
  fill(hsl(200, 8, 33));
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const q = S / 2, x = i * q, y = j * q, l = rnd(66, 73);
    g.fillStyle = hsl(40, 9, l + 14); g.fillRect(x + 4, y + 4, q - 8, q - 8); g.fillStyle = hsl(215, 9, l - 21); g.fillRect(x + 8, y + 10, q - 12, q - 14); g.fillStyle = hsl(40, 6, l); g.fillRect(x + 8, y + 9, q - 17, q - 19);
  }
  dabs(170, 100, 10, (i) => (i % 2 ? hsl(40, 24, 88, 0.13) : hsl(215, 20, 42, 0.12)), 0.12);
  for (let i = 0; i < 20; i++) { const x = rnd(0, 2) | 0, y = rnd(0, 2) | 0, u = R() < 0.5 ? x * 256 + 10 : rnd(0, S), v = u === x * 256 + 10 ? rnd(0, S) : y * 256 + 12, r = rnd(12, 40); blotAt(u, v, r); }
  function blotAt(u, v, r) { wrap(u, v, r * 2, () => { for (let k = 0; k < 6; k++) { g.fillStyle = [hsl(18, 52, 32, 0.6), hsl(24, 60, 42, 0.5), hsl(32, 60, 54, 0.35)][k % 3]; g.beginPath(); g.ellipse(rnd(-r, r) * 0.6, rnd(-r, r) * 0.5, rnd(r * 0.2, r * 0.7), rnd(r * 0.15, r * 0.4), rnd(0, 3), 0, 7); g.fill(); } }); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) for (let k = 0; k < 6; k++) { const o = 24 + k * 41.6; for (const [u, v] of [[o, 22], [o, 236], [22, o], [236, o]]) bolt(i * 256 + u, j * 256 + v, 5.5, hsl(35, 12, 60)); } put(3);
  // ржавое железо
  fill(hsl(18, 38, 38)); blot(70, 20, 95, (i) => [hsl(28, 56, 50, 0.34), hsl(350, 22, 22, 0.34), hsl(200, 9, 48, 0.24)][i % 3]); dabs(420, 34, 11, (i) => [hsl(26, 56, 54, 0.24), hsl(8, 34, 24, 0.24), hsl(36, 50, 64, 0.15)][i % 3], 3); put(4);
  // доски
  fill(hsl(24, 32, 22));
  for (let j = 0; j < 4; j++) { const h = S / 4, y = j * h, l = rnd(44, 54), hu = rnd(24, 33); g.fillStyle = hsl(hu + 6, 48, l + 15); g.fillRect(0, y + 3, S, h - 7); g.fillStyle = hsl(hu, 42, l); g.fillRect(0, y + 9, S, h - 15);
    for (let i = 0; i < 9; i++) { const v = y + rnd(16, h - 12), am = rnd(1, 5), ph = rnd(0, 6); g.strokeStyle = i % 3 ? hsl(hu - 8, 42, l - 17, 0.5) : hsl(hu + 8, 52, l + 16, 0.45); g.lineWidth = rnd(1.5, 4); g.beginPath(); for (let x = 0; x <= S; x += 16) g.lineTo(x, v + Math.sin(x / S * 6.283 + ph) * am); g.stroke(); }
    const x = rnd(60, S - 60); g.fillStyle = hsl(hu - 10, 44, l - 22); g.beginPath(); g.ellipse(x, y + h / 2, 13, 8, 0, 0, 7); g.fill(); } put(5);
  // жёлто-чёрная кромка
  fill(hsl(42, 82, 56)); g.fillStyle = hsl(225, 18, 21); for (let i = -4; i < 6; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128 + 64, 0); g.lineTo(i * 128 + 64 - 512 + 512, S); g.lineTo(i * 128, S); g.fill(); }
  { const d = g.getImageData(0, 0, S, S), o = new Uint8ClampedArray(d.data); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = (y * S + x) * 4, k2 = (y * S + ((x + y) % S)) * 4; for (let q = 0; q < 3; q++) d.data[k + q] = o[k2 + q]; } g.putImageData(d, 0, 0); }
  dabs(170, 44, 12, (i) => (i % 2 ? hsl(30, 20, 44, 0.5) : hsl(44, 44, 72, 0.16)), 3); put(6);
  // щебень
  fill(hsl(225, 12, 20)); for (let i = 0; i < 620; i++) { const x = rnd(0, S), y = rnd(0, S), r = rnd(8, 19), l = rnd(34, 60), h = R() < 0.3 ? 26 : 212, n = 6, q = Array.from({ length: n }, (_, k) => { const rr = r * rnd(0.72, 1); return [Math.cos(k / n * 6.28) * rr, Math.sin(k / n * 6.28) * rr]; }); wrap(x, y, 24, () => { const sh = (dx, dy, s, k) => { g.fillStyle = k; g.beginPath(); q.forEach(([u, v], j) => (j ? g.lineTo(u * s + dx, v * s + dy) : g.moveTo(u * s + dx, v * s + dy))); g.fill(); }; sh(2, 3, 1.08, hsl(230, 16, 13, 0.75)); sh(0, 0, 1, hsl(h, 9, l)); sh(-r * 0.12, -r * 0.18, 0.62, hsl(h, 10, l + 11)); }); } put(7);
  // гладкая краска
  fill(hsl(40, 5, 80)); blot(26, 40, 130, (i) => (i % 2 ? hsl(215, 14, 60, 0.22) : hsl(42, 32, 92, 0.24))); dabs(120, 90, 8, (i) => (i % 2 ? hsl(40, 24, 96, 0.17) : hsl(220, 14, 52, 0.13)), 0.15); for (let i = 0; i < 9; i++) blotAt(rnd(0, S), rnd(0, S), rnd(6, 17)); put(8);
  // ткань
  fill(hsl(30, 6, 72)); for (let i = 0; i < S; i += 8) { g.fillStyle = hsl(220, 14, 46, 0.16); g.fillRect(i, 0, 3, S); g.fillStyle = hsl(40, 24, 90, 0.16); g.fillRect(0, i, S, 3); } blot(26, 40, 110, (i) => (i % 2 ? hsl(230, 14, 40, 0.24) : hsl(42, 32, 88, 0.24))); put(9);
  // рифлёный настил
  fill(hsl(205, 8, 48)); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = i * 64 + 32, y = j * 64 + 32; g.save(); g.translate(x, y); g.rotate((i + j) % 2 ? 0.785 : -0.785); g.fillStyle = hsl(220, 14, 25); g.beginPath(); g.roundRect(-23, -5, 48, 15, 7); g.fill(); g.fillStyle = hsl(38, 14, 68); g.beginPath(); g.roundRect(-24, -8, 48, 13, 6); g.fill(); g.restore(); } blot(28, 30, 90, (i) => (i % 2 ? hsl(20, 46, 32, 0.32) : hsl(215, 14, 30, 0.24))); put(10);
  // скала из игры
  const im = new Image(); im.src = new URL('../../assets/minegen/rock-wall.jpg', import.meta.url).href; await im.decode(); g.drawImage(im, 0, 0, S, S); put(11);
  const t = new THREE.DataArrayTexture(out, S, S, 12); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
