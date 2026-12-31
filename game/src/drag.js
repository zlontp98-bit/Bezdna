// Перетаскивание предметов пальцем или мышью: рюкзак, быстрые слоты и сундук.
// Короткое касание сюда не попадает: оно остаётся обычным нажатием на ячейку.
import { iconHtml } from './inventory.js';

const START = 8; // px: пока палец сдвинулся меньше — это нажатие

function near(el, x, y, pad) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

// area  — где ловим касание;  host — куда вставить значок под пальцем;
// cells() — ячейки, над которыми можно отпустить;
// item(cell) — предмет ячейки { id, n } или null;  can(from, to) — можно ли положить;
// drop(from, to) — положить;  zones() и toss(from) — выбросить, если палец ушёл из всех зон.
export function bindDrag({ areas, host, cells, item, can = () => true, drop, zones, toss }) {
  let d = null, ended = -1e9;

  // Сначала читаем, где ячейки, потом двигаем значок: наоборот браузер каждый раз пересчитывал бы всю разметку.
  // Двигаем через transform: у значка свой маленький слой (.dragItem), и телефон его только сдвигает.
  // Через left/top значок попадал в прозрачный слой на весь экран, и тот рисовался заново на каждое движение пальца
  const place = (e) => {
    const cell = cells().find((c) => near(c, e.clientX, e.clientY, 3));
    const to = cell && cell !== d.cell && can(d.cell, cell) ? cell : null;
    if (to !== d.to) {
      d.to?.classList.remove('dropTo');
      to?.classList.add('dropTo');
      d.to = to;
    }
    d.out = !!toss && !cell && !zones().some((z) => near(z, e.clientX, e.clientY, 14));
    d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY - (e.pointerType === 'mouse' ? 0 : 30)}px)`; // палец не закрывает предмет
    d.ghost.classList.toggle('out', d.out);
  };
  // Палец шлёт движения чаще, чем меняется кадр: хватает одного, последнего, на кадр
  const follow = (e) => {
    if (!d.move) requestAnimationFrame(() => { const m = d?.move; if (m) { d.move = null; place(m); } });
    d.move = e;
  };
  const begin = (e) => {
    const g = (d.ghost = document.createElement('div'));
    g.className = 'dragItem';
    g.innerHTML = iconHtml(d.id) + '<b></b><i>Выбросить</i>';
    g.querySelector('b').textContent = d.n > 1 ? d.n : '';
    host.append(g);
    d.cell.classList.add('dragFrom');
    place(e);
  };
  const end = () => {
    d.ghost?.remove();
    d.cell.classList.remove('dragFrom');
    d.to?.classList.remove('dropTo');
    d = null;
  };

  for (const area of areas) area.addEventListener('pointerdown', (e) => {
    if (d || e.button > 0) return;
    const cell = cells().find((c) => c.contains(e.target)), it = cell && item(cell);
    if (it) d = { cell, id: it.id, n: it.n, pointer: e.pointerId, x: e.clientX, y: e.clientY, ghost: null, to: null, out: false };
  }, true);
  // без этого браузер считает быстрое перетаскивание «броском» прокрутки и съедает следующее нажатие
  for (const area of areas) area.addEventListener('touchmove', (e) => { if (d && e.cancelable) e.preventDefault(); }, { passive: false });
  addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.pointer) return;
    if (d.ghost) follow(e);
    else if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > START) begin(e);
  }, true);
  addEventListener('pointerup', (e) => {
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.ghost) { d = null; return; }
    e.stopPropagation(); // иначе ячейка примет это за нажатие
    ended = performance.now();
    const g = d;
    try { place(e); } finally { end(); }   // что бы ни случилось, палец свободен: иначе вещи больше не потащить
    const { cell, id, to, out } = g;
    if (item(cell)?.id !== id) return; // пока тащили, предмет исчез или окно закрылось
    if (to) drop(cell, to);
    else if (out) toss(cell);
  }, true);
  addEventListener('pointercancel', (e) => { if (d && e.pointerId === d.pointer) end(); }, true);
  // после перетаскивания браузер иногда присылает ещё и click
  addEventListener('click', (e) => {
    if (performance.now() - ended < 80) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}
