import { cabinet, relics } from './relics.js';
import * as T from '../vendor/three.min.js';
import { RESINS } from './grove.js';

// Загружаем витрину только при первом открытии. Один контекст на все просмотры.
let viewer;
function makeViewer() {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(520, 360, false);
  const camera = new T.PerspectiveCamera(42, 520 / 360, 0.1, 100);
  camera.position.z = 4;
  const lab = cabinet();
  const canvas = renderer.domElement;
  const draw = () => renderer.render(lab.scene, camera);
  let x;
  canvas.onpointerdown = (e) => {
    x = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (x == null) return;
    lab.scene.rotation.y += (e.clientX - x) * 0.014;
    x = e.clientX;
    draw();
  };
  canvas.onlostpointercapture = () => {
    x = null;
  };
  return {
    canvas,
    show(i) {
      lab.show(i);
      lab.scene.rotation.y = 0;
      draw();
    },
  };
}

export function showResin(rows, album, back) {
  viewer ??= makeViewer();
  rows.innerHTML = `<section class="resinCase">
    <small>ДРЕВНЯЯ СМОЛА</small>
    <h2></h2><em></em><p></p>
    <div><button>Следующая находка</button><button>Назад</button></div>
  </section>`;
  const pane = rows.firstElementChild;
  pane.prepend(viewer.canvas);
  let index = Math.max(
    0,
    RESINS.findIndex((id) => album[id])
  );
  function render() {
    const [title, , desc] = relics[index];
    const found = album[RESINS[index]];
    pane.querySelector('h2').textContent = title;
    pane.querySelector('em').textContent = found ? 'Найдено × ' + found : 'Ещё не найдено';
    pane.querySelector('p').textContent = desc;
    viewer.show(index);
    rows.closest('dialog').scrollTop = 0;
  }
  const [next, prev] = pane.querySelectorAll('button');
  next.onclick = () => {
    index = (index + 1) % RESINS.length;
    render();
  };
  prev.onclick = back;
  render();
}
