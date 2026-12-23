import * as THREE from '../vendor/three.min.js';
import { gripPoint } from './grove.js';
import { rockAt } from './solids.js';
import { heightAt, terrainAt } from './terrain.js';
import { toolMesh, TOOL_IDS } from './toolvox.js';

// Руки героя от первого лица: кисти-варежки цвета героя — ладонь, четыре пальца, большой палец, предплечье.
// Рисуются отдельным проходом после всего мира (своя сцена, буфер глубины очищен), поэтому всегда поверх:
// не уходят под небо, воду, туман и стену, к которой прижат герой.
// Движения разные: подъём (рука тянется вверх и хватает, другая подтягивает), спуск (рука ищет опору внизу),
// вбок (перехват в сторону), вис, перелезание (ладони упираются в верх), шаг, бег, прыжок, плавание, удар.

// Геометрия с «запечённым» светом в цветах вершин: в сцене рук нет ламп
function lit(geo, shade = 1) {
  geo = geo.toNonIndexed();
  const N = geo.attributes.normal.array, n = geo.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const l = shade * (0.6 + 0.4 * Math.max(0, N[i * 3 + 1] * 0.75 + N[i * 3 + 2] * 0.45 - N[i * 3] * 0.15));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = l;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 4, 8);

// Кисть в своей системе: запястье в (0,0,0), пальцы вдоль +y, ладонь смотрит в −z (от камеры — к стене)
function buildHand(mat, side) {
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(lit(new THREE.SphereGeometry(1, 16, 12).scale(0.048, 0.056, 0.027).translate(0, 0.048, 0)), mat);
  hand.add(palm);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const x = (-0.03 + i * 0.02) * side, len = i === 0 || i === 3 ? 0.03 : 0.037;
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.092, -0.004);
    const seg = new THREE.Mesh(lit(capsule(0.0125, len).translate(0, len / 2 + 0.006, 0)), mat);
    pivot.add(seg);
    // второй сустав — чтобы пальцы сгибались крючком, а не палкой
    const tip = new THREE.Group(); tip.position.set(0, len + 0.012, 0);
    tip.add(new THREE.Mesh(lit(capsule(0.0115, len * 0.7).translate(0, len * 0.35 + 0.005, 0)), mat));
    pivot.add(tip);
    hand.add(pivot);
    fingers.push([pivot, tip]);
  }
  const thumb = new THREE.Group();
  thumb.position.set(-0.045 * side, 0.03, -0.008);
  thumb.rotation.z = 0.9 * side;
  thumb.add(new THREE.Mesh(lit(capsule(0.014, 0.036).translate(0, 0.026, 0)), mat));
  hand.add(thumb);
  // манжета рукава — тёмное кольцо на запястье, чтобы кисть читалась отдельно от руки
  const cuff = new THREE.Mesh(lit(new THREE.CylinderGeometry(0.036, 0.04, 0.035, 14).translate(0, -0.012, 0), 0.62), mat);
  hand.add(cuff);
  // предплечье и плечо уходят вниз-назад за край кадра
  // длина 1: каждый кадр тянем его от запястья к плечу (см. update)
  const arm = new THREE.Mesh(lit(new THREE.CylinderGeometry(0.03, 0.042, 1, 10).translate(0, -0.5, 0), 0.92), mat);
  hand.add(arm);
  // закруглённый локоть: на лиане плечо не рисуем, предплечье висит в кадре целиком
  const elbow = new THREE.Mesh(lit(new THREE.SphereGeometry(0.0428, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0.92), mat);
  hand.add(elbow);
  return { hand, fingers, thumb, arm, cuff, elbow };
}

// Инструменты в правой руке от первого лица — рисунки из инвентаря, сложенные из кубиков (toolvox.js).
// Свой материал: у рук он окрашен в цвет героя, а дерево и сталь должны остаться собой; свет запечён в цвет граней.
function buildTools() {
  // toneMapped: false — иначе кинематографичное сжатие цвета делает рисунок блёклым, не таким, как в меню
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
  const shade = (x, y, z) => 0.94 + 0.12 * Math.max(0, y * 0.75 + z * 0.45 - x * 0.15) - (x * x > 0.5 ? 0.1 : 0);
  const out = {};
  for (const id of TOOL_IDS) { const m = toolMesh(id, mat, shade); m.visible = false; out[id] = m; }
  return out;
}

export function buildHands() {
  const hs = new THREE.Scene();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const root = new THREE.Group();
  hs.add(root);
  // При взгляде вниз с лианы видны ботинки. Точка привязки — тело, а не экран.
  const boots = new THREE.Group();
  const leather = new THREE.MeshBasicMaterial({ color: 0x7d4230, vertexColors: true });
  const trim = new THREE.MeshBasicMaterial({ color: 0xffb647, vertexColors: true });
  const toe = lit(new THREE.SphereGeometry(1, 12, 8).scale(.121, .106, .18).translate(0, -.052, .07));
  const band = lit(new THREE.CylinderGeometry(.102, .11, .047, 12).translate(0, .04, 0));
  const ankle = lit(capsule(.076, .175).translate(0, .128, 0));
  for (const s of [-1, 1]) {
    const boot = new THREE.Mesh(toe, leather);
    boot.add(new THREE.Mesh(band, trim), new THREE.Mesh(ankle, mat));
    boot.rotation.set(-.81, -.14 * s, 0);
    boots.add(boot);
  }
  hs.add(boots);
  const H = [buildHand(mat, -1), buildHand(mat, 1)], REACH = 0.66;
  for (const h of H) { h.hand.traverse((o) => { o.frustumCulled = false; }); root.add(h.hand); h.curl = 0.5; h.pos = new THREE.Vector3(); h.rot = new THREE.Vector3(); h.init = false; h.wpos = new THREE.Vector3(); h.wq = new THREE.Quaternion(); h.wmode = false; }
  // инструмент сидит в правом кулаке; его наклон подобран так, чтобы в обычной стойке он торчал вверх и чуть вперёд
  const tools = buildTools();
  const CHOP_TWIST = 1.0;
  const restQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.25, 0.12, 0.3));
  const aim = { axe: [-0.14, 0.88, -0.45], pickaxe: [-0.14, 0.88, -0.45], hammer: [-0.14, 0.88, -0.45], spear: [-0.06, 0.5, -0.86] };
  for (const id in tools) {
    const g = tools[id];
    const d = new THREE.Vector3(...aim[id]).normalize().applyQuaternion(restQ.clone().invert());
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    if (id === 'axe') {
      // лезвие (на значке оно справа, +x) сначала ставим вперёд-наружу по стойке, а потом доворачиваем вокруг
      // рукояти (CHOP_TWIST), чтобы при взмахе вниз по дереву било лезвие, а не плоская сторона.
      // Подобрано замером: лезвие ~15° от направления удара — бьёт остриём, а краешек рисунка ещё виден
      const fwd = new THREE.Vector3(0.7, 0, -0.7).applyQuaternion(restQ.clone().invert());
      fwd.addScaledVector(d, -fwd.dot(d)).normalize();
      const xl = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
      const ang = Math.atan2(new THREE.Vector3().crossVectors(xl, fwd).dot(d), xl.dot(fwd));
      g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(d, ang + CHOP_TWIST));
    }
    g.position.set(0, 0.05, -0.02);
    g.scale.setScalar(0.85); // от первого лица инструмент ближе к глазам — чуть меньше, чтобы не закрывал экран
    H[1].hand.add(g);
  }
  let t = 0, hangT = 0, drawDelay = 0, color = -1, on = false;
  const small = new Set();   // мелкие вещи в ладони: руку держим выше, чтобы вещь было видно над панелью внизу
  const want = [new THREE.Vector3(), new THREE.Vector3()], wrot = [new THREE.Vector3(), new THREE.Vector3()], wcurl = [0, 0];
  const pose = (i, x, y, z, rx, ry, rz, curl) => { want[i].set(x, y, z); wrot[i].set(rx, ry, rz); wcurl[i] = curl; inWorld[i] = false; };
  const inWorld = [false, false], wwant = [new THREE.Vector3(), new THREE.Vector3()], wwq = [new THREE.Quaternion(), new THREE.Quaternion()];
  const lock = [null, null], _w = new THREE.Vector4();
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
  const _down = new THREE.Vector3(0, -1, 0), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  // Лазание: руки держатся за саму стену (в мире), а не за камеру — отвёл взгляд, а они остались на камне.
  // Держащая рука стоит на месте, пока тело ползёт; тянущаяся — переносится на новую зацепку.
  function climbPose(i, s, player) {
    const f = player.face;
    let nx, nz;
    if (f) { nx = f.nx; nz = f.nz; }
    else if (player.n && Math.hypot(player.n.x, player.n.z) > 1e-3) { nx = player.n.x; nz = player.n.z; }
    else { nx = -Math.sin(player.facing || 0); nz = -Math.cos(player.facing || 0); }
    const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
    const rx = nz, rz = -nx; // вправо вдоль стены (смотрим в стену)
    const mx = player.climbMx || 0, my = player.climbMy || 0, amt = player.climbAmt || 0;
    // Полшага в контакте, полшага в переносе. Пока ладонь наверху,
    // персонаж успевает подтянуться к ней примерно на полметра.
    const ph = player.climbPhase * 1.65 + i * Math.PI;
    const reach = Math.max(0, Math.sin(ph)) * Math.min(1, amt * 4);
    const stride = -Math.cos(ph) * (my < -.3 ? -1 : 1);
    const sideStep = Math.abs(mx) > Math.abs(my);
    let side = .235 * s + (sideStep ? Math.sign(mx) * .19 * stride : s * .045 * reach);
    let up = -.009 + (sideStep ? .07 * reach : .213 * stride * Math.sign(my));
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
    for (let q = 0; q < 1.2; q += 0.04) {
      const qx = bx - nx * q, qz = bz - nz * q;
      if (rockAt(qx, qz, by + 0.05) || terrainAt(qx, qz, by + 0.05) > by + 0.05) { d = q; break; }
    }
    const lift = 0.105 * Math.max(reach, feel); // тянущаяся рука чуть отходит от камня
    _v.set(bx - nx * (d - 0.035 - lift), by, bz - nz * (d - 0.035 - lift));
    // держащая рука не едет вместе с телом: стоит на месте, пока не потянется снова
    if (reach < .04 && feel < .05) {
      if (!lock[i]) lock[i] = _v.clone();
      else if (lock[i].distanceToSquared(_v) > .14) lock[i].copy(_v);
      _v.copy(lock[i]);
    } else lock[i] = null;
    wwant[i].copy(_v);
    // пальцы вверх и чуть к стене, ладонь — к стене (рука в своей системе смотрит ладонью в −z)
    _y.set(-nx * .2 - rx * s * .25, 1, -nz * .2 - rz * s * .25).normalize();
    _z.set(nx, 0, nz); _z.addScaledVector(_y, -_z.dot(_y)).normalize();
    _x.crossVectors(_y, _z);
    _m.makeBasis(_x, _y, _z);
    wwq[i].setFromRotationMatrix(_m);
    _q.setFromAxisAngle(_y, -0.15 * s); wwq[i].premultiply(_q);
    wcurl[i] = .08 + .66 * (1 - Math.min(1, 1.65 * Math.max(reach, feel)));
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
    wwant[i].addScaledVector(_y, -.088).addScaledVector(_z, .034);
    wcurl[i] = Math.min(1, Math.max(.05, (age - .055 - .035 * i) * 13));
    inWorld[i] = true;
  }

  // Ботинки принадлежат телу, а не экрану: на бегу носки по очереди вылетают вперёд,
  // в прыжке и на лиане обе ноги впереди и болтаются.
  const foot = [new THREE.Vector4(), new THREE.Vector4()];
  let bootK = 0;
  function stepBoots(dt, player) {
    const r = player.ride, air = !player.grounded && !r;
    const run = Math.min(1, Math.max(0, ((player.speed || 0) - 2.2) / 5));
    const show = r ? 1 : player.climbing || player.swimming || player.mantle || player.down || player.sliding ? 0 : air ? 1 : run;
    bootK += (show - bootK) * (1 - Math.exp(-dt * (show ? 12 : 20)));
    boots.visible = bootK > .03;
    if (!boots.visible) return;
    boots.position.copy(player.viewPos);
    boots.rotation.y = player.facing;
    const k = 1 - Math.exp(-dt * 22);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, q = foot[i];
      if (r) {
        const go = Math.min(1, Math.abs(r.speed) * .14);
        const kick = s * Math.sin(5.3 * r.age) * (.25 + .75 * go) + .3 * Math.sin(2.1 * r.age + i);
        _w.set(.19 * s - .3 * r.swing, .3 + .075 * kick - .02 * r.bounce, .56 + .12 * kick + .016 * r.speed, -.95 - .25 * kick);
      } else if (air) {
        const v = Math.max(-1, Math.min(1, player.vel.y / 9));
        _w.set(.17 * s, .3 + .06 * v + .03 * s, .62 - .1 * v + .07 * s * Math.sin(t * 5), -.75);
      } else {
        // правая нога идёт вместе с левой рукой
        const a = player.gait + (i ? 0 : Math.PI), sw = Math.sin(a);
        const up = Math.max(0, sw);
        _w.set(.13 * s, .02 + .56 * up * up, .14 + .72 * sw, -.35 - .6 * up);
      }
      if (bootK < .1) q.copy(_w); else q.lerp(_w, k);
      boots.children[i].position.set(q.x, q.y - .5 * (1 - bootK), q.z);
      boots.children[i].rotation.set(q.w, -.14 * s, 0);
    }
  }

  return {
    hide() { on = false; },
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
    // для её материала в сцене рук — мягкий свет (руки и инструменты освещены «запечённым» цветом, им он не мешает)
    addHeld(id, mesh) {
      if (!hs.userData.lit) { hs.userData.lit = true; hs.add(new THREE.AmbientLight(0xffffff, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.3); d.position.set(0.3, 1, 0.6); hs.add(d); }
      mesh.position.set(-0.01, 0.125, -0.045); mesh.rotation.set(-0.9, 0.3, 0.2); mesh.visible = false;
      H[1].hand.add(mesh); tools[id] = mesh; small.add(id);
    },
    update(dt, camera, player) {
      on = true;
      t += dt;
      hangT = player.climbing ? hangT + dt : 0;
      stepBoots(dt, player);
      if (!player.climbing) lock[0] = lock[1] = null;
      if (player.look.color !== color) { color = player.look.color; mat.color.set(color); }
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1; // левая / правая
        if (player.ride) {
          vinePose(i, s, player);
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
        } else if (player.climbing) {
          climbPose(i, s, player);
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
          if (i && tools[player.held]) {
            const bounce = Math.cos(player.gait * 2);
            pose(i, .225 - .026 * swing * sp, -.222 + breath - .02 * bounce * sp + .018 * swing * sp, -.43 - .045 * swing * sp,
              -1.25 + .12 * swing * sp, .12, .3 + .1 * swing * sp, .95);
          } else {
            pose(i, (.33 - .075 * fwd - .02 * sp * swing) * s, -.4 + .27 * top + .02 * sp * swing + breath, -.3 - .24 * fwd,
              -1.35 + .8 * fwd, (.23 - .1 * fwd) * s, (.5 - .28 * fwd) * s, .42 - .34 * fwd);
          }
        }
      }
      // инструмент в руке виден, пока обе руки не заняты лазанием, перелезанием или плаванием
      drawDelay = player.ride || player.climbing || player.mantle || player.swimming ? .16 : Math.max(0, drawDelay - dt);
      const free = drawDelay === 0;
      for (const id in tools) tools[id].visible = free && player.held === id;
      if (free && tools[player.held] && !inWorld[1]) wcurl[1] = Math.max(wcurl[1], 0.95); // кулак сжат на рукояти
      if (free && small.has(player.held) && !inWorld[1] && player.grounded) { want[1].x -= 0.06; want[1].y += 0.11; want[1].z += 0.04; wrot[1].x += 0.35; wcurl[1] = 0.6; }   // показываем вещь в ладони
      if (free && player.swingT > 0) { // взмах инструментом: правая рука вверх и резко вниз
        const k = 1 - player.swingT / 0.42;
        const y = k < 0.35 ? -0.2 + 0.28 * (k / 0.35) : 0.08 - 0.38 * Math.min(1, (k - 0.35) / 0.3);
        pose(1, 0.15, y, -0.46, -1.0 + (k < 0.35 ? 0.6 : -0.4), -0.1, -0.3, 1);
      }
      const k = 1 - Math.exp(-dt * 17), kc = 1 - Math.exp(-dt * (player.ride || player.climbing ? 32 : 14));
      _qi.copy(camera.quaternion).invert();
      for (let i = 0; i < 2; i++) {
        const h = H[i];
        if (inWorld[i]) {
          // в мире: плавно ведём точку на стене, потом переводим в систему камеры
          if (!h.wmode) {
            if (!h.init) { h.wpos.copy(wwant[i]); h.wq.copy(wwq[i]); h.init = true; }
            else { h.wpos.copy(h.pos).applyQuaternion(camera.quaternion).add(camera.position); h.wq.copy(camera.quaternion).multiply(_q.setFromEuler(_e.set(h.rot.x, h.rot.y, h.rot.z))); }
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
          h.pos.copy(h.hand.position); _e.setFromQuaternion(h.hand.quaternion); h.rot.set(_e.x, _e.y, _e.z);
        } else {
          h.wmode = false;
          if (!h.init) { h.pos.copy(want[i]); h.rot.copy(wrot[i]); h.init = true; }
          h.pos.lerp(want[i], k); h.rot.lerp(wrot[i], k);
          h.hand.position.copy(h.pos); h.hand.rotation.set(h.rot.x, h.rot.y, h.rot.z);
        }
        // рука не длиннее руки: если зацепка дальше (стена далеко, узкая щель, камера отъехала) —
        // кисть останавливается на вытянутой руке, а не тянется к стене «сосиской»
        _y.set(.2 * (i === 0 ? -1 : 1), -.34, .02);
        // на лиане видно предплечье от кулака до локтя: оно висит вниз и чуть наружу
        if (player.ride) {
          _x.set((i ? 1 : -1) * -player.ride.dz * .1, -.33, (i ? 1 : -1) * player.ride.dx * .1);
          _x.x -= player.ride.dx * .05; _x.z -= player.ride.dz * .05;
          _y.copy(_x.applyQuaternion(_qi)).add(h.hand.position);
        }
        _x.copy(h.hand.position).sub(_y);
        if (!player.ride && _x.length() > REACH) { h.hand.position.copy(_y).addScaledVector(_x.normalize(), REACH); h.pos.copy(h.hand.position); }
        h.curl += (wcurl[i] - h.curl) * kc;
        // предплечье — от запястья к плечу (плечо чуть ниже и сбоку от глаз), где бы ни была кисть
        _v.copy(_y).sub(h.hand.position).applyQuaternion(_q.copy(h.hand.quaternion).invert());
        const al = _v.length();
        h.arm.quaternion.setFromUnitVectors(_down, _v.normalize());
        h.arm.scale.set(1, Math.max(0.2, al), 1);
        h.cuff.quaternion.copy(h.arm.quaternion);
        h.elbow.visible = !!player.ride;
        h.elbow.position.copy(_v).multiplyScalar(al);
        h.elbow.quaternion.copy(h.arm.quaternion);
        // пальцы сгибаются к ладони (к −z): два сустава
        h.fingers.forEach(([p, tip], j) => { const c = h.curl * (0.9 + j * 0.05); p.rotation.x = -c * 1.2; tip.rotation.x = -c * 1.4; });
        h.thumb.rotation.x = -h.curl * (player.ride ? 1.47 : .8);
        h.thumb.rotation.z = (.9 - (player.ride ? .62 * h.curl : 0)) * (i ? 1 : -1);
      }
    },
  };
}
