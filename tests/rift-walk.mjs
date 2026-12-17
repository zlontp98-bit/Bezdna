// Прогоняем игрока по точкам интереса. Между стартом и финишем меняются
// только стик, направление камеры и клавиша хвата. Телепортаций и правок st нет.
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {}; // картинки инструментов не нужны в Node
const T = await import('../game/vendor/three.min.js');
const { Player } = await import('../game/src/player.js');
const { groundAt } = await import('../game/src/solids.js');
const { setSideCave } = await import('../game/src/terrain.js');
const { makeRift, riftFloor, riftWater, RX } = await import('../game/src/minegen/rift.js');
setSideCave(riftFloor, riftWater);
export { makeRift };
export function walk(points, hz = 30) {
  const avatar = new Player(new T.Scene(), new T.Vector3(...points[0]), []);
  avatar.safe.fromArray(points[0]);
  avatar.respawn();
  const p = avatar.pos,
    dt = 1 / hz;
  let frames = 0,
    climbs = 0,
    drops = 0,
    climb = 0,
    low = 100,
    jumps = 0;
  let i = 1;
  for (; i < points.length; i++) {
    const [x, y, z] = points[i];
    let ticks = 0;
    for (; ticks < 18 * hz; ticks++) {
      const dx = x - p.x,
        dz = z - p.z;
      if (Math.hypot(dx, dz) < 1.25 && Math.abs(y - p.y) < 1.6 && avatar.grounded) break;
      const gr = avatar.grounded,
        up = avatar.climbing;
      const rest = gr && avatar.st < 45;
      const grip = gr && avatar.canGrab && avatar.speed < 1.6 && !rest;
      const len = Math.hypot(dx, dz) || 1;
      const ahead = (d) => groundAt(p.x + (d * dx) / len, p.z + (d * dz) / len, p.y) - p.y;
      const jump = gr && !rest && avatar.speed > 4 && ahead(0.6) < -2.5 && Math.abs(ahead(3.35)) < 1.3;
      if (jump) jumps++;
      avatar.update(dt, { mx: 0, my: rest ? 0 : 1, grab: grip, jump, sprint: false }, Math.atan2(-dx, -dz));
      if (!up && avatar.climbing) climbs++;
      if (gr && !avatar.grounded && !avatar.climbing && !avatar.mantle) drops++;
      low = Math.min(low, avatar.st);
      if (avatar.climbing) climb += dt;
      frames++;
      if (avatar.fell || avatar.landHurt > 0) break;
    }
    if (ticks >= 18 * hz || avatar.fell || avatar.landHurt > 0) break;
  }
  const pos = ([x, y, z]) => [x - RX, y, -z].map((x) => +x.toFixed(2));
  return {
    ok: i === points.length,
    climbs,
    drops,
    jumps,
    low: Math.floor(low),
    seconds: Math.round(frames * dt),
    climbing: Math.round(climb),
    hurt: avatar.landHurt,
    ...(i < points.length
      ? { i, at: pos(p.toArray()), goal: pos(points[i]), gr: avatar.grounded, face: avatar.climbing }
      : {}),
  };
}
if (process.argv[1]?.endsWith('/rift-walk.mjs')) {
  const w = makeRift(+(process.argv[2] || 3));
  for (const [i, path] of w.paths.entries()) {
    for (const rev of [false, true])
      console.log(i, rev ? '↑' : '↓', JSON.stringify(walk(rev ? path.slice().reverse() : path)));
  }
  w.dispose();
}
