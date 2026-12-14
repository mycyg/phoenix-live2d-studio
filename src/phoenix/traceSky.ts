import type { HemisphereLight, Scene } from 'three';
import { GradientEquirectTexture } from 'three-wavefront';

// Both tracers ignore HemisphereLight. Supply its radiance via a small environment
// map and leave the raster scene's original lighting intact between samples.
export function updateTraceSky(tracer: { updateEnvironment(): void }, scene: Scene, sky: HemisphereLight) {
  const map = new GradientEquirectTexture(64);
  map.exponent = 1;
  map.topColor.copy(sky.color).multiplyScalar(sky.intensity / Math.PI);
  map.bottomColor.copy(sky.groundColor).multiplyScalar(sky.intensity / Math.PI);
  map.update();
  const previous = scene.environment;
  scene.environment = map;
  try {
    tracer.updateEnvironment();
  } finally {
    scene.environment = previous;
    map.dispose();
  }
}
