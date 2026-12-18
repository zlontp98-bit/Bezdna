import * as T from '../vendor/three.min.js';
import { GRIP_HEIGHT, branchPoint, TRUNK } from './grove.js';
import { LITE, mat } from './shaders.js';
import { VALLEY_LAYER, uwGround } from './underworld.js';
import { mulberry32, lerp, clamp } from './noise.js';

const { sin, cos, PI } = Math,
  TAU = 2 * PI;
const V = T.Vector3,
  rgb = (n) => new T.Color(n);
const at = (p, angle, r, h) => new V(p.x + cos(angle) * r, p.y + h, p.z + sin(angle) * r);
const oak = rgb(0x935335),
  fern = rgb(0x3e954f),
  moss = rgb(0x8abc45),
  mint = rgb(0x53be8c);
const lit = rgb(0xffe399);
const BARK = 1,
  GRASS = 2,
  LEAF = 3,
  LIGHT = 4;

// Мягкие тени и подсветка граней запечены в цвет вершин. Для каждой
// поверхности достаточно одной выборки из уже загруженных текстур игры.
function groveMaterial() {
  return mat({
    side: T.DoubleSide,
    vertexShader: `
      attribute vec4 tint;
      varying vec3 vC;
      varying vec3 vTex;
      void main(){
        vec3 w = (modelMatrix * vec4(position,1.)).xyz;
        float kind = floor(tint.a*255.+.5);
        vTex = vec3(uv,kind);
        if (kind == 2.) vTex.xy = w.xz*.52;
        if (kind == 3.) {
          vTex.xy = (w.xz + vec2(.45,.32)*w.y)*.45;
          w.x += .048 * sin(.83*uTime + .45*w.z + .2*w.y);
        }
        vec3 c = tint.rgb;
        if (kind == 4.) c *= 1.12 + .08*sin(w.z+2.6*uTime);
        vC = applyFog(c,w);
        gl_Position = projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader: `
      uniform sampler2D uGrass;
      varying vec3 vC;
      varying vec3 vTex;
      void main(){
        vec3 c = vC;
        if (vTex.z > .5 && vTex.z < 1.5)
          c *= .48 + 1.31*dot(texture2D(uBark,vTex.xy).rgb,vec3(.30,.59,.11));
        else if(vTex.z > 1.5 && vTex.z < 2.5)
          c *= .62 + .76*texture2D(uGrass,vTex.xy).g;
        else if (vTex.z > 2.5 && vTex.z < 3.5)
          c *= .56 + .87*texture2D(uLeaf,vTex.xy).g;
        gl_FragColor = vec4(c,1.);
      }`,
  });
}

class Batch {
  pos = [];
  uv = [];
  colors = [];
  indices = [];

  vertex(p, color, k = 1, kind = 0, u = 0, v = 0) {
    this.pos.push(p.x, p.y, p.z);
    this.uv.push(u, v);
    const s = k * 255;
    this.colors.push(Math.min(255, s * color.r), Math.min(255, s * color.g), Math.min(255, s * color.b), kind);
    return this.pos.length / 3 - 1;
  }
  // Два соседних сечения, непрерывная развёртка вдоль ствола/ветки.
  strip(prev, row, closed = false) {
    if (!prev) return;
    for (let i = 0; i < row.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % row.length;
      this.indices.push(prev[i], row[i], prev[j], prev[j], row[i], row[j]);
    }
  }
  mesh(material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('tint', new T.Uint8BufferAttribute(this.colors, 4, true));
    g.setIndex(this.indices);
    return new T.Mesh(g, material);
  }
  tube(points, radii, color, n = 5) {
    let prev;
    const axis = new V(),
      side = new V(),
      up = new V();
    for (let i = 0; i < points.length; i++) {
      const row = [];
      axis.subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(0, i - 1)]).normalize();
      if (!i) side.set(Math.abs(axis.x) < 0.75 ? 1 : 0, 0, Math.abs(axis.x) < 0.75 ? 0 : 1);
      up.crossVectors(axis, side).normalize();
      side.crossVectors(up, axis).normalize();
      for (let j = 0; j < n; j++) {
        const a = (TAU * j) / n,
          r = radii[i];
        const p = points[i]
          .clone()
          .addScaledVector(side, r * cos(a))
          .addScaledVector(up, r * sin(a));
        row.push(this.vertex(p, color, 0.86 + (0.24 * (p.y - points[i].y)) / r + 0.12 * cos(a)));
      }
      this.strip(prev, row, true);
      prev = row;
    }
  }
  leaf(p, angle, len, h, color) {
    const mid = at(p, angle, len * 0.49, 0.43 * h + 0.08 * len);
    const a = this.vertex(p, color, 0.74),
      b = this.vertex(at(mid, angle + PI / 2, len * 0.23, 0), color);
    const c = this.vertex(at(p, angle, len, h), color, 1.23),
      d = this.vertex(at(mid, angle - PI / 2, len * 0.23, -0.05), color, 0.78);
    this.indices.push(a, b, c, a, d, c);
  }
  tuft(p, size, angle, color = moss) {
    for (let j = 0; j < 5; j++)
      this.leaf(p, angle + 2.4 * j, size * (0.66 + j * 0.09), size * (0.18 + 0.35 * sin(j)), j % 2 ? fern : color);
  }
  ivy(p, n, angle) {
    for (let i = 0; i < n; i++) {
      const s = 1 - i / n,
        q = at(p, angle, 0.09 * cos(i), -0.31);
      this.tube([p, q], [0.03 * s + 0.008, 0.03 * s + 0.004], fern, 3);
      this.leaf(p, angle + (i % 2 ? 1.3 : -1.3), 0.14 + s * 0.32, -0.3, i % 3 ? fern : moss);
      p = q;
    }
  }
}

// Для всех пучков кроны берём одни и те же 12 вершин вместо 60 у
// неиндексированного многогранника. Индексы тоже помещаются в uint16.
function leafCluster() {
  const shape = new T.IcosahedronGeometry(1, 0);
  const position = shape.attributes.position,
    points = [],
    indices = [];
  for (let i = 0; i < position.count; i++) {
    const p = new V().fromBufferAttribute(position, i);
    let id = points.findIndex((q) => p.equals(q));
    if (id === -1) id = points.push(p) - 1;
    indices.push(id);
  }
  shape.dispose();
  return { points, indices };
}

function cluster(batch, ico, p, w, color) {
  const offset = batch.pos.length / 3;
  const c = cos(p.z),
    s = sin(p.z);
  for (const { x, y, z } of ico.points) {
    const r = w * (1 + 0.13 * sin(x * 12 + p.x) * cos(y * 8 + z * 6));
    batch.vertex(
      new V(p.x + (x * c - z * s) * r, p.y + y * r * 0.76, p.z + (x * s + z * c) * r),
      color,
      0.86 + 0.37 * y + 0.11 * x,
      LEAF
    );
  }
  for (const index of ico.indices) batch.indices.push(offset + index);
}

function crown(batch, base, rand, ico) {
  const cloud = (p, w, color) => cluster(batch, ico, p, w, color);
  function tuft(p, w, color) {
    cloud(p, w, color);
    for (let j = 0; j < 5; j++) {
      const a = j * 2.4 + p.y;
      const q = at(p, a, w * 0.67, w * (rand() - 0.48) * 0.8);
      cloud(q, w * (0.45 + 0.22 * rand()), color.clone().lerp(j % 2 ? fern : moss, 0.31));
      batch.tuft(at(q, a, w * 0.3, -w * 0.22), w * 0.26, a, color);
    }
  }
  const phase = rand() * TAU;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + phase,
      r = 8.6 + rand() * 3,
      start = at(base, 0, 0, 14 + i * 0.7);
    const fork = at(start, a + 0.1, r * 0.52, 2.3),
      tip = at(start, a, r, 4.3);
    const end = at(fork, a - 0.93, 4, 1.9);
    batch.tube(
      [start, at(start, a, 2.7, 0.74), fork, at(start, a + 0.11, r * 0.79, 3.3), tip],
      [1.12, 0.93, 0.73, 0.47, 0.12],
      oak,
      8
    );
    batch.tube([fork, at(fork, a - 0.74, 3, 1), end], [0.61, 0.37, 0.11], oak, 6);
    const color = rgb(0x298954).lerp(moss, 0.07 * i + rand() * 0.32);
    tuft(tip, 2.8 + rand(), color);
    tuft(end, 2.38 + rand() * 0.46, color);
    tuft(at(fork, a, 0, 1.38), 3.24, color.clone().lerp(fern, 0.46));
    batch.ivy(at(start, a + 0.11, r * 0.79, 3.3), 7 + Math.floor(rand() * 10), a);
  }
  tuft(at(base, 0, 0, 24), 5.45, moss);
  tuft(at(base, 1.2, 2, 21), 4.4, fern);
}

function tree(batch, { x, y, z, seed }, ico) {
  const rand = mulberry32(seed),
    phase = rand() * TAU,
    base = new V(x, y, z);
  const flutes = LITE ? 48 : 72;
  let prev;
  // До верхней развилки радиус совпадает с цилиндром лазания, выше крона сужается.
  for (const h of [-18, -5, 0, 2, 5, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 66, 69, 72, 74]) {
    const row = [],
      r = TRUNK - Math.max(0, h - 66) * 1.32;
    for (let i = 0; i <= flutes; i++) {
      const a = (TAU * i) / flutes,
        fold = 0.55 * sin(11 * a + 0.27 * sin(h * 0.72)) + 0.45 * sin(7 * a + phase);
      const angle = a + 0.018 * h + 0.025 * sin(h * 0.57 + a * 5);
      const p = at(base, angle, r * (1 + 0.019 * fold), h);
      const k = 0.85 + 0.15 * cos(angle - 1.6) + 0.21 * fold;
      row.push(batch.vertex(p, oak, k, BARK, (i / flutes) * 13, h * 0.169));
    }
    batch.strip(prev, row);
    prev = row;
  }
  for (let i = 0; i < 15; i++) {
    const angle = phase + (i * TAU) / 15,
      reach = 16 + 6 * rand();
    let last;
    for (let j = 0; j <= 6; j++) {
      const t = j / 6,
        a = angle + 0.42 * t * t * sin(i),
        p = at(base, a, lerp(9.9, reach, t), 0);
      p.y = (uwGround(p.x, p.z) ?? y) - 0.07;
      const row = [],
        high = 6.2 * (1 - t) ** 9 + 0.32 * (1 - t);
      for (let k = -3; k <= 3; k++) {
        const f = Math.abs(k / 3);
        const q = at(p, a + PI / 2, (k / 3) * (2.1 - 1.85 * t), high * (1 - f * f) - 0.27 * f);
        row.push(batch.vertex(q, f < 0.4 && j > 1 ? moss : oak, 1.05 - 0.55 * f));
      }
      batch.strip(last, row);
      last = row;
      if (j > 2 && j < 6) batch.tuft(at(p, a, 0, high), 0.29 + rand() * 0.37, a);
    }
    const p = at(base, angle + 0.19, 14 + rand() * 8, 0);
    p.y = uwGround(p.x, p.z) ?? y;
    batch.tuft(p, 0.7 + rand() * 0.34, angle);
  }
  const start = batch.pos.length;
  crown(batch, base, rand, ico);
  for (let k = start; k < batch.pos.length; k += 3) {
    batch.pos[k] = x + (batch.pos[k] - x) * 2.12;
    batch.pos[k + 1] = y + 61 + (batch.pos[k + 1] - y - 14) * 1.39;
    batch.pos[k + 2] = z + (batch.pos[k + 2] - z) * 2.12;
  }
  // Мелкие светящиеся цветы между корнями оставляют подход к стволу открытым.
  for (let i = 0; i < 18; i++) {
    const a = phase + i * 2.4,
      p = at(base, a, 12 + rand() * 8, 0);
    p.y = (uwGround(p.x, p.z) ?? y) - 0.04;
    const h = 0.29 + rand() * 0.41;
    batch.tuft(p, h, a);
    const tip = at(p, a, 0.15, h * 0.72);
    batch.tube([p, tip], [0.023, 0.014], fern, 3);
    const c = i % 3 ? lit : mint;
    const bud = batch.vertex(at(tip, 0, 0, 0.12), c, 1.3, LIGHT);
    const ring = [];
    for (let j = 0; j < 4; j++) ring.push(batch.vertex(at(tip, (j * PI) / 2, 0.095, 0), c, 1.15, LIGHT));
    for (let j = 0; j < 4; j++) batch.indices.push(ring[j], ring[(j + 1) % 4], bud);
  }
}

function branch(batch, arm, rand, ico) {
  const { angle } = arm;
  const pos = (t, s, h) => new V(...branchPoint(arm, t, s, h * (2.7 - t)));
  const section = [
    [-1, 0],
    [-1.02, -0.16],
    [-0.92, -0.27],
    [-0.83, -0.65],
    [-0.45, -1],
    [0, -1.15],
    [0.45, -1],
    [0.84, -0.63],
    [0.92, -0.27],
    [1.02, -0.16],
    [1, 0],
  ];
  let top, side;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    // Начало ветки скрыто внутри ствола/площадки.
    const inset = 0.004;
    const row = section.map(([s, h], j) => {
      const c = h > -0.2 ? moss : oak;
      return batch.vertex(
        pos(t, s * (1 + 0.004 * sin(t * 9)), h - inset),
        c,
        0.87 + 0.32 * h + 0.08 * cos(j * 4),
        BARK,
        j * 0.12,
        t * 4.2
      );
    });
    batch.strip(side, row);
    side = row;
    const cap = [-1, 0, 1].map((s) =>
      batch.vertex(
        pos(t, s * (1 + 0.004 * sin(t * 9)), -inset),
        moss,
        1.08 - 0.11 * Math.abs(s) + 0.05 * sin(t * 7),
        GRASS
      )
    );
    batch.strip(top, cap);
    top = cap;
  }
  // Наросты и прожилки от основания обхватывают ветвь снизу.
  for (const sign of [-1, 1]) {
    const line = Array.from({ length: 8 }, (_, j) =>
      pos(0.25 + j * 0.105, sign * (0.57 + j * 0.053), -1.08 + (0.68 * j) / 7)
    );
    batch.tube(line, [0.39, 0.34, 0.3, 0.28, 0.24, 0.18, 0.11, 0.015], oak, 6);
    batch.ivy(pos(0.95, 0.94 * sign, -0.13), 7, angle + 0.3 * sign);
    batch.tuft(pos(0.975, 0.85 * sign, -0.03), 0.65, angle);
  }
  if (!arm.vine) {
    const u = pos(1.14, 0.28, 1.9);
    batch.tube([pos(0.82, 0, -0.7), pos(1, 0, -0.4), pos(1.09, 0.12, 0.36), u], [1.65, 1.3, 0.79, 0.19], oak, 8);
    for (let i = 0; i < 7; i++)
      cluster(batch, ico, at(u, i * 2.39, rand() * 3.5, 2 + rand() * 2), 3.7 + rand(), i % 2 ? fern : moss);
  }
  const tip = batch.vertex(pos(1.035, 0, -0.52), oak);
  for (let j = 0; j < side.length; j++) batch.indices.push(side[j], side[(j + 1) % side.length], tip);
  for (let i = 0; i < 10; i++) {
    const plant = pos(0.38 + rand() * 0.6, i % 2 ? 0.98 : -0.98, -0.085);
    batch.tuft(plant, 0.23 + rand() * 0.25, angle);
    if (i % 3 === 0) batch.ivy(plant, 3 + Math.floor(rand() * 5), angle);
  }
}

function vine(batch, { a, b, sag }, rand) {
  const start = new V(...a),
    end = new V(...b),
    angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
  const path = (t) => at(start.clone().lerp(end, t), 0, 0, -4 * sag * t * (1 - t));
  const line = Array.from({ length: 25 }, (_, i) => path(i / 24));
  batch.tube(
    line,
    line.map((p, i) => 0.126 + 0.019 * cos(i * 0.52)),
    rgb(0x77962f),
    7
  );
  const strand = Array.from({ length: 57 }, (_, i) =>
    at(path(i / 56), angle + PI / 2, 0.116 * cos(0.93 * i), 0.116 * sin(0.93 * i))
  );
  batch.tube(
    strand,
    strand.map(() => 0.041),
    fern,
    4
  );
  for (let j = 0; j <= 20; j++) {
    const p = path(j / 20);
    if (j < 4 || j > 16) batch.tuft(p, 0.32 + rand() * 0.23, angle + 0.8);
    else batch.leaf(p, angle + (j % 2 ? 1.57 : -1.57), 0.22, 0.19, j % 2 ? fern : moss);
  }
  for (const [p, s] of [
    [start, 1],
    [end, -1],
  ]) {
    const base = at(at(p, angle, -0.48 * s, 0), angle + PI / 2, 1.24 * s, -2.98);
    const fork = at(p, angle + PI / 2, 1.29 * s, -0.65);
    const knee = at(p, angle + PI / 2, 1.46 * s, -1.7);
    batch.tube(
      [base, knee, fork, at(p, angle + PI / 2, 0.58 * s, -0.08), p],
      [0.29, 0.21, 0.17, 0.14, 0.09],
      oak,
      7
    );
    const bud = at(fork, angle + PI / 2, 0.32 * s, 0.89);
    batch.tube([knee, fork, bud], [0.13, 0.09, 0.028], fern);
    batch.tuft(fork, 0.56, angle);
    batch.tuft(bud, 0.74, angle, mint);
    batch.ivy(at(knee, angle + PI / 2, 0.08 * s, 0), 7, angle);
  }
}

function twig(batch, p) {
  const v = (x, y, z) => new V(p.x + x, p.y + y, p.z + z);
  const tips = [v(0.22, 1.25, 0), v(-0.35, 1.04, 0.07), v(0.56, 0.76, 0.14)];
  batch.tube([v(0, -0.35, 0), v(0.03, 0.32, 0), v(0.2, 0.62, 0), tips[0]], [0.16, 0.11, 0.08, 0.026], oak);
  batch.tube([v(0.2, 0.62, 0), v(-0.21, 0.84, 0.09), tips[1]], [0.072, 0.043, 0.025], oak);
  batch.tube([v(0.03, 0.32, 0), v(0.47, 0.52, 0.06), tips[2]], [0.09, 0.043, 0.025], oak);
  tips.forEach((tip, i) => batch.tuft(tip, 0.42, i, lit));
}

function fruit(batch, p, trees) {
  const nearest = trees.reduce((a, b) =>
    Math.hypot(p.x - a.x, p.z - a.z) < Math.hypot(p.x - b.x, p.z - b.z) ? a : b
  );
  const a = Math.atan2(nearest.z - p.z, nearest.x - p.x);
  const v = (x, y, z) => at(at(p, a, x, y), a + PI / 2, z, 0);
  const stalk = v(0.08, 1.55, 0);
  batch.tube(
    [v(0.56, -0.39, 0), v(0.71, 1, 0.04), v(0.59, 1.54, 0.08), v(0.33, 1.68, 0), stalk, v(0, 1.29, 0)],
    [0.105, 0.077, 0.064, 0.052, 0.04, 0.031],
    fern
  );
  batch.tuft(stalk, 0.48, 1.38, mint);
  const center = v(0, 1, 0);
  // Резной край колокольчика, золотистая кожура и бирюзовый язычок.
  const rings = [
    [0.01, 0.36, 0xfffdac],
    [0.17, 0.33, 0xffdc57],
    [0.28, 0.12, 0xff9c24],
    [0.43, -0.17, 0xf54552],
    [0.34, -0.16, 0xff9673],
    [0.09, -0.12, 0xffce65],
    [0.087, -0.18, 0xedfffa],
    [0.128, -0.31, 0x71fff8],
    [0.01, -0.46, 0x3cddd7],
  ];
  let prev;
  for (const [r, y, c] of rings) {
    const row = [],
      color = rgb(c);
    for (let i = 0; i < 18; i++) {
      const a = (i * TAU) / 18;
      row.push(
        batch.vertex(
          at(center, a, r, y + (r > 0.32 ? 0.042 * sin(6 * a) : 0)),
          color,
          0.96 + 0.086 * cos(6 * a),
          LIGHT
        )
      );
    }
    batch.strip(prev, row, true);
    prev = row;
  }
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6;
    const top = batch.vertex(at(center, a, 0.33, 0.06), lit, 1, LIGHT);
    const left = batch.vertex(at(center, a - 0.096, 0.363, 0), lit, 1, LIGHT);
    const right = batch.vertex(at(center, a + 0.096, 0.363, 0), lit, 1, LIGHT);
    const bottom = batch.vertex(at(center, a, 0.39, -0.06), lit, 1, LIGHT);
    batch.indices.push(top, left, right, left, right, bottom);
  }
}

function shoot(batch, n, ico) {
  const base = new V(...n.pos),
    a = n.angle + (PI / 2) * n.sign;
  const rand = mulberry32(781 + n.serial),
    h = n.size;
  const top = n.kind === 'top',
    down = n.kind === 'down';
  const point = (t, off = 0, rise = 0) => {
    const y = top ? t : down ? -t : 0.06 * t + 0.24 * t * t;
    const spread = top ? 0.075 * t : down ? 0.12 * t + 0.23 * sin(t * PI) : t;
    return at(at(base, a, h * spread, rise + h * y), n.angle, off + h * 0.22 * t * t, 0);
  };
  // Шейка у кромки остаётся доступной топору даже у нижнего побега.
  const path = down
    ? [point(0, -0.2, -0.68), point(0.03, 0, 0.26), point(0.23), point(0.52), point(0.9)]
    : [point(-0.12), point(0.07), point(0.28), point(0.58), point(0.9)];
  batch.tube(path, [0.53, 0.39, 0.28, 0.19, 0.076], oak, 7);
  const c = rgb([0xd7a137, 0x88af36, 0xd78d2b, 0x61aa58][n.serial % 4]);
  for (let i = 0; i < 3; i++) {
    const t = 0.52 + i * 0.18,
      w = (i === 2 ? 0 : i === 0 ? -1 : 1) * 1.41;
    const end = point(t, w, i === 2 ? 0 : rand() * 0.65);
    batch.tube([point(t - 0.27), point(t - 0.12, w * 0.42), end], [0.19, 0.13, 0.048], oak, 5);
    cluster(batch, ico, end, 1.64, c);
    cluster(batch, ico, at(end, a + 0.3, 1, 0.4), 1.25, c.clone().lerp(moss, 0.3));
  }
  batch.tuft(path[1], 0.58, a);
  return top ? at(base, a, 0.31, 1.33) : at(base, a, 0.33, 0.32);
}

function showRange(range, show) {
  if (!range || range.visible === show) return;
  range.visible = show;
  const { start, end, indices, original } = range;
  if (show) indices.array.set(original.subarray(start, end), start);
  else indices.array.fill(0, start, end);
  indices.addUpdateRange(start, end - start);
  indices.needsUpdate = true;
}

export function buildGroveView(scene, layout) {
  const root = new T.Group(),
    material = groveMaterial(),
    ico = leafCluster();
  const ranges = [],
    resin = [],
    groups = [];
  // Геометрию каждой кроны и все её ресурсы отсекаем целиком по расстоянию.
  for (const [id, t] of layout.trees.entries()) {
    const geometry = new Batch(),
      nodes = new Batch(),
      rand = mulberry32(t.seed);
    tree(geometry, t, ico);
    for (const arm of t.arms) branch(geometry, arm, rand, ico);
    const group = new T.Group();
    group.add(geometry.mesh(material));
    const spans = [];
    function record(list, i, start) {
      list[i] = { start, end: nodes.indices.length, visible: true };
      spans.push(list[i]);
    }
    layout.nodes.forEach((n, i) => {
      if (n.tree !== id) return;
      const start = nodes.indices.length;
      let drip;
      if (n.kind) drip = shoot(nodes, n, ico);
      else (n.id === 'twig' ? twig : fruit)(nodes, new V(...n.pos), layout.trees);
      record(ranges, i, start);
      if (drip) {
        const k = nodes.indices.length;
        const c = rgb(0xffad25);
        cluster(nodes, ico, drip, 0.28, c);
        cluster(nodes, ico, at(drip, 0, 0.015, -0.19), 0.17, lit);
        record(resin, i, k);
      }
    });
    const pickups = nodes.mesh(material),
      indices = pickups.geometry.index,
      original = indices.array.slice();
    for (const span of spans) Object.assign(span, { indices, original });
    group.add(pickups);
    root.add(group);
    groups.push(group);
  }
  const rand = mulberry32(2813);
  const links = layout.vines.map((v) => {
    const lines = new Batch();
    vine(lines, v, rand);
    const mesh = lines.mesh(material);
    root.add(mesh);
    return mesh;
  });

  const handle = new Batch(),
    points = [
      [-0.02, 2.1],
      [-0.35, 1.94],
      [-0.47, 1.79],
      [-0.42, 1.2],
      [-0.22, 1.06],
      [0, 1],
      [0.22, 1.06],
      [0.42, 1.2],
      [0.47, 1.79],
      [0.35, 1.94],
      [0.02, GRIP_HEIGHT],
    ];
  handle.tube(
    points.map(([x, y]) => new V(x, y, y > 2 ? 0 : 0.24)),
    points.map(() => 0.061),
    moss,
    7
  );
  const loop = handle.mesh(material);
  const grip = loop.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
  const rest = grip.array.slice();
  loop.visible = false;
  root.add(loop);
  root.name = 'Роща у луча';
  root.traverse((o) => o.layers.set(VALLEY_LAYER));
  scene.add(root);
  return {
    root,
    updateRange(p) {
      const limit = LITE ? 148 : 215;
      layout.trees.forEach((t, i) => {
        groups[i].visible = (p.x - t.x) ** 2 + (p.z - t.z) ** 2 < limit * limit;
      });
      layout.vines.forEach((v, i) => {
        links[i].visible = groups[v.startTree].visible && groups[v.endTree].visible;
      });
    },
    setNode(index, visible, rich = false) {
      showRange(ranges[index], visible);
      showRange(resin[index], visible && rich);
    },
    setRide(x, y, z, yaw, ride) {
      // На старте и при посадке ноги героя плавно сходят с параболы.
      // Деформируем только верхний изгиб, оставляя нижнюю часть в руках.
      if (ride) {
        const { a, b, sag } = ride.vine,
          t = ride.reverse ? 1 - ride.t : ride.t;
        const dx = lerp(a[0], b[0], t) - x,
          dz = lerp(a[2], b[2], t) - z;
        const dy = lerp(a[1], b[1], t) - 4 * sag * t * (1 - t) - y - GRIP_HEIGHT;
        const u = dx * cos(yaw) - dz * sin(yaw),
          v = dx * sin(yaw) + dz * cos(yaw);
        for (let i = 0; i < grip.count; i++) {
          const k = 3 * i,
            blend = clamp((rest[k + 1] - 1.32) / 0.7, 0, 1);
          grip.setXYZ(i, rest[k] + blend * u, rest[k + 1] + blend * dy, rest[k + 2] + blend * v);
        }
        grip.needsUpdate = true;
      } else {
        grip.array.set(rest);
        grip.needsUpdate = true;
      }
      loop.position.set(x, y, z);
      loop.rotation.y = yaw;
      loop.visible = true;
    },
    hideRide() {
      loop.visible = false;
    },
  };
}
