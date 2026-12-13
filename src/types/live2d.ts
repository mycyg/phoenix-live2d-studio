export type ParamId =
  // Head 2.5D
  | 'ParamAngleX'
  | 'ParamAngleY'
  | 'ParamAngleZ'
  // Golden-Lashed Eyes
  | 'ParamEyeLOpen'
  | 'ParamEyeROpen'
  | 'ParamEyeLSmile'
  | 'ParamEyeRSmile'
  | 'ParamEyeBallX'
  | 'ParamEyeBallY'
  | 'ParamEyeStarry'
  // Delicate Silver Brows
  | 'ParamBrowLY'
  | 'ParamBrowRY'
  | 'ParamBrowLAngle'
  | 'ParamBrowRAngle'
  | 'ParamBrowLForm'
  | 'ParamBrowRForm'
  // Articulated Mouth & Cheeks
  | 'ParamMouthOpenY'
  | 'ParamMouthForm'
  | 'ParamMouthFunnel'
  | 'ParamMouthPucker'
  | 'ParamMouthX'
  | 'ParamCheekPuff'
  | 'ParamCheek'
  // Full-Body Skeleton, 3-Joint Articulated Wings (Shoulder -> Forearm 小臂 -> Wrist), Articulated Legs & FX
  | 'ParamBodyAngleX'
  | 'ParamBodyAngleY'
  | 'ParamBodyAngleZ'
  | 'ParamHipX'
  | 'ParamHipY'
  | 'ParamWingLSpread'
  | 'ParamWingRSpread'
  | 'ParamForearmL'
  | 'ParamForearmR'
  | 'ParamWingLFlap'
  | 'ParamWingRFlap'
  | 'ParamFeatherFluff'
  | 'ParamLegL'
  | 'ParamLegR'
  | 'ParamKneeL'
  | 'ParamKneeR'
  | 'ParamTailSpread'
  | 'ParamBreath'
  | 'ParamFlameGlow'
  // Live2D Physics3 Multi-Stage Coupled Pendulum Outputs (18 live channels!)
  | 'ParamHairFront'
  | 'ParamHairSide1'
  | 'ParamHairSide2'
  | 'ParamHairBack1'
  | 'ParamHairBack2'
  | 'ParamLaceUpper'
  | 'ParamLaceLower'
  | 'ParamEyeJellyX'
  | 'ParamEyeJellyY'
  | 'ParamLashWiggle'
  | 'ParamFeatherBreath1'
  | 'ParamFeatherBreath2'
  | 'ParamFeatherBreath3'
  | 'ParamWingTipL'
  | 'ParamWingTipR'
  | 'ParamSilkSway'
  | 'ParamChainSway'
  | 'ParamTailSway';

export type ParamGroupId = 'head' | 'eyes' | 'brows' | 'mouth' | 'wings' | 'body' | 'physics';

export interface ParamDefinition {
  id: ParamId;
  label: string;
  labelZh: string;
  group: ParamGroupId;
  min: number;
  max: number;
  defaultValue: number;
  step: number;
  unit?: string;
  readOnlyPhysics?: boolean;
}

// Internal foot targets travel with the pose through blending and physics.
// A zero lock leaves manual controls and motion capture on the free leg rig.
export type ParamValues = Record<ParamId, number> & {
  footLock: number;
  footLiftL: number;
  footLiftR: number;
};

export interface PartRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StudioCharacter {
  id: 'phoenix';
  name: string;
  studioTitle: string;
  rigUrl: string;
}

export const STUDIO_CHARACTERS: StudioCharacter[] = [
  { id: 'phoenix', name: '白凰', studioTitle: '白凰 · Phoenix Live2D Studio', rigUrl: './model/rig.json' },
];

export type PartGroup = 'hair' | 'head' | 'face' | 'feathers' | 'wings' | 'accessory' | 'body';

export interface Live2DPartMeta {
  id: string;
  name: string;
  nameZh: string;
  group: PartGroup;
  src: string;
  zIndex: number;
  pivot: [number, number];
  bounds: PartRect;
  meshCols: number;
  meshRows: number;
  visible: boolean;
  opacity: number;
  clipBy?: string;
  side?: number;
  wingTier?: number;
  featherTier?: number;
  shader?: 'flame' | 'gold';
  parent?: string;
  phase?: number;
  kneeY?: number;
  ankleY?: number;
}

export interface RigAnchors {
  headCenter: { x: number; y: number };
  neckPivot: { x: number; y: number };
  hipPivot: { x: number; y: number };
  shoulderR: { x: number; y: number };
  shoulderL: { x: number; y: number };
  elbowR: { x: number; y: number };
  elbowL: { x: number; y: number };
  wristR: { x: number; y: number };
  wristL: { x: number; y: number };
  hipLegR: { x: number; y: number };
  hipLegL: { x: number; y: number };
  tailRoot: { x: number; y: number };
  laceAnchor: { x: number; y: number };
  eyeCenterR: { x: number; y: number };
  eyeCenterL: { x: number; y: number };
}

export interface RigManifest {
  modelName: string;
  version: string;
  canvasWidth: number;
  canvasHeight: number;
  headPivot: [number, number];
  neckPivot: [number, number];
  eyeLCenter: [number, number];
  eyeRCenter: [number, number];
  mouthCenter: [number, number];
  anchors?: RigAnchors;
  parts: Live2DPartMeta[];
}

export interface ExpressionPreset {
  id: string;
  name: string;
  nameZh: string;
  accent: string;
  description: string;
  params: Partial<ParamValues>;
}

export type ActionMotionId =
  | 'idle'
  | 'walk'
  | 'wave'
  | 'balance'
  | 'crouch'
  | 'jump'
  | 'stretch'
  | 'hug'
  | 'splits'
  | 'streetdance'
  | 'spread'
  | 'hover'
  | 'bow'
  | 'awakening';

export interface ActionPreset {
  id: ActionMotionId;
  name: string;
  nameZh: string;
  description: string;
}

export interface VowelPreset {
  id: 'A' | 'I' | 'U' | 'E' | 'O' | 'REST';
  label: string;
  kana: string;
  params: Partial<ParamValues>;
}

export interface PhysicsConfig {
  enabled: boolean;
  hairStiffness: number;
  hairDamping: number;
  eyeJellyIntensity: number;
  clothIntensity: number;
  featherDynamics: number;
  breathEnabled: boolean;
  breathSpeed: number;
  breathAmp: number;
  autoBlink: boolean;
  blinkInterval: number;
  flamePulse: boolean;
}

export type TrackingMode = 'manual' | 'cursor' | 'demo' | 'webcam';
export type TrackingScope = 'holistic' | 'face';

export interface FaceTrackingConfig {
  mode: TrackingMode;
  trackingScope: TrackingScope;
  mirror: boolean;
  privacyMode: boolean;
  smoothing: number;
  headSensitivity: number;
  eyeSensitivity: number;
  mouthSensitivity: number;
  bodySensitivity: number;
  showLandmarks: boolean;
  audioLipSync: boolean;
}

export interface TrackingTelemetry {
  active: boolean;
  fps: number;
  faceDetected: boolean;
  poseDetected: boolean;
  confidence: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  jawOpen: number;
  eyeBlinkL: number;
  eyeBlinkR: number;
  wingSpreadAvg: number;
  error?: string;
}

export interface RenderOptions {
  showMeshWireframe: boolean;
  showPivots: boolean;
  showBounds: boolean;
  backgroundStyle: 'studio' | 'dark' | 'crimson' | 'transparent' | 'chroma';
  zoom: number;
  panX: number;
  panY: number;
}

export const PARAM_DEFINITIONS: ParamDefinition[] = [
  // Head
  { id: 'ParamAngleX', label: 'Angle X', labelZh: '头部左右转 (X)', group: 'head', min: -30, max: 30, defaultValue: 0, step: 0.5, unit: '°' },
  { id: 'ParamAngleY', label: 'Angle Y', labelZh: '头部上下抬 (Y)', group: 'head', min: -30, max: 30, defaultValue: 0, step: 0.5, unit: '°' },
  { id: 'ParamAngleZ', label: 'Angle Z', labelZh: '头部倾斜 (Z)', group: 'head', min: -30, max: 30, defaultValue: 0, step: 0.5, unit: '°' },

  // Eyes
  { id: 'ParamEyeLOpen', label: 'Left Eye Open', labelZh: '左眼开合', group: 'eyes', min: 0, max: 1.25, defaultValue: 1, step: 0.01 },
  { id: 'ParamEyeROpen', label: 'Right Eye Open', labelZh: '右眼开合', group: 'eyes', min: 0, max: 1.25, defaultValue: 1, step: 0.01 },
  { id: 'ParamEyeLSmile', label: 'Left Eye Smile', labelZh: '左眼浅笑', group: 'eyes', min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamEyeRSmile', label: 'Right Eye Smile', labelZh: '右眼浅笑', group: 'eyes', min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamEyeBallX', label: 'Gaze X', labelZh: '视线水平', group: 'eyes', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamEyeBallY', label: 'Gaze Y', labelZh: '视线垂直', group: 'eyes', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamEyeStarry', label: 'Divine Star Eyes', labelZh: '神性金芒星瞳', group: 'eyes', min: 0, max: 1, defaultValue: 0, step: 0.01 },

  // Brows
  { id: 'ParamBrowLY', label: 'Left Brow Y', labelZh: '左眉高低', group: 'brows', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamBrowRY', label: 'Right Brow Y', labelZh: '右眉高低', group: 'brows', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamBrowLAngle', label: 'Left Brow Angle', labelZh: '左眉倾角', group: 'brows', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamBrowRAngle', label: 'Right Brow Angle', labelZh: '右眉倾角', group: 'brows', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamBrowLForm', label: 'Left Brow Arch', labelZh: '左眉弧度', group: 'brows', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamBrowRForm', label: 'Right Brow Arch', labelZh: '右眉弧度', group: 'brows', min: -1, max: 1, defaultValue: 0, step: 0.01 },

  // Mouth
  { id: 'ParamMouthOpenY', label: 'Mouth Open', labelZh: '张口幅度', group: 'mouth', min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamMouthForm', label: 'Mouth Form', labelZh: '嘴角弧度', group: 'mouth', min: -1, max: 1, defaultValue: 0.12, step: 0.01 },
  { id: 'ParamMouthFunnel', label: 'Mouth Funnel', labelZh: '圆唇 (O)', group: 'mouth', min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamMouthPucker', label: 'Mouth Pucker', labelZh: '轻嘟 (U)', group: 'mouth', min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamMouthX', label: 'Mouth X', labelZh: '嘴角偏移', group: 'mouth', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamCheekPuff', label: 'Cheek Puff', labelZh: '微鼓腮', group: 'mouth', min: 0, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamCheek', label: 'Cheek Warmth', labelZh: '清冷红晕', group: 'mouth', min: 0, max: 1, defaultValue: 0.14, step: 0.01 },

  // 3-Joint Wings (Shoulder -> Independent Forearm 小臂 -> Primary Wrist) & Tail FX
  { id: 'ParamWingLSpread', label: 'Left Upper Arm / Wing', labelZh: '左上臂/肩部展翼', group: 'wings', min: -0.7, max: 2.2, defaultValue: 0, step: 0.01 },
  { id: 'ParamWingRSpread', label: 'Right Upper Arm / Wing', labelZh: '右上臂/肩部展翼', group: 'wings', min: -0.7, max: 2.2, defaultValue: 0, step: 0.01 },
  { id: 'ParamForearmL', label: 'Left Forearm Bend', labelZh: '左小臂独立弯曲', group: 'wings', min: -1.5, max: 1.5, defaultValue: 0, step: 0.01 },
  { id: 'ParamForearmR', label: 'Right Forearm Bend', labelZh: '右小臂独立弯曲', group: 'wings', min: -1.5, max: 1.5, defaultValue: 0, step: 0.01 },
  { id: 'ParamWingLFlap', label: 'Left Primary Fan', labelZh: '左翼初级飞羽扇动', group: 'wings', min: -1, max: 1.2, defaultValue: 0, step: 0.01 },
  { id: 'ParamWingRFlap', label: 'Right Primary Fan', labelZh: '右翼初级飞羽扇动', group: 'wings', min: -1, max: 1.2, defaultValue: 0, step: 0.01 },
  { id: 'ParamFeatherFluff', label: 'Feather Expansion', labelZh: '羽片呼吸舒展度', group: 'wings', min: 0, max: 1.5, defaultValue: 0.85, step: 0.01 },
  { id: 'ParamTailSpread', label: 'Tail Plume Fan', labelZh: '五层尾羽开屏', group: 'wings', min: -0.4, max: 1.4, defaultValue: 0.15, step: 0.01 },
  { id: 'ParamFlameGlow', label: 'Phoenix Flame Glow', labelZh: '尾羽流火光辉', group: 'wings', min: 0, max: 1.8, defaultValue: 0.95, step: 0.01 },

  // Full-Body Dance Skeleton & Articulated Legs (Supports Crouch, Jump, Walk, Splits!)
  { id: 'ParamBodyAngleX', label: 'Torso Twist X', labelZh: '躯干扭转 (X)', group: 'body', min: -22, max: 22, defaultValue: 0, step: 0.5, unit: '°' },
  { id: 'ParamBodyAngleY', label: 'Torso Pitch Y', labelZh: '躯干俯仰 (Y)', group: 'body', min: -16, max: 16, defaultValue: 0, step: 0.5, unit: '°' },
  { id: 'ParamBodyAngleZ', label: 'Torso Lean Z', labelZh: '躯干侧倾 (Z)', group: 'body', min: -20, max: 20, defaultValue: 0, step: 0.5, unit: '°' },
  { id: 'ParamHipX', label: 'Hip Sway X', labelZh: '胯部重心左右', group: 'body', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01 },
  { id: 'ParamHipY', label: 'Crouch / Jump Y', labelZh: '下蹲 / 跃起高度', group: 'body', min: -1, max: 1, defaultValue: 0, step: 0.01 },
  { id: 'ParamLegL', label: 'Left Hip / Split', labelZh: '左腿髋摆 / 一字马', group: 'body', min: -0.6, max: 1.6, defaultValue: 0, step: 0.01 },
  { id: 'ParamLegR', label: 'Right Hip / Split', labelZh: '右腿髋摆 / 一字马', group: 'body', min: -0.6, max: 1.6, defaultValue: 0, step: 0.01 },
  { id: 'ParamKneeL', label: 'Left Knee Bend', labelZh: '左膝弯曲', group: 'body', min: 0, max: 1.15, defaultValue: 0, step: 0.01 },
  { id: 'ParamKneeR', label: 'Right Knee Bend', labelZh: '右膝弯曲', group: 'body', min: 0, max: 1.15, defaultValue: 0, step: 0.01 },
  { id: 'ParamBreath', label: 'Breath Cycle', labelZh: '呼吸律动', group: 'body', min: 0, max: 1, defaultValue: 0.5, step: 0.01 },

  // Live Physics3 Outputs
  { id: 'ParamFeatherBreath1', label: 'Feather Wave I', labelZh: '羽片呼吸波 · 一级', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamFeatherBreath2', label: 'Feather Wave II', labelZh: '羽片呼吸波 · 二级', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamFeatherBreath3', label: 'Feather Wave III', labelZh: '羽片呼吸波 · 三级', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamWingTipL', label: 'Wing Tip L Lag', labelZh: '左翼梢气动随动', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamWingTipR', label: 'Wing Tip R Lag', labelZh: '右翼梢气动随动', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamHairFront', label: 'Bangs', labelZh: '分缝额发', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamHairSide1', label: 'Side Hair Mid', labelZh: '侧发中段', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamHairSide2', label: 'Side Hair Tip', labelZh: '侧发发梢', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamHairBack1', label: 'Back Hair Mid', labelZh: '长后发中段', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamHairBack2', label: 'Back Hair Tip', labelZh: '长后发发尾', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamLaceUpper', label: 'Lace Ribbon Up', labelZh: '蕾丝飘带 · 上', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamLaceLower', label: 'Lace Ribbon Low', labelZh: '蕾丝飘带 · 下', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamEyeJellyX', label: 'Eye Jelly X', labelZh: '金瞳高光 X', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamEyeJellyY', label: 'Eye Jelly Y', labelZh: '金瞳高光 Y', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamLashWiggle', label: 'Golden Lash', labelZh: '金睫微颤', group: 'physics', min: -1.2, max: 1.2, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamSilkSway', label: 'Silk Drape', labelZh: '香槟薄纱飘动', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamChainSway', label: 'Gold Chains', labelZh: '金属细链钟摆', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
  { id: 'ParamTailSway', label: 'Tail Plumes', labelZh: '五层尾羽摆动', group: 'physics', min: -1.4, max: 1.4, defaultValue: 0, step: 0.01, readOnlyPhysics: true },
];

export function createDefaultParams(): ParamValues {
  const out = { footLock: 0, footLiftL: 0, footLiftR: 0 } as ParamValues;
  for (const def of PARAM_DEFINITIONS) {
    out[def.id] = def.defaultValue;
  }
  return out;
}

export const VOWEL_PRESETS: VowelPreset[] = [
  { id: 'REST', label: '闭', kana: '–', params: { ParamMouthOpenY: 0, ParamMouthForm: 0.12, ParamMouthFunnel: 0, ParamMouthPucker: 0, ParamMouthX: 0 } },
  { id: 'A', label: 'A', kana: 'あ', params: { ParamMouthOpenY: 0.92, ParamMouthForm: 0.42, ParamMouthFunnel: 0.14, ParamMouthPucker: 0, ParamMouthX: 0 } },
  { id: 'I', label: 'I', kana: 'い', params: { ParamMouthOpenY: 0.32, ParamMouthForm: 0.92, ParamMouthFunnel: 0, ParamMouthPucker: 0, ParamMouthX: 0 } },
  { id: 'U', label: 'U', kana: 'う', params: { ParamMouthOpenY: 0.38, ParamMouthForm: -0.35, ParamMouthFunnel: 0.55, ParamMouthPucker: 0.9, ParamMouthX: 0 } },
  { id: 'E', label: 'E', kana: 'え', params: { ParamMouthOpenY: 0.58, ParamMouthForm: 0.58, ParamMouthFunnel: 0.05, ParamMouthPucker: 0, ParamMouthX: 0 } },
  { id: 'O', label: 'O', kana: 'お', params: { ParamMouthOpenY: 0.78, ParamMouthForm: -0.25, ParamMouthFunnel: 0.95, ParamMouthPucker: 0.45, ParamMouthX: 0 } },
];

export const ACTION_PRESETS: ActionPreset[] = [
  { id: 'idle', name: 'Breath', nameZh: '呼吸静立', description: '全层羽片同步呼吸律动与重叠微张' },
  { id: 'walk', name: 'Walk', nameZh: '优雅漫步', description: '双腿交替迈步、屈膝抬爪与羽翼平衡摆动' },
  { id: 'wave', name: 'Wing Wave', nameZh: '挥翼招呼', description: '侧头抬起单翼，轻挥两次后缓缓收回' },
  { id: 'balance', name: 'Balance', nameZh: '提膝平衡', description: '重心移至右腿，提起左膝，双翼错落展开后收拢' },
  { id: 'crouch', name: 'Crouch', nameZh: '深蹲蓄力', description: '双爪稳踏地面、深蹲屈膝与双翼轻拢' },
  { id: 'jump', name: 'Jump', nameZh: '展翼跃起', description: '下蹲蓄力后爆发纵跃与全翼振翅' },
  { id: 'stretch', name: 'Stretch', nameZh: '伸懒腰', description: '双臂高举过顶舒展、挺胸深呼吸' },
  { id: 'hug', name: 'Shield / Hug', nameZh: '抱胸掩面', description: '小臂动态前置交叉抱胸与单翼轻掩下颌' },
  { id: 'splits', name: 'Splits', nameZh: '一字马', description: '高难大开跨一字马（验证髋关节零穿模）' },
  { id: 'streetdance', name: 'Street Dance', nameZh: '街舞律动', description: '复杂直播热舞：躯干波浪、小臂定点与膝盖律动' },
  { id: 'spread', name: 'Wing Spread', nameZh: '展翼振翅', description: '三关节鸟翼全展与朱红初级飞羽开屏' },
  { id: 'hover', name: 'Levitate', nameZh: '凌空悬浮', description: '失重漂浮、双腿禽爪微屈与缓慢拍翼' },
  { id: 'bow', name: 'Regal Bow', nameZh: '神明颔首', description: '清冷优雅致意、双臂轻拢与发丝垂落' },
  { id: 'awakening', name: 'Flame Wake', nameZh: '流火觉醒', description: '全羽张开、星瞳炽燃与尾羽流火涌动' },
];

export const EXPRESSION_PRESETS: ExpressionPreset[] = [
  {
    id: 'default',
    name: 'Aloof',
    nameZh: '清冷默认',
    accent: '#C9A25B',
    description: '原设半眯金瞳与清冷贵族神态',
    params: {
      ParamEyeLOpen: 1,
      ParamEyeROpen: 1,
      ParamEyeLSmile: 0,
      ParamEyeRSmile: 0,
      ParamEyeStarry: 0,
      ParamBrowLY: 0,
      ParamBrowRY: 0,
      ParamBrowLAngle: 0,
      ParamBrowRAngle: 0,
      ParamBrowLForm: 0,
      ParamBrowRForm: 0,
      ParamMouthOpenY: 0,
      ParamMouthForm: 0.12,
      ParamMouthFunnel: 0,
      ParamMouthPucker: 0,
      ParamMouthX: 0,
      ParamCheekPuff: 0,
      ParamCheek: 0.14,
      ParamFlameGlow: 0.95,
    },
  },
  {
    id: 'serene',
    name: 'Serene Smile',
    nameZh: '浅笑垂眸',
    accent: '#D9A84E',
    description: '闭目金睫弯弧与温润神性微笑',
    params: {
      ParamEyeLOpen: 0.88,
      ParamEyeROpen: 0.88,
      ParamEyeLSmile: 0.88,
      ParamEyeRSmile: 0.88,
      ParamEyeStarry: 0.15,
      ParamBrowLY: 0.28,
      ParamBrowRY: 0.28,
      ParamBrowLAngle: 0.18,
      ParamBrowRAngle: 0.18,
      ParamBrowLForm: 0.25,
      ParamBrowRForm: 0.25,
      ParamMouthOpenY: 0.56,
      ParamMouthForm: 0.85,
      ParamMouthFunnel: 0,
      ParamMouthPucker: 0,
      ParamCheek: 0.42,
      ParamFlameGlow: 1.05,
    },
  },
  {
    id: 'majestic',
    name: 'Majestic',
    nameZh: '凛然神威',
    accent: '#C9382B',
    description: '锐利凝视、微蹙银眉与炽热流火',
    params: {
      ParamEyeLOpen: 1.12,
      ParamEyeROpen: 1.12,
      ParamEyeLSmile: 0,
      ParamEyeRSmile: 0,
      ParamEyeStarry: 0.22,
      ParamBrowLY: -0.35,
      ParamBrowRY: -0.35,
      ParamBrowLAngle: -0.62,
      ParamBrowRAngle: -0.62,
      ParamBrowLForm: -0.45,
      ParamBrowRForm: -0.45,
      ParamMouthOpenY: 0,
      ParamMouthForm: -0.32,
      ParamCheek: 0.06,
      ParamFlameGlow: 1.55,
    },
  },
  {
    id: 'wink',
    name: 'Golden Wink',
    nameZh: '轻眨金睫',
    accent: '#E2B65A',
    description: '单侧优雅闭目金睫轻眨',
    params: {
      ParamEyeLOpen: 1.04,
      ParamEyeROpen: 0.06,
      ParamEyeLSmile: 0.15,
      ParamEyeRSmile: 0.95,
      ParamEyeStarry: 0.2,
      ParamBrowLY: 0.25,
      ParamBrowRY: -0.1,
      ParamBrowLAngle: 0.15,
      ParamBrowRAngle: 0.18,
      ParamMouthOpenY: 0.28,
      ParamMouthForm: 0.62,
      ParamCheek: 0.34,
      ParamFlameGlow: 1.05,
    },
  },
  {
    id: 'meditate',
    name: 'Meditate',
    nameZh: '闭目冥想',
    accent: '#9E8C76',
    description: '双眸轻阖、深沉吐纳与羽片缓波',
    params: {
      ParamEyeLOpen: 0.02,
      ParamEyeROpen: 0.02,
      ParamEyeLSmile: 0.45,
      ParamEyeRSmile: 0.45,
      ParamEyeStarry: 0,
      ParamBrowLY: 0.12,
      ParamBrowRY: 0.12,
      ParamBrowLAngle: 0.12,
      ParamBrowRAngle: 0.12,
      ParamMouthOpenY: 0,
      ParamMouthForm: 0.24,
      ParamCheek: 0.12,
      ParamFlameGlow: 0.72,
    },
  },
  {
    id: 'divine',
    name: 'Divine Star',
    nameZh: '金芒星瞳',
    accent: '#E8B84B',
    description: '瞳中燃起十字神性金星与流火满绽',
    params: {
      ParamEyeLOpen: 1.18,
      ParamEyeROpen: 1.18,
      ParamEyeLSmile: 0.12,
      ParamEyeRSmile: 0.12,
      ParamEyeStarry: 1.0,
      ParamBrowLY: 0.42,
      ParamBrowRY: 0.42,
      ParamBrowLAngle: 0.18,
      ParamBrowRAngle: 0.18,
      ParamMouthOpenY: 0.22,
      ParamMouthForm: 0.38,
      ParamCheek: 0.28,
      ParamFlameGlow: 1.75,
    },
  },
  {
    id: 'languid',
    name: 'Languid',
    nameZh: '慵懒微眯',
    accent: '#B6947A',
    description: '慵懒下垂眼睑与微启红唇',
    params: {
      ParamEyeLOpen: 0.62,
      ParamEyeROpen: 0.62,
      ParamEyeLSmile: 0.1,
      ParamEyeRSmile: 0.1,
      ParamEyeStarry: 0,
      ParamBrowLY: -0.18,
      ParamBrowRY: -0.18,
      ParamBrowLAngle: 0.22,
      ParamBrowRAngle: 0.22,
      ParamMouthOpenY: 0.18,
      ParamMouthForm: 0.05,
      ParamMouthFunnel: 0.25,
      ParamCheek: 0.24,
      ParamFlameGlow: 0.85,
    },
  },
  {
    id: 'pout',
    name: 'Regal Pout',
    nameZh: '轻嗔微嘟',
    accent: '#C96A63',
    description: '傲娇微嘟圆唇与轻抬眉梢',
    params: {
      ParamEyeLOpen: 0.92,
      ParamEyeROpen: 0.92,
      ParamEyeLSmile: 0,
      ParamEyeRSmile: 0,
      ParamEyeStarry: 0,
      ParamBrowLY: 0.28,
      ParamBrowRY: -0.22,
      ParamBrowLAngle: -0.18,
      ParamBrowRAngle: -0.35,
      ParamMouthOpenY: 0.18,
      ParamMouthForm: -0.35,
      ParamMouthFunnel: 0.58,
      ParamMouthPucker: 0.88,
      ParamCheekPuff: 0.55,
      ParamCheek: 0.46,
      ParamFlameGlow: 1.1,
    },
  },
];
