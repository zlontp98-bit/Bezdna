// Движения животных: поза из состояния. Суставы названы в beast-view.js.
// Поворот по x больше нуля: голова вниз, а нога назад. По z больше нуля: висящая нога уходит вправо (+x).
const { sin, cos, max, min, abs, PI } = Math;
const ease = (k) => k * k * (3 - 2 * k);
const near = (s, key, to, k) => (s[key] = (s[key] ?? to) + (to - (s[key] ?? to)) * k);

// Шаг: phase растёт так, чтобы стопа не скользила. len — длина ноги, wide — размах
const stride = (s, dt, len, wide) => (s.ph += (s.v * PI / (2 * wide * len)) * dt);
function step(P, up, low, phase, wide, lift) {
  P.turn(up, -wide * sin(phase)); P.turn(low, lift * max(0, cos(phase)));
}
const LEGS = ['L', 'R'];

const MOVES = {
  ushan(s, P, dt, T, gaze) {
    const run = min(1, s.v / 7), tired = s.state === 'flee' && s.breath <= 0, hop = s.v > 0.25;
    if (hop) s.ph += dt * (1.9 + run * 1.1); else s.ph = 0;
    const u = s.ph % 1, k = min(1, u / 0.72), air = sin(PI * k), rise = near(s, 'rise', hop ? 1 : 0, min(1, dt * 10));
    P.shift.y = air * (0.09 + run * 0.34) * rise;
    P.turn('body', -cos(PI * k) * 0.32 * rise);
    for (const q of LEGS) P.turn('leg' + q, (0.9 - 1.5 * k) * rise * (0.5 + run * 0.5) * (u < 0.72 ? 1 : 1 - (u - 0.72) / 0.28));
    const back = -0.75 * run * rise - cos(PI * k) * 0.35 * rise, droop = near(s, 'droop', tired ? 1 : 0, min(1, dt * 4)), up = s.look && !hop ? 0.18 : 0;
    P.turn('earL', back + up + 0.06 * sin(T * 1.7 + s.seed) + (sin(T * 0.9 + s.seed) > 0.93 ? 0.3 * sin(T * 30) : 0), 0, droop * 0.9);
    P.turn('earR', back + up + 0.06 * sin(T * 1.9 + s.seed), 0, -droop * 0.9);
    P.turn('tail', 0.15 * sin(T * 3 + s.seed) - air * 0.3 * rise, 0, 0.25 * sin(T * 2.2 + s.seed) * (1 - run));
    if (hop) return;
    const eat = near(s, 'eat', s.graze && !s.look ? 1 : 0, min(1, dt * 3));
    P.turn('body', eat * 0.3 + (tired ? 0.05 * sin(T * 16) : 0.012 * sin(T * 3)));
    P.turn('head', eat * (0.12 + 0.05 * sin(T * 13)), gaze * 0.8 + (s.look ? 0 : (1 - eat) * 0.5 * sin(T * 0.7 + s.seed)));
  },
  valunnik(s, P, dt, T, gaze) {
    const run = min(1, s.v / 8), wide = 0.3 + 0.22 * run, go = min(1, s.v / 0.6), low = ease(min(1, s.low));
    stride(s, dt, 0.76, wide);
    P.shift.y = -0.52 * low + 0.012 * sin(T * 1.3 + s.seed) + go * 0.035 * abs(sin(s.ph)) * (1 + run * 1.5);
    P.turn('body', 0, 0, go * 0.03 * sin(s.ph));
    LEGS.forEach((q, side) => { for (let i = 0; i < 3; i++) {
      step(P, 'leg' + q + i, 'low' + q + i, s.ph + ((i + side) % 2) * PI, wide * go, 0.75 * go);
      const out = side ? 1 : -1; P.turn('leg' + q + i, 0, 0, out * 0.95 * low); P.turn('low' + q + i, 0, 0, -out * 0.75 * low);
    } });
    P.turn('tail', 0, 0.3 * sin(T * 1.1 + s.seed) * (1 - low));
    const aim = near(s, 'aimK', s.state === 'aim' || s.state === 'ram' ? 1 : 0, min(1, dt * 8)), eat = near(s, 'eat', s.state === 'idle' && s.graze && !s.nap ? 1 : 0, min(1, dt * 2));
    P.turn('head', 0.34 * aim + low * 0.12 + eat * (0.3 + 0.05 * sin(T * 5)), (1 - low) * (s.prey ? gaze * 0.5 : 0.18 * sin(T * 0.6 + s.seed)));
    if (s.state === 'aim') { const paw = max(0, sin(s.t * 9)); P.turn('legL0', 0.55 * paw - 0.2); P.turn('lowL0', 0.7 * (1 - paw)); P.shift.z = -0.12 * min(1, s.t * 2); }
    if (s.state === 'rest') P.turn('head', 0.12 * sin(T * 9), 0.25 * sin(T * 5));
  },
  dolgonog(s, P, dt, T, gaze) {
    const run = max(0, min(1, (s.v - 2) / 6)), wide = 0.24 + 0.36 * run, go = min(1, s.v / 0.8);
    stride(s, dt, 2, wide);
    P.shift.y = go * (0.03 + 0.12 * run) * abs(sin(s.ph)) - 0.06 * run;
    P.turn('body', 0.05 * run * sin(s.ph * 2), 0, go * 0.025 * sin(s.ph));
    for (const [leg, q, d] of [['0', 'L', 0], ['1', 'R', 0.25], ['0', 'R', PI], ['1', 'L', PI + 0.25]]) step(P, 'leg' + leg + q, 'low' + leg + q, s.ph + d, wide * go, (0.55 + 0.75 * run) * go);
    const eat = near(s, 'eat', s.state === 'idle' && s.graze && !s.look ? 1 : 0, min(1, dt * 1.6)), sway = 0.05 * sin(T * 0.9 + s.seed);
    P.turn('neck', 1.05 * eat + 0.3 * run + sway - go * 0.04 * sin(s.ph * 2), gaze * 0.25 * (1 - run));
    P.turn('neck2', 0.75 * eat - 0.1 * run + 0.04 * sin(T * 1.3 + s.seed), gaze * 0.35 * (1 - run));
    P.turn('head', -0.35 * eat - 0.2 * run + eat * 0.07 * sin(T * 7), gaze * 0.45 * (1 - run) + (1 - eat) * (s.look ? 0 : 0.35 * sin(T * 0.45 + s.seed)));
    P.turn('tail', -0.5 * run + 0.08 * sin(T * 2), 0, 0.3 * sin(T * 1.7 + s.seed));
  },
  cherepolov(s, P, dt, T, gaze) {
    const run = max(0, min(1, (s.v - 2.5) / 4)), wide = 0.32 + 0.33 * run, go = min(1, s.v / 0.8), angry = near(s, 'angry', s.prey ? 1 : 0, min(1, dt * 5));
    stride(s, dt, 0.88, wide);
    // шагом ноги идут крест-накрест, на бегу — парами
    const trot = [0, PI, PI, 0], pair = [0, 0.5, PI, PI + 0.5];
    ['0L', '0R', '1L', '1R'].forEach((n, i) => step(P, 'leg' + n, 'low' + n, s.ph + trot[i] + (pair[i] - trot[i]) * run, wide * go, (0.6 + 0.5 * run) * go));
    P.shift.y = go * 0.03 * abs(sin(s.ph)) + run * 0.09 * max(0, sin(s.ph + 0.8)) + 0.01 * sin(T * 2.4);
    P.turn('body', run * 0.12 * cos(s.ph + 0.8));
    P.turn('tail', 0.12 * sin(T * 2 + s.seed), 0.35 * sin(T * (angry ? 6 : 1.8) + s.seed)); P.turn('tail2', 0, 0.4 * sin(T * (angry ? 6 : 1.8) + s.seed - 0.9));
    const sniff = near(s, 'eat', s.state === 'idle' && s.graze ? 1 : 0, min(1, dt * 2));
    P.turn('head', 0.38 * sniff + 0.12 * angry - run * 0.1 * cos(s.ph + 0.8), s.prey ? gaze * 0.7 : 0.35 * sin(T * 0.8 + s.seed));
    P.turn('jaw', 0.05 + 0.12 * angry + 0.05 * sin(T * 6) * angry);
    const c = s.state === 'crouch' ? ease(min(1, s.t / 0.3)) : 0, l = s.state === 'leap' ? sin(PI * min(1, s.t / 0.42)) : 0;
    if (c) { P.shift.y -= 0.2 * c; P.shift.z -= 0.22 * c; P.turn('body', 0.1 * c); for (const q of LEGS) { P.turn('leg0' + q, -0.35 * c); P.turn('low0' + q, 0.75 * c); P.turn('leg1' + q, -0.5 * c); P.turn('low1' + q, 0.85 * c); } P.turn('jaw', 0.45 * c); }
    if (l) { P.shift.y += 0.38 * l; P.turn('body', -0.28 * l); for (const q of LEGS) { P.turn('leg0' + q, -1.15 * l); P.turn('leg1' + q, 0.85 * l); } P.turn('jaw', s.landed ? 0 : 0.6 * l); }
  },
};
// Насколько тело опускается, когда зверь ложится на бок
const FALL = { ushan: 0.12, valunnik: 0.5, dolgonog: 1.78, cherepolov: 0.62 };

export function moveBeast(s, P, dt, T, gaze) {
  if (s.state !== 'die') { MOVES[s.kind](s, P, dt, T, gaze); return; }
  const k = ease(min(1, s.t / 0.65)), bump = max(0, sin(min(1, max(0, s.t - 0.6) / 0.25) * PI)) * 0.05;
  if (s.kind === 'valunnik') {   // тяжёлый: ноги подкашиваются, голова на земле
    P.shift.y = -FALL.valunnik * k + bump;
    LEGS.forEach((q, i) => { for (let n = 0; n < 3; n++) { P.turn('leg' + q + n, 0, 0, (i ? 1 : -1) * k); P.turn('low' + q + n, 0, 0, (i ? -0.7 : 0.7) * k); } });
    P.turn('body', 0, 0, 0.12 * k); P.turn('head', 0.3 * k, 0.3 * k);
    return;
  }
  P.shift.y = -FALL[s.kind] * k + bump;
  P.turn('body', 0, 0, 1.5 * k);
  if (s.kind === 'dolgonog') { P.turn('neck', 0.5 * k); P.turn('neck2', 0.4 * k); for (const q of LEGS) { P.turn('leg0' + q, -0.3 * k); P.turn('leg1' + q, 0.25 * k); P.turn('low0' + q, 0.5 * k); } }
  if (s.kind === 'cherepolov') { P.turn('jaw', 0.35 * k); P.turn('head', 0.2 * k); }
  if (s.kind === 'ushan') { P.turn('earL', -0.4 * k); P.turn('earR', -0.7 * k); }
}
