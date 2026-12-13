import {
  BackSide, Box3, BoxGeometry, Data3DTexture, DepthTexture, DoubleSide, LinearFilter, Matrix4,
  Mesh, MeshDepthMaterial, RedFormat, RepeatWrapping, Scene, ShaderMaterial, SkinnedMesh, Vector3, Vector4,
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
  varying vec3 exitPoint, towardEye;
  uniform vec3 extent;
  void main() {
    // Rotate the orthographic eye direction into the moving volume's frame.
    towardEye = vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z) / extent;
    exitPoint = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const fragmentShader = /* glsl */ `
  uniform highp sampler3D flow;
  uniform sampler2D sceneDepth;
  uniform float depthRange, time, seed, trail, radius, strength, stepSize;
  uniform vec3 extent, offset;
  uniform vec4 knots[4];
  varying vec3 exitPoint, towardEye;

  // Local xyz and cumulative arc length in metres. Only the last segment
  // continues beyond the vane. Its tangent follows the posed tip.
  vec4 gas(vec3 p, float ds) {
    vec4 a, b;
    if (p.y < knots[1].y) {
      a = p.y < knots[0].y ? vec4(0.) : knots[0];
      b = p.y < knots[0].y ? knots[0] : knots[1];
    } else {
      a = p.y < knots[2].y ? knots[1] : knots[2];
      b = p.y < knots[2].y ? knots[2] : knots[3];
    }
    vec4 center = mix(a, b, (p.y - a.y) / (b.y - a.y));
    vec2 q = (p.xz - center.xz) / radius;
    if (dot(q, q) > 4.84) return vec4(0.);

    float s = center.w;
    float tip = knots[3].w - trail;
    float h = min(1., s / tip);
    float plume = max(0., (s - tip) / trail);
    // All three octaves travel from the body to the feather tip.
    float wind = s - time * (.49 + .065 * sin(seed));
    vec3 uvw = vec3(q.x * radius, wind, q.y * radius);
    vec4 drift = texture(flow, (uvw * vec3(14., 7., 14.) + vec3(seed, seed, time * .63)) / 32.) - .5;
    vec4 eddy = texture(flow, (uvw * vec3(56., 16., 56.) + 1.42 * drift.xyz + seed) / 32.) - .5;
    vec4 fine = texture(flow, (uvw * vec3(112., 34., 112.) + 1.1 * eddy.xyz + seed) / 32.) - .5;
    float phase = wind * 24. + seed + drift.z * 2.2;
    q += (vec2(sin(phase), cos(phase * .73)) * .36 + drift.xy * 1.18
          + eddy.xy * .69 + fine.xy * .23) * (.54 + .48 * h + .34 * plume);
    float ignition = smoothstep(.0, .12, s + min(s * .65, .052) * (drift.y + fine.z));
    float width = (.72 + .19 * h - .86 * plume) * ignition;
    float tongues = dot(vec3(drift.w, eddy.z, fine.z), vec3(.92, .85, .39));
    float fuel = width - length(q) + tongues;
    float fork = .52 * width - length(q - vec2(.97, .22) * sign(seed)) + eddy.w * .72;
    fuel = max(fuel, fork);
    float fade = ignition * (1. - smoothstep(.34, 1., plume));
    float density = fade * (smoothstep(-.14, .53, fuel) + .07 * smoothstep(-.62, .08, fuel));
    float heat = clamp((fuel + .06) * 1.21, 0., 1.);
    vec3 emission = mix(vec3(1., .105, .016), vec3(1., .57, .045), smoothstep(.04, .51, heat));
    emission = mix(emission, vec3(1., .965, .69), smoothstep(.52, .96, heat));
    float opacity = 1. - exp(-density * ds * strength / radius);
    return vec4(emission * (1.46 + heat * .35), .86) * opacity;
  }

  void main() {
    // Orthographic rays run from the near face to the rasterized back face.
    // Both depth values are linear, including when a feather cuts the box in two.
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

// Rest-space centerlines of Champagne 002/004/006 and swords 001/002 at
// 30%, 48%, 67%, 84%, 100% from the root. Match once on load, so a glTF
// re-export may reorder vertices or split material groups without breaking flow.
const quills = [
  [[0.0469, 0.7342, -0.2299], [0.0636, 0.4971, -0.3154], [0.0802, 0.2534, -0.3922], [0.084, 0.1654, -0.4274], [0.0858, 0.1431, -0.4503]],
  [[0.0652, 0.7342, -0.2515], [0.0933, 0.4971, -0.3403], [0.1291, 0.2872, -0.4036], [0.167, 0.1641, -0.4438], [0.2067, 0.1372, -0.4647]],
  [[0.0808, 0.7796, -0.2513], [0.1007, 0.5953, -0.332], [0.1721, 0.3238, -0.4164], [0.2514, 0.1775, -0.4537], [0.38, 0.121, -0.479]],
  [[0.1052, 0.5021, -0.3347], [0.1746, 0.3172, -0.4061], [0.306, 0.1659, -0.4307], [0.395, 0.129, -0.4578], [0.458, 0.163, -0.469]],
  [[0.1159, 0.6783, -0.2169], [0.1396, 0.5328, -0.2639], [0.183, 0.4004, -0.3033], [0.2452, 0.2982, -0.3429], [0.312, 0.242, -0.38]],
];

function findVertex(meshes: SkinnedMesh[], rest: Vector3) {
  const v = new Vector3();
  let nearest = .001 ** 2;
  let match;
  for (const mesh of meshes) {
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const d = v.fromBufferAttribute(position, i).distanceToSquared(rest);
      if (d < nearest) {
        nearest = d;
        match = { mesh, index: i, point: new Vector3() };
      }
    }
  }
  if (!match) throw new Error('Missing tail centerline at ' + rest.toArray());
  return match;
}

export function createTailFire(model: Object3D, camera: OrthographicCamera) {
  // Old previews contain two opaque fire meshes. Keep the entire animation rig.
  const feathers: SkinnedMesh[] = [];
  model.traverse(o => {
    if (o instanceof SkinnedMesh && /^(22|23)_/.test(o.name)) feathers.push(o);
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
  const clip = new Matrix4();
  geometry.computeBoundingBox();
  const stepSize = { value: .004 };
  const depthOnly = new MeshDepthMaterial({ colorWrite: false, side: DoubleSide });
  const time = { value: 0 };
  const train = model.getObjectByName('Train');
  if (!train) throw new Error('Missing Train bone');
  const axisX = new Vector3(), axisY = new Vector3(), axisZ = new Vector3();
  const basis = new Matrix4(), local = new Box3(), relative = new Vector3();
  const flames: { box: Mesh<BoxGeometry, ShaderMaterial>, pose: () => void }[] = [];
  // Staggered ignition between 30% and 48%, trail length L/R, radius, extinction.
  const sizes = [
    [.75, .100, .135, .026, .56], [.46, .146, .118, .034, .82],
    [.32, .152, .182, .036, .78], [.28, .180, .143, .039, .96],
    [.64, .128, .104, .031, .74],
  ];
  for (const sign of [1, -1]) {
    for (const [index, [start, left, right, radius, strength]] of sizes.entries()) {
      const vertices = quills[index].map(([x, y, z]) => findVertex(feathers, new Vector3(sign * x, y, z)));
      const trail = sign > 0 ? left : right;
      const knots = Array.from({ length: 4 }, () => new Vector4());
      const offset = new Vector3();
      const extent = new Vector3();
      const material = new ShaderMaterial({
        vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true,
        depthWrite: false, depthTest: false, toneMapped: false, side: BackSide,
        uniforms: {
          time, stepSize, strength: { value: strength }, flow: { value: flow }, sceneDepth: { value: depth.depthTexture },
          depthRange: { value: camera.far - camera.near }, extent: { value: extent }, offset: { value: offset },
          seed: { value: (3.19 * index + 7.31) * sign }, trail: { value: trail },
          radius: { value: radius }, knots: { value: knots },
        },
      });
      const box = new Mesh(geometry, material);
      layer.add(box);
      function pose() {
        for (const { mesh, index, point } of vertices) {
          mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
        }
        const origin = vertices[0].point.lerp(vertices[1].point, start);
        const tip = vertices[4].point;
        tip.addScaledVector(relative.subVectors(tip, vertices[3].point).normalize(), trail);
        axisY.subVectors(tip, origin).normalize();
        axisX.setFromMatrixColumn(train!.matrixWorld, 0);
        axisZ.crossVectors(axisX, axisY).normalize();
        axisX.crossVectors(axisY, axisZ);
        basis.makeBasis(axisX, axisY, axisZ);
        box.quaternion.setFromRotationMatrix(basis);

        local.min.set(0, 0, 0);
        local.max.set(0, 0, 0);
        let distance = 0;
        for (let i = 1; i < vertices.length; i++) {
          const p = vertices[i].point;
          distance += p.distanceTo(vertices[i - 1].point);
          relative.subVectors(p, origin);
          relative.set(relative.dot(axisX), relative.dot(axisY), relative.dot(axisZ));
          knots[i - 1].set(relative.x, relative.y, relative.z, distance);
          local.expandByPoint(relative);
        }
        local.getSize(extent);
        extent.x += 4.4 * radius;
        extent.z += 4.4 * radius;
        local.getCenter(offset);
        box.position.copy(offset).applyMatrix4(basis).add(origin);
        box.scale.copy(extent);
        box.updateMatrix();
      }
      flames.push({ box, pose });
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
        for (const { box, pose } of flames) {
          pose();
          clip.multiplyMatrices(projection, box.matrix);
          projected.copy(geometry.boundingBox!).applyMatrix4(clip);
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
