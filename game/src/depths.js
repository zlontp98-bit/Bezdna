import { LITE } from './shaders.js';
import { caveTerrain } from './terrain.js';
import { buildUnderworld, UW } from './underworld.js';
import { fallbackMines, receiveMines, mineProgress } from './cave.js';

// Один воркер на обе локации. На телефонах не запускаем два тяжёлых
// генератора одновременно. WebView без модульных воркеров работает как раньше.
export function startDepths(scene) {
  let worker, timer;
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
  }
  function fallback(error) {
    stop();
    console.warn('Локальная генерация пещеры', error.message);
    fallbackMines();
    if (!UW.ready) buildUnderworld(scene);
  }
  function watchdog() {
    clearTimeout(timer);
    timer = setTimeout(() => fallback(new Error('Воркер не отвечает')), 60000);
  }
  try {
    const url = new URL('./depths-worker.js', import.meta.url);
    if (LITE) url.search = 'lite';
    worker = new Worker(url, {type:'module'});
    worker.onerror = worker.onmessageerror = fallback;
    worker.onmessage = ({ data }) => {
      watchdog();
      if (data.underworld) buildUnderworld(scene, data.underworld);
      else if (data.mines) { stop(); receiveMines(data.mines); }
      else mineProgress(data.progress);
    };
    worker.postMessage(caveTerrain());
    watchdog();
    return true;
  } catch (error) {
    fallback(error);
    return false;
  }
}
