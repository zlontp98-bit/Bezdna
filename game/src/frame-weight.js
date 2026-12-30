// Сколько вершин видеокарта считает за кадр и что их даёт. Для телефона это главная тяжесть, а renderer.info
// знает только треугольники. Считаем по-настоящему нарисованное: спрятанное и то, что за спиной, сюда не попадает.
export class FrameWeight {
  // kindOf(объект) — к чему он относится: «дома», «роща»…
  constructor(renderer, kindOf) {
    Object.assign(this, { kindOf, on: false }); this.reset();
    const draw = renderer.renderBufferDirect, me = this;
    renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      if (me.on) me.add(geometry, object, group);
      return draw.apply(this, arguments);
    };
  }
  reset() { this.verts = 0; this.calls = 0; this.kinds = {}; }
  // посчитать всё, что нарисует fn
  count(fn) { this.reset(); this.on = true; try { fn(); } finally { this.on = false; } return this; }
  add(g, o, group) {
    const n = weigh(g, o, group), k = this.kindOf(o);
    this.verts += n; this.calls++; this.kinds[k] = (this.kinds[k] || 0) + n;
  }
}
// Вершины одной модели. С указателями общие вершины считаются один раз; в пачке — столько раз, сколько в ней копий
export function weigh(g, o, group) {
  const p = g.attributes.position;
  if (!p) return 0;
  const drawn = Math.min(group ? group.count : Infinity, g.drawRange.count, g.index ? g.index.count : p.count);
  const copies = o?.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? (Number.isFinite(g.instanceCount) ? g.instanceCount : 1) : 1;
  return Math.min(p.count, drawn) * copies;
}
