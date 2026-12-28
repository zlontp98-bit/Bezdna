// Планер: прыгнул с высоты, ещё раз нажал прыжок — раскрыл и летишь туда, куда ведёт стик.
// Здесь только числа и шаг полёта: одни и те же для игрока и для ботов (player.js, bots/pilot.js).
export const GLIDE = {
  speed: 11, sink: 2.2,        // обычный полёт: 5 м вперёд на 1 м вниз
  fast: 16, dive: 5.5,         // бег в воздухе: быстрее, но круче вниз
  open: 4,                     // ниже этого над землёй не раскрывается, м
  turn: 1.5,                   // самый быстрый поворот, рад/с
  bank: 0.55,                  // крен в повороте, рад
  stall: 3.5,                  // упёрся и потерял скорость: проседает быстрее, м/с
  jump: 0.2,                   // столько секунд после прыжка ещё нельзя раскрыть, с
};
const TAU = Math.PI * 2;
export const turnTo = (d) => { d %= TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };

// Один шаг: скорость v, курс s.a и крен s.turn (−1…1). dir — куда ведёт стик (null — летим прямо)
export function glideStep(v, s, dt, dir, fast) {
  const G = GLIDE, want = dir === null ? 0 : Math.max(-1, Math.min(1, turnTo(dir - s.a) * 1.8));
  s.turn += (want - s.turn) * (1 - Math.exp(-dt * 4));
  s.t += dt;
  s.a = turnTo(s.a + s.turn * G.turn * dt);
  let h = Math.hypot(v.x, v.z);
  h += ((fast ? G.fast : G.speed) - h) * (1 - Math.exp(-dt * 1.1));
  v.x = Math.sin(s.a) * h; v.z = Math.cos(s.a) * h;
  const sink = h < 3.5 ? G.stall : (fast ? G.dive : G.sink) + 0.8 * Math.abs(s.turn);
  v.y += (-sink - v.y) * (1 - Math.exp(-dt * 3));
}
