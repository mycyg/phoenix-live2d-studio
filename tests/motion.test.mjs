// Run with node --experimental-strip-types --test tests/motion.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { MotionPlayer, STRIDE_SECONDS, evaluateActionMotion } from '../src/engine/motion.ts';
import { createDefaultParams } from '../src/types/live2d.ts';

const sample = (action, t) => ({ ...createDefaultParams(), ...evaluateActionMotion(action, t) });

test('walk transfers weight before toe-off and bends the knee ahead of the ankle', () => {
  const stride = Array.from({ length: 200 }, (_, i) => sample('walk', STRIDE_SECONDS * i / 200));
  const peak = key => stride.findIndex(p => p[key] === Math.max(...stride.map(s => s[key])));
  for (const p of stride) {
    assert.equal(p.footLock, 1);
    assert.equal(Math.min(p.footLiftL, p.footLiftR), 0);
    if (p.footLiftL > 0.5) assert.ok(p.ParamHipX < 0 && p.ParamLegL <= 0);
    if (p.footLiftR > 0.5) assert.ok(p.ParamHipX > 0 && p.ParamLegR <= 0);
  }
  for (const side of ['L', 'R']) {
    const planted = stride.filter(p => !p['footLift' + side]).length;
    assert.ok(planted > 100 && planted < 130);
    assert.ok(peak('ParamKnee' + side) < peak('footLift' + side));
  }
  assert.ok(peak('ParamWingLSpread') < peak('ParamForearmL'));
  assert.ok(peak('ParamForearmL') < peak('ParamWingLFlap'));
});

test('contact, jump landing and action loops are continuous', () => {
  for (const [action, period, phases] of [
    ['walk', STRIDE_SECONDS, [0.08, 0.5, 0.58, 1]],
    ['jump', 1 / 0.55, [0.24, 0.78, 1]],
    ['wave', 3.6, [1]],
    ['balance', 4.8, [1]],
  ]) {
    for (const phase of phases) {
      const t = phase * period;
      const before = sample(action, t - 1e-6);
      const after = sample(action, t + 1e-6);
      for (const key of Object.keys(before)) {
        assert.ok(Math.abs(before[key] - after[key]) < 0.001, action + ' ' + phase + ' ' + key);
      }
    }
  }
});

function player() {
  const motion = new MotionPlayer();
  let frame = 0;
  return (action, n = 1, mode = 'cursor', tracked) => {
    let pose;
    for (let i = 0; i < n; i++) {
      pose = createDefaultParams();
      motion.apply(1 / 60, action, mode, pose, frame++ / 60, tracked);
    }
    return pose;
  };
}

test('retargeting starts at the displayed pose and leaves no awakening expression behind', () => {
  const play = player();
  const wide = play('splits', 210);
  assert.ok(wide.ParamLegL > 1.4);
  assert.deepEqual(play('hug'), wide);
  const interrupted = play('hug', 10);
  assert.deepEqual(play('jump'), interrupted);
  const arc = Array.from({ length: 145 }, () => play('jump'));
  assert.ok(arc.some(p => p.ParamHipY < -0.5 && p.footLock === 1));
  assert.ok(arc.some(p => p.ParamHipY > 0.9 && p.footLock === 0));
  assert.ok(play('awakening', 40).ParamEyeStarry > 0.9);
  assert.equal(play('idle', 40).ParamEyeStarry, 0);
});

test('a live face follows the action, idle returns the body to capture, and balance hands off to walk', () => {
  const play = player();
  const tracked = { ParamAngleX: 7, ParamMouthOpenY: 0.47, ParamLegL: 0.38 };
  const raised = play('balance', 150, 'webcam', tracked);
  assert.equal(raised.ParamMouthOpenY, tracked.ParamMouthOpenY);
  assert.ok(raised.footLiftL > 2 && raised.footLiftR === 0);
  for (let frame = 0; frame < 100; frame++) {
    const p = play('walk', 1, frame < 35 ? 'cursor' : 'demo');
    assert.equal(Math.min(p.footLiftL, p.footLiftR), 0);
  }
  const live = play('idle', 45, 'webcam', tracked);
  assert.equal(live.ParamLegL, tracked.ParamLegL);
  assert.equal(live.footLock, 0);
});
