import { build } from './station-build.js';
// Станция лепится в стороне от игры; готовые куски уходят по одному
self.onmessage = () => { for (const part of build()) postMessage(part, [part.glows.buffer, ...part.meshes.flatMap((m) => Object.values(m).map((a) => a.buffer))]); postMessage(null); };
