import { PointLight } from '../vendor/three.min.js';

// One reusable world-space light for the most recently thrown stone.
// All positions passed to this module must be in world coordinates.
export function createGlowPebbleLight(scene, { intensity = 95, distance = 14, hold = 25, fade = 5 } = {}) {
  const light = new PointLight(0xc3eeff, 0, distance, 2);
  light.name = 'GlowPebbleLight';
  light.castShadow = false;
  scene.add(light);
  let attachedTo = null;
  let restingTime = 0;
  let resting = false;

  function launch(mesh) {
    attachedTo = mesh;
    restingTime = 0;
    resting = false;
    mesh.getWorldPosition(light.position);
    light.intensity = intensity;
  }

  function land(mesh, worldContact, worldNormal) {
    if (mesh !== attachedTo) return;
    attachedTo = null;
    light.position.copy(worldContact).addScaledVector(worldNormal, 0.18);
    resting = true;
    restingTime = 0;
  }

  function update(seconds) {
    if (attachedTo) {
      attachedTo.getWorldPosition(light.position);
    } else if (resting) {
      restingTime += Math.max(0, seconds);
      const fraction = Math.min(1, Math.max(0, (restingTime - hold) / Math.max(0.001, fade)));
      light.intensity = intensity * (1 - fraction * fraction * (3 - 2 * fraction));
      if (fraction === 1) resting = false;
    }
  }

  function clear() {
    attachedTo = null;
    resting = false;
    light.intensity = 0;
  }

  function dispose() {
    clear();
    scene.remove(light);
    light.dispose?.();
  }

  return { light, launch, land, update, clear, dispose };
}
