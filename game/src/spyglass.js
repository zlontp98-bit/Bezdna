// Подзорная труба: каждое нажатие — следующая ступень приближения, после последней труба опускается.
// Камера берёт отсюда угол обзора, скорость поворота и то, насколько унять качку (main.js).
export const ZOOMS = [4, 8];
const FAST = 9;   // как быстро доезжает приближение

export class Spyglass {
  constructor() { this.level = 0; this.zoom = 1; }
  get on() { return this.level > 0; }
  // глаз уже у трубы: рисуем круг, а руки прячем
  get inside() { return this.on && this.zoom > 1.6; }
  get hint() {
    if (!this.on) return 'Посмотреть в трубу';
    const next = ZOOMS[this.level];
    return `×${ZOOMS[this.level - 1]} · ещё раз: ${next ? '×' + next : 'убрать'}`;
  }
  press() { this.level = (this.level + 1) % (ZOOMS.length + 1); }
  // can — труба в руке и герой может в неё смотреть.
  update(dt, can) {
    if (!can) this.level = 0;
    const want = this.on ? ZOOMS[this.level - 1] : 1;
    this.zoom += (want - this.zoom) * (1 - Math.exp(-dt * FAST));
    if (!this.on && this.zoom < 1.6) this.zoom = 1;   // опустил — сразу обычный взгляд
  }
  // угол обзора в градусах: увеличение честное, предмет на экране ровно в zoom раз больше
  fov(base) { return this.zoom === 1 ? base : 2 * Math.atan(Math.tan(base * Math.PI / 360) / this.zoom) * 180 / Math.PI; }
}
