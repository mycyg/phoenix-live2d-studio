import type { Camera, HemisphereLight, Scene, WebGLRenderer } from 'three';
import { DenoiseMaterial, GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer';

const tracePreviewSamples = 16;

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
  const denoise = new DenoiseMaterial({ sigma: 1.6, kSigma: 2, threshold: 1.1,
    premultipliedAlpha: gl.getContextAttributes()?.premultipliedAlpha ?? false });
  function dispose() {
    renderer.debug.onShaderError = previousError;
    tracer?.dispose();
    denoise.dispose();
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
    tracer.minSamples = tracePreviewSamples;
    tracer.fadeDuration = 0;
    tracer.tiles.set(2, 2);
    tracer.bounces = 3;
    tracer.filterGlossyFactor = .5;
    tracer.textureSize.set(1024, 1024);
    const blit = tracer.renderToCanvasCallback;
    tracer.renderToCanvasCallback = (target, output, quad) => {
      // Filter the displayed radiance, not the running accumulation. Reduce
      // the filter as the image converges, so feather and hair details return.
      denoise.map = target.texture;
      const strength = Math.pow(tracePreviewSamples / Math.max(tracePreviewSamples, tracer.samples), 1.2);
      denoise.sigma = .85 + .75 * strength;
      denoise.threshold = .14 + .96 * strength;
      const material = quad.material;
      quad.material = denoise;
      try {
        blit(target, output, quad);
      } finally {
        quad.material = material;
      }
    };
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
      return tracer.samples >= tracePreviewSamples ? Math.floor(tracer.samples) : 0;
    },
    dispose,
  };
}
