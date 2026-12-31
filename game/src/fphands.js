import * as THREE from '../vendor/three.min.js';
import { gripPoint } from './grove.js';
import { SWING, PLUCK_AT, SHOVE_T } from './swing.js';
import { bowModel, boltInHand, loadHand, zapModel, zapHand, clipInHand, lasts } from './act-pose.js';
import { rockAt } from './solids.js';
import { heightAt, terrainAt } from './terrain.js';
import { heldGeometry, heldMesh, TOOL_IDS } from './held-items.js';
import { ARMOR, wearIds } from './armor.js';
import { buildHand, GRIP_Y, GRIP_Z } from './hand-mesh.js';

// Руки героя от первого лица. Рисуются отдельным проходом после всего мира (своя сцена, буфер глубины
// очищен), поэтому всегда поверх: не уходят под небо, воду, туман и стену, к которой прижат герой.
// Движения разные: подъём, спуск, вбок, вис, перелезание, шаг, бег, прыжок, плавание, удар каждым
// инструментом по-своему, убрать вещь за спину и достать обратно (player.drawn, player.drawK).

// Цвет выводим как есть, без пересчёта в sRGB: у общего шейдера мира так же. Из-за встроенного материала,
// который цвет пересчитывал, руки были бледнее самого героя. Свет — от камеры, поэтому при взмахе грани играют.
function skinMaterial(tinted) {
  return new THREE.ShaderMaterial({
    uniforms: { uTint: { value: new THREE.Color(1, 1, 1) } },
    vertexColors: true,
    vertexShader: `
      #include <skinning_pars_vertex>
      attribute vec3 aFx; attribute float aGloss;
      varying vec3 vC; varying vec3 vN; varying vec3 vP; varying vec2 vF;
      uniform vec3 uTint;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        vN = normalMatrix * objectNormal; vP = mv.xyz; vC = color * uTint; vF = vec2(aFx.x, aGloss);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vC; varying vec3 vN; varying vec3 vP; varying vec2 vF;
      void main(){
        vec3 n = normalize(vN), v = normalize(-vP), l = normalize(vec3(-0.42, 0.78, 0.48));
        // Мягкий свет сверху слева. Тень не серая, а гуще и теплее: цвет остаётся сочным, но форма читается.
        float h = dot(n, l) * 0.5 + 0.5, w = smoothstep(0.12, 0.86, h);
        vec3 c = vC * mix(vec3(${tinted ? '0.62, 0.42, 0.47' : '0.70, 0.68, 0.78'}), vec3(1.10, 1.07, 1.0), w);
        // на границе тени цвет насыщеннее, по верхнему краю — отсвет неба
        c *= mix(vec3(1.0), vec3(1.08, 0.94, 0.92), (1.0 - abs(w * 2.0 - 1.0)) * ${tinted ? '0.8' : '0.2'});
        c += vec3(0.62, 0.72, 0.85) * pow(1.0 - max(dot(n, v), 0.0), 3.5) * smoothstep(-0.1, 0.9, n.y) * 0.30;
        c += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, normalize(l + v)), 0.0), 24.0) * vF.y * 0.55;
        gl_FragColor = vec4(mix(c, vC * 1.12, vF.x), 1.0);
      }`,
  });
}

export function buildHands() {
  const hs = new THREE.Scene();
  const mat = skinMaterial(true), itemMat = skinMaterial(false);
  const root = new THREE.Group();
  hs.add(root);
  const H = [buildHand(mat, mat, -1), buildHand(mat, mat, 1)], REACH = 0.76, BEND = 1.0;
  // стальной наруч — только если герой в броне
  for (const h of H) { h.sleeve.add(h.steel = heldMesh('cuff', itemMat), h.hide = heldMesh('hide_sleeve', itemMat)); h.hook = 0;
    // тень ладони на камне: без неё рука висит перед стеной, а не держится за неё
    h.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.4), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uA: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vU; uniform float uA; void main(){ float r = length(vU); gl_FragColor = vec4(0.05, 0.04, 0.06, uA * pow(max(0.0, 1.0 - r), 1.4)); }',
    }));
    h.shade.position.set(0, 0.075, -0.04); h.shade.frustumCulled = false; h.hand.add(h.shade);
     root.add(h.hand); h.c = 0.5; h.pos = new THREE.Vector3(); h.q = new THREE.Quaternion(); h.init = false; h.wpos = new THREE.Vector3(); h.wq = new THREE.Quaternion(); h.wmode = false; }

  // Рукоять лежит поперёк ладони: головка со стороны большого пальца, лезвие смотрит туда же, куда костяшки.
  const GRIP = new THREE.Vector3(0, GRIP_Y, GRIP_Z), PALM = new THREE.Vector3(0.002, 0.066, -0.0235);
  const ROLL = -0.42; // лезвие повёрнуто в кулаке: запястье остаётся почти прямым
  const tools = {};
  const toolQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1)))
    .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ROLL));
  // вещь на ладони: ладонь вверх, низ вещи на ней
  const itemQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  function held(id) {
    if (!tools[id]) {
      const g = (tools[id] = heldMesh(id, itemMat)), tool = TOOL_IDS.includes(id);
      g.position.copy(tool ? GRIP : PALM); g.quaternion.copy(tool ? toolQ : itemQ);
      if (!tool) g.scale.setScalar(1.15);
      H[1].hand.add(g);
    }
    return tools[id];
  }
  for (const id of TOOL_IDS) held(id).visible = false; // собираем сразу, чтобы не дёрнулось при первом выборе

  const boll = heldMesh('cotton', itemMat); // сорванная коробочка хлопка в левой руке
  boll.position.copy(GRIP); boll.quaternion.copy(itemQ); boll.visible = false; H[0].hand.add(boll);
  const bolt = heldMesh('bolt_one', itemMat); // болт, который левая рука кладёт в арбалет
  bolt.visible = false; H[0].hand.add(bolt);
  // Сорвать: рука тянется к кусту раскрытой, пальцы сжимаются, рывок на себя, коробочка — вниз, в сумку
  function pluckPose(P, camera) {
    _v.set(P.x, P.y, P.z).sub(camera.position).applyQuaternion(_qi.copy(camera.quaternion).invert());
    // куст сбоку или за спиной — рука всё равно остаётся в кадре
    const far = Math.max(.35, -_v.z), x = Math.max(-.27, Math.min(.06, _v.x / far * .55 - .03)), y = Math.max(-.2, Math.min(-.02, _v.y / far * .55 - .05));
    const span = (a, b) => ease(Math.max(0, Math.min(1, (P.t - a) / (b - a))));
    const go = span(0, .32), shut = span(.28, PLUCK_AT), tug = span(PLUCK_AT, .54), bag = span(.58, 1);
    pose(0, -.33 + (x + .33) * go + .05 * tug - .06 * bag, -.4 + (y + .4) * go - .05 * tug - .36 * bag, -.3 - .3 * go + .13 * tug + .1 * bag,
      -1.35 + .5 * go + .25 * tug - .5 * bag, -.23 - .2 * go, -.5 + .2 * go + .35 * tug, .42 - .36 * go + .7 * shut);
    boll.visible = P.t > PLUCK_AT && P.t < .97;
  }

  // ---------- жесты ----------
  // Ключи: [секунда, x, y, z, поворот x, y, z, пальцы]. Между ними кисть идёт плавно, к первому — оттуда, где была
  const snack = heldMesh('potion', itemMat); snack.position.copy(PALM); snack.quaternion.copy(itemQ); snack.scale.setScalar(1.15); snack.visible = false; H[1].hand.add(snack);
  const _g = [new THREE.Vector3(), new THREE.Quaternion()];
  function play(i, a, end, keys) {
    const home = [end, null];
    let t0 = 0, from = null;
    _bx.copy(want[i]); _qi.copy(wrot[i]); const c0 = wcurl[i];   // куда рука вернётся
    for (const k of [...keys, home]) {
      if (a <= k[0] || k === home) {
        const w = ease(Math.max(0, Math.min(1, (a - t0) / (k[0] - t0))));
        const put = (q) => { if (q && q[1] !== null) pose(i, q[1], q[2], q[3], q[4], q[5], q[6], q[7]); else { want[i].copy(_bx); wrot[i].copy(_qi); wcurl[i] = c0; whook[i] = 0; inWorld[i] = false; } };
        put(from); _g[0].copy(want[i]); _g[1].copy(wrot[i]); const c = wcurl[i];
        put(k); want[i].lerpVectors(_g[0], want[i], w); wrot[i].slerpQuaternions(_g[1], wrot[i], w); wcurl[i] = c + (wcurl[i] - c) * w;
        return;
      }
      from = k; t0 = k[0];
    }
  }
  // кисть с вещью на ладони: куда у вещи верх и куда смотрят пальцы → углы для pose
  const palm = (up, fingers) => {
    const z = new THREE.Vector3(...up).normalize().negate(), y = new THREE.Vector3(...fingers); y.addScaledVector(z, -y.dot(z)).normalize();
    const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
    return [e.x, e.y, e.z];
  };
  const FLAT = palm([0, 1, .1], [-.75, .1, -.65]), LEAN = palm([-.1, .8, .6], [-.9, .1, -.4]), TIP = palm([-.12, .12, 1], [-.95, .25, -.1]);
  const GESTS = {
    // поднять с земли: раскрытая ладонь вниз и вперёд, сжал, унёс к поясу
    grab: (g) => play(0, g.t, .55, [[.13, -.1, -.2, -.6, -1.7, -.1, -.25, .05], [.2, -.09, -.25, -.62, -1.75, -.1, -.2, .1], [.26, -.09, -.25, -.61, -1.7, -.1, -.2, .95], [.42, -.24, -.46, -.36, -1.3, -.3, -.4, .95]]),
    // дверь, крышка, стол: ладонь вперёд, толкнул
    use: (g) => play(0, g.t, .55, [[.13, -.13, -.13, -.46, -.55, .1, .25, .15], [.23, -.09, -.1, -.64, -.35, .1, .15, .05], [.32, -.1, -.11, -.6, -.4, .1, .15, .1]]),
    // поставить: обе ладони несут вещь вперёд и опускают
    place: (g) => { for (const i of [0, 1]) { const s = i ? 1 : -1; play(i, g.t, .6, [[.13, .14 * s, -.12, -.44, -1.1, .3 * s, .9 * s, .25], [.28, .13 * s, -.24, -.63, -1.3, .3 * s, .9 * s, .25], [.36, .17 * s, -.25, -.62, -1.3, .3 * s, .9 * s, .02]]); } return true; },
    // еда: ко рту (он под нижним краем взгляда), откусил дважды
    eat: (g) => { play(1, g.t, .95, [[.18, .1, -.17, -.42, ...FLAT, .4], [.3, .06, -.17, -.3, ...LEAN, .4], [.44, .1, -.18, -.4, ...FLAT, .4], [.56, .06, -.17, -.3, ...LEAN, .4], [.7, .15, -.27, -.4, ...FLAT, .4]]); return true; },
    // зелье: поднёс, запрокинул горлышком к себе, выпил
    drink: (g) => { play(1, g.t, 1.05, [[.2, .1, -.17, -.42, ...FLAT, .5], [.38, .07, -.13, -.38, ...LEAN, .5], [.52, .06, -.1, -.4, ...TIP, .5], [.76, .05, -.085, -.39, ...TIP, .5], [.9, .18, -.3, -.4, ...FLAT, .5]]); return true; },
  };
  // роется в ящике: руки по очереди ныряют вниз
  function rummagePose(tool) {
    quickL = 1;
    for (const i of tool ? [0] : [0, 1]) { const s = i ? 1 : -1, a = Math.sin(t * 9 + i * 2.4), b = Math.cos(t * 9 + i * 2.4); pose(i, (.12 + .035 * b) * s, -.24 + .045 * a, -.56 - .04 * b, -1.65 + .2 * a, .15 * s, .3 * s, .35 + .3 * a); }
  }

  // Планер: стойки крыла в кулаках, вверх они уходят за край кадра к крылу
  const struts = H.map((h, i) => {
    const g = heldMesh('glider_strut', itemMat);
    g.position.copy(GRIP); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(i ? -1 : 1, 0, 0)); g.visible = false;
    h.hand.add(g);
    return g;
  });
  function strutPose(i, s, player) {
    // кулак на стойке: пальцы вперёд, большой палец вверх; в повороте тянет одну руку к себе
    const turn = player.gliding.turn, sway = .006 * Math.sin(t * 3.4 + i);
    _x.set(-.2 * s, .97, -.16).normalize().multiplyScalar(i ? -1 : 1);
    _y.set(-.25 * s, .1, -1); _y.addScaledVector(_x, -_y.dot(_x)).normalize(); _z.crossVectors(_x, _y);
    wrot[i].setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    want[i].copy(GRIP).applyQuaternion(wrot[i]).negate();
    want[i].x += .33 * s; want[i].y += -.13 + sway + .03 * turn * s; want[i].z += -.5 + .05 * turn * s;
    wcurl[i] = 1; whook[i] = 0; inWorld[i] = false;
  }

  let t = 0, hangT = 0, color = -1, on = false;
  const want = [new THREE.Vector3(), new THREE.Vector3()], wrot = [new THREE.Quaternion(), new THREE.Quaternion()], wcurl = [0, 0], whook = [0, 0];
  const pose = (i, x, y, z, rx, ry, rz, curl) => { want[i].set(x, y, z); wrot[i].setFromEuler(_e.set(rx, ry, rz)); wcurl[i] = curl; whook[i] = 0; inWorld[i] = false; };
  const inWorld = [false, false], wwant = [new THREE.Vector3(), new THREE.Vector3()], wwq = [new THREE.Quaternion(), new THREE.Quaternion()];
  const lock = [null, null];
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
  const _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
  const _down = new THREE.Vector3(0, -1, 0), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  // Лазание: руки держатся за саму стену (в мире), а не за камеру — отвёл взгляд, а они остались на камне.
  // Держащая рука стоит на месте, пока тело ползёт; тянущаяся — переносится на новую зацепку.
  function climbPose(i, s, player, camera) {
    const eye = camera.position;
    const f = player.face;
    let nx, nz;
    if (f) { nx = f.nx; nz = f.nz; }
    else if (player.n && Math.hypot(player.n.x, player.n.z) > 1e-3) { nx = player.n.x; nz = player.n.z; }
    else { nx = -Math.sin(player.facing || 0); nz = -Math.cos(player.facing || 0); }
    const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
    const wx = nx, wz = nz; // настоящая нормаль стены: по ней ложится ладонь
    // Стена под углом к взгляду: берёмся ближе к тому месту, куда смотрим, иначе одна рука уходит за край кадра.
    // Отвернулся от стены совсем — руки остаются на ней.
    _z.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const fl = Math.hypot(_z.x, _z.z) || 1, toWall = (_z.x * nx + _z.z * nz) / fl;
    const turn = .85 * Math.max(0, Math.min(1, (toWall - .15) / .45));
    nx += (_z.x / fl - nx) * turn; nz += (_z.z / fl - nz) * turn;
    const ml = Math.hypot(nx, nz) || 1; nx /= ml; nz /= ml;
    const rx = nz, rz = -nx; // вправо вдоль стены (смотрим в стену)
    const mx = player.climbMx || 0, my = player.climbMy || 0, amt = player.climbAmt || 0;
    // Полшага в контакте, полшага в переносе. Пока ладонь наверху,
    // персонаж успевает подтянуться к ней примерно на полметра.
    const ph = player.climbPhase * 1.65 + i * Math.PI;
    const reach = Math.max(0, Math.sin(ph)) * Math.min(1, amt * 4);
    const stride = -Math.cos(ph) * (my < -.3 ? -1 : 1);
    const sideStep = Math.abs(mx) > Math.abs(my);
    let side = (sideStep ? .27 : .235) * s + (sideStep ? Math.sign(mx) * .13 * stride : s * .045 * reach);
    let up = -.009 + (sideStep ? .07 * reach : .175 * stride * Math.sign(my));
    // вис на месте: время от времени одна рука ищет зацепку рядом
    let feel = 0;
    if (amt < 0.15) {
      const cyc = hangT % 3.2, who = Math.floor(hangT / 3.2) % 2;
      if (who === i && cyc > 1.6 && cyc < 2.8) {
        feel = Math.sin(((cyc - 1.6) / 1.2) * Math.PI);
        side += (0.12 * s + Math.sin(t * 7) * 0.07) * feel; up += 0.16 * feel;
      }
    }
    up += Math.sin(t * 2.1 + i) * 0.01;
    const p = player.pos, bx = p.x + rx * side, by = p.y + 1.28 + up, bz = p.z + rz * side;
    // до стены на высоте руки: ладонь ложится на камень
    let d = 0.45;
    for (let q = 0; q < 1.2; q += 0.02) {
      const qx = bx - nx * q, qz = bz - nz * q;
      if (rockAt(qx, qz, by + 0.05) || terrainAt(qx, qz, by + 0.05) > by + 0.05) { d = q; break; }
    }
    const lift = 0.105 * Math.max(reach, feel); // тянущаяся рука чуть отходит от камня
    _v.set(bx - nx * (d - 0.052 - lift), by, bz - nz * (d - 0.052 - lift));
    // камень сбоку выпирает почти до глаз: кисть не прячется за край кадра и не раздувается, держим её на длине руки
    const near = .47 + (_v.x - eye.x) * nx + (_v.z - eye.z) * nz;
    if (near > 0) { _v.x -= nx * near; _v.z -= nz * near; }
    // держащая рука не едет вместе с телом: стоит на месте, пока не потянется снова
    if (reach < .04 && feel < .05) {
      if (!lock[i]) lock[i] = _v.clone();
      else if (lock[i].distanceToSquared(_v) > .14) lock[i].copy(_v);
      _v.copy(lock[i]);
    } else lock[i] = null;
    wwant[i].copy(_v);
    // пальцы вверх и чуть к стене, ладонь — к стене (рука в своей системе смотрит ладонью в −z)
    _y.set(-wx * .08 - rx * s * .25, 1, -wz * .08 - rz * s * .25).normalize();
    _z.set(wx + nx, 0, wz + nz); _z.addScaledVector(_y, -_z.dot(_y)).normalize();
    _x.crossVectors(_y, _z);
    _m.makeBasis(_x, _y, _z);
    wwq[i].setFromRotationMatrix(_m);
    _q.setFromAxisAngle(_y, -0.15 * s); wwq[i].premultiply(_q);
    whook[i] = 1 - .75 * Math.min(1, 1.65 * Math.max(reach, feel)); wcurl[i] = .05;
    inWorld[i] = true;
  }

  // Ладони обхватывают саму лиану над головой: правая чуть впереди. Точки в мире,
  // поэтому голову можно повернуть независимо от захвата.
  function vinePose(i, s, player) {
    const { dx, dz, age } = player.ride;
    const ahead = .57 + .06 * s;
    gripPoint(player.ride, ahead, wwant[i]);
    // Направление лианы под ладонью, с учётом провиса.
    gripPoint(player.ride, ahead + .3, _x).sub(gripPoint(player.ride, ahead - .3, _v)).normalize();
    if (!(_x.lengthSq() > .5)) _x.set(dx, 0, dz);
    // пальцы перекинуты через лиану навстречу друг другу, ладонь вниз и к ней
    _y.set(s * dz * .75, 1, -s * dx * .75).addScaledVector(_x, -(_x.y)).normalize();
    _z.copy(_x).negate().addScaledVector(_y, _x.dot(_y)).normalize();
    _x.crossVectors(_y, _z);
    wwq[i].setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    // запястье сбоку под лианой, сама лиана проходит через кулак
    wwant[i].addScaledVector(_y, -GRIP_Y).addScaledVector(_z, -GRIP_Z);
    whook[i] = 0; wcurl[i] = Math.min(1, Math.max(.05, (age - .055 - .035 * i) * 13));
    inWorld[i] = true;
  }

  // Поза вещи в камере: где хват, куда смотрят головка (u) и лезвие (b). Из неё считаем запястье.
  function holdTool(grip, u, b) {
    // точна головка, лезвие подстраивается
    _x.copy(u).normalize().negate(); _y.copy(b).addScaledVector(_x, -b.dot(_x)).normalize().applyAxisAngle(_x, -ROLL);
    _z.crossVectors(_x, _y);
    wrot[1].setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    want[1].copy(GRIP).applyQuaternion(wrot[1]).negate().add(grip);
    wcurl[1] = 1; whook[1] = 0; inWorld[1] = false;
  }
  // Арбалет. Перезарядка: нос вниз, левая рука берёт тетиву и тянет её к замку (дуга гнётся), щелчок;
  // достаёт болт с пояса, кладёт в жёлоб, досылает — и арбалет снова смотрит вперёд
  const NO_LOAD = { low: 0, string: 0, hip: 0, lay: 0, push: 0, pull: 0 };
  function bowPose(player, out, id) {
    const torch = id === 'flamer', zap = id === 'zapper';
    const bk = player.bowK ?? 1;
    if (id === 'crossbow') { const g = heldGeometry(bowModel(bk, player.bowLoaded !== false || bk > 0)); if (tools.crossbow.geometry !== g) tools.crossbow.geometry = g; }
    const kick = torch ? (player.torchOn ? .12 + .08 * Math.random() : 0) : player.shotT || 0, k = (torch ? player.torchK : zap ? player.zapK : player.bowK) ?? 1;
    if (zap) { const g = heldGeometry(zapModel(k)); if (tools.zapper.geometry !== g) tools.zapper.geometry = g; zapPose(player, out, k, kick); return; }
    const L = torch || !(k > 0 && k < 1) ? NO_LOAD : loadHand(k), low = torch && k > 0 && k < 1 ? ease(Math.min(1, k / .2)) * (1 - ease(Math.max(0, (k - .82) / .18))) : L.low;
    // рывок: пока тянет, арбалет подаётся к себе и дрожит
    const heave = L.string * Math.sin(L.pull * Math.PI), shake = heave * .0035 * Math.sin(t * 46), seat = L.lay * Math.sin(L.push * Math.PI);
    cur[0].x -= .075 * low - shake; cur[0].y += .03 * kick + .022 * low - .012 * heave - .008 * seat; cur[0].z += .07 * kick - .1 * low + .03 * heave;
    cur[2].y += .16 * kick - .2 * low - .06 * heave; cur[2].x -= .34 * low; cur[1].x -= .16 * low; cur[1].z += .42 * low;
    if (out < .9) return;
    // точка на арбалете в камере: s — вдоль ложи, h — вверх, w — вбок (влево)
    _bz.copy(cur[2]).normalize(); _by.copy(cur[1]).addScaledVector(_bz, -cur[1].dot(_bz)).normalize(); _bx.crossVectors(_by, _bz);
    const at = (v, s, h, w) => v.copy(cur[0]).addScaledVector(_bz, s).addScaledVector(_by, h).addScaledVector(_bx, w);
    at(want[0], .15, -.005, .055);
    // пальцы вперёд и к ложе, ладонь вверх
    _y.copy(_bz).multiplyScalar(.55).addScaledVector(_bx, -.75).addScaledVector(_by, .35).normalize();
    _z.copy(_by).negate().addScaledVector(_y, _by.dot(_y)).normalize(); _x.crossVectors(_y, _z);
    wrot[0].setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    want[0].addScaledVector(_y, -.07).addScaledVector(_z, .03);
    wcurl[0] = .55; whook[0] = 0; inWorld[0] = false; bolt.visible = false;
    if (torch || !(k > 0 && k < 1)) return;
    // кулак над ложей: костяшки вперёд и вниз, пальцами зацепил тетиву
    const over = Math.max(L.string, L.lay, L.hip);
    if (over > 0) {
      _y.copy(_bz).multiplyScalar(.62).addScaledVector(_bx, -.62).addScaledVector(_by, -.3).normalize();
      _z.copy(_by).addScaledVector(_y, -_by.dot(_y)).normalize(); _x.crossVectors(_y, _z);
      _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
      wrot[0].slerp(_q, over);
      const nock = .194 - .222 * L.pull;
      if (L.string) { at(_v, nock + .012, .105, .004).addScaledVector(_y, -.105).addScaledVector(_z, .02); want[0].lerp(_v, L.string); wcurl[0] += (.8 - wcurl[0]) * L.string; }
      if (L.hip) { _v.set(-.2, -.52, -.24); want[0].lerp(_v, L.hip); }
      if (L.lay) { at(_v, .25 - .05 * L.push, .125 + .03 * (1 - L.push), .01).addScaledVector(_y, -.085).addScaledVector(_z, .022); want[0].lerp(_v, L.lay); wcurl[0] += (.62 - wcurl[0]) * L.lay; }
    }
    quickL = 1;
    bolt.visible = boltInHand(k); if (bolt.visible) bolt.geometry = heldGeometry('bolt_one');
    // болт в пальцах лежит вдоль ложи, остриём вперёд, в какую бы сторону ни повернулась кисть
    if (bolt.visible) {
      _qi.copy(wrot[0]).invert();
      bolt.quaternion.setFromUnitVectors(UP, _v.copy(_bz).applyQuaternion(_qi));
      bolt.position.set(.006, .098, -.03).addScaledVector(_v, -.09);   // держит за середину: хвост с перьями виден и ложится на тетиву
    }
  }
  // Автомат: наклонил к себе, левая вынимает пустой кристалл, приносит новый и досылает ладонью
  function zapPose(player, out, k, kick) {
    const L = k > 0 && k < 1 ? zapHand(k) : { low: 0, mag: 0, hip: 0, drop: 0 }, slap = L.low && k > .7 && k < .8 ? Math.sin((k - .7) / .1 * Math.PI) : 0;
    cur[0].x -= .06 * L.low; cur[0].y += .03 * kick + .035 * L.low + .014 * slap; cur[0].z += .07 * kick - .06 * L.low;
    cur[2].y += .16 * kick + .24 * L.low; cur[2].x -= .3 * L.low; cur[1].x -= .42 * L.low; cur[1].z += .2 * L.low;
    if (out < .9) return;
    _bz.copy(cur[2]).normalize(); _by.copy(cur[1]).addScaledVector(_bz, -cur[1].dot(_bz)).normalize(); _bx.crossVectors(_by, _bz);
    const at = (v, s, h, w) => v.copy(cur[0]).addScaledVector(_bz, s).addScaledVector(_by, h).addScaledVector(_bx, w);
    at(want[0], .15, -.005, .055);
    _y.copy(_bz).multiplyScalar(.55).addScaledVector(_bx, -.75).addScaledVector(_by, .35).normalize();
    _z.copy(_by).negate().addScaledVector(_y, _by.dot(_y)).normalize(); _x.crossVectors(_y, _z);
    wrot[0].setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    want[0].addScaledVector(_y, -.07).addScaledVector(_z, .03);
    wcurl[0] = .55; whook[0] = 0; inWorld[0] = false;
    if (!L.low) return;
    quickL = 1;
    // кристалл стоит в ладони, ладонь под ним; к гнезду подносит снизу
    const under = .06 * (k > .4 ? L.drop : k > .24 ? 1 : 0);
    if (L.mag) { at(_v, .122, -.045 - under, .012).addScaledVector(_y, -.075).addScaledVector(_z, .02); want[0].lerp(_v, L.mag); wcurl[0] += (.6 - wcurl[0]) * L.mag; }
    if (L.hip) { _v.set(-.2, -.52, -.24); want[0].lerp(_v, L.hip); }
    bolt.visible = clipInHand(k);
    if (bolt.visible) { bolt.geometry = heldGeometry('zap_clip'); _qi.copy(wrot[0]).invert(); bolt.quaternion.setFromUnitVectors(UP, _v.copy(_by).applyQuaternion(_qi)); bolt.position.set(0, .078, -.035).addScaledVector(_v, .02); }
  }
  let quickL = 0;
  const UP = new THREE.Vector3(0, 1, 0);
  // Левая рука на древке впереди правой, ладонь снизу. w — насколько уже взялась
  function shaftPose(w) {
    _x.copy(cur[1]).normalize();
    _y.set(.62, .62, -.1).addScaledVector(_x, -(_x.x * .62 + _x.y * .62 - _x.z * .1)).normalize(); _z.crossVectors(_x, _y);
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    _v.copy(GRIP).applyQuaternion(_q).negate().add(cur[0]).addScaledVector(_x, .2 - .1 * Math.max(0, Math.min(1, (-.45 - cur[0].z) / .19)));
    want[0].lerp(_v, w); wrot[0].slerp(_q, w); wcurl[0] += (1 - wcurl[0]) * w; whook[0] = 0; inWorld[0] = false; quickL = 1;
  }
  // Ключи движений: доля времени взмаха, хват, головка, лезвие. Удар приходится на 0.42 (SWING * 0.42).
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const REST = {
    axe: [V(.262, -.165, -.5), V(-.2, .93, -.31), V(-.66, -.02, -.75)],
    pickaxe: [V(.268, -.185, -.53), V(-.2, .92, -.34), V(-.74, -.05, -.67)],
    hammer: [V(.262, -.16, -.5), V(-.2, .93, -.31), V(-.66, -.05, -.75)],
    spear: [V(.262, -.175, -.45), V(-.27, .58, -.77), V(-.84, .1, -.5)],
    spyglass: [V(.25, -.17, -.46), V(-.3, .62, -.72), V(-.8, -.05, -.6)],
    rod: [V(.25, -.2, -.44), V(-.2, .42, -.88), V(-.1, .9, .42)],
    crossbow: [V(.17, -.235, -.36), V(-.03, 1, 0), V(-.1, .035, -1)],
    zapper: [V(.17, -.225, -.37), V(-.03, 1, 0), V(-.11, .04, -1)],
    flamer: [V(.18, -.24, -.38), V(-.03, 1, 0), V(-.12, .04, -1)],
    molotov: [V(.262, -.17, -.48), V(-.12, .97, -.2), V(-.66, -.02, -.75)],
    glider: [V(.27, -.19, -.54), V(-.3, .86, -.42), V(-.66, -.1, -.75)],
  };
  const AIM = [V(.2, -.205, -.4), V(-.2, .27, -.94), V(-.86, .35, -.2)];   // копьё наперевес, пока идёт драка
  const SWINGS = {
    // Кисть при ударе остаётся ниже головки: предплечье всегда приходит снизу, от плеча.
    // топор — наискось, справа сверху налево
    axe: [[.2, V(.32, .0, -.42), V(.4, .76, .5), V(-.4, .55, -.74)], [.42, V(.1, -.17, -.62), V(-.52, .5, -.7), V(-.66, -.4, -.64)],
      [.56, V(.09, -.185, -.61), V(-.55, .46, -.7), V(-.65, -.44, -.62)]],
    // кирка — из-за головы прямо вниз
    pickaxe: [[.2, V(.22, .05, -.38), V(.1, .6, .79), V(-.14, .8, -.58)], [.42, V(.14, -.19, -.62), V(-.2, .5, -.84), V(-.16, -.84, -.5)],
      [.56, V(.15, -.17, -.6), V(-.19, .56, -.8), V(-.18, -.8, -.55)]],
    // молоток — короткий удар от локтя
    hammer: [[.2, V(.26, -.06, -.43), V(.1, .87, .48), V(-.38, .46, -.8)], [.42, V(.15, -.18, -.6), V(-.22, .56, -.8), V(-.24, -.8, -.54)],
      [.54, V(.16, -.155, -.58), V(-.22, .64, -.74), V(-.26, -.72, -.62)]],
    // копьё — отвести и ткнуть
    spyglass: [[.2, V(.26, -.06, -.43), V(.1, .87, .48), V(-.38, .46, -.8)], [.42, V(.15, -.18, -.6), V(-.22, .56, -.8), V(-.24, -.8, -.54)],
      [.54, V(.16, -.155, -.58), V(-.22, .64, -.74), V(-.26, -.72, -.62)]],
    // удочка: закинуть из-за плеча; подсечь — рвануть вверх на себя
    rod: [[.2, V(.3, -.02, -.34), V(.12, .75, .65), V(-.1, .6, -.78)], [.42, V(.2, -.16, -.62), V(-.16, .16, -.97), V(-.1, .97, .16)],
      [.6, V(.22, -.18, -.56), V(-.18, .26, -.94), V(-.1, .95, .25)]],
    rodPull: [[.3, V(.24, -.05, -.36), V(-.1, .95, -.25), V(-.1, .25, .95)], [.6, V(.24, -.06, -.36), V(-.1, .97, -.15), V(-.1, .15, .97)]],
    // без болтов — толчок дугой
    crossbow: [[.2, V(.2, -.22, -.27), V(-.03, 1, 0), V(-.1, .1, -1)], [.42, V(.13, -.2, -.55), V(-.03, 1, .1), V(-.12, .05, -1)],
      [.55, V(.14, -.205, -.52), V(-.03, 1, .1), V(-.12, .05, -1)]],
    // бутылка: замах через плечо и бросок вперёд
    molotov: [[.2, V(.3, .02, -.34), V(.3, .75, .6), V(-.4, .55, -.74)], [.42, V(.14, -.08, -.66), V(-.2, .5, -.84), V(-.5, -.5, -.7)],
      [.7, V(.24, -.55, -.45), V(-.2, .6, -.7), V(-.5, -.5, -.7)]],
    // копьё — обеими руками: отвести к боку и всадить вперёд, остриё идёт в прицел; второй укол чуть снизу
    spear: [[.24, V(.235, -.2, -.2), V(-.2, .1, -.97), V(-.86, .4, -.1)], [.42, V(.1, -.145, -.64), V(-.125, .1, -.99), V(-.86, .4, -.1)],
      [.6, V(.105, -.15, -.62), V(-.13, .105, -.99), V(-.86, .4, -.1)]],
    spear2: [[.24, V(.215, -.27, -.2), V(-.17, .24, -.96), V(-.86, .4, -.1)], [.42, V(.09, -.135, -.64), V(-.11, .13, -.99), V(-.86, .4, -.1)],
      [.6, V(.095, -.14, -.62), V(-.115, .135, -.99), V(-.86, .4, -.1)]],
    // второй удар топором — сверху вниз
    axe2: [[.22, V(.25, .05, -.38), V(.14, .68, .72), V(-.2, .72, -.66)], [.42, V(.12, -.185, -.62), V(-.2, .48, -.85), V(-.28, -.84, -.46)],
      [.56, V(.125, -.18, -.6), V(-.2, .52, -.82), V(-.3, -.82, -.5)]],
  };
  SWINGS.flamer = SWINGS.zapper = SWINGS.crossbow; SWINGS.glider = SWINGS.hammer;
  // за спину: через плечо, головкой назад
  const BACK = [V(.3, -.03, -.42), V(.34, .8, .5), V(-.3, .55, -.76)], GONE = [V(.4, .3, .12), V(.25, -.1, .96), V(-.1, .98, .12)];
  const cur = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
  const ease = (k) => k * k * (3 - 2 * k);
  const blendTo = (a, b, k) => { for (let i = 0; i < 3; i++) cur[i].copy(a[i]).lerp(b[i], k); };

  return {
    hide() { on = false; },
    warm(draw) { draw(hs); },   // под экраном загрузки: собрать и один раз нарисовать шейдеры рук и вещей в них
    // где в мире точка p инструмента (кончик удочки): считаем по свежей камере, чтобы леска не отставала. null — рук не видно
    point(id, p, camera, out) {
      const g = tools[id];
      if (!on || !g?.visible) return null;
      const hand = H[1].hand;
      g.updateMatrix(); hand.updateMatrix();
      return out.copy(p).applyMatrix4(g.matrix).applyMatrix4(hand.matrix).applyQuaternion(camera.quaternion).add(camera.position);
    },
    // нарисовать руки поверх готового кадра
    render(renderer, camera) {
      if (!on) return;
      root.position.copy(camera.position); root.quaternion.copy(camera.quaternion);
      const ac = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      // В долине у луча и в экспедиции камера видит только свои слои (main.js: camera.layers.set(...)),
      // а руки лежат в слое 0 — без этого от первого лица там пропадали руки с инструментом.
      const mask = camera.layers.mask;
      camera.layers.mask = 1;
      renderer.render(hs, camera);
      camera.layers.mask = mask;
      renderer.autoClear = ac;
    },
    // вещь в правой руке от первого лица (стартовые находки, starter.js): своя модель с картой атласа;
    // для её материала в сцене рук — мягкий свет (у рук и инструментов свой шейдер, им он не мешает)
    addHeld(id, mesh) {
      if (!hs.userData.lit) { hs.userData.lit = true; hs.add(new THREE.AmbientLight(0xffffff, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.3); d.position.set(0.3, 1, 0.6); hs.add(d); }
      if (tools[id]) H[1].hand.remove(tools[id]);
      mesh.position.copy(PALM); mesh.quaternion.copy(itemQ); mesh.visible = false;
      H[1].hand.add(mesh); tools[id] = mesh;
    },
    update(dt, camera, player) {
      on = true;
      t += dt;
      hangT = player.climbing ? hangT + dt : 0;
      if (!player.climbing) lock[0] = lock[1] = null;
      if (player.look.color !== color) { color = player.look.color; mat.uniforms.uTint.value.set(color); }
      H[0].steel.visible = H[1].steel.visible = !!player.look.armor;
      H[0].hide.visible = H[1].hide.visible = wearIds(player.worn).some((id) => ARMOR[id].spot === 'body');
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1; // левая / правая
        if (player.ride) {
          vinePose(i, s, player);
        } else if (player.gliding) {
          strutPose(i, s, player);
        } else if (player.down && !player.swimming) {
          // шлёп: лапы болтаются перед глазами, машем ими в воздухе
          const a = t * (player.down.kind === 'back' ? 13 : 17) + i * 2.1;
          pose(i, (0.2 + 0.07 * Math.sin(a)) * s, -0.06 + 0.1 * Math.sin(a * 1.3), -0.42 + 0.06 * Math.cos(a), -0.5 + 0.5 * Math.sin(a), 0.3 * s, 0.5 * s * Math.cos(a), 0.05);
        } else if (player.sliding && player.grounded) {
          // едем на попе: лапы вверх
          const a = t * 6 + i * 1.4;
          pose(i, 0.28 * s, 0.02 + 0.03 * Math.sin(a), -0.45, -0.3, 0.2 * s, 0.35 * s, 0.05);
        } else if (player.mantle) {
          // перелезаем: ладони упираются в верх уступа, пальцы вперёд
          const k = Math.min(1, (player.mantle.t || 0) / (player.mantle.dur || 0.5));
          pose(i, 0.15 * s, -0.12 - 0.12 * k, -0.4 + 0.05 * k, -1.35, 0.15 * s, 0, 0.35);
        } else if (player.climbing && !(i && player.drawn)) {
          climbPose(i, s, player, camera);
          continue;
        } else if (player.swimming) {
          // брасс: ладони вперёд вместе, разводим в стороны и назад
          const a = t * 3.0, c = Math.cos(a), sn = Math.sin(a);
          const out = (1 - c) * 0.5;
          pose(i, (0.06 + 0.2 * out) * s, -0.2 + 0.03 * sn, -0.5 + 0.18 * out, -1.5, (0.3 + 0.8 * out) * s, 0, 0.1);
        } else if (!player.grounded) {
          // прыжок / падение: руки чуть вверх и в стороны, пальцы растопырены
          const up = Math.max(-1, Math.min(1, (player.vel ? player.vel.y : 0) / 8));
          const out = Math.min(1, Math.abs(up) + .25);
          pose(i, (.33 + out * .05) * s, -.2 + .1 * out + .025 * Math.sin(6 * t + i), -.47,
            -.5 - .3 * up, .2 * s, .12 * s, .04);
        } else {
          // На прогулке кисти опущены. На бегу руки по очереди вылетают снизу
          // вперёд, почти до линии взгляда, раскрытой ладонью. Вещь в правой руке
          // остаётся на виду и только качается в такт.
          const sp = Math.min(1, (player.speed || 0) / 8.6);
          const run = Math.max(0, Math.min(1, (sp - .3) / .55));
          const swing = Math.sin(player.gait + i * Math.PI);
          const fwd = run * (.5 + .5 * swing), top = fwd * fwd;
          const breath = Math.sin(t * 1.7 + i) * .004;
          if (i && player.drawn) {
            // позу вещи считаем ниже, вместе с ударом и убиранием
          } else {
            pose(i, (.33 - .075 * fwd - .02 * sp * swing) * s, -.4 + .27 * top + .02 * sp * swing + breath, -.3 - .24 * fwd,
              -1.35 + .8 * fwd, (.23 - .1 * fwd) * s, (.5 - .28 * fwd) * s, .42 - .34 * fwd);
          }
        }
      }
      for (const g of struts) g.visible = !!player.gliding;
      // Вещь в руке: стойка, удар, убрать за спину, достать.
      const id = player.drawn, out = id ? ease(player.drawK) : 0;
      if (id) held(id);
      for (const k in tools) tools[k].visible = k === id && player.drawK > .02;
      let quick = false, both = 0; quickL = 0; bolt.visible = false;
      boll.visible = false;
      if (player.pluck && !inWorld[0]) pluckPose(player.pluck, camera);
      const act = player.acts?.act, gest = act && GESTS[act.kind] && !player.pluck && !inWorld[0] ? act : null;
      if (id) {
        const sp = Math.min(1, (player.speed || 0) / 8.6) * (player.grounded ? 1 : .3), sw = Math.sin(player.gait + Math.PI) * sp;
        const lift = -.012 * Math.cos(player.gait * 2) * sp + Math.sin(t * 1.7) * .004 - .035 * (player.landT || 0) + (player.grounded ? 0 : .03);
        if (REST[id]) {
          blendTo(REST[id], REST[id], 0);
          const odd = player.acts?.flip % 2, keys = SWINGS[id === 'rod' && player.rodPull ? 'rodPull' : odd && SWINGS[id + '2'] ? id + '2' : id];
          if (player.swingT > 0) {
            quick = true;
            const f = 1 - player.swingT / SWING;
            let from = REST[id], t0 = 0;
            for (let n = 0; n <= keys.length; n++) {
              const [t1, ...to] = keys[n] || [1, ...REST[id]];
              if (f <= t1 || n === keys.length) {
                const q = Math.min(1, (f - t0) / (t1 - t0));
                blendTo(from, to, n === 1 ? q * q : ease(q)); // сам удар разгоняется к цели
                break;
              }
              from = to; t0 = t1;
            }
          } else {
            cur[0].x -= .02 * sw; cur[0].y += lift + .014 * sw; cur[0].z -= .03 * sw;
            cur[1].x += .07 * sw; cur[1].z -= .08 * sw;
          }
          if (id === 'crossbow' || id === 'flamer' || id === 'zapper') bowPose(player, out, id);
          if (id === 'spear') both = player.swingT > 0 ? 1 : player.acts?.guard > 0 && !player.pluck && !gest && player.grounded ? ease(Math.min(1, player.acts.guard * 2)) * Math.max(0, 1 - 1.6 * Math.max(0, sp - .35)) : 0;
          if (both > 0 && player.swingT <= 0) for (let n = 0; n < 3; n++) cur[n].lerp(AIM[n], both);
          if (id === 'rod' && player.rodBite) { cur[1].y += .035 * player.rodBite * Math.sin(t * 41) - .1 * player.rodBite; cur[0].y += .006 * player.rodBite * Math.sin(t * 37); }
          if (out < 1) {
            const back = 1 - out, a = Math.min(1, back * 2), b = Math.max(0, back * 2 - 1);
            for (let n = 0; n < 3; n++) cur[n].lerp(BACK[n], a).lerp(GONE[n], b);
          }
          if (id === 'molotov' && player.swingT > 0) { const f = 1 - player.swingT / SWING; if (f > .42 && f < .7) tools.molotov.visible = false; }   // улетела; снизу достаёт следующую
          holdTool(cur[0], cur[1], cur[2]);
          if (both > .02 && out > .9) shaftPose(both);
        } else {
          // мелочь лежит на раскрытой ладони; при «ударе» протягиваем её вперёд, убираем вниз, в сумку
          const f = player.swingT > 0 ? Math.sin(Math.PI * (1 - player.swingT / SWING)) : 0, down = 1 - out;
          quick = f > 0;
          _y.set(-.42, .12 - .3 * down, -.9).normalize(); _z.set(.12, -1, -.18); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z);
          wrot[1].setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
          want[1].set(.29 - .02 * sw, -.19 + lift + .06 * f - .4 * down, -.4 - .03 * sw - .14 * f + .15 * down);
          wcurl[1] = .12; whook[1] = 0; inWorld[1] = false;
        }
      } else if (player.swingT > 0 && !inWorld[1]) {
        // кулаки: правой, левой; вторая рука у подбородка
        quick = true; quickL = 1;
        const f = 1 - player.swingT / SWING, push = f < .2 ? -ease(f / .2) : f < .42 ? -1 + 2 * ((f - .2) / .22) ** 2 : 1 - ease((f - .42) / .58), go = Math.min(1, f / .12) * (1 - .75 * Math.max(0, (f - .7) / .3)), n = player.acts?.flip % 2 ? 0 : 1;
        for (const i of [0, 1]) {
          const d = i ? 1 : -1, k = i === n ? push : -.35;
          _bx.copy(want[i]); _qi.copy(wrot[i]);
          pose(i, (i === n ? .16 - .11 * Math.max(0, k) + .05 * Math.max(0, -k) : .19) * d, -.165 + .06 * k, -.42 - .24 * Math.max(0, k) + .1 * Math.max(0, -k), -1.25 + .1 * k, (.25 + .15 * k) * d, -.9 * d, 1);
          want[i].lerp(_bx, 1 - go); wrot[i].slerp(_qi, 1 - go);
        }
      } else if (player.acts?.guard > 0 && !player.drawn && player.grounded && !player.pluck && !gest && !inWorld[0] && !inWorld[1]) {
        // только что дрался: кулаки ещё подняты
        const w = ease(Math.min(1, player.acts.guard * 1.5)) * Math.max(0, 1 - 1.6 * Math.max(0, (player.speed || 0) / 8.6 - .35));
        for (const i of [0, 1]) { const d = i ? 1 : -1; _bx.copy(want[i]); _qi.copy(wrot[i]); pose(i, .19 * d, -.21 + .008 * Math.sin(t * 5 + i), -.42, -1.25, .25 * d, -.9 * d, 1); want[i].lerp(_bx, 1 - w); wrot[i].slerp(_qi, 1 - w); }
      }
      if (gest) { quickL = 1; quick = GESTS[gest.kind](gest, id) || quick; }
      else if (player.rummage && !inWorld[0]) rummagePose(id);
      snack.visible = !!gest && (gest.kind === 'eat' || gest.kind === 'drink') && gest.t < lasts(gest.kind) * .86;
      if (snack.visible) { if (snack.userData.id !== gest.tool) { snack.userData.id = gest.tool; snack.geometry = heldGeometry(gest.tool); } for (const k in tools) tools[k].visible = false; }
      if (player.shoveT > 0) {
        // толчок: обе ладони вперёд; на стене — одна, вторая держится, а с вещью в руке — левая
        quick = true;
        const f = 1 - player.shoveT / SHOVE_T, push = f < .25 ? -f / .25 : f < .45 ? -1 + 2 * ((f - .25) / .2) : 1 - (f - .45) / .55;
        const tool = player.drawn && !player.climbing;
        for (const i of player.climbing ? [player.shoveSide > 0 ? 0 : 1] : tool ? [0] : [0, 1]) pose(i, (.17 - .04 * push) * (i ? 1 : -1), -.16 + .05 * push, -.42 - .15 * push, -.75, i ? -.1 : .1, i ? -.2 : .2, .1);
      }
      const k = 1 - Math.exp(-dt * 17), kc = 1 - Math.exp(-dt * (player.ride || player.climbing ? 32 : 14));
      const kr = quick || (id && out < 1) ? 1 - Math.exp(-dt * 70) : k;
      _qi.copy(camera.quaternion).invert();
      for (let i = 0; i < 2; i++) {
        const h = H[i];
        if (inWorld[i]) {
          // в мире: плавно ведём точку на стене, потом переводим в систему камеры
          if (!h.wmode) {
            if (!h.init) { h.wpos.copy(wwant[i]); h.wq.copy(wwq[i]); h.init = true; }
            else { h.wpos.copy(h.pos).applyQuaternion(camera.quaternion).add(camera.position); h.wq.copy(camera.quaternion).multiply(h.q); }
            h.wmode = true;
          }
          // В движущейся системе петли инерция кистей не должна
          // оттягивать их назад при быстром скольжении.
          if (player.ride) {
            const blend = Math.min(1, player.ride.age / (.115 + .045 * i));
            h.wpos.copy(h.pos).applyQuaternion(camera.quaternion).add(camera.position).lerp(wwant[i], blend);
            h.wq.slerp(wwq[i], blend);
          } else {
            const contact = lock[i] && hangT > .14;
            h.wpos.lerp(wwant[i], contact ? 1 : 1 - Math.exp(-dt * 24));
            h.wq.slerp(wwq[i], k);
          }
          h.hand.position.copy(h.wpos).sub(camera.position).applyQuaternion(_qi);
          h.hand.quaternion.copy(_qi).multiply(h.wq);
          h.pos.copy(h.hand.position); h.q.copy(h.hand.quaternion);
        } else {
          h.wmode = false;
          if (!h.init) { h.pos.copy(want[i]); h.q.copy(wrot[i]); h.init = true; }
          const kh = i ? kr : player.pluck || quickL ? 1 - Math.exp(-dt * 34) : k;
          h.pos.lerp(want[i], kh); h.q.slerp(wrot[i], kh);
          h.hand.position.copy(h.pos); h.hand.quaternion.copy(h.q);
        }
        // рука не длиннее руки: если зацепка дальше (стена далеко, узкая щель, камера отъехала) —
        // кисть останавливается на вытянутой руке, а не тянется к стене «сосиской»
        _y.set(.27 * (i === 0 ? -1 : 1), -.43, .04);
        // на лиане руки подняты: плечи ниже кадра, предплечье уходит за его край, а не обрывается на виду
        if (player.ride && inWorld[i]) _y.set(.3 * (i === 0 ? -1 : 1), -.62, -.12);
        _x.copy(h.hand.position).sub(_y);
        const far = both > 0 && !i ? .9 : REACH;
        if (!player.ride && _x.length() > far) { h.hand.position.copy(_y).addScaledVector(_x.normalize(), far); h.pos.copy(h.hand.position); }
        h.c += (wcurl[i] - h.c) * kc; h.hook += (whook[i] - h.hook) * kc;
        h.shade.material.uniforms.uA.value = .5 * h.hook; h.shade.visible = h.hook > .02;
        // предплечье — от запястья к плечу (плечо чуть ниже и сбоку от глаз), где бы ни была кисть
        _v.copy(_y).sub(h.hand.position).applyQuaternion(_q.copy(h.hand.quaternion).invert());
        const al = Math.max(.5, _v.length());
        // запястье гнётся не сильнее, чем у человека: лишнее забирает поворот всего предплечья
        _v.normalize();
        const bend = _down.angleTo(_v);
        if (bend > BEND) { _x.crossVectors(_down, _v).normalize(); _v.copy(_down).applyAxisAngle(_x, BEND); }
        h.sleeve.quaternion.setFromUnitVectors(_down, _v);
        h.arm.scale.y = al;
        h.curl(h.c, h.hook);
      }
    },
  };
}
