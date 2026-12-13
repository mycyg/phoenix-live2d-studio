// Run with node --test tests/phoenix3d.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PNG } from 'pngjs';

const data = await readFile(new URL('../public/phoenix/Phoenix.glb', import.meta.url));
const manifest = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
assert.ok([...manifest.images, ...manifest.buffers].every(item => !item.uri));

// Supply the two browser APIs used to decode the embedded PNGs in Node.
globalThis.self = globalThis;
globalThis.createImageBitmap = async blob => PNG.sync.read(Buffer.from(await blob.arrayBuffer()));
const { scene, animations } = await new GLTFLoader().parseAsync(
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), ''
);
const mixer = new AnimationMixer(scene);
const position = name => scene.getObjectByName(name).getWorldPosition(new Vector3());

test('the packed model loads with textured, weighted meshes and the gallery actions', () => {
  const textures = new Set();
  const plumage = new Set(['Ivory', 'Cloud', 'Amber', 'Sunset', 'Train']);
  let blended = 0;
  scene.traverse(o => {
    if (!o.isMesh) return;
    assert.ok(o.isSkinnedMesh, o.name);
    if (o.material.map?.image?.width) textures.add(o.material.map);
    if (o.material.normalMap?.image?.width) {
      assert.ok(o.material.map?.image?.width, o.name);
      assert.ok(o.geometry.attributes.uv && o.geometry.attributes.normal, o.name);
      textures.add(o.material.normalMap);
      plumage.delete(o.material.name);
    }
    const { skinIndex: indices, skinWeight: weights } = o.geometry.attributes;
    for (let i = 0; i < weights.count; i++) {
      const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
      assert.ok(Math.abs(sum - 1) < 1e-5);
      assert.ok(Math.max(indices.getX(i), indices.getY(i), indices.getZ(i), indices.getW(i)) < o.skeleton.bones.length);
      if (weights.getY(i) > 0) blended++;
    }
  });
  assert.ok(blended > 0);
  assert.deepEqual([...plumage], [], 'all feather materials should have decoded normal maps');
  assert.equal(textures.size, manifest.images.length);
  for (const name of ['Poise', 'Idle', 'Walk', 'Wave', 'Spread']) {
    assert.ok(animations.some(a => a.name === name && a.duration > 0 && a.tracks.length));
  }
});

test('both wings extend and each foot stays planted during its stance phase', () => {
  const spread = animations.find(a => a.name === 'Spread');
  mixer.clipAction(spread).play();
  mixer.setTime(0);
  const folded = position('FlightL').distanceTo(position('FlightR'));
  mixer.setTime(spread.duration / 2);
  assert.ok(position('FlightL').distanceTo(position('FlightR')) > folded + .4);
  mixer.stopAllAction();

  const walk = animations.find(a => a.name === 'Walk');
  mixer.clipAction(walk).play();
  for (const [side, phase] of [['L', 0], ['R', .5]]) {
    mixer.setTime(walk.duration * phase);
    const foot = position('Foot' + side);
    for (let i = 1; i < 18; i++) {
      mixer.setTime(walk.duration * (phase + i / 36));
      assert.ok(position('Foot' + side).distanceTo(foot) < .001);
    }
    mixer.setTime(walk.duration * ((phase + .75) % 1));
    assert.ok(position('Foot' + side).y > foot.y + .05);
  }
});
