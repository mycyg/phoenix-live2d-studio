import type { Camera, HemisphereLight, Scene, WebGLRenderer } from 'three';
import { GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer';

export function createTrace(renderer: WebGLRenderer, scene: Scene, camera: Camera, sky: HemisphereLight) {
  const gl = renderer.getContext();
  const previousError = renderer.debug.onShaderError;
  let shaderError = false;
  renderer.debug.onShaderError = (context, program, vertex, fragment) => {
    shaderError = true;
    console.error('Path tracing shader', context.getProgramInfoLog(program),
      context.getShaderInfoLog(vertex), context.getShaderInfoLog(fragment));
  };
  let tracer: WebGLPathTracer;
  function dispose() {
    renderer.debug.onShaderError = previousError;
    tracer?.dispose();
  }

  // The tracer ignores HemisphereLight. Supply its radiance via a small environment
  // map and leave the raster scene's original lighting intact between samples.
  function environment() {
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

  function updateCamera() {
    const { width, height } = renderer.domElement;
    tracer.renderScale = Math.min(1, Math.sqrt(1_100_000 / (width * height)));
    tracer.updateCamera();
  }

  function check() {
    const error = gl.getError();
    if (shaderError || gl.isContextLost() || error !== gl.NO_ERROR) {
      throw new Error('WebGL path tracing failed (' + error + ')');
    }
  }

  try {
    tracer = new WebGLPathTracer(renderer);
    tracer.minSamples = 1;
    tracer.fadeDuration = 0;
    tracer.tiles.set(2, 2);
    tracer.bounces = 3;
    tracer.filterGlossyFactor = .5;
    tracer.textureSize.set(1024, 1024);
    // setScene snapshots the current skinned vertices and builds the BVH once.
    tracer.setScene(scene, camera);
    environment();
    updateCamera();
    check();
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    updateCamera,
    lights() {
      scene.updateMatrixWorld();
      tracer.updateLights();
      environment();
    },
    shadows() { tracer.updateMaterials(); },
    sample() {
      tracer.renderSample();
      if (shaderError || tracer.samples <= 1) check();
      return Math.floor(tracer.samples);
    },
    dispose,
  };
}
