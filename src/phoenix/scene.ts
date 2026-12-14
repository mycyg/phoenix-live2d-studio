import {
  AnimationAction, AnimationMixer, CanvasTexture, CircleGeometry, DirectionalLight, HemisphereLight,
  Material, MathUtils, Mesh, MeshStandardMaterial, NeutralToneMapping, OrthographicCamera,
  PCFShadowMap, Scene, SkinnedMesh,
  Spherical, Texture, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createTailFire } from './tailFire';
import type { createTrace } from './pathTracing';
import type { createWebGPUTrace } from './webgpuTrace';

export const phoenixAssetVersion = 'a114c32e3570';

export const poses = ['Poise', 'Idle', 'Walk', 'Wave', 'Spread'] as const;
export type Pose = typeof poses[number];
export type View = 'front' | 'side' | 'back' | 'face' | 'reset';
export const lighting = {
  natural: {
    key: [0xfff1dd, 2.18, -3, 5, 4], rim: [0xffe6d7, 1.45, 3, 2, -4],
    fill: [0xdce8ff, .7, 2, -.1, 3], sky: [0xf5f8ff, 0xe3ccd1, 1.22],
  },
  warm: {
    key: [0xffbd78, 3.5, 1.3, 6, 1.6], rim: [0xff9350, 2.35, -3, 2, -4],
    fill: [0xffdbbe, .88, -2, 0, 3], sky: [0xffe4cb, 0xc98b88, .88],
  },
  moon: {
    key: [0x96c8ff, 2.65, 4, 4, 1], rim: [0x7cbaff, 3.5, -3, 3, -4],
    fill: [0xa69ffe, .76, -3, 1, 4], sky: [0xadbfff, 0x786493, .76],
  },
  studio: {
    key: [0xfffbf9, 2.05, 3.6, 3.1, 5], rim: [0xebebff, 2.3, 2, 2, -4],
    fill: [0xffebfa, 1.45, -4, 2, 1], sky: [0xffffff, 0xd8d6ea, 1.05],
  },
} as const;
export type Lighting = keyof typeof lighting;
type Trace = ReturnType<typeof createTrace> | Awaited<ReturnType<typeof createWebGPUTrace>>;
export type TraceStatus = 'off' | 'unsupported' | 'failed' | { backend: Trace['backend']; samples: number | null };

function lightRig(scene: Scene) {
  const key = new DirectionalLight();
  const rim = new DirectionalLight();
  const fill = new DirectionalLight();
  const sky = new HemisphereLight();
  key.target.position.y = .8;
  key.castShadow = true;
  const { shadow } = key;
  shadow.mapSize.set(2048, 2048);
  Object.assign(shadow.camera, { left: -1.65, right: 1.65, top: 1.65, bottom: -1.65, near: .1, far: 10 });
  shadow.camera.updateProjectionMatrix();
  shadow.normalBias = .0018;
  shadow.bias = -.00012;
  shadow.radius = 3;
  const fade = document.createElement('canvas');
  fade.width = fade.height = 256;
  const context = fade.getContext('2d')!;
  const gradient = context.createRadialGradient(128, 128, 14, 128, 128, 128);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(.45, '#909090');
  gradient.addColorStop(1, '#000');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const alphaMap = new CanvasTexture(fade);
  const ground = new Mesh(new CircleGeometry(2.35, 96),
    new MeshStandardMaterial({ color: 0x514c58, roughness: .94, alphaMap, transparent: true, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.001;
  ground.receiveShadow = true;
  scene.add(key, key.target, rim, fill, sky, ground);
  function set(name: Lighting) {
    const preset = lighting[name];
    for (const [light, [color, intensity, x, y, z]] of [
      [key, preset.key], [rim, preset.rim], [fill, preset.fill],
    ] as const) {
      light.color.setHex(color);
      light.intensity = intensity;
      light.position.set(x, y, z);
    }
    sky.color.setHex(preset.sky[0]);
    sky.groundColor.setHex(preset.sky[1]);
    sky.intensity = preset.sky[2];
  }
  set('natural');
  return { key, sky, ground, set, dispose() {
    shadow.dispose();
    alphaMap.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
  } };
}

// Hair and some feather trims retain the painted lift from the art pass.
const trimLift: Record<string, number> = {
  Crown: .61, Silver: .61, SilkShade: .46, Porcelain: .34,
};

function portraitMaterials(model: Object3D, key: DirectionalLight) {
  const head = model.getObjectByName('Head');
  const processed = new Set<Material>();
  const across = new Vector3();
  const direction = new Vector3();
  const offset = { value: 0 };
  const enabled = { value: true };
  model.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    const mat = mesh.material;
    if (!(mat instanceof MeshStandardMaterial)) return;

    if (!processed.has(mat)) {
      processed.add(mat);
      const lift = trimLift[mat.name];
      if (lift) {
        mat.emissiveMap = mat.map;
        mat.emissive.copy(mat.color).multiplyScalar(.98 * lift);
        mat.color.multiplyScalar(1 - lift);
      }
    }

    // The face itself stays on the same lit material path as the neck.
    // The cheek mask shapes the diffuse art without creating unlit pixels.
    if (mat.name !== 'Portrait' || !head || !mesh.geometry.hasAttribute('_face_sdf')) return;
    mesh.onBeforeRender = () => {
      across.setFromMatrixColumn(head.matrixWorld, 0).normalize();
      direction.subVectors(key.position, key.target.position).normalize();
      enabled.value = key.castShadow;
      offset.value = 30 * across.dot(direction);
    };
    mat.onBeforeCompile = shader => {
      shader.uniforms.faceKey = offset;
      shader.uniforms.faceShadows = enabled;
      shader.vertexShader = `attribute vec3 _face_sdf;
        varying vec2 cheekDistance;
        ${shader.vertexShader}`.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          cheekDistance = _face_sdf.xy;
        `);
      shader.fragmentShader = `uniform float faceKey;
        uniform bool faceShadows;
        varying vec2 cheekDistance;
        ${shader.fragmentShader}`.replace('#include <map_fragment>', `
          #include <map_fragment>
          float boundary = min(cheekDistance.x + faceKey, cheekDistance.y - faceKey);
          float lit = faceShadows ? smoothstep(-13.4, -8.6, boundary) : 1.;
          diffuseColor.rgb *= mix(vec3(.96, .87, .85), vec3(1.), lit);
        `);
    };
  });
}

function disposeModel(model: Object3D) {
  const materials = new Set<Material>();
  model.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    if (object instanceof SkinnedMesh) object.skeleton.dispose();
    for (const m of [object.material].flat()) materials.add(m);
  });
  for (const m of materials) {
    for (const map of Object.values(m)) {
      if (!(map instanceof Texture)) continue;
      map.image?.close?.();
      map.dispose();
    }
    m.dispose();
  }
}

export function createGallery(canvas: HTMLCanvasElement, reduced: boolean, onTrace: (status: TraceStatus) => void) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = .96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, .01, 15);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = !reduced;
  orbit.dampingFactor = .14;
  orbit.rotateSpeed = .68;
  orbit.minPolarAngle = .18;
  orbit.maxPolarAngle = Math.PI - .18;
  orbit.minZoom = .52;
  orbit.maxZoom = 10;
  orbit.zoomToCursor = true;
  orbit.target.set(-.18, .80, -.18);
  camera.position.copy(orbit.target).add(new Vector3(-3, .62, 3.6));
  orbit.update();

  const rig = lightRig(scene);

  let disposed = false;
  let model: Object3D | undefined;
  let fire: ReturnType<typeof createTailFire> | undefined;
  let mixer: AnimationMixer | undefined;
  let current: AnimationAction | undefined;
  const actions = new Map<Pose, AnimationAction>();
  let pose: Pose = 'Poise';
  let paused = reduced;
  let aspect = 1;
  let width = 1.46;
  let targetWidth = width;
  let framing = false;
  let dirty = true;
  let tracing: AbortController | undefined;
  let trace: Trace | undefined;
  let samples = 0;
  let lightingChanged = false;
  let shadowsChanged = false;

  function clearTrace() {
    tracing?.abort();
    tracing = undefined;
    trace?.dispose();
    trace = undefined;
    samples = 0;
    dirty = true;
  }
  function stopTrace(status: TraceStatus = 'off') {
    clearTrace();
    onTrace(status);
  }
  function traceFailed(error: unknown, backend: Trace['backend']) {
    console.warn('Phoenix path tracing · ' + backend, error);
    if (backend === 'WebGPU') {
      clearTrace();
      void startTrace('WebGL');
      return;
    }
    stopTrace('failed');
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.autoClear = true;
  }
  async function startTrace(backend: Trace['backend'] = 'gpu' in navigator ? 'WebGPU' : 'WebGL') {
    if (tracing || !model || disposed) return;
    if (backend === 'WebGL' &&
        (!renderer.extensions.has('EXT_color_buffer_float') || !renderer.extensions.has('OES_texture_float_linear'))) {
      onTrace('unsupported');
      return;
    }
    tracing = new AbortController();
    const { signal } = tracing;
    const fail = (error: unknown) => { if (!signal.aborted) traceFailed(error, backend); };
    onTrace({ backend, samples: null });
    try {
      if (backend === 'WebGPU') {
        const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
        if (!await gpu?.requestAdapter()) throw new Error('WebGPU adapter unavailable');
        const { createWebGPUTrace } = await import('./webgpuTrace');
        if (signal.aborted) return;
        trace = await createWebGPUTrace(renderer, scene, camera, rig.sky, signal, fail);
      } else {
        const { createTrace } = await import('./pathTracing');
        if (signal.aborted) return;
        trace = createTrace(renderer, scene, camera, rig.sky);
      }
      dirty = true;
      lightingChanged = shadowsChanged = false;
      onTrace({ backend, samples: 0 });
    } catch (error) {
      fail(error);
    }
  }
  const aim = new Vector3();
  const offset = new Vector3();
  const spherical = new Spherical();
  let azimuth = 0;
  let polar = 0;
  let zoom = 1;
  function project() {
    const h = Math.max(pose === 'Poise' ? 1.94 : 1.83, width / aspect) / 2;
    camera.top = h;
    camera.bottom = -h;
    camera.right = h * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  const resize = new ResizeObserver(([entry]) => {
    const { width: w, height: h } = entry.contentRect;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    aspect = w / h;
    project();
  });
  resize.observe(canvas);
  orbit.addEventListener('start', () => { framing = false; });
  orbit.addEventListener('change', () => { dirty = true; });

  function view(which?: View) {
    const portrait = which === 'face';
    const hero = pose === 'Poise';
    const centerX = pose === 'Wave' ? .32 : hero ? -.14 : 0;
    // The flared train extends beyond the tucked wings in the resting poses.
    targetWidth = portrait ? 1.04 : ({ Poise: 1.55, Idle: 1.55, Walk: 1.55, Wave: 2.06, Spread: 3.20 })[pose];
    aim.set(centerX, hero ? .80 : .84, hero ? -.23 : -.08);
    if (hero && (which === 'front' || which === 'back')) aim.x = .025;
    if (portrait) aim.set(hero ? -.075 : 0, 1.54, .015);
    polar = which ? Math.PI / 2 : orbit.getPolarAngle();
    azimuth = orbit.getAzimuthalAngle();
    if (which === 'reset') {
      azimuth = -.69;
      polar -= .132;
    } else if (which) {
      azimuth = which === 'back' ? Math.PI : which === 'side' ? -Math.PI / 2 : 0;
    }
    zoom = portrait ? 4.7 : 1;
    framing = true;
  }

  function play(next: Pose) {
    const action = actions.get(next);
    if (!action) return;
    if (action !== current) {
      action.reset().setEffectiveWeight(1).play();
      if (current) {
        if (reduced) current.stop();
        else action.crossFadeFrom(current, .34, false);
      }
      current = action;
    }
    pose = next;
    view();
  }

  const request = new AbortController();
  async function load() {
    const response = await fetch(`./phoenix/Phoenix.glb?v=${phoenixAssetVersion}`, { signal: request.signal });
    if (!response.ok) throw new Error('Phoenix.glb ' + response.status);
    const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    if (disposed) {
      disposeModel(gltf.scene);
      return;
    }
    model = gltf.scene;
    fire = createTailFire(model, camera);
    portraitMaterials(model, rig.key);
    mixer = new AnimationMixer(model);
    for (const name of poses) {
      const clip = gltf.animations.find(item => item.name === name);
      if (!clip) throw new Error('Missing animation ' + name);
      // Keep the authored stride in the file. In the turntable, follow the moving root.
      if (name === 'Walk') clip.tracks = clip.tracks.filter(t => t.name !== 'Root.position');
      actions.set(name, mixer.clipAction(clip));
    }
    model.traverse(object => {
      if (object instanceof SkinnedMesh) {
        object.frustumCulled = false;
        object.castShadow = object.receiveShadow = true;
      }
    });
    scene.add(model);
    play(pose);
    mixer.update(0);
    renderer.render(scene, camera);
    fire.render(renderer, scene, rig.ground, 0, true);
    dirty = false;
  }

  let last = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min(.08, Math.max(0, (now - last) / 1000));
    last = now;
    if (!model || disposed) return;
    if (!paused && !tracing) mixer?.update(dt);
    if (framing) {
      spherical.setFromVector3(offset.subVectors(camera.position, orbit.target));
      const travel = MathUtils.euclideanModulo(azimuth - spherical.theta + Math.PI, 2 * Math.PI) - Math.PI;
      const done = Math.abs(travel) + Math.abs(polar - spherical.phi) +
        Math.abs(zoom - camera.zoom) + Math.abs(width - targetWidth) + orbit.target.distanceTo(aim) < .002;
      const k = reduced || done ? 1 : 1 - Math.exp(-dt * 12);
      width = MathUtils.lerp(width, targetWidth, k);
      camera.zoom = MathUtils.lerp(camera.zoom, zoom, k);
      spherical.theta += travel * k;
      spherical.phi = MathUtils.lerp(spherical.phi, polar, k);
      orbit.target.lerp(aim, k);
      camera.position.setFromSpherical(spherical).add(orbit.target);
      project();
      if (k === 1) framing = false;
    }
    orbit.update(dt);
    if (trace) {
      const { backend } = trace;
      try {
        if (lightingChanged) trace.lights();
        if (shadowsChanged) trace.shadows();
        if (dirty) trace.updateCamera();
        const count = backend === 'WebGPU' && dirty ? 0 : trace.sample();
        if (backend === 'WebGL') {
          fire?.render(renderer, scene, rig.ground, 0, dirty);
        } else if (!count && dirty) {
          // Keep a responsive, frozen raster preview until the new view has samples.
          renderer.render(scene, camera);
          fire?.render(renderer, scene, rig.ground, 0, true);
        } else if (count && !samples) {
          // The GPU canvas now supplies the surfaces. Leave only the premultiplied
          // flame on top, clipped by the frozen pose's WebGL depth texture.
          renderer.clear();
          fire?.render(renderer, scene, rig.ground, 0, false);
        }
        lightingChanged = shadowsChanged = dirty = false;
        if (count !== samples) onTrace({ backend, samples: count });
        samples = count;
        return;
      } catch (error) {
        traceFailed(error, backend);
      }
    }
    if ((!paused && !tracing) || dirty) {
      renderer.render(scene, camera);
      fire?.render(renderer, scene, rig.ground, paused || tracing ? 0 : dt, true);
      dirty = false;
    }
  });
  return {
    load, view, play, startTrace, stopTrace,
    illuminate(name: Lighting) {
      rig.set(name);
      lightingChanged = true;
      dirty = true;
    },
    shadows(value: boolean) {
      rig.key.castShadow = value;
      model?.traverse(object => {
        if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) {
          // Wavefront packs shadow visibility per object, WebGL per material.
          object.visibleToShadowRays = value;
          Object.assign(object.material, { castShadow: value });
        }
      });
      shadowsChanged = true;
      dirty = true;
    },
    pause(value: boolean) { paused = value; },
    magnify(factor: number) {
      framing = false;
      camera.zoom = MathUtils.clamp(camera.zoom * factor, orbit.minZoom, orbit.maxZoom);
      camera.updateProjectionMatrix();
      dirty = true;
    },
    dispose() {
      disposed = true;
      request.abort();
      renderer.setAnimationLoop(null);
      resize.disconnect();
      orbit.dispose();
      clearTrace();
      fire?.dispose();
      mixer?.stopAllAction();
      if (model) disposeModel(model);
      rig.dispose();
      renderer.dispose();
    },
  };
}
