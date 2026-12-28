// ОЗЕРО В ДОЛИНЕ У ЛУЧА: гладкие камни, камыш, кувшинки и вода (27.12, Андрюха: «каких-то не игровых камней, озеро»).
// Камни — украшение: из них ничего не добывают, но на них можно встать. Форма как у речных валунов: обкатанные, с пологим верхом.
import * as THREE from '../vendor/three.min.js';
import { U, mat, LITE } from './shaders.js';
import { LAKE, STONE_GROUPS, lakeD } from './valley-plan.js';
import { rng, n3 } from './minegen/fused.js';

const { sin, cos, min, max, abs, hypot, PI, floor } = Math, TAU = PI * 2;

// Камень размером s: сфера, сплюснутая, помятая крупным шумом и срезанная мягкими гранями.
function stone(R, x, y, z, s) {
  const detail = s > 2.2 ? 6 : s > 1 ? 4 : s > 0.5 ? 2 : 1, g = new THREE.IcosahedronGeometry(1, detail).attributes.position.array;
  const ax = 1 + 0.45 * R(), az = 0.85 + 0.3 * R(), ay = 0.55 + 0.3 * R(), yaw = R() * TAU, tilt = (R() - 0.5) * 0.5, o = R() * 90;
  const cuts = Array.from({ length: 4 }, (_, i) => { const a = R() * TAU, e = i ? (R() - 0.3) * 1.1 : 1.35; return [cos(a) * cos(e), sin(e), sin(a) * cos(e), 0.72 + 0.2 * R()]; });
  const out = new Array(g.length), c = cos(yaw), w = sin(yaw), ct = cos(tilt), st = sin(tilt);
  for (let i = 0; i < g.length; i += 3) {
    const L = hypot(g[i], g[i + 1], g[i + 2]), a = g[i] / L, b = g[i + 1] / L, d = g[i + 2] / L;
    let r = 1 + 0.30 * (n3(a * 1.1 + o, b * 1.1, d * 1.1, 3) - 0.5) + 0.05 * (n3(a * 3.1 + o, b * 3.1, d * 3.1, 9) - 0.5);
    for (const [p, q, t, k] of cuts) { const h = (a * p + b * q + d * t) * r - k; if (h > -0.15) r -= (h > 0.15 ? h : (h + 0.15) ** 2 / 0.6) * 0.8 * max(0.35, a * p + b * q + d * t); }
    const u = a * r * ax * s, v = b * r * ay * s, t = d * r * az * s, u1 = u * ct - v * st, v1 = u * st + v * ct;
    out[i] = x + u1 * c - t * w; out[i + 1] = y + v1; out[i + 2] = z + u1 * w + t * c;
  }
  return out;
}
// Все камни: [треугольники, размер]. ground(x, z) — пол долины. Большие стоят группами: вокруг крупного — помельче и галька.
export function lakeStones(ground) {
  const R = rng(5150), out = [], add = (x, z, s, sink = 0.3) => {   // на склоне сажаем по нижнему краю, чтобы бок не висел
    const q = s * 0.8, y = min(...[[0, 0], [q, 0], [-q, 0], [0, q], [0, -q]].map(([u, v]) => ground(x + u, z + v)));
    out.push([stone(R, x, y + s * (0.55 - sink), z, s), s]);
  };
  const group = (x, z, s, n, clear = () => true) => {
    add(x, z, s);
    for (let i = 0, a = R() * TAU; i < n; i++, a += 0.9 + R() * 1.6) {
      const q = s * (0.16 + 0.42 * R() ** 1.5), d = s * (0.95 + 0.9 * R()) + q * 0.6, u = x + cos(a) * d, v = z + sin(a) * d;
      if (clear(u, v)) add(u, v, q);
    }
  };
  const shore = (a, d) => { let r = LAKE.r; for (let i = 0; i < 12; i++) r -= lakeD(LAKE.x + cos(a) * r, LAKE.z + sin(a) * r) - d; return [LAKE.x + cos(a) * r, LAKE.z + sin(a) * r]; };
  // Берег: группы чередуются с открытыми пляжами, через которые заходят в воду и выходят
  for (const [a, d, s, n] of [[0.35, 0.5, 2.6, 7], [0.75, -2.5, 1.5, 4], [1.75, 0.2, 3.3, 9], [2.1, -3, 1.7, 4], [2.9, 1, 2.1, 6], [3.75, 0, 3, 8], [4.05, -3.5, 1.4, 3], [5.0, 0.8, 1.8, 6], [5.65, -1.5, 2.3, 6]]) group(...shore(a, d), s, n);
  const [ix, iz] = LAKE.isle;
  group(ix - 1, iz + 0.6, 2.7, 6);
  add(ix + 2.6, iz - 1.4, 1.5);
  // Цепочка плоских камней от берега к островку: по ним прыгают
  const [bx, bz] = shore(2.35, -1.5), k = 5;
  for (let i = 0; i < k; i++) { const t = i / k, x = bx + (ix - bx) * t + (R() - 0.5), z = bz + (iz - bz) * t + (R() - 0.5), s = 1.25 + 0.3 * R(); out.push([stone(R, x, LAKE.y + 0.28 - s * 0.55, z, s), s]); }
  // Галька вдоль воды
  for (let i = 0; i < 90; i++) { const [x, z] = shore(R() * TAU, -1.6 + 3.4 * R()); add(x, z, 0.14 + 0.3 * R() ** 2, 0.2); }
  for (const [x, z, s] of STONE_GROUPS) group(x, z, s, 6);
  return out;
}

// Камыш по мелководью, кувшинки и осока: { pos, col } для материала листьев
export function lakePlants(ground) {
  const R = rng(733), pos = [], col = [];
  const tri = (a, b, c, k0, k1 = k0, k2 = k1) => { pos.push(...a, ...b, ...c); col.push(...k0, ...k1, ...k2); };
  const blade = (x, y, z, h, w, a, lean, lo, hi) => {
    const px = -sin(a) * w, pz = cos(a) * w; let p = null;
    for (let j = 0; j <= 3; j++) {
      const t = j / 3, q = (1 - t) ** 0.7, cx = x + cos(a) * lean * t * t, cz = z + sin(a) * lean * t * t, cy = y + h * t * (1 - 0.12 * t * lean);
      const l = [cx + px * q, cy, cz + pz * q], r = [cx - px * q, cy, cz - pz * q], k = lo.map((v, i) => v + (hi[i] - v) * t);
      if (p) { tri(p[0], p[1], l, p[2], p[2], k); if (j < 3) tri(p[1], r, l, p[2], k, k); }
      p = [l, r, k];
    }
  };
  const at = (a, r) => [LAKE.x + cos(a) * r, LAKE.z + sin(a) * r];
  for (const a0 of [0.05, 1.2, 2.55, 3.3, 4.5, 5.35]) for (let i = 0; i < 44; i++) {
    const a = a0 + (R() - 0.5) * 0.55, r0 = 18 + 14 * R(), [x, z] = at(a, r0), d = lakeD(x, z);
    if (d < -3.6 || d > 0.7) continue;
    const y = ground(x, z) - 0.1, h = 1.7 + 1.3 * R();
    for (let k = 0; k < 4; k++) blade(x + (R() - 0.5) * 0.3, y, z + (R() - 0.5) * 0.3, h * (0.7 + 0.4 * R()), 0.06, R() * TAU, 0.3 + 0.7 * R(), [0.07, 0.17, 0.05], [0.24, 0.40, 0.12]);
    if (R() < 0.4) {   // початок
      const t = h * 1.08, s = 0.075, b = [0.15, 0.085, 0.045];
      blade(x, y, z, t + 0.35, 0.02, R() * TAU, 0.02, [0.10, 0.20, 0.06], [0.30, 0.32, 0.14]);
      for (let k = 0; k < 4; k++) { const u = k * PI / 2, v = u + PI / 2, A = (q, h1) => [x + cos(q) * s, y + h1, z + sin(q) * s]; tri(A(u, t - 0.45), A(v, t - 0.45), A(v, t), b); tri(A(u, t - 0.45), A(v, t), A(u, t), b); tri(A(u, t), A(v, t), [x, y + t + 0.09, z], b); }
    }
  }
  // кувшинки
  for (const [a0, r0, n] of [[0.9, 15, 13], [3.1, 16, 12], [5.3, 14, 14]]) for (let i = 0; i < n; i++) {
    const [x, z] = at(a0 + (R() - 0.5) * 0.7, r0 + (R() - 0.5) * 9), s = 0.35 + 0.45 * R(), y = LAKE.y + 0.03 + 0.01 * R(), t0 = R() * TAU, g = 0.85 + 0.3 * R();
    if (lakeD(x, z) > -2 || hypot(x - LAKE.isle[0], z - LAKE.isle[1]) < 6) continue;
    for (let k = 0; k < 9; k++) { const u = t0 + k * 0.65, v = u + 0.65; tri([x, y, z], [x + cos(v) * s, y, z + sin(v) * s], [x + cos(u) * s, y, z + sin(u) * s], [0.10 * g, 0.26 * g, 0.09 * g], [0.17 * g, 0.38 * g, 0.12 * g]); }
    if (R() < 0.4) for (let k = 0; k < 12; k++) {
      const u = k * TAU / 6 + (k > 5 ? 0.5 : 0), e = k > 5 ? 0.13 : 0.24, h = k > 5 ? 0.26 : 0.16, q = 0.09;
      tri([x, y + 0.02, z], [x + cos(u - 0.5) * q, y + 0.09, z + sin(u - 0.5) * q], [x + cos(u) * e, y + h, z + sin(u) * e], [0.9, 0.62, 0.3], [0.92, 0.55, 0.68], [0.98, 0.84, 0.9]);
      tri([x, y + 0.02, z], [x + cos(u) * e, y + h, z + sin(u) * e], [x + cos(u + 0.5) * q, y + 0.09, z + sin(u + 0.5) * q], [0.9, 0.62, 0.3], [0.98, 0.84, 0.9], [0.92, 0.55, 0.68]);
    }
  }
  return { pos, col };
}

// Гладь: у берега видно дно, к середине вода темнее; в ней отражаются дымка долины и золотой свет луча.
export function lakeWater(ground, C) {
  const N = 16, SEG = 72, pos = [], dep = [], idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j < SEG; j++) {
    const a = j / SEG * TAU, r = (LAKE.r + 9) * (i / N) ** 0.8, x = LAKE.x + cos(a) * r, z = LAKE.z + sin(a) * r;
    pos.push(C[0] + x, C[1] + LAKE.y, C[2] + z); dep.push(lakeD(x, z) < 2.2 ? LAKE.y - ground(x, z) : -1);
    if (i < N) { const j1 = (j + 1) % SEG, p = i * SEG + j, q = i * SEG + j1; idx.push(p, q, p + SEG, q, q + SEG, p + SEG); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(dep, 1)); g.setIndex(idx);
  const m = mat({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float aD; varying float vD; varying vec3 vW; void main(){ vD = aD; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * (viewMatrix * w); }',
    fragmentShader: /* glsl */ `
      varying float vD; varying vec3 vW;
      void main(){
        if (vD < -0.25) discard;
        vec2 p = vW.xz; float t = uTime;
        float a = vnoise(p * 0.55 + vec2(t * 0.22, t * 0.13)), b = vnoise(p * 1.35 - vec2(t * 0.31, -t * 0.24));
        ${LITE ? 'float c2 = 0.5;' : 'float c2 = vnoise(p * 3.1 + vec2(-t * 0.4, t * 0.5));'}
        vec3 v = cameraPosition - vW; float dist = length(v); v /= dist;
        float calm = 1.0 / (1.0 + dist * 0.02);
        vec3 n = normalize(vec3((a - 0.5) * 0.30 + (c2 - 0.5) * 0.14, 1.0, (b - 0.5) * 0.30 + (a - c2) * 0.10) * vec3(calm, 1.0, calm));
        float deep = smoothstep(0.0, 2.6, vD), up = abs(v.y);
        vec3 body = mix(vec3(0.24, 0.44, 0.38), vec3(0.035, 0.16, 0.19), deep) * (0.9 + 0.2 * a);
        body *= uwLight(vec3(0.0, 1.0, 0.0), vW, uwShade(p));
        vec3 r = reflect(-v, n);
        vec2 l = normalize(uUW.xy - p);
        float toBeam = max(dot(normalize(r.xz + 1e-4), l), 0.0);
        vec3 sky = mix(vec3(0.36, 0.55, 0.53), vec3(0.62, 0.80, 0.73), smoothstep(0.0, 0.7, abs(r.y))) + vec3(0.55, 0.38, 0.16) * pow(toBeam, 10.0);
        float fr = 0.05 + 0.80 * pow(1.0 - max(dot(v * sign(v.y), n), 0.0), 3.0);
        vec3 c = mix(body, sky, fr);
        c += vec3(1.0, 0.80, 0.46) * pow(toBeam, 260.0) * smoothstep(0.62, 0.05, abs(r.y)) * 0.9;               // дорожка от луча
        c += vec3(1.0, 0.92, 0.72) * pow(max(dot(r, normalize(vec3(0.54, 0.77, -0.34))), 0.0), 220.0) * 0.8;
        float edge = smoothstep(0.24, 0.03, vD + (b - 0.5) * 0.22 + sin(t * 0.9 + a * 5.0) * 0.035);
        c = mix(c, vec3(0.80, 0.88, 0.82), edge * 0.5);
        float al = mix(0.34, 0.95, smoothstep(0.0, 1.7, vD)); al = max(max(al, fr), edge * 0.6) * smoothstep(-0.12, 0.05, vD);
        gl_FragColor = vec4(applyFog(c, vW), al);
      }`,
  });
  const mesh = new THREE.Mesh(g.toNonIndexed(), m); mesh.renderOrder = 2; mesh.name = 'valleyLake';
  return mesh;
}
