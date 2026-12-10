import type { FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { FaceTrackingConfig, ParamId, ParamValues, TrackingTelemetry } from '../types/live2d';
import { OneEuroFilter } from './bezierWarp';

interface CalibrationOffsets {
  yaw: number;
  pitch: number;
  roll: number;
  mouthOpen: number;
  shoulderMidX: number;
  shoulderMidY: number;
  shoulderTiltDeg: number;
  shoulderTwistZ: number;
}

export interface Landmark3D {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

const WASM_LOCAL = './mediapipe/wasm';
const FACE_MODEL_LOCAL = './mediapipe/face_landmarker.task';
const POSE_MODEL_LOCAL = './mediapipe/pose_landmarker_lite.task';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function matrixToEulerDeg(m: Float32Array | number[]): { yaw: number; pitch: number; roll: number } {
  const r00 = m[0];
  const r01 = m[1];
  const r02 = m[2];
  const r10 = m[4];
  const r11 = m[5];
  const r12 = m[6];
  const r20 = m[8];
  const r21 = m[9];
  const r22 = m[10];

  const sy = Math.sqrt(r00 * r00 + r10 * r10);
  const singular = sy < 1e-6;
  let pitch: number;
  let yaw: number;
  let roll: number;

  if (!singular) {
    pitch = Math.atan2(r21, r22);
    yaw = Math.atan2(-r20, sy);
    roll = Math.atan2(r10, r00);
  } else {
    pitch = Math.atan2(-r12, r11);
    yaw = Math.atan2(-r20, sy);
    roll = 0;
  }

  const rad2deg = 180 / Math.PI;
  return { yaw: yaw * rad2deg, pitch: pitch * rad2deg, roll: roll * rad2deg };
}

/**
 * Offline Holistic Full-Body + ARKit 52 Facial Motion Capture Engine
 * powered locally by MediaPipe FaceLandmarker + PoseLandmarker (zero cloud calls)
 * with adaptive per-channel One-Euro Filters.
 *
 * Maps 33 full-body skeleton landmarks directly onto:
 * - Spine/torso lean, twist & hip weight shift
 * - Arm elevation & elbow angles -> 2-joint articulated White Phoenix wings!
 * - Hip & knee visibility -> independent articulated avian talon legs!
 */
export class WebcamFaceTracker {
  private faceLandmarker: FaceLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private running = false;
  private sessionSeq = 0;
  private lastVideoTime = -1;
  private lastStepMs = performance.now();
  private frameCounter = 0;
  private fpsTimestamp = performance.now();
  private currentFps = 0;

  private calibration: CalibrationOffsets = {
    yaw: 0,
    pitch: 0,
    roll: 0,
    mouthOpen: 0,
    shoulderMidX: 0.5,
    shoulderMidY: 0.55,
    shoulderTiltDeg: 0,
    shoulderTwistZ: 0,
  };
  private hasPoseCalibration = false;
  private lastRawPose = {
    yaw: 0,
    pitch: 0,
    roll: 0,
    mouthOpen: 0,
    shoulderMidX: 0.5,
    shoulderMidY: 0.55,
    shoulderTiltDeg: 0,
    shoulderTwistZ: 0,
  };

  private filters = new Map<ParamId, OneEuroFilter>();
  private smoothed: Partial<ParamValues> = {};
  private latestFaceLandmarks: Landmark3D[] = [];
  private latestPoseLandmarks: Landmark3D[] = [];

  public async start(
    videoEl: HTMLVideoElement,
    unsupportedMessage = 'Camera access is unavailable.'
  ): Promise<void> {
    this.stop();
    const session = this.sessionSeq;
    this.video = videoEl;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(unsupportedMessage);
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      if (session !== this.sessionSeq) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      this.stream = stream;
      await this.attachVideo(this.video);
      if (session !== this.sessionSeq) return;

      if (!this.faceLandmarker || !this.poseLandmarker) {
        const { FaceLandmarker, PoseLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
        if (session !== this.sessionSeq) return;
        const fileset = await FilesetResolver.forVisionTasks(WASM_LOCAL);
        if (session !== this.sessionSeq) return;

        if (!this.faceLandmarker) {
          const createFace = (delegate: 'GPU' | 'CPU') =>
            FaceLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: FACE_MODEL_LOCAL, delegate },
              outputFaceBlendshapes: true,
              outputFacialTransformationMatrixes: true,
              runningMode: 'VIDEO',
              numFaces: 1,
            });
          let fl: FaceLandmarker;
          try {
            fl = await createFace('GPU');
          } catch {
            if (session !== this.sessionSeq) return;
            fl = await createFace('CPU');
          }
          if (session !== this.sessionSeq) {
            fl.close();
            return;
          }
          this.faceLandmarker = fl;
        }

        if (!this.poseLandmarker) {
          const createPose = (delegate: 'GPU' | 'CPU') =>
            PoseLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: POSE_MODEL_LOCAL, delegate },
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.45,
              minPosePresenceConfidence: 0.45,
              minTrackingConfidence: 0.45,
            });
          try {
            let pl: PoseLandmarker;
            try {
              pl = await createPose('GPU');
            } catch {
              if (session !== this.sessionSeq) return;
              pl = await createPose('CPU');
            }
            if (session !== this.sessionSeq) {
              pl.close();
              return;
            }
            this.poseLandmarker = pl;
          } catch {
            // Gracefully stay face-only if pose model fails to initialize
            this.poseLandmarker = null;
          }
        }
      }

      this.running = true;
      this.hasPoseCalibration = false;
      this.lastStepMs = performance.now();
      this.fpsTimestamp = this.lastStepMs;
      this.frameCounter = 0;
      this.currentFps = 0;
    } catch (err) {
      if (session !== this.sessionSeq) return;
      this.stop();
      throw err;
    }
  }

  public async attachVideo(videoEl: HTMLVideoElement): Promise<void> {
    if (this.video !== videoEl) {
      if (this.video) this.video.srcObject = null;
      this.video = videoEl;
    }

    const stream = this.stream;
    if (!stream || videoEl.srcObject === stream) return;
    this.lastVideoTime = -1;
    videoEl.srcObject = stream;
    try {
      await videoEl.play();
    } catch (err) {
      if (this.video === videoEl && this.stream === stream) throw err;
    }
  }

  public stop(): void {
    this.sessionSeq++;
    this.running = false;
    this.latestFaceLandmarks = [];
    this.latestPoseLandmarks = [];
    this.filters.clear();
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
  }

  public calibrateNeutral(): void {
    this.calibration = { ...this.lastRawPose };
    this.hasPoseCalibration = true;
  }

  public getLandmarks(): Landmark3D[] {
    return this.latestFaceLandmarks;
  }

  public getPoseLandmarks(): Landmark3D[] {
    return this.latestPoseLandmarks;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public step(
    config: FaceTrackingConfig
  ): { params: Partial<ParamValues> | null; telemetry: TrackingTelemetry } {
    if (!this.running || !this.video || !this.faceLandmarker || this.video.readyState < 2) {
      return {
        params: null,
        telemetry: {
          active: this.running,
          fps: this.currentFps,
          faceDetected: false,
          poseDetected: false,
          confidence: 0,
          headYaw: 0,
          headPitch: 0,
          headRoll: 0,
          jawOpen: 0,
          eyeBlinkL: 0,
          eyeBlinkR: 0,
          wingSpreadAvg: 0,
        },
      };
    }

    const now = performance.now();
    if (this.video.currentTime === this.lastVideoTime) {
      return {
        params: Object.keys(this.smoothed).length ? this.smoothed : null,
        telemetry: {
          active: true,
          fps: this.currentFps,
          faceDetected: this.latestFaceLandmarks.length > 0,
          poseDetected: this.latestPoseLandmarks.length > 0,
          confidence: this.latestFaceLandmarks.length > 0 ? 0.96 : 0,
          headYaw: this.smoothed.ParamAngleX ?? 0,
          headPitch: this.smoothed.ParamAngleY ?? 0,
          headRoll: this.smoothed.ParamAngleZ ?? 0,
          jawOpen: this.smoothed.ParamMouthOpenY ?? 0,
          eyeBlinkL: 1 - (this.smoothed.ParamEyeLOpen ?? 1),
          eyeBlinkR: 1 - (this.smoothed.ParamEyeROpen ?? 1),
          wingSpreadAvg: ((this.smoothed.ParamWingLSpread ?? 0) + (this.smoothed.ParamWingRSpread ?? 0)) * 0.5,
        },
      };
    }

    const dt = Math.min(Math.max((now - this.lastStepMs) / 1000, 0.004), 0.1);
    this.lastStepMs = now;
    this.lastVideoTime = this.video.currentTime;
    this.frameCounter++;
    if (now - this.fpsTimestamp >= 1000) {
      this.currentFps = Math.round((this.frameCounter * 1000) / (now - this.fpsTimestamp));
      this.frameCounter = 0;
      this.fpsTimestamp = now;
    }

    // 1. Face Landmarker (ARKit 52 Blendshapes + 3D Head Matrix)
    const faceResult = this.faceLandmarker.detectForVideo(this.video, now);
    const hasFace = Boolean(faceResult.faceLandmarks && faceResult.faceLandmarks.length > 0);
    this.latestFaceLandmarks = hasFace ? faceResult.faceLandmarks[0] : [];

    // 2. Full-Body Pose Landmarker (33 landmarks — only when holistic mode is selected)
    let hasPose = false;
    if (config.trackingScope === 'holistic' && this.poseLandmarker) {
      try {
        const poseResult = this.poseLandmarker.detectForVideo(this.video, now + 0.5);
        if (poseResult.landmarks && poseResult.landmarks.length > 0) {
          this.latestPoseLandmarks = poseResult.landmarks[0];
          hasPose = true;
        } else {
          this.latestPoseLandmarks = [];
        }
      } catch {
        this.latestPoseLandmarks = [];
      }
    } else {
      this.latestPoseLandmarks = [];
    }

    if (!hasFace && !hasPose) {
      return {
        params: null,
        telemetry: {
          active: true,
          fps: this.currentFps,
          faceDetected: false,
          poseDetected: false,
          confidence: 0,
          headYaw: 0,
          headPitch: 0,
          headRoll: 0,
          jawOpen: 0,
          eyeBlinkL: 0,
          eyeBlinkR: 0,
          wingSpreadAvg: 0,
        },
      };
    }

    const mirrorSign = config.mirror ? -1 : 1;
    const headSens = config.headSensitivity;
    const eyeSens = config.eyeSensitivity;
    const mouthSens = config.mouthSensitivity;
    const bodySens = config.bodySensitivity;

    const target: Partial<ParamValues> = {};
    let yawDeg = this.smoothed.ParamAngleX ?? 0;
    let pitchDeg = this.smoothed.ParamAngleY ?? 0;
    let rollDeg = this.smoothed.ParamAngleZ ?? 0;
    let mouthOpenY = this.smoothed.ParamMouthOpenY ?? 0;
    let blinkL = 0;
    let blinkR = 0;

    if (hasFace) {
      const bs: Record<string, number> = {};
      if (faceResult.faceBlendshapes && faceResult.faceBlendshapes[0]) {
        for (const cat of faceResult.faceBlendshapes[0].categories) {
          bs[cat.categoryName] = cat.score;
        }
      }

      let rawYaw = 0;
      let rawPitch = 0;
      let rawRoll = 0;
      if (faceResult.facialTransformationMatrixes && faceResult.facialTransformationMatrixes[0]) {
        const euler = matrixToEulerDeg(faceResult.facialTransformationMatrixes[0].data);
        rawYaw = euler.yaw;
        rawPitch = euler.pitch;
        rawRoll = euler.roll;
      }

      const rawJaw = bs.jawOpen ?? 0;
      this.lastRawPose.yaw = rawYaw;
      this.lastRawPose.pitch = rawPitch;
      this.lastRawPose.roll = rawRoll;
      this.lastRawPose.mouthOpen = rawJaw;

      yawDeg = clamp((rawYaw - this.calibration.yaw) * 1.18 * headSens * mirrorSign, -30, 30);
      pitchDeg = clamp(-(rawPitch - this.calibration.pitch) * 1.28 * headSens, -30, 30);
      rollDeg = clamp((rawRoll - this.calibration.roll) * 1.08 * headSens * mirrorSign, -30, 30);

      blinkL = bs.eyeBlinkLeft ?? 0;
      blinkR = bs.eyeBlinkRight ?? 0;
      const wideL = bs.eyeWideLeft ?? 0;
      const wideR = bs.eyeWideRight ?? 0;
      const squintL = bs.eyeSquintLeft ?? 0;
      const squintR = bs.eyeSquintRight ?? 0;

      const rawEyeOpenL = clamp(1 - blinkL * 1.38 * eyeSens + wideL * 0.42, 0, 1.25);
      const rawEyeOpenR = clamp(1 - blinkR * 1.38 * eyeSens + wideR * 0.42, 0, 1.25);

      const smileScoreL = clamp((bs.mouthSmileLeft ?? 0) * 0.72 + squintL * 0.65, 0, 1);
      const smileScoreR = clamp((bs.mouthSmileRight ?? 0) * 0.72 + squintR * 0.65, 0, 1);

      const lookOutL = bs.eyeLookOutLeft ?? 0;
      const lookInL = bs.eyeLookInLeft ?? 0;
      const lookOutR = bs.eyeLookOutRight ?? 0;
      const lookInR = bs.eyeLookInRight ?? 0;
      const gazeX = clamp(((lookOutR - lookInR) + (lookInL - lookOutL)) * 0.95 * eyeSens * mirrorSign, -1, 1);
      const lookUp = ((bs.eyeLookUpLeft ?? 0) + (bs.eyeLookUpRight ?? 0)) * 0.5;
      const lookDown = ((bs.eyeLookDownLeft ?? 0) + (bs.eyeLookDownRight ?? 0)) * 0.5;
      const gazeY = clamp((lookUp - lookDown) * 1.35 * eyeSens, -1, 1);

      const browUpInner = bs.browInnerUp ?? 0;
      const browUpL = bs.browOuterUpLeft ?? 0;
      const browUpR = bs.browOuterUpRight ?? 0;
      const browDownL = bs.browDownLeft ?? 0;
      const browDownR = bs.browDownRight ?? 0;

      mouthOpenY = clamp((rawJaw - this.calibration.mouthOpen * 0.5) * 1.78 * mouthSens, 0, 1);
      const smileAvg = ((bs.mouthSmileLeft ?? 0) + (bs.mouthSmileRight ?? 0)) * 0.5;
      const frownAvg = ((bs.mouthFrownLeft ?? 0) + (bs.mouthFrownRight ?? 0)) * 0.5;
      const pucker = clamp((bs.mouthPucker ?? 0) * 1.45 * mouthSens, 0, 1);
      const funnel = clamp((bs.mouthFunnel ?? 0) * 1.55 * mouthSens, 0, 1);
      const mouthSide = ((bs.mouthRight ?? 0) - (bs.mouthLeft ?? 0)) * 1.5 * mirrorSign;
      const mouthForm = clamp(smileAvg * 1.4 - frownAvg * 1.15 - pucker * 0.55, -1, 1);
      const cheekPuff = clamp((bs.cheekPuff ?? 0) * 1.5, 0, 1);
      const cheek = clamp(0.14 + smileAvg * 0.65 + cheekPuff * 0.3, 0, 1);

      Object.assign(target, {
        ParamAngleX: yawDeg,
        ParamAngleY: pitchDeg,
        ParamAngleZ: rollDeg,
        ParamEyeLOpen: config.mirror ? rawEyeOpenR : rawEyeOpenL,
        ParamEyeROpen: config.mirror ? rawEyeOpenL : rawEyeOpenR,
        ParamEyeLSmile: config.mirror ? smileScoreR : smileScoreL,
        ParamEyeRSmile: config.mirror ? smileScoreL : smileScoreR,
        ParamEyeBallX: gazeX,
        ParamEyeBallY: gazeY,
        ParamBrowLY: config.mirror
          ? clamp((browUpR * 0.72 + browUpInner * 0.52 - browDownR * 1.15) * 1.28, -1, 1)
          : clamp((browUpL * 0.72 + browUpInner * 0.52 - browDownL * 1.15) * 1.28, -1, 1),
        ParamBrowRY: config.mirror
          ? clamp((browUpL * 0.72 + browUpInner * 0.52 - browDownL * 1.15) * 1.28, -1, 1)
          : clamp((browUpR * 0.72 + browUpInner * 0.52 - browDownR * 1.15) * 1.28, -1, 1),
        ParamBrowLAngle: config.mirror
          ? clamp((browUpInner - browDownR) * 0.95, -1, 1)
          : clamp((browUpInner - browDownL) * 0.95, -1, 1),
        ParamBrowRAngle: config.mirror
          ? clamp((browUpInner - browDownL) * 0.95, -1, 1)
          : clamp((browUpInner - browDownR) * 0.95, -1, 1),
        ParamBrowLForm: config.mirror
          ? clamp((browUpR + browUpInner * 0.5 - browDownR) * 0.85, -1, 1)
          : clamp((browUpL + browUpInner * 0.5 - browDownL) * 0.85, -1, 1),
        ParamBrowRForm: config.mirror
          ? clamp((browUpL + browUpInner * 0.5 - browDownL) * 0.85, -1, 1)
          : clamp((browUpR + browUpInner * 0.5 - browDownR) * 0.85, -1, 1),
        ParamMouthOpenY: mouthOpenY,
        ParamMouthForm: mouthForm,
        ParamMouthFunnel: funnel,
        ParamMouthPucker: pucker,
        ParamMouthX: clamp(mouthSide, -1, 1),
        ParamCheekPuff: cheekPuff,
        ParamCheek: cheek,
      });

      // Fallback gentle body follow when in face-only mode or pose not detected
      if (!hasPose) {
        target.ParamBodyAngleX = clamp(yawDeg * 0.42, -18, 18);
        target.ParamBodyAngleY = clamp(pitchDeg * 0.25, -12, 12);
        target.ParamBodyAngleZ = clamp(rollDeg * 0.44, -15, 15);
      }
    }

    // 3. Full-Body Pose Kinematics -> Torso, Hips, 2-Joint Wings, & Articulated Legs!
    if (hasPose && this.latestPoseLandmarks.length >= 29) {
      const lm = this.latestPoseLandmarks;
      const shL = lm[11]; // MediaPipe subject's left shoulder
      const shR = lm[12]; // MediaPipe subject's right shoulder
      const elL = lm[13];
      const elR = lm[14];
      const wrL = lm[15];
      const wrR = lm[16];
      const hipL = lm[23];
      const hipR = lm[24];
      const kneeL = lm[25];
      const kneeR = lm[26];
      const ankleL = lm[27];
      const ankleR = lm[28];

      const shVis = Math.min(shL.visibility ?? 1, shR.visibility ?? 1);
      if (shVis > 0.35) {
        const shMidX = (shL.x + shR.x) * 0.5;
        const shMidY = (shL.y + shR.y) * 0.5;
        const shDx = shL.x - shR.x;
        const shDy = shL.y - shR.y;
        const shSpan = Math.max(0.08, Math.hypot(shDx, shDy));
        const tiltDeg = Math.atan2(shDy, shDx) * (180 / Math.PI);
        const twistZ = (shL.z - shR.z) / shSpan;

        this.lastRawPose.shoulderMidX = shMidX;
        this.lastRawPose.shoulderMidY = shMidY;
        this.lastRawPose.shoulderTiltDeg = tiltDeg;
        this.lastRawPose.shoulderTwistZ = twistZ;

        if (!this.hasPoseCalibration) {
          this.calibration.shoulderMidX = shMidX;
          this.calibration.shoulderMidY = shMidY;
          this.calibration.shoulderTiltDeg = tiltDeg;
          this.calibration.shoulderTwistZ = twistZ;
          this.hasPoseCalibration = true;
        }

        const relX = (shMidX - this.calibration.shoulderMidX) * mirrorSign;
        const relY = this.calibration.shoulderMidY - shMidY; // positive when user rises / jumps!
        const relTilt = (tiltDeg - this.calibration.shoulderTiltDeg) * mirrorSign;
        const relTwist = (twistZ - this.calibration.shoulderTwistZ) * mirrorSign;

        target.ParamBodyAngleZ = clamp(-relTilt * 0.95 * bodySens + rollDeg * 0.18, -15, 15);
        target.ParamBodyAngleX = clamp(relTwist * 24 * bodySens + yawDeg * 0.25, -18, 18);
        target.ParamBodyAngleY = clamp(relY * 28 * bodySens + pitchDeg * 0.16, -12, 12);
        target.ParamHipX = clamp(relX * 2.8 * bodySens, -1, 1);
        target.ParamHipY = clamp(relY * 2.4 * bodySens, -0.75, 1);

        // --- ARMS -> 3-JOINT ARTICULATED PHOENIX WINGS (Shoulder -> Independent Forearm 小臂 -> Wrist!) ---
        const calcArmWing = (sh: Landmark3D, el: Landmark3D, wr: Landmark3D, sideSign: number) => {
          const elVis = el.visibility ?? 0.8;
          if (elVis < 0.3) return { spread: 0, forearm: 0, flap: 0 };
          const outX = (el.x - sh.x) * sideSign;
          const downY = el.y - sh.y;
          // Angle from hanging straight down (0) -> T-pose (pi/2) -> overhead stretch (~2.6 rad)
          const upperRad = Math.atan2(outX, downY);
          const spread = clamp(((upperRad - 0.34) / 0.98) * bodySens, -0.68, 2.15);

          // True independent Forearm (小臂) elbow angle relative to Upper Arm direction!
          const wrVis = wr.visibility ?? 0.6;
          let forearm = 0;
          let flap = spread * 0.28;
          if (wrVis > 0.3) {
            const foreOutX = (wr.x - el.x) * sideSign;
            const foreDownY = wr.y - el.y;
            const foreRad = Math.atan2(foreOutX, foreDownY);
            // Relative elbow bend: negative = folding inward across chest/face (抱胸/掩面), positive = opening outward/up!
            let rel = foreRad - upperRad;
            while (rel > Math.PI) rel -= Math.PI * 2;
            while (rel < -Math.PI) rel += Math.PI * 2;
            forearm = clamp((rel / 1.05) * bodySens, -1.45, 1.45);
            flap = clamp(((-foreDownY) / shSpan) * 0.58 + forearm * 0.32, -1, 1.15);
          }
          return { spread, forearm, flap };
        };

        const armL = calcArmWing(shL, elL, wrL, 1);
        const armR = calcArmWing(shR, elR, wrR, -1);

        target.ParamWingLSpread = config.mirror ? armR.spread : armL.spread;
        target.ParamWingRSpread = config.mirror ? armL.spread : armR.spread;
        target.ParamForearmL = config.mirror ? armR.forearm : armL.forearm;
        target.ParamForearmR = config.mirror ? armL.forearm : armR.forearm;
        target.ParamWingLFlap = config.mirror ? armR.flap : armL.flap;
        target.ParamWingRFlap = config.mirror ? armL.flap : armR.flap;

        const avgWing = Math.max(0, (armL.spread + armR.spread) * 0.5);
        target.ParamTailSpread = clamp(0.15 + avgWing * 0.72, -0.3, 1.35);

        // --- FULL-BODY LOWER LEGS, KNEES & SPLITS (一字马 / 蹲下 / 跳起 / 走路) ---
        const calcLeg = (hip: Landmark3D, knee: Landmark3D, ankle: Landmark3D, sideSign: number) => {
          const kVis = knee.visibility ?? 0;
          const hVis = hip.visibility ?? 0;
          if (kVis < 0.4 || hVis < 0.4) return { swing: 0, bend: 0 };
          const legOutX = (knee.x - hip.x) * sideSign;
          const legDownY = knee.y - hip.y;
          const hipRad = Math.atan2(legOutX, Math.max(0.02, legDownY));
          // Supports wide dance stance all the way to full 80-deg splits (一字马)!
          const swing = clamp((hipRad / 0.92) * bodySens, -0.58, 1.55);
          let bend = 0;
          if ((ankle.visibility ?? 0) > 0.35) {
            const ux = hip.x - knee.x;
            const uy = hip.y - knee.y;
            const vx = ankle.x - knee.x;
            const vy = ankle.y - knee.y;
            const cosA = clamp((ux * vx + uy * vy) / ((Math.hypot(ux, uy) + 1e-5) * (Math.hypot(vx, vy) + 1e-5)), -1, 1);
            const deg = Math.acos(cosA) * (180 / Math.PI);
            bend = clamp((170 - deg) / 82, 0, 1.15);
          }
          return { swing, bend };
        };

        const legL = calcLeg(hipL, kneeL, ankleL, 1);
        const legR = calcLeg(hipR, kneeR, ankleR, -1);
        target.ParamLegL = config.mirror ? legR.swing : legL.swing;
        target.ParamLegR = config.mirror ? legL.swing : legR.swing;
        target.ParamKneeL = config.mirror ? legR.bend : legL.bend;
        target.ParamKneeR = config.mirror ? legL.bend : legR.bend;
      }
    }

    // 4. Per-channel Adaptive One-Euro Low-Pass Filtering
    const baseMinCutoff = 0.65 + (1 - config.smoothing) * 3.8;
    const baseBeta = 0.02 + (1 - config.smoothing) * 0.14;

    for (const key of Object.keys(target) as ParamId[]) {
      const val = target[key]!;
      let f = this.filters.get(key);
      const isSnappy = key.includes('Eye') || key.includes('Mouth');
      const isHeavyBody = key.includes('Wing') || key.includes('Leg') || key.includes('Hip') || key.includes('Body');
      const minC = isSnappy ? baseMinCutoff * 1.65 : isHeavyBody ? baseMinCutoff * 0.78 : baseMinCutoff;
      const beta = isSnappy ? baseBeta * 1.8 : isHeavyBody ? baseBeta * 1.15 : baseBeta;
      if (!f) {
        f = new OneEuroFilter(minC, beta);
        this.filters.set(key, f);
      } else {
        f.setParams(minC, beta);
      }
      this.smoothed[key] = f.filter(val, dt);
    }

    return {
      params: this.smoothed,
      telemetry: {
        active: true,
        fps: this.currentFps,
        faceDetected: hasFace,
        poseDetected: hasPose,
        confidence: hasFace || hasPose ? 0.97 : 0,
        headYaw: yawDeg,
        headPitch: pitchDeg,
        headRoll: rollDeg,
        jawOpen: mouthOpenY,
        eyeBlinkL: blinkL,
        eyeBlinkR: blinkR,
        wingSpreadAvg: ((this.smoothed.ParamWingLSpread ?? 0) + (this.smoothed.ParamWingRSpread ?? 0)) * 0.5,
      },
    };
  }
}

export class AudioLipSyncAnalyzer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private data: Uint8Array<ArrayBuffer> | null = null;
  private smoothVol = 0;

  public async start(): Promise<void> {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    src.connect(this.analyser);
    this.data = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
  }

  public stop(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.data = null;
    this.smoothVol = 0;
  }

  public getMouthOpen(): number {
    if (!this.analyser || !this.data) return 0;
    this.analyser.getByteTimeDomainData(this.data);
    let sum = 0;
    for (let i = 0; i < this.data.length; i++) {
      const n = (this.data[i] - 128) / 128;
      sum += n * n;
    }
    const rms = Math.sqrt(sum / this.data.length);
    const raw = clamp((rms - 0.018) * 6.5, 0, 1);
    this.smoothVol += (raw - this.smoothVol) * 0.38;
    return this.smoothVol;
  }
}
