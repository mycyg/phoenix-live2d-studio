import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  ACTION_PRESETS,
  EXPRESSION_PRESETS,
  PARAM_DEFINITIONS,
  type ActionMotionId,
  type Live2DPartMeta,
  type ParamGroupId,
  type ParamId,
  type RenderOptions,
  type StudioCharacter,
  type TrackingMode,
} from '../types/live2d';

export type Locale = 'zh-CN' | 'zh-TW' | 'en' | 'ja' | 'ko';

export interface LocaleMeta {
  id: Locale;
  nativeName: string;
  shortCode: string;
  htmlLang: string;
}

export const LOCALES: LocaleMeta[] = [
  { id: 'zh-CN', nativeName: '简体中文', shortCode: '简', htmlLang: 'zh-CN' },
  { id: 'zh-TW', nativeName: '繁體中文', shortCode: '繁', htmlLang: 'zh-TW' },
  { id: 'en', nativeName: 'English', shortCode: 'EN', htmlLang: 'en' },
  { id: 'ja', nativeName: '日本語', shortCode: '日', htmlLang: 'ja' },
  { id: 'ko', nativeName: '한국어', shortCode: '한', htmlLang: 'ko' },
];

const STORAGE_KEY = 'phoenix-live2d-locale';

export function detectInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'zh-CN';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY) as Locale | null;
    if (saved && LOCALES.some((l) => l.id === saved)) return saved;
  } catch {
    // ignore
  }
  const nav = (navigator.language || 'zh-CN').toLowerCase();
  if (nav.startsWith('zh-tw') || nav.startsWith('zh-hk') || nav.startsWith('zh-hant')) return 'zh-TW';
  if (nav.startsWith('zh')) return 'zh-CN';
  if (nav.startsWith('ja')) return 'ja';
  if (nav.startsWith('ko')) return 'ko';
  return 'en';
}

export interface TranslationDict {
  trackingMode: string;
  modeCursor: string;
  modeCursorShort: string;
  modeDemo: string;
  modeWebcam: string;
  modeManual: string;
  wireframe: string;
  snapshot: string;
  toggleTheme: string;
  switchLanguage: string;
  bgStudio: string;
  bgDark: string;
  bgCrimson: string;
  bgTransparent: string;
  bgChroma: string;
  switchBg: string;
  recenter: string;
  zoomIn: string;
  zoomOut: string;
  mobileToolbar: string;
  actions: string;
  expressions: string;
  expressionsTitle: string;
  vowels: string;
  vowelsAiueo: string;
  vowelRest: string;
  tracking: string;
  liveTracking: string;
  scopeHolistic: string;
  scopeFaceOnly: string;
  poseLocked: string;
  cameraOff: string;
  cameraOffShort: string;
  startingCamera: string;
  startTracking: string;
  startFrontTracking: string;
  stopTracking: string;
  captured: string;
  waitingFace: string;
  privacy: string;
  privacyLandmarksOnly: string;
  calibrate: string;
  mirror: string;
  audioLipSync: string;
  sensitivity: string;
  landmarks: string;
  smoothing: string;
  headGain: string;
  bodyGain: string;
  exprGain: string;
  controlPanel: string;
  closePanel: string;
  tabParams: string;
  tabParts: string;
  tabPhysics: string;
  doubleClickReset: string;
  sliderPhysicsTip: string;
  sliderResetTip: string;
  reset: string;
  exportJson: string;
  exportRigJson: string;
  layersCount: string;
  filterAll: string;
  filterFace: string;
  filterHair: string;
  filterFeathers: string;
  filterWings: string;
  filterBody: string;
  filterAccessory: string;
  physicsEngine: string;
  autoBreath: string;
  autoBlink: string;
  flamePulse: string;
  featherDynamics: string;
  hairStiffness: string;
  hairDamping: string;
  eyeJelly: string;
  clothIntensity: string;
  breathSpeed: string;
  blinkInterval: string;
  maskBadge: string;
  loadingModel: string;
  loadFailed: string;
  cameraUnsupported: string;
  toastTrackingOn: string;
  toastCameraFailed: string;
  toastTrackingOff: string;
  toastCalibrated: string;
  toastAudioOn: string;
  toastAudioOff: string;
  toastMicDenied: string;
  toastParamsReset: string;
  toastSnapshotSaved: string;
  toastExported: string;
  toastViewReset: string;
  previewLayer: string;
  previewBackdrop: string;
  downloadPng: string;
  fitView: string;
  paramGroups: Record<ParamGroupId, string>;
  exprNames: Record<string, string>;
  actionNames: Record<ActionMotionId, string>;
  charNames: Record<StudioCharacter['id'], { name: string; studioTitle: string }>;
  paramLabels: Record<ParamId, string>;
}

function buildParamLabels(useZh: boolean): Record<ParamId, string> {
  const rec = {} as Record<ParamId, string>;
  for (const d of PARAM_DEFINITIONS) {
    rec[d.id] = useZh ? d.labelZh : d.label;
  }
  return rec;
}

function buildExprNames(useZh: boolean): Record<string, string> {
  const rec: Record<string, string> = {};
  for (const e of EXPRESSION_PRESETS) rec[e.id] = useZh ? e.nameZh : e.name;
  return rec;
}

function buildActionNames(useZh: boolean): Record<ActionMotionId, string> {
  const rec = {} as Record<ActionMotionId, string>;
  for (const a of ACTION_PRESETS) rec[a.id] = useZh ? a.nameZh : a.name;
  return rec;
}

const ZH_CN: TranslationDict = {
  trackingMode: '驱动模式',
  modeCursor: '光标跟随',
  modeCursorShort: '跟随',
  modeDemo: '演示',
  modeWebcam: '全身动捕',
  modeManual: '手动',
  wireframe: '网格',
  snapshot: '快照',
  toggleTheme: '切换明暗主题',
  switchLanguage: '切换语言',
  bgStudio: '画廊',
  bgDark: '墨夜',
  bgCrimson: '朱红',
  bgTransparent: '透明',
  bgChroma: '绿幕',
  switchBg: '切换画廊背景',
  recenter: '居中',
  zoomIn: '放大',
  zoomOut: '缩小',
  mobileToolbar: '移动端工具栏',
  actions: '动作演绎',
  expressions: '神态',
  expressionsTitle: '动作 · 神态 · 口型',
  vowels: '口型',
  vowelsAiueo: '口型 (AIUEO)',
  vowelRest: '闭',
  tracking: '全身+面部动捕',
  liveTracking: '本地离线动捕',
  scopeHolistic: '全身+面部',
  scopeFaceOnly: '仅面部',
  poseLocked: '骨骼已追踪',
  cameraOff: '未开启摄像头',
  cameraOffShort: '未开启',
  startingCamera: '加载本地模型中...',
  startTracking: '开启离线动捕',
  startFrontTracking: '开启前置动捕',
  stopTracking: '停止动捕',
  captured: '已追踪',
  waitingFace: '等待入镜',
  privacy: '隐私骨架',
  privacyLandmarksOnly: '仅骨架点云',
  calibrate: '校准中立位',
  mirror: '镜像',
  audioLipSync: '麦克风口型',
  sensitivity: '动捕参数',
  landmarks: '点云叠加',
  smoothing: '平滑滤波',
  headGain: '头部增益',
  bodyGain: '羽翼与躯干增益',
  exprGain: '表情增益',
  controlPanel: '精调面板',
  closePanel: '关闭',
  tabParams: '参数',
  tabParts: '图层',
  tabPhysics: '物理',
  doubleClickReset: '双击滑块重置默认',
  sliderPhysicsTip: '实时 3 级羽毛物理输出',
  sliderResetTip: '双击重置',
  reset: '重置',
  exportJson: '导出 JSON',
  exportRigJson: '导出 Rig 配置',
  layersCount: '独立部件',
  filterAll: '全部',
  filterFace: '面部',
  filterHair: '发丝',
  filterFeathers: '羽簇',
  filterWings: '翼尾',
  filterBody: '躯体',
  filterAccessory: '纱链',
  physicsEngine: '羽毛与布料物理引擎',
  autoBreath: '呼吸同步羽片律动',
  autoBlink: '自然慢眨眼',
  flamePulse: '尾羽流火脉动',
  featherDynamics: '羽片呼吸舒展物理',
  hairStiffness: '发丝与羽轴刚度',
  hairDamping: '空气阻尼',
  eyeJelly: '金瞳果冻高光',
  clothIntensity: '薄纱 / 蕾丝 / 金链摆幅',
  breathSpeed: '呼吸频率',
  blinkInterval: '眨眼间隔',
  maskBadge: '遮罩',
  loadingModel: '正在加载 78 部件高清模型...',
  loadFailed: '模型加载失败',
  cameraUnsupported: '当前浏览器不支持摄像头权限',
  toastTrackingOn: '离线全身+面部动捕已启动（本地运行）',
  toastCameraFailed: '摄像头启动失败，请检查权限',
  toastTrackingOff: '已停止动捕',
  toastCalibrated: '已校准头部与躯干中立姿势',
  toastAudioOn: '麦克风实时口型已开启',
  toastAudioOff: '麦克风口型已关闭',
  toastMicDenied: '无法访问麦克风权限',
  toastParamsReset: '所有骨骼与表情参数已复位',
  toastSnapshotSaved: '高清透明快照已保存',
  toastExported: 'Rig 配置已导出',
  toastViewReset: '画布视角已居中',
  previewLayer: '独立部件预览',
  previewBackdrop: '切换底色',
  downloadPng: '保存 PNG',
  fitView: '适应画面',
  paramGroups: {
    head: '头部 2.5D',
    eyes: '金睫眼部',
    brows: '银白眉部',
    mouth: '口型与红晕',
    wings: '四层羽翼与流火',
    body: '全身骨骼与双腿',
    physics: '实时物理输出 (18)',
  },
  exprNames: buildExprNames(true),
  actionNames: buildActionNames(true),
  charNames: {
    phoenix: { name: '白凰', studioTitle: '白凰 · Phoenix Live2D Studio' },
  },
  paramLabels: buildParamLabels(true),
};

const EN: TranslationDict = {
  ...ZH_CN,
  trackingMode: 'Mode',
  modeCursor: 'Follow',
  modeCursorShort: 'Follow',
  modeDemo: 'Demo',
  modeWebcam: 'Holistic',
  modeManual: 'Manual',
  wireframe: 'Mesh',
  snapshot: 'Snap',
  toggleTheme: 'Toggle Theme',
  switchLanguage: 'Language',
  bgStudio: 'Gallery',
  bgDark: 'Obsidian',
  bgCrimson: 'Crimson',
  bgTransparent: 'Alpha',
  bgChroma: 'Chroma',
  switchBg: 'Switch Backdrop',
  recenter: 'Reset View',
  zoomIn: 'Zoom In',
  zoomOut: 'Zoom Out',
  mobileToolbar: 'Mobile Controls',
  actions: 'Motions',
  expressions: 'Expressions',
  expressionsTitle: 'Motions · Expressions · Vowels',
  vowels: 'Vowels',
  vowelsAiueo: 'Vowels (AIUEO)',
  vowelRest: 'Rest',
  tracking: 'Holistic Mocap',
  liveTracking: 'Local Offline Mocap',
  scopeHolistic: 'Body + Face',
  scopeFaceOnly: 'Face Only',
  poseLocked: 'Pose Active',
  cameraOff: 'Camera Off',
  cameraOffShort: 'Off',
  startingCamera: 'Loading local models...',
  startTracking: 'Start Offline Mocap',
  startFrontTracking: 'Start Front Mocap',
  stopTracking: 'Stop Mocap',
  captured: 'Tracked',
  waitingFace: 'Waiting...',
  privacy: 'Privacy Rig',
  privacyLandmarksOnly: 'Skeleton Only',
  calibrate: 'Calibrate',
  mirror: 'Mirror',
  audioLipSync: 'Mic LipSync',
  sensitivity: 'Mocap Tuning',
  landmarks: 'Overlay',
  smoothing: 'Smoothing',
  headGain: 'Head Gain',
  bodyGain: 'Body & Wing Gain',
  exprGain: 'Expr Gain',
  controlPanel: 'Inspector',
  closePanel: 'Close',
  tabParams: 'Params',
  tabParts: 'Layers',
  tabPhysics: 'Physics',
  doubleClickReset: 'Double-click slider to reset',
  sliderPhysicsTip: 'Live 3-stage physics output',
  sliderResetTip: 'Double-click to reset',
  reset: 'Reset',
  exportJson: 'Export JSON',
  exportRigJson: 'Export Rig Config',
  layersCount: 'Parts',
  filterAll: 'All',
  filterFace: 'Face',
  filterHair: 'Hair',
  filterFeathers: 'Feathers',
  filterWings: 'Wings',
  filterBody: 'Body',
  filterAccessory: 'Silk/Gold',
  physicsEngine: 'Feather & Cloth Physics',
  autoBreath: 'Breath-Linked Feather Wave',
  autoBlink: 'Natural Blink',
  flamePulse: 'Tail Flame Pulse',
  featherDynamics: 'Feather Breath Expansion',
  hairStiffness: 'Quill & Hair Stiffness',
  hairDamping: 'Air Damping',
  eyeJelly: 'Golden Eye Jelly',
  clothIntensity: 'Silk / Lace / Chains',
  breathSpeed: 'Breath Rate',
  blinkInterval: 'Blink Interval',
  maskBadge: 'Mask',
  loadingModel: 'Loading 78 HD Rig Parts...',
  loadFailed: 'Failed to load rig',
  cameraUnsupported: 'Camera access unavailable',
  toastTrackingOn: 'Local Holistic Body + Face Mocap active',
  toastCameraFailed: 'Failed to start camera',
  toastTrackingOff: 'Mocap stopped',
  toastCalibrated: 'Neutral head & body pose calibrated',
  toastAudioOn: 'Mic LipSync active',
  toastAudioOff: 'Mic LipSync off',
  toastMicDenied: 'Microphone access denied',
  toastParamsReset: 'All parameters reset',
  toastSnapshotSaved: 'HD Snapshot saved',
  toastExported: 'Rig config exported',
  toastViewReset: 'Canvas centered',
  previewLayer: 'Part Inspector',
  previewBackdrop: 'Toggle Backdrop',
  downloadPng: 'Save PNG',
  fitView: 'Fit View',
  paramGroups: {
    head: 'Head 2.5D',
    eyes: 'Golden Eyes',
    brows: 'Brows',
    mouth: 'Mouth & Blush',
    wings: '4-Tier Wings & Fire',
    body: 'Full-Body Skeleton',
    physics: 'Live Physics (18)',
  },
  exprNames: buildExprNames(false),
  actionNames: buildActionNames(false),
  charNames: {
    phoenix: { name: 'Phoenix', studioTitle: 'Celestial Phoenix Live2D Studio' },
  },
  paramLabels: buildParamLabels(false),
};

const DICTS: Record<Locale, TranslationDict> = {
  'zh-CN': ZH_CN,
  'zh-TW': ZH_CN,
  en: EN,
  ja: EN,
  ko: EN,
};

interface I18nContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: TranslationDict;
  getModeLabel: (mode: TrackingMode, short?: boolean) => string;
  getBgLabel: (bg: RenderOptions['backgroundStyle']) => string;
  getPartLabel: (part: Live2DPartMeta) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const meta = LOCALES.find((l) => l.id === locale);
    if (meta) document.documentElement.lang = meta.htmlLang;
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const t = DICTS[locale] ?? ZH_CN;
    const isZh = locale === 'zh-CN' || locale === 'zh-TW';
    return {
      locale,
      setLocale,
      t,
      getModeLabel: (mode, short) => {
        if (mode === 'cursor') return short ? t.modeCursorShort : t.modeCursor;
        if (mode === 'demo') return t.modeDemo;
        if (mode === 'webcam') return t.modeWebcam;
        return t.modeManual;
      },
      getBgLabel: (bg) => {
        if (bg === 'studio') return t.bgStudio;
        if (bg === 'dark') return t.bgDark;
        if (bg === 'crimson') return t.bgCrimson;
        if (bg === 'transparent') return t.bgTransparent;
        return t.bgChroma;
      },
      getPartLabel: (part) => (isZh ? part.nameZh : part.name),
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
