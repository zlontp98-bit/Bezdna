import { build as station } from './station-build.js';
import { build as crypt } from './crypt-build.js';
// Метро и данж у луча лепятся в стороне от игры; готовые куски уходят по одному
self.onmessage = ({ data }) => { for (const part of (data === 'crypt' ? crypt : station)()) postMessage(part, [part.glows.buffer, ...part.meshes.flatMap((m) => Object.values(m).map((a) => a.buffer))]); postMessage(null); };
