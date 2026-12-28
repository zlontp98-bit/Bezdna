import { STREAMS } from './waterfall.js';
import { heightAt, waterAt, pathAt } from './terrain.js';
import { solidObjectAt } from './solids.js';
import { UW } from './underworld.js';
import { audible, audioTime, glideSound, sfx, soundState as S, setLoop, setReverb } from './audio-engine.js';
export {
  initSound,
  soundState,
  soundOn,
  setSoundOn,
  setVolume,
  setTitleMusic,
  unlockSound,
  sfx,
  cry,
} from './audio-engine.js';

let fallPts, runPts;
const rnd = (a, b) => a + Math.random() * (b - a);
Object.assign(S, { waterT: 0, depth: 0, birdT: 3, dripT: 2, pebT: 0, airMin: 0, airT: 0, swing: 0 });
function prepWater() {
  fallPts = [];
  runPts = [];
  for (const st of STREAMS)
    for (const r of st.rows) {
      const p = [r.c[0], r.c[1], r.c[2]];
      if (r.kind === 'fall' && !r.slide) fallPts.push(p);
      else runPts.push(p);
    }
}
const _near = { d: 1e9, x: 0, y: 0, z: 0 };
function nearest(list, x, y, z) {
  let bd = 1e18,
    b = null;
  for (let i = 0; i < list.length; i += 2) {
    const p = list[i],
      dx = p[0] - x,
      dy = (p[1] - y) * 0.8,
      dz = p[2] - z,
      d = dx * dx + dy * dy + dz * dz;
    if (d < bd) {
      bd = d;
      b = p;
    }
  }
  _near.d = Math.sqrt(bd);
  if (b) {
    _near.x = b[0];
    _near.y = b[1];
    _near.z = b[2];
  }
  return _near;
}
// −1 слева … 1 справа относительно взгляда камеры
function panOf(cam, x, z) {
  const dx = x - cam.position.x,
    dz = z - cam.position.z,
    l = Math.hypot(dx, dz);
  if (l < 1) return 0;
  const e = cam.matrixWorld.elements; // правый вектор камеры — первый столбец
  return Math.max(-0.85, Math.min(0.85, (dx * e[0] + dz * e[2]) / l));
}

export function groundSound(p, valley) {
  const { x, y, z } = p;
  if (waterAt(x, z, y) > y - 0.35) return 'water';
  const floor = solidObjectAt(x, y - 0.05, z, 0.12);
  if (floor?.surface) return floor.surface;
  if (floor?.limb || floor?.arms) return 'wood';
  if (valley) {
    const d = Math.hypot(x - UW.CX, z - UW.CZ);
    if (floor) return 'stone';
    return d > 230 && y > UW.Y0 + 20 ? 'grit' : 'grass';
  }
  if (y < -14 || y > 14 || floor || y > heightAt(x, z) + 0.25) return 'stone';
  return pathAt(x, z) > 0.38 ? 'grit' : 'grass';
}

function landscape(dt, p, cam, valley, temple) {
  if ((S.waterT -= dt) > 0) return;
  S.waterT = 0.2;
  if (!fallPts && STREAMS.length) prepWater();
  const { x, y, z } = p;
  const depth = valley ? 0 : Math.min(1, Math.max(0, (-y - 10) / 45));
  const mountain = valley && Math.hypot(x - UW.CX, z - UW.CZ) > 230;
  S.zone = temple
    ? 'temple'
    : mountain
      ? 'ridge'
      : valley
        ? 'valley'
        : depth > 0.65
          ? 'cave'
          : depth > 0.1
            ? 'shaft'
            : 'meadow';
  S.depth = depth;
  setReverb(temple ? 0.37 : valley ? 0.12 : 0.035 + depth * 0.39);
  setLoop(
    'wind',
    valley ? (mountain ? 0.32 : temple ? 0.079 : 0.135) : (0.154 + Math.max(0, Math.min(0.2, y * 0.009))) * (1 - depth)
  );
  setLoop('deep', depth * 0.188);
  setLoop('aura', temple ? 0.178 : valley ? 0.045 : 0);
  if (!fallPts) return;
  const f = nearest(fallPts, x, y, z);
  const fv = Math.max(0, 1 - f.d / 125) * Math.min(1, 15 / (f.d + 10));
  setLoop('fall', fv * 0.59, panOf(cam, f.x, f.z) * Math.min(1, f.d / 7));
  const r = nearest(runPts, x, y, z);
  const rv = Math.max(0, 1 - r.d / 27);
  setLoop('stream', rv * rv * 0.4, panOf(cam, r.x, r.z) * Math.min(1, r.d / 6));
}
let previous = null;
// От первого лица звук идёт по шагам камеры и рук, иначе по ногам модели.
const stride = (pl) => pl.firstPerson ? pl.gait : pl.phase;

export function updateSound(dt, pl, cam, moving, expedition) {
  if (!audible() || !pl || S.menu) {
    previous = null;
    return;
  }
  const p = pl.pos,
    y = p.y,
    valley = !!expedition?.valley,
    temple = !!expedition?.temple?.near;
  landscape(dt, p, cam, valley, temple);
  if (S.depth > 0.35 && (S.dripT -= dt) <= 0) {
    S.dripT = rnd(3.2, 9);
    sfx('drip', rnd(0.34, 0.75) * S.depth, rnd(-0.8, 0.8));
  }
  if ((S.zone === 'valley' || S.zone === 'meadow') && (S.birdT -= dt) <= 0) {
    S.birdT = rnd(9, 24);
    sfx('bird', rnd(0.19, 0.42), rnd(-0.78, 0.78));
  }
  // После телепорта и полёта не озвучиваем вымышленное падение.
  if (!moving) {
    glideSound(0);
    previous = null;
    return;
  }
  if (!previous || Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z) > 7) {
    S.airT = S.airMin = S.slideT = 0;
    S.wasGround = pl.grounded;
    S.wasSwim = pl.swimming;
    S.climbX = p.x;
    S.climbY = y;
    S.climbZ = p.z;
    S.phaseStep = Math.floor(stride(pl) / Math.PI);
    S.swimStep = Math.floor((pl.swimPh || 0) / Math.PI);
    S.swing = pl.swingT;
    previous = {};
    S.waterT = 0;
  }
  Object.assign(previous, { x: p.x, y, z: p.z });
  // планер: хлопок полотна и ветер, чем быстрее, тем громче
  if (!!pl.gliding !== !!S.glided) { S.glided = !!pl.gliding; sfx('swing', S.glided ? 0.9 : 0.5); sfx('bag', S.glided ? 0.7 : 0.45); }
  glideSound(pl.gliding ? Math.min(0.75, Math.hypot(pl.vel.x, pl.vel.y, pl.vel.z) / 22) : 0);
  const step = Math.floor(stride(pl) / Math.PI);
  if (step !== S.phaseStep) {
    S.phaseStep = step;
    if (pl.grounded && !pl.swimming && !pl.climbing && !pl.sliding && pl.speed > 0.7) {
      S.surface = groundSound(p, valley);
      sfx('step_' + S.surface, pl.sneaking ? 0.07 : Math.min(1, 0.32 + pl.speed / 10), step % 2 ? 0.085 : -0.085);
    }
  }
  // плаванье: гребок на каждый взмах рук
  if (pl.swimming) {
    const sp = Math.floor((pl.swimPh || 0) / Math.PI);
    if (sp !== S.swimStep) {
      S.swimStep = sp;
      if (pl.speed > 0.3) sfx('swim', 0.8);
    }
  }
  if (pl.swimming && !S.wasSwim) sfx('splash', Math.min(1, 0.4 + Math.max(0, -S.airMin) / 10));
  // прыжок и приземление
  if (!pl.grounded && !pl.swimming && !pl.climbing) {
    S.airT += dt;
    S.airMin = Math.min(S.airMin, pl.vel.y);
  }
  if (S.wasGround && !pl.grounded && !pl.swimming && !pl.climbing && pl.vel.y > 3) sfx('jump', 1);
  if (!S.wasGround && pl.grounded) {
    if (S.airT > 0.25 && S.airMin < -3) sfx('land', Math.min(1, 0.35 + -S.airMin / 14));
  }
  if (pl.grounded || pl.swimming || pl.climbing) {
    S.airT = 0;
    S.airMin = 0;
  }
  S.wasGround = pl.grounded;
  S.wasSwim = pl.swimming;
  if (pl.down && pl.down !== S.down) {
    if (pl.down.slip) sfx('slip');
    sfx('bonk', pl.down.hard ? 1 : 0.75);
  }
  S.down = pl.down;
  const slide = pl.sliding && pl.grounded;
  S.slideT = slide ? (S.slideT || 0) + dt : 0;
  if (S.slideT > 0.35 && !S.weed && (S.weeT || 0) <= audioTime()) {
    sfx('wee', 0.55);
    S.weeT = audioTime() + 2.5;
    S.weed = true;
  }
  if (!slide) S.weed = false;
  if (slide && pl.speed > 2 && (S.pebT -= dt) <= 0) {
    S.pebT = rnd(0.18, 0.37);
    sfx('pebble', Math.min(0.42, pl.speed / 18));
  }
  const climbing = pl.climbing || pl.ride;
  if (!climbing || Math.hypot(p.x - S.climbX, y - S.climbY, p.z - S.climbZ) > (pl.ride ? 2.3 : 0.87)) {
    if (climbing) {
      const support = pl.face?.s;
      sfx(pl.ride || support?.arms || support?.limb ? 'brush' : 'climb', 0.54);
    }
    S.climbX = p.x;
    S.climbY = y;
    S.climbZ = p.z;
  }
  if (pl.swingT > S.swing + 0.05) sfx('swing', pl.held ? 0.41 : 0.25);
  S.swing = pl.swingT;
}
