// Модель планера: крыло из сшитых шкур на деревянной раме с костяными распорками.
// Система раскрытого крыла — герой: ноги в начале координат, нос в сторону +z. Собирается в held-items.js.
import * as THREE from '../vendor/three.min.js';
const rgb = (hex) => new THREE.Color(hex);
const { sin, cos, PI, abs, floor } = Math;
const HIDES = [rgb(0xc67f45), rgb(0xa9622f), rgb(0xd79a5c), rgb(0x8e4e28)], SEAM = rgb(0x5d3018), EDGE = rgb(0x20898b), EDGE2 = rgb(0x2fb0a6);
const WOOD = rgb(0x8a4a24), WOOD2 = rgb(0xc07a40), BONE = rgb(0xf0e6cc), CORD = rgb(0xe8dcc0);
const UP = new THREE.Vector3(0, 1, 0);

// палка от a к b
function stick(m, a, b, r0, r1, c, gloss = 0.1) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), l = d.length();
  m.add(new THREE.CylinderGeometry(r1, r0, l, 9), new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1)), c, { gloss });
}
const knob = (m, p, r, c = BONE) => m.add(new THREE.SphereGeometry(r, 10, 8), new THREE.Matrix4().makeTranslation(...p), c, { gloss: 0.4 });

export const SPAN = 2.35, TOP = 2.12;   // полуразмах и высота крыла над ногами, м
const lead = (u) => 1.15 - 1.75 * abs(u) ** 1.15;                                 // передняя кромка
const tail = (u) => -0.62 - 0.33 * abs(u) + 0.13 * abs(sin(abs(u) * PI * 3));      // задняя: три фестона на крыло
// точка полотна: u — вдоль размаха −1…1, w — от носа к хвосту 0…1
const sail = (u, w, dy = 0) => {
  const a = abs(u), z0 = lead(u), z1 = tail(u);
  return [u * SPAN, TOP + 0.2 * a + 0.24 * sin(PI * Math.min(1, a * 1.08)) * sin(PI * w ** 0.8) - 0.05 * w + dy, z0 + (z1 - z0) * w];
};
const HU = 30, HW = 10;
const patch = (u, w) => {
  const a = abs(u) * 3, k = floor(a), row = w > 0.52 + 0.1 * (k % 2) ? 1 : 0, f = a - k;
  if (w < 0.09) return EDGE;
  if (w > 0.93) return EDGE2;
  if (f < 0.07 || f > 0.95) return SEAM;
  return HIDES[(k * 2 + row + (u < 0 ? 1 : 0)) % 4];
};
export function wing(m) {
  for (let i = 0; i < HU; i++) for (let j = 0; j < HW; j++) {
    const u0 = -1 + (2 * i) / HU, u1 = -1 + (2 * (i + 1)) / HU, w0 = j / HW, w1 = (j + 1) / HW, c = patch((u0 + u1) / 2, (w0 + w1) / 2), low = c.clone().multiplyScalar(0.78);
    const q = (dy) => [sail(u0, w0, dy), sail(u1, w0, dy), sail(u1, w1, dy), sail(u0, w1, dy)];
    const [a, b, d, e] = q(0.012), [A, B, D, E] = q(-0.012);
    m.face(a, d, b, c); m.face(a, e, d, c);
    m.face(A, B, D, low); m.face(A, D, E, low);
  }
  // рама: передние кромки, киль, поперечина
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) stick(m, sail(s * k / 6, 0, -0.01), sail(s * (k + 1) / 6, 0, -0.01), 0.036 - 0.003 * k, 0.033 - 0.003 * k, k % 2 ? WOOD : WOOD2);
    stick(m, sail(0, 0.42, -0.06), sail(s * 0.72, 0.3, -0.04), 0.03, 0.022, BONE, 0.4);
    knob(m, sail(s * 0.72, 0.3, -0.04), 0.035); knob(m, sail(s, 0, 0), 0.045);
    // кисточки на концах крыла
    for (const [k, c] of [[0, EDGE2], [1, CORD]]) stick(m, sail(s, 0.5, -0.02), [s * (SPAN + 0.02 + 0.05 * k), TOP - 0.12, tail(1) - 0.16 - 0.06 * k], 0.02, 0.006, c);
  }
  stick(m, [0, TOP - 0.03, lead(0) + 0.1], [0, TOP - 0.06, tail(0) - 0.16], 0.036, 0.026, WOOD2);
  knob(m, [0, TOP - 0.03, lead(0) + 0.13], 0.062);
}
// Стойки от киля к рукам. HANDS — где ладони героя в полёте (поза в player.js)
export const HANDS = [0.605, 1.1, 0.325];
export function struts(m) {
  const [x, y, z] = HANDS;
  for (const s of [-1, 1]) {
    stick(m, [s * 0.1, TOP + 0.02, 0.2], [s * (x + 0.02), y - 0.1, z + 0.01], 0.025, 0.029, WOOD2);
    stick(m, [s * (x - 0.03), y + 0.09, z - 0.02], [s * (x + 0.014), y - 0.07, z + 0.005], 0.035, 0.035, SEAM);   // обмотка под ладонью
    knob(m, [s * (x + 0.025), y - 0.12, z + 0.012], 0.04);
    stick(m, [s * x, y, z], sail(s * 0.55, 0.12, -0.02), 0.006, 0.006, CORD);
    stick(m, [0, TOP - 0.04, -0.2], [s * 0.16, 0.92, -0.06], 0.007, 0.007, CORD);                                  // подвеска к спине
  }
}
// Стойка перед глазами от первого лица: рукоять в начале координат, вверх по +y
export function strut(m) {
  stick(m, [0, -0.1, 0], [0, 0.95, 0], 0.0195, 0.0195, WOOD2);
  for (let k = 0; k < 7; k++) stick(m, [0, -0.075 + k * 0.022, 0], [0, -0.056 + k * 0.022, 0], 0.0215, 0.0215, k % 2 ? SEAM : rgb(0x7d4526));
  knob(m, [0, -0.108, 0], 0.0235);
}
// Сложенный: скатка из шкур на палках, перетянута ремнями; держат за середину
export function folded(m) {
  const R = (y) => 0.034 * (1 - 0.35 * abs(y) ** 3 * 3);
  for (let k = 0; k < 12; k++) {
    const y0 = -0.34 + k * 0.0567, y1 = y0 + 0.0567;
    stick(m, [0, y0, 0], [0, y1, 0], R(y0 / 0.34), R(y1 / 0.34), k === 0 || k === 11 ? EDGE : HIDES[k % 4], 0);
  }
  for (const y of [-0.22, 0.12, 0.25]) stick(m, [0, y - 0.018, 0], [0, y + 0.018, 0], 0.037, 0.037, SEAM);
  for (const [x, z] of [[0.014, 0.008], [-0.015, 0.003], [0.003, -0.015]]) { stick(m, [x, -0.4, z], [x, 0.42, z], 0.009, 0.0075, WOOD2); knob(m, [x, 0.425, z], 0.014); }
}
