import * as THREE from '../../vendor/three.min.js';
// Набор деталей: сетка с текстурой-слоем, цветом и светом, запечённым в вершины.
const V = (a) => new THREE.Vector3(...a), UP = V([0, 1, 0]);
export class Kit {
  constructor(cell = 1.1) { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.fx = []; this.idx = []; this.cell = cell; this.occ = []; this.m = null; this._c = new THREE.Color(); }
  vert(p, n, u, v, layer, glow, spec = 0) {
    const q = V(p), k = V(n); if (this.m) { q.applyMatrix4(this.m); k.transformDirection(this.m); }
    this.pos.push(q.x, q.y, q.z); this.nor.push(k.x, k.y, k.z); this.uv.push(u, v); this.col.push(this._c.r, this._c.g, this._c.b); this.fx.push(layer, glow, spec);
    return this.pos.length / 3 - 1;
  }
  // прямоугольник: угол o, стороны a и b; нормаль a×b; s — метров на повтор
  quad(o, a, b, layer, tint = 0xffffff, { s = 3, glow = 0, spec = 0, cell = this.cell, u0 = 0, v0 = 0, rot = 0 } = {}) {
    const A = V(a), B = V(b), la = A.length(), lb = B.length(), n = A.clone().cross(B).normalize().toArray();
    const na = Math.max(1, Math.min(60, Math.ceil(la / cell))), nb = Math.max(1, Math.min(60, Math.ceil(lb / cell)));
    this._c.set(tint); const base = this.pos.length / 3;
    for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
      const u = (i / na), v = (j / nb), x = (u * la + u0) / s, y = (v * lb + v0) / s;
      this.vert([0, 1, 2].map((k) => o[k] + a[k] * u + b[k] * v), n, rot ? y : x, rot ? x : y, layer, glow, spec);
    }
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const p = base + j * (na + 1) + i; this.idx.push(p, p + 1, p + na + 2, p, p + na + 2, p + na + 1); }
    return this;
  }
  // коробка с центром c; skip — какие грани не нужны (строка из xXyYzZ); occ — отбрасывает тень
  box(c, d, layer, tint, o = {}) {
    const [x, y, z] = c, [w, h, l] = d.map((q) => q / 2), sk = o.skip || '', old = this.m;
    if (o.ry || o.rz || o.rx) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)).setPosition(x, y, z); this.m = old ? old.clone().multiply(m) : m; return this._box(0, 0, 0, w, h, l, layer, tint, o, sk), this.m = old, this; }
    this._box(x, y, z, w, h, l, layer, tint, o, sk);
    if (o.occ && !old) this.occ.push([x - w, y - h, z - l, x + w, y + h, z + l]);
    return this;
  }
  _box(x, y, z, w, h, l, L, t, o, sk) {
    const q = (f, p, a, b) => sk.includes(f) || this.quad(p, a, b, L, t, o);
    q('X', [x + w, y - h, z + l], [0, 0, -2 * l], [0, 2 * h, 0]); q('x', [x - w, y - h, z - l], [0, 0, 2 * l], [0, 2 * h, 0]);
    q('Z', [x - w, y - h, z + l], [2 * w, 0, 0], [0, 2 * h, 0]); q('z', [x + w, y - h, z - l], [-2 * w, 0, 0], [0, 2 * h, 0]);
    q('Y', [x - w, y + h, z + l], [2 * w, 0, 0], [0, 0, -2 * l]); q('y', [x - w, y - h, z - l], [2 * w, 0, 0], [0, 0, 2 * l]);
  }
  // готовая геометрия three.js: uv умножается на su, sv
  geo(g, layer, tint, { m = null, su = 1, sv = 1, glow = 0, spec = 0, flip = false } = {}) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, b = this.pos.length / 3, old = this.m;
    this._c.set(tint); if (m) this.m = old ? old.clone().multiply(m) : m;
    for (let i = 0; i < P.count; i++) { const f = flip ? -1 : 1; this.vert([P.getX(i), P.getY(i), P.getZ(i)], [N.getX(i) * f, N.getY(i) * f, N.getZ(i) * f], (U ? U.getX(i) : 0) * su, (U ? U.getY(i) : 0) * sv, layer, glow, spec); }
    const I = g.index ? g.index.array : Array.from({ length: P.count }, (_, i) => i);
    for (let i = 0; i < I.length; i += 3) this.idx.push(b + I[i], b + I[i + (flip ? 2 : 1)], b + I[i + (flip ? 1 : 2)]);
    this.m = old; return this;
  }
  // гнутая поверхность f(u,v) → точка; нормали по соседям; tint(x,y,z,n) → [r,g,b]
  surf(f, nu, nv, layer, tint, { su = 1, sv = 1, glow = 0, spec = 0, flip = false, holes = [] } = {}) {
    // дыры: овалы в координатах u,v; вершины рядом с краем садятся точно на край
    const W = (u, v) => { for (const h of holes) { const x = (u - h.u) / h.ru, y = (v - h.v) / h.rv, d = Math.hypot(x, y), e = 0.62 * Math.hypot(x / d / nu / h.ru, y / d / nv / h.rv); if (d && Math.abs(d - 1) < e) return [h.u + x / d * h.ru, h.v + y / d * h.rv]; } return [u, v]; };
    const cut = (i, j) => holes.some((h) => Math.hypot(((i + 0.5) / nu - h.u) / h.ru, ((j + 0.5) / nv - h.v) / h.rv) < 1);
    const P = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(...W(i / nu, j / nv)));
    const at = (i, j) => P[Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))], b = this.pos.length / 3, A = new THREE.Vector3(), B = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at(i, j), a = at(i - 1, j), c = at(i + 1, j), d = at(i, j - 1), e = at(i, j + 1);
      A.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); B.set(e[0] - d[0], e[1] - d[1], e[2] - d[2]); const n = A.cross(B).normalize(); if (flip) n.negate(); if (!(n.lengthSq() > 0)) n.set(0, 1, 0);
      if (typeof tint === 'function') this._c.setRGB(...tint(p[0], p[1], p[2], n)); else this._c.set(tint);
      this.vert(p, [n.x, n.y, n.z], (i / nu) * su, (j / nv) * sv, layer, typeof glow === 'function' ? glow(i / nu, j / nv) : glow, spec);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { if (holes.length && cut(i, j)) continue; const q = b + j * (nu + 1) + i, r = q + nu + 1; if (flip) this.idx.push(q, r + 1, q + 1, q, r, r + 1); else this.idx.push(q, q + 1, r + 1, q, r + 1, r); }
    return this;
  }
  // живая ветвь: ось pts, толщина r(u), бугры и мох
  limb(pts, r, layer, tint, { n = 0, rad = 9, bump = 0.12, seed = 1, su = 0, sv = 0, flat = 1, ...o } = {}) {
    const c = new THREE.CatmullRomCurve3(pts.map(V)), len = c.getLength(), N = n || Math.max(4, Math.ceil(len / 0.8)), F = c.computeFrenetFrames(N, false), rr = typeof r === 'function' ? r : (u) => r[0] + (r[1] - r[0]) * u;
    const C = Array.from({ length: N + 1 }, (_, i) => c.getPointAt(i / N));
    return this.surf((u, v) => { const j = Math.round(v * N), a = u * Math.PI * 2, w = rr(v) * (1 + bump * (Math.sin(a * 3 + v * len * 0.7 + seed) * 0.6 + Math.sin(a * 2 - v * len * 1.3 + seed * 3) * 0.6)), q = C[j], x = Math.cos(a) * w * flat, y = Math.sin(a) * w; return [0, 1, 2].map((k) => q.getComponent(k) + F.normals[j].getComponent(k) * x + F.binormals[j].getComponent(k) * y); }, rad, N, layer, tint, { su: su || Math.max(1, Math.round(rr(0.3) * 2.2)), sv: sv || len / 2.6, ...o });
  }
  tube(pts, r, layer, tint, { n = 0, rad = 8, curve = true, ...o } = {}) {
    const c = curve ? new THREE.CatmullRomCurve3(pts.map(V), false, 'catmullrom', 0.35) : new THREE.LineCurve3(V(pts[0]), V(pts.at(-1))), len = c.getLength();
    return this.geo(new THREE.TubeGeometry(c, n || Math.max(1, Math.ceil(len / 1.6)), r, rad), layer, tint, { su: len / 2.4, sv: Math.max(1, Math.round(r * 2.6)), ...o });
  }
  bar(a, b, w, layer, tint, o = {}) {
    const A = V(a), d = V(b).sub(A), l = d.length(), old = this.m;
    const m = new THREE.Matrix4().compose(A.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1));
    this.m = old ? old.clone().multiply(m) : m; this._box(0, 0, 0, w / 2, l / 2, (o.d || w) / 2, layer, tint, o, ''); this.m = old; return this;
  }
  cyl(c, r0, r1, h, layer, tint, { n = 16, open = false, m = null, ...o } = {}) {
    const g = new THREE.CylinderGeometry(r1, r0, h, n, Math.max(1, Math.ceil(h / 1.6)), open);
    const t = new THREE.Matrix4().makeTranslation(...c); if (m) t.multiply(m);
    return this.geo(g, layer, tint, { su: Math.max(1, Math.round(r0 * 2.1)), sv: h / 3, m: t, ...o });
  }
  at(m, fn) { const old = this.m; this.m = old ? old.clone().multiply(m) : m; fn(this); this.m = old; return this; }
  // свет: лампы {p, c, k, r}; тени от occ; затенение у углов считается теми же коробками
  bake(lamps, amb, boxes = this.occ) {
    const n = this.pos.length / 3, L = new Float32Array(n * 3), P = this.pos, N = this.nor;
    const hit = (ox, oy, oz, dx, dy, dz, max) => {
      for (const b of boxes) {
        let t0 = 0.02, t1 = max;
        for (let k = 0; k < 3; k++) { const o = k ? (k > 1 ? oz : oy) : ox, d = k ? (k > 1 ? dz : dy) : dx; if (Math.abs(d) < 1e-6) { if (o < b[k] || o > b[k + 3]) { t0 = 1e9; break; } continue; } let a = (b[k] - o) / d, c = (b[k + 3] - o) / d; if (a > c) [a, c] = [c, a]; if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) break; }
        if (t0 < t1) return true;
      }
      return false;
    };
    for (let i = 0; i < n; i++) {
      const x = P[i * 3] + N[i * 3] * 0.06, y = P[i * 3 + 1] + N[i * 3 + 1] * 0.06, z = P[i * 3 + 2] + N[i * 3 + 2] * 0.06, nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      const a = amb(x, y, z), up = 0.72 + 0.28 * ny; let r = a[0] * up, g = a[1] * up, b = a[2] * up;
      let ao = 0; for (const [u, v] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) { let ax = nx, ay = ny, az = nz; if (Math.abs(ny) > 0.7) { ax += u; az += v; } else { ay += u; ax += nz * v; az -= nx * v; } const l = Math.hypot(ax, ay, az); if (hit(x, y, z, ax / l, ay / l, az / l, 1.3)) ao++; }
      const k0 = 1 - ao * 0.17; r *= k0; g *= k0; b *= k0;
      for (const q of lamps) {
        const dx = q.p[0] - x, dy = q.p[1] - y, dz = q.p[2] - z, d = Math.hypot(dx, dy, dz); if (d > q.r) continue;
        const dot = (dx * nx + dy * ny + dz * nz) / (d || 1), w = Math.max(0, dot * 0.8 + 0.2); if (!w) continue;
        const f = 1 - d / q.r, s = q.k * f * f * w * k0; if (s < 0.012) continue;
        const sh = d > 1 && hit(x, y, z, dx / d, dy / d, dz / d, d - 0.7) ? 0.18 : 1;
        r += q.c[0] * s * sh; g += q.c[1] * s * sh; b += q.c[2] * s * sh;
      }
      L[i * 3] = r; L[i * 3 + 1] = g; L[i * 3 + 2] = b;
    }
    this.light = L; return this;
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('uv', this.uv, 2); f('aCol', this.col, 3); f('aFx', this.fx, 3); f('aLit', this.light || new Float32Array(this.pos.length).fill(1), 3);
    g.setIndex(this.idx); return new THREE.Mesh(g, mat);
  }
}
export function material(tex, { fog = [0.05, 0.07, 0.09], dens = 0.012, y0 = 0, spec = [] } = {}) {
  const u = { uTex: { value: tex }, uFog: { value: new THREE.Vector3(...fog) }, uDens: { value: dens }, uY: { value: y0 }, uSp: { value: Array.from({ length: 10 }, (_, i) => new THREE.Vector4(...(spec[i]?.p || [0, -999, 0]), spec[i]?.s || 0)) }, uSc: { value: Array.from({ length: 10 }, (_, i) => new THREE.Vector3(...(spec[i]?.c || [0, 0, 0]))) } };
  return new THREE.ShaderMaterial({ uniforms: u, vertexShader: `
    attribute vec3 aCol, aFx, aLit; varying vec3 vC, vL, vW, vN; varying vec2 vU; varying vec3 vF;
    void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; vC=aCol; vL=aLit; vU=uv; vF=aFx; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*(viewMatrix*w); }`,
  fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray uTex; uniform vec3 uFog; uniform float uDens, uY; uniform vec4 uSp[10]; uniform vec3 uSc[10];
    varying vec3 vC, vL, vW, vN; varying vec2 vU; varying vec3 vF;
    void main(){ vec3 t = texture(uTex, vec3(vU, floor(vF.x+.5))).rgb; t = pow(t, vec3(1.25))*1.22; vec3 a = t*vC; float lum = dot(t, vec3(.33));
      vec3 v = normalize(cameraPosition-vW), n = normalize(vN); vec3 c = a*vL;
      c += a*vL*pow(1.-max(dot(n,v),0.),3.)*.5;
      if (vF.z > 0.) { vec3 r = reflect(-v, n); for (int i=0;i<10;i++){ vec3 d = uSp[i].xyz-vW; float l=length(d); float s = pow(max(dot(r, d/l),0.), 26.)*exp(-l*.05); c += uSc[i]*s*uSp[i].w*vF.z*smoothstep(.34,.72,lum); } }
      c = mix(c, vC*1.35, vF.y); c = c/(1.+max(max(c.r,c.g),c.b)*.22)*1.08;
      float f = 1.-exp(-distance(cameraPosition,vW)*uDens); c = mix(c, uFog*(1.+.55*smoothstep(-2.,14.,vW.y-uY)), f*(1.-vF.y*.75)); gl_FragColor = vec4(c,1.); }` });
}
// мягкое сияние ламп: плоские пятна лицом к камере
export function halos(list) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => [...q.p, q.s])), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => q.c.map((e) => e * (q.k ?? 1)))), 3)); g.instanceCount = list.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 aP; attribute vec3 aC; varying vec2 vQ; varying vec3 vC; void main(){ vQ=position.xy; vC=aC; vec4 e = viewMatrix*modelMatrix*vec4(aP.xyz,1.); e.xy += position.xy*aP.w; e.z += .35 + aP.w*.2; gl_Position = projectionMatrix*e; }`, fragmentShader: `varying vec2 vQ; varying vec3 vC; void main(){ float d=length(vQ); float a=pow(max(1.-d,0.),2.6)+.35*pow(max(1.-d*2.6,0.),2.); gl_FragColor=vec4(vC*a,1.); }` }));
  m.frustumCulled = false; m.renderOrder = 9; return m;
}
// луч фары или лампы: конус с тающим краем
export function cone(p, d, len, r, col, k = 0.35) {
  const g = new THREE.CylinderGeometry(0.12, r, len, 24, 1, true); g.translate(0, -len / 2, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Vector3(...col).multiplyScalar(k) } }, vertexShader: `varying float vH; varying vec3 vN, vV; void main(){ vH=uv.y; vec4 w=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: `uniform vec3 c; varying float vH; varying vec3 vN, vV; void main(){ gl_FragColor=vec4(c*pow(vH,1.7)*pow(abs(dot(normalize(vN),normalize(vV))),1.6),1.); }` }));
  m.position.set(...p); m.quaternion.setFromUnitVectors(V([0, -1, 0]), V(d).normalize()); m.renderOrder = 8; return m;
}
