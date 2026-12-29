// ЗЕЛЕНЬ И ПЫЛЬ последнего хода (minegen/finale.js). Из долины внутрь тянется жизнь: у арки папоротники и плети
// с потолка, вглубь их всё меньше. В зале в свете ворот висит пыль, над разломом поднимаются бирюзовые искры.
// Только для вида: ничего не добыть, ни за что не зацепиться. Две сетки на всё — два вызова отрисовки.
import * as THREE from '../vendor/three.min.js';
import { mulberry32 } from './noise.js';
import { mat, LITE } from './shaders.js';

const TAU = Math.PI * 2, clamp = (v) => Math.min(1, Math.max(0, v));

// шагами: целиком это заметный рывок, а пещера достраивается, когда игрок уже в мире
export function* finaleDecor(field, PASS, layer) {
  const rnd = mulberry32(80813), pos = [], col = [], sway = [];
  const tri = (a, b, c, k, s) => { pos.push(...a, ...b, ...c); for (const q of s) sway.push(q); for (let i = 0; i < 3; i++) col.push(...k); };
  const ray = (x, y, z, dy, lim) => { let q = y; for (let i = 0; i < 80 && Math.abs(q - y) < lim; i++) { const d = field(x, q, z); if (d < 0.04) return q; q += dy * Math.max(0.05, d * 0.7); } return null; };
  // лист: изогнутая лента, сужается к кончику
  const blade = (x, y, z, a, L, W, lift, k) => {
    const dx = Math.cos(a), dz = Math.sin(a); let p = null;
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, w = W * Math.sin(Math.PI * Math.min(1, t * 1.12 + 0.06)) * (1 - 0.55 * t), cx = x + dx * L * t, cz = z + dz * L * t, cy = y + L * lift * (t * 0.95 - t * t * 0.9);
      const l = [cx - dz * w, cy, cz + dx * w], r = [cx + dz * w, cy, cz - dx * w], c = k.map((v) => v * (0.55 + 0.6 * t));
      if (p) { const s0 = (t - 0.25) * 0.09, s1 = t * 0.09; tri(p[0], p[1], l, c, [s0, s0, s1]); tri(p[1], r, l, c, [s0, s1, s1]); }
      p = [l, r];
    }
  };
  const green = () => { const v = 0.75 + rnd() * 0.5, h = rnd(); return [(0.13 + 0.1 * h) * v, (0.33 + 0.08 * h) * v, (0.17 - 0.05 * h) * v]; };
  const axis = (x) => { let i = 1; while (i < PASS.length - 1 && x > PASS[i][0]) i++; const a = PASS[i - 1], b = PASS[i], t = clamp((x - a[0]) / (b[0] - a[0])); return a.map((v, n) => v + (b[n] - v) * t); };
  // папоротники: у стен и на глыбах, посередине остаётся тропа
  const N = LITE ? 60 : 130;
  for (let n = 0, t = 0; n < N && t < N * 12; t++) {
    if (t % 8 === 0) yield;
    const x = 9 - Math.pow(rnd(), 1.5) * 62, A = axis(x), u = (rnd() < 0.5 ? -1 : 1) * (0.42 + 0.6 * rnd()) * A[3], z = A[2] + u, y0 = A[1] + 2 + rnd() * 6;
    if (field(x, y0, z) < 0.5) continue;
    const y = ray(x, y0, z, -1, 10); if (y === null || y < A[1] - 1.5) continue;
    if (field(x + 0.5, y + 0.5, z) < 0 || field(x - 0.5, y + 0.5, z) < 0 || field(x, y + 0.5, z + 0.5) < 0 || field(x, y + 0.5, z - 0.5) < 0) continue;
    const s = 0.55 + rnd() * 0.8, m = 6 + Math.floor(rnd() * 4), k = green();
    for (let i = 0; i < m; i++) blade(x, y - 0.06, z, i / m * TAU + rnd() * 0.5, s * (0.75 + rnd() * 0.5), s * 0.12, 0.7 + rnd() * 0.7, k);
    n++;
  }
  // плети с потолка: гуще у выхода, у арки свисают занавесом по краям
  const V = LITE ? 34 : 70;
  for (let n = 0, t = 0; n < V && t < V * 12; t++) {
    if (t % 8 === 0) yield;
    const x = 9 - Math.pow(rnd(), 1.7) * 66, A = axis(x), z = A[2] + (rnd() * 2 - 1) * A[3] * 0.95, y0 = A[1] + 5;
    if (field(x, y0, z) < 0.3) continue;
    const y = ray(x, y0, z, 1, 18); if (y === null) continue;
    const side = Math.abs(z - A[2]) / A[3], L = Math.min(y - A[1] - 3.2, 1.5 + rnd() * (2 + 6 * side)); if (L < 1.2) continue;   // над тропой висят выше головы
    const m = Math.max(3, Math.round(L / 0.55)), a = rnd() * TAU, dx = Math.cos(a) * 0.035, dz = Math.sin(a) * 0.035, k = green(), c = k.map((v) => v * 0.6);
    for (let i = 0; i < m; i++) {
      const p = y + 0.15 - L * i / m, q = y + 0.15 - L * (i + 1) / m, s0 = i / m * 0.22, s1 = (i + 1) / m * 0.22;
      tri([x - dx, p, z - dz], [x + dx, p, z + dz], [x + dx, q, z + dz], c, [s0, s0, s1]); tri([x - dx, p, z - dz], [x + dx, q, z + dz], [x - dx, q, z - dz], c, [s0, s1, s1]);
      for (const e of [0, Math.PI]) { const b = a + e + i * 1.9, w = 0.13 + rnd() * 0.09, bx = Math.cos(b), bz = Math.sin(b); tri([x, q + 0.1, z], [x + bx * w - bz * w * 0.5, q - w * 0.7, z + bz * w + bx * w * 0.5], [x + bx * w + bz * w * 0.5, q - w * 0.7, z + bz * w - bx * w * 0.5], k, [s1, s1, s1]); }
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(sway, 1));
  g.computeBoundingSphere(); g.boundingSphere.radius += 1;
  const green3 = new THREE.Mesh(g, mat({ side: THREE.DoubleSide,
    vertexShader: /* glsl */ `attribute vec3 color; attribute float aS; varying vec3 vC; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); w.xz += vec2(sin(uTime*1.1 + w.x*0.9 + w.z), cos(uTime*0.9 + w.z*0.8)) * aS; vW = w.xyz; vC = color; gl_Position = projectionMatrix * (viewMatrix * w); }`,
    fragmentShader: /* glsl */ `varying vec3 vC; varying vec3 vW;
      void main(){ float g = smoothstep(-60.0, 0.0, vW.x); vec3 c = vC * mix(vec3(0.42,0.50,0.46), uwLight(vec3(0.0,1.0,0.0), vW, 0.75), g); gl_FragColor = vec4(applyFog(c, vW), 1.0); }` }));

  // пыль и искры
  const D = LITE ? 90 : 220, p = new Float32Array(D * 3), a = new Float32Array(D * 4);
  for (let i = 0; i < D; i++) {
    const rift = i % 5 < 2, q = rnd() * TAU, e = Math.sqrt(rnd());
    p.set(rift ? [-196 + rnd() * 70, -366 + rnd() * 30, -205 + (rnd() - 0.5) * 16] : [-150 + Math.cos(q) * 44 * e, -348 + rnd() * 34, -206 + Math.sin(q) * 28 * e], i * 3);
    a.set([rnd() * TAU, 0.5 + rnd(), rift ? 1 : 0, 0.6 + rnd() * 0.7], i * 4);
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('aP', new THREE.BufferAttribute(a, 4));
  pg.computeBoundingSphere(); pg.boundingSphere.radius += 12;
  const dust = new THREE.Points(pg, mat({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 aP; varying vec4 vA;
      void main(){ vec3 q = position + vec3(sin(uTime*0.21*aP.y + aP.x)*1.6, sin(uTime*0.17*aP.y + aP.x*2.0)*0.9, cos(uTime*0.19*aP.y + aP.x)*1.6);
        float life = 1.0; if (aP.z > 0.5) { float f = fract(uTime*0.03*aP.y + aP.x); q.y += f*13.0; life = sin(f*3.1416); }
        vec4 mv = viewMatrix * vec4(q, 1.0); float d = -mv.z;
        vA = vec4(mix(vec3(1.0,0.78,0.48)*0.55, vec3(0.25,0.95,0.95), aP.z), life * (0.6 + 0.4*sin(uTime*1.3*aP.y + aP.x*5.0)) * smoothstep(0.8, 3.0, d) * exp(-d/45.0));
        gl_PointSize = clamp((aP.z > 0.5 ? 70.0 : 46.0) * aP.w / max(d, 0.1), 1.5, 9.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `varying vec4 vA; void main(){ float a = 1.0 - smoothstep(0.05, 0.5, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vA.rgb * a * vA.a, 1.0); }` }));
  dust.renderOrder = 6;
  for (const m of [green3, dust]) { m.matrixAutoUpdate = false; m.layers.set(1); m.visible = false; }
  green3.layers.enable(layer);
  green3.userData.tris = pos.length / 9;
  return { green: green3, dust };
}
