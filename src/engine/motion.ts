import { EXPRESSION_PRESETS, PARAM_DEFINITIONS, type ActionMotionId, type ParamValues, type TrackingMode } from '../types/live2d.ts';

const TAU = Math.PI * 2;
export const STRIDE_SECONDS = 1.44;

function ease(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

function pulse(t: number, start: number, peak: number, end: number): number {
  return t < peak ? ease((t - start) / (peak - start)) : ease((end - t) / (end - peak));
}

// Each foot spends 58% of the stride in contact. The knee softens on
// loading, then leads the ankle through passing and extends before landing.
function step(phase: number) {
  const load = pulse(phase, 0, 0.075, 0.24);
  const flex = pulse(phase, 0.50, 0.715, 0.96);
  const pass = pulse(phase, 0.60, 0.81, 1);
  return {
    knee: 0.14 * load + 0.72 * flex,
    lift: pulse(phase, 0.58, 0.765, 1),
    swing: -0.032 * pass - 0.009 * load,
  };
}

function walk(t: number): Partial<ParamValues> {
  const phase = (t / STRIDE_SECONDS) % 1;
  const left = step(phase);
  const right = step((phase + 0.5) % 1);
  const w = TAU * phase;
  // L is viewer-right. Move onto the arriving foot before the other lifts.
  const weight = Math.sin(w + 0.18);
  const rise = -Math.cos(2 * w - 0.64);
  const shoulder = Math.cos(w - 0.16);
  const elbow = Math.cos(w - 0.56);
  const wrist = Math.cos(w - 0.92);
  return {
    footLock: 1, footLiftL: left.lift, footLiftR: right.lift,
    ParamLegL: left.swing, ParamLegR: right.swing,
    ParamKneeL: left.knee, ParamKneeR: right.knee,
    ParamHipX: weight * 0.36,
    ParamHipY: -0.028 + rise * 0.034,
    ParamBodyAngleX: -Math.cos(w - 0.06) * 4.8,
    ParamBodyAngleY: -1.5 + 1.3 * Math.sin(2 * w - 0.45),
    ParamBodyAngleZ: Math.sin(w - 0.18) * 1.65,
    ParamAngleX: Math.cos(w - 0.48) * 2.6,
    ParamAngleY: Math.sin(2 * w - 1.02) * 1.45,
    ParamAngleZ: -Math.sin(w - 0.47) * 1.55,
    ParamWingLSpread: 0.08 + shoulder * 0.085,
    ParamWingRSpread: 0.08 - shoulder * 0.085,
    ParamForearmL: -0.055 + elbow * 0.105,
    ParamForearmR: -0.055 - elbow * 0.105,
    ParamWingLFlap: 0.045 + wrist * 0.105,
    ParamWingRFlap: 0.045 - wrist * 0.105,
    ParamTailSpread: 0.23 - Math.cos(2 * w - 1.28) * 0.065,
  };
}

const trackedFace = PARAM_DEFINITIONS.filter(def => ['head', 'eyes', 'brows', 'mouth'].includes(def.group));
const divine = EXPRESSION_PRESETS.find(p => p.id === 'divine')!.params;

export function evaluateActionMotion(action: ActionMotionId, t: number): Partial<ParamValues> {
  if (action === 'idle') {
    return {
      footLock: 1,
      ParamHipX: Math.sin(t * 0.65) * 0.04,
      ParamHipY: 0,
      ParamWingLSpread: 0.02 + Math.sin(t * 1.48) * 0.03,
      ParamWingRSpread: 0.02 + Math.sin(t * 1.48) * 0.03,
      ParamForearmL: Math.sin(t * 1.48 - 0.3) * 0.04,
      ParamForearmR: Math.sin(t * 1.48 - 0.3) * 0.04,
      ParamWingLFlap: Math.sin(t * 1.48 - 0.55) * 0.06,
      ParamWingRFlap: Math.sin(t * 1.48 - 0.55) * 0.06,
      ParamLegL: 0,
      ParamLegR: 0,
      ParamKneeL: 0,
      ParamKneeR: 0,
      ParamTailSpread: 0.16 + Math.sin(t * 1.48 - 0.4) * 0.08,
    };
  }

  if (action === 'walk') return walk(t);

  if (action === 'wave') {
    const p = (t / 3.6) % 1;
    const raise = ease((p - 0.06) / 0.25) * ease((0.92 - p) / 0.25);
    const greet = pulse(p, 0, 0.32, 0.96);
    const wave = (lag: number) => pulse(p - lag, 0.24, 0.34, 0.46) + pulse(p - lag, 0.46, 0.55, 0.68);
    return {
      footLock: 1,
      ParamHipX: -0.24 * greet, ParamHipY: -0.04 * pulse(p, 0, 0.12, 0.32),
      ParamBodyAngleX: 5 * greet, ParamBodyAngleZ: -2.4 * greet,
      ParamAngleX: 6 * raise, ParamAngleZ: 7 * greet,
      ParamWingLSpread: 1.23 * raise + 0.10 * wave(0),
      ParamForearmL: -0.22 * raise + 0.52 * wave(0.035),
      ParamWingLFlap: -0.22 * raise + 0.60 * wave(0.067),
      ParamWingRSpread: 0.16 * greet, ParamForearmR: -0.12 * raise,
      ParamWingRFlap: 0.08 * greet, ParamTailSpread: 0.15 + 0.18 * greet,
    };
  }

  if (action === 'balance') {
    const p = (t / 4.8) % 1;
    const hold = (start: number, end: number) => ease((p - start) / 0.24) * ease((end - p) / 0.24);
    const weight = hold(0, 1);
    const knee = hold(0.14, 0.865);
    const lift = hold(0.18, 0.83);
    const reach = hold(0.09, 0.93);
    const sway = Math.sin(TAU * p * 2) * lift;
    return {
      footLock: 1, footLiftL: 2.45 * lift,
      ParamHipX: -0.84 * weight, ParamHipY: -0.06 * (weight - lift),
      ParamLegL: 0.21 * knee, ParamKneeL: 1.04 * knee,
      ParamKneeR: 0.18 * (weight - lift),
      ParamBodyAngleZ: -2.8 * weight + sway, ParamBodyAngleX: 7 * reach,
      ParamAngleY: 5 * lift, ParamAngleZ: 4 * reach,
      ParamWingLSpread: 0.54 * reach - sway * 0.06,
      ParamWingRSpread: 0.95 * weight + sway * 0.08,
      ParamForearmL: 0.32 * lift, ParamForearmR: -0.19 * reach,
      ParamWingLFlap: 0.26 * lift, ParamWingRFlap: -0.32 * knee,
      ParamTailSpread: 0.15 + 0.46 * lift,
    };
  }

  if (action === 'crouch') {
    // Ground-pinned deep diamond squat: talons stay planted on floor, knees flare cleanly outward, wings poised wide for balance!
    const hold = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 1.5 - Math.PI / 2));
    return {
      footLock: 1,
      ParamHipY: -0.82 * hold,
      ParamBodyAngleY: -7 * hold,
      ParamAngleY: 6 * hold,
      ParamLegL: 0.16 * hold,
      ParamLegR: 0.16 * hold,
      ParamKneeL: 0.98 * hold,
      ParamKneeR: 0.98 * hold,
      ParamWingLSpread: 0.42 * hold,
      ParamWingRSpread: 0.42 * hold,
      ParamForearmL: -0.14 * hold,
      ParamForearmR: -0.14 * hold,
      ParamWingLFlap: 0.18 * hold,
      ParamWingRFlap: 0.18 * hold,
      ParamTailSpread: 0.35 + 0.5 * hold,
    };
  }

  if (action === 'jump') {
    const p = (t * 0.55) % 1;
    const dip = pulse(p, 0, 0.145, 0.24);
    const flight = Math.max(0, Math.min(1, (p - 0.24) / 0.54));
    const air = 4 * flight * (1 - flight);
    const land = pulse(p, 0.78, 0.855, 1);
    const hipY = -0.55 * dip + 0.94 * air - 0.38 * land;
    const knee = 0.78 * dip + 0.38 * air + 0.56 * land;
    const wingS = -0.20 * dip + 1.25 * pulse(p, 0.18, 0.43, 0.91);
    const fore = -0.32 * dip + 0.42 * pulse(p, 0.22, 0.5, 0.80) - 0.2 * land;
    const flap = 0.65 * pulse(p, 0.26, 0.44, 0.59) - 0.52 * pulse(p, 0.59, 0.74, 0.96);
    const legOut = 0.16 * air;
    return {
      footLock: 1 - ease(air / 0.32),
      ParamHipY: hipY,
      ParamBodyAngleY: hipY * 6,
      ParamLegL: legOut,
      ParamLegR: legOut * 0.65,
      ParamKneeL: knee,
      ParamKneeR: knee * 0.78,
      ParamWingLSpread: wingS,
      ParamWingRSpread: wingS,
      ParamForearmL: fore,
      ParamForearmR: fore,
      ParamWingLFlap: flap,
      ParamWingRFlap: flap,
      ParamTailSpread: 0.25 + Math.max(0, hipY) * 0.85,
      ParamFlameGlow: 1.05 + Math.max(0, hipY) * 0.6,
    };
  }

  if (action === 'stretch') {
    // 慵懒伸懒腰: both arms stretch high overhead (+90°!), forearms arc gracefully, deep ribcage inhale & gentle yawn!
    const s = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.15 - Math.PI / 2));
    return {
      footLock: 1,
      ParamHipY: 0.12 * s,
      ParamBodyAngleY: 9 * s,
      ParamBodyAngleZ: Math.sin(t * 0.9) * 5 * s,
      ParamAngleY: 12 * s,
      ParamAngleZ: -8 * s,
      ParamWingLSpread: 1.85 * s,
      ParamWingRSpread: 1.85 * s,
      ParamForearmL: -0.38 * s,
      ParamForearmR: -0.38 * s,
      ParamWingLFlap: 0.35 * s,
      ParamWingRFlap: 0.35 * s,
      ParamFeatherFluff: 1.35,
      ParamTailSpread: 0.65 * s,
      ParamEyeLOpen: 1 - 0.82 * s,
      ParamEyeROpen: 1 - 0.82 * s,
      ParamEyeLSmile: 0.55 * s,
      ParamEyeRSmile: 0.55 * s,
      ParamMouthOpenY: 0.42 * s,
      ParamMouthFunnel: 0.45 * s,
    };
  }

  if (action === 'hug') {
    // 抱胸掩面 (Inspired by Ref #2!): Right feathered forearm lifts diagonally up over chest/chin (半翼掩面)
    // while Left forearm folds cleanly horizontally across her chest (优雅抱胸)!
    // Dynamic Z-sorting brings both forearms cleanly IN FRONT of bust feathers & lower face!
    const s = 0.5 + 0.5 * Math.sin(t * 1.2 - Math.PI / 2);
    const hold = 0.45 + 0.55 * s;
    return {
      footLock: 1,
      ParamAngleX: -8 * hold,
      ParamAngleY: -4 * hold,
      ParamAngleZ: 6 * hold,
      ParamBodyAngleX: -5 * hold,
      ParamBodyAngleZ: 3.5 * hold,
      ParamWingLSpread: -0.26 * hold,
      ParamWingRSpread: -0.22 * hold,
      ParamForearmL: -1.18 * hold, // Left forearm crosses neatly across chest (抱胸)
      ParamForearmR: -1.48 * hold, // Right feathered wing lifts upward shielding lower face & chest (半翼掩面!)
      ParamWingLFlap: -0.32 * hold,
      ParamWingRFlap: 0.22 * hold,
      ParamTailSpread: 0.22 + 0.15 * hold,
    };
  }

  if (action === 'splits') {
    // 高难一字马: full 155° horizontal splits on the floor with upright aristocratic posture & framing wings!
    const hold = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.9 - Math.PI / 2));
    return {
      ParamHipY: -0.88 * hold,
      ParamLegL: 1.48 * hold,
      ParamLegR: 1.48 * hold,
      ParamKneeL: 0,
      ParamKneeR: 0,
      ParamBodyAngleZ: Math.sin(t * 1.1) * 4 * hold,
      ParamWingLSpread: 0.55 * hold,
      ParamWingRSpread: 0.55 * hold,
      ParamForearmL: 0.28 * hold,
      ParamForearmR: 0.28 * hold,
      ParamWingLFlap: 0.25 * hold,
      ParamWingRFlap: 0.25 * hold,
      ParamTailSpread: 0.95 * hold,
      ParamFlameGlow: 1.35,
    };
  }

  if (action === 'streetdance') {
    // 街舞律动 (Complex Live-Streaming Dance Stress Test!):
    // Fast groovy hip isolation, alternating overhead shoulder + sharp forearm pops (小臂定点), deep knee bounces & head accents!
    const beat = t * 4.4;
    const half = beat * 0.5;
    const bounce = Math.abs(Math.sin(beat));
    const popL = Math.sin(half);
    const popR = Math.cos(half);
    return {
      ParamHipX: Math.sin(half) * 0.36,
      ParamHipY: -0.28 * bounce + 0.12 * Math.max(0, Math.sin(beat * 0.25)),
      ParamBodyAngleX: Math.sin(half) * 14,
      ParamBodyAngleZ: -Math.cos(half) * 9,
      ParamBodyAngleY: -4 * bounce,
      ParamAngleX: -Math.sin(half) * 14,
      ParamAngleZ: Math.cos(half) * 11,
      ParamWingLSpread: 0.45 + popL * 0.95,
      ParamWingRSpread: 0.45 + popR * 0.95,
      ParamForearmL: -0.25 + Math.cos(beat) * 0.95,
      ParamForearmR: -0.25 - Math.sin(beat) * 0.95,
      ParamWingLFlap: Math.sin(beat - 0.5) * 0.65,
      ParamWingRFlap: Math.cos(beat - 0.5) * 0.65,
      ParamLegL: Math.max(0, popL) * 0.38,
      ParamLegR: Math.max(0, popR) * 0.38,
      ParamKneeL: 0.42 * bounce + Math.max(0, -popL) * 0.35,
      ParamKneeR: 0.42 * bounce + Math.max(0, -popR) * 0.35,
      ParamTailSpread: 0.55 + bounce * 0.55,
      ParamFlameGlow: 1.35 + bounce * 0.35,
    };
  }

  if (action === 'spread') {
    const beat = 0.5 + 0.5 * Math.sin(t * 1.65 - Math.PI / 2);
    const flapWave = Math.sin(t * 1.65 - 0.65);
    return {
      ParamHipY: 0.12 + beat * 0.22,
      ParamBodyAngleY: -2.5 + beat * 5.5,
      ParamWingLSpread: 0.32 + beat * 0.82,
      ParamWingRSpread: 0.32 + beat * 0.82,
      ParamForearmL: 0.12 + flapWave * 0.38,
      ParamForearmR: 0.12 + flapWave * 0.38,
      ParamWingLFlap: 0.22 + flapWave * 0.6,
      ParamWingRFlap: 0.22 + flapWave * 0.6,
      ParamFeatherFluff: 1.28,
      ParamTailSpread: 0.45 + beat * 0.78,
      ParamFlameGlow: 1.25 + beat * 0.35,
      ParamKneeL: beat * 0.14,
      ParamKneeR: beat * 0.14,
    };
  }

  if (action === 'hover') {
    const floatWave = Math.sin(t * 1.35);
    const wingStroke = Math.sin(t * 1.35 - 0.55);
    return {
      ParamHipX: Math.sin(t * 0.7) * 0.12,
      ParamHipY: 0.58 + floatWave * 0.22,
      ParamBodyAngleZ: Math.sin(t * 0.7) * 3.8,
      ParamBodyAngleY: 3.5 + floatWave * 2.5,
      ParamWingLSpread: 0.48 + wingStroke * 0.36,
      ParamWingRSpread: 0.48 + wingStroke * 0.36,
      ParamForearmL: Math.sin(t * 1.35 - 0.9) * 0.35,
      ParamForearmR: Math.sin(t * 1.35 - 0.9) * 0.35,
      ParamWingLFlap: Math.sin(t * 1.35 - 1.15) * 0.68,
      ParamWingRFlap: Math.sin(t * 1.35 - 1.15) * 0.68,
      ParamFeatherFluff: 1.18,
      ParamLegL: 0.16 + Math.sin(t * 1.35) * 0.06,
      ParamLegR: -0.06,
      ParamKneeL: 0.44 + Math.sin(t * 1.35) * 0.12,
      ParamKneeR: 0.22 - Math.sin(t * 1.35) * 0.08,
      ParamTailSpread: 0.55 + Math.abs(wingStroke) * 0.35,
      ParamFlameGlow: 1.25,
    };
  }

  if (action === 'bow') {
    const hold = Math.pow(0.5 + 0.5 * Math.sin(t * 1.15 - Math.PI / 2), 0.75);
    return {
      footLock: 1,
      ParamAngleY: -hold * 16,
      ParamAngleZ: hold * 4.5,
      ParamBodyAngleY: -hold * 8.5,
      ParamBodyAngleZ: hold * 3.2,
      ParamHipY: -hold * 0.14,
      ParamWingLSpread: -hold * 0.24,
      ParamWingRSpread: -hold * 0.24,
      ParamForearmL: -hold * 0.48,
      ParamForearmR: -hold * 0.48,
      ParamWingLFlap: -hold * 0.32,
      ParamWingRFlap: -hold * 0.32,
      ParamTailSpread: 0.1 - hold * 0.22,
      ParamEyeLOpen: 1 - hold * 0.85,
      ParamEyeROpen: 1 - hold * 0.85,
      ParamEyeLSmile: hold * 0.65,
      ParamEyeRSmile: hold * 0.65,
    };
  }

  // Keep the star eyes and expression local to this action.
  const surge = 0.5 + 0.5 * Math.sin(t * 2.1);
  return {
    ...divine,
    ParamHipY: 0.42 + surge * 0.18,
    ParamAngleY: 7 + surge * 5,
    ParamBodyAngleY: 5 + surge * 3,
    ParamWingLSpread: 1.0 + surge * 0.32,
    ParamWingRSpread: 1.0 + surge * 0.32,
    ParamForearmL: 0.28 + Math.sin(t * 2.1 - 0.35) * 0.26,
    ParamForearmR: 0.28 + Math.sin(t * 2.1 - 0.35) * 0.26,
    ParamWingLFlap: 0.52 + Math.sin(t * 2.1 - 0.55) * 0.4,
    ParamWingRFlap: 0.52 + Math.sin(t * 2.1 - 0.55) * 0.4,
    ParamFeatherFluff: 1.48,
    ParamTailSpread: 1.1 + surge * 0.25,
    ParamFlameGlow: 1.65 + surge * 0.15,
    ParamEyeStarry: 0.92,
    ParamKneeL: 0.22,
    ParamKneeR: 0.14,
  };
}

// Blend the last composed pose before physics, so interruptions can start
// mid-transition without feeding a blink or a spring offset back into itself.
export class MotionPlayer {
  private action: ActionMotionId = 'idle';
  private mode: TrackingMode = 'cursor';
  private elapsed = 0;
  private blendTime = 0;
  private duration = 0;
  private from?: ParamValues;
  private last?: ParamValues;

  apply(
    dt: number,
    action: ActionMotionId,
    mode: TrackingMode,
    base: ParamValues,
    time: number,
    tracked?: Partial<ParamValues>
  ) {
    if (action !== this.action || mode !== this.mode) {
      this.from = this.last;
      const wide = this.from && Math.max(this.from.ParamLegL, this.from.ParamLegR) > 0.6;
      this.duration = action === 'splits' || wide ? 0.58 : 0.36;
      this.blendTime = 0;
      if (action !== this.action || this.mode === 'manual') {
        // Close a split before starting a step or takeoff. From a balance,
        // continue on the supporting side instead of lifting both feet.
        this.elapsed = wide && (action === 'walk' || action === 'jump') ? -this.duration : 0;
        if (action === 'walk' && this.from?.footLiftL) this.elapsed = STRIDE_SECONDS / 2;
      }
      this.action = action;
      this.mode = mode;
    }

    if (mode !== 'manual' && !(mode === 'webcam' && action === 'idle')) {
      const pose = evaluateActionMotion(action, Math.max(0, this.elapsed));
      this.elapsed += dt;
      for (const key of Object.keys(pose) as (keyof ParamValues)[]) {
        const v = pose[key]!;
        base[key] = key.startsWith('ParamAngle') || key.startsWith('ParamBodyAngle') ? base[key] + v : v;
      }
      if (mode === 'demo' && action === 'idle') {
        const w = time * 1.1;
        base.ParamWingLSpread = base.ParamWingRSpread = 0.35 + Math.sin(w) * 0.21;
        base.ParamForearmL = base.ParamForearmR = Math.sin(w - 0.35) * 0.28;
        base.ParamWingLFlap = base.ParamWingRFlap = Math.sin(w - 0.55) * 0.35;
        base.ParamTailSpread = 0.46 + Math.sin(w) * 0.18;
      }
    }

    // Keep the live face during playback. Idle returns the entire
    // skeleton to the camera without interrupting the stream.
    if (tracked) {
      if (action === 'idle') Object.assign(base, tracked);
      else {
        for (const { id } of trackedFace) base[id] = tracked[id] ?? base[id];
      }
    }

    if (this.from) {
      const mix = ease(this.blendTime / this.duration);
      for (const key of Object.keys(base) as (keyof ParamValues)[]) {
        base[key] = this.from[key] + (base[key] - this.from[key]) * mix;
      }
      // Switching input modes mid-stride can blend opposite support
      // phases. Transfer any common lift back to the ground.
      const commonLift = Math.min(base.footLiftL, base.footLiftR);
      base.footLiftL -= commonLift;
      base.footLiftR -= commonLift;
      this.blendTime += dt;
      if (this.blendTime >= this.duration) this.from = undefined;
    }
    this.last = { ...base };
  }
}
