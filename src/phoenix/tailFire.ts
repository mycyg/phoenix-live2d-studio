import {
  BackSide, Box3, BoxGeometry, Data3DTexture, DepthTexture, DoubleSide, LinearFilter, Matrix4,
  Mesh, MeshDepthMaterial, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Vector3,
  WebGLRenderTarget, type Object3D, type OrthographicCamera, type WebGLRenderer,
} from 'three';

// Tileable vector noise. Linear filtering interpolates the moving gas between voxels.
function turbulence() {
  const n = 32;
  const data = new Uint8Array(n ** 3 * 4);
  let state = 15641;
  for (let i = 0; i < data.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    data[i] = state >>> 24;
  }
  const map = new Data3DTexture(data, n, n, n);
  map.wrapS = map.wrapT = map.wrapR = RepeatWrapping;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

const vertexShader = /* glsl */ `
  varying vec3 exitPoint;
  void main() {
    exitPoint = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const fragmentShader = /* glsl */ `
  uniform highp sampler3D flow;
  uniform sampler2D sceneDepth;
  uniform float depthRange, time, seed, height, radius, lean, strength, stepSize;
  uniform vec3 extent, offset;
  varying vec3 exitPoint;

  // Sample in world metres relative to the moving quill. Vertical advection is
  // independent of the camera and the roll of the animated tail.
  vec4 gas(vec3 p, float ds) {
    float h = p.y / height;
    float up = clamp(h, 0., 1.);
    vec2 center = vec2(lean, -.035) * (up * (1.58 - .58 * up));
    vec2 q = (p.xz - center) / radius;
    if (dot(q, q) > 5.8) return vec4(0.);
    float t = time * (.96 + .09 * sin(seed));
    vec3 uvw = vec3(p.x, p.y - t * .36, p.z);
    vec4 drift = texture(flow, (uvw * vec3(10., 13., 10.) + vec3(seed, 0., t * .85)) / 32.) - .5;
    vec4 eddy = texture(flow, (uvw * vec3(43., 21., 43.) + 1.4 * drift.xyz + seed) / 32.) - .5;
    vec4 fine = texture(flow, (uvw * vec3(87., 40., 87.) + eddy.xyz + seed) / 32.) - .5;
    q += (drift.xy * 1.42 + eddy.xy * .7 + fine.xy * .23) * (.34 + 1.6 * up);
    // A low, wide ignition area cups the vane. Narrow filaments break away above it.
    float base = 1. - smoothstep(.0, .30, up);
    q.x /= 1. + .56 * base;
    float ignitionY = p.y + .038 * drift.y + .018 * fine.z - .008 * min(length(q), 1.);
    float width = (1.06 - .94 * up) * smoothstep(-.055, .002, ignitionY);
    float turbulence = dot(vec3(drift.z, eddy.z, fine.z), vec3(.42, .56, .27));
    float fuel = width - length(q) + turbulence * (.5 + up);
    float fork = .58 * width - length(q - vec2(.81 + .33 * up, .24) * sign(lean)) + eddy.w * .71;
    fuel = max(fuel, fork);
    float fade = smoothstep(-.052, .017, ignitionY) * (1. - smoothstep(.72, 1.06, h));
    float density = fade * (smoothstep(-.19, .52, fuel) + .045 * smoothstep(-.69, .06, fuel));
    float heat = clamp((fuel + .12) * 1.29 - up * .18, 0., 1.);
    vec3 emission = mix(vec3(1., .105, .016), vec3(1., .57, .045), smoothstep(.04, .51, heat));
    emission = mix(emission, vec3(1., .965, .69), smoothstep(.52, .96, heat));
    float opacity = 1. - exp(-density * ds * strength / radius);
    return vec4(emission * (1.37 + heat * .36), .91) * opacity;
  }

  void main() {
    // Orthographic rays run from the near face to the rasterized back face.
    // Both depth values are linear, including when a feather cuts the box in two.
    vec3 towardEye = vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
    vec3 distanceToFace = (.5 - sign(towardEye) * exitPoint) * extent / max(abs(towardEye), vec3(1.e-6));
    float entry = min(min(distanceToFace.x, distanceToFace.y), distanceToFace.z);
    float depth = texelFetch(sceneDepth, ivec2(gl_FragCoord.xy), 0).r;
    float stop = max(0., (gl_FragCoord.z - depth) * depthRange);
    if (entry <= stop) discard;
    float count = clamp(ceil((entry - stop) / stepSize), 1., 64.);
    float ds = (entry - stop) / count;
    vec3 p = exitPoint * extent + offset + towardEye * (entry - .5 * ds);
    vec4 sum = vec4(0.);
    for (int i = 0; i < 64; i++) {
      if (float(i) >= count || sum.a > .995) break;
      sum += (1. - sum.a) * gas(p, ds);
      p -= towardEye * ds;
    }
    // Premultiplied display-space emission over the gallery's transparent canvas.
    gl_FragColor = sum;
  }
`;

export function createTailFire(model: Object3D, camera: OrthographicCamera) {
  // Old previews contain two opaque fire meshes. Keep the entire animation rig.
  model.traverse(o => {
    if (o instanceof Mesh && /^25_•_Twin_fires[LR]$/.test(o.name)) o.visible = false;
  });
  const layer = new Scene();
  const geometry = new BoxGeometry();
  const flow = turbulence();
  const depth = new WebGLRenderTarget(1, 1, { format: RedFormat, depthTexture: new DepthTexture(1, 1) });
  depth.scissorTest = true;
  const projection = new Matrix4();
  const bounds = new Box3();
  const projected = new Box3();
  const stepSize = { value: .004 };
  const depthOnly = new MeshDepthMaterial({ colorWrite: false, side: DoubleSide });
  const time = { value: 0 };
  const flames: { anchor: Object3D, box: Mesh<BoxGeometry, ShaderMaterial>, offset: Vector3 }[] = [];
  // FX.Fire.{side}.{index}.0 heads coincide with three Champagne and two sword tips.
  const sizes = [
    // height L/R, radius, outward sweep, extinction
    [.155, .204, .032, .045, 1.03], [.288, .24, .045, .095, 1.47],
    [.19, .235, .041, .065, 1.22], [.352, .306, .051, .104, 1.68],
    [.215, .144, .032, .081, 1.12],
  ];
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? 1 : -1;
    for (const [index, [left, right, radius, drift, strength]] of sizes.entries()) {
      const anchor = model.getObjectByName('FXFire' + side + index + '0');
      if (!anchor) throw new Error('Missing tail anchor ' + side + index);
      const height = sign > 0 ? left : right;
      const lean = drift * sign;
      const extent = new Vector3(4.8 * radius + drift, 1.07 * height + .085, 4.2 * radius + .04);
      const offset = new Vector3(lean * .5, extent.y * .5 - .085, -.018);
      const material = new ShaderMaterial({
        vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true,
        depthWrite: false, depthTest: false, toneMapped: false, side: BackSide,
        uniforms: {
          time, stepSize, strength: { value: strength }, flow: { value: flow }, sceneDepth: { value: depth.depthTexture },
          depthRange: { value: camera.far - camera.near }, extent: { value: extent }, offset: { value: offset },
          seed: { value: 3.19 * index + 7.31 * sign }, height: { value: height },
          radius: { value: radius }, lean: { value: lean },
        },
      });
      const box = new Mesh(geometry, material);
      box.scale.copy(extent);
      layer.add(box);
      flames.push({ anchor, box, offset });
    }
  }

  return {
    // The path tracer snapshots only surfaces. Composite this same volume after
    // each displayed sample, reusing depth while pose and camera are frozen.
    render(renderer: WebGLRenderer, scene: Scene, ground: Mesh, dt: number, refresh: boolean) {
      if (refresh) {
        time.value += dt;
        const { width, height } = renderer.domElement;
        // Project the ten moving bounds once. Restrict the depth pass to their
        // screen rectangle, and skip both passes on e.g. a portrait close-up.
        projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        bounds.makeEmpty();
        for (const { anchor, box, offset } of flames) {
          box.position.setFromMatrixPosition(anchor.matrixWorld).add(offset);
          projected.setFromCenterAndSize(box.position, box.scale).applyMatrix4(projection);
          bounds.union(projected);
        }
        const x = Math.max(0, Math.floor((bounds.min.x + 1) * .5 * width) - 1);
        const y = Math.max(0, Math.floor((bounds.min.y + 1) * .5 * height) - 1);
        const right = Math.min(width, Math.ceil((bounds.max.x + 1) * .5 * width) + 1);
        const top = Math.min(height, Math.ceil((bounds.max.y + 1) * .5 * height) + 1);
        layer.visible = right > x && top > y;
        if (!layer.visible) return;
        depth.setSize(width, height);
        depth.scissor.set(x, y, right - x, top - y);
        const pixel = (camera.top - camera.bottom) / (camera.zoom * height);
        stepSize.value = Math.min(.007, Math.max(.0036, pixel * 2.4));
        const previous = scene.overrideMaterial;
        const shadows = renderer.shadowMap.autoUpdate;
        const visible = ground.visible;
        try {
          renderer.shadowMap.autoUpdate = false;
          ground.visible = false;
          scene.overrideMaterial = depthOnly;
          renderer.setRenderTarget(depth);
          renderer.render(scene, camera);
        } finally {
          renderer.setRenderTarget(null);
          scene.overrideMaterial = previous;
          ground.visible = visible;
          renderer.shadowMap.autoUpdate = shadows;
        }
      }
      if (!layer.visible) return;
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.render(layer, camera);
      } finally {
        renderer.autoClear = clear;
      }
    },
    dispose() {
      geometry.dispose();
      for (const { box } of flames) box.material.dispose();
      depthOnly.dispose();
      depth.dispose();
      flow.dispose();
    },
  };
}
