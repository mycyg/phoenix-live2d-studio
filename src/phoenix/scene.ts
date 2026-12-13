import {
  AnimationAction, AnimationMixer, DirectionalLight, HemisphereLight,
  Material, MathUtils, Mesh, MeshStandardMaterial, OrthographicCamera, Scene, SkinnedMesh,
  Spherical, Texture, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const poses = ['Poise', 'Idle', 'Walk', 'Wave', 'Spread'] as const;
export type Pose = typeof poses[number];
export type View = 'front' | 'side' | 'back' | 'face' | 'reset';

// Match the painted contribution in the Blender study. Keep the metal, silk
// and feather sheen in the standard glTF lighting path.
function portraitMaterials(model: Object3D, key: DirectionalLight) {
  const paint: Record<string, number> = {
    Portrait: .86, Honey: .88, Ink: .88, Gilt: .91, Sepia: .80, Brow: .81, Rose: .87,
    Crown: .65, Silver: .61, SilkShade: .46, Skin: .32, Porcelain: .34, EarL: .48, EarR: .48,
  };
  const head = model.getObjectByName('Head');
  const processed = new Set<Material>();
  model.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    const mat = mesh.material;
    if (!(mat instanceof MeshStandardMaterial) || processed.has(mat)) return;
    const amount = paint[mat.name];
    if (!amount) return;
    processed.add(mat);
    mat.emissiveMap = mat.map;
    mat.emissive.copy(mat.color).multiplyScalar(.98 * amount);
    mat.color.multiplyScalar(1 - amount);
    if (mat.name !== 'Portrait' || !head || !mesh.geometry.hasAttribute('_face_sdf')) return;

    const across = new Vector3();
    const direction = key.position.clone().normalize();
    const offset = { value: 0 };
    mesh.onBeforeRender = () => {
      across.setFromMatrixColumn(head.matrixWorld, 0).normalize();
      offset.value = 30 * across.dot(direction);
    };
    mat.onBeforeCompile = shader => {
      shader.uniforms.faceKey = offset;
      shader.vertexShader = `attribute vec3 _face_sdf;
        varying vec2 cheekDistance;
        ${shader.vertexShader}`.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          cheekDistance = _face_sdf.xy;
        `);
      shader.fragmentShader = `uniform float faceKey;
        varying vec2 cheekDistance;
        ${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          float boundary = min(cheekDistance.x + faceKey, cheekDistance.y - faceKey);
          float lit = smoothstep(-12.7, -9.3, boundary);
          totalEmissiveRadiance *= mix(vec3(.88, .66, .63), vec3(1.), lit);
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

export function createGallery(canvas: HTMLCanvasElement, reduced: boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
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
  camera.position.copy(orbit.target).add(new Vector3(-3, .16, 3.6));
  orbit.update();

  const key = new DirectionalLight(0xfff4eb, 1.64);
  key.position.set(-3, 5, 4);
  const rim = new DirectionalLight(0xffeedf, 1.48);
  rim.position.set(3, 2, -4);
  const fill = new DirectionalLight(0xe4eaff, .61);
  fill.position.set(2, -.4, 3);
  scene.add(key, rim, fill, new HemisphereLight(0xfffcff, 0xe3ccd1, 1.47));

  let disposed = false;
  let model: Object3D | undefined;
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
    targetWidth = portrait ? 1.04 : ({ Poise: 1.46, Idle: 1.22, Walk: 1.31, Wave: 2.06, Spread: 2.6 })[pose];
    aim.set(centerX, hero ? .80 : .84, hero ? -.23 : -.08);
    if (hero && (which === 'front' || which === 'back')) aim.x = .025;
    if (portrait) aim.set(hero ? -.075 : 0, 1.54, .015);
    polar = which ? Math.PI / 2 : orbit.getPolarAngle();
    azimuth = orbit.getAzimuthalAngle();
    if (which === 'reset') {
      azimuth = -.69;
      polar -= .037;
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
    const response = await fetch('./phoenix/Phoenix.glb', { signal: request.signal });
    if (!response.ok) throw new Error('Phoenix.glb ' + response.status);
    const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    if (disposed) {
      disposeModel(gltf.scene);
      return;
    }
    model = gltf.scene;
    portraitMaterials(model, key);
    mixer = new AnimationMixer(model);
    for (const name of poses) {
      const clip = gltf.animations.find(item => item.name === name);
      if (!clip) throw new Error('Missing animation ' + name);
      // Keep the authored stride in the file. In the turntable, follow the moving root.
      if (name === 'Walk') clip.tracks = clip.tracks.filter(t => t.name !== 'Root.position');
      actions.set(name, mixer.clipAction(clip));
    }
    model.traverse(object => {
      if (object instanceof SkinnedMesh) object.frustumCulled = false;
    });
    scene.add(model);
    play(pose);
    mixer.update(0);
    renderer.render(scene, camera);
  }

  let last = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min(.08, Math.max(0, (now - last) / 1000));
    last = now;
    if (!model || disposed) return;
    if (!paused) mixer?.update(dt);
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
    if (!paused || dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
  });
  return {
    load, view, play,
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
      mixer?.stopAllAction();
      if (model) disposeModel(model);
      renderer.dispose();
    },
  };
}
