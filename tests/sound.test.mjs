import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { clips } from '../game/src/audio-clips.js';
import { soundState, setVolume } from '../game/src/audio-engine.js';

test('Озвучка упакована без пересекающихся отрезков внутри каждой записи', () => {
  const outdoors = ['wind', 'deep', 'fall', 'stream', 'aura'];
  for (const key of ['foley', 'world', 'dawn']) {
    assert.ok(statSync(new URL('../game/assets/sound/' + key + '.mp3', import.meta.url)).size > 10000);
  }
  for (const key of outdoors) assert.equal(clips[key].length, 1);
  for (const isLoop of [false, true]) {
    const cuts = Object.keys(clips).filter(k => outdoors.includes(k) === isLoop)
      .flatMap(k => clips[k]).sort(([a],[b]) => a - b);
    let end = 0;
    for (const [offset, duration] of cuts) {
      assert.ok(offset >= end && duration > 0);
      end = offset + duration;
    }
  }
});

test('Шаги учитывают пол постройки, склоны и траву в долине', async () => {
  globalThis.location = {search: '', hash: ''};
  globalThis.Image = class {};
  const { groundSound } = await import('../game/src/sound.js');
  const { UW } = await import('../game/src/underworld.js');
  const { addBox } = await import('../game/src/solids.js');
  const p = {x: UW.CX + 80, z: UW.CZ, y: UW.Y0 + 2};
  assert.equal(groundSound(p, true), 'grass');
  assert.equal(groundSound({...p, x: UW.CX + 281, y: UW.Y0 + 40}, true), 'grit');
  const floor = addBox(p.x, p.z, 1, 1, 0, p.y, p.y - 0.2);
  for (const surface of ['wood', 'stone']) {
    floor.surface = surface;
    assert.equal(groundSound(p, true), surface);
  }
  for (const key of ['grass', 'wood', 'stone', 'grit', 'water']) {
    assert.equal(clips['step_' + key].length, 5);
  }
});

test('Громкость каналов независима и ограничена до запуска Web Audio', () => {
  const old = {...soundState.levels};
  setVolume('music', -1);
  setVolume('world', 130);
  setVolume('effects', NaN);
  assert.deepEqual(soundState.levels, {music: 0, world: 100, effects: old.effects});
  for (const [key, level] of Object.entries(old)) setVolume(key, level);
});
