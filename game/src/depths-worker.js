import { useCaveTerrain } from './terrain.js';
import { generateUnderworld } from './underworld.js';
import { minePlan, mineParts, mineStats, CELL } from './cave.js';
import { sparseJob } from './minegen/sparse.js';

function sendUnderworld() {
  const underworld = generateUnderworld();
  const { FL, CE, RT, SOLID, shade, parts } = underworld;
  const buffers = [FL.buffer, CE.buffer, RT.buffer, shade.buffer, ...Object.values(SOLID).map((a) => a.buffer)];
  for (const { attrs, index } of parts) {
    for (const a of Object.values(attrs)) buffers.push(a.buffer);
    if (index) buffers.push(index.buffer);
  }
  postMessage({ underworld }, buffers);
}

self.onmessage = ({ data }) => {
  useCaveTerrain(data);
  sendUnderworld();
  const world = minePlan();
  const job = sparseJob(world, CELL);
  while (!job.step(300)) postMessage({ progress: job.progress() * .97 });
  const start = performance.now();
  const parts = [];
  const { sample, node, ...field } = job.G;
  // Все блоки поля ссылаются на один непрерывный буфер.
  const buffers = [field.kind.buffer];
  if (field.data.size) buffers.push(field.data.values().next().value.buffer);
  for (const part of mineParts(world, job)) {
    if (!part) continue;
    buffers.push(part.p.buffer, part.q.buffer, part.ab.buffer, part.ix.buffer);
    parts.push(part);
  }
  const stats = { ...mineStats(job), meshMs: Math.round(performance.now()-start) };
  postMessage({ mines: { parts, field, stats } }, buffers);
};
