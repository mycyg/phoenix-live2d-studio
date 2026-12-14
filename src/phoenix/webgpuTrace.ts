import type { BufferAttribute, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { WebGPUBackend, WebGPURenderer, type ReadbackBuffer } from 'three/webgpu';
import { WebGPUPathTracer } from 'three-wavefront/webgpu';
import { updateTraceSky } from './traceSky';

// The r187 backend exposes its GPUDevice at runtime, but omits it from its declarations.
interface TraceDevice {
  limits: { maxTextureDimension2D: number; maxStorageBufferBindingSize: number; maxBufferSize: number };
  lost: Promise<{ message: string }>;
}

export async function createWebGPUTrace(
  raster: WebGLRenderer, scene: Scene, camera: OrthographicCamera, sky: HemisphereLight,
  signal: AbortSignal, fail: (error: unknown) => void,
) {
  const renderer = new WebGPURenderer({ alpha: true });
  renderer.toneMapping = raster.toneMapping;
  renderer.toneMappingExposure = raster.toneMappingExposure;
  renderer.onError = fail;
  const canvas = renderer.domElement;
  canvas.className = 'phoenix-wavefront';
  canvas.setAttribute('aria-hidden', 'true');
  // The tracer changes projection conventions. Keep the WebGL depth pass and orbit controls in GL space.
  const eye = camera.clone();
  let tracer: WebGPUPathTracer;
  let samples = 0;
  let complete = false;
  function dispose() {
    canvas.remove();
    tracer?.dispose();
    void renderer.dispose().catch(error => console.warn('Phoenix WebGPU cleanup', error));
  }

  try {
    await renderer.init();
    signal.throwIfAborted();
    // Three can resolve init() with its raster fallback, which cannot dispatch wavefront kernels.
    if (!(renderer.backend instanceof WebGPUBackend)) throw new Error('WebGPU backend unavailable');
    const { device } = renderer.backend as WebGPUBackend & { device: TraceDevice };
    void device.lost.then(info => fail(new Error(info.message || 'WebGPU device lost')));

    // In 0.0.31 both the wavefront scheduler and the progress reporter await the same
    // counter read without a rejection handler. Device loss cancels an in-flight mapAsync.
    const read = renderer.getArrayBufferAsync.bind(renderer);
    renderer.getArrayBufferAsync = (async (attribute: BufferAttribute, target?: ReadbackBuffer | ArrayBuffer | null,
      offset?: number, count?: number) => {
      if (target) return read(attribute, target, offset, count);
      try {
        return await read(attribute, null, offset, count);
      } catch (error) {
        if (attribute.name !== 'Sample Counters') throw error;
        fail(error);
        return new ArrayBuffer(attribute.array.byteLength);
      }
    }) as typeof renderer.getArrayBufferAsync;

    tracer = new WebGPUPathTracer(renderer);
    tracer.maxBounces = 3;
    tracer.maxSamples = 64;
    tracer.adaptiveFrameBudget = false;
    tracer.dynamicLowRes = false;
    tracer.renderDelay = tracer.fadeDuration = 0;
    tracer.minSamples = 1;
    tracer.renderScale = 1;
    tracer.interpolateDisplay = false;
    // The wavefront integrator completes a variable number of paths per dispatch. Its progress
    // events use GPU-reduced counters and discard measurements from before a reset.
    tracer.addEventListener('progress', event => {
      if (event.samples) samples = event.samples.min;
    });
    tracer.addEventListener('complete', () => { complete = true; });
    await tracer.setScene(scene, eye);
    signal.throwIfAborted();
    updateTraceSky(tracer, scene, sky);

    // Defer the full-size queue reset until the orbit or view transition settles.
    let cameraChanged = true;
    function syncCamera() {
      const { width, height } = raster.domElement.getBoundingClientRect();
      const w = Math.max(1, Math.round(width * window.devicePixelRatio));
      const h = Math.max(1, Math.round(height * window.devicePixelRatio));
      // One uint per pixel in the wavefront queue. The separate path pool is budgeted by the tracer.
      const { maxTextureDimension2D, maxStorageBufferBindingSize, maxBufferSize } = device.limits;
      const scale = Math.min(1, maxTextureDimension2D / Math.max(w, h),
        Math.sqrt(Math.min(maxBufferSize, maxStorageBufferBindingSize) / (4 * w * h)));
      const x = Math.max(1, Math.floor(w * scale)), y = Math.max(1, Math.floor(h * scale));
      if (canvas.width !== x || canvas.height !== y) renderer.setSize(x, y, false);
      eye.copy(camera);
      tracer.updateCamera();
      samples = 0;
      complete = false;
      cameraChanged = false;
    }

    return {
      backend: 'WebGPU' as const,
      updateCamera() {
        cameraChanged = true;
        canvas.remove();
      },
      lights() {
        scene.updateMatrixWorld();
        tracer.updateLights();
        updateTraceSky(tracer, scene, sky);
      },
      shadows() { tracer.updateTransforms(); },
      sample() {
        if (cameraChanged) syncCamera();
        if (!complete) tracer.renderSample();
        if (samples < 8) return 0;
        if (!canvas.isConnected) raster.domElement.before(canvas);
        return samples;
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
