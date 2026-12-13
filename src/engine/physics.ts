import type { ParamValues, PhysicsConfig } from '../types/live2d';
import { MultiPendulumChain } from './bezierWarp';

/**
 * Flagship White Phoenix Live2D Physics3 Engine
 *
 * Implements 18 live physically-coupled spring/pendulum channels including:
 * - 3-STAGE SYNCHRONIZED BREATH-TO-FEATHER AERODYNAMIC CASCADE:
 *     Stage 1 (ParamFeatherBreath1): immediate chest/bust & upper wing covert breath lift
 *     Stage 2 (ParamFeatherBreath2): phase-lagged flank, secondary wing fan, inner hip & inner tail glide
 *     Stage 3 (ParamFeatherBreath3): deeper phase-lagged crimson primary tips, outer hip fan & outer tail plumes!
 * - Independent twin eyelet-lace hair ribbons (ParamLaceUpper & ParamLaceLower on distinct natural frequencies)
 * - Independent left & right primary wingtip aerodynamic follow-through (ParamWingTipL / ParamWingTipR)
 * - 3-stage cascading silky pearl-white hair chains (front bangs, side locks, 3-curtain back hair)
 * - 2D liquid Golden-Amber Eye Jelly + golden eyelash micro-wiggle
 * - Translucent champagne silk brocade wave, heavier metallic gold chain pendulum, and 5-layer tail sway!
 */
export class Live2DPhysicsEngine {
  // 3-Stage Synchronized Breathing Feather Aerodynamic Chain!
  private featherBreathChain = new MultiPendulumChain([
    { length: 0.72, reaction: 1.05, damping: 4.8, stiffness: 56, scale: 1.0 },
    { length: 1.05, reaction: 1.22, damping: 4.1, stiffness: 40, scale: 1.15 },
    { length: 1.38, reaction: 1.35, damping: 3.4, stiffness: 28, scale: 1.28 },
  ]);

  // Independent Left & Right Wingtip Aerodynamic Follow-Through
  private wingTipLChain = new MultiPendulumChain([
    { length: 1.15, reaction: 1.25, damping: 4.2, stiffness: 36, scale: 1.12 },
  ]);
  private wingTipRChain = new MultiPendulumChain([
    { length: 1.15, reaction: 1.25, damping: 4.2, stiffness: 36, scale: 1.12 },
  ]);

  // Hair chains (sleek long pearl-white strands)
  private hairFrontChain = new MultiPendulumChain([
    { length: 0.8, reaction: 0.95, damping: 6.2, stiffness: 52, scale: 1.0 },
  ]);

  private hairSideChain = new MultiPendulumChain([
    { length: 1.05, reaction: 1.05, damping: 5.0, stiffness: 42, scale: 0.88 },
    { length: 1.42, reaction: 1.22, damping: 3.9, stiffness: 30, scale: 1.18 },
  ]);

  private hairBackChain = new MultiPendulumChain([
    { length: 1.2, reaction: 0.92, damping: 4.8, stiffness: 36, scale: 0.88 },
    { length: 1.55, reaction: 1.12, damping: 3.8, stiffness: 28, scale: 1.18 },
  ]);

  // Independent Twin White Eyelet-Lace Hair Ribbons (distinct lengths -> organic out-of-phase flutter!)
  private laceUpperChain = new MultiPendulumChain([
    { length: 0.95, reaction: 1.32, damping: 3.3, stiffness: 32, scale: 1.15 },
  ]);
  private laceLowerChain = new MultiPendulumChain([
    { length: 1.32, reaction: 1.45, damping: 2.8, stiffness: 23, scale: 1.25 },
  ]);

  // Golden Eye Jelly & Golden Lash Flutter
  private eyeJellyXChain = new MultiPendulumChain([
    { length: 0.52, reaction: 1.35, damping: 4.2, stiffness: 96, scale: 1.0 },
  ]);
  private eyeJellyYChain = new MultiPendulumChain([
    { length: 0.52, reaction: 1.45, damping: 4.0, stiffness: 98, scale: 1.0 },
  ]);
  private lashWiggleChain = new MultiPendulumChain([
    { length: 0.42, reaction: 1.55, damping: 5.6, stiffness: 124, scale: 1.0 },
  ]);

  // Translucent Champagne Silk, Heavier Metallic Gold Chains & 5-Layer Tail Plumes
  private silkChain = new MultiPendulumChain([
    { length: 1.15, reaction: 1.2, damping: 3.4, stiffness: 28, scale: 0.9 },
    { length: 1.48, reaction: 1.38, damping: 2.8, stiffness: 22, scale: 1.22 },
  ]);

  private goldChainPendulum = new MultiPendulumChain([
    { length: 1.38, reaction: 1.05, damping: 2.6, stiffness: 44, scale: 1.12 },
  ]);

  private tailPlumeChain = new MultiPendulumChain([
    { length: 1.25, reaction: 1.0, damping: 4.0, stiffness: 30, scale: 0.9 },
    { length: 1.62, reaction: 1.25, damping: 3.1, stiffness: 22, scale: 1.22 },
  ]);

  private prevAngleX = 0;
  private prevAngleY = 0;
  private prevAngleZ = 0;
  private prevBodyX = 0;
  private prevBodyZ = 0;
  private prevHipX = 0;
  private prevHipY = 0;
  private prevWingL = 0;
  private prevWingR = 0;
  private prevForearmL = 0;
  private prevForearmR = 0;
  private prevGazeX = 0;
  private prevGazeY = 0;
  private prevEyeOpen = 1;
  private prevBreath = 0.5;

  private elapsed = 0;
  private blinkTimer = 2.8;
  private blinkPhase = -1;

  public reset(): void {
    this.featherBreathChain.reset();
    this.wingTipLChain.reset();
    this.wingTipRChain.reset();
    this.hairFrontChain.reset();
    this.hairSideChain.reset();
    this.hairBackChain.reset();
    this.laceUpperChain.reset();
    this.laceLowerChain.reset();
    this.eyeJellyXChain.reset();
    this.eyeJellyYChain.reset();
    this.lashWiggleChain.reset();
    this.silkChain.reset();
    this.goldChainPendulum.reset();
    this.tailPlumeChain.reset();
    this.blinkPhase = -1;
    this.blinkTimer = 2.6;
  }

  public getElapsed(): number {
    return this.elapsed;
  }

  public update(
    dtRaw: number,
    input: ParamValues,
    config: PhysicsConfig,
    allowAutoBlink: boolean
  ): ParamValues {
    const dt = Math.min(Math.max(dtRaw, 0.001), 0.05);
    this.elapsed += dt;

    const out: ParamValues = { ...input };

    // 1. Deep, Organic Aristocratic Breathing Cycle (slightly slower inhale -> soft buoyant exhale pause)
    if (config.breathEnabled) {
      const phase = this.elapsed * 1.48 * config.breathSpeed;
      // Asymmetric physiological breath envelope (smooth inhale peak + natural exhale release)
      const s = 0.5 + 0.5 * Math.sin(phase - 0.18 * Math.sin(phase));
      out.ParamBreath = Math.min(1, Math.max(0, s * Math.min(1.4, config.breathAmp)));
    }

    // 2. Subtle Phoenix Flame Living Embers Pulse
    if (config.flamePulse) {
      const firePulse =
        0.11 * Math.sin(this.elapsed * 3.1) +
        0.06 * Math.sin(this.elapsed * 6.8 + 1.1) +
        0.04 * (out.ParamBreath - 0.5);
      out.ParamFlameGlow = Math.max(0, Math.min(1.8, out.ParamFlameGlow + firePulse));
    }

    // 3. Natural Aristocratic Slow Auto-Blink (slightly languid grace matching her half-lidded eyes!)
    if (config.autoBlink && allowAutoBlink) {
      if (this.blinkPhase < 0) {
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
          this.blinkPhase = 0;
          const isDoubleBlink = Math.random() < 0.14;
          const jitter = 0.7 + Math.random() * 0.65;
          this.blinkTimer = isDoubleBlink ? 0.34 : Math.max(1.5, config.blinkInterval * jitter);
        }
      } else {
        const blinkDuration = 0.23;
        this.blinkPhase += dt / blinkDuration;
        if (this.blinkPhase >= 1) {
          this.blinkPhase = -1;
        } else {
          const p = this.blinkPhase;
          const closedAmount =
            p < 0.38
              ? Math.sin((p / 0.38) * (Math.PI / 2))
              : Math.cos(((p - 0.38) / 0.62) * (Math.PI / 2));
          const mult = Math.max(0, 1 - closedAmount);
          out.ParamEyeLOpen *= mult;
          out.ParamEyeROpen *= mult;
        }
      }
    }

    // 4. Multi-Stage Coupled Physics3 Simulation
    if (config.enabled) {
      const vx = (out.ParamAngleX - this.prevAngleX) / dt;
      const vy = (out.ParamAngleY - this.prevAngleY) / dt;
      const vz = (out.ParamAngleZ - this.prevAngleZ) / dt;
      const vbx = (out.ParamBodyAngleX - this.prevBodyX) / dt;
      const vbz = (out.ParamBodyAngleZ - this.prevBodyZ) / dt;
      const vhx = (out.ParamHipX - this.prevHipX) / dt;
      const vhy = (out.ParamHipY - this.prevHipY) / dt;
      const vwl = (out.ParamWingLSpread - this.prevWingL) / dt;
      const vwr = (out.ParamWingRSpread - this.prevWingR) / dt;
      const vfl = (out.ParamForearmL - this.prevForearmL) / dt;
      const vfr = (out.ParamForearmR - this.prevForearmR) / dt;
      const vgx = (out.ParamEyeBallX - this.prevGazeX) / dt;
      const vgy = (out.ParamEyeBallY - this.prevGazeY) / dt;
      const avgEyeOpen = (out.ParamEyeLOpen + out.ParamEyeROpen) * 0.5;
      const vEyeOpen = (avgEyeOpen - this.prevEyeOpen) / dt;
      const vBreath = (out.ParamBreath - this.prevBreath) / dt;

      const kMult = config.hairStiffness;
      const dMult = config.hairDamping;
      const clothMult = config.clothIntensity;
      const featherMult = config.featherDynamics;
      const jellyMult = config.eyeJellyIntensity;

      // Ambient ethereal gallery updraft (gentle thermal breeze from her phoenix flames!)
      const breeze1 = Math.sin(this.elapsed * 1.25) * 0.052 + Math.sin(this.elapsed * 2.45 + 0.7) * 0.018;
      const breeze2 = Math.sin(this.elapsed * 0.95 + 1.4) * 0.064 + Math.sin(this.elapsed * 2.05) * 0.022;
      const updraft = Math.sin(this.elapsed * 1.75 + 0.4) * 0.045;

      // === A. 3-STAGE SYNCHRONIZED BREATH-TO-FEATHER AERODYNAMIC CASCADE ===
      // Every single inhale drives a physically damped travelling wave through all feather tiers:
      //   Tier 1 (Bust / Upper Wing Coverts) -> Tier 2 (Waist Flanks / Wing Secondaries / Inner Hips / Inner Tail)
      //   -> Tier 3 (Primary Crimson Flight Feathers / Outer Hip Blades / Outer Flaring Tail)!
      const breathCentered = (out.ParamBreath - 0.5) * 2.0; // -1..+1
      const wingBreathBoost = ((out.ParamWingLSpread + out.ParamWingRSpread) * 0.5) * 0.35;
      const featherTarget = (breathCentered * 0.52 + updraft * 0.8 + wingBreathBoost) * featherMult;
      const featherImpulse = 7 * featherMult * Math.tanh(
        (vBreath * 0.42 +
          vhy * 0.85 +
          (Math.abs(vwl) + Math.abs(vwr)) * 0.55 +
          (Math.abs(vfl) + Math.abs(vfr)) * 0.35) / 2
      );
      const [fb1, fb2, fb3] = this.featherBreathChain.step(
        dt,
        featherTarget,
        featherImpulse,
        kMult * 0.92,
        dMult * 0.88
      );
      out.ParamFeatherBreath1 = fb1;
      out.ParamFeatherBreath2 = fb2;
      out.ParamFeatherBreath3 = fb3;

      // === B. WINGTIP AERODYNAMIC FOLLOW-THROUGH (L & R) ===
      const wingLTarget =
        (breathCentered * 0.28 + out.ParamWingLFlap * 0.45 + breeze2 * 0.9) * featherMult;
      const wingRTarget =
        (breathCentered * 0.28 + out.ParamWingRFlap * 0.45 - breeze2 * 0.9) * featherMult;
      // A fast downstroke should trail the elbow without holding the tip
      // against the pendulum limit throughout the return stroke.
      const wingImpulse = (shoulder: number, elbow: number, roll: number) =>
        8 * featherMult * Math.tanh((-shoulder * 1.45 - elbow * 1.15 - vhy * 1.15 + roll * 0.04) / 2);
      const wingLImpulse = wingImpulse(vwl, vfl, -vbz);
      const wingRImpulse = wingImpulse(vwr, vfr, vbz);
      const [wtL] = this.wingTipLChain.step(dt, wingLTarget, wingLImpulse, kMult * 0.9, dMult * 0.92);
      const [wtR] = this.wingTipRChain.step(dt, wingRTarget, wingRImpulse, kMult * 0.9, dMult * 0.92);
      out.ParamWingTipL = wtL;
      out.ParamWingTipR = wtR;

      // === C. SILKY PEARL-WHITE HAIR CHAINS ===
      const headGravityTilt = (-out.ParamAngleZ / 30) * 0.72 + (-out.ParamBodyAngleZ / 15) * 0.35;
      const hairImpulse = (-vx * 0.017 - vz * 0.025 - vbz * 0.032 - vhx * 0.55) * 5;

      const [hf] = this.hairFrontChain.step(
        dt,
        headGravityTilt * 0.65 + breeze1 * 0.72,
        hairImpulse * 0.85,
        kMult,
        dMult
      );
      out.ParamHairFront = hf;

      const [hs1, hs2] = this.hairSideChain.step(
        dt,
        headGravityTilt + breeze1,
        hairImpulse * 1.18,
        kMult,
        dMult
      );
      out.ParamHairSide1 = hs1;
      out.ParamHairSide2 = hs2;

      const [hb1, hb2] = this.hairBackChain.step(
        dt,
        headGravityTilt * 0.9 - (out.ParamAngleX / 30) * 0.24 + breeze2,
        hairImpulse * 0.98,
        kMult,
        dMult
      );
      out.ParamHairBack1 = hb1;
      out.ParamHairBack2 = hb2;

      // === D. INDEPENDENT TWIN WHITE EYELET-LACE HAIR RIBBONS ===
      const laceBaseTarget = (headGravityTilt * 0.95 + breeze1 * 2.1 + breathCentered * 0.16) * clothMult;
      const laceLowerTarget = (headGravityTilt * 1.05 + breeze2 * 2.4 - breathCentered * 0.12) * clothMult;
      const [laceUp] = this.laceUpperChain.step(
        dt,
        laceBaseTarget,
        hairImpulse * 1.05 * clothMult,
        kMult * 0.85,
        dMult * 0.85
      );
      const [laceLow] = this.laceLowerChain.step(
        dt,
        laceLowerTarget,
        hairImpulse * 0.82 * clothMult,
        kMult * 0.78,
        dMult * 1.1
      );
      out.ParamLaceUpper = laceUp;
      out.ParamLaceLower = laceLow;

      // === E. GOLDEN-AMBER EYE JELLY & GOLDEN EYELASH MICRO-WIGGLE ===
      const jellyImpulseX = (-vgx * 0.95 - vx * 0.016 - vz * 0.018) * 18 * jellyMult;
      const jellyImpulseY = (-vgy * 0.95 + vy * 0.018 + vEyeOpen * 0.55) * 18 * jellyMult;
      const [ejX] = this.eyeJellyXChain.step(dt, 0, jellyImpulseX, 1.0, 0.85);
      const [ejY] = this.eyeJellyYChain.step(dt, 0, jellyImpulseY, 1.0, 0.85);
      out.ParamEyeJellyX = ejX;
      out.ParamEyeJellyY = ejY;

      const lashImpulse = (vEyeOpen * 0.78 - vz * 0.018) * 16 * jellyMult;
      const [lashOut] = this.lashWiggleChain.step(dt, breathCentered * 0.06, lashImpulse, 1.0, 1.0);
      out.ParamLashWiggle = lashOut;

      // === F. CHAMPAGNE SILK DRAPES, METALLIC GOLD CHAINS & 5-LAYER TAIL PLUMES ===
      const bodyGravityTilt =
        (-out.ParamBodyAngleZ / 15) * 0.88 +
        (-out.ParamBodyAngleX / 18) * 0.26 -
        out.ParamHipX * 0.35;
      const clothImpulse =
        (-vbx * 0.042 - vbz * 0.055 - vhx * 1.25 - vx * 0.008 + (vfl - vfr) * 0.25) * 3.2 * clothMult;

      const [, silkTip] = this.silkChain.step(
        dt,
        (bodyGravityTilt * 1.15 + breeze1 * 1.55) * clothMult,
        clothImpulse * 0.78,
        kMult * 0.85,
        dMult * 1.5
      );
      out.ParamSilkSway = silkTip;

      // Metallic gold chains have crisper natural frequency & slower damping (delicate metallic swing!)
      const [chainOut] = this.goldChainPendulum.step(
        dt,
        (bodyGravityTilt * 1.05 + breeze2 * 0.65) * clothMult,
        clothImpulse * 1.15,
        kMult * 1.08,
        dMult * 0.72
      );
      out.ParamChainSway = chainOut;

      const [, tailTip] = this.tailPlumeChain.step(
        dt,
        (bodyGravityTilt * 1.08 + breeze2 * 1.35) * featherMult,
        clothImpulse * 1.12,
        kMult * 0.88,
        dMult * 1.35
      );
      out.ParamTailSway = tailTip;
    }

    this.prevAngleX = out.ParamAngleX;
    this.prevAngleY = out.ParamAngleY;
    this.prevAngleZ = out.ParamAngleZ;
    this.prevBodyX = out.ParamBodyAngleX;
    this.prevBodyZ = out.ParamBodyAngleZ;
    this.prevHipX = out.ParamHipX;
    this.prevHipY = out.ParamHipY;
    this.prevWingL = out.ParamWingLSpread;
    this.prevWingR = out.ParamWingRSpread;
    this.prevForearmL = out.ParamForearmL;
    this.prevForearmR = out.ParamForearmR;
    this.prevGazeX = out.ParamEyeBallX;
    this.prevGazeY = out.ParamEyeBallY;
    this.prevEyeOpen = (out.ParamEyeLOpen + out.ParamEyeROpen) * 0.5;
    this.prevBreath = out.ParamBreath;

    return out;
  }
}
