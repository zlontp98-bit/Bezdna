// Картинка станции: краска, сияние фонарей и готовые куски из воркера. Что строить — station-build.js.
import * as THREE from '../vendor/three.min.js';
import { build as station } from './station-build.js';
import { build as crypt } from './crypt-build.js';

const V3 = THREE.Vector3;
// общее для всех кусков: луч фонаря поезда (место и сила, направление)
export const BEAM = { uBeam: { value: new THREE.Vector4(0, -999, 0, 0) }, uBeamD: { value: new V3(0, 0, -1) } };
let tex, ready;
const FORMAT = { normal: [4, true], uv: [2, false], position: [3, false], aCol: [4, true], aLit: [4, true], aFx: [4, false] };

// Двенадцать рисованных текстур лежат одной картинкой 3 × 4, в видеокарте это слои одного массива
export function textures() {
  if (ready) return ready;
  tex = new THREE.DataArrayTexture(new Uint8Array(12 * 4).fill(150), 1, 1, 12);
  Object.assign(tex, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return (ready = new Promise((done) => {
    const im = new Image();
    im.onerror = () => { console.warn('Не загрузились текстуры станции'); done(false); };
    im.onload = () => {
      const S = 512, c = document.createElement('canvas'); c.width = S; c.height = S * 12;
      const g = c.getContext('2d', { willReadFrequently: true });
      for (let i = 0; i < 12; i++) g.drawImage(im, (i % 3) * S, Math.floor(i / 3) * S, S, S, 0, i * S, S, S);
      const data = new Uint8Array(g.getImageData(0, 0, S, S * 12).data.buffer);
      tex.dispose(); tex.image = { data, width: S, height: S, depth: 12 }; tex.needsUpdate = true; done(true);
    };
    im.src = new URL('../assets/station.webp', import.meta.url).href;
  }));
}
// Свет запечён в вершины; шейдер добавляет блики на золоте, дымку и луч поезда
export function paint({ fog, dens, y0 = -240, spec = [] }) {
  textures();
  const zero = new THREE.Vector4(0, -999, 0, 0);
  const uniforms = { uTex: { value: tex }, uFog: { value: new V3(...fog) }, uDens: { value: dens }, uY: { value: y0 }, uSp: { value: Array.from({ length: 6 }, (_, i) => (spec[i] ? new THREE.Vector4(...spec[i].p, 0.9) : zero)) }, uSc: { value: Array.from({ length: 6 }, (_, i) => new V3(...(spec[i]?.c || [0, 0, 0]))) }, ...BEAM };
  return new THREE.ShaderMaterial({ uniforms,
    vertexShader: `attribute vec3 aCol, aLit, aFx; varying vec3 vC, vL, vW, vN, vF; varying vec2 vU;
    void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; vC=aCol; vL=aLit*7.99988; vU=uv; vF=vec3(aFx.x, aFx.yz/255.); vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*(viewMatrix*w); }`,
    fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray uTex; uniform vec3 uFog, uBeamD; uniform float uDens, uY; uniform vec4 uSp[6], uBeam; uniform vec3 uSc[6];
    varying vec3 vC, vL, vW, vN, vF; varying vec2 vU;
    void main(){ vec3 t = texture(uTex, vec3(vU, floor(vF.x+.5))).rgb; t = pow(t, vec3(1.25))*1.22; vec3 a = t*vC; float lum = dot(t, vec3(.33));
      vec3 v = normalize(cameraPosition-vW), n = normalize(vN); vec3 c = a*vL;
      c += a*vL*pow(1.-max(dot(n,v),0.),3.)*.5;
      if (uBeam.w > 0.) { vec3 d = vW-uBeam.xyz; float l = length(d); d /= max(l,.1); float k = smoothstep(.62,.97,dot(d,uBeamD))*uBeam.w/(1.+l*l*.006)*(.35+.65*max(0.,-dot(n,d))); c += a*vec3(1.,.74,.44)*k; }
      if (vF.z > 0.) { vec3 r = reflect(-v, n); for (int i=0;i<6;i++){ vec3 d = uSp[i].xyz-vW; float l=length(d); float s = pow(max(dot(r, d/l),0.), 26.)*exp(-l*.05); c += uSc[i]*s*uSp[i].w*vF.z*smoothstep(.34,.72,lum); } }
      c = mix(c, vC*1.35, vF.y); c = c/(1.+max(max(c.r,c.g),c.b)*.22)*1.08;
      float f = 1.-exp(-distance(cameraPosition,vW)*uDens); c = mix(c, uFog*(1.+.55*smoothstep(-2.,14.,vW.y-uY)), f*(1.-vF.y*.75)); gl_FragColor = vec4(c,1.); }` });
}
// мягкое сияние фонарей: плоские пятна лицом к камере
let haloMat;
const QUAD = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3), QUADI = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
export function halos(list) {
  haloMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aP; attribute vec3 aC; varying vec2 vQ; varying vec3 vC; void main(){ vQ=position.xy; vec4 e = viewMatrix*(modelMatrix*vec4(aP.xyz,1.)); vC=aC*(1.-smoothstep(60.,90.,-e.z)); e.xy += position.xy*aP.w; e.z += .35 + aP.w*.2; gl_Position = projectionMatrix*e; }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vC; void main(){ float d=length(vQ); float a=pow(max(1.-d,0.),2.6)+.35*pow(max(1.-d*2.6,0.),2.); gl_FragColor=vec4(vC*a,1.); }` });
  const g = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(list, 7), box = new THREE.Box3(), p = new V3();
  g.setAttribute('position', QUAD); g.setIndex(QUADI);
  g.setAttribute('aP', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(b, 3, 4));
  g.instanceCount = list.length / 7;
  for (let i = 0; i < list.length; i += 7) box.expandByPoint(p.fromArray(list, i));
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 4;
  const m = new THREE.Mesh(g, haloMat); m.renderOrder = 9; return m;
}
// луч фонаря поезда в пыльном воздухе
export function cone(len, r, col, k) {
  const g = new THREE.CylinderGeometry(0.12, r, len, 24, 1, true); g.translate(0, -len / 2, 0); g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new V3(...col).multiplyScalar(k) } },
    vertexShader: `varying float vH; varying vec3 vN, vV; void main(){ vH=uv.y; vec4 w=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*(viewMatrix*w); }`,
    fragmentShader: `uniform vec3 c; varying float vH; varying vec3 vN, vV; void main(){ gl_FragColor=vec4(c*pow(vH,1.7)*pow(abs(dot(normalize(vN),normalize(vV))),1.6),1.); }` }));
  m.renderOrder = 8; return m;
}
export function geometry(a) {
  const g = new THREE.BufferGeometry();
  for (const [n, [size, norm]] of Object.entries(FORMAT)) g.setAttribute(n, new THREE.BufferAttribute(a[n], size, norm));
  g.setIndex(new THREE.BufferAttribute(a.index, 1)); g.computeBoundingSphere(); return g;
}
// Готовый кусок → группа: сетки и сияние
export function piece(part) {
  const g = new THREE.Group(), spec = part.lamps.filter((q) => q.k > 1).slice(0, 6), mat = paint({ ...part.look, spec });
  for (const m of part.meshes) g.add(new THREE.Mesh(geometry(m), mat));
  if (part.glows.length) g.add(halos(part.glows));
  g.paint = mat; return g;   // не в userData: clone() гонит userData через JSON вместе с текстурой, это секунды на каждую копию
}
// Крошечные образцы каждого шейдера: стоят спрятанными, чтобы первый рисунок прошёл под экраном загрузки (first-draw.js)
export function samples() {
  const n = 3, z = (T, k) => new T(n * k), g = new THREE.Group();
  g.add(new THREE.Mesh(geometry({ position: z(Float32Array, 3), normal: z(Int8Array, 4), uv: z(Float32Array, 2), aCol: z(Uint8Array, 4), aLit: z(Uint16Array, 4), aFx: z(Uint8Array, 4), index: new Uint16Array([0, 1, 2]) }), paint({ fog: [0, 0, 0], dens: 0 })), halos(new Float32Array(7)));
  g.visible = false; return g;
}
// Лепим в воркере; старый WebView без модульных воркеров — здесь же, по куску за раз
export function make(onPart, onDone, what = 'station') {
  let worker, got = 0, timer;
  const local = (why) => {
    clearTimeout(timer); worker?.terminate(); worker = null; console.warn('Станция строится без воркера', why);
    const it = (what === 'crypt' ? crypt : station)(); for (let i = 0; i < got; i++) it.next();
    const step = () => { const r = it.next(); if (r.done) return onDone(); onPart(r.value); setTimeout(step, 30); }; step();
  };
  const watch = () => { clearTimeout(timer); timer = setTimeout(() => local('нет ответа'), 45000); };
  try {
    worker = new Worker(new URL('./station-worker.js', import.meta.url), { type: 'module' });
    worker.onerror = worker.onmessageerror = (e) => { if (worker) local(e.message); };
    worker.onmessage = ({ data }) => { if (!worker) return; if (data) { got++; watch(); onPart(data); } else { clearTimeout(timer); worker.terminate(); worker = null; onDone(); } };
    worker.postMessage(what); watch();
  } catch (e) { local(e.message); }
}
